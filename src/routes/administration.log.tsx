import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Download, Search } from "lucide-react";
import { SiteShell } from "@/components/site-shell";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getMe, listActivityLog } from "@/lib/venues";
import { hasPermission, ROLE_LABEL, type UserRole } from "@/lib/roles";
import { EVENT_LABEL } from "@/lib/billing-labels";

export const Route = createFileRoute("/administration/log")({
  head: () => ({ meta: [{ title: "Log · Administration" }, { name: "robots", content: "noindex" }] }),
  component: LogPage,
});

type Row = Awaited<ReturnType<typeof listActivityLog>>[number];
const CATS = [
  { id: "", label: "Alt" },
  { id: "sikkerhed", label: "Sikkerhed" },
  { id: "brugere", label: "Brugere og roller" },
  { id: "betaling", label: "Betaling" },
  { id: "hjemmeside", label: "Hjemmeside" },
  { id: "kampe", label: "Kampe og turneringer" },
] as const;
const CAT_STYLE: Record<Row["category"], string> = {
  sikkerhed: "bg-emerald-400/15 text-emerald-300",
  brugere: "bg-sky-400/15 text-sky-300",
  betaling: "bg-amber-400/15 text-amber-300",
  hjemmeside: "bg-fuchsia-400/15 text-fuchsia-300",
  kampe: "bg-primary/15 text-primary",
};
const PAGE = 100;
const when = (iso: string) => new Date(iso).toLocaleString("da-DK", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const actionText = (r: Row) => (r.kind === "billing" ? EVENT_LABEL[r.action] ?? r.action : r.action.replace(/^(Sikkerhed|Hjemmeside):\s*/, ""));

function LogPage() {
  const { user, isPending } = useCurrentUserState();
  const [role, setRole] = useState<UserRole | null>(null);
  useEffect(() => { if (user) getMe().then((p) => setRole(p.role)).catch(() => setRole("gaest")); }, [user]);
  if (isPending) return <SiteShell><p className="mx-auto max-w-6xl px-4 py-16 text-muted">Indlæser…</p></SiteShell>;
  if (!user) return <RedirectToSignIn />;
  const allowed = role && (hasPermission(role, "MANAGE_USERS") || hasPermission(role, "MANAGE_ROLES"));
  return (
    <SiteShell>
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-10">
        <header>
          <p className="font-display text-lg tracking-widest text-primary">ADMINISTRATION</p>
          <h1 className="mt-1 font-display text-5xl">Log</h1>
          <p className="mt-2 text-muted">Alt, hvad der er sket: logins til administrationen, ændringer af brugere og roller, betalinger, hjemmesiden og kampe.</p>
        </header>
        {role === null ? <p className="text-muted">Indlæser…</p> : allowed ? <LogList /> : <p className="text-muted">Kun administratorer kan se loggen.</p>}
      </div>
    </SiteShell>
  );
}

function LogList() {
  const [cat, setCat] = useState<string>("");
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (append: boolean, before = "") => {
    setBusy(true);
    setError("");
    try {
      const next = await listActivityLog({ data: { category: cat, query, before, limit: PAGE } });
      setRows((r) => (append ? [...r, ...next] : next));
      setMore(next.length === PAGE);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [cat, query]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(false), query ? 300 : 0);
    return () => window.clearTimeout(t);
  }, [load, query]);

  function exportCsv() {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [["Tidspunkt", "Kategori", "Hvem", "Rolle", "Handling", "Detaljer"].join(";"),
      ...rows.map((r) => [when(r.at), CATS.find((c) => c.id === r.category)?.label ?? r.category, r.actorName, ROLE_LABEL[r.actorRole as UserRole] ?? r.actorRole, actionText(r), r.detail].map(esc).join(";"))];
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `banditboard-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <section className="grid gap-4 rounded-card border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Kategori" className="flex flex-wrap gap-1">
          {CATS.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} onClick={() => setCat(c.id)}
              className={`min-h-11 rounded-xl px-3 text-sm font-semibold ${cat === c.id ? "bg-primary text-primary-fg" : "text-muted hover:text-fg"}`}>{c.label}</button>
          ))}
        </div>
        <label className="relative ml-auto w-full sm:w-72">
          <span className="sr-only">Søg i loggen</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input className="min-h-11 w-full rounded-xl border border-line bg-bg pl-9 pr-3" placeholder="Søg navn, handling, IP …" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-3 text-sm font-semibold hover:border-primary disabled:opacity-50" disabled={!rows.length} onClick={exportCsv}>
          <Download className="size-4" aria-hidden="true" />Hent som regneark
        </button>
      </div>
      {error ? <p role="alert" className="text-sm text-red-400">{error}</p> : null}
      {!rows.length && !busy ? <p className="text-muted">Ingen hændelser{query ? " matcher søgningen" : ""}.</p> : null}
      <ol className="grid">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-1 border-t border-line py-3 sm:grid-cols-[10rem_9rem_1fr] sm:gap-4">
            <span className="text-sm tabular-nums text-muted">{when(r.at)}</span>
            <span><span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${CAT_STYLE[r.category]}`}>{CATS.find((c) => c.id === r.category)?.label}</span></span>
            <span className="min-w-0">
              <b>{actionText(r)}</b>
              {r.actorName ? <span className="text-muted"> · {r.actorName}{r.actorRole && ROLE_LABEL[r.actorRole as UserRole] ? ` (${ROLE_LABEL[r.actorRole as UserRole]})` : ""}</span> : null}
              {r.detail ? <span className="block break-words text-sm text-muted">{r.detail}</span> : null}
            </span>
          </li>
        ))}
      </ol>
      {more ? (
        <button type="button" className="min-h-11 justify-self-center rounded-xl border border-line px-5 text-sm font-semibold hover:border-primary disabled:opacity-50" disabled={busy}
          onClick={() => void load(true, rows[rows.length - 1]?.at ?? "")}>{busy ? "Henter…" : "Vis ældre"}</button>
      ) : busy ? <p className="text-sm text-muted">Henter…</p> : null}
    </section>
  );
}
