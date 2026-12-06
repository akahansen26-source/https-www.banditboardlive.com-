/**
 * CMS-indhold: typer og validering. Ren TypeScript uden server-afhængigheder,
 * så både editor, visning og server bruger præcis de samme regler.
 *
 * Sikkerhed: Indhold gemmes og vises KUN som tekst (React escaper det). Der er
 * ingen rå HTML. Links tillades kun som interne stier, https/http eller mailto.
 */

export const BLOCK_TYPES = [
  "hero", "stats", "text", "mediatext", "image", "video", "slideshow", "quote", "notice", "buttons",
  "features", "steps", "sports", "rules", "venues", "events", "cta", "faq", "pagetop", "pagecontent",
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export const BLOCK_LABEL: Record<BlockType, string> = {
  hero: "Topbanner",
  stats: "Live-tal (automatisk)",
  venues: "Steder med BanditBoard (logoer)",
  text: "Tekstafsnit",
  image: "Billede",
  slideshow: "Diashow (billeder og video)",
  mediatext: "Tekst + billede/video",
  video: "Video",
  quote: "Citat / anmeldelse",
  notice: "Infoboks",
  buttons: "Knaprække",
  events: "Kommende begivenheder",
  pagetop: "Sidens top (overskrift og indledning)",
  pagecontent: "Sidens faste indhold",
  features: "Punkter / kort",
  steps: "Trin (1-2-3)",
  sports: "Sportsgrene (automatisk liste)",
  rules: "Regler / mærkater",
  cta: "Opfordring med knapper",
  faq: "Spørgsmål og svar",
};

export type HeroBlock = { id: string; type: "hero"; eyebrow: string; heading: string; text: string; imageId: string; ctaLabel: string; ctaHref: string; accountButtons: boolean };
export type TextBlock = { id: string; type: "text"; heading: string; body: string };
export type ImageBlock = { id: string; type: "image"; imageId: string; alt: string; caption: string };
export type FeaturesBlock = { id: string; type: "features"; eyebrow: string; heading: string; text: string; items: { title: string; text: string }[] };
export type StepsBlock = { id: string; type: "steps"; eyebrow: string; heading: string; text: string; items: { title: string; text: string }[] };
export type SportsBlock = { id: string; type: "sports"; eyebrow: string; heading: string; text: string };
export type RulesBlock = { id: string; type: "rules"; eyebrow: string; heading: string; text: string; items: { tag: string; text: string }[] };
export type CtaBlock = {
  id: string; type: "cta"; heading: string; text: string; label: string; href: string;
  label2: string; href2: string; label3: string; href3: string;
  /** Vis "Ring …" med telefonnummeret fra sidefoden. */
  phoneButton: boolean;
};
export type SlideItem = { kind: "image" | "video"; imageId: string; videoUrl: string; caption: string };
export type SlideshowBlock = {
  id: string; type: "slideshow"; eyebrow: string; heading: string; text: string;
  /** Slukket indtil der er materiale – så vises sektionen ikke. */
  visible: boolean;
  /** Sekunder pr. billede ved automatisk skift. */
  seconds: number;
  items: SlideItem[];
};
export type MediaTextBlock = {
  id: string; type: "mediatext"; eyebrow: string; heading: string; body: string;
  imageId: string; videoUrl: string; alt: string; side: "left" | "right"; ctaLabel: string; ctaHref: string;
};
export type EventsBlock = { id: string; type: "events"; eyebrow: string; heading: string; count: number };
export type VideoBlock = { id: string; type: "video"; heading: string; text: string; videoUrl: string; caption: string };
export type QuoteBlock = { id: string; type: "quote"; text: string; name: string; role: string; imageId: string };
export type NoticeTone = "info" | "success" | "warning" | "accent";
export type NoticeBlock = { id: string; type: "notice"; tone: NoticeTone; heading: string; body: string };
export type ButtonItem = { label: string; href: string; style: "primary" | "ghost" };
export type ButtonsBlock = { id: string; type: "buttons"; align: "left" | "center"; items: ButtonItem[] };
/** Kun på faste sider: erstatter sidens egen overskrift/indledning. Tomme felter = standardteksten. */
export type PageTopBlock = { id: string; type: "pagetop"; eyebrow: string; heading: string; text: string; imageId: string; videoUrl: string };
/** Kun på faste sider: markerer hvor sidens eget indhold (resultater, formular …) står. */
export type PageContentBlock = { id: string; type: "pagecontent" };
export type StatsBlock = { id: string; type: "stats"; eyebrow: string; heading: string };
export type VenueItem = { name: string; imageId: string; href: string };
export type VenuesBlock = { id: string; type: "venues"; eyebrow: string; heading: string; text: string; items: VenueItem[] };
export type FaqBlock = { id: string; type: "faq"; eyebrow: string; heading: string; items: { q: string; a: string }[] };
export type Block = EventsBlock | HeroBlock | StatsBlock | TextBlock | ImageBlock | SlideshowBlock | MediaTextBlock | VideoBlock | QuoteBlock | NoticeBlock | ButtonsBlock | PageTopBlock | PageContentBlock | FeaturesBlock | StepsBlock | SportsBlock | RulesBlock | VenuesBlock | CtaBlock | FaqBlock;

export type PageStatus = "draft" | "published";

export type PageInput = {
  id?: string;
  slug: string;
  title: string;
  description: string;
  status: PageStatus;
  showInNav: boolean;
  navOrder: number;
  blocks: Block[];
};

export type CmsPage = PageInput & { id: string; updatedAt: string; updatedBy: string };
export type NavPage = { slug: string; title: string };
export type MediaInfo = { id: string; name: string; mime: string; size: number; alt: string; createdAt: string; url: string };

/** Forsiden kan suppleres med sektioner fra siden med denne adresse. */
export const HOME_SLUG = "forside";

/** Appens faste sider, hvis top og ekstra sektioner kan redigeres. Gemmes som siden "fast-<key>". */
export const FIXED_PAGES = [
  { key: "sport", label: "Sportsgrene og regler", path: "/sport", eyebrow: "SPORTSGRENE OG REGLER", heading: "Kontrolpanel", text: "Vælg sportsgren, tilpas reglerne, test dem og start en kamp eller turnering. Hver sport har sit eget regelsæt og sin egen beregning." },
  { key: "resultater", label: "Resultater", path: "/resultater", eyebrow: "OFFENTLIGE RESULTATER", heading: "Resultater", text: "" },
  { key: "live", label: "Live", path: "/live", eyebrow: "OFFENTLIG", heading: "Live", text: "Her kan alle se, hvem der spiller. Navn, foto, klub og score opdateres af sig selv." },
  { key: "priser", label: "Priser", path: "/priser", eyebrow: "PRISER", heading: "Vælg abonnement", text: "Ét abonnement pr. pub eller klub. Betal månedligt, kvartalsvis, halvårligt eller årligt – jo længere periode, jo billigere pr. måned. Rettighederne låses op, så snart betalingen er gået igennem." },
  { key: "app", label: "App", path: "/app", eyebrow: "APP", heading: "BanditBoard Live på telefonen", text: "Appen er BanditBoard Live, lagt på hjemmeskærmen. Den bruger den samme konto og den samme tavle som hjemmesiden. Google Play og App Store kommer senere. Indtil da henter du appen her." },
  { key: "kontakt", label: "Kontakt", path: "/kontakt", eyebrow: "SUPPORT", heading: "Kontakt BanditBoard Live", text: "Har du spørgsmål, problemer eller forslag? Send os en besked, så vender vi tilbage hurtigst muligt." },
] as const;
export type FixedPageKey = (typeof FIXED_PAGES)[number]["key"];
export const fixedSlug = (key: FixedPageKey) => `fast-${key}`;
export const fixedPageFor = (slug: string) => FIXED_PAGES.find((p) => fixedSlug(p.key) === slug) ?? null;
export const isFixedSlug = (slug: string) => slug.startsWith("fast-");
/** Sektionstyper, som kun hører til de faste sider. */
export const FIXED_ONLY: BlockType[] = ["pagetop", "pagecontent"];
export function defaultFixedBlocks(): Block[] {
  return [
    { id: "fixedtop01", type: "pagetop", eyebrow: "", heading: "", text: "", imageId: "", videoUrl: "" },
    { id: "fixedmain01", type: "pagecontent" },
  ];
}

/** Adresser, der allerede bruges af appen, kan ikke vælges til egne sider. */
export const RESERVED_SLUGS = new Set([
  "admin", "api", "app", "kamp", "kontakt", "konto", "live", "login", "opret", "resultater", "sport",
  "support", "support-center", "tavle", "turnering", "turneringer", "indhold", "side", "board", "medier", "branding",
]);

export const MAX_BLOCKS = 40;
export const MAX_MEDIA_BYTES = 2 * 1024 * 1024;
export const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

export class CmsError extends Error {}

const ID = /^[A-Za-z0-9_-]{6,40}$/;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;

export function clip(value: unknown, max: number): string {
  // eslint-disable-next-line no-control-regex -- bevidst: fjern usynlige kontroltegn
  return String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
}

/** Lav en pæn adresse: "Om os & regler" -> "om-os-regler". */
export function slugify(value: string): string {
  return clip(value, 120)
    .toLowerCase()
    .replace(/æ/g, "ae").replace(/ø/g, "oe").replace(/å/g, "aa")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "");
}

