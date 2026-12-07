import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SiteShell } from "@/components/site-shell";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getMe } from "@/lib/venues";
import { hasPermission } from "@/lib/roles";
import { hidePlayer, searchPlayers } from "@/lib/players";
import { countryOf } from "@/lib/live-shared";
import { playerName, type PlayerCard } from "@/lib/players-shared";

type Search = { q: string };

export const Route = createFileRoute("/spillere")({
  head: () => ({ meta: [{ title: "Spillerkartotek · BanditBoard Live" }, { name: "description", content: "Find spillere fra klubber og pubber i hele landet." }] }),
  validateSearch: (s: Record<string, unknown>): Search => ({ q: typeof s.q === "string" ? s.q.slice(0, 60) : "" }),
  component: Directory,
});

const input = "min-h-12 w-full rounded-xl border border-line bg-bg px-4 text-base text-fg outline-none focus-visible:border-primary";

function Directory() {
  const { q } = Route.useSearch();
  const navigate = useNavigate();
  const { user } = useCurrentUserState();
  const [text, setText] = useState(q);
  const [list, setList] = useState<PlayerCard[] | null>(null);
  const [mod, setMod] = useState(false);

  useEffect(() => { if (user) getMe().then((p) => setMod(hasPermission(p.role, "MANAGE_USERS"))).catch(() => setMod(false)); }, [user]);
  useEffect(() => {
    if (q.trim().length < 2) { setList(null); return; }
    let stop = false;
    searchPlayers({ data: { q } }).then((r) => { if (!stop) setList(r); }).catch(() => { if (!stop) setList([]); });
    return () => { stop = true; };
  }, [q]);
  useEffect(() => {
    const t = setTimeout(() => { if (text !== q) void navigate({ to: "/spillere", search: { q: text }, replace: true }); }, 300);
    return () => clearTimeout(t);
  }, [text]);

  return (
    <SiteShell>
      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-10">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-display text-lg tracking-widest text-primary">HELE LANDET</p>
            <h1 className="mt-1 font-display text-5xl">Spillerkartotek</h1>
            <p className="mt-2 max-w-2xl text-muted">Spillere, der selv har oprettet en profil. Én profil kan bruges på alle steder med BanditBoard – navn, klub og foto følger med.</p>
          </div>
          <Link to="/spiller" search={{}} className="inline-flex min-h-11 items-center rounded-xl border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2">{user ? "Min spillerprofil" : "Opret din spillerprofil"}</Link>
        </header>
        <input className={input} type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Søg navn eller klub (mindst 2 bogstaver)" aria-label="Søg i spillerkartoteket" autoFocus />
        {list === null ? <p className="text-muted">Skriv et navn eller en klub for at søge.</p> : list.length === 0 ? <p className="text-muted">Ingen spillere matcher “{q}”.</p> : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((p) => {
              const co = countryOf(p.country);
              return (
                <li key={p.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
                  <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-surface-2 text-xl font-bold">
                    {p.photo ? <img src={p.photo} alt="" loading="lazy" className="size-full object-cover" /> : (p.first[0] || "?").toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <b className="block truncate">{playerName(p)}</b>
                    <span className="block truncate text-sm text-muted">{[p.club, p.region || co.label].filter(Boolean).join(" · ")} {co.flag}</span>
                    <span className="block text-xs text-muted">{p.venues === 1 ? "Spiller 1 sted" : `Spiller ${p.venues} steder`}</span>
                  </div>
                  {mod ? <button type="button" className="rounded-lg border border-line px-2 py-1 text-xs text-danger" onClick={() => { if (window.confirm(`Skjul ${playerName(p)} i kartoteket?`)) void hidePlayer({ data: { id: p.id, hidden: true } }).then(() => setList((l) => (l ?? []).filter((x) => x.id !== p.id))); }}>Skjul</button> : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </SiteShell>
  );
}
