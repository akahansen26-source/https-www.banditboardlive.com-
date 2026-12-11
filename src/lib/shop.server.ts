/**
 * Butik: varer, billeder og om butikken er åben.
 * Låst som betaling: mens shop_settings.mode = 'off', ser kun administratorer (MANAGE_SETTINGS) butikken.
 */
import { randomBytes } from "node:crypto";
import { getSql } from "@/lib/db";
import { ensureProfile } from "@/lib/board-store.server";
import { hasPermission } from "@/lib/roles";
import { writeAudit } from "@/lib/audit.server";
import { MAX_IMAGES, MAX_IMAGE_CHARS, OPEN_STATUSES, REQUEST_KINDS, REQUEST_STATUS, isStock, parseKr, slugify, type RequestKind, type ShopInput, type ShopProduct, type ShopPublic, type ShopRequest, type ShopRequestInput, type StockRow } from "@/lib/shop-shared";
import { getFxRates } from "@/lib/fx.server";

export class ShopError extends Error {}

type Row = {
  id: string; slug: string; title: string; summary: string; body: string; category: string;
  price_ore: number | null; before_ore: number | null; stock_status: string; stock_qty: number | null; delivery: string;
  specs: string; featured: boolean; published: boolean; sort: number; updated_at: unknown; pro_months: number | null; loan_days: number | null;
};
type Img = { id: string; product_id: string; sort: number; created_at: unknown };

const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const ts = (v: unknown) => (v instanceof Date ? v.getTime() : Date.parse(String(v ?? "")) || 0);
const newId = () => randomBytes(9).toString("base64url");

async function isAdmin(userId: string | null) {
  if (!userId) return false;
  const p = await ensureProfile(userId).catch(() => null);
  return Boolean(p && hasPermission(p.role, "MANAGE_SETTINGS"));
}

async function requireAdmin(userId: string) {
  const p = await ensureProfile(userId);
  if (!hasPermission(p.role, "MANAGE_SETTINGS")) throw new ShopError("Kun administratorer kan ændre butikken.");
  return p;
}

async function readSettings() {
  const sql = await getSql();
  const r = (await sql<{ mode: string; intro: string }>`select mode, intro from shop_settings where id = 1`)[0];
  return { mode: (r?.mode === "on" ? "on" : "off") as "on" | "off", intro: r?.intro ?? "" };
}

function parseSpecs(s: string): [string, string][] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x) => Array.isArray(x)).map((x) => [String(x[0] ?? ""), String(x[1] ?? "")] as [string, string]) : [];
  } catch {
    return [];
  }
}

function toProduct(r: Row, imgs: Img[]): ShopProduct {
  const mine = imgs.filter((i) => i.product_id === r.id).sort((a, b) => a.sort - b.sort);
  return {
    id: r.id, slug: r.slug, title: r.title, summary: r.summary, body: r.body, category: r.category,
    priceOre: r.price_ore == null ? null : Number(r.price_ore), beforeOre: r.before_ore == null ? null : Number(r.before_ore),
    stockStatus: isStock(r.stock_status) ? r.stock_status : "in_stock", stockQty: r.stock_qty == null ? null : Number(r.stock_qty),
    delivery: r.delivery, specs: parseSpecs(r.specs), featured: Boolean(r.featured), published: Boolean(r.published), sort: Number(r.sort) || 0,
    images: mine.map((i) => `/api/butik/billede/${i.id}?v=${ts(i.created_at)}`), imageIds: mine.map((i) => i.id),
    updatedAt: new Date(ts(r.updated_at) || Date.now()).toISOString(),
    proMonths: r.pro_months == null ? null : Number(r.pro_months), loanDays: r.loan_days == null ? null : Number(r.loan_days),
  };
}

async function loadProducts(onlyPublished: boolean): Promise<ShopProduct[]> {
  const sql = await getSql();
  const rows = await sql.query<Row>(
    `select id, slug, title, summary, body, category, price_ore, before_ore, stock_status, stock_qty, delivery, specs, featured, published, sort, updated_at, pro_months, loan_days
     from shop_products ${onlyPublished ? "where published = true" : ""} order by featured desc, sort asc, title asc`,
  );
  if (!rows.length) return [];
  const ph = rows.map((_, i) => `$${i + 1}`).join(",");
  const imgs = await sql.query<Img>(`select id, product_id, sort, created_at from shop_images where product_id in (${ph})`, rows.map((r) => r.id));
  return rows.map((r) => toProduct(r, imgs));
}

