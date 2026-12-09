import type { Metadata } from "next";
import Link from "next/link";

import { listArticles } from "@/lib/articles";
import { SITE_NAME } from "@/lib/seo";

export const dynamic = "force-dynamic";

/**
 * Index of the blog articles (see lib/articles.ts).
 *
 * While there are no articles the page asks not to be indexed: an empty
 * "Blog" in search results would be worse than none. The footer and
 * sitemap.xml leave it out for the same reason.
 */
export async function generateMetadata(): Promise<Metadata> {
  const articles = await listArticles();
  return {
    alternates: { canonical: "/blog" },
    title: `Blog | ${SITE_NAME}`,
    description:
      "Articles from ID4G on Christian streetwear, faith apparel and the Scripture behind the designs, by artist Greg Romano.",
    ...(articles.length === 0 ? { robots: { index: false } } : {}),
  };
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "America/Los_Angeles",
  });
}

export default async function BlogPage() {
  const articles = await listArticles();

  return (
    <main className="flex-1 bg-[var(--bg-primary)]">
      <div className="mx-auto max-w-4xl px-6 py-16 sm:py-24">
        <span className="section-label mb-3">Blog</span>
        <h1 className="!text-4xl text-[var(--text-primary)] sm:!text-5xl">From the Studio</h1>

        {articles.length === 0 ? (
          <p className="mt-6 max-w-2xl text-base leading-relaxed text-[var(--text-body)]">
            Nothing here yet. The first article is on its way.
          </p>
        ) : (
          <ul className="mt-12 space-y-4">
            {articles.map((article) => (
              <li key={article.slug}>
                <Link
                  href={`/blog/${article.slug}`}
                  className="block border border-[var(--border)] p-6 transition-colors hover:border-[var(--accent)]"
                >
                  <span className="text-xs uppercase tracking-widest text-[var(--text-muted)]">
                    {formatDate(article.publishedAt)}
                  </span>
                  <span className="mt-1 block text-xl text-[var(--text-primary)]">
                    {article.title}
                  </span>
                  {article.description && (
                    <span className="mt-2 block text-sm leading-relaxed text-[var(--text-body)]">
                      {article.description}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
