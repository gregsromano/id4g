import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { MANUAL_ORDER_PREFIX, type OrderItem } from "./fulfillment";
import { assertServiceRoleConfigured, getSupabaseAdmin } from "./supabase";

/**
 * Product reviews from verified buyers (table: reviews, see migration
 * 20261129000001). The flow:
 *
 *   1. ~10 days after an order ships, /api/cron/review-requests emails the
 *      customer a link to /review/<token>.
 *   2. The token is the order id plus an HMAC of it, so the link can't be
 *      guessed or edited to review someone else's order, and needs no table.
 *   3. Submitted reviews are 'pending' until approved in /admin/reviews; only
 *      approved ones show on product pages and in the Product schema.
 */

export type ReviewStatus = "pending" | "approved" | "rejected";

export type Review = {
  id: string;
  productId: string;
  orderId: string | null;
  authorName: string;
  rating: number;
  body: string;
  status: ReviewStatus;
  createdAt: string;
};

export type ReviewSummary = { count: number; average: number };

type ReviewRow = {
  id: string;
  product_id: string;
  order_id: string | null;
  author_name: string;
  rating: number;
  body: string;
  status: ReviewStatus;
  created_at: string;
};

const REVIEW_COLUMNS = "id, product_id, order_id, author_name, rating, body, status, created_at";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Days after shipping before the request goes out, and how late it may still go. */
export const REVIEW_REQUEST_AFTER_DAYS = 10;
const REVIEW_REQUEST_UNTIL_DAYS = 45;

export const MAX_REVIEW_LENGTH = 2000;
export const MAX_AUTHOR_LENGTH = 60;

function toReview(row: ReviewRow): Review {
  return {
    id: row.id,
    productId: row.product_id,
    orderId: row.order_id,
    authorName: row.author_name,
    rating: row.rating,
    body: row.body,
    status: row.status,
    createdAt: row.created_at,
  };
}

function fail(context: string, error: { code?: string; message?: string }): never {
  console.error(`[reviews] ${context}`, { code: error.code, message: error.message });
  throw new Error(`Failed to ${context}`);
}

// ---------------------------------------------------------------------------
// Review links
// ---------------------------------------------------------------------------

/**
 * ADMIN_SESSION_SECRET is already set wherever the admin works. A dedicated
 * REVIEW_TOKEN_SECRET can replace it; changing either invalidates links that
 * were already emailed.
 */
function tokenSecret(): string {
  const secret = process.env.REVIEW_TOKEN_SECRET || process.env.ADMIN_SESSION_SECRET || "";
  if (secret.length < 16) throw new Error("Review links need REVIEW_TOKEN_SECRET or ADMIN_SESSION_SECRET");
  return secret;
}

function signOrderId(orderId: string): string {
  return createHmac("sha256", tokenSecret()).update(`review:${orderId}`).digest("base64url").slice(0, 32);
}

export function reviewToken(orderId: string): string {
  return `${orderId}.${signOrderId(orderId)}`;
}

/** The order id a review link belongs to, or null if the link was altered. */
export function verifyReviewToken(token: string): string | null {
  const [orderId, signature] = decodeURIComponent(token).split(".");
  if (!orderId || !signature || !UUID_RE.test(orderId)) return null;
  const a = createHash("sha256").update(signature).digest();
  const b = createHash("sha256").update(signOrderId(orderId)).digest();
  return timingSafeEqual(a, b) ? orderId : null;
}

// ---------------------------------------------------------------------------
// Storefront
// ---------------------------------------------------------------------------

export async function listApprovedReviews(productId: string, limit = 20): Promise<Review[]> {
  assertServiceRoleConfigured();
  const { data, error } = await getSupabaseAdmin()
    .from("reviews")
    .select(REVIEW_COLUMNS)
    .eq("product_id", productId)
    .eq("status", "approved")
    .order("created_at", { ascending: false })
    .limit(limit);
  // The storefront must not break if the table is missing or the read fails:
  // a product page without reviews is fine; a 500 is not.
  if (error) {
    console.error("[reviews] list approved", { code: error.code, message: error.message });
    return [];
  }
  return (data as ReviewRow[]).map(toReview);
}

