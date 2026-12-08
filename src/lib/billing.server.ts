import { getFxRates } from "./fx.server";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { getRequest } from "@tanstack/react-start/server";
import { getSql } from "@/lib/db";
import { env } from "@/lib/env.server";
import { hasPermission } from "@/lib/roles";
import { ensureProfile, type Profile } from "@/lib/board-store.server";
import { writeAudit } from "@/lib/audit.server";
import {
  ACCESS_STATUSES,
  PERIOD_LABEL,
  PERIOD_MONTHS,
  PERIODS,
  PLAN_LABEL,
  STATUS_LABEL,
  AGREEMENT_KINDS,
  AGREEMENT_LABEL,
  isPeriod,
  type AgreementRow,
  type AgreementTerms,
  type BillingMode,
  type BillingPublic,
  type Coupon,
  type MySubscription,
  type PaidPlan,
  type PayMethod,
  type Period,
  type PriceRow,
  type ProviderKind,
} from "@/lib/billing-shared";

/*
 * Betaling via Revolut Merchant API.
 * - Kort: rigtigt abonnement (Revolut Subscriptions API). Revolut trækker automatisk hver periode.
 * - Forudbetalt: én betaling for en periode (Apple Pay, Google Pay eller kort) uden automatisk fornyelse.
 * Rettigheder gives ud fra tabellen subscriptions (se board-store.server.ts).
 */

const PAID_SOURCES = ["revolut", "prepaid"];

/* ---------- indstillinger ---------- */

type Settings = {
  mode: BillingMode;
  vat: boolean;
  trialDays: number;
  webhookId: string;
  webhookSecret: string;
  webhookKey: string;
  lastSyncAt: string;
};

async function readSettings(): Promise<Settings> {
  const sql = await getSql();
  const rows = await sql<{
    mode: string; vat: boolean; trial_days: number; revolut_webhook_id: string; revolut_webhook_secret: string;
    revolut_webhook_key: string; last_sync_at: string | Date | null;
  }>`
    select mode, vat, trial_days, revolut_webhook_id, revolut_webhook_secret, revolut_webhook_key, last_sync_at
    from billing_settings where id = 1
  `;
  const r = rows[0];
  return {
    mode: r?.mode === "on" ? "on" : "off",
    vat: r ? Boolean(r.vat) : true,
    trialDays: Number(r?.trial_days ?? 0),
    webhookId: r?.revolut_webhook_id ?? "",
    webhookSecret: r?.revolut_webhook_secret ?? "",
    webhookKey: r?.revolut_webhook_key ?? "",
    lastSyncAt: iso(r?.last_sync_at ?? null),
  };
}

async function readPrices(): Promise<(PriceRow & { variationId: string; variationKey: string })[]> {
  const sql = await getSql();
  const rows = await sql<{ plan: string; period: string; amount_ore: number; active: boolean; revolut_variation_id: string; revolut_variation_key: string }>`
    select plan, period, amount_ore, active, revolut_variation_id, revolut_variation_key from billing_prices where plan = 'pro'
  `;
  return rows
    .filter((r) => isPeriod(r.period))
    .map((r) => ({
      plan: "pro" as PaidPlan,
      period: r.period as Period,
      amountOre: Number(r.amount_ore),
      active: Boolean(r.active),
      variationId: r.revolut_variation_id ?? "",
      variationKey: r.revolut_variation_key ?? "",
    }))
    .sort((a, b) => PERIODS.indexOf(a.period) - PERIODS.indexOf(b.period));
}

function publicPrices(rows: Awaited<ReturnType<typeof readPrices>>): PriceRow[] {
  return rows.map(({ plan, period, amountOre, active }) => ({ plan, period, amountOre, active }));
}

function isBillingAdmin(profile: Profile) {
  return hasPermission(profile.role, "MANAGE_SETTINGS");
}

/** Beløb kunden betaler (med 25 % moms, hvis moms er slået til). */
function gross(amountOre: number, vat: boolean) {
  return vat ? Math.round(amountOre * 1.25) : amountOre;
}

/* ---------- Revolut Merchant API ---------- */

function revolutKey() {
  return env("REVOLUT_SECRET_KEY") ?? "";
}

export function providerKind(): ProviderKind {
  if (!revolutKey()) return "none";
  return env("REVOLUT_MODE") === "live" ? "live" : "sandbox";
}

