import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { isPeriod, type PayMethod, type Period } from "@/lib/billing-shared";

const optionalUser = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    const { getBearerToken } = await import("./auth/client");
    return next({ sendContext: { bearerToken: getBearerToken() ?? undefined } });
  })
  .server(async ({ next, context }) => {
    const { getSessionUser } = await import("./auth/verify.server");
    const user = await getSessionUser((context as { bearerToken?: string }).bearerToken).catch(() => null);
    return next({ context: { userId: user?.id ?? null } });
  });

function period(value: unknown): Period {
  if (!isPeriod(value)) throw new Error("Vælg en betalingsperiode.");
  return value;
}

export const getBillingPublic = createServerFn({ method: "GET" })
  .middleware([optionalUser])
  .handler(async ({ context }) => {
    const { billingPublic } = await import("./billing.server");
    return billingPublic(context.userId);
  });

export const getMySubscription = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { mySubscription } = await import("./billing.server");
    return mySubscription(context.userId);
  });

export const startCheckout = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { period: string; method: string; coupon?: string }) => ({
    period: period(input?.period),
    method: (input?.method === "prepaid" ? "prepaid" : "card") as PayMethod,
    coupon: String(input?.coupon ?? "").slice(0, 40),
  }))
  .handler(async ({ context, data }) => {
    const m = await import("./billing.server");
    return m.startCheckout(context.userId, data.period, data.method, data.coupon);
  });

export const previewCoupon = createServerFn({ method: "POST" })
  .middleware([optionalUser])
  .validator((input: { code: string }) => ({ code: String(input?.code ?? "").slice(0, 40) }))
  .handler(async ({ context, data }) => {
    const m = await import("./billing.server");
    return m.previewCoupon(context.userId, data.code);
  });

export const createCoupon = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { code?: string; percent: number; duration: string; maxUses?: number | null; validUntil?: string; isPublic?: boolean; note?: string }) => {
    const max = input?.maxUses === null || input?.maxUses === undefined || String(input.maxUses) === "" ? null : Math.round(Number(input.maxUses));
    if (max !== null && (!Number.isFinite(max) || max < 1 || max > 100000)) throw new Error("Antal brug skal være et tal fra 1 – eller tomt for ubegrænset.");
    const until = String(input?.validUntil ?? "").slice(0, 10);
    if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error("Vælg en gyldig dato.");
    return {
      code: String(input?.code ?? "").slice(0, 40),
      percent: Math.round(Number(input?.percent)),
      duration: (input?.duration === "forever" ? "forever" : "once") as "once" | "forever",
      maxUses: max,
      validUntil: until,
      isPublic: Boolean(input?.isPublic),
      note: String(input?.note ?? "").slice(0, 200),
    };
  })
  .handler(async ({ context, data }) => {
    const m = await import("./billing.server");
    return m.createCoupon(context.userId, data);
  });

export const updateCoupon = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { code: string; active?: boolean; isPublic?: boolean; remove?: boolean }) => ({
    code: String(input?.code ?? "").slice(0, 40),
    patch: {
      active: typeof input?.active === "boolean" ? input.active : undefined,
      isPublic: typeof input?.isPublic === "boolean" ? input.isPublic : undefined,
      remove: input?.remove === true,
    },
  }))
  .handler(async ({ context, data }) => {
    const m = await import("./billing.server");
    return m.updateCoupon(context.userId, data.code, data.patch);
  });

export const confirmCheckout = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const m = await import("./billing.server");
    return m.confirmCheckout(context.userId);
  });

export const activateDemo = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { period: string; coupon?: string }) => ({ period: period(input?.period), coupon: String(input?.coupon ?? "").slice(0, 40) }))
  .handler(async ({ context, data }) => {
    const m = await import("./billing.server");
    return m.demoActivate(context.userId, data.period, data.coupon);
  });

export const cancelSubscription = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const m = await import("./billing.server");
    return m.cancelSubscription(context.userId);
  });

export const connectRevolutWebhook = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const m = await import("./billing.server");
    return m.connectWebhook(context.userId);
  });

export const syncBillingNow = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const m = await import("./billing.server");
    return m.syncNow(context.userId);
  });

export const getBillingAdmin = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const m = await import("./billing.server");
    return m.billingAdmin(context.userId);
  });

export const saveBillingAdmin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { mode: string; vat: boolean; trialDays: number; prices: { period: string; amountOre: number; active: boolean }[] }) => ({
    mode: input?.mode === "on" ? ("on" as const) : ("off" as const),
    vat: Boolean(input?.vat),
    trialDays: Math.max(0, Math.min(90, Math.round(Number(input?.trialDays) || 0))),
    prices: (Array.isArray(input?.prices) ? input.prices : []).map((p) => {
      const amountOre = Math.round(Number(p?.amountOre));
      if (!Number.isFinite(amountOre) || amountOre < 300 || amountOre > 10_000_000) throw new Error("Priserne skal være mellem 3 og 100.000 kr.");
      return { period: period(p?.period), amountOre, active: Boolean(p?.active) };
    }),
  }))
  .handler(async ({ context, data }) => {
    const m = await import("./billing.server");
    return m.saveBillingAdmin(context.userId, data);
  });

export const grantManualPro = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { userId: string; days: number; kind?: string }) => ({
    userId: String(input?.userId ?? "").slice(0, 80),
    days: Math.max(0, Math.min(1100, Math.round(Number(input?.days) || 0))),
    kind: (input?.kind === "trial" ? "trial" : "manual") as "trial" | "manual",
  }))
  .handler(async ({ context, data }) => {
    const m = await import("./billing.server");
    return m.grantAccess(context.userId, data.userId, data.days, data.kind);
  });

export const findBillingAccounts = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: { query: string }) => ({ query: String(input?.query ?? "").trim().slice(0, 80) }))
  .handler(async ({ context, data }) => {
    const m = await import("./billing.server");
    return data.query.length < 2 ? [] : m.findAccounts(context.userId, data.query);
  });

export const saveAgreement = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { targetUserId: string; kind: string; amountKr: number; period: string; payment: string; note?: string }) => ({
    targetUserId: String(input?.targetUserId ?? "").slice(0, 80),
    kind: String(input?.kind ?? "klub"),
    amountKr: Number(input?.amountKr),
    period: String(input?.period ?? ""),
    payment: String(input?.payment ?? "invoice"),
    note: String(input?.note ?? "").slice(0, 300),
  }))
  .handler(async ({ context, data }) => (await import("./billing.server")).saveAgreement(context.userId, data));

export const registerAgreementPayment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { targetUserId: string; periods?: number }) => ({ targetUserId: String(input?.targetUserId ?? "").slice(0, 80), periods: Number(input?.periods) || 1 }))
  .handler(async ({ context, data }) => (await import("./billing.server")).registerAgreementPayment(context.userId, data.targetUserId, data.periods));

export const endAgreement = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { targetUserId: string }) => ({ targetUserId: String(input?.targetUserId ?? "").slice(0, 80) }))
  .handler(async ({ context, data }) => (await import("./billing.server")).endAgreement(context.userId, data.targetUserId));
