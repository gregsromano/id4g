"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/admin-dal";
import {
  applyTrackingImport,
  createManualOrder,
  deleteOrder,
  getOrder,
  updateOrder,
} from "@/lib/admin-orders";
import { parseCsv } from "@/lib/csv";
import { UNIT_WEIGHT_OZ, type OrderItem } from "@/lib/fulfillment";
import { sendReviewRequest } from "@/lib/order-email";
import { getProductWithVariants } from "@/lib/products";
import { markReviewRequested, reviewToken } from "@/lib/reviews";
import { absoluteUrl } from "@/lib/seo";
import { buildVariantLabel } from "@/lib/variant";

/**
 * Mutations for the fulfillment dashboard.
 *
 * Every action calls `requireAdmin()` first. A page-level session check does
 * NOT cover these: server actions are reachable by direct POST no matter which
 * page declared them.
 *
 * Revalidation uses `revalidatePath`, not `revalidateTag`. Tags only attach to
 * `use cache` (disabled here — `cacheComponents` is off) or to tagged `fetch`
 * calls, and these reads go through the Supabase client instead.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_TRACKING_LENGTH = 64;
const MAX_NOTE_LENGTH = 2000;

function requireId(formData: FormData): string {
  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) throw new Error("Invalid order id");
  return id;
}

function revalidateOrder(id: string) {
  revalidatePath("/admin");
  revalidatePath(`/admin/orders/${id}`);
}

/** Trim to null so "cleared" is distinguishable from "never set". */
function optionalText(value: FormDataEntryValue | null, maxLength: number) {
  const text = String(value ?? "").trim();
  if (text.length === 0) return null;
  return text.slice(0, maxLength);
}

export async function markFulfilled(formData: FormData) {
  await requireAdmin();
  const id = requireId(formData);

  await updateOrder(id, {
    status: "fulfilled",
    fulfilled_at: new Date().toISOString(),
    tracking_number: optionalText(formData.get("tracking_number"), MAX_TRACKING_LENGTH),
    tracking_carrier: optionalText(formData.get("tracking_carrier"), MAX_TRACKING_LENGTH),
  });

  revalidateOrder(id);
}

/**
 * Save tracking without changing status. Kept separate from fulfillment so a
 * mistyped number can be corrected without a status round-trip.
 */
export async function saveTracking(formData: FormData) {
  await requireAdmin();
  const id = requireId(formData);

  await updateOrder(id, {
    tracking_number: optionalText(formData.get("tracking_number"), MAX_TRACKING_LENGTH),
    tracking_carrier: optionalText(formData.get("tracking_carrier"), MAX_TRACKING_LENGTH),
  });

  revalidateOrder(id);
}

export async function saveNote(formData: FormData) {
  await requireAdmin();
  const id = requireId(formData);

  await updateOrder(id, {
    admin_notes: optionalText(formData.get("admin_notes"), MAX_NOTE_LENGTH),
  });

  revalidateOrder(id);
}

/** Undo a fulfillment — mis-clicks happen, and the alternative is Supabase. */
export async function unfulfill(formData: FormData) {
  await requireAdmin();
  const id = requireId(formData);

  await updateOrder(id, { status: "paid", fulfilled_at: null });

  revalidateOrder(id);
}

/**
 * Permanently removes an order — for cleaning up test/junk orders, not real
 * customer ones (see deleteOrder's own doc comment). The confirm() prompt
 * lives client-side (RemoveOrderButton) since this can't be undone.
 */
export async function removeOrder(formData: FormData) {
  await requireAdmin();
  const id = requireId(formData);

  await deleteOrder(id);

  revalidatePath("/admin");
}

export type ImportResult = {
  ok: boolean;
  message: string;
  updated: number;
  skipped: number;
  notFound: string[];
};

/**
 * Apply a Pirate Ship export CSV.
 *
 * Pirate Ship has no public API, so the loop is manual: export orders from
 * /api/admin/export, upload that file to Pirate Ship, buy labels, then export
 * from Pirate Ship's shipment grid and paste it here.
 *
 * The "Order ID" column we send is carried through Pirate Ship untouched (its
 * Passthrough feature), which is what makes this an exact match rather than a
 * fuzzy join on name or address. Header text is matched loosely because their
 * export column names are not contractually stable.
 */
