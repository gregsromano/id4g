import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { MANUAL_ORDER_PREFIX, type OrderItem } from "./fulfillment";
import { isVideoUrl } from "./media";
import { getSiteSettings } from "./settings";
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

/** A customer photo or clip on a review, as stored in reviews.media. */
export type ReviewMediaItem = { path: string; kind: "image" | "video" };
/** The same, with the public URL to show it at. */
export type ReviewMedia = ReviewMediaItem & { url: string };

export type Review = {
  id: string;
  /** Null for a review of a custom piece (see customItemName). */
  productId: string | null;
  /** The order line it reviews: productId, or a custom piece's own id. */
  itemId: string;
  /** Set for a review of a custom piece that isn't on the store. */
  customItemName: string | null;
  orderId: string | null;
  authorName: string;
  rating: number;
  body: string;
  status: ReviewStatus;
  createdAt: string;
  media: ReviewMedia[];
};

export type ReviewSummary = { count: number; average: number };

type ReviewRow = {
  id: string;
  product_id: string | null;
  custom_item_id?: string | null;
  custom_item_name?: string | null;
  order_id: string | null;
  author_name: string;
  rating: number;
  body: string;
  status: ReviewStatus;
  created_at: string;
  media?: unknown;
};

const REVIEW_COLUMNS =
  "id, product_id, custom_item_id, custom_item_name, order_id, author_name, rating, body, status, created_at, media";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Days after shipping before the request goes out, and how late it may still go. */
export const REVIEW_REQUEST_AFTER_DAYS = 10;
const REVIEW_REQUEST_UNTIL_DAYS = 45;

export const MAX_REVIEW_LENGTH = 2000;
export const MAX_AUTHOR_LENGTH = 60;

// ---------------------------------------------------------------------------
// Review photos and clips (bucket: review-media, migration 20261231000001)
// ---------------------------------------------------------------------------

export const REVIEW_MEDIA_BUCKET = "review-media";
export const MAX_REVIEW_IMAGES = 3;
export const MAX_REVIEW_VIDEOS = 1;
/** Signed upload tokens handed out per product per order, retries included. */
const MAX_REVIEW_UPLOADS = 12;

/**
 * Types a customer may upload. iPhone video is QuickTime (.mov); iPhone
 * photos arrive as JPEG because Safari converts HEIC when the page asks for
 * images. HEIC itself is refused: most browsers can't show it.
 */
export const REVIEW_MEDIA_TYPES: Record<string, { ext: string; kind: "image" | "video" }> = {
  "image/jpeg": { ext: "jpg", kind: "image" },
  "image/png": { ext: "png", kind: "image" },
  "image/webp": { ext: "webp", kind: "image" },
  "video/mp4": { ext: "mp4", kind: "video" },
  "video/quicktime": { ext: "mov", kind: "video" },
};

const MEDIA_PATH_RE =
  /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|mp4|mov)$/i;

function mediaKindOf(path: string): "image" | "video" {
  return /\.(mp4|mov)$/i.test(path) ? "video" : "image";
}

function mediaFolder(orderId: string, productId: string): string {
  return `${orderId}/${productId}`;
}

export function reviewMediaUrl(path: string): string {
  return getSupabaseAdmin().storage.from(REVIEW_MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Parses the jsonb column defensively: anything malformed is dropped. */
function parseMedia(raw: unknown): ReviewMediaItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (m): m is ReviewMediaItem =>
        !!m && typeof m === "object" && typeof (m as ReviewMediaItem).path === "string" &&
        MEDIA_PATH_RE.test((m as ReviewMediaItem).path),
    )
    .map((m) => ({ path: m.path, kind: mediaKindOf(m.path) }));
}

/** Files already in this order + product's upload folder. */
async function listMediaFolder(orderId: string, productId: string): Promise<string[]> {
  const folder = mediaFolder(orderId, productId);
  const { data, error } = await getSupabaseAdmin()
    .storage.from(REVIEW_MEDIA_BUCKET)
    .list(folder, { limit: 100 });
  if (error) fail("list review uploads", error);
  return (data ?? []).filter((f) => f.id).map((f) => `${folder}/${f.name}`);
}

async function removeMediaFiles(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await getSupabaseAdmin().storage.from(REVIEW_MEDIA_BUCKET).remove(paths);
  // A leftover file is harmless (nothing links to it); don't fail the action.
  if (error) console.error("[reviews] remove media", { message: error.message });
}

export type ReviewUploadSlot = { ok: true; path: string; token: string } | { ok: false; message: string };

/**
 * One signed upload token for a customer's photo or clip, so the browser
 * sends the file straight to Storage (Vercel caps a request at 4.5MB). The
 * caller has already checked the review link and that the product is in the
 * order and not yet reviewed. Size is enforced by the bucket itself.
 */