export function validSlug(slug: string): boolean {
  if (isFixedSlug(slug)) return fixedPageFor(slug) !== null;
  return SLUG.test(slug) && !RESERVED_SLUGS.has(slug);
}

/** Tillad kun sikre links. Alt andet (javascript:, data:, //host) bliver tomt. */
export function safeHref(value: unknown): string {
  const href = clip(value, 500);
  if (!href) return "";
  if (href.startsWith("/") && !href.startsWith("//") && !href.includes("\\")) return href;
  if (/^mailto:[^\s]+$/i.test(href)) return href;
  if (/^tel:\+?[0-9 ]{3,20}$/i.test(href)) return href.replace(/\s+/g, "");
  try {
    const url = new URL(href);
    if (url.protocol === "https:" || url.protocol === "http:") return url.toString();
  } catch {
    /* ugyldig */
  }
  return "";
}

/** YouTube-id fra et almindeligt YouTube-link (watch, youtu.be, shorts, live, embed). */
export function youtubeId(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    let id = "";
    if (host === "youtu.be") id = u.pathname.slice(1);
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = u.searchParams.get("v") || u.pathname.match(/^\/(?:shorts|live|embed)\/([^/?]+)/)?.[1] || "";
    }
    return /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : "";
  } catch {
    return "";
  }
}