export async function importTracking(
  _prev: ImportResult | null,
  formData: FormData,
): Promise<ImportResult> {
  await requireAdmin();

  const uploaded = formData.get("file");
  const pasted = String(formData.get("csv") ?? "");
  const text =
    uploaded instanceof File && uploaded.size > 0 ? await uploaded.text() : pasted;

  const empty = { updated: 0, skipped: 0, notFound: [] as string[] };

  if (!text.trim()) {
    return { ok: false, message: "Paste a CSV or choose a file first.", ...empty };
  }

  const rows = parseCsv(text);
  if (rows.length < 2) {
    return { ok: false, message: "That CSV has no data rows.", ...empty };
  }

  const headers = rows[0].map((header) => header.trim());
  const findColumn = (pattern: RegExp) =>
    headers.findIndex((header) => pattern.test(header));

  const idIndex = findColumn(/order\s*id/i);
  const trackingIndex = findColumn(/tracking/i);
  const carrierIndex = findColumn(/carrier|service/i);

  if (idIndex === -1 || trackingIndex === -1) {
    // Name the headers actually seen — a blind "couldn't parse" here is
    // maddening to debug against a file you can't see.
    return {
      ok: false,
      message: `Could not find an "Order ID" and "Tracking" column. Columns found: ${headers.join(", ")}`,
      ...empty,
    };
  }

  const entries: { id: string; trackingNumber: string; carrier: string | null }[] = [];
  let skipped = 0;

  for (const row of rows.slice(1)) {
    const id = (row[idIndex] ?? "").trim();
    const trackingNumber = (row[trackingIndex] ?? "").trim();
    if (!UUID_RE.test(id) || !trackingNumber) {
      skipped += 1;
      continue;
    }
    entries.push({
      id,
      trackingNumber: trackingNumber.slice(0, MAX_TRACKING_LENGTH),
      carrier:
        carrierIndex === -1
          ? null
          : (row[carrierIndex] ?? "").trim().slice(0, MAX_TRACKING_LENGTH) || null,
    });
  }

  const { updated, notFound } = await applyTrackingImport(entries);

  revalidatePath("/admin");

  return {
    ok: true,
    message: `Updated ${updated} order${updated === 1 ? "" : "s"}.`,
    updated,
    skipped,
    notFound,
  };
}

// ---------------------------------------------------------------------------
// Orders added by hand, and asking for a review
// ---------------------------------------------------------------------------

const MAX_NAME_LENGTH = 120;
const MAX_EMAIL_LENGTH = 254;
const MAX_MANUAL_ITEMS = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ManualOrderState = { error: string } | null;

/**
 * Add a sale that didn't go through checkout (in person, or before the store),
 * so that customer can be asked for a review. Charges nothing, emails nothing.
 *
 * Each line arrives as "productId:variantId" (variantId may be empty). The
 * names saved on the order are looked up here, never taken from the form.
 */
