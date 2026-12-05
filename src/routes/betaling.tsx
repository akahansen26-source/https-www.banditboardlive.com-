import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SiteShell } from "@/components/site-shell";
import { inputClass } from "@/components/auth-card";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { findBillingAccounts, getBillingAdmin, grantManualPro, saveBillingAdmin } from "@/lib/billing";
import { PERIODS, PERIOD_LABEL, kr, type Period } from "@/lib/billing-shared";

export const Route = createFileRoute("/betaling")({ component: BillingAdminPage });

type Admin = Awaited<ReturnType<typeof getBillingAdmin>>;
type Draft = { mode: "on" | "off"; vat: boolean; trialDays: number; prices: Record<Period, { kr: string; active: boolean }> };

function toDraft(a: Admin): Draft {
  const prices = {} as Draft["prices"];
  for (const p of PERIODS) {
    const row = a.prices.find((x) => x.period === p);
    prices[p] = { kr: row ? String(row.amountOre / 100) : "", active: row ? row.active : false };
  }
  return { mode: a.mode, vat: a.vat, trialDays: a.trialDays, prices };
}

function when(value: string) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString("da-DK", { dateStyle: "short", timeStyle: "short" });
}

const EVENT_LABEL: Record<string, string> = {
  checkout_started: "Betaling startet",
  checkout_done: "Kom tilbage fra betaling",
  demo_activated: "Testbetaling gennemført",
  demo_canceled: "Testabonnement opsagt",
  manual_granted: "Pro givet manuelt",
  manual_removed: "Pro fjernet",
  "checkout.session.completed": "Betaling gennemført",
  "customer.subscription.created": "Abonnement oprettet",
  "customer.subscription.updated": "Abonnement ændret",
  "customer.subscription.deleted": "Abonnement stoppet",
  "invoice.paid": "Faktura betalt",
  "invoice.payment_failed": "Betaling mislykkedes",
};

const SOURCE_LABEL: Record<string, string> = { stripe: "Stripe", demo: "Test uden Stripe", manual: "Givet manuelt" };

