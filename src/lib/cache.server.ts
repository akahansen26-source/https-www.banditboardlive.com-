/**
 * Lille, fejlsikker cache oven på Upstash Redis (REST-API via fetch – ingen ekstra pakke).
 *
 * Læser KV_REST_API_URL/KV_REST_API_TOKEN (Vercel-integrationen) eller
 * UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN. Mangler de, eller svarer Redis ikke
 * hurtigt, bruges en hukommelses-cache pr. server-instans, og alt falder tilbage til
 * databasen. Cachen må aldrig kunne låse en kunde ude – den kan kun spare opslag.
 */

const URL_ = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/+$/, "");
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const TIMEOUT_MS = 700;

let downUntil = 0;
const local = new Map<string, { v: string; exp: number }>();

export function redisConfigured(): boolean {
  return Boolean(URL_ && TOKEN);
}

function localGet(key: string): string | null {
  const hit = local.get(key);
  if (!hit) return null;
  if (hit.exp < Date.now()) {
    local.delete(key);
    return null;
  }
  return hit.v;
}

function localSet(key: string, value: string, ttl: number) {
  if (local.size > 5000) {
    const now = Date.now();
    for (const [k, v] of local) if (v.exp < now) local.delete(k);
    if (local.size > 5000) local.clear();
  }
  local.set(key, { v: value, exp: Date.now() + ttl * 1000 });
}

async function redis(command: (string | number)[]): Promise<unknown> {
  if (!redisConfigured() || Date.now() < downUntil) return undefined;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(URL_, {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify(command),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`redis ${res.status}`);
    const body = (await res.json()) as { result?: unknown; error?: string };
    if (body.error) throw new Error(body.error);
    return body.result ?? null;
  } catch (error) {
    // Hold pause et halvt minut, så en langsom Redis ikke gør hver forespørgsel langsom.
    downUntil = Date.now() + 30_000;
    console.warn("[cache] Redis svarer ikke – bruger databasen direkte:", (error as Error).message);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Delte værdier ligger kun i Redis, så alle server-instanser ser det samme med det samme.
 * `localSeconds` slår en kort hukommelses-cache til – kun for ting, hvor lidt forsinkelse er
 * ufarligt (fx hvem en login-cookie tilhører). Uden Redis gemmes kun dét, der har `localSeconds`.
 */
export async function cacheGet(key: string, localSeconds = 0): Promise<string | null> {
  if (localSeconds > 0 || !redisConfigured()) {
    const mem = localGet(key);
    if (mem !== null) return mem;
  }
  const remote = await redis(["GET", key]);
  if (typeof remote === "string") {
    if (localSeconds > 0) localSet(key, remote, localSeconds);
    return remote;
  }
  return null;
}

export async function cacheSet(key: string, value: string, ttlSeconds: number, localSeconds = 0): Promise<void> {
  if (localSeconds > 0) localSet(key, value, Math.min(ttlSeconds, localSeconds));
  else if (!redisConfigured()) local.delete(key);
  await redis(["SET", key, value, "EX", Math.max(1, Math.round(ttlSeconds))]);
}

export async function cacheDel(key: string): Promise<void> {
  local.delete(key);
  await redis(["DEL", key]);
}

/** Til værdier der aldrig ændres (fx billede-hash → URL): må ligge længe i hukommelsen. */
export async function cacheGetStable(key: string): Promise<string | null> {
  return cacheGet(key, 3600);
}

export async function cacheSetStable(key: string, value: string, ttlSeconds: number): Promise<void> {
  await cacheSet(key, value, ttlSeconds, 3600);
}
