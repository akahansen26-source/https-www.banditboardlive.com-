/** Fælles visning af varer: lagerstatus, pris og varekort. */
import { Link } from "@tanstack/react-router";
import { ImageOff } from "lucide-react";
import { kr } from "@/lib/billing-shared";
import { LOW_STOCK, STOCK_LABEL, STOCK_STYLE, type ShopProduct } from "@/lib/shop-shared";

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

export function Price({ p, big = false }: { p: ShopProduct; big?: boolean }) {
  if (p.priceOre == null) return <span className={big ? "font-display text-3xl" : "font-semibold"}>Pris på forespørgsel</span>;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-2">
      <span className={big ? "font-display text-5xl" : "font-display text-2xl"}>{kr(p.priceOre, p.priceOre % 100 !== 0)}</span>
      {p.beforeOre != null && p.beforeOre > p.priceOre ? <s className={big ? "text-xl text-muted" : "text-sm text-muted"}>{kr(p.beforeOre, p.beforeOre % 100 !== 0)}</s> : null}
    </span>
  );
}

export function ProductCard({ p }: { p: ShopProduct }) {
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
        <div className="mt-1 flex flex-wrap items-end justify-between gap-2">
          <Price p={p} />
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