/* ---------------------------------------------------------------- offentligt ---------------------------------------------------------------- */

/** Kun om butikken er åben – til menuen. */
export async function shopMode(): Promise<"on" | "off"> {
  return (await readSettings()).mode;
}

export async function shopPublic(userId: string | null): Promise<ShopPublic> {
  const s = await readSettings();
  const admin = await isAdmin(userId);
  const visible = s.mode === "on" || admin;
  return {
    mode: s.mode,
    previewOnly: visible && s.mode !== "on",
    visible,
    intro: s.intro,
    // Administratorer ser også kladder, så de kan se, hvordan de kommer til at stå.
    products: visible ? await loadProducts(!admin) : [],
    fx: visible ? await getFxRates().catch(() => null) : null,
  };
}

export async function shopProduct(userId: string | null, slug: string): Promise<{ product: ShopProduct | null; previewOnly: boolean; visible: boolean; fx: Awaited<ReturnType<typeof getFxRates>> }> {
  const s = await readSettings();
  const admin = await isAdmin(userId);
  const visible = s.mode === "on" || admin;
  if (!visible) return { product: null, previewOnly: false, visible: false, fx: null };
  const p = (await loadProducts(!admin)).find((x) => x.slug === clip(slug, 80)) ?? null;
  return { product: p, previewOnly: s.mode !== "on", visible, fx: await getFxRates().catch(() => null) };
}

export async function shopImage(id: string): Promise<{ type: string; body: Buffer } | null> {
  const sql = await getSql();
  const r = (await sql.query<{ data: string; published: boolean }>(
    `select i.data, p.published from shop_images i join shop_products p on p.id = i.product_id where i.id = $1`, [clip(id, 40)],
  ))[0];
  if (!r) return null;
  // Billeder af kladder og varer i en lukket butik er ikke hemmelige nok til at kræve login – adressen er tilfældig.
  const m = r.data.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  return m ? { type: m[1], body: Buffer.from(m[2], "base64") } : null;
}

/* ---------------------------------------------------------------- administration ---------------------------------------------------------------- */

export async function shopAdmin(userId: string) {
  await requireAdmin(userId);
  const s = await readSettings();
  const requests = await loadRequests();
  const products = await loadProducts(false);
  const stock: StockRow[] = products.map((p) => {
    const mine = requests.filter((r) => r.productId === p.id);
    return {
      productId: p.id,
      inquiries: mine.filter((r) => r.kind === "inquiry" && r.status === "new").length,
      waiting: mine.filter((r) => r.kind === "notify" && r.status === "new").length,
      loansOpen: mine.filter((r) => r.kind === "loan" && (r.status === "new" || r.status === "approved")).length,
      loansOut: mine.filter((r) => r.kind === "loan" && r.status === "out").length,
    };
  });
  return { ...s, products, requests, stock };
}

export async function saveShopSettings(userId: string, input: { mode: "on" | "off"; intro: string }) {
  const p = await requireAdmin(userId);
  const before = await readSettings();
  const sql = await getSql();
  await sql.query(`update shop_settings set mode = $1, intro = $2, updated_at = now() where id = 1`, [input.mode === "on" ? "on" : "off", clip(input.intro, 2000)]);
  await writeAudit({
    actorId: userId, actorName: p.accountName || p.email, actorRole: p.role,
    action: before.mode !== input.mode ? (input.mode === "on" ? "Åbnede butikken" : "Lukkede butikken") : "Gemte butikkens tekst",
  });
  return readSettings();
}

async function uniqueSlug(base: string, selfId: string | null): Promise<string> {
  const sql = await getSql();
  let slug = slugify(base);
  for (let i = 2; i < 100; i++) {
    const hit = (await sql.query<{ id: string }>(`select id from shop_products where slug = $1`, [slug]))[0];
    if (!hit || hit.id === selfId) return slug;
    slug = `${slugify(base).slice(0, 55)}-${i}`;
  }
  return `${slugify(base).slice(0, 50)}-${newId().slice(0, 6)}`;
}