/** Kun YouTube-links eller https-videofiler (.mp4/.webm) tillades i diashowet. */
export function videoHref(value: unknown): string {
  const href = safeHref(value);
  if (!href.startsWith("https://")) return "";
  if (youtubeId(href)) return href;
  return /\.(mp4|webm)(\?.*)?$/i.test(new URL(href).pathname + new URL(href).search) ? href : "";
}

export function mediaId(value: unknown): string {
  const id = clip(value, 40);
  return ID.test(id) ? id : "";
}

export function mediaUrl(id: string): string {
  return `/api/media/${encodeURIComponent(id)}`;
}

function blockId(value: unknown, index: number): string {
  const id = clip(value, 40);
  return ID.test(id) ? id : `blk${index.toString().padStart(4, "0")}`;
}

function list<T>(value: unknown, max: number, map: (item: Record<string, unknown>) => T, keep: (item: T) => boolean): T[] {
  return (Array.isArray(value) ? value : []).slice(0, max).map((x) => map((x ?? {}) as Record<string, unknown>)).filter(keep);
}

export function sanitizeBlock(raw: unknown, index: number): Block | null {
  const b = (raw ?? {}) as Record<string, unknown>;
  const id = blockId(b.id, index);
  switch (b.type) {
    case "hero":
      return { id, type: "hero", eyebrow: clip(b.eyebrow, 60), heading: clip(b.heading, 140), text: clip(b.text, 600), imageId: mediaId(b.imageId), ctaLabel: clip(b.ctaLabel, 40), ctaHref: safeHref(b.ctaHref), accountButtons: b.accountButtons === true };
    case "text":
      return { id, type: "text", heading: clip(b.heading, 140), body: clip(b.body, 8000) };
    case "image":
      return { id, type: "image", imageId: mediaId(b.imageId), alt: clip(b.alt, 200), caption: clip(b.caption, 300) };
    case "features":
    case "steps":
      return { id, type: b.type, eyebrow: clip(b.eyebrow, 60), heading: clip(b.heading, 140), text: clip(b.text, 600), items: list(b.items, 12, (x) => ({ title: clip(x.title, 80), text: clip(x.text, 400) }), (x) => Boolean(x.title || x.text)) };
    case "sports":
      return { id, type: "sports", eyebrow: clip(b.eyebrow, 60), heading: clip(b.heading, 140), text: clip(b.text, 600) };
    case "rules":
      return { id, type: "rules", eyebrow: clip(b.eyebrow, 60), heading: clip(b.heading, 140), text: clip(b.text, 1500), items: list(b.items, 12, (x) => ({ tag: clip(x.tag, 30), text: clip(x.text, 400) }), (x) => Boolean(x.tag || x.text)) };
    case "cta":
      return {
        id, type: "cta", heading: clip(b.heading, 140), text: clip(b.text, 400), label: clip(b.label, 40), href: safeHref(b.href),
        label2: clip(b.label2, 40), href2: safeHref(b.href2), label3: clip(b.label3, 40), href3: safeHref(b.href3), phoneButton: b.phoneButton === true,
      };
    case "stats":
      return { id, type: "stats", eyebrow: clip(b.eyebrow, 60), heading: clip(b.heading, 140) };
    case "mediatext":
      return {
        id, type: "mediatext", eyebrow: clip(b.eyebrow, 60), heading: clip(b.heading, 140), body: clip(b.body, 4000),
        imageId: mediaId(b.imageId), videoUrl: videoHref(b.videoUrl), alt: clip(b.alt, 200), side: b.side === "left" ? "left" : "right",
        ctaLabel: clip(b.ctaLabel, 40), ctaHref: safeHref(b.ctaHref),
      };
    case "video":
      return { id, type: "video", heading: clip(b.heading, 140), text: clip(b.text, 600), videoUrl: videoHref(b.videoUrl), caption: clip(b.caption, 200) };
    case "quote":
      return { id, type: "quote", text: clip(b.text, 800), name: clip(b.name, 80), role: clip(b.role, 120), imageId: mediaId(b.imageId) };
    case "notice": {
      const tone = (["info", "success", "warning", "accent"] as const).find((t) => t === b.tone) ?? "info";
      return { id, type: "notice", tone, heading: clip(b.heading, 140), body: clip(b.body, 2000) };
    }
    case "buttons":
      return {
        id, type: "buttons", align: b.align === "left" ? "left" : "center",
        items: list(b.items, 6, (x) => ({ label: clip(x.label, 40), href: safeHref(x.href), style: x.style === "ghost" ? "ghost" : "primary" }) as ButtonItem, (x) => Boolean(x.label && x.href)),
      };
    case "events": {
      const count = Math.round(Number(b.count));
      return { id, type: "events", eyebrow: clip(b.eyebrow, 60), heading: clip(b.heading, 140), count: Number.isFinite(count) ? Math.max(1, Math.min(12, count)) : 3 };
    }
    case "pagetop":
      return { id, type: "pagetop", eyebrow: clip(b.eyebrow, 60), heading: clip(b.heading, 140), text: clip(b.text, 1200), imageId: mediaId(b.imageId), videoUrl: videoHref(b.videoUrl) };
    case "pagecontent":
      return { id, type: "pagecontent" };
    case "slideshow": {
      const seconds = Math.round(Number(b.seconds));
      return {
        id, type: "slideshow", eyebrow: clip(b.eyebrow, 60), heading: clip(b.heading, 140), text: clip(b.text, 600),
        visible: b.visible === true,
        seconds: Number.isFinite(seconds) ? Math.max(3, Math.min(30, seconds)) : 6,
        items: list(b.items, 30, (x) => {
          const kind = x.kind === "video" ? "video" : "image";
          return { kind, imageId: kind === "image" ? mediaId(x.imageId) : "", videoUrl: kind === "video" ? videoHref(x.videoUrl) : "", caption: clip(x.caption, 200) } as SlideItem;
        }, (x) => Boolean(x.imageId || x.videoUrl)),
      };
    }
    case "venues":
      return {
        id, type: "venues", eyebrow: clip(b.eyebrow, 60), heading: clip(b.heading, 140), text: clip(b.text, 600),
        items: list(b.items, 60, (x) => ({ name: clip(x.name, 80), imageId: mediaId(x.imageId), href: safeHref(x.href) }), (x) => Boolean(x.imageId || x.name)),
      };
    case "faq":
      return { id, type: "faq", eyebrow: clip(b.eyebrow, 60), heading: clip(b.heading, 140), items: list(b.items, 30, (x) => ({ q: clip(x.q, 200), a: clip(x.a, 1500) }), (x) => Boolean(x.q && x.a)) };
    default:
      return null;
  }
}

