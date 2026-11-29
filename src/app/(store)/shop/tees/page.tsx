import type { Metadata } from "next";

import { listActiveProducts } from "@/lib/products";
import { SITE_NAME } from "@/lib/seo";
import ShopCategorySection from "@/components/ShopCategorySection";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/shop/tees" },
  title: `Christian T-Shirts & Bible Verse Tees | ${SITE_NAME}`,
  description:
    "Christian t-shirts with Bible verses like John 3:16 and Psalm 34:18, designed and hand-finished by artist Greg Romano. No two alike.",
};

export default async function TeesPage() {
  const products = await listActiveProducts("T-Shirt");

  return (
    <main className="flex-1 bg-[var(--bg-primary)]">
      <ShopCategorySection
        eyebrow="The Drop"
        title="Tees"
        intro="Christian t-shirts built around Scripture, with verses like John 3:16, Psalm 34:18 and Proverbs 16:20, designed by artist Greg Romano. Every tee is finished by hand, so no two are exactly alike: wearable art for believers who count the cost and follow anyway."
        products={products}
      />
    </main>
  );
}
