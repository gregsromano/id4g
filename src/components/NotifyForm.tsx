"use client";

import { useState } from "react";

/**
 * "Notify me" for an upcoming drop (POST /api/waitlist): one email when it
 * launches. Used on the drop's product page and the homepage section.
 */
export default function NotifyForm({ productId, idSuffix = "" }: { productId: string; idSuffix?: string }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const inputId = `drop-email${idSuffix}`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (status === "sending") return;
    setStatus("sending");
    setError(null);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Something went wrong. Please try again.");
        setStatus("error");
        return;
      }
      setStatus("done");
    } catch {
      setError("Could not reach the server. Please try again.");
      setStatus("error");
    }
  }

  if (status === "done") {
    return (
      <p className="text-sm uppercase tracking-widest text-[var(--accent)]">
        You&rsquo;re on the list &middot; We&rsquo;ll email you the moment it drops
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="max-w-md">
      <p className="mb-1 text-xs font-bold uppercase tracking-widest text-[var(--text-body)]">
        Get first access
      </p>
      <p className="mb-3 text-sm text-[var(--text-muted)]">
        One email the moment it drops. Hand-finished pieces go fast.
      </p>
      <div className="flex gap-3">
        <label htmlFor={inputId} className="sr-only">
          Email address
        </label>
        {/* text-base (16px): smaller makes iOS Safari zoom on focus. */}
        <input
          id={inputId}
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Your email"
          disabled={status === "sending"}
          className="h-12 min-w-0 flex-1 border-0 border-b border-[var(--border)] bg-transparent px-1 text-base text-[var(--text-primary)] outline-none transition-colors placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] disabled:opacity-50"
        />
        <button type="submit" disabled={status === "sending"} className="btn-primary h-12 shrink-0">
          {status === "sending" ? "…" : "Notify me"}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </form>
  );
}
