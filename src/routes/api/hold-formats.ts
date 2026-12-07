import { createFileRoute } from "@tanstack/react-router";
import { getSessionUser } from "@/lib/auth/verify.server";

/** Holdformater til alle tavler. GET = liste (+ om kalderen må udgive) · POST = udgiv/ret · DELETE ?id= = fjern. */
const json = (data: unknown, status = 200, cache = "no-store") => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache } });
function bearer(request: Request) {
  const h = request.headers.get("authorization") || "";
  return h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : undefined;
}
async function run(request: Request, fn: (userId: string, S: typeof import("@/lib/hold-formats.server")) => Promise<unknown>) {
  const S = await import("@/lib/hold-formats.server");
  const user = await getSessionUser(bearer(request));
  if (!user) return json({ error: "Log ind først." }, 401);
  try {
    return json(await fn(user.id, S));
  } catch (e) {
    if (e instanceof S.FormatError) return json({ error: e.message }, 400);
    console.error("[hold-formats]", e);
    return json({ error: "Det gik galt – prøv igen." }, 500);
  }
}

export const Route = createFileRoute("/api/hold-formats")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const S = await import("@/lib/hold-formats.server");
        const user = await getSessionUser(bearer(request)).catch(() => null);
        try {
          return json({ formats: await S.listFormats(), canPublish: await S.canPublish(user?.id) });
        } catch (e) {
          console.error("[hold-formats]", e);
          return json({ formats: [], canPublish: false });
        }
      },
      POST: ({ request }) => run(request, async (uid, S) => S.publishFormat(uid, (await request.json().catch(() => ({}))) as Record<string, unknown>)),
      DELETE: ({ request }) => run(request, async (uid, S) => { await S.retireFormat(uid, new URL(request.url).searchParams.get("id") || ""); return { ok: true }; }),
    },
  },
});
