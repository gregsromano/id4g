import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import Markdown from "@/components/Markdown";
import ShareButtons from "@/components/ShareButtons";
import { getArticle, listArticles } from "@/lib/articles";
import { absoluteUrl, jsonLdScript, SITE_NAME } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await getArticle(slug);
  if (!article) return { title: "Article not found" };

  const title = `${article.title} | ID4G`;
  const canonical = `/blog/${article.slug}`;
  return {
    title,
    description: article.description || undefined,
    alternates: { canonical },
    openGraph: {
      title,
      description: article.description || undefined,
      url: absoluteUrl(canonical),
      siteName: SITE_NAME,
      type: "article",
      publishedTime: article.publishedAt,
      modifiedTime: article.updatedAt,
    },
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

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = await getArticle(slug);
  if (!article) notFound();

  const others = (await listArticles()).filter((a) => a.slug !== article.slug).slice(0, 3);

  const path = `/blog/${article.slug}`;
  const articleLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.description || undefined,
    url: absoluteUrl(path),
    mainEntityOfPage: absoluteUrl(path),
    author: { "@type": "Person", name: "Greg Romano" },
    publisher: { "@type": "Organization", name: SITE_NAME },
    datePublished: article.publishedAt,
    dateModified: article.updatedAt,
  };
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { name: "Home", path: "/" },
      { name: "Blog", path: "/blog" },
      { name: article.title, path },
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
            href="/blog"
            className="text-xs uppercase tracking-widest text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
          >
            &larr; Blog
          </Link>
          <h1 className="mt-8 !text-4xl text-[var(--text-primary)] sm:!text-5xl">{article.title}</h1>
          <p className="mt-4 text-sm text-[var(--text-muted)]">
            Greg Romano &middot;{" "}
            <time dateTime={article.publishedAt}>{formatDate(article.publishedAt)}</time>
          </p>

          <div className="mt-10">
            <Markdown source={article.body} />
          </div>

          <div className="mt-12 border-t border-[var(--border)] pt-6">
            <ShareButtons url={absoluteUrl(path)} title={article.title} kind="article" id={article.slug} />
          </div>

          <p className="mt-10">
            <Link
              href="/#shop"
              className="text-sm font-bold uppercase tracking-widest text-[var(--accent)]"
            >
              Shop the collection &rarr;
            </Link>
          </p>
        </div>
      </article>

      {others.length > 0 && (
        <section className="border-b border-[var(--border)]">
          <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
            <h2 className="mb-6 text-2xl sm:text-3xl">More from the blog</h2>
            <ul className="grid gap-4 sm:grid-cols-3">
              {others.map((a) => (
                <li key={a.slug}>
                  <Link
                    href={`/blog/${a.slug}`}
                    className="block border border-[var(--border)] p-5 transition-colors hover:border-[var(--accent)]"
                  >
                    <span className="text-xs uppercase tracking-widest text-[var(--text-muted)]">
                      {formatDate(a.publishedAt)}
                    </span>
                    <span className="mt-1 block text-[var(--text-primary)]">{a.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </main>
  );
}
