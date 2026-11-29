import { NextRequest, NextResponse } from "next/server";

import { sendReviewRequest } from "@/lib/order-email";
import { markReviewRequested, ordersDueForReviewRequest, reviewToken } from "@/lib/reviews";
import { absoluteUrl } from "@/lib/seo";

/**
 * Daily (vercel.json): emails each customer whose order shipped about 10 days
 * ago a link to review what they bought. An order is marked only after its
 * email actually sends, so a mail outage just means it goes out tomorrow.
 */
export async function GET(req: NextRequest) {
  // Same guard as /api/keepalive: Vercel signs cron calls with CRON_SECRET.
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const orders = await ordersDueForReviewRequest();
  let sent = 0;
  for (const order of orders) {
    const productNames = [...new Set(order.items.map((item) => item.name))];
    if (productNames.length === 0) {
      // Nothing to review (legacy row without items): don't keep retrying it.
      await markReviewRequested(order.id);
      continue;
    }
    const ok = await sendReviewRequest({
      orderId: order.id,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      productNames,
      reviewUrl: absoluteUrl(`/review/${reviewToken(order.id)}`),
    });
    if (ok) {
      await markReviewRequested(order.id);
      sent += 1;
    }
  }

  return NextResponse.json({ ok: true, due: orders.length, sent });
}
