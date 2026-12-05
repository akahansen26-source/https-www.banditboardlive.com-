import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

const code = (input: { code?: string }) => ({ code: String(input?.code ?? "").slice(0, 20) });

export const getAdminSecurity = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await import("./admin-security.server")).securityStatus(context.userId));

export const beginAdminSetup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await import("./admin-security.server")).beginSetup(context.userId));

export const confirmAdminSetup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { code?: string; secret?: string }) => ({ ...code(input), secret: String(input?.secret ?? "").slice(0, 64) }))
  .handler(async ({ context, data }) => (await import("./admin-security.server")).confirmSetup(context.userId, data.code, data.secret));

export const unlockAdmin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(code)
  .handler(async ({ context, data }) => (await import("./admin-security.server")).unlock(context.userId, data.code));

export const lockAdmin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { everywhere?: boolean }) => ({ everywhere: input?.everywhere === true }))
  .handler(async ({ context, data }) => {
    await (await import("./admin-security.server")).lock(context.userId, data.everywhere);
    return { ok: true };
  });

export const newRecoveryCodes = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await import("./admin-security.server")).newRecovery(context.userId));

export const listAdminTwoFactor = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await import("./admin-security.server")).adminsWithStatus(context.userId));

export const resetAdminTwoFactor = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { userId?: string }) => ({ userId: String(input?.userId ?? "").slice(0, 80) }))
  .handler(async ({ context, data }) => {
    await (await import("./admin-security.server")).resetFor(context.userId, data.userId);
    return { ok: true };
  });

export const getAdminOverview = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await import("./admin-security.server")).overview(context.userId));
