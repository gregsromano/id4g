import { after, NextRequest, NextResponse } from "next/server";

import { createResetToken, RESET_LINK_LIFETIME_LABEL } from "@/lib/admin-reset";
import { getAdminUserByEmailWithHash } from "@/lib/admin-users";
import { sendAdminPasswordReset } from "@/lib/order-email";
import { checkRateLimit, clientKey, failureDelay } from "@/lib/rate-limit";
import { absoluteUrl } from "@/lib/seo";

const MAX_EMAIL_LENGTH = 320;

/**
 * "Forgot password": emails a reset link to an admin account's own address.
 *
 * The response is the same whether or not the email belongs to an account,
 * and the email is sent AFTER the response (`after`), so neither the wording
 * nor the timing tells a stranger which addresses are admins.
 */
export async function POST(req: NextRequest) {
  const startedAt = Date.now();

  // Its own bucket, so asking for a link doesn't use up sign-in attempts.
  const limit = checkRateLimit(`forgot:${clientKey(req.headers)}`);
  if (!limit.allowed) {
    await failureDelay(startedAt);
    return NextResponse.json(
      { error: "Too many requests. Try again in a few minutes." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const body = await req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().slice(0, MAX_EMAIL_LENGTH) : "";

  if (email) {
    try {
      const user = await getAdminUserByEmailWithHash(email);
      if (user) {
        const resetUrl = absoluteUrl(`/admin/reset/${createResetToken(user)}`);
        if (process.env.NODE_ENV !== "production") {
          // Local dev has no mail service: print the link so the flow can be tried.
          console.log(`[admin-forgot] dev reset link: ${resetUrl}`);
        }
        after(async () => {
          const sent = await sendAdminPasswordReset({
            email: user.email,
            resetUrl,
            validFor: RESET_LINK_LIFETIME_LABEL,
          });
          if (!sent) console.error("[admin-forgot] reset email did not send");
        });
      }
    } catch (error) {
      console.error("[admin-forgot] failed", (error as Error).message);
    }
  }

  await failureDelay(startedAt, 400);
  return NextResponse.json({ ok: true });
}
