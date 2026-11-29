"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { formatDropMoment } from "@/lib/drops";
import { formatPrice } from "@/lib/product";

/**
 * Stands in for the purchase panel on a product that hasn't dropped yet:
 * the price, a live countdown and a "Notify me" signup. When the countdown
 * reaches zero the page refreshes and the normal buy panel takes over (the
 * server decides that, from launch_at, so a shopper's clock can't unlock it).
 */
export default function DropPanel({
  productId,
  name,
  launchAt,
  priceCents,
  editionSize,
}: {
  productId: string;
  name: string;
  launchAt: string;
  priceCents: number;
  editionSize: number | null;
}) {
  const router = useRouter();
  const launch = Date.parse(launchAt);
  const [now, setNow] = useState<number | null>(null);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  // Ticks once a second. Starts after mount: the server can't know the
  // visitor's clock, and rendering a time on both sides would mismatch.
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  const remaining = now === null ? null : Math.max(0, launch - now);
  useEffect(() => {
    if (remaining === 0) router.refresh();
  }, [remaining, router]);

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

  const parts =
    remaining === null
      ? null
      : [
          { label: "Days", value: Math.floor(remaining / 86_400_000) },
          { label: "Hours", value: Math.floor(remaining / 3_600_000) % 24 },
          { label: "Min", value: Math.floor(remaining / 60_000) % 60 },
          { label: "Sec", value: Math.floor(remaining / 1000) % 60 },
        ];

  return (
    <div>
      <span className="section-label mb-3">Coming Soon</span>
      <h1 className="mb-4 !text-2xl sm:!text-3xl">{name}</h1>
      <p className="mb-2 text-2xl font-bold text-[var(--text-primary)]">{formatPrice(priceCents)}</p>
      {editionSize !== null && (
        <p className="mb-6 text-xs uppercase tracking-widest text-[var(--text-muted)]">
          Limited edition of {editionSize}
        </p>
      )}

      <p className="mb-4 text-sm text-[var(--text-body)]">
        Drops {formatDropMoment(launchAt)}
      </p>

      <div className="mb-8 grid max-w-sm grid-cols-4 gap-2" aria-live="off">
        {(parts ?? [{ label: "Days" }, { label: "Hours" }, { label: "Min" }, { label: "Sec" }]).map(
          (part) => (
            <div key={part.label} className="border border-[var(--border)] py-3 text-center">
              <p className="font-[family-name:var(--font-block)] text-3xl leading-none text-[var(--text-primary)]">
                {"value" in part ? String(part.value).padStart(2, "0") : "--"}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-widest text-[var(--text-muted)]">
                {part.label}
              </p>
            </div>
          ),
        )}
      </div>

      {status === "done" ? (
        <p className="border-l-2 border-[var(--accent)] pl-3 text-sm text-[var(--text-primary)]">
          You&rsquo;re on the list. We&rsquo;ll email you the moment it drops.
        </p>
      ) : (
        <form onSubmit={submit} className="max-w-md">
          <p className="mb-3 text-sm text-[var(--text-body)]">
            Get an email the moment it drops. Hand-finished pieces go fast.
          </p>
          <div className="flex gap-2">
            <label htmlFor="drop-email" className="sr-only">
              Email address
            </label>
            {/* text-base (16px): smaller makes iOS Safari zoom on focus. */}
            <input
              id="drop-email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Your email"
              disabled={status === "sending"}
              className="h-12 min-w-0 flex-1 border border-[var(--border)] bg-transparent px-3 text-base text-[var(--text-primary)] outline-none transition-colors placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] disabled:opacity-50"
            />
            <button type="submit" disabled={status === "sending"} className="btn-primary h-12 shrink-0">
              {status === "sending" ? "…" : "Notify me"}
            </button>
          </div>
          {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            One email when it drops. Nothing else.
          </p>
        </form>
      )}
    </div>
  );
}
