import { createHmac, timingSafeEqual } from "node:crypto";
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
  isPeriod,
  type BillingMode,
  type BillingPublic,
  type MySubscription,
  type PaidPlan,
  type Period,
  type PriceRow,
} from "@/lib/billing-shared";

/* ---------- indstillinger ---------- */

type Settings = { mode: BillingMode; vat: boolean; trialDays: number; taxRateId: string; taxRateKey: string };

async function readSettings(): Promise<Settings> {
  const sql = await getSql();
  const rows = await sql<{ mode: string; vat: boolean; trial_days: number; stripe_tax_rate_id: string; stripe_tax_rate_key: string }>`
    select mode, vat, trial_days, stripe_tax_rate_id, stripe_tax_rate_key from billing_settings where id = 1
  `;
  const r = rows[0];
  return {
    mode: r?.mode === "on" ? "on" : "off",
    vat: r ? Boolean(r.vat) : true,
    trialDays: Number(r?.trial_days ?? 0),
    taxRateId: r?.stripe_tax_rate_id ?? "",
    taxRateKey: r?.stripe_tax_rate_key ?? "",
  };
}

async function readPrices(): Promise<PriceRow[]> {
  const sql = await getSql();
  const rows = await sql<{ plan: string; period: string; amount_ore: number; active: boolean }>`
    select plan, period, amount_ore, active from billing_prices where plan = 'pro'
  `;
  return rows
    .filter((r) => isPeriod(r.period))
    .map((r) => ({ plan: "pro" as PaidPlan, period: r.period as Period, amountOre: Number(r.amount_ore), active: Boolean(r.active) }))
    .sort((a, b) => PERIODS.indexOf(a.period) - PERIODS.indexOf(b.period));
}

function isBillingAdmin(profile: Profile) {
  return hasPermission(profile.role, "MANAGE_SETTINGS");
}

/* ---------- Stripe (REST, ingen SDK) ---------- */

function stripeKey() {
  return env("STRIPE_SECRET_KEY") ?? "";
}

export function stripeKind(): "none" | "test" | "live" {
  const key = stripeKey();
  if (!key) return "none";
  return /^(sk|rk)_live_/.test(key) ? "live" : "test";
}

function encode(params: Record<string, unknown>, prefix = "", out: string[] = []): string[] {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    const name = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => (typeof item === "object" ? encode(item as Record<string, unknown>, `${name}[${i}]`, out) : out.push(`${encodeURIComponent(`${name}[${i}]`)}=${encodeURIComponent(String(item))}`)));
    else if (typeof v === "object") encode(v as Record<string, unknown>, name, out);
    else out.push(`${encodeURIComponent(name)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

type StripeObj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function stripe(path: string, params: Record<string, unknown> = {}, method: "GET" | "POST" = "POST"): Promise<StripeObj> {
  const key = stripeKey();
  if (!key) throw new Error("Stripe er ikke sat op endnu.");
  const body = encode(params).join("&");
  const url = `https://api.stripe.com/v1/${path}${method === "GET" && body ? `?${body}` : ""}`;
  const res = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/x-www-form-urlencoded",
      "stripe-version": "2024-06-20",
    },
    body: method === "POST" ? body : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = (await res.json().catch(() => ({}))) as StripeObj;
  if (!res.ok) {
    console.error("[billing] Stripe", path, res.status, json?.error?.message);
    throw new Error(`Betalingen kunne ikke startes hos Stripe: ${json?.error?.message || res.status}`);
  }
  return json;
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
  stripe_customer_id: string;
  stripe_subscription_id: string;
  current_period_end: string | Date | null;
  cancel_at_period_end: boolean;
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

function hasAccess(row: SubRow | null) {
  if (!row) return false;
  if (!(ACCESS_STATUSES as readonly string[]).includes(row.status)) return false;
  if (!row.current_period_end) return true;
  // Lidt luft, så en fornyelse, der er et par timer forsinket, ikke lukker scoreboardet.
  return new Date(row.current_period_end).getTime() > Date.now() - 3 * 24 * 3600 * 1000;
}

