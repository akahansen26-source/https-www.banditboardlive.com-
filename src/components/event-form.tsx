import { useEffect, useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { RichArea } from "@/components/rich-area";
import { fromLocalInput, toLocalInput } from "@/components/events-ui";
import { getOrganizerInfo, saveEvent } from "@/lib/events";
import { STREAM_PLATFORMS, type EventDetail, type EventInput, type SignupMode, type StreamLink } from "@/lib/events-shared";
import { SOCIAL_PLATFORMS, type SocialLink } from "@/lib/socials";

const input = "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-base text-fg outline-none focus-visible:border-primary";
const btnPrimary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-fg disabled:opacity-60";
const btnGhost = "inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold hover:border-primary";

function F({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`grid gap-1.5 text-sm font-semibold ${wide ? "sm:col-span-2" : ""}`}>
      <span>{label}</span>
      {children}
      {hint ? <span className="text-xs font-normal text-muted">{hint}</span> : null}
    </label>
  );
}

function Section({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-4 rounded-card border border-line bg-surface p-5">
      <legend className="px-1 font-display text-2xl">{title}</legend>
      {text ? <p className="-mt-2 text-sm text-muted">{text}</p> : null}
      {children}
    </fieldset>
  );
}

type LinkRow = { platform: string; url: string; label: string };

function LinkList({ rows, options, onChange, addLabel, max }: { rows: LinkRow[]; options: readonly { id: string; label: string; hint?: string }[]; onChange: (rows: LinkRow[]) => void; addLabel: string; max: number }) {
  return (
    <div className="grid gap-2">
      {rows.map((r, i) => (
        <div key={i} className="grid gap-2 rounded-xl bg-surface-2 p-2 sm:grid-cols-[11rem_1fr_11rem_auto]">
          <select className={input} aria-label="Kanal" value={r.platform} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, platform: e.target.value } : x)))}>
            {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <input className={input} aria-label="Link" placeholder={options.find((o) => o.id === r.platform)?.hint ?? "https://…"} value={r.url} maxLength={500} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
          <input className={input} aria-label="Tekst på knappen (valgfri)" placeholder="Tekst (valgfri)" value={r.label} maxLength={40} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <button type="button" className="grid size-11 place-items-center rounded-xl text-muted hover:text-red-300" aria-label="Fjern link" onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button>
        </div>
      ))}
      {rows.length < max ? <button type="button" className={`${btnGhost} justify-self-start`} onClick={() => onChange([...rows, { platform: options[0].id, url: "", label: "" }])}><Plus className="size-4" />{addLabel}</button> : null}
    </div>
  );
}

const STREAM_HINT: Record<string, string> = {
  youtube: "youtube.com/live/… eller youtu.be/…",
  linkedin: "linkedin.com/events/… eller linkedin.com/video/live/…",
  facebook: "facebook.com/…/live",
  twitch: "twitch.tv/…",
  kick: "kick.com/…",
  tiktok: "tiktok.com/@…/live",
  other: "https://…",
};
const SOCIAL_OPTIONS = [
  { id: "facebook", label: "Facebook-begivenhed", hint: "facebook.com/events/…" },
  { id: "instagram", label: "Instagram", hint: "instagram.com/p/…" },
  { id: "facebook_group", label: "Facebook-gruppe", hint: "facebook.com/groups/…" },
  ...SOCIAL_PLATFORMS.filter((p) => !["facebook", "instagram", "facebook_group"].includes(p.id)),
];

