import { createFileRoute } from "@tanstack/react-router";
import { syncAll } from "@/lib/billing.server";

/**
 * Daglig synkronisering med Revolut (Vercel cron). Ufarlig at kalde: den henter kun status hos
 * Revolut og kører højst én gang i timen.
 */
export const Route = createFileRoute("/api/billing/sync")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const res = await syncAll();
          return Response.json(res);
        } catch (err) {
          console.error("[billing] sync", err);
          return new Response("error", { status: 500 });
        }
      },
    },
  },
});
