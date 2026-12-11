import type { FxRates } from "./fx-shared";
/** Butik – fælles for klient og server. */

export const STOCK = ["in_stock", "order", "clearance", "coming", "sold_out"] as const;
export type StockStatus = (typeof STOCK)[number];

export const STOCK_LABEL: Record<StockStatus, string> = {
  in_stock: "På lager",
  order: "Bestillingsvare",
  clearance: "Restlager",
  coming: "Kommer snart",
  sold_out: "Udsolgt",
};

export const STOCK_STYLE: Record<StockStatus, string> = {
  in_stock: "bg-emerald-400/15 text-emerald-300",
  order: "bg-sky-400/15 text-sky-300",
  clearance: "bg-amber-400/15 text-amber-300",
  coming: "bg-fuchsia-400/15 text-fuchsia-300",
  sold_out: "bg-surface-2 text-muted",
};

export const isStock = (v: unknown): v is StockStatus => typeof v === "string" && (STOCK as readonly string[]).includes(v);

/** "Kun 2 tilbage" vises, når der er så få eller færre på lager. */
export const LOW_STOCK = 3;

export type ShopProduct = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  category: string;
  priceOre: number | null;
  beforeOre: number | null;
  stockStatus: StockStatus;
  stockQty: number | null;
  delivery: string;
  specs: [string, string][];
  featured: boolean;
  published: boolean;
  sort: number;
  images: string[];
  imageIds: string[];
  updatedAt: string;
  /** Pakke: antal måneder Pro-abonnement, der følger med (null = ikke en pakke) */
  proMonths: number | null;
  /** Kan lånes og testes i så mange dage (null = kan ikke lånes) */
  loanDays: number | null;
};

export type ShopPublic = {
  mode: "on" | "off";
  /** Butikken er lukket, men brugeren er administrator og ser den alligevel. */
  previewOnly: boolean;
  visible: boolean;
  intro: string;
  products: ShopProduct[];
  /** Dagskurser til vejledende priser i andre valutaer (der betales altid i kroner) */
  fx: FxRates | null;
};

export type ShopInput = {
  id?: string;
  title: string;
  slug?: string;
  summary: string;
  body: string;
  category: string;
  priceKr: string;
  beforeKr: string;
  stockStatus: StockStatus;
  stockQty: string;
  delivery: string;
  specs: [string, string][];
  featured: boolean;
  published: boolean;
  sort: number;
  /** Billeder i rækkefølge: eksisterende id'er ("id:…") eller nye data-URL'er */
  images: string[];
  proMonths: string;
  loanDays: string;
};

/* ---------- forespørgsler ---------- */

export const REQUEST_KINDS = ["inquiry", "notify", "loan"] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];
export const REQUEST_KIND_LABEL: Record<RequestKind, string> = { inquiry: "Køb/spørg", notify: "Giv mig besked", loan: "Lån og test" };

export const REQUEST_STATUS: Record<RequestKind, { id: string; label: string }[]> = {
  inquiry: [{ id: "new", label: "Ny" }, { id: "done", label: "Afsluttet" }],
  notify: [{ id: "new", label: "Venter" }, { id: "notified", label: "Har fået besked" }],
  loan: [
    { id: "new", label: "Ny" },
    { id: "approved", label: "Godkendt" },
    { id: "out", label: "Udlånt" },
    { id: "returned", label: "Returneret" },
    { id: "declined", label: "Afvist" },
  ],
};
export const OPEN_STATUSES = ["new", "approved", "out"];

export type ShopRequestInput = {
  productId: string;
  kind: RequestKind;
  name: string;
  email: string;
  phone: string;
  venue: string;
  city: string;
  message: string;
  startDate: string;
  quantity: string;
  /** Honningkrukke mod spam – skal være tom */
  company: string;
};

export type ShopRequest = {
  id: string;
  productId: string | null;
  productTitle: string;
  kind: RequestKind;
  status: string;
  name: string;
  email: string;
  phone: string;
  venue: string;
  city: string;
  message: string;
  startDate: string;
  quantity: number | null;
  ticketCode: string;
  outAt: string | null;
  dueAt: string | null;
  createdAt: string;
};

/** Optælling pr. vare til lagerlisten. */
export type StockRow = { productId: string; inquiries: number; waiting: number; loansOpen: number; loansOut: number };

export const MAX_IMAGES = 8;
export const MAX_IMAGE_CHARS = 900_000;

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 60) || "vare";
}

/** Pris i kroner ("1.499,50" / "1499.5") → øre, eller null hvis tom. */
export function parseKr(v: string): number | null {
  const t = String(v ?? "").trim().replace(/\s|kr\.?/gi, "");
  if (!t) return null;
  // Dansk skrivemåde: "2.499" og "2.499,95" = tusindtalspunktum; "2499.5" = decimalpunktum.
  const norm = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t;
  const n = Number(norm);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
}

/** Specifikationer skrevet som linjer "Navn: værdi". */
export function parseSpecs(text: string): [string, string][] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.indexOf(":");
    return (i > 0 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] : [l, ""]) as [string, string];
  }).slice(0, 40);
}

export const specsText = (s: [string, string][]) => s.map(([k, v]) => (v ? `${k}: ${v}` : k)).join("\n");

/** Skabelon til en touchskærm/tablet – de punkter, vi selv stiller som krav. */
export const TABLET_TEMPLATE: [string, string][] = [
  ["Skærm", "21,5\" IPS, 1920 × 1080"],
  ["Touch", "Kapacitiv, 10 punkter"],
  ["Processor", "Rockchip RK3576"],
  ["RAM", "4 GB"],
  ["Lager", "32 GB"],
  ["System", "Android 14 med Chrome"],
  ["Netværk", "Wi-Fi 2,4 + 5 GHz, netværksstik"],
  ["Montering", "VESA 75/100 eller bordfod"],
  ["Strøm", "EU-stik, uden batteri"],
  ["Garanti", ""],
];
