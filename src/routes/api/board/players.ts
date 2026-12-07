import { createFileRoute } from "@tanstack/react-router";
import { getSessionUser } from "@/lib/auth/verify.server";

/**
 * Tavlens adgang til landskartoteket:
 *  GET ?q=navn        søg (kun synlige spillere)
 *  GET ?ids=a,b,c     seneste navn/klub/foto for stedets koblede spillere
 *  POST {playerId, localId}   hent spilleren ind på tavlen
 *  DELETE ?id=…       fjern koblingen (spilleren bliver lokal)
 */
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
function bearer(request: Request) {
  const h = request.headers.get("authorization") || "";
  return h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : undefined;
}
async function run(request: Request, fn: (userId: string, S: typeof import("@/lib/players.server")) => Promise<unknown>) {
  const user = await getSessionUser(bearer(request));
  if (!user) return json({ error: "Log ind for at bruge landskartoteket." }, 401);
  const S = await import("@/lib/players.server");
  try {
    return json(await fn(user.id, S));
  } catch (e) {
    if (e instanceof S.PlayerError) return json({ error: e.message }, /Pro/.test(e.message) ? 403 : 400);
    console.error("[players]", e);
    return json({ error: "Det gik galt – prøv igen." }, 500);
  }
}

export const Route = createFileRoute("/api/board/players")({
  server: {
    handlers: {
      GET: ({ request }) => run(request, (uid, S) => {
        const u = new URL(request.url);
        const ids = u.searchParams.get("ids");
        return ids != null ? S.venueRefresh(uid, ids.split(",")) : S.venueSearch(uid, u.searchParams.get("q") || "");
      }),
      POST: ({ request }) => run(request, async (uid, S) => {
        const b = (await request.json().catch(() => ({}))) as { playerId?: string; localId?: string };
        return S.venueAdd(uid, String(b.playerId ?? ""), String(b.localId ?? ""));
      }),
      DELETE: ({ request }) => run(request, async (uid, S) => {
        await S.venueUnlink(uid, new URL(request.url).searchParams.get("id") || "");
        return { ok: true };
      }),
    },
  },
});
