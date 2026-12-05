import { useEffect, useState } from "react";

type Lang = { code: string; name: string; flag: string };
type I18n = { langs: Lang[]; lang: string; setLang: (code: string) => void; start: () => void };

declare global {
  interface Window {
    bbI18n?: I18n;
  }
}

const FALLBACK: Lang[] = [{ code: "da", name: "Dansk", flag: "🇩🇰" }];

/** Sprogvælger. Navnene står altid på eget sprog, så de ikke oversættes (data-no-i18n). */
export function LanguagePicker({ compact = false }: { compact?: boolean }) {
  const [langs, setLangs] = useState<Lang[]>(FALLBACK);
  const [lang, setLang] = useState("da");
  useEffect(() => {
    const api = window.bbI18n;
    if (!api) return;
    setLangs(api.langs);
    setLang(api.lang);
  }, []);
  return (
    <label data-no-i18n className={`inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-line bg-surface px-2 text-sm font-semibold hover:border-primary ${compact ? "" : "w-full"}`}>
      <span className="sr-only">Sprog / Language</span>
      <select
        value={lang}
        onChange={(e) => window.bbI18n?.setLang(e.target.value)}
        className="min-h-10 cursor-pointer bg-transparent pr-1 outline-none"
        aria-label="Sprog / Language"
      >
        {langs.map((l) => (
          <option key={l.code} value={l.code} className="bg-surface text-fg">
            {compact ? `${l.flag} ${l.code.toUpperCase()}` : `${l.flag} ${l.name}`}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Starter oversættelsen, når siden er hydreret, så den ikke forstyrrer React.
 * Kaldes fra sidens skal (SiteShell / tavlen). Roden kalder den med en forsinkelse som sikkerhedsnet.
 */
export function useStartI18n(delayMs = 0) {
  useEffect(() => {
    if (!delayMs) { window.bbI18n?.start(); return; }
    const t = window.setTimeout(() => window.bbI18n?.start(), delayMs);
    return () => window.clearTimeout(t);
  }, [delayMs]);
}
