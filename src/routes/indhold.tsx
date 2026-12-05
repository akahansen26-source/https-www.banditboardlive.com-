import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, Bold, Eye, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListOrdered, Plus, Quote, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { RichText } from "@/components/cms-blocks";
import { SiteShell } from "@/components/site-shell";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getMe } from "@/lib/venues";
import { canManageContent, normalizeRole } from "@/lib/roles";
import { cmsDeleteMedia, cmsDeletePage, cmsListMedia, cmsListPages, cmsReorderNav, cmsSavePage, cmsUploadMedia } from "@/lib/cms/api";
import {
  BLOCK_LABEL,
  BLOCK_TYPES,
  FIXED_ONLY,
  FIXED_PAGES,
  HOME_SLUG,
  MAX_MEDIA_BYTES,
  defaultFixedBlocks,
  fixedPageFor,
  fixedSlug,
  isFixedSlug,
  MEDIA_TYPES,
  defaultHomeBlocks,
  slugify,
  type Block,
  type BlockType,
  type CmsPage,
  type MediaInfo,
  type PageInput,
} from "@/lib/cms/schema";

export const Route = createFileRoute("/indhold")({
  head: () => ({ meta: [{ title: "Rediger hjemmeside · BanditBoard Live" }, { name: "robots", content: "noindex" }] }),
  component: ContentAdmin,
});

const input = "min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-fg outline-none focus-visible:border-primary";
const area = `${input} min-h-28 py-2 leading-relaxed`;
const btn = "inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition disabled:opacity-50";
const btnPrimary = `${btn} bg-primary text-primary-fg hover:opacity-90`;
const btnGhost = `${btn} border border-line bg-surface text-fg hover:border-primary`;
const iconBtn = "grid size-9 place-items-center rounded-lg border border-line bg-surface text-muted hover:text-fg disabled:opacity-40";

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function emptyBlock(type: BlockType): Block {
  const id = uid();
  switch (type) {
    case "hero": return { id, type, eyebrow: "", heading: "Overskrift", text: "", imageId: "", ctaLabel: "", ctaHref: "", accountButtons: false };
    case "text": return { id, type, heading: "", body: "" };
    case "image": return { id, type, imageId: "", alt: "", caption: "" };
    case "slideshow": return { id, type, eyebrow: "", heading: "BanditBoard Live i aktion", text: "", visible: false, seconds: 6, items: [] };
    case "features": return { id, type, eyebrow: "", heading: "", text: "", items: [{ title: "", text: "" }] };
    case "steps": return { id, type, eyebrow: "", heading: "", text: "", items: [{ title: "", text: "" }] };
    case "sports": return { id, type, eyebrow: "Sportsgrene", heading: "Sportsgrene med egne regler", text: "" };
    case "rules": return { id, type, eyebrow: "", heading: "", text: "", items: [{ tag: "", text: "" }] };
    case "cta": return { id, type, heading: "Klar til at løfte spiloplevelsen?", text: "", label: "Skriv til os", href: "/support", label2: "", href2: "", label3: "", href3: "", phoneButton: true };
    case "stats": return { id, type, eyebrow: "Live fra BanditBoard lige nu", heading: "" };
    case "venues": return { id, type, eyebrow: "Referencer", heading: "Steder med BanditBoard", text: "", items: [] };
    case "faq": return { id, type, eyebrow: "", heading: "Spørgsmål og svar", items: [{ q: "", a: "" }] };
    case "mediatext": return { id, type, eyebrow: "", heading: "Overskrift", body: "", imageId: "", videoUrl: "", alt: "", side: "right", ctaLabel: "", ctaHref: "" };
    case "video": return { id, type, heading: "", text: "", videoUrl: "", caption: "" };
    case "quote": return { id, type, text: "", name: "", role: "", imageId: "" };
    case "notice": return { id, type, tone: "info", heading: "", body: "" };
    case "buttons": return { id, type, align: "center", items: [{ label: "", href: "", style: "primary" }] };
    case "pagetop": return { ...defaultFixedBlocks()[0], id };
    case "pagecontent": return { id, type };
  }
}

const newPage = (): PageInput => ({ slug: "", title: "", description: "", status: "draft", showInNav: false, navOrder: 0, blocks: [] });

function ContentAdmin() {
  const { user, isPending } = useCurrentUserState();
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    if (!user) return;
    getMe()
      .then((p) => setAllowed(canManageContent(normalizeRole(p.role)) && p.accountStatus === "approved"))
      .catch(() => setAllowed(false));
  }, [user]);

  if (isPending) return <SiteShell><p className="mx-auto max-w-6xl px-5 py-16 text-muted">Indlæser…</p></SiteShell>;
  if (!user) return <RedirectToSignIn />;
  return (
    <SiteShell>
      {allowed === null ? (
        <p className="mx-auto max-w-6xl px-5 py-16 text-muted">Tjekker adgang…</p>
      ) : allowed ? (
        <Editor />
      ) : (
        <section className="mx-auto max-w-3xl px-5 py-20">
          <h1 className="font-display text-5xl">Ingen adgang</h1>
          <p className="mt-3 text-muted">Kun administratorer med rettigheden til hjemmesidens indhold kan redigere sider.</p>
        </section>
      )}
    </SiteShell>
  );
}

