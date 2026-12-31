"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { removeReviewMediaAction } from "@/app/(admin)/admin/reviews/actions";
import ReviewMediaStrip, { type ReviewMediaView } from "@/components/ReviewMediaStrip";

/** A review's photos and clip in /admin/reviews, each with a Remove button. */
export default function AdminReviewMedia({
  reviewId,
  authorName,
  media,
}: {
  reviewId: string;
  authorName: string;
  media: ReviewMediaView[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  return (
    <ReviewMediaStrip
      media={media}
      authorName={authorName}
      removing={isPending}
      onRemove={(path) =>
        startTransition(async () => {
          await removeReviewMediaAction(reviewId, path);
          router.refresh();
        })
      }
    />
  );
}
