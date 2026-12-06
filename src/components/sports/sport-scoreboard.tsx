import { useEffect, useState } from "react";
import type { Summary } from "@/lib/sports/types";
import { fmtClock } from "@/lib/sports/common";
import { patternCss, type SportTheme } from "@/lib/sports/themes";

export type ObsStyle = "bar" | "box" | "full";

type Props = {
  theme: SportTheme;
  s: Summary;
  shape: "team" | "duel" | "field";
  sportName: string;
  title?: string;
  round?: string;
  style: ObsStyle;
  showClock?: boolean;
};

function useTick(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [on]);
  return now;
}

/** Lyst tema (mørk tekst, fx is og sand) → lyse navnefelter. */
const light = (t: SportTheme) => t.text.toLowerCase() !== "#ffffff";

/** Originalt scoreboard pr. sportsgren til OBS/Streamlabs og storskærm. */
export function SportScoreboard({ theme: t, s, shape, sportName, title, round, style, showClock = true }: Props) {
  const now = useTick(Boolean(s.clock?.running));
  const clock = showClock && s.clock ? fmtClock(s.clock, now) : "";
  const duel = shape !== "field" && s.scores.length === 2;
  const panel = light(t) ? "rgba(255,255,255,.55)" : "rgba(0,0,0,.32)";
  const status = s.status === "live" ? "LIVE" : s.status === "finished" ? (s.resultType || "SLUT") : s.phase || "";
  const vars = {
    "--sb-bg": patternCss(t), "--sb-ac": t.accent, "--sb-ac2": t.accent2, "--sb-tx": t.text, "--sb-sub": t.sub,
    "--sb-sbg": t.scoreBg, "--sb-stx": t.scoreText, "--sb-panel": panel,
  } as React.CSSProperties;

  const badge = (big = false) => (
    <div className={`sb-badge ${big ? "big" : ""}`}>
      {t.logo ? <img className="sb-logo" src={t.logo} alt="" /> : <span className="sb-ico" aria-hidden="true">{t.icon}</span>}
      {clock ? <b className="sb-clock">{clock}</b> : null}
      <span className="sb-phase">{s.status === "live" && s.phase ? s.phase : status}</span>
    </div>
  );

  if (!duel) {
    // Feltkonkurrence (løb, cykling, svømning, golf …): rangliste i sportens design.
    const rows = s.scores.slice(0, style === "full" ? 12 : style === "box" ? 5 : 8);
    return (
      <div className={`sb sb-${style} sb-field`} style={vars}>
        <SbStyles />
        <div className="sb-frame">
          <div className="sb-head">{t.logo ? <img className="sb-hlogo" src={t.logo} alt="" /> : <span aria-hidden="true">{t.icon}</span>}<b>{title || sportName}</b>{round ? <em>{round}</em> : null}{clock ? <strong>{clock}</strong> : null}<i>{status}</i></div>
          <ol className="sb-list">
            {rows.map((l, i) => (
              <li key={l.id} className={l.active ? "on" : ""}>
                <span className="sb-pl">{l.place ?? i + 1}</span>
                <span className="sb-nm">{l.name}</span>
                {l.sub ? <span className="sb-sm">{l.sub}</span> : null}
                <span className="sb-sc">{l.main}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    );
  }

  const [a, b] = s.scores;
  const side = (l: typeof a, right: boolean) => (
    <div className={`sb-side ${right ? "r" : ""} ${l.active ? "on" : ""} ${s.winnerId === l.id ? "won" : ""}`}>
      <span className="sb-dot" style={{ background: right ? t.accent2 : t.accent }} />
      <span className="sb-name">{l.name}</span>
      {l.sub ? <span className="sb-sub">{l.sub}</span> : null}
    </div>
  );
  return (
    <div className={`sb sb-${style}`} style={vars}>
      <SbStyles />
      <div className="sb-frame">
        {style === "full" ? <div className="sb-title"><b>{title || sportName}</b>{round ? <em>{round}</em> : null}</div> : null}
        <div className="sb-row">
          {side(a, false)}
          <div className="sb-score"><b>{a.main}</b></div>
          {badge(style === "full")}
          <div className="sb-score"><b>{b.main}</b></div>
          {side(b, true)}
        </div>
        {s.info.length && style !== "box" ? <div className="sb-info">{s.info.slice(0, 2).join("  ·  ")}</div> : null}
      </div>
    </div>
  );
}

/** Stilarter (kun én gang pr. side). */
function SbStyles() {
  return (
    <style>{`
.sb{--r:14px;font-family:var(--font-display,inherit);color:var(--sb-tx)}
.sb-frame{position:relative;background:var(--sb-bg);border:3px solid var(--sb-ac);border-radius:var(--r);box-shadow:0 10px 30px rgba(0,0,0,.45),inset 0 0 0 2px rgba(255,255,255,.08);overflow:hidden}
.sb-row{display:grid;grid-template-columns:1fr auto auto auto 1fr;align-items:stretch}
.sb-side{display:flex;align-items:center;gap:12px;padding:10px 18px;background:var(--sb-panel);min-width:0}
.sb-side.r{flex-direction:row-reverse;text-align:right}
.sb-side.on .sb-name{text-decoration:underline;text-decoration-color:var(--sb-ac);text-underline-offset:6px;text-decoration-thickness:3px}
.sb-side.won .sb-name::after{content:" 🏆"}
.sb-dot{width:12px;align-self:stretch;border-radius:6px;flex:none}
.sb-name{font-size:30px;font-weight:800;letter-spacing:.02em;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sb-sub{margin-left:auto;font-size:18px;color:var(--sb-sub);white-space:nowrap}
.sb-side.r .sb-sub{margin-left:0;margin-right:auto}
.sb-score{display:grid;place-items:center;min-width:86px;padding:0 14px;background:var(--sb-sbg);color:var(--sb-stx);border-left:2px solid var(--sb-ac);border-right:2px solid var(--sb-ac)}
.sb-score b{font-size:46px;font-weight:900;font-variant-numeric:tabular-nums;line-height:1}
.sb-badge{display:grid;justify-items:center;align-content:center;gap:2px;min-width:130px;padding:6px 14px;background:linear-gradient(180deg,rgba(0,0,0,.15),rgba(0,0,0,.45));color:#fff}
.sb-ico{font-size:26px;line-height:1}
.sb-logo{height:30px;max-width:110px;object-fit:contain}.sb-hlogo{height:30px;max-width:120px;object-fit:contain}
.sb-box .sb-logo{height:22px}.sb-badge.big .sb-logo{height:110px;max-width:300px}.sb-full .sb-hlogo{height:60px;max-width:220px}
.sb-clock{font-size:26px;font-variant-numeric:tabular-nums;line-height:1}
.sb-phase{font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:var(--sb-ac2)}
.sb-info{padding:4px 16px;font-size:16px;background:rgba(0,0,0,.45);color:#fff;text-align:center}
/* smal scorebar (forhåndsvisning, telefon) */
@media (max-width:760px){.sb-bar .sb-name{font-size:18px}.sb-bar .sb-side{padding:8px 10px;gap:8px}.sb-bar .sb-score{min-width:52px;padding:0 8px}.sb-bar .sb-score b{font-size:30px}.sb-bar .sb-badge{min-width:84px;padding:4px 8px}.sb-bar .sb-clock{font-size:18px}.sb-bar .sb-ico{font-size:18px}.sb-bar .sb-logo{height:22px}.sb-bar .sb-phase{font-size:10px}.sb-bar .sb-sub{font-size:13px}.sb-bar .sb-dot{width:8px}}
/* boks i hjørnet */
.sb-box{display:inline-block}
.sb-box .sb-row{grid-template-columns:auto auto auto auto auto}
.sb-box .sb-name{font-size:20px;max-width:13ch}
.sb-box .sb-score{min-width:56px}.sb-box .sb-score b{font-size:30px}
.sb-box .sb-badge{min-width:84px}.sb-box .sb-clock{font-size:18px}.sb-box .sb-ico{font-size:18px}
.sb-box .sb-sub{display:none}
/* fuld tavle 1920×1080 */
.sb-full{width:1920px;height:1080px;display:grid;place-items:center;background:var(--sb-bg)}
.sb-full .sb-frame{width:1800px;border-width:8px;--r:32px}
.sb-full .sb-title{display:flex;gap:24px;align-items:baseline;justify-content:center;padding:22px;background:rgba(0,0,0,.35);color:#fff}
.sb-full .sb-title b{font-size:72px;text-transform:uppercase}.sb-full .sb-title em{font-size:44px;color:var(--sb-ac2);font-style:normal}
.sb-full .sb-side{flex-direction:column;justify-content:center;gap:10px;padding:70px 30px;text-align:center}
.sb-full .sb-side.r{flex-direction:column}
.sb-full .sb-dot{width:100%;height:12px;align-self:auto}
.sb-full .sb-name{font-size:66px;white-space:normal;overflow-wrap:anywhere;line-height:1.1}
.sb-full .sb-sub,.sb-full .sb-side.r .sb-sub{margin:0;font-size:44px}
.sb-full .sb-score{min-width:290px}.sb-full .sb-score b{font-size:260px}
.sb-badge.big{min-width:300px}.sb-badge.big .sb-ico{font-size:110px}.sb-badge.big .sb-clock{font-size:84px}.sb-badge.big .sb-phase{font-size:32px}
.sb-full .sb-info{font-size:40px;padding:16px}
/* rangliste */
.sb-field .sb-frame{min-width:520px}
.sb-head{display:flex;align-items:center;gap:12px;padding:10px 16px;background:rgba(0,0,0,.45);color:#fff;font-size:22px}
.sb-head b{text-transform:uppercase;letter-spacing:.03em}.sb-head em{font-style:normal;color:var(--sb-ac2)}
.sb-head strong{margin-left:auto;font-variant-numeric:tabular-nums}.sb-head i{font-style:normal;font-size:13px;letter-spacing:.14em;color:var(--sb-ac)}
.sb-list{list-style:none;margin:0;padding:6px 0}
.sb-list li{display:grid;grid-template-columns:48px 1fr auto auto;gap:12px;align-items:center;padding:6px 16px;background:var(--sb-panel);margin:3px 8px;border-radius:8px;font-size:24px}
.sb-list li.on{outline:3px solid var(--sb-ac)}
.sb-pl{display:grid;place-items:center;height:36px;border-radius:8px;background:var(--sb-ac);color:#111;font-weight:900}
.sb-nm{font-weight:800;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sb-sm{color:var(--sb-sub);font-size:18px}
.sb-sc{min-width:90px;text-align:right;font-weight:900;font-variant-numeric:tabular-nums;padding:2px 10px;border-radius:8px;background:var(--sb-sbg);color:var(--sb-stx)}
.sb-full.sb-field .sb-frame{width:1600px}.sb-full .sb-head{font-size:52px;padding:22px 32px}.sb-full .sb-head i{font-size:24px}.sb-full .sb-list li{font-size:50px;padding:10px 30px;grid-template-columns:80px 1fr auto auto}.sb-full .sb-pl{height:66px}.sb-full .sb-sc{min-width:200px}
`}</style>
  );
}

/** Skalerer 1920×1080-tavlen, så den fylder vinduet (storskærm / OBS-browserkilde i anden størrelse). */
export function FitStage({ children }: { children: React.ReactNode }) {
  const [f, setF] = useState({ k: 0.5, x: 0, y: 0 });
  useEffect(() => {
    const fit = () => {
      const k = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
      setF({ k, x: (window.innerWidth - 1920 * k) / 2, y: (window.innerHeight - 1080 * k) / 2 });
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return (
    <div style={{ position: "fixed", inset: 0, overflow: "hidden" }}>
      <div style={{ width: 1920, height: 1080, transformOrigin: "0 0", transform: `translate(${f.x}px, ${f.y}px) scale(${f.k})` }}>{children}</div>
    </div>
  );
}
