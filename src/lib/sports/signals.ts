/**
 * Skærmsignaler pr. sportsgren: kort, flag og beskeder, der vises som pop-up på tavlen,
 * storskærmen og OBS – uden at ændre stillingen.
 *
 * Straffe, der allerede påvirker resultatet (gule/røde kort i fodbold, udvisninger i håndbold,
 * fejl i pool osv.), registreres stadig med sportsgrenens egne knapper. De vises automatisk
 * som pop-up (se popupFor nedenfor). Her ligger kun det, der ikke ændrer stillingen:
 * flag i motorsport, kort i volleyball/badminton/bordtennis, VAR, timeouts, challenges m.m.
 *
 * Et signal med `track: "set"` bliver liggende som statusbånd, indtil et signal med
 * `track: "clear"` (fx grønt flag) eller et nyt statussignal registreres.
 */
import type { FeedItem, MatchEvent, SportDef, Summary } from "./types.ts";

export type SignalVisual = "card" | "flag" | "banner";
/** Mønstre til kort og flag. */
export type SignalPattern = "solid" | "double" | "chequered" | "disc" | "diag" | "stripes" | "split" | "sc" | "vsc";

export interface SignalDef {
  id: string;
  /** Knappens tekst og overskrift på skærmen */
  label: string;
  emoji: string;
  /** Hovedfarve (kort/flag/bånd) */
  color: string;
  /** Anden farve til mønstre (fx gul/rød) */
  color2?: string;
  visual: SignalVisual;
  pattern?: SignalPattern;
  /** Kræver at der vælges hold/udøver */
  side?: boolean;
  /** Spørg (valgfrit) om spillerens navn */
  player?: boolean;
  /** Spørg (valgfrit) om en kort tekst, fx "+4" eller "Mål godkendt" – teksten er feltets label */
  note?: string;
  /** Teksten skal udfyldes */
  noteRequired?: boolean;
  track?: "set" | "clear";
  /** Forklaring til scoreføreren */
  hint?: string;
}

const Y = "#ffd400", R = "#e10600", B = "#1e6fff", K = "#111111", W = "#ffffff", G = "#16a34a", O = "#ff7a00", A = "#f59e0b", P = "#7c3aed", T = "#0ea5e9";

const card = (id: string, label: string, color: string, o: Partial<SignalDef> = {}): SignalDef => ({ id, label, emoji: "🟨", color, visual: "card", pattern: "solid", side: true, player: true, ...o });
const flag = (id: string, label: string, color: string, o: Partial<SignalDef> = {}): SignalDef => ({ id, label, emoji: "🚩", color, visual: "flag", pattern: "solid", ...o });
const banner = (id: string, label: string, emoji: string, color: string, o: Partial<SignalDef> = {}): SignalDef => ({ id, label, emoji, color, visual: "banner", ...o });

/* fælles byggesten */
const timeout = banner("timeout", "Timeout", "⏸️", T, { side: true });
const injury = banner("injury", "Skade – behandling", "🩹", A, { side: true, player: true });
const review = (label = "Videogennemsyn") => banner("review", label, "📺", P, { track: "set", hint: "Bliver stående på skærmen, indtil I registrerer afgørelsen." });
const decision = banner("review_done", "Afgørelse", "✅", G, { track: "clear", note: "Afgørelse (fx Mål godkendt)" });
const challenge = banner("challenge", "Challenge", "🎥", P, { side: true });
const record = banner("record", "Ny rekord!", "🏅", Y, { side: true, note: "Rekord (fx PB, SB, DR)" });
/** Fri tekst – findes i alle sportsgrene. */
const custom = banner("custom", "Egen besked", "💬", T, { note: "Tekst på skærmen", noteRequired: true });

