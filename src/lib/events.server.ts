import { randomBytes } from "node:crypto";
import { getSql } from "@/lib/db";
import { ensureProfile } from "@/lib/board-store.server";
import { hasPermission } from "@/lib/roles";
import { isSocialPlatform, type SocialLink } from "@/lib/socials";
import { safeHref } from "@/lib/cms/schema";
import { isStreamPlatform, type EventDetail, type EventInput, type EventRegistration, type EventStatus, type EventSummary, type SignupMode, type StreamLink } from "@/lib/events-shared";

const clip = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const iso = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);

function httpsUrl(v: unknown): string {
  let raw = clip(v, 500);
  if (raw && !/^[a-z]+:/i.test(raw)) raw = `https://${raw}`;
  const href = safeHref(raw);
  return href.startsWith("https://") ? href : "";
}

function cleanLinks<T extends string>(raw: unknown, ok: (x: unknown) => x is T, max: number): { platform: T; url: string; label: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, max)
    .map((x) => (x ?? {}) as Record<string, unknown>)
    .filter((x) => ok(x.platform))
    .map((x) => ({ platform: x.platform as T, url: httpsUrl(x.url), label: clip(x.label, 40) }))
    .filter((x) => x.url);
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (Array.isArray(raw) || (raw && typeof raw === "object")) return raw as T;
  try {
    return JSON.parse(String(raw ?? "")) as T;
  } catch {
    return fallback;
  }
}

function date(v: unknown, field: string, required: boolean): string | null {
  const s = clip(v, 40);
  if (!s) {
    if (required) throw new Error(`Vælg ${field}.`);
    return null;
  }
  const t = Date.parse(s);
  if (Number.isNaN(t)) throw new Error(`${field[0].toUpperCase()}${field.slice(1)} ser forkert ud.`);
  return new Date(t).toISOString();
}

export function cleanEventInput(input: Partial<EventInput>): Omit<EventInput, "id"> & { startsAt: string } {
  const title = clip(input.title, 120);
  if (!title) throw new Error("Giv begivenheden et navn.");
  const startsAt = date(input.startsAt, "start-tidspunkt", true)!;
  const endsAt = date(input.endsAt, "slut-tidspunkt", false);
  if (endsAt && Date.parse(endsAt) < Date.parse(startsAt)) throw new Error("Slut-tidspunktet ligger før starten.");
  const signupDeadline = date(input.signupDeadline, "tilmeldingsfrist", false);
  const signupMode: SignupMode = input.signupMode === "site" || input.signupMode === "external" ? input.signupMode : "none";
  const signupUrl = signupMode === "external" ? httpsUrl(input.signupUrl) : "";
  if (signupMode === "external" && !signupUrl) throw new Error("Skriv linket til tilmeldingen (https://…).");
  const max = input.maxParticipants == null || String(input.maxParticipants) === "" ? null : Math.round(Number(input.maxParticipants));
  if (max !== null && (!Number.isFinite(max) || max < 1 || max > 10000)) throw new Error("Antal pladser skal være et tal fra 1 – eller tomt for ubegrænset.");
  const fee = Math.round(Number(input.feeKr) || 0);
  if (fee < 0 || fee > 100000) throw new Error("Indskuddet ser forkert ud.");
  const status: EventStatus = input.status === "draft" || input.status === "cancelled" ? input.status : "published";
  return {
    title,
    startsAt,
    endsAt: endsAt ?? "",
    location: clip(input.location, 120),
    address: clip(input.address, 200),
    description: clip(input.description, 8000),
    tournamentId: clip(input.tournamentId, 80),
    streams: cleanLinks(input.streams, isStreamPlatform, 6) as StreamLink[],
    socials: cleanLinks(input.socials, isSocialPlatform, 8) as SocialLink[],
    signupMode,
    signupUrl,
    maxParticipants: max,
    signupDeadline: signupDeadline ?? "",
    feeKr: fee,
    paymentInfo: clip(input.paymentInfo, 600),
    paymentUrl: httpsUrl(input.paymentUrl),
    requirements: clip(input.requirements, 1200),
    status,
  };
}

