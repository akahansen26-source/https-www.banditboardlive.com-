import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { SiteShell } from "@/components/site-shell";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { SPORTS } from "@/lib/sports/catalog";
import { deleteChannel, getMyChannels, saveChannel, setChannelHidden, setManualLive } from "@/lib/live";
import { LIVE_COUNTRIES, channelUrl, countryOf, parseChannel, platformColor, platformLabel, type LiveChannel } from "@/lib/live-shared";

export const Route = createFileRoute("/live_/kanaler")({
  head: () => ({ meta: [{ title: "Livestream-kanaler · BanditBoard Live" }, { name: "robots", content: "noindex" }] }),
  component: ChannelsPage,
});

const input = "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-base text-fg outline-none focus-visible:border-primary";
const btnPrimary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-fg disabled:opacity-60";
const btnGhost = "inline-flex min-h-10 items-center gap-2 rounded-xl border border-line px-3 text-sm font-semibold hover:border-primary disabled:opacity-60";

type Form = { id: string; url: string; title: string; venue: string; country: string; region: string; sportId: string };
const EMPTY: Form = { id: "", url: "", title: "", venue: "", country: "DK", region: "", sportId: "" };

function F({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="font-semibold">{label}</span>
      {children}
      {hint ? <span className="text-muted">{hint}</span> : null}
    </label>
  );
}

