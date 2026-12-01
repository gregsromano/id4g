/**
 * The line shown under a new welcome code (EmailPopup, FooterSignup).
 *
 * Welcome codes are one use and never expire. During a site-wide sale they
 * can't be used (checkout turns codes off when the cart has sale items), so
 * the note says to use it once the sale ends.
 */
export const WELCOME_CODE_TERMS = "Cannot be combined with other offers or promotions.";

function day(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    timeZone: "America/Los_Angeles",
    month: "long",
    day: "numeric",
  });
}

export function welcomeCodeNote(saleEndsAt: string | null, emailed = false): string {
  const sent = emailed ? " We've also emailed it to you." : "";
  if (saleEndsAt) {
    return `Use it once the current sale ends on ${day(saleEndsAt)}. One use. ${WELCOME_CODE_TERMS}${sent}`;
  }
  return `Use this code at checkout. One use. ${WELCOME_CODE_TERMS}${sent}`;
}