function Editor() {
  const [pages, setPages] = useState<CmsPage[]>([]);
  const [media, setMedia] = useState<MediaInfo[]>([]);
  const [draft, setDraft] = useState<PageInput | null>(null);
  const [tab, setTab] = useState<"pages" | "media">("pages");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    const [p, m] = await Promise.all([cmsListPages(), cmsListMedia()]);
    setPages(p);
    setMedia(m);
  }, []);

  useEffect(() => { reload().catch((e: Error) => setError(e.message)); }, [reload]);

  async function run(work: () => Promise<void>, ok: string) {
    setBusy(true); setError(""); setNote("");
    try { await work(); setNote(ok); } catch (e) { setError((e as Error).message || "Noget gik galt."); }
    finally { setBusy(false); }
  }

  const save = (status?: PageInput["status"]) => draft && run(async () => {
    const saved = await cmsSavePage({ data: { ...draft, status: status ?? draft.status } });
    setDraft(saved);
    await reload();
  }, status === "published" ? "Siden er udgivet." : "Ændringerne er gemt.");

  const remove = () => draft?.id && window.confirm(isFixedSlug(draft.slug) ? `Nulstil "${draft.title}" til standard? Dine sektioner og ændringer på siden slettes.` : `Slet siden "${draft.title}"? Det kan ikke fortrydes.`) && run(async () => {
    await cmsDeletePage({ data: { id: draft.id } });
    setDraft(null);
    await reload();
  }, draft && isFixedSlug(draft.slug) ? "Siden er nulstillet til standard." : "Siden er slettet.");

  const navPages = pages.filter((p) => p.showInNav && p.slug !== HOME_SLUG);
  const moveNav = (index: number, dir: -1 | 1) => run(async () => {
    const ids = navPages.map((p) => p.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    await cmsReorderNav({ data: { ids } });
    await reload();
  }, "Menuens rækkefølge er gemt.");

  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary">Administration</p>
          <h1 className="mt-2 font-display text-5xl">Rediger hjemmeside</h1>
          <p className="mt-2 max-w-2xl text-muted">Opret sider, byg dem op af sektioner, upload billeder, og vælg hvad der vises i menuen. Siden med adressen <code className="rounded bg-surface-2 px-1">{HOME_SLUG}</code> vises som ekstra sektioner på forsiden.</p>
        </div>
        <div className="flex gap-2" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "pages"} className={tab === "pages" ? btnPrimary : btnGhost} onClick={() => setTab("pages")}>Sider</button>
          <button type="button" role="tab" aria-selected={tab === "media"} className={tab === "media" ? btnPrimary : btnGhost} onClick={() => setTab("media")}>Billeder ({media.length})</button>
        </div>
      </div>

      <div aria-live="polite" className="mt-4 min-h-6 text-sm">
        {error ? <p className="text-danger">{error}</p> : note ? <p className="text-ok">{note}</p> : null}
      </div>

      {tab === "media" ? (
        <MediaLibrary media={media} busy={busy} run={run} reload={reload} />
      ) : (
        <div className="mt-4 grid gap-6 lg:grid-cols-[18rem_1fr]">
          <aside className="grid content-start gap-5">
            <button type="button" className={btnPrimary} onClick={() => { setDraft(newPage()); setNote(""); setError(""); }}><Plus className="size-4" />Ny side</button>
            <button type="button" className={btnGhost} onClick={() => {
              const home = pages.find((p) => p.slug === HOME_SLUG);
              setDraft(home ?? { ...newPage(), slug: HOME_SLUG, title: "Forside", blocks: defaultHomeBlocks() });
              setNote(home ? "" : "Forsiden er indlæst med standardindholdet. Ret det, og tryk Udgiv."); setError("");
            }}>Rediger forsiden</button>
            <div className="rounded-card border border-line bg-surface p-3">
              <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wider text-muted">Faste sider</p>
              <p className="px-2 pb-2 text-xs text-muted">Ret toppen, og tilføj tekst, billeder og video over eller under sidens eget indhold.</p>
              <ul className="grid gap-1">
                {FIXED_PAGES.map((f) => {
                  const saved = pages.find((p) => p.slug === fixedSlug(f.key));
                  const active = draft?.slug === fixedSlug(f.key);
                  return (
                    <li key={f.key}>
                      <button type="button" onClick={() => {
                        setDraft(saved ?? { ...newPage(), slug: fixedSlug(f.key), title: f.label, blocks: defaultFixedBlocks() });
                        setNote(""); setError("");
                      }} className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm ${active ? "bg-surface-2" : "hover:bg-surface-2"}`}>
                        <span className="truncate font-semibold">{f.label}</span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${saved?.status === "published" ? "bg-primary/10 text-primary" : "bg-surface-2 text-muted"}`}>{saved ? (saved.status === "published" ? "Tilpasset" : "Kladde") : "Standard"}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="rounded-card border border-line bg-surface p-3">
              <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-muted">Egne sider</p>
              {pages.filter((p) => !isFixedSlug(p.slug)).length === 0 ? <p className="px-2 text-sm text-muted">Ingen sider endnu.</p> : null}
              <ul className="grid gap-1">
                {pages.filter((p) => !isFixedSlug(p.slug)).map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => setDraft(p)} className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm ${draft?.id === p.id ? "bg-surface-2" : "hover:bg-surface-2"}`}>
                      <span className="truncate font-semibold">{p.title}</span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${p.status === "published" ? "bg-primary/10 text-primary" : "bg-surface-2 text-muted"}`}>{p.status === "published" ? "Udgivet" : "Kladde"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            {navPages.length ? (
              <div className="rounded-card border border-line bg-surface p-3">
                <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-muted">Rækkefølge i menuen</p>
                <ol className="grid gap-1">
                  {navPages.map((p, i) => (
                    <li key={p.id} className="flex items-center gap-2 px-2 py-1 text-sm">
                      <span className="mr-auto truncate">{p.title}{p.status !== "published" ? " (kladde)" : ""}</span>
                      <button type="button" className={iconBtn} disabled={busy || i === 0} onClick={() => moveNav(i, -1)} aria-label={`Flyt ${p.title} op`}><ArrowUp className="size-4" /></button>
                      <button type="button" className={iconBtn} disabled={busy || i === navPages.length - 1} onClick={() => moveNav(i, 1)} aria-label={`Flyt ${p.title} ned`}><ArrowDown className="size-4" /></button>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
          </aside>

          {draft ? (
            <PageForm draft={draft} setDraft={setDraft} media={media} busy={busy} onSave={save} onDelete={remove} />
          ) : (
            <div className="grid place-items-center rounded-card border border-dashed border-line bg-surface p-12 text-center text-muted">Vælg en side, eller opret en ny.</div>
          )}
        </div>
      )}
    </div>
  );
}

function L({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold text-fg">
      {label}
      {children}
      {hint ? <span className="text-xs font-normal text-muted">{hint}</span> : null}
    </label>
  );
}

function PageForm({ draft, setDraft, media, busy, onSave, onDelete }: {
  draft: PageInput;
  setDraft: (p: PageInput) => void;
  media: MediaInfo[];
  busy: boolean;
  onSave: (status?: PageInput["status"]) => void;
  onDelete: () => void;
}) {
  const [addType, setAddType] = useState<BlockType>("text");
  const set = (patch: Partial<PageInput>) => setDraft({ ...draft, ...patch });
  const setBlock = (i: number, block: Block) => set({ blocks: draft.blocks.map((b, j) => (j === i ? block : b)) });
  const move = (i: number, dir: -1 | 1) => {
    const blocks = [...draft.blocks];
    const j = i + dir;
    if (j < 0 || j >= blocks.length) return;
    [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
    set({ blocks });
  };
  const fixed = fixedPageFor(draft.slug);
  const publicUrl = fixed ? fixed.path : draft.slug === HOME_SLUG ? "/" : `/side/${draft.slug}`;
  const firstMovable = fixed ? 1 : 0;

  return (
    <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
      <div className="grid gap-4 rounded-card border border-line bg-surface p-6 sm:grid-cols-2">
        {fixed ? (
          <div className="sm:col-span-2">
            <h2 className="font-display text-3xl">{fixed.label}</h2>
            <p className="mt-1 text-sm text-muted">Fast side på <a href={fixed.path} target="_blank" rel="noreferrer" className="font-semibold text-primary">{fixed.path}</a>. Ret toppen, og tilføj sektioner over eller under sidens eget indhold. Ændringerne vises først, når du trykker Udgiv.</p>
          </div>
        ) : (
          <>
            <L label="Titel"><input className={input} value={draft.title} maxLength={120} required onChange={(e) => set({ title: e.target.value, slug: draft.id || draft.slug ? draft.slug : "" })} onBlur={() => !draft.slug && set({ slug: slugify(draft.title) })} /></L>
            <L label="Adresse" hint={`Vises på ${publicUrl}. Kun a-z, 0-9 og bindestreg.`}><input className={input} value={draft.slug} maxLength={60} onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} /></L>
            <L label="Kort beskrivelse (til søgemaskiner)"><input className={input} value={draft.description} maxLength={300} onChange={(e) => set({ description: e.target.value })} /></L>
          </>
        )}
        <div className="grid content-end gap-3 text-sm">
          {fixed ? null : <label className="flex items-center gap-2"><input type="checkbox" checked={draft.showInNav} disabled={draft.slug === HOME_SLUG} onChange={(e) => set({ showInNav: e.target.checked })} />Vis i menuen</label>}
          <p className="text-muted">Status: <strong className="text-fg">{draft.status === "published" ? "Udgivet" : "Kladde (kun synlig her)"}</strong></p>
        </div>
      </div>

      <div className="grid gap-4">
        {draft.blocks.map((block, i) => (
          <section key={block.id} className="rounded-card border border-line bg-surface p-5">
            <div className="mb-4 flex items-center gap-2">
              <h3 className="mr-auto font-display text-2xl">{i + 1}. {BLOCK_LABEL[block.type]}</h3>
              {block.type === "pagetop" ? null : (
                <>
                  <button type="button" className={iconBtn} disabled={i <= firstMovable} onClick={() => move(i, -1)} aria-label="Flyt sektion op"><ArrowUp className="size-4" /></button>
                  <button type="button" className={iconBtn} disabled={i === draft.blocks.length - 1} onClick={() => move(i, 1)} aria-label="Flyt sektion ned"><ArrowDown className="size-4" /></button>
                </>
              )}
              {FIXED_ONLY.includes(block.type) ? null : <button type="button" className={iconBtn} onClick={() => set({ blocks: draft.blocks.filter((_, j) => j !== i) })} aria-label="Fjern sektion"><Trash2 className="size-4" /></button>}
            </div>
            <BlockFields block={block} media={media} fixedKey={fixed?.key} onChange={(b) => setBlock(i, b)} />
          </section>
        ))}
        <div className="flex flex-wrap items-center gap-2 rounded-card border border-dashed border-line p-4">
          <select className={`${input} w-auto`} value={addType} onChange={(e) => setAddType(e.target.value as BlockType)} aria-label="Sektionstype">
            {BLOCK_TYPES.filter((t) => !FIXED_ONLY.includes(t)).map((t) => <option key={t} value={t}>{BLOCK_LABEL[t]}</option>)}
          </select>
          <button type="button" className={btnGhost} onClick={() => set({ blocks: [...draft.blocks, emptyBlock(addType)] })}><Plus className="size-4" />Tilføj sektion</button>
        </div>
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-line bg-bg/95 py-4 backdrop-blur">
        <button type="submit" className={btnGhost} disabled={busy}>Gem {draft.status === "published" ? "ændringer" : "kladde"}</button>
        {draft.status === "published" ? (
          <button type="button" className={btnGhost} disabled={busy} onClick={() => onSave("draft")}>Gør til kladde</button>
        ) : (
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => onSave("published")}>Udgiv</button>
        )}
        {draft.id && draft.status === "published" ? <a href={publicUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-primary">Se siden</a> : null}
        {draft.id ? <button type="button" className={`${btn} ml-auto text-danger`} disabled={busy} onClick={onDelete}><Trash2 className="size-4" />{fixed ? "Nulstil til standard" : "Slet side"}</button> : null}
      </div>
    </form>
  );
}

function ImagePick({ value, media, onChange }: { value: string; media: MediaInfo[]; onChange: (id: string) => void }) {
  return (
    <L label="Billede" hint={media.length ? undefined : "Upload først billeder under fanen Billeder."}>
      <select className={input} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Intet billede</option>
        {media.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </L>
  );
}

function BlockFields({ block, media, onChange, fixedKey }: { block: Block; media: MediaInfo[]; onChange: (b: Block) => void; fixedKey?: string }) {
  switch (block.type) {
    case "pagetop": {
      const def = FIXED_PAGES.find((p) => p.key === fixedKey);
      return (
        <div className="grid gap-3">
          <p className="text-sm text-muted">Tomme felter viser standardteksten (den grå tekst). Billede eller video vises under indledningen.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <L label="Lille overskrift"><input className={input} value={block.eyebrow} maxLength={60} placeholder={def?.eyebrow} onChange={(e) => onChange({ ...block, eyebrow: e.target.value })} /></L>
            <L label="Overskrift"><input className={input} value={block.heading} maxLength={140} placeholder={def?.heading} onChange={(e) => onChange({ ...block, heading: e.target.value })} /></L>
          </div>
          <RichArea label="Indledning" rows="min-h-28" max={1200} value={block.text} placeholder={def?.text || "Ingen indledning som standard"} onChange={(text) => onChange({ ...block, text })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <ImagePick value={block.imageId} media={media} onChange={(imageId) => onChange({ ...block, imageId })} />
            <VideoField value={block.videoUrl} onChange={(videoUrl) => onChange({ ...block, videoUrl })} />
          </div>
        </div>
      );
    }
    case "pagecontent":
      return <p className="rounded-xl border border-dashed border-primary/60 bg-primary/5 px-4 py-3 text-sm text-muted">Her står sidens eget indhold – fx resultater, live-kampe, formularen eller priserne. Det kommer automatisk og kan ikke redigeres her. Flyt denne boks op eller ned for at vælge, om dine sektioner står over eller under det.</p>;
    case "mediatext":
      return (
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <L label="Lille overskrift"><input className={input} value={block.eyebrow} maxLength={60} onChange={(e) => onChange({ ...block, eyebrow: e.target.value })} /></L>
            <L label="Overskrift"><input className={input} value={block.heading} maxLength={140} onChange={(e) => onChange({ ...block, heading: e.target.value })} /></L>
          </div>
          <RichArea label="Tekst" max={4000} value={block.body} onChange={(body) => onChange({ ...block, body })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <ImagePick value={block.imageId} media={media} onChange={(imageId) => onChange({ ...block, imageId, alt: block.alt || media.find((m) => m.id === imageId)?.alt || "" })} />
            <VideoField value={block.videoUrl} onChange={(videoUrl) => onChange({ ...block, videoUrl })} />
            <L label="Billedet/videoen står"><select className={input} value={block.side} onChange={(e) => onChange({ ...block, side: e.target.value === "left" ? "left" : "right" })}><option value="right">Til højre for teksten</option><option value="left">Til venstre for teksten</option></select></L>
            <L label="Alternativ tekst til billedet"><input className={input} value={block.alt} maxLength={200} onChange={(e) => onChange({ ...block, alt: e.target.value })} /></L>
            <L label="Knaptekst (valgfri)"><input className={input} value={block.ctaLabel} maxLength={40} onChange={(e) => onChange({ ...block, ctaLabel: e.target.value })} /></L>
            <L label="Knaplink" hint="Fx /kontakt eller https://…"><input className={input} value={block.ctaHref} maxLength={500} onChange={(e) => onChange({ ...block, ctaHref: e.target.value })} /></L>
          </div>
          <p className="text-xs text-muted">Vælger du både billede og video, vises videoen.</p>
        </div>
      );
    case "video":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><VideoField value={block.videoUrl} onChange={(videoUrl) => onChange({ ...block, videoUrl })} /></div>
          <L label="Overskrift (valgfri)"><input className={input} value={block.heading} maxLength={140} onChange={(e) => onChange({ ...block, heading: e.target.value })} /></L>
          <L label="Tekst under videoen (valgfri)"><input className={input} value={block.caption} maxLength={200} onChange={(e) => onChange({ ...block, caption: e.target.value })} /></L>
          <div className="sm:col-span-2"><L label="Indledning (valgfri)"><input className={input} value={block.text} maxLength={600} onChange={(e) => onChange({ ...block, text: e.target.value })} /></L></div>
        </div>
      );
    case "quote":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><L label="Citat"><textarea className={area} value={block.text} maxLength={800} placeholder="Fx: Vores gæster elsker at følge med på storskærmen." onChange={(e) => onChange({ ...block, text: e.target.value })} /></L></div>
          <L label="Navn"><input className={input} value={block.name} maxLength={80} placeholder="Fx Jens Hansen" onChange={(e) => onChange({ ...block, name: e.target.value })} /></L>
          <L label="Titel eller sted (valgfri)"><input className={input} value={block.role} maxLength={120} placeholder="Fx Ejer, Café Højden" onChange={(e) => onChange({ ...block, role: e.target.value })} /></L>
          <ImagePick value={block.imageId} media={media} onChange={(imageId) => onChange({ ...block, imageId })} />
        </div>
      );
    case "notice":
      return (
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <L label="Farve"><select className={input} value={block.tone} onChange={(e) => onChange({ ...block, tone: (["info", "success", "warning", "accent"] as const).find((t) => t === e.target.value) ?? "info" })}>
              <option value="info">Blå – information</option>
              <option value="success">Grøn – god nyhed</option>
              <option value="warning">Gul – vigtigt / advarsel</option>
              <option value="accent">Orange – nyhed / kampagne</option>
            </select></L>
            <L label="Overskrift"><input className={input} value={block.heading} maxLength={140} onChange={(e) => onChange({ ...block, heading: e.target.value })} /></L>
          </div>
          <RichArea label="Tekst" rows="min-h-28" max={2000} value={block.body} onChange={(body) => onChange({ ...block, body })} />
        </div>
      );
    case "buttons":
      return (
        <div className="grid gap-3">
          <L label="Placering"><select className={`${input} max-w-xs`} value={block.align} onChange={(e) => onChange({ ...block, align: e.target.value === "left" ? "left" : "center" })}><option value="center">Midt på</option><option value="left">Til venstre</option></select></L>
          {block.items.map((item, i) => (
            <div key={i} className="grid gap-2 rounded-xl bg-surface-2 p-3 sm:grid-cols-[1fr_1.4fr_auto_auto]">
              <input className={input} placeholder="Knaptekst" value={item.label} maxLength={40} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <input className={input} placeholder="Link, fx /kontakt eller https://…" value={item.href} maxLength={500} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, href: e.target.value } : x)) })} />
              <select className={`${input} w-auto`} aria-label="Udseende" value={item.style} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, style: (e.target.value === "ghost" ? "ghost" : "primary") as "ghost" | "primary" } : x)) })}><option value="primary">Orange</option><option value="ghost">Diskret</option></select>
              <button type="button" className={iconBtn} onClick={() => onChange({ ...block, items: block.items.filter((_, j) => j !== i) })} aria-label="Fjern knap"><Trash2 className="size-4" /></button>
            </div>
          ))}
          {block.items.length < 6 ? <button type="button" className={`${btnGhost} justify-self-start`} onClick={() => onChange({ ...block, items: [...block.items, { label: "", href: "", style: (block.items.length ? "ghost" : "primary") as "ghost" | "primary" }] })}><Plus className="size-4" />Tilføj knap</button> : null}
        </div>
      );
    case "hero":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <L label="Lille overskrift"><input className={input} value={block.eyebrow} maxLength={60} onChange={(e) => onChange({ ...block, eyebrow: e.target.value })} /></L>
          <L label="Overskrift"><input className={input} value={block.heading} maxLength={140} onChange={(e) => onChange({ ...block, heading: e.target.value })} /></L>
          <div className="sm:col-span-2"><L label="Tekst"><textarea className={area} value={block.text} maxLength={600} onChange={(e) => onChange({ ...block, text: e.target.value })} /></L></div>
          <ImagePick value={block.imageId} media={media} onChange={(imageId) => onChange({ ...block, imageId })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <L label="Knaptekst"><input className={input} value={block.ctaLabel} maxLength={40} onChange={(e) => onChange({ ...block, ctaLabel: e.target.value })} /></L>
            <L label="Knaplink" hint="Fx /opret eller https://…"><input className={input} value={block.ctaHref} maxLength={500} onChange={(e) => onChange({ ...block, ctaHref: e.target.value })} /></L>
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={block.accountButtons} onChange={(e) => onChange({ ...block, accountButtons: e.target.checked })} />Vis login-knapper (Opret bruger / Åbn scoreboard) og scoreboard-eksemplet, når der ikke er valgt billede</label>
        </div>
      );
    case "text":
      return (
        <div className="grid gap-3">
          <L label="Overskrift (valgfri)"><input className={input} value={block.heading} maxLength={140} onChange={(e) => onChange({ ...block, heading: e.target.value })} /></L>
          <RichArea label="Tekst" value={block.body} onChange={(body) => onChange({ ...block, body })} />
        </div>
      );
    case "image":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <ImagePick value={block.imageId} media={media} onChange={(imageId) => onChange({ ...block, imageId, alt: block.alt || media.find((m) => m.id === imageId)?.alt || "" })} />
          <L label="Alternativ tekst" hint="Beskriv billedet for skærmlæsere."><input className={input} value={block.alt} maxLength={200} onChange={(e) => onChange({ ...block, alt: e.target.value })} /></L>
          <div className="sm:col-span-2"><L label="Billedtekst (valgfri)"><input className={input} value={block.caption} maxLength={300} onChange={(e) => onChange({ ...block, caption: e.target.value })} /></L></div>
        </div>
      );
    case "slideshow": {
      const setItem = (i: number, patch: Partial<(typeof block.items)[number]>) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
      const move = (i: number, d: number) => {
        const items = [...block.items];
        const j = i + d;
        if (j < 0 || j >= items.length) return;
        [items[i], items[j]] = [items[j], items[i]];
        onChange({ ...block, items });
      };
      const ready = block.items.filter((x) => x.imageId || x.videoUrl).length;
      return (
        <div className="grid gap-3">
          <label className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm ${block.visible ? "border-primary" : "border-line"}`}>
            <input type="checkbox" className="size-5" checked={block.visible} onChange={(e) => onChange({ ...block, visible: e.target.checked })} />
            <span><b>{block.visible ? "Diashowet er tændt" : "Diashowet er slukket"}</b> – {block.visible ? (ready ? "det vises på siden." : "men vises først, når der er mindst ét billede eller én video.") : "det vises ikke på siden, før du tænder det."}</span>
          </label>
          <HeadFields block={block} onChange={onChange} />
          <L label="Sekunder pr. billede" hint="Skifter automatisk mellem billeder. Videoer skifter ikke af sig selv.">
            <input type="number" className={`${input} max-w-32`} min={3} max={30} value={block.seconds} onChange={(e) => onChange({ ...block, seconds: Math.max(3, Math.min(30, Number(e.target.value) || 6)) })} />
          </L>
          {block.items.map((item, i) => (
            <div key={i} className="grid gap-2 rounded-xl bg-surface-2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-lg text-muted">{i + 1}</span>
                <select className={`${input} w-auto`} aria-label="Type" value={item.kind} onChange={(e) => setItem(i, { kind: e.target.value === "video" ? "video" : "image" })}>
                  <option value="image">Billede</option>
                  <option value="video">Video</option>
                </select>
                <span className="flex-1" />
                <button type="button" className={iconBtn} disabled={i === 0} onClick={() => move(i, -1)} aria-label="Flyt op"><ArrowUp className="size-4" /></button>
                <button type="button" className={iconBtn} disabled={i === block.items.length - 1} onClick={() => move(i, 1)} aria-label="Flyt ned"><ArrowDown className="size-4" /></button>
                <button type="button" className={iconBtn} onClick={() => onChange({ ...block, items: block.items.filter((_, j) => j !== i) })} aria-label="Fjern"><Trash2 className="size-4" /></button>
              </div>
              {item.kind === "image" ? (
                <select className={input} aria-label="Billede" value={item.imageId} onChange={(e) => setItem(i, { imageId: e.target.value, caption: item.caption || media.find((m) => m.id === e.target.value)?.alt || "" })}>
                  <option value="">Vælg billede (upload under fanen Billeder)</option>
                  {media.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              ) : (
                <L label="Videolink" hint="YouTube-link (fx https://youtu.be/…) eller et https-link til en .mp4/.webm-fil.">
                  <input className={input} value={item.videoUrl} maxLength={500} placeholder="https://www.youtube.com/watch?v=…" onChange={(e) => setItem(i, { videoUrl: e.target.value })} />
                </L>
              )}
              <input className={input} placeholder="Tekst under billedet (valgfri)" value={item.caption} maxLength={200} onChange={(e) => setItem(i, { caption: e.target.value })} />
            </div>
          ))}
          {block.items.length < 30 ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnGhost} onClick={() => onChange({ ...block, items: [...block.items, { kind: "image", imageId: "", videoUrl: "", caption: "" }] })}><Plus className="size-4" />Tilføj billede</button>
              <button type="button" className={btnGhost} onClick={() => onChange({ ...block, items: [...block.items, { kind: "video", imageId: "", videoUrl: "", caption: "" }] })}><Plus className="size-4" />Tilføj video</button>
            </div>
          ) : null}
        </div>
      );
    }
    case "features":
    case "steps":
      return (
        <div className="grid gap-3">
          <HeadFields block={block} onChange={onChange} />
          {block.items.map((item, i) => (
            <div key={i} className="grid gap-2 rounded-xl bg-surface-2 p-3 sm:grid-cols-[1fr_2fr_auto]">
              <input className={input} placeholder="Titel" value={item.title} maxLength={80} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
              <input className={input} placeholder="Tekst" value={item.text} maxLength={400} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
              <button type="button" className={iconBtn} onClick={() => onChange({ ...block, items: block.items.filter((_, j) => j !== i) })} aria-label="Fjern punkt"><Trash2 className="size-4" /></button>
            </div>
          ))}
          {block.items.length < 12 ? <button type="button" className={`${btnGhost} justify-self-start`} onClick={() => onChange({ ...block, items: [...block.items, { title: "", text: "" }] })}><Plus className="size-4" />Tilføj punkt</button> : null}
        </div>
      );
    case "sports":
      return (
        <div className="grid gap-3">
          <HeadFields block={block} onChange={onChange} />
          <p className="text-sm text-muted">Listen over sportsgrene hentes automatisk fra appens sportskatalog.</p>
        </div>
      );
    case "rules":
      return (
        <div className="grid gap-3">
          <HeadFields block={block} onChange={onChange} long />
          {block.items.map((item, i) => (
            <div key={i} className="grid gap-2 rounded-xl bg-surface-2 p-3 sm:grid-cols-[1fr_2fr_auto]">
              <input className={input} placeholder="Mærkat, fx Officiel" value={item.tag} maxLength={30} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, tag: e.target.value } : x)) })} />
              <input className={input} placeholder="Forklaring" value={item.text} maxLength={400} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
              <button type="button" className={iconBtn} onClick={() => onChange({ ...block, items: block.items.filter((_, j) => j !== i) })} aria-label="Fjern punkt"><Trash2 className="size-4" /></button>
            </div>
          ))}
          {block.items.length < 12 ? <button type="button" className={`${btnGhost} justify-self-start`} onClick={() => onChange({ ...block, items: [...block.items, { tag: "", text: "" }] })}><Plus className="size-4" />Tilføj punkt</button> : null}
        </div>
      );
    case "cta":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <L label="Overskrift"><input className={input} value={block.heading} maxLength={140} onChange={(e) => onChange({ ...block, heading: e.target.value })} /></L>
          <L label="Tekst"><input className={input} value={block.text} maxLength={400} onChange={(e) => onChange({ ...block, text: e.target.value })} /></L>
          <L label="Knaptekst (hovedknap)"><input className={input} value={block.label} maxLength={40} onChange={(e) => onChange({ ...block, label: e.target.value })} /></L>
          <L label="Knaplink" hint="Fx /support, https://…, mailto:… eller tel:…"><input className={input} value={block.href} maxLength={500} onChange={(e) => onChange({ ...block, href: e.target.value })} /></L>
          <L label="Knap 2 – tekst (valgfri)"><input className={input} value={block.label2} maxLength={40} onChange={(e) => onChange({ ...block, label2: e.target.value })} /></L>
          <L label="Knap 2 – link"><input className={input} value={block.href2} maxLength={500} onChange={(e) => onChange({ ...block, href2: e.target.value })} /></L>
          <L label="Knap 3 – tekst (valgfri)"><input className={input} value={block.label3} maxLength={40} onChange={(e) => onChange({ ...block, label3: e.target.value })} /></L>
          <L label="Knap 3 – link"><input className={input} value={block.href3} maxLength={500} onChange={(e) => onChange({ ...block, href3: e.target.value })} /></L>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={block.phoneButton} onChange={(e) => onChange({ ...block, phoneButton: e.target.checked })} />Vis “Ring …”-knap med telefonnummeret fra sidefoden (sættes under Administration → Bund og sociale medier)</label>
        </div>
      );
    case "stats":
      return (
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <L label="Lille overskrift"><input className={input} value={block.eyebrow} maxLength={60} onChange={(e) => onChange({ ...block, eyebrow: e.target.value })} /></L>
            <L label="Overskrift (valgfri)"><input className={input} value={block.heading} maxLength={140} onChange={(e) => onChange({ ...block, heading: e.target.value })} /></L>
          </div>
          <p className="text-sm text-muted">Tallene hentes automatisk og opdateres hvert minut: kampe i dag, denne uge og i alt, spillere, steder, turneringer, sportsgrene og sprog.</p>
        </div>
      );
    case "venues":
      return (
        <div className="grid gap-3">
          <HeadFields block={block} onChange={onChange} />
          <p className="text-sm text-muted">Upload logoerne under fanen Billeder. Vis kun steder, der har sagt ja til det. Sektionen skjules, indtil der er mindst ét logo.</p>
          {block.items.map((item, i) => (
            <div key={i} className="grid gap-2 rounded-xl bg-surface-2 p-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <input className={input} placeholder="Navn, fx Café Højden" value={item.name} maxLength={80} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
              <select className={input} value={item.imageId} aria-label="Logo" onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, imageId: e.target.value, name: x.name || media.find((m) => m.id === e.target.value)?.alt || "" } : x)) })}>
                <option value="">Vælg logo</option>
                {media.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <input className={input} placeholder="Link (valgfrit)" value={item.href} maxLength={500} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, href: e.target.value } : x)) })} />
              <button type="button" className={iconBtn} onClick={() => onChange({ ...block, items: block.items.filter((_, j) => j !== i) })} aria-label="Fjern sted"><Trash2 className="size-4" /></button>
            </div>
          ))}
          {block.items.length < 60 ? <button type="button" className={`${btnGhost} justify-self-start`} onClick={() => onChange({ ...block, items: [...block.items, { name: "", imageId: "", href: "" }] })}><Plus className="size-4" />Tilføj sted</button> : null}
        </div>
      );
    case "faq":
      return (
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <L label="Lille overskrift"><input className={input} value={block.eyebrow} maxLength={60} onChange={(e) => onChange({ ...block, eyebrow: e.target.value })} /></L>
            <L label="Overskrift"><input className={input} value={block.heading} maxLength={140} onChange={(e) => onChange({ ...block, heading: e.target.value })} /></L>
          </div>
          {block.items.map((item, i) => (
            <div key={i} className="grid gap-2 rounded-xl bg-surface-2 p-3">
              <div className="flex gap-2">
                <input className={input} placeholder="Spørgsmål" value={item.q} maxLength={200} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)) })} />
                <button type="button" className={iconBtn} onClick={() => onChange({ ...block, items: block.items.filter((_, j) => j !== i) })} aria-label="Fjern spørgsmål"><Trash2 className="size-4" /></button>
              </div>
              <RichArea label="Svar" rows="min-h-28" max={1500} value={item.a} onChange={(a) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, a } : x)) })} />
            </div>
          ))}
          <button type="button" className={`${btnGhost} justify-self-start`} onClick={() => onChange({ ...block, items: [...block.items, { q: "", a: "" }] })}><Plus className="size-4" />Tilføj spørgsmål</button>
        </div>
      );
  }
}

/** Tekstfelt med knapper til formatering. Gemmes som enkel tekst-markering (ingen HTML). */
function RichArea({ label, value, onChange, max = 8000, rows = "min-h-48", placeholder }: { label: string; value: string; onChange: (v: string) => void; max?: number; rows?: string; placeholder?: string }) {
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

function VideoField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <L label="Video (valgfri)" hint="YouTube-link (fx https://youtu.be/…) eller et https-link til en .mp4/.webm-fil.">
      <input className={input} value={value} maxLength={500} placeholder="https://www.youtube.com/watch?v=…" onChange={(e) => onChange(e.target.value)} />
    </L>
  );
}

type HeadBlock = Extract<Block, { eyebrow: string; heading: string; text: string }>;

function HeadFields<T extends HeadBlock>({ block, onChange, long }: { block: T; onChange: (b: T) => void; long?: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <L label="Lille overskrift"><input className={input} value={block.eyebrow} maxLength={60} onChange={(e) => onChange({ ...block, eyebrow: e.target.value })} /></L>
      <L label="Overskrift"><input className={input} value={block.heading} maxLength={140} onChange={(e) => onChange({ ...block, heading: e.target.value })} /></L>
      <div className="sm:col-span-2"><L label="Indledning (valgfri)"><textarea className={area} value={block.text} maxLength={long ? 1500 : 600} onChange={(e) => onChange({ ...block, text: e.target.value })} /></L></div>
    </div>
  );
}

function MediaLibrary({ media, busy, run, reload }: {
  media: MediaInfo[];
  busy: boolean;
  run: (work: () => Promise<void>, ok: string) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [alt, setAlt] = useState("");

  function upload(file: File | undefined) {
    if (!file) return;
    void run(async () => {
      if (!(MEDIA_TYPES as readonly string[]).includes(file.type)) throw new Error("Vælg et JPG-, PNG-, WEBP- eller GIF-billede.");
      if (file.size > MAX_MEDIA_BYTES) throw new Error("Billedet må højst fylde 2 MB.");
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Filen kunne ikke læses."));
        reader.readAsDataURL(file);
      });
      await cmsUploadMedia({ data: { name: file.name, alt, dataUrl } });
      setAlt("");
      await reload();
    }, "Billedet er uploadet.");
  }

  return (
    <div className="mt-4 grid gap-6">
      <div className="grid gap-4 rounded-card border border-line bg-surface p-6 sm:grid-cols-[1fr_auto] sm:items-end">
        <L label="Beskrivelse af billedet (alternativ tekst)"><input className={input} value={alt} maxLength={200} onChange={(e) => setAlt(e.target.value)} /></L>
        <label className={`${btnPrimary} cursor-pointer`}>
          <ImagePlus className="size-4" />Upload billede
          <input type="file" accept={MEDIA_TYPES.join(",")} className="sr-only" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <p className="text-xs text-muted sm:col-span-2">JPG, PNG, WEBP eller GIF, højst 2 MB. Billederne gemmes i databasen og kan vælges i sektionerne.</p>
      </div>
      {media.length === 0 ? <p className="text-muted">Ingen billeder endnu.</p> : null}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {media.map((m) => (
          <li key={m.id} className="overflow-hidden rounded-card border border-line bg-surface">
            <img src={m.url} alt={m.alt} className="aspect-video w-full bg-surface-2 object-cover" loading="lazy" />
            <div className="flex items-center gap-2 p-3 text-sm">
              <span className="mr-auto min-w-0">
                <span className="block truncate font-semibold">{m.name}</span>
                <span className="text-xs text-muted">{Math.round(m.size / 1024)} KB</span>
              </span>
              <button type="button" className={iconBtn} disabled={busy} aria-label={`Slet ${m.name}`} onClick={() => window.confirm(`Slet "${m.name}"? Sektioner der bruger billedet, viser det ikke længere.`) && void run(async () => { await cmsDeleteMedia({ data: { id: m.id } }); await reload(); }, "Billedet er slettet.")}>
                <Trash2 className="size-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted"><Link to="/" className="text-primary">Til forsiden</Link></p>
    </div>
  );
}
