"use client";

import { useTransition } from "react";

import { deleteReviewAction, setReviewStatusAction } from "@/app/(admin)/admin/reviews/actions";
import type { ReviewStatus } from "@/lib/reviews";

/** Approve / Hide / Delete buttons for one review in /admin/reviews. */
export default function ReviewActions({ id, status }: { id: string; status: ReviewStatus }) {
  const [isPending, startTransition] = useTransition();
  const button =
    "text-xs uppercase tracking-widest transition-colors disabled:opacity-40";

  return (
    <div className="flex flex-wrap gap-4">
      {status !== "approved" && (
        <button
          type="button"
          disabled={isPending}
          onClick={() => startTransition(() => setReviewStatusAction(id, "approved"))}
          className={`${button} text-[var(--accent)]`}
        >
          Approve
        </button>
      )}
      {status !== "rejected" && (
        <button
          type="button"
          disabled={isPending}
          onClick={() => startTransition(() => setReviewStatusAction(id, "rejected"))}
          className={`${button} text-[var(--text-muted)] hover:text-[var(--text-primary)]`}
        >
          Hide
        </button>
      )}
      {/* No confirm() dialog: a deleted review is low stakes, and Hide exists
          for anything worth keeping. */}
      <button
        type="button"
        disabled={isPending}
        onClick={() => startTransition(() => deleteReviewAction(id))}
        className={`${button} text-red-400`}
      >
        Delete
      </button>
    </div>
  );
}
