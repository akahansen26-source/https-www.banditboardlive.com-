import "@/lib/env-guard";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getRequest } from "@tanstack/react-start/server";
import { getSql } from "@/lib/db";
import { writeAudit } from "@/lib/audit.server";
import { normalizeRole, type UserRole } from "@/lib/roles";
import { ADMIN_LOCKED_ROLE, ADMIN_ROLES, REAUTH_PREFIX, type AdminLock, type AdminSecurity } from "@/lib/admin-security-shared";

/**
 * Administration bag totrinslogin.
 *
 * Roller med administrationsrettigheder (admin, manager, indstillinger, udlejning) virker kun
 * fuldt ud i en login-session, der er låst op med en 6-cifret kode fra en godkendelses-app.
 * Ellers behandles kontoen som "Administrer scoreboard" (eller "Bruger"), så scoreboardet
 * stadig virker – men ingen kan ændre brugere, betaling, indhold eller support.
 *
 * Kontrollen sker på serveren i readProfile, som alle rettighedstjek bygger på. Skjulte
 * menupunkter er kun pynt.
 *
 * Nødstop: sæt ADMIN_2FA=off i Vercel, hvis I nogensinde låser jer selv ude.
 */

const UNLOCK_HOURS = 12;
const STRONG_MINUTES = 15;
/** Kan kun gøres kortere (bruges i test), aldrig længere end 15 minutter. */
const strongMs = () => Math.min(STRONG_MINUTES * 60_000, Number(process.env.ADMIN_STRONG_SECONDS || 900) * 1000);
const MAX_FAILURES = 5;
const FAILURE_WINDOW_MIN = 15;
const ISSUER = "BanditBoard Live";

export function twoFactorDisabled(): boolean {
  return (process.env.ADMIN_2FA || "").toLowerCase() === "off";
}

export function isAdminRole(role: UserRole): boolean {
  return (ADMIN_ROLES as readonly string[]).includes(role);
}

/* ---------- Session-identitet ---------- */

const COOKIE = "__Host-grok-auth.session_token";

function rawSessionToken(request: Request): string {
  const auth = request.headers.get("authorization") || "";
  if (/^bearer\s+/i.test(auth)) return auth.replace(/^bearer\s+/i, "").trim();
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === COOKIE) return decodeURIComponent(rest.join("="));
  }
  return "";
}

function tokenHash(raw: string): string {
  // Cookie-værdien er "token.signatur"; bearer-tokenet er kun "token". Brug token-delen, så begge giver samme hash.
  const token = decodeURIComponent(raw).split(".")[0];
  return token ? createHash("sha256").update(`admin-unlock:${token}`).digest("hex") : "";
}

async function callerInfo(): Promise<{ userId: string; token: string } | null> {
  const { currentCaller } = await import("@/lib/auth/verify.server");
  const known = currentCaller();
  if (known) return known;
  const request = getRequest();
  if (!request) return null;
  // Ikke verificeret endnu i denne forespørgsel: slå sessionen op nu.
  const { getSessionUser } = await import("@/lib/auth/verify.server");
  await getSessionUser().catch(() => null);
  return currentCaller();
}

async function currentSessionHash(): Promise<string> {
  const caller = await callerInfo();
  if (caller?.token) return tokenHash(caller.token);
  const request = getRequest();
  return request ? tokenHash(rawSessionToken(request)) : "";
}

function requestMeta(): { ip: string; ua: string } {
  const r = getRequest();
  const h = r?.headers;
  const ip = (h?.get("x-vercel-forwarded-for") || h?.get("x-real-ip") || h?.get("x-forwarded-for") || "").split(",")[0].trim();
  return { ip: ip.slice(0, 64), ua: (h?.get("user-agent") || "").slice(0, 200) };
}

/* ---------- TOTP (RFC 6238) ---------- */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totpAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  const code = (mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, "0");
}

/** Returnerer det tidstrin, koden passer til (±1 trin = ±30 sek.), eller null. */
export function matchTotp(secret: string, code: string, now = Date.now()): number | null {
  const want = code.replace(/\D/g, "");
  if (want.length !== 6) return null;
  const step = Math.floor(now / 30_000);
  for (const d of [0, -1, 1]) {
    const got = totpAt(secret, step + d);
    if (timingSafeEqual(Buffer.from(got), Buffer.from(want))) return step + d;
  }
  return null;
}

/* ---------- Kryptering af hemmeligheden ---------- */

function key(): Buffer {
  const base = process.env.BETTER_AUTH_SECRET || "local-dev-only-admin-mfa";
  return createHash("sha256").update(`admin-mfa:${base}`).digest();
}

