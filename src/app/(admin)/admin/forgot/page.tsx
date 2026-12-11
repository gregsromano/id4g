"use client";

import Link from "next/link";
import { useState } from "react";

export default function AdminForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setState("sending");
    try {
      const res = await fetch("/api/admin/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (res.ok) {
        setState("sent");
        return;
      }
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "Something went wrong. Try again.");
    } catch {
      setError("Something went wrong. Try again.");
    }
    setState("idle");
  }

  return (
    <div className="flex flex-1 items-center justify-center px-6 py-24">
      <div className="w-full max-w-sm border border-[var(--border)] p-8">
        <span className="section-label">Fulfillment</span>
        <h1 className="!text-3xl mt-2 text-[var(--text-primary)]">Forgot password</h1>

        {state === "sent" ? (
          <p role="status" className="mt-6 text-sm leading-relaxed text-[var(--text-body)]">
            If that email belongs to an admin account, a reset link is on its way. It works for 30
            minutes. Check your spam folder if you don&rsquo;t see it.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6">
            <p className="mb-6 text-sm leading-relaxed text-[var(--text-muted)]">
              Enter the email you sign in with and we&rsquo;ll send a link to choose a new password.
            </p>
            <label htmlFor="email" className="mb-2 block text-xs uppercase tracking-widest text-[var(--text-muted)]">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              autoFocus
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
            {error && (
              <p role="alert" className="mt-3 text-sm text-red-400">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={state === "sending" || email.length === 0}
              className="btn-primary mt-6 w-full"
            >
              {state === "sending" ? "Sending..." : "Send reset link"}
            </button>
          </form>
        )}

        <Link
          href="/admin/login"
          className="mt-6 inline-flex min-h-11 items-center text-xs uppercase tracking-widest text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
        >
          &larr; Back to sign in
        </Link>
      </div>
    </div>
  );
}
