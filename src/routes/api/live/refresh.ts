import { createFileRoute } from "@tanstack/react-router";

/**
 * Tjekker hos YouTube/Twitch/Kick, om kanalerne sender. Kaldes af Live-siden, når data er mere end 90 sek. gamle.
 * Billigt og sikkert at kalde ofte: hver kanal tjekkes højst én gang pr. 90 sek. (rækkerne låses i databasen),
 * og en kort lås i cachen gør, at mange samtidige besøgende kun udløser ét tjek.
 */
export const Route = createFileRoute("/api/live/refresh")({
  server: {
    handlers: {
      POST: async () => {
        const { cacheGet, cacheSet } = await import("@/lib/cache.server");
        if (await cacheGet("live:refresh-lock")) return Response.json({ checked: 0, busy: true });
        await cacheSet("live:refresh-lock", "1", 20, 20);
        try {
          const { refreshStale } = await import("@/lib/live.server");
          return Response.json(await refreshStale());
        } catch (e) {
          console.error("[live refresh]", e);
          return Response.json({ checked: 0, error: true }, { status: 500 });
        }
      },
    },
  },
});
