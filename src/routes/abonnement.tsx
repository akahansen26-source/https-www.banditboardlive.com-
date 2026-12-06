import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { SiteShell } from "@/components/site-shell";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { activateDemo, cancelSubscription, confirmCheckout, getBillingPublic, getMySubscription } from "@/lib/billing";
import { AGREEMENT_LABEL, PERIOD_EVERY, PERIOD_LABEL, PLAN_FEATURES, isPeriod, kr, type BillingPublic, type MySubscription } from "@/lib/billing-shared";
import { BillingNotice } from "@/components/billing-notice";

export const Route = createFileRoute("/abonnement")({
  validateSearch: (search: Record<string, unknown>) => ({
    betaling: search.betaling === "ok" ? "ok" : "",
    demo: isPeriod(search.demo) ? search.demo : "",
    kode: typeof search.kode === "string" ? search.kode.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 32) || undefined : undefined,
  }) as { betaling: string; demo: string; kode?: string },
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
    const load = search.betaling === "ok"
      ? confirmCheckout().then((s) => { setDone(s.hasAccess); return s; })
      : getMySubscription();
    load.then(setSub).catch((err: Error) => setError(err.message));
  }, [user, search.betaling]);

  // Kommer kunden tilbage, før Revolut har bekræftet betalingen, tjekker vi igen et par gange.
  useEffect(() => {
    if (!user || search.betaling !== "ok" || !sub?.pendingPayment) return;
    let tries = 0;
    const t = window.setInterval(() => {
      tries += 1;
      confirmCheckout().then((s) => { setSub(s); if (s.hasAccess) setDone(true); if (!s.pendingPayment || tries >= 6) window.clearInterval(t); }).catch(() => window.clearInterval(t));
    }, 5000);
    return () => window.clearInterval(t);
  }, [user, search.betaling, sub?.pendingPayment]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isPending) {
    return <SiteShell><div className="mx-auto max-w-4xl px-4 py-16"><div className="h-12 w-64 animate-pulse rounded-xl bg-surface-2" /></div></SiteShell>;
  }
  if (!user) return <RedirectToSignIn />;

  async function demo() {
    if (!search.demo) return;
    setBusy(true);
    setError("");
    try {
      const next = await activateDemo({ data: { period: search.demo, coupon: search.kode ?? "" } });
      setSub(next);
      setDone(true);
      await navigate({ to: "/abonnement", search: { betaling: "", demo: "" }, replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Testbetalingen mislykkedes.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!window.confirm("Opsig abonnementet? Du beholder Pro til periodens udløb.")) return;
    setBusy(true);
    setError("");
    try {
      setSub(await cancelSubscription());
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
            <h2 className="font-display text-3xl">Testbetaling uden Revolut</h2>
            <p className="mt-2 text-sm text-muted">
              Her ville kunden blive sendt videre til Revoluts betalingsside. Revolut er ikke sat op endnu, så du kan gennemføre en testbetaling uden kort. Der trækkes ingen penge.
            </p>
            <p className="mt-4 font-display text-4xl">{kr(demoPrice.amountOre)} <span className="text-lg text-muted">· Pro · {PERIOD_LABEL[demoPrice.period]}</span></p>
            {search.kode ? <p className="mt-1 text-sm text-primary">Rabatkoden {search.kode} trækkes fra, når testbetalingen gennemføres.</p> : null}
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
        ) : sub?.pendingPayment && !sub.hasAccess ? (
          <p role="status" className="mt-6 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
            Betalingen behandles stadig. Rettighederne låses op, så snart Revolut har bekræftet betalingen – det tager normalt kun et øjeblik.
          </p>
        ) : null}

        {sub ? (
          <section className="mt-6 rounded-card border border-line bg-surface p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-4xl">{sub.agreement ? AGREEMENT_LABEL[sub.agreement.kind] : sub.hasAccess ? "Pro" : "Basis"}</h2>
              {sub.statusLabel ? <span className="rounded-full border border-line px-3 py-1 text-xs">{sub.statusLabel}</span> : null}
            </div>
            {sub.hasAccess ? (
              <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                {sub.period ? <div><dt className="text-muted">Betaling</dt><dd>{PERIOD_LABEL[sub.period]}{sub.amountOre ? ` · ${kr(sub.amountOre)}` : ""}</dd></div> : null}
                {sub.currentPeriodEnd ? (
                  <div>
                    <dt className="text-muted">{sub.autoRenew ? "Fornyes" : "Gælder til"}</dt>
                    <dd>{date(sub.currentPeriodEnd)}</dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-muted">Type</dt>
                  <dd>
                    {sub.source === "revolut" ? (sub.autoRenew ? "Kort – fornyes automatisk" : "Kort – opsagt, løber til udløb") : null}
                    {sub.source === "prepaid" ? "Betalt for perioden – fornyes ikke automatisk" : null}
                    {sub.source === "demo" ? "Testbetaling uden Revolut" : null}
                    {sub.source === "manual" ? "Givet af BanditBoard Live" : null}
                    {sub.source === "trial" ? "Testpilot – gratis prøveperiode" : null}
                    {sub.source === "agreement" ? "Aftale – betalt på faktura" : null}
                    {(sub.source === "revolut" || sub.source === "prepaid") && !sub.livemode ? " (test)" : null}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="mt-2 text-sm text-muted">Du har ikke et betalt abonnement. Med Pro kan du selv køre scoreboardet og oprette turneringer og arrangementer.</p>
            )}
            {sub.agreement ? (
              <p className="mt-4 rounded-xl border border-primary/50 px-4 py-3 text-sm">
                I har en <b>{AGREEMENT_LABEL[sub.agreement.kind].toLowerCase()}</b>: {kr(sub.agreement.amountOre)} {PERIOD_EVERY[sub.agreement.period].toLowerCase()}
                {sub.agreement.payment === "invoice" ? " – betales på faktura eller bankoverførsel. Adgangen forlænges, når betalingen er registreret." : " – betales online under priser."}
                {!sub.hasAccess && sub.agreement.payment === "online" ? <> <Link to="/priser" search={{ betaling: "" }} className="font-semibold text-primary underline">Betal nu</Link></> : null}
              </p>
            ) : null}
            {sub.status === "past_due" ? (
              <p className="mt-4 rounded-xl border border-primary/50 px-4 py-3 text-sm">Den seneste betaling gik ikke igennem. Revolut prøver kortet igen. Sørg for, at der er dækning, eller skriv til os, hvis du vil skifte kort.</p>
            ) : null}
            <ul className="mt-5 grid gap-2 text-sm">
              {PLAN_FEATURES.pro.map((f) => (
                <li key={f} className={`flex gap-2 ${sub.hasAccess ? "" : "text-muted"}`}><Check className={`mt-0.5 size-4 shrink-0 ${sub.hasAccess ? "text-primary" : "opacity-40"}`} aria-hidden />{f}</li>
              ))}
            </ul>
            {sub.hasAccess && sub.source === "trial" ? (
              <p className="mt-4 rounded-xl border border-primary/50 px-4 py-3 text-sm">Du er Testpilot og har alle Pro-funktioner gratis til {date(sub.currentPeriodEnd)}. Vil du fortsætte bagefter, kan du købe Pro under priser.</p>
            ) : null}
            {sub.hasAccess && sub.source === "prepaid" && sub.currentPeriodEnd && new Date(sub.currentPeriodEnd).getTime() - Date.now() < 14 * 86400000 ? (
              <p className="mt-4 rounded-xl border border-primary/50 px-4 py-3 text-sm">Din periode udløber snart. Forlæng den, så du ikke mister adgangen.</p>
            ) : null}
            <div className="mt-6 flex flex-wrap gap-2">
              {sub.hasAccess && sub.source === "trial" ? (
                <Link to="/priser" search={{ betaling: "" }} className="inline-flex min-h-12 items-center rounded-xl bg-primary px-5 font-display text-xl text-primary-fg">Se priser</Link>
              ) : null}
              {sub.hasAccess && sub.source === "prepaid" ? (
                <Link to="/priser" search={{ betaling: "" }} className="inline-flex min-h-12 items-center rounded-xl bg-primary px-5 font-display text-xl text-primary-fg">Forlæng perioden</Link>
              ) : null}
              {sub.canCancel ? (
                <button type="button" disabled={busy} onClick={cancel} className="min-h-12 rounded-xl border border-line px-4 font-semibold disabled:opacity-60">
                  {sub.source === "demo" ? "Opsig testabonnement" : "Opsig abonnement"}
                </button>
              ) : null}
              {!sub.hasAccess ? (
                <Link to="/priser" search={{ betaling: "" }} className="inline-flex min-h-12 items-center rounded-xl bg-primary px-5 font-display text-xl text-primary-fg">Se priser</Link>
              ) : null}
            </div>
            {sub.autoRenew ? (
              <p className="mt-3 text-xs text-muted">Opsiger du, beholder du Pro til periodens udløb.</p>
            ) : null}
          </section>
        ) : !error ? (
          <div className="mt-6 h-40 animate-pulse rounded-card bg-surface-2" />
        ) : null}
      </div>
    </SiteShell>
  );
}
