import type { UserRole } from "@/lib/roles";

/** Roller, der kræver totrinslogin for at bruge deres administrationsrettigheder. */
export const ADMIN_ROLES = ["admin", "administrator_manager", "administrer_indstillinger", "udlejning"] as const satisfies readonly UserRole[];

/** Rollen, man har, mens administrationen er låst (scoreboardet virker stadig). */
export const ADMIN_LOCKED_ROLE: Partial<Record<UserRole, UserRole>> = {
  admin: "administrer_scoreboard",
  administrator_manager: "administrer_scoreboard",
  administrer_indstillinger: "bruger",
  udlejning: "bruger",
};

/** none = ikke admin · off = slået fra (nødstop) · setup = skal sætte totrinslogin op · locked = skal taste kode · open = låst op */
export type AdminLock = "none" | "off" | "setup" | "locked" | "open";

/** Fejltekster med dette præfiks får siden til at bede om koden igen. */
export const REAUTH_PREFIX = "ADMIN_REAUTH:";

export const ADMIN_PATHS = ["/administration", "/admin", "/betaling", "/indhold", "/support-center"];

export type AdminSecurity = {
  isAdmin: boolean;
  disabled: boolean;
  enabled: boolean;
  unlockedUntil: string | null;
  strongUntil: string | null;
  recoveryLeft: number;
  sessions: { current: boolean; since: string; lastCode: string; until: string; ip: string; device: string }[];
  events: { at: string; who: string; action: string; detail: string }[];
};

export const isAdminRoleName = (role: string | null | undefined) => (ADMIN_ROLES as readonly string[]).includes(role || "");