export async function createReviewUploadSlot(
  orderId: string,
  productId: string,
  contentType: string,
): Promise<ReviewUploadSlot> {
  assertServiceRoleConfigured();
  const type = REVIEW_MEDIA_TYPES[contentType];
  if (!type) {
    return {
      ok: false,
      message: contentType.startsWith("image/")
        ? "That photo format isn't supported. Try a JPEG or PNG."
        : "That file type isn't supported. Use a photo or an MP4 or MOV video.",
    };
  }
  const existing = await listMediaFolder(orderId, productId);
  if (existing.length >= MAX_REVIEW_UPLOADS) {
    return { ok: false, message: "That's the most files this review can take." };
  }
  const path = `${mediaFolder(orderId, productId)}/${crypto.randomUUID()}.${type.ext}`;
  const { data, error } = await getSupabaseAdmin()
    .storage.from(REVIEW_MEDIA_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) {
    console.error("[reviews] signed upload", { message: error?.message });
    return { ok: false, message: "Couldn't start the upload. Please try again." };
  }
  return { ok: true, path: data.path, token: data.token };
}

/**
 * Checks the files a customer attached to their review: each must be in this
 * order + product's folder and actually uploaded, within the 3 photo / 1
 * video limit. Anything else in the folder (removed before submitting, or a
 * failed retry) is deleted. Returns an error sentence or the media to save.
 */
export async function settleReviewMedia(
  orderId: string,
  productId: string,
  paths: string[],
): Promise<{ media: ReviewMediaItem[] } | { error: string }> {
  const folder = mediaFolder(orderId, productId);
  const wanted = [...new Set(paths.map(String))];
  if (wanted.some((p) => !p.startsWith(`${folder}/`) || !MEDIA_PATH_RE.test(p))) {
    return { error: "One of the files didn't upload properly. Remove it and try again." };
  }
  const uploaded = new Set(await listMediaFolder(orderId, productId));
  if (wanted.some((p) => !uploaded.has(p))) {
    return { error: "One of the files didn't finish uploading. Remove it and try again." };
  }
  const media = wanted.map((path) => ({ path, kind: mediaKindOf(path) }));
  if (media.filter((m) => m.kind === "image").length > MAX_REVIEW_IMAGES) {
    return { error: `Up to ${MAX_REVIEW_IMAGES} photos, please.` };
  }
  if (media.filter((m) => m.kind === "video").length > MAX_REVIEW_VIDEOS) {
    return { error: "Just one video, please." };
  }
  await removeMediaFiles([...uploaded].filter((p) => !wanted.includes(p)));
  return { media };
}

