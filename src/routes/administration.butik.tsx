import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, ImagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { SiteShell } from "@/components/site-shell";
import { RichArea } from "@/components/rich-area";
import { StockBadge, Price } from "@/components/shop-ui";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { getMe } from "@/lib/venues";
import { hasPermission, type UserRole } from "@/lib/roles";
import { deleteShopProduct, getShopAdmin, saveShopProduct, saveShopSettings } from "@/lib/shop";
import { MAX_IMAGES, STOCK, STOCK_LABEL, TABLET_TEMPLATE, parseSpecs, specsText, type ShopInput, type ShopProduct, type StockStatus } from "@/lib/shop-shared";

export const Route = createFileRoute("/administration/butik")({
  head: () => ({ meta: [{ title: "Butik · Administration" }, { name: "robots", content: "noindex" }] }),
  component: ShopAdminPage,
});

type Admin = Awaited<ReturnType<typeof getShopAdmin>>;
type Form = {
  id?: string; title: string; slug: string; summary: string; body: string; category: string; priceKr: string; beforeKr: string;
  stockStatus: StockStatus; stockQty: string; delivery: string; specs: string; featured: boolean; published: boolean; sort: number;
  /** "id:<billed-id>" for gemte billeder, data-URL for nye; preview = det, der vises */
  images: { key: string; preview: string }[];
};

const field = "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-base text-fg outline-none focus-visible:border-primary";
const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 font-semibold disabled:opacity-60";

const kr = (ore: number | null) => (ore == null ? "" : String(ore / 100).replace(".", ","));
const empty = (): Form => ({
  title: "", slug: "", summary: "", body: "", category: "", priceKr: "", beforeKr: "", stockStatus: "in_stock", stockQty: "", delivery: "",
  specs: "", featured: false, published: false, sort: 0, images: [],
});
const toForm = (p: ShopProduct): Form => ({
  id: p.id, title: p.title, slug: p.slug, summary: p.summary, body: p.body, category: p.category, priceKr: kr(p.priceOre), beforeKr: kr(p.beforeOre),
  stockStatus: p.stockStatus, stockQty: p.stockQty == null ? "" : String(p.stockQty), delivery: p.delivery, specs: specsText(p.specs),
  featured: p.featured, published: p.published, sort: p.sort, images: p.imageIds.map((id, i) => ({ key: `id:${id}`, preview: p.images[i] })),
});

/** Gør billedet højst 1600 px og JPEG, så det fylder under ca. 600 kB. */
function shrink(file: File): Promise<string> {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 1600 / Math.max(im.width, im.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(im.width * k));
      c.height = Math.max(1, Math.round(im.height * k));
      const g = c.getContext("2d")!;
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let d = c.toDataURL("image/jpeg", 0.85);
      if (d.length > 800_000) d = c.toDataURL("image/jpeg", 0.65);
      d.length > 880_000 ? no(new Error("Billedet er for stort.")) : ok(d);
    };
    im.onerror = () => { URL.revokeObjectURL(url); no(new Error("Billedet kunne ikke læses.")); };
    im.src = url;
  });
}

function ShopAdminPage() {
  const { user, isPending } = useCurrentUserState();
  const [role, setRole] = useState<UserRole | null>(null);
  useEffect(() => { if (user) getMe().then((p) => setRole(p.role)).catch(() => setRole("gaest")); }, [user]);
  if (isPending) return <SiteShell><p className="mx-auto max-w-6xl px-4 py-16 text-muted">Indlæser…</p></SiteShell>;
  if (!user) return <RedirectToSignIn />;
  const allowed = role && hasPermission(role, "MANAGE_SETTINGS");
  return (
    <SiteShell>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10">
        <header>
          <p className="font-display text-lg tracking-widest text-primary">ADMINISTRATION</p>
          <h1 className="mt-1 font-display text-5xl">Butik</h1>
          <p className="mt-2 text-muted">Opret varer med tekst, billeder, pris og lager. Butikken er lukket, indtil du åbner den – så kan kun administratorer se den.</p>
        </header>
        {role === null ? <p className="text-muted">Indlæser…</p> : allowed ? <ShopAdmin /> : <p className="text-muted">Kun administratorer kan styre butikken.</p>}
      </div>
    </SiteShell>
  );
}