/** Count and average of every approved review, for the stars and the schema. */
export async function reviewSummary(productId: string): Promise<ReviewSummary> {
  assertServiceRoleConfigured();
  const { data, error } = await getSupabaseAdmin()
    .from("reviews")
    .select("rating")
    .eq("product_id", productId)
    .eq("status", "approved");
  if (error || !data || data.length === 0) {
    if (error) console.error("[reviews] summary", { code: error.code, message: error.message });
    return { count: 0, average: 0 };
  }
  const ratings = (data as { rating: number }[]).map((r) => r.rating);
  return { count: ratings.length, average: ratings.reduce((a, b) => a + b, 0) / ratings.length };
}

// ---------------------------------------------------------------------------
// The review form
// ---------------------------------------------------------------------------

export type ReviewableOrder = {
  orderId: string;
  firstName: string | null;
  products: {
    productId: string;
    name: string;
    slug: string | null;
    imageUrl: string | null;
    /** This order's review of the product, if one was already sent. */
    existing: { rating: number; status: ReviewStatus } | null;
  }[];
};

/** Everything the /review page needs for one order, or null if it's gone. */
export async function getReviewableOrder(orderId: string): Promise<ReviewableOrder | null> {
  assertServiceRoleConfigured();
  const db = getSupabaseAdmin();

  const { data: order, error } = await db
    .from("orders")
    .select("id, customer_name, items, status")
    .eq("id", orderId)
    .maybeSingle();
  if (error) fail("load order for review", error);
  if (!order || order.status === "cancelled") return null;

  // One entry per product, even if the order had several sizes of it.
  const items = (Array.isArray(order.items) ? (order.items as OrderItem[]) : []).filter(
    (item, i, all) => all.findIndex((x) => x.productId === item.productId) === i,
  );
  if (items.length === 0) return null;

  const productIds = items.map((item) => item.productId).filter((id) => UUID_RE.test(id));
  const [{ data: products }, { data: reviews }] = await Promise.all([
    db.from("products").select("id, slug, images").in("id", productIds),
    db.from("reviews").select("product_id, rating, status").eq("order_id", orderId),
  ]);

  const byId = new Map(
    ((products ?? []) as { id: string; slug: string; images: { url: string; position: number }[] }[]).map(
      (p) => [p.id, p],
    ),
  );
  const reviewed = new Map(
    ((reviews ?? []) as { product_id: string; rating: number; status: ReviewStatus }[]).map((r) => [
      r.product_id,
      { rating: r.rating, status: r.status },
    ]),
  );

  return {
    orderId,
    firstName: (order.customer_name ?? "").trim().split(/\s+/)[0] || null,
    products: items.map((item) => {
      const product = byId.get(item.productId);
      const cover = product
        ? [...(product.images ?? [])].sort((a, b) => a.position - b.position)[0]
        : undefined;
      return {
        productId: item.productId,
        name: item.name,
        slug: product?.slug ?? null,
        imageUrl: cover?.url ?? null,
        existing: reviewed.get(item.productId) ?? null,
      };
    }),
  };
}

/**
 * Saves a review as pending. Returns false if this order already reviewed
 * this product (the unique constraint), so a double-submit is harmless.
 */
export async function createReview(input: {
  orderId: string;
  productId: string;
  authorName: string;
  rating: number;
  body: string;
}): Promise<boolean> {
  assertServiceRoleConfigured();
  const { error } = await getSupabaseAdmin().from("reviews").insert({
    order_id: input.orderId,
    product_id: input.productId,
    author_name: input.authorName,
    rating: input.rating,
    body: input.body,
  });
  if (error?.code === "23505") return false;
  if (error) fail("save review", error);
  return true;
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export type AdminReview = Review & { productName: string; productSlug: string | null };

export async function listReviewsForAdmin(status?: ReviewStatus): Promise<AdminReview[]> {
  assertServiceRoleConfigured();
  let query = getSupabaseAdmin()
    .from("reviews")
    .select(`${REVIEW_COLUMNS}, products (name, slug)`)
    .order("created_at", { ascending: false })
    .limit(200);
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) fail("list reviews", error);
  return (data as unknown as (ReviewRow & { products: { name: string; slug: string } | null })[]).map(
    (row) => ({
      ...toReview(row),
      productName: row.products?.name ?? "(deleted product)",
      productSlug: row.products?.slug ?? null,
    }),
  );
}