function toMine(row: SubRow | null): MySubscription {
  if (!row) {
    return { plan: "basis", period: null, status: "", statusLabel: "", source: "", livemode: false, amountOre: 0, currentPeriodEnd: "", cancelAtPeriodEnd: false, hasAccess: false, canManage: false };
  }
  const access = hasAccess(row);
  return {
    plan: access ? "pro" : "basis",
    period: isPeriod(row.period) ? row.period : null,
    status: row.status,
    statusLabel: STATUS_LABEL[row.status] ?? row.status,
    source: (["stripe", "demo", "manual"].includes(row.source) ? row.source : "") as MySubscription["source"],
    livemode: Boolean(row.livemode),
    amountOre: Number(row.amount_ore),
    currentPeriodEnd: iso(row.current_period_end),
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    hasAccess: access,
    canManage: row.source === "stripe" ? Boolean(row.stripe_customer_id) : row.source === "demo",
  };
}

async function logEvent(userId: string | null, kind: string, detail: string, eventId?: string) {
  const sql = await getSql();
  if (eventId) {
    const rows = await sql<{ id: number }>`
      insert into billing_events (user_id, kind, detail, stripe_event_id) values (${userId}, ${kind}, ${detail.slice(0, 1000)}, ${eventId})
      on conflict (stripe_event_id) do nothing returning id
    `;
    return rows.length > 0;
  }
  await sql`insert into billing_events (user_id, kind, detail) values (${userId}, ${kind}, ${detail.slice(0, 1000)})`;
  return true;
}

