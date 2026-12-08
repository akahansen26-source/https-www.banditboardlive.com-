/**
 * Dagskurser fra Den Europæiske Centralbank (gratis, ingen nøgle). Hentes højst et par gange
 * i døgnet og gemmes i cachen. Svarer ECB ikke, bruges den sidst hentede kurs (op til 7 dage);
 * findes der ingen, vises priserne kun i kroner.
 */
import { cacheGet, cacheGetStable, cacheSet, cacheSetStable } from "./cache.server";
import { parseEcb, type FxRates } from "./fx-shared";

const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
const FRESH = "fx:ecb:fresh";
const LAST = "fx:ecb:last";

let inflight: Promise<FxRates | null> | null = null;

async function fetchEcb(): Promise<FxRates | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 2500);
  try {
    const res = await fetch(ECB_URL, { signal: ctrl.signal, headers: { accept: "application/xml,text/xml" } });
    if (!res.ok) return null;
    return parseEcb(await res.text());
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export async function getFxRates(): Promise<FxRates | null> {
  const fresh = await cacheGet(FRESH, 600).catch(() => null);
  if (fresh) return JSON.parse(fresh) as FxRates;
  inflight ??= (async () => {
    const got = await fetchEcb();
    if (got) {
      const s = JSON.stringify(got);
      await Promise.all([cacheSet(FRESH, s, 6 * 3600, 600), cacheSetStable(LAST, s, 7 * 24 * 3600)]).catch(() => {});
      return got;
    }
    // ECB svarer ikke: prøv igen om et kvarter, og brug imens den sidste kurs.
    const last = await cacheGetStable(LAST).catch(() => null);
    if (last) await cacheSet(FRESH, last, 900, 600).catch(() => {});
    return last ? (JSON.parse(last) as FxRates) : null;
  })().finally(() => { inflight = null; });
  return inflight;
}
