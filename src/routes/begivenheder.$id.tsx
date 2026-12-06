import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CalendarPlus, Check, Copy, Download, ExternalLink, MapPin, Pencil, Radio, Share2, Trash2, Trophy, Users } from "lucide-react";
import { SiteShell } from "@/components/site-shell";
import { MediaFrame, RichText } from "@/components/cms-blocks";
import { SocialIcon } from "@/components/social-icon";
import { EventForm } from "@/components/event-form";
import { DateBadge, downloadIcs, fmtDate, googleCalendarUrl, isLiveNow, whenText } from "@/components/events-ui";
import { deleteEvent, getEvent, registerForEvent, unregisterFromEvent, updateEventRegistration } from "@/lib/events";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { youtubeId } from "@/lib/cms/schema";
import { embedUrl, streamFromUrl } from "@/lib/live-shared";
import { STREAM_PLATFORMS, type EventDetail } from "@/lib/events-shared";
import { socialLabel, type SocialPlatform } from "@/lib/socials";

export const Route = createFileRoute("/begivenheder/$id")({
  validateSearch: (s: Record<string, unknown>): { rediger?: boolean } => (s.rediger === true || s.rediger === "1" || s.rediger === 1 ? { rediger: true } : {}),
  loader: ({ params }) => getEvent({ data: { id: params.id } }).catch(() => null),
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [
          { title: `${loaderData.title} · BanditBoard Live` },
          { name: "description", content: `${whenText(loaderData)}${loaderData.location ? ` · ${loaderData.location}` : ""}. ${loaderData.description.replace(/[#*>[\]()_-]/g, "").slice(0, 140)}` },
        ]
      : [{ title: "Begivenhed · BanditBoard Live" }],
  }),
  component: EventPage,
});

const btnPrimary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-fg disabled:opacity-60";
const btnGhost = "inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold hover:border-primary disabled:opacity-60";
const input = "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-base text-fg outline-none focus-visible:border-primary";
const streamLabel = (p: string, label: string) => label || STREAM_PLATFORMS.find((x) => x.id === p)?.label || "Livestream";

