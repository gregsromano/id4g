import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { isPurchasable, isUuid, priceLine } from "@/lib/line-pricing";
import { buildVariantLabel, getProductWithVariants, getVariantsForCheckout } from "@/lib/products";
import { getSiteSettings } from "@/lib/settings";
import CartLoader, { type LoaderLine } from "./CartLoader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Adding to your cart",
  robots: { index: false, follow: false },
};

/**
 * Checkout URL for the Facebook / Instagram shop (Meta Commerce Manager →
 * Settings → Checkout URL: https://www.id4g.com/cart/add).
 *
 * Meta sends the shopper here with `products=<id>:<qty>,<id>:<qty>`, where
 * each id is a `g:id` from /feed.xml — a variant id for regular items. Those
 * go into the cart (priced exactly as checkout will charge them) and the
 * cart drawer opens. A sold one-of-one is listed in the feed under its
 * product id, as a made-to-order custom version that needs a size from the
 * buyer, so that sends them to the product page instead. `coupon` is
 * ignored: no Meta-side offers are set up.
 */
const MAX_LINES = 20;
const MAX_QTY = 10;

function parseProducts(raw: string | undefined): { id: string; quantity: number }[] {
  if (!raw) return [];
  return raw
    .split(",")
    .slice(0, MAX_LINES)
    .map((part) => {
      const [id, qty] = part.split(":");
      const quantity = Math.min(MAX_QTY, Math.max(1, Number.parseInt(qty ?? "1", 10) || 1));
      return { id: (id ?? "").trim(), quantity };
    })
    .filter((line) => isUuid(line.id));
}

/**
 * The cart lines for the requested ids, priced as checkout will charge them,
 * plus a product page to fall back to when nothing could go in the cart.
 */
async function resolveLines(
  requested: { id: string; quantity: number }[],
): Promise<{ lines: LoaderLine[]; fallbackSlug: string | null }> {
  const [variants, { sitewideSale }] = await Promise.all([
    getVariantsForCheckout(requested.map((line) => line.id)),
    getSiteSettings(),
  ]);
  const byId = new Map(variants.map((v) => [v.variantId, v]));
  const now = Date.now();

  const lines: LoaderLine[] = [];
  let fallbackSlug: string | null = null;
  for (const line of requested) {
    const variant = byId.get(line.id);
    if (variant) {
      if (!isPurchasable(variant, variant.productId, "")) continue;
      lines.push({
        productId: variant.productId,
        variantId: variant.variantId,
        name: variant.product.name,
        variantLabel: buildVariantLabel(variant.optionValues, variant.product.options),
        ...priceLine(variant, "", sitewideSale, now),
        quantity: line.quantity,
      });
    } else if (!fallbackSlug) {
      // Not a variant: a product id (sold one-of-one's custom version).
      const product = await getProductWithVariants(line.id);
      if (product?.status === "active") fallbackSlug = product.slug;
    }
  }
  return { lines, fallbackSlug };
}

export default async function CartAddPage({
  searchParams,
}: {
  searchParams: Promise<{ products?: string | string[] }>;
}) {
  const { products } = await searchParams;
  const requested = parseProducts(Array.isArray(products) ? products.join(",") : products);
  if (requested.length === 0) redirect("/");

  const { lines, fallbackSlug } = await resolveLines(requested);
  if (lines.length === 0) redirect(fallbackSlug ? `/products/${fallbackSlug}` : "/");

  return <CartLoader lines={lines} />;
}
