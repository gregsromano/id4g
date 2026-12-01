"use client";

import { useState } from "react";

import { rememberEmailSignup } from "@/lib/email-popup-memory";
import { welcomeCodeNote } from "@/lib/welcome-code";

/**
 * Email sign-up in the footer of every storefront page.
 *
 * The EmailPopup only runs on the homepage, but most visitors from search
 * land on a product or verse page and never see it. This is the same offer
 * through the same /api/subscribe endpoint (so the same address always gets
 * the same code back), shown wherever they arrive. Email only: the SMS
 * opt-in and its disclosure stay in the popup.
 */
type Status = "idle" | "sending" | "done" | "error";

export default function FooterSignup({ percentOff }: { percentOff: number }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [code, setCode] = useState<string | null>(null);
  const [repeat, setRepeat] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (status === "sending") return;
    setStatus("sending");
    setError(null);
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Something went wrong. Please try again.");
        setStatus("error");
        return;
      }
      setCode(data.code);
      setRepeat(Boolean(data.alreadySubscribed));
      setNote(welcomeCodeNote(data.expiresAt ?? null, data.saleEndsAt ?? null));
      setStatus("done");
      // Signed up here counts too: don't pop the same offer at them later.
      rememberEmailSignup();
    } catch {
      setError("Could not reach the server. Please try again.");
      setStatus("error");
    }
  }

  return (
    <div className="max-w-sm">
      <h2 className="mb-2 text-xs font-bold uppercase tracking-widest text-[var(--text-body)]">
        Get new drops first
      </h2>
      {status === "done" && code ? (
        <p className="text-sm text-[var(--text-body)]">
          {repeat ? "You're already on the list. Your code: " : "You're in. Your code for "}
          {!repeat && `${percentOff}% off your first order: `}
          <span className="font-mono tracking-widest text-[var(--accent)]">{code}</span>
          {!repeat && <span className="mt-1 block text-[var(--text-muted)]">{note}</span>}
        </p>
      ) : (
        <>
          <p className="mb-3 text-sm text-[var(--text-muted)]">
            Early access to new pieces, plus {percentOff}% off your first order.
          </p>
          <form onSubmit={submit} className="flex gap-2">
            <label htmlFor="footer-signup-email" className="sr-only">
              Email address
            </label>
            {/* text-base (16px): smaller makes iOS Safari zoom on focus. */}
            <input
              id="footer-signup-email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Your email"
              disabled={status === "sending"}
              className="h-11 min-w-0 flex-1 border-0 border-b border-[var(--border)] bg-transparent px-1 text-base text-[var(--text-primary)] outline-none transition-colors placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={status === "sending"}
              className="btn-primary h-11 shrink-0 px-5"
            >
              {status === "sending" ? "…" : "Sign up"}
            </button>
          </form>
          {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
        </>
      )}
    </div>
  );
}
