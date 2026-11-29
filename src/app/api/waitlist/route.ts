import { NextRequest, NextResponse } from "next/server";

import { isUpcoming } from "@/lib/drops";
import { isUuid } from "@/lib/line-pricing";
import { getProductWithVariants } from "@/lib/products";
import { clientKey } from "@/lib/rate-limit";
import { joinWaitlist } from "@/lib/waitlist";

/**
 * "Notify me" on an upcoming drop. Public, so rate limited per IP like
 * /api/subscribe (same per-instance caveat), and only accepted for a product
 * that is active and genuinely still coming soon.
 */
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 10;
const buckets = new Map<string, { count: number; resetAt: number }>();

function allow(key: string): boolean {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  const bucket = buckets.get(key);
  if (!bucket) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= MAX_PER_WINDOW;
}

export async function POST(req: NextRequest) {
  if (!allow(clientKey(req.headers))) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const productId = body?.productId;
  const email = typeof body?.email === "string" ? body.email : "";
  if (!isUuid(productId)) return NextResponse.json({ error: "Unknown product." }, { status: 400 });

  const product = await getProductWithVariants(productId);
  if (!product || product.status !== "active" || !isUpcoming(product)) {
    return NextResponse.json({ error: "This piece isn't taking signups." }, { status: 400 });
  }

  const result = await joinWaitlist(productId, email);
  if (!result.ok) return NextResponse.json({ error: result.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
