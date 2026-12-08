/**
 * Visning af priser i andre valutaer.
 *
 * Vigtigt: Der trækkes ALTID i danske kroner, og beløbet bestemmes på serveren ud fra
 * periode og rabatkode – aldrig ud fra land, IP-adresse eller valgt valuta. Omregningen her
 * er kun vejledende. Derfor kan man ikke få en lavere pris ved at skifte land med en VPN:
 * prisen er den samme overalt, og kortets bank omregner selv fra kroner.
 */

export const CURRENCIES = ["DKK", "EUR", "USD", "GBP", "SEK", "NOK", "PLN", "CHF"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Kurser: hvor meget 1 dansk krone er i hver valuta (fra Den Europæiske Centralbank). */
export type FxRates = { date: string; perDkk: Partial<Record<Currency, number>> };

export const CURRENCY_LABEL: Record<Currency, string> = {
  DKK: "Danske kroner (DKK)",
  EUR: "Euro (EUR)",
  USD: "US-dollar (USD)",
  GBP: "Britiske pund (GBP)",
  SEK: "Svenske kroner (SEK)",
  NOK: "Norske kroner (NOK)",
  PLN: "Polske zloty (PLN)",
  CHF: "Schweizerfranc (CHF)",
};

export const isCurrency = (v: unknown): v is Currency => typeof v === "string" && (CURRENCIES as readonly string[]).includes(v);

/**
 * Standardvaluta ud fra browserens sprog/region (ikke IP-adressen).
 * Det er kun et visningsvalg – brugeren kan altid skifte.
 */
export function defaultCurrency(langs: readonly string[]): Currency {
  for (const raw of langs) {
    const [lang, region = ""] = raw.toLowerCase().split(/[-_]/);
    const r = region.toUpperCase();
    if (r === "DK" || lang === "da") return "DKK";
    if (r === "SE" || lang === "sv") return "SEK";
    if (r === "NO" || lang === "nb" || lang === "nn" || lang === "no") return "NOK";
    if (r === "PL" || lang === "pl") return "PLN";
    if (r === "CH") return "CHF";
    if (r === "GB") return "GBP";
    if (r === "US") return "USD";
    if (["de", "fi", "nl", "fr", "es", "it", "pt", "et", "lv", "lt", "sk", "sl", "el", "ga", "mt", "hr"].includes(lang)) return "EUR";
    if (lang === "en") return "EUR";
  }
  return "DKK";
}

/** Omregner øre (DKK) til beløb i valutaen – null hvis kursen mangler. */
export function convert(ore: number, cur: Currency, fx: FxRates | null | undefined): number | null {
  if (cur === "DKK") return ore / 100;
  const r = fx?.perDkk[cur];
  return r && Number.isFinite(r) && r > 0 ? (ore / 100) * r : null;
}

/** Formaterer et beløb i valutaen; omregnede beløb rundes til hele enheder, hvis de er store nok. */
export function money(amount: number, cur: Currency, locale?: string): string {
  const whole = cur === "DKK" || cur === "SEK" || cur === "NOK" || amount >= 100;
  return new Intl.NumberFormat(locale || undefined, {
    style: "currency",
    currency: cur,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(whole ? Math.round(amount) : amount);
}

/** Læser ECB's dagskurser (XML, basis euro) og omregner til "pr. dansk krone". */
export function parseEcb(xml: string): FxRates | null {
  const date = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  const eur: Record<string, number> = { EUR: 1 };
  for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) eur[m[1]] = Number(m[2]);
  const dkk = eur.DKK;
  if (!date || !dkk || !Number.isFinite(dkk)) return null;
  const perDkk: FxRates["perDkk"] = {};
  for (const c of CURRENCIES) {
    if (c === "DKK") continue;
    const v = eur[c];
    if (v && Number.isFinite(v)) perDkk[c] = v / dkk;
  }
  return Object.keys(perDkk).length ? { date, perDkk } : null;
}