function BillingAdminPage() {
  const { user, isPending } = useCurrentUserState();
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmOn, setConfirmOn] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Awaited<ReturnType<typeof findBillingAccounts>>>([]);
  const [months, setMonths] = useState("12");

  useEffect(() => {
    if (!user) return;
    getBillingAdmin()
      .then((a) => { setAdmin(a); setDraft(toDraft(a)); })
      .catch((err: Error) => setError(err.message));
  }, [user]);

  useEffect(() => {
    if (query.trim().length < 2) { setFound([]); return; }
    const t = window.setTimeout(() => findBillingAccounts({ data: { query } }).then(setFound).catch(() => setFound([])), 250);
    return () => window.clearTimeout(t);
  }, [query]);

  if (isPending) return <SiteShell><div className="mx-auto max-w-6xl px-4 py-16"><div className="h-12 w-64 animate-pulse rounded-xl bg-surface-2" /></div></SiteShell>;
  if (!user) return <RedirectToSignIn />;
  if (error && !admin) {
    return <SiteShell><div className="mx-auto max-w-3xl px-4 py-16"><h1 className="font-display text-4xl">Ingen adgang</h1><p className="mt-2 text-muted">{error}</p></div></SiteShell>;
  }
  if (!admin || !draft) return <SiteShell><div className="mx-auto max-w-6xl px-4 py-16"><div className="h-40 animate-pulse rounded-card bg-surface-2" /></div></SiteShell>;

  const turningOn = admin.mode === "off" && draft.mode === "on";

  async function save() {
    if (!draft) return;
    if (turningOn && !confirmOn) { setError("Bekræft, at betaling må åbnes for alle."); return; }
    setBusy(true);
    setError("");
    setNote("");
    try {
      const next = await saveBillingAdmin({
        data: {
          mode: draft.mode,
          vat: draft.vat,
          trialDays: draft.trialDays,
          prices: PERIODS.filter((p) => draft.prices[p].kr.trim()).map((p) => ({
            period: p,
            amountOre: Math.round(Number(draft.prices[p].kr.replace(/\./g, "").replace(",", ".")) * 100),
            active: draft.prices[p].active,
          })),
        },
      });
      setAdmin(next);
      setDraft(toDraft(next));
      setConfirmOn(false);
      setNote("Gemt.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kunne ikke gemme.");
    } finally {
      setBusy(false);
    }
  }

  async function grant(userId: string, m: number, label: string) {
    setError("");
    setNote("");
    try {
      const next = await grantManualPro({ data: { userId, months: m } });
      setAdmin(next);
      setNote(m > 0 ? `${label} har fået Pro i ${m} måneder.` : `Pro er fjernet fra ${label}.`);
      setQuery("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Det lykkedes ikke.");
    }
  }

  const step = (ok: boolean, text: string, help?: string) => (
    <li className="flex gap-3">
      <span className={`mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${ok ? "bg-primary text-primary-fg" : "border border-line text-muted"}`}>{ok ? "✓" : "·"}</span>
      <span><b>{text}</b>{help ? <span className="block text-muted">{help}</span> : null}</span>
    </li>
  );

  return (
    <SiteShell>
      <div className="mx-auto max-w-6xl px-4 py-10">
        <p className="font-display text-lg tracking-widest text-primary">ADMINISTRATION</p>
        <h1 className="mt-1 font-display text-5xl">Betaling og abonnementer</h1>
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          <Link to="/priser" search={{ betaling: "" }} className="text-primary">Se prissiden</Link>
          <Link to="/abonnement" search={{ betaling: "", session_id: "", demo: "" }} className="text-primary">Mit abonnement</Link>
        </div>
        {error ? <p role="alert" className="mt-4 rounded-xl border border-red-400/50 bg-surface px-4 py-3 text-sm text-red-300">{error}</p> : null}
        {note ? <p role="status" className="mt-4 rounded-xl border border-primary/50 bg-surface px-4 py-3 text-sm">{note}</p> : null}

        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="font-display text-3xl">Status</h2>
            <ul className="mt-4 grid gap-3 text-sm">
              {step(admin.stripe !== "none", admin.stripe === "none" ? "Stripe er ikke forbundet" : admin.stripe === "test" ? "Stripe: testnøgler" : "Stripe: rigtige nøgler", admin.stripe === "none" ? "Indtil da kan administratorer bruge en testbetaling uden kort." : admin.stripe === "test" ? "Der trækkes ingen rigtige penge." : "Kunderne betaler med rigtige penge, når betaling er slået til.")}
              {step(admin.webhook, admin.webhook ? "Webhook er sat op" : "Webhook mangler", `Adresse til Stripe: ${admin.webhookUrl}`)}
              {step(admin.mode === "on", admin.mode === "on" ? "Betaling er åben for alle" : "Betaling er skjult", admin.mode === "on" ? "Prissiden vises i menuen." : "Kun administratorer kan se prissiden og købe.")}
            </ul>
          </section>

          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="font-display text-3xl">Indstillinger</h2>
            <div className="mt-4 grid gap-3 text-sm">
              <label className="flex min-h-11 items-center gap-3">
                <input type="checkbox" className="size-5" checked={draft.mode === "on"} onChange={(e) => setDraft({ ...draft, mode: e.target.checked ? "on" : "off" })} />
                Åbn betaling for alle (vis priser i menuen)
              </label>
              {turningOn ? (
                <label className="flex items-start gap-3 rounded-xl border border-primary/60 p-3">
                  <input type="checkbox" className="mt-0.5 size-5" checked={confirmOn} onChange={(e) => setConfirmOn(e.target.checked)} />
                  <span>
                    Jeg bekræfter, at betaling må åbnes for alle besøgende.
                    {admin.stripe === "test" ? " Stripe står i testtilstand – ingen kan betale rigtige penge." : ""}
                    {admin.stripe === "none" ? " Stripe er ikke forbundet, så almindelige brugere kan ikke købe endnu." : ""}
                  </span>
                </label>
              ) : null}
              <label className="flex min-h-11 items-center gap-3">
                <input type="checkbox" className="size-5" checked={draft.vat} onChange={(e) => setDraft({ ...draft, vat: e.target.checked })} />
                Læg 25 % moms oven i priserne
              </label>
              <label className="grid gap-1">
                <span>Gratis prøveperiode (dage, 0 = ingen)</span>
                <input type="number" min={0} max={90} className={inputClass} value={draft.trialDays} onChange={(e) => setDraft({ ...draft, trialDays: Number(e.target.value) || 0 })} />
              </label>
            </div>
          </section>
        </div>

        <section className="mt-5 rounded-card border border-line bg-surface p-5">
          <h2 className="font-display text-3xl">Priser for Pro</h2>
          <p className="mt-1 text-sm text-muted">I kroner {draft.vat ? "ekskl. moms" : "inkl. moms"}. Nye priser gælder for nye køb – eksisterende abonnementer beholder deres pris.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PERIODS.map((p) => (
              <div key={p} className="grid gap-2 rounded-xl border border-line p-3">
                <b>{PERIOD_LABEL[p]}</b>
                <input
                  inputMode="decimal"
                  aria-label={`Pris ${PERIOD_LABEL[p]}`}
                  className={inputClass}
                  value={draft.prices[p].kr}
                  onChange={(e) => setDraft({ ...draft, prices: { ...draft.prices, [p]: { ...draft.prices[p], kr: e.target.value } } })}
                />
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" className="size-5" checked={draft.prices[p].active} onChange={(e) => setDraft({ ...draft, prices: { ...draft.prices, [p]: { ...draft.prices[p], active: e.target.checked } } })} />
                  Kan købes
                </label>
              </div>
            ))}
          </div>
          <button type="button" disabled={busy} onClick={save} className="mt-5 min-h-12 rounded-xl bg-primary px-5 font-display text-2xl text-primary-fg disabled:opacity-60">
            {busy ? "Gemmer…" : "Gem"}
          </button>
        </section>

        <section className="mt-5 rounded-card border border-line bg-surface p-5">
          <h2 className="font-display text-3xl">Giv Pro gratis</h2>
          <p className="mt-1 text-sm text-muted">Fx til en samarbejdspartner eller en klub, der betaler på faktura. Rettighederne låses op med det samme.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input className={`${inputClass} max-w-sm`} placeholder="Søg navn eller e-mail" value={query} onChange={(e) => setQuery(e.target.value)} />
            <select className={`${inputClass} sm:max-w-[9rem]`} value={months} onChange={(e) => setMonths(e.target.value)} aria-label="Antal måneder">
              {[1, 3, 6, 12, 24].map((m) => <option key={m} value={m}>{m} mdr.</option>)}
            </select>
          </div>
          {found.length ? (
            <ul className="mt-3 grid gap-2">
              {found.map((a) => (
                <li key={a.user_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-sm">
                  <span><b>{a.venue_name || a.email}</b> <span className="text-muted">{a.email}</span></span>
                  <button type="button" className="min-h-11 rounded-xl bg-primary px-4 font-semibold text-primary-fg" onClick={() => grant(a.user_id, Number(months), a.venue_name || a.email)}>Giv Pro</button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <section className="mt-5 rounded-card border border-line bg-surface p-5">
          <h2 className="font-display text-3xl">Abonnenter ({admin.subscriptions.filter((s) => s.hasAccess).length} aktive)</h2>
          {admin.subscriptions.length === 0 ? <p className="mt-2 text-sm text-muted">Ingen abonnementer endnu.</p> : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-muted">
                  <tr><th className="py-2 pr-3">Konto</th><th className="pr-3">Status</th><th className="pr-3">Periode</th><th className="pr-3">Pris</th><th className="pr-3">Udløb/fornyelse</th><th className="pr-3">Type</th><th /></tr>
                </thead>
                <tbody>
                  {admin.subscriptions.map((s) => (
                    <tr key={s.userId} className="border-t border-line">
                      <td className="py-2 pr-3"><b>{s.venueName || s.email}</b><span className="block text-xs text-muted">{s.email}</span></td>
                      <td className="pr-3">{s.statusLabel}{s.cancelAtPeriodEnd ? " · opsagt" : ""}{s.hasAccess ? "" : " · ingen adgang"}</td>
                      <td className="pr-3">{PERIOD_LABEL[s.period as Period] ?? s.period}</td>
                      <td className="pr-3">{s.amountOre ? kr(s.amountOre) : "—"}</td>
                      <td className="pr-3">{when(s.currentPeriodEnd)}</td>
                      <td className="pr-3">{SOURCE_LABEL[s.source] ?? s.source}{s.source === "stripe" && !s.livemode ? " (test)" : ""}</td>
                      <td>{s.source !== "stripe" && s.hasAccess ? <button type="button" className="min-h-11 text-primary" onClick={() => grant(s.userId, 0, s.venueName || s.email)}>Fjern Pro</button> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="mt-5 rounded-card border border-line bg-surface p-5">
          <h2 className="font-display text-3xl">Seneste hændelser</h2>
          {admin.events.length === 0 ? <p className="mt-2 text-sm text-muted">Ingen hændelser endnu.</p> : (
            <ul className="mt-3 grid gap-1 text-sm">
              {admin.events.map((e, i) => (
                <li key={i} className="flex flex-wrap gap-x-3 border-t border-line py-1.5"><span className="text-muted">{when(e.createdAt)}</span><b>{EVENT_LABEL[e.kind] ?? e.kind}</b><span>{e.venueName}</span><span className="text-muted">{e.detail}</span></li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </SiteShell>
  );
}
