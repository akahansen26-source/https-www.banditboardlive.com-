/** Fælles visning af varer: lagerstatus, pris og varekort. */
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ImageOff } from "lucide-react";
import { kr } from "@/lib/billing-shared";
import { convert, money, type Currency, type FxRates } from "@/lib/fx-shared";
import { LOW_STOCK, STOCK_LABEL, STOCK_STYLE, type RequestKind, type ShopProduct } from "@/lib/shop-shared";
import { sendShopRequest } from "@/lib/shop";

export function StockBadge({ p }: { p: ShopProduct }) {
  const low = p.stockQty != null && p.stockQty > 0 && p.stockQty <= LOW_STOCK && (p.stockStatus === "in_stock" || p.stockStatus === "clearance");
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={`rounded-md px-2 py-0.5 text-xs font-bold uppercase tracking-wide ${STOCK_STYLE[p.stockStatus]}`}>{STOCK_LABEL[p.stockStatus]}</span>
      {p.stockQty != null && p.stockStatus !== "sold_out" && p.stockStatus !== "coming" && p.stockStatus !== "order" ? (
        <span className={`text-xs ${low ? "font-semibold text-amber-300" : "text-muted"}`}>{low ? `Kun ${p.stockQty} tilbage` : `${p.stockQty} stk.`}</span>
      ) : null}
    </span>
  );
}

export function Price({ p, big = false, cur = "DKK", fx }: { p: ShopProduct; big?: boolean; cur?: Currency; fx?: FxRates | null }) {
  if (p.priceOre == null) return <span className={big ? "font-display text-3xl" : "font-semibold"}>Pris på forespørgsel</span>;
  const other = cur !== "DKK" ? convert(p.priceOre, cur, fx) : null;
  return (
    <span className="grid gap-0.5">
      <span className="inline-flex flex-wrap items-baseline gap-2">
        <span className={big ? "font-display text-5xl" : "font-display text-2xl"}>{kr(p.priceOre, p.priceOre % 100 !== 0)}</span>
        {p.beforeOre != null && p.beforeOre > p.priceOre ? <s className={big ? "text-xl text-muted" : "text-sm text-muted"}>{kr(p.beforeOre, p.beforeOre % 100 !== 0)}</s> : null}
      </span>
      {other != null ? <span className={big ? "text-lg text-muted" : "text-xs text-muted"}>≈ {money(other, cur)}</span> : null}
    </span>
  );
}

/** Små mærker: pakke med Pro og "kan lånes". */
export function ProductTags({ p }: { p: ShopProduct }) {
  if (!p.proMonths && !p.loanDays) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {p.proMonths ? <span className="rounded-md bg-primary/15 px-2 py-0.5 text-xs font-bold text-primary">Pakke: inkl. {p.proMonths} mdr. Pro</span> : null}
      {p.loanDays ? <span className="rounded-md bg-sky-400/15 px-2 py-0.5 text-xs font-bold text-sky-300">Kan lånes i {p.loanDays} dage</span> : null}
    </span>
  );
}

export function ProductCard({ p, cur, fx }: { p: ShopProduct; cur?: Currency; fx?: FxRates | null }) {
  return (
    <Link to="/butik/$slug" params={{ slug: p.slug }} className="group grid overflow-hidden rounded-card border border-line bg-surface transition hover:border-primary">
      <div className="relative aspect-[4/3] bg-bg">
        {p.images[0] ? (
          <img src={p.images[0]} alt="" loading="lazy" className="h-full w-full object-contain p-3 transition group-hover:scale-[1.02]" />
        ) : (
          <div className="grid h-full place-items-center text-muted"><ImageOff className="size-10" aria-hidden /></div>
        )}
        {!p.published ? <span className="absolute left-3 top-3 rounded-md bg-amber-400 px-2 py-0.5 text-xs font-bold uppercase text-black">Kladde</span> : null}
        {p.featured ? <span className="absolute right-3 top-3 rounded-md bg-primary px-2 py-0.5 text-xs font-bold uppercase text-primary-fg">Anbefalet</span> : null}
      </div>
      <div className="grid gap-2 p-4">
        {p.category ? <p className="text-xs font-semibold uppercase tracking-widest text-primary">{p.category}</p> : null}
        <h2 className="font-display text-2xl leading-tight">{p.title}</h2>
        {p.summary ? <p className="line-clamp-2 text-sm text-muted">{p.summary}</p> : null}
        <ProductTags p={p} />
        <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
          <Price p={p} cur={cur} fx={fx} />
          <StockBadge p={p} />
        </div>
      </div>
    </Link>
  );
}

/** Vises, mens butikken er lukket for alle andre end administratorer. */
export function ShopPreviewNotice() {
  return (
    <div className="rounded-card border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm">
      <b>Kun synlig for administratorer.</b> Butikken er lukket, så andre kan ikke se den. Du åbner den under{" "}
      <Link to="/administration/butik" className="text-primary underline">Administration → Butik</Link>.
    </div>
  );
}

