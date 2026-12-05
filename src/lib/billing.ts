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
  .validator((input: { period: string; method: string }) => ({
    period: period(input?.period),
    method: (input?.method === "prepaid" ? "prepaid" : "card") as PayMethod,
  }))
  .handler(async ({ context, data }) => {
    const m = await import("./billing.server");
    return m.startCheckout(context.userId, data.period, data.method);
  });

export const confirmCheckout = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const m = await import("./billing.server");
    return m.confirmCheckout(context.userId);
  });

export const activateDemo = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { period: string }) => ({ period: period(input?.period) }))
  .handler(async ({ context, data }) => {
    const m = await import("./billing.server");
    return m.demoActivate(context.userId, data.period);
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
  .validator((input: { userId: string; months: number }) => ({
    userId: String(input?.userId ?? "").slice(0, 80),
    months: Math.max(0, Math.min(36, Math.round(Number(input?.months) || 0))),
  }))
  .handler(async ({ context, data }) => {
    const m = await import("./billing.server");
    return m.grantManual(context.userId, data.userId, data.months);
  });

export const findBillingAccounts = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: { query: string }) => ({ query: String(input?.query ?? "").trim().slice(0, 80) }))
  .handler(async ({ context, data }) => {
    const m = await import("./billing.server");
    return data.query.length < 2 ? [] : m.findAccounts(context.userId, data.query);
  });
