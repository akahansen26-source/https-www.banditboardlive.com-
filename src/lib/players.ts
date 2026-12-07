/** Serverfunktioner til spillerens egen profil og det offentlige kartotek. */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { PlayerInput } from "@/lib/players-shared";

const S = () => import("./players.server");
const str = (v: unknown, n: number) => String(v ?? "").slice(0, n);

export const getMyPlayer = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await S()).getMyPlayer(context.userId));

export const saveMyPlayer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((i: PlayerInput) => ({
    first: str(i?.first, 60), last: str(i?.last, 60), club: str(i?.club, 80), sponsor: str(i?.sponsor, 80), region: str(i?.region, 60), country: str(i?.country, 4),
    visible: i?.visible !== false, photo: typeof i?.photo === "string" ? i.photo.slice(0, 200_000) : undefined,
  }))
  .handler(async ({ context, data }) => (await S()).saveMyPlayer(context.userId, data));

export const deleteMyPlayer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => { await (await S()).deleteMyPlayer(context.userId); return { ok: true }; });

export const leaveVenue = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((i: { venueId: string }) => ({ venueId: str(i?.venueId, 60) }))
  .handler(async ({ context, data }) => { await (await S()).leaveVenue(context.userId, data.venueId); return { ok: true }; });

export const joinVenue = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((i: { key: string; sign?: boolean }) => ({ key: str(i?.key, 80), sign: i?.sign === true }))
  .handler(async ({ context, data }) => (await S()).joinVenueByKey(context.userId, data.key, data.sign));

export const venueForKey = createServerFn({ method: "GET" })
  .validator((i: { key: string }) => ({ key: str(i?.key, 80) }))
  .handler(async ({ data }) => (await S()).venueByKey(data.key));

export const searchPlayers = createServerFn({ method: "GET" })
  .validator((i: { q: string }) => ({ q: str(i?.q, 60) }))
  .handler(async ({ data }) => (await S()).searchPlayers(data.q, 30));

export const hidePlayer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((i: { id: string; hidden: boolean }) => ({ id: str(i?.id, 40), hidden: i?.hidden === true }))
  .handler(async ({ context, data }) => { await (await S()).adminSetHidden(context.userId, data.id, data.hidden); return { ok: true }; });