const input = "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-base text-fg outline-none focus-visible:border-primary";

/** Formular til køb/spørg, "giv mig besked" og lån. */
export function RequestForm({ p, kind, email: email0 = "", name: name0 = "", onClose }: { p: ShopProduct; kind: RequestKind; email?: string; name?: string; onClose: () => void }) {
  const [f, setF] = useState({ name: name0, email: email0, phone: "", venue: "", city: "", message: "", startDate: "", quantity: kind === "inquiry" ? "1" : "", company: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ code: string; token?: string; already: boolean } | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const r = await sendShopRequest({ data: { productId: p.id, kind, ...f } });
      setDone({ code: r.code, token: "token" in r ? r.token : undefined, already: r.already });
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };

  const title = kind === "notify" ? "Giv mig besked, når den er på lager" : kind === "loan" ? `Lån og test i ${p.loanDays} dage` : p.stockStatus === "coming" ? "Forudbestil" : "Bestil eller stil et spørgsmål";
  if (done) {
    return (
      <div role="status" className="grid gap-2 rounded-card border border-emerald-400/40 bg-emerald-400/10 p-5">
        <h3 className="font-display text-2xl">{kind === "notify" ? (done.already ? "Du står allerede på listen" : "Du står på listen") : "Tak – vi har modtaget din forespørgsel"}</h3>
        <p className="text-sm">{kind === "notify" ? "Vi skriver til dig, så snart varen er på lager igen." : kind === "loan" ? "Vi vender tilbage om, hvornår du kan låne den. Intet koster noget, før du har sagt ja." : "Vi vender tilbage med pris på fragt og betaling. Intet bliver købt, før du har sagt ja."}</p>
        {done.code ? (
          <p className="text-sm">Din sag: <Link to="/support" search={{ sag: done.code, k: done.token ?? "" }} className="font-semibold text-primary underline">{done.code}</Link></p>
        ) : null}
        <button type="button" onClick={onClose} className="min-h-11 w-fit rounded-xl border border-line px-4 font-semibold">Luk</button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="grid gap-3 rounded-card border border-primary/50 bg-surface p-5">
      <h3 className="font-display text-2xl">{title}</h3>
      <input className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" value={f.company} onChange={(e) => set("company", e.target.value)} />
      <div className="grid gap-3 sm:grid-cols-2">
        {kind !== "notify" ? <label className="grid gap-1 text-sm">Navn<input className={input} required value={f.name} maxLength={120} onChange={(e) => set("name", e.target.value)} autoComplete="name" /></label> : null}
        <label className="grid gap-1 text-sm">E-mail<input className={input} type="email" required value={f.email} maxLength={160} onChange={(e) => set("email", e.target.value)} autoComplete="email" /></label>
        {kind !== "notify" ? <label className="grid gap-1 text-sm">Telefon (valgfri)<input className={input} type="tel" value={f.phone} maxLength={40} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" /></label> : null}
        {kind === "loan" ? (
          <>
            <label className="grid gap-1 text-sm">Sted eller klub<input className={input} required value={f.venue} maxLength={120} onChange={(e) => set("venue", e.target.value)} autoComplete="organization" /></label>
            <label className="grid gap-1 text-sm">By<input className={input} value={f.city} maxLength={80} onChange={(e) => set("city", e.target.value)} autoComplete="address-level2" /></label>
            <label className="grid gap-1 text-sm">Ønsket start (valgfri)<input className={input} type="date" value={f.startDate} onChange={(e) => set("startDate", e.target.value)} /></label>
          </>
        ) : kind === "inquiry" ? (
          <>
            <label className="grid gap-1 text-sm">Sted eller klub (valgfri)<input className={input} value={f.venue} maxLength={120} onChange={(e) => set("venue", e.target.value)} autoComplete="organization" /></label>
            <label className="grid gap-1 text-sm">Antal<input className={input} inputMode="numeric" value={f.quantity} onChange={(e) => set("quantity", e.target.value.replace(/\D/g, "").slice(0, 3))} /></label>
          </>
        ) : null}
      </div>
      {kind !== "notify" ? (
        <label className="grid gap-1 text-sm">Besked (valgfri)<textarea className={`${input} min-h-24 py-2`} value={f.message} maxLength={2000} onChange={(e) => set("message", e.target.value)} placeholder={kind === "loan" ? "Fx hvor mange borde I har, og hvad I vil teste" : "Fx leveringsadresse eller spørgsmål"} /></label>
      ) : null}
      {err ? <p role="alert" className="text-sm text-red-300">{err}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-primary px-5 font-semibold text-primary-fg disabled:opacity-60">{busy ? "Sender…" : kind === "notify" ? "Giv mig besked" : "Send"}</button>
        <button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-line px-4 font-semibold">Fortryd</button>
      </div>
      <p className="text-xs text-muted">Vi bruger kun dine oplysninger til at svare på denne henvendelse.</p>
    </form>
  );
}