const motorsport: SignalDef[] = [
  flag("green", "Grønt flag", G, { track: "clear", hint: "Banen er fri – fjerner gult/rødt flag og safety car fra skærmen." }),
  flag("yellow", "Gult flag", Y, { track: "set", hint: "Fare på banen – ingen overhaling." }),
  flag("double_yellow", "Dobbelt gult flag", Y, { pattern: "double", track: "set", hint: "Stor fare – sæt farten ned, vær klar til at stoppe." }),
  flag("fcy", "Full course yellow", Y, { track: "set", hint: "Gult på hele banen med fast fartgrænse." }),
  banner("sc", "Safety car", "🚗", Y, { pattern: "sc", track: "set" }),
  banner("vsc", "Virtual safety car", "🚦", Y, { pattern: "vsc", track: "set" }),
  flag("red", "Rødt flag", R, { track: "set", hint: "Løbet er stoppet." }),
  flag("slippery", "Glat bane", Y, { color2: R, pattern: "stripes", track: "set", hint: "Gul/rød-stribet flag: olie, vand eller snavs på banen." }),
  flag("blue", "Blåt flag", T, { side: true, hint: "Lad en hurtigere bil (der skal overhale med en omgang) komme forbi." }),
  flag("white", "Hvidt flag", W, { hint: "Langsomt køretøj på banen." }),
  flag("black_white", "Sort/hvidt flag", K, { color2: W, pattern: "diag", side: true, hint: "Advarsel for usportslig kørsel." }),
  flag("black_orange", "Sort flag med orange skive", K, { color2: O, pattern: "disc", side: true, hint: "Teknisk fejl – kør i pit." }),
  flag("black", "Sort flag", K, { side: true, hint: "Diskvalifikation – kør i pit." }),
  banner("fastest_lap", "Hurtigste omgang", "⏱️", P, { side: true, note: "Tid (valgfri)" }),
  banner("pit", "Pitstop", "🔧", T, { side: true, note: "Tid (valgfri)" }),
  flag("chequered", "Målflag", K, { color2: W, pattern: "chequered", track: "set", hint: "Løbet er slut." }),
];

