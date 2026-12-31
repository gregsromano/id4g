import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import ReviewForm from "@/components/ReviewForm";
import { getReviewableOrder, verifyReviewToken } from "@/lib/reviews";

export const dynamic = "force-dynamic";

// A private link from the review request email: never indexed.
export const metadata: Metadata = {
  title: "Leave a review — I'm Down For The Gospel",
  robots: { index: false, follow: false },
};

export default async function ReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const orderId = verifyReviewToken(token);
  const order = orderId ? await getReviewableOrder(orderId) : null;

  return (
    <main className="flex-1 bg-[var(--bg-primary)]">
      <div className="mx-auto max-w-3xl px-6 py-16 sm:py-24">
        <span className="section-label mb-3">Reviews</span>
        {!order ? (
          <>
            <h1 className="!text-4xl text-[var(--text-primary)]">This link isn&rsquo;t working</h1>
            <p className="mt-4 text-[var(--text-body)]">
              It may have been copied incompletely. Try opening it again from your email, or{" "}
              <Link href="/contact" className="text-[var(--accent)] hover:underline">
                contact us
              </Link>
              .
            </p>
          </>
        ) : (
          <>
            <h1 className="!text-4xl text-[var(--text-primary)] sm:!text-5xl">
              How&rsquo;s your order{order.firstName ? `, ${order.firstName}` : ""}?
            </h1>
            <p className="mt-4 max-w-xl text-[var(--text-body)]">
              A star rating and a sentence or two, plus a photo or a quick clip if you like, helps
              other believers find pieces they&rsquo;ll love. Reviews appear on the site once
              approved.
            </p>

            <div className="mt-12 space-y-12">
              {order.products.map((product) => (
                <section key={product.productId} className="border-t border-[var(--border)] pt-8">
                  <div className="mb-6 flex items-center gap-4">
                    {product.imageUrl && (
                      <div className="relative h-20 w-20 shrink-0 overflow-hidden border border-[var(--border)] bg-[var(--bg-section-alt)]">
                        <Image src={product.imageUrl} alt="" fill className="object-cover" />
                      </div>
                    )}
                    <h2 className="!text-xl !normal-case text-[var(--text-primary)]">{product.name}</h2>
                  </div>
                  {product.existing ? (
                    <p className="text-sm text-[var(--accent)]">
                      You reviewed this one ({product.existing.rating} of 5 stars). Thank you!
                    </p>
                  ) : (
                    <ReviewForm
                      token={token}
                      productId={product.productId}
                      defaultName={order.firstName ?? ""}
                    />
                  )}
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