function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${body.toString("base64url")}`;
}

function unseal(sealed: string): string {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1") throw new Error("Ukendt format.");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
}

const hashCode = (code: string) => createHash("sha256").update(`recovery:${code.toUpperCase().replace(/[^A-Z0-9]/g, "")}`).digest("hex");

function newRecoveryCodes(): string[] {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 10 }, () => {
    const b = randomBytes(8);
    const s = Array.from(b, (x) => alphabet[x % alphabet.length]).join("");
    return `${s.slice(0, 4)}-${s.slice(4, 8)}`;
  });
}

/* ---------- Database ---------- */

type MfaRow = { secret: string; enabled: boolean; recovery: string[] | string; last_step: string | number };
type UnlockRow = { expires_at: string | Date; strong_at: string | Date };

async function readMfa(userId: string): Promise<MfaRow | null> {
  const sql = await getSql();
  const rows = await sql<MfaRow>`select secret, enabled, recovery, last_step from admin_mfa where user_id = ${userId}`;
  return rows[0] ?? null;
}

const recoveryList = (row: MfaRow): string[] => (Array.isArray(row.recovery) ? row.recovery : JSON.parse(String(row.recovery || "[]")));

async function readUnlock(userId: string, hash: string): Promise<UnlockRow | null> {
  if (!hash) return null;
  const sql = await getSql();
  const rows = await sql<UnlockRow>`
    select expires_at, strong_at from admin_unlocks
    where session_hash = ${hash} and user_id = ${userId} and expires_at > now()
  `;
  return rows[0] ?? null;
}

async function tooManyFailures(userId: string): Promise<boolean> {
  const sql = await getSql();
  const rows = await sql<{ n: string | number }>`
    select count(*) as n from admin_mfa_failures
    where user_id = ${userId} and created_at > now() - make_interval(mins => ${FAILURE_WINDOW_MIN})
  `;
  return Number(rows[0]?.n ?? 0) >= MAX_FAILURES;
}

async function recordFailure(userId: string) {
  const sql = await getSql();
  await sql`insert into admin_mfa_failures (user_id) values (${userId})`;
  await sql`delete from admin_mfa_failures where created_at < now() - interval '1 day'`;
}

async function audit(userId: string, action: string, detail = "") {
  const sql = await getSql();
  const rows = await sql<{ name: string; role: string }>`
    select coalesce(nullif(p.venue_name, ''), u.name, u.email) as name, coalesce(p.role, '') as role
    from "user" u left join profiles p on p.user_id = u.id where u.id = ${userId}
  `;
  const meta = requestMeta();
  await writeAudit({
    actorId: userId,
    actorName: rows[0]?.name ?? "",
    actorRole: rows[0]?.role ?? "",
    action,
    detail: [detail, meta.ip && `IP ${meta.ip}`, deviceLabel(meta.ua)].filter(Boolean).join(" · "),
  }).catch(() => undefined);
}

export function deviceLabel(ua: string): string {
  if (!ua) return "";
  const os = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Ukendt enhed";
  const br = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return br ? `${br} på ${os}` : os;
}

/* ---------- Låsen, som readProfile bruger ---------- */

/**
 * Beregner rollen for den, der er logget ind. Admin-roller uden en oplåst session
 * får midlertidigt en scoreboard-rolle. Andre brugeres profiler (fx i admin-lister) røres ikke.
 */
export async function applyAdminLock(userId: string, role: UserRole): Promise<{ role: UserRole; fullRole: UserRole; adminLock: AdminLock }> {
  if (!isAdminRole(role)) return { role, fullRole: role, adminLock: "none" };
  if (twoFactorDisabled()) return { role, fullRole: role, adminLock: "off" };
  const caller = await callerInfo();
  // En anden brugers profil (fx i en admin-liste) vises med sin rigtige rolle.
  if (caller && caller.userId !== userId) return { role, fullRole: role, adminLock: "none" };
  // Ingen forespørgsel (fx cron) eller ukendt afsender: lås – aldrig fuld adgang i tvivlstilfælde.
  const [mfa, unlock] = await Promise.all([readMfa(userId), caller ? readUnlock(userId, tokenHash(caller.token)) : Promise.resolve(null)]);
  if (mfa?.enabled && unlock) return { role, fullRole: role, adminLock: "open" };
  return { role: ADMIN_LOCKED_ROLE[role] ?? "bruger", fullRole: role, adminLock: mfa?.enabled ? "locked" : "setup" };
}

/**
 * Til de farligste handlinger (roller, konti, betalingsindstillinger, gratis adgang, rabatkoder):
 * koden skal være tastet inden for de sidste 15 minutter.
 */
export async function requireRecentAdminCode(userId: string): Promise<void> {
  if (twoFactorDisabled()) return;
  // Ikke-administratorer stoppes af de almindelige rettighedstjek.
  if (!isAdminRole(await fullRoleOf(userId))) return;
  const unlock = await readUnlock(userId, (await currentSessionHash()));
  const fresh = unlock && Date.now() - new Date(unlock.strong_at).getTime() < strongMs();
  if (!fresh) throw new Error(`${REAUTH_PREFIX} Bekræft med koden fra din godkendelses-app for at fortsætte.`);
}

/* ---------- Handlinger (kaldes fra server-funktioner) ---------- */

async function fullRoleOf(userId: string): Promise<UserRole> {
  const sql = await getSql();
  const rows = await sql<{ role: string }>`select role from profiles where user_id = ${userId}`;
  return normalizeRole(rows[0]?.role ?? "gaest");
}

async function requireAdminAccount(userId: string): Promise<UserRole> {
  const role = await fullRoleOf(userId);
  if (!isAdminRole(role)) throw new Error("Kun administratorer har totrinslogin her.");
  return role;
}

export async function securityStatus(userId: string): Promise<AdminSecurity> {
  const role = await fullRoleOf(userId);
  const hash = (await currentSessionHash());
  const sql = await getSql();
  const [mfa, unlock] = await Promise.all([readMfa(userId), readUnlock(userId, hash)]);
  const sessions = await sql<{ session_hash: string; created_at: string | Date; strong_at: string | Date; expires_at: string | Date; ip: string; user_agent: string }>`
    select session_hash, created_at, strong_at, expires_at, ip, user_agent from admin_unlocks
    where user_id = ${userId} and expires_at > now() order by strong_at desc limit 20
  `;
  type Ev = { at: string | Date; actor_name: string; action: string; detail: string };
  // En manager ser alle administratorers sikkerhedshændelser; andre kun deres egne.
  const events = isFullManager(role)
    ? await sql<Ev>`select at, actor_name, action, detail from audit_log where action like 'Sikkerhed:%' order by at desc limit 25`
    : await sql<Ev>`select at, actor_name, action, detail from audit_log where action like 'Sikkerhed:%' and actor_id = ${userId} order by at desc limit 25`;
  const iso = (d: string | Date) => new Date(d).toISOString();
  return {
    isAdmin: isAdminRole(role),
    disabled: twoFactorDisabled(),
    enabled: Boolean(mfa?.enabled),
    unlockedUntil: unlock ? iso(unlock.expires_at) : null,
    strongUntil: unlock ? new Date(new Date(unlock.strong_at).getTime() + strongMs()).toISOString() : null,
    recoveryLeft: mfa?.enabled ? recoveryList(mfa).length : 0,
    sessions: sessions.map((s) => ({ current: s.session_hash === hash, since: iso(s.created_at), lastCode: iso(s.strong_at), until: iso(s.expires_at), ip: s.ip, device: deviceLabel(s.user_agent) })),
    events: events.map((e) => ({ at: iso(e.at), who: e.actor_name, action: e.action.replace(/^Sikkerhed:\s*/, ""), detail: e.detail })),
  };
}

const isFullManager = (role: UserRole) => role === "administrator_manager";

/** Trin 1: lav en ny hemmelighed (ikke aktiv endnu) og returnér den til QR-koden. */
export async function beginSetup(userId: string): Promise<{ secret: string; uri: string }> {
  await requireAdminAccount(userId);
  const existing = await readMfa(userId);
  // Har man allerede totrinslogin, skal man have tastet en kode for nylig for at skifte telefon.
  if (existing?.enabled) await requireRecentAdminCode(userId);
  const secret = base32Encode(randomBytes(20));
  const sql = await getSql();
  const label = await sql<{ email: string }>`select email from "user" where id = ${userId}`;
  if (!existing?.enabled) {
    await sql`
      insert into admin_mfa (user_id, secret, enabled) values (${userId}, ${seal(secret)}, false)
      on conflict (user_id) do update set secret = excluded.secret, enabled = false, recovery = '[]'::jsonb, last_step = 0
    `;
  }
  // Skifter man telefon, virker den gamle kode, indtil den nye er bekræftet (hemmeligheden sendes tilbage ved bekræftelsen).
  const account = encodeURIComponent(label[0]?.email || "admin");
  const uri = `otpauth://totp/${encodeURIComponent(ISSUER)}:${account}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=6&period=30`;
  return { secret, uri };
}

