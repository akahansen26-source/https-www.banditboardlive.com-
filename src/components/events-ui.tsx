import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, MapPin, Radio, Users } from "lucide-react";
import { useMemo } from "react";
import type { EventDetail, EventSummary } from "@/lib/events-shared";

export const TZ = "Europe/Copenhagen";

export const fmtDate = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("da-DK", { timeZone: TZ, ...opts });
export const fmtTime = (iso: string) => fmtDate(iso, { hour: "2-digit", minute: "2-digit" });
export const fmtLong = (iso: string) => fmtDate(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** "lørdag 29. december kl. 12.00–18.00" */
export function whenText(e: Pick<EventSummary, "startsAt" | "endsAt">): string {
  const start = `${fmtLong(e.startsAt)} kl. ${fmtTime(e.startsAt)}`;
  if (!e.endsAt) return start;
  const sameDay = fmtDate(e.startsAt, { year: "numeric", month: "2-digit", day: "2-digit" }) === fmtDate(e.endsAt, { year: "numeric", month: "2-digit", day: "2-digit" });
  return sameDay ? `${start}–${fmtTime(e.endsAt)}` : `${start} – ${fmtLong(e.endsAt)} kl. ${fmtTime(e.endsAt)}`;
}

/** Dato-nøgle (YYYY-MM-DD) i dansk tid. */
export const dayKey = (iso: string) => fmtDate(iso, { year: "numeric", month: "2-digit", day: "2-digit" }).split(".").reverse().join("-");

/** ISO → værdi til <input type="datetime-local"> i browserens tid. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : "");

export const isLiveNow = (e: Pick<EventSummary, "startsAt" | "endsAt" | "status">) => {
  const now = Date.now();
  const start = Date.parse(e.startsAt);
  const end = e.endsAt ? Date.parse(e.endsAt) : start + 6 * 3600_000;
  return e.status !== "cancelled" && now >= start && now <= end;
};

export function DateBadge({ iso, small }: { iso: string; small?: boolean }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-xl border border-line bg-bg text-center ${small ? "size-14" : "size-16"}`} aria-hidden="true">
      <span className="text-[0.65rem] font-bold uppercase tracking-widest text-primary">{fmtDate(iso, { month: "short" }).replace(".", "")}</span>
      <span className={`font-display leading-none ${small ? "text-2xl" : "text-3xl"}`}>{fmtDate(iso, { day: "numeric" })}</span>
    </span>
  );
}

export function EventCard({ e }: { e: EventSummary }) {
  const live = isLiveNow(e);
  const spots = e.signupMode === "site" && e.maxParticipants != null ? Math.max(0, e.maxParticipants - e.registered) : null;
  return (
    <Link to="/begivenheder/$id" params={{ id: e.id }} className="group flex gap-4 rounded-card border border-line bg-surface p-4 transition hover:border-primary">
      <DateBadge iso={e.startsAt} />
      <span className="grid min-w-0 gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-display text-2xl leading-tight group-hover:text-primary">{e.title}</span>
          {live ? <span className="inline-flex items-center gap-1 rounded-full bg-red-500 px-2 py-0.5 text-xs font-bold text-white"><Radio className="size-3" aria-hidden="true" />LIVE</span> : null}
          {e.status === "cancelled" ? <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-bold text-red-300">AFLYST</span> : null}
          {e.status === "draft" ? <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-bold text-muted">KLADDE</span> : null}
        </span>
        <span className="text-sm text-muted">{whenText(e)}</span>
        <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          {e.location ? <span className="inline-flex items-center gap-1"><MapPin className="size-4" aria-hidden="true" />{e.location}</span> : null}
          {e.signupMode !== "none" ? <span className="inline-flex items-center gap-1"><Users className="size-4" aria-hidden="true" />{e.signupMode === "site" ? `${e.registered} tilmeldt${spots != null ? ` · ${spots} ledige pladser` : ""}` : "Tilmelding via link"}</span> : null}
          {e.feeKr > 0 ? <span>Indskud {e.feeKr} kr.</span> : null}
          {e.hasStream ? <span className="inline-flex items-center gap-1"><Radio className="size-4" aria-hidden="true" />Livestream</span> : null}
        </span>
      </span>
    </Link>
  );
}

/** Månedskalender. Måned = første dag i måneden (lokal). */
export function MonthCalendar({ month, events, onMonth }: { month: Date; events: EventSummary[]; onMonth: (d: Date) => void }) {
  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7; // mandag først
    const start = new Date(first);
    start.setDate(first.getDate() - offset);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [month]);
  const byDay = useMemo(() => {
    const map = new Map<string, EventSummary[]>();
    for (const e of events) {
      const k = dayKey(e.startsAt);
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return map;
  }, [events]);
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = key(new Date());
  const title = month.toLocaleString("da-DK", { month: "long", year: "numeric" });
  const weekdays = ["man", "tir", "ons", "tor", "fre", "lør", "søn"];
  const lastRow = days.slice(35).every((d) => d.getMonth() !== month.getMonth()) ? 35 : 42;
  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Forrige måned" className="grid size-11 place-items-center rounded-xl border border-line hover:border-primary" onClick={() => onMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft className="size-5" /></button>
        <h2 className="min-w-48 text-center font-display text-3xl capitalize" aria-live="polite">{title}</h2>
        <button type="button" aria-label="Næste måned" className="grid size-11 place-items-center rounded-xl border border-line hover:border-primary" onClick={() => onMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight className="size-5" /></button>
        <button type="button" className="ml-2 min-h-11 rounded-xl px-3 text-sm font-semibold text-muted hover:text-fg" onClick={() => { const n = new Date(); onMonth(new Date(n.getFullYear(), n.getMonth(), 1)); }}>I dag</button>
      </div>
      <div className="grid grid-cols-7 overflow-hidden rounded-card border border-line bg-line gap-px">
        {weekdays.map((w) => <div key={w} className="bg-surface-2 py-2 text-center text-xs font-bold uppercase tracking-wider text-muted">{w}</div>)}
        {days.slice(0, lastRow).map((d) => {
          const k = key(d);
          const list = byDay.get(k) ?? [];
          const inMonth = d.getMonth() === month.getMonth();
          return (
            <div key={k} className={`min-h-20 bg-surface p-1 sm:min-h-28 sm:p-2 ${inMonth ? "" : "opacity-40"}`}>
              <span className={`inline-grid size-7 place-items-center rounded-full text-sm ${k === today ? "bg-primary font-bold text-primary-fg" : "text-muted"}`}>{d.getDate()}</span>
              <div className="mt-1 grid gap-1">
                {list.slice(0, 3).map((e) => (
                  <Link key={e.id} to="/begivenheder/$id" params={{ id: e.id }} title={e.title}
                    className={`block truncate rounded-md px-1.5 py-1 text-[0.7rem] font-semibold leading-tight sm:text-xs ${e.status === "cancelled" ? "bg-red-500/15 text-red-300 line-through" : "bg-primary/15 text-primary hover:bg-primary hover:text-primary-fg"}`}>
                    <span className="hidden sm:inline">{fmtTime(e.startsAt)} </span>{e.title}
                  </Link>
                ))}
                {list.length > 3 ? <span className="px-1 text-xs text-muted">+{list.length - 3} mere</span> : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Kalenderfil (.ics), som telefonens kalender kan åbne. */
export function icsFor(e: Pick<EventDetail, "id" | "title" | "startsAt" | "endsAt" | "location" | "address" | "description">, url: string): string {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, (m) => `\\${m}`);
  const end = e.endsAt ?? new Date(Date.parse(e.startsAt) + 3 * 3600_000).toISOString();
  const fold = (line: string) => line.match(/.{1,72}/g)?.join("\r\n ") ?? line;
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BanditBoard Live//DA", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.id}@banditboardlive.com`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(e.startsAt)}`,
    `DTEND:${stamp(end)}`,
    fold(`SUMMARY:${esc(e.title)}`),
    fold(`LOCATION:${esc([e.location, e.address].filter(Boolean).join(", "))}`),
    fold(`DESCRIPTION:${esc(`${e.description.slice(0, 800)}\n\n${url}`)}`),
    `URL:${url}`,
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

export function downloadIcs(e: Parameters<typeof icsFor>[0]) {
  const url = `${window.location.origin}/begivenheder/${e.id}`;
  const blob = new Blob([icsFor(e, url)], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${e.title.replace(/[^\wæøåÆØÅ -]/g, "").trim() || "begivenhed"}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Link til Google Kalender (virker uden at hente en fil). */
export function googleCalendarUrl(e: Pick<EventDetail, "title" | "startsAt" | "endsAt" | "location" | "address">, url: string) {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const end = e.endsAt ?? new Date(Date.parse(e.startsAt) + 3 * 3600_000).toISOString();
  const q = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${stamp(e.startsAt)}/${stamp(end)}`, location: [e.location, e.address].filter(Boolean).join(", "), details: url });
  return `https://calendar.google.com/calendar/render?${q}`;
}
