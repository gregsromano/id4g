/**
 * What this browser remembers about the homepage email popup.
 *
 * Signing up and dismissing are treated very differently:
 *
 * - SIGNING UP (in the popup OR the footer form) hides it for good, in
 *   localStorage. They have their code; showing the offer again is noise.
 * - DISMISSING only quiets it for the rest of this visit, in sessionStorage.
 *   Moving around the site and coming back to the homepage will not bring it
 *   back, but a later visit will — someone who was just busy gets another look.
 *
 * Every read and write is wrapped: storage can be blocked or throw (private
 * modes, strict settings). The worst case is seeing the popup again, never a
 * page that fails to render. This is per-browser — a subscriber on a new
 * device sees it once more; their code is already in their inbox, and the
 * server turns away a second signup with the same email.
 */

const SIGNED_UP_KEY = "id4g_email_popup_signed_up";
const DISMISSED_THIS_VISIT_KEY = "id4g_email_popup_dismissed";
/** The old week-long dismissal flag. Ignored now and cleaned up on sight. */
const LEGACY_DISMISSED_KEY = "id4g_email_popup_dismissed_at";

export function shouldHideEmailPopup(): boolean {
  try {
    window.localStorage.removeItem(LEGACY_DISMISSED_KEY);
  } catch {
    // ignore
  }
  try {
    if (window.localStorage.getItem(SIGNED_UP_KEY) === "1") return true;
  } catch {
    // ignore
  }
  try {
    if (window.sessionStorage.getItem(DISMISSED_THIS_VISIT_KEY) === "1") return true;
  } catch {
    // ignore
  }
  return false;
}

export function rememberEmailSignup(): void {
  try {
    window.localStorage.setItem(SIGNED_UP_KEY, "1");
  } catch {
    // Blocked storage: seeing the popup again next visit is acceptable.
  }
}

export function rememberEmailPopupDismissed(): void {
  try {
    window.sessionStorage.setItem(DISMISSED_THIS_VISIT_KEY, "1");
  } catch {
    // Same as above.
  }
}