export async function saveShopProduct(userId: string, input: ShopInput): Promise<ShopProduct> {
  const p = await requireAdmin(userId);
  const title = clip(input.title, 120);
  if (!title) throw new ShopError("Skriv et navn på varen.");
  const price = parseKr(input.priceKr);
  const before = parseKr(input.beforeKr);
  if (Number.isNaN(price) || Number.isNaN(before)) throw new ShopError("Prisen skal være et tal, fx 2499 eller 2.499,95.");
  const qtyText = clip(input.stockQty, 9);
  const qty = qtyText === "" ? null : Number(qtyText);
  if (qty !== null && (!Number.isInteger(qty) || qty < 0)) throw new ShopError("Antal på lager skal være et helt tal.");
  if (!isStock(input.stockStatus)) throw new ShopError("Vælg en lagerstatus.");
  const images = (input.images ?? []).slice(0, MAX_IMAGES);
  for (const im of images) {
    if (im.startsWith("id:")) continue;
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(im)) throw new ShopError("Billeder skal være JPG, PNG eller WebP.");
    if (im.length > MAX_IMAGE_CHARS) throw new ShopError("Et af billederne er for stort.");
  }
  const intOrNull = (v: string, max: number, what: string) => {
    const t = clip(v, 6);
    if (!t) return null;
    const n = Number(t);
    if (!Number.isInteger(n) || n < 1 || n > max) throw new ShopError(`${what} skal være et helt tal mellem 1 og ${max}.`);
    return n;
  };
  const proMonths = intOrNull(input.proMonths, 60, "Antal måneder Pro");
  const loanDays = intOrNull(input.loanDays, 90, "Antal lånedage");
  const specs = (input.specs ?? []).slice(0, 40).map(([k, v]) => [clip(k, 60), clip(v, 200)]).filter(([k]) => k);

  const sql = await getSql();
  const existing = input.id ? (await sql.query<{ id: string }>(`select id from shop_products where id = $1`, [clip(input.id, 40)]))[0] : null;
  const id = existing?.id ?? newId();
  const slug = await uniqueSlug(clip(input.slug, 80) || title, existing?.id ?? null);
  const vals = [
    id, slug, title, clip(input.summary, 300), clip(input.body, 8000), clip(input.category, 60), price, before,
    input.stockStatus, qty, clip(input.delivery, 120), JSON.stringify(specs), input.featured === true, input.published === true,
    Math.max(-999, Math.min(999, Math.round(Number(input.sort) || 0))), userId, proMonths, loanDays,
  ];
  if (existing) {
    await sql.query(
      `update shop_products set slug=$2, title=$3, summary=$4, body=$5, category=$6, price_ore=$7, before_ore=$8, stock_status=$9, stock_qty=$10,
       delivery=$11, specs=$12, featured=$13, published=$14, sort=$15, updated_by=$16, pro_months=$17, loan_days=$18, updated_at=now() where id=$1`, vals,
    );
  } else {
    await sql.query(
      `insert into shop_products (id, slug, title, summary, body, category, price_ore, before_ore, stock_status, stock_qty, delivery, specs, featured, published, sort, updated_by, pro_months, loan_days)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`, vals,
    );
  }

  // Billeder: behold dem, der stadig er med (i den nye rækkefølge), tilføj nye, slet resten.
  const keep = images.filter((x) => x.startsWith("id:")).map((x) => x.slice(3));
  const old = await sql.query<{ id: string }>(`select id from shop_images where product_id = $1`, [id]);
  const drop = old.map((o) => o.id).filter((x) => !keep.includes(x));
  for (const d of drop) await sql.query(`delete from shop_images where id = $1 and product_id = $2`, [d, id]);
  for (let i = 0; i < images.length; i++) {
    const im = images[i];
    if (im.startsWith("id:")) await sql.query(`update shop_images set sort = $2 where id = $1 and product_id = $3`, [im.slice(3), i, id]);
    else await sql.query(`insert into shop_images (id, product_id, data, sort) values ($1, $2, $3, $4)`, [newId(), id, im, i]);
  }

  await writeAudit({
    actorId: userId, actorName: p.accountName || p.email, actorRole: p.role,
    action: existing ? "Rettede vare i butikken" : "Oprettede vare i butikken", detail: title,
  });
  const out = (await loadProducts(false)).find((x) => x.id === id);
  if (!out) throw new ShopError("Varen kunne ikke gemmes.");
  return out;
}

