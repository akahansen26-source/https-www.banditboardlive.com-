/**
 * "Nyt i BanditBoard": nyhederne ligger i den statiske fil /nyt.json (ingen database, caches af CDN'et).
 * Hvad brugeren har set, huskes i browseren (localStorage) – det deles med tavlen, da de er på samme domæne.
 */
import { useEffect, useState } from "react";

export type NewsEntry = { id: string; date: string; who?: "alle" | "steder" | "spillere"; important?: boolean; title: string; text: string; link?: string; linkText?: string };

const SEEN_KEY = "bb.nyt.seen";
const FIRST_KEY = "bb.nyt.first";
/** Kun nyheder fra de seneste 21 dage tæller som "nye". */
export const FRESH_DAYS = 21;

let cache: Promise<NewsEntry[]> | null = null;
export function loadNews(): Promise<NewsEntry[]> {
  if (!cache) {
    cache = fetch("/nyt.json", { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : { entries: [] }))
      .then((j: { entries?: NewsEntry[] }) => (Array.isArray(j.entries) ? j.entries : []).sort((a, b) => b.date.localeCompare(a.date)))
      .catch(() => []);
  }
  return cache;
}

export function seenIds(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]") as string[]); } catch { return new Set(); }
}
export function markSeen(ids: string[]) {
  try {
    const s = seenIds();
    ids.forEach((id) => s.add(id));
    localStorage.setItem(SEEN_KEY, JSON.stringify([...s].slice(-200)));
    window.dispatchEvent(new Event("bb-nyt"));
  } catch { /* privat tilstand */ }
}

const fresh = (e: NewsEntry) => Date.now() - Date.parse(e.date + "T12:00:00") < FRESH_DAYS * 86400_000;

/** Nyheder + hvilke der er usete. Første besøg: alt ældre end i dag regnes som set, så nye brugere ikke får en bunke på én gang. */
export function useNews() {
  const [list, setList] = useState<NewsEntry[]>([]);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  useEffect(() => {
    let stop = false;
    loadNews().then((l) => {
      if (stop) return;
      try {
        if (!localStorage.getItem(FIRST_KEY)) {
          localStorage.setItem(FIRST_KEY, new Date().toISOString().slice(0, 10));
          const today = new Date().toISOString().slice(0, 10);
          markSeen(l.filter((e) => e.date < today).map((e) => e.id));
        }
      } catch { /* ignore */ }
      setList(l);
      setSeen(seenIds());
    });
    const on = () => setSeen(seenIds());
    window.addEventListener("bb-nyt", on);
    window.addEventListener("storage", on);
    return () => { stop = true; window.removeEventListener("bb-nyt", on); window.removeEventListener("storage", on); };
  }, []);
  const unseen = list.filter((e) => fresh(e) && !seen.has(e.id));
  return { list, unseen, seen };
}
