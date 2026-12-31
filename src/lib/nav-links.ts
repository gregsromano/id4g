/**
 * The site's primary navigation, shared by the header and the footer.
 *
 * Defined once because the two had drifted: the footer was missing Home,
 * Shop and Contact, and carried a duplicate "Shop" and an "Instagram" that the header
 * did not have — even though "Instagram" pointed at the same URL as the
 * header's "Custom Orders". A single list is what stops that happening again.
 */

export const CONTACT_URL = "https://instagram.com/id4gospel";

/**
 * The brand's social accounts, shown as icons in the footer
 * (components/SocialLinks.tsx). Adding an account here needs a matching
 * icon there.
 */
export const SOCIAL_LINKS: { id: string; label: string; handle: string; href: string }[] = [
  { id: "instagram", label: "Instagram", handle: "@id4gospel", href: "https://instagram.com/id4gospel" },
  { id: "tiktok", label: "TikTok", handle: "@id4gospel", href: "https://tiktok.com/@id4gospel" },
  { id: "youtube", label: "YouTube", handle: "@id4gospel", href: "https://www.youtube.com/@id4gospel" },
];

export type NavLinkItem = {
  /**
   * Stable key the admin's hide/show switches are stored under. Never change
   * an existing id: a hidden item would quietly reappear on the live site.
   */
  id: string;
  label: string;
  href: string;
  external?: boolean;
  /** Category sub-links shown as a dropdown under this item (desktop hover, expanded inline on mobile). */
  children?: NavChildItem[];
};

export type NavChildItem = { id: string; label: string; href: string };

export const NAV_LINKS: NavLinkItem[] = [
  { id: "home", label: "Home", href: "/" },
  {
    id: "shop",
    label: "Shop",
    href: "/#shop",
    children: [
      { id: "shop-hoodies", label: "Hoodies", href: "/shop/hoodies" },
      { id: "shop-tees", label: "Tees", href: "/shop/tees" },
      // id stays "shop-hats": hide/show switches are stored under it.
      { id: "shop-hats", label: "Headwear", href: "/shop/headwear" },
      { id: "shop-one-of-one", label: "1 of 1", href: "/one-of-one" },
    ],
  },
  { id: "one-of-one", label: "1 of 1", href: "/one-of-one" },
  { id: "custom-orders", label: "Custom Orders", href: CONTACT_URL, external: true },
  { id: "about", label: "About Greg Romano", href: "/about" },
  // Shown only once the blog has an article (see visibleNavLinks).
  { id: "blog", label: "Blog", href: "/blog" },
  { id: "contact", label: "Contact", href: "/contact" },
];

/**
 * Links that belong in the footer's site map but not the header (which stays
 * short and about shopping). They still get a switch in /admin/menu.
 * Reviews also stays out until there are enough approved reviews
 * (REVIEWS_PAGE_MINIMUM in lib/reviews.ts): a page of two looks thin.
 */
export const FOOTER_ONLY_LINKS: NavLinkItem[] = [{ id: "reviews", label: "Reviews", href: "/reviews" }];

/** Every id the admin can hide — top-level items, dropdown sub-links and footer-only links. */
export const NAV_ITEM_IDS: string[] = [
  ...NAV_LINKS.flatMap((link) => [link.id, ...(link.children ?? []).map((child) => child.id)]),
  ...FOOTER_ONLY_LINKS.map((link) => link.id),
];

/**
 * NAV_LINKS minus whatever the admin switched off in /admin/menu. Hiding a
 * top-level item takes its dropdown with it; hiding every sub-link leaves the
 * parent as a plain link with no dropdown.
 *
 * Blog is also left out while the blog is empty (`hasBlog` false, see
 * hasArticles in lib/articles.ts): a menu link to a page with nothing on it
 * isn't worth a visitor's click. The default is false so a caller that
 * forgets to pass it hides the link rather than showing an empty page.
 */
export function visibleNavLinks(hiddenIds: string[], hasBlog = false): NavLinkItem[] {
  const hidden = new Set(hasBlog ? hiddenIds : [...hiddenIds, "blog"]);
  return NAV_LINKS.filter((link) => !hidden.has(link.id)).map((link) =>
    link.children
      ? { ...link, children: link.children.filter((child) => !hidden.has(child.id)) }
      : link,
  );
}

/**
 * The footer's site map, grouped by section.
 *
 * Reuses NAV_LINKS entries rather than retyping labels/hrefs, so the two
 * can't drift. Privacy Policy is added only here — it's deliberately left
 * out of NAV_LINKS (it doesn't belong beside Shop and Contact in the header)
 * but a site map should still list every reachable page. Items hidden in
 * /admin/menu drop out here too, and an emptied section drops out entirely.
 * `hasBlog` is passed on to visibleNavLinks, which holds the Blog rule.
 */
export type SiteMapSection = { heading: string; links: NavLinkItem[] };

export function siteMapSections(hiddenIds: string[], hasBlog = false, hasReviews = false): SiteMapSection[] {
  const links = [
    ...visibleNavLinks(hiddenIds, hasBlog),
    ...FOOTER_ONLY_LINKS.filter(
      (link) => !hiddenIds.includes(link.id) && (link.id !== "reviews" || hasReviews),
    ),
  ];
  // In the order the ids are given, so Reviews sits right after About.
  const byId = (ids: string[]) =>
    ids.flatMap((id) => links.filter((link) => link.id === id));

  return [
    {
      heading: "Shop",
      links: [
        ...byId(["home", "shop", "one-of-one"]),
        { id: "verses", label: "The Verses", href: "/verses" },
        { id: "lookbook", label: "Lookbook", href: "/lookbook" },
      ],
    },
    { heading: "Company", links: byId(["about", "reviews", "blog", "contact", "custom-orders"]) },
    {
      heading: "Legal",
      links: [
        { id: "returns", label: "Shipping & Returns", href: "/returns" },
        { id: "privacy", label: "Privacy Policy", href: "/privacy" },
      ],
    },
  ].filter((section) => section.links.length > 0);
}