export function sanitizeBlocks(raw: unknown): Block[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > MAX_BLOCKS) throw new CmsError(`En side kan højst have ${MAX_BLOCKS} sektioner.`);
  const seen = new Set<string>();
  return raw.map(sanitizeBlock).filter((b): b is Block => b !== null).map((b, i) => {
    const id = seen.has(b.id) ? `blk${i.toString().padStart(4, "0")}x` : b.id;
    seen.add(id);
    return { ...b, id };
  });
}

export function sanitizePageInput(raw: unknown): PageInput {
  const p = (raw ?? {}) as Record<string, unknown>;
  const title = clip(p.title, 120);
  if (!title) throw new CmsError("Siden skal have en titel.");
  const slug = clip(p.slug, 60).toLowerCase() || slugify(title);
  if (!validSlug(slug)) throw new CmsError("Adressen må kun indeholde a-z, 0-9 og bindestreg og må ikke være en af appens egne adresser.");
  const id = p.id === undefined || p.id === "" ? undefined : mediaId(p.id) || undefined;
  if (p.id && !id) throw new CmsError("Ukendt side.");
  const order = Math.trunc(Number(p.navOrder));
  return {
    id,
    slug,
    title,
    description: clip(p.description, 300),
    status: p.status === "published" ? "published" : "draft",
    showInNav: p.showInNav === true && slug !== HOME_SLUG && !isFixedSlug(slug),
    navOrder: Number.isFinite(order) ? Math.max(0, Math.min(999, order)) : 0,
    blocks: fixBlocksFor(slug, sanitizeBlocks(p.blocks)),
  };
}

