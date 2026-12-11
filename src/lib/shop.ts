/** Serverfunktioner til butikken. */
import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { isStock, type ShopInput } from "@/lib/shop-shared";

const S = () => import("./shop.server");
const str = (v: unknown, n: number) => String(v ?? "").slice(0, n);

const optionalUser = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    const { getBearerToken } = await import("./auth/client");
    return next({ sendContext: { bearerToken: getBearerToken() ?? undefined } });
  })
  .server(async ({ next, context }) => {
    const { getSessionUser } = await import("./auth/verify.server");
    const user = await getSessionUser((context as { bearerToken?: string }).bearerToken).catch(() => null);
    return next({ context: { userId: user?.id ?? null } });
  });

export const getShopMode = createServerFn({ method: "GET" })
  .handler(async () => (await S()).shopMode());

export const getShop = createServerFn({ method: "GET" })
  .middleware([optionalUser])
  .handler(async ({ context }) => (await S()).shopPublic(context.userId));

export const getShopProduct = createServerFn({ method: "GET" })
  .middleware([optionalUser])
  .validator((i: { slug: string }) => ({ slug: str(i?.slug, 80) }))
  .handler(async ({ context, data }) => (await S()).shopProduct(context.userId, data.slug));

export const getShopAdmin = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => (await S()).shopAdmin(context.userId));

export const saveShopSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((i: { mode: string; intro: string }) => ({ mode: (i?.mode === "on" ? "on" : "off") as "on" | "off", intro: str(i?.intro, 2000) }))
  .handler(async ({ context, data }) => (await S()).saveShopSettings(context.userId, data));

export const saveShopProduct = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((i: ShopInput): ShopInput => ({
    id: i?.id ? str(i.id, 40) : undefined,
    title: str(i?.title, 120), slug: str(i?.slug, 80), summary: str(i?.summary, 300), body: str(i?.body, 8000), category: str(i?.category, 60),
    priceKr: str(i?.priceKr, 20), beforeKr: str(i?.beforeKr, 20), stockStatus: isStock(i?.stockStatus) ? i.stockStatus : "in_stock",
    stockQty: str(i?.stockQty, 9), delivery: str(i?.delivery, 120),
    specs: Array.isArray(i?.specs) ? i.specs.slice(0, 40).map((x) => [str(x?.[0], 60), str(x?.[1], 200)] as [string, string]) : [],
    featured: i?.featured === true, published: i?.published === true, sort: Number(i?.sort) || 0,
    images: Array.isArray(i?.images) ? i.images.slice(0, 8).map((x) => str(x, 1_000_000)) : [],
  }))
  .handler(async ({ context, data }) => (await S()).saveShopProduct(context.userId, data));

export const deleteShopProduct = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((i: { id: string }) => ({ id: str(i?.id, 40) }))
  .handler(async ({ context, data }) => { await (await S()).deleteShopProduct(context.userId, data.id); return { ok: true }; });
