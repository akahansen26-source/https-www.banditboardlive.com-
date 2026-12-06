/** Klubbernes egne scoreboard-designs (én eller flere pr. sportsgren). */
import { randomBytes } from "node:crypto";
import { getSql } from "@/lib/db";
import { ensureProfile } from "@/lib/board-store.server";
import { canOpenBoard } from "@/lib/roles";
import { writeAudit } from "@/lib/audit.server";
import { SPORTS } from "./catalog.ts";
import { THEMES, themeForSport, type SportTheme, type ThemePattern } from "./themes.ts";

export type OwnDesign = SportTheme & { own: true; sportId: string; isDefault: boolean; bgImage?: string; logo?: string; updatedAt?: string };

const MAX_DESIGNS_PER_SPORT = 20;
const MAX_BG = 900_000; // tegn i data-URL (~650 KB billede)
const MAX_LOGO = 250_000;
const PATTERNS = new Set<string>([...new Set(THEMES.map((t) => t.pattern))]);
const SPORT_IDS = new Set(SPORTS.map((s) => s.id));
const COLOR = /^#[0-9a-fA-F]{6}$/;

export class DesignError extends Error {}

type Row = { id: string; owner_id: string; sport_id: string; name: string; data: string; bg: string; logo: string; is_default: boolean; updated_at: unknown };

const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const color = (v: unknown, fb: string) => (typeof v === "string" && COLOR.test(v) ? v.toLowerCase() : fb);
const img = (v: unknown, max: number) => {
  if (typeof v !== "string" || !v) return "";
  if (!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v)) throw new DesignError("Billedet skal være PNG, JPG, WebP eller GIF.");
  if (v.length > max) throw new DesignError("Billedet er for stort. Brug et mindre billede.");
  return v;
};

/** Gør brugerens input til et gyldigt design (ukendte felter smides væk). */
export function cleanDesign(sportId: string, input: Record<string, unknown>) {
  const base = themeForSport(sportId);
  const bg = Array.isArray(input.bg) ? input.bg : [];
  const pattern = typeof input.pattern === "string" && PATTERNS.has(input.pattern) ? (input.pattern as ThemePattern) : base.pattern;
  return {
    name: clip(input.name, 60) || "Eget design",
    data: {
      pattern,
      bg: [color(bg[0], base.bg[0]), color(bg[1], base.bg[1]), color(bg[2], base.bg[2])] as [string, string, string],
      accent: color(input.accent, base.accent),
      accent2: color(input.accent2, base.accent2),
      text: color(input.text, base.text),
      scoreBg: color(input.scoreBg, base.scoreBg),
      scoreText: color(input.scoreText, base.scoreText),
      icon: clip(input.icon, 8) || base.icon,
    },
  };
}

function toDesign(r: Row, withImages = true): OwnDesign {
  let d: Record<string, unknown> = {};
  try { d = JSON.parse(r.data) as Record<string, unknown>; } catch { d = {}; }
  const c = cleanDesign(r.sport_id, { ...d, name: r.name });
  const light = c.data.text.toLowerCase() !== "#ffffff";
  return {
    id: r.id, name: c.name, own: true, sportId: r.sport_id, isDefault: Boolean(r.is_default), ...c.data,
    sub: light ? "rgba(17,24,39,.7)" : "rgba(255,255,255,.75)",
    bgImage: withImages ? r.bg || undefined : r.bg ? "1" : undefined,
    logo: withImages ? r.logo || undefined : r.logo ? "1" : undefined,
    updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at ?? ""),
  };
}

async function requireDesigner(userId: string) {
  const p = await ensureProfile(userId);
  if (!canOpenBoard(p.role)) throw new DesignError("Egne designs kræver Pro.");
  return p;
}

export async function listMyDesigns(userId: string, sportId?: string): Promise<OwnDesign[]> {
  await requireDesigner(userId);
  const sql = await getSql();
  const rows = sportId
    ? await sql.query<Row>(`select * from sport_designs where owner_id = $1 and sport_id = $2 order by updated_at desc`, [userId, sportId])
    : await sql.query<Row>(`select * from sport_designs where owner_id = $1 order by sport_id, updated_at desc`, [userId]);
  return rows.map((r) => toDesign(r));
}

