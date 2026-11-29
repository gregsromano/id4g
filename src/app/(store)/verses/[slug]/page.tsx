import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { listingPriceLabels } from "@/lib/product";
import { listActiveProducts } from "@/lib/products";
import { getSiteSettings } from "@/lib/settings";
import { absoluteUrl, jsonLdScript, SITE_NAME } from "@/lib/seo";
import { getVerse, TRANSLATION_CREDITS, VERSES } from "@/lib/verses";
import ProductQuickView from "@/components/ProductQuickView";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const verse = getVerse(slug);
  if (!verse) return { title: "Verse not found" };

  const title = `${verse.reference} Meaning: ${verse.title} | ID4G`;
  const canonical = `/verses/${verse.slug}`;
  return {
    title,
    description: verse.metaDescription,
    alternates: { canonical },
    openGraph: {
      title,
      description: verse.metaDescription,
      url: absoluteUrl(canonical),
      siteName: SITE_NAME,
      type: "article",
    },
  };
}

export default async function VersePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const verse = getVerse(slug);
  if (!verse) notFound();

  const [catalog, { sitewideSale }] = await Promise.all([
    listActiveProducts(),
    getSiteSettings(),
  ]);
  // In the order listed in verses.ts, skipping anything no longer active.
  const products = verse.productSlugs
    .map((s) => catalog.find((p) => p.slug === s))
    .filter((p) => p !== undefined);
  const otherVerses = VERSES.filter((v) => v.slug !== verse.slug);

  const path = `/verses/${verse.slug}`;
  const articleLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${verse.reference}: ${verse.title}`,
    description: verse.metaDescription,
    url: absoluteUrl(path),
    author: { "@type": "Person", name: "Greg Romano" },
    publisher: { "@type": "Organization", name: SITE_NAME },
    datePublished: "2026-11-29",
    about: verse.reference,
  };
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { name: "Home", path: "/" },
      { name: "The Verses", path: "/verses" },
      { name: verse.reference, path },
    ].map((crumb, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: crumb.name,
      item: absoluteUrl(crumb.path),
    })),
  };

  return (
    <main className="flex-1 bg-[var(--bg-primary)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(articleLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbLd) }}
      />

      <article className="border-b border-[var(--border)]">
        <div className="mx-auto max-w-3xl px-6 py-16 sm:py-24">
          <Link
            href="/verses"
            className="text-xs uppercase tracking-widest text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
          >
            &larr; The Verses
          </Link>
          <span className="section-label mb-3 mt-8 block">{verse.reference}</span>
          <h1 className="!text-4xl text-[var(--text-primary)] sm:!text-5xl">{verse.title}</h1>

          <blockquote className="mt-10 border-l-2 border-[var(--accent)] pl-6">
            <p className="text-xl leading-relaxed text-[var(--text-primary)] sm:text-2xl">
              &ldquo;{verse.text}&rdquo;
            </p>
            <footer className="mt-3 text-sm text-[var(--text-muted)]">
              {verse.reference} ({verse.translation})
            </footer>
          </blockquote>

          <div className="mt-10 space-y-5 text-lg leading-relaxed text-[var(--text-body)]">
            {verse.reflection.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
          <p className="mt-6 text-sm text-[var(--text-muted)]">Greg Romano</p>
        </div>
      </article>

      {products.length > 0 && (
        <section className="border-b border-[var(--border)]">
          <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
            <h2 className="mb-8 text-2xl sm:text-3xl">Wear {verse.reference}</h2>
            <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 sm:gap-x-16 lg:grid-cols-3">
              {products.map((p) => (
                <ProductQuickView
                  key={p.id}
                  href={`/products/${p.slug}`}
                  name={p.name}
                  {...listingPriceLabels(p, sitewideSale)}
                  image={p.images[0]}
                  sold={p.sold}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="border-b border-[var(--border)]">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <h2 className="mb-6 text-2xl sm:text-3xl">More verses</h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            {otherVerses.map((v) => (
              <li key={v.slug}>
                <Link
                  href={`/verses/${v.slug}`}
                  className="block border border-[var(--border)] p-5 transition-colors hover:border-[var(--accent)]"
                >
                  <span className="text-xs uppercase tracking-widest text-[var(--text-muted)]">
                    {v.reference}
                  </span>
                  <span className="mt-1 block text-[var(--text-primary)]">{v.title}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-10 max-w-3xl text-xs leading-relaxed text-[var(--text-muted)]">
            {TRANSLATION_CREDITS[verse.translation]}
          </p>
        </div>
      </section>
    </main>
  );
}
