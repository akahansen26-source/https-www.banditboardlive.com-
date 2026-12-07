/** Holdformater, som administratorer udgiver til alle steder (vises på alle tavler under Holdkampe). */
import { getSql } from "@/lib/db";
import { ensureProfile } from "@/lib/board-store.server";
import { hasPermission } from "@/lib/roles";
import { writeAudit } from "@/lib/audit.server";

export class FormatError extends Error {}

export type HoldFormat = { id: string; name: string; info: string; email: string; bonus: boolean; games: [string, string, number, number, number, number][] };

const KINDS = new Set(["single", "makker", "stafet", "hold"]);
const clip = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

function cleanGames(v: unknown): HoldFormat["games"] {
  if (!Array.isArray(v)) throw new FormatError("Formatet mangler kampe.");
  const out = v.slice(0, 30).map((g) => {
    const a = Array.isArray(g) ? g : [];
    const kind = KINDS.has(String(a[0])) ? String(a[0]) : "single";
    return [kind, clip(a[1], 40) || "Kamp", Math.max(1, Math.min(6, Math.round(+a[2]) || 1)), Math.max(0, Math.min(50, +a[3] || 0)), Math.max(1, Math.min(2000, Math.round(+a[4]) || 70)), +a[5] === 2 ? 2 : 3] as [string, string, number, number, number, number];
  });
  if (!out.length) throw new FormatError("Formatet mangler kampe.");
  return out;
}

export async function listFormats(): Promise<HoldFormat[]> {
  const sql = await getSql();
  const rows = await sql.query<{ id: string; name: string; info: string; email: string; bonus: boolean; games: string }>(`select * from hold_formats where active order by name`);
  return rows.map((r) => {
    let games: HoldFormat["games"] = [];
    try { games = cleanGames(JSON.parse(r.games)); } catch { games = []; }
    return { id: r.id, name: r.name, info: r.info, email: r.email, bonus: r.bonus, games };
  }).filter((f) => f.games.length);
}

export async function canPublish(userId: string | null | undefined) {
  if (!userId) return false;
  const p = await ensureProfile(userId).catch(() => null);
  return Boolean(p && hasPermission(p.role, "MANAGE_SETTINGS"));
}

export async function publishFormat(userId: string, input: Record<string, unknown>) {
  if (!(await canPublish(userId))) throw new FormatError("Kun administratorer kan udgive holdformater til alle steder.");
  const p = await ensureProfile(userId);
  const id = /^[a-z0-9_-]{2,40}$/i.test(String(input.id)) ? String(input.id) : "g" + Date.now().toString(36);
  const name = clip(input.name, 60);
  if (!name) throw new FormatError("Giv formatet et navn.");
  const games = cleanGames(input.games);
  const email = clip(input.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new FormatError("E-mailen ser forkert ud.");
  const sql = await getSql();
  await sql.query(
    `insert into hold_formats (id, name, info, email, bonus, games, active, updated_by, updated_at) values ($1,$2,$3,$4,$5,$6,true,$7,now())
     on conflict (id) do update set name = excluded.name, info = excluded.info, email = excluded.email, bonus = excluded.bonus, games = excluded.games, active = true, updated_by = excluded.updated_by, updated_at = now()`,
    [id, name, clip(input.info, 300), email, input.bonus === true, JSON.stringify(games), userId],
  );
  await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: "Udgav holdformat til alle steder", detail: name }).catch(() => {});
  return { id };
}

export async function retireFormat(userId: string, id: string) {
  if (!(await canPublish(userId))) throw new FormatError("Kun administratorer kan fjerne holdformater.");
  const p = await ensureProfile(userId);
  const sql = await getSql();
  const r = await sql.query<{ name: string }>(`update hold_formats set active = false, updated_by = $2, updated_at = now() where id = $1 returning name`, [clip(id, 40), userId]);
  if (!r[0]) throw new FormatError("Formatet findes ikke.");
  await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: "Fjernede holdformat fra alle steder", detail: r[0].name }).catch(() => {});
}