function toReview(row: ReviewRow): Review {
  return {
    id: row.id,
    productId: row.product_id,
    itemId: row.product_id ?? row.custom_item_id ?? "",
    customItemName: row.product_id ? null : (row.custom_item_name ?? null),
    orderId: row.order_id,
    authorName: row.author_name,
    rating: row.rating,
    body: row.body,
    status: row.status,
    createdAt: row.created_at,
    media: parseMedia(row.media).map((m) => ({ ...m, url: reviewMediaUrl(m.path) })),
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
// The /reviews page (every approved review, store products and custom pieces)
// ---------------------------------------------------------------------------

export type StoreReview = Review & {
  productName: string;
  productSlug: string | null;
  productImageUrl: string | null;
};

/** Approved reviews shown on /reviews: the link appears in the footer from this many. */
export const REVIEWS_PAGE_MINIMUM = 5;

export async function listAllApprovedReviews(limit = 200): Promise<StoreReview[]> {
  assertServiceRoleConfigured();
  const { data, error } = await getSupabaseAdmin()
    .from("reviews")
    .select(`${REVIEW_COLUMNS}, products (name, slug, images)`)
    .eq("status", "approved")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[reviews] list all approved", { code: error.code, message: error.message });
    return [];
  }
  type Row = ReviewRow & {
    products: { name: string; slug: string; images: { url: string; position: number }[] | null } | null;
  };
  return (data as unknown as Row[])
    .map((row) => {
      // First photo, skipping clips: next/image can't show a video.
      const cover = row.products
        ? [...(row.products.images ?? [])]
            .sort((a, b) => a.position - b.position)
            .find((image) => !isVideoUrl(image.url))
        : undefined;
      return {
        ...toReview(row),
        productName: row.products?.name ?? row.custom_item_name ?? "",
        productSlug: row.products?.slug ?? null,
        productImageUrl: cover?.url ?? null,
      };
    })
    // A product deleted since (its reviews cascade away, but be safe).
    .filter((r) => r.productName !== "");
}

/**
 * Whether to link to /reviews (footer, product pages, sitemap): enough
 * approved reviews, and not switched off in /admin/menu. Never throws.
 */
export async function hasReviewsPage(): Promise<boolean> {
  try {
    const { hiddenNavItems } = await getSiteSettings();
    if (hiddenNavItems.includes("reviews")) return false;
    return (await countApprovedReviews()) >= REVIEWS_PAGE_MINIMUM;
  } catch {
    return false;
  }
}

/** How many approved reviews there are, for the footer link and the menu switch. */
export async function countApprovedReviews(): Promise<number> {
  assertServiceRoleConfigured();
  const { count, error } = await getSupabaseAdmin()
    .from("reviews")
    .select("id", { count: "exact", head: true })
    .eq("status", "approved");
  if (error) return 0;
  return count ?? 0;
}

// ---------------------------------------------------------------------------
// The review form
// ---------------------------------------------------------------------------

export type ReviewableOrder = {
  orderId: string;
  firstName: string | null;
  products: {
    /** The order line's id: the product's id, or a custom piece's own id. */
    productId: string;
    /** A custom piece added by hand, not a product on the store. */
    custom: boolean;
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

  const productIds = items
    .filter((item) => !item.custom)
    .map((item) => item.productId)
    .filter((id) => UUID_RE.test(id));
  const [{ data: products }, { data: reviews }] = await Promise.all([
    productIds.length > 0
      ? db.from("products").select("id, slug, images").in("id", productIds)
      : Promise.resolve({ data: [] }),
    db.from("reviews").select("product_id, custom_item_id, rating, status").eq("order_id", orderId),
  ]);

  const byId = new Map(
    ((products ?? []) as { id: string; slug: string; images: { url: string; position: number }[] }[]).map(
      (p) => [p.id, p],
    ),
  );
  const reviewed = new Map(
    (
      (reviews ?? []) as {
        product_id: string | null;
        custom_item_id: string | null;
        rating: number;
        status: ReviewStatus;
      }[]
    ).map((r) => [r.product_id ?? r.custom_item_id, { rating: r.rating, status: r.status }]),
  );

  return {
    orderId,
    firstName: (order.customer_name ?? "").trim().split(/\s+/)[0] || null,
    products: items.map((item) => {
      const product = item.custom ? undefined : byId.get(item.productId);
      const cover = product
        ? [...(product.images ?? [])].sort((a, b) => a.position - b.position)[0]
        : undefined;
      return {
        productId: item.productId,
        custom: item.custom === true,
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
  /** The order line's id: a product id, or a custom piece's own id. */
  productId: string;
  /** Set when the line is a custom piece: its name. */
  customItemName: string | null;
  authorName: string;
  rating: number;
  body: string;
  media: ReviewMediaItem[];
}): Promise<boolean> {
  assertServiceRoleConfigured();
  const { error } = await getSupabaseAdmin().from("reviews").insert({
    order_id: input.orderId,
    ...(input.customItemName
      ? { product_id: null, custom_item_id: input.productId, custom_item_name: input.customItemName }
      : { product_id: input.productId }),
    author_name: input.authorName,
    rating: input.rating,
    body: input.body,
    // Left out when empty so a review without media still saves if the
    // media column were ever missing.
    ...(input.media.length > 0 ? { media: input.media } : {}),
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
      productName: row.products?.name ?? row.custom_item_name ?? "(deleted product)",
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
  const db = getSupabaseAdmin();
  const { data } = await db.from("reviews").select("media").eq("id", id).maybeSingle();
  const { error } = await db.from("reviews").delete().eq("id", id);
  if (error) fail("delete review", error);
  await removeMediaFiles(parseMedia(data?.media).map((m) => m.path));
}

/** Takes one photo or clip off a review (and out of storage), keeping the review. */
export async function removeReviewMedia(id: string, path: string): Promise<void> {
  assertServiceRoleConfigured();
  const db = getSupabaseAdmin();
  const { data, error } = await db.from("reviews").select("media").eq("id", id).maybeSingle();
  if (error) fail("load review media", error);
  if (!data) return;
  const media = parseMedia(data.media);
  if (!media.some((m) => m.path === path)) return;
  const { error: updateError } = await db
    .from("reviews")
    .update({ media: media.filter((m) => m.path !== path) })
    .eq("id", id);
  if (updateError) fail("update review media", updateError);
  await removeMediaFiles([path]);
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
    .select("product_id, custom_item_id, rating, status")
    .eq("order_id", orderId);
  if (error) {
    console.error("[reviews] list for order", { code: error.code, message: error.message });
    return [];
  }
  return (
    data as { product_id: string | null; custom_item_id: string | null; rating: number; status: ReviewStatus }[]
  ).map((r) => ({
    // Matches the order line: the product id, or a custom piece's own id.
    productId: r.product_id ?? r.custom_item_id ?? "",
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
