import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Mail, Phone } from "lucide-react";
import { SocialIcon } from "@/components/social-icon";
import { socialLabel } from "@/lib/socials";
import { EMPTY_COMPANY, companyCityLine } from "@/lib/company";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { hasGateSessionMarker } from "@/lib/auth/gate-session-marker";
import { signOut } from "@/lib/auth/client";
import { getSiteSettings, getMe, type PublicSettings } from "@/lib/venues";
import { NewsBanner, NewsBell } from "@/components/whats-new";
import { canOpenBoard, canRunLiveBoard, hasPermission, type UserRole } from "@/lib/roles";
import { getNavPages } from "@/lib/cms/api";
import type { NavPage } from "@/lib/cms/schema";
import { LanguagePicker, useStartI18n } from "@/components/language-picker";
import { getBillingPublic } from "@/lib/billing";
import { getShopMode } from "@/lib/shop";
import { AdminGate, ReauthDialog } from "@/components/admin-lock";
import { ADMIN_PATHS, isAdminRoleName, type AdminLock } from "@/lib/admin-security-shared";

const emptySettings: PublicSettings = {
  socials: [],
  company: EMPTY_COMPANY,
  contactEmail: "",
  contactPhone: "",
};

/** Huskes mellem sideskift, så menuen ikke blinker, mens rolle og indstillinger hentes igen. */
const cache: { nav: NavPage[] | null; settings: PublicSettings | null; userId: string | null; role: UserRole | null; fullRole: UserRole | null; lock: AdminLock | null; status: string; billingOn: boolean | null; shopOn: boolean | null } = { nav: null, settings: null, userId: null, role: null, fullRole: null, lock: null, status: "approved", billingOn: null, shopOn: null };

type NavItem = { to?: string; href?: string; label: string; search?: Record<string, string> };

