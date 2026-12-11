"use client";

import Link from "next/link";
import { useState } from "react";

const FIELD =
  "w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]";
const LABEL = "mb-2 block text-xs uppercase tracking-widest text-[var(--text-muted)]";

/** The form behind a "forgot password" link: new password, typed twice. */
export default function ResetPasswordForm({ token, email }: { token: string; email: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "done">("idle");

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don\u2019t match.");
      return;
    }
    setState("saving");
    try {
      const res = await fetch("/api/admin/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (res.ok) {
        setState("done");
        return;
      }
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "Something went wrong. Try again.");
    } catch {
      setError("Something went wrong. Try again.");
    }
    setState("idle");
  }

  if (state === "done") {
    return (
      <>
        <p role="status" className="mt-6 text-sm leading-relaxed text-[var(--text-body)]">
          Your password is changed. Sign in with the new one.
        </p>
        <Link href="/admin/login" className="btn-primary mt-6 block w-full text-center">
          Sign in
        </Link>
      </>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6">
      <p className="mb-6 text-sm text-[var(--text-muted)]">For {email}</p>
      {/* Lets a password manager file the new password under the right account. */}
      <input type="email" autoComplete="username" value={email} readOnly hidden />

      <label htmlFor="new-password" className={LABEL}>
        New password
      </label>
      <input
        id="new-password"
        type="password"
        autoComplete="new-password"
        autoFocus
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        className={`${FIELD} mb-5`}
      />

      <label htmlFor="confirm-password" className={LABEL}>
        Type it again
      </label>
      <input
        id="confirm-password"
        type="password"
        autoComplete="new-password"
        value={confirm}
        onChange={(event) => setConfirm(event.target.value)}
        className={FIELD}
      />
      <p className="mt-2 text-xs text-[var(--text-muted)]">At least 8 characters.</p>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={state === "saving" || password.length === 0 || confirm.length === 0}
        className="btn-primary mt-6 w-full"
      >
        {state === "saving" ? "Saving..." : "Save new password"}
      </button>
    </form>
  );
}
