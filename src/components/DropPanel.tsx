"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { CountdownLarge, useRemaining } from "@/components/Countdown";
import NotifyForm from "@/components/NotifyForm";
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
  const remaining = useRemaining(launchAt);
  useEffect(() => {
    if (remaining === 0) router.refresh();
  }, [remaining, router]);

  return (
    <div>
      <span className="section-label mb-3">Coming Soon</span>
      <h1 className="mb-3 !text-2xl sm:!text-3xl">{name}</h1>
      <div className="mb-8 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="text-2xl font-bold text-[var(--text-primary)]">{formatPrice(priceCents)}</span>
        {editionSize !== null && (
          <span className="text-xs uppercase tracking-widest text-[var(--text-muted)]">
            Limited edition of {editionSize}
          </span>
        )}
      </div>

      {/* Big numerals between two rules: the same quiet black-and-cream
          language as the banner and collection tiles. */}
      <div className="border-y border-[var(--border)] py-6">
        <p className="mb-5 text-[11px] uppercase tracking-[0.25em] text-[var(--text-muted)]">
          Drops {formatDropMoment(launchAt)}
        </p>
        <CountdownLarge launchAt={launchAt} label={`Time until ${name} drops`} />
      </div>

      <div className="mt-8">
        <NotifyForm productId={productId} />
      </div>
    </div>
  );
}
