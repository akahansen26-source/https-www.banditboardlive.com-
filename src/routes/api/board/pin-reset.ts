import { createFileRoute } from "@tanstack/react-router";

/**
 * "Glemt admin-PIN?" på scoreboardet: PIN'en må kun nulstilles af kontoens ejer lige efter
 * et nyt login (inden for 10 minutter). Svarer { fresh: true } når det er tilfældet.
 */
const FRESH_MS = 10 * 60_000;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export const Route = createFileRoute("/api/board/pin-reset")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { auth } = await import("@/lib/auth/server");
        const headers = new Headers(request.headers);
        // Altid den rigtige session fra databasen (ikke den cachede cookie), så oprettelsestidspunktet er korrekt.
        const session = await auth.api.getSession({ headers, query: { disableCookieCache: true } }).catch(() => null);
        if (!session?.user) return json({ error: "Unauthorized" }, 401);
        const created = new Date(session.session.createdAt).getTime();
        const fresh = Number.isFinite(created) && Date.now() - created < FRESH_MS;
        return json({ fresh, email: session.user.email ?? "" });
      },
    },
  },
});
