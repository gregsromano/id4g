import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import ReviewMediaStrip from "@/components/ReviewMediaStrip";
import { listAllApprovedReviews, REVIEWS_PAGE_MINIMUM, type StoreReview } from "@/lib/reviews";
import { SITE_NAME } from "@/lib/seo";

export const dynamic = "force-dynamic";

/**
 * Every approved review on one page: store products and custom pieces, with
 * customers' photos and clips. Linked from the footer only, and only once
 * there are REVIEWS_PAGE_MINIMUM approved reviews (below that it asks not to
 * be indexed, and the footer and sitemap leave it out).
 *
 * No review schema here on purpose: Google shows review stars for products,
 * and those already come from each product page.
 */
export async function generateMetadata(): Promise<Metadata> {
  const reviews = await listAllApprovedReviews();
  return {
    alternates: { canonical: "/reviews" },
    title: `Customer Reviews | ${SITE_NAME}`,
    description:
      "What customers say about their I'm Down For The Gospel pieces: star ratings, photos and videos from verified buyers.",
    ...(reviews.length < REVIEWS_PAGE_MINIMUM ? { robots: { index: false } } : {}),
  };
}

function Stars({ rating, size = "text-lg" }: { rating: number; size?: string }) {
  return (
    <span className={`${size} text-[#f5b301]`} aria-label={`${rating} out of 5 stars`}>
      {"★".repeat(rating)}
      <span className="text-[var(--border)]">{"★".repeat(5 - rating)}</span>
    </span>
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "America/Los_Angeles",
  });
}

const CUSTOM_FILTER = "custom";

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ photos?: string; item?: string }>;
}) {
  const { photos, item } = await searchParams;
  const all = await listAllApprovedReviews();

  // The products (and custom pieces) that have reviews, most-reviewed first.
  const groups = new Map<string, { key: string; label: string; count: number }>();
  for (const r of all) {
    const key = r.productSlug ?? CUSTOM_FILTER;
    const label = r.productSlug ? r.productName : "Custom pieces";
    const group = groups.get(key) ?? { key, label, count: 0 };
    group.count += 1;
    groups.set(key, group);
  }
  const itemFilters = [...groups.values()].sort((a, b) => b.count - a.count);

  const withPhotos = photos === "1";
  const selected = item && groups.has(item) ? item : null;
  const shown = all.filter(
    (r) =>
      (!withPhotos || r.media.length > 0) &&
      (!selected || (r.productSlug ?? CUSTOM_FILTER) === selected),
  );

  const average = all.length > 0 ? all.reduce((sum, r) => sum + r.rating, 0) / all.length : 0;
  const href = (next: { photos?: boolean; item?: string | null }) => {
    const params = new URLSearchParams();
    if (next.photos ?? withPhotos) params.set("photos", "1");
    const nextItem = next.item === undefined ? selected : next.item;
    if (nextItem) params.set("item", nextItem);
    const query = params.toString();
    return query ? `/reviews?${query}` : "/reviews";
  };
  const chip = (active: boolean) =>
    `inline-flex min-h-11 items-center border px-4 text-xs uppercase tracking-widest transition-colors ${
      active
        ? "border-[var(--accent)] text-[var(--accent)]"
        : "border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
    }`;

  return (
    <main className="flex-1 bg-[var(--bg-primary)]">
      <div className="mx-auto max-w-4xl px-6 py-16 sm:py-24">
        <span className="section-label mb-3">Reviews</span>
        <h1 className="!text-4xl text-[var(--text-primary)] sm:!text-5xl">What Customers Say</h1>

        {all.length === 0 ? (
          <p className="mt-6 max-w-2xl text-base leading-relaxed text-[var(--text-body)]">
            No reviews yet. Customers are invited to review their order after it arrives.
          </p>
        ) : (
          <>
            <p className="mt-4 text-[var(--text-body)]">
              <Stars rating={Math.round(average)} />
              <span className="ml-2">
                {average.toFixed(1)} out of 5 · {all.length} review{all.length === 1 ? "" : "s"} from
                verified buyers
              </span>
            </p>

            <nav aria-label="Filter reviews" className="mt-10 flex flex-wrap gap-2">
              <Link href={href({ photos: false, item: null })} className={chip(!withPhotos && !selected)}>
                All
              </Link>
              <Link href={href({ photos: !withPhotos })} className={chip(withPhotos)}>
                With photos
              </Link>
              {itemFilters.length > 1 &&
                itemFilters.map((group) => (
                  <Link
                    key={group.key}
                    href={href({ item: selected === group.key ? null : group.key })}
                    className={chip(selected === group.key)}
                  >
                    {group.label}
                  </Link>
                ))}
            </nav>

            {shown.length === 0 ? (
              <p className="mt-10 text-sm text-[var(--text-muted)]">
                No reviews match.{" "}
                <Link href="/reviews" className="text-[var(--accent)] hover:underline">
                  Show all reviews
                </Link>
              </p>
            ) : (
              <ul className="mt-10 space-y-10">
                {shown.map((review) => (
                  <ReviewCard key={review.id} review={review} />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function ReviewCard({ review }: { review: StoreReview }) {
  return (
    <li className="border-t border-[var(--border)] pt-8">
      <Stars rating={review.rating} />
      <p className="mt-1 text-sm text-[var(--text-primary)]">
        {review.authorName}
        <span className="text-[var(--text-muted)]"> · Verified buyer · {formatDate(review.createdAt)}</span>
      </p>
      {review.body && <p className="mt-3 whitespace-pre-line text-[var(--text-body)]">{review.body}</p>}
      <ReviewMediaStrip media={review.media} authorName={review.authorName} />

      <div className="mt-5">
        {review.productSlug ? (
          <Link href={`/products/${review.productSlug}`} className="group inline-flex items-center gap-3">
            {review.productImageUrl && (
              <span className="relative block h-12 w-12 shrink-0 overflow-hidden border border-[var(--border)] bg-[var(--bg-section-alt)]">
                <Image src={review.productImageUrl} alt="" fill sizes="48px" className="object-cover" />
              </span>
            )}
            <span className="text-xs uppercase tracking-widest text-[var(--text-muted)] transition-colors group-hover:text-[var(--accent)]">
              {review.productName}
            </span>
          </Link>
        ) : (
          <p className="text-xs uppercase tracking-widest text-[var(--text-muted)]">
            Custom piece · {review.productName}
          </p>
        )}
      </div>
    </li>
  );
}