function EventPage() {
  const { id } = Route.useParams();
  const { rediger } = Route.useSearch();
  const initial = Route.useLoaderData();
  const navigate = useNavigate();
  const { user } = useCurrentUserState();
  const [e, setE] = useState<EventDetail | null>(initial);
  const [error, setError] = useState("");
  const [host, setHost] = useState("");
  useEffect(() => setHost(window.location.hostname), []);
  const load = useCallback(() => getEvent({ data: { id } }).then((x) => { setE(x); setError(""); }).catch((err: Error) => setError(err.message)), [id]);
  useEffect(() => { void load(); }, [load, user?.id]);

  if (!e) return <SiteShell><div className="mx-auto max-w-3xl px-4 py-16">{error ? <><h1 className="font-display text-4xl">Begivenheden findes ikke</h1><p className="mt-2 text-muted">{error}</p><Link to="/begivenheder" className="mt-4 inline-block text-primary underline">Se alle begivenheder</Link></> : <p className="text-muted">Henter …</p>}</div></SiteShell>;

  if (rediger && e.can.edit) {
    return (
      <SiteShell>
        <div className="mx-auto grid max-w-4xl gap-5 px-4 py-10">
          <header>
            <Link to="/begivenheder/$id" params={{ id }} className="text-sm text-muted hover:text-fg">← Tilbage til begivenheden</Link>
            <h1 className="mt-1 font-display text-5xl">Ret begivenhed</h1>
          </header>
          <EventForm initial={e} onSaved={() => { void load(); void navigate({ to: "/begivenheder/$id", params: { id }, search: {} }); }} />
        </div>
      </SiteShell>
    );
  }

  const live = isLiveNow(e);
  const yt = e.streams.map((s) => youtubeId(s.url)).find(Boolean);
  // Videoen vises fra 2 timer før start (og bagefter som genudsendelse); før det kun knapper.
  // Twitch og Kick kan også vises direkte på siden (YouTube vises som før).
  const other = !yt ? e.streams.map((s) => streamFromUrl(s.url)).find((x) => x && x.platform !== "youtube" && x.handle) ?? null : null;
  const otherSrc = other && host ? embedUrl(other, host) : "";
  const showPlayer = Boolean(yt || otherSrc) && Date.now() > Date.parse(e.startsAt) - 2 * 3600_000;
  const mapUrl = e.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([e.location, e.address].filter(Boolean).join(", "))}` : "";
  const share = async () => {
    const url = window.location.href.split("?")[0];
    if (navigator.share) await navigator.share({ title: e.title, text: whenText(e), url }).catch(() => undefined);
    else { await navigator.clipboard?.writeText(url); window.alert("Linket er kopieret."); }
  };

  return (
    <SiteShell>
      <article className="mx-auto grid max-w-6xl gap-8 px-4 py-8">
        <header className="grid gap-4">
          <Link to="/begivenheder" className="text-sm text-muted hover:text-fg">← Alle begivenheder</Link>
          <div className="flex flex-wrap items-start gap-4">
            <DateBadge iso={e.startsAt} />
            <div className="mr-auto min-w-0">
              <div className="flex flex-wrap gap-2">
                {live ? <span className="inline-flex items-center gap-1 rounded-full bg-red-500 px-2.5 py-0.5 text-xs font-bold text-white"><Radio className="size-3" aria-hidden="true" />LIVE NU</span> : null}
                {e.status === "cancelled" ? <span className="rounded-full bg-red-500/15 px-2.5 py-0.5 text-xs font-bold text-red-300">AFLYST</span> : null}
                {e.status === "draft" ? <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-bold text-muted">KLADDE – kun du kan se den</span> : null}
              </div>
              <h1 className={`font-display text-4xl sm:text-6xl ${e.status === "cancelled" ? "line-through decoration-red-400" : ""}`}>{e.title}</h1>
              <p className="mt-1 text-lg">{whenText(e)}</p>
              {e.location || e.address ? (
                <p className="mt-1 flex flex-wrap items-center gap-1 text-muted">
                  <MapPin className="size-4" aria-hidden="true" />
                  {e.location}{e.location && e.address ? ", " : ""}{mapUrl ? <a href={mapUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-fg">{e.address}</a> : e.address}
                </p>
              ) : null}
              {e.organizer ? <p className="mt-1 text-sm text-muted">Arrangør: {e.organizer}</p> : null}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {e.signupMode === "site" && e.status !== "cancelled" ? <a href="#tilmelding" className={btnPrimary}><Users className="size-5" aria-hidden="true" />{e.me?.registered ? "Du er tilmeldt" : "Tilmeld dig"}</a> : null}
            {e.signupMode === "external" && e.status !== "cancelled" ? <a href={e.signupUrl} target="_blank" rel="noreferrer" className={btnPrimary}><ExternalLink className="size-5" aria-hidden="true" />Tilmeld dig</a> : null}
            <details className="relative">
              <summary className={`${btnGhost} cursor-pointer list-none`}><CalendarPlus className="size-4" aria-hidden="true" />Føj til kalender</summary>
              <div className="absolute z-20 mt-2 grid w-60 gap-1 rounded-xl border border-line bg-surface p-2 shadow-xl">
                <button type="button" className="min-h-11 rounded-lg px-3 text-left text-sm hover:bg-surface-2" onClick={() => downloadIcs(e)}>iPhone, Outlook og andre (.ics)</button>
                <a className="flex min-h-11 items-center rounded-lg px-3 text-sm hover:bg-surface-2" href={googleCalendarUrl(e, typeof window === "undefined" ? "" : window.location.href.split("?")[0])} target="_blank" rel="noreferrer">Google Kalender</a>
              </div>
            </details>
            <button type="button" className={btnGhost} onClick={() => void share()}><Share2 className="size-4" aria-hidden="true" />Del</button>
            {e.can.edit ? (
              <>
                <Link to="/begivenheder/$id" params={{ id }} search={{ rediger: true }} className={btnGhost}><Pencil className="size-4" aria-hidden="true" />Ret</Link>
                <button type="button" className={`${btnGhost} text-red-300`} onClick={() => { if (window.confirm(`Slet "${e.title}"? Tilmeldingerne slettes også. Vil du bare aflyse, så ret status til "Aflyst" i stedet.`)) void deleteEvent({ data: { id } }).then(() => navigate({ to: "/begivenheder" })).catch((err: Error) => setError(err.message)); }}><Trash2 className="size-4" aria-hidden="true" />Slet</button>
              </>
            ) : null}
          </div>
          {error ? <p role="alert" className="text-red-400">{error}</p> : null}
        </header>

        {e.streams.length ? (
          <section className="grid gap-3" aria-labelledby="stream">
            <h2 id="stream" className="flex items-center gap-2 font-display text-3xl"><Radio className="size-6 text-red-400" aria-hidden="true" />Livestream</h2>
            {!showPlayer ? <p className="text-muted">Streamen kan ses her fra {fmtDate(e.startsAt, { day: "numeric", month: "long" })} kl. {fmtDate(e.startsAt, { hour: "2-digit", minute: "2-digit" })}.</p> : null}
            {showPlayer && yt ? <MediaFrame videoUrl={`https://www.youtube.com/watch?v=${yt}`} title={`Livestream: ${e.title}`} className="shadow-xl" /> : null}
            {showPlayer && !yt && otherSrc ? (
              <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-xl">
                <iframe src={otherSrc} title={`Livestream: ${e.title}`} className="absolute inset-0 size-full" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {e.streams.map((s, i) => (
                <a key={i} href={s.url} target="_blank" rel="noreferrer" className={btnGhost}>
                  <SocialIcon platform={s.platform as SocialPlatform} className="size-4" />{streamLabel(s.platform, s.label)}
                </a>
              ))}
            </div>
          </section>
        ) : null}

        <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
          <div className="grid content-start gap-6">
            {e.description ? <section aria-label="Beskrivelse"><RichText text={e.description} className="text-lg text-muted" /></section> : null}
            {e.tournamentId ? (
              <Link to="/turneringer/$id" params={{ id: e.tournamentId }} className="flex items-center gap-3 rounded-card border border-line bg-surface p-4 hover:border-primary">
                <Trophy className="size-6 text-primary" aria-hidden="true" />
                <span><b className="block">{e.tournamentName ?? "Turneringen"}</b><span className="text-sm text-muted">Se stilling, kampprogram og resultater</span></span>
              </Link>
            ) : null}
            {e.socials.length ? (
              <section className="grid gap-2" aria-labelledby="folg">
                <h2 id="folg" className="font-display text-2xl">Følg med</h2>
                <div className="flex flex-wrap gap-2">
                  {e.socials.map((s, i) => (
                    <a key={i} href={s.url} target="_blank" rel="noreferrer" className={btnGhost}>
                      <SocialIcon platform={s.platform} className="size-4" />{s.label || (s.platform === "facebook" ? "Facebook-begivenhed" : socialLabel(s))}
                    </a>
                  ))}
                </div>
              </section>
            ) : null}
          </div>

          <aside className="grid content-start gap-4">
            <SignupCard e={e} loggedIn={Boolean(user)} onChange={load} />
          </aside>
        </div>

        {e.registrations ? <Registrations e={e} onChange={load} /> : null}
      </article>
    </SiteShell>
  );
}

