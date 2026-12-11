import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { getAdminUserByIdWithHash, type AdminUser } from "./admin-users";

/**
 * "Forgot password" links for admin accounts.
 *
 * A link is `<userId>.<expiry>.<signature>`, where the signature is an HMAC
 * (keyed with ADMIN_SESSION_SECRET) over the user id, the expiry AND the
 * account's current password hash. Nothing is stored, so there is no table
 * and no migration, and three properties fall out of what is signed:
 *
 *  - It can't be forged or edited to point at another account.
 *  - It stops working after 30 minutes.
 *  - It works ONCE: using it changes the password hash, which changes the
 *    signature every outstanding link would need. Changing the password from
 *    the profile page kills outstanding links the same way.
 */

const RESET_LINK_MINUTES = 30;
const MIN_SECRET_LENGTH = 32;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const RESET_LINK_LIFETIME_LABEL = `${RESET_LINK_MINUTES} minutes`;

function secret(): string {
  const value = process.env.ADMIN_SESSION_SECRET ?? "";
  if (value.length < MIN_SECRET_LENGTH) {
    throw new Error("ADMIN_SESSION_SECRET is unset or too short; password reset is disabled.");
  }
  return value;
}

function sign(userId: string, exp: number, passwordHash: string): string {
  return createHmac("sha256", secret())
    .update(`pwreset:${userId}:${exp}:${passwordHash}`)
    .digest("base64url");
}

export function createResetToken(user: { id: string; passwordHash: string }): string {
  const exp = Date.now() + RESET_LINK_MINUTES * 60 * 1000;
  return `${user.id}.${exp.toString(36)}.${sign(user.id, exp, user.passwordHash)}`;
}

/**
 * The account a reset link belongs to, or null if the link is malformed,
 * altered, expired, already used, or for an account that no longer exists.
 * Callers show one message for all of those.
 */
export async function resolveResetToken(token: string): Promise<AdminUser | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, expRaw, signature] = parts;
  if (!UUID_RE.test(userId) || !/^[0-9a-z]{1,12}$/.test(expRaw) || !signature) return null;

  const exp = parseInt(expRaw, 36);
  if (!Number.isFinite(exp) || exp <= Date.now()) return null;

  let user: (AdminUser & { passwordHash: string }) | null;
  try {
    user = await getAdminUserByIdWithHash(userId);
  } catch (error) {
    console.error("[admin-reset] lookup failed", (error as Error).message);
    return null;
  }
  if (!user) return null;

  let expected: string;
  try {
    expected = sign(user.id, exp, user.passwordHash);
  } catch (error) {
    console.error("[admin-reset]", (error as Error).message);
    return null;
  }
  // Hash both sides first: timingSafeEqual throws on a length mismatch.
  const a = createHash("sha256").update(signature).digest();
  const b = createHash("sha256").update(expected).digest();
  if (!timingSafeEqual(a, b)) return null;

  return { id: user.id, email: user.email, avatarUrl: user.avatarUrl, createdAt: user.createdAt };
}
