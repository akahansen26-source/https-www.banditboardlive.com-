import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { SiteShell } from "@/components/site-shell";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { activateDemo, confirmCheckout, getBillingPublic, getMySubscription, manageBilling } from "@/lib/billing";
import { PERIOD_LABEL, PLAN_FEATURES, isPeriod, kr, type BillingPublic, type MySubscription } from "@/lib/billing-shared";
import { BillingNotice } from "@/components/billing-notice";

export const Route = createFileRoute("/abonnement")({
  validateSearch: (search: Record<string, unknown>) => ({
    betaling: search.betaling === "ok" ? "ok" : "",
    session_id: typeof search.session_id === "string" ? search.session_id.slice(0, 200) : "",
    demo: isPeriod(search.demo) ? search.demo : "",
  }),
  component: SubscriptionPage,
});

function date(value: string) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" });
}

function SubscriptionPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { user, isPending } = useCurrentUserState();
  const [info, setInfo] = useState<BillingPublic | null>(null);
  const [sub, setSub] = useState<MySubscription | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!user) return;
    getBillingPublic().then(setInfo).catch(() => setInfo(null));
    const load = search.betaling === "ok" && search.session_id
      ? confirmCheckout({ data: { sessionId: search.session_id } }).then((s) => { setDone(s.hasAccess); return s; })
      : getMySubscription();
    load.then(setSub).catch((err: Error) => setError(err.message));
  }, [user, search.betaling, search.session_id]);

  if (isPending) {
    return <SiteShell><div className="mx-auto max-w-4xl px-4 py-16"><div className="h-12 w-64 animate-pulse rounded-xl bg-surface-2" /></div></SiteShell>;
  }
  if (!user) return <RedirectToSignIn />;

  async function demo() {
    if (!search.demo) return;
    setBusy(true);
    setError("");
    try {
      const next = await activateDemo({ data: { period: search.demo } });
      setSub(next);
      setDone(true);
      await navigate({ to: "/abonnement", search: { betaling: "", session_id: "", demo: "" }, replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Testbetalingen mislykkedes.");
    } finally {
      setBusy(false);
    }
  }

  async function manage() {
    setBusy(true);
    setError("");
    try {
      const res = await manageBilling();
      if (res.url) { window.location.assign(res.url); return; }
      if (res.sub) setSub(res.sub);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Det lykkedes ikke.");
    }
    setBusy(false);
  }

  const demoPrice = search.demo && info ? info.prices.find((p) => p.period === search.demo) : null;

  return (
    <SiteShell>
      <div className="mx-auto max-w-4xl px-4 py-10">
        {info ? <BillingNotice info={info} /> : null}
        <p className="font-display text-lg tracking-widest text-primary">ABONNEMENT</p>
        <h1 className="mt-1 font-display text-5xl">Dit abonnement</h1>
        {error ? <p role="alert" className="mt-4 rounded-xl border border-red-400/50 bg-surface px-4 py-3 text-sm text-red-300">{error}</p> : null}

        {search.demo && demoPrice ? (
          <section className="mt-6 rounded-card border-2 border-primary bg-surface p-6">
            <h2 className="font-display text-3xl">Testbetaling uden Stripe</h2>
            <p className="mt-2 text-sm text-muted">
              Her ville kunden blive sendt videre til Stripes betalingsside. Stripe er ikke sat op endnu, så du kan gennemføre en testbetaling uden kort. Der trækkes ingen penge.
            </p>
            <p className="mt-4 font-display text-4xl">{kr(demoPrice.amountOre)} <span className="text-lg text-muted">· Pro · {PERIOD_LABEL[demoPrice.period]}</span></p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={demo} className="min-h-12 rounded-xl bg-primary px-5 font-display text-2xl text-primary-fg disabled:opacity-60">
                {busy ? "Gennemfører…" : "Gennemfør testbetaling"}
              </button>
              <Link to="/priser" search={{ betaling: "annulleret" }} className="inline-flex min-h-12 items-center rounded-xl border border-line px-4 font-semibold">Annullér</Link>
            </div>
          </section>
        ) : null}

        {done && sub?.hasAccess ? (
          <section className="mt-6 rounded-card border border-primary bg-surface p-6">
            <h2 className="font-display text-3xl">Tak! Betalingen er gået igennem</h2>
            <p className="mt-2 text-sm text-muted">Pro er låst op med det samme: scoreboardet, turneringer og arrangementer er klar under din konto.</p>
            <Link to="/konto" className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-primary px-5 font-display text-xl text-primary-fg">Gå til din konto</Link>
          </section>
        ) : search.betaling === "ok" && sub && !sub.hasAccess ? (
          <p className="mt-6 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
            Betalingen behandles stadig. Opdatér siden om lidt – rettighederne låses op, så snart Stripe har bekræftet betalingen.
          </p>
        ) : null}

        {sub ? (
          <section className="mt-6 rounded-card border border-line bg-surface p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-4xl">{sub.hasAccess ? "Pro" : "Basis"}</h2>
              {sub.statusLabel ? <span className="rounded-full border border-line px-3 py-1 text-xs">{sub.statusLabel}</span> : null}
            </div>
            {sub.hasAccess ? (
              <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                {sub.period ? <div><dt className="text-muted">Betaling</dt><dd>{PERIOD_LABEL[sub.period]}{sub.amountOre ? ` · ${kr(sub.amountOre)}` : ""}</dd></div> : null}
                {sub.currentPeriodEnd ? (
                  <div>
                    <dt className="text-muted">{sub.cancelAtPeriodEnd || sub.source !== "stripe" ? "Gælder til" : "Fornyes"}</dt>
                    <dd>{date(sub.currentPeriodEnd)}</dd>
                  </div>
                ) : null}
                {sub.source === "demo" ? <div><dt className="text-muted">Type</dt><dd>Testbetaling uden Stripe</dd></div> : null}
                {sub.source === "manual" ? <div><dt className="text-muted">Type</dt><dd>Givet af BanditBoard Live</dd></div> : null}
                {sub.source === "stripe" && !sub.livemode ? <div><dt className="text-muted">Type</dt><dd>Stripe testtilstand</dd></div> : null}
              </dl>
            ) : (
              <p className="mt-2 text-sm text-muted">Du har ikke et betalt abonnement. Med Pro kan du selv køre scoreboardet og oprette turneringer og arrangementer.</p>
            )}
            {sub.status === "past_due" ? (
              <p className="mt-4 rounded-xl border border-primary/50 px-4 py-3 text-sm">Den seneste betaling gik ikke igennem. Opdatér dit kort under Administrer betaling, så du ikke mister adgangen.</p>
            ) : null}
            <ul className="mt-5 grid gap-2 text-sm">
              {PLAN_FEATURES.pro.map((f) => (
                <li key={f} className={`flex gap-2 ${sub.hasAccess ? "" : "text-muted"}`}><Check className={`mt-0.5 size-4 shrink-0 ${sub.hasAccess ? "text-primary" : "opacity-40"}`} aria-hidden />{f}</li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap gap-2">
              {sub.hasAccess && sub.canManage ? (
                <button type="button" disabled={busy} onClick={manage} className="min-h-12 rounded-xl border border-line px-4 font-semibold disabled:opacity-60">
                  {sub.source === "demo" ? "Opsig testabonnement" : "Administrer betaling"}
                </button>
              ) : null}
              {!sub.hasAccess ? (
                <Link to="/priser" search={{ betaling: "" }} className="inline-flex min-h-12 items-center rounded-xl bg-primary px-5 font-display text-xl text-primary-fg">Se priser</Link>
              ) : null}
            </div>
            {sub.source === "stripe" && sub.hasAccess ? (
              <p className="mt-3 text-xs text-muted">Under Administrer betaling kan du skifte kort, hente kvitteringer og opsige.</p>
            ) : null}
          </section>
        ) : !error ? (
          <div className="mt-6 h-40 animate-pulse rounded-card bg-surface-2" />
        ) : null}
      </div>
    </SiteShell>
  );
}