function SignupCard({ e, loggedIn, onChange }: { e: EventDetail; loggedIn: boolean; onChange: () => void }) {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const spots = e.maxParticipants != null ? Math.max(0, e.maxParticipants - e.registered) : null;
  const hasInfo = e.feeKr > 0 || e.paymentInfo || e.paymentUrl || e.requirements || e.signupMode !== "none";
  if (!hasInfo) return null;
  const run = async (work: () => Promise<unknown>, ok: string) => {
    setBusy(true); setErr(""); setMsg("");
    try { await work(); setMsg(ok); onChange(); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <section id="tilmelding" className="grid scroll-mt-24 gap-4 rounded-card border-2 border-primary/60 bg-surface p-5" aria-labelledby="tilm">
      <h2 id="tilm" className="font-display text-3xl">{e.signupMode === "none" ? "Praktisk" : "Tilmelding"}</h2>
      <dl className="grid gap-2 text-sm">
        <div className="flex justify-between gap-3"><dt className="text-muted">Pris</dt><dd className="font-semibold">{e.feeKr > 0 ? `${e.feeKr} kr.` : "Gratis"}</dd></div>
        {e.signupMode === "site" ? <div className="flex justify-between gap-3"><dt className="text-muted">Tilmeldt</dt><dd className="font-semibold">{e.registered}{e.maxParticipants != null ? ` af ${e.maxParticipants}` : ""}</dd></div> : null}
        {spots != null && e.signupMode === "site" ? <div className="flex justify-between gap-3"><dt className="text-muted">Ledige pladser</dt><dd className={`font-semibold ${spots === 0 ? "text-red-300" : spots <= 3 ? "text-amber-300" : ""}`}>{spots}</dd></div> : null}
        {e.signupDeadline ? <div className="flex justify-between gap-3"><dt className="text-muted">Frist</dt><dd className="font-semibold">{fmtDate(e.signupDeadline, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</dd></div> : null}
        {e.signupMode === "none" ? <div className="flex justify-between gap-3"><dt className="text-muted">Tilmelding</dt><dd className="font-semibold">Ingen – bare mød op</dd></div> : null}
      </dl>
      {e.paymentInfo || e.paymentUrl ? (
        <div className="grid gap-2 rounded-xl bg-bg p-3 text-sm">
          <b>Betaling</b>
          {e.paymentInfo ? <p className="text-muted">{e.paymentInfo}</p> : null}
          {e.paymentUrl ? <a href={e.paymentUrl} target="_blank" rel="noreferrer" className={`${btnGhost} justify-center`}><ExternalLink className="size-4" aria-hidden="true" />Betal her</a> : null}
        </div>
      ) : null}
      {e.requirements ? <div className="grid gap-1 text-sm"><b>Krav til deltagere</b><RichText text={e.requirements} className="text-sm text-muted" /></div> : null}

      {e.signupMode === "external" && e.status !== "cancelled" ? <a href={e.signupUrl} target="_blank" rel="noreferrer" className={btnPrimary}><ExternalLink className="size-5" aria-hidden="true" />Tilmeld dig her</a> : null}

      {e.signupMode === "site" ? (
        e.me?.registered ? (
          <div className="grid gap-2">
            <p className="flex items-center gap-2 rounded-xl bg-emerald-400/10 px-3 py-2 text-sm text-emerald-300"><Check className="size-4" aria-hidden="true" />Du er tilmeldt{e.feeKr > 0 ? (e.me.paid ? " og har betalt." : ". Arrangøren markerer, når betalingen er modtaget.") : "."}</p>
            <button type="button" className={`${btnGhost} justify-center`} disabled={busy} onClick={() => window.confirm("Afmeld dig begivenheden?") && void run(() => unregisterFromEvent({ data: { id: e.id } }), "Du er afmeldt.")}>Afmeld mig</button>
          </div>
        ) : !e.signupOpen ? (
          <p className="rounded-xl bg-bg px-3 py-2 text-sm text-muted">{e.signupClosedReason || "Tilmeldingen er lukket."}</p>
        ) : !loggedIn ? (
          <Link to="/login" search={{ next: `/begivenheder/${e.id}` } as never} className={btnPrimary}>Log ind for at tilmelde dig</Link>
        ) : (
          <form className="grid gap-2" onSubmit={(ev) => { ev.preventDefault(); void run(() => registerForEvent({ data: { id: e.id, name, contact, note } }), "Du er tilmeldt!"); }}>
            <input className={input} placeholder="Dit navn (som det skal stå i turneringen)" aria-label="Navn" value={name} maxLength={120} onChange={(x) => setName(x.target.value)} />
            <input className={input} placeholder="Telefon eller mail (kun til arrangøren)" aria-label="Telefon eller mail" value={contact} maxLength={120} onChange={(x) => setContact(x.target.value)} />
            <input className={input} placeholder="Besked til arrangøren (valgfri)" aria-label="Besked" value={note} maxLength={300} onChange={(x) => setNote(x.target.value)} />
            <button type="submit" className={btnPrimary} disabled={busy}>{busy ? "Tilmelder…" : e.feeKr > 0 ? `Tilmeld mig (${e.feeKr} kr.)` : "Tilmeld mig"}</button>
          </form>
        )
      ) : null}
      <div aria-live="polite" className="text-sm">{err ? <p className="text-red-400">{err}</p> : msg ? <p className="text-emerald-300">{msg}</p> : null}</div>
    </section>
  );
}

function Registrations({ e, onChange }: { e: EventDetail; onChange: () => void }) {
  const regs = e.registrations ?? [];
  const [err, setErr] = useState("");
  // Vis afkrydsningen med det samme (serveren bekræfter bagefter).
  const [paidNow, setPaidNow] = useState<Record<string, boolean>>({});
  const isPaid = (r: { id: string; paid: boolean }) => paidNow[r.id] ?? r.paid;
  const paid = regs.filter(isPaid).length;
  const update = (regId: string, change: { paid?: boolean; remove?: boolean }) =>
    void updateEventRegistration({ data: { eventId: e.id, regId, ...change } }).then(onChange).catch((x: Error) => setErr(x.message));
  const csv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [["Navn", "Kontakt", "Besked", "Betalt", "Tilmeldt"].join(";"), ...regs.map((r) => [r.name, r.contact, r.note, r.paid ? "Ja" : "Nej", fmtDate(r.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })].map(esc).join(";"))];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `tilmeldte-${e.title.replace(/[^\wæøåÆØÅ-]+/g, "-")}.csv`;
    a.click();
  };
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface p-5" aria-labelledby="regs">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="regs" className="mr-auto font-display text-3xl">Tilmeldte ({regs.length}){e.feeKr > 0 ? <span className="ml-2 text-base font-normal text-muted">{paid} har betalt</span> : null}</h2>
        <button type="button" className={btnGhost} disabled={!regs.length} onClick={() => { void navigator.clipboard?.writeText(regs.map((r) => r.name).join("\n")); window.alert("Navnene er kopieret – sæt dem ind som deltagere, når du opretter turneringen."); }}><Copy className="size-4" aria-hidden="true" />Kopiér navne</button>
        <button type="button" className={btnGhost} disabled={!regs.length} onClick={csv}><Download className="size-4" aria-hidden="true" />Hent som regneark</button>
      </div>
      <p className="text-xs text-muted">Kun du som arrangør kan se listen og kontaktoplysningerne.</p>
      {err ? <p role="alert" className="text-sm text-red-400">{err}</p> : null}
      {regs.length ? (
        <ul className="grid">
          {regs.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line py-2">
              <span className="mr-auto min-w-0"><b>{r.name}</b>{r.contact ? <span className="text-muted"> · {r.contact}</span> : null}{r.note ? <span className="block text-sm text-muted">“{r.note}”</span> : null}</span>
              {e.feeKr > 0 ? (
                <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={isPaid(r)} onChange={(x) => { const v = x.target.checked; setPaidNow((m) => ({ ...m, [r.id]: v })); update(r.id, { paid: v }); }} />Betalt</label>
              ) : null}
              <button type="button" className="min-h-11 px-2 text-sm text-red-300 underline" onClick={() => window.confirm(`Fjern ${r.name} fra tilmeldingen?`) && update(r.id, { remove: true })}>Fjern</button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">Ingen tilmeldte endnu.</p>}
    </section>
  );
}
