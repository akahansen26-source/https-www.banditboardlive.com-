import { createFileRoute } from "@tanstack/react-router";

/** Billede af en vare i butikken (adressen indeholder en version, så den kan caches længe). */
export const Route = createFileRoute("/api/butik/billede/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { shopImage } = await import("@/lib/shop.server");
        const p = await shopImage(params.id).catch(() => null);
        if (!p) return new Response("Ikke fundet", { status: 404 });
        return new Response(new Uint8Array(p.body), { headers: { "content-type": p.type, "cache-control": "public, max-age=86400, immutable", "x-content-type-options": "nosniff" } });
      },
    },
  },
});
