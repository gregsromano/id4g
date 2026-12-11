import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import { isManualOrderSession, parseItems, type ShippingAddress } from "./fulfillment";
import { assertServiceRoleConfigured, getSupabaseAdmin } from "./supabase";

/**
 * Paid orders for Order Board, Greg's own order-tracking app on his Mac.
 *
 * Order Board polls /api/orderboard/orders so a website sale shows up as a job
 * card without retyping. This is the only place outside the admin dashboard
 * that customer names and addresses leave the database, so it is deliberately
 * narrow: read-only, paid orders only, a short look-back window, an explicit
 * column list, and a key that must be configured for it to answer at all.
 */

/** Never `select("*")`: only what a job card needs. No Stripe ids, no notes. */
const FEED_COLUMNS = [
  "id",
  "stripe_session_id",
  "customer_email",
  "customer_name",
  "shipping_name",
  "shipping_address",
  "delivery_method",
  "amount_total",
  "status",
  "size",
  "items",
  "created_at",
].join(", ");

type FeedRow = {
  id: string;
  stripe_session_id: string;
  customer_email: string | null;
  customer_name: string | null;
  shipping_name: string | null;
  shipping_address: ShippingAddress | null;
  delivery_method: string | null;
  amount_total: number | null;
  status: string;
  size: string | null;
  items: unknown;
  created_at: string;
};

export type OrderBoardOrder = {
  id: string;
  createdAt: string;
  name: string;
  email: string;
  address: string;
  deliveryMethod: string;
  totalCents: number;
  items: { name: string; variantLabel: string; quantity: number }[];
};

export const FEED_DEFAULT_DAYS = 45;
export const FEED_MAX_DAYS = 120;
const FEED_LIMIT = 200;

/**
 * True only when a key is configured AND the caller sent exactly it.
 *
 * Fails closed: with no ORDERBOARD_API_KEY set the feed is off, unlike the cron
 * routes, which stay open without their secret. Both sides are hashed first so
 * `timingSafeEqual` gets equal-length buffers and the comparison leaks neither
 * the key's length nor how many leading characters matched.
 */
export function isOrderBoardKey(authorization: string | null): boolean {
  const key = process.env.ORDERBOARD_API_KEY;
  if (!key || key.length < 32) return false;
  const sent = (authorization ?? "").replace(/^Bearer\s+/i, "");
  if (!sent) return false;
  const a = createHash("sha256").update(sent).digest();
  const b = createHash("sha256").update(key).digest();
  return timingSafeEqual(a, b);
}

export function isOrderBoardFeedConfigured(): boolean {
  return (process.env.ORDERBOARD_API_KEY ?? "").length >= 32;
}

function oneLineAddress(a: ShippingAddress | null): string {
  if (!a) return "";
  const cityLine = [a.city, [a.state, a.postal_code].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  const country = a.country && a.country !== "US" ? a.country : "";
  return [a.line1, a.line2, cityLine, country].filter(Boolean).join(", ");
}

/**
 * Paid, not-yet-shipped website orders from the last `days` days, oldest first.
 *
 * A look-back window rather than a "since" cursor on purpose: a row is created
 * as `pending` at checkout and only becomes `paid` when Stripe's webhook lands,
 * so a cursor on created_at could step past an order before it was payable.
 * Order Board remembers the ids it has taken, so repeats cost nothing.
 *
 * Orders Greg added by hand in the admin are left out: he already knows about
 * those, and many are in Order Board already.
 */
export async function listOrdersForOrderBoard(days: number): Promise<OrderBoardOrder[]> {
  assertServiceRoleConfigured();
  const window = Math.min(Math.max(1, Math.floor(days) || FEED_DEFAULT_DAYS), FEED_MAX_DAYS);
  const since = new Date(Date.now() - window * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await getSupabaseAdmin()
    .from("orders")
    .select(FEED_COLUMNS)
    .eq("status", "paid")
    .gte("created_at", since)
    .order("created_at", { ascending: true })
    .limit(FEED_LIMIT);

  if (error) {
    console.error("[orderboard-feed] list orders", { code: error.code, message: error.message });
    throw new Error("Failed to list orders for Order Board");
  }

  return (data as unknown as FeedRow[])
    .filter((row) => !isManualOrderSession(row.stripe_session_id))
    .map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      name: (row.customer_name || row.shipping_name || "").trim(),
      email: (row.customer_email || "").trim(),
      address: oneLineAddress(row.shipping_address),
      deliveryMethod: row.delivery_method || "",
      totalCents: row.amount_total ?? 0,
      items: parseItems(row.items, row.size).map((item) => ({
        name: item.name,
        variantLabel: item.variantLabel,
        quantity: item.quantity,
      })),
    }));
}
