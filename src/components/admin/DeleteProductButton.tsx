"use client";

import { useState, useTransition } from "react";

import { deleteProductAction } from "@/app/(admin)/admin/products/actions";

/**
 * "Delete product" for the bottom of the product editor. Permanent, so it
 * opens a warning that spells out what goes with it, points to Archive as
 * the reversible option, and needs DELETE typed before the button works.
 */
export default function DeleteProductButton({
  id,
  name,
  impact,
}: {
  id: string;
  name: string;
  impact: { orders: number; reviews: number; waitlist: number };
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ready = typed.trim().toUpperCase() === "DELETE";

  function confirmDelete() {
    setError(null);
    startTransition(async () => {
      const result = await deleteProductAction(id, typed);
      // On success the action redirects to the product list.
      if (result && "error" in result) setError(result.error);
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="border border-red-500/60 px-4 py-2.5 text-xs uppercase tracking-widest text-red-400 transition-colors hover:bg-red-500/10"
      >
        Delete product&hellip;
      </button>
    );
  }

  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  return (
    <div className="w-full border border-red-500/60 p-5">
      <p className="text-sm font-bold text-[var(--text-primary)]">
        Permanently delete &ldquo;{name}&rdquo;?
      </p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[var(--text-body)]">
        <li>Its page, sizes and photos are removed. This can&rsquo;t be undone.</li>
        {impact.reviews > 0 && <li>{plural(impact.reviews, "review", "reviews")} on it will be deleted.</li>}
        {impact.waitlist > 0 && (
          <li>{plural(impact.waitlist, "person", "people")} waiting for its drop won&rsquo;t be emailed.</li>
        )}
        <li>
          {impact.orders > 0
            ? `${plural(impact.orders, "past order", "past orders")} included it. They keep their details (name, size, price), so order history is fine.`
            : "No orders included it."}
        </li>
      </ul>
      <p className="mt-3 text-sm text-[var(--text-muted)]">
        Just want it off the site? <strong className="text-[var(--text-primary)]">Archive</strong> it
        instead (above). That hides it and can be undone.
      </p>

      <label className="mt-4 block">
        <span className="mb-2 block text-xs uppercase tracking-widest text-[var(--text-muted)]">
          Type DELETE to confirm
        </span>
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          className="w-full max-w-xs border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-red-400"
        />
      </label>

      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}

      <div className="mt-4 flex gap-3">
        <button
          type="button"
          onClick={confirmDelete}
          disabled={!ready || pending}
          className="bg-red-600 px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? "Deleting…" : "Delete permanently"}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setTyped("");
            setError(null);
          }}
          disabled={pending}
          className="border border-[var(--border)] px-4 py-2.5 text-xs uppercase tracking-widest text-[var(--text-body)]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