export async function deleteShopProduct(userId: string, id: string) {
  const p = await requireAdmin(userId);
  const sql = await getSql();
  const r = (await sql.query<{ title: string }>(`delete from shop_products where id = $1 returning title`, [clip(id, 40)]))[0];
  if (!r) throw new ShopError("Varen findes ikke.");
  await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: "Slettede vare i butikken", detail: r.title });
}

/* ---------------------------------------------------------------- forespørgsler ---------------------------------------------------------------- */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const iso = (v: unknown) => (v == null ? null : new Date(ts(v)).toISOString());

type ReqRow = {
  id: string; product_id: string | null; product_title: string; kind: string; status: string; name: string; email: string; phone: string;
  venue: string; city: string; message: string; start_date: string; quantity: number | null; ticket_code: string; out_at: unknown; due_at: unknown; created_at: unknown;
};

async function loadRequests(): Promise<ShopRequest[]> {
  const sql = await getSql();
  const rows = await sql.query<ReqRow>(
    `select id, product_id, product_title, kind, status, name, email, phone, venue, city, message, start_date, quantity, ticket_code, out_at, due_at, created_at
     from shop_requests order by created_at desc limit 500`,
  );
  return rows.map((r) => ({
    id: r.id, productId: r.product_id, productTitle: r.product_title, kind: (REQUEST_KINDS as readonly string[]).includes(r.kind) ? (r.kind as RequestKind) : "inquiry",
    status: r.status, name: r.name, email: r.email, phone: r.phone, venue: r.venue, city: r.city, message: r.message, startDate: r.start_date,
    quantity: r.quantity == null ? null : Number(r.quantity), ticketCode: r.ticket_code, outAt: iso(r.out_at), dueAt: iso(r.due_at), createdAt: iso(r.created_at) ?? "",
  }));
}

