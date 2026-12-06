import { createFileRoute } from "@tanstack/react-router";
import { getSessionUser } from "@/lib/auth/verify.server";
import { DesignError, deleteMyDesign, listMyDesigns, saveMyDesign, setDefaultDesign } from "@/lib/sports/designs.server";

/** Tavlens egne scoreboard-designs pr. sportsgren: GET ?sport= · POST (gem) · PUT (vælg standard) · DELETE ?id= */
function bearer(request: Request): string | undefined {
  const header = request.headers.get("authorization") || "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : undefined;
}
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

async function run(request: Request, fn: (userId: string) => Promise<unknown>) {
  const user = await getSessionUser(bearer(request));
  if (!user) return json({ error: "Log ind for at bruge egne designs." }, 401);
  try {
    return json(await fn(user.id));
  } catch (e) {
    if (e instanceof DesignError) return json({ error: e.message }, /Pro/.test(e.message) ? 403 : 400);
    console.error("[designs]", e);
    return json({ error: "Designet kunne ikke gemmes. Prøv igen." }, 500);
  }
}
async function body(request: Request): Promise<Record<string, unknown>> {
  const t = await request.text();
  if (t.length > 1_300_000) throw new DesignError("Designet er for stort. Brug mindre billeder.");
  try { const v = JSON.parse(t) as unknown; return v && typeof v === "object" ? (v as Record<string, unknown>) : {}; } catch { throw new DesignError("Ugyldigt design."); }
}

export const Route = createFileRoute("/api/board/designs")({
  server: {
    handlers: {
      GET: ({ request }) => run(request, (uid) => listMyDesigns(uid, new URL(request.url).searchParams.get("sport") || undefined)),
      POST: ({ request }) => run(request, async (uid) => saveMyDesign(uid, await body(request))),
      PUT: ({ request }) => run(request, async (uid) => {
        const b = await body(request);
        await setDefaultDesign(uid, String(b.sportId ?? "").slice(0, 40), b.id ? String(b.id) : null);
        return { ok: true };
      }),
      DELETE: ({ request }) => run(request, async (uid) => {
        await deleteMyDesign(uid, new URL(request.url).searchParams.get("id") || "");
        return { ok: true };
      }),
    },
  },
});