/** Trin 2: bekræft med første kode → totrinslogin slås til, og sessionen låses op. */
export async function confirmSetup(userId: string, code: string, secretFromClient: string): Promise<{ recoveryCodes: string[] }> {
  await requireAdminAccount(userId);
  if (await tooManyFailures(userId)) throw new Error("For mange forkerte koder. Vent 15 minutter, og prøv igen.");
  const mfa = await readMfa(userId);
  if (!mfa) throw new Error("Start opsætningen forfra.");
  let secret: string;
  if (mfa.enabled) {
    // Telefonskift: kræver en kode tastet for nylig i denne session.
    await requireRecentAdminCode(userId);
    secret = secretFromClient.replace(/[^A-Z2-7]/gi, "").toUpperCase();
    if (secret.length < 32) throw new Error("Start opsætningen forfra.");
  } else {
    secret = unseal(mfa.secret);
  }
  const step = matchTotp(secret, code);
  if (step === null) {
    await recordFailure(userId);
    throw new Error("Koden passer ikke. Tjek at telefonens ur er rigtigt, og tast den nyeste kode.");
  }
  const codes = newRecoveryCodes();
  const sql = await getSql();
  await sql`
    update admin_mfa set secret = ${seal(secret)}, enabled = true, enabled_at = now(), last_step = ${step},
      recovery = ${JSON.stringify(codes.map(hashCode))}::jsonb
    where user_id = ${userId}
  `;
  await openSession(userId);
  await audit(userId, mfa.enabled ? "Sikkerhed: Ny telefon til totrinslogin" : "Sikkerhed: Totrinslogin slået til");
  return { recoveryCodes: codes };
}