/** Gem et Stripe-abonnement. Bruges både fra webhook og ved hjemkomst fra betalingen. */
async function saveStripeSubscription(sub: StripeObj, fallbackUserId?: string) {
  const sql = await getSql();
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? "";
  let userId: string = sub.metadata?.user_id || fallbackUserId || "";
  if (!userId && customer) {
    const rows = await sql<{ user_id: string }>`select user_id from subscriptions where stripe_customer_id = ${customer}`;
    userId = rows[0]?.user_id ?? "";
  }
  if (!userId) {
    console.warn("[billing] abonnement uden bruger", sub.id);
    return null;
  }
  const exists = await sql<{ id: string }>`select id from "user" where id = ${userId}`;
  if (!exists[0]) return null;
  const item = sub.items?.data?.[0];
  const periodEnd = sub.current_period_end ?? item?.current_period_end ?? null;
  const period: Period = isPeriod(sub.metadata?.period) ? sub.metadata.period : "month";
  const amount = Number(item?.price?.unit_amount ?? 0);
  await sql`
    insert into subscriptions (user_id, plan, period, status, source, livemode, amount_ore, stripe_customer_id, stripe_subscription_id, current_period_end, cancel_at_period_end, updated_at)
    values (${userId}, ${sub.metadata?.plan || "pro"}, ${period}, ${String(sub.status)}, 'stripe', ${Boolean(sub.livemode)}, ${amount},
            ${customer}, ${String(sub.id)}, ${periodEnd ? new Date(periodEnd * 1000).toISOString() : null}, ${Boolean(sub.cancel_at_period_end)}, now())
    on conflict (user_id) do update set
      plan = excluded.plan, period = excluded.period, status = excluded.status, source = 'stripe', livemode = excluded.livemode,
      amount_ore = excluded.amount_ore, stripe_customer_id = excluded.stripe_customer_id,
      stripe_subscription_id = excluded.stripe_subscription_id, current_period_end = excluded.current_period_end,
      cancel_at_period_end = excluded.cancel_at_period_end, updated_at = now()
  `;
  return userId;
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

/* ---------- offentlige funktioner ---------- */

export async function billingPublic(userId: string | null): Promise<BillingPublic> {
  const settings = await readSettings();
  const profile = userId ? await ensureProfile(userId).catch(() => null) : null;
  const admin = profile ? isBillingAdmin(profile) : false;
  const visible = settings.mode === "on" || admin;
  return {
    visible,
    mode: settings.mode,
    previewOnly: visible && settings.mode !== "on",
    admin,
    stripe: stripeKind(),
    vat: settings.vat,
    trialDays: settings.trialDays,
    prices: visible ? (await readPrices()).filter((p) => p.active) : [],
  };
}

export async function mySubscription(userId: string): Promise<MySubscription> {
  return toMine(await readSub(userId));
}

async function guard(userId: string) {
  const [profile, settings] = await Promise.all([ensureProfile(userId), readSettings()]);
  const admin = isBillingAdmin(profile);
  if (settings.mode !== "on" && !admin) throw new Error("Betaling er ikke åbnet endnu.");
  if (profile.accountStatus === "rejected" || profile.accountStatus === "disabled" || profile.accountStatus === "suspended") {
    throw new Error("Kontoen kan ikke købe abonnement. Kontakt os.");
  }
  return { profile, settings, admin };
}

export async function startCheckout(userId: string, period: Period): Promise<{ url: string }> {
  const { profile, settings, admin } = await guard(userId);
  const price = (await readPrices()).find((p) => p.period === period && p.active);
  if (!price) throw new Error("Den betalingsperiode findes ikke.");
  const current = await readSub(userId);
  if (hasAccess(current) && current?.source === "stripe") {
    throw new Error("Du har allerede et aktivt abonnement. Vil du skifte periode, så skriv til os.");
  }

  const kind = stripeKind();
  if (kind === "none") {
    if (!admin) throw new Error("Betaling er ikke sat op endnu.");
    return { url: `/abonnement?demo=${period}` };
  }
  // Sikkerhed: rigtige nøgler bruges aldrig, mens betaling er skjult.
  if (kind === "live" && settings.mode !== "on") {
    throw new Error("Betaling er slået fra. Med rigtige Stripe-nøgler kan der kun betales, når betaling er slået til.");
  }

  let customer = current?.stripe_customer_id || "";
  if (!customer) {
    const c = await stripe("customers", {
      email: profile.email,
      name: profile.venueName || profile.accountName,
      metadata: { user_id: userId },
      preferred_locales: ["da"],
    });
    customer = String(c.id);
    const sql = await getSql();
    await sql`
      insert into subscriptions (user_id, status, source, stripe_customer_id, period, amount_ore)
      values (${userId}, 'incomplete', 'stripe', ${customer}, ${period}, ${price.amountOre})
      on conflict (user_id) do update set stripe_customer_id = ${customer}, updated_at = now()
    `;
  }

  let taxRate = "";
  if (settings.vat) taxRate = await ensureTaxRate(settings);

  const months = PERIOD_MONTHS[period];
  const origin = requestOrigin();
  const meta = { user_id: userId, plan: "pro", period };
  const session = await stripe("checkout/sessions", {
    mode: "subscription",
    customer,
    client_reference_id: userId,
    locale: "auto",
    allow_promotion_codes: "true",
    billing_address_collection: "required",
    tax_id_collection: { enabled: "true" },
    customer_update: { name: "auto", address: "auto" },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "dkk",
          unit_amount: price.amountOre,
          recurring: months === 12 ? { interval: "year", interval_count: 1 } : { interval: "month", interval_count: months },
          product_data: { name: `BanditBoard Live ${PLAN_LABEL.pro} – ${PERIOD_LABEL[period]}` },
        },
      },
    ],
    subscription_data: {
      metadata: meta,
      trial_period_days: settings.trialDays > 0 ? settings.trialDays : undefined,
      default_tax_rates: taxRate ? [taxRate] : undefined,
    },
    metadata: meta,
    success_url: `${origin}/abonnement?betaling=ok&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/priser?betaling=annulleret`,
  });
  await logEvent(userId, "checkout_started", `${period} ${price.amountOre} ${kind}`);
  return { url: String(session.url) };
}

/** Dansk moms 25 %, oprettet én gang pr. Stripe-konto (test og live har hver sin). */
async function ensureTaxRate(settings: Settings) {
  const keyTag = `${stripeKind()}:${stripeKey().slice(-6)}`;
  if (settings.taxRateId && settings.taxRateKey === keyTag) return settings.taxRateId;
  const rate = await stripe("tax_rates", {
    display_name: "Moms",
    description: "Dansk moms 25 %",
    jurisdiction: "DK",
    country: "DK",
    percentage: 25,
    inclusive: "false",
  });
  const sql = await getSql();
  await sql`update billing_settings set stripe_tax_rate_id = ${String(rate.id)}, stripe_tax_rate_key = ${keyTag} where id = 1`;
  return String(rate.id);
}

/** Når kunden kommer tilbage fra Stripe: hent status med det samme (webhook kan være forsinket). */
export async function confirmCheckout(userId: string, sessionId: string): Promise<MySubscription> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId) || stripeKind() === "none") return mySubscription(userId);
  const session = await stripe(`checkout/sessions/${sessionId}`, { expand: ["subscription"] }, "GET");
  if (session.client_reference_id !== userId) throw new Error("Betalingen hører til en anden konto.");
  if (session.subscription && typeof session.subscription === "object") {
    await saveStripeSubscription(session.subscription, userId);
    await logEvent(userId, "checkout_done", String(session.subscription.status));
  }
  return mySubscription(userId);
}