/** Faste sider har altid præcis én top (først) og ét "faste indhold"; andre sider har ingen. */
function fixBlocksFor(slug: string, blocks: Block[]): Block[] {
  if (!isFixedSlug(slug)) return blocks.filter((b) => !FIXED_ONLY.includes(b.type));
  const top = blocks.find((b) => b.type === "pagetop") ?? defaultFixedBlocks()[0];
  let rest: Block[] = blocks.filter((b) => b.type !== "pagetop");
  if (!rest.some((b) => b.type === "pagecontent")) rest = [...rest, defaultFixedBlocks()[1]];
  let seenMain = false;
  rest = rest.filter((b) => b.type !== "pagecontent" || (!seenMain && (seenMain = true)));
  return [top, ...rest];
}

/** Kontrollér billedets "magic bytes", så filtypen ikke kun er en påstand fra browseren. */
export function sniffImage(bytes: Uint8Array): (typeof MEDIA_TYPES)[number] | null {
  const at = (i: number) => bytes[i];
  if (bytes.length >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => at(i) === v)) return "image/png";
  if (bytes.length >= 6 && at(0) === 0x47 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x38) return "image/gif";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

/** Startindholdet til forsiden. Bruges, indtil en redaktør udgiver sin egen forside. */
export function defaultHomeBlocks(): Block[] {
  return [
    { id: "home-hero", type: "hero", eyebrow: "Live scoreboard", heading: "Scoreboardet til klubben, pubben og storskærmen", text: "BanditBoard Live holder styr på point, regler og turneringer i over 35 sportsgrene — fra billard og dart til boldspil og kampsport. Kør kampen fra telefonen, og vis den på TV, i OBS og live på nettet.", imageId: "", ctaLabel: "", ctaHref: "", accountButtons: true },
    { id: "home-stats", type: "stats", eyebrow: "Live fra BanditBoard lige nu", heading: "" },
    { id: "home-slideshow", type: "slideshow", eyebrow: "Se det i aktion", heading: "BanditBoard Live i aktion", text: "", visible: false, seconds: 6, items: [] },
    { id: "home-steps", type: "steps", eyebrow: "Sådan virker det", heading: "Fra opstilling til storskærm på få minutter", text: "", items: [
      { title: "Opret en bruger", text: "Nye konti kan se live, resultater og turneringer. En administrator giver adgang til scoreboardet." },
      { title: "Vælg sport og regler", text: "Vælg sportsgren og variant, tilpas reglerne, og start en kamp eller turnering." },
      { title: "Vis det på skærmen", text: "Kør tavlen fra telefonen, vis den på TV eller i OBS, og lad publikum følge med live." },
    ] },
    { id: "home-features", type: "features", eyebrow: "Funktioner", heading: "Det kan scoreboardet", text: "", items: [
      { title: "Over 35 sportsgrene", text: "Fra pool, snooker og dart til fodbold, tennis, kampsport og løb. Hver sport har sit eget regelsæt og sin egen pointberegning." },
      { title: "Flere borde og baner", text: "Hvert bord har sin egen kamp. Oversigten viser hold, runder, point og placering." },
      { title: "TV og OBS-overlay", text: "Storskærmsvisning og overlay til OBS/Streamlabs: scorebar, hjørneboks eller fuld tavle i 1920×1080." },
      { title: "Ur og fase", text: "Ur der tæller op eller ned, dato, klokkeslæt og sted — vist på TV og i overlayet." },
      { title: "Spillere og hold", text: "Kartotek med spillere, hold og kaptajn, import fra Excel eller CSV, rangliste og historik." },
      { title: "Turneringer og rangliste", text: "Liga, grupper og knockout med automatisk stilling og valgbar placering ved pointlighed." },
      { title: "Godkendte resultater", text: "Resultater kan markeres som foreløbige, til en turneringsleder har godkendt dem." },
      { title: "Samme konto overalt", text: "Log ind på telefonen og på TV'et. Tavlen gemmes på kontoen og følger med." },
      { title: "Alt gemmes", text: "Kamphistorik, pointhistorik og turneringer, så I kan fortsætte, hvor I slap." },
    ] },
    { id: "home-sports", type: "sports", eyebrow: "Sportsgrene", heading: "Sportsgrene med egne regler", text: "" },
    { id: "home-rules", type: "rules", eyebrow: "Regler i korte træk", heading: "Reglerne følger sporten — og jer", text: "Hver sportsgren har et standardregelsæt, som tavlen regner efter: point, sæt, legs, frames, tid eller placeringer. Før kampen kan reglerne tilpasses, og der kan vælges varianter — fx 11-, 7- eller 5-mands fodbold eller knockout med forlænget spilletid og straffe.", items: [
      { tag: "Officiel", text: "Værdien følger den nævnte officielle regelkilde. Forbund opdaterer reglerne — kontrollér altid nyeste udgave." },
      { tag: "Standard", text: "Almindelig praksis i ligaer og klubber, fx 3-1-0 point for sejr, uafgjort og nederlag. Ikke en officiel spilleregel." },
      { tag: "Jeres egne", text: "Skomager og egne sportsgrene har ingen fælles regler. I bestemmer selv hændelser, bonus- og minuspoint." },
      { tag: "Placering", text: "Ved pointlighed vælger turneringen rækkefølgen, fx point → indbyrdes opgør → målscore." },
    ] },
    { id: "home-lending", type: "steps", eyebrow: "Kom i gang", heading: "Fra gratis konto til eget scoreboard", text: "", items: [
      { title: "Gratis konto", text: "Alle kan oprette en gratis konto og følge med live, se resultater og tilmelde sig begivenheder." },
      { title: "Pro", text: "Pubber og klubber med Pro får deres eget scoreboard – med design, sponsorer, TV, OBS-overlay og turneringer." },
      { title: "Jeres tavle", text: "I logger ind med jeres egen konto og styrer kun jeres egen tavle. Personalet kan få en remote-kode til tablets ved bordet." },
    ] },
    { id: "home-venues", type: "venues", eyebrow: "Referencer", heading: "Steder med BanditBoard", text: "", items: [] },
    { id: "home-faq", type: "faq", eyebrow: "Spørgsmål", heading: "Godt at vide", items: [
      { q: "Er reglerne officielle?", a: "Hver regel er mærket som officiel, almindelig standard eller BanditBoard-funktion. Standardværdierne følger den nævnte regelkilde, men forbund og turneringer kan have egne udgaver — kontrollér altid den gældende udgave, og tilpas reglerne før kampen." },
      { q: "Kan vi bruge vores egne pubregler?", a: "Ja. Skomager og \"Egen sportsgren\" har ingen fælles officielle regler — I opretter selv hændelser, bonus- og minuspoint. Eksemplerne som \"kegle\" og \"skæv\" er kun forslag, der kan rettes." },
      { q: "Skal vi installere noget?", a: "Nej. BanditBoard Live kører i browseren på telefon, tablet, computer og TV. På telefonen kan siden lægges på hjemmeskærmen som en app." },
      { q: "Hvilket udstyr skal vi bruge?", a: "Ingen særlig hardware – en opdateret browser er det vigtigste. Tablet: iPad fra 2017 eller nyere med iPadOS 16.4+, eller Android 8+ med nyeste Chrome og mindst 3 GB RAM; 10 tommer eller større er bedst ved bordet. Telefon: iPhone 8 eller nyere (iOS 16.4+) eller Android 8+ med Chrome. Computer: Windows, Mac eller Chromebook med nyeste Chrome, Edge, Safari eller Firefox og 4 GB RAM. TV og storskærm: en HDMI-boks eller -stick med Chrome (fx Google TV/Android TV) eller en computer koblet til skærmen – almindelig 60 Hz er rigeligt. Internet: almindeligt wi-fi; tavlen bruger meget lidt data." },
      { q: "Hvad kan man med en gratis konto?", a: "Med en gratis konto kan du følge med live, se resultater og tilmelde dig begivenheder. Selve scoreboardet – med design, sponsorer, TV, OBS-overlay og turneringer – kræver Pro. Pubber og klubber med Pro bruger hver deres egen tavle." },
    ] },
    { id: "home-cta", type: "cta", heading: "Klar til at løfte spiloplevelsen?", text: "Skriv til os for en snak om den rette løsning til jeres pub, klub eller turnering.", label: "Skriv til os", href: "/support", label2: "Opret gratis bruger", href2: "/opret", label3: "Se live", href3: "/live", phoneButton: true },
  ];
}
