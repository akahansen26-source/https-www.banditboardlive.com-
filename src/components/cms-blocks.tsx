import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Mail, Pause, Phone, Play } from "lucide-react";
import { EventCard } from "@/components/events-ui";
import { listEvents } from "@/lib/events";
import type { EventSummary } from "@/lib/events-shared";
import { mediaUrl, safeHref, youtubeId, type Block, type EventsBlock, type CtaBlock, type SlideshowBlock, type StatsBlock, type VenuesBlock } from "@/lib/cms/schema";
import { SPORTS, SPORT_GROUPS } from "@/lib/sports/catalog";
import { getSiteStats } from "@/lib/site-stats";
import type { SiteStats } from "@/lib/site-stats-shared";
import { getSiteSettings, type PublicSettings } from "@/lib/venues";

/**
 * Viser CMS-sektioner. Alt indhold er ren tekst, som React escaper; der bruges
 * aldrig dangerouslySetInnerHTML. Links køres gennem safeHref igen ved visning.
 */
type Extras = { accountButtons?: ReactNode; heroShowcase?: ReactNode };

export function CmsBlocks({ blocks, extras = {} }: { blocks: Block[]; extras?: Extras }) {
  // Hver anden "brede" sektion får en sandfarvet baggrund, så siden får rytme.
  let band = 0;
  return (
    <>
      {blocks.map((block) => {
        const wide = ["features", "steps", "sports", "rules", "faq"].includes(block.type);
        const tinted = wide && band++ % 2 === 1;
        return <CmsBlock key={block.id} block={block} extras={extras} tinted={tinted} />;
      })}
    </>
  );
}

function SmartLink({ href, className, children }: { href: string; className: string; children: ReactNode }) {
  const safe = safeHref(href);
  if (!safe) return null;
  if (safe.startsWith("/")) return <a href={safe} className={className}>{children}</a>;
  return <a href={safe} className={className} rel="noopener noreferrer nofollow" target={safe.startsWith("mailto:") ? undefined : "_blank"}>{children}</a>;
}

/**
 * Enkel, sikker formatering (ingen HTML):
 *   ## Overskrift   ### Mindre overskrift   - punkt   1. nummereret   > citat
 *   **fed**   *kursiv*   [linktekst](https://…)
 * Tom linje = nyt afsnit.
 */
