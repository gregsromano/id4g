import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";

import {
  currentPriceCents,
  listingPriceLabels,
  livePercentOff,
  saleStatus,
  shippingWithSale,
} from "@/lib/product";
import { COLORS_BY_SLUG } from "@/lib/product-colors";
import { getSiteSettings } from "@/lib/settings";
import { listApprovedReviews, reviewSummary } from "@/lib/reviews";
import { getProductBySlug, listActiveProducts } from "@/lib/products";
import { absoluteUrl, categoryPage, jsonLdScript, SITE_NAME, toMetaDescription } from "@/lib/seo";
import { verseForProduct } from "@/lib/verses";
import { isUpcoming } from "@/lib/drops";
import { notifyLaunchedDrops } from "@/lib/waitlist";
import DropPanel from "@/components/DropPanel";
import DescriptionText from "@/components/DescriptionText";
import ProductGallery from "@/components/ProductGallery";
import ProductPurchasePanel from "@/components/ProductPurchasePanel";
import ProductQuickView from "@/components/ProductQuickView";

export const dynamic = "force-dynamic";

/**
 * Per-product title and description.
 *
 * Without this every product page inherited the root layout's site-wide
 * metadata, so all seven served an identical <title> and description that
 * never named the product — search engines saw one page repeated, and nothing
 * on the page said what was for sale.
 *
 * `meta_title`/`meta_description` are admin overrides when set; otherwise the
 * name and the (HTML-stripped) description are used. Those columns have
 * existed since 20260827000001 and this is the first code to read them.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  // notFound() belongs in the page, not here — returning plain metadata keeps
  // this from throwing before the page can render its own 404.
  if (!product) return { title: "Product not found" };

  // Products whose own name already carries the brand ("BROK3N Tee — I'm
  // Down For The Gospel") must not get it appended again, or the title reads
  // "... — I'm Down For The Gospel — I'm Down For The Gospel" and wastes the
  // ~60 characters Google actually shows.
  const nameHasBrand = product.name.toLowerCase().includes(SITE_NAME.toLowerCase());
  const title =
    product.metaTitle?.trim() ||
    (nameHasBrand ? product.name : `${product.name} — ${SITE_NAME}`);
  const description =
    product.metaDescription?.trim() ||
    toMetaDescription(product.description) ||
    `${product.name} — hand-made, one-of-a-kind faith streetwear by Greg Romano.`;

  const cover = [...product.images].sort((a, b) => a.position - b.position)[0];
  const canonical = `/products/${product.slug}`;

  return {
    title,
    description,
    // Canonical per product, so query strings (utm_*, ?lookbook=) do not get
    // indexed as separate duplicate pages.
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: absoluteUrl(canonical),
      siteName: SITE_NAME,
      type: "website",
      ...(cover
        ? { images: [{ url: absoluteUrl(cover.url), alt: cover.alt || product.name }] }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      ...(cover ? { images: [absoluteUrl(cover.url)] } : {}),
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [product, { sitewideSale }, catalog] = await Promise.all([
    getProductBySlug(slug),
    getSiteSettings(),
    listActiveProducts(),
  ]);

  if (!product) notFound();

  // A drop that hasn't launched: countdown + "Notify me" instead of the buy
  // panel. And once any drop has launched, email its waitlist — after the
  // response, so it never slows the page.
  const upcoming = isUpcoming(product);
  after(async () => {
    try {
      await notifyLaunchedDrops();
    } catch (error) {
      console.error("[drops] notify failed", error);
    }
  });

  const [reviews, ratings] = await Promise.all([
    listApprovedReviews(product.id),
    reviewSummary(product.id),
  ]);

  // "You may also like": same category first, then the rest of the catalog.
  // Links between product pages help Google find and rank them, and keep a
  // shopper browsing instead of bouncing back to search.
  // Link to the page about the verse this design carries, if it has one.
  const verse = verseForProduct(product.slug);

  const others = catalog.filter((p) => p.id !== product.id);
  const related = [
    ...others.filter((p) => p.category === product.category),
    ...others.filter((p) => p.category !== product.category),
  ].slice(0, 4);

  // Home > Category > Product, so Google shows a breadcrumb trail in place of
  // the bare URL. A category without its own page is skipped.
  const category = categoryPage(product.category);
  const breadcrumbs = [
    { name: "Home", path: "/" },
    ...(category ? [{ name: category.label, path: category.path }] : []),
    { name: product.name, path: `/products/${product.slug}` },
  ];
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbs.map((crumb, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: crumb.name,
      item: absoluteUrl(crumb.path),
    })),
  };

  const images = [...product.images]
    .sort((a, b) => a.position - b.position)
    .map((image) => ({
      url: image.url,
      alt: image.alt,
      posterUrl: image.posterUrl,
      cardFit: image.cardFit,
    }));

  // Product schema: this is what lets a search result show the price and
  // whether it is in stock, rather than just a blue link. Built from the same
  // values the page renders, so it cannot advertise a price the store does
  // not charge.
  const cover = images[0];
  // Same figure the purchase panel shows, so the listing can't quote a
  // shipping price the cart doesn't charge.
  const shippingCents = product.sold
    ? product.shippingCents
    : shippingWithSale(product.shippingCents, product);
  // When the live price stops applying: the earliest end among the sales in
  // effect now. Google and AI shopping answers use it to avoid quoting a sale
  // price after it has ended. A sold one-of-one sells only its custom
  // version, which the product's own sale doesn't touch.
  const saleEnds = [
    !product.sold && saleStatus(product) === "live" ? product.saleEndsAt : null,
    livePercentOff(sitewideSale) !== null ? (sitewideSale?.endsAt ?? null) : null,
  ].filter((end): end is string => Boolean(end));
  // The last DAY the price applies, in the store's time zone. Sales end at an
  // instant (e.g. midnight Pacific going into Jan 1), and the UTC date of that
  // instant would wrongly say the sale runs through Jan 1. So: one millisecond
  // before the end, as a Pacific calendar date.
  const priceValidUntil =
    saleEnds.length > 0
      ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(
          new Date(Math.min(...saleEnds.map((end) => Date.parse(end))) - 1),
        )
      : null;
  const color = COLORS_BY_SLUG[product.slug];

  // Product facts set in the admin ("Product facts"). Only the filled-in ones
  // show, both in the Details list and in the schema below.
  const details = [
    { label: "Material", value: product.material },
    { label: "Fit", value: product.fit },
    { label: "Care", value: product.care },
    { label: "Made", value: product.madeIn },
  ].filter((d): d is { label: string; value: string } => Boolean(d.value?.trim()));
  // Material has its own schema.org property; the rest go in
  // additionalProperty, which Google and AI shopping answers read as
  // name/value facts.
  const extraFacts = details.filter((d) => d.label !== "Material");

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    url: absoluteUrl(`/products/${product.slug}`),
    // The slug is the product's stable id here: hand-made pieces have no
    // barcode or manufacturer part number.
    sku: product.slug,
    ...(product.category ? { category: product.category } : {}),
    ...(color ? { color } : {}),
    ...(product.material?.trim() ? { material: product.material.trim() } : {}),
    ...(extraFacts.length > 0
      ? {
          additionalProperty: extraFacts.map((d) => ({
            "@type": "PropertyValue",
            name: d.label,
            value: d.value.trim(),
          })),
        }
      : {}),
    description:
      toMetaDescription(product.description, 500) ?? `${product.name} by Greg Romano`,
    // Absolute: some product images are site-relative paths ("/shirt-back.png")
    // and Google rejects a relative URL in structured data, which would
    // invalidate the whole Offer block rather than just drop the image.
    ...(cover ? { image: [absoluteUrl(cover.url)] } : {}),
    brand: { "@type": "Brand", name: SITE_NAME },
    offers: {
      "@type": "Offer",
      url: absoluteUrl(`/products/${product.slug}`),
      priceCurrency: product.currency.toUpperCase(),
      // Schema.org wants a decimal string, not cents.
      price: (currentPriceCents(product, sitewideSale) / 100).toFixed(2),
      ...(priceValidUntil ? { priceValidUntil } : {}),
      availability:
        product.status === "active" && !upcoming
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
      // When a coming-soon drop becomes available.
      ...(upcoming && product.launchAt ? { availabilityStarts: product.launchAt } : {}),
      itemCondition: "https://schema.org/NewCondition",
      // Shipping and returns: Google's free product listings flag offers
      // without them. Checkout ships to the US only (see api/checkout).
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingRate: {
          "@type": "MonetaryAmount",
          value: (shippingCents / 100).toFixed(2),
          currency: product.currency.toUpperCase(),
        },
        shippingDestination: { "@type": "DefinedRegion", addressCountry: "US" },
      },
      // Must match the policy line in ProductPurchasePanel: one-of-ones are
      // final sale; everything else can be exchanged for another size within
      // 14 days, by mail, with the customer paying return shipping.
      hasMerchantReturnPolicy:
        product.category === "One of One"
          ? {
              "@type": "MerchantReturnPolicy",
              applicableCountry: "US",
              returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
            }
          : {
              "@type": "MerchantReturnPolicy",
              applicableCountry: "US",
              returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
              merchantReturnDays: 14,
              returnMethod: "https://schema.org/ReturnByMail",
              returnFees: "https://schema.org/ReturnFeesCustomerResponsibility",
              refundType: "https://schema.org/ExchangeRefund",
            },
    },
    // Stars in Google results. Only approved reviews, all of which are shown
    // on this page, as Google requires.
    ...(ratings.count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: ratings.average.toFixed(1),
            reviewCount: ratings.count,
            bestRating: 5,
            worstRating: 1,
          },
          review: reviews.slice(0, 10).map((r) => ({
            "@type": "Review",
            reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5 },
            author: { "@type": "Person", name: r.authorName },
            datePublished: r.createdAt.slice(0, 10),
            ...(r.body ? { reviewBody: r.body } : {}),
          })),
        }
      : {}),
  };

  return (
    <main className="flex-1 bg-[var(--bg-primary)] max-md:pb-20">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbLd) }}
      />
      <div className="mx-auto max-w-6xl px-6 py-10">
        <Link
          href="/"
          className="text-xs uppercase tracking-widest text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
        >
          &larr; Back to shop
        </Link>
      </div>

      <section className="border-b border-[var(--border)]">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 pb-16 sm:pb-24 lg:grid-cols-2 lg:items-start lg:gap-16">
          <ProductGallery images={images} sold={product.sold} />

          {/* The description sits right under the buy button, not below the
              photos on the left, where it was far from the decision it
              supports and left this column empty once scrolled. On phones
              the order is unchanged: photos, buy, then description. */}
          <div>
            {upcoming && product.launchAt ? (
              <DropPanel
                productId={product.id}
                name={product.name}
                launchAt={product.launchAt}
                priceCents={currentPriceCents(product, sitewideSale)}
                editionSize={product.editionSize}
              />
            ) : (
            <ProductPurchasePanel
              productId={product.id}
              name={product.name}
              shippingCents={shippingCents}
              regularShippingCents={product.shippingCents}
              options={product.options}
              variants={product.variants.map((v) => ({
                id: v.id,
                optionValues: v.optionValues,
                priceCents: v.priceCents,
              }))}
              category={product.category}
              sold={product.sold}
              liveSalePriceCents={saleStatus(product) === "live" ? product.salePriceCents : null}
              livePercentOff={livePercentOff(sitewideSale)}
              editionSize={product.editionSize}
            />
            )}

            {product.description && (
              <DescriptionText
                html={product.description}
                className="mt-10 border-t border-[var(--border)] pt-8 text-base text-[var(--text-body)] sm:text-lg"
              />
            )}
            {details.length > 0 && (
              <div className="mt-8 border-t border-[var(--border)] pt-6">
                <h2 className="text-xs uppercase tracking-widest text-[var(--text-muted)]">
                  Details
                </h2>
                <dl className="mt-3 space-y-2 text-sm text-[var(--text-body)]">
                  {details.map((d) => (
                    <div key={d.label} className="flex gap-3">
                      <dt className="w-20 shrink-0 text-[var(--text-muted)]">{d.label}</dt>
                      <dd>{d.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            {verse && (
              <Link
                href={`/verses/${verse.slug}`}
                className="mt-6 inline-block text-sm text-[var(--accent)] underline-offset-4 hover:underline"
              >
                Read about {verse.reference} &rarr;
              </Link>
            )}
          </div>
        </div>
      </section>

      <section id="reviews" className="border-b border-[var(--border)]">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <h2 className="text-2xl sm:text-3xl">Reviews</h2>
          {ratings.count === 0 ? (
            <p className="mt-4 text-sm text-[var(--text-muted)]">
              No reviews yet. Customers are invited to review their order after it arrives.
            </p>
          ) : (
            <>
              <p className="mt-3 text-sm text-[var(--text-body)]">
                <Stars rating={Math.round(ratings.average)} />{" "}
                <span className="ml-1">
                  {ratings.average.toFixed(1)} out of 5 · {ratings.count} review
                  {ratings.count === 1 ? "" : "s"}
                </span>
              </p>
              <ul className="mt-8 max-w-2xl space-y-8">
                {reviews.map((r) => (
                  <li key={r.id} className="border-t border-[var(--border)] pt-6">
                    <Stars rating={r.rating} />
                    <p className="mt-1 text-sm text-[var(--text-primary)]">
                      {r.authorName}
                      <span className="text-[var(--text-muted)]"> · Verified buyer</span>
                    </p>
                    {r.body && (
                      <p className="mt-3 whitespace-pre-line text-[var(--text-body)]">{r.body}</p>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>

      {related.length > 0 && (
        <section className="border-b border-[var(--border)]">
          <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
            <h2 className="mb-8 text-2xl sm:text-3xl">You may also like</h2>
            <div className="grid grid-cols-2 gap-6 sm:gap-8 lg:grid-cols-4">
              {related.map((p) => (
                <ProductQuickView
                  key={p.id}
                  href={`/products/${p.slug}`}
                  name={p.name}
                  {...listingPriceLabels(p, sitewideSale)}
                  image={p.images[0]}
                  sold={p.sold}
                  compact
                />
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="text-lg text-[#f5b301]" aria-label={`${rating} out of 5 stars`}>
      {"★".repeat(rating)}
      <span className="text-[var(--border)]">{"★".repeat(5 - rating)}</span>
    </span>
  );
}
