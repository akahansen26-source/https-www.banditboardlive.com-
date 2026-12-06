import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { EventInput } from "@/lib/events-shared";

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

const S = () => import("./events.server");
const str = (v: unknown, max: number) => String(v ?? "").slice(0, max);

export const listEvents = createServerFn({ method: "GET" })
  .middleware([optionalUser])
  .validator((input: { from?: string; to?: string; tournamentId?: string; mine?: boolean } | undefined) => ({
    from: str(input?.from, 40), to: str(input?.to, 40), tournamentId: str(input?.tournamentId, 80), mine: input?.mine === true,
  }))
  .handler(async ({ context, data }) => (await S()).listEvents(context.userId, data));

export const getEvent = createServerFn({ method: "GET" })
  .middleware([optionalUser])
  .validator((input: { id: string }) => ({ id: str(input?.id, 80) }))
  .handler(async ({ context, data }) => (await S()).readEvent(context.userId, data.id));

export const saveEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: Partial<EventInput>) => input ?? {})
  .handler(async ({ context, data }) => (await S()).saveEvent(context.userId, data));

export const deleteEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: str(input?.id, 80) }))
  .handler(async ({ context, data }) => { await (await S()).deleteEvent(context.userId, data.id); return { ok: true }; });

export const registerForEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; name?: string; contact?: string; note?: string }) => ({ id: str(input?.id, 80), name: str(input?.name, 120), contact: str(input?.contact, 120), note: str(input?.note, 300) }))
  .handler(async ({ context, data }) => { await (await S()).register(context.userId, data.id, data); return { ok: true }; });

export const unregisterFromEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: str(input?.id, 80) }))
  .handler(async ({ context, data }) => { await (await S()).unregister(context.userId, data.id); return { ok: true }; });

export const updateEventRegistration = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { eventId: string; regId: string; paid?: boolean; remove?: boolean }) => ({
    eventId: str(input?.eventId, 80), regId: str(input?.regId, 20), paid: typeof input?.paid === "boolean" ? input.paid : undefined, remove: input?.remove === true,
  }))
  .handler(async ({ context, data }) => { await (await S()).updateRegistration(context.userId, data.eventId, data.regId, data); return { ok: true }; });

export const getOrganizerInfo = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const s = await S();
    const [defaults, tournaments] = await Promise.all([s.organizerDefaults(context.userId), s.myTournaments(context.userId)]);
    return { ...defaults, tournaments };
  });
