import { createHash } from "node:crypto";
import { cacheGetStable, cacheSetStable } from "./cache.server";

/**
 * Flytter billeder (spillerfotos, holdlogoer, sponsorlogoer) ud af tavlens JSON og over i
 * Vercel Blob, så databasen kun gemmer en kort URL i stedet for 50-150 KB tekst pr. billede.
 *
 * Fejlsikker: mangler BLOB_READ_WRITE_TOKEN, eller fejler en upload, bliver billedet bare
 * liggende som data-URL – præcis som før. Intet går tabt, og ingen bliver låst ude.
 */

const MIN_LENGTH = 2000;
const MAX_BYTES = 4_000_000;
const TYPES: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
};
const UPLOAD_TIMEOUT_MS = 4000;
let pausedUntil = 0;
const DATA_URL = /^data:(image\/[a-z+.-]+);base64,([A-Za-z0-9+/=]+)$/;

export function blobConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

type PutFn = (path: string, body: Buffer, contentType: string) => Promise<string>;

let putImpl: PutFn | null = null;
async function getPut(): Promise<PutFn> {
  if (putImpl) return putImpl;
  const { put } = await import("@vercel/blob");
  putImpl = async (path, body, contentType) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), UPLOAD_TIMEOUT_MS);
    try {
      const res = await put(path, body, {
        abortSignal: ctrl.signal,
        access: "public",
        contentType,
        addRandomSuffix: false,
        allowOverwrite: true,
        cacheControlMaxAge: 31_536_000,
      });
      return res.url;
    } finally {
      clearTimeout(timer);
    }
  };
  return putImpl;
}

/** Kun til test: erstat uploaden med en falsk. */
export function __setBlobPutForTest(fn: PutFn | null) {
  putImpl = fn;
}

async function uploadDataUrl(dataUrl: string): Promise<string | null> {
  const match = DATA_URL.exec(dataUrl);
  if (!match) return null;
  const ext = TYPES[match[1]];
  if (!ext) return null; // fx SVG bliver liggende som data-URL
  const hash = createHash("sha256").update(dataUrl).digest("hex").slice(0, 40);
  const known = await cacheGetStable(`blob:${hash}`);
  if (known) return known;
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > MAX_BYTES) return null;
  const put = await getPut();
  const url = await put(`tavle/${hash}.${ext}`, bytes, match[1]);
  await cacheSetStable(`blob:${hash}`, url, 30 * 24 * 3600);
  return url;
}

function collect(value: unknown, out: Set<string>) {
  if (typeof value === "string") {
    if (value.length >= MIN_LENGTH && value.startsWith("data:image/")) out.add(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collect(item, out);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value as Record<string, unknown>)) collect(item, out);
  }
}

function replace(value: unknown, map: Map<string, string>): unknown {
  if (typeof value === "string") return map.get(value) ?? value;
  if (Array.isArray(value)) return value.map((item) => replace(item, map));
  if (value && typeof value === "object") {
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>))
      next[k] = replace(v, map);
    return next;
  }
  return value;
}

/** Returnerer tavlens JSON med billeder skiftet ud med Blob-URL'er (eller uændret ved fejl). */
export async function externalizeImages(state: string): Promise<string> {
  if (!blobConfigured() && !putImpl) return state;
  if (!state.includes("data:image/")) return state;
  let data: unknown;
  try {
    data = JSON.parse(state);
  } catch {
    return state;
  }
  if (Date.now() < pausedUntil) return state;
  const found = new Set<string>();
  collect(data, found);
  if (!found.size) return state;
  const map = new Map<string, string>();
  const list = [...found];
  for (let i = 0; i < list.length && Date.now() >= pausedUntil; i += 4) {
    await Promise.all(
      list.slice(i, i + 4).map(async (dataUrl) => {
        try {
          const url = await uploadDataUrl(dataUrl);
          if (url) map.set(dataUrl, url);
        } catch (error) {
          // Svarer Blob ikke, holder vi pause i et minut, så gemning af tavlen ikke bliver langsom.
          pausedUntil = Date.now() + 60_000;
          console.warn(
            "[blob] upload fejlede – billedet gemmes i databasen som før:",
            (error as Error).message,
          );
        }
      }),
    );
  }
  if (!map.size) return state;
  return JSON.stringify(replace(data, map));
}
