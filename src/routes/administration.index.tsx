import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CreditCard, FileText, LifeBuoy, ListChecks, Lock, LogOut, RefreshCw, Share2, ShieldCheck, ShoppingBag, Smartphone, Users } from "lucide-react";
import { SiteShell } from "@/components/site-shell";
import { RecoveryCodes, SetupFlow } from "@/components/admin-lock";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getMe } from "@/lib/venues";
import { hasPermission, ROLE_LABEL, normalizeRole, type UserRole } from "@/lib/roles";
import { getAdminOverview, getAdminSecurity, listAdminTwoFactor, lockAdmin, newRecoveryCodes, resetAdminTwoFactor } from "@/lib/admin-security";
import type { AdminSecurity } from "@/lib/admin-security-shared";

export const Route = createFileRoute("/administration/")({
  head: () => ({ meta: [{ title: "Administration · BanditBoard Live" }, { name: "robots", content: "noindex" }] }),
  component: AdministrationPage,
});

const when = (iso: string) => new Date(iso).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const btnGhost = "inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold hover:border-primary disabled:opacity-60";

function AdministrationPage() {
  const { user, isPending } = useCurrentUserState();
  const [role, setRole] = useState<UserRole | null>(null);
  const [lock, setLock] = useState<string>("");
  useEffect(() => {
    if (!user) return;
    getMe().then((p) => { setRole(p.role); setLock(p.adminLock ?? "none"); }).catch(() => setRole("gaest"));
  }, [user]);

  if (isPending) return <SiteShell><p className="mx-auto max-w-6xl px-4 py-16 text-muted">Indlæser…</p></SiteShell>;
  if (!user) return <RedirectToSignIn />;
  return (
    <SiteShell>
      {role === null ? <p className="mx-auto max-w-6xl px-4 py-16 text-muted">Indlæser…</p> : lock === "none" ? (
        <div className="mx-auto max-w-3xl px-4 py-16"><h1 className="font-display text-4xl">Ingen adgang</h1><p className="mt-2 text-muted">Administration er kun for administratorer.</p></div>
      ) : (
        <Overview role={role} lock={lock} />
      )}
    </SiteShell>
  );
}