async function openSession(userId: string) {
  const hash = (await currentSessionHash());
  if (!hash) throw new Error("Log ind igen, og prøv en gang til.");
  const meta = requestMeta();
  const sql = await getSql();
  await sql`
    insert into admin_unlocks (session_hash, user_id, strong_at, expires_at, ip, user_agent)
    values (${hash}, ${userId}, now(), now() + make_interval(hours => ${UNLOCK_HOURS}), ${meta.ip}, ${meta.ua})
    on conflict (session_hash) do update set
      user_id = excluded.user_id, strong_at = now(),
      expires_at = greatest(admin_unlocks.expires_at, now() + make_interval(hours => ${UNLOCK_HOURS})),
      ip = excluded.ip, user_agent = excluded.user_agent
  `;
  await sql`delete from admin_unlocks where expires_at < now() - interval '1 day'`;
}

/** Lås administrationen op med en kode fra appen eller en reservekode. */
export async function unlock(userId: string, code: string): Promise<{ usedRecovery: boolean; recoveryLeft: number }> {
  await requireAdminAccount(userId);
  if (await tooManyFailures(userId)) throw new Error("For mange forkerte koder. Vent 15 minutter, og prøv igen.");
  const mfa = await readMfa(userId);
  if (!mfa?.enabled) throw new Error("Totrinslogin er ikke sat op endnu.");
  const sql = await getSql();
  const clean = code.trim();
  if (/^\d{6}$/.test(clean.replace(/\s/g, ""))) {
    const step = matchTotp(unseal(mfa.secret), clean);
    // Samme kode må ikke bruges to gange (fx hvis nogen har set den over skulderen).
    if (step === null || step <= Number(mfa.last_step)) {
      await recordFailure(userId);
      throw new Error(step === null ? "Koden passer ikke. Tast den nyeste kode fra appen." : "Den kode er allerede brugt. Vent på den næste.");
    }
    await sql`update admin_mfa set last_step = ${step} where user_id = ${userId}`;
    await openSession(userId);
    await audit(userId, "Sikkerhed: Administration låst op");
    return { usedRecovery: false, recoveryLeft: recoveryList(mfa).length };
  }
  const list = recoveryList(mfa);
  const h = hashCode(clean);
  if (!list.includes(h)) {
    await recordFailure(userId);
    throw new Error("Koden passer ikke.");
  }
  const rest = list.filter((x) => x !== h);
  await sql`update admin_mfa set recovery = ${JSON.stringify(rest)}::jsonb where user_id = ${userId}`;
  await openSession(userId);
  await audit(userId, "Sikkerhed: Låst op med reservekode", `${rest.length} reservekoder tilbage`);
  return { usedRecovery: true, recoveryLeft: rest.length };
}

