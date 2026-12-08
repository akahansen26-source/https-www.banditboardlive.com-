/** Abonnementer – fælles for klient og server (ingen hemmeligheder her). */
import type { FxRates } from "./fx-shared";
import type { UserRole } from "@/lib/roles";

export const PLANS = ["basis", "pro"] as const;
export type Plan = (typeof PLANS)[number];
export const PAID_PLANS = ["pro"] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];

export const PERIODS = ["month", "quarter", "halfyear", "year"] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_MONTHS: Record<Period, number> = { month: 1, quarter: 3, halfyear: 6, year: 12 };
export const PERIOD_LABEL: Record<Period, string> = {
  month: "Månedlig",
  quarter: "Kvartalsvis",
  halfyear: "Halvårlig",
  year: "Årlig",
};
export const PERIOD_EVERY: Record<Period, string> = {
  month: "pr. måned",
  quarter: "pr. kvartal",
  halfyear: "pr. halvår",
  year: "pr. år",
};

export const PLAN_LABEL: Record<Plan, string> = { basis: "Basis", pro: "Pro" };

/** Forslag til indhold – kan rettes her. */
export const PLAN_FEATURES: Record<Plan, string[]> = {
  basis: [
    "Følg med live og se resultater",
    "Se begivenheder og tilmeld dig",
    "Sportsgrene og regler",
    "Intet eget scoreboard – det kræver Pro",
  ],
  pro: [
    "Jeres eget scoreboard – point, spillere, timer og remote",
    "Eget design, farver, tastatur og knapper på tavlen",
    "Opret turneringer og begivenheder",
    "Ranking, historik og eksport",
    "TV, storskærm og OBS-overlay",
    "Sponsorboard med egne logoer",
    "Import af spillere og hold",
  ],
};

/**
 * Rettigheder, som et aktivt abonnement giver. Rollen gemmes ikke – den lægges oven på
 * kontoens egen rolle, så længe abonnementet er aktivt, og falder væk af sig selv bagefter.
 */
export const PLAN_ROLE: Record<PaidPlan, UserRole> = { pro: "administrer_scoreboard" };
/** Kun disse roller løftes. Administratorer og særlige roller røres aldrig. */
export const UPGRADEABLE_ROLES: readonly UserRole[] = ["gaest", "bruger", "scoreboard_admin"];

/** Statusser, der giver adgang. past_due: Revolut prøver kortet igen i nogle dage. */
export const ACCESS_STATUSES = ["active", "trialing", "past_due"] as const;

export const STATUS_LABEL: Record<string, string> = {
  active: "Aktiv",
  trialing: "Prøveperiode",
  past_due: "Betaling mangler",
  canceled: "Opsagt",
  unpaid: "Ubetalt",
  incomplete: "Ikke gennemført",
  incomplete_expired: "Udløbet",
  paused: "Sat på pause",
};

export type BillingMode = "off" | "on";
/** Revolut: none = ikke sat op, sandbox = test, live = rigtige penge. */
export type ProviderKind = "none" | "sandbox" | "live";
/** card = abonnement med automatisk fornyelse; prepaid = betal for perioden (Apple Pay, Google Pay eller kort). */
export type PayMethod = "card" | "prepaid";

/** Rabatkode. duration: "once" = kun første betaling, "forever" = alle betalinger. */
export type Coupon = {
  code: string;
  percent: number;
  duration: "once" | "forever";
  maxUses: number | null;
  uses: number;
  validUntil: string;
  active: boolean;
  isPublic: boolean;
  note: string;
  createdAt: string;
};

export const COUPON_PERCENTS = [5, 10, 15, 20, 25, 50] as const;

/** Antal dage for en Testpilot-periode. */
export const TRIAL_DAYS = [7, 14, 30] as const;

export type PriceRow = { plan: PaidPlan; period: Period; amountOre: number; active: boolean };

export type BillingPublic = {
  /** Må den aktuelle bruger se betalingssiderne? */
  visible: boolean;
  mode: BillingMode;
  /** Kun administratorer: siderne er skjult for alle andre. */
  previewOnly: boolean;
  /** Brugeren administrerer betaling. */
  admin: boolean;
  /** Revolut er sat op (ellers testbetaling uden Revolut for administratorer). */
  provider: ProviderKind;
  vat: boolean;
  trialDays: number;
  prices: PriceRow[];
  /** Offentlig rabatkode, der vises på prissiden, mens den er aktiv. */
  publicCoupon: Pick<Coupon, "code" | "percent" | "duration" | "validUntil"> | null;
  /** Den indloggede kontos klub-/pubaftale (særpris), hvis der er en. */
  agreement: AgreementTerms | null;
  /** Dagskurser til vejledende visning i andre valutaer (null = vis kun kroner). Der trækkes altid i DKK. */
  fx: FxRates | null;
};

export type MySubscription = {
  plan: Plan;
  period: Period | null;
  status: string;
  statusLabel: string;
  source: "revolut" | "prepaid" | "demo" | "manual" | "trial" | "agreement" | "";
  livemode: boolean;
  amountOre: number;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  hasAccess: boolean;
  /** Kan opsiges (automatisk fornyelse eller testabonnement). */
  canCancel: boolean;
  /** Fornyes automatisk med kort. */
  autoRenew: boolean;
  /** En betaling er startet, men endnu ikke bekræftet af Revolut. */
  pendingPayment: boolean;
  /** Kontoens klub-/pubaftale (særpris), hvis der er en. */
  agreement: AgreementTerms | null;
};

/** Klub- og pubaftaler: særpris og periode til én bestemt konto (samme rettigheder som Pro). */
export const AGREEMENT_KINDS = ["klub", "pub"] as const;
export type AgreementKind = (typeof AGREEMENT_KINDS)[number];
export const AGREEMENT_LABEL: Record<AgreementKind, string> = { klub: "Klubaftale", pub: "Pubaftale" };
export type AgreementPayment = "online" | "invoice";
export const AGREEMENT_PAYMENT_LABEL: Record<AgreementPayment, string> = { online: "Betaler selv online (kort, Apple/Google Pay)", invoice: "Faktura / bankoverførsel" };
export type AgreementTerms = { kind: AgreementKind; amountOre: number; period: Period; payment: AgreementPayment; note: string };
export type AgreementRow = AgreementTerms & {
  userId: string;
  venueName: string;
  email: string;
  active: boolean;
  createdAt: string;
  /** Adgang til og med (fra abonnementet), eller "" hvis ingen aktiv adgang. */
  accessUntil: string;
  source: string;
};

export function isPeriod(value: unknown): value is Period {
  return (PERIODS as readonly unknown[]).includes(value);
}

export function kr(ore: number, decimals = false): string {
  return (ore / 100).toLocaleString("da-DK", {
    minimumFractionDigits: decimals ? 2 : 0,
    maximumFractionDigits: decimals ? 2 : 0,
  }) + " kr.";
}

/** Pris pr. måned og besparelse i forhold til månedlig betaling. */
export function perMonth(prices: PriceRow[], plan: PaidPlan, period: Period) {
  const row = prices.find((p) => p.plan === plan && p.period === period);
  const month = prices.find((p) => p.plan === plan && p.period === "month");
  if (!row) return null;
  const monthly = row.amountOre / PERIOD_MONTHS[period];
  const save = month && period !== "month" ? Math.round((1 - monthly / month.amountOre) * 100) : 0;
  return { monthly, save: save > 0 ? save : 0 };
}