/** Testbetaling uden Stripe – kun for administratorer, så flowet kan klikkes igennem før Stripe er sat op. */
export async function demoActivate(userId: string, period: Period): Promise<MySubscription> {
  const { admin } = await guard(userId);
  if (!admin || stripeKind() !== "none") throw new Error("Testbetaling uden Stripe er kun for administratorer, før Stripe er sat op.");
  const price = (await readPrices()).find((p) => p.period === period);
  if (!price) throw new Error("Den betalingsperiode findes ikke.");
  const end = new Date();
  end.setMonth(end.getMonth() + PERIOD_MONTHS[period]);
  const sql = await getSql();
  await sql`
    insert into subscriptions (user_id, plan, period, status, source, amount_ore, current_period_end, cancel_at_period_end, updated_at)
    values (${userId}, 'pro', ${period}, 'active', 'demo', ${price.amountOre}, ${end.toISOString()}, false, now())
    on conflict (user_id) do update set plan = 'pro', period = ${period}, status = 'active', source = 'demo',
      amount_ore = ${price.amountOre}, current_period_end = ${end.toISOString()}, cancel_at_period_end = false, updated_at = now()
  `;
  await logEvent(userId, "demo_activated", period);
  return mySubscription(userId);
}

export async function manageBilling(userId: string): Promise<{ url?: string; sub?: MySubscription }> {
  const row = await readSub(userId);
  if (!row) throw new Error("Du har intet abonnement.");
  if (row.source === "demo") {
    const sql = await getSql();
    await sql`update subscriptions set status = 'canceled', current_period_end = now(), updated_at = now() where user_id = ${userId}`;
    await logEvent(userId, "demo_canceled", "");
    return { sub: await mySubscription(userId) };
  }
  if (row.source !== "stripe" || !row.stripe_customer_id) throw new Error("Abonnementet styres af en administrator.");
  const portal = await stripe("billing_portal/sessions", { customer: row.stripe_customer_id, return_url: `${requestOrigin()}/abonnement`, locale: "auto" });
  return { url: String(portal.url) };
}

/* ---------- webhook ---------- */

function verifySignature(raw: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]).filter((p) => p.length === 2));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 600) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  return header
    .split(",")
    .filter((p) => p.startsWith("v1="))
    .some((p) => {
      const sig = p.slice(3);
      return sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    });
}

export async function handleWebhook(raw: string, signature: string): Promise<{ status: number; body: string }> {
  const secret = env("STRIPE_WEBHOOK_SECRET");
  if (!secret) return { status: 503, body: "webhook not configured" };
  if (!verifySignature(raw, signature, secret)) return { status: 400, body: "bad signature" };
  const event = JSON.parse(raw) as StripeObj;
  const obj = event.data?.object ?? {};
  const type = String(event.type);
  let userId: string | null = null;

  if (type.startsWith("customer.subscription.")) {
    userId = await saveStripeSubscription(obj);
  } else if (type === "checkout.session.completed" && obj.subscription) {
    const sub = await stripe(`subscriptions/${obj.subscription}`, {}, "GET");
    userId = await saveStripeSubscription(sub, obj.client_reference_id || undefined);
  } else if ((type === "invoice.paid" || type === "invoice.payment_failed") && obj.subscription) {
    const sub = await stripe(`subscriptions/${obj.subscription}`, {}, "GET");
    userId = await saveStripeSubscription(sub);
  } else {
    return { status: 200, body: "ignored" };
  }
  await logEvent(userId, type, String(obj.id ?? ""), String(event.id));
  return { status: 200, body: "ok" };
}

/* ---------- administration ---------- */

