/** Offentlige serverfunktioner til egne scoreboard-designs (OBS-overlay og forhåndsvisning). */
import { createServerFn } from "@tanstack/react-start";
import type { OwnDesign } from "./designs.server";

const str = (v: unknown, n = 40) => String(v ?? "").slice(0, n);

export const getMatchDesign = createServerFn({ method: "GET" })
  .validator((d: { id: string; key?: string }) => ({ id: str(d?.id), key: d?.key ? str(d.key) : undefined }))
  .handler(async ({ data }): Promise<OwnDesign | null> => (await import("./designs.server")).designForMatch(data.id, data.key));

export const getOwnDesign = createServerFn({ method: "GET" })
  .validator((d: { id: string }) => ({ id: str(d?.id) }))
  .handler(async ({ data }): Promise<OwnDesign | null> => (await import("./designs.server")).readDesign(data.id));
