import "server-only";

import { sendDropLive } from "./order-email";
import { absoluteUrl } from "./seo";
import { assertServiceRoleConfigured, getSupabaseAdmin } from "./supabase";
import { normalizeEmail, isValidEmail } from "./subscribers";

/**
 * "Notify me" signups for upcoming drops (product_waitlist), and the "it's
 * live" email once a drop launches.
 *
 * RLS is forced with no policies, so only the service role reads or writes —
 * it is a list of customer emails.
 */

export type JoinResult = { ok: true } | { ok: false; message: string };

export async function joinWaitlist(productId: string, rawEmail: string): Promise<JoinResult> {
  assertServiceRoleConfigured();
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) return { ok: false, message: "Enter a valid email address." };

  // Signing up twice is fine and says the same thing: you're on the list.
  const { error } = await getSupabaseAdmin()
    .from("product_waitlist")
    .upsert({ product_id: productId, email }, { onConflict: "product_id,email", ignoreDuplicates: true });
  if (error) {
    console.error("[waitlist] join failed", { message: error.message });
    return { ok: false, message: "Something went wrong. Please try again." };
  }
  return { ok: true };
}

/** How many people are waiting on a product (for the admin editor). */
export async function waitlistCount(productId: string): Promise<number> {
  assertServiceRoleConfigured();
  const { count, error } = await getSupabaseAdmin()
    .from("product_waitlist")
    .select("id", { count: "exact", head: true })
    .eq("product_id", productId);
  if (error) return 0;
  return count ?? 0;
}

/**
 * Emails everyone waiting on a drop that has now launched. Safe to call often
 * and from several places at once (the product page, the homepage, the daily
 * cron): each row is claimed by stamping notified_at *before* sending, so two
 * callers can never both email the same person. A send that fails is
 * un-stamped so a later call retries it.
 */
export async function notifyLaunchedDrops(now: Date = new Date()): Promise<number> {
  assertServiceRoleConfigured();
  const db = getSupabaseAdmin();

  const { data: launched, error } = await db
    .from("products")
    .select("id, name, slug")
    .eq("status", "active")
    .not("launch_at", "is", null)
    .lte("launch_at", now.toISOString());
  if (error || !launched || launched.length === 0) return 0;

  let sent = 0;
  for (const product of launched as { id: string; name: string; slug: string }[]) {
    const { data: claimed, error: claimError } = await db
      .from("product_waitlist")
      .update({ notified_at: now.toISOString() })
      .eq("product_id", product.id)
      .is("notified_at", null)
      .select("id, email");
    if (claimError || !claimed) continue;

    for (const row of claimed as { id: string; email: string }[]) {
      const ok = await sendDropLive({
        key: row.id,
        email: row.email,
        productName: product.name,
        productUrl: absoluteUrl(`/products/${product.slug}`),
      });
      if (ok) sent += 1;
      else await db.from("product_waitlist").update({ notified_at: null }).eq("id", row.id);
    }
  }
  return sent;
}