function revolutBase() {
  const override = env("REVOLUT_API_BASE");
  if (override) return override.replace(/\/$/, "");
  return providerKind() === "live" ? "https://merchant.revolut.com/api" : "https://sandbox-merchant.revolut.com/api";
}

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function revolut(path: string, init: { method?: string; body?: unknown; idempotent?: boolean } = {}): Promise<Obj> {
  const key = revolutKey();
  if (!key) throw new Error("Revolut er ikke sat op endnu.");
  const headers: Record<string, string> = {
    authorization: `Bearer ${key}`,
    "revolut-api-version": "2026-10-06",
    accept: "application/json",
  };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.idempotent) headers["idempotency-key"] = randomUUID();
  const res = await fetch(`${revolutBase()}${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 204) return {};
  const json = (await res.json().catch(() => ({}))) as Obj;
  if (!res.ok) {
    console.error("[billing] Revolut", path, res.status, json?.message ?? json?.code);
    throw new Error(`Betalingen kunne ikke gennemføres hos Revolut: ${json?.message || res.status}`);
  }
  return json;
}

const CYCLE: Record<Period, string> = { month: "P1M", quarter: "P3M", halfyear: "P6M", year: "P1Y" };

/**
 * Revolut-plan for en periode og pris. Planer genbruges (cache i revolut_variations) og oprettes,
 * når prisen ændres. Med rabat kun på første betaling får planen to faser: rabat ×1, derefter fuld pris.
 */
async function ensureVariation(period: Period, amountGross: number, firstGross?: number) {
  const first = firstGross !== undefined && firstGross !== amountGross ? firstGross : undefined;
  const tag = `${providerKind()}:${revolutKey().slice(-6)}:${period}:${amountGross}${first !== undefined ? `:first${first}` : ""}`;
  const sql = await getSql();
  const cached = await sql<{ variation_id: string }>`select variation_id from revolut_variations where tag = ${tag}`;
  if (cached[0]?.variation_id) return cached[0].variation_id;
  const phases = first !== undefined
    ? [
        { ordinal: 1, cycle_duration: CYCLE[period], cycle_count: 1, amount: first, currency: "DKK" },
        { ordinal: 2, cycle_duration: CYCLE[period], amount: amountGross, currency: "DKK" },
      ]
    : [{ ordinal: 1, cycle_duration: CYCLE[period], amount: amountGross, currency: "DKK" }];
  const plan = await revolut("/subscription-plans", {
    body: { name: `BanditBoard Live ${PLAN_LABEL.pro} – ${PERIOD_LABEL[period]}`, variations: [{ phases }] },
  });
  const id = String(plan.variations?.[0]?.id ?? "");
  if (!id) throw new Error("Revolut returnerede ingen plan.");
  await sql`insert into revolut_variations (tag, variation_id) values (${tag}, ${id}) on conflict (tag) do update set variation_id = ${id}`;
  return id;
}

/* ---------- rabatkoder ---------- */

type CouponRow = {
  code: string; percent: number; duration: string; max_uses: number | null; uses: number;
  valid_until: string | Date | null; active: boolean; is_public: boolean; note: string; created_at: string | Date;
};

export function normalizeCode(code: unknown) {
  return String(code ?? "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 32);
}

/** Tjek en rabatkode for en bestemt konto. Kaster en forståelig fejl, hvis den ikke kan bruges. */
async function checkCoupon(rawCode: string, userId: string | null): Promise<Coupon> {
  const code = normalizeCode(rawCode);
  if (!code) throw new Error("Skriv en rabatkode.");
  const sql = await getSql();
  const rows = await sql<CouponRow>`select * from billing_coupons where code = ${code}`;
  const c = rows[0];
  if (!c || !c.active) throw new Error("Rabatkoden findes ikke eller er ikke aktiv.");
  if (c.valid_until && new Date(c.valid_until).getTime() < Date.now()) throw new Error("Rabatkoden er udløbet.");
  if (c.max_uses !== null && c.uses >= c.max_uses) throw new Error("Rabatkoden er brugt op.");
  if (userId) {
    const used = await sql<{ id: number }>`select id from billing_coupon_uses where code = ${code} and user_id = ${userId}`;
    if (used[0]) throw new Error("Du har allerede brugt denne rabatkode.");
  }
  return toCoupon(c);
}

function toCoupon(c: CouponRow): Coupon {
  return {
    code: c.code,
    percent: Number(c.percent),
    duration: c.duration === "forever" ? "forever" : "once",
    maxUses: c.max_uses === null ? null : Number(c.max_uses),
    uses: Number(c.uses),
    validUntil: iso(c.valid_until),
    active: Boolean(c.active),
    isPublic: Boolean(c.is_public),
    note: c.note ?? "",
    createdAt: iso(c.created_at),
  };
}

function discounted(amountOre: number, percent: number) {
  return Math.max(100, Math.round((amountOre * (100 - percent)) / 100));
}

/** Registrér at koden er brugt (kun én gang pr. konto) – kaldes, når betalingen er gennemført. */
async function redeemCoupon(code: string, userId: string, ref: string) {
  if (!code) return;
  const sql = await getSql();
  const rows = await sql<{ id: number }>`
    insert into billing_coupon_uses (code, user_id, ref) values (${code}, ${userId}, ${ref})
    on conflict (code, user_id) do nothing returning id
  `;
  if (rows[0]) {
    await sql`update billing_coupons set uses = uses + 1 where code = ${code}`;
    await logEvent(userId, "coupon_used", code);
  }
}

/** Prøv en rabatkode på prissiden: returnerer procent og varighed. */
export async function previewCoupon(userId: string | null, code: string): Promise<Pick<Coupon, "code" | "percent" | "duration">> {
  const c = await checkCoupon(code, userId);
  return { code: c.code, percent: c.percent, duration: c.duration };
}

/* ---------- abonnementer ---------- */

type SubRow = {
  user_id: string;
  plan: string;
  period: string;
  status: string;
  source: string;
  livemode: boolean;
  amount_ore: number;
  provider_customer_id: string;
  provider_subscription_id: string;
  current_period_end: string | Date | null;
  cancel_at_period_end: boolean;
  updated_at?: string | Date;
};

async function readSub(userId: string): Promise<SubRow | null> {
  const sql = await getSql();
  const rows = await sql<SubRow>`select * from subscriptions where user_id = ${userId}`;
  return rows[0] ?? null;
}

function iso(v: string | Date | null | undefined) {
  if (!v) return "";
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

function hasAccess(row: Pick<SubRow, "status" | "current_period_end"> | null) {
  if (!row) return false;
  if (!(ACCESS_STATUSES as readonly string[]).includes(row.status)) return false;
  if (!row.current_period_end) return true;
  // Lidt luft, så en fornyelse, der er et par timer forsinket, ikke lukker scoreboardet.
  return new Date(row.current_period_end).getTime() > Date.now() - 3 * 24 * 3600 * 1000;
}

/* ---------- klub- og pubaftaler ---------- */

type AgreementDb = { user_id: string; kind: string; amount_ore: number; period: string; payment: string; note: string; active: boolean; created_at: string | Date };

function toTerms(r: AgreementDb): AgreementTerms {
  return {
    kind: (AGREEMENT_KINDS as readonly string[]).includes(r.kind) ? (r.kind as AgreementTerms["kind"]) : "klub",
    amountOre: Number(r.amount_ore),
    period: isPeriod(r.period) ? r.period : "month",
    payment: r.payment === "online" ? "online" : "invoice",
    note: r.note ?? "",
  };
}

async function readAgreement(userId: string): Promise<AgreementTerms | null> {
  const sql = await getSql();
  const rows = await sql<AgreementDb>`select * from billing_agreements where user_id = ${userId} and active = true`;
  return rows[0] ? toTerms(rows[0]) : null;
}

function addMonths(from: Date, months: number): Date {
  const d = new Date(from);
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  // 31. jan + 1 md. → sidste dag i februar (ikke 3. marts)
  if (d.getDate() < day) d.setDate(0);
  return d;
}

async function pendingOrders(userId: string) {
  const sql = await getSql();
  return sql<{ order_id: string; period: string; created_at: string | Date }>`
    select order_id, period, created_at from billing_orders
    where user_id = ${userId} and applied = false and state not in ('cancelled', 'failed')
      and created_at > now() - interval '3 days'
    order by created_at desc
  `;
}

function toMine(row: SubRow | null, pending: boolean, agreement: AgreementTerms | null = null): MySubscription {
  const empty: MySubscription = {
    plan: "basis", period: null, status: "", statusLabel: "", source: "", livemode: false, amountOre: 0,
    currentPeriodEnd: "", cancelAtPeriodEnd: false, hasAccess: false, canCancel: false, autoRenew: false, pendingPayment: pending, agreement,
  };
  if (!row) return empty;
  const access = hasAccess(row);
  const source = (["revolut", "prepaid", "demo", "manual", "trial", "agreement"].includes(row.source) ? row.source : "") as MySubscription["source"];
  return {
    plan: access ? "pro" : "basis",
    period: isPeriod(row.period) ? row.period : null,
    status: row.status,
    statusLabel: STATUS_LABEL[row.status] ?? row.status,
    source,
    livemode: Boolean(row.livemode),
    amountOre: Number(row.amount_ore),
    currentPeriodEnd: iso(row.current_period_end),
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    hasAccess: access,
    canCancel: access && !row.cancel_at_period_end && (source === "revolut" || source === "demo"),
    autoRenew: access && source === "revolut" && !row.cancel_at_period_end,
    pendingPayment: pending || (row.source === "revolut" && row.status === "incomplete"),
    agreement,
  };
}

async function logEvent(userId: string | null, kind: string, detail: string, eventId?: string) {
  const sql = await getSql();
  if (eventId) {
    const rows = await sql<{ id: number }>`
      insert into billing_events (user_id, kind, detail, provider_event_id) values (${userId}, ${kind}, ${detail.slice(0, 1000)}, ${eventId})
      on conflict (provider_event_id) do nothing returning id
    `;
    return rows.length > 0;
  }
  await sql`insert into billing_events (user_id, kind, detail) values (${userId}, ${kind}, ${detail.slice(0, 1000)})`;
  return true;
}

function requestOrigin() {
  const fixed = env("PUBLIC_SITE_URL");
  if (fixed) return fixed.replace(/\/$/, "");
  const request = getRequest();
  if (!request) return "https://www.banditboardlive.com";
  const h = request.headers;
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || new URL(request.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(request.url).origin;
}

const REVOLUT_STATE: Record<string, string> = {
  pending: "incomplete",
  active: "active",
  overdue: "past_due",
  paused: "paused",
  cancelled: "canceled",
  finished: "canceled",
};

/** Hent et abonnement hos Revolut og gem status og periodens slutdato. */
async function syncRevolutSubscription(subscriptionId: string): Promise<string | null> {
  const sql = await getSql();
  const sub = await revolut(`/subscriptions/${encodeURIComponent(subscriptionId)}`);
  const owner = await sql<{ user_id: string; cancel_at_period_end: boolean; coupon: string }>`
    select user_id, cancel_at_period_end, coupon from subscriptions where provider_subscription_id = ${subscriptionId}
  `;
  const userId = owner[0]?.user_id || String(sub.external_reference || "");
  if (!userId) return null;
  let periodEnd: string | null = null;
  if (sub.current_cycle_id) {
    const cycle = await revolut(`/subscriptions/${encodeURIComponent(subscriptionId)}/cycles/${encodeURIComponent(sub.current_cycle_id)}`).catch(() => null);
    if (cycle?.end_date) periodEnd = new Date(cycle.end_date).toISOString();
  }
  let status = REVOLUT_STATE[String(sub.state)] ?? String(sub.state);
  if (sub.trial_end_date && status === "active" && new Date(sub.trial_end_date).getTime() > Date.now()) status = "trialing";
  let cancelAtEnd = Boolean(owner[0]?.cancel_at_period_end) || sub.scheduled_action === "cancel";
  // Opsagt, men der er betalt til periodens udløb: behold adgangen til da.
  if (status === "canceled" && periodEnd && new Date(periodEnd).getTime() > Date.now()) {
    status = "active";
    cancelAtEnd = true;
  }
  await sql`
    update subscriptions set status = ${status}, current_period_end = coalesce(${periodEnd}, current_period_end),
      cancel_at_period_end = ${cancelAtEnd}, livemode = ${providerKind() === "live"}, updated_at = now()
    where user_id = ${userId} and provider_subscription_id = ${subscriptionId}
  `;
  if ((status === "active" || status === "trialing") && owner[0]?.coupon) await redeemCoupon(owner[0].coupon, userId, subscriptionId);
  return userId;
}

/** En gennemført forudbetaling forlænger Pro med perioden – kun én gang pr. ordre. */
async function applyPrepaidOrder(orderId: string, state: string): Promise<string | null> {
  const sql = await getSql();
  const rows = await sql<{ user_id: string; period: string; amount_ore: number; applied: boolean; coupon: string }>`
    select user_id, period, amount_ore, applied, coupon from billing_orders where order_id = ${orderId}
  `;
  const order = rows[0];
  if (!order) return null;
  if (state !== "completed") {
    await sql`update billing_orders set state = ${state}, updated_at = now() where order_id = ${orderId} and applied = false`;
    return order.user_id;
  }
  const claimed = await sql<{ order_id: string }>`
    update billing_orders set state = 'completed', applied = true, updated_at = now()
    where order_id = ${orderId} and applied = false returning order_id
  `;
  if (!claimed[0]) return order.user_id;
  const period: Period = isPeriod(order.period) ? order.period : "month";
  const current = await readSub(order.user_id);
  // Forlæng fra den nuværende udløbsdato, hvis der stadig er tid tilbage.
  const keep = current && hasAccess(current) && current.source !== "revolut" && current.current_period_end
    && new Date(current.current_period_end).getTime() > Date.now();
  const end = keep ? new Date(current!.current_period_end as string | Date) : new Date();
  end.setMonth(end.getMonth() + PERIOD_MONTHS[period]);
  await sql`
    insert into subscriptions (user_id, plan, period, status, source, livemode, amount_ore, current_period_end, cancel_at_period_end, updated_at)
    values (${order.user_id}, 'pro', ${period}, 'active', 'prepaid', ${providerKind() === "live"}, ${order.amount_ore}, ${end.toISOString()}, false, now())
    on conflict (user_id) do update set plan = 'pro', period = ${period}, status = 'active', source = 'prepaid',
      livemode = excluded.livemode, amount_ore = ${order.amount_ore}, current_period_end = ${end.toISOString()},
      cancel_at_period_end = false, provider_subscription_id = '', updated_at = now()
  `;
  await logEvent(order.user_id, "prepaid_paid", `${period} til ${end.toISOString().slice(0, 10)}`);
  await redeemCoupon(order.coupon, order.user_id, orderId);
  return order.user_id;
}

async function syncOrder(orderId: string): Promise<string | null> {
  const order = await revolut(`/orders/${encodeURIComponent(orderId)}`);
  const subId = order.subscription_data?.subscription_id;
  if (subId) return syncRevolutSubscription(String(subId));
  return applyPrepaidOrder(orderId, String(order.state ?? ""));
}

/** Synkronisér én kundes betalinger med Revolut (ved hjemkomst og når siden åbnes). */
async function syncUser(userId: string) {
  if (providerKind() === "none") return;
  const row = await readSub(userId);
  if (row?.source === "revolut" && row.provider_subscription_id) {
    await syncRevolutSubscription(row.provider_subscription_id).catch((e) => console.warn("[billing] sync", e));
  }
  for (const o of await pendingOrders(userId)) {
    await syncOrder(o.order_id).catch((e) => console.warn("[billing] sync order", e));
  }
}

/* ---------- offentlige funktioner ---------- */

export async function billingPublic(userId: string | null): Promise<BillingPublic> {
  const settings = await readSettings();
  const profile = userId ? await ensureProfile(userId).catch(() => null) : null;
  const admin = profile ? isBillingAdmin(profile) : false;
  const agreement = userId ? await readAgreement(userId) : null;
  // En kunde med en aftale kan altid se sin egen pris – også mens betaling er skjult for alle andre.
  const visible = settings.mode === "on" || admin || Boolean(agreement);
  return {
    agreement,
    visible,
    mode: settings.mode,
    previewOnly: visible && settings.mode !== "on",
    admin,
    provider: providerKind(),
    vat: settings.vat,
    trialDays: settings.trialDays,
    prices: visible ? publicPrices(await readPrices()).filter((p) => p.active) : [],
    publicCoupon: visible ? await readPublicCoupon() : null,
    fx: visible ? await getFxRates().catch(() => null) : null,
  };
}

/** Den nyeste offentlige, aktive kode, der stadig kan bruges – vises på prissiden. */
async function readPublicCoupon(): Promise<Pick<Coupon, "code" | "percent" | "duration" | "validUntil"> | null> {
  const sql = await getSql();
  const rows = await sql<CouponRow>`
    select * from billing_coupons where active = true and is_public = true
      and (valid_until is null or valid_until > now()) and (max_uses is null or uses < max_uses)
    order by created_at desc limit 1
  `;
  const c = rows[0];
  return c ? { code: c.code, percent: Number(c.percent), duration: c.duration === "forever" ? "forever" : "once", validUntil: iso(c.valid_until) } : null;
}

export async function mySubscription(userId: string): Promise<MySubscription> {
  const row = await readSub(userId);
  const stale = !row?.updated_at || Date.now() - new Date(row.updated_at).getTime() > 3600 * 1000;
  const pend = await pendingOrders(userId);
  if ((row?.source === "revolut" && stale) || pend.length) await syncUser(userId);
  return toMine(await readSub(userId), (await pendingOrders(userId)).length > 0, await readAgreement(userId));
}

async function guard(userId: string, hasAgreement = false) {
  const [profile, settings] = await Promise.all([ensureProfile(userId), readSettings()]);
  const admin = isBillingAdmin(profile);
  // En pub/klub med en aftale kan altid betale sin aftalte pris.
  if (settings.mode !== "on" && !admin && !hasAgreement) throw new Error("Betaling er ikke åbnet endnu.");
  if (profile.accountStatus === "rejected" || profile.accountStatus === "disabled" || profile.accountStatus === "suspended") {
    throw new Error("Kontoen kan ikke købe abonnement. Kontakt os.");
  }
  return { profile, settings, admin };
}

async function ensureCustomer(userId: string, profile: Profile, current: SubRow | null, period: Period, amountOre: number) {
  if (current?.provider_customer_id) return current.provider_customer_id;
  const c = await revolut("/customers", {
    body: { email: profile.email, full_name: (profile.venueName || profile.accountName || profile.email).slice(0, 100) },
  });
  const customerId = String(c.id);
  const sql = await getSql();
  await sql`
    insert into subscriptions (user_id, status, source, provider_customer_id, period, amount_ore)
    values (${userId}, 'incomplete', 'revolut', ${customerId}, ${period}, ${amountOre})
    on conflict (user_id) do update set provider_customer_id = ${customerId}, updated_at = now()
  `;
  return customerId;
}

export async function startCheckout(userId: string, chosenPeriod: Period, method: PayMethod, couponCode = ""): Promise<{ url: string }> {
  // Klub-/pubaftale: den aftalte pris og periode gælder altid (ingen rabatkoder oven i).
  const agreement = await readAgreement(userId);
  const { profile, settings, admin } = await guard(userId, Boolean(agreement));
  if (agreement?.payment === "invoice") throw new Error("Jeres aftale betales på faktura. Kontakt os, hvis I hellere vil betale online.");
  const period: Period = agreement ? agreement.period : chosenPeriod;
  const price = agreement
    ? { period, amountOre: agreement.amountOre, active: true }
    : (await readPrices()).find((p) => p.period === period && p.active);
  if (!price) throw new Error("Den betalingsperiode findes ikke.");
  const coupon = couponCode && !agreement ? await checkCoupon(couponCode, userId) : null;
  // Pris efter rabat (ekskl. moms). "once" gælder kun første betaling; forudbetaling er altid én betaling.
  const firstNet = coupon ? discounted(price.amountOre, coupon.percent) : price.amountOre;
  const everyNet = coupon && coupon.duration === "forever" ? firstNet : price.amountOre;
  const current = await readSub(userId);
  if (hasAccess(current) && current?.source === "revolut" && !current.cancel_at_period_end) {
    throw new Error("Du har allerede et abonnement, der fornyes automatisk.");
  }
  if (method === "card" && hasAccess(current) && current?.source !== "demo") {
    throw new Error("Du har allerede Pro. Automatisk fornyelse kan slås til, når den nuværende periode udløber.");
  }

  const kind = providerKind();
  if (kind === "none") {
    if (!admin) throw new Error("Betaling er ikke sat op endnu.");
    return { url: `/abonnement?demo=${period}${coupon ? `&kode=${encodeURIComponent(coupon.code)}` : ""}` };
  }
  // Sikkerhed: rigtige nøgler bruges aldrig, mens betaling er skjult.
  if (kind === "live" && settings.mode !== "on" && !agreement) {
    throw new Error("Betaling er slået fra. Med rigtige Revolut-nøgler kan der kun betales, når betaling er slået til.");
  }

  const amountGross = gross(everyNet, settings.vat);
  const firstGross = gross(firstNet, settings.vat);
  const customerId = await ensureCustomer(userId, profile, current, period, everyNet);
  const back = `${requestOrigin()}/abonnement?betaling=ok`;
  const sql = await getSql();

  if (method === "card") {
    // Et gammelt, ubetalt forsøg ryddes op, så kunden ikke ender med to abonnementer.
    if (current?.source === "revolut" && current.status === "incomplete" && current.provider_subscription_id) {
      await revolut(`/subscriptions/${encodeURIComponent(current.provider_subscription_id)}/cancel`, { method: "POST" }).catch(() => undefined);
    }
    const variationId = await ensureVariation(period, amountGross, firstGross);
    const sub = await revolut("/subscriptions", {
      idempotent: true,
      body: {
        plan_variation_id: variationId,
        customer_id: customerId,
        external_reference: userId,
        setup_order_redirect_url: back,
        trial_duration: settings.trialDays > 0 ? `P${settings.trialDays}D` : undefined,
      },
    });
    await sql`
      update subscriptions set provider_subscription_id = ${String(sub.id)}, period = ${period}, amount_ore = ${everyNet},
        status = 'incomplete', source = 'revolut', cancel_at_period_end = false, livemode = ${kind === "live"},
        coupon = ${coupon?.code ?? ""}, updated_at = now()
      where user_id = ${userId}
    `;
    const setup = sub.setup_order_id ? await revolut(`/orders/${encodeURIComponent(sub.setup_order_id)}`) : null;
    if (!setup?.checkout_url) throw new Error("Revolut returnerede ingen betalingsside.");
    await logEvent(userId, "checkout_started", `kort ${period} ${firstGross}${firstGross !== amountGross ? `→${amountGross}` : ""} ${kind}${coupon ? ` ${coupon.code}` : ""}`);
    return { url: String(setup.checkout_url) };
  }

  const order = await revolut("/orders", {
    body: {
      amount: firstGross,
      currency: "DKK",
      description: `BanditBoard Live ${PLAN_LABEL.pro} – ${PERIOD_LABEL[period]}`,
      customer: { id: customerId },
      redirect_url: back,
      metadata: { user_id: userId, period, kind: "prepaid", coupon: coupon?.code ?? "" },
    },
  });
  await sql`
    insert into billing_orders (order_id, user_id, period, amount_ore, gross_ore, state, livemode, coupon)
    values (${String(order.id)}, ${userId}, ${period}, ${firstNet}, ${firstGross}, ${String(order.state ?? "pending")}, ${kind === "live"}, ${coupon?.code ?? ""})
  `;
  await logEvent(userId, "checkout_started", `periode ${period} ${firstGross} ${kind}${coupon ? ` ${coupon.code}` : ""}`);
  return { url: String(order.checkout_url) };
}

/** Når kunden kommer tilbage fra Revolut: hent status med det samme. */
export async function confirmCheckout(userId: string): Promise<MySubscription> {
  await syncUser(userId);
  const sub = await mySubscription(userId);
  if (sub.hasAccess) await logEvent(userId, "checkout_done", sub.source);
  return sub;
}

/** Testbetaling uden Revolut – kun for administratorer, så flowet kan klikkes igennem før Revolut er sat op. */
export async function demoActivate(userId: string, period: Period, couponCode = ""): Promise<MySubscription> {
  const { admin } = await guard(userId);
  if (!admin || providerKind() !== "none") throw new Error("Testbetaling uden Revolut er kun for administratorer, før Revolut er sat op.");
  const base = (await readPrices()).find((p) => p.period === period);
  if (!base) throw new Error("Den betalingsperiode findes ikke.");
  const coupon = couponCode ? await checkCoupon(couponCode, userId) : null;
  const price = { ...base, amountOre: coupon ? discounted(base.amountOre, coupon.percent) : base.amountOre };
  const end = new Date();
  end.setMonth(end.getMonth() + PERIOD_MONTHS[period]);
  const sql = await getSql();
  await sql`
    insert into subscriptions (user_id, plan, period, status, source, amount_ore, current_period_end, cancel_at_period_end, updated_at)
    values (${userId}, 'pro', ${period}, 'active', 'demo', ${price.amountOre}, ${end.toISOString()}, false, now())
    on conflict (user_id) do update set plan = 'pro', period = ${period}, status = 'active', source = 'demo',
      amount_ore = ${price.amountOre}, current_period_end = ${end.toISOString()}, cancel_at_period_end = false, updated_at = now()
  `;
  await logEvent(userId, "demo_activated", `${period}${coupon ? ` ${coupon.code}` : ""}`);
  if (coupon) await redeemCoupon(coupon.code, userId, "demo");
  return mySubscription(userId);
}

/** Opsig: abonnementet stopper ved periodens udløb, adgangen bevares til da. */
export async function cancelSubscription(userId: string): Promise<MySubscription> {
  const row = await readSub(userId);
  if (!row || !hasAccess(row)) throw new Error("Du har intet aktivt abonnement.");
  const sql = await getSql();
  if (row.source === "demo") {
    await sql`update subscriptions set status = 'canceled', current_period_end = now(), updated_at = now() where user_id = ${userId}`;
    await logEvent(userId, "demo_canceled", "");
    return mySubscription(userId);
  }
  if (row.source !== "revolut" || !row.provider_subscription_id) throw new Error("Der er ingen automatisk fornyelse at opsige.");
  await revolut(`/subscriptions/${encodeURIComponent(row.provider_subscription_id)}/cancel`, { method: "POST" });
  await sql`update subscriptions set cancel_at_period_end = true, updated_at = now() where user_id = ${userId}`;
  await logEvent(userId, "subscription_canceled", row.provider_subscription_id);
  await syncRevolutSubscription(row.provider_subscription_id).catch(() => undefined);
  return toMine(await readSub(userId), false);
}

/* ---------- webhook og daglig synkronisering ---------- */

function webhookSecret(settings: Settings) {
  return env("REVOLUT_WEBHOOK_SECRET") || settings.webhookSecret;
}

function verifySignature(raw: string, timestamp: string, header: string, secret: string) {
  const t = Number(timestamp);
  if (!t || Math.abs(Date.now() - t) > 5 * 60 * 1000) return false;
  const expected = `v1=${createHmac("sha256", secret).update(`v1.${timestamp}.${raw}`).digest("hex")}`;
  return header
    .split(",")
    .map((s) => s.trim())
    .some((sig) => sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected)));
}

export async function handleWebhook(raw: string, timestamp: string, signature: string): Promise<{ status: number; body: string }> {
  const settings = await readSettings();
  const secret = webhookSecret(settings);
  if (!secret) return { status: 503, body: "webhook not configured" };
  if (!verifySignature(raw, timestamp, signature, secret)) return { status: 400, body: "bad signature" };
  const event = JSON.parse(raw) as Obj;
  const type = String(event.event ?? "");
  const orderId = String(event.order_id ?? "");
  if (!orderId || !type.startsWith("ORDER_")) return { status: 200, body: "ignored" };
  const userId = await syncOrder(orderId);
  await logEvent(userId, type, orderId, `${type}:${orderId}:${timestamp}`);
  return { status: 200, body: "ok" };
}

/** Kører dagligt (Vercel cron) og fanger opsigelser, manglende betalinger og fornyelser. */
export async function syncAll(force = false): Promise<{ synced: number; skipped?: boolean }> {
  if (providerKind() === "none") return { synced: 0, skipped: true };
  const settings = await readSettings();
  if (!force && settings.lastSyncAt && Date.now() - new Date(settings.lastSyncAt).getTime() < 3600 * 1000) {
    return { synced: 0, skipped: true };
  }
  const sql = await getSql();
  await sql`update billing_settings set last_sync_at = now() where id = 1`;
  const subs = await sql<{ provider_subscription_id: string }>`
    select provider_subscription_id from subscriptions where source = 'revolut' and provider_subscription_id <> ''
      and (status in ('active', 'trialing', 'past_due', 'incomplete', 'paused') or cancel_at_period_end)
  `;
  const orders = await sql<{ order_id: string }>`
    select order_id from billing_orders where applied = false and state not in ('cancelled', 'failed')
      and created_at > now() - interval '3 days'
  `;
  let synced = 0;
  for (const s of subs) {
    if (await syncRevolutSubscription(s.provider_subscription_id).catch(() => null)) synced++;
  }
  for (const o of orders) {
    if (await syncOrder(o.order_id).catch(() => null)) synced++;
  }
  return { synced };
}

/* ---------- administration ---------- */

export type BillingAccountRow = {
  userId: string;
  venueName: string;
  email: string;
  role: string;
  staff: boolean;
  createdAt: string;
  plan: "pro" | "basis";
  status: string;
  statusLabel: string;
  source: string;
  livemode: boolean;
  period: string;
  amountOre: number;
  proSince: string;
  endedAt: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
};

export type BillingStats = {
  customers: number;
  pro: number;
  free: number;
  paying: number;
  autoRenew: number;
  prepaid: number;
  manual: number;
  trial: number;
  demo: number;
  trialing: number;
  pastDue: number;
  cancelling: number;
  /** Betalende omregnet til en måned (øre, ekskl. moms). */
  mrrOre: number;
  mrrTestOre: number;
  byPeriod: Record<Period, number>;
  newPro30: number;
  ended30: number;
  avgProDays: number;
  staff: number;
};

export type BillingAdmin = {
  mode: BillingMode;
  vat: boolean;
  trialDays: number;
  provider: ProviderKind;
  webhook: boolean;
  webhookUrl: string;
  lastSyncAt: string;
  prices: PriceRow[];
  accounts: BillingAccountRow[];
  stats: BillingStats;
  events: { kind: string; detail: string; venueName: string; createdAt: string }[];
  coupons: Coupon[];
  agreements: AgreementRow[];
};

async function requireAdmin(userId: string) {
  const profile = await ensureProfile(userId);
  if (!isBillingAdmin(profile)) throw new Error("Kun administratorer kan se betaling.");
  return profile;
}

export async function billingAdmin(userId: string): Promise<BillingAdmin> {
  await requireAdmin(userId);
  const sql = await getSql();
  const settings = await readSettings();
  const events = await sql<{ kind: string; detail: string; venue_name: string | null; created_at: string | Date }>`
    select e.kind, e.detail, p.venue_name, e.created_at from billing_events e
    left join profiles p on p.user_id = e.user_id order by e.id desc limit 40
  `;
  const accRows = await sql<{
    user_id: string; venue_name: string | null; email: string; role: string; created_at: string | Date;
    status: string | null; source: string | null; livemode: boolean | null; period: string | null; amount_ore: number | null;
    current_period_end: string | Date | null; cancel_at_period_end: boolean | null; pro_since: string | Date | null; ended_at: string | Date | null;
  }>`
    select p.user_id, p.venue_name, u.email, p.role, p.created_at, s.status, s.source, s.livemode, s.period, s.amount_ore,
           s.current_period_end, s.cancel_at_period_end, s.pro_since, s.ended_at
    from profiles p join "user" u on u.id = p.user_id
    left join subscriptions s on s.user_id = p.user_id
    order by p.created_at desc limit 3000
  `;
  const STAFF = ["admin", "administrator_manager", "administrer_indstillinger"];
  const accounts: BillingAccountRow[] = accRows.map((r) => {
    const pro = r.status ? hasAccess({ status: r.status, current_period_end: r.current_period_end }) : false;
    return {
      userId: r.user_id,
      venueName: r.venue_name || "",
      email: r.email,
      role: r.role,
      staff: STAFF.includes(r.role),
      createdAt: iso(r.created_at),
      plan: pro ? "pro" : "basis",
      status: r.status || "",
      statusLabel: r.status ? STATUS_LABEL[r.status] ?? r.status : "",
      source: r.source || "",
      livemode: Boolean(r.livemode),
      period: r.period || "",
      amountOre: Number(r.amount_ore ?? 0),
      proSince: pro ? iso(r.pro_since) : "",
      endedAt: iso(r.ended_at),
      currentPeriodEnd: iso(r.current_period_end),
      cancelAtPeriodEnd: Boolean(r.cancel_at_period_end),
    };
  });
  const day = 24 * 3600 * 1000;
  const now = Date.now();
  const customers = accounts.filter((a) => !a.staff);
  const pros = customers.filter((a) => a.plan === "pro");
  const paying = pros.filter((a) => PAID_SOURCES.includes(a.source));
  const byPeriod = Object.fromEntries(PERIODS.map((p) => [p, 0])) as Record<Period, number>;
  let mrrOre = 0;
  let mrrTestOre = 0;
  for (const a of paying) {
    if (!isPeriod(a.period)) continue;
    byPeriod[a.period] += 1;
    if (a.amountOre && a.status !== "trialing") {
      const monthly = Math.round(a.amountOre / PERIOD_MONTHS[a.period]);
      if (a.livemode) mrrOre += monthly; else mrrTestOre += monthly;
    }
  }
  const proDays = pros.filter((a) => a.proSince).map((a) => (now - new Date(a.proSince).getTime()) / day);
  const stats: BillingStats = {
    customers: customers.length,
    pro: pros.length,
    free: customers.length - pros.length,
    paying: paying.length,
    autoRenew: paying.filter((a) => a.source === "revolut" && !a.cancelAtPeriodEnd).length,
    prepaid: paying.filter((a) => a.source === "prepaid").length,
    manual: pros.filter((a) => a.source === "manual").length,
    trial: pros.filter((a) => a.source === "trial").length,
    demo: pros.filter((a) => a.source === "demo").length,
    trialing: pros.filter((a) => a.status === "trialing").length,
    pastDue: pros.filter((a) => a.status === "past_due").length,
    cancelling: pros.filter((a) => a.cancelAtPeriodEnd).length,
    mrrOre,
    mrrTestOre,
    byPeriod,
    newPro30: pros.filter((a) => a.proSince && now - new Date(a.proSince).getTime() < 30 * day).length,
    ended30: customers.filter((a) => a.plan === "basis" && a.endedAt && now - new Date(a.endedAt).getTime() < 30 * day).length,
    avgProDays: proDays.length ? Math.round(proDays.reduce((x, y) => x + y, 0) / proDays.length) : 0,
    staff: accounts.length - customers.length,
  };

  const coupons = await sql<CouponRow>`select * from billing_coupons order by created_at desc limit 200`;
  const agRows = await sql<AgreementDb & { venue_name: string | null; email: string; status: string | null; current_period_end: string | Date | null; source: string | null }>`
    select a.*, p.venue_name, u.email, s.status, s.current_period_end, s.source
    from billing_agreements a join "user" u on u.id = a.user_id
    left join profiles p on p.user_id = a.user_id left join subscriptions s on s.user_id = a.user_id
    order by a.active desc, a.updated_at desc limit 500
  `;
  const agreements: AgreementRow[] = agRows.map((r) => ({
    ...toTerms(r),
    userId: r.user_id,
    venueName: r.venue_name || "",
    email: r.email,
    active: Boolean(r.active),
    createdAt: iso(r.created_at),
    accessUntil: r.status && hasAccess({ status: r.status, current_period_end: r.current_period_end }) ? iso(r.current_period_end) : "",
    source: r.source ?? "",
  }));

  return {
    agreements,
    accounts,
    stats,
    coupons: coupons.map(toCoupon),
    mode: settings.mode,
    vat: settings.vat,
    trialDays: settings.trialDays,
    provider: providerKind(),
    webhook: Boolean(webhookSecret(settings)),
    webhookUrl: `${requestOrigin()}/api/billing/webhook`,
    lastSyncAt: settings.lastSyncAt,
    prices: publicPrices(await readPrices()),
    events: events.map((e) => ({ kind: e.kind, detail: e.detail, venueName: e.venue_name || "", createdAt: iso(e.created_at) })),
  };
}

export async function saveBillingAdmin(
  userId: string,
  input: { mode: BillingMode; vat: boolean; trialDays: number; prices: { period: Period; amountOre: number; active: boolean }[] },
): Promise<BillingAdmin> {
  await (await import("./admin-security.server")).requireRecentAdminCode(userId);
  const profile = await requireAdmin(userId);
  const sql = await getSql();
  const before = await readSettings();
  await sql`
    update billing_settings set mode = ${input.mode}, vat = ${input.vat}, trial_days = ${input.trialDays}, updated_at = now() where id = 1
  `;
  for (const p of input.prices) {
    await sql`
      insert into billing_prices (plan, period, amount_ore, active) values ('pro', ${p.period}, ${p.amountOre}, ${p.active})
      on conflict (plan, period) do update set amount_ore = ${p.amountOre}, active = ${p.active}
    `;
  }
  await writeAudit({
    actorId: profile.userId,
    actorName: profile.venueName || profile.email,
    actorRole: profile.role,
    action: before.mode !== input.mode ? (input.mode === "on" ? "Slog betaling til" : "Slog betaling fra") : "Gemte betalingsindstillinger",
    detail: input.prices.map((p) => `${p.period}=${p.amountOre / 100}${p.active ? "" : " (skjult)"}`).join(", "),
  }).catch(() => undefined);
  return billingAdmin(userId);
}

/** Registrér webhooken hos Revolut med ét klik og gem signeringsnøglen. */
export async function connectWebhook(userId: string): Promise<BillingAdmin> {
  await (await import("./admin-security.server")).requireRecentAdminCode(userId);
  const profile = await requireAdmin(userId);
  if (providerKind() === "none") throw new Error("Læg først REVOLUT_SECRET_KEY ind i Vercel.");
  const settings = await readSettings();
  const url = `${requestOrigin()}/api/billing/webhook`;
  if (!url.startsWith("https://")) throw new Error("Webhooken kræver en https-adresse – forbind den fra den rigtige side.");
  if (settings.webhookId) await revolut(`/webhooks/${encodeURIComponent(settings.webhookId)}`, { method: "DELETE" }).catch(() => undefined);
  const hook = await revolut("/webhooks", {
    body: { url, events: ["ORDER_COMPLETED", "ORDER_AUTHORISED", "ORDER_CANCELLED", "ORDER_PAYMENT_DECLINED", "ORDER_PAYMENT_FAILED"] },
  });
  const sql = await getSql();
  await sql`
    update billing_settings set revolut_webhook_id = ${String(hook.id)}, revolut_webhook_secret = ${String(hook.signing_secret ?? "")},
      revolut_webhook_key = ${`${providerKind()}:${revolutKey().slice(-6)}`}, updated_at = now() where id = 1
  `;
  await writeAudit({
    actorId: profile.userId, actorName: profile.venueName || profile.email, actorRole: profile.role,
    action: "Forbandt Revolut-webhook", detail: url,
  }).catch(() => undefined);
  return billingAdmin(userId);
}

export async function syncNow(userId: string): Promise<BillingAdmin> {
  await requireAdmin(userId);
  await syncAll(true);
  return billingAdmin(userId);
}

/**
 * Giv eller fjern gratis adgang: Pro (manual) eller Testpilot (trial) i et antal dage.
 * Rettighederne følger med automatisk og udløber af sig selv.
 */
export async function grantAccess(userId: string, targetUserId: string, days: number, kind: "manual" | "trial"): Promise<BillingAdmin> {
  await (await import("./admin-security.server")).requireRecentAdminCode(userId);
  const profile = await requireAdmin(userId);
  const sql = await getSql();
  const current = await readSub(targetUserId);
  if (current && PAID_SOURCES.includes(current.source) && hasAccess(current)) throw new Error("Kontoen betaler allerede via Revolut.");
  if (days <= 0) {
    await sql`update subscriptions set status = 'canceled', current_period_end = now(), updated_at = now() where user_id = ${targetUserId} and source in ('manual', 'trial', 'demo', 'agreement')`;
  } else {
    const end = new Date(Date.now() + days * 86400000);
    await sql`
      insert into subscriptions (user_id, plan, period, status, source, amount_ore, current_period_end, updated_at)
      values (${targetUserId}, 'pro', 'month', 'active', ${kind}, 0, ${end.toISOString()}, now())
      on conflict (user_id) do update set plan = 'pro', status = 'active', source = ${kind}, amount_ore = 0,
        current_period_end = ${end.toISOString()}, cancel_at_period_end = false, updated_at = now()
    `;
  }
  const who = profile.venueName || profile.email;
  await logEvent(targetUserId, days > 0 ? (kind === "trial" ? "trial_granted" : "manual_granted") : "manual_removed", days > 0 ? `${days} dage af ${who}` : `af ${who}`);
  return billingAdmin(userId);
}

/* ---------- rabatkoder (administration) ---------- */

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateCode(percent: number) {
  let tail = "";
  for (let i = 0; i < 5; i++) tail += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return `BANDIT${percent}-${tail}`;
}

export async function createCoupon(
  userId: string,
  input: { code: string; percent: number; duration: "once" | "forever"; maxUses: number | null; validUntil: string; isPublic: boolean; note: string },
): Promise<BillingAdmin> {
  await (await import("./admin-security.server")).requireRecentAdminCode(userId);
  const profile = await requireAdmin(userId);
  if (!Number.isInteger(input.percent) || input.percent < 1 || input.percent > 90) throw new Error("Rabatten skal være mellem 1 og 90 %. Brug “Giv Pro gratis” til 100 %.");
  const sql = await getSql();
  let code = normalizeCode(input.code);
  if (code && code.length < 4) throw new Error("Koden skal være mindst 4 tegn (A–Z, 0–9 og bindestreg).");
  if (!code) {
    for (let i = 0; i < 5 && !code; i++) {
      const candidate = generateCode(input.percent);
      const exists = await sql<{ code: string }>`select code from billing_coupons where code = ${candidate}`;
      if (!exists[0]) code = candidate;
    }
  } else {
    const exists = await sql<{ code: string }>`select code from billing_coupons where code = ${code}`;
    if (exists[0]) throw new Error("Den kode findes allerede.");
  }
  const until = input.validUntil ? new Date(`${input.validUntil}T23:59:59`) : null;
  if (until && Number.isNaN(until.getTime())) throw new Error("Datoen ser forkert ud.");
  await sql`
    insert into billing_coupons (code, percent, duration, max_uses, valid_until, is_public, note, created_by)
    values (${code}, ${input.percent}, ${input.duration}, ${input.maxUses}, ${until ? until.toISOString() : null}, ${input.isPublic}, ${input.note}, ${profile.userId})
  `;
  await writeAudit({
    actorId: profile.userId, actorName: profile.venueName || profile.email, actorRole: profile.role,
    action: "Oprettede rabatkode", detail: `${code} ${input.percent}%`,
  }).catch(() => undefined);
  return billingAdmin(userId);
}

export async function updateCoupon(userId: string, code: string, patch: { active?: boolean; isPublic?: boolean; remove?: boolean }): Promise<BillingAdmin> {
  await requireAdmin(userId);
  const sql = await getSql();
  const c = normalizeCode(code);
  if (patch.remove) {
    const used = await sql<{ uses: number }>`select uses from billing_coupons where code = ${c}`;
    if (Number(used[0]?.uses ?? 0) > 0) {
      await sql`update billing_coupons set active = false, is_public = false where code = ${c}`;
    } else {
      await sql`delete from billing_coupons where code = ${c}`;
    }
  } else {
    if (patch.active !== undefined) await sql`update billing_coupons set active = ${patch.active} where code = ${c}`;
    if (patch.isPublic !== undefined) await sql`update billing_coupons set is_public = ${patch.isPublic} where code = ${c}`;
  }
  return billingAdmin(userId);
}

export async function findAccounts(userId: string, query: string) {
  await requireAdmin(userId);
  const sql = await getSql();
  const q = `%${query.toLowerCase()}%`;
  return sql<{ user_id: string; venue_name: string; email: string }>`
    select p.user_id, p.venue_name, u.email from profiles p join "user" u on u.id = p.user_id
    where lower(u.email) like ${q} or lower(p.venue_name) like ${q} order by p.venue_name limit 10
  `;
}

/* ---------- klub- og pubaftaler (administration) ---------- */

export async function saveAgreement(
  userId: string,
  input: { targetUserId: string; kind: string; amountKr: number; period: string; payment: string; note: string },
): Promise<BillingAdmin> {
  await (await import("./admin-security.server")).requireRecentAdminCode(userId);
  const profile = await requireAdmin(userId);
  const kind = (AGREEMENT_KINDS as readonly string[]).includes(input.kind) ? input.kind : "klub";
  if (!isPeriod(input.period)) throw new Error("Vælg en periode.");
  const amountOre = Math.round(Number(input.amountKr) * 100);
  if (!Number.isFinite(amountOre) || amountOre < 100 || amountOre > 10_000_000) throw new Error("Prisen skal være mellem 1 og 100.000 kr.");
  const payment = input.payment === "online" ? "online" : "invoice";
  const sql = await getSql();
  const target = await sql<{ id: string }>`select id from "user" where id = ${input.targetUserId}`;
  if (!target[0]) throw new Error("Kontoen findes ikke.");
  await sql`
    insert into billing_agreements (user_id, kind, amount_ore, period, payment, note, active, created_by)
    values (${input.targetUserId}, ${kind}, ${amountOre}, ${input.period}, ${payment}, ${String(input.note ?? "").slice(0, 300)}, true, ${userId})
    on conflict (user_id) do update set kind = excluded.kind, amount_ore = excluded.amount_ore, period = excluded.period,
      payment = excluded.payment, note = excluded.note, active = true, updated_at = now()
  `;
  const who = profile.venueName || profile.email;
  await logEvent(input.targetUserId, "agreement_saved", `${AGREEMENT_LABEL[kind as AgreementTerms["kind"]]} ${amountOre / 100} kr./${PERIOD_LABEL[input.period]} · ${payment === "online" ? "online" : "faktura"} · af ${who}`);
  return billingAdmin(userId);
}

/** Faktura/bank: registrér at en periode er betalt → adgangen forlænges med én (eller flere) perioder. */
export async function registerAgreementPayment(userId: string, targetUserId: string, periods: number): Promise<BillingAdmin> {
  await (await import("./admin-security.server")).requireRecentAdminCode(userId);
  const profile = await requireAdmin(userId);
  const agreement = await readAgreement(targetUserId);
  if (!agreement) throw new Error("Kontoen har ingen aktiv aftale.");
  const n = Math.max(1, Math.min(24, Math.round(periods) || 1));
  const current = await readSub(targetUserId);
  if (current && PAID_SOURCES.includes(current.source) && hasAccess(current)) throw new Error("Kontoen betaler allerede online via Revolut.");
  // Forlæng fra nuværende slutdato, hvis aftalen allerede kører – ellers fra i dag.
  const base = current && current.source === "agreement" && current.current_period_end && new Date(current.current_period_end).getTime() > Date.now()
    ? new Date(current.current_period_end)
    : new Date();
  const end = addMonths(base, PERIOD_MONTHS[agreement.period] * n);
  const sql = await getSql();
  await sql`
    insert into subscriptions (user_id, plan, period, status, source, amount_ore, current_period_end, updated_at)
    values (${targetUserId}, 'pro', ${agreement.period}, 'active', 'agreement', ${agreement.amountOre}, ${end.toISOString()}, now())
    on conflict (user_id) do update set plan = 'pro', period = ${agreement.period}, status = 'active', source = 'agreement',
      amount_ore = ${agreement.amountOre}, current_period_end = ${end.toISOString()}, cancel_at_period_end = false, updated_at = now()
  `;
  const who = profile.venueName || profile.email;
  await logEvent(targetUserId, "agreement_paid", `${n} × ${PERIOD_LABEL[agreement.period]} (${(agreement.amountOre * n) / 100} kr.) · adgang til ${end.toISOString().slice(0, 10)} · af ${who}`);
  return billingAdmin(userId);
}

/** Afslut aftalen. Betalt adgang løber perioden ud; vil man stoppe straks, gøres det under "Fjern adgang". */
export async function endAgreement(userId: string, targetUserId: string): Promise<BillingAdmin> {
  await (await import("./admin-security.server")).requireRecentAdminCode(userId);
  const profile = await requireAdmin(userId);
  const sql = await getSql();
  await sql`update billing_agreements set active = false, updated_at = now() where user_id = ${targetUserId}`;
  await logEvent(targetUserId, "agreement_ended", `af ${profile.venueName || profile.email}`);
  return billingAdmin(userId);
}
