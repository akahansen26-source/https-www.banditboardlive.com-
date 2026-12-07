/**
 * Landsdækkende spillerkartotek.
 * Spilleren ejer sin profil (knyttet til sin konto). Steder henter profilen ind på deres tavle,
 * og når spilleren retter navn, klub eller foto, følger det med til alle steder.
 */
import { randomBytes } from "node:crypto";
import { getSql } from "@/lib/db";
import { boardByOverlayKey, ensureProfile, readBoardState, writeBoardState } from "@/lib/board-store.server";
import { canOpenBoard, hasAnyPermission } from "@/lib/roles";
import { writeAudit } from "@/lib/audit.server";
import { LIVE_COUNTRIES } from "@/lib/live-shared";
import type { MyPlayer, PlayerCard, PlayerInput } from "@/lib/players-shared";

export class PlayerError extends Error {}

type Row = {
  id: string; user_id: string | null; first: string; last: string; club: string; sponsor: string; region: string; country: string;
  photo: string; visible: boolean; hidden: boolean; updated_at: unknown; venues?: number;
};

const COUNTRY_IDS = new Set<string>(LIVE_COUNTRIES.map((c) => c.id));
const MAX_PHOTO = 160_000;
const clip = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const ts = (v: unknown) => (v instanceof Date ? v.getTime() : Date.parse(String(v ?? "")) || 0);

export const photoUrl = (r: { id: string; photo: string; updated_at: unknown }) => (r.photo ? `/api/spillere/${r.id}/foto?v=${ts(r.updated_at)}` : "");

function card(r: Row): PlayerCard {
  return {
    id: r.id, first: r.first, last: r.last, club: r.club, sponsor: r.sponsor, region: r.region, country: r.country,
    photo: photoUrl(r), venues: Number(r.venues ?? 0) || 0,
  };
}

/** Den del af profilen, et sted får med på sin tavle. */
export function boardPlayer(r: Row) {
  return { gid: r.id, first: r.first, last: r.last, club: r.club, sponsor: r.sponsor, photo: photoUrl(r) };
}

async function rowById(id: string): Promise<Row | null> {
  const sql = await getSql();
  return (await sql.query<Row>(`select * from player_profiles where id = $1`, [clip(id, 40)]))[0] ?? null;
}

/* ------------------------------------------------------------------ spillerens egen profil ------------------------------------------------------------------ */

export async function getMyPlayer(userId: string): Promise<MyPlayer> {
  const sql = await getSql();
  const r = (await sql.query<Row>(`select * from player_profiles where user_id = $1`, [userId]))[0];
  if (!r) return { profile: null, venues: [] };
  const venues = await sql.query<{ venue_id: string; venue_name: string; added_at: unknown }>(
    `select v.venue_id, coalesce(nullif(p.venue_name, ''), 'Ukendt sted') as venue_name, v.added_at
     from player_venues v left join profiles p on p.user_id = v.venue_id where v.player_id = $1 order by v.added_at desc`,
    [r.id],
  );
  return {
    profile: { ...card(r), visible: r.visible, hidden: r.hidden },
    venues: venues.map((v) => ({ id: v.venue_id, name: v.venue_name, addedAt: new Date(ts(v.added_at)).toISOString() })),
  };
}

function cleanPhoto(v: unknown): string | null {
  if (v === undefined || v === null) return null; // uændret
  if (v === "") return "";
  if (typeof v !== "string" || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) throw new PlayerError("Billedet skal være JPG, PNG eller WebP.");
  if (v.length > MAX_PHOTO) throw new PlayerError("Billedet er for stort. Prøv et mindre billede.");
  return v;
}