type Row = {
  id: string; owner_id: string; title: string; starts_at: unknown; ends_at: unknown; location: string; address: string; description: string;
  tournament_id: string | null; streams: unknown; socials: unknown; signup_mode: string; signup_url: string; max_participants: number | null;
  signup_deadline: unknown; fee_ore: number; payment_info: string; payment_url: string; requirements: string; status: string;
  registered: string | number; organizer: string | null; tournament_name: string | null;
};

const SELECT = `
  select e.*, (select count(*) from event_registrations r where r.event_id = e.id) as registered,
    coalesce(nullif(p.venue_name, ''), u.name, '') as organizer, t.name as tournament_name
  from events e
  left join profiles p on p.user_id = e.owner_id
  left join "user" u on u.id = e.owner_id
  left join sport_tournaments t on t.id = e.tournament_id
`;

function toSummary(r: Row, viewer: string | null): EventSummary {
  const streams = parseJson<StreamLink[]>(r.streams, []);
  return {
    id: r.id,
    title: r.title,
    startsAt: iso(r.starts_at)!,
    endsAt: iso(r.ends_at),
    location: r.location,
    status: (r.status as EventStatus) || "published",
    feeKr: Math.round(Number(r.fee_ore) / 100),
    signupMode: (r.signup_mode as SignupMode) || "none",
    registered: Number(r.registered) || 0,
    maxParticipants: r.max_participants == null ? null : Number(r.max_participants),
    hasStream: streams.length > 0,
    tournamentId: r.tournament_id,
    mine: Boolean(viewer && viewer === r.owner_id),
  };
}

async function viewerCanEditAll(viewer: string | null): Promise<boolean> {
  if (!viewer) return false;
  const p = await ensureProfile(viewer);
  return hasPermission(p.role, "MANAGE_CONTENT");
}

/** Offentlige begivenheder i et tidsrum (+ egne kladder for den indloggede). */
export async function listEvents(viewer: string | null, input: { from: string; to: string; tournamentId: string; mine: boolean }): Promise<EventSummary[]> {
  const sql = await getSql();
  const from = input.from && !Number.isNaN(Date.parse(input.from)) ? input.from : null;
  const to = input.to && !Number.isNaN(Date.parse(input.to)) ? input.to : null;
  const rows = await sql.query<Row>(
    `${SELECT}
     where (e.status <> 'draft' or e.owner_id = $1::text)
       and ($2::timestamptz is null or coalesce(e.ends_at, e.starts_at) >= $2::timestamptz)
       and ($3::timestamptz is null or e.starts_at < $3::timestamptz)
       and ($4::text = '' or e.tournament_id = $4::text)
       and (not $5::boolean or e.owner_id = $1::text)
     order by e.starts_at
     limit 300`,
    [viewer ?? "", from, to, input.tournamentId, input.mine],
  );
  return rows.map((r) => toSummary(r, viewer));
}

function signupState(r: Row, registered: number): { open: boolean; reason: string } {
  if (r.status === "cancelled") return { open: false, reason: "Begivenheden er aflyst." };
  if (r.signup_mode !== "site") return { open: false, reason: "" };
  const deadline = r.signup_deadline ? Date.parse(String(r.signup_deadline)) : null;
  if (deadline && Date.now() > deadline) return { open: false, reason: "Tilmeldingsfristen er overskredet." };
  if (Date.now() > Date.parse(String(r.starts_at))) return { open: false, reason: "Begivenheden er gået i gang." };
  if (r.max_participants != null && registered >= Number(r.max_participants)) return { open: false, reason: "Der er ikke flere pladser." };
  return { open: true, reason: "" };
}

