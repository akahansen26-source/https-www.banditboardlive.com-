import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, List, Plus } from "lucide-react";
import { SiteShell } from "@/components/site-shell";
import { EventCard, MonthCalendar } from "@/components/events-ui";
import { listEvents } from "@/lib/events";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getMe } from "@/lib/venues";
import { hasPermission } from "@/lib/roles";
import type { EventSummary } from "@/lib/events-shared";

export const Route = createFileRoute("/begivenheder/")({
  head: () => ({ meta: [{ title: "Begivenheder · BanditBoard Live" }, { name: "description", content: "Turneringer og events i billard, dart og andre sportsgrene – med tilmelding, livestream og kalender." }] }),
  validateSearch: (s: Record<string, unknown>): { vis?: "kalender" } => (s.vis === "kalender" ? { vis: "kalender" } : {}),
  component: EventsPage,
});

function EventsPage() {
  const { vis } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { user } = useCurrentUserState();
  const [canCreate, setCanCreate] = useState(false);
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [past, setPast] = useState<EventSummary[]>([]);
  const [showPast, setShowPast] = useState(false);
  const [month, setMonth] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); });
  const [error, setError] = useState("");
  const calendar = vis === "kalender";

  useEffect(() => {
    if (!user) { setCanCreate(false); return; }
    getMe().then((p) => setCanCreate(hasPermission(p.role, "CREATE_TOURNAMENT"))).catch(() => undefined);
  }, [user]);

  useEffect(() => {
    setError("");
    if (calendar) {
      const from = new Date(month.getFullYear(), month.getMonth(), 1 - 7).toISOString();
      const to = new Date(month.getFullYear(), month.getMonth() + 1, 7).toISOString();
      listEvents({ data: { from, to } }).then(setEvents).catch((e: Error) => setError(e.message));
    } else {
      listEvents({ data: { from: new Date().toISOString() } }).then(setEvents).catch((e: Error) => setError(e.message));
    }
  }, [calendar, month, user]);

  useEffect(() => {
    if (!showPast) return;
    const from = new Date(Date.now() - 365 * 86400_000).toISOString();
    listEvents({ data: { from, to: new Date().toISOString() } })
      .then((x) => setPast(x.filter((e) => Date.parse(e.endsAt ?? e.startsAt) < Date.now()).reverse()))
      .catch(() => undefined);
  }, [showPast]);

  const mine = useMemo(() => events?.filter((e) => e.mine && e.status === "draft") ?? [], [events]);
  const upcoming = useMemo(() => events?.filter((e) => !(e.mine && e.status === "draft")) ?? [], [events]);

  return (
    <SiteShell>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10">
        <header className="flex flex-wrap items-end gap-3">
          <div className="mr-auto">
            <p className="font-display text-lg tracking-widest text-primary">KALENDER</p>
            <h1 className="mt-1 font-display text-5xl sm:text-6xl">Begivenheder</h1>
            <p className="mt-2 max-w-2xl text-muted">Turneringer og events – med tilmelding, livestream og alt det praktiske.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div role="tablist" aria-label="Visning" className="flex rounded-xl border border-line p-1">
              <button type="button" role="tab" aria-selected={!calendar} onClick={() => void navigate({ search: {} })} className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold ${!calendar ? "bg-primary text-primary-fg" : "text-muted"}`}><List className="size-4" aria-hidden="true" />Liste</button>
              <button type="button" role="tab" aria-selected={calendar} onClick={() => void navigate({ search: { vis: "kalender" } })} className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold ${calendar ? "bg-primary text-primary-fg" : "text-muted"}`}><CalendarDays className="size-4" aria-hidden="true" />Kalender</button>
            </div>
            {canCreate ? <Link to="/begivenheder/ny" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-fg"><Plus className="size-5" aria-hidden="true" />Opret begivenhed</Link> : null}
          </div>
        </header>
        {error ? <p role="alert" className="text-red-400">{error}</p> : null}
        {events === null ? <p className="text-muted">Henter begivenheder …</p> : calendar ? (
          <MonthCalendar month={month} events={events} onMonth={setMonth} />
        ) : (
          <>
            {mine.length ? (
              <section className="grid gap-3">
                <h2 className="font-display text-2xl text-muted">Dine kladder</h2>
                {mine.map((e) => <EventCard key={e.id} e={e} />)}
              </section>
            ) : null}
            <section className="grid gap-3" aria-label="Kommende begivenheder">
              {upcoming.length ? upcoming.map((e) => <EventCard key={e.id} e={e} />) : (
                <p className="rounded-card border border-dashed border-line p-8 text-center text-muted">Der er ingen kommende begivenheder lige nu.{canCreate ? " Opret den første!" : ""}</p>
              )}
            </section>
            <section className="grid gap-3">
              <button type="button" className="min-h-11 justify-self-start text-sm font-semibold text-muted underline" onClick={() => setShowPast((x) => !x)}>{showPast ? "Skjul tidligere begivenheder" : "Vis tidligere begivenheder"}</button>
              {showPast ? (past.length ? past.map((e) => <EventCard key={e.id} e={e} />) : <p className="text-sm text-muted">Ingen tidligere begivenheder det seneste år.</p>) : null}
            </section>
          </>
        )}
      </div>
    </SiteShell>
  );
}
