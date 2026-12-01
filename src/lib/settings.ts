import "server-only";

import {
  DEFAULT_BANNER_STYLE,
  DEFAULT_SALE_BADGE,
  type SaleBadgeColors,
  isBannerFont,
  isBannerSize,
  normalizeHex,
  type BannerStyle,
} from "./banner-style";
import type { SitewideSale } from "./product";
import { windowStatus } from "./schedule";
import { assertServiceRoleConfigured, getSupabaseAdmin } from "./supabase";

/**
 * Site-wide storefront settings.
 *
 * Backed by a single row in `site_settings` with a fixed id (see the
 * migration for why single-row-with-a-check-constraint rather than a
 * key/value table). RLS is enabled and FORCED with no policies, so reads and
 * writes go through the service-role client — `server-only` turns an
 * accidental client import into a build error, matching products.ts and
 * admin-orders.ts.
 */

/** The one and only settings row. */
const SETTINGS_ID = "00000000-0000-0000-0000-000000000001";

export type SiteSettings = {
  /** Shuffle the storefront product grid on every request. */
  randomizeProducts: boolean;
  /**
   * Shuffle the homepage lookbook gallery.
   *
   * Separate from `randomizeProducts` because they are unrelated surfaces:
   * one can shuffle while the other keeps its manual order.
   *
   * Unlike the product grid, the shuffle is applied in the BROWSER, once per
   * visit — the lookbook is paginated, so re-rolling per request would make
   * Next/Prev show repeats and skips. See LifestyleGallery.
   */
  randomizeLifestyle: boolean;
  /**
   * Show the homepage email-capture popup, which hands out a one-time 15%
   * code in exchange for an address.
   *
   * Off by default: a popup is the most intrusive thing on the site, so it
   * stays dark until deliberately switched on.
   */
  emailPopupEnabled: boolean;
  /**
   * Product held in first place while the shuffle is on; the rest are
   * shuffled below it. Null means the shuffle covers everything.
   *
   * Only meaningful when `randomizeProducts` is true — with the shuffle off,
   * the manual `position` order already decides what comes first.
   */
  pinnedProductId: string | null;
  /** NAV_LINKS ids switched off in /admin/menu; empty shows the full menu. */
  hiddenNavItems: string[];
  /** Announcement shown under the storefront menu; see `liveBannerText`. */
  banner: AnnouncementBanner;
  /** Colors of the SALE tag on product cards and pages. */
  saleBadge: SaleBadgeColors;
  /** Store-wide percent-off sale; see livePercentOff in lib/product.ts. */
  sitewideSale: SitewideSale;
  /**
   * Where the next drop's countdown shows (lib/drops.ts), each switchable on
   * the admin Products page. The drop's own product page always has one.
   */
  dropCountdown: DropCountdownSettings;
};

export type DropCountdownSettings = {
  /** Homepage "Next Drop" section. */
  home: boolean;
  /** The strip under the menu, on every page, in place of the banner. */
  banner: boolean;
  /** Live countdown on the drop's shop card. */
  card: boolean;
};

export type DropCountdownSpot = keyof DropCountdownSettings;

const DROP_COUNTDOWN_COLUMNS: Record<DropCountdownSpot, string> = {
  home: "drop_countdown_home",
  banner: "drop_countdown_banner",
  card: "drop_countdown_card",
};

/** Long enough for a sale or shipping note; short enough to stay one or two lines on a phone. */
export const MAX_BANNER_LENGTH = 160;

export type AnnouncementBanner = {
  /** Null means no banner. */
  text: string | null;
  startsAt: string | null;
  endsAt: string | null;
  /** Off hides the banner but keeps its text, schedule and style. */
  enabled: boolean;
  style: BannerStyle;
};

/**
 * The banner to draw at `now`, or null: no text, switched off, or outside
 * its schedule.
 */
