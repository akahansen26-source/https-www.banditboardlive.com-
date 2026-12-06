/**
 * Livestream-kanaler: gem kanaler og find ud af, hvem der sender lige nu.
 *
 * Ingen video går gennem vores server. Vi tjekker kun status hos platformene – og kun når
 * nogen kigger på Live-siden (højst ca. hvert 90. sekund pr. kanal), så det koster næsten intet.
 *
 * Officielle nøgler bruges, hvis de er sat (anbefalet):
 *   TWITCH_CLIENT_ID + TWITCH_CLIENT_SECRET · YOUTUBE_API_KEY · KICK_CLIENT_ID + KICK_CLIENT_SECRET
 * Ellers bruges platformenes offentlige sider som reserve. Knappen "Vi sender nu" virker altid.
 */
import { randomBytes } from "node:crypto";
import { getSql } from "@/lib/db";
import { ensureProfile } from "@/lib/board-store.server";
import { canOpenBoard, hasAnyPermission, type UserRole } from "@/lib/roles";
import { writeAudit } from "@/lib/audit.server";
import { cacheGet, cacheSet } from "@/lib/cache.server";
import { SPORTS } from "@/lib/sports/catalog";
import {
  LIVE_COUNTRIES, isLivePlatform, parseChannel, streamFromUrl,
  type ChannelInput, type LiveChannel, type LiveEvent, type LiveOverview, type LivePlatform,
} from "@/lib/live-shared";

export class LiveError extends Error {}

const MAX_PER_ACCOUNT = 10;
const STALE_SECONDS = 90;
const MANUAL_HOURS = 6;
const CHECK_TIMEOUT = 4500;
const SPORT_IDS = new Set(SPORTS.map((s) => s.id));
const COUNTRY_IDS = new Set<string>(LIVE_COUNTRIES.map((c) => c.id));

type Row = {
  id: string; owner_id: string; platform: string; handle: string; title: string; venue: string; country: string; region: string; sport_id: string;
  active: boolean; hidden: boolean; is_live: boolean; manual_until: unknown; live_title: string; viewers: number | null; thumbnail: string; video_id: string;
  live_since: unknown; checked_at: unknown; owner_name?: string;
};

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : null);
const clip = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

function toChannel(r: Row, viewer?: string, mod = false): LiveChannel {
  const manualUntil = r.manual_until ? Date.parse(String(iso(r.manual_until))) : 0;
  const manual = manualUntil > Date.now();
  return {
    id: r.id, platform: r.platform as LivePlatform, handle: r.handle, title: r.title, venue: r.venue, country: r.country, region: r.region, sportId: r.sport_id,
    live: Boolean(r.is_live) || manual, manual, liveTitle: r.live_title, viewers: r.viewers ?? null, thumbnail: r.thumbnail, videoId: r.video_id,
    liveSince: iso(r.live_since), checkedAt: iso(r.checked_at),
    ...(mod || (viewer && viewer === r.owner_id) ? { hidden: r.hidden, mine: viewer === r.owner_id } : {}),
    ...(mod && r.owner_name ? { ownerName: r.owner_name } : {}),
  };
}

const isModerator = (role: UserRole) => hasAnyPermission(role, ["MANAGE_USERS", "MANAGE_SOCIAL"]);

async function requireStreamer(userId: string) {
  const p = await ensureProfile(userId);
  if (!canOpenBoard(p.role) && !isModerator(p.role)) throw new LiveError("Kun Pro-konti kan tilføje livestream-kanaler.");
  return p;
}

function cleanInput(input: Partial<ChannelInput>) {
  const parsed = parseChannel(String(input.url ?? ""), isLivePlatform((input as { platform?: string }).platform) ? (input as { platform: LivePlatform }).platform : undefined);
  if (!parsed || !parsed.handle) throw new LiveError("Linket blev ikke genkendt. Indsæt linket til jeres kanal på YouTube, Twitch eller Kick (fx youtube.com/@klubnavn eller twitch.tv/klubnavn).");
  const country = COUNTRY_IDS.has(String(input.country)) ? String(input.country) : "DK";
  const sportId = SPORT_IDS.has(String(input.sportId)) ? String(input.sportId) : "";
  return { ...parsed, title: clip(input.title, 80), venue: clip(input.venue, 80), country, region: clip(input.region, 40), sportId };
}