/** En kunde spørger, vil have besked, eller vil låne. Køb og lån bliver også til en supportsag, så de kan besvares som andre sager. */
export async function createShopRequest(user: { id: string; email: string | null } | null, input: ShopRequestInput) {
  if (clip(input.company, 80)) throw new ShopError("Beskeden kunne ikke sendes.");
  const kind = input.kind;
  if (!(REQUEST_KINDS as readonly string[]).includes(kind)) throw new ShopError("Ukendt forespørgsel.");
  const s = await readSettings();
  const admin = await isAdmin(user?.id ?? null);
  const product = (await loadProducts(!admin)).find((p) => p.id === clip(input.productId, 40));
  if (!product || (s.mode !== "on" && !admin)) throw new ShopError("Varen findes ikke.");

  const email = clip(input.email, 160).toLowerCase();
  const name = clip(input.name, 120);
  const phone = clip(input.phone, 40);
  const venue = clip(input.venue, 120);
  const city = clip(input.city, 80);
  const message = clip(input.message, 2000);
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(clip(input.startDate, 10)) ? clip(input.startDate, 10) : "";
  const qtyText = clip(input.quantity, 4);
  const quantity = qtyText ? Math.max(1, Math.min(999, Math.round(Number(qtyText)) || 1)) : null;
  if (!EMAIL.test(email)) throw new ShopError("Skriv en gyldig e-mailadresse.");
  if (kind !== "notify" && !name) throw new ShopError("Skriv dit navn.");
  if (kind === "loan" && !venue) throw new ShopError("Skriv navnet på stedet eller klubben.");
  if (kind === "loan" && !product.loanDays) throw new ShopError("Varen kan ikke lånes.");
  if (kind === "notify" && product.stockStatus !== "sold_out" && product.stockStatus !== "coming") throw new ShopError("Varen kan allerede bestilles.");
  if (kind === "inquiry" && product.stockStatus === "sold_out") throw new ShopError("Varen er udsolgt – bed om at få besked i stedet.");

  const { hitRate, createTicket } = await import("./support.server");
  await hitRate(`shop:${kind}:${email}`, kind === "notify" ? 10 : 5);
  const sql = await getSql();

  if (kind === "notify") {
    const dup = (await sql.query<{ id: string }>(
      `select id from shop_requests where kind = 'notify' and status = 'new' and product_id = $1 and email = $2`, [product.id, email],
    ))[0];
    if (dup) return { ok: true as const, already: true, code: "" };
  }

  let code = "";
  let token = "";
  if (kind !== "notify") {
    const lines = [
      `Vare: ${product.title}`,
      kind === "loan" ? `Ønsker at låne og teste i ${product.loanDays} dage` : quantity ? `Antal: ${quantity}` : "",
      venue ? `Sted/klub: ${venue}` : "", city ? `By: ${city}` : "", phone ? `Telefon: ${phone}` : "",
      startDate ? `Ønsket start: ${startDate}` : "", "", message,
    ].filter((l, i) => l || i === 6);
    const t = await createTicket(
      {
        name, email, category: kind === "loan" ? "Lån af udstyr" : "Køb af udstyr",
        subject: `${kind === "loan" ? "Lån" : product.stockStatus === "coming" ? "Forudbestilling" : "Bestilling"}: ${product.title}`.slice(0, 160),
        message: lines.join("\n").trim().padEnd(8, "."),
      },
      user,
    );
    code = t.code;
    token = t.token;
  }

  await sql.query(
    `insert into shop_requests (id, product_id, product_title, kind, name, email, phone, venue, city, message, start_date, quantity, user_id, ticket_code, ticket_token)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [newId(), product.id, product.title, kind, name, email, phone, venue, city, message, startDate, quantity, user?.id ?? null, code, token],
  );
  return { ok: true as const, already: false, code, token };
}

export async function updateShopRequest(userId: string, input: { id: string; status: string }) {
  const p = await requireAdmin(userId);
  const sql = await getSql();
  const r = (await sql.query<{ kind: string; product_id: string | null; product_title: string; email: string }>(
    `select kind, product_id, product_title, email from shop_requests where id = $1`, [clip(input.id, 40)],
  ))[0];
  if (!r) throw new ShopError("Forespørgslen findes ikke.");
  const allowed = REQUEST_STATUS[(r.kind as RequestKind)] ?? [];
  if (!allowed.some((x) => x.id === input.status)) throw new ShopError("Ukendt status.");
  if (r.kind === "loan" && input.status === "out") {
    const days = r.product_id ? Number((await sql.query<{ loan_days: number | null }>(`select loan_days from shop_products where id = $1`, [r.product_id]))[0]?.loan_days) || 14 : 14;
    await sql.query(`update shop_requests set status = 'out', out_at = now(), due_at = now() + ($2 || ' days')::interval, updated_at = now() where id = $1`, [clip(input.id, 40), String(days)]);
  } else {
    await sql.query(`update shop_requests set status = $2, updated_at = now() where id = $1`, [clip(input.id, 40), input.status]);
  }
  await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: "Ændrede status på forespørgsel i butikken", detail: `${r.product_title} · ${input.status}` });
}

/** Markér alle, der venter på besked om en vare, som underrettet. */
export async function markNotified(userId: string, productId: string) {
  const p = await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql.query<{ id: string }>(
    `update shop_requests set status = 'notified', updated_at = now() where kind = 'notify' and status = 'new' and product_id = $1 returning id`, [clip(productId, 40)],
  );
  await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: "Gav besked om vare på lager", detail: `${rows.length} personer` });
  return rows.length;
}

export async function deleteShopRequest(userId: string, id: string) {
  const p = await requireAdmin(userId);
  const sql = await getSql();
  await sql.query(`delete from shop_requests where id = $1`, [clip(id, 40)]);
  await writeAudit({ actorId: userId, actorName: p.accountName || p.email, actorRole: p.role, action: "Slettede forespørgsel i butikken" });
}

export { OPEN_STATUSES };