export function EventForm({ initial, tournamentId, onSaved }: { initial?: EventDetail | null; tournamentId?: string; onSaved: (id: string) => void }) {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof getOrganizerInfo>> | null>(null);
  const [f, setF] = useState<EventInput>(() => ({
    id: initial?.id,
    title: initial?.title ?? "",
    startsAt: toLocalInput(initial?.startsAt),
    endsAt: toLocalInput(initial?.endsAt),
    location: initial?.location ?? "",
    address: initial?.address ?? "",
    description: initial?.description ?? "",
    tournamentId: initial?.tournamentId ?? tournamentId ?? "",
    streams: initial?.streams ?? [],
    socials: initial?.socials ?? [],
    signupMode: initial?.signupMode ?? "site",
    signupUrl: initial?.signupUrl ?? "",
    maxParticipants: initial?.maxParticipants ?? null,
    signupDeadline: toLocalInput(initial?.signupDeadline),
    feeKr: initial?.feeKr ?? 0,
    paymentInfo: initial?.paymentInfo ?? "",
    paymentUrl: initial?.paymentUrl ?? "",
    requirements: initial?.requirements ?? "",
    status: initial?.status ?? "published",
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<EventInput>) => setF((x) => ({ ...x, ...patch }));

  useEffect(() => {
    getOrganizerInfo().then((x) => {
      setInfo(x);
      // Nyt arrangement: foreslå jeres eget sted og turneringens navn.
      if (!initial) {
        setF((cur) => ({
          ...cur,
          location: cur.location || x.location,
          address: cur.address || x.address,
          title: cur.title || x.tournaments.find((t) => t.id === cur.tournamentId)?.name || "",
        }));
      }
    }).catch((e: Error) => setError(e.message));
  }, [initial]);

  async function submit(status?: EventInput["status"]) {
    setBusy(true);
    setError("");
    try {
      const res = await saveEvent({ data: { ...f, status: status ?? f.status, startsAt: fromLocalInput(f.startsAt), endsAt: fromLocalInput(f.endsAt), signupDeadline: fromLocalInput(f.signupDeadline) } });
      onSaved(res.id);
    } catch (e) {
      setError((e as Error).message);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setBusy(false);
    }
  }

  if (info && !info.canCreate) return <p className="rounded-card border border-line bg-surface p-5 text-muted">Din rolle kan ikke oprette begivenheder. Det kræver, at du må oprette turneringer (fx som pub eller klub med scoreboard).</p>;

  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {error ? <p role="alert" className="rounded-xl border border-red-400/50 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</p> : null}

      <Section title="Hvad og hvornår">
        <div className="grid gap-4 sm:grid-cols-2">
          <F label="Navn på begivenheden" wide><input className={input} required value={f.title} maxLength={120} placeholder="Fx Juleturnering i 8-ball" onChange={(e) => set({ title: e.target.value })} /></F>
          <F label="Starter"><input className={input} type="datetime-local" required value={f.startsAt} onChange={(e) => set({ startsAt: e.target.value })} /></F>
          <F label="Slutter (valgfri)"><input className={input} type="datetime-local" value={f.endsAt} min={f.startsAt} onChange={(e) => set({ endsAt: e.target.value })} /></F>
          <F label="Turnering (valgfri)" hint="Kobl begivenheden til en af dine turneringer, så stilling og kampe vises.">
            <select className={input} value={f.tournamentId} onChange={(e) => set({ tournamentId: e.target.value })}>
              <option value="">Ingen turnering</option>
              {info?.tournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </F>
          <F label="Status">
            <select className={input} value={f.status} onChange={(e) => set({ status: e.target.value as EventInput["status"] })}>
              <option value="published">Udgivet – alle kan se den</option>
              <option value="draft">Kladde – kun du kan se den</option>
              <option value="cancelled">Aflyst</option>
            </select>
          </F>
        </div>
      </Section>

      <Section title="Sted">
        <div className="grid gap-4 sm:grid-cols-2">
          <F label="Sted"><input className={input} value={f.location} maxLength={120} placeholder="Fx Café Højden" onChange={(e) => set({ location: e.target.value })} /></F>
          <F label="Adresse"><input className={input} value={f.address} maxLength={200} placeholder="Gade 1, 5000 Odense" onChange={(e) => set({ address: e.target.value })} /></F>
        </div>
      </Section>

      <Section title="Beskrivelse">
        <RichArea label="Fortæl om begivenheden" value={f.description} max={8000} onChange={(description) => set({ description })} placeholder="Program, præmier, regler, mad og drikke …" />
      </Section>

      <Section title="Livestream" text="Skal begivenheden streames? YouTube-links vises direkte på siden; de andre som knapper.">
        <LinkList rows={f.streams} options={STREAM_PLATFORMS.map((p) => ({ ...p, hint: STREAM_HINT[p.id] }))} max={6} addLabel="Tilføj livestream" onChange={(streams) => set({ streams: streams as StreamLink[] })} />
      </Section>

      <Section title="Sociale medier" text="Fx begivenheden på Facebook, et opslag på Instagram eller jeres Discord.">
        <LinkList rows={f.socials} options={SOCIAL_OPTIONS} max={8} addLabel="Tilføj link" onChange={(socials) => set({ socials: socials as SocialLink[] })} />
      </Section>

      <Section title="Tilmelding og krav">
        <div className="grid gap-4 sm:grid-cols-2">
          <F label="Tilmelding" wide>
            <select className={input} value={f.signupMode} onChange={(e) => set({ signupMode: e.target.value as SignupMode })}>
              <option value="site">Tilmelding her på siden</option>
              <option value="external">Tilmelding et andet sted (link)</option>
              <option value="none">Ingen tilmelding – bare mød op</option>
            </select>
          </F>
          {f.signupMode === "external" ? <F label="Link til tilmelding" wide><input className={input} required value={f.signupUrl} maxLength={500} placeholder="https://…" onChange={(e) => set({ signupUrl: e.target.value })} /></F> : null}
          {f.signupMode === "site" ? (
            <>
              <F label="Antal pladser (valgfri)" hint="Tom = ubegrænset."><input className={input} type="number" min={1} max={10000} value={f.maxParticipants ?? ""} onChange={(e) => set({ maxParticipants: e.target.value ? Number(e.target.value) : null })} /></F>
              <F label="Tilmeldingsfrist (valgfri)"><input className={input} type="datetime-local" value={f.signupDeadline} onChange={(e) => set({ signupDeadline: e.target.value })} /></F>
            </>
          ) : null}
          <F label="Indskud / pris i kr. (valgfri)" hint="0 = gratis."><input className={input} type="number" min={0} max={100000} value={f.feeKr || ""} placeholder="0" onChange={(e) => set({ feeKr: Number(e.target.value) || 0 })} /></F>
          <F label="Betalingslink (valgfri)" hint="Fx jeres MobilePay Box eller Revolut-link."><input className={input} value={f.paymentUrl} maxLength={500} placeholder="https://…" onChange={(e) => set({ paymentUrl: e.target.value })} /></F>
          <F label="Sådan betaler man (valgfri)" wide><input className={input} value={f.paymentInfo} maxLength={600} placeholder="Fx Betales ved fremmøde eller på MobilePay 12345 senest 20. december" onChange={(e) => set({ paymentInfo: e.target.value })} /></F>
          <div className="sm:col-span-2"><RichArea label="Krav til deltagere (valgfri)" rows="min-h-28" max={1200} value={f.requirements} onChange={(requirements) => set({ requirements })} placeholder="Fx Min. 18 år · Egen kø · Mød op 30 min. før" /></div>
        </div>
      </Section>

      <div className="flex flex-wrap gap-2">
        <button type="submit" className={btnPrimary} disabled={busy}>{busy ? "Gemmer…" : f.id ? "Gem ændringer" : f.status === "draft" ? "Gem kladde" : "Opret begivenhed"}</button>
        {!f.id && f.status !== "draft" ? <button type="button" className={btnGhost} disabled={busy} onClick={() => void submit("draft")}>Gem som kladde</button> : null}
      </div>
    </form>
  );
}
