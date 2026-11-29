import { NextRequest, NextResponse } from "next/server";

import { notifyLaunchedDrops } from "@/lib/waitlist";

/**
 * Daily safety net (vercel.json) for "it's live" emails. They normally go
 * out within moments of launch — the product page and homepage trigger
 * notifyLaunchedDrops after each visit — but if nobody visits, this catches
 * it. Vercel's Hobby plan only allows daily crons, hence both.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const sent = await notifyLaunchedDrops();
  return NextResponse.json({ ok: true, sent });
}
