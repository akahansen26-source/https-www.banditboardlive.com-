/**
 * Pop-ups på tavle, storskærm og OBS: kort (gult/rødt/blåt …), flag (motorsport, atletik)
 * og beskeder – samt statusbånd (safety car, VAR-tjek) og vinderskærm.
 * Alt er tegnet i faste pixelmål og skaleres med <Fit>, så det står skarpt i enhver størrelse.
 */
import { useLayoutEffect, useRef } from "react";
import type { Popup, SignalPattern, SignalVisual } from "@/lib/sports/signals";
import type { Summary } from "@/lib/sports/types";

/** Mørke farver (sort flag) får en lys kant, så rammen kan ses. */
function edge(c: string, c2?: string): string {
  const lum = (h: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(h); if (!m) return 1; const n = parseInt(m[1], 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
  return lum(c) > 0.25 ? c : c2 && lum(c2) > 0.25 ? c2 : "#cbd5e1";
}

type Look = { visual: SignalVisual | string; pattern?: SignalPattern | string; color: string; color2?: string; emoji: string };

/** Mønstret flade til kort og flag. */
function fill(l: Look): string {
  const c = l.color, d = l.color2 ?? "#111";
  switch (l.pattern) {
    case "chequered": return `repeating-conic-gradient(#111 0 25%, #fff 0 50%) 0 0 / 25% 33.4%`;
    case "disc": return `radial-gradient(circle at 50% 50%, ${d} 0 26%, transparent 27%), ${c}`;
    case "diag": return `linear-gradient(135deg, ${d} 0 50%, ${c} 50% 100%)`;
    case "stripes": return `repeating-linear-gradient(90deg, ${c} 0 16.6%, ${d} 16.6% 33.3%)`;
    case "split": return `linear-gradient(135deg, ${c} 0 50%, ${d} 50% 100%)`;
    default: return c;
  }
}

/** Grafikken: et kort, et vajende flag eller et ikon i en farvet cirkel. */
export function SignalGraphic({ look, size = 150 }: { look: Look; size?: number }) {
  if (look.visual === "card") {
    const two = look.pattern === "double";
    const one = (bg: string, rot: number, x = 0) => (
      <span className="sg-card" style={{ background: bg, width: size * 0.68, height: size * 0.92, transform: `translateX(${x}px) rotate(${rot}deg)` }} />
    );
    return <span className="sg-gfx" style={{ width: size, height: size }}>{two ? <>{one(look.color2 ?? "#ffd400", -14, -size * 0.14)}{one(look.color, 8, size * 0.14)}</> : one(fill(look), -8)}</span>;
  }
  if (look.visual === "flag") {
    const two = look.pattern === "double";
    const one = (k: number) => (
      <span key={k} className="sg-flagw" style={{ marginLeft: k ? -size * 0.25 : 0 }}>
        <span className="sg-pole" style={{ height: size * 0.95 }} />
        <span className="sg-cloth" style={{ background: fill({ ...look, pattern: two ? "solid" : look.pattern }), width: size * 0.78, height: size * 0.55, animationDelay: `${k * 0.25}s` }} />
      </span>
    );
    return <span className="sg-gfx" style={{ width: size * (two ? 1.3 : 1), height: size }}>{two ? [one(0), one(1)] : one(0)}</span>;
  }
  if (look.pattern === "sc" || look.pattern === "vsc") return <span className="sg-gfx" style={{ width: size, height: size }}><span className="sg-sc" style={{ fontSize: size * 0.32 }}>{look.pattern === "sc" ? "SC" : "VSC"}</span></span>;
  return <span className="sg-gfx" style={{ width: size, height: size }}><span className="sg-ico" style={{ background: look.color, width: size * 0.86, height: size * 0.86, fontSize: size * 0.46 }}>{look.emoji}</span></span>;
}

/** Den store pop-up (bredde 1100 px i designmål). */
export function SignalPopup({ p }: { p: Popup }) {
  return (
    <div className="sg-pop" key={p.key} style={{ ["--sg" as string]: edge(p.color, p.color2) }}>
      <SignalStyles />
      <SignalGraphic look={p} />
      <div className="sg-txt">
        <b>{p.title}</b>
        {p.sub ? <span>{p.sub}</span> : null}
      </div>
    </div>
  );
}

/** Statusbånd, der bliver stående (gult flag, safety car, VAR-tjek …). */
export function TrackBand({ t }: { t: NonNullable<Summary["track"]> }) {
  return (
    <div className="sg-band" style={{ ["--sg" as string]: edge(t.color, t.color2) }}>
      <SignalStyles />
      <SignalGraphic look={{ visual: t.visual, pattern: t.pattern, color: t.color, color2: t.color2, emoji: t.emoji }} size={64} />
      <b>{t.label}</b>
      {t.note ? <span className="sg-note">{t.note}</span> : null}
    </div>
  );
}

/** Vinderskærm efter kampen (duel: vinder + resultat · felt: top 3). */
export function WinnerCard({ s, sportName, title, shape }: { s: Summary; sportName: string; title?: string; shape: "team" | "duel" | "field" }) {
  const duel = shape !== "field" && s.scores.length === 2;
  const win = s.scores.find((x) => x.id === s.winnerId);
  const top = s.scores.filter((x) => x.place && x.place <= 3).sort((a, b) => (a.place ?? 9) - (b.place ?? 9)).slice(0, 3);
  const podium = top.length ? top : s.scores.slice(0, 3);
  const medal = ["🥇", "🥈", "🥉"];
  return (
    <div className="sg-win">
      <SignalStyles />
      {Array.from({ length: 28 }, (_, i) => <i key={i} className="sg-conf" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.35}s`, background: ["#ffd400", "#e10600", "#16a34a", "#1e6fff", "#fff"][i % 5] }} />)}
      <p className="sg-wsub">{[sportName, title].filter(Boolean).join(" · ")}</p>
      {duel ? (
        <>
          <p className="sg-wtrophy">{s.draw ? "🤝" : "🏆"}</p>
          <h2>{s.draw ? "Uafgjort" : win ? `${win.name} vinder!` : "Kampen er slut"}</h2>
          <p className="sg-wscore">{s.scores[0].name} <b>{s.scores[0].main} – {s.scores[1].main}</b> {s.scores[1].name}</p>
          {s.resultType ? <p className="sg-wsub">{s.resultType}</p> : null}
        </>
      ) : (
        <>
          <h2>Resultat</h2>
          <ol className="sg-pod">
            {podium.map((x, i) => <li key={x.id} className={`p${i + 1}`}><span>{medal[i]}</span><b>{x.name}</b><em>{x.main}</em></li>)}
          </ol>
        </>
      )}
    </div>
  );
}

/**
 * Tegner indholdet i designstørrelse og zoomer det, så det fylder vinduet/browserkilden.
 * CSS zoom tegner teksten på ny i den endelige størrelse – derfor skarpt (modsat transform: scale).
 */
export function Fit({ children, width }: { children: React.ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  // Måles efter hver tegning (indholdet kan skifte størrelse), ved vinduesstørrelse og jævnligt (billeder der indlæses).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.zoom = "1";
      const w = el.offsetWidth, h = el.offsetHeight;
      if (w && h) el.style.zoom = String(Math.min(window.innerWidth / w, window.innerHeight / h));
    };
    fit();
    window.addEventListener("resize", fit);
    const t = window.setInterval(fit, 2000);
    return () => { window.removeEventListener("resize", fit); window.clearInterval(t); };
  });
  return (
    <div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", overflow: "hidden" }}>
      <div ref={ref} style={{ display: "inline-block", width }}>{children}</div>
    </div>
  );
}

function SignalStyles() {
  return (
    <style>{`
.sg-gfx{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none}
.sg-card{position:absolute;border-radius:10px;box-shadow:0 8px 22px rgba(0,0,0,.5),inset 0 0 0 3px rgba(255,255,255,.35)}
.sg-flagw{position:relative;display:inline-block;width:78%;height:95%}
.sg-pole{position:absolute;left:6%;top:2%;width:6px;border-radius:3px;background:linear-gradient(90deg,#999,#eee,#888)}
.sg-cloth{position:absolute;left:calc(6% + 6px);top:4%;border-radius:2px 6px 6px 2px;box-shadow:0 6px 16px rgba(0,0,0,.45),inset 0 0 0 2px rgba(0,0,0,.15);transform-origin:0 50%;animation:sgwave 1.1s ease-in-out infinite alternate}
@keyframes sgwave{from{transform:skewY(-4deg) scaleX(1)}to{transform:skewY(4deg) scaleX(.94)}}
.sg-ico{display:grid;place-items:center;border-radius:50%;box-shadow:0 8px 22px rgba(0,0,0,.45),inset 0 0 0 4px rgba(255,255,255,.3)}
.sg-sc{display:grid;place-items:center;width:86%;aspect-ratio:1.5;border-radius:12px;background:#ffd400;color:#111;font-weight:900;box-shadow:0 8px 22px rgba(0,0,0,.45)}
.sg-pop{display:flex;align-items:center;gap:30px;width:1100px;box-sizing:border-box;padding:26px 40px 26px 30px;border-radius:26px;background:linear-gradient(180deg,#1c2433,#0d121b);border:5px solid var(--sg);box-shadow:0 18px 50px rgba(0,0,0,.6);color:#fff;font-family:var(--font-display,system-ui,sans-serif);animation:sgpop .5s cubic-bezier(.2,1.5,.4,1)}
@keyframes sgpop{from{transform:scale(.4) translateY(40px);opacity:0}to{transform:none;opacity:1}}
.sg-txt{display:grid;gap:6px;min-width:0}
.sg-txt b{font-size:72px;line-height:1;font-weight:900;text-transform:uppercase;letter-spacing:.01em}
.sg-txt span{font-size:36px;color:#dbe3f0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sg-band{display:flex;align-items:center;gap:18px;width:1100px;box-sizing:border-box;padding:8px 26px;border-radius:16px;background:#0d121b;border:4px solid var(--sg);color:#fff;font-family:var(--font-display,system-ui,sans-serif);box-shadow:0 10px 30px rgba(0,0,0,.5);animation:sgpulse 1.6s ease-in-out infinite}
.sg-band b{font-size:40px;font-weight:900;text-transform:uppercase;letter-spacing:.04em}
.sg-band .sg-note{margin-left:auto;font-size:28px;color:#dbe3f0}
@keyframes sgpulse{50%{box-shadow:0 0 0 6px color-mix(in srgb,var(--sg) 45%,transparent),0 10px 30px rgba(0,0,0,.5)}}
.sg-win{position:relative;overflow:hidden;width:1100px;box-sizing:border-box;padding:40px 50px 50px;border-radius:30px;text-align:center;color:#fff;background:linear-gradient(180deg,#2a2412,#0d121b 60%);border:5px solid #ffd24a;box-shadow:0 18px 50px rgba(0,0,0,.6);font-family:var(--font-display,system-ui,sans-serif);animation:sgpop .6s cubic-bezier(.2,1.5,.4,1)}
.sg-win h2{margin:6px 0 10px;font-size:76px;line-height:1.05;font-weight:900}
.sg-wsub{margin:0;font-size:26px;letter-spacing:.12em;text-transform:uppercase;color:#cbd5e1}
.sg-wtrophy{margin:0;font-size:120px;line-height:1}
.sg-wscore{margin:8px 0;font-size:40px}.sg-wscore b{display:inline-block;margin:0 18px;padding:4px 22px;border-radius:14px;background:#ffd24a;color:#111;font-size:60px;font-variant-numeric:tabular-nums}
.sg-pod{list-style:none;margin:20px 0 0;padding:0;display:grid;gap:12px}
.sg-pod li{display:grid;grid-template-columns:80px 1fr auto;align-items:center;gap:18px;padding:12px 24px;border-radius:16px;background:rgba(255,255,255,.08);font-size:44px;text-align:left}
.sg-pod li.p1{background:rgba(255,210,74,.22);font-size:54px}
.sg-pod li span{font-size:60px}.sg-pod li b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sg-pod li em{font-style:normal;font-weight:900;font-variant-numeric:tabular-nums}
.sg-conf{position:absolute;top:-20px;width:14px;height:22px;border-radius:3px;animation:sgfall 3.2s linear infinite}
@keyframes sgfall{to{transform:translateY(760px) rotate(540deg)}}
@media (prefers-reduced-motion:reduce){.sg-cloth,.sg-band,.sg-pop,.sg-win,.sg-conf{animation:none}}
`}</style>
  );
}
