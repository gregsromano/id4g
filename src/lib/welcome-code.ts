/**
 * The line shown under a new welcome code (EmailPopup, FooterSignup).
 *
 * During a site-wide sale codes can't be used (checkout turns them off when
 * the cart has sale items), and the code's 30 days start when the sale ends
 * (see subscribeEmail), so it says that rather than "expires in 30 days".
 */
function day(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    timeZone: "America/Los_Angeles",
    month: "long",
    day: "numeric",
  });
}

export function welcomeCodeNote(expiresAt: string | null, saleEndsAt: string | null): string {
  if (expiresAt && saleEndsAt) {
    return `Use it once the current sale ends on ${day(saleEndsAt)}. One use, good through ${day(expiresAt)}.`;
  }
  if (expiresAt) return `Use this code at checkout. One use, good through ${day(expiresAt)}.`;
  return "Use this code at checkout. One use, expires in 30 days.";
}
