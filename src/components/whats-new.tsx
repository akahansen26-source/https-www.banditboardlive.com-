import { Link } from "@tanstack/react-router";
import { markSeen, useNews } from "@/lib/whats-new";

/** Klokke i toppen med antal usete nyheder. */
export function NewsBell() {
  const { unseen } = useNews();
  const n = unseen.length;
  return (
    <Link to="/nyt" className="relative inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface hover:border-primary" aria-label={n ? `Nyt i BanditBoard – ${n} nye` : "Nyt i BanditBoard"} title="Nyt i BanditBoard">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
      {n ? <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-xs font-bold text-primary-fg">{n}</span> : null}
    </Link>
  );
}

/** Bjælke under toppen med den nyeste vigtige nyhed, indtil den er set eller lukket. */
export function NewsBanner() {
  const { unseen } = useNews();
  const e = unseen.find((x) => x.important);
  if (!e) return null;
  return (
    <div className="border-b border-primary/40 bg-primary/10">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
        <span className="rounded-md bg-primary px-2 py-0.5 text-xs font-bold uppercase text-primary-fg">Nyt</span>
        <b>{e.title}</b>
        <span className="hidden text-muted md:inline">{e.text}</span>
        <span className="ml-auto flex items-center gap-2">
          {e.link ? <a href={e.link} onClick={() => markSeen([e.id])} className="font-semibold text-primary hover:underline">{e.linkText || "Se mere"}</a> : null}
          <Link to="/nyt" className="text-muted hover:text-fg">Alle nyheder</Link>
          <button type="button" className="rounded-lg px-2 py-1 text-muted hover:bg-surface-2 hover:text-fg" aria-label="Luk" onClick={() => markSeen([e.id])}>✕</button>
        </span>
      </div>
    </div>
  );
}
