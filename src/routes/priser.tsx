import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { SiteShell } from "@/components/site-shell";
import { FixedSections, FixedTop } from "@/components/cms-blocks";
import { loadFixedPage } from "@/lib/cms/fixed";
import { BillingNotice } from "@/components/billing-notice";
import { CurrencyNote, CurrencySelect, fmt, useDisplayCurrency } from "@/components/price-currency";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getBillingPublic, getMySubscription, previewCoupon, startCheckout } from "@/lib/billing";
import {
  PERIODS,
  PERIOD_EVERY,
  PERIOD_LABEL,
  PLAN_FEATURES,
  kr,
  perMonth,
  type BillingPublic,
  type MySubscription,
  type Period,
  AGREEMENT_LABEL,
} from "@/lib/billing-shared";

export const Route = createFileRoute("/priser")({
  loader: () => loadFixedPage("priser"),
  validateSearch: (search: Record<string, unknown>): { betaling: string; kode?: string } => ({
    betaling: search.betaling === "annulleret" ? "annulleret" : "",
    kode: typeof search.kode === "string" ? search.kode.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 32) || undefined : undefined,
  }),
  component: PricesPage,
});

function PricesPage() {
  const fixed = Route.useLoaderData();
  const { betaling, kode } = Route.useSearch();
  const { user, isPending } = useCurrentUserState();
  const [info, setInfo] = useState<BillingPublic | null>(null);
  const [mine, setMine] = useState<MySubscription | null>(null);
  const [period, setPeriod] = useState<Period>("year");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [coupon, setCoupon] = useState<{ code: string; percent: number; duration: "once" | "forever" } | null>(null);
  const [codeMsg, setCodeMsg] = useState("");
  const [cur, setCur] = useDisplayCurrency(info?.fx);
  /** Pris i den valgte visningsvaluta (vejledende) – der trækkes altid i kroner. */
  const show = (ore: number) => fmt(ore, cur, info?.fx, kr);

  useEffect(() => {
    if (isPending) return;
    getBillingPublic().then(setInfo).catch(() => setInfo(null));
    if (user) getMySubscription().then(setMine).catch(() => setMine(null));
  }, [user, isPending]);

  // Et link som /priser?kode=JULE10 udfylder og tjekker koden automatisk.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    if (!kode || !info?.visible) return;
    setCodeInput(kode);
    void applyCode(kode);
  }, [kode, info?.visible, user]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!info) {
    return (
      <SiteShell>
        <div className="mx-auto max-w-6xl px-4 py-16"><div className="h-12 w-64 animate-pulse rounded-xl bg-surface-2" /></div>
      </SiteShell>
    );
  }
  if (!info.visible) {
    return (
      <SiteShell>
        <div className="mx-auto max-w-3xl px-4 py-20 text-center">
          <h1 className="font-display text-5xl">Siden findes ikke</h1>
          <Link to="/" className="mt-6 inline-flex min-h-11 items-center text-primary">Til forsiden</Link>
        </div>
      </SiteShell>
    );
  }

  const available = PERIODS.filter((p) => info.prices.some((x) => x.period === p));
  const chosen = available.includes(period) ? period : available[0];
  const price = info.prices.find((p) => p.period === chosen);
  const pm = chosen ? perMonth(info.prices, "pro", chosen) : null;
  const vatNote = info.vat ? "ekskl. moms" : "inkl. moms";

  async function applyCode(raw: string) {
    const code = raw.trim().toUpperCase();
    setCodeMsg("");
    if (!code) { setCoupon(null); return; }
    try {
      setCoupon(await previewCoupon({ data: { code } }));
    } catch (err) {
      setCoupon(null);
      setCodeMsg(err instanceof Error ? err.message : "Rabatkoden kan ikke bruges.");
    }
  }

  async function buy(method: "card" | "prepaid") {
    if (!chosen) return;
    setBusy(true);
    setError("");
    try {
      const res = await startCheckout({ data: { period: chosen, method, coupon: coupon?.code ?? "" } });
      window.location.assign(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Betalingen kunne ikke startes.");
      setBusy(false);
    }
  }

  return (
    <SiteShell>
      <div className="mx-auto max-w-6xl px-4 py-10">
        <BillingNotice info={info} />
        <FixedTop page={fixed} eyebrow="PRISER" heading="Vælg abonnement" text="Ét abonnement pr. pub eller klub. Betal månedligt, kvartalsvis, halvårligt eller årligt – jo længere periode, jo billigere pr. måned. Rettighederne låses op, så snart betalingen er gået igennem." />
        <FixedSections page={fixed} where="over" />
        {betaling === "annulleret" ? (
          <p className="mt-4 rounded-xl border border-line bg-surface px-4 py-3 text-sm">Betalingen blev afbrudt. Der er ikke trukket noget.</p>
        ) : null}
        {info.agreement ? (
          <AgreementOffer info={info} mine={mine} busy={busy} error={error} onBuy={async (method) => {
            setBusy(true); setError("");
            try { const res = await startCheckout({ data: { period: info.agreement!.period, method, coupon: "" } }); window.location.assign(res.url); }
            catch (err) { setError(err instanceof Error ? err.message : "Betalingen kunne ikke startes."); setBusy(false); }
          }} />
        ) : (
        <>
        {info.publicCoupon && coupon?.code !== info.publicCoupon.code ? (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-card border-2 border-dashed border-primary bg-surface px-5 py-4">
            <p>
              <span className="font-display text-2xl text-primary">{info.publicCoupon.percent} % rabat</span>{" "}
              <span className="text-sm text-muted">
                med koden <b className="font-mono text-fg" data-no-i18n="">{info.publicCoupon.code}</b>
                {info.publicCoupon.duration === "forever" ? " – på alle betalinger" : " – på første betaling"}
                {info.publicCoupon.validUntil ? ` · gælder til ${new Date(info.publicCoupon.validUntil).toLocaleDateString("da-DK", { day: "numeric", month: "long" })}` : ""}
              </span>
            </p>
            <button type="button" className="min-h-11 rounded-xl bg-primary px-4 font-semibold text-primary-fg" onClick={() => { setCodeInput(info.publicCoupon!.code); void applyCode(info.publicCoupon!.code); }}>Brug koden</button>
          </div>
        ) : null}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label="Betalingsperiode" className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1">
          {available.map((p) => {
            const save = perMonth(info.prices, "pro", p)?.save ?? 0;
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={chosen === p}
                onClick={() => setPeriod(p)}
                className={`min-h-11 rounded-lg px-4 text-sm font-semibold ${chosen === p ? "bg-primary text-primary-fg" : "text-muted hover:text-fg"}`}
              >
                {PERIOD_LABEL[p]}
                {save > 0 ? <span className={`ml-1 text-xs ${chosen === p ? "" : "text-primary"}`}>−{save} %</span> : null}
              </button>
            );
          })}
        </div>
        <CurrencySelect fx={info.fx} value={cur} onChange={setCur} />
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <section className="rounded-card border border-line bg-surface p-6">
            <h2 className="font-display text-4xl">Basis</h2>
            <p className="mt-2 font-display text-5xl">Gratis</p>
            <p className="mt-1 text-sm text-muted">Til at følge med og komme i gang.</p>
            <ul className="mt-5 grid gap-2 text-sm">
              {PLAN_FEATURES.basis.map((f) => (
                <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />{f}</li>
              ))}
            </ul>
            {!user ? (
              <Link to="/opret" className="mt-6 inline-flex min-h-12 items-center rounded-xl border border-line px-4 font-semibold">Opret gratis bruger</Link>
            ) : null}
          </section>

          <section className="rounded-card border-2 border-primary bg-surface p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-4xl">Pro</h2>
              {pm && pm.save > 0 ? <span className="rounded-full bg-primary px-3 py-1 text-xs font-bold text-primary-fg">Spar {pm.save} %</span> : null}
            </div>
            {price && chosen ? (
              <>
                {coupon ? (
                  <>
                    <p className="mt-2 flex flex-wrap items-baseline gap-3">
                      <span className="font-display text-5xl">{show(Math.max(100, Math.round((price.amountOre * (100 - coupon.percent)) / 100)))}</span>
                      <s className="text-xl text-muted">{show(price.amountOre)}</s>
                      <span className="rounded-full bg-primary px-3 py-1 text-xs font-bold text-primary-fg">−{coupon.percent} %</span>
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      {PERIOD_EVERY[chosen]} · {vatNote} · {coupon.duration === "forever" ? "rabatten gælder alle betalinger" : "rabatten gælder første betaling"}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-2 font-display text-5xl">{show(price.amountOre)}</p>
                    <p className="mt-1 text-sm text-muted">
                      {PERIOD_EVERY[chosen]} · {vatNote}
                      {chosen !== "month" && pm ? ` · svarer til ${show(Math.round(pm.monthly))} pr. måned` : ""}
                    </p>
                  </>
                )}
              </>
            ) : null}
            {price ? <CurrencyNote cur={cur} fx={info.fx} kr={kr} payOre={Math.round((coupon ? Math.max(100, Math.round((price.amountOre * (100 - coupon.percent)) / 100)) : price.amountOre) * (info.vat ? 1.25 : 1))} /> : null}
            {info.trialDays > 0 ? <p className="mt-2 text-sm text-primary">{info.trialDays} dages gratis prøveperiode</p> : null}
            <ul className="mt-5 grid gap-2 text-sm">
              {PLAN_FEATURES.pro.map((f) => (
                <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />{f}</li>
              ))}
            </ul>
            {user && !(mine?.autoRenew) ? (
              <form className="mt-5 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void applyCode(codeInput); }}>
                <label className="sr-only" htmlFor="rabatkode">Rabatkode</label>
                <input id="rabatkode" className="min-h-11 flex-1 rounded-xl border border-line bg-bg px-3 font-mono uppercase" placeholder="Rabatkode" value={codeInput} maxLength={32}
                  onChange={(e) => { setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "")); setCodeMsg(""); }} />
                <button type="submit" className="min-h-11 rounded-xl border border-line px-4 text-sm font-semibold">{coupon ? "Skift kode" : "Brug kode"}</button>
                {coupon ? <button type="button" className="min-h-11 px-2 text-sm text-muted underline" onClick={() => { setCoupon(null); setCodeInput(""); }}>Fjern</button> : null}
                {coupon ? <p role="status" className="basis-full text-sm text-primary">Koden {coupon.code} giver {coupon.percent} % rabat.</p> : null}
                {codeMsg ? <p role="alert" className="basis-full text-sm text-red-400">{codeMsg}</p> : null}
              </form>
            ) : null}
            {error ? <p role="alert" className="mt-4 text-sm text-red-400">{error}</p> : null}
            {!user ? (
              <div className="mt-6 flex flex-wrap gap-2">
                <Link to="/opret" className="inline-flex min-h-12 items-center rounded-xl bg-primary px-5 font-display text-xl text-primary-fg">Opret bruger</Link>
                <Link to="/login" search={{ next: "/priser" }} className="inline-flex min-h-12 items-center rounded-xl border border-line px-4 font-semibold">Log ind</Link>
              </div>
            ) : mine?.autoRenew || (mine?.hasAccess && (mine.source === "manual")) ? (
              <Link to="/abonnement" search={{ betaling: "", demo: "" }} className="mt-6 inline-flex min-h-12 items-center rounded-xl border border-primary px-5 font-semibold">Du har Pro – se dit abonnement</Link>
            ) : (
              <div className="mt-6 grid gap-3">
                {mine?.hasAccess && mine.currentPeriodEnd ? (
                  <p className="text-sm">Du har Pro til {new Date(mine.currentPeriodEnd).toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" })}. Betaler du for en ny periode, lægges den oven i.</p>
                ) : null}
                {!mine?.hasAccess || mine.source === "demo" ? (
                  <button type="button" disabled={busy || !chosen} onClick={() => buy("card")} className="min-h-12 rounded-xl bg-primary px-5 text-left text-primary-fg disabled:opacity-60">
                    <span className="block font-display text-2xl">{busy ? "Åbner betaling…" : "Betal med kort"}</span>
                    <span className="block text-xs opacity-90">Visa eller Mastercard · fornyes automatisk · opsig når som helst</span>
                  </button>
                ) : null}
                <button type="button" disabled={busy || !chosen} onClick={() => buy("prepaid")} className="min-h-12 rounded-xl border border-line px-5 py-2 text-left disabled:opacity-60">
                  <span className="block font-display text-2xl">{mine?.hasAccess && mine.source === "prepaid" ? "Forlæng perioden" : "Betal for perioden"}</span>
                  <span className="block text-xs text-muted">Apple Pay, Google Pay eller kort · ingen automatisk fornyelse</span>
                </button>
              </div>
            )}
            {price && info.vat ? <p className="mt-3 text-xs text-muted">I alt {kr(Math.round((coupon ? Math.max(100, Math.round((price.amountOre * (100 - coupon.percent)) / 100)) : price.amountOre) * 1.25))} inkl. 25 % moms.</p> : null}
            <p className="mt-1 text-xs text-muted">Sikker betaling via Revolut. Rettighederne låses op, så snart betalingen er gået igennem.</p>
          </section>
        </div>
        </>
        )}
      </div>
    <FixedSections page={fixed} where="under" />
    </SiteShell>
  );
}

