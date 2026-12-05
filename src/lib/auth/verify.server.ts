import "@/lib/env-guard";
import { getRequest } from "@tanstack/react-start/server";
import { gateIdentityEnabled } from "./gate-identity.server";
import { createHash } from "node:crypto";
import { cacheGet, cacheSet } from "@/lib/cache.server";
import { auth, authConfigured, SESSION_TOKEN_COOKIE } from "./server";

/**
 * Server-side session resolution (server-only).
 *
 * Because this app runs its OWN Better Auth at same-origin `/api/auth/*`, the
 * session cookie is sent with every request to this app — server functions AND
 * SSR loaders included. So we resolve the user straight from the request cookies
 * via `auth.api.getSession` (no client-minted JWT needed). Never trust a
 * client-supplied user id — only the result of this verification.
 */

/** True when a real database is configured server-side. */
const databaseConfigured = Boolean(process.env.DATABASE_URL?.trim());

/** Re-export so callers can branch on it without importing `server.ts`. */
export { authConfigured };

if (databaseConfigured && !authConfigured) {
  console.error(
    "[auth] DATABASE_URL is set but auth is disabled (VITE_AUTH_ENABLED=false) " +
      "— requireUserId() will reject every request (fail closed) rather than " +
      "share one dev user on a real database.",
  );
}

/** Dev fallback user id, used only when auth is disabled (VITE_AUTH_ENABLED=false). */
export const DEV_USER_ID = "dev-user";

/**
 * Thrown by `requireUserId` when the caller has no valid session. Carries
 * `status: 401`; the message is a stable contract — match
 * `err.message === "Unauthorized"` client-side to send the visitor to sign-in.
 */
export class UnauthorizedError extends Error {
  readonly status = 401;
  constructor() {
    super("Unauthorized");
    this.name = "UnauthorizedError";
  }
}

export type VerifiedUser = { id: string; email: string | null };

/**
 * Hvem der står bag den aktuelle forespørgsel, og med hvilket login-bevis (cookie eller
 * bearer-token). Bruges af administrationslåsen, så den kender sessionen, uanset hvordan
 * man er logget ind (fx Google-login i et pop-up-vindue, der bruger bearer-token).
 */
const callers = new WeakMap<Request, { userId: string; token: string }>();

function rawCookieToken(request: Request): string {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_TOKEN_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return "";
}

function rememberCaller(userId: string, bearerToken?: string) {
  const request = getRequest();
  if (!request) return;
  const auth = request.headers.get("authorization") || "";
  const token = bearerToken || (/^bearer\s+/i.test(auth) ? auth.replace(/^bearer\s+/i, "").trim() : "") || rawCookieToken(request);
  callers.set(request, { userId, token: decodeURIComponent(token) });
}

/** Den verificerede bruger og login-beviset for den aktuelle forespørgsel (eller null). */
export function currentCaller(): { userId: string; token: string } | null {
  const request = getRequest();
  return request ? callers.get(request) ?? null : null;
}

/**
 * Resolve the signed-in user from the current request, or `null` when auth isn't
 * configured / nobody is signed in. Safe to call from server functions and SSR
 * loaders.
 *
 * `bearerToken` is for the LIVE PREVIEW: the app runs in a partitioned iframe
 * whose cookies don't reach the server, so `authMiddleware` forwards the session
 * as a bearer token, which we present as `Authorization: Bearer …` (the `bearer`
 * plugin resolves it). When deployed no token is passed and the cookie is used.
 */
export async function getSessionUser(
  bearerToken?: string,
): Promise<VerifiedUser | null> {
  if (!authConfigured && !gateIdentityEnabled()) return null;
  const request = getRequest();
  if (!request) return null;
  let headers = request.headers;
  if (bearerToken) {
    headers = new Headers(request.headers);
    headers.set("Authorization", `Bearer ${bearerToken}`);
  }
  const session = await auth.api.getSession({ headers });
  if (!session?.user) return null;
  rememberCaller(session.user.id, bearerToken);
  return { id: session.user.id, email: session.user.email ?? null };
}

function sessionKey(request: Request, bearerToken?: string): string | null {
  let raw = bearerToken || "";
  if (!raw) {
    const cookie = request.headers.get("cookie") || "";
    for (const part of cookie.split(";")) {
      const [name, ...rest] = part.trim().split("=");
      if (name === SESSION_TOKEN_COOKIE) raw = rest.join("=");
    }
  }
  if (!raw) return null;
  return `sess:${createHash("sha256").update(raw).digest("hex").slice(0, 40)}`;
}

/**
 * Som `getSessionUser`, men husker i op til et minut hvem en gyldig login-cookie tilhører.
 * Bruges kun til tavlens hyppige polling, så hver 3. sekunds-forespørgsel ikke slår op i
 * databasen. Kun bekræftede sessioner gemmes – en falsk cookie bliver aldrig cachet.
 */
export async function getSessionUserCached(bearerToken?: string): Promise<VerifiedUser | null> {
  if (!authConfigured && !gateIdentityEnabled()) return null;
  const request = getRequest();
  if (!request) return null;
  const key = sessionKey(request, bearerToken);
  if (key) {
    const hit = await cacheGet(key, 30);
    if (hit) {
      try {
        const cached = JSON.parse(hit) as VerifiedUser;
        rememberCaller(cached.id, bearerToken);
        return cached;
      } catch {
        // ignorer
      }
    }
  }
  const user = await getSessionUser(bearerToken);
  if (user && key) await cacheSet(key, JSON.stringify(user), 60, 30);
  return user;
}

/**
 * Resolve the current user id for a server function, or throw when unauthorized.
 * Prefer `authMiddleware` (`./middleware`), which calls this for you.
 * - Auth enabled -> the verified session user id; throws
 *   `UnauthorizedError` when signed out. Works in the sandbox preview too (real
 *   sign-in via the baked preview client).
 * - Auth disabled (`VITE_AUTH_ENABLED=false`) + `DATABASE_URL` set -> throw (fail
 *   closed): one shared dev user on a real database would let every visitor
 *   read/write everyone's rows.
 * - Auth disabled + no database -> the shared dev user id.
 */
export async function requireUserId(bearerToken?: string): Promise<string> {
  if (!authConfigured && !gateIdentityEnabled()) {
    if (databaseConfigured) {
      throw new Error(
        "Auth is disabled (VITE_AUTH_ENABLED=false) but DATABASE_URL is set — " +
          "refusing to fall back to the shared dev user against a real database.",
      );
    }
    return DEV_USER_ID;
  }
  const user = await getSessionUser(bearerToken);
  if (!user) throw new UnauthorizedError();
  return user.id;
}
