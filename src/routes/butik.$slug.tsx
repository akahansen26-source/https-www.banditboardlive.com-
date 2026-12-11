import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, ImageOff, Truck } from "lucide-react";
import { SiteShell } from "@/components/site-shell";
import { RichText } from "@/components/cms-blocks";
import { Price, ProductTags, RequestForm, ShopPreviewNotice, StockBadge } from "@/components/shop-ui";
import { CurrencySelect, useDisplayCurrency } from "@/components/price-currency";
import type { FxRates } from "@/lib/fx-shared";
import type { RequestKind } from "@/lib/shop-shared";
import { getShopProduct } from "@/lib/shop";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import type { ShopProduct } from "@/lib/shop-shared";

export const Route = createFileRoute("/butik/$slug")({
  head: () => ({ meta: [{ title: "Butik · BanditBoard Live" }] }),
  component: ProductPage,
});

type Data = { product: ShopProduct | null; previewOnly: boolean; visible: boolean; fx: FxRates | null };

function ProductPage() {
  const { slug } = Route.useParams();
  const { user, isPending } = useCurrentUserState();
  const [data, setData] = useState<Data | null>(null);
  const [img, setImg] = useState(0);
  const [open, setOpen] = useState<RequestKind | null>(null);
  const [cur, setCur] = useDisplayCurrency(data?.fx);

  useEffect(() => {
    if (isPending) return;
    getShopProduct({ data: { slug } }).then((d) => { setData(d); setImg(0); }).catch(() => setData({ product: null, previewOnly: false, visible: false, fx: null }));
  }, [slug, isPending, user?.id]);

  useEffect(() => {
    if (data?.product) document.title = `${data.product.title} · Butik · BanditBoard Live`;
  }, [data?.product]);

  const p = data?.product;
  const waitList = p && (p.stockStatus === "sold_out" || p.stockStatus === "coming");
  const buyLabel = p?.stockStatus === "coming" ? "Forudbestil" : p?.stockStatus === "order" ? "Bestil" : "Køb / spørg";
  return (
    <SiteShell>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10">
        <Link to="/butik" className="inline-flex min-h-11 w-fit items-center gap-2 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" aria-hidden />Alle varer</Link>
        {!data ? <div className="h-96 animate-pulse rounded-card bg-surface-2" /> : !p ? (
          <div className="grid gap-3 py-10 text-center">
            <h1 className="font-display text-5xl">Siden findes ikke</h1>
            <p className="text-muted">Varen findes ikke, eller butikken er ikke åbnet endnu.</p>
          </div>
        ) : (
          <>
            {data.previewOnly ? <ShopPreviewNotice /> : null}
            {!p.published ? <p className="rounded-card border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm"><b>Kladde.</b> Varen er ikke udgivet, så kun administratorer kan se den.</p> : null}
            <div className="grid gap-8 lg:grid-cols-2">
              <div className="grid gap-3">
                <div className="aspect-[4/3] overflow-hidden rounded-card border border-line bg-bg">
                  {p.images[img] ? <img src={p.images[img]} alt={p.title} className="h-full w-full object-contain p-4" /> : (
                    <div className="grid h-full place-items-center text-muted"><ImageOff className="size-12" aria-hidden /></div>
                  )}
                </div>
                {p.images.length > 1 ? (
                  <div className="flex flex-wrap gap-2">
                    {p.images.map((src, i) => (
                      <button key={src} type="button" onClick={() => setImg(i)} aria-label={`Billede ${i + 1}`} aria-pressed={i === img}
                        className={`size-20 overflow-hidden rounded-xl border bg-bg ${i === img ? "border-primary" : "border-line"}`}>
                        <img src={src} alt="" className="h-full w-full object-contain p-1" />
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="grid content-start gap-4">
                {p.category ? <p className="text-sm font-semibold uppercase tracking-widest text-primary">{p.category}</p> : null}
                <h1 className="font-display text-5xl leading-tight">{p.title}</h1>
                {p.summary ? <p className="text-lg text-muted">{p.summary}</p> : null}
                <Price p={p} big cur={cur} fx={data.fx} />
                <p className="text-sm text-muted">{p.priceOre != null ? "Inkl. 25 % moms." : null}{p.priceOre != null && cur !== "DKK" ? " Du betaler i danske kroner – beløbet i anden valuta er vejledende." : null}</p>
                <CurrencySelect fx={data.fx} value={cur} onChange={setCur} />
                <ProductTags p={p} />
                <StockBadge p={p} />
                {p.delivery ? <p className="inline-flex items-center gap-2 text-sm"><Truck className="size-4 text-primary" aria-hidden />{p.delivery}</p> : null}
                {p.stockStatus === "sold_out" ? <p className="text-sm text-muted">Udsolgt lige nu.</p> : null}
                <div className="flex flex-wrap gap-2">
                  {p.stockStatus !== "sold_out" ? (
                    <button type="button" onClick={() => setOpen("inquiry")} aria-expanded={open === "inquiry"} className="inline-flex min-h-12 items-center rounded-xl bg-primary px-6 font-display text-xl text-primary-fg">{buyLabel}</button>
                  ) : null}
                  {waitList ? (
                    <button type="button" onClick={() => setOpen("notify")} aria-expanded={open === "notify"} className={`inline-flex min-h-12 items-center rounded-xl px-5 font-semibold ${p.stockStatus === "sold_out" ? "bg-primary font-display text-xl text-primary-fg" : "border border-line"}`}>Giv mig besked</button>
                  ) : null}
                  {p.loanDays ? (
                    <button type="button" onClick={() => setOpen("loan")} aria-expanded={open === "loan"} className="inline-flex min-h-12 items-center rounded-xl border border-line px-5 font-semibold hover:border-primary">Lån og test i {p.loanDays} dage</button>
                  ) : null}
                </div>
                {open ? <RequestForm key={open} p={p} kind={open} email={user?.primaryEmail ?? ""} name={user?.displayName ?? ""} onClose={() => setOpen(null)} /> : null}
                <p className="text-xs text-muted">Vi vender tilbage med pris på fragt og betaling. Intet bliver købt, før du har sagt ja.</p>
              </div>
            </div>
            {p.body ? <section className="max-w-3xl"><h2 className="font-display text-3xl">Beskrivelse</h2><RichText text={p.body} className="mt-2 text-base text-muted" /></section> : null}
            {p.specs.some(([, v]) => v) ? (
              <section className="max-w-3xl">
                <h2 className="font-display text-3xl">Specifikationer</h2>
                <table className="mt-3 w-full overflow-hidden rounded-card border border-line text-sm">
                  <tbody>
                    {p.specs.filter(([, v]) => v).map(([k, v], i) => (
                      <tr key={`${k}-${i}`} className="border-b border-line last:border-0 odd:bg-surface">
                        <th scope="row" className="w-1/3 px-4 py-2 text-left font-semibold">{k}</th>
                        <td className="px-4 py-2 text-muted">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ) : null}
          </>
        )}
      </div>
    </SiteShell>
  );
}
