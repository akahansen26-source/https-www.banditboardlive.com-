import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { sportById } from "@/lib/sports/engine";
import { FitStage, SportScoreboard, type ObsStyle } from "@/components/sports/sport-scoreboard";
import { resolveTheme, themeForSport, type SportTheme } from "@/lib/sports/themes";
import { getOwnDesign } from "@/lib/sports/designs";
import type { ScoreLine, Summary } from "@/lib/sports/types";

type Search = { stil?: ObsStyle; tema?: string; bg?: string; design?: string; live?: number };

/** Forhåndsvisning af en sportsgrens originale scoreboard med eksempeldata (bruges i design-vælgeren). */
export const Route = createFileRoute("/tavle/demo/$sportId")({
  head: () => ({ meta: [{ title: "Scoreboard-design · BanditBoard Live" }, { name: "robots", content: "noindex" }] }),
  validateSearch: (s: Record<string, unknown>): Search => ({
    stil: s.stil === "box" || s.stil === "full" ? s.stil : "bar",
    tema: typeof s.tema === "string" ? s.tema.slice(0, 40) : undefined,
    bg: typeof s.bg === "string" ? s.bg.slice(0, 20) : undefined,
    design: typeof s.design === "string" ? s.design.slice(0, 40) : undefined,
    live: s.live ? 1 : undefined,
  }),
  component: DemoBoard,
});

const clock = (min: number, sec = 0) => ({ running: true, elapsedMs: (min * 60 + sec) * 1000, computedAt: Date.now(), limitMs: 0, direction: "up" as const, offsetMin: 0, label: "" });

function sample(sportId: string): { s: Summary; title: string; round: string } {
  const sport = sportById(sportId);
  const fam = sport?.family ?? "custom";
  const base = (scores: ScoreLine[], phase: string, extra: Partial<Summary> = {}): Summary => ({
    status: "live", phase, scores, winnerId: null, draw: false, resultType: "", feed: [], warnings: [], results: [], info: [], ...extra,
  });
  if (sport?.shape === "field") {
    const names = ["Rasmus Hansen", "Katrine Sørensen", "Jonas Madsen", "Line Kristensen", "Mikkel Nielsen", "Sofie Jensen", "Anders Holm", "Emma Lund"];
    const val = (i: number) => fam === "golf" ? `${-4 + i}` : fam === "bowling" ? `${212 - i * 14}` : fam === "attempts" ? `${(7.82 - i * 0.21).toFixed(2)} m` : `${i ? "+" : ""}${i ? (i * 1.37).toFixed(2) : "1:52.34"}`;
    return { s: base(names.map((n, i) => ({ id: `p${i}`, name: n, main: val(i), place: i + 1, active: i === 1 })), fam === "race" ? "Omgang 12 af 20" : "Runde 2", { clock: fam === "race" ? clock(18, 42) : undefined }), title: sport?.name ?? "Konkurrence", round: "Finale" };
  }
  const team = sport?.shape === "team";
  const [a, b] = team ? ["FC Bandit", "Pub United"] : ["Rasmus Hansen", "Katrine Sørensen"];
  const L = (main: [string, string], sub?: [string, string], phase = "", extra: Partial<Summary> = {}) =>
    base([{ id: "a", name: a, main: main[0], sub: sub?.[0], active: true }, { id: "b", name: b, main: main[1], sub: sub?.[1] }], phase, extra);
  const map: Record<string, () => Summary> = {
    teamscore: () => L(["2", "1"], undefined, "2. halvleg", { clock: clock(63, 12) }),
    sets: () => L(["2", "1"], ["21", "18"], "4. sæt"),
    tennis: () => L(["1", "1"], ["6 · 30", "4 · 15"], "3. sæt"),
    x01: () => L(["301", "145"], ["Legs 2", "Legs 1"], "Leg 4", { info: ["Checkout: T20 T15 D16"] }),
    cricket: () => L(["60", "45"], ["15·16·17", "15·20"], "Runde 9"),
    pool: () => L(["5", "3"], undefined, "Race til 7"),
    snooker: () => L(["2", "1"], ["64", "23"], "Frame 4", { info: ["Break: 41"] }),
    chess: () => L(["1", "0"], ["⏱ 4:12", "⏱ 6:03"], "Parti 2"),
    combat: () => L(["2", "1"], undefined, "Runde 3", { clock: clock(1, 47) }),
    esport: () => L(["1", "1"], ["13", "11"], "Map 3"),
  };
  return { s: (map[fam] ?? (() => L(["12", "9"], undefined, "Runde 4")))(), title: sport?.name ?? "Kamp", round: "Semifinale" };
}

function DemoBoard() {
  const { sportId } = Route.useParams();
  const { stil = "bar", tema, bg, design, live } = Route.useSearch();
  const sport = sportById(sportId);
  // Eget design: gemt (?design=id) eller live fra design-editoren på tavlen (?live=1 + postMessage).
  const [own, setOwn] = useState<SportTheme | null>(null);
  useEffect(() => {
    if (!design) return;
    void getOwnDesign({ data: { id: design } }).then((d) => d && setOwn(d)).catch(() => {});
  }, [design]);
  useEffect(() => {
    if (!live) return;
    const on = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const d = e.data as { type?: string; theme?: SportTheme } | null;
      if (d && d.type === "bb-design" && d.theme && typeof d.theme === "object") setOwn({ ...themeForSport(sportId), ...d.theme });
    };
    window.addEventListener("message", on);
    window.parent?.postMessage({ type: "bb-design-ready" }, window.location.origin);
    return () => window.removeEventListener("message", on);
  }, [live, sportId]);
  useEffect(() => {
    document.documentElement.style.background = bg === "dark" ? "#0b0f17" : "transparent";
    document.body.style.background = bg === "dark" ? "#0b0f17" : "transparent";
  }, [bg]);
  if (!sport) return <p style={{ padding: 20 }}>Ukendt sportsgren.</p>;
  const { s, title, round } = sample(sportId);
  const board = <SportScoreboard theme={own ?? resolveTheme(sportId, tema)} s={s} shape={sport.shape} sportName={sport.name} title={title} round={round} style={stil} />;
  return stil === "full" ? <FitStage>{board}</FitStage> : <div style={{ padding: 16 }}>{board}</div>;
}
