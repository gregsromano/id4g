import BannerForm from "@/components/admin/BannerForm";
import MenuVisibilityList from "@/components/admin/MenuVisibilityList";
import { FOOTER_ONLY_LINKS, NAV_LINKS } from "@/lib/nav-links";
import { countApprovedReviews, REVIEWS_PAGE_MINIMUM } from "@/lib/reviews";
import { getSiteSettings, MAX_BANNER_LENGTH } from "@/lib/settings";

// Shows the live state of each switch, so it must never be served stale.
export const dynamic = "force-dynamic";

export default async function AdminMenuPage() {
  const settings = await getSiteSettings();
  const approvedReviews = await countApprovedReviews();

  return (
    <div className="mx-auto w-full max-w-4xl">
      <div>
        <span className="section-label">Storefront</span>
        <h1 className="!text-4xl mt-1 text-[var(--text-primary)]">Menu</h1>
        <p className="mt-3 max-w-xl text-sm text-[var(--text-muted)]">
          Switch a menu item off to remove it from the site&rsquo;s header, the
          phone menu and the footer. The page itself still works if someone
          has the link — it just isn&rsquo;t in the menu.
        </p>
      </div>

      <BannerForm banner={settings.banner} maxLength={MAX_BANNER_LENGTH} />

      <h2 className="mt-12 !text-base !normal-case text-[var(--text-primary)]">Menu items</h2>

      <MenuVisibilityList
        items={NAV_LINKS.map((link) => ({
          id: link.id,
          label: link.label,
          href: link.href,
          children: (link.children ?? []).map(({ id, label, href }) => ({ id, label, href })),
        }))}
        hidden={settings.hiddenNavItems}
      />

      <h2 className="mt-12 !text-base !normal-case text-[var(--text-primary)]">Footer only</h2>
      <p className="mt-2 max-w-xl text-sm text-[var(--text-muted)]">
        These sit in the footer&rsquo;s site map, not the header. Reviews appears there by itself
        once {REVIEWS_PAGE_MINIMUM} reviews are approved (you have {approvedReviews}); switch it
        off to keep it hidden even then.
      </p>
      <MenuVisibilityList
        items={FOOTER_ONLY_LINKS.map(({ id, label, href }) => ({ id, label, href, children: [] }))}
        hidden={settings.hiddenNavItems}
      />
    </div>
  );
}
