import { isVideoUrl } from "@/lib/media";
import { compareAtPriceCents, currentPriceCents, shippingWithSale } from "@/lib/product";
import { listActiveProducts } from "@/lib/products";
import { absoluteUrl, SITE_NAME, toMetaDescription } from "@/lib/seo";
import { getSiteSettings } from "@/lib/settings";

/**
 * Product feed for Google Merchant Center (free listings in Google Shopping),
 * at /feed.xml. Merchant Center fetches it on a schedule, so prices, sales and
 * new products reach Google without anyone re-uploading anything.
 *
 * Every price comes from the same helpers the product page and checkout use
 * (currentPriceCents and friends), because Google disapproves listings whose
 * feed price doesn't match the landing page. Same reason a sold one-of-one is
 * listed at its custom-version price: that's what the page sells.
 *
 * Format: RSS 2.0 with Google's `g:` namespace —
 * https://support.google.com/merchants/answer/7052112
 */
export const dynamic = "force-dynamic";

/** Google product taxonomy ids. Google re-categorizes anyway; this is a hint. */
const TAXONOMY_HATS = 173; // Apparel & Accessories > Clothing Accessories > Hats
const TAXONOMY_CLOTHING = 1604; // Apparel & Accessories > Clothing

/** Business days to make a custom version of a one-of-one before it ships. */
const CUSTOM_MIN_HANDLING_DAYS = 10;
const CUSTOM_MAX_HANDLING_DAYS = 20;

function xml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function money(cents: number, currency: string): string {
  return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
}

function tag(name: string, value: string | number): string {
  return `<${name}>${xml(String(value))}</${name}>`;
}

export async function GET() {
  const [products, { sitewideSale }] = await Promise.all([
    listActiveProducts(),
    getSiteSettings(),
  ]);
  const now = Date.now();

  const items = products.map((product) => {
    const photos = [...product.images]
      .sort((a, b) => a.position - b.position)
      .filter((img) => !isVideoUrl(img.url));
    const current = currentPriceCents(product, sitewideSale, now);
    const regular = compareAtPriceCents(product, sitewideSale, now);
    const shipping = product.sold
      ? product.shippingCents
      : shippingWithSale(product.shippingCents, product, now);
    const isHat = /hat|beanie/i.test(`${product.category ?? ""} ${product.name}`);

    const fields = [
      tag("g:id", product.id),
      // Search title when one is set: it already carries the keywords.
      tag("g:title", product.metaTitle?.trim() || product.name),
      tag(
        "g:description",
        toMetaDescription(product.description, 5000) ??
          product.metaDescription ??
          `${product.name} by Greg Romano.`,
      ),
      tag("g:link", absoluteUrl(`/products/${product.slug}`)),
      ...(photos[0] ? [tag("g:image_link", absoluteUrl(photos[0].url))] : []),
      ...photos.slice(1, 11).map((img) => tag("g:additional_image_link", absoluteUrl(img.url))),
      tag("g:availability", "in_stock"),
      tag("g:condition", "new"),
      // A live sale goes in sale_price with the regular price alongside, which
      // is what puts the strikethrough and "SALE" on the Google listing.
      tag("g:price", money(regular ?? current, product.currency)),
      ...(regular !== null ? [tag("g:sale_price", money(current, product.currency))] : []),
      tag("g:brand", SITE_NAME),
      // Hand-made pieces have no barcode, which Google needs told explicitly.
      tag("g:identifier_exists", "no"),
      tag("g:google_product_category", isHat ? TAXONOMY_HATS : TAXONOMY_CLOTHING),
      ...(product.category ? [tag("g:product_type", product.category)] : []),
      tag("g:age_group", "adult"),
      tag("g:gender", "unisex"),
      `<g:shipping>${tag("g:country", "US")}${tag("g:price", money(shipping, product.currency))}</g:shipping>`,
      // A sold one-of-one only sells its made-to-order custom version, which
      // takes up to a month to make (see /returns). Everything else uses the
      // account's 7–10 business-day handling time set in Merchant Center.
      ...(product.sold
        ? [tag("g:min_handling_time", CUSTOM_MIN_HANDLING_DAYS), tag("g:max_handling_time", CUSTOM_MAX_HANDLING_DAYS)]
        : []),
    ];
    return `<item>${fields.join("")}</item>`;
  });

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>${xml(SITE_NAME)}</title>
<link>${xml(absoluteUrl("/"))}</link>
<description>${xml(`${SITE_NAME} — Christian streetwear by Greg Romano`)}</description>
${items.join("\n")}
</channel>
</rss>
`;

  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