export async function lock(userId: string, everywhere: boolean): Promise<void> {
  const sql = await getSql();
  if (everywhere) {
    // Behold denne enhed; alle andre mister admin-adgangen med det samme og bliver logget ud.
    await sql`delete from admin_unlocks where user_id = ${userId} and session_hash <> ${(await currentSessionHash())}`;
    const request = getRequest();
    if (request) {
      const { auth } = await import("@/lib/auth/server");
      const headers = new Headers(request.headers);
      const caller = await callerInfo();
      // Logget ind med bearer-token (fx Google i pop-up)? Så send det med, så Better Auth kender sessionen.
      if (caller?.token && !rawSessionToken(request)) headers.set("authorization", `Bearer ${caller.token}`);
      await auth.api.revokeOtherSessions({ headers });
    }
    await audit(userId, "Sikkerhed: Alle andre enheder logget ud");
  } else {
    await sql`delete from admin_unlocks where session_hash = ${(await currentSessionHash())}`;
    await audit(userId, "Sikkerhed: Administration låst");
  }
}

export async function newRecovery(userId: string): Promise<{ recoveryCodes: string[] }> {
  await requireAdminAccount(userId);
  await requireRecentAdminCode(userId);
  const codes = newRecoveryCodes();
  const sql = await getSql();
  await sql`update admin_mfa set recovery = ${JSON.stringify(codes.map(hashCode))}::jsonb where user_id = ${userId} and enabled = true`;
  await audit(userId, "Sikkerhed: Nye reservekoder lavet");
  return { recoveryCodes: codes };
}

/** En manager kan nulstille en anden administrators totrinslogin (fx mistet telefon). */
export async function resetFor(managerId: string, targetUserId: string): Promise<void> {
  const role = await fullRoleOf(managerId);
  if (!isFullManager(role)) throw new Error("Kun en administrator-manager kan nulstille andres totrinslogin.");
  if (managerId === targetUserId) throw new Error("Brug “Skift telefon” til din egen konto.");
  await requireRecentAdminCode(managerId);
  const sql = await getSql();
  await sql`delete from admin_mfa where user_id = ${targetUserId}`;
  await sql`delete from admin_unlocks where user_id = ${targetUserId}`;
  const t = await sql<{ email: string }>`select email from "user" where id = ${targetUserId}`;
  await audit(managerId, "Sikkerhed: Totrinslogin nulstillet for en anden", t[0]?.email ?? targetUserId);
}

export async function adminsWithStatus(managerId: string) {
  const role = await fullRoleOf(managerId);
  if (!isFullManager(role)) return [];
  if (!twoFactorDisabled() && !(await readUnlock(managerId, (await currentSessionHash())))) return [];
  const sql = await getSql();
  const rows = await sql<{ user_id: string; email: string; name: string; role: string; enabled: boolean | null }>`
    select p.user_id, u.email, coalesce(nullif(p.venue_name, ''), u.name) as name, p.role, m.enabled
    from profiles p join "user" u on u.id = p.user_id left join admin_mfa m on m.user_id = p.user_id
    where p.role in ('admin', 'administrator_manager', 'administrer_indstillinger', 'udlejning')
    order by u.email
  `;
  return rows.map((r) => ({ userId: r.user_id, email: r.email, name: r.name, role: r.role, enabled: Boolean(r.enabled), me: r.user_id === managerId }));
}

/** Tal til forsiden af Administration – kun det, rollen må se. */
export async function overview(userId: string) {
  const { readProfile } = await import("@/lib/board-store.server");
  const { hasPermission } = await import("@/lib/roles");
  const me = await readProfile(userId);
  if (!me || me.adminLock === "setup" || me.adminLock === "locked" || !isAdminRole(me.fullRole ?? me.role)) throw new Error("Administrationen er låst.");
  const sql = await getSql();
  const can = (p: Parameters<typeof hasPermission>[1]) => hasPermission(me.role, p);
  const one = async (q: Promise<{ n: string | number }[]>) => Number((await q.catch(() => [{ n: 0 }]))[0]?.n ?? 0);
  return {
    pendingAccounts: can("MANAGE_USERS") ? await one(sql`select count(*) as n from profiles where account_status = 'pending'`) : null,
    accounts: can("MANAGE_USERS") ? await one(sql`select count(*) as n from profiles`) : null,
    openSupport: can("MANAGE_SUPPORT") ? await one(sql`select count(*) as n from support_tickets where status in ('new', 'open')`) : null,
    pro: can("MANAGE_SETTINGS") ? await one(sql`select count(*) as n from subscriptions where status in ('active', 'trialing', 'past_due') and (current_period_end is null or current_period_end > now())`) : null,
    pages: can("MANAGE_CONTENT") ? await one(sql`select count(*) as n from cms_pages where status = 'published'`) : null,
  };
}
