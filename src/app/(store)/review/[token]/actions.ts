"use server";

import { revalidatePath } from "next/cache";

import { sendReviewNotification } from "@/lib/order-email";
import {
  createReview,
  getReviewableOrder,
  MAX_AUTHOR_LENGTH,
  MAX_REVIEW_LENGTH,
  verifyReviewToken,
} from "@/lib/reviews";

export type SubmitReviewResult = { ok: true } | { error: string };

/**
 * Saves one product's review from the /review page. The token is checked
 * again here (server actions are reachable by direct POST), and the product
 * must be one this order actually bought.
 */
export async function submitReviewAction(
  token: string,
  input: { productId: string; rating: number; authorName: string; body: string },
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

  const saved = await createReview({
    orderId,
    productId: product.productId,
    authorName,
    rating,
    body,
  });
  if (!saved) return { error: "You've already reviewed this one. Thank you!" };

  await sendReviewNotification({
    reviewKey: `${orderId}-${product.productId}`,
    productName: product.name,
    authorName,
    rating,
    body,
  });
  revalidatePath(`/review/${token}`);
  return { ok: true };
}