function Overview({ role, lock }: { role: UserRole; lock: string }) {
  const [stats, setStats] = useState<Awaited<ReturnType<typeof getAdminOverview>> | null>(null);
  useEffect(() => { getAdminOverview().then(setStats).catch(() => undefined); }, []);
  const can = (p: Parameters<typeof hasPermission>[1]) => hasPermission(role, p);
  const tiles: { to: string; title: string; text: string; icon: ReactNode; stat?: string | null; show: boolean }[] = [
    { to: "/admin", title: "Brugere og steder", text: "Godkend nye konti, giv roller, opret pubber og klubber.", icon: <Users className="size-6" />, show: can("MANAGE_USERS") || can("MANAGE_PUBS"),
      stat: stats?.pendingAccounts ? `${stats.pendingAccounts} venter på godkendelse` : stats?.accounts != null ? `${stats.accounts} konti` : null },
    { to: "/betaling", title: "Betaling", text: "Priser, Revolut, Testpilot, gratis Pro og rabatkoder.", icon: <CreditCard className="size-6" />, show: can("MANAGE_SETTINGS"),
      stat: stats?.pro != null ? `${stats.pro} med Pro` : null },
    { to: "/administration/butik", title: "Butik", text: "Varer med billeder, pris og lager. Lukket, indtil du åbner den.", icon: <ShoppingBag className="size-6" />, show: can("MANAGE_SETTINGS") },
    { to: "/indhold", title: "Hjemmeside", text: "Forsiden, de faste sider, egne sider, billeder og video.", icon: <FileText className="size-6" />, show: can("MANAGE_CONTENT"),
      stat: stats?.pages != null ? `${stats.pages} udgivne sider` : null },
    { to: "/support-center", title: "Support", text: "Besvar henvendelser fra pubber, klubber og spillere.", icon: <LifeBuoy className="size-6" />, show: can("MANAGE_SUPPORT"),
      stat: stats?.openSupport != null ? (stats.openSupport ? `${stats.openSupport} åbne sager` : "Ingen åbne sager") : null },
    { to: "/administration/bund", title: "Bund og sociale medier", text: "Facebook-grupper, Discord, Twitch, TikTok, telefon, mail og firmaoplysninger.", icon: <Share2 className="size-6" />, show: can("MANAGE_SETTINGS") || can("MANAGE_SOCIAL") },
    { to: "/administration/log", title: "Log", text: "Alt, hvad der er sket – søg, filtrér og hent som regneark.", icon: <ListChecks className="size-6" />, show: can("MANAGE_USERS") || can("MANAGE_ROLES") },
  ];
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10">
      <header>
        <p className="font-display text-lg tracking-widest text-primary">ADMINISTRATION</p>
        <h1 className="mt-1 font-display text-5xl">Oversigt</h1>
        <p className="mt-2 text-muted">Du er logget ind som <b className="text-fg">{ROLE_LABEL[normalizeRole(role)]}</b>.</p>
      </header>
      <div className="grid gap-4 sm:grid-cols-2">
        {tiles.filter((t) => t.show).map((t) => (
          <Link key={t.to} to={t.to} className="group grid gap-2 rounded-card border border-line bg-surface p-6 transition hover:border-primary">
            <span className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-primary/15 text-primary" aria-hidden="true">{t.icon}</span>
              <span className="font-display text-3xl group-hover:text-primary">{t.title}</span>
            </span>
            <span className="text-muted">{t.text}</span>
            {t.stat ? <span className="text-sm font-semibold text-primary">{t.stat}</span> : null}
          </Link>
        ))}
      </div>
      <SecuritySection role={role} disabled={lock === "off"} />
    </div>
  );
}

