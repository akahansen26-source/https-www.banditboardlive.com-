import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { SiteShell } from "@/components/site-shell";
import { RichText } from "@/components/cms-blocks";
import { ProductCard, ShopPreviewNotice } from "@/components/shop-ui";
import { CurrencySelect, useDisplayCurrency } from "@/components/price-currency";
import { getShop } from "@/lib/shop";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import type { ShopPublic } from "@/lib/shop-shared";

export const Route = createFileRoute("/butik/")({
  head: () => ({ meta: [{ title: "Butik · BanditBoard Live" }, { name: "description", content: "Tablets, touchskærme og udstyr, der er testet med BanditBoard Live." }] }),
  component: ShopPage,
});

function ShopPage() {
  const { user, isPending } = useCurrentUserState();
  const [shop, setShop] = useState<ShopPublic | null>(null);
  const [error, setError] = useState("");
  const [cat, setCat] = useState("");
  const [cur, setCur] = useDisplayCurrency(shop?.fx);

  useEffect(() => {
    if (isPending) return;
    getShop().then(setShop).catch((e: Error) => setError(e.message));
  }, [isPending, user?.id]);

  const cats = useMemo(() => [...new Set((shop?.products ?? []).map((p) => p.category).filter(Boolean))], [shop]);
  const list = (shop?.products ?? []).filter((p) => !cat || p.category === cat);

  return (
    <SiteShell>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10">
        {error ? <p className="text-red-300">{error}</p> : !shop ? (
          <div className="h-60 animate-pulse rounded-card bg-surface-2" />
        ) : !shop.visible ? (
          <div className="grid gap-3 py-10 text-center">
            <h1 className="font-display text-5xl">Siden findes ikke</h1>
            <p className="text-muted">Butikken er ikke åbnet endnu.</p>
            <p><Link to="/" className="text-primary underline">Til forsiden</Link></p>
          </div>
        ) : (
          <>
            {shop.previewOnly ? <ShopPreviewNotice /> : null}
            <header>
              <p className="font-display text-lg tracking-widest text-primary">BUTIK</p>
              <h1 className="mt-1 font-display text-5xl">Udstyr til BanditBoard</h1>
              {shop.intro ? <RichText text={shop.intro} className="mt-2 max-w-3xl text-muted" /> : (
                <p className="mt-2 max-w-3xl text-muted">Tablets, touchskærme og tilbehør, som vi har testet med scoreboardet.</p>
              )}
            </header>
            <div className="flex flex-wrap items-center justify-between gap-3">
            {cats.length > 1 ? (
              <div role="tablist" aria-label="Kategorier" className="flex flex-wrap gap-2">
                {["", ...cats].map((c) => (
                  <button key={c || "alle"} type="button" role="tab" aria-selected={cat === c} onClick={() => setCat(c)}
                    className={`min-h-11 rounded-xl border px-4 text-sm font-semibold ${cat === c ? "border-primary bg-primary text-primary-fg" : "border-line bg-surface text-muted hover:text-fg"}`}>
                    {c || "Alle"}
                  </button>
                ))}
              </div>
            ) : <span />}
            <CurrencySelect fx={shop.fx} value={cur} onChange={setCur} />
            </div>
            {cur !== "DKK" ? <p className="text-xs text-muted">Priser i anden valuta er vejledende. Du betaler altid i danske kroner.</p> : null}
            {list.length ? (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((p) => <ProductCard key={p.id} p={p} cur={cur} fx={shop.fx} />)}
              </div>
            ) : (
              <p className="rounded-card border border-line bg-surface p-6 text-muted">
                Der er ingen varer endnu.{shop.previewOnly ? <> <Link to="/administration/butik" className="text-primary underline">Opret den første vare</Link>.</> : null}
              </p>
            )}
          </>
        )}
      </div>
    </SiteShell>
  );
}
