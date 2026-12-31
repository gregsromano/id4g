import type { MetadataRoute } from "next";

import { listArticles } from "@/lib/articles";
import { hasReviewsPage } from "@/lib/reviews";
import { isVideoUrl } from "@/lib/media";
import { listActiveProducts } from "@/lib/products";
import { absoluteUrl, SITE_URL } from "@/lib/seo";
import { VERSES } from "@/lib/verses";

/**
 * sitemap.xml, generated from the live catalog.
 *
 * There was no sitemap at all, so every product page relied on being
 * crawled from a homepage link. A generated one means a newly added product
 * is listed the moment it goes active, with no file to remember to edit.
 *
 * `force-dynamic` because the catalog changes: a cached sitemap would keep
 * advertising products that have been archived and omit new ones.
 */
export const dynamic = "force-dynamic";

/** Pages that always exist, with how often they realistically change. */
const STATIC_ROUTES: {
  path: string;
  changeFrequency: "daily" | "weekly" | "monthly" | "yearly";
  priority: number;
}[] = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  // Category pages: they list whatever is active, so they change as often as
  // the catalog does.
  { path: "/one-of-one", changeFrequency: "weekly", priority: 0.7 },
  { path: "/shop/tees", changeFrequency: "weekly", priority: 0.7 },
  { path: "/shop/hoodies", changeFrequency: "weekly", priority: 0.7 },
  { path: "/shop/headwear", changeFrequency: "weekly", priority: 0.7 },
  { path: "/lookbook", changeFrequency: "monthly", priority: 0.5 },
  { path: "/verses", changeFrequency: "monthly", priority: 0.6 },
  ...VERSES.map((verse) => ({
    path: `/verses/${verse.slug}`,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  })),
  { path: "/about", changeFrequency: "monthly", priority: 0.6 },
  { path: "/contact", changeFrequency: "monthly", priority: 0.5 },
  { path: "/sitemap", changeFrequency: "monthly", priority: 0.3 },
  { path: "/returns", changeFrequency: "yearly", priority: 0.3 },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.2 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticEntries = STATIC_ROUTES.map((route) => ({
    url: new URL(route.path, SITE_URL).toString(),
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  // A sitemap must never take the whole route down: if the catalog read
  // fails, serving the static pages is far better than a 500, which tells a
  // crawler the sitemap is broken.
  let productEntries: MetadataRoute.Sitemap = [];
  try {
    const products = await listActiveProducts();
    productEntries = products.map((product) => ({
      url: new URL(`/products/${product.slug}`, SITE_URL).toString(),
      // The product's own updated_at, so a crawler can tell what actually
      // changed rather than seeing every page touched on every fetch.
      lastModified: new Date(product.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.8,
      // Image sitemap: the product photos (not videos), so Google Images
      // can find them. Absolute, since some are site-relative paths.
      images: [...product.images]
        .sort((a, b) => a.position - b.position)
        .filter((image) => !isVideoUrl(image.url))
        .map((image) => absoluteUrl(image.url)),
    }));
  } catch (error) {
    console.error("[sitemap] failed to list products", error);
  }

  // Blog articles, plus the index once there is at least one. Same rule as
  // the products: a failed read drops these entries, never the sitemap.
  let blogEntries: MetadataRoute.Sitemap = [];
  try {
    const articles = await listArticles();
    if (articles.length > 0) {
      blogEntries = [
        {
          url: new URL("/blog", SITE_URL).toString(),
          lastModified: new Date(articles[0].publishedAt),
          changeFrequency: "weekly" as const,
          priority: 0.6,
        },
        ...articles.map((article) => ({
          url: new URL(`/blog/${article.slug}`, SITE_URL).toString(),
          lastModified: new Date(article.updatedAt),
          changeFrequency: "monthly" as const,
          priority: 0.6,
        })),
      ];
    }
  } catch (error) {
    console.error("[sitemap] failed to list articles", error);
  }

  // The reviews page, once it has enough on it to be worth a search listing.
  const reviewEntries: MetadataRoute.Sitemap = (await hasReviewsPage())
    ? [{ url: new URL("/reviews", SITE_URL).toString(), changeFrequency: "weekly" as const, priority: 0.5 }]
    : [];

  return [...staticEntries, ...productEntries, ...blogEntries, ...reviewEntries];
}