function SecuritySection({ role, disabled }: { role: UserRole; disabled: boolean }) {
  const [sec, setSec] = useState<AdminSecurity | null>(null);
  const [admins, setAdmins] = useState<Awaited<ReturnType<typeof listAdminTwoFactor>>>([]);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    setSec(await getAdminSecurity());
    setAdmins(await listAdminTwoFactor().catch(() => []));
  }, []);
  useEffect(() => { load().catch((e: Error) => setErr(e.message)); }, [load]);

  const run = async (work: () => Promise<void>, ok: string) => {
    setBusy(true); setErr(""); setMsg("");
    try { await work(); setMsg(ok); await load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  if (!sec) return null;
  return (
    <section className="grid gap-5 rounded-card border border-line bg-surface p-6" aria-labelledby="sik">
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid size-11 place-items-center rounded-xl bg-emerald-400/15 text-emerald-300" aria-hidden="true"><ShieldCheck className="size-6" /></span>
        <div className="mr-auto">
          <h2 id="sik" className="font-display text-3xl">Sikkerhed</h2>
          <p className="text-sm text-muted">
            {disabled ? "Totrinslogin er slået fra med nødstop (ADMIN_2FA=off i Vercel). Fjern det igen hurtigst muligt." :
              sec.enabled ? <>Totrinslogin er slået til. Denne enhed er låst op til <b className="text-fg">{sec.unlockedUntil ? when(sec.unlockedUntil) : "—"}</b>. {sec.recoveryLeft} reservekoder tilbage.</> : "Totrinslogin er ikke sat op."}
          </p>
        </div>
      </div>
      <div aria-live="polite" className="min-h-5 text-sm">{err ? <p className="text-red-400">{err}</p> : msg ? <p className="text-emerald-300">{msg}</p> : null}</div>

      {codes ? <RecoveryCodes codes={codes} saved={saved} setSaved={setSaved} onDone={() => { setCodes(null); setSaved(false); }} /> : null}
      {changing ? <SetupFlow changing onDone={() => { setChanging(false); void load(); setMsg("Den nye telefon er klar."); }} /> : null}

      {!disabled && sec.enabled && !codes && !changing ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnGhost} disabled={busy} onClick={() => void run(async () => { await lockAdmin({ data: { everywhere: false } }); window.location.href = "/"; }, "Låst.")}><Lock className="size-4" />Lås administrationen nu</button>
          <button type="button" className={btnGhost} disabled={busy} onClick={() => window.confirm("Log alle dine andre enheder ud (telefoner, tablets, andre computere)? Denne enhed forbliver logget ind.") && void run(async () => { await lockAdmin({ data: { everywhere: true } }); }, "Alle andre enheder har mistet admin-adgangen og bliver logget helt ud inden for 5 minutter.")}><LogOut className="size-4" />Log alle andre enheder ud</button>
          <button type="button" className={btnGhost} disabled={busy} onClick={() => window.confirm("Lav nye reservekoder? De gamle holder op med at virke.") && void run(async () => { setCodes((await newRecoveryCodes()).recoveryCodes); }, "")}><RefreshCw className="size-4" />Nye reservekoder</button>
          <button type="button" className={btnGhost} disabled={busy} onClick={() => setChanging(true)}><Smartphone className="size-4" />Skift telefon</button>
        </div>
      ) : null}

      {sec.sessions.length ? (
        <div>
          <h3 className="mb-2 font-semibold">Enheder, der er låst op lige nu</h3>
          <ul className="grid gap-1 text-sm">
            {sec.sessions.map((s, i) => (
              <li key={i} className="flex flex-wrap gap-x-3 border-t border-line py-2">
                <b>{s.device || "Ukendt enhed"}</b>
                {s.current ? <span className="rounded-full bg-primary/15 px-2 text-xs font-semibold text-primary">denne enhed</span> : null}
                <span className="text-muted">{s.ip}</span>
                <span className="text-muted">kode tastet {when(s.lastCode)} · udløber {when(s.until)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {admins.length ? (
        <div>
          <h3 className="mb-2 font-semibold">Administratorer og totrinslogin</h3>
          <ul className="grid gap-1 text-sm">
            {admins.map((a) => (
              <li key={a.userId} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-2">
                <b className="mr-auto">{a.name || a.email} <span className="font-normal text-muted">{a.email} · {ROLE_LABEL[normalizeRole(a.role)]}</span></b>
                <span className={a.enabled ? "text-emerald-300" : "text-amber-300"}>{a.enabled ? "Slået til" : "Ikke sat op"}</span>
                {a.enabled && !a.me ? (
                  <button type="button" className="min-h-11 px-2 text-sm text-red-300 underline" disabled={busy}
                    onClick={() => window.confirm(`Nulstil totrinslogin for ${a.email}? Brug det kun, hvis personen har mistet sin telefon. Personen skal sætte det op igen ved næste login.`) && void run(async () => { await resetAdminTwoFactor({ data: { userId: a.userId } }); }, `Totrinslogin er nulstillet for ${a.email}.`)}>
                    Nulstil
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {sec.events.length ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">Sikkerhedslog ({sec.events.length})</summary>
          <ul className="grid gap-1 text-sm">
            {sec.events.map((e, i) => (
              <li key={i} className="flex flex-wrap gap-x-3 border-t border-line py-1.5"><span className="text-muted">{when(e.at)}</span><b>{e.action}</b><span>{e.who}</span><span className="text-muted">{e.detail}</span></li>
            ))}
          </ul>
        </details>
      ) : null}
      {role === "administrator_manager" ? <p className="text-xs text-muted">Mister en administrator sin telefon og sine reservekoder, kan du nulstille totrinslogin her. Er du selv låst ude, kan totrinslogin slås midlertidigt fra ved at sætte <code>ADMIN_2FA=off</code> i Vercel.</p> : null}
    </section>
  );
}
