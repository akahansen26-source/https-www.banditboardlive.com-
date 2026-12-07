import { createFileRoute } from "@tanstack/react-router";

/** Spillerens foto (adressen indeholder en version, så den kan caches længe). */
export const Route = createFileRoute("/api/spillere/$id/foto")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { photoOf } = await import("@/lib/players.server");
        const p = await photoOf(params.id).catch(() => null);
        if (!p) return new Response("Ikke fundet", { status: 404 });
        return new Response(new Uint8Array(p.body), { headers: { "content-type": p.type, "cache-control": "public, max-age=86400, immutable", "x-content-type-options": "nosniff" } });
      },
    },
  },
});
