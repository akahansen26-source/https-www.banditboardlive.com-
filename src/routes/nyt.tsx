import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { SiteShell } from "@/components/site-shell";
import { markSeen, useNews } from "@/lib/whats-new";

export const Route = createFileRoute("/nyt")({
  head: () => ({ meta: [{ title: "Nyt i BanditBoard · BanditBoard Live" }, { name: "description", content: "Nye funktioner og forbedringer i BanditBoard Live." }] }),
  component: NewsPage,
});

const WHO: Record<string, string> = { steder: "Til klubber og pubber", spillere: "Til spillere", alle: "Til alle" };

function NewsPage() {
  const { list, seen } = useNews();
  const unseenNow = list.filter((e) => !seen.has(e.id)).map((e) => e.id);
  useEffect(() => {
    if (!list.length) return;
    // Markér som set lidt efter, så "Ny"-mærket kan nå at blive vist.
    const t = setTimeout(() => markSeen(list.map((e) => e.id)), 2500);
    return () => clearTimeout(t);
  }, [list]);
  return (
    <SiteShell>
      <div className="mx-auto grid max-w-3xl gap-6 px-4 py-10">
        <header>
          <p className="font-display text-lg tracking-widest text-primary">NYHEDER</p>
          <h1 className="mt-1 font-display text-5xl">Nyt i BanditBoard</h1>
          <p className="mt-2 text-muted">Nye funktioner og forbedringer – det nyeste øverst.</p>
        </header>
        {!list.length ? <div className="h-40 animate-pulse rounded-card bg-surface-2" /> : (
          <ol className="grid gap-4">
            {list.map((e) => (
              <li key={e.id} className={`rounded-card border bg-surface p-5 ${unseenNow.includes(e.id) ? "border-primary" : "border-line"}`}>
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
                  <time dateTime={e.date}>{new Date(e.date + "T12:00:00").toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" })}</time>
                  {e.who ? <span>· {WHO[e.who] ?? ""}</span> : null}
                  {unseenNow.includes(e.id) ? <span className="rounded-md bg-primary px-2 py-0.5 text-xs font-bold uppercase text-primary-fg">Ny</span> : null}
                </div>
                <h2 className="mt-1 font-display text-2xl">{e.title}</h2>
                <p className="mt-1 text-muted">{e.text}</p>
                {e.link ? <a href={e.link} className="mt-3 inline-flex min-h-11 items-center rounded-xl border border-line px-4 text-sm font-semibold hover:border-primary">{e.linkText || "Se mere"} →</a> : null}
              </li>
            ))}
          </ol>
        )}
      </div>
    </SiteShell>
  );
}
