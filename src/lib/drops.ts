/**
 * Drops: a product with a launch date in the future is "coming soon". It
 * shows on the storefront with a countdown and a "Notify me" signup, can't be
 * added to a cart or bought (isPurchasable in line-pricing re-checks at
 * checkout), and stays out of the Google / Meta feed until it launches. At
 * launch_at it goes on sale by itself — nothing has to be switched on.
 *
 * Pure and client-safe: the countdown and the cards use these too.
 */

/** Whether a product with this launch date is still waiting to drop at `now`. */
export function isUpcoming(
  product: { launchAt?: string | null },
  now: number = Date.now(),
): boolean {
  if (!product.launchAt) return false;
  const launch = Date.parse(product.launchAt);
  return Number.isFinite(launch) && launch > now;
}

/** "Dec 12" — the short drop date for cards, in the store's time zone. */
export function formatDropDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
  });
}

/** "Friday, December 12 at 6:00 PM PT" — the full drop moment for the product page. */
export function formatDropMoment(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString("en-US", {
    timeZone: "America/Los_Angeles",
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const time = date.toLocaleTimeString("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "numeric",
    minute: "2-digit",
  });
  return `${day} at ${time} PT`;
}