function ShopAdmin() {
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [intro, setIntro] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const load = () => getShopAdmin().then((a) => { setAdmin(a); setIntro(a.intro); }).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);

  const setMode = async (mode: "on" | "off") => {
    setBusy(true); setError(""); setNote("");
    try {
      await saveShopSettings({ data: { mode, intro } });
      setConfirmOpen(false);
      setNote(mode === "on" ? "Butikken er åben for alle." : "Butikken er lukket. Kun administratorer kan se den.");
      await load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const saveIntro = async () => {
    if (!admin) return;
    setBusy(true); setError(""); setNote("");
    try { await saveShopSettings({ data: { mode: admin.mode, intro } }); setNote("Teksten er gemt."); await load(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const save = async () => {
    if (!form) return;
    setBusy(true); setError(""); setNote("");
    try {
      const input: ShopInput = {
        id: form.id, title: form.title, slug: form.slug, summary: form.summary, body: form.body, category: form.category,
        priceKr: form.priceKr, beforeKr: form.beforeKr, stockStatus: form.stockStatus, stockQty: form.stockQty, delivery: form.delivery,
        specs: parseSpecs(form.specs), featured: form.featured, published: form.published, sort: form.sort, images: form.images.map((i) => i.key),
      };
      const p = await saveShopProduct({ data: input });
      setNote(`"${p.title}" er gemt${p.published ? "" : " som kladde"}.`);
      setForm(null);
      await load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const remove = async (p: ShopProduct) => {
    if (!window.confirm(`Slet "${p.title}"? Det kan ikke fortrydes.`)) return;
    setBusy(true); setError(""); setNote("");
    try { await deleteShopProduct({ data: { id: p.id } }); setNote(`"${p.title}" er slettet.`); setForm(null); await load(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const addImages = async (files: FileList | null) => {
    if (!files || !form) return;
    setError("");
    const room = MAX_IMAGES - form.images.length;
    const picked = [...files].slice(0, Math.max(0, room));
    if (files.length > room) setError(`Højst ${MAX_IMAGES} billeder pr. vare.`);
    const out: Form["images"] = [];
    for (const f of picked) {
      try { const d = await shrink(f); out.push({ key: d, preview: d }); } catch (e) { setError((e as Error).message); }
    }
    setForm((x) => (x ? { ...x, images: [...x.images, ...out] } : x));
  };
  const moveImage = (i: number, d: -1 | 1) => setForm((x) => {
    if (!x) return x;
    const j = i + d;
    if (j < 0 || j >= x.images.length) return x;
    const imgs = [...x.images];
    [imgs[i], imgs[j]] = [imgs[j], imgs[i]];
    return { ...x, images: imgs };
  });

  if (!admin) return error ? <p className="text-red-300">{error}</p> : <div className="h-40 animate-pulse rounded-card bg-surface-2" />;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((x) => (x ? { ...x, [k]: v } : x));

  return (
    <div className="grid gap-6">
      {error ? <p role="alert" className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p> : null}
      {note ? <p role="status" className="rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{note}</p> : null}

      <section className="grid gap-4 rounded-card border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl">Butikken er {admin.mode === "on" ? "åben" : "lukket"}</h2>
            <p className="text-sm text-muted">{admin.mode === "on" ? "Alle kan se butikken og de udgivne varer." : "Kun administratorer kan se butikken. Den står ikke i menuen for andre."}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/butik" className={`${btn} border border-line text-fg hover:border-primary`}><ExternalLink className="size-4" aria-hidden />Se butikken</Link>
            {admin.mode === "on" ? (
              <button type="button" disabled={busy} onClick={() => void setMode("off")} className={`${btn} border border-line text-fg hover:border-primary`}>Luk butikken</button>
            ) : confirmOpen ? (
              <>
                <button type="button" disabled={busy} onClick={() => void setMode("on")} className={`${btn} bg-primary text-primary-fg`}>Ja, åbn for alle</button>
                <button type="button" onClick={() => setConfirmOpen(false)} className={`${btn} border border-line text-fg`}>Fortryd</button>
              </>
            ) : (
              <button type="button" disabled={busy} onClick={() => setConfirmOpen(true)} className={`${btn} bg-primary text-primary-fg`}>Åbn butikken</button>
            )}
          </div>
        </div>
        <RichArea label="Tekst øverst i butikken (valgfri)" value={intro} onChange={setIntro} max={2000} rows="min-h-24" />
        <button type="button" disabled={busy || intro === admin.intro} onClick={() => void saveIntro()} className={`${btn} w-fit border border-line text-fg hover:border-primary`}>Gem tekst</button>
      </section>

      {form ? (
        <section className="grid gap-4 rounded-card border-2 border-primary bg-surface p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-3xl">{form.id ? "Ret vare" : "Ny vare"}</h2>
            <button type="button" onClick={() => setForm(null)} className={`${btn} border border-line text-fg`} aria-label="Luk"><X className="size-4" aria-hidden /></button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1 text-sm">Navn på varen<input className={field} value={form.title} maxLength={120} onChange={(e) => set("title", e.target.value)} placeholder="Fx BanditBoard Touch 21,5&quot;" /></label>
            <label className="grid gap-1 text-sm">Kategori<input className={field} value={form.category} maxLength={60} onChange={(e) => set("category", e.target.value)} placeholder="Fx Tablets, Touchskærme, Tilbehør" list="shop-cats" /></label>
            <datalist id="shop-cats">{[...new Set(admin.products.map((p) => p.category).filter(Boolean))].map((c) => <option key={c} value={c} />)}</datalist>
            <label className="grid gap-1 text-sm md:col-span-2">Kort tekst (vises på varekortet)<input className={field} value={form.summary} maxLength={300} onChange={(e) => set("summary", e.target.value)} /></label>
          </div>
          <RichArea label="Beskrivelse" value={form.body} onChange={(v) => set("body", v)} max={8000} />

          <fieldset className="grid gap-2">
            <legend className="text-sm font-semibold">Billeder ({form.images.length}/{MAX_IMAGES}) – det første er forsidebilledet</legend>
            <div className="flex flex-wrap gap-3">
              {form.images.map((im, i) => (
                <div key={im.key.slice(0, 64) + i} className="grid w-32 gap-1">
                  <img src={im.preview} alt={`Billede ${i + 1}`} className="aspect-square w-32 rounded-xl border border-line bg-bg object-contain p-1" />
                  <div className="flex justify-between">
                    <button type="button" aria-label="Flyt til venstre" disabled={i === 0} onClick={() => moveImage(i, -1)} className="grid size-9 place-items-center rounded-lg border border-line disabled:opacity-40"><ArrowUp className="size-4 -rotate-90" aria-hidden /></button>
                    <button type="button" aria-label="Fjern billede" onClick={() => set("images", form.images.filter((_, j) => j !== i))} className="grid size-9 place-items-center rounded-lg border border-line text-red-300"><Trash2 className="size-4" aria-hidden /></button>
                    <button type="button" aria-label="Flyt til højre" disabled={i === form.images.length - 1} onClick={() => moveImage(i, 1)} className="grid size-9 place-items-center rounded-lg border border-line disabled:opacity-40"><ArrowDown className="size-4 -rotate-90" aria-hidden /></button>
                  </div>
                </div>
              ))}
              {form.images.length < MAX_IMAGES ? (
                <label className="grid aspect-square w-32 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-line text-center text-sm text-muted hover:border-primary">
                  <span className="grid place-items-center gap-1"><ImagePlus className="size-6" aria-hidden />Tilføj billeder</span>
                  <input type="file" accept="image/*" multiple hidden onChange={(e) => { void addImages(e.target.files); e.target.value = ""; }} />
                </label>
              ) : null}
            </div>
          </fieldset>

          <div className="grid gap-4 md:grid-cols-3">
            <label className="grid gap-1 text-sm">Pris i kr. inkl. moms<input className={field} inputMode="decimal" value={form.priceKr} onChange={(e) => set("priceKr", e.target.value)} placeholder="Tom = pris på forespørgsel" /></label>
            <label className="grid gap-1 text-sm">Før-pris i kr. (valgfri)<input className={field} inputMode="decimal" value={form.beforeKr} onChange={(e) => set("beforeKr", e.target.value)} placeholder="Vises overstreget" /></label>
            <label className="grid gap-1 text-sm">Levering<input className={field} value={form.delivery} maxLength={120} onChange={(e) => set("delivery", e.target.value)} placeholder="Fx Leveres på 2–4 uger" /></label>
            <label className="grid gap-1 text-sm">Lagerstatus
              <select className={field} value={form.stockStatus} onChange={(e) => set("stockStatus", e.target.value as StockStatus)}>
                {STOCK.map((s) => <option key={s} value={s}>{STOCK_LABEL[s]}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">Antal på lager<input className={field} inputMode="numeric" value={form.stockQty} onChange={(e) => set("stockQty", e.target.value.replace(/\D/g, ""))} placeholder="Tom = vis ikke antal" /></label>
            <label className="grid gap-1 text-sm">Rækkefølge<input className={field} type="number" value={form.sort} onChange={(e) => set("sort", Number(e.target.value) || 0)} /></label>
          </div>

          <div className="grid gap-1 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="shop-specs">Specifikationer – én pr. linje, fx "RAM: 4 GB"</label>
              <button type="button" onClick={() => set("specs", specsText(TABLET_TEMPLATE))} className="min-h-11 text-primary underline">Brug skabelon til tablet/touchskærm</button>
            </div>
            <textarea id="shop-specs" className={`${field} min-h-40 py-2 font-mono text-sm`} value={form.specs} onChange={(e) => set("specs", e.target.value)} />
          </div>

          <div className="flex flex-wrap gap-5">
            <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={form.published} onChange={(e) => set("published", e.target.checked)} />Udgivet (ellers kladde)</label>
            <label className="inline-flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={form.featured} onChange={(e) => set("featured", e.target.checked)} />Anbefalet (står først)</label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || !form.title.trim()} onClick={() => void save()} className={`${btn} bg-primary text-primary-fg`}>{busy ? "Gemmer…" : "Gem vare"}</button>
            <button type="button" onClick={() => setForm(null)} className={`${btn} border border-line text-fg`}>Fortryd</button>
          </div>
        </section>
      ) : (
        <button type="button" onClick={() => setForm(empty())} className={`${btn} w-fit bg-primary text-primary-fg`}><Plus className="size-4" aria-hidden />Ny vare</button>
      )}

      <section className="grid gap-3">
        <h2 className="font-display text-3xl">Varer ({admin.products.length})</h2>
        {!admin.products.length ? <p className="text-muted">Ingen varer endnu.</p> : (
          <ul className="grid gap-3">
            {admin.products.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-4 rounded-card border border-line bg-surface p-3">
                {p.images[0] ? <img src={p.images[0]} alt="" className="size-16 rounded-lg bg-bg object-contain" /> : <div className="size-16 rounded-lg bg-bg" />}
                <div className="grid min-w-0 flex-1 gap-1">
                  <p className="font-semibold">{p.title} {!p.published ? <span className="ml-1 rounded-md bg-amber-400/20 px-2 py-0.5 text-xs font-bold uppercase text-amber-200">Kladde</span> : null}</p>
                  <div className="flex flex-wrap items-center gap-3 text-sm"><Price p={p} /><StockBadge p={p} /></div>
                </div>
                <div className="flex gap-2">
                  <Link to="/butik/$slug" params={{ slug: p.slug }} className={`${btn} border border-line text-fg hover:border-primary`} aria-label={`Se ${p.title}`}><ExternalLink className="size-4" aria-hidden /></Link>
                  <button type="button" onClick={() => { setForm(toForm(p)); setNote(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={`${btn} border border-line text-fg hover:border-primary`}><Pencil className="size-4" aria-hidden />Ret</button>
                  <button type="button" disabled={busy} onClick={() => void remove(p)} className={`${btn} border border-line text-red-300 hover:border-red-400`} aria-label={`Slet ${p.title}`}><Trash2 className="size-4" aria-hidden /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