const BY_SPORT: Record<string, SignalDef[]> = {
  fodbold: [
    review("VAR-tjek"), decision,
    banner("offside", "Offside", "🚩", A, { side: true }),
    injury,
  ],
  futsal: [
    banner("acc_fouls", "6. frispark – 10 meter", "🎯", R, { side: true, hint: "Fra holdets 6. akkumulerede frispark i en halvleg gives et direkte frispark fra 10-meter-mærket." }),
    review("Video support"), decision, injury,
  ],
  haandbold: [
    card("blue", "Blåt kort", B, { emoji: "🟦", hint: "Vises efter et rødt kort, når der skrives rapport." }),
    banner("passive", "Passivt spil", "✋", A, { side: true, hint: "Advarsel for passivt spil – holdet skal afslutte angrebet." }),
    review(), decision, injury,
  ],
  basketball: [
    banner("bonus", "Holdfejl – straffekast", "🎯", R, { side: true, hint: "Holdet har brugt sine holdfejl i perioden – hver ny fejl giver straffekast." }),
    challenge, review("Instant replay"), decision, injury,
  ],
  ishockey: [
    banner("power_play", "Power play", "⚡", Y, { side: true }),
    banner("empty_net", "Tomt mål – ekstra markspiller", "🥅", A, { side: true }),
    banner("delayed", "Udsat straf", "✋", A, { side: true }),
    challenge, review(), decision, injury,
  ],
  rugby: [
    banner("penalty", "Straffespark", "🏉", A, { side: true }),
    banner("penalty_try", "Straffeforsøg", "🏉", R, { side: true }),
    review("TMO"), decision, injury,
  ],
  volleyball: [
    card("yellow", "Gult kort – advarsel", Y, { hint: "Advarsel uden pointstraf." }),
    card("red", "Rødt kort – straf", R, { emoji: "🟥", hint: "Straf: modstanderen får et point og serven. Registrér pointet med den almindelige knap." }),
    card("expulsion", "Udvisning (gult + rødt)", Y, { emoji: "🟥", color2: R, pattern: "split", hint: "Spilleren er ude resten af sættet." }),
    card("dq", "Diskvalifikation", R, { emoji: "🟥", color2: Y, pattern: "double", hint: "Gult og rødt kort hver for sig: spilleren er ude resten af kampen." }),
    timeout, banner("tech_timeout", "Teknisk timeout", "⏸️", T), challenge,
    banner("sub", "Udskiftning", "🔁", T, { side: true, note: "Ind ↔ ud (valgfri)" }), injury,
  ],
  beachvolley: [
    card("yellow", "Gult kort – advarsel", Y),
    card("red", "Rødt kort – straf", R, { emoji: "🟥", hint: "Modstanderen får et point og serven. Registrér pointet med den almindelige knap." }),
    card("dq", "Diskvalifikation", R, { emoji: "🟥", color2: Y, pattern: "double" }),
    timeout, banner("tech_timeout", "Teknisk timeout", "⏸️", T), challenge, injury,
  ],
  tennis: [
    banner("code", "Code violation", "⚠️", A, { side: true, note: "Straf (fx Advarsel, Pointstraf)", hint: "Rækkefølge: advarsel → pointstraf → gamestraf." }),
    banner("time", "Time violation", "⏱️", A, { side: true }),
    banner("hawkeye", "Hawk-Eye", "🎥", P, { side: true, note: "Resultat (fx Ude)" }),
    banner("let", "Let", "🔁", T),
    banner("medical", "Medicinsk timeout", "🩹", A, { side: true }),
  ],
  padel: [
    banner("code", "Advarsel", "⚠️", A, { side: true, note: "Årsag (valgfri)" }),
    banner("time", "Tidsoverskridelse", "⏱️", A, { side: true }),
    banner("let", "Let", "🔁", T),
    banner("medical", "Medicinsk timeout", "🩹", A, { side: true }),
  ],
  badminton: [
    card("yellow", "Gult kort – advarsel", Y),
    card("red", "Rødt kort – fejl", R, { emoji: "🟥", hint: "Fejl: modstanderen får pointet. Registrér pointet med den almindelige knap." }),
    card("black", "Sort kort – diskvalifikation", K, { emoji: "⬛" }),
    challenge, banner("let", "Let", "🔁", T), banner("medical", "Lægetilsyn", "🩹", A, { side: true }),
  ],
  bordtennis: [
    card("yellow", "Gult kort – advarsel", Y),
    card("yellow_red", "Gult + rødt kort – strafpoint", Y, { emoji: "🟥", color2: R, pattern: "split", note: "Strafpoint (1 eller 2)", hint: "Registrér pointene til modstanderen med den almindelige knap." }),
    card("white", "Timeout (hvidt kort)", W, { emoji: "⬜", player: false }),
    banner("let", "Let", "🔁", T), banner("expedite", "Expedite-reglen", "⏱️", A, { track: "set", hint: "Træder i kraft, når et sæt har varet 10 minutter." }),
  ],
  squash: [
    banner("let", "Let", "🔁", T, { side: true }),
    banner("stroke", "Stroke", "✋", A, { side: true, hint: "Spilleren får pointet. Registrér pointet med den almindelige knap." }),
    banner("no_let", "No let", "🚫", K, { side: true }),
    banner("conduct", "Conduct warning", "⚠️", A, { side: true }),
    banner("conduct_stroke", "Conduct stroke", "⚠️", R, { side: true }),
    banner("conduct_game", "Conduct game", "⛔", R, { side: true }),
    banner("medical", "Skadepause", "🩹", A, { side: true }),
  ],
  dart: [
    banner("180", "180!", "🎯", R, { side: true }),
    banner("high_checkout", "Høj checkout", "💥", G, { side: true, note: "Checkout (fx 170)" }),
    banner("nine_darter", "Ni-darter!", "🌟", Y, { side: true }),
    banner("bust", "Bust", "💥", K, { side: true }),
    banner("foot_fault", "Fodfejl – advarsel", "⚠️", A, { side: true }),
  ],
  dartcricket: [
    banner("white_horse", "White horse!", "🐎", W, { side: true }),
    banner("foot_fault", "Fodfejl – advarsel", "⚠️", A, { side: true }),
  ],
  pool8: [
    banner("ball_in_hand", "Ball in hand", "✋", A, { side: true }),
    banner("golden_break", "Break and run!", "💥", G, { side: true }),
    banner("unsporting", "Usportslig opførsel", "⚠️", R, { side: true }),
    banner("extension", "Extension", "⏱️", T, { side: true }),
  ],
  pool9: [
    banner("ball_in_hand", "Ball in hand", "✋", A, { side: true }),
    banner("push_out", "Push out", "↗️", T, { side: true }),
    banner("three_fouls", "3 fejl i træk – rack tabt", "⛔", R, { side: true }),
    banner("golden_break", "Golden break!", "🌟", Y, { side: true }),
    banner("unsporting", "Usportslig opførsel", "⚠️", R, { side: true }),
  ],
  pool10: [
    banner("ball_in_hand", "Ball in hand", "✋", A, { side: true }),
    banner("push_out", "Push out", "↗️", T, { side: true }),
    banner("three_fouls", "3 fejl i træk – rack tabt", "⛔", R, { side: true }),
    banner("unsporting", "Usportslig opførsel", "⚠️", R, { side: true }),
  ],
  snooker: [
    banner("miss", "Miss", "❌", A, { side: true }),
    banner("free_ball", "Free ball", "🔓", T, { side: true }),
    banner("snookers_req", "Snookers krævet", "🧮", P, { side: true }),
    banner("respot", "Genplaceret sort", "⚫", K),
    banner("max", "147 – maksimum break!", "🌟", Y, { side: true }),
    banner("century", "Century break", "💯", G, { side: true, note: "Break (fx 112)" }),
  ],
  skomager: [
    banner("drink", "Drikketid!", "🍺", Y, { note: "Hvem skal drikke (valgfri)" }),
    banner("skaev", "Skæv!", "🙃", A, { side: true }),
  ],
  quiz: [
    banner("joker", "Joker brugt", "🃏", P, { side: true }),
    banner("time_up", "Tiden er gået!", "⏰", R),
    banner("bonus", "Bonusrunde", "⭐", Y, { track: "set" }),
    banner("bonus_end", "Bonusrunde slut", "✅", G, { track: "clear" }),
  ],
  bowling: [
    banner("strike", "Strike!", "🎳", G, { side: true }),
    banner("spare", "Spare", "🎳", T, { side: true }),
    banner("turkey", "Turkey – 3 strikes!", "🦃", O, { side: true }),
    banner("split", "Split", "↔️", A, { side: true }),
    banner("perfect", "Perfekt spil – 300!", "🌟", Y, { side: true }),
    banner("foul", "Foul – trådt over linjen", "🚫", R, { side: true }),
  ],
  golf: [
    banner("penalty_strokes", "Strafslag", "⛳", R, { side: true, note: "Antal (fx +1 eller +2)", hint: "Registrér slagene på hullet som normalt." }),
    banner("hio", "Hole in one!", "🌟", Y, { side: true, note: "Hul (valgfri)" }),
    banner("eagle", "Eagle!", "🦅", O, { side: true, note: "Hul (valgfri)" }),
    banner("birdie", "Birdie", "🐦", G, { side: true, note: "Hul (valgfri)" }),
    banner("suspended", "Spil stoppet", "⛈️", R, { track: "set", note: "Årsag (fx Lyn i området)" }),
    banner("resumed", "Spillet genoptaget", "✅", G, { track: "clear" }),
  ],
  motorsport,
  cykling: [
    banner("breakaway", "Udbrud", "🚴", T, { note: "Hvem/hvor mange (valgfri)" }),
    banner("crash", "Styrt", "⚠️", R, { note: "Hvor (valgfri)" }),
    banner("mechanical", "Mekanisk defekt", "🔧", A, { side: true }),
    banner("neutralised", "Neutraliseret", "🟡", Y, { track: "set" }),
    banner("racing", "Løbet er i gang igen", "✅", G, { track: "clear" }),
    flag("flamme_rouge", "1 km tilbage", R, { emoji: "🔺", hint: "Flamme rouge – sidste kilometer." }),
    banner("time_penalty", "Tidsstraf", "⏱️", R, { side: true, note: "Straf (fx +20 sek.)" }),
    banner("bonus", "Bonussekunder", "⏱️", G, { side: true, note: "Sekunder (fx 10)" }),
  ],
  loeb: [
    card("green", "Grønt kort – ikke skyld i tyvstart", G, { emoji: "🟩", player: false }),
    card("yellow_black", "Advarsel for tyvstart", Y, { color2: K, pattern: "split", player: false, hint: "Gult/sort kort (bruges fx i mangekamp)." }),
    card("red_black", "Diskvalificeret – tyvstart", R, { emoji: "🟥", color2: K, pattern: "split", player: false }),
    card("yellow", "Gult kort – advarsel", Y, { player: false }),
    card("red", "Rødt kort – diskvalifikation", R, { emoji: "🟥", player: false }),
    banner("photo", "Fotofinish", "📸", P, { track: "set" }),
    banner("official", "Officielt resultat", "✅", G, { track: "clear" }),
    record,
  ],
  atletikfelt: [
    flag("valid", "Hvidt flag – gyldigt", W, { side: true }),
    flag("invalid", "Rødt flag – ugyldigt", R, { side: true }),
    card("yellow", "Gult kort – advarsel", Y, { player: false }),
    card("red", "Rødt kort – diskvalifikation", R, { emoji: "🟥", player: false }),
    record,
  ],
  svoemning: [
    banner("dq", "Diskvalificeret", "🚫", R, { side: true, note: "Årsag (valgfri)" }),
    banner("false_start", "Tyvstart", "⚠️", R, { side: true }),
    banner("photo", "Resultat under kontrol", "📸", P, { track: "set" }),
    banner("official", "Officielt resultat", "✅", G, { track: "clear" }),
    record,
  ],
  skak: [
    banner("check", "Skak!", "♚", R, { side: true }),
    banner("illegal", "Ulovligt træk", "⚠️", A, { side: true, hint: "Første gang: modstanderen får typisk 2 minutter ekstra." }),
    banner("draw_offer", "Remistilbud", "🤝", T, { side: true }),
    banner("time_trouble", "Tidsnød", "⏳", R, { side: true }),
    banner("flag_fall", "Tiden er udløbet", "⌛", K, { side: true }),
  ],
  esport: [
    banner("tech_pause", "Teknisk pause", "🛠️", A, { track: "set" }),
    banner("pause_end", "Spillet fortsætter", "▶️", G, { track: "clear" }),
    banner("tactical", "Taktisk timeout", "⏸️", T, { side: true }),
    banner("ace", "Ace!", "🔥", O, { side: true, player: true }),
  ],
};