export async function readEvent(viewer: string | null, id: string): Promise<EventDetail> {
  const sql = await getSql();
  const rows = await sql.query<Row>(`${SELECT} where e.id = $1`, [clip(id, 80)]);
  const r = rows[0];
  const editAll = await viewerCanEditAll(viewer);
  const owner = Boolean(viewer && r && r.owner_id === viewer);
  if (!r || (r.status === "draft" && !owner && !editAll)) throw new Error("Begivenheden findes ikke.");
  const summary = toSummary(r, viewer);
  const state = signupState(r, summary.registered);
  let me: EventDetail["me"] = null;
  if (viewer) {
    const mine = await sql<{ paid: boolean }>`select paid from event_registrations where event_id = ${r.id} and user_id = ${viewer}`;
    me = { registered: mine.length > 0, paid: Boolean(mine[0]?.paid) };
  }
  let registrations: EventRegistration[] | null = null;
  if (owner || editAll) {
    const regs = await sql<{ id: string | number; name: string; contact: string; note: string; paid: boolean; created_at: unknown }>`
      select id, name, contact, note, paid, created_at from event_registrations where event_id = ${r.id} order by created_at
    `;
    registrations = regs.map((x) => ({ id: String(x.id), name: x.name, contact: x.contact, note: x.note, paid: Boolean(x.paid), createdAt: iso(x.created_at)! }));
  }
  return {
    ...summary,
    address: r.address,
    description: r.description,
    streams: parseJson<StreamLink[]>(r.streams, []),
    socials: parseJson<SocialLink[]>(r.socials, []),
    signupUrl: r.signup_url,
    signupDeadline: iso(r.signup_deadline),
    paymentInfo: r.payment_info,
    paymentUrl: r.payment_url,
    requirements: r.requirements,
    organizer: r.organizer ?? "",
    tournamentName: r.tournament_name,
    signupOpen: state.open,
    signupClosedReason: state.reason,
    me,
    can: { edit: owner || editAll },
    registrations,
  };
}

async function requireOrganizer(userId: string) {
  const p = await ensureProfile(userId);
  if (!hasPermission(p.role, "CREATE_TOURNAMENT")) throw new Error("Din rolle kan ikke oprette begivenheder. Det kræver adgang til at oprette turneringer.");
  return p;
}

async function requireEditable(userId: string, id: string): Promise<{ owner_id: string }> {
  const sql = await getSql();
  const rows = await sql<{ owner_id: string }>`select owner_id from events where id = ${clip(id, 80)}`;
  if (!rows[0]) throw new Error("Begivenheden findes ikke.");
  if (rows[0].owner_id !== userId && !(await viewerCanEditAll(userId))) throw new Error("Kun arrangøren kan rette begivenheden.");
  return rows[0];
}

