import { NextRequest, NextResponse } from "next/server";

import {
  FEED_DEFAULT_DAYS,
  isOrderBoardFeedConfigured,
  isOrderBoardKey,
  listOrdersForOrderBoard,
} from "@/lib/orderboard-feed";

/**
 * Read-only feed of paid website orders for Order Board (Greg's Mac app).
 *
 * This hands out customer names and postal addresses, so it answers only to
 * the ORDERBOARD_API_KEY bearer token and is switched off entirely when that
 * variable is not set. It can read orders; it cannot change anything.
 */

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  if (!isOrderBoardFeedConfigured()) {
    return NextResponse.json({ error: "Not configured" }, { status: 503, headers: NO_STORE });
  }
  if (!isOrderBoardKey(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  const days = Number(req.nextUrl.searchParams.get("days")) || FEED_DEFAULT_DAYS;
  try {
    const orders = await listOrdersForOrderBoard(days);
    return NextResponse.json({ ok: true, orders }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Could not read orders" }, { status: 500, headers: NO_STORE });
  }
}
