"use client";

import { useState, useTransition } from "react";

import { updateProductMoneyAction } from "@/app/(admin)/admin/products/actions";

/**
 * A dollar amount in the products table that turns into an input on click,
 * so price and shipping can be changed without opening the product. Enter or
 * Save writes it straight away; Escape or Cancel puts it back. Saves only on
 * an explicit action, never on blur, so tabbing away can't change a price.
 */
export default function InlineMoneyCell({
  productId,
  field,
  display,
  initialDollars,
  warning,
  onSaved,
  onEditingChange,
}: {
  productId: string;
  field: "price" | "shipping";
  /** What the cell shows when not editing, e.g. "$49.99" or a range. */
  display: string;
  /** Prefilled into the input, as plain dollars ("49.99"). */
  initialDollars: string;
  /** Shown under the input while editing, e.g. that sizes will be flattened. */
  warning?: string;
  onSaved: (cents: number) => void;
  /** Lets the row turn dragging off while its input is open. */
  onEditingChange?: (editing: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(initialDollars);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function open() {
    setValue(initialDollars);
    setError(null);
    setEditing(true);
    onEditingChange?.(true);
  }

  function close() {
    setEditing(false);
    setError(null);
    onEditingChange?.(false);
  }

  function save() {
    if (value.trim() === initialDollars) {
      close();
      return;
    }
    startTransition(async () => {
      const result = await updateProductMoneyAction(productId, field, value);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      onSaved(result.cents);
      close();
    });
  }

  const label = field === "price" ? "price" : "shipping";

  if (!editing) {
    return (
      <button
        type="button"
        onClick={open}
        title={`Change ${label}`}
        className="whitespace-nowrap border-b border-dashed border-[var(--text-muted)] text-left transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
      >
        {display}
      </button>
    );
  }

  return (
    <div className="min-w-32">
      <div className="flex items-center gap-1">
        <span className="text-[var(--text-muted)]">$</span>
        <input
          autoFocus
          inputMode="decimal"
          aria-label={`New ${label}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") close();
          }}
          disabled={isPending}
          className="w-20 border border-[var(--border)] bg-transparent px-2 py-1 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
        />
      </div>
      {warning && !error && (
        <span className="mt-1 block text-xs text-[var(--text-muted)]">{warning}</span>
      )}
      {error && <span className="mt-1 block text-xs text-red-400">{error}</span>}
      <div className="mt-1 flex gap-3 text-xs uppercase tracking-widest">
        <button
          type="button"
          onClick={save}
          disabled={isPending}
          className="text-[var(--accent)] disabled:opacity-40"
        >
          {isPending ? "Saving..." : "Save"}
        </button>
        <button
          type="button"
          onClick={close}
          disabled={isPending}
          className="text-[var(--text-muted)] disabled:opacity-40"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
