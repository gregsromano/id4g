import { isUpcoming } from "@/lib/drops";
import { isVideoUrl } from "@/lib/media";
import {
  currentPriceCents,
  customVersionPriceCents,
  priceWithSale,
  shippingWithSale,
} from "@/lib/product";
import { CUSTOM_VERSION_PRICE_CENTS } from "@/lib/product-options";
import { listActiveProducts, listVariantsForProducts } from "@/lib/products";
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

/**
 * Each product's main color, which Google expects on clothing listings. Read
 * from the product photos on Nov 28, 2026; there's no color field in the
 * admin yet, so a NEW product needs a line here or it's listed without one.
 */
const COLORS_BY_SLUG: Record<string, string> = {
  "brok3n-tee": "Black",
  "broken-hoodie": "Black",
  "broken-hand-made-hoodie-graffiti-style": "Black",
  "jesus-john-316": "Black",
  "jesus-got-my-back-hoodie": "Black",
  "jesus-got-my-back-bling-crown-tee": "Black",
  "saved-hand-made-hoodie": "Black",
  "saved-forgiven-blessed-hoodie": "Black",
  "cross-beanie": "Black",
  "cross-crown-snapback-hat": "Black",
  "blessed-tee": "Pink",
  "custom-made-light-and-dark-hoodie": "Cream/Black",
  "id4g-mystery-bag": "Assorted",
};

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
  const variants = await listVariantsForProducts(products.map((p) => p.id));
  const now = Date.now();

  // Coming-soon drops stay out until they launch: Google and Meta treat a
  // listing as buyable now, and these aren't.
  const items = products.filter((product) => !isUpcoming(product, now)).flatMap((product) => {
    const photos = [...product.images]
      .sort((a, b) => a.position - b.position)
      .filter((img) => !isVideoUrl(img.url));
    const shipping = product.sold
      ? product.shippingCents
      : shippingWithSale(product.shippingCents, product, now);
    const isHat = /hat|beanie|headwear/i.test(`${product.category ?? ""} ${product.name}`);
    const color = COLORS_BY_SLUG[product.slug];

    // What one listing costs: regular price, and the live price when lower.
    // A sold one-of-one sells only its custom version, in any size the buyer
    // writes in, so it's a single listing at the custom price with no size.
    // Everything else is one listing per size, priced exactly as the product
    // page prices that size.
    const offers: { id: string; size: string | null; regular: number; current: number }[] =
      product.sold
        ? [
            {
              id: product.id,
              size: null,
              regular: CUSTOM_VERSION_PRICE_CENTS,
              current: customVersionPriceCents(sitewideSale, now),
            },
          ]
        : (() => {
            const own = variants.filter((v) => v.productId === product.id);
            if (own.length === 0) {
              return [
                {
                  id: product.id,
                  size: null,
                  regular: product.priceCents,
                  current: currentPriceCents(product, sitewideSale, now),
                },
              ];
            }
            return own.map((v) => ({
              id: v.id,
              size: Object.values(v.optionValues)[0] ?? null,
              regular: v.priceCents,
              current: priceWithSale(v.priceCents, product, now, sitewideSale),
            }));
          })();
    const grouped = offers.length > 1;

    return offers.map((offer) => {
      const fields = [
        tag("g:id", offer.id),
        // Ties the sizes together as one product on Google.
        ...(grouped ? [tag("g:item_group_id", product.id)] : []),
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
        // A live sale goes in sale_price with the regular price alongside,
        // which is what puts the strikethrough and "SALE" on the listing.
        tag("g:price", money(offer.regular, product.currency)),
        ...(offer.current < offer.regular
          ? [tag("g:sale_price", money(offer.current, product.currency))]
          : []),
        tag("g:brand", SITE_NAME),
        // Hand-made pieces have no barcode, which Google needs told explicitly.
        tag("g:identifier_exists", "no"),
        tag("g:google_product_category", isHat ? TAXONOMY_HATS : TAXONOMY_CLOTHING),
        ...(product.category ? [tag("g:product_type", product.category)] : []),
        tag("g:age_group", "adult"),
        tag("g:gender", "unisex"),
        ...(color ? [tag("g:color", color)] : []),
        ...(offer.size ? [tag("g:size", offer.size)] : []),
        `<g:shipping>${tag("g:country", "US")}${tag("g:price", money(shipping, product.currency))}</g:shipping>`,
        // A sold one-of-one's custom version takes up to a month to make (see
        // /returns). Everything else uses the account's 7–10 business-day
        // handling time set in Merchant Center.
        ...(product.sold
          ? [
              tag("g:min_handling_time", CUSTOM_MIN_HANDLING_DAYS),
              tag("g:max_handling_time", CUSTOM_MAX_HANDLING_DAYS),
            ]
          : []),
      ];
      return `<item>${fields.join("")}</item>`;
    });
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
