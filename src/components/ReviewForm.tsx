"use client";

import { useState, useTransition } from "react";

import { submitReviewAction } from "@/app/(store)/review/[token]/actions";

/** One product's review on the /review page: stars, name, a few words. */
export default function ReviewForm({
  token,
  productId,
  defaultName,
}: {
  token: string;
  productId: string;
  defaultName: string;
}) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [name, setName] = useState(defaultName);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [isPending, startTransition] = useTransition();

  if (done) {
    return (
      <p className="text-sm text-[var(--accent)]">
        Thank you! Your review will appear on the site once it&rsquo;s approved.
      </p>
    );
  }

  function submit() {
    setError(null);
    if (rating === 0) {
      setError("Pick a star rating.");
      return;
    }
    startTransition(async () => {
      const result = await submitReviewAction(token, { productId, rating, authorName: name, body });
      if ("error" in result) setError(result.error);
      else setDone(true);
    });
  }

  const shown = hover || rating;
  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Rating" className="flex gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n === 1 ? "" : "s"}`}
            onClick={() => setRating(n)}
            onMouseEnter={() => setHover(n)}
            className={`text-3xl leading-none transition-colors ${
              n <= shown ? "text-[#f5b301]" : "text-[var(--border)]"
            }`}
          >
            ★
          </button>
        ))}
      </div>

      <label className="block">
        <span className="mb-1 block text-xs uppercase tracking-widest text-[var(--text-muted)]">
          Your review (optional)
        </span>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={4}
          maxLength={2000}
          placeholder="How does it look, fit and feel?"
          className="w-full border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
        />
      </label>

      <label className="block">
        <span className="mb-1 block text-xs uppercase tracking-widest text-[var(--text-muted)]">
          Name to show
        </span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          className="w-full max-w-xs border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
        />
      </label>

      {error && <p className="text-sm text-red-400">{error}</p>}

      <button type="button" onClick={submit} disabled={isPending} className="btn-primary disabled:opacity-40">
        {isPending ? "Sending..." : "Submit review"}
      </button>
    </div>
  );
}
