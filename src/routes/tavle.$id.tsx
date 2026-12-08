import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { fetchMatch, type MatchView } from "@/lib/sports/api";
import { sportById } from "@/lib/sports/engine";
import { ClockView, ScoreView } from "@/components/sports/match-ui";
import { markActive, pollAllowed } from "@/lib/idle";
import { FitStage, SportScoreboard, type ObsStyle } from "@/components/sports/sport-scoreboard";
import { resolveTheme, type SportTheme } from "@/lib/sports/themes";
import { getMatchDesign } from "@/lib/sports/designs";
import { useStartI18n } from "@/components/language-picker";
import { finishedAt, popupFor } from "@/lib/sports/signals";
import { Fit, SignalPopup, TrackBand, WinnerCard } from "@/components/sports/sport-signals";

/** Enkelte dele som egne browserkilder: kun scoreboardet, kun pop-ups (kort/flag/straffe), kun statusbåndet eller kun vinderen. */
export const PARTS = ["tavle", "besked", "status", "vinder"] as const;
type Part = (typeof PARTS)[number];
type Search = { obs?: number; k?: string; del?: Part };

/** Hvor længe vinderskærmen står efter kampen. */
const WINNER_MS = 20_000;

/** Zoom for pop-ups tegnet i 1920-bredde – mindst 94 % af en smal skærm. */
function useVwZoom() {
  const calc = () => (typeof window === "undefined" ? 1 : Math.max(window.innerWidth / 1920, Math.min(1, (window.innerWidth * 0.94) / 1100)));
  const [k, setK] = useState(calc);
  useEffect(() => {
    const f = () => setK(calc());
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  return k;
}

export const Route = createFileRoute("/tavle/$id")({
  validateSearch: (s: Record<string, unknown>): Search => ({ obs: s.obs ? 1 : undefined, k: typeof s.k === "string" ? s.k : undefined, del: PARTS.includes(s.del as Part) ? (s.del as Part) : undefined }),
  component: LiveBoard,
});

/** Offentlig live-tavle til storskærm – og med ?obs=1 en gennemsigtig overlay til OBS. Opdateres hvert 2. sekund. */
function LiveBoard() {
  const { id } = Route.useParams();
  const { obs: obsQ, k, del } = Route.useSearch();
  const obs = obsQ || del ? 1 : undefined;
  const [m, setM] = useState<MatchView | null>(null);
  const [off, setOff] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const zk = useVwZoom();
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const [err, setErr] = useState("");
  useStartI18n();
  useEffect(() => {
    let stop = false;
    let lastSig = "";
    const tick = () => fetchMatch(id, k).then((x) => { if (!stop) { const sig = JSON.stringify(x.events.length) + x.status; if (sig !== lastSig) { lastSig = sig; markActive(); } setM(x); if (x.serverNow) setOff(x.serverNow - Date.now()); setErr(""); } }).catch((e: Error) => !stop && setErr(e.message));
    void tick();
    const gate = { t: 0 };
    const t = setInterval(() => { if (pollAllowed(gate, true)) void tick(); }, 2000);
    return () => { stop = true; clearInterval(t); };
  }, [id, k]);
  // Klubbens eget design for sportsgrenen (hentes igen hvert minut, så et nyt valg slår igennem i OBS).
  const [own, setOwn] = useState<SportTheme | null>(null);
  useEffect(() => {
    if (!obs) return;
    let stop = false;
    const load = () => getMatchDesign({ data: { id, key: k } }).then((d) => !stop && setOwn(d)).catch(() => {});
    void load();
    const t = setInterval(load, 60_000);
    return () => { stop = true; clearInterval(t); };
  }, [id, k, obs]);
  useEffect(() => {
    if (!obs) return;
    const prev = document.body.style.background;
    document.body.style.background = "transparent";
    document.documentElement.style.background = "transparent";
    return () => { document.body.style.background = prev; };
  }, [obs]);

  if (!m) return <div className={`grid min-h-screen place-items-center ${obs ? "" : "bg-bg text-fg"}`}>{err ? <p className="text-danger">{err}</p> : obs ? null : <p className="text-muted">Henter …</p>}</div>;
  const sport = sportById(m.sportId)!;
  const s = m.summary;
  const t = now + off;
  const popup = popupFor(sport, m.events, s, t);
  const winner = s.status === "finished" && t - finishedAt(m.events) < WINNER_MS;
  const winCard = <WinnerCard s={s} sportName={sport.name} title={m.title} shape={sport.shape} />;
  /** Pop-up, statusbånd og vinder oven på tavlen (samlet visning). */
  const layer = (
    <>
      {popup && !winner ? <div style={{ position: "fixed", left: 0, right: 0, bottom: "5vh", display: "flex", justifyContent: "center", pointerEvents: "none", zIndex: 40 }}><div style={{ zoom: zk }}><SignalPopup p={popup} /></div></div> : null}
      {winner ? <div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none", zIndex: 41 }}><div style={{ zoom: zk }}>{winCard}</div></div> : null}
    </>
  );
  const band = s.track ? <div style={{ display: "flex", justifyContent: "center", marginTop: 12 }}><div style={{ zoom: zk }}><TrackBand t={s.track} /></div></div> : null;

  if (obs) {
    // Originalt scoreboard for sportsgrenen (eller det design, regelsættet har valgt).
    const style: ObsStyle = m.rules.obsStyle === "box" || m.rules.obsStyle === "compact" ? "box" : m.rules.obsStyle === "full" ? "full" : "bar";
    const theme = own ?? resolveTheme(m.sportId, m.rules.obsTheme);
    const board = <SportScoreboard theme={theme} s={s} shape={sport.shape} sportName={sport.name} title={m.title} round={m.round} style={style} showClock={m.rules.obsClock !== false} />;
    // Enkelte dele: fylder hele browserkilden og tegnes skarpt i kildens størrelse.
    if (del === "tavle") return <Fit width={style === "bar" ? 1600 : undefined}>{board}</Fit>;
    if (del === "besked") return popup ? <Fit><SignalPopup p={popup} /></Fit> : null;
    if (del === "status") return s.track ? <Fit><TrackBand t={s.track} /></Fit> : null;
    if (del === "vinder") return winner ? <Fit>{winCard}</Fit> : null;
    return style === "full"
      ? <><FitStage>{board}</FitStage>{s.track ? <div style={{ position: "fixed", top: 12, left: 0, right: 0 }}>{band}</div> : null}{layer}</>
      : <div style={{ padding: 16, background: "transparent" }}>{board}{band}{layer}</div>;
  }

  return (
    <div className="theme-dark grid min-h-screen content-start gap-6 bg-bg p-6 text-fg sm:p-10">
      <header className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <p className="font-display text-xl tracking-widest text-primary">BANDITBOARD LIVE · {sport.emoji} {sport.name.toUpperCase()}</p>
          <h1 className="font-display text-4xl sm:text-6xl">{m.title}</h1>
          <p className="text-muted">{[m.round, m.group, m.ruleLabel].filter(Boolean).join(" · ")}</p>
        </div>
        {s.status === "finished" ? <p className={`rounded-xl px-4 py-2 font-display text-2xl ${m.approved ? "bg-ok/20 text-ok" : "bg-amber-400/20 text-amber-200"}`}>{m.approved ? "Endeligt resultat" : "Foreløbigt resultat"}</p> : null}
      </header>
      {s.track ? <div className="-mb-3">{band}</div> : null}
      <div className="rounded-card border border-line bg-deep p-6"><ScoreView s={s} shape={sport.shape} big showFeed={m.rules.showFeed !== false} /></div>
      {layer}
    </div>
  );
}
