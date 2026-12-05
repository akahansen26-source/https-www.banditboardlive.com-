import { createFileRoute } from "@tanstack/react-router";
import { handleWebhook } from "@/lib/billing.server";

/** Revolut sender betalinger hertil (signeret med webhookens signeringsnøgle). */
export const Route = createFileRoute("/api/billing/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        try {
          const res = await handleWebhook(
            raw,
            request.headers.get("revolut-request-timestamp") || "",
            request.headers.get("revolut-signature") || "",
          );
          return new Response(res.body, { status: res.status });
        } catch (err) {
          console.error("[billing] webhook", err);
          return new Response("error", { status: 500 });
        }
      },
    },
  },
});