export function SiteShell({ children }: { children: ReactNode }) {
  const { user, isPending } = useCurrentUserState();
  const [settings, setSettings] = useState<PublicSettings>(cache.settings ?? emptySettings);
  const [signingOut, setSigningOut] = useState(false);
  const [role, setRole] = useState<UserRole | null>(cache.role);
  const [accountStatus, setAccountStatus] = useState(cache.status);
  const [fullRole, setFullRole] = useState<UserRole | null>(cache.fullRole);
  const [adminLock, setAdminLock] = useState<AdminLock | null>(cache.lock);
  const [open, setOpen] = useState(false);
  const gate = typeof document !== "undefined" && hasGateSessionMarker();
  const pathname = useRouterState({ select: (st) => st.location.pathname });
  const knownUser = user ?? (isPending && cache.userId ? { id: cache.userId } : null);

  const [navPages, setNavPages] = useState<NavPage[]>(cache.nav ?? []);
  useStartI18n();

  useEffect(() => {
    getNavPages()
      .then((x) => { cache.nav = x; setNavPages(x); })
      .catch(() => undefined);
  }, []);

  // Butik: vises kun i menuen, når den er åbnet for alle (administratorer ser den altid).
  const [shopOn, setShopOn] = useState<boolean>(cache.shopOn ?? false);
  useEffect(() => {
    if (cache.shopOn !== null) return;
    getShopMode()
      .then((m) => { cache.shopOn = m === "on"; setShopOn(m === "on"); })
      .catch(() => undefined);
  }, []);

  // Betaling: prissiden vises kun i menuen, når den er åbnet for alle (administratorer ser den altid).
  const [billingOn, setBillingOn] = useState<boolean>(cache.billingOn ?? false);
  useEffect(() => {
    if (cache.billingOn !== null) return;
    getBillingPublic()
      .then((x) => { cache.billingOn = x.mode === "on"; setBillingOn(x.mode === "on"); })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    getSiteSettings()
      .then((x) => { cache.settings = x; setSettings(x); })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (isPending) return;
    if (!user) {
      cache.userId = null; cache.role = null; cache.status = "approved"; cache.fullRole = null; cache.lock = null;
      setRole(null); setAccountStatus("approved"); setFullRole(null); setAdminLock(null);
      return;
    }
    if (cache.userId !== user.id) { cache.userId = user.id; cache.role = null; cache.fullRole = null; cache.lock = null; }
    getMe()
      .then((profile) => {
        cache.role = profile.role; cache.status = profile.accountStatus;
        cache.fullRole = profile.fullRole ?? profile.role; cache.lock = profile.adminLock ?? "none";
        setRole(profile.role); setAccountStatus(profile.accountStatus);
        setFullRole(cache.fullRole); setAdminLock(cache.lock);
      })
      .catch(() => setRole((r) => r ?? "gaest"));
  }, [user, isPending]);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const footerLinks: { label: string; node: ReactNode }[] = [
    { label: "Forside", node: <Link to="/">Forside</Link> },
    { label: "Sportsgrene og regler", node: <Link to="/sport">Sportsgrene og regler</Link> },
    { label: "Resultater", node: <Link to="/resultater">Resultater</Link> },
    { label: "Live", node: <Link to="/live">Live</Link> },
    { label: "Begivenheder", node: <Link to="/begivenheder">Begivenheder</Link> },
    { label: "Spillerkartotek", node: <Link to="/spillere" search={{ q: "" }}>Spillerkartotek</Link> },
    { label: "Nyt i BanditBoard", node: <Link to="/nyt">Nyt i BanditBoard</Link> },
    ...(billingOn ? [{ label: "Priser", node: <Link to="/priser" search={{ betaling: "" }}>Priser</Link> }] : []),
    { label: "App", node: <Link to="/app">App</Link> },
    ...navPages.map((p) => ({ label: p.title, node: <a href={`/side/${p.slug}`}>{p.title}</a> })),
    { label: "Kontakt", node: <Link to="/kontakt">Kontakt</Link> },
    { label: "Min support", node: <Link to="/support" search={{ sag: "", k: "" }}>Min support</Link> },
    ...(knownUser
      ? [{ label: "Min konto", node: <Link to="/konto">Min konto</Link> }]
      : [
          { label: "Log ind", node: <Link to="/login" search={{ next: "/konto" }}>Log ind</Link> },
          { label: "Opret bruger", node: <Link to="/opret">Opret bruger</Link> },
        ]),
  ];
  const tel = settings.contactPhone.replace(/[^\d+]/g, "");

  const approved = accountStatus === "approved";
  const isAdmin = Boolean(knownUser && isAdminRoleName(fullRole));
  const onAdminPath = ADMIN_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));
  const gateLock = onAdminPath && knownUser && (adminLock === "setup" || adminLock === "locked") ? adminLock : null;
  const checking = onAdminPath && knownUser && adminLock === null;
  const board = knownUser && role && canOpenBoard(role) && approved ? { href: "/board.html", label: canRunLiveBoard(role) ? "Scoreboard" : "Min tavle" } : null;
  const main: NavItem[] = [{ to: "/sport", label: "Sport" }, ...navPages.map((p) => ({ href: `/side/${p.slug}`, label: p.title })), { to: "/resultater", label: "Resultater" }, { to: "/live", label: "Live" }, { to: "/begivenheder", label: "Begivenheder" }, ...(billingOn || (role && hasPermission(role, "MANAGE_SETTINGS")) ? [{ to: "/priser", label: "Priser" }] : []), ...(shopOn || (role && hasPermission(role, "MANAGE_SETTINGS")) ? [{ to: "/butik", label: "Butik" }] : []), ...(knownUser ? [{ to: "/turnering", label: "Turnering" }] : []), { to: "/app", label: "App" }];
  const extra: NavItem[] = knownUser
    ? [
        { to: "/konto", label: "Min konto" },
        { to: "/spiller", label: "Min spillerprofil" },
        ...(billingOn || (role && hasPermission(role, "MANAGE_SETTINGS")) ? [{ to: "/abonnement", label: "Abonnement", search: { betaling: "", demo: "" } }] : []),
        ...(role && canRunLiveBoard(role) && approved ? [{ href: "/board.html#remote", label: "Remote" }] : []),
        // Alt administrativt er samlet ét sted (og låst bag totrinslogin).
        ...(isAdmin ? [{ to: "/administration", label: "Administration" }] : []),
      ]
    : [{ to: "/kontakt", label: "Kontakt" }, { to: "/login", label: "Log ind", search: { next: "/konto" } }];
  const linkCls = (active: boolean) => `inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold ${active ? "bg-surface-2 text-fg" : "text-muted hover:text-fg"}`;
  const isActive = (it: NavItem) => Boolean(it.to && (pathname === it.to || (it.to !== "/" && pathname.startsWith(it.to + "/"))));
  const Item = ({ it, cls }: { it: NavItem; cls: string }) =>
    it.href ? <a href={it.href} className={cls}>{it.label}</a> : <Link to={it.to!} search={it.search as never} className={cls}>{it.label}</Link>;
  const logout = !gate && knownUser ? (
    <button type="button" disabled={signingOut} onClick={() => { setSigningOut(true); void signOut("/").catch(() => setSigningOut(false)); }} className="inline-flex min-h-11 items-center rounded-xl px-3 text-left text-sm text-muted hover:text-fg disabled:opacity-60">
      {signingOut ? "Logger ud…" : "Log ud"}
    </button>
  ) : null;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur-md">
        <div className="mx-auto flex h-[4.5rem] max-w-6xl items-center gap-2 px-4">
          <Link to="/" className="mr-auto flex shrink-0 items-center" aria-label="BanditBoard Live, forside">
            <img src="/branding/logo-nav.png" alt="BanditBoard Live" className="h-12 w-auto object-contain sm:h-14" />
          </Link>
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Hovedmenu">
            {main.map((it) => <Item key={it.label} it={it} cls={linkCls(isActive(it))} />)}
          </nav>
          {board ? (
            <a href={board.href} className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-primary px-4 font-display text-lg font-bold text-primary-fg">{board.label}</a>
          ) : !knownUser && !isPending ? (
            <Link to="/opret" className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-primary px-4 font-display text-lg font-bold text-primary-fg">Opret bruger</Link>
          ) : null}
          <NewsBell />
          <span className="hidden sm:inline-flex"><LanguagePicker compact /></span>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="site-menu" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-semibold hover:border-primary">
            <span aria-hidden="true" className="grid gap-1">
              <span className={`block h-0.5 w-5 bg-current transition ${open ? "translate-y-1.5 rotate-45" : ""}`} />
              <span className={`block h-0.5 w-5 bg-current transition ${open ? "opacity-0" : ""}`} />
              <span className={`block h-0.5 w-5 bg-current transition ${open ? "-translate-y-1.5 -rotate-45" : ""}`} />
            </span>
            Menu
          </button>
        </div>
        {open ? (
          <>
            <button type="button" aria-label="Luk menu" className="fixed inset-x-0 bottom-0 top-[4.5rem] z-0 h-[calc(100vh-4.5rem)] cursor-default bg-black/50" onClick={() => setOpen(false)} />
            <div id="site-menu" className="relative z-10 border-t border-line bg-bg shadow-xl lg:absolute lg:right-[max(1rem,calc((100vw-72rem)/2+1rem))] lg:top-full lg:w-64 lg:rounded-b-card lg:border">
              <div className="mx-auto grid max-w-6xl gap-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-1 lg:px-2 lg:py-2">
                <div className="grid content-start gap-1 lg:hidden">
                  <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted">Sider</p>
                  {main.map((it) => <Item key={it.label} it={it} cls={`${linkCls(isActive(it))} w-full`} />)}
                </div>
                <div className="grid content-start gap-1">
                  <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted">{knownUser ? "Din konto" : "Konto"}</p>
                  {extra.map((it) => <Item key={it.label} it={it} cls={`${linkCls(isActive(it))} w-full`} />)}
                  {logout}
                </div>
                <div className="grid content-start gap-1 sm:hidden">
                  <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted">Sprog</p>
                  <LanguagePicker />
                </div>
              </div>
            </div>
          </>
        ) : null}
      </header>
      <NewsBanner />
      <main className="flex-1">
        {onAdminPath && isAdmin && !gateLock ? <AdminNav pathname={pathname} role={role} /> : null}
        {gateLock ? <AdminGate lock={gateLock} /> : checking ? <p className="mx-auto max-w-6xl px-4 py-16 text-muted">Tjekker adgang…</p> : children}
      </main>
      {isAdmin ? <ReauthDialog /> : null}
      <footer className="relative border-t border-line bg-surface-2">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent" />
        <div className="mx-auto max-w-6xl px-4">
          {/* Øverst: logo og tekst – og "Følg med" ud for */}
          <div className="flex flex-col items-center gap-6 py-10 text-center lg:flex-row lg:items-center lg:justify-between lg:text-left">
            <div className="flex flex-col items-center gap-4 sm:flex-row lg:items-center">
              <img src="/branding/logo-nav.png" alt="BanditBoard Live" className="h-14 w-auto object-contain" />
              <p className="max-w-sm text-sm text-muted">
                Live scoreboard til billard, dart og turneringer. Samme tavle på telefon, TV og storskærm.
              </p>
            </div>
            {settings.socials.length ? (
              <div className="flex flex-col items-center gap-3 lg:items-end">
                <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-muted">Følg med</h2>
                <ul className="flex max-w-xl flex-wrap justify-center gap-2 lg:justify-end">
                  {settings.socials.map((s, i) => (
                    <li key={`${s.platform}-${i}`}>
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm font-semibold text-fg transition hover:border-primary hover:text-primary"
                      >
                        <SocialIcon platform={s.platform} className="size-4 text-primary" />
                        {socialLabel(s)}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          {/* Midten: alle sider på én linje */}
          <nav aria-label="Sider" className="border-y border-line py-5">
            <ul className="flex flex-wrap justify-center gap-x-1 gap-y-1 text-sm">
              {footerLinks.map((l) => (
                <li key={l.label} className="[&>a]:inline-flex [&>a]:min-h-10 [&>a]:items-center [&>a]:rounded-full [&>a]:px-3 [&>a]:text-muted [&>a]:transition [&>a:hover]:bg-surface [&>a:hover]:text-fg">
                  {l.node}
                </li>
              ))}
            </ul>
          </nav>

          {/* Nederst: kontakt, sprog og © */}
          <div className="flex flex-col items-center gap-4 py-6 text-sm text-muted md:flex-row md:justify-between">
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
              {settings.contactEmail ? (
                <a href={`mailto:${settings.contactEmail}`} className="inline-flex min-h-10 items-center gap-2 hover:text-fg">
                  <Mail className="size-4 text-primary" aria-hidden="true" />{settings.contactEmail}
                </a>
              ) : null}
              {settings.contactPhone ? (
                <a href={tel ? `tel:${tel}` : undefined} className="inline-flex min-h-10 items-center gap-2 hover:text-fg">
                  <Phone className="size-4 text-primary" aria-hidden="true" />{settings.contactPhone}
                </a>
              ) : null}
            </div>
            <div className="w-48"><LanguagePicker /></div>
            <p className="text-xs">© {new Date().getFullYear()} {settings.company.name || "BanditBoard Live"}</p>
          </div>
          {(() => {
            const c = settings.company;
            const parts = [
              c.name,
              c.address,
              companyCityLine(c),
              c.country && c.country.toLowerCase() !== "danmark" ? c.country : "",
              c.cvr ? `CVR: ${c.cvr}` : "",
              c.ean ? `EAN: ${c.ean}` : "",
              c.hours,
              c.note,
            ].filter(Boolean);
            return parts.length ? (
              <p className="border-t border-line pb-6 pt-4 text-center text-xs uppercase tracking-[0.12em] text-muted">
                {parts.map((part, i) => (
                  <span key={i} className="inline-block whitespace-nowrap">{i ? <span aria-hidden="true" className="mx-2 text-primary/70">•</span> : null}{part}</span>
                ))}
              </p>
            ) : null;
          })()}
        </div>
      </footer>
    </div>
  );
}

/** Faneblade øverst på alle administrationssider. */
function AdminNav({ pathname, role }: { pathname: string; role: UserRole | null }) {
  const tabs = [
    { to: "/administration", label: "Oversigt", show: true },
    { to: "/admin", label: "Brugere og steder", show: Boolean(role && (hasPermission(role, "MANAGE_USERS") || hasPermission(role, "MANAGE_PUBS"))) },
    { to: "/betaling", label: "Betaling", show: Boolean(role && hasPermission(role, "MANAGE_SETTINGS")) },
    { to: "/administration/butik", label: "Butik", show: Boolean(role && hasPermission(role, "MANAGE_SETTINGS")) },
    { to: "/indhold", label: "Hjemmeside", show: Boolean(role && hasPermission(role, "MANAGE_CONTENT")) },
    { to: "/support-center", label: "Support", show: Boolean(role && hasPermission(role, "MANAGE_SUPPORT")) },
    { to: "/administration/bund", label: "Bund og sociale medier", show: Boolean(role && (hasPermission(role, "MANAGE_SETTINGS") || hasPermission(role, "MANAGE_SOCIAL"))) },
    { to: "/administration/log", label: "Log", show: Boolean(role && (hasPermission(role, "MANAGE_USERS") || hasPermission(role, "MANAGE_ROLES"))) },
  ].filter((t) => t.show);
  return (
    <nav aria-label="Administration" className="border-b border-line bg-surface/60">
      <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 py-2">
        {tabs.map((t) => {
          const active = pathname === t.to || (t.to === "/administration" && pathname === "/administration/");
          return (
            <Link key={t.to} to={t.to} aria-current={active ? "page" : undefined} className={`inline-flex min-h-11 shrink-0 items-center rounded-xl px-3 text-sm font-semibold ${active ? "bg-primary text-primary-fg" : "text-muted hover:text-fg"}`}>
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
