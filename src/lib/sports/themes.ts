/**
 * Originale scoreboard-designs til OBS/Streamlabs og storskærm – ét pr. sportsgren.
 * Hver sport har sit eget standarddesign; i regelsættet (OBS) kan man vælge et andet.
 * Ingen import fra catalog.ts (undgår cirkulære imports).
 */

export type ThemePattern =
  | "pitch" | "wood" | "ice" | "sand" | "clay" | "grass" | "padel" | "felt" | "snooker" | "dartboard" | "lanes" | "fairway"
  | "checker" | "road" | "track" | "water" | "ring" | "tatami" | "chess" | "neon" | "quiz" | "brand" | "rugby" | "hall";

export type SportTheme = {
  id: string;
  name: string;
  pattern: ThemePattern;
  /** Baggrund (tre farver: top, midt, bund) */
  bg: [string, string, string];
  /** Hovedfarve (kanter, badge) og anden farve (hold 2) */
  accent: string;
  accent2: string;
  /** Tekst på navnefelter */
  text: string;
  sub: string;
  /** Scoreboks */
  scoreBg: string;
  scoreText: string;
  /** Ikon i midten */
  icon: string;
  /** Egne designs: baggrundsbillede og logo (data-URL) */
  bgImage?: string;
  logo?: string;
};

const T = (id: string, name: string, pattern: ThemePattern, bg: [string, string, string], accent: string, accent2: string, icon: string, x: Partial<SportTheme> = {}): SportTheme => ({
  id, name, pattern, bg, accent, accent2, icon, text: "#ffffff", sub: "rgba(255,255,255,.75)", scoreBg: "#0b0f17", scoreText: "#ffffff", ...x,
});

