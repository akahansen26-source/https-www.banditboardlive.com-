/**
 * Vejledende priser i andre valutaer. Valget gemmes i browseren og afhænger ikke af IP/land –
 * og det ændrer aldrig beløbet: der trækkes altid i danske kroner (se fx-shared.ts).
 */
import { useEffect, useState } from "react";
import { CURRENCIES, CURRENCY_LABEL, convert, defaultCurrency, isCurrency, money, type Currency, type FxRates } from "@/lib/fx-shared";

const KEY = "bb_valuta";

export function useDisplayCurrency(fx: FxRates | null | undefined): [Currency, (c: Currency) => void] {
  const [cur, setCur] = useState<Currency>("DKK");
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(KEY); } catch { /* privat tilstand */ }
    setCur(isCurrency(saved) ? saved : defaultCurrency(navigator.languages?.length ? navigator.languages : [navigator.language]));
  }, []);
  const set = (c: Currency) => {
    setCur(c);
    try { localStorage.setItem(KEY, c); } catch { /* ignorér */ }
  };
  // Uden kurser kan der kun vises kroner.
  return [fx && cur !== "DKK" && fx.perDkk[cur] ? cur : "DKK", set];
}

export function CurrencySelect({ fx, value, onChange }: { fx: FxRates | null | undefined; value: Currency; onChange: (c: Currency) => void }) {
  if (!fx) return null;
  const list = CURRENCIES.filter((c) => c === "DKK" || fx.perDkk[c]);
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="text-muted">Vis priser i</span>
      <select className="min-h-11 rounded-xl border border-line bg-surface px-3 font-semibold" value={value} onChange={(e) => onChange(e.target.value as Currency)}>
        {list.map((c) => <option key={c} value={c}>{CURRENCY_LABEL[c]}</option>)}
      </select>
    </label>
  );
}

/** "≈ 13 €" for et beløb i øre – eller kroner, hvis der vises kroner. */
export function fmt(ore: number, cur: Currency, fx: FxRates | null | undefined, kr: (o: number) => string): string {
  if (cur === "DKK") return kr(ore);
  const v = convert(ore, cur, fx);
  return v === null ? kr(ore) : `≈ ${money(v, cur)}`;
}

/** Forklaring under prisen, når den vises i en anden valuta. */
export function CurrencyNote({ cur, fx, payOre, kr }: { cur: Currency; fx: FxRates | null | undefined; payOre: number; kr: (o: number) => string }) {
  if (cur === "DKK" || !fx) return null;
  const date = new Date(`${fx.date}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  return (
    <p className="mt-2 rounded-xl border border-line bg-bg px-3 py-2 text-xs text-muted">
      Du betaler <b className="text-fg">{kr(payOre)}</b> (danske kroner). Beløbet i {cur} er kun vejledende – omregnet med Den Europæiske Centralbanks kurs fra {date}. Din bank omregner selv og kan tage et gebyr. Prisen er den samme, uanset hvilket land du betaler fra.
    </p>
  );
}
