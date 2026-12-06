import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { EVENT_LABEL } from "@/lib/billing-labels";
import { SiteShell } from "@/components/site-shell";
import { inputClass } from "@/components/auth-card";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { connectRevolutWebhook, createCoupon, endAgreement, findBillingAccounts, getBillingAdmin, grantManualPro, registerAgreementPayment, saveAgreement, saveBillingAdmin, syncBillingNow, updateCoupon } from "@/lib/billing";
import { AGREEMENT_LABEL, AGREEMENT_PAYMENT_LABEL, COUPON_PERCENTS, PERIODS, PERIOD_LABEL, TRIAL_DAYS, kr, type AgreementKind, type AgreementPayment, type AgreementRow, type Period } from "@/lib/billing-shared";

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



const SOURCE_LABEL: Record<string, string> = {
  revolut: "Kort – automatisk",
  prepaid: "Betalt for perioden",
  agreement: "Klub-/pubaftale",
  demo: "Test uden Revolut",
  trial: "Testpilot",
  manual: "Givet manuelt",
};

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
  // Gratis adgang: "trial:14" = Testpilot i 14 dage, "manual:365" = Pro gratis i et år.
  const [grantChoice, setGrantChoice] = useState("trial:14");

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

  async function grant(userId: string, choice: string, label: string) {
    setError("");
    setNote("");
    const [kind, daysText] = choice.split(":");
    const days = Number(daysText) || 0;
    try {
      const next = await grantManualPro({ data: { userId, days, kind } });
      setAdmin(next);
      setNote(days <= 0 ? `Adgangen er fjernet fra ${label}.` : kind === "trial" ? `${label} er Testpilot i ${days} dage.` : `${label} har fået Pro gratis i ${days} dage.`);
      setQuery("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Det lykkedes ikke.");
    }
  }

  async function run(fn: () => Promise<Admin>, okText: string) {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const next = await fn();
      setAdmin(next);
      setNote(okText);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Det lykkedes ikke.");
    } finally {
      setBusy(false);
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
          <Link to="/abonnement" search={{ betaling: "", demo: "" }} className="text-primary">Mit abonnement</Link>
        </div>
        {error ? <p role="alert" className="mt-4 rounded-xl border border-red-400/50 bg-surface px-4 py-3 text-sm text-red-300">{error}</p> : null}
        {note ? <p role="status" className="mt-4 rounded-xl border border-primary/50 bg-surface px-4 py-3 text-sm">{note}</p> : null}

        <StatTiles admin={admin} />

        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="font-display text-3xl">Status</h2>
            <ul className="mt-4 grid gap-3 text-sm">
              {step(admin.provider !== "none", admin.provider === "none" ? "Revolut er ikke forbundet" : admin.provider === "sandbox" ? "Revolut: testmiljø (sandbox)" : "Revolut: rigtige betalinger", admin.provider === "none" ? "Læg REVOLUT_SECRET_KEY ind i Vercel. Indtil da kan administratorer bruge en testbetaling uden kort." : admin.provider === "sandbox" ? "Der trækkes ingen rigtige penge." : "Kunderne betaler med rigtige penge, når betaling er slået til.")}
              {step(admin.webhook, admin.webhook ? "Webhook er forbundet" : "Webhook mangler", `Adresse: ${admin.webhookUrl}`)}
              {step(admin.mode === "on", admin.mode === "on" ? "Betaling er åben for alle" : "Betaling er skjult", admin.mode === "on" ? "Prissiden vises i menuen." : "Kun administratorer kan se prissiden og købe.")}
            </ul>
            {admin.provider !== "none" ? (
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => run(connectRevolutWebhook, admin.webhook ? "Webhooken er forbundet igen." : "Webhooken er forbundet.")} className="min-h-11 rounded-xl border border-line px-4 text-sm font-semibold disabled:opacity-60">
                  {admin.webhook ? "Forbind webhook igen" : "Forbind webhook hos Revolut"}
                </button>
                <button type="button" disabled={busy} onClick={() => run(syncBillingNow, "Betalingerne er tjekket hos Revolut.")} className="min-h-11 rounded-xl border border-line px-4 text-sm font-semibold disabled:opacity-60">
                  Tjek betalinger nu
                </button>
              </div>
            ) : null}
            {admin.lastSyncAt ? <p className="mt-2 text-xs text-muted">Sidst tjekket hos Revolut: {when(admin.lastSyncAt)}</p> : null}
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
                    {admin.provider === "sandbox" ? " Revolut står i testtilstand – ingen kan betale rigtige penge." : ""}
                    {admin.provider === "none" ? " Revolut er ikke forbundet, så almindelige brugere kan ikke købe endnu." : ""}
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

        <AgreementsSection admin={admin} onChange={setAdmin} setError={setError} setNote={setNote} />

        <section className="mt-5 rounded-card border border-line bg-surface p-5">
          <h2 className="font-display text-3xl">Testpilot og gratis Pro</h2>
          <p className="mt-1 text-sm text-muted">
            <b>Testpilot</b> giver en person en prøveperiode med alle Pro-rettigheder – fx til at teste scoreboardet før en turnering. <b>Gratis Pro</b> er til samarbejdspartnere. Klubber og pubber med en særpris får en aftale ovenfor. Adgangen låses op med det samme og udløber af sig selv.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input className={`${inputClass} max-w-sm`} placeholder="Søg navn eller e-mail" value={query} onChange={(e) => setQuery(e.target.value)} />
            <select className={`${inputClass} sm:max-w-[16rem]`} value={grantChoice} onChange={(e) => setGrantChoice(e.target.value)} aria-label="Type og varighed">
              <optgroup label="Testpilot">
                {TRIAL_DAYS.map((d) => <option key={`t${d}`} value={`trial:${d}`}>Testpilot – {d} dage</option>)}
              </optgroup>
              <optgroup label="Gratis Pro">
                {[[1, 30], [3, 91], [6, 182], [12, 365], [24, 730]].map(([m, d]) => <option key={`m${m}`} value={`manual:${d}`}>Gratis Pro – {m} mdr.</option>)}
              </optgroup>
            </select>
          </div>
          {found.length ? (
            <ul className="mt-3 grid gap-2">
              {found.map((a) => (
                <li key={a.user_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-sm">
                  <span><b>{a.venue_name || a.email}</b> <span className="text-muted">{a.email}</span></span>
                  <button type="button" className="min-h-11 rounded-xl bg-primary px-4 font-semibold text-primary-fg" onClick={() => grant(a.user_id, grantChoice, a.venue_name || a.email)}>
                    {grantChoice.startsWith("trial") ? "Gør til Testpilot" : "Giv Pro"}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <CouponsSection admin={admin} onChange={setAdmin} setError={setError} setNote={setNote} />

        <BillingStatsView admin={admin} onRemove={(id, label) => grant(id, "manual:0", label)} />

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

function duration(fromIso: string) {
  if (!fromIso) return "";
  const days = Math.max(0, Math.floor((Date.now() - new Date(fromIso).getTime()) / 86400000));
  if (days < 1) return "under 1 dag";
  if (days < 31) return `${days} dage`;
  const months = Math.floor(days / 30.44);
  if (months < 12) return `${months} mdr.`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest ? `${years} år ${rest} mdr.` : `${years} år`;
}

function day(value: string) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" });
}

function Tile({ label, value, sub, strong }: { label: string; value: string | number; sub?: string; strong?: boolean }) {
  return (
    <div className={`rounded-card border bg-surface p-4 ${strong ? "border-primary" : "border-line"}`}>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-display text-4xl">{value}</p>
      {sub ? <p className="mt-1 text-xs text-muted">{sub}</p> : null}
    </div>
  );
}

function StatTiles({ admin }: { admin: Admin }) {
  const st = admin.stats;
  const share = st.customers ? Math.round((st.pro / st.customers) * 100) : 0;
  const periodMax = Math.max(1, ...PERIODS.map((p) => st.byPeriod[p]));
  return (
    <section className="mt-6" aria-labelledby="stat-h">
      <h2 id="stat-h" className="font-display text-3xl">Statistik</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Pro" value={st.pro} sub={`${share} % af ${st.customers} kunder`} strong />
        <Tile label="Gratis (Basis)" value={st.free} sub={st.staff ? `${st.staff} administratorer tælles ikke med` : undefined} />
        <Tile label="Månedlig omsætning" value={kr(st.mrrOre)} sub={st.mrrTestOre ? `Test: ${kr(st.mrrTestOre)} · ekskl. moms` : "Betalende kunder, omregnet pr. måned"} />
        <Tile label="Gennemsnitlig tid som Pro" value={st.avgProDays ? duration(new Date(Date.now() - st.avgProDays * 86400000).toISOString()) : "—"} />
        <Tile label="Betalende" value={st.paying} sub={`${st.autoRenew} fornyes automatisk · ${st.prepaid} betalt for perioden`} />
        <Tile label="Nye Pro (30 dage)" value={st.newPro30} sub={`${st.ended30} stoppet de sidste 30 dage`} />
        <Tile label="Opsagt, løber stadig" value={st.cancelling} sub={st.trialing ? `${st.trialing} i prøveperiode` : undefined} />
        <Tile label="Betaling mangler" value={st.pastDue} sub={`Revolut prøver kortet igen · ${st.manual} gratis Pro · ${st.trial} Testpiloter`} />
      </div>
      <div className="mt-3 rounded-card border border-line bg-surface p-4">
        <p className="text-sm text-muted">Betalende fordelt på periode</p>
        <div className="mt-3 grid gap-2">
          {PERIODS.map((p) => (
            <div key={p} className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-3 text-sm">
              <span>{PERIOD_LABEL[p]}</span>
              <span className="h-3 rounded-full bg-surface-2">
                <span className="block h-3 rounded-full bg-primary" style={{ width: `${(st.byPeriod[p] / periodMax) * 100}%` }} />
              </span>
              <span className="text-right tabular-nums">{st.byPeriod[p]}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function BillingStatsView({ admin, onRemove }: { admin: Admin; onRemove: (userId: string, label: string) => void }) {
  const [filter, setFilter] = useState<"all" | "pro" | "basis">("all");
  const [q, setQ] = useState("");
  const [showStaff, setShowStaff] = useState(false);
  const needle = q.trim().toLowerCase();
  const rows = admin.accounts
    .filter((a) => showStaff || !a.staff)
    .filter((a) => filter === "all" || a.plan === filter)
    .filter((a) => !needle || a.venueName.toLowerCase().includes(needle) || a.email.toLowerCase().includes(needle))
    .sort((a, b) => (a.plan === b.plan ? 0 : a.plan === "pro" ? -1 : 1));
  const tab = (key: typeof filter, label: string, n: number) => (
    <button type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}
      className={`min-h-11 rounded-lg px-4 text-sm font-semibold ${filter === key ? "bg-primary text-primary-fg" : "text-muted hover:text-fg"}`}>
      {label} <span className="tabular-nums">({n})</span>
    </button>
  );
  return (
    <section className="mt-5 rounded-card border border-line bg-surface p-5">
      <h2 className="font-display text-3xl">Alle konti</h2>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Filtrér konti" className="inline-flex flex-wrap gap-1 rounded-xl border border-line p-1">
          {tab("all", "Alle", admin.stats.customers + (showStaff ? admin.stats.staff : 0))}
          {tab("pro", "Pro", admin.stats.pro)}
          {tab("basis", "Gratis", admin.stats.free)}
        </div>
        <input className={`${inputClass} max-w-xs`} placeholder="Søg navn eller e-mail" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Søg i konti" />
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="size-5" checked={showStaff} onChange={(e) => setShowStaff(e.target.checked)} />
          Vis administratorer
        </label>
      </div>
      {rows.length === 0 ? <p className="mt-3 text-sm text-muted">Ingen konti passer.</p> : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="text-muted">
              <tr><th className="py-2 pr-3">Konto</th><th className="pr-3">Udgave</th><th className="pr-3">Hvor længe</th><th className="pr-3">Periode og pris</th><th className="pr-3">Fornyes / udløber</th><th className="pr-3">Type</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const label = a.venueName || a.email;
                return (
                  <tr key={a.userId} className="border-t border-line align-top">
                    <td className="py-2 pr-3"><b>{label}</b><span className="block text-xs text-muted">{a.email}{a.staff ? " · administrator" : ""}</span></td>
                    <td className="py-2 pr-3">
                      {a.plan === "pro"
                        ? <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-fg">PRO</span>
                        : <span className="rounded-full border border-line px-2.5 py-0.5 text-xs">Gratis</span>}
                      {a.plan === "pro" && a.statusLabel && a.status !== "active" ? <span className="block text-xs text-muted">{a.statusLabel}</span> : null}
                      {a.cancelAtPeriodEnd ? <span className="block text-xs text-muted">Opsagt</span> : null}
                    </td>
                    <td className="py-2 pr-3">
                      {a.plan === "pro"
                        ? <>Pro i {duration(a.proSince)}<span className="block text-xs text-muted">siden {day(a.proSince)}</span></>
                        : <>Gratis i {duration(a.createdAt)}<span className="block text-xs text-muted">oprettet {day(a.createdAt)}{a.endedAt ? ` · Pro stoppede ${day(a.endedAt)}` : ""}</span></>}
                    </td>
                    <td className="py-2 pr-3">{a.plan === "pro" ? <>{PERIOD_LABEL[a.period as Period] ?? "—"}{a.amountOre ? <span className="block text-xs text-muted">{kr(a.amountOre)}</span> : null}</> : "—"}</td>
                    <td className="py-2 pr-3">{a.plan === "pro" ? day(a.currentPeriodEnd) : "—"}</td>
                    <td className="py-2 pr-3">{a.plan === "pro" ? <>{SOURCE_LABEL[a.source] ?? a.source}{(a.source === "revolut" || a.source === "prepaid") && !a.livemode ? " (test)" : ""}</> : "—"}</td>
                    <td className="py-2">{a.plan === "pro" && (a.source === "manual" || a.source === "demo" || a.source === "trial") ? <button type="button" className="min-h-11 text-primary" onClick={() => onRemove(a.userId, label)}>{a.source === "trial" ? "Stop testperiode" : "Fjern Pro"}</button> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ---------- Rabatkoder ---------- */

function CouponsSection({ admin, onChange, setError, setNote }: {
  admin: Admin;
  onChange: (a: Admin) => void;
  setError: (s: string) => void;
  setNote: (s: string) => void;
}) {
  const [percent, setPercent] = useState("10");
  const [custom, setCustom] = useState("");
  const [code, setCode] = useState("");
  const [duration, setDuration] = useState<"once" | "forever">("once");
  const [maxUses, setMaxUses] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [note, setNoteText] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const p = percent === "custom" ? Number(custom) : Number(percent);
      const next = await createCoupon({ data: { code, percent: p, duration, maxUses: maxUses ? Number(maxUses) : null, validUntil, isPublic, note } });
      onChange(next);
      setNote(`Rabatkoden ${next.coupons[0]?.code ?? ""} er oprettet.`);
      setCode("");
      setNoteText("");
      setMaxUses("");
      setValidUntil("");
      setIsPublic(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Koden kunne ikke oprettes.");
    } finally {
      setBusy(false);
    }
  }

  async function patch(c: string, change: { active?: boolean; isPublic?: boolean; remove?: boolean }) {
    setError("");
    try {
      onChange(await updateCoupon({ data: { code: c, ...change } }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Det lykkedes ikke.");
    }
  }

  async function copy(c: string) {
    try {
      await navigator.clipboard.writeText(c);
      setNote(`${c} er kopieret.`);
    } catch {
      setNote(c);
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const status = (c: Admin["coupons"][number]) => {
    if (!c.active) return "Slået fra";
    if (c.validUntil && new Date(c.validUntil).getTime() < Date.now()) return "Udløbet";
    if (c.maxUses !== null && c.uses >= c.maxUses) return "Brugt op";
    return "Aktiv";
  };

  return (
    <section className="mt-5 rounded-card border border-line bg-surface p-5">
      <h2 className="font-display text-3xl">Rabatkoder</h2>
      <p className="mt-1 text-sm text-muted">Lav en kode, du kan sende ud eller give til bestemte personer. Kunden skriver den på prissiden. Hver konto kan bruge en kode én gang. En offentlig kode vises på prissiden, så længe den er aktiv.</p>

      <div className="mt-4 grid gap-3 rounded-xl bg-surface-2 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-sm">
          <span>Rabat</span>
          <select className={inputClass} value={percent} onChange={(e) => setPercent(e.target.value)}>
            {COUPON_PERCENTS.map((p) => <option key={p} value={p}>{p} %</option>)}
            <option value="custom">Anden sats …</option>
          </select>
        </label>
        {percent === "custom" ? (
          <label className="grid gap-1 text-sm">
            <span>Procent (1–90)</span>
            <input className={inputClass} inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ""))} />
          </label>
        ) : null}
        <label className="grid gap-1 text-sm">
          <span>Kode (tom = lav en automatisk)</span>
          <input className={`${inputClass} uppercase`} value={code} maxLength={32} placeholder="Fx JULE10" onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))} />
        </label>
        <label className="grid gap-1 text-sm">
          <span>Gælder</span>
          <select className={inputClass} value={duration} onChange={(e) => setDuration(e.target.value === "forever" ? "forever" : "once")}>
            <option value="once">Kun første betaling</option>
            <option value="forever">Alle betalinger</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span>Antal personer (tom = ubegrænset)</span>
          <input className={inputClass} inputMode="numeric" value={maxUses} placeholder="Fx 5" onChange={(e) => setMaxUses(e.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="grid gap-1 text-sm">
          <span>Gyldig til og med (valgfri)</span>
          <input className={inputClass} type="date" min={today} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm sm:col-span-2">
          <span>Note til jer selv (valgfri)</span>
          <input className={inputClass} value={note} maxLength={200} placeholder="Fx til deltagerne i juleturneringen" onChange={(e) => setNoteText(e.target.value)} />
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" className="size-5" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
          Vis koden offentligt på prissiden, mens den er aktiv
        </label>
        <button type="button" disabled={busy} onClick={create} className="min-h-12 rounded-xl bg-primary px-5 font-display text-xl text-primary-fg disabled:opacity-60 sm:col-span-2 lg:col-span-1">
          {busy ? "Opretter…" : "Opret rabatkode"}
        </button>
      </div>

      {admin.coupons.length === 0 ? <p className="mt-4 text-sm text-muted">Ingen rabatkoder endnu.</p> : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-muted">
              <tr><th className="py-2 pr-3">Kode</th><th className="pr-3">Rabat</th><th className="pr-3">Brugt</th><th className="pr-3">Gyldig til</th><th className="pr-3">Status</th><th className="pr-3">Offentlig</th><th /></tr>
            </thead>
            <tbody>
              {admin.coupons.map((c) => (
                <tr key={c.code} className="border-t border-line align-top">
                  <td className="py-2 pr-3">
                    <button type="button" className="font-mono font-bold text-primary hover:underline" onClick={() => copy(c.code)} title="Kopiér">{c.code}</button>
                    {c.note ? <span className="block text-xs text-muted">{c.note}</span> : null}
                  </td>
                  <td className="py-2 pr-3">{c.percent} %<span className="block text-xs text-muted">{c.duration === "forever" ? "alle betalinger" : "første betaling"}</span></td>
                  <td className="py-2 pr-3 tabular-nums">{c.uses}{c.maxUses !== null ? ` / ${c.maxUses}` : ""}</td>
                  <td className="py-2 pr-3">{c.validUntil ? new Date(c.validUntil).toLocaleDateString("da-DK") : "—"}</td>
                  <td className="py-2 pr-3">{status(c)}</td>
                  <td className="py-2 pr-3">
                    <input type="checkbox" className="size-5" aria-label={`Vis ${c.code} offentligt`} checked={c.isPublic} onChange={(e) => patch(c.code, { isPublic: e.target.checked })} />
                  </td>
                  <td className="py-2 text-right">
                    <button type="button" className="min-h-11 px-2 text-primary" onClick={() => patch(c.code, { active: !c.active })}>{c.active ? "Slå fra" : "Slå til"}</button>
                    <button type="button" className="min-h-11 px-2 text-red-300" onClick={() => window.confirm(`Slet ${c.code}? Er den allerede brugt, bliver den i stedet slået fra.`) && patch(c.code, { remove: true })}>Slet</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ---------- Klub- og pubaftaler ---------- */

function AgreementsSection({ admin, onChange, setError, setNote }: {
  admin: Awaited<ReturnType<typeof getBillingAdmin>>;
  onChange: (a: Awaited<ReturnType<typeof getBillingAdmin>>) => void;
  setError: (s: string) => void;
  setNote: (s: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Awaited<ReturnType<typeof findBillingAccounts>>>([]);
  const [target, setTarget] = useState<{ id: string; label: string } | null>(null);
  const [kind, setKind] = useState<AgreementKind>("klub");
  const [amount, setAmount] = useState("");
  const [period, setPeriod] = useState<Period>("month");
  const [payment, setPayment] = useState<AgreementPayment>("invoice");
  const [noteText, setNoteText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (query.trim().length < 2 || target) { setFound([]); return; }
    const t = window.setTimeout(() => findBillingAccounts({ data: { query } }).then(setFound).catch(() => setFound([])), 250);
    return () => window.clearTimeout(t);
  }, [query, target]);

  const run = async (work: () => Promise<Awaited<ReturnType<typeof getBillingAdmin>>>, ok: string) => {
    setBusy(true); setError(""); setNote("");
    try { onChange(await work()); setNote(ok); return true; } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };

  function edit(a: AgreementRow) {
    setTarget({ id: a.userId, label: a.venueName || a.email });
    setKind(a.kind); setAmount(String(a.amountOre / 100).replace(".", ",")); setPeriod(a.period); setPayment(a.payment); setNoteText(a.note);
    window.scrollTo({ top: (document.getElementById("aftaler")?.offsetTop ?? 0) - 80, behavior: "smooth" });
  }

  async function submit() {
    if (!target) return setError("Søg kontoen frem først.");
    const kr = Number(amount.replace(/\./g, "").replace(",", "."));
    const ok = await run(() => saveAgreement({ data: { targetUserId: target.id, kind, amountKr: kr, period, payment, note: noteText } }), `${AGREEMENT_LABEL[kind]} med ${target.label} er gemt.`);
    if (ok) { setTarget(null); setQuery(""); setAmount(""); setNoteText(""); }
  }

  const agreements = admin.agreements ?? [];
  const active = agreements.filter((a) => a.active);
  return (
    <section id="aftaler" className="mt-5 rounded-card border border-line bg-surface p-5">
      <h2 className="font-display text-3xl">Klub- og pubaftaler</h2>
      <p className="mt-1 text-sm text-muted">
        En særpris til én bestemt pub eller klub. Aftalen giver samme rettigheder som Pro. Betaler de <b>online</b>, ser de kun deres egen pris og betaler selv. Betaler de på <b>faktura</b>, trykker du “Registrér betaling”, når pengene er kommet – så forlænges adgangen med én periode.
      </p>

      <div className="mt-4 grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="grid gap-1 text-sm sm:col-span-2 lg:col-span-3">
          <span>Pub eller klub</span>
          {target ? (
            <span className="flex flex-wrap items-center gap-2"><b className="text-base">{target.label}</b><button type="button" className="min-h-11 px-2 text-sm text-muted underline" onClick={() => { setTarget(null); setQuery(""); }}>Vælg en anden</button></span>
          ) : (
            <input className={inputClass} placeholder="Søg navn eller e-mail" value={query} onChange={(e) => setQuery(e.target.value)} />
          )}
        </label>
        {!target && found.length ? (
          <ul className="grid gap-1 sm:col-span-2 lg:col-span-3">
            {found.map((a) => (
              <li key={a.user_id}><button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-line px-3 text-left text-sm hover:border-primary" onClick={() => setTarget({ id: a.user_id, label: a.venue_name || a.email })}><span><b>{a.venue_name || a.email}</b> <span className="text-muted">{a.email}</span></span><span className="text-primary">Vælg</span></button></li>
            ))}
          </ul>
        ) : null}
        <label className="grid gap-1 text-sm"><span>Type</span>
          <select className={inputClass} value={kind} onChange={(e) => setKind(e.target.value === "pub" ? "pub" : "klub")}><option value="klub">Klubaftale</option><option value="pub">Pubaftale</option></select>
        </label>
        <label className="grid gap-1 text-sm"><span>Pris i kr. {admin.vat ? "ekskl. moms" : "inkl. moms"}</span>
          <input className={inputClass} inputMode="decimal" placeholder="Fx 299" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm"><span>Pr.</span>
          <select className={inputClass} value={period} onChange={(e) => setPeriod(e.target.value as Period)}>{PERIODS.map((p) => <option key={p} value={p}>{PERIOD_LABEL[p]}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm sm:col-span-2 lg:col-span-1"><span>Betaling</span>
          <select className={inputClass} value={payment} onChange={(e) => setPayment(e.target.value === "online" ? "online" : "invoice")}>
            <option value="invoice">{AGREEMENT_PAYMENT_LABEL.invoice}</option><option value="online">{AGREEMENT_PAYMENT_LABEL.online}</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm sm:col-span-2"><span>Note (kun til jer, valgfri)</span>
          <input className={inputClass} maxLength={300} placeholder="Fx Aftalt med Jens – 2 borde, faktura hver 3. måned" value={noteText} onChange={(e) => setNoteText(e.target.value)} />
        </label>
        <div className="sm:col-span-2 lg:col-span-3">
          <button type="button" disabled={busy || !target || !amount} onClick={() => void submit()} className="min-h-12 rounded-xl bg-primary px-5 font-semibold text-primary-fg disabled:opacity-60">{busy ? "Gemmer…" : "Gem aftale"}</button>
        </div>
      </div>

      {agreements.length ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="text-muted"><tr><th className="py-2 pr-3">Pub / klub</th><th className="py-2 pr-3">Aftale</th><th className="py-2 pr-3">Pris</th><th className="py-2 pr-3">Betaling</th><th className="py-2 pr-3">Adgang</th><th className="py-2" /></tr></thead>
            <tbody>
              {agreements.map((a) => (
                <tr key={a.userId} className={`border-t border-line align-top ${a.active ? "" : "opacity-50"}`}>
                  <td className="py-2 pr-3"><b>{a.venueName || a.email}</b><span className="block text-xs text-muted">{a.email}</span>{a.note ? <span className="block text-xs text-muted">“{a.note}”</span> : null}</td>
                  <td className="py-2 pr-3">{AGREEMENT_LABEL[a.kind]}{a.active ? "" : " (afsluttet)"}</td>
                  <td className="py-2 pr-3">{kr(a.amountOre)} / {PERIOD_LABEL[a.period].toLowerCase()}</td>
                  <td className="py-2 pr-3">{a.payment === "online" ? "Online" : "Faktura"}</td>
                  <td className="py-2 pr-3">{a.accessUntil ? <span className="text-emerald-300">Til {new Date(a.accessUntil).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" })}</span> : <span className="text-amber-300">{a.payment === "online" ? "Har ikke betalt endnu" : "Afventer betaling"}</span>}</td>
                  <td className="py-2">
                    <span className="flex flex-wrap justify-end gap-1">
                      {a.active && a.payment === "invoice" ? <button type="button" disabled={busy} className="min-h-11 rounded-xl bg-primary px-3 font-semibold text-primary-fg" onClick={() => window.confirm(`Registrér betaling for ${PERIOD_LABEL[a.period].toLowerCase()} (${kr(a.amountOre)}) fra ${a.venueName || a.email}? Adgangen forlænges med én periode.`) && void run(() => registerAgreementPayment({ data: { targetUserId: a.userId, periods: 1 } }), `Betaling registreret for ${a.venueName || a.email}.`)}>Registrér betaling</button> : null}
                      <button type="button" disabled={busy} className="min-h-11 rounded-xl border border-line px-3" onClick={() => edit(a)}>{a.active ? "Ret" : "Genåbn"}</button>
                      {a.active ? <button type="button" disabled={busy} className="min-h-11 px-2 text-red-300 underline" onClick={() => window.confirm(`Afslut aftalen med ${a.venueName || a.email}? Allerede betalt adgang løber perioden ud.`) && void run(() => endAgreement({ data: { targetUserId: a.userId } }), "Aftalen er afsluttet.")}>Afslut</button> : null}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted">{active.length} aktive aftaler.</p>
        </div>
      ) : <p className="mt-3 text-sm text-muted">Ingen aftaler endnu.</p>}
    </section>
  );
}