const COMBAT: SignalDef[] = [
  banner("break", "Break – dommeren stopper", "✋", A, { track: "set" }),
  banner("fight", "Kampen fortsætter", "🥊", G, { track: "clear" }),
  banner("doctor", "Lægetjek", "🩺", A, { side: true }),
  banner("foul_blow", "Ulovligt slag", "🚫", R, { side: true, note: "Fx lavt slag (valgfri)" }),
  review("Videogennemsyn"), decision,
];
const COMBAT_EXTRA: Record<string, SignalDef[]> = {
  judo: [banner("golden_score", "Golden score", "⏱️", Y, { track: "set" }), banner("matte", "Matte", "✋", A)],
  karate: [banner("senshu", "Senshu", "⭐", Y, { side: true, hint: "Første uafviste point." })],
  taekwondo: [challenge],
  brydning: [challenge, banner("activity", "Aktivitetsperiode (30 sek.)", "⏱️", A, { side: true, track: "set" })],
};

/** Signalerne for en sportsgren (altid med "Egen besked" til sidst). */
export function signalsFor(sport: Pick<SportDef, "id" | "family">): SignalDef[] {
  const list = BY_SPORT[sport.id] ?? (sport.family === "combat" ? [...(COMBAT_EXTRA[sport.id] ?? []), ...COMBAT] : [injury]);
  return [...list, custom];
}

