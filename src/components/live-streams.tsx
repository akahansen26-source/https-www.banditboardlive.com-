import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { SPORTS } from "@/lib/sports/catalog";
import { pollAllowed } from "@/lib/idle";
import {
  LIVE_COUNTRIES, channelUrl, countryOf, embedUrl, platformColor, platformLabel,
  type LiveChannel, type LiveEvent, type LiveOverview,
} from "@/lib/live-shared";

const sportOf = (id: string) => SPORTS.find((s) => s.id === id);
const MAX_WATCH = 4;

type Watch = { key: string; title: string; src: string; href: string; platform: string };

function since(iso: string | null) {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} t ${m % 60} min`;
}

function PlatformTag({ p }: { p: string }) {
  return <span className="rounded-md px-2 py-0.5 text-xs font-bold uppercase tracking-wide" style={{ background: platformColor(p), color: p === "kick" ? "#0b0b0b" : "#fff" }}>{platformLabel(p)}</span>;
}

function Player({ w, onClose, big }: { w: Watch; onClose: () => void; big: boolean }) {
  return (
    <figure className="overflow-hidden rounded-2xl border border-line bg-black shadow-xl">
      <div className="relative aspect-video w-full">
        <iframe src={w.src} title={w.title} className="absolute inset-0 size-full" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
      </div>
      <figcaption className="flex items-center gap-2 bg-surface px-3 py-2 text-sm">
        <PlatformTag p={w.platform} />
        <b className={`min-w-0 flex-1 truncate ${big ? "text-base" : ""}`}>{w.title}</b>
        <a href={w.href} target="_blank" rel="noopener noreferrer" className="text-muted hover:text-fg">Åbn ↗</a>
        <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-muted hover:bg-surface-2 hover:text-fg" aria-label="Luk afspilleren">✕</button>
      </figcaption>
    </figure>
  );
}

/** Livestreams fra klubber og pubber – filtrer på land, region og sportsgren, og se op til 4 på én gang. */
export function LiveStreams() {
  const [data, setData] = useState<LiveOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [country, setCountry] = useState("");
  const [region, setRegion] = useState("");
  const [sport, setSport] = useState("");
  const [watch, setWatch] = useState<Watch[]>([]);
  const [host, setHost] = useState("");
  const refreshing = useRef(false);
  const playersRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHost(window.location.hostname);
    let stop = false;
    const load = async () => {
      try {
        const r = await fetch("/api/live", { cache: "no-store" });
        const j = (await r.json()) as LiveOverview & { error?: boolean };
        if (stop) return;
        if (!r.ok || j.error) throw new Error("fejl");
        setData(j);
        setFailed(false);
        // Er status mere end 90 sek. gammel, beder vi serveren tjekke platformene og henter igen bagefter.
        if (j.stale && !refreshing.current) {
          refreshing.current = true;
          fetch("/api/live/refresh", { method: "POST" })
            .then((x) => x.json() as Promise<{ checked?: number }>)
            .then((x) => { if (!stop && x.checked) void load(); })
            .catch(() => undefined)
            .finally(() => { refreshing.current = false; });
        }
      } catch {
        if (!stop) setFailed(true);
      }
    };
    void load();
    const gate = { t: 0 };
    const t = setInterval(() => { if (pollAllowed(gate, false)) void load(); }, 60_000);
    return () => { stop = true; clearInterval(t); };
  }, []);

  const channels = data?.channels ?? [];
  const countries = useMemo(() => LIVE_COUNTRIES.filter((c) => channels.some((x) => x.country === c.id)), [channels]);
  const regions = useMemo(() => [...new Set(channels.filter((x) => !country || x.country === country).map((x) => x.region).filter(Boolean))].sort(), [channels, country]);
  const sports = useMemo(() => [...new Set(channels.map((x) => x.sportId).filter(Boolean))].map((id) => sportOf(id)).filter(Boolean) as (typeof SPORTS)[number][], [channels]);
  const shown = channels.filter((x) => (!country || x.country === country) && (!region || x.region === region) && (!sport || x.sportId === sport));
  const live = shown.filter((x) => x.live);
  const offline = shown.filter((x) => !x.live);
  const evLive = (data?.events ?? []).filter((e) => e.live && e.stream);
  const evSoon = (data?.events ?? []).filter((e) => !e.live);

  const open = (w: Watch) => {
    setWatch((cur) => (cur.some((x) => x.key === w.key) ? cur : [...cur, w].slice(-MAX_WATCH)));
    requestAnimationFrame(() => playersRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const watchChannel = (c: LiveChannel) => {
    const src = embedUrl(c, host);
    if (!src) { window.open(channelUrl(c), "_blank", "noopener"); return; }
    open({ key: c.id, title: c.title || c.venue || c.handle, src, href: channelUrl(c), platform: c.platform });
  };
  const watchEvent = (e: LiveEvent) => {
    if (!e.stream) return;
    const src = embedUrl(e.stream, host);
    if (!src) { window.open(e.stream.url, "_blank", "noopener"); return; }
    open({ key: "ev-" + e.id, title: e.title, src, href: e.stream.url, platform: e.stream.platform });
  };
  const watching = (key: string) => watch.some((w) => w.key === key);

  const sel = "min-h-11 rounded-xl border border-line bg-surface px-3 text-sm";
  return (
    <section className="mt-8 grid gap-6" aria-labelledby="streams-h">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="streams-h" className="font-display text-4xl">Livestreams</h2>
          <p className="text-muted">Klubber og pubber, der sender live på YouTube, Twitch og Kick – samlet ét sted.</p>
        </div>
        <Link to="/live/kanaler" className="inline-flex min-h-11 items-center rounded-xl border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2">+ Tilføj jeres kanal</Link>
      </div>

      {channels.length > 0 ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer livestreams">
          <select className={sel} value={country} onChange={(e) => { setCountry(e.target.value); setRegion(""); }} aria-label="Land">
            <option value="">🌍 Alle lande</option>
            {countries.map((c) => <option key={c.id} value={c.id}>{c.flag} {c.label}</option>)}
          </select>
          {regions.length ? (
            <select className={sel} value={region} onChange={(e) => setRegion(e.target.value)} aria-label="Region">
              <option value="">Alle regioner</option>
              {regions.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          ) : null}
          {sports.length ? (
            <select className={sel} value={sport} onChange={(e) => setSport(e.target.value)} aria-label="Sportsgren">
              <option value="">Alle sportsgrene</option>
              {sports.map((s) => <option key={s.id} value={s.id}>{s.emoji} {s.name}</option>)}
            </select>
          ) : null}
          {country || region || sport ? <button type="button" className="min-h-11 rounded-xl px-3 text-sm text-muted hover:text-fg" onClick={() => { setCountry(""); setRegion(""); setSport(""); }}>Nulstil</button> : null}
        </div>
      ) : null}

      <div ref={playersRef} className="scroll-mt-24">
        {watch.length ? (
          <div className={`grid gap-4 ${watch.length > 1 ? "md:grid-cols-2" : ""}`}>
            {watch.map((w) => <Player key={w.key} w={w} big={watch.length === 1} onClose={() => setWatch((c) => c.filter((x) => x.key !== w.key))} />)}
          </div>
        ) : null}
        {watch.length > 1 ? <p className="mt-2 text-sm text-muted">Lyden er slået fra fra start – tryk på lydikonet i den stream, du vil høre. Du kan se op til {MAX_WATCH} på én gang.</p> : null}
      </div>

      {data === null && !failed ? <div className="h-32 animate-pulse rounded-card bg-surface-2" /> : null}
      {failed ? <p className="rounded-xl border border-danger/40 bg-surface px-4 py-3 text-sm text-danger">Livestreams kunne ikke hentes lige nu. Prøv igen om lidt.</p> : null}

      {data && (live.length || evLive.length) ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {evLive.map((e) => (
            <article key={e.id} className="overflow-hidden rounded-2xl border border-line bg-surface">
              <button type="button" onClick={() => watchEvent(e)} className="relative grid aspect-video w-full place-items-center bg-gradient-to-br from-[#1b2a4a] to-[#0b1120] text-6xl" aria-label={`Se ${e.title}`}>
                <span aria-hidden="true">🏆</span>
                <span className="absolute left-3 top-3 rounded-md bg-danger px-2 py-0.5 text-xs font-bold text-white">● LIVE</span>
                {watching("ev-" + e.id) ? <span className="absolute inset-0 grid place-items-center bg-black/50 text-base font-semibold text-white">Vises ovenfor</span> : null}
              </button>
              <div className="grid gap-1 p-3">
                <div className="flex items-center gap-2">{e.stream ? <PlatformTag p={e.stream.platform} /> : null}<span className="text-xs text-muted">Begivenhed</span></div>
                <Link to="/begivenheder/$id" params={{ id: e.id }} search={{}} className="font-semibold hover:underline">{e.title}</Link>
                {e.location ? <p className="text-sm text-muted">{e.location}</p> : null}
              </div>
            </article>
          ))}
          {live.map((c) => <ChannelCard key={c.id} c={c} onWatch={() => watchChannel(c)} watching={watching(c.id)} />)}
        </div>
      ) : null}

      {data && !live.length && !evLive.length ? (
        <div className="rounded-card border border-line bg-surface p-6">
          <h3 className="font-display text-2xl">{channels.length ? "Ingen sender lige nu" : "Ingen kanaler endnu"}</h3>
          <p className="mt-1 text-muted">
            {channels.length ? "Når en klub går live, dukker streamen op her af sig selv." : "Sender jeres klub eller pub live fra OBS eller Streamlabs til YouTube, Twitch eller Kick? Tilføj kanalen, så kan alle se med her."}
          </p>
        </div>
      ) : null}

      {evSoon.length ? (
        <div>
          <h3 className="font-display text-2xl">Kommer snart</h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {evSoon.slice(0, 8).map((e) => (
              <li key={e.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2">
                <span className="grid min-w-14 place-items-center rounded-lg bg-surface-2 px-2 py-1 text-center text-xs leading-tight">
                  <b className="text-lg">{new Date(e.startsAt).toLocaleDateString("da-DK", { day: "numeric", timeZone: "Europe/Copenhagen" })}</b>
                  {new Date(e.startsAt).toLocaleDateString("da-DK", { month: "short", timeZone: "Europe/Copenhagen" })}
                </span>
                <div className="min-w-0 flex-1">
                  <Link to="/begivenheder/$id" params={{ id: e.id }} search={{}} className="block truncate font-semibold hover:underline">{e.title}</Link>
                  <p className="truncate text-sm text-muted">kl. {new Date(e.startsAt).toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Copenhagen" })}{e.location ? ` · ${e.location}` : ""}</p>
                </div>
                {e.stream ? <PlatformTag p={e.stream.platform} /> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {offline.length ? (
        <details className="rounded-2xl border border-line bg-surface p-4">
          <summary className="cursor-pointer font-semibold">Kanaler, der ikke sender lige nu ({offline.length})</summary>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {offline.map((c) => {
              const sp = sportOf(c.sportId);
              const co = countryOf(c.country);
              return (
                <li key={c.id} className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm">
                  <span aria-hidden="true" className="text-xl">{sp?.emoji ?? "📺"}</span>
                  <div className="min-w-0 flex-1">
                    <b className="block truncate">{c.title || c.venue || c.handle}</b>
                    <span className="block truncate text-muted">{co.flag} {[c.region, c.venue && c.title ? c.venue : ""].filter(Boolean).join(" · ") || co.label}</span>
                  </div>
                  <PlatformTag p={c.platform} />
                  <a href={channelUrl(c)} target="_blank" rel="noopener noreferrer" className="text-muted hover:text-fg" aria-label="Åbn kanalen">↗</a>
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function ChannelCard({ c, onWatch, watching }: { c: LiveChannel; onWatch: () => void; watching: boolean }) {
  const sp = sportOf(c.sportId);
  const co = countryOf(c.country);
  const [imgOk, setImgOk] = useState(true);
  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface">
      <button type="button" onClick={onWatch} className="relative grid aspect-video w-full place-items-center overflow-hidden bg-gradient-to-br from-[#1b2a4a] to-[#0b1120] text-6xl" aria-label={`Se ${c.title || c.handle}`}>
        {c.thumbnail && imgOk ? <img src={c.thumbnail} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" onError={() => setImgOk(false)} /> : <span aria-hidden="true">{sp?.emoji ?? "📺"}</span>}
        <span className="absolute left-3 top-3 rounded-md bg-danger px-2 py-0.5 text-xs font-bold text-white">● LIVE</span>
        {c.viewers != null ? <span className="absolute bottom-3 left-3 rounded-md bg-black/70 px-2 py-0.5 text-xs text-white">👁 {c.viewers.toLocaleString("da-DK")}</span> : null}
        {c.liveSince ? <span className="absolute bottom-3 right-3 rounded-md bg-black/70 px-2 py-0.5 text-xs text-white">{since(c.liveSince)}</span> : null}
        <span className={`absolute inset-0 grid place-items-center text-base font-semibold text-white transition ${watching ? "bg-black/55" : "bg-black/0 opacity-0 hover:bg-black/40 hover:opacity-100"}`}>{watching ? "Vises ovenfor" : "▶ Se her"}</span>
      </button>
      <div className="grid gap-1 p-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <PlatformTag p={c.platform} />
          <span>{co.flag} {c.region || co.label}</span>
          {sp ? <span>{sp.emoji} {sp.name}</span> : null}
        </div>
        <b className="truncate">{c.title || c.venue || c.handle}</b>
        {c.liveTitle ? <p className="line-clamp-2 text-sm text-muted">{c.liveTitle}</p> : c.venue && c.title ? <p className="text-sm text-muted">{c.venue}</p> : null}
      </div>
    </article>
  );
}
