"use client";

import { useEffect, useState } from "react";
import { useCart } from "@/lib/cart-context";
import { formatPrice } from "@/lib/product";

const EMAIL_STORAGE_KEY = "id4g_checkout_email";
/** Same loose check the checkout route applies; Stripe does the strict one. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function CartDrawer() {
  const {
    items,
    isOpen,
    closeCart,
    setQuantity,
    removeItem,
    subtotalCents,
    shippingCents,
    totalCents,
  } = useCart();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");

  // Remembered between visits so a returning shopper doesn't retype it.
  // Read after mount: localStorage doesn't exist during the server render.
  useEffect(() => {
    const saved = localStorage.getItem(EMAIL_STORAGE_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) setEmail(saved);
  }, []);

  async function handleCheckout() {
    if (items.length === 0) return;
    const trimmed = email.trim();
    if (!EMAIL_RE.test(trimmed)) {
      setError("Enter your email so we can send your receipt.");
      return;
    }
    localStorage.setItem(EMAIL_STORAGE_KEY, trimmed);
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmed,
          items: items.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            quantity: i.quantity,
            customNote: i.customNote,
          })),
        }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        setError(data.error ?? "Something went wrong. Please try again.");
        setLoading(false);
      }
    } catch {
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  return (
    <>
      {/* Scrim */}
      <div
        aria-hidden={!isOpen}
        onClick={closeCart}
        className={`fixed inset-0 z-40 bg-black/70 transition-opacity duration-300 ${
          isOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      {/* Panel */}
      <aside
        role="dialog"
        aria-label="Shopping cart"
        aria-modal="true"
        className={`fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--bg-primary)] shadow-2xl transition-transform duration-300 ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <header className="flex items-center justify-between border-b border-[var(--border)] px-6 py-5">
          <span className="section-label">Your Cart</span>
          <button
            onClick={closeCart}
            aria-label="Close cart"
            className="text-2xl leading-none text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
          >
            &times;
          </button>
        </header>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <p className="text-[var(--text-muted)]">Your cart is empty.</p>
            <button onClick={closeCart} className="btn-outline">
              Keep Shopping
            </button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {items.map((item) => (
                <div
                  key={`${item.productId}-${item.variantId}-${item.customNote ?? ""}`}
                  className="flex gap-4 border-b border-[var(--border)] py-5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      {item.name}
                    </p>
                    {item.variantLabel && (
                      <p className="mt-1 text-xs uppercase tracking-widest text-[var(--text-muted)]">
                        {item.variantLabel}
                      </p>
                    )}
                    {item.customNote && (
                      <p className="mt-1 text-xs uppercase tracking-widest text-[var(--accent)]">
                        {item.customNote}
                      </p>
                    )}

                    {/* Quantity stepper */}
                    <div className="mt-3 inline-flex items-center border border-[var(--border)]">
                      <button
                        aria-label="Decrease quantity"
                        onClick={() =>
                          setQuantity(
                            item.productId,
                            item.variantId,
                            item.quantity - 1,
                            item.customNote,
                          )
                        }
                        className="h-8 w-8 text-[var(--text-body)] transition-colors hover:bg-[var(--bg-section-alt)]"
                      >
                        &minus;
                      </button>
                      <span className="w-8 text-center text-sm text-[var(--text-primary)]">
                        {item.quantity}
                      </span>
                      <button
                        aria-label="Increase quantity"
                        onClick={() =>
                          setQuantity(
                            item.productId,
                            item.variantId,
                            item.quantity + 1,
                            item.customNote,
                          )
                        }
                        className="h-8 w-8 text-[var(--text-body)] transition-colors hover:bg-[var(--bg-section-alt)]"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col items-end justify-between">
                    <span className="text-sm font-bold text-[var(--text-primary)]">
                      {formatPrice(item.priceCents * item.quantity)}
                    </span>
                    <button
                      onClick={() => removeItem(item.productId, item.variantId, item.customNote)}
                      className="text-xs uppercase tracking-widest text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <footer className="border-t border-[var(--border)] px-6 py-5">
              <div className="mb-1 flex justify-between text-sm text-[var(--text-body)]">
                <span>Subtotal</span>
                <span>{formatPrice(subtotalCents)}</span>
              </div>
              {/* Shipping is a choice at checkout now — standard shipping or
                  free local pickup — so it is shown as an upper bound rather
                  than a certainty, and the Total is labelled accordingly. */}
              <div className="mb-3 flex justify-between text-sm text-[var(--text-body)]">
                <span>Shipping</span>
                <span>{formatPrice(shippingCents)}</span>
              </div>
              <div className="mb-1 flex justify-between border-t border-[var(--border)] pt-3 text-base font-bold text-[var(--text-primary)]">
                <span>Total with shipping</span>
                <span>{formatPrice(totalCents)}</span>
              </div>
              {/* Sales tax depends on the shipping address, which Stripe
                  collects at checkout, so it cannot be shown here. */}
              <p className="mb-5 text-xs text-[var(--text-muted)]">
                Choose free local pickup at checkout to skip shipping. Sales tax
                calculated at checkout.
              </p>

              {/* Asked here rather than only on Stripe's page: Stripe doesn't
                  hand back an email typed into a checkout that's abandoned,
                  so the cart-reminder email would have no one to go to.
                  Passed to Stripe as customer_email, already filled in. */}
              <label htmlFor="cart-email" className="mb-1 block text-xs uppercase tracking-widest text-[var(--text-muted)]">
                Email
              </label>
              <input
                id="cart-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCheckout();
                }}
                className="mb-3 w-full border border-[var(--border)] bg-transparent px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
              />

              {error && <p className="mb-3 text-sm text-red-400">{error}</p>}

              <button
                onClick={handleCheckout}
                disabled={loading}
                className="btn-primary w-full"
              >
                {loading ? "Redirecting..." : "Checkout"}
              </button>
              <p className="mt-3 text-center text-xs uppercase tracking-widest text-[var(--text-muted)]">
                Limited run &middot; Once it&apos;s gone, it&apos;s gone
              </p>
            </footer>
          </>
        )}
      </aside>
    </>
  );
}