export async function saveEvent(userId: string, input: Partial<EventInput>): Promise<{ id: string }> {
  await requireOrganizer(userId);
  const e = cleanEventInput(input);
  const sql = await getSql();
  if (e.tournamentId) {
    const t = await sql<{ owner_id: string }>`select owner_id from sport_tournaments where id = ${e.tournamentId}`;
    if (!t[0]) throw new Error("Turneringen findes ikke.");
    if (t[0].owner_id !== userId && !(await viewerCanEditAll(userId))) throw new Error("Du kan kun koble din egen turnering på.");
  }
  const values = [
    e.title, e.startsAt, e.endsAt || null, e.location, e.address, e.description, e.tournamentId || null,
    JSON.stringify(e.streams), JSON.stringify(e.socials), e.signupMode, e.signupUrl, e.maxParticipants, e.signupDeadline || null,
    e.feeKr * 100, e.paymentInfo, e.paymentUrl, e.requirements, e.status,
  ];
  if (input.id) {
    await requireEditable(userId, input.id);
    await sql.query(
      `update events set title=$1, starts_at=$2, ends_at=$3, location=$4, address=$5, description=$6, tournament_id=$7,
        streams=$8::jsonb, socials=$9::jsonb, signup_mode=$10, signup_url=$11, max_participants=$12, signup_deadline=$13,
        fee_ore=$14, payment_info=$15, payment_url=$16, requirements=$17, status=$18, updated_at=now()
       where id=$19`,
      [...values, clip(input.id, 80)],
    );
    return { id: clip(input.id, 80) };
  }
  const id = `ev_${randomBytes(9).toString("base64url")}`;
  await sql.query(
    `insert into events (title, starts_at, ends_at, location, address, description, tournament_id, streams, socials, signup_mode, signup_url,
      max_participants, signup_deadline, fee_ore, payment_info, payment_url, requirements, status, id, owner_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
    [...values, id, userId],
  );
  return { id };
}

export async function deleteEvent(userId: string, id: string): Promise<void> {
  await requireEditable(userId, id);
  const sql = await getSql();
  await sql`delete from events where id = ${clip(id, 80)}`;
}

export async function register(userId: string, id: string, input: { name: string; contact: string; note: string }): Promise<void> {
  const profile = await ensureProfile(userId);
  const sql = await getSql();
  const rows = await sql.query<Row>(`${SELECT} where e.id = $1`, [clip(id, 80)]);
  const r = rows[0];
  if (!r || r.status === "draft") throw new Error("Begivenheden findes ikke.");
  const exists = await sql<{ id: string }>`select id from event_registrations where event_id = ${r.id} and user_id = ${userId}`;
  const name = clip(input.name, 120) || profile.contactName || profile.accountName || profile.venueName;
  if (!name) throw new Error("Skriv dit navn.");
  if (!exists[0]) {
    const state = signupState(r, Number(r.registered) || 0);
    if (!state.open) throw new Error(state.reason || "Der er ikke tilmelding her på siden.");
  }
  // Pladsgrænsen tjekkes igen i selve indsættelsen, så to samtidige tilmeldinger ikke kan sprænge den.
  const inserted = await sql.query<{ id: string }>(
    `insert into event_registrations (event_id, user_id, name, contact, note)
     select $1, $2, $3, $4, $5
     where $6::int is null or (select count(*) from event_registrations where event_id = $1) < $6::int
        or exists (select 1 from event_registrations where event_id = $1 and user_id = $2)
     on conflict (event_id, user_id) do update set name = excluded.name, contact = excluded.contact, note = excluded.note
     returning id`,
    [r.id, userId, name, clip(input.contact, 120), clip(input.note, 300), r.max_participants],
  );
  if (!inserted[0]) throw new Error("Der er ikke flere pladser.");
}

export async function unregister(userId: string, id: string): Promise<void> {
  const sql = await getSql();
  await sql`delete from event_registrations where event_id = ${clip(id, 80)} and user_id = ${userId}`;
}

export async function updateRegistration(userId: string, eventId: string, regId: string, change: { paid?: boolean; remove?: boolean }): Promise<void> {
  await requireEditable(userId, eventId);
  const sql = await getSql();
  const rid = Number(regId);
  if (!Number.isFinite(rid)) throw new Error("Ukendt tilmelding.");
  if (change.remove) await sql`delete from event_registrations where id = ${rid} and event_id = ${clip(eventId, 80)}`;
  else if (typeof change.paid === "boolean") await sql`update event_registrations set paid = ${change.paid} where id = ${rid} and event_id = ${clip(eventId, 80)}`;
}

/** Turneringer, som den indloggede kan koble på en begivenhed. */
export async function myTournaments(userId: string): Promise<{ id: string; name: string }[]> {
  const sql = await getSql();
  const rows = await sql<{ id: string; name: string }>`
    select id, name from sport_tournaments where owner_id = ${userId} and status <> 'archived' order by updated_at desc limit 50
  `;
  return rows;
}

export async function organizerDefaults(userId: string) {
  const p = await ensureProfile(userId);
  return {
    canCreate: hasPermission(p.role, "CREATE_TOURNAMENT"),
    location: p.venueName || "",
    address: [p.address, [p.postalCode, p.city].filter(Boolean).join(" ")].filter(Boolean).join(", "),
  };
}