export async function saveMyDesign(userId: string, input: Record<string, unknown>): Promise<OwnDesign> {
  const p = await requireDesigner(userId);
  const sportId = clip(input.sportId, 40);
  if (!SPORT_IDS.has(sportId)) throw new DesignError("Ukendt sportsgren.");
  const c = cleanDesign(sportId, input);
  const bg = img(input.bgImage, MAX_BG);
  const logo = img(input.logo, MAX_LOGO);
  const sql = await getSql();
  const id = clip(input.id, 40);
  if (id) {
    const r = await sql.query<Row>(`update sport_designs set name = $3, data = $4, bg = $5, logo = $6, updated_at = now() where id = $1 and owner_id = $2 returning *`, [id, userId, c.name, JSON.stringify(c.data), bg, logo]);
    if (!r[0]) throw new DesignError("Designet findes ikke.");
    await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: "Rettede eget scoreboard-design", detail: `${sportId}: ${c.name}` }).catch(() => {});
    return toDesign(r[0]);
  }
  const n = await sql.query<{ n: number }>(`select count(*)::int as n from sport_designs where owner_id = $1 and sport_id = $2`, [userId, sportId]);
  if ((n[0]?.n ?? 0) >= MAX_DESIGNS_PER_SPORT) throw new DesignError(`Højst ${MAX_DESIGNS_PER_SPORT} designs pr. sportsgren. Slet et gammelt først.`);
  const hasDefault = await sql.query<{ id: string }>(`select id from sport_designs where owner_id = $1 and sport_id = $2 and is_default`, [userId, sportId]);
  const newId = "sd_" + randomBytes(9).toString("base64url");
  const r = await sql.query<Row>(
    `insert into sport_designs (id, owner_id, sport_id, name, data, bg, logo, is_default) values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
    [newId, userId, sportId, c.name, JSON.stringify(c.data), bg, logo, hasDefault.length === 0],
  );
  await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: "Lavede eget scoreboard-design", detail: `${sportId}: ${c.name}` }).catch(() => {});
  return toDesign(r[0]);
}

export async function deleteMyDesign(userId: string, id: string) {
  const p = await requireDesigner(userId);
  const sql = await getSql();
  const r = await sql.query<Row>(`delete from sport_designs where id = $1 and owner_id = $2 returning *`, [clip(id, 40), userId]);
  if (!r[0]) throw new DesignError("Designet findes ikke.");
  await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: "Slettede eget scoreboard-design", detail: `${r[0].sport_id}: ${r[0].name}` }).catch(() => {});
}

/** Vælg hvilket design kontoens kampe i sportsgrenen bruger (null = sportens eget). */
export async function setDefaultDesign(userId: string, sportId: string, id: string | null) {
  await requireDesigner(userId);
  const sql = await getSql();
  await sql.query(`update sport_designs set is_default = false where owner_id = $1 and sport_id = $2 and is_default`, [userId, sportId]);
  if (id) {
    const r = await sql.query<{ id: string }>(`update sport_designs set is_default = true where id = $1 and owner_id = $2 and sport_id = $3 returning id`, [clip(id, 40), userId, sportId]);
    if (!r[0]) throw new DesignError("Designet findes ikke.");
  }
}

/** Ét design til forhåndsvisning (designs er ikke hemmelige – id'et er tilfældigt). */
export async function readDesign(id: string): Promise<OwnDesign | null> {
  const sql = await getSql();
  const r = await sql.query<Row>(`select * from sport_designs where id = $1`, [clip(id, 40)]);
  return r[0] ? toDesign(r[0]) : null;
}

/** Det egne design, en kamps OBS-link skal bruge – eller null (så bruges sportens/regelsættets design). */
export async function designForMatch(matchId: string, key?: string): Promise<OwnDesign | null> {
  const sql = await getSql();
  const m = (await sql.query<{ owner_id: string; sport_id: string; is_public: boolean; view_key: string; rules_snapshot: string }>(
    `select owner_id, sport_id, is_public, view_key, rules_snapshot from sport_matches where id = $1`, [clip(matchId, 40)],
  ))[0];
  if (!m || (!m.is_public && !(key && key === m.view_key))) return null;
  let rules: Record<string, unknown> = {};
  try { rules = JSON.parse(m.rules_snapshot) as Record<string, unknown>; } catch { rules = {}; }
  const choice = rules.obsTheme;
  if (choice && choice !== "auto" && choice !== "eget") return null; // regelsættet har valgt et bestemt standarddesign
  const r = await sql.query<Row>(`select * from sport_designs where owner_id = $1 and sport_id = $2 and is_default`, [m.owner_id, m.sport_id]);
  return r[0] ? toDesign(r[0]) : null;
}