export async function saveMyPlayer(userId: string, input: PlayerInput): Promise<MyPlayer> {
  const first = clip(input.first, 40);
  if (!first) throw new PlayerError("Skriv mindst dit fornavn.");
  const data = {
    first, last: clip(input.last, 40), club: clip(input.club, 60), sponsor: clip(input.sponsor, 60), region: clip(input.region, 40),
    country: COUNTRY_IDS.has(String(input.country)) ? String(input.country) : "DK", visible: input.visible !== false,
  };
  const photo = cleanPhoto(input.photo);
  const sql = await getSql();
  const existing = (await sql.query<Row>(`select * from player_profiles where user_id = $1`, [userId]))[0];
  let row: Row;
  if (existing) {
    row = (await sql.query<Row>(
      `update player_profiles set first = $2, last = $3, club = $4, sponsor = $5, region = $6, country = $7, visible = $8,
         photo = coalesce($9, photo), updated_at = now() where id = $1 returning *`,
      [existing.id, data.first, data.last, data.club, data.sponsor, data.region, data.country, data.visible, photo],
    ))[0];
  } else {
    row = (await sql.query<Row>(
      `insert into player_profiles (id, user_id, first, last, club, sponsor, region, country, visible, photo)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
      ["pl_" + randomBytes(9).toString("base64url"), userId, data.first, data.last, data.club, data.sponsor, data.region, data.country, data.visible, photo ?? ""],
    ))[0];
  }
  await syncToVenues(row);
  await writeAudit({ actorId: userId, actorName: `${row.first} ${row.last}`.trim(), actorRole: "spiller", action: existing ? "Opdaterede sin spillerprofil" : "Oprettede spillerprofil i landskartoteket", detail: `${row.first} ${row.last}`.trim() }).catch(() => {});
  return getMyPlayer(userId);
}

/** Sletter profilen. Stederne beholder spilleren som almindelig lokal spiller (deres kamphistorik ændres ikke). */
export async function deleteMyPlayer(userId: string) {
  const sql = await getSql();
  const r = (await sql.query<Row>(`select * from player_profiles where user_id = $1`, [userId]))[0];
  if (!r) return;
  const venues = await sql.query<{ venue_id: string }>(`select venue_id from player_venues where player_id = $1`, [r.id]);
  for (const v of venues) await mutateVenue(v.venue_id, (players) => players.map((p) => (p.gid === r.id ? stripGid(p) : p))).catch(() => {});
  await sql.query(`delete from player_profiles where id = $1`, [r.id]);
  await writeAudit({ actorId: userId, actorName: `${r.first} ${r.last}`.trim(), actorRole: "spiller", action: "Slettede sin spillerprofil", detail: "" }).catch(() => {});
}

/** Spilleren melder sig ud af et sted (stedet beholder spilleren lokalt, men uden kobling). */
export async function leaveVenue(userId: string, venueId: string) {
  const sql = await getSql();
  const r = (await sql.query<Row>(`select * from player_profiles where user_id = $1`, [userId]))[0];
  if (!r) throw new PlayerError("Du har ingen spillerprofil.");
  await sql.query(`delete from player_venues where player_id = $1 and venue_id = $2`, [r.id, clip(venueId, 60)]);
  await mutateVenue(clip(venueId, 60), (players) => players.map((p) => (p.gid === r.id ? stripGid(p) : p))).catch(() => {});
}

/** Spilleren tilføjer sig selv til et sted via stedets QR-kode (nøglen fra tavlen). */
export async function joinVenueByKey(userId: string, key: string, sign: boolean): Promise<{ venue: string }> {
  const sql = await getSql();
  const r = (await sql.query<Row>(`select * from player_profiles where user_id = $1`, [userId]))[0];
  if (!r) throw new PlayerError("Opret din spillerprofil først.");
  const venue = await boardByOverlayKey(clip(key, 80));
  let localId = "";
  let signups: string[] | null = null;
  await mutateVenue(venue.userId, (players, data) => {
    const i = players.findIndex((p) => p.gid === r.id);
    if (i >= 0) {
      players[i] = { ...players[i], ...boardPlayer(r) };
      localId = String(players[i].id);
    } else {
      localId = randomBytes(6).toString("base64url").replace(/[^a-z0-9]/gi, "").slice(0, 8) || randomBytes(4).toString("hex");
      players.push({ id: localId, ...boardPlayer(r), pin: "" });
    }
    const cur = Array.isArray(data.signups) ? (data.signups as unknown[]).map(String) : [];
    signups = sign ? (cur.includes(localId) ? cur : [...cur, localId]) : cur;
    data.signups = signups;
    const audit = Array.isArray(data.audit) ? [...(data.audit as unknown[])] : [];
    audit.push({ id: randomBytes(8).toString("hex"), at: Date.now(), user: `${r.first} ${r.last}`.trim(), action: "Tilføjede sig fra landskartoteket", obj: "BanditBoard Live" });
    data.audit = audit.slice(-400);
    return players;
  }, true);
  await sql.query(
    `insert into player_venues (player_id, venue_id, local_id) values ($1,$2,$3) on conflict (player_id, venue_id) do update set local_id = excluded.local_id`,
    [r.id, venue.userId, localId],
  );
  return { venue: venue.venueName || "stedet" };
}

export async function venueByKey(key: string): Promise<{ venue: string }> {
  const v = await boardByOverlayKey(clip(key, 80));
  return { venue: v.venueName || "stedet" };
}

/* ------------------------------------------------------------------ stederne (tavlen) ------------------------------------------------------------------ */

async function requireVenue(userId: string) {
  const p = await ensureProfile(userId);
  if (!canOpenBoard(p.role)) throw new PlayerError("Landskartoteket på tavlen kræver Pro.");
  return p;
}

/** Søg i kartoteket. Kun spillere, der selv har valgt at være synlige. */
export async function searchPlayers(q: string, limit = 20): Promise<PlayerCard[]> {
  const t = clip(q, 60).toLowerCase();
  if (t.length < 2) return [];
  const sql = await getSql();
  const like = `%${t.replace(/[%_\\]/g, (m) => "\\" + m)}%`;
  const rows = await sql.query<Row>(
    `select p.*, (select count(*)::int from player_venues v where v.player_id = p.id) as venues
     from player_profiles p
     where p.visible and not p.hidden
       and (lower(p.first || ' ' || p.last) like $1 or lower(p.club) like $1 or lower(p.last) like $1)
     order by lower(p.first), lower(p.last) limit $2`,
    [like, Math.max(1, Math.min(50, limit))],
  );
  return rows.map(card);
}

export async function venueSearch(userId: string, q: string) {
  await requireVenue(userId);
  return searchPlayers(q, 20);
}

/** Stedet henter en spiller ind på tavlen. */
export async function venueAdd(userId: string, playerId: string, localId: string) {
  const p = await requireVenue(userId);
  const r = await rowById(playerId);
  const sql = await getSql();
  const linked = r ? (await sql.query(`select 1 from player_venues where player_id = $1 and venue_id = $2`, [r.id, userId])).length > 0 : false;
  if (!r || r.hidden || (!r.visible && !linked)) throw new PlayerError("Spilleren findes ikke i kartoteket.");
  await sql.query(
    `insert into player_venues (player_id, venue_id, local_id) values ($1,$2,$3) on conflict (player_id, venue_id) do update set local_id = excluded.local_id`,
    [r.id, userId, clip(localId, 40)],
  );
  await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: "Hentede spiller fra landskartoteket", detail: `${r.first} ${r.last}`.trim() }).catch(() => {});
  return boardPlayer(r);
}

/** Seneste navn, klub og foto for stedets koblede spillere (så rettelser følger med). */
export async function venueRefresh(userId: string, ids: string[]) {
  await requireVenue(userId);
  const list = [...new Set(ids.map((x) => clip(x, 40)).filter(Boolean))].slice(0, 500);
  if (!list.length) return [];
  const sql = await getSql();
  const rows = await sql.query<Row>(
    `select p.* from player_profiles p join player_venues v on v.player_id = p.id and v.venue_id = $1 where p.id = any($2::text[])`,
    [userId, list],
  );
  return rows.map(boardPlayer);
}

/** Stedet fjerner koblingen (spilleren bliver lokal på tavlen). */
export async function venueUnlink(userId: string, playerId: string) {
  await requireVenue(userId);
  const sql = await getSql();
  await sql.query(`delete from player_venues where player_id = $1 and venue_id = $2`, [clip(playerId, 40), userId]);
}

/* ------------------------------------------------------------------ administration ------------------------------------------------------------------ */

export async function adminSetHidden(userId: string, playerId: string, hidden: boolean) {
  const p = await ensureProfile(userId);
  if (!hasAnyPermission(p.role, ["MANAGE_USERS"])) throw new PlayerError("Kun administratorer kan skjule spillere.");
  const sql = await getSql();
  const r = (await sql.query<Row>(`update player_profiles set hidden = $2, updated_at = now() where id = $1 returning *`, [clip(playerId, 40), hidden]))[0];
  if (!r) throw new PlayerError("Spilleren findes ikke.");
  await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: hidden ? "Skjulte spiller i landskartoteket" : "Viste spiller i landskartoteket igen", detail: `${r.first} ${r.last}`.trim() }).catch(() => {});
}

export async function photoOf(id: string): Promise<{ type: string; body: Buffer } | null> {
  const r = await rowById(id);
  if (!r || !r.photo || r.hidden) return null;
  const m = r.photo.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  return m ? { type: m[1], body: Buffer.from(m[2], "base64") } : null;
}

/* ------------------------------------------------------------------ hjælpere ------------------------------------------------------------------ */

type BoardPlayer = Record<string, unknown> & { id?: unknown; gid?: unknown };

function stripGid(p: BoardPlayer): BoardPlayer {
  const { gid: _g, ...rest } = p;
  return rest;
}

/** Læs → ret → gem et steds tavle. Fejler stille, hvis stedet ikke længere har en aktiv tavle (med mindre strict). */
async function mutateVenue(venueId: string, fn: (players: BoardPlayer[], data: Record<string, unknown>) => BoardPlayer[], strict = false) {
  const cur = await readBoardState(venueId);
  let data: Record<string, unknown> = {};
  try { data = cur.state ? (JSON.parse(cur.state) as Record<string, unknown>) : {}; } catch { if (strict) throw new PlayerError("Stedets tavle kunne ikke læses."); return; }
  if (!data || typeof data !== "object") data = {};
  const players = Array.isArray(data.players) ? [...(data.players as BoardPlayer[])] : [];
  data.players = fn(players, data);
  try {
    await writeBoardState(venueId, JSON.stringify(data));
  } catch (e) {
    if (strict) throw new PlayerError((e as Error).message || "Kunne ikke gemme på stedets tavle.");
  }
}

/** Når spilleren retter sin profil, opdateres navn/klub/foto på alle steder, hun er tilknyttet. */
async function syncToVenues(r: Row) {
  const sql = await getSql();
  const venues = await sql.query<{ venue_id: string }>(`select venue_id from player_venues where player_id = $1`, [r.id]);
  const bp = boardPlayer(r);
  for (const v of venues) {
    await mutateVenue(v.venue_id, (players) => players.map((p) => (p.gid === r.id ? { ...p, ...bp } : p))).catch(() => {});
  }
}