export function liveBanner(
  banner: AnnouncementBanner,
  now: number = Date.now(),
): { text: string; style: BannerStyle } | null {
  if (!banner.text || !banner.enabled) return null;
  if (windowStatus(banner.startsAt, banner.endsAt, now) !== "live") return null;
  return { text: banner.text, style: banner.style };
}

/**
 * Falls back to the shipped defaults rather than throwing.
 *
 * This is read on every storefront render, so a settings failure must not be
 * able to take the shop page down: the catalog is the point of the page and
 * the setting only decides what order it is in. Losing the row degrades to
 * the manual order, which is the same thing a fresh install does.
 */
const DEFAULTS: SiteSettings = {
  randomizeProducts: false,
  randomizeLifestyle: false,
  emailPopupEnabled: false,
  pinnedProductId: null,
  hiddenNavItems: [],
  banner: {
    text: null,
    startsAt: null,
    endsAt: null,
    enabled: true,
    style: DEFAULT_BANNER_STYLE,
  },
  saleBadge: DEFAULT_SALE_BADGE,
  sitewideSale: { percentOff: null, enabled: false, startsAt: null, endsAt: null },
  dropCountdown: { home: true, banner: false, card: true },
};

const BASE_SETTINGS_COLUMNS =
  "randomize_products, randomize_lifestyle, email_popup_enabled, pinned_product_id, hidden_nav_items, banner_text, banner_starts_at, banner_ends_at, banner_enabled, banner_bg_color, banner_text_color, banner_bold, banner_font_size, banner_font, sale_badge_bg_color, sale_badge_text_color, sitewide_sale_percent, sitewide_sale_enabled, sitewide_sale_starts_at, sitewide_sale_ends_at";
const DROP_COUNTDOWN_SELECT = "drop_countdown_home, drop_countdown_banner, drop_countdown_card";

export async function getSiteSettings(): Promise<SiteSettings> {
  assertServiceRoleConfigured();

  const read = (columns: string) =>
    getSupabaseAdmin().from("site_settings").select(columns).eq("id", SETTINGS_ID).maybeSingle();

  let { data, error } = await read(`${BASE_SETTINGS_COLUMNS}, ${DROP_COUNTDOWN_SELECT}`);

  // A column the code asks for but the database does not have yet (a
  // migration not run, or edited after it ran) fails the WHOLE select. That
  // used to drop every setting to its default at once — the popup, banner and
  // sale all silently switched off. Retry without the newest columns so one
  // missing column only costs its own feature.
  if (error) {
    console.error("[settings] full settings read failed; retrying without drop countdown columns", {
      message: error.message,
    });
    ({ data, error } = await read(BASE_SETTINGS_COLUMNS));
  }

  if (error || !data) {
    if (error) console.error("[settings] settings read failed; using defaults", { message: error.message });
    return DEFAULTS;
  }

  const row = data as unknown as {
    randomize_products: boolean;
    randomize_lifestyle: boolean;
    email_popup_enabled: boolean;
    pinned_product_id: string | null;
    hidden_nav_items: string[] | null;
    banner_text: string | null;
    banner_starts_at: string | null;
    banner_ends_at: string | null;
    banner_enabled: boolean | null;
    banner_bg_color: string | null;
    banner_text_color: string | null;
    banner_bold: boolean | null;
    banner_font_size: string | null;
    banner_font: string | null;
    sale_badge_bg_color: string | null;
    sale_badge_text_color: string | null;
    sitewide_sale_percent: number | null;
    sitewide_sale_enabled: boolean | null;
    sitewide_sale_starts_at: string | null;
    sitewide_sale_ends_at: string | null;
    drop_countdown_home?: boolean | null;
    drop_countdown_banner?: boolean | null;
    drop_countdown_card?: boolean | null;
  };

  return {
    randomizeProducts: Boolean(row.randomize_products),
    randomizeLifestyle: Boolean(row.randomize_lifestyle),
    emailPopupEnabled: Boolean(row.email_popup_enabled),
    pinnedProductId: row.pinned_product_id ?? null,
    hiddenNavItems: Array.isArray(row.hidden_nav_items) ? row.hidden_nav_items : [],
    banner: {
      text: row.banner_text?.trim() || null,
      startsAt: row.banner_starts_at,
      endsAt: row.banner_ends_at,
      enabled: row.banner_enabled ?? true,
      style: {
        bgColor: normalizeHex(row.banner_bg_color ?? "") ?? DEFAULT_BANNER_STYLE.bgColor,
        textColor: normalizeHex(row.banner_text_color ?? "") ?? DEFAULT_BANNER_STYLE.textColor,
        bold: row.banner_bold ?? DEFAULT_BANNER_STYLE.bold,
        size: isBannerSize(row.banner_font_size) ? row.banner_font_size : DEFAULT_BANNER_STYLE.size,
        font: isBannerFont(row.banner_font) ? row.banner_font : DEFAULT_BANNER_STYLE.font,
      },
    },
    saleBadge: {
      bgColor: normalizeHex(row.sale_badge_bg_color ?? "") ?? DEFAULT_SALE_BADGE.bgColor,
      textColor: normalizeHex(row.sale_badge_text_color ?? "") ?? DEFAULT_SALE_BADGE.textColor,
    },
    sitewideSale: {
      percentOff: row.sitewide_sale_percent ?? null,
      enabled: row.sitewide_sale_enabled ?? false,
      startsAt: row.sitewide_sale_starts_at,
      endsAt: row.sitewide_sale_ends_at,
    },
    dropCountdown: {
      home: row.drop_countdown_home ?? true,
      banner: row.drop_countdown_banner ?? false,
      card: row.drop_countdown_card ?? true,
    },
  };
}