export function signalById(sport: Pick<SportDef, "id" | "family">, id: unknown): SignalDef | undefined {
  return signalsFor(sport).find((s) => s.id === id);
}

export const isSignal = (e: MatchEvent) => e.type === "signal";

/** Tekst i hændelsesloggen og feedet. */
export function signalText(sig: SignalDef, e: MatchEvent, sideName: string): string {
  const who = [e.player, sideName].filter(Boolean).join(" · ");
  const note = typeof e.data?.note === "string" && e.data.note.trim() ? e.data.note.trim() : "";
  return `${sig.emoji} ${sig.label}${note ? ` – ${note}` : ""}${who ? ` – ${who}` : ""}`;
}

/** Validerer et signal (ukendt id, manglende side/tekst). */
export function validateSignal(sport: SportDef, ev: MatchEvent): string | null {
  const sig = signalById(sport, ev.data?.id);
  if (!sig) return "Ukendt signal.";
  if (sig.side && !ev.side) return "Vælg hold eller udøver.";
  if (sig.noteRequired && !(typeof ev.data?.note === "string" && ev.data.note.trim())) return "Skriv teksten, der skal vises.";
  return null;
}

/** Lægger signalerne ind i opsummeringen: feed-linjer og det aktive statusbånd. */
export function applySignals(sport: SportDef, events: MatchEvent[], s: Summary, nameOf: (id?: string) => string): Summary {
  const live = events.filter((e) => isSignal(e) && !e.voided);
  if (!live.length) return s;
  const feed: FeedItem[] = [...s.feed];
  let track: Summary["track"];
  for (const e of live) {
    const sig = signalById(sport, e.data?.id);
    if (!sig) continue;
    feed.push({ seq: e.seq, minute: e.minute, side: e.side, kind: "signal", text: signalText(sig, e, nameOf(e.side)) });
    if (sig.track === "set") track = { id: sig.id, label: sig.label, emoji: sig.emoji, color: sig.color, color2: sig.color2, pattern: sig.pattern, visual: sig.visual, note: typeof e.data?.note === "string" ? e.data.note : undefined, seq: e.seq };
    else if (sig.track === "clear") track = undefined;
  }
  feed.sort((a, b) => a.seq - b.seq);
  return { ...s, feed, track };
}

