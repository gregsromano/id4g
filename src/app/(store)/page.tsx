import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { isVideoUrl } from "@/lib/media";
import { listActiveProducts } from "@/lib/products";
import { listLifestyleImages } from "@/lib/lifestyle";
import { listingPriceLabels } from "@/lib/product";
import { getSiteSettings } from "@/lib/settings";
import { absoluteUrl, jsonLdScript, SITE_NAME } from "@/lib/seo";
import { VERSES } from "@/lib/verses";
import EmailPopup from "@/components/EmailPopup";
import LifestyleGallery from "@/components/LifestyleGallery";
import ProductQuickView from "@/components/ProductQuickView";

/** Homepage collection tiles, matched to products by category. */
const COLLECTIONS = [
  { title: "One of One", category: "One of One", href: "/one-of-one" },
  { title: "Hoodies", category: "Hoodie", href: "/shop/hoodies" },
  { title: "Tees", category: "T-Shirt", href: "/shop/tees" },
  { title: "Headwear", category: "Headwear", href: "/shop/headwear" },
];

export const dynamic = "force-dynamic";

/**
 * The root layout already supplies the site-wide title/description, but the
 * homepage needs its own canonical: without one, `/?utm_source=...` and
 * `/?lookbook=2` are each indexable as separate duplicates of the same page.
 */
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default async function Home() {
  // All three reads are independent, so run them concurrently rather than
  // serializing the round trips on every render of a force-dynamic page.
  // (listActiveProducts reads settings itself for its own shuffle; the copy
  // here is for the lookbook, whose shuffle happens client-side instead.)
  const [products, lifestyleImages, settings] = await Promise.all([
    listActiveProducts(),
    listLifestyleImages(),
    getSiteSettings(),
  ]);

  // "Shop by collection" tiles: each shows the cover photo of the first
  // piece in that collection, in the admin's shop order, so the tiles stay
  // current as the catalog changes without any images to manage.
  const collections = COLLECTIONS.map((collection) => {
    const cover = products
      .filter((product) => product.category === collection.category)
      .map((product) =>
        [...product.images]
          .sort((a, b) => a.position - b.position)
          .find((image) => !isVideoUrl(image.url)),
      )
      .find((image) => image !== undefined);
    return { ...collection, cover };
  }).filter((collection) => collection.cover);

  // Organization + WebSite schema: tells search engines the brand behind the
  // store and which name to show, rather than inferring it from the domain.
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": absoluteUrl("/#organization"),
        name: SITE_NAME,
        alternateName: "ID4G",
        url: absoluteUrl("/"),
        logo: absoluteUrl("/idfg-logo.webp"),
        founder: { "@type": "Person", name: "Greg Romano" },
        sameAs: ["https://instagram.com/id4gospel", "https://tiktok.com/@id4gospel"],
      },
      {
        "@type": "WebSite",
        "@id": absoluteUrl("/#website"),
        url: absoluteUrl("/"),
        name: SITE_NAME,
        publisher: { "@id": absoluteUrl("/#organization") },
      },
    ],
  };

  return (
    <main className="flex-1 bg-[var(--bg-primary)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />
      {/* Full-bleed hero */}
      <section className="relative overflow-hidden bg-black">
        {/* Paint splatter texture — dripping from top-right, pooling bottom-left */}
        <Image
          src="/paint-drip.png"
          alt=""
          width={291}
          height={168}
          aria-hidden
          unoptimized
          className="pointer-events-none absolute right-0 top-0 z-0 w-[240px] opacity-90 mix-blend-screen sm:w-[340px] lg:w-[420px]"
        />
        <Image
          src="/paint-drip.png"
          alt=""
          width={291}
          height={168}
          aria-hidden
          unoptimized
          className="pointer-events-none absolute bottom-0 left-0 z-0 hidden w-[220px] rotate-180 opacity-60 mix-blend-screen sm:block sm:w-[300px]"
        />

        {/* Desktop: oversized background photo, pulled in from the right edge */}
        <div className="absolute inset-y-0 right-[2%] z-[1] hidden w-[60%] sm:block lg:right-[4%] lg:w-[56%]">
          <Image
            src="/shirt-front-back.png"
            alt="BROK3N tee, front and back — Psalm 34:18"
            fill
            priority
            className="object-contain object-center"
          />
        </div>

        {/* Desktop: gradient scrim so the copy stays legible over the photo */}
        <div
          className="pointer-events-none absolute inset-0 z-[2] hidden sm:block"
          style={{
            background:
              "linear-gradient(100deg, rgba(0,0,0,1) 0%, rgba(0,0,0,0.95) 24%, rgba(0,0,0,0.6) 40%, rgba(0,0,0,0.15) 55%, rgba(0,0,0,0) 70%)",
          }}
        />

        <div className="relative z-10 mx-auto w-full max-w-6xl px-6 pb-8 pt-6 sm:min-h-[80vh] sm:flex sm:items-center sm:py-24">
          <div className="max-w-xl">
            <span className="section-label mb-4">Greg Romano Presents</span>
            <h1 className="mb-6 text-6xl sm:text-7xl lg:text-8xl">
              Brok3n
              <br />
              <span className="block text-4xl text-[var(--accent)] sm:text-5xl lg:text-6xl">
                Psalm 34:18
              </span>
            </h1>
            <p className="lead mb-6 max-w-md">
              &ldquo;The LORD is close to the brokenhearted and saves those
              who are crushed in spirit.&rdquo; Psalm 34:18
            </p>

            {/* Mobile: shirts above the CTA; desktop keeps CTA in place */}
            <div className="flex flex-col">
              {/* Mobile: shirt photo below the copy */}
              <div className="relative order-1 -mx-6 mb-6 h-[56vh] w-[calc(100%+3rem)] sm:hidden">
                <Image
                  src="/shirt-front-back.png"
                  alt="BROK3N tee, front and back — Psalm 34:18"
                  fill
                  priority
                  className="object-contain object-center"
                />
              </div>

              <div className="order-2 -mt-4 flex flex-wrap items-center gap-4 sm:mt-0">
                <a href="#shop" className="btn-primary">
                  Shop the Drop
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Cream urgency panel */}
      <section style={{ background: "var(--bg-cream)" }}>
        <div className="mx-auto max-w-6xl px-6 py-8 sm:py-10 xl:max-w-none">
          {/*
            xl:max-w-none: past 1280px this banner breaks out of the site's
            normal 6xl content column so the single-line text below has the
            full viewport (minus padding) to grow into, not just 1104px of
            it — otherwise the font-size formula would overflow once the
            6xl cap stopped the container from growing with the window.

            Below xl, this wraps to 2-3 lines at the stepped sizes — there's
            no way around that and still have it read at a glance (the full
            phrase is ~80 characters; shrunk small enough to fit one line on
            a phone, it's no longer "bigger," it's illegible).

            From xl up there's finally room: `whitespace-nowrap` forces one
            line, and the font-size is a `calc()` tied directly to viewport
            width — not a Tailwind step — tuned (via a Puppeteer measurement
            of this exact text's rendered width per px of font-size, ~54.43)
            so it's always the largest size that still fits in exactly one
            line, growing continuously as the window widens instead of
            jumping at fixed breakpoints.
          */}
          <p className="text-center font-extrabold uppercase tracking-widest text-black text-xl sm:text-2xl lg:text-3xl xl:whitespace-nowrap xl:text-[clamp(1.25rem,calc(1.75vw_-_0.84px),3.5rem)]">
            Hand Made &middot; Unique Distinct Design &middot; No Two Alike
            &middot; Every piece one of a kind
          </p>
        </div>
      </section>

      {/* Shop by collection */}
      {collections.length > 0 && (
        <section className="border-b border-[var(--border)]">
          <div className="mx-auto max-w-6xl px-6 py-16 sm:py-24">
            <span className="section-label mb-3">Collections</span>
            <h2 className="mb-10 text-4xl sm:text-5xl">Shop by Collection</h2>
            <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
              {collections.map((collection) => (
                <Link
                  key={collection.href}
                  href={collection.href}
                  className="group relative block aspect-[4/5] overflow-hidden border border-[var(--border)] bg-[#0d0d0d]"
                >
                  {collection.cover && (
                    <Image
                      src={collection.cover.url}
                      alt={collection.cover.alt || collection.title}
                      fill
                      sizes="(min-width: 1024px) 270px, 50vw"
                      className="object-contain p-6 transition-transform duration-500 group-hover:scale-105"
                    />
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/70 to-transparent px-4 pb-4 pt-10">
                    <p className="font-[family-name:var(--font-block)] text-2xl uppercase leading-none tracking-wide text-white sm:text-3xl">
                      {collection.title}
                    </p>
                    <p className="mt-2 text-[11px] uppercase tracking-widest text-[var(--text-muted)] transition-colors group-hover:text-[var(--accent)]">
                      Shop now &rarr;
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Shop — product grid */}
      <section id="shop" className="border-b border-[var(--border)]">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-24">
          <span className="section-label mb-3">The Drop</span>
          <h2 className="mb-10 text-4xl sm:text-5xl">Shop</h2>

          {products.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">Nothing in stock right now.</p>
          ) : (
            <>
              {/* Three featured pieces up top at full size, then everything
                  else in denser rows of five so more of the drop fits on
                  screen without scrolling past giant tiles. */}
              <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 sm:gap-x-16 lg:grid-cols-3">
                {products.slice(0, 3).map((product) => (
                  <ProductQuickView
                    key={product.id}
                    href={`/products/${product.slug}`}
                    name={product.name}
                    {...listingPriceLabels(product, settings.sitewideSale)}
                    image={product.images[0]}
                    sold={product.sold}
                  />
                ))}
              </div>

              {products.length > 3 && (
                <div className="mt-12 grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
                  {products.slice(3).map((product) => (
                    <ProductQuickView
                      key={product.id}
                      href={`/products/${product.slug}`}
                      name={product.name}
                      {...listingPriceLabels(product, settings.sitewideSale)}
                      image={product.images[0]}
                      sold={product.sold}
                      compact
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* The verses behind the designs — links the verse pages from the
          page Google weighs most, and gives shoppers the story. */}
      <section id="verses" className="border-b border-[var(--border)]">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-24">
          <span className="section-label mb-3">Scripture</span>
          <h2 className="mb-10 text-4xl sm:text-5xl">The Verses Behind the Designs</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {VERSES.map((verse) => (
              <li key={verse.slug}>
                <Link
                  href={`/verses/${verse.slug}`}
                  className="block h-full border border-[var(--border)] p-5 transition-colors hover:border-[var(--accent)]"
                >
                  <span className="text-xs uppercase tracking-widest text-[var(--text-muted)]">
                    {verse.reference}
                  </span>
                  <span className="mt-1 block text-[var(--text-primary)]">{verse.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Lookbook — lifestyle gallery */}
      <section id="lookbook" className="border-b border-[var(--border)]">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-24">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="!text-4xl sm:!text-5xl">Lifestyle</h2>
            </div>
          </div>

          <LifestyleGallery
            images={lifestyleImages}
            randomize={settings.randomizeLifestyle}
          />
        </div>
      </section>

      {settings.emailPopupEnabled && <EmailPopup />}
    </main>
  );
}
