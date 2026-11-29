"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

import { reorderProductsAction } from "@/app/(admin)/admin/products/actions";
import { formatPrice, livePercentOff, saleStatus, type SitewideSale } from "@/lib/product";
import { isVideoUrl } from "@/lib/media";
import InlineMoneyCell from "./InlineMoneyCell";
import MoveButtons from "./MoveButtons";
import type { AdminProductSummary, ProductFilter } from "@/lib/products";

/**
 * The cover item can be a video, which next/image throws on. Shared by the
 * desktop row and the mobile card so the two thumbnails cannot drift.
 * Never plays: metadata only, so listing every product does not fetch a
 * clip per row.
 */
function CoverThumb({ url, alt }: { url: string; alt: string }) {
  if (isVideoUrl(url)) {
    return (
      <video
        src={url}
        muted
        playsInline
        preload="metadata"
        aria-label={alt || "Product video"}
        className="h-full w-full object-cover"
      />
    );
  }
  return <Image src={url} alt={alt} fill className="object-cover" />;
}

/** "49.99" for an input's starting value — no "$", no thousands separator. */
function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}

/**
 * The clickable Price and Shipping amounts, shared by the desktop row and the
 * mobile card. Saving updates the row in place: the table keeps its own copy
 * of the products for drag order, so a server refresh alone wouldn't show it.
 */
function MoneyCell({
  product,
  field,
  onChange,
  onEditingChange,
}: {
  product: AdminProductSummary;
  field: "price" | "shipping";
  onChange: (patch: Partial<AdminProductSummary>) => void;
  onEditingChange?: (editing: boolean) => void;
}) {
  if (field === "shipping") {
    return (
      <InlineMoneyCell
        productId={product.id}
        field="shipping"
        display={product.shippingCents === 0 ? "Free" : formatPrice(product.shippingCents)}
        initialDollars={centsToDollars(product.shippingCents)}
        onSaved={(cents) => onChange({ shippingCents: cents })}
        onEditingChange={onEditingChange}
      />
    );
  }

  const isRange = product.minPriceCents !== product.maxPriceCents;
  return (
    <InlineMoneyCell
      productId={product.id}
      field="price"
      display={
        isRange
          ? `${formatPrice(product.minPriceCents)} – ${formatPrice(product.maxPriceCents)}`
          : formatPrice(product.minPriceCents)
      }
      initialDollars={centsToDollars(product.minPriceCents)}
      warning={isRange ? "Sizes have different prices. This sets them all to one." : undefined}
      onSaved={(cents) => onChange({ priceCents: cents, minPriceCents: cents, maxPriceCents: cents })}
      onEditingChange={onEditingChange}
    />
  );
}

/**
 * Drag-and-drop reordering (native HTML5 DnD — desktop only, phones do not
 * fire these events, which is why each row also carries MoveButtons below
 * `sm`) replacing the old up/down buttons. Dragging only reorders local
 * state — nothing is persisted until "Save order" is clicked, same pattern
 * as the product edit page (edit, then an explicit Save), rather than firing
 * a server action on every drop with no visible confirmation it worked.
 */