/* ---------- pop-up på skærmen ---------- */

export interface Popup {
  key: string;
  at: number;
  visual: SignalVisual;
  pattern: SignalPattern;
  color: string;
  color2?: string;
  emoji: string;
  title: string;
  sub: string;
  side?: string;
}

/** Hvor længe en pop-up står på skærmen. */
export const POPUP_MS = 7000;

/** Sportsgrenens egne straffe og hændelser, der også skal vises som pop-up. */
const FAMILY_POP: Record<string, { title: string; emoji: string; color: string; color2?: string; visual?: SignalVisual; pattern?: SignalPattern; skip?: (e: MatchEvent) => boolean }> = {
  yellow: { title: "Gult kort", emoji: "🟨", color: Y, visual: "card" },
  red: { title: "Rødt kort", emoji: "🟥", color: R, visual: "card" },
  suspension: { title: "Udvisning", emoji: "⏱️", color: A },
  hockey_pen: { title: "Udvisning", emoji: "⏱️", color: A },
  foul: { title: "Fejl", emoji: "⚠️", color: A, skip: (e) => e.data?.kind === "personal" },
  warning: { title: "Advarsel", emoji: "⚠️", color: A },
  deduction: { title: "Pointfradrag", emoji: "➖", color: R },
  cpenalty: { title: "Straf", emoji: "⚠️", color: A },
  knockdown: { title: "Knockdown", emoji: "🥊", color: R },
  penalty: { title: "Straf", emoji: "⚠️", color: R },
  false_start: { title: "Tyvstart", emoji: "🚫", color: R },
  epenalty: { title: "Strafpoint", emoji: "➖", color: R },
  timeout: { title: "Timeout", emoji: "⏸️", color: T },
  sub: { title: "Udskiftning", emoji: "🔁", color: T },
  added_time: { title: "Tillægstid", emoji: "⏱️", color: T },
  penalty_awarded: { title: "Straffespark!", emoji: "⚽", color: R },
  penalty_missed: { title: "Straffespark brændt", emoji: "❌", color: A },
  penalty_saved: { title: "Straffespark reddet", emoji: "🧤", color: T },
  penalty_retake: { title: "Straffesparket gentages", emoji: "🔁", color: A },
  seven_awarded: { title: "7-meterkast!", emoji: "🎯", color: R },
  seven_missed: { title: "7-meterkast brændt", emoji: "❌", color: A },
  penalty_shot: { title: "Straffeslag!", emoji: "🏒", color: R },
  attempt: { title: "Ugyldigt forsøg", emoji: "🚩", color: R, visual: "flag", skip: (e) => e.data?.valid !== false && e.data?.cleared !== false },
};