export async function countPendingReviews(): Promise<number> {
  assertServiceRoleConfigured();
  const { count, error } = await getSupabaseAdmin()
    .from("reviews")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  if (error) return 0;
  return count ?? 0;
}

export async function setReviewStatus(id: string, status: ReviewStatus): Promise<void> {
  assertServiceRoleConfigured();
  const { error } = await getSupabaseAdmin().from("reviews").update({ status }).eq("id", id);
  if (error) fail("update review", error);
}

export async function deleteReview(id: string): Promise<void> {
  assertServiceRoleConfigured();
  const { error } = await getSupabaseAdmin().from("reviews").delete().eq("id", id);
  if (error) fail("delete review", error);
}

// ---------------------------------------------------------------------------
// Review request emails
// ---------------------------------------------------------------------------

export type OrderDueForReview = {
  id: string;
  customerName: string | null;
  customerEmail: string;
  items: OrderItem[];
};

/**
 * Orders that shipped 10–45 days ago and haven't been asked yet. The upper
 * bound keeps a first run from emailing every order since launch.
 */
export async function ordersDueForReviewRequest(limit = 50): Promise<OrderDueForReview[]> {
  assertServiceRoleConfigured();
  const day = 24 * 60 * 60 * 1000;
  const { data, error } = await getSupabaseAdmin()
    .from("orders")
    .select("id, customer_name, customer_email, items")
    .eq("status", "fulfilled")
    .is("review_requested_at", null)
    .not("customer_email", "is", null)
    // Orders added by hand are asked from the order page, never automatically:
    // a sale typed in with a date two weeks back must not email the customer
    // by surprise the next morning. ("_" is a LIKE wildcard, which is fine:
    // real ids start with "cs_", so nothing else can match "manual?".)
    .not("stripe_session_id", "like", `${MANUAL_ORDER_PREFIX}%`)
    .lte("fulfilled_at", new Date(Date.now() - REVIEW_REQUEST_AFTER_DAYS * day).toISOString())
    .gte("fulfilled_at", new Date(Date.now() - REVIEW_REQUEST_UNTIL_DAYS * day).toISOString())
    .order("fulfilled_at", { ascending: true })
    .limit(limit);
  if (error) fail("list orders due for review", error);
  return (
    data as { id: string; customer_name: string | null; customer_email: string; items: unknown }[]
  ).map((row) => ({
    id: row.id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    items: Array.isArray(row.items) ? (row.items as OrderItem[]) : [],
  }));
}

/** This order's reviews, for the admin order page. */
export async function listReviewsForOrder(
  orderId: string,
): Promise<{ productId: string; rating: number; status: ReviewStatus }[]> {
  assertServiceRoleConfigured();
  const { data, error } = await getSupabaseAdmin()
    .from("reviews")
    .select("product_id, rating, status")
    .eq("order_id", orderId);
  if (error) {
    console.error("[reviews] list for order", { code: error.code, message: error.message });
    return [];
  }
  return (data as { product_id: string; rating: number; status: ReviewStatus }[]).map((r) => ({
    productId: r.product_id,
    rating: r.rating,
    status: r.status,
  }));
}

export async function markReviewRequested(orderId: string): Promise<void> {
  assertServiceRoleConfigured();
  const { error } = await getSupabaseAdmin()
    .from("orders")
    .update({ review_requested_at: new Date().toISOString() })
    .eq("id", orderId);
  if (error) fail("mark review requested", error);
}
