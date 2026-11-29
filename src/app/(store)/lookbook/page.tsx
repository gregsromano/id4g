import type { Metadata } from "next";
import Link from "next/link";

import { listLifestyleImages } from "@/lib/lifestyle";
import { getSiteSettings } from "@/lib/settings";
import { SITE_NAME } from "@/lib/seo";
import LifestyleGallery from "@/components/LifestyleGallery";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/lookbook" },
  title: `Lookbook | ${SITE_NAME}`,
  description:
    "The ID4G lookbook: hand-made Christian streetwear by artist Greg Romano, worn on the street.",
};

/** Every lifestyle photo at once. The homepage shows a single spread and links here. */
export default async function LookbookPage() {
  const [images, settings] = await Promise.all([listLifestyleImages(), getSiteSettings()]);

  return (
    <main className="flex-1 bg-[var(--bg-primary)]">
      <div className="mx-auto max-w-6xl px-6 py-16 sm:py-24">
        <span className="section-label mb-3">Lookbook</span>
        <h1 className="!text-4xl text-[var(--text-primary)] sm:!text-5xl">Worn in Faith</h1>
        <p className="mb-12 mt-4 max-w-2xl text-base leading-relaxed text-[var(--text-body)]">
          Hand-made pieces, worn where faith gets lived out.{" "}
          <Link href="/#shop" className="text-[var(--accent)] underline-offset-4 hover:underline">
            Shop the collection &rarr;
          </Link>
        </p>
        <LifestyleGallery
          images={images}
          randomize={settings.randomizeLifestyle}
          limit={images.length}
        />
      </div>
    </main>
  );
}