/** Fjerner et indledende emoji fra en feed-tekst. */
const stripEmoji = (t: string) => t.replace(/^[^\p{L}\p{N}]+/u, "").trim();

/** Den nyeste pop-up (signal, kort eller straf), hvis den er højst POPUP_MS gammel. */
export function popupFor(sport: SportDef, events: MatchEvent[], s: Summary, now = Date.now()): Popup | null {
  const bySeq = new Map(events.map((e) => [e.seq, e]));
  for (let i = s.feed.length - 1; i >= 0; i--) {
    const f = s.feed[i];
    const e = bySeq.get(f.seq);
    if (!e || e.voided) continue;
    if (now - e.at > POPUP_MS) return null;
    if (now < e.at - 5000) continue;
    if (e.type === "signal") {
      const sig = signalById(sport, e.data?.id);
      if (!sig) continue;
      const note = typeof e.data?.note === "string" ? e.data.note.trim() : "";
      const who = [e.player, e.side ? s.scores.find((x) => x.id === e.side)?.name : ""].filter(Boolean).join(" · ");
      return { key: e.id, at: e.at, visual: sig.visual, pattern: sig.pattern ?? "solid", color: sig.color, color2: sig.color2, emoji: sig.emoji, title: sig.label, sub: [note, who].filter(Boolean).join(" – "), side: e.side };
    }
    if (f.kind !== "card" && f.kind !== "penalty" && !FAMILY_POP[e.type]) continue;
    const p = FAMILY_POP[e.type];
    if (!p) {
      if (f.kind === "card" || f.kind === "penalty") return { key: `${e.id}:${f.seq}`, at: e.at, visual: "banner", pattern: "solid", color: A, emoji: "⚠️", title: stripEmoji(f.text).split(" – ")[0], sub: stripEmoji(f.text).split(" – ").slice(1).join(" – "), side: e.side };
      continue;
    }
    if (p.skip?.(e)) continue;
    const second = e.type === "yellow" && /🟥|udvisning/i.test(f.text);
    return {
      key: `${e.id}:${f.seq}`, at: e.at, visual: p.visual ?? "banner", pattern: second ? "split" : p.pattern ?? "solid",
      color: second ? Y : p.color, color2: second ? R : p.color2, emoji: second ? "🟨🟥" : p.emoji,
      title: second ? "Andet gule kort – udvisning" : p.title, sub: stripEmoji(f.text).replace(/^[^–]*–\s*/, ""), side: e.side,
    };
  }
  return null;
}

/** Tidspunktet hvor kampen blev afsluttet (sidste gyldige hændelse), så vinderskærmen kun vises kort. */
export function finishedAt(events: MatchEvent[]): number {
  for (let i = events.length - 1; i >= 0; i--) if (!events[i].voided && events[i].type !== "signal") return events[i].at;
  return 0;
}
