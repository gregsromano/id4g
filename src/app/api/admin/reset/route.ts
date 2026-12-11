import { NextRequest, NextResponse } from "next/server";

import { resolveResetToken } from "@/lib/admin-reset";
import { isValidNewPassword, updateAdminPassword } from "@/lib/admin-users";
import { checkRateLimit, clientKey, failureDelay } from "@/lib/rate-limit";

const MAX_PASSWORD_LENGTH = 200;

/**
 * Sets a new password from a "forgot password" link. The link is checked
 * again here, not just on the page that showed the form: this route is
 * reachable by direct POST. It does not sign the person in; they sign in
 * with the new password, which proves it was typed as intended.
 */
export async function POST(req: NextRequest) {
  const startedAt = Date.now();

  const limit = checkRateLimit(`reset:${clientKey(req.headers)}`);
  if (!limit.allowed) {
    await failureDelay(startedAt);
    return NextResponse.json(
      { error: "Too many attempts. Try again in a few minutes." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const body = await req.json().catch(() => null);
  const token = typeof body?.token === "string" ? body.token : "";
  const password = typeof body?.password === "string" ? body.password : "";

  if (!isValidNewPassword(password) || password.length > MAX_PASSWORD_LENGTH) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }

  const user = await resolveResetToken(token);
  if (!user) {
    await failureDelay(startedAt);
    return NextResponse.json(
      { error: "This link has expired or was already used. Ask for a new one." },
      { status: 400 },
    );
  }

  try {
    await updateAdminPassword(user.id, password);
  } catch (error) {
    console.error("[admin-reset] update failed", (error as Error).message);
    return NextResponse.json({ error: "Couldn't save the new password. Try again." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
