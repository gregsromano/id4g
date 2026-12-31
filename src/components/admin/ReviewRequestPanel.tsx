"use client";

import { useActionState, useState } from "react";

import { sendReviewRequestAction, type ReviewRequestState } from "@/app/(admin)/admin/actions";

const BUTTON =
  "min-h-11 border border-[var(--border)] px-4 py-3 text-xs uppercase tracking-widest text-[var(--text-body)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60";

/**
 * The text "Text review link" fills in. `sms:?&body=` is the form both
 * iPhone/Mac Messages and Android accept; no number, so Greg picks the
 * contact himself and nothing about their phone is stored on the site.
 */
function textMessageHref(customerName: string | null, reviewUrl: string): string {
  const first = (customerName ?? "").trim().split(/\s+/)[0];
  const body = `${first ? `Hi ${first}! ` : "Hi! "}Thank you for supporting I'm Down For The Gospel. Would you leave a quick review of your piece? You can add a photo or a short video too: ${reviewUrl}`;
  return `sms:?&body=${encodeURIComponent(body)}`;
}

/**
 * Ask this order's customer for a review: email them the link now, text it
 * from Messages, or copy it. The link is the same one the daily review email uses.
 */
export default function ReviewRequestPanel({
  orderId,
  customerName,
  customerEmail,
  reviewUrl,
  alreadySent,
}: {
  orderId: string;
  customerName: string | null;
  customerEmail: string | null;
  reviewUrl: string;
  alreadySent: boolean;
}) {
  const [state, action, pending] = useActionState<ReviewRequestState, FormData>(
    sendReviewRequestAction,
    null,
  );
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(reviewUrl);
      setCopied("yes");
    } catch {
      // No clipboard permission (or not a secure page): show the link to copy by hand.
      setCopied("failed");
    }
  }

  const sentBefore = alreadySent || state?.ok === true;

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-3">
        {customerEmail ? (
          <form
            action={action}
            onSubmit={(e) => {
              if (
                !window.confirm(
                  sentBefore
                    ? `Send the review request to ${customerEmail} again?`
                    : `Email ${customerEmail} a link to leave a review?`,
                )
              ) {
                e.preventDefault();
              }
            }}
          >
            <input type="hidden" name="id" value={orderId} />
            <button type="submit" disabled={pending} className={sentBefore ? BUTTON : "btn-primary disabled:opacity-60"}>
              {pending ? "Sending…" : sentBefore ? "Send again" : "Send review request"}
            </button>
          </form>
        ) : (
          <p className="text-sm text-[var(--text-muted)]">
            No email on this order. Text them the link instead.
          </p>
        )}
        <a href={textMessageHref(customerName, reviewUrl)} className={`${BUTTON} inline-flex items-center`}>
          Text review link
        </a>
        <button type="button" onClick={copy} className={BUTTON}>
          {copied === "yes" ? "Link copied" : "Copy review link"}
        </button>
      </div>

      {state && (
        <p role="status" className={`mt-3 text-sm ${state.ok ? "text-[var(--accent)]" : "text-red-400"}`}>
          {state.message}
        </p>
      )}
      <p className="mt-3 text-xs text-[var(--text-muted)]">
        Text review link opens Messages with a note and the link typed in: pick their contact and
        send. On a computer without Messages, use Copy review link.
      </p>
      {copied === "failed" && (
        <p className="mt-3 break-all text-sm text-[var(--text-body)]">
          Couldn&rsquo;t copy automatically. Select this link and copy it: {reviewUrl}
        </p>
      )}
    </div>
  );
}
