/** Serverfunktioner til livestream-kanaler (administration af egne kanaler). */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { ChannelInput } from "@/lib/live-shared";

const S = () => import("./live.server");
const str = (v: unknown, max: number) => String(v ?? "").slice(0, max);

export const getMyChannels = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await S()).myChannels(context.userId));

export const saveChannel = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((i: Partial<ChannelInput> & { platform?: string }) => ({
    id: str(i?.id, 40), url: str(i?.url, 300), title: str(i?.title, 120), venue: str(i?.venue, 120), country: str(i?.country, 4), region: str(i?.region, 60), sportId: str(i?.sportId, 40), platform: str(i?.platform, 10),
  }))
  .handler(async ({ context, data }) => (await S()).saveChannel(context.userId, data));

export const deleteChannel = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((i: { id: string }) => ({ id: str(i?.id, 40) }))
  .handler(async ({ context, data }) => { await (await S()).deleteChannel(context.userId, data.id); return { ok: true }; });

export const setManualLive = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((i: { id: string; on: boolean }) => ({ id: str(i?.id, 40), on: i?.on === true }))
  .handler(async ({ context, data }) => (await S()).setManualLive(context.userId, data.id, data.on));

export const setChannelHidden = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((i: { id: string; hidden: boolean }) => ({ id: str(i?.id, 40), hidden: i?.hidden === true }))
  .handler(async ({ context, data }) => { await (await S()).setHidden(context.userId, data.id, data.hidden); return { ok: true }; });