export type BillingAdminRow = {
  userId: string;
  venueName: string;
  email: string;
  plan: string;
  period: string;
  status: string;
  statusLabel: string;
  source: string;
  livemode: boolean;
  amountOre: number;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  hasAccess: boolean;
};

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
  manual: number;
  demo: number;
  trialing: number;
  pastDue: number;
  cancelling: number;
  /** Stripe-abonnementer omregnet til en måned (øre). */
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
  stripe: "none" | "test" | "live";
  webhook: boolean;
  webhookUrl: string;
  prices: PriceRow[];
  subscriptions: BillingAdminRow[];
  accounts: BillingAccountRow[];
  stats: BillingStats;
  events: { kind: string; detail: string; venueName: string; createdAt: string }[];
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
  const subs = await sql<SubRow & { venue_name: string; email: string }>`
    select s.*, p.venue_name, u.email from subscriptions s
    join "user" u on u.id = s.user_id left join profiles p on p.user_id = s.user_id
    order by s.updated_at desc limit 300
  `;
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
    const sub = r.status ? ({ status: r.status, current_period_end: r.current_period_end } as SubRow) : null;
    const pro = hasAccess(sub);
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
  const byPeriod = Object.fromEntries(PERIODS.map((p) => [p, 0])) as Record<Period, number>;
  let mrrOre = 0;
  let mrrTestOre = 0;
  for (const a of pros) {
    if (isPeriod(a.period) && a.source === "stripe") byPeriod[a.period] += 1;
    if (a.source === "stripe" && isPeriod(a.period) && a.amountOre && a.status !== "trialing") {
      const monthly = Math.round(a.amountOre / PERIOD_MONTHS[a.period]);
      if (a.livemode) mrrOre += monthly; else mrrTestOre += monthly;
    }
  }
  const proDays = pros.filter((a) => a.proSince).map((a) => (now - new Date(a.proSince).getTime()) / day);
  const stats: BillingStats = {
    customers: customers.length,
    pro: pros.length,
    free: customers.length - pros.length,
    paying: pros.filter((a) => a.source === "stripe").length,
    manual: pros.filter((a) => a.source === "manual").length,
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

  return {
    accounts,
    stats,
    mode: settings.mode,
    vat: settings.vat,
    trialDays: settings.trialDays,
    stripe: stripeKind(),
    webhook: Boolean(env("STRIPE_WEBHOOK_SECRET")),
    webhookUrl: `${requestOrigin()}/api/billing/webhook`,
    prices: await readPrices(),
    subscriptions: subs.map((r) => ({
      userId: r.user_id,
      venueName: r.venue_name || "",
      email: r.email,
      plan: r.plan,
      period: r.period,
      status: r.status,
      statusLabel: STATUS_LABEL[r.status] ?? r.status,
      source: r.source,
      livemode: Boolean(r.livemode),
      amountOre: Number(r.amount_ore),
      currentPeriodEnd: iso(r.current_period_end),
      cancelAtPeriodEnd: Boolean(r.cancel_at_period_end),
      hasAccess: hasAccess(r),
    })),
    events: events.map((e) => ({ kind: e.kind, detail: e.detail, venueName: e.venue_name || "", createdAt: iso(e.created_at) })),
  };
}

export async function saveBillingAdmin(
  userId: string,
  input: { mode: BillingMode; vat: boolean; trialDays: number; prices: { period: Period; amountOre: number; active: boolean }[] },
): Promise<BillingAdmin> {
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

/** Giv eller fjern Pro manuelt (fx gratis til en samarbejdspartner). */
export async function grantManual(userId: string, targetUserId: string, months: number): Promise<BillingAdmin> {
  const profile = await requireAdmin(userId);
  const sql = await getSql();
  const current = await readSub(targetUserId);
  if (current?.source === "stripe" && hasAccess(current)) throw new Error("Kontoen betaler allerede via Stripe.");
  if (months <= 0) {
    await sql`update subscriptions set status = 'canceled', current_period_end = now(), updated_at = now() where user_id = ${targetUserId} and source <> 'stripe'`;
  } else {
    const end = new Date();
    end.setMonth(end.getMonth() + months);
    await sql`
      insert into subscriptions (user_id, plan, period, status, source, amount_ore, current_period_end, updated_at)
      values (${targetUserId}, 'pro', 'month', 'active', 'manual', 0, ${end.toISOString()}, now())
      on conflict (user_id) do update set plan = 'pro', status = 'active', source = 'manual', amount_ore = 0,
        current_period_end = ${end.toISOString()}, cancel_at_period_end = false, updated_at = now()
    `;
  }
  await logEvent(targetUserId, months > 0 ? "manual_granted" : "manual_removed", `${months} mdr. af ${profile.venueName || profile.email}`);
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
