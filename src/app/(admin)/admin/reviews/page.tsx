import Link from "next/link";

import AdminReviewMedia from "@/components/admin/AdminReviewMedia";
import ReviewActions from "@/components/admin/ReviewActions";
import { listReviewsForAdmin, REVIEW_REQUEST_AFTER_DAYS, type ReviewStatus } from "@/lib/reviews";

export const dynamic = "force-dynamic";

const TABS: { status: ReviewStatus | "all"; label: string }[] = [
  { status: "pending", label: "Waiting" },
  { status: "approved", label: "Approved" },
  { status: "rejected", label: "Hidden" },
  { status: "all", label: "All" },
];

function isStatus(value: string | undefined): value is ReviewStatus | "all" {
  return TABS.some((tab) => tab.status === value);
}

export default async function AdminReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status: raw } = await searchParams;
  const status = isStatus(raw) ? raw : "pending";
  const reviews = await listReviewsForAdmin(status === "all" ? undefined : status);

  return (
    <div className="mx-auto w-full max-w-4xl">
      <span className="section-label">Marketing</span>
      <h1 className="!text-4xl mt-1 text-[var(--text-primary)]">Reviews</h1>
      <p className="mt-3 max-w-xl text-sm text-[var(--text-muted)]">
        Customers get a review request email {REVIEW_REQUEST_AFTER_DAYS} days after their order
        ships. New reviews wait here until you approve them; approved reviews show on the product
        page with star ratings, which Google can also show in search results.
      </p>

      <nav className="mt-8 flex gap-6 border-b border-[var(--border)]">
        {TABS.map((tab) => (
          <Link
            key={tab.status}
            href={`/admin/reviews?status=${tab.status}`}
            className={`-mb-px border-b-2 pb-3 text-xs uppercase tracking-widest ${
              tab.status === status
                ? "border-[var(--accent)] text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {reviews.length === 0 ? (
        <p className="py-16 text-center text-sm text-[var(--text-muted)]">No reviews here.</p>
      ) : (
        <ul>
          {reviews.map((review) => (
            <li key={review.id} className="border-b border-[var(--border)] py-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-lg text-[#f5b301]" aria-label={`${review.rating} of 5 stars`}>
                  {"★".repeat(review.rating)}
                  <span className="text-[var(--border)]">{"★".repeat(5 - review.rating)}</span>
                </p>
                <span className="text-xs uppercase tracking-widest text-[var(--text-muted)]">
                  {review.status === "pending"
                    ? "Waiting"
                    : review.status === "approved"
                      ? "Approved"
                      : "Hidden"}
                </span>
              </div>
              <p className="mt-1 text-sm text-[var(--text-primary)]">
                {review.authorName} on{" "}
                {review.productSlug ? (
                  <Link href={`/products/${review.productSlug}`} className="hover:text-[var(--accent)]">
                    {review.productName}
                  </Link>
                ) : (
                  review.productName
                )}
                {review.customItemName && (
                  <span className="text-[var(--text-muted)]"> (custom piece)</span>
                )}
                <span className="text-[var(--text-muted)]">
                  {" "}
                  ·{" "}
                  {new Date(review.createdAt).toLocaleDateString("en-US", {
                    timeZone: "America/Los_Angeles",
                    dateStyle: "medium",
                  })}
                </span>
              </p>
              {review.body && (
                <p className="mt-3 whitespace-pre-line text-sm text-[var(--text-body)]">{review.body}</p>
              )}
              {review.media.length > 0 && (
                <AdminReviewMedia reviewId={review.id} authorName={review.authorName} media={review.media} />
              )}
              <div className="mt-4">
                <ReviewActions id={review.id} status={review.status} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
