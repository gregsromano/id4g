import Script from "next/script";
import { connection } from "next/server";

import { CartProvider } from "@/lib/cart-context";
import CartDrawer from "@/components/CartDrawer";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { siteMapSections, visibleNavLinks } from "@/lib/nav-links";
import { getSiteSettings, liveBanner } from "@/lib/settings";
import { getNextDrop } from "@/lib/products";
import { hasArticles } from "@/lib/articles";
import { hasReviewsPage } from "@/lib/reviews";
import { CardCountdownProvider } from "@/components/Countdown";
import { WELCOME_PERCENT_OFF } from "@/lib/subscribers";

/** Google Analytics 4 measurement ID. */
const GA_ID = "G-BD5PFM2HKH";

/**
 * Storefront chrome.
 *
 * The cart used to live in the root layout, which meant it rendered on every
 * route — including the admin dashboard. It sits here instead so `(admin)`
 * routes get no cart, while `/` and `/success` are unchanged. Route groups are
 * parenthesized, so neither URL moved.
 *
 * Google Analytics is here for the same reason: this layout wraps every
 * customer-facing page and nothing else, so the admin back office is not
 * counted as traffic — Greg's own sessions would otherwise inflate pageviews,
 * and order pages would send customer data to Google.
 */
export default async function StoreLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Rendered per request so a menu item switched off in /admin/menu
  // disappears from every page at once, rather than lingering on pages that
  // were prerendered at build time until the next deploy.
  await connection();
  const { hiddenNavItems, banner, saleBadge, emailPopupEnabled, dropCountdown } =
    await getSiteSettings();
  // Countdown strip in place of the banner while a drop is coming (admin switch).
  const nextDrop = dropCountdown.banner ? await getNextDrop() : null;
  // Never throws; false while the blog is empty, which keeps Blog out of the menu.
  const hasBlog = await hasArticles();
  // Reviews joins the footer once there are enough approved reviews.
  const hasReviews = await hasReviewsPage();

  return (
    <CartProvider>
      {/* next/script, not raw <script> tags in <head>: React strips script
          tags written into JSX, so the snippet as Google supplies it would
          silently do nothing here. `afterInteractive` is the default and the
          right strategy for analytics — it loads as soon as the page is
          interactive without blocking first paint. Both parts are needed:
          the loader, then the inline config that Google's snippet runs. */}
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
        strategy="afterInteractive"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${GA_ID}');
        `}
      </Script>
      {/* The SALE tag colors from /admin/products, as CSS variables every tag
          below reads. `contents` keeps this wrapper out of the body's flex
          layout; custom properties still inherit through it. Values are
          validated #rrggbb (see normalizeHex), never free text. */}
      <div
        className="contents"
        style={
          {
            "--sale-bg": saleBadge.bgColor,
            "--sale-fg": saleBadge.textColor,
          } as React.CSSProperties
        }
      >
        <SiteHeader
          links={visibleNavLinks(hiddenNavItems, hasBlog)}
          banner={liveBanner(banner)}
          dropBanner={
            nextDrop
              ? {
                  name: nextDrop.name,
                  href: `/products/${nextDrop.slug}`,
                  launchAt: nextDrop.launchAt,
                  style: banner.style,
                }
              : null
          }
        />
        <CardCountdownProvider enabled={dropCountdown.card}>{children}</CardCountdownProvider>
        {/* The footer sign-up shares the popup's on/off switch: /api/subscribe
            refuses requests while it is off, so the form would only fail. */}
        <SiteFooter
          sections={siteMapSections(hiddenNavItems, hasBlog, hasReviews)}
          signupPercentOff={emailPopupEnabled ? WELCOME_PERCENT_OFF : null}
        />
        <CartDrawer />
      </div>
    </CartProvider>
  );
}
