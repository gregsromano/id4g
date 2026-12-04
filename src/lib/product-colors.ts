/**
 * Each product's main color, which Google expects on clothing listings and
 * which AI shopping answers quote. Read from the product photos on Nov 28,
 * 2026. There's no color field in the admin yet, so a NEW product needs a line
 * here, or it's listed without a color.
 *
 * Shared by the Merchant Center feed (/feed.xml) and the product page's
 * Product schema, so the two can't disagree.
 */
export const COLORS_BY_SLUG: Record<string, string> = {
  "brok3n-tee": "Black",
  "broken-hoodie": "Black",
  "broken-hand-made-hoodie-graffiti-style": "Black",
  "jesus-john-316": "Black",
  "jesus-got-my-back-hoodie": "Black",
  "jesus-got-my-back-bling-crown-tee": "Black",
  "saved-hand-made-hoodie": "Black",
  "saved-forgiven-blessed-hoodie": "Black",
  "cross-beanie": "Black",
  "cross-crown-snapback-hat": "Black",
  "blessed-tee": "Pink",
  "custom-made-light-and-dark-hoodie": "Cream/Black",
  "id4g-mystery-bag": "Assorted",
};
