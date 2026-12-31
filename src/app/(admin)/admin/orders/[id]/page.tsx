import Link from "next/link";
import { notFound } from "next/navigation";

import { getOrder } from "@/lib/admin-orders";
import { formatAddressLines, orderWeightOz } from "@/lib/fulfillment";
import { formatPrice } from "@/lib/product";
import ReviewRequestPanel from "@/components/admin/ReviewRequestPanel";
import StatusPill from "@/components/admin/StatusPill";
import { listReviewsForOrder, reviewToken } from "@/lib/reviews";
import { absoluteUrl } from "@/lib/seo";
import { markFulfilled, saveNote, saveTracking, unfulfill } from "../../actions";

export const dynamic = "force-dynamic";

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    // A hand-added order is stored at noon UTC on the day of the sale.
    timeZone: "UTC",
  });
}

export default async function AdminOrderDetailPage({
  params,
}: {
  // params is a Promise in Next 16 — synchronous access was removed.
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const order = await getOrder(id);

  if (!order) notFound();

  const addressLines = formatAddressLines(order.shippingAddress);
  const isFulfilled = order.status === "fulfilled";

  const reviews = await listReviewsForOrder(order.id);
  // One line per product, even if the order had several sizes of it.
  const reviewable = order.items.filter(
    (item, i, all) => all.findIndex((x) => x.productId === item.productId) === i,
  );
  const canReview = order.status !== "cancelled" && reviewable.length > 0;

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Link
        href="/admin"
        className="text-xs uppercase tracking-widest text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
      >
        &larr; Back to orders
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="section-label">Order</span>
          <h1 className="!text-3xl mt-1 text-[var(--text-primary)]">
            {order.shippingName ?? order.customerName ?? "Unnamed order"}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {order.isManual ? formatDate(order.createdAt) : formatDateTime(order.createdAt)} ·{" "}
            {order.id.slice(0, 8)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {order.isManual ? (
            <span className="inline-block border border-[var(--accent)] px-2 py-1 text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">
              Added by hand
            </span>
          ) : (
            <>
              <StatusPill status={order.status} />
              <Link href={`/admin/orders/${order.id}/slip`} className="btn-outline !py-3 !px-6">
                Packing slip
              </Link>
            </>
          )}
        </div>
      </div>

      <div className="mt-8 grid gap-px bg-[var(--border)] md:grid-cols-2">
        <Panel
          title={order.isManual ? "Customer" : order.deliveryMethod === "pickup" ? "Local pickup" : "Ship to"}
        >
          {order.isManual && (
            <p className="text-sm leading-relaxed text-[var(--text-body)]">
              <span className="block text-[var(--text-primary)]">{order.customerName}</span>
              Sold outside the website. Nothing to ship, and no card was charged here.
            </p>
          )}
          {order.deliveryMethod === "pickup" && (
            <p className="mb-3 border border-[var(--accent)] px-3 py-2 text-xs uppercase tracking-widest text-[var(--accent)]">
              Customer collects in person — no label needed
            </p>
          )}
          {addressLines.length > 0 ? (
            <address className="not-italic text-sm leading-relaxed text-[var(--text-body)]">
              {order.shippingName && (
                <div className="text-[var(--text-primary)]">{order.shippingName}</div>
              )}
              {addressLines.map((line) => (
                <div key={line}>{line}</div>
              ))}
            </address>
          ) : order.isManual ? null : (
            <p className="text-sm text-red-400">
              {order.deliveryMethod === "pickup"
                ? "No address on this order."
                : "No shipping address on this order — it cannot be exported to Pirate Ship."}
            </p>
          )}
          <p className="mt-3 text-xs text-[var(--text-muted)]">
            {order.customerEmail ?? "No email"}
          </p>
        </Panel>

        <Panel title="Items">
          <ul className="text-sm text-[var(--text-body)]">
            {order.items.length > 0 ? (
              order.items.map((item) => (
                <li
                  key={`${item.productId}-${item.variantId}`}
                  className="flex justify-between py-1"
                >
                  <span>
                    {item.name}
                    {item.variantLabel ? ` — ${item.variantLabel}` : ""}
                  </span>
                  <span className="text-[var(--text-primary)]">&times;{item.quantity}</span>
                </li>
              ))
            ) : (
              <li className="text-[var(--text-muted)]">No line items recorded</li>
            )}
          </ul>
          <div className="mt-4 border-t border-[var(--border)] pt-3 text-sm">
            <Row label="Subtotal" value={order.amountSubtotal} />
            {/* Only when something actually came off. Every undiscounted
                order records a real 0, so showing the row unconditionally
                would put a "-$0.00" on almost every order. */}
            {order.amountDiscount !== null && order.amountDiscount > 0 && (
              <div className="flex justify-between py-1 text-[var(--text-body)]">
                <span>
                  Discount
                  {order.discountCode ? (
                    <span className="ml-2 text-xs uppercase tracking-widest text-[var(--accent)]">
                      {order.discountCode}
                    </span>
                  ) : null}
                </span>
                <span>-{formatPrice(order.amountDiscount)}</span>
              </div>
            )}
            <Row label="Tax" value={order.amountTax} />
            <div className="mt-2 flex justify-between border-t border-[var(--border)] pt-2 font-bold text-[var(--text-primary)]">
              <span>Total</span>
              <span>
                {order.amountTotal === null ? "—" : formatPrice(order.amountTotal)}
              </span>
            </div>
            {!order.isManual && (
              <p className="mt-3 text-xs text-[var(--text-muted)]">
                Est. shipping weight {orderWeightOz(order.items)} oz
              </p>
            )}
          </div>
        </Panel>
      </div>

      {/* Reviews */}
      <section className="mt-8 border border-[var(--border)] p-6">
        <span className="section-label">Review</span>
        {!canReview ? (
          <p className="mt-3 text-sm text-[var(--text-muted)]">
            {order.status === "cancelled"
              ? "Cancelled orders can't be reviewed."
              : "No products on this order, so there is nothing to review."}
          </p>
        ) : (
          <>
            <ul className="mt-3 text-sm text-[var(--text-body)]">
              {reviewable.map((item) => {
                const review = reviews.find((r) => r.productId === item.productId);
                return (
                  <li key={item.productId} className="flex flex-wrap justify-between gap-x-4 py-1">
                    <span>{item.name}</span>
                    <span className={review ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}>
                      {review
                        ? `${review.rating} of 5 stars · ${
                            review.status === "approved"
                              ? "showing on the site"
                              : review.status === "pending"
                                ? "waiting for your approval"
                                : "hidden"
                          }`
                        : "Not reviewed yet"}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              {order.reviewRequestedAt
                ? `Review request emailed ${formatDateTime(order.reviewRequestedAt)}.`
                : "No review request has been emailed for this order."}
            </p>
            <ReviewRequestPanel
              orderId={order.id}
              customerName={order.customerName}
              customerEmail={order.customerEmail}
              reviewUrl={absoluteUrl(`/review/${reviewToken(order.id)}`)}
              alreadySent={order.reviewRequestedAt !== null}
            />
          </>
        )}
      </section>

      {/* Tracking and fulfillment mean nothing for a sale made in person. */}
      {!order.isManual && (
      <section className="mt-8 border border-[var(--border)] p-6">
        <span className="section-label">Tracking</span>
        <form action={saveTracking} className="mt-4 flex flex-wrap items-end gap-3">
          <input type="hidden" name="id" value={order.id} />
          <label className="flex-1 min-w-56">
            <span className="mb-2 block text-xs uppercase tracking-widest text-[var(--text-muted)]">
              Tracking number
            </span>
            <input
              name="tracking_number"
              defaultValue={order.trackingNumber ?? ""}
              className="w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </label>
          <label className="w-40">
            <span className="mb-2 block text-xs uppercase tracking-widest text-[var(--text-muted)]">
              Carrier
            </span>
            <input
              name="tracking_carrier"
              defaultValue={order.trackingCarrier ?? ""}
              placeholder="USPS"
              className="w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </label>
          <button
            type="submit"
            className="border border-[var(--border)] px-4 py-2 text-xs uppercase tracking-widest text-[var(--text-body)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            Save
          </button>
        </form>
      </section>
      )}

      {/* Internal notes */}
      <section className="mt-6 border border-[var(--border)] p-6">
        <span className="section-label">Internal notes</span>
        <form action={saveNote} className="mt-4">
          <input type="hidden" name="id" value={order.id} />
          <textarea
            name="admin_notes"
            rows={3}
            defaultValue={order.adminNotes ?? ""}
            placeholder="Customer asked to swap size; address confirmed by email..."
            className="w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            className="mt-3 border border-[var(--border)] px-4 py-2 text-xs uppercase tracking-widest text-[var(--text-body)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            Save note
          </button>
        </form>
      </section>

      {/* Fulfillment */}
      {!order.isManual && (
      <section className="mt-6 flex flex-wrap items-center justify-between gap-4 border border-[var(--border)] p-6">
        <div>
          <span className="section-label">Fulfillment</span>
          <p className="mt-2 text-sm text-[var(--text-muted)]">
            {isFulfilled && order.fulfilledAt
              ? `Shipped ${formatDateTime(order.fulfilledAt)}`
              : "Not yet shipped."}
          </p>
        </div>
        {isFulfilled ? (
          <form action={unfulfill}>
            <input type="hidden" name="id" value={order.id} />
            <button
              type="submit"
              className="border border-[var(--border)] px-4 py-3 text-xs uppercase tracking-widest text-[var(--text-muted)] transition-colors hover:border-red-400 hover:text-red-400"
            >
              Undo fulfillment
            </button>
          </form>
        ) : (
          <form action={markFulfilled}>
            <input type="hidden" name="id" value={order.id} />
            <input type="hidden" name="tracking_number" value={order.trackingNumber ?? ""} />
            <input type="hidden" name="tracking_carrier" value={order.trackingCarrier ?? ""} />
            <button type="submit" className="btn-primary">
              Mark fulfilled
            </button>
          </form>
        )}
      </section>
      )}
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-[var(--bg-primary)] p-6">
      <span className="section-label">{title}</span>
      <div className="mt-3">{children}</div>
    </div>
  );
}

/** Renders an unknown amount as "—" rather than "$0.00". */
function Row({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex justify-between py-1 text-[var(--text-body)]">
      <span>{label}</span>
      <span>{value === null ? "—" : formatPrice(value)}</span>
    </div>
  );
}