export const THEMES: SportTheme[] = [
  T("fodbold", "Fodbold – stadion", "pitch", ["#1f7a3a", "#16612d", "#0d4520"], "#f5f7fa", "#ffd23f", "⚽"),
  T("futsal", "Futsal – hal", "hall", ["#1d4ed8", "#1e3a8a", "#172554"], "#facc15", "#f97316", "🥅"),
  T("haandbold", "Håndbold – hal", "wood", ["#c98a4b", "#a96b34", "#7a4a22"], "#0ea5e9", "#f43f5e", "🤾", { scoreBg: "#0f172a" }),
  T("basketball", "Basketball – parket", "wood", ["#d8954f", "#b87536", "#8a5424"], "#f97316", "#111827", "🏀", { scoreBg: "#111827", scoreText: "#fb923c" }),
  T("ishockey", "Ishockey – is", "ice", ["#f1f8ff", "#d9ecfb", "#b9d9f2"], "#d61f2c", "#1d4ed8", "🏒", { text: "#0b1b33", sub: "rgba(11,27,51,.7)", scoreBg: "#0b1b33" }),
  T("rugby", "Rugby – græs", "rugby", ["#2f6b2a", "#24561f", "#173a14"], "#e8e2c9", "#b91c1c", "🏉"),
  T("volleyball", "Volleyball – hal", "hall", ["#f59e0b", "#d97706", "#92400e"], "#1d4ed8", "#ffffff", "🏐", { scoreBg: "#1e3a8a" }),
  T("beachvolley", "Beachvolley – sand", "sand", ["#f2d9a6", "#e6c385", "#cfa463"], "#0ea5e9", "#f97316", "🏖️", { text: "#3b2a12", sub: "rgba(59,42,18,.75)", scoreBg: "#0c4a6e" }),
  T("tennis", "Tennis – grus", "clay", ["#c8643b", "#a94f2c", "#7f3a1f"], "#ffffff", "#d9f99d", "🎾", { scoreBg: "#1b4332", scoreText: "#d9f99d" }),
  T("padel", "Padel – blå bane", "padel", ["#2563eb", "#1d4ed8", "#1e3a8a"], "#e5e7eb", "#a3e635", "🥎"),
  T("badminton", "Badminton – hal", "hall", ["#15803d", "#166534", "#14532d"], "#fef08a", "#ffffff", "🏸"),
  T("bordtennis", "Bordtennis – bord", "padel", ["#1e40af", "#1e3a8a", "#172554"], "#ffffff", "#ef4444", "🏓"),
  T("squash", "Squash – glasbane", "hall", ["#e5e7eb", "#cbd5e1", "#94a3b8"], "#b91c1c", "#1f2937", "🎯", { text: "#111827", sub: "rgba(17,24,39,.7)", scoreBg: "#111827" }),
  T("dart", "Dart – skive", "dartboard", ["#16181d", "#0e1013", "#060708"], "#e11d2e", "#16a34a", "🎯", { scoreBg: "#000000", scoreText: "#f5f5f5" }),
  T("dartcricket", "Dart – cricket", "dartboard", ["#1b1410", "#120d0a", "#080604"], "#16a34a", "#e11d2e", "🎯", { scoreBg: "#000000" }),
  T("pool8", "Pool – grøn filt", "felt", ["#11734a", "#0c5c3a", "#073d26"], "#c98a5e", "#f5e6c8", "🎱"),
  T("pool9", "Pool 9-ball – blå filt", "felt", ["#1d5fa8", "#174c88", "#0e335f"], "#f5c542", "#f5e6c8", "🎱"),
  T("pool10", "Pool 10-ball – rød filt", "felt", ["#8c1d2c", "#701623", "#4a0d17"], "#d4af37", "#f5e6c8", "🎱"),
  T("snooker", "Snooker – klassisk", "snooker", ["#0f5132", "#0b3f27", "#062a1a"], "#d4af37", "#c81e1e", "🔴", { scoreBg: "#1b120c", scoreText: "#f3e2b3" }),
  T("skomager", "Skomager – pub", "felt", ["#2f5d3a", "#24482d", "#17301e"], "#c08b52", "#f2d7a6", "🎳", { scoreBg: "#2b1b10", scoreText: "#f2d7a6" }),
  T("bowling", "Bowling – baner", "lanes", ["#d6a56b", "#b9884f", "#8b6234"], "#7c3aed", "#f43f5e", "🎳", { scoreBg: "#1f1147", scoreText: "#ffffff" }),
  T("golf", "Golf – fairway", "fairway", ["#4d9a3a", "#3c7f2d", "#2a5c20"], "#ffffff", "#facc15", "⛳", { scoreBg: "#14321a" }),
  T("motorsport", "Motorsport – målflag", "checker", ["#1f1f22", "#141416", "#09090a"], "#e10600", "#ffffff", "🏁", { scoreBg: "#e10600" }),
  T("cykling", "Cykling – landevej", "road", ["#3a3d42", "#2b2d31", "#1b1c1f"], "#facc15", "#ef4444", "🚴", { scoreBg: "#facc15", scoreText: "#111111" }),
  T("loeb", "Atletik – løbebane", "track", ["#c2412d", "#a33523", "#7a2618"], "#ffffff", "#facc15", "🏃"),
  T("atletikfelt", "Atletik – spring og kast", "track", ["#b45309", "#92400e", "#6b2e0a"], "#ffffff", "#38bdf8", "🥇"),
  T("svoemning", "Svømning – bassin", "water", ["#0ea5e9", "#0284c7", "#075985"], "#ffffff", "#facc15", "🏊", { scoreBg: "#082f49" }),
  T("skak", "Skak – bræt", "chess", ["#2a2522", "#1d1917", "#0f0d0c"], "#e8d5b5", "#b58863", "♟️", { scoreBg: "#e8d5b5", scoreText: "#1d1917" }),
  T("esport", "E-sport – neon", "neon", ["#1a0b3d", "#10072a", "#07031a"], "#a855f7", "#22d3ee", "🎮"),
  T("quiz", "Quiz – show", "quiz", ["#4c1d95", "#3b0f7a", "#1f0647"], "#facc15", "#ec4899", "❓", { scoreBg: "#facc15", scoreText: "#1f0647" }),
  T("boksning", "Boksning – ring", "ring", ["#1f2937", "#111827", "#030712"], "#dc2626", "#2563eb", "🥊"),
  T("mma", "MMA – oktagon", "ring", ["#18181b", "#0f0f11", "#050505"], "#dc2626", "#2563eb", "🥋"),
  T("kickboxing", "Kickboxing – ring", "ring", ["#1c1917", "#0f0d0c", "#050404"], "#ea580c", "#2563eb", "🦵"),
  T("judo", "Judo – tatami", "tatami", ["#2f7d5b", "#23634a", "#174332"], "#ffffff", "#1d4ed8", "🥋"),
  T("karate", "Karate – tatami", "tatami", ["#b91c1c", "#991b1b", "#6b1111"], "#ffffff", "#1d4ed8", "🥋"),
  T("taekwondo", "Taekwondo – måtte", "tatami", ["#1d4ed8", "#1e3a8a", "#172554"], "#ef4444", "#ffffff", "🦶"),
  T("brydning", "Brydning – måtte", "ring", ["#7c2d12", "#5b210d", "#3b1508"], "#dc2626", "#2563eb", "🤼"),
  T("egen", "BanditBoard – standard", "brand", ["#14407f", "#0b2656", "#071a3c"], "#ff6a13", "#39b8ff", "🏆"),
];