export default function ProductsTable({
  products: initialProducts,
  filter,
  category,
  orderInUse = true,
  now,
  sitewideSale,
}: {
  products: AdminProductSummary[];
  filter: ProductFilter;
  /** Scopes drag-and-drop saves to this category, e.g. the "One of One" tab. */
  category?: string;
  /**
   * Whether the storefront is actually using this order. False while the
   * shuffle is on, when the order is still editable and still saved — it
   * just is not what shoppers see until the shuffle is turned back off.
   */
  orderInUse?: boolean;
  /**
   * The server's clock when the page rendered, for the Sale column. Passed in
   * rather than read here so the server render and the browser's hydration
   * agree on whether a sale is live.
   */
  now: number;
  /** Shown in the Sale column for products the site-wide sale is discounting. */
  sitewideSale?: SitewideSale;
}) {
  const sitewidePercent = livePercentOff(sitewideSale, now);
  const [products, setProducts] = useState(initialProducts);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  // A row with an open price/shipping input can't be dragged, or selecting
  // the text in the input would pick the whole row up instead.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [justSaved, setJustSaved] = useState(false);
  const wasPending = useRef(false);

  const dirty = products.some((p, i) => p.id !== initialProducts[i]?.id);

  // "Saved" stays put once a save completes — no auto-revert timer — until
  // the next drag creates a fresh unsaved change.
  useEffect(() => {
    if (wasPending.current && !isPending) {
      setJustSaved(true);
    }
    wasPending.current = isPending;
  }, [isPending]);

  function move(from: number, to: number) {
    if (to < 0 || to >= products.length) return;
    setProducts((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setJustSaved(false);
  }

  function patchProduct(id: string, patch: Partial<AdminProductSummary>) {
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function handleDrop(targetIndex: number) {
    setOverIndex(null);
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      return;
    }

    setProducts((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
    setDragIndex(null);
    setJustSaved(false);
  }

  function handleSave() {
    startTransition(async () => {
      await reorderProductsAction(
        products.map((p) => p.id),
        filter,
        category,
      );
    });
  }

  return (
    <div>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <p className="text-xs text-[var(--text-muted)]">
          {products.length > 1 ? (
            orderInUse ? (
              <>
                <span className="hidden sm:inline">Drag a row to reorder, then save.</span>
                <span className="sm:hidden">Use the arrows to reorder, then save.</span>
              </>
            ) : (
              /* Saving still works and is still stored — say so, rather than
                 disabling the controls. Silently accepting a reorder that the
                 storefront ignores is what made this look broken. */
              <span className="text-[var(--accent)]">
                Shuffle is on, so the shop is not using this order. You can still
                change and save it — turn the shuffle off to use it.
              </span>
            )
          ) : null}
        </p>
        <div className="flex items-center gap-3">
          {(dirty || justSaved) && (
            <button
              type="button"
              onClick={handleSave}
              disabled={isPending}
              className="btn-outline !py-2 !px-6 disabled:opacity-40"
            >
              {isPending ? "Saving..." : justSaved ? "Saved" : "Save"}
            </button>
          )}
          <Link href="/admin/products/new" className="btn-primary !py-2 !px-6">
            New product
          </Link>
        </div>
      </div>

      {products.length === 0 ? (
        <p className="py-16 text-center text-sm text-[var(--text-muted)]">
          No products in this view.
        </p>
      ) : (
      <div className="mt-4 hidden overflow-x-auto sm:block">
        <table className="w-full min-w-2xl border-collapse text-left">
          <thead>
            <tr className="bg-[var(--bg-section-alt)]">
              <Th>Order</Th>
              <Th>Thumbnail</Th>
              <Th>Name</Th>
              <Th>Category</Th>
              <Th>Status</Th>
              <Th>Price</Th>
              <Th>Shipping</Th>
              <Th>Sale</Th>
              <Th>Variants</Th>
            </tr>
          </thead>
          <tbody>
            {products.map((product, index) => {
              const cover = [...product.images].sort((a, b) => a.position - b.position)[0];
              return (
                <tr
                  key={product.id}
                  draggable={editingId !== product.id}
                  onDragStart={() => setDragIndex(index)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOverIndex(index);
                  }}
                  onDragLeave={() => setOverIndex((i) => (i === index ? null : i))}
                  onDrop={() => handleDrop(index)}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                  className={`cursor-move border-b border-[var(--border)] transition-colors hover:bg-[var(--bg-section-alt)] ${
                    overIndex === index && dragIndex !== null && dragIndex !== index
                      ? "bg-[var(--bg-section-alt)] outline outline-1 outline-[var(--accent)]"
                      : ""
                  }`}
                >
                  <Td>
                    <span
                      aria-label="Drag to reorder"
                      className="inline-block select-none text-sm text-[var(--text-muted)]"
                    >
                      &#8942;&#8942;
                    </span>
                  </Td>
                  <Td>
                    <div className="relative h-12 w-12 overflow-hidden border border-[var(--border)] bg-[var(--bg-section-alt)]">
                      {cover ? (
                        <CoverThumb url={cover.url} alt={cover.alt} />
                      ) : null}
                    </div>
                  </Td>
                  <Td>
                    <Link
                      href={`/admin/products/${product.id}`}
                      className="text-[var(--text-primary)] transition-colors hover:text-[var(--accent)]"
                    >
                      {product.name}
                    </Link>
                    <span className="block text-xs text-[var(--text-muted)]">
                      /{product.slug}
                    </span>
                  </Td>
                  <Td>
                    <span className="text-xs text-[var(--text-muted)]">
                      {product.category ?? "—"}
                    </span>
                  </Td>
                  <Td>
                    <span className="text-xs uppercase tracking-widest text-[var(--text-muted)]">
                      {product.status}
                      {product.sold ? " · Sold" : ""}
                    </span>
                  </Td>
                  <Td>
                    <MoneyCell
                      product={product}
                      field="price"
                      onChange={(patch) => patchProduct(product.id, patch)}
                      onEditingChange={(on) => setEditingId(on ? product.id : null)}
                    />
                  </Td>
                  <Td>
                    <MoneyCell
                      product={product}
                      field="shipping"
                      onChange={(patch) => patchProduct(product.id, patch)}
                      onEditingChange={(on) => setEditingId(on ? product.id : null)}
                    />
                  </Td>
                  <Td>
                    <SaleCell product={product} now={now} sitewidePercent={sitewidePercent} />
                  </Td>
                  <Td>{product.variantCount}</Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}

      {/* Phones: the table's seven columns ran off the screen edge with
          price, status and actions unreachable, so each product becomes a
          stacked card instead. Same data, same order, same Save button. */}
      {products.length > 0 && (
        <ul className="mt-4 sm:hidden">
          {products.map((product, index) => {
            const cover = [...product.images].sort((a, b) => a.position - b.position)[0];
            return (
              <li key={product.id} className="border-b border-[var(--border)] py-4">
                <div className="flex gap-4">
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden border border-[var(--border)] bg-[var(--bg-section-alt)]">
                    {cover ? (
                      <CoverThumb url={cover.url} alt={cover.alt} />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/admin/products/${product.id}`}
                      className="block text-sm text-[var(--text-primary)]"
                    >
                      {product.name}
                    </Link>
                    <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
                      /{product.slug}
                    </span>
                    <div className="mt-2 flex flex-wrap items-start gap-x-6 gap-y-2 text-sm text-[var(--text-body)]">
                      <MoneyCell
                        product={product}
                        field="price"
                        onChange={(patch) => patchProduct(product.id, patch)}
                      />
                      <span className="flex items-start gap-1">
                        <span className="text-[var(--text-muted)]">Ship</span>
                        <MoneyCell
                          product={product}
                          field="shipping"
                          onChange={(patch) => patchProduct(product.id, patch)}
                        />
                      </span>
                    </div>
                    <p className="mt-1 text-xs uppercase tracking-widest text-[var(--text-muted)]">
                      {product.status} · {product.variantCount} variant
                      {product.variantCount === 1 ? "" : "s"}
                      {product.category ? ` · ${product.category}` : ""}
                      {product.sold ? " · Sold" : ""}
                    </p>
                    <div className="mt-2">
                      <SaleCell
                        product={product}
                        now={now}
                        sitewidePercent={sitewidePercent}
                        hideNone
                      />
                    </div>
                  </div>
                </div>
                <MoveButtons
                  index={index}
                  total={products.length}
                  onMove={(to) => move(index, to)}
                  className="mt-3"
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * Pacific time with a fixed locale: the table renders on the server (UTC)
 * and again in the browser, and the two must print the same string.
 */
function formatSaleTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Whether a product's sale is on now, scheduled, ended, or absent — with the price and dates. */
function SaleCell({
  product,
  now,
  hideNone = false,
  sitewidePercent = null,
}: {
  product: AdminProductSummary;
  now: number;
  hideNone?: boolean;
  /** The live site-wide percent off, if any. */
  sitewidePercent?: number | null;
}) {
  const status = saleStatus(product, now);
  // A live site-wide sale covers every product (a sold one-of-one through its
  // custom version); say so when the product has no live sale of its own.
  const sitewideNote =
    sitewidePercent !== null ? (
      <span className="mt-1 block whitespace-nowrap text-xs text-[var(--accent)]">
        Site-wide {sitewidePercent}% off
      </span>
    ) : null;
  if (status === "none" || product.salePriceCents === null) {
    if (sitewideNote) return sitewideNote;
    return hideNone ? null : <span className="text-xs text-[var(--text-muted)]">—</span>;
  }

  const price =
    formatPrice(product.salePriceCents) +
    (product.saleShippingCents === null
      ? ""
      : product.saleShippingCents === 0
        ? " + free ship"
        : ` + ${formatPrice(product.saleShippingCents)} ship`);
  const detail =
    status === "off"
      ? `${price} · switched off`
      : status === "live"
      ? product.saleEndsAt
        ? `${price} · ends ${formatSaleTime(product.saleEndsAt)}`
        : `${price} · no end date`
      : status === "scheduled" && product.saleStartsAt
        ? `${price} · starts ${formatSaleTime(product.saleStartsAt)}`
        : product.saleEndsAt
          ? `${price} · ended ${formatSaleTime(product.saleEndsAt)}`
          : price;

  return (
    <div>
      <span
        className={`inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest ${
          status === "live"
            ? "bg-[var(--accent)] text-[var(--on-accent)]"
            : "border border-[var(--border)] text-[var(--text-muted)]"
        }`}
      >
        {status === "live"
          ? "On sale"
          : status === "scheduled"
            ? "Scheduled"
            : status === "off"
              ? "Off"
              : "Ended"}
      </span>
      <span className="mt-1 block whitespace-nowrap text-xs text-[var(--text-muted)]">{detail}</span>
      {sitewideNote}
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th className="border-b border-[var(--border)] px-4 py-3 text-xs font-bold uppercase tracking-widest text-[var(--text-muted)]">
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-4 py-4 text-sm text-[var(--text-body)]">{children}</td>;
}
