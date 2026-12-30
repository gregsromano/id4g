import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  alternates: { canonical: "/returns" },
  title: "Shipping & Returns — I'm Down For The Gospel",
  description:
    "Free US shipping. All sales final, with size exchanges within 14 days on regular items. Damaged or wrong item? We'll make it right.",
};

/**
 * Shipping & returns policy.
 *
 * Google Merchant Center requires a return policy at its own URL, and its
 * listings quote these terms — so this page, the line under the buy button
 * (ProductPurchasePanel), the Product schema and the order email must all say
 * the same thing. Change them together.
 *
 * Shipping is free on every order for now. The prices themselves are set per
 * product in the admin, so if any product starts charging for shipping, update
 * the shipping line here, the description above and llms.txt.
 */

const LAST_UPDATED = "December 30, 2026";

export default function ReturnsPage() {
  return (
    <main className="flex-1 bg-[var(--bg-primary)]">
      <div className="mx-auto max-w-3xl px-6 py-16 sm:py-24">
        <span className="section-label mb-3">Policies</span>
        <h1 className="!text-4xl text-[var(--text-primary)] sm:!text-5xl">
          Shipping &amp; Returns
        </h1>
        <p className="mt-3 text-sm text-[var(--text-muted)]">
          Last updated {LAST_UPDATED}
        </p>

        <div className="mt-10 space-y-10">
          <Section title="Shipping">
            <ul className="list-disc space-y-2 pl-5">
              <li>We ship within the United States only.</li>
              <li>
                Shipping is currently free on every order. If that ever changes, you&rsquo;ll see the
                cost at checkout before you pay.
              </li>
              <li>
                Every piece is finished by hand. In-stock items ship within 7&ndash;10
                business days of your order, then usually arrive 2&ndash;5 business days
                after shipping.
              </li>
              <li>
                Custom versions of one-of-one pieces are made to order and take up to about
                a month to make before they ship.
              </li>
            </ul>
          </Section>

          <Section title="All sales final">
            <p>
              All sales are final. We don&rsquo;t offer refunds, but regular items can be
              exchanged for a different size.
            </p>
          </Section>

          <Section title="Size exchanges">
            <ul className="list-disc space-y-2 pl-5">
              <li>Request an exchange within 14 days of receiving your order.</li>
              <li>The item must be unworn, unwashed and have its tags on.</li>
              <li>You pay the shipping to send it back; we ship the new size to you.</li>
              <li>
                One-of-one pieces and custom versions are made for one person, so they
                can&rsquo;t be exchanged.
              </li>
            </ul>
          </Section>

          <Section title="Damaged or wrong item">
            <p>
              If your order arrives damaged, defective or isn&rsquo;t what you ordered,
              we&rsquo;ll make it right with a replacement, at no cost to you. Let us know
              within 14 days of delivery, with a photo if you can.
            </p>
          </Section>

          <Section title="How to start an exchange">
            <p>
              Reply to your order confirmation email, or reach us through our{" "}
              <Link
                href="/contact"
                className="text-[var(--accent)] underline-offset-4 hover:underline"
              >
                contact page
              </Link>
              , with your order number and what you need. We&rsquo;ll reply with where to
              send it.
            </p>
          </Section>
        </div>
      </div>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="!text-xl !normal-case text-[var(--text-primary)]">{title}</h2>
      <div className="mt-3 text-sm leading-relaxed text-[var(--text-body)]">
        {children}
      </div>
    </section>
  );
}
