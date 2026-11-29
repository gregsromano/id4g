"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

import CartButton from "./CartButton";
import { CountdownInline } from "./Countdown";
import { bannerPresentation, type BannerStyle } from "@/lib/banner-style";
import type { NavLinkItem } from "@/lib/nav-links";

/**
 * No dedicated Custom Orders page/flow exists yet, so it routes to the one
 * real, already-used channel (see success page's social links) rather than
 * a dead link or a fabricated email address.
 */


export default function SiteHeader({
  links,
  banner,
  dropBanner,
}: {
  links: NavLinkItem[];
  /** Announcement from /admin/menu, already checked against its switch and schedule; null hides it. */
  banner?: { text: string; style: BannerStyle } | null;
  /**
   * The next drop's countdown, shown in place of the banner while one is
   * coming and its admin switch is on. Uses the banner's colors.
   */
  dropBanner?: { name: string; href: string; launchAt: string; style: BannerStyle } | null;
}) {
  const bannerLook = banner ? bannerPresentation(banner.style) : null;
  const [menuOpen, setMenuOpen] = useState(false);
  const scrolled = useScrolled();

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg-primary)]">
      {/* Compact once the page is scrolled: at full size the logo, cart and
          sale banner covered about a quarter of a phone screen on every
          page. */}
      <div
        className={`mx-auto flex max-w-6xl items-center justify-between px-6 transition-[padding] duration-200 ${
          scrolled ? "py-2" : "py-4"
        }`}
      >
        <Link href="/" className="shrink-0" onClick={() => setMenuOpen(false)}>
          <Image
            src="/idfg-logo.webp"
            alt="ID4G — I'm Down For The Gospel"
            width={640}
            height={620}
            // Above the fold on every page: load it first, not lazily. And
            // object-contain: the file is 640x620, so a square box would
            // stretch it slightly.
            priority
            className={`object-contain transition-[width,height] duration-200 ${
              scrolled ? "h-12 w-12 md:h-16 md:w-16" : "h-20 w-20 md:h-26 md:w-26"
            }`}
          />
        </Link>

        <nav className="hidden items-center gap-8 md:flex">
          {links.map((link) => (
            <NavLink key={link.label} {...link} />
          ))}
        </nav>

        <div className="flex items-center gap-4">
          <CartButton />
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
            className="text-[var(--text-body)] md:hidden"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
              <line x1="3" y1="6" x2="21" y2="6" stroke="currentColor" strokeWidth="2" />
              <line x1="3" y1="12" x2="21" y2="12" stroke="currentColor" strokeWidth="2" />
              <line x1="3" y1="18" x2="21" y2="18" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav className="flex flex-col gap-4 border-t border-[var(--border)] px-6 py-4 md:hidden">
          {links.map((link) => (
            <div key={link.label}>
              <NavLink {...link} onClick={() => setMenuOpen(false)} mobile />
              {link.children && link.children.length > 0 && (
                <div className="ml-4 mt-3 flex flex-col gap-3">
                  {link.children.map((child) => (
                    <Link
                      key={child.href}
                      href={child.href}
                      onClick={() => setMenuOpen(false)}
                      className="text-sm font-semibold uppercase tracking-widest text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
                    >
                      {child.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>
      )}

      {/* Inside the sticky header, so it stays right under the menu while
          the page scrolls on larger screens. On phones it's seen at the top
          and then gets out of the way, to leave room for the products.
          Static text, not a marquee. */}
      {dropBanner ? (
        <Link
          href={dropBanner.href}
          onClick={() => setMenuOpen(false)}
          className={`block transition-opacity hover:opacity-80 ${bannerPresentation(dropBanner.style).className} ${scrolled ? "max-md:hidden" : ""}`}
          style={bannerPresentation(dropBanner.style).style}
        >
          Next drop &middot; {dropBanner.name} &middot;{" "}
          <CountdownInline launchAt={dropBanner.launchAt} /> &rarr;
        </Link>
      ) : banner && bannerLook && (
        <p
          className={`${bannerLook.className} ${scrolled ? "max-md:hidden" : ""}`}
          style={bannerLook.style}
        >
          {banner.text}
        </p>
      )}
    </header>
  );
}

/**
 * Whether the page has been scrolled down. Two thresholds, not one: the
 * header gets shorter when this flips, which moves the page, and a single
 * cut-off could then flip it straight back and make the header flicker.
 */
function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    function onScroll() {
      const y = window.scrollY;
      setScrolled((was) => (was ? y > 8 : y > 120));
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return scrolled;
}

function NavLink({
  label,
  href,
  external,
  mobile,
  onClick,
  children,
}: {
  label: string;
  href: string;
  external?: boolean;
  mobile?: boolean;
  onClick?: () => void;
  children?: { label: string; href: string }[];
}) {
  const className = `font-bold uppercase tracking-widest text-[var(--text-body)] transition-colors hover:text-[var(--accent)] ${
    mobile ? "text-base" : "text-sm"
  }`;

  if (external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onClick}
        className={className}
      >
        {label}
      </a>
    );
  }

  // Desktop only: a hover dropdown for items with category sub-links (e.g.
  // Shop -> Hoodies/Tees/Hats). Mobile renders children as its own indented
  // list right in the slide-down menu instead, since there's no hover there.
  if (!mobile && children && children.length > 0) {
    return (
      <div className="group relative py-2">
        <Link href={href} onClick={onClick} className={className}>
          {label}
        </Link>
        <div className="invisible absolute left-0 top-full z-50 flex min-w-[160px] flex-col gap-3 border border-[var(--border)] bg-[var(--bg-primary)] p-4 opacity-0 shadow-lg transition-opacity duration-150 group-hover:visible group-hover:opacity-100">
          {children.map((child) => (
            <Link
              key={child.href}
              href={child.href}
              onClick={onClick}
              className="text-sm font-bold uppercase tracking-widest text-[var(--text-body)] transition-colors hover:text-[var(--accent)]"
            >
              {child.label}
            </Link>
          ))}
        </div>
      </div>
    );
  }

  return (
    <Link href={href} onClick={onClick} className={className}>
      {label}
    </Link>
  );
}
