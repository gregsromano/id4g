"use server";

import { revalidatePath } from "next/cache";

import { sendReviewNotification } from "@/lib/order-email";
import {
  createReview,
  createReviewUploadSlot,
  getReviewableOrder,
  MAX_AUTHOR_LENGTH,
  MAX_REVIEW_LENGTH,
  type ReviewUploadSlot,
  settleReviewMedia,
  verifyReviewToken,
} from "@/lib/reviews";

export type SubmitReviewResult = { ok: true } | { error: string };

/**
 * A one-file signed upload for a photo or clip on the /review page. Same
 * checks as submitting: a valid link, a product this order bought, and no
 * review of it yet.
 */
export async function createReviewUploadAction(
  token: string,
  productId: string,
  contentType: string,
): Promise<ReviewUploadSlot> {
  const orderId = verifyReviewToken(String(token ?? ""));
  if (!orderId) return { ok: false, message: "This review link isn't valid." };
  const order = await getReviewableOrder(orderId);
  const product = order?.products.find((p) => p.productId === productId);
  if (!order || !product) return { ok: false, message: "That item isn't part of this order." };
  if (product.existing) return { ok: false, message: "You've already reviewed this one. Thank you!" };
  return createReviewUploadSlot(orderId, product.productId, String(contentType ?? ""));
}

/**
 * Saves one product's review from the /review page. The token is checked
 * again here (server actions are reachable by direct POST), and the product
 * must be one this order actually bought.
 */
export async function submitReviewAction(
  token: string,
  input: { productId: string; rating: number; authorName: string; body: string; media?: string[] },
): Promise<SubmitReviewResult> {
  const orderId = verifyReviewToken(String(token ?? ""));
  if (!orderId) return { error: "This review link isn't valid." };

  const rating = Math.round(Number(input.rating));
  if (!(rating >= 1 && rating <= 5)) return { error: "Pick a star rating." };
  const authorName = String(input.authorName ?? "").trim().slice(0, MAX_AUTHOR_LENGTH);
  if (!authorName) return { error: "Add the name to show with your review." };
  const body = String(input.body ?? "").trim().slice(0, MAX_REVIEW_LENGTH);

  const order = await getReviewableOrder(orderId);
  const product = order?.products.find((p) => p.productId === input.productId);
  if (!order || !product) return { error: "That item isn't part of this order." };
  if (product.existing) return { error: "You've already reviewed this one. Thank you!" };

  const settled = await settleReviewMedia(
    orderId,
    product.productId,
    Array.isArray(input.media) ? input.media.slice(0, 10) : [],
  );
  if ("error" in settled) return settled;

  const saved = await createReview({
    orderId,
    productId: product.productId,
    customItemName: product.custom ? product.name : null,
    authorName,
    rating,
    body,
    media: settled.media,
  });
  if (!saved) return { error: "You've already reviewed this one. Thank you!" };

  await sendReviewNotification({
    reviewKey: `${orderId}-${product.productId}`,
    productName: product.name,
    authorName,
    rating,
    body,
    photos: settled.media.filter((m) => m.kind === "image").length,
    videos: settled.media.filter((m) => m.kind === "video").length,
  });
  revalidatePath(`/review/${token}`);
  return { ok: true };
}