export async function myChannels(userId: string): Promise<{ channels: LiveChannel[]; moderator: boolean; all: LiveChannel[] }> {
  const p = await ensureProfile(userId);
  const sql = await getSql();
  const mine = await sql.query<Row>(`select * from live_channels where owner_id = $1 order by created_at`, [userId]);
  const mod = isModerator(p.role);
  const all = mod
    ? await sql.query<Row>(`select c.*, coalesce(nullif(u.name, ''), u.email) as owner_name from live_channels c left join "user" u on u.id = c.owner_id order by c.hidden desc, c.created_at desc limit 500`)
    : [];
  return { channels: mine.map((r) => toChannel(r, userId)), moderator: mod, all: all.map((r) => toChannel(r, userId, true)) };
}

export async function saveChannel(userId: string, input: Partial<ChannelInput>): Promise<LiveChannel> {
  const p = await requireStreamer(userId);
  const c = cleanInput(input);
  const handle = c.platform === "youtube" && c.handle.startsWith("@") ? (await resolveYoutubeId(c.handle).catch(() => "")) || c.handle : c.handle;
  const sql = await getSql();
  const dupe = await sql.query<{ id: string; owner_id: string }>(`select id, owner_id from live_channels where platform = $1 and lower(handle) = lower($2)`, [c.platform, handle]);
  const id = clip(input.id, 40);
  if (dupe[0] && dupe[0].id !== id) throw new LiveError(dupe[0].owner_id === userId ? "Den kanal har I allerede tilføjet." : "Den kanal er allerede tilføjet af en anden konto. Kontakt os, hvis det er jeres.");
  let row: Row | undefined;
  if (id) {
    row = (await sql.query<Row>(
      `update live_channels set platform = $3, handle = $4, title = $5, venue = $6, country = $7, region = $8, sport_id = $9,
         checked_at = case when handle = $4 then checked_at else null end, updated_at = now()
       where id = $1 and owner_id = $2 returning *`,
      [id, userId, c.platform, handle, c.title, c.venue, c.country, c.region, c.sportId],
    ))[0];
    if (!row) throw new LiveError("Kanalen findes ikke.");
  } else {
    const n = await sql.query<{ n: number }>(`select count(*)::int as n from live_channels where owner_id = $1`, [userId]);
    if ((n[0]?.n ?? 0) >= MAX_PER_ACCOUNT) throw new LiveError(`Højst ${MAX_PER_ACCOUNT} kanaler pr. konto.`);
    row = (await sql.query<Row>(
      `insert into live_channels (id, owner_id, platform, handle, title, venue, country, region, sport_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,
      ["lc_" + randomBytes(9).toString("base64url"), userId, c.platform, handle, c.title, c.venue, c.country, c.region, c.sportId],
    ))[0];
  }
  await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: id ? "Rettede livestream-kanal" : "Tilføjede livestream-kanal", detail: `${c.platform}: ${handle}` }).catch(() => {});
  return toChannel(row, userId);
}

export async function deleteChannel(userId: string, id: string) {
  const p = await ensureProfile(userId);
  const sql = await getSql();
  const r = await sql.query<Row>(`delete from live_channels where id = $1 and (owner_id = $2 or $3::boolean) returning *`, [clip(id, 40), userId, isModerator(p.role)]);
  if (!r[0]) throw new LiveError("Kanalen findes ikke.");
  await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: "Slettede livestream-kanal", detail: `${r[0].platform}: ${r[0].handle}` }).catch(() => {});
}

/** "Vi sender nu" – vises som live i 6 timer (eller til man slår det fra). */
export async function setManualLive(userId: string, id: string, on: boolean): Promise<LiveChannel> {
  await requireStreamer(userId);
  const sql = await getSql();
  const r = await sql.query<Row>(
    `update live_channels set manual_until = case when $3::boolean then now() + ($4 || ' hours')::interval else null end,
       live_since = case when $3::boolean and not is_live then now() when not $3::boolean and not is_live then null else live_since end, updated_at = now()
     where id = $1 and owner_id = $2 returning *`,
    [clip(id, 40), userId, on, String(MANUAL_HOURS)],
  );
  if (!r[0]) throw new LiveError("Kanalen findes ikke.");
  return toChannel(r[0], userId);
}

/** Administratorer kan skjule en kanal (fx upassende indhold). */
export async function setHidden(userId: string, id: string, hidden: boolean) {
  const p = await ensureProfile(userId);
  if (!isModerator(p.role)) throw new LiveError("Kun administratorer kan skjule kanaler.");
  const sql = await getSql();
  const r = await sql.query<Row>(`update live_channels set hidden = $2, updated_at = now() where id = $1 returning *`, [clip(id, 40), hidden]);
  if (!r[0]) throw new LiveError("Kanalen findes ikke.");
  await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: hidden ? "Skjulte livestream-kanal" : "Viste livestream-kanal igen", detail: `${r[0].platform}: ${r[0].handle}` }).catch(() => {});
}

/** Offentligt overblik: kanaler (live først) + begivenheder med livestream. */
export async function liveOverview(): Promise<LiveOverview> {
  const sql = await getSql();
  const rows = await sql.query<Row>(
    `select * from live_channels where active and not hidden
     order by (is_live or coalesce(manual_until > now(), false)) desc, viewers desc nulls last, title`,
  );
  const ev = await sql.query<{ id: string; title: string; starts_at: unknown; ends_at: unknown; location: string; streams: unknown }>(
    `select id, title, starts_at, ends_at, location, streams from events
     where status = 'published' and jsonb_array_length(streams) > 0
       and coalesce(ends_at, starts_at + interval '6 hours') > now() and starts_at < now() + interval '21 days'
     order by starts_at limit 40`,
  );
  const now = Date.now();
  const events: LiveEvent[] = ev.map((e) => {
    const list = (Array.isArray(e.streams) ? e.streams : typeof e.streams === "string" ? (JSON.parse(e.streams) as unknown[]) : []) as { url?: string }[];
    const stream = list.map((s) => streamFromUrl(String(s?.url ?? ""))).find(Boolean) ?? null;
    const start = Date.parse(String(iso(e.starts_at)));
    const end = e.ends_at ? Date.parse(String(iso(e.ends_at))) : start + 6 * 3600_000;
    return { id: e.id, title: e.title, startsAt: String(iso(e.starts_at)), endsAt: iso(e.ends_at), location: e.location, live: now >= start && now <= end, stream };
  });
  const channels = rows.map((r) => toChannel(r));
  const oldest = rows.reduce<number>((m, r) => Math.min(m, r.checked_at ? Date.parse(String(iso(r.checked_at))) : 0), Infinity);
  return { channels, events, stale: rows.length > 0 && now - oldest > STALE_SECONDS * 1000, checkedAt: Number.isFinite(oldest) && oldest > 0 ? new Date(oldest).toISOString() : null };
}

/* ------------------------------------------------------------------ status-tjek ------------------------------------------------------------------ */

type Status = { live: boolean; title?: string; viewers?: number | null; thumbnail?: string; videoId?: string; since?: string | null };

async function get(url: string, init: RequestInit = {}): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), CHECK_TIMEOUT);
  try {
    return await fetch(url, { ...init, signal: ctl.signal, headers: { "user-agent": "Mozilla/5.0 (compatible; BanditBoardLive/1.0; +https://www.banditboardlive.com)", "accept-language": "en", ...(init.headers || {}) } });
  } finally {
    clearTimeout(t);
  }
}

/** Finder YouTube-kanalens id (UC…) ud fra @navn, så afspilleren kan vise den igangværende stream. */
async function resolveYoutubeId(handle: string): Promise<string> {
  const key = process.env.YOUTUBE_API_KEY;
  if (key) {
    const r = await get(`https://www.googleapis.com/youtube/v3/channels?part=id&forHandle=${encodeURIComponent(handle)}&key=${key}`);
    const j = (await r.json().catch(() => ({}))) as { items?: { id: string }[] };
    if (j.items?.[0]?.id) return j.items[0].id;
  }
  const html = await (await get(`https://www.youtube.com/${handle}`, { headers: { cookie: "CONSENT=YES+1" } })).text();
  return html.match(/"(?:externalId|channelId)":"(UC[A-Za-z0-9_-]{22})"/)?.[1] ?? "";
}

async function twitchToken(): Promise<string> {
  const id = process.env.TWITCH_CLIENT_ID, secret = process.env.TWITCH_CLIENT_SECRET;
  if (!id || !secret) return "";
  const cached = await cacheGet("live:twitch-token", 300);
  if (cached) return cached;
  const r = await get(`https://id.twitch.tv/oauth2/token?client_id=${id}&client_secret=${secret}&grant_type=client_credentials`, { method: "POST" });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!j.access_token) return "";
  await cacheSet("live:twitch-token", j.access_token, Math.max(60, (j.expires_in ?? 3600) - 300), 300);
  return j.access_token;
}

async function checkTwitch(handles: string[]): Promise<Map<string, Status>> {
  const out = new Map<string, Status>();
  const token = await twitchToken();
  if (token) {
    for (let i = 0; i < handles.length; i += 100) {
      const q = handles.slice(i, i + 100).map((h) => `user_login=${encodeURIComponent(h)}`).join("&");
      const r = await get(`https://api.twitch.tv/helix/streams?${q}&first=100`, { headers: { "client-id": String(process.env.TWITCH_CLIENT_ID), authorization: `Bearer ${token}` } });
      if (!r.ok) throw new Error(`twitch ${r.status}`);
      const j = (await r.json()) as { data?: { user_login: string; title: string; viewer_count: number; thumbnail_url: string; started_at: string }[] };
      for (const h of handles.slice(i, i + 100)) out.set(h.toLowerCase(), { live: false });
      for (const s of j.data ?? []) out.set(s.user_login.toLowerCase(), { live: true, title: s.title, viewers: s.viewer_count, thumbnail: s.thumbnail_url.replace("{width}", "640").replace("{height}", "360"), since: s.started_at });
    }
    return out;
  }
  // Reserve uden nøgle: Twitch' egen side angiver "isLiveBroadcast", når kanalen sender.
  await Promise.all(handles.map(async (h) => {
    const html = await (await get(`https://www.twitch.tv/${encodeURIComponent(h)}`)).text();
    const live = /"isLiveBroadcast":true/.test(html);
    out.set(h.toLowerCase(), { live, thumbnail: live ? `https://static-cdn.jtvnw.net/previews-ttv/live_user_${h.toLowerCase()}-640x360.jpg` : "" });
  }));
  return out;
}

async function kickToken(): Promise<string> {
  const id = process.env.KICK_CLIENT_ID, secret = process.env.KICK_CLIENT_SECRET;
  if (!id || !secret) return "";
  const cached = await cacheGet("live:kick-token", 300);
  if (cached) return cached;
  const r = await get("https://id.kick.com/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }).toString() });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!j.access_token) return "";
  await cacheSet("live:kick-token", j.access_token, Math.max(60, (j.expires_in ?? 3600) - 300), 300);
  return j.access_token;
}

async function checkKick(handles: string[]): Promise<Map<string, Status>> {
  const out = new Map<string, Status>();
  const token = await kickToken();
  if (token) {
    for (let i = 0; i < handles.length; i += 50) {
      const q = handles.slice(i, i + 50).map((h) => `slug=${encodeURIComponent(h)}`).join("&");
      const r = await get(`https://api.kick.com/public/v1/channels?${q}`, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
      if (!r.ok) throw new Error(`kick ${r.status}`);
      const j = (await r.json()) as { data?: { slug: string; stream_title?: string; stream?: { is_live?: boolean; viewer_count?: number; thumbnail?: string; start_time?: string } }[] };
      for (const h of handles.slice(i, i + 50)) out.set(h.toLowerCase(), { live: false });
      for (const c of j.data ?? []) {
        const s = c.stream;
        out.set(c.slug.toLowerCase(), { live: Boolean(s?.is_live), title: c.stream_title, viewers: s?.viewer_count ?? null, thumbnail: s?.thumbnail ?? "", since: s?.start_time && !s.start_time.startsWith("0001") ? s.start_time : null });
      }
    }
    return out;
  }
  await Promise.all(handles.map(async (h) => {
    const r = await get(`https://kick.com/api/v2/channels/${encodeURIComponent(h)}`, { headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(`kick ${r.status}`);
    const j = (await r.json()) as { livestream?: { session_title?: string; viewer_count?: number; thumbnail?: { url?: string }; created_at?: string } | null };
    const s = j.livestream;
    out.set(h.toLowerCase(), s ? { live: true, title: s.session_title, viewers: s.viewer_count ?? null, thumbnail: s.thumbnail?.url ?? "", since: s.created_at ?? null } : { live: false });
  }));
  return out;
}

async function checkYoutube(handles: string[]): Promise<Map<string, Status>> {
  const out = new Map<string, Status>();
  const key = process.env.YOUTUBE_API_KEY;
  await Promise.all(handles.map(async (h) => {
    // Kanalens /live-adresse peger på den igangværende stream, hvis der er en (koster ingen YouTube-kvote).
    const path = h.startsWith("UC") ? `channel/${h}` : h;
    const html = await (await get(`https://www.youtube.com/${path}/live`, { headers: { cookie: "CONSENT=YES+1" } })).text();
    const vid = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})"/)?.[1] ?? "";
    let live = Boolean(vid) && /"isLiveNow":true/.test(html);
    let st: Status = { live: false };
    if (vid && key) {
      // Med nøgle: bekræft hos YouTube (1 enhed pr. tjek) og hent titel og seertal.
      const r = await get(`https://www.googleapis.com/youtube/v3/videos?part=snippet,liveStreamingDetails&id=${vid}&key=${key}`);
      const j = (await r.json().catch(() => ({}))) as { items?: { snippet?: { title?: string; liveBroadcastContent?: string }; liveStreamingDetails?: { concurrentViewers?: string; actualStartTime?: string } }[] };
      const it = j.items?.[0];
      if (it) {
        live = it.snippet?.liveBroadcastContent === "live";
        st = { live, title: it.snippet?.title, viewers: it.liveStreamingDetails?.concurrentViewers ? Number(it.liveStreamingDetails.concurrentViewers) : null, since: it.liveStreamingDetails?.actualStartTime ?? null };
      }
    }
    if (live) {
      const title = st.title ?? html.match(/<meta name="title" content="([^"]*)"/)?.[1]?.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
      out.set(h.toLowerCase(), { ...st, live: true, title, videoId: vid, thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault_live.jpg` });
    } else out.set(h.toLowerCase(), { live: false });
  }));
  return out;
}

/**
 * Tjekker de kanaler, der ikke er tjekket i 90 sekunder. Rækkerne "låses" ved at sætte checked_at først,
 * så to samtidige besøgende aldrig tjekker de samme kanaler.
 */
export async function refreshStale(limit = 60): Promise<{ checked: number }> {
  const sql = await getSql();
  const claimed = await sql.query<Row>(
    `update live_channels set checked_at = now()
     where id in (select id from live_channels where active and not hidden and (checked_at is null or checked_at < now() - interval '${STALE_SECONDS} seconds')
                  order by checked_at nulls first limit ${Math.max(1, Math.min(100, limit))} for update skip locked)
     returning *`,
  );
  if (!claimed.length) return { checked: 0 };
  const by: Record<LivePlatform, Row[]> = { youtube: [], twitch: [], kick: [] };
  for (const r of claimed) if (isLivePlatform(r.platform)) by[r.platform].push(r);
  const run = async (rows: Row[], fn: (h: string[]) => Promise<Map<string, Status>>) => {
    if (!rows.length) return;
    let res: Map<string, Status> | null = null;
    let err = "";
    try { res = await fn(rows.map((r) => r.handle)); } catch (e) { err = String((e as Error).message || e).slice(0, 200); }
    await Promise.all(rows.map(async (r) => {
      const s = res?.get(r.handle.toLowerCase());
      if (!s) {
        await sql.query(`update live_channels set check_error = $2 where id = $1`, [r.id, err || "ukendt svar"]);
        return;
      }
      await sql.query(
        `update live_channels set is_live = $2, live_title = $3, viewers = $4, thumbnail = $5, video_id = $6,
           live_since = case when $2 then coalesce($7::timestamptz, live_since, now()) when manual_until > now() then live_since else null end,
           check_error = ''
         where id = $1`,
        [r.id, s.live, s.live ? clip(s.title, 140) : "", s.live ? s.viewers ?? null : null, s.live ? String(s.thumbnail ?? "").slice(0, 500) : "", s.live ? s.videoId ?? "" : "", s.live ? s.since ?? null : null],
      );
    }));
  };
  await Promise.all([run(by.twitch, checkTwitch), run(by.kick, checkKick), run(by.youtube, checkYoutube)]);
  return { checked: claimed.length };
}
