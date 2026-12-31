"use client";

import { useActionState, useState } from "react";

import { createManualOrderAction, type ManualOrderState } from "@/app/(admin)/admin/actions";

export type ManualOrderProduct = {
  id: string;
  name: string;
  /** Sizes (or other options) to choose from; empty when there is nothing to choose. */
  variants: { id: string; label: string }[];
};

/** A store product (productId + size), or a custom piece that isn't on the store (customName). */
type Line = { key: number; productId: string; variantId: string; custom?: boolean; customName?: string };

const FIELD =
  "w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]";
const LABEL = "mb-2 block text-xs uppercase tracking-widest text-[var(--text-muted)]";

/** Today as YYYY-MM-DD in the browser's own timezone (toISOString would give UTC's day). */
function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export default function ManualOrderForm({ products }: { products: ManualOrderProduct[] }) {
  const [state, action, pending] = useActionState<ManualOrderState, FormData>(
    createManualOrderAction,
    null,
  );
  const [lines, setLines] = useState<Line[]>([{ key: 0, productId: "", variantId: "" }]);
  const [nextKey, setNextKey] = useState(1);
  // Read once: a value computed during render would differ between the server
  // (UTC) and the browser late in the evening and trip a hydration mismatch.
  const [maxDate] = useState(today);

  function update(key: number, patch: Partial<Line>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  return (
    <form action={action} className="mt-8 border border-[var(--border)] p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={LABEL}>Customer name</span>
          <input name="customer_name" required maxLength={120} autoComplete="off" className={FIELD} />
        </label>
        <label className="block">
          <span className={LABEL}>Email</span>
          <input
            name="customer_email"
            type="email"
            maxLength={254}
            autoComplete="off"
            placeholder="Leave blank to text the link"
            className={FIELD}
          />
        </label>
      </div>

      <fieldset className="mt-6">
        <legend className={LABEL}>What they bought</legend>
        <div className="space-y-3">
          {lines.map((line) => {
            if (line.custom) {
              return (
                <div key={line.key} className="flex flex-wrap items-center gap-2">
                  <input
                    name="custom_item"
                    aria-label="Custom item"
                    required
                    maxLength={120}
                    autoComplete="off"
                    value={line.customName ?? ""}
                    onChange={(e) => update(line.key, { customName: e.target.value })}
                    placeholder="Custom item, e.g. Custom denim jacket"
                    className={`${FIELD} min-w-0 flex-[2_1_14rem]`}
                  />
                  <span className="text-xs uppercase tracking-widest text-[var(--text-muted)]">
                    Not on the store
                  </span>
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines((current) => current.filter((l) => l.key !== line.key))}
                      className="min-h-11 px-2 text-xs uppercase tracking-widest text-[var(--text-muted)] transition-colors hover:text-red-400"
                    >
                      Remove
                    </button>
                  )}
                </div>
              );
            }
            const product = products.find((p) => p.id === line.productId);
            return (
              <div key={line.key} className="flex flex-wrap items-center gap-2">
                {/* What the server reads: "productId:variantId". */}
                <input
                  type="hidden"
                  name="item"
                  value={line.productId ? `${line.productId}:${line.variantId}` : ""}
                />
                <select
                  aria-label="Product"
                  required
                  value={line.productId}
                  onChange={(e) => update(line.key, { productId: e.target.value, variantId: "" })}
                  className={`${FIELD} min-w-0 flex-[2_1_14rem]`}
                >
                  <option value="">Choose a product</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {product && product.variants.length > 0 && (
                  <select
                    aria-label="Size"
                    value={line.variantId}
                    onChange={(e) => update(line.key, { variantId: e.target.value })}
                    className={`${FIELD} min-w-0 flex-[1_1_9rem]`}
                  >
                    <option value="">Size not recorded</option>
                    {product.variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                )}
                {lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setLines((current) => current.filter((l) => l.key !== line.key))}
                    className="min-h-11 px-2 text-xs uppercase tracking-widest text-[var(--text-muted)] transition-colors hover:text-red-400"
                  >
                    Remove
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {lines.length < 10 && (
          <div className="mt-3 flex flex-wrap gap-x-6">
            <button
              type="button"
              onClick={() => {
                setLines((current) => [...current, { key: nextKey, productId: "", variantId: "" }]);
                setNextKey((k) => k + 1);
              }}
              className="min-h-11 text-xs uppercase tracking-widest text-[var(--accent)] hover:underline"
            >
              + Add another product
            </button>
            <button
              type="button"
              onClick={() => {
                setLines((current) => {
                  // An untouched empty product line is replaced, not kept,
                  // so a custom-only order doesn't trip "Choose a product".
                  const kept = current.filter((l) => l.custom || l.productId !== "");
                  return [...kept, { key: nextKey, productId: "", variantId: "", custom: true, customName: "" }];
                });
                setNextKey((k) => k + 1);
              }}
              className="min-h-11 text-xs uppercase tracking-widest text-[var(--accent)] hover:underline"
            >
              + Add a custom item
            </button>
          </div>
        )}
      </fieldset>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={LABEL}>Date they bought it</span>
          <input name="sold_on" type="date" required defaultValue={maxDate} max={maxDate} className={FIELD} />
        </label>
        <label className="block">
          <span className={LABEL}>Amount paid (optional)</span>
          <input name="amount" inputMode="decimal" placeholder="49.00" autoComplete="off" className={FIELD} />
        </label>
      </div>

      <label className="mt-6 block">
        <span className={LABEL}>Note (optional, only you see it)</span>
        <textarea
          name="admin_notes"
          rows={2}
          maxLength={2000}
          placeholder="Sold at the pop-up, paid cash"
          className={FIELD}
        />
      </label>

      {state?.error && (
        <p role="alert" className="mt-4 text-sm text-red-400">
          {state.error}
        </p>
      )}

      <button type="submit" disabled={pending} className="btn-primary mt-6 disabled:opacity-60">
        {pending ? "Saving…" : "Save order"}
      </button>
    </form>
  );
}