/** Pub/klub med en særaftale: kun deres egen pris og periode. */
function AgreementOffer({ info, mine, busy, error, onBuy }: {
  info: Awaited<ReturnType<typeof getBillingPublic>>;
  mine: Awaited<ReturnType<typeof getMySubscription>> | null;
  busy: boolean;
  error: string;
  onBuy: (method: "card" | "prepaid") => void;
}) {
  const a = info.agreement!;
  const label = AGREEMENT_LABEL[a.kind];
  const until = mine?.hasAccess && mine.currentPeriodEnd ? new Date(mine.currentPeriodEnd).toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" }) : "";
  return (
    <section className="mt-8 max-w-2xl rounded-card border-2 border-primary bg-surface p-6">
      <p className="font-display text-lg tracking-widest text-primary">{label.toUpperCase()}</p>
      <h2 className="font-display text-4xl">Jeres aftale med BanditBoard Live</h2>
      <p className="mt-3 font-display text-5xl">{kr(a.amountOre)}</p>
      <p className="mt-1 text-sm text-muted">{PERIOD_EVERY[a.period]} · {info.vat ? "ekskl. moms" : "inkl. moms"}{info.vat ? ` · i alt ${kr(Math.round(a.amountOre * 1.25))} inkl. 25 % moms` : ""}</p>
      <ul className="mt-5 grid gap-2 text-sm">
        {PLAN_FEATURES.pro.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />{f}</li>)}
      </ul>
      {until ? <p className="mt-5 rounded-xl bg-emerald-400/10 px-4 py-3 text-sm text-emerald-300">Aftalen er aktiv – I har adgang til {until}.</p> : null}
      {a.payment === "invoice" ? (
        <p className="mt-5 rounded-xl border border-line px-4 py-3 text-sm">I betaler på <b>faktura eller bankoverførsel</b>. Adgangen forlænges, når betalingen er registreret. Spørgsmål? <Link to="/kontakt" className="text-primary underline">Kontakt os</Link>.</p>
      ) : mine?.autoRenew ? (
        <Link to="/abonnement" search={{ betaling: "", demo: "" }} className="mt-6 inline-flex min-h-12 items-center rounded-xl border border-primary px-5 font-semibold">Aftalen fornyes automatisk – se abonnement</Link>
      ) : (
        <div className="mt-6 grid gap-3">
          {!mine?.hasAccess || mine.source === "demo" ? (
            <button type="button" disabled={busy} onClick={() => onBuy("card")} className="min-h-12 rounded-xl bg-primary px-5 text-left text-primary-fg disabled:opacity-60">
              <span className="block font-display text-2xl">{busy ? "Åbner betaling…" : "Betal med kort"}</span>
              <span className="block text-xs opacity-90">Visa eller Mastercard · fornyes automatisk {PERIOD_EVERY[a.period].toLowerCase()}</span>
            </button>
          ) : null}
          <button type="button" disabled={busy} onClick={() => onBuy("prepaid")} className="min-h-12 rounded-xl border border-line px-5 py-2 text-left disabled:opacity-60">
            <span className="block font-display text-2xl">{mine?.hasAccess ? "Forlæng med en periode" : "Betal for perioden"}</span>
            <span className="block text-xs text-muted">Apple Pay, Google Pay eller kort · ingen automatisk fornyelse</span>
          </button>
        </div>
      )}
      {error ? <p role="alert" className="mt-4 text-sm text-red-400">{error}</p> : null}
      <p className="mt-3 text-xs text-muted">Aftalen giver samme adgang som Pro. Prisen gælder kun jeres konto.</p>
    </section>
  );
}