/** Turns one drop-countdown spot on or off. Admin-only: callers gate with requireAdmin(). */
export async function setDropCountdown(spot: DropCountdownSpot, enabled: boolean): Promise<void> {
  assertServiceRoleConfigured();
  const { error } = await getSupabaseAdmin()
    .from("site_settings")
    .upsert(
      { id: SETTINGS_ID, [DROP_COUNTDOWN_COLUMNS[spot]]: enabled, updated_at: new Date().toISOString() },
      { onConflict: "id" },
    );
  if (error) {
    console.error("[settings] failed to save drop countdown", { spot, message: error.message });
    throw new Error("Failed to save setting");
  }
}

/**
 * Writes are admin-only; callers gate with `requireAdmin()` first.
 *
 * Upserts rather than updates so a database whose seed insert never ran
 * still ends up with the setting the admin just chose, instead of silently
 * accepting a click that changed nothing.
 */
export async function setPinnedProduct(productId: string | null): Promise<void> {
  assertServiceRoleConfigured();

  const { error } = await getSupabaseAdmin()
    .from("site_settings")
    .upsert(
      {
        id: SETTINGS_ID,
        pinned_product_id: productId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );

  if (error) {
    console.error("[settings] failed to save pinned_product_id", {
      message: error.message,
    });
    throw new Error("Failed to save setting");
  }
}

export async function setEmailPopupEnabled(enabled: boolean): Promise<void> {
  assertServiceRoleConfigured();

  const { error } = await getSupabaseAdmin()
    .from("site_settings")
    .upsert(
      {
        id: SETTINGS_ID,
        email_popup_enabled: enabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );

  if (error) {
    console.error("[settings] failed to save email_popup_enabled", {
      message: error.message,
    });
    throw new Error("Failed to save setting");
  }
}

export async function setRandomizeLifestyle(enabled: boolean): Promise<void> {
  assertServiceRoleConfigured();

  const { error } = await getSupabaseAdmin()
    .from("site_settings")
    .upsert(
      {
        id: SETTINGS_ID,
        randomize_lifestyle: enabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );

  if (error) {
    console.error("[settings] failed to save randomize_lifestyle", {
      message: error.message,
    });
    throw new Error("Failed to save setting");
  }
}

export async function setRandomizeProducts(enabled: boolean): Promise<void> {
  assertServiceRoleConfigured();

  const { error } = await getSupabaseAdmin()
    .from("site_settings")
    .upsert(
      {
        id: SETTINGS_ID,
        randomize_products: enabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );

  if (error) {
    console.error("[settings] failed to save randomize_products", {
      message: error.message,
    });
    throw new Error("Failed to save setting");
  }
}

export async function setHiddenNavItems(ids: string[]): Promise<void> {
  assertServiceRoleConfigured();

  const { error } = await getSupabaseAdmin()
    .from("site_settings")
    .upsert(
      {
        id: SETTINGS_ID,
        hidden_nav_items: ids,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );

  if (error) {
    console.error("[settings] failed to save hidden_nav_items", {
      message: error.message,
    });
    throw new Error("Failed to save setting");
  }
}

export async function setAnnouncementBanner(banner: AnnouncementBanner): Promise<void> {
  assertServiceRoleConfigured();

  const { error } = await getSupabaseAdmin()
    .from("site_settings")
    .upsert(
      {
        id: SETTINGS_ID,
        banner_text: banner.text,
        banner_starts_at: banner.startsAt,
        banner_ends_at: banner.endsAt,
        banner_enabled: banner.enabled,
        banner_bg_color: banner.style.bgColor,
        banner_text_color: banner.style.textColor,
        banner_bold: banner.style.bold,
        banner_font_size: banner.style.size,
        banner_font: banner.style.font,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );

  if (error) {
    console.error("[settings] failed to save announcement banner", {
      message: error.message,
    });
    throw new Error("Failed to save setting");
  }
}

export async function setBannerEnabled(enabled: boolean): Promise<void> {
  assertServiceRoleConfigured();

  const { error } = await getSupabaseAdmin()
    .from("site_settings")
    .upsert(
      { id: SETTINGS_ID, banner_enabled: enabled, updated_at: new Date().toISOString() },
      { onConflict: "id" },
    );

  if (error) {
    console.error("[settings] failed to save banner_enabled", { message: error.message });
    throw new Error("Failed to save setting");
  }
}

export async function setSaleBadgeColors(colors: SaleBadgeColors): Promise<void> {
  assertServiceRoleConfigured();

  const { error } = await getSupabaseAdmin()
    .from("site_settings")
    .upsert(
      {
        id: SETTINGS_ID,
        sale_badge_bg_color: colors.bgColor,
        sale_badge_text_color: colors.textColor,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );

  if (error) {
    console.error("[settings] failed to save sale badge colors", { message: error.message });
    throw new Error("Failed to save setting");
  }
}

/** Percent and window of the site-wide sale. The on/off switch is separate (setSitewideSaleEnabled). */
export async function setSitewideSale(
  sale: Pick<SitewideSale, "percentOff" | "startsAt" | "endsAt">,
): Promise<void> {
  assertServiceRoleConfigured();

  const { error } = await getSupabaseAdmin()
    .from("site_settings")
    .upsert(
      {
        id: SETTINGS_ID,
        sitewide_sale_percent: sale.percentOff,
        sitewide_sale_starts_at: sale.startsAt,
        sitewide_sale_ends_at: sale.endsAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );

  if (error) {
    console.error("[settings] failed to save site-wide sale", { message: error.message });
    throw new Error("Failed to save setting");
  }
}

export async function setSitewideSaleEnabled(enabled: boolean): Promise<void> {
  assertServiceRoleConfigured();

  const { error } = await getSupabaseAdmin()
    .from("site_settings")
    .upsert(
      { id: SETTINGS_ID, sitewide_sale_enabled: enabled, updated_at: new Date().toISOString() },
      { onConflict: "id" },
    );

  if (error) {
    console.error("[settings] failed to save sitewide_sale_enabled", { message: error.message });
    throw new Error("Failed to save setting");
  }
}