export async function createManualOrderAction(
  _prev: ManualOrderState,
  formData: FormData,
): Promise<ManualOrderState> {
  await requireAdmin();

  const customerName = String(formData.get("customer_name") ?? "").trim().slice(0, MAX_NAME_LENGTH);
  if (!customerName) return { error: "Enter the customer's name." };

  const emailRaw = String(formData.get("customer_email") ?? "").trim().toLowerCase();
  if (emailRaw && (!EMAIL_RE.test(emailRaw) || emailRaw.length > MAX_EMAIL_LENGTH)) {
    return { error: "That email address doesn't look right." };
  }

  // A date input gives YYYY-MM-DD. Noon UTC keeps it on that calendar day in
  // every US timezone when the admin shows it back.
  const dateRaw = String(formData.get("sold_on") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) return { error: "Choose the date they bought it." };
  const soldAt = new Date(`${dateRaw}T12:00:00Z`);
  if (Number.isNaN(soldAt.getTime())) return { error: "That date is not a valid date." };
  if (soldAt.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
    return { error: "The date can't be in the future." };
  }

  const amountRaw = String(formData.get("amount") ?? "").trim().replace(/[$,]/g, "");
  let amountTotalCents: number | null = null;
  if (amountRaw) {
    const amount = Number(amountRaw);
    if (!Number.isFinite(amount) || amount < 0 || amount > 100000) {
      return { error: "Amount paid should be a number like 49 or 49.00, or left blank." };
    }
    amountTotalCents = Math.round(amount * 100);
  }

  const lines = formData
    .getAll("item")
    .map((value) => String(value))
    .filter((value) => value.trim() !== "")
    .slice(0, MAX_MANUAL_ITEMS);
  // Custom pieces that aren't products on the store: just a name each.
  const customNames = formData
    .getAll("custom_item")
    .map((value) => String(value).trim().replace(/\s+/g, " ").slice(0, 120))
    .filter((value) => value !== "")
    .slice(0, MAX_MANUAL_ITEMS);
  if (lines.length === 0 && customNames.length === 0) {
    return { error: "Choose at least one product they bought, or add a custom item." };
  }

  const items: OrderItem[] = [];
  for (const line of lines) {
    const [productId, variantId = ""] = line.split(":");
    if (!UUID_RE.test(productId) || (variantId && !UUID_RE.test(variantId))) {
      return { error: "One of the products couldn't be read. Choose it again." };
    }
    const product = await getProductWithVariants(productId);
    if (!product) return { error: "One of the products no longer exists. Choose another." };
    const variant = variantId ? product.variants.find((v) => v.id === variantId) : undefined;
    if (variantId && !variant) {
      return { error: `That size of ${product.name} no longer exists. Choose it again.` };
    }

    const key = variant?.id ?? "manual";
    const existing = items.find((item) => item.productId === product.id && item.variantId === key);
    if (existing) {
      existing.quantity += 1;
      continue;
    }
    items.push({
      productId: product.id,
      variantId: key,
      name: product.name,
      variantLabel: variant ? buildVariantLabel(variant.optionValues, product.options) : "",
      unitPriceCents: null,
      unitWeightOz: product.weightOz ?? UNIT_WEIGHT_OZ,
      quantity: 1,
    });
  }

  for (const name of customNames) {
    items.push({
      // Its own random id: no product has it, and the review of this line
      // is keyed on it (reviews.custom_item_id).
      productId: crypto.randomUUID(),
      variantId: "custom",
      name,
      variantLabel: "Custom piece",
      unitPriceCents: null,
      unitWeightOz: UNIT_WEIGHT_OZ,
      quantity: 1,
      custom: true,
    });
  }

  const id = await createManualOrder({
    customerName,
    customerEmail: emailRaw || null,
    items,
    soldAt: soldAt.toISOString(),
    amountTotalCents,
    note: optionalText(formData.get("admin_notes"), MAX_NOTE_LENGTH),
  });

  revalidatePath("/admin");
  redirect(`/admin/orders/${id}`);
}

export type ReviewRequestState = { ok: true; message: string } | { ok: false; message: string } | null;

/**
 * Email this order's customer the "leave a review" link now, instead of
 * waiting for the daily job (which only covers shipped checkout orders).
 * Works on any order that has an email and isn't cancelled, and can be sent
 * again: the link is the same every time.
 */
export async function sendReviewRequestAction(
  _prev: ReviewRequestState,
  formData: FormData,
): Promise<ReviewRequestState> {
  await requireAdmin();
  const id = requireId(formData);

  const order = await getOrder(id);
  if (!order) return { ok: false, message: "That order no longer exists." };
  if (order.status === "cancelled") {
    return { ok: false, message: "This order is cancelled, so it can't be reviewed." };
  }
  if (!order.customerEmail) {
    return { ok: false, message: "This order has no email address. Copy the link and text it instead." };
  }
  const productNames = [...new Set(order.items.map((item) => item.name))];
  if (productNames.length === 0) {
    return { ok: false, message: "This order has no products on it, so there is nothing to review." };
  }

  const sent = await sendReviewRequest({
    orderId: order.id,
    customerName: order.customerName ?? order.shippingName,
    customerEmail: order.customerEmail,
    productNames,
    reviewUrl: absoluteUrl(`/review/${reviewToken(order.id)}`),
    // Same key for a double click, a new one once the last send was recorded.
    sendKey: `admin-${order.reviewRequestedAt ?? "first"}`,
  });
  if (!sent) {
    return { ok: false, message: "The email didn't send. Try again, or copy the link and send it yourself." };
  }

  await markReviewRequested(order.id);
  revalidateOrder(id);
  return { ok: true, message: `Review request sent to ${order.customerEmail}.` };
}
