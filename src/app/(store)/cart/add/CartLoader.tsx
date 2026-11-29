"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { useCart } from "@/lib/cart-context";
import type { CartItem } from "@/lib/product";

export type LoaderLine = CartItem;

/**
 * Puts the lines from a Facebook / Instagram shop checkout into the cart,
 * then moves to the homepage with the cart drawer open (adding an item opens
 * it, and the drawer lives in the store layout, so it stays open across the
 * client-side navigation).
 */
export default function CartLoader({ lines }: { lines: LoaderLine[] }) {
  const { addItem, ready } = useCart();
  const router = useRouter();
  // Effects run twice in development; the cart must only get each line once.
  const done = useRef(false);

  useEffect(() => {
    // Wait for the saved cart to load, or it would replace these lines.
    if (!ready || done.current) return;
    done.current = true;
    for (const { quantity, ...item } of lines) addItem(item, quantity);
    router.replace("/");
  }, [ready, lines, addItem, router]);

  return (
    <main className="flex flex-1 items-center justify-center bg-[var(--bg-primary)] px-6 py-24">
      <p className="text-sm uppercase tracking-widest text-[var(--text-muted)]">
        Adding to your cart&hellip;
      </p>
    </main>
  );
}