export function RichText({ text, className = "text-base text-muted" }: { text: string; className?: string }) {
  type Group = { kind: "p" | "ul" | "ol" | "quote" | "h2" | "h3"; lines: string[] };
  const groups: Group[] = [];
  const push = (kind: Group["kind"], line: string) => {
    const last = groups[groups.length - 1];
    if (last && last.kind === kind && kind !== "h2" && kind !== "h3") last.lines.push(line);
    else groups.push({ kind, lines: [line] });
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) { groups.push({ kind: "p", lines: [] }); continue; }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^\s*###\s+(.*)$/))) push("h3", m[1]);
    else if ((m = line.match(/^\s*##?\s+(.*)$/))) push("h2", m[1]);
    else if ((m = line.match(/^\s*[-•*]\s+(.*)$/))) push("ul", m[1]);
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) push("ol", m[1]);
    else if ((m = line.match(/^\s*>\s?(.*)$/))) push("quote", m[1]);
    else push("p", line.trim());
  }
  return (
    <div className={`space-y-4 leading-relaxed ${className}`}>
      {groups.filter((g) => g.lines.length).map((g, i) => {
        switch (g.kind) {
          case "h2": return <h3 key={i} className="pt-2 font-display text-3xl text-heading">{inline(g.lines[0])}</h3>;
          case "h3": return <h4 key={i} className="pt-1 text-xl font-bold text-heading">{inline(g.lines[0])}</h4>;
          case "ul": return <ul key={i} className="list-disc space-y-1 pl-5">{g.lines.map((l, j) => <li key={j}>{inline(l)}</li>)}</ul>;
          case "ol": return <ol key={i} className="list-decimal space-y-1 pl-5">{g.lines.map((l, j) => <li key={j}>{inline(l)}</li>)}</ol>;
          case "quote": return <blockquote key={i} className="border-l-4 border-primary pl-4 text-lg italic text-fg">{g.lines.map((l, j) => <span key={j} className="block">{inline(l)}</span>)}</blockquote>;
          default: return <p key={i}>{g.lines.map((l, j) => <span key={j}>{j ? <br /> : null}{inline(l)}</span>)}</p>;
        }
      })}
    </div>
  );
}

/** **fed**, *kursiv* og [tekst](link) – alt andet vises som ren tekst. */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+?)\*\*|\*([^*\s][^*]*?)\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(<strong key={k++} className="font-bold text-fg">{m[1]}</strong>);
    else if (m[2] !== undefined) out.push(<em key={k++}>{m[2]}</em>);
    else {
      const href = safeHref(m[4]);
      out.push(href ? <SmartLink key={k++} href={href} className="font-semibold text-primary underline underline-offset-2">{m[3]}</SmartLink> : m[3]);
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Billede eller video (YouTube / mp4) i 16:9. */
export function MediaFrame({ imageId, videoUrl, alt = "", title = "Video", className = "" }: { imageId?: string; videoUrl?: string; alt?: string; title?: string; className?: string }) {
  if (videoUrl) {
    const yt = youtubeId(videoUrl);
    return (
      <div className={`relative aspect-video overflow-hidden rounded-card border border-line bg-black ${className}`}>
        {yt ? (
          <iframe title={title} src={`https://www.youtube-nocookie.com/embed/${yt}?rel=0&modestbranding=1`} className="absolute inset-0 size-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen loading="lazy" />
        ) : (
          <video src={videoUrl} className="absolute inset-0 size-full object-contain" controls playsInline preload="metadata" />
        )}
      </div>
    );
  }
  if (imageId) return <img src={mediaUrl(imageId)} alt={alt} className={`w-full rounded-card border border-line object-cover ${className}`} loading="lazy" />;
  return null;
}

const btn = "inline-flex min-h-12 items-center rounded-full bg-primary px-6 text-base font-semibold text-primary-fg transition hover:opacity-90";

const eyebrowCls = "text-sm font-semibold uppercase tracking-[0.2em] text-accent";
const titleCls = "font-display text-4xl text-heading sm:text-5xl";

function Head({ eyebrow, heading, text }: { eyebrow?: string; heading: string; text?: string }) {
  return (
    <>
      {eyebrow ? <p className={eyebrowCls}>{eyebrow}</p> : null}
      {heading ? <h2 className={`${eyebrow ? "mt-3 " : ""}${titleCls}`}>{heading}</h2> : null}
      {text ? <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">{text}</p> : null}
    </>
  );
}

function Band({ tinted, children, narrow }: { tinted: boolean; children: ReactNode; narrow?: boolean }) {
  return (
    <section className={tinted ? "border-y border-line bg-surface-2/60" : ""}>
      <div className={`mx-auto px-5 py-20 ${narrow ? "max-w-3xl" : "max-w-6xl"}`}>{children}</div>
    </section>
  );
}

function CmsBlock({ block, extras, tinted }: { block: Block; extras: Extras; tinted: boolean }) {
  switch (block.type) {
    case "hero": {
      const side = block.imageId
        ? <img src={mediaUrl(block.imageId)} alt="" className="w-full rounded-card border border-line object-cover shadow-sm" />
        : block.accountButtons ? extras.heroShowcase ?? null : null;
      return (
        <section className="border-b border-line">
          <div className={`mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 sm:py-24 ${side ? "lg:grid-cols-[1.1fr_0.9fr]" : ""}`}>
            <div>
              {block.eyebrow ? <p className={eyebrowCls}>{block.eyebrow}</p> : null}
              <h1 className="mt-4 max-w-xl font-display text-5xl text-heading sm:text-7xl">{block.heading}</h1>
              {block.text ? <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">{block.text}</p> : null}
              {(block.ctaLabel && block.ctaHref) || block.accountButtons ? (
                <div className="mt-9 flex min-h-12 flex-wrap gap-3">
                  {block.ctaLabel && block.ctaHref ? <SmartLink href={block.ctaHref} className={btn}>{block.ctaLabel}</SmartLink> : null}
                  {block.accountButtons ? extras.accountButtons : null}
                </div>
              ) : null}
            </div>
            {side}
          </div>
        </section>
      );
    }
    case "text":
      return (
        <section className="mx-auto max-w-3xl px-5 py-12">
          {block.heading ? <h2 className="mb-4 font-display text-4xl text-heading">{block.heading}</h2> : null}
          <RichText text={block.body} />
        </section>
      );
    case "pagetop":
    case "pagecontent":
      return null;
    case "events":
      return <EventsSection block={block} />;
    case "mediatext": {
      const media = <MediaFrame imageId={block.imageId} videoUrl={block.videoUrl} alt={block.alt} title={block.heading || "Video"} />;
      const hasMedia = Boolean(block.imageId || block.videoUrl);
      return (
        <section className="mx-auto max-w-6xl px-5 py-14">
          <div className={`grid items-center gap-10 ${hasMedia ? "lg:grid-cols-2" : ""}`}>
            <div className={block.side === "left" ? "lg:order-2" : ""}>
              <Head eyebrow={block.eyebrow} heading={block.heading} />
              {block.body ? <div className={block.heading || block.eyebrow ? "mt-5" : ""}><RichText text={block.body} className="text-lg text-muted" /></div> : null}
              {block.ctaLabel && block.ctaHref ? <div className="mt-7"><SmartLink href={block.ctaHref} className={btn}>{block.ctaLabel}</SmartLink></div> : null}
            </div>
            {hasMedia ? <div className={block.side === "left" ? "lg:order-1" : ""}>{media}</div> : null}
          </div>
        </section>
      );
    }
    case "video":
      return block.videoUrl ? (
        <section className="mx-auto max-w-5xl px-5 py-12">
          {block.heading || block.text ? <div className="mb-6 text-center"><Head heading={block.heading} /> {block.text ? <p className="mx-auto mt-3 max-w-2xl text-lg text-muted">{block.text}</p> : null}</div> : null}
          <MediaFrame videoUrl={block.videoUrl} title={block.heading || block.caption || "Video"} className="shadow-xl" />
          {block.caption ? <p className="mt-3 text-center text-sm text-muted">{block.caption}</p> : null}
        </section>
      ) : null;
    case "quote":
      return block.text ? (
        <section className="mx-auto max-w-4xl px-5 py-14">
          <figure className="relative rounded-[1.5rem] border border-line bg-surface p-8 sm:p-12">
            <span aria-hidden="true" className="absolute -top-6 left-8 font-display text-8xl leading-none text-primary">“</span>
            <blockquote className="font-display text-2xl leading-snug text-heading sm:text-3xl">{block.text}</blockquote>
            {block.name || block.role ? (
              <figcaption className="mt-6 flex items-center gap-4">
                {block.imageId ? <img src={mediaUrl(block.imageId)} alt="" className="size-14 rounded-full border border-line object-cover" loading="lazy" /> : null}
                <span><b className="block text-fg">{block.name}</b>{block.role ? <span className="text-sm text-muted">{block.role}</span> : null}</span>
              </figcaption>
            ) : null}
          </figure>
        </section>
      ) : null;
    case "notice": {
      const tone = { info: "border-sky-400/50 bg-sky-400/10", success: "border-emerald-400/50 bg-emerald-400/10", warning: "border-amber-400/60 bg-amber-400/10", accent: "border-primary/60 bg-primary/10" }[block.tone];
      const icon = { info: "ℹ️", success: "✅", warning: "⚠️", accent: "📣" }[block.tone];
      return block.heading || block.body ? (
        <section className="mx-auto max-w-4xl px-5 py-8">
          <div role={block.tone === "warning" ? "alert" : "note"} className={`flex gap-4 rounded-card border-2 p-5 sm:p-6 ${tone}`}>
            <span aria-hidden="true" className="text-2xl leading-none">{icon}</span>
            <div className="min-w-0">
              {block.heading ? <h2 className="font-display text-2xl text-heading">{block.heading}</h2> : null}
              {block.body ? <div className={block.heading ? "mt-2" : ""}><RichText text={block.body} className="text-base text-fg" /></div> : null}
            </div>
          </div>
        </section>
      ) : null;
    }
    case "buttons":
      return block.items.length ? (
        <section className="mx-auto max-w-6xl px-5 py-8">
          <div className={`flex flex-wrap gap-3 ${block.align === "center" ? "justify-center" : ""}`}>
            {block.items.map((b, i) => (
              <SmartLink key={i} href={b.href} className={b.style === "ghost" ? "inline-flex min-h-12 items-center rounded-full border border-line bg-surface px-6 text-base font-semibold text-fg transition hover:border-primary" : btn}>{b.label}</SmartLink>
            ))}
          </div>
        </section>
      ) : null;
    case "image":
      return block.imageId ? (
        <figure className="mx-auto max-w-5xl px-5 py-10">
          <img src={mediaUrl(block.imageId)} alt={block.alt} className="w-full rounded-card border border-line object-cover" loading="lazy" />
          {block.caption ? <figcaption className="mt-3 text-center text-sm text-muted">{block.caption}</figcaption> : null}
        </figure>
      ) : null;
    case "features":
      return (
        <Band tinted={tinted}>
          <Head eyebrow={block.eyebrow} heading={block.heading} text={block.text} />
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {block.items.map((item, i) => (
              <article key={i} className="rounded-card border border-line bg-surface p-6">
                <span aria-hidden="true" className="mb-4 block h-1 w-10 rounded-full bg-accent/70" />
                <h3 className="font-display text-2xl text-heading">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{item.text}</p>
              </article>
            ))}
          </div>
        </Band>
      );
    case "steps":
      return (
        <Band tinted={tinted}>
          <Head eyebrow={block.eyebrow} heading={block.heading} text={block.text} />
          <ol className="mt-10 grid gap-5 md:grid-cols-3">
            {block.items.map((item, i) => (
              <li key={i} className="rounded-card border border-line bg-surface p-6">
                <span className="inline-grid min-w-12 place-items-center rounded-lg border border-primary px-2 py-1 font-display text-3xl text-primary">{String(i + 1).padStart(2, "0")}</span>
                <h3 className="mt-2 font-display text-2xl text-heading">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{item.text}</p>
              </li>
            ))}
          </ol>
        </Band>
      );
    case "sports":
      return (
        <Band tinted={tinted}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <Head eyebrow={block.eyebrow} heading={block.heading} text={block.text} />
              <p className="mt-3 text-sm text-muted">{SPORTS.length} sportsgrene i kataloget.</p>
            </div>
            <Link to="/sport" className="inline-flex min-h-12 items-center rounded-full border border-line bg-surface px-6 font-semibold text-fg hover:border-primary">Se alle sportsgrene og regler</Link>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {SPORT_GROUPS.map((group) => (
              <article key={group} className="rounded-card border border-line bg-surface p-6">
                <h3 className="font-display text-2xl text-heading">{group}</h3>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {SPORTS.filter((sp) => sp.group === group).map((sp) => (
                    <li key={sp.id}>
                      <Link to="/sport/$sportId" params={{ sportId: sp.id }} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-bg px-3 text-sm text-fg hover:border-primary">
                        <span aria-hidden="true">{sp.emoji}</span>
                        {sp.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </Band>
      );
    case "rules":
      return (
        <Band tinted={tinted}>
          <div className="grid gap-12 lg:grid-cols-2">
            <div>
              {block.eyebrow ? <p className={eyebrowCls}>{block.eyebrow}</p> : null}
              {block.heading ? <h2 className={`mt-3 ${titleCls}`}>{block.heading}</h2> : null}
              {block.text ? <div className="mt-5"><RichText text={block.text} /></div> : null}
            </div>
            <ul className="grid content-start gap-4">
              {block.items.map((item, i) => (
                <li key={i} className="rounded-card border border-line bg-surface p-5">
                  {item.tag ? <span className="inline-flex rounded-full bg-accent/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-accent">{item.tag}</span> : null}
                  <p className="mt-3 text-sm leading-relaxed text-muted">{item.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </Band>
      );
    case "cta":
      return <CtaSection block={block} />;
    case "stats":
      return <StatsSection block={block} />;
    case "slideshow":
      return <SlideshowSection block={block} />;
    case "venues":
      return <VenuesSection block={block} />;
    case "faq":
      return (
        <Band tinted={tinted} narrow>
          <Head eyebrow={block.eyebrow} heading={block.heading} />
          <div className="mt-8 divide-y divide-line rounded-card border border-line bg-surface">
            {block.items.map((item, i) => (
              <details key={i} className="px-6 py-5">
                <summary className="cursor-pointer list-none font-semibold text-fg">{item.q}</summary>
                <div className="mt-3"><RichText text={item.a} className="text-sm text-muted" /></div>
              </details>
            ))}
          </div>
        </Band>
      );
  }
}

/* ---------- Live-tal ---------- */

let statsCache: SiteStats | null = null;

function useInView<T extends Element>() {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); }
    }, { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}

/** Tæller op fra 0, når tallet kommer til syne (springes over ved "reducer bevægelse"). */
function CountUp({ value, run }: { value: number; run: boolean }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!run) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || value <= 0) { setShown(value); return; }
    const start = performance.now();
    const ms = Math.min(1600, 500 + value * 4);
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      setShown(Math.round(value * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, run]);
  return <span data-no-i18n="">{shown.toLocaleString("da-DK")}</span>;
}

function StatsSection({ block }: { block: StatsBlock }) {
  const [stats, setStats] = useState<SiteStats | null>(statsCache);
  const [ref, seen] = useInView<HTMLElement>();
  useEffect(() => {
    let alive = true;
    const load = () => getSiteStats().then((s) => { statsCache = s; if (alive) setStats(s); }).catch(() => undefined);
    void load();
    const t = window.setInterval(load, 60_000);
    return () => { alive = false; window.clearInterval(t); };
  }, []);

  const top: { value: number; label: string }[] = stats ? [
    { value: stats.matchesToday, label: "Kampe spillet i dag" },
    { value: stats.matchesWeek, label: "Kampe denne uge" },
    { value: stats.matchesTotal, label: "Kampe i alt" },
    { value: stats.players, label: "Spillere i kartotekerne" },
  ] : [];
  const bottom: { value: number; label: string }[] = stats ? [
    { value: stats.venues, label: "Pubber, klubber og steder" },
    { value: stats.tournaments, label: "Turneringer" },
    { value: stats.sports, label: "Sportsgrene med egne regler" },
    { value: stats.languages, label: "Sprog på siden" },
  ] : [];

  return (
    <section ref={ref} aria-labelledby={block.heading ? `${block.id}-h` : undefined} className="relative overflow-hidden border-b border-line bg-bg">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-60 [background:radial-gradient(60%_80%_at_50%_0%,color-mix(in_oklab,var(--color-primary)_18%,transparent),transparent_70%)]" />
      <div className="relative mx-auto max-w-6xl px-5 py-16">
        <p className="flex items-center justify-center gap-2 text-center text-xs font-bold uppercase tracking-[0.25em] text-accent">
          <span aria-hidden="true" className="relative inline-flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2.5 rounded-full bg-primary" />
          </span>
          {block.eyebrow || "Live fra BanditBoard lige nu"}
        </p>
        {block.heading ? <h2 id={`${block.id}-h`} className="mt-3 text-center font-display text-4xl text-heading sm:text-5xl">{block.heading}</h2> : null}
        {stats ? (
          <>
            <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-4">
              {top.map((item) => (
                <div key={item.label} className="text-center">
                  <dd className="font-display text-5xl font-black italic leading-none tracking-tight text-heading tabular-nums [text-shadow:0_0_32px_color-mix(in_oklab,var(--color-primary)_35%,transparent)] sm:text-7xl"><CountUp value={item.value} run={seen} /></dd>
                  <dt className="mt-3 text-xs font-bold uppercase tracking-[0.18em] text-primary">{item.label}</dt>
                </div>
              ))}
            </dl>
            <div aria-hidden="true" className="mx-auto my-10 h-px max-w-3xl bg-gradient-to-r from-transparent via-line to-transparent" />
            <dl className="grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-4">
              {bottom.map((item) => (
                <div key={item.label} className="text-center">
                  <dd className="font-display text-4xl font-black italic leading-none tracking-tight text-muted tabular-nums sm:text-6xl"><CountUp value={item.value} run={seen} /></dd>
                  <dt className="mt-3 text-xs font-bold uppercase tracking-[0.18em] text-accent">{item.label}</dt>
                </div>
              ))}
            </dl>
            {stats.liveNow > 0 ? (
              <p className="mt-10 text-center text-sm text-muted">
                <Link to="/live" className="font-semibold text-primary hover:underline">{stats.liveNow} {stats.liveNow === 1 ? "bord spiller lige nu" : "borde spiller lige nu"} →</Link>
              </p>
            ) : null}
          </>
        ) : (
          <div className="mt-10 grid grid-cols-2 gap-6 lg:grid-cols-4" aria-hidden="true">
            {Array.from({ length: 8 }).map((_, i) => <div key={i} className="mx-auto h-20 w-32 animate-pulse rounded-xl bg-surface-2" />)}
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- Kommende begivenheder ---------- */

function EventsSection({ block }: { block: EventsBlock }) {
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  useEffect(() => {
    listEvents({ data: { from: new Date().toISOString() } })
      .then((x) => setEvents(x.filter((e) => e.status !== "draft").slice(0, block.count)))
      .catch(() => setEvents([]));
  }, [block.count]);
  // Ingen kommende begivenheder: sektionen skjules helt.
  if (!events?.length) return null;
  return (
    <section className="border-b border-line">
      <div className="mx-auto max-w-6xl px-5 py-14">
        <div className="flex flex-wrap items-end gap-3">
          <div className="mr-auto">
            {block.eyebrow ? <p className={eyebrowCls}>{block.eyebrow}</p> : null}
            {block.heading ? <h2 className={`${block.eyebrow ? "mt-3 " : ""}${titleCls}`}>{block.heading}</h2> : null}
          </div>
          <SmartLink href="/begivenheder" className="font-semibold text-primary underline underline-offset-4">Se alle begivenheder</SmartLink>
        </div>
        <div className="mt-8 grid gap-3">{events.map((e) => <EventCard key={e.id} e={e} />)}</div>
      </div>
    </section>
  );
}

/* ---------- Diashow ---------- */

function SlideshowSection({ block }: { block: SlideshowBlock }) {
  const items = block.items.filter((x) => (x.kind === "image" ? x.imageId : x.videoUrl));
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [reduce, setReduce] = useState(false);
  const startX = useRef<number | null>(null);
  const count = items.length;
  const current = items[Math.min(index, Math.max(0, count - 1))];

  useEffect(() => {
    setReduce(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  }, []);
  // Skift automatisk mellem billeder – men ikke når en video vises, musen er over, eller man har trykket pause.
  useEffect(() => {
    if (count < 2 || paused || hover || reduce || current?.kind === "video") return;
    const t = window.setTimeout(() => setIndex((i) => (i + 1) % count), block.seconds * 1000);
    return () => window.clearTimeout(t);
  }, [index, count, paused, hover, reduce, current?.kind, block.seconds]);

  if (!block.visible || count === 0 || !current) return null;
  const go = (i: number) => setIndex(((i % count) + count) % count);
  const yt = current.kind === "video" ? youtubeId(current.videoUrl) : "";

  return (
    <section className="border-b border-line">
      <div className="mx-auto max-w-6xl px-5 py-16">
        <div className="text-center">
          {block.eyebrow ? <p className={eyebrowCls}>{block.eyebrow}</p> : null}
          {block.heading ? <h2 className={`${block.eyebrow ? "mt-3 " : ""}${titleCls}`}>{block.heading}</h2> : null}
          {block.text ? <p className="mx-auto mt-4 max-w-2xl text-lg leading-relaxed text-muted">{block.text}</p> : null}
        </div>
        <div
          role="region"
          aria-roledescription="diashow"
          aria-label={block.heading || "Diashow"}
          tabIndex={0}
          className="relative mt-10 overflow-hidden rounded-[1.5rem] border border-line bg-surface-2 shadow-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          onKeyDown={(e) => { if (e.key === "ArrowLeft") go(index - 1); if (e.key === "ArrowRight") go(index + 1); }}
          onPointerDown={(e) => { startX.current = e.clientX; }}
          onPointerUp={(e) => {
            if (startX.current === null) return;
            const dx = e.clientX - startX.current;
            startX.current = null;
            if (Math.abs(dx) > 50) go(index + (dx < 0 ? 1 : -1));
          }}
        >
          <div className="relative aspect-video w-full" aria-live={paused || hover ? "polite" : "off"}>
            {current.kind === "image" ? (
              <img key={current.imageId} src={mediaUrl(current.imageId)} alt={current.caption || ""} className="absolute inset-0 size-full object-cover motion-safe:animate-[fadein_.5s_ease]" draggable={false} />
            ) : yt ? (
              <iframe
                key={yt}
                title={current.caption || "Video"}
                src={`https://www.youtube-nocookie.com/embed/${yt}?rel=0&modestbranding=1`}
                className="absolute inset-0 size-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                loading="lazy"
              />
            ) : (
              <video key={current.videoUrl} src={current.videoUrl} className="absolute inset-0 size-full bg-black object-contain" controls playsInline preload="metadata" />
            )}
            {current.caption && current.kind === "image" ? (
              <p className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-5 pb-4 pt-12 text-left text-sm font-semibold text-white sm:text-base">{current.caption}</p>
            ) : null}
          </div>
          {current.caption && current.kind === "video" ? <p className="border-t border-line px-5 py-3 text-left text-sm font-semibold">{current.caption}</p> : null}
          {count > 1 ? (
            <>
              <button type="button" aria-label="Forrige" onClick={() => go(index - 1)} className="absolute left-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white backdrop-blur transition hover:bg-primary">
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
              <button type="button" aria-label="Næste" onClick={() => go(index + 1)} className="absolute right-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white backdrop-blur transition hover:bg-primary">
                <ChevronRight className="size-5" aria-hidden="true" />
              </button>
            </>
          ) : null}
        </div>
        {count > 1 ? (
          <div className="mt-4 flex items-center justify-center gap-3">
            <button type="button" aria-label={paused ? "Afspil" : "Pause"} onClick={() => setPaused((p) => !p)} className="grid size-11 place-items-center rounded-full border border-line text-muted hover:text-fg">
              {paused ? <Play className="size-4" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}
            </button>
            <div className="flex flex-wrap justify-center gap-1">
              {items.map((_, i) => (
                <button key={i} type="button" aria-label={`Vis ${i + 1} af ${count}`} aria-current={i === index} onClick={() => go(i)} className="grid size-11 place-items-center">
                  <span className={`block h-2 rounded-full transition-all ${i === index ? "w-6 bg-primary" : "w-2 bg-line"}`} />
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/* ---------- Steder med BanditBoard ---------- */

function VenuesSection({ block }: { block: VenuesBlock }) {
  const items = block.items.filter((x) => x.imageId);
  if (items.length === 0) return null;
  return (
    <section className="border-y border-line bg-surface-2/60">
      <div className="mx-auto max-w-6xl px-5 py-20">
        <div className="text-center">
          {block.eyebrow ? <p className={eyebrowCls}>{block.eyebrow}</p> : null}
          {block.heading ? <h2 className={`${block.eyebrow ? "mt-3 " : ""}${titleCls}`}>{block.heading}</h2> : null}
          {block.text ? <p className="mx-auto mt-4 max-w-2xl text-lg leading-relaxed text-muted">{block.text}</p> : null}
        </div>
        <ul className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((item, i) => {
            const card = (
              <span className="group flex h-28 items-center justify-center rounded-card border border-line bg-white p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-primary hover:shadow-lg motion-reduce:transition-none motion-reduce:hover:translate-y-0">
                <img src={mediaUrl(item.imageId)} alt={item.name || "Logo"} loading="lazy" className="max-h-full max-w-full object-contain" />
              </span>
            );
            const href = safeHref(item.href);
            return (
              <li key={`${item.imageId}-${i}`}>
                {href ? (
                  <a href={href} title={item.name} target={href.startsWith("/") ? undefined : "_blank"} rel={href.startsWith("/") ? undefined : "noopener noreferrer nofollow"} className="block rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">{card}</a>
                ) : card}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* ---------- Opfordring med knapper ---------- */

let settingsCache: PublicSettings | null = null;

function CtaSection({ block }: { block: CtaBlock }) {
  const [settings, setSettings] = useState<PublicSettings | null>(settingsCache);
  useEffect(() => {
    if (!block.phoneButton || settingsCache) return;
    getSiteSettings().then((s) => { settingsCache = s; setSettings(s); }).catch(() => undefined);
  }, [block.phoneButton]);
  const phone = block.phoneButton ? (settings?.contactPhone || "").trim() : "";
  const tel = phone ? safeHref(`tel:${phone.replace(/[^\d+]/g, "")}`) : "";
  const ghost = "inline-flex min-h-12 items-center gap-2 rounded-full border border-line bg-bg px-6 text-base font-semibold text-fg transition hover:border-primary";
  const buttons = [
    block.label && block.href ? <SmartLink key="1" href={block.href} className={btn}>{block.href.startsWith("mailto:") ? <Mail className="mr-2 size-4" aria-hidden="true" /> : null}{block.label}</SmartLink> : null,
    tel ? <a key="tel" href={tel} className={ghost}><Phone className="size-4" aria-hidden="true" />Ring {phone}</a> : null,
    block.label2 && block.href2 ? <SmartLink key="2" href={block.href2} className={ghost}>{block.label2}</SmartLink> : null,
    block.label3 && block.href3 ? <SmartLink key="3" href={block.href3} className={ghost}>{block.label3}</SmartLink> : null,
  ].filter(Boolean);
  return (
    <section className="mx-auto max-w-6xl px-5 py-16">
      <div className="arena-glow relative overflow-hidden rounded-[2rem] border border-line bg-surface px-6 py-14 text-center sm:px-12">
        <div aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/2 h-48 w-[36rem] -translate-x-1/2 rounded-full bg-primary/20 blur-3xl" />
        <h2 className="relative font-display text-4xl text-heading sm:text-5xl">{block.heading}</h2>
        {block.text ? <p className="relative mx-auto mt-4 max-w-2xl text-lg text-muted">{block.text}</p> : null}
        {buttons.length ? <div className="relative mt-8 flex flex-wrap justify-center gap-3">{buttons}</div> : null}
      </div>
    </section>
  );
}

export function NotFoundPage() {
  return (
    <section className="mx-auto max-w-3xl px-5 py-24 text-center">
      <h1 className="font-display text-5xl text-heading">Siden findes ikke</h1>
      <p className="mt-4 text-muted">Den er måske flyttet eller ikke udgivet endnu.</p>
      <Link to="/" className="mt-8 inline-flex min-h-12 items-center rounded-full bg-primary px-6 font-semibold text-primary-fg">Til forsiden</Link>
    </section>
  );
}

/* ---------- Faste sider: redigerbar top og ekstra sektioner ---------- */

/** Overskrift, indledning og evt. billede/video øverst på en fast side. Tomme felter = standardteksten. */
export function FixedTop({ page, eyebrow, heading, text, h1Class = "mt-1 font-display text-5xl sm:text-6xl", children }: {
  page: CmsPageLike | null | undefined;
  eyebrow: string;
  heading: string;
  text?: string;
  h1Class?: string;
  children?: ReactNode;
}) {
  const top = page?.blocks.find((b) => b.type === "pagetop");
  const t = top && top.type === "pagetop" ? top : null;
  const intro = t?.text || text || "";
  return (
    <>
      <p className="font-display text-lg tracking-widest text-primary">{t?.eyebrow || eyebrow}</p>
      <h1 className={h1Class}>{t?.heading || heading}</h1>
      {intro ? (t?.text ? <div className="mt-3 max-w-2xl"><RichText text={intro} /></div> : <p className="mt-3 max-w-2xl text-muted">{intro}</p>) : null}
      {children}
      {t && (t.imageId || t.videoUrl) ? <div className="mt-6 max-w-4xl"><MediaFrame imageId={t.imageId} videoUrl={t.videoUrl} title={t.heading || heading} /></div> : null}
    </>
  );
}

type CmsPageLike = { blocks: Block[] };

/** Sektioner før ("over") eller efter ("under") sidens faste indhold. */
export function FixedSections({ page, where }: { page: CmsPageLike | null | undefined; where: "over" | "under" }) {
  if (!page) return null;
  const blocks = page.blocks.filter((b) => b.type !== "pagetop");
  const at = blocks.findIndex((b) => b.type === "pagecontent");
  const list = (where === "over" ? blocks.slice(0, Math.max(0, at)) : blocks.slice(at + 1)).filter((b) => b.type !== "pagecontent");
  if (!list.length) return null;
  return <div className={where === "over" ? "-mx-4 sm:-mx-5" : ""}><CmsBlocks blocks={list} /></div>;
}
