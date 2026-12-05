import { createFileRoute } from "@tanstack/react-router";
import { handleWebhook } from "@/lib/billing.server";

/** Stripe sender betalinger og abonnementsændringer hertil (signeret med STRIPE_WEBHOOK_SECRET). */
export const Route = createFileRoute("/api/billing/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        try {
          const res = await handleWebhook(raw, request.headers.get("stripe-signature") || "");
          return new Response(res.body, { status: res.status });
        } catch (err) {
          console.error("[billing] webhook", err);
          return new Response("error", { status: 500 });
        }
      },
    },
  },
});