const errText = (e: unknown) => {
  const m = (e as Error)?.message || "";
  return m && !/^\s*[{[]/.test(m) && m.length < 300 ? m : "Det gik galt – prøv igen.";
};

function ChannelsPage() {
  const { user, isPending } = useCurrentUserState();
  const [data, setData] = useState<Awaited<ReturnType<typeof getMyChannels>> | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => getMyChannels().then(setData).catch((e) => setMsg({ ok: false, text: errText(e) }));
  useEffect(() => { if (user) void load(); }, [user]);

  if (isPending) return <SiteShell><p className="mx-auto max-w-4xl px-4 py-16 text-muted">Indlæser…</p></SiteShell>;
  if (!user) return <RedirectToSignIn />;

  const parsed = parseChannel(form.url);
  const regions = countryOf(form.country).regions as readonly string[];
  const set = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }));
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try { await fn(); setMsg({ ok: true, text: ok }); await load(); return true; } catch (e) { setMsg({ ok: false, text: errText(e) }); return false; } finally { setBusy(false); }
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run(() => saveChannel({ data: form }), form.id ? "Kanalen er gemt." : "Kanalen er tilføjet. Den vises på Live-siden, når I sender.")) setForm(EMPTY);
  };
  const edit = (c: LiveChannel) => {
    setForm({ id: c.id, url: channelUrl({ ...c, videoId: "" }).replace(/\/live$/, ""), title: c.title, venue: c.venue, country: c.country, region: c.region, sportId: c.sportId });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <SiteShell>
      <div className="mx-auto grid max-w-4xl gap-6 px-4 py-10">
        <header>
          <Link to="/live" className="text-sm text-muted hover:text-fg">← Live</Link>
          <p className="mt-2 font-display text-lg tracking-widest text-primary">LIVESTREAMS</p>
          <h1 className="mt-1 font-display text-5xl">Jeres livestream-kanaler</h1>
          <p className="mt-2 text-muted">
            Sender I live fra OBS eller Streamlabs til YouTube, Twitch eller Kick? Tilføj kanalen her, så kan alle se med på Live-siden – sammen med klubber fra hele landet og nabolandene. Videoen bliver hos platformen; vi viser bare deres afspiller.
          </p>
        </header>

        {msg ? <p role="status" className={`rounded-xl border px-4 py-3 text-sm ${msg.ok ? "border-success/40 text-success" : "border-danger/40 text-danger"} bg-surface`}>{msg.text}</p> : null}

        <form onSubmit={submit} className="grid gap-4 rounded-card border border-line bg-surface p-5">
          <h2 className="font-display text-3xl">{form.id ? "Ret kanal" : "Tilføj kanal"}</h2>
          <F label="Link til kanalen" hint="Fx youtube.com/@klubnavn, twitch.tv/klubnavn eller kick.com/klubnavn">
            <input className={input} required value={form.url} maxLength={300} placeholder="https://…" onChange={(e) => set({ url: e.target.value })} />
          </F>
          {form.url ? (
            parsed?.handle ? (
              <p className="text-sm"><span className="rounded-md px-2 py-0.5 text-xs font-bold uppercase" style={{ background: platformColor(parsed.platform), color: parsed.platform === "kick" ? "#000" : "#fff" }}>{platformLabel(parsed.platform)}</span> <span className="text-muted">Kanal:</span> <b>{parsed.handle}</b></p>
            ) : (
              <p className="text-sm text-danger">{parsed?.videoId ? "Det er et link til en enkelt video. Indsæt linket til selve kanalen i stedet (fx youtube.com/@klubnavn)." : "Linket blev ikke genkendt endnu."}</p>
            )
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <F label="Navn, der vises" hint="Fx Bandit Billard TV"><input className={input} value={form.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} /></F>
            <F label="Klub eller pub (valgfri)"><input className={input} value={form.venue} maxLength={80} onChange={(e) => set({ venue: e.target.value })} /></F>
            <F label="Land">
              <select className={input} value={form.country} onChange={(e) => set({ country: e.target.value, region: "" })}>
                {LIVE_COUNTRIES.map((c) => <option key={c.id} value={c.id}>{c.flag} {c.label}</option>)}
              </select>
            </F>
            <F label="Region eller by">
              <input className={input} value={form.region} maxLength={40} list="live-regions" placeholder={regions[0] ? `Fx ${regions.slice(0, 3).join(", ")}` : ""} onChange={(e) => set({ region: e.target.value })} />
              <datalist id="live-regions">{regions.map((r) => <option key={r} value={r} />)}</datalist>
            </F>
            <F label="Sportsgren">
              <select className={input} value={form.sportId} onChange={(e) => set({ sportId: e.target.value })}>
                <option value="">Vælg …</option>
                {SPORTS.map((s) => <option key={s.id} value={s.id}>{s.emoji} {s.name}</option>)}
              </select>
            </F>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={btnPrimary} disabled={busy || !parsed?.handle}>{form.id ? "Gem ændringer" : "Tilføj kanal"}</button>
            {form.id ? <button type="button" className={btnGhost} onClick={() => setForm(EMPTY)}>Annullér</button> : null}
          </div>
        </form>

        <section className="grid gap-3">
          <h2 className="font-display text-3xl">Jeres kanaler</h2>
          {data === null ? <div className="h-20 animate-pulse rounded-card bg-surface-2" /> : null}
          {data && !data.channels.length ? <p className="text-muted">I har ikke tilføjet nogen kanaler endnu.</p> : null}
          {data?.channels.map((c) => (
            <ChannelRow key={c.id} c={c} busy={busy}
              onEdit={() => edit(c)}
              onLive={() => void run(() => setManualLive({ data: { id: c.id, on: !c.manual } }), c.manual ? "Markeringen er slået fra." : "Kanalen vises som live i de næste 6 timer.")}
              onDelete={() => { if (window.confirm(`Fjern kanalen ${c.title || c.handle}?`)) void run(() => deleteChannel({ data: { id: c.id } }), "Kanalen er fjernet."); }} />
          ))}
          <div className="rounded-2xl border border-line bg-surface-2 p-4 text-sm text-muted">
            <b className="text-fg">Sådan virker det:</b> Live-siden tjekker selv hvert par minutter, om jeres kanal sender. Bliver I ikke vist med det samme, kan I trykke <b>“Vi sender nu”</b> – så vises I som live i 6 timer.
            Tip: læg jeres scoreboard fra BanditBoard ind som <b>Browserkilde</b> i OBS eller Streamlabs, så seerne kan følge stillingen i streamen.
          </div>
        </section>

        {data?.moderator ? (
          <section className="grid gap-3">
            <h2 className="font-display text-3xl">Alle kanaler (administrator)</h2>
            <p className="text-sm text-muted">Skjul en kanal, hvis den viser noget, der ikke hører hjemme på siden. Ejeren kan stadig se den her.</p>
            {data.all.map((c) => (
              <div key={c.id} className={`flex flex-wrap items-center gap-3 rounded-xl border border-line px-3 py-2 text-sm ${c.hidden ? "bg-danger/10" : "bg-surface"}`}>
                <Tag p={c.platform} />
                <div className="min-w-0 flex-1">
                  <b className="block truncate">{c.title || c.handle}</b>
                  <span className="block truncate text-muted">{c.ownerName} · {countryOf(c.country).flag} {c.region} {c.live ? "· ● live" : ""}</span>
                </div>
                <a href={channelUrl(c)} target="_blank" rel="noopener noreferrer" className={btnGhost}>Åbn ↗</a>
                <button type="button" className={btnGhost} disabled={busy} onClick={() => void run(() => setChannelHidden({ data: { id: c.id, hidden: !c.hidden } }), c.hidden ? "Kanalen vises igen." : "Kanalen er skjult.")}>{c.hidden ? "Vis igen" : "Skjul"}</button>
                <button type="button" className={btnGhost} disabled={busy} onClick={() => { if (window.confirm(`Slet kanalen ${c.title || c.handle}?`)) void run(() => deleteChannel({ data: { id: c.id } }), "Kanalen er slettet."); }}>Slet</button>
              </div>
            ))}
          </section>
        ) : null}
      </div>
    </SiteShell>
  );
}

function Tag({ p }: { p: string }) {
  return <span className="rounded-md px-2 py-0.5 text-xs font-bold uppercase" style={{ background: platformColor(p), color: p === "kick" ? "#000" : "#fff" }}>{platformLabel(p)}</span>;
}

function ChannelRow({ c, busy, onEdit, onLive, onDelete }: { c: LiveChannel; busy: boolean; onEdit: () => void; onLive: () => void; onDelete: () => void }) {
  const sp = SPORTS.find((s) => s.id === c.sportId);
  const co = countryOf(c.country);
  return (
    <div className="grid gap-3 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Tag p={c.platform} />
          {c.live ? <span className="rounded-md bg-danger px-2 py-0.5 text-xs font-bold text-white">● LIVE{c.manual ? " (markeret)" : ""}</span> : <span className="text-xs text-muted">Sender ikke lige nu</span>}
          {c.hidden ? <span className="rounded-md bg-surface-2 px-2 py-0.5 text-xs text-danger">Skjult af administrator</span> : null}
        </div>
        <b className="mt-1 block truncate text-lg">{c.title || c.handle}</b>
        <p className="truncate text-sm text-muted">{co.flag} {[c.region || co.label, c.venue, sp ? `${sp.emoji} ${sp.name}` : ""].filter(Boolean).join(" · ")}</p>
        <a href={channelUrl({ ...c, videoId: "" })} target="_blank" rel="noopener noreferrer" className="text-sm text-muted underline-offset-2 hover:underline">{c.handle}</a>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${btnGhost} ${c.manual ? "border-danger text-danger" : ""}`} disabled={busy} onClick={onLive}>{c.manual ? "■ Stop markering" : "● Vi sender nu"}</button>
        <button type="button" className={btnGhost} disabled={busy} onClick={onEdit}>Ret</button>
        <button type="button" className={btnGhost} disabled={busy} onClick={onDelete} aria-label="Fjern kanalen">✕</button>
      </div>
    </div>
  );
}
