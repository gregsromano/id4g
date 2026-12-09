/**
 * Google Analytics 4 e-commerce events, so GA shows which pages and searches
 * actually lead to sales, not just visits. The gtag script itself is loaded by
 * the storefront layout ((store)/layout.tsx); these calls are no-ops wherever
 * it isn't (the admin, or a visitor who blocks it).
 *
 * Event and field names are GA4's recommended e-commerce schema:
 * https://developers.google.com/analytics/devguides/collection/ga4/ecommerce
 */

type GaItem = {
  item_id: string;
  item_name: string;
  item_variant?: string;
  price?: number;
  quantity: number;
};

declare global {
  interface Window {
    gtag?: (command: "event", name: string, params: Record<string, unknown>) => void;
  }
}

function send(name: string, params: Record<string, unknown>) {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  window.gtag("event", name, params);
}

const dollars = (cents: number) => Math.round(cents) / 100;

export function trackAddToCart(item: {
  variantId: string;
  name: string;
  variantLabel: string;
  priceCents: number;
  quantity: number;
}) {
  const ga: GaItem = {
    item_id: item.variantId,
    item_name: item.name,
    ...(item.variantLabel ? { item_variant: item.variantLabel } : {}),
    price: dollars(item.priceCents),
    quantity: item.quantity,
  };
  send("add_to_cart", {
    currency: "USD",
    value: dollars(item.priceCents * item.quantity),
    items: [ga],
  });
}

/**
 * Sent from the order confirmation page. GA4 drops a repeat purchase with the
 * same transaction_id, but a refresh would still re-send it, so it's also
 * remembered per browser tab.
 */
export function trackPurchase(order: {
  transactionId: string;
  totalCents: number;
  items: { variantId: string; name: string; variantLabel: string; quantity: number }[];
}) {
  const key = `ga-purchase-${order.transactionId}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    // Storage blocked: GA's own transaction_id de-duplication still applies.
  }
  send("purchase", {
    transaction_id: order.transactionId,
    currency: "USD",
    value: dollars(order.totalCents),
    items: order.items.map<GaItem>((it) => ({
      item_id: it.variantId,
      item_name: it.name,
      ...(it.variantLabel ? { item_variant: it.variantLabel } : {}),
      quantity: it.quantity,
    })),
  });
}

/** GA4's recommended `share` event: which pages get shared, and how. */
export function trackShare(method: string, contentType: "product" | "article", itemId: string) {
  send("share", { method, content_type: contentType, item_id: itemId });
}
