import { Bold, Eye, Heading2, Heading3, Italic, Link2, List, ListOrdered, Quote } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { RichText } from "@/components/cms-blocks";

const area = "min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-fg outline-none focus-visible:border-primary min-h-28 py-2 leading-relaxed";

/** Tekstfelt med knapper til formatering. Gemmes som enkel tekst-markering (ingen HTML). */
export function RichArea({ label, value, onChange, max = 8000, rows = "min-h-48", placeholder }: { label: string; value: string; onChange: (v: string) => void; max?: number; rows?: string; placeholder?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const apply = (kind: "bold" | "italic" | "link" | "h2" | "h3" | "ul" | "ol" | "quote") => {
    const el = ref.current;
    if (!el) return;
    const a = el.selectionStart, b = el.selectionEnd;
    const sel = value.slice(a, b);
    let next = value, from = a, to = b;
    const wrap = (l: string, r: string, fallback: string) => {
      const t = sel || fallback;
      next = value.slice(0, a) + l + t + r + value.slice(b);
      from = a + l.length; to = from + t.length;
    };
    if (kind === "bold") wrap("**", "**", "fed tekst");
    else if (kind === "italic") wrap("*", "*", "kursiv tekst");
    else if (kind === "link") {
      const url = window.prompt("Link (fx https://… eller /kontakt)", "https://");
      if (!url) return;
      wrap("[", `](${url.trim()})`, "linktekst");
    } else {
      // Linjeformater: sæt præfiks på hver markeret linje.
      const lineStart = value.lastIndexOf("\n", a - 1) + 1;
      const lineEnd = value.indexOf("\n", b) === -1 ? value.length : value.indexOf("\n", b);
      const lines = value.slice(lineStart, lineEnd).split("\n");
      const prefix = (i: number) => ({ h2: "## ", h3: "### ", ul: "- ", ol: `${i + 1}. `, quote: "> " }[kind]);
      const clean = (l: string) => l.replace(/^\s*(#{1,3}\s+|[-•*]\s+|\d+[.)]\s+|>\s?)/, "");
      const out = lines.map((l, i) => prefix(i) + (clean(l) || (kind === "h2" || kind === "h3" ? "Overskrift" : "")));
      next = value.slice(0, lineStart) + out.join("\n") + value.slice(lineEnd);
      from = lineStart; to = lineStart + out.join("\n").length;
    }
    onChange(next.slice(0, max));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(from, to); });
  };
  const tools: [Parameters<typeof apply>[0], string, ReactNode][] = [
    ["bold", "Fed", <Bold key="b" className="size-4" />],
    ["italic", "Kursiv", <Italic key="i" className="size-4" />],
    ["h2", "Overskrift", <Heading2 key="h2" className="size-4" />],
    ["h3", "Mindre overskrift", <Heading3 key="h3" className="size-4" />],
    ["ul", "Punktliste", <List key="ul" className="size-4" />],
    ["ol", "Nummereret liste", <ListOrdered key="ol" className="size-4" />],
    ["quote", "Citat", <Quote key="q" className="size-4" />],
    ["link", "Link", <Link2 key="l" className="size-4" />],
  ];
  return (
    <div className="grid gap-1.5 text-sm font-semibold text-fg">
      <span>{label}</span>
      <div className="flex flex-wrap items-center gap-1 rounded-t-xl border border-b-0 border-line bg-surface-2 p-1" role="toolbar" aria-label={`Formatering: ${label}`}>
        {tools.map(([k, name, icon]) => (
          <button key={k} type="button" className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface hover:text-fg disabled:opacity-40" title={name} aria-label={name} disabled={preview} onMouseDown={(e) => e.preventDefault()} onClick={() => apply(k)}>{icon}</button>
        ))}
        <button type="button" className={`ml-auto inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs ${preview ? "bg-primary text-primary-fg" : "text-muted hover:text-fg"}`} aria-pressed={preview} onClick={() => setPreview((p) => !p)}><Eye className="size-4" />Forhåndsvis</button>
      </div>
      {preview ? (
        <div className={`${rows} rounded-b-xl border border-line bg-bg p-4 font-normal`}>{value.trim() ? <RichText text={value} /> : <p className="text-muted">Intet at vise endnu.</p>}</div>
      ) : (
        <textarea ref={ref} className={`${area} ${rows} rounded-t-none`} value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      <span className="text-xs font-normal text-muted">Markér tekst og tryk på en knap. Tom linje = nyt afsnit.</span>
    </div>
  );
}