const BY_ID = new Map(THEMES.map((t) => [t.id, t]));

/** Sportens eget design – eller BanditBoard-standarden, hvis sporten er ukendt. */
export function themeForSport(sportId: string): SportTheme {
  return BY_ID.get(sportId) ?? BY_ID.get("egen")!;
}

/** Valgt design: "auto" = sportens eget, ellers et bestemt design. */
export function resolveTheme(sportId: string, choice: unknown): SportTheme {
  if (typeof choice === "string" && choice !== "auto" && BY_ID.has(choice)) return BY_ID.get(choice)!;
  return themeForSport(sportId);
}

export const THEME_OPTIONS = [{ value: "auto", label: "Jeres eget design – ellers sportens eget" }, ...THEMES.map((t) => ({ value: t.id, label: t.name }))];

/** CSS-baggrund for mønsteret (lag på lag af gradienter – ingen billeder). */
export function patternCss(t: SportTheme): string {
  const [a, b, c] = t.bg;
  const base = `linear-gradient(180deg, ${a}, ${b} 55%, ${c})`;
  if (t.bgImage && /^data:image\//.test(t.bgImage)) {
    // Eget baggrundsbillede: let toning i farverne, så tekst og tal kan læses.
    return `linear-gradient(180deg, ${a}66, ${c}99), url("${t.bgImage}") center/cover no-repeat, ${base}`;
  }
  const line = "rgba(255,255,255,.28)";
  switch (t.pattern) {
    case "pitch":
    case "rugby":
      return [
        `linear-gradient(90deg, transparent calc(50% - 1px), ${line} calc(50% - 1px) calc(50% + 1px), transparent calc(50% + 1px))`,
        `radial-gradient(circle at 50% 50%, transparent 46px, ${line} 47px 49px, transparent 50px)`,
        `repeating-linear-gradient(90deg, rgba(255,255,255,.06) 0 70px, transparent 70px 140px)`,
        base,
      ].join(",");
    case "wood":
      return [
        `linear-gradient(90deg, transparent calc(50% - 1px), rgba(255,255,255,.35) calc(50% - 1px) calc(50% + 1px), transparent calc(50% + 1px))`,
        `repeating-linear-gradient(90deg, rgba(0,0,0,.10) 0 2px, transparent 2px 38px)`,
        `repeating-linear-gradient(0deg, rgba(255,255,255,.05) 0 1px, transparent 1px 9px)`,
        base,
      ].join(",");
    case "hall":
      return [`repeating-linear-gradient(90deg, rgba(255,255,255,.07) 0 2px, transparent 2px 120px)`, `linear-gradient(0deg, rgba(0,0,0,.25), transparent 60%)`, base].join(",");
    case "ice":
      return [
        `linear-gradient(90deg, transparent calc(50% - 2px), rgba(214,31,44,.55) calc(50% - 2px) calc(50% + 2px), transparent calc(50% + 2px))`,
        `linear-gradient(90deg, transparent 30%, rgba(29,78,216,.35) 30% calc(30% + 3px), transparent calc(30% + 3px) calc(70% - 3px), rgba(29,78,216,.35) calc(70% - 3px) 70%, transparent 70%)`,
        `repeating-linear-gradient(115deg, rgba(255,255,255,.5) 0 1px, transparent 1px 14px)`,
        base,
      ].join(",");
    case "sand":
      return [`radial-gradient(rgba(0,0,0,.08) 1px, transparent 1.5px) 0 0/7px 7px`, base].join(",");
    case "clay":
    case "grass":
    case "padel":
      return [
        `linear-gradient(90deg, transparent calc(50% - 1px), ${line} calc(50% - 1px) calc(50% + 1px), transparent calc(50% + 1px))`,
        `linear-gradient(0deg, transparent 18%, ${line} 18% calc(18% + 2px), transparent calc(18% + 2px) calc(82% - 2px), ${line} calc(82% - 2px) 82%, transparent 82%)`,
        base,
      ].join(",");
    case "felt":
    case "snooker":
      return [`radial-gradient(120% 140% at 50% 0%, rgba(255,255,255,.14), transparent 60%)`, `repeating-linear-gradient(118deg, rgba(255,255,255,.03) 0 1px, transparent 1px 6px)`, base].join(",");
    case "dartboard":
      return [
        `radial-gradient(circle at 50% 50%, transparent 30px, rgba(225,29,46,.35) 31px 38px, transparent 39px 54px, rgba(22,163,74,.3) 55px 62px, transparent 63px)`,
        `repeating-conic-gradient(from 9deg at 50% 50%, rgba(255,255,255,.05) 0 18deg, transparent 18deg 36deg)`,
        base,
      ].join(",");
    case "lanes":
      return [`repeating-linear-gradient(90deg, rgba(0,0,0,.18) 0 6px, transparent 6px 150px)`, `repeating-linear-gradient(90deg, rgba(255,255,255,.06) 0 1px, transparent 1px 12px)`, base].join(",");
    case "fairway":
      return [`repeating-linear-gradient(100deg, rgba(255,255,255,.07) 0 60px, transparent 60px 120px)`, base].join(",");
    case "checker":
      return [
        `repeating-conic-gradient(rgba(255,255,255,.9) 0 25%, rgba(0,0,0,.9) 0 50%) 0 100%/18px 18px no-repeat`,
        `linear-gradient(0deg, transparent 0, transparent 100%)`,
        `repeating-linear-gradient(135deg, rgba(255,255,255,.03) 0 2px, transparent 2px 10px)`,
        base,
      ].join(",");
    case "road":
      return [`linear-gradient(0deg, transparent calc(50% - 2px), rgba(250,204,21,.6) calc(50% - 2px) calc(50% + 2px), transparent calc(50% + 2px))`, `radial-gradient(rgba(255,255,255,.05) 1px, transparent 1.5px) 0 0/6px 6px`, base].join(",");
    case "track":
      return [`repeating-linear-gradient(0deg, rgba(255,255,255,.35) 0 2px, transparent 2px 22px)`, base].join(",");
    case "water":
      return [
        `repeating-linear-gradient(0deg, transparent 0 26px, rgba(255,255,255,.55) 26px 28px, transparent 28px 30px)`,
        `repeating-linear-gradient(90deg, rgba(255,255,255,.08) 0 20px, transparent 20px 40px)`,
        base,
      ].join(",");
    case "ring":
      return [`linear-gradient(135deg, ${t.accent}55 0 18%, transparent 18% 82%, ${t.accent2}55 82%)`, `repeating-linear-gradient(0deg, rgba(255,255,255,.06) 0 2px, transparent 2px 26px)`, base].join(",");
    case "tatami":
      return [`repeating-linear-gradient(90deg, rgba(0,0,0,.18) 0 2px, transparent 2px 90px)`, `repeating-linear-gradient(0deg, rgba(0,0,0,.12) 0 2px, transparent 2px 45px)`, base].join(",");
    case "chess":
      return [`repeating-conic-gradient(rgba(232,213,181,.10) 0 25%, transparent 0 50%) 0 0/48px 48px`, base].join(",");
    case "neon":
      return [`repeating-linear-gradient(90deg, rgba(168,85,247,.18) 0 1px, transparent 1px 40px)`, `repeating-linear-gradient(0deg, rgba(34,211,238,.14) 0 1px, transparent 1px 40px)`, base].join(",");
    case "quiz":
      return [`radial-gradient(circle at 20% 0%, rgba(250,204,21,.35), transparent 45%)`, `radial-gradient(circle at 80% 100%, rgba(236,72,153,.35), transparent 45%)`, base].join(",");
    default:
      return [`repeating-linear-gradient(118deg, rgba(255,255,255,.03) 0 1px, transparent 1px 8px)`, base].join(",");
  }
}
