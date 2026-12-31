"use server";

import { revalidatePath } from "next/cache";

import { requireAdmin } from "@/lib/admin-dal";
import { deleteReview, removeReviewMedia, setReviewStatus, type ReviewStatus } from "@/lib/reviews";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Approve (show on the site) or hide a review. requireAdmin: see products/actions.ts. */
export async function setReviewStatusAction(id: string, status: ReviewStatus): Promise<void> {
  await requireAdmin();
  if (!UUID_RE.test(id)) throw new Error("Invalid review id");
  if (status !== "approved" && status !== "rejected" && status !== "pending") {
    throw new Error("Invalid status");
  }
  await setReviewStatus(id, status);
  revalidatePath("/admin/reviews");
  // Stars and reviews show on product pages across the storefront.
  revalidatePath("/", "layout");
}

/** Takes one photo or clip off a review and out of storage; the review stays. */
export async function removeReviewMediaAction(id: string, path: string): Promise<void> {
  await requireAdmin();
  if (!UUID_RE.test(id)) throw new Error("Invalid review id");
  await removeReviewMedia(id, String(path ?? ""));
  revalidatePath("/admin/reviews");
  revalidatePath("/", "layout");
}

export async function deleteReviewAction(id: string): Promise<void> {
  await requireAdmin();
  if (!UUID_RE.test(id)) throw new Error("Invalid review id");
  await deleteReview(id);
  revalidatePath("/admin/reviews");
  revalidatePath("/", "layout");
}
