import { createFileRoute } from "@tanstack/react-router";

/** Offentligt overblik over livestreams (kanaler + begivenheder med livestream). */
export const Route = createFileRoute("/api/live/")({
  server: {
    handlers: {
      GET: async () => {
        const { liveOverview } = await import("@/lib/live.server");
        try {
          const data = await liveOverview();
          return new Response(JSON.stringify(data), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=10, stale-while-revalidate=30" } });
        } catch (e) {
          console.error("[live]", e);
          return new Response(JSON.stringify({ channels: [], events: [], stale: false, checkedAt: null, error: true }), { status: 500, headers: { "content-type": "application/json" } });
        }
      },
    },
  },
});
