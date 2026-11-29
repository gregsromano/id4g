/**
 * Bible verse pages (/verses/[slug]).
 *
 * One page per verse printed on a design: the verse, Greg's reflection on it,
 * and the products that carry it. People search for verses and what they
 * mean far more than for "Christian streetwear", so these pages give Google
 * something to rank for those searches and lead the reader to the products.
 *
 * Reflections were approved by Greg on November 29, 2026 — edit the wording
 * only with his say-so.
 *
 * Each verse is quoted in the translation its design uses (NIV, NLT), with
 * the credit line those publishers require for quotation.
 *
 * `productSlugs` must be active product slugs; a slug that is archived or
 * renamed just drops out of the page's product grid.
 */

export type Verse = {
  slug: string;
  reference: string;
  /** Short heading: the verse's key phrase. */
  title: string;
  text: string;
  translation: "NIV" | "NLT";
  /** Search snippet; aim for under ~155 characters. */
  metaDescription: string;
  /** Paragraphs of the reflection. */
  reflection: string[];
  productSlugs: string[];
};

export const TRANSLATION_CREDITS: Record<Verse["translation"], string> = {
  NIV: "Scripture quotations taken from The Holy Bible, New International Version® NIV®. Copyright © 1973, 1978, 1984, 2011 by Biblica, Inc.™ Used by permission. All rights reserved worldwide.",
  NLT: "Scripture quotations are taken from the Holy Bible, New Living Translation, copyright © 1996, 2004, 2015 by Tyndale House Foundation. Used by permission of Tyndale House Publishers, Carol Stream, Illinois 60188. All rights reserved.",
};

export const VERSES: Verse[] = [
  {
    slug: "john-3-16",
    reference: "John 3:16",
    title: "For God So Loved the World",
    text: "For God so loved the world that he gave his one and only Son, that whoever believes in him shall not perish but have eternal life.",
    translation: "NIV",
    metaDescription:
      "What John 3:16 means: God gave first, and the offer is open to anyone. A reflection by artist Greg Romano, and the Jesus Got My Back tee and hoodie.",
    reflection: [
      "It might be the most-quoted verse in the Bible, and it's easy to let familiar words go flat. But read it slowly: so loved. Gave. Whoever. God didn't wait for us to get it together. He gave first, and the offer is open to anyone.",
      "That's what “Jesus got my back” means to me. Not that life gets easy, but that the most important thing is already settled. The front of this piece keeps John 3:16 clean and simple. The back carries a portrait of Jesus wearing the crown of thorns, because that love cost Him something.",
    ],
    productSlugs: [
      "jesus-john-316",
      "jesus-got-my-back-hoodie",
      "jesus-got-my-back-bling-crown-tee",
    ],
  },
  {
    slug: "psalm-34-18",
    reference: "Psalm 34:18",
    title: "Close to the Brokenhearted",
    text: "The Lord is close to the brokenhearted and saves those who are crushed in spirit.",
    translation: "NIV",
    metaDescription:
      "What Psalm 34:18 means: when you're crushed, God comes closer. A reflection by artist Greg Romano, and the BROK3N tee and hoodie.",
    reflection: [
      "David wrote this psalm after running for his life. He wasn't writing from a mountaintop. He was writing from the bottom.",
      "Brokenness isn't something to hide or a sign that God has left. This verse says the opposite: when you're crushed, He comes closer. BROK3N is for anyone in a hard season: grief, addiction, depression, failure. Wear it as a reminder that broken isn't the end of your story.",
    ],
    productSlugs: ["brok3n-tee", "broken-hoodie"],
  },
  {
    slug: "ephesians-6-12",
    reference: "Ephesians 6:12",
    title: "Not Against Flesh and Blood",
    text: "For we are not fighting against flesh-and-blood enemies, but against evil rulers and authorities of the unseen world, against mighty powers in this dark world, and against evil spirits in the heavenly places.",
    translation: "NLT",
    metaDescription:
      "What Ephesians 6:12 means: the real fight is spiritual, not against people. A reflection by artist Greg Romano, and the Light & Dark Cross Hoodie.",
    reflection: [
      "It's easy to think the people around us are the problem. Paul says the real fight is deeper, and it's spiritual. That changes how we treat each other: with grace instead of hate, because the person in front of you isn't the enemy.",
      "The Light & Dark Cross Hoodie was made around that tension: half light, half dark, covered in crosses. The battle is real, but so is the victory, and the light wins.",
    ],
    productSlugs: ["custom-made-light-and-dark-hoodie"],
  },
  {
    slug: "proverbs-16-20",
    reference: "Proverbs 16:20",
    title: "Blessed Is the One Who Trusts",
    text: "Whoever gives heed to instruction prospers, and blessed is the one who trusts in the Lord.",
    translation: "NIV",
    metaDescription:
      "What Proverbs 16:20 means: real blessing comes from trusting God. A reflection by artist Greg Romano, and the hand-finished Blessed Tee.",
    reflection: [
      "“Blessed” gets thrown around a lot. This proverb gives it a source: real blessing comes from trusting God, not from how things look on the outside.",
      "The Blessed Tee is a reminder to wear that trust every day, in seasons of plenty and in the waiting.",
    ],
    productSlugs: ["blessed-tee"],
  },
];

export function getVerse(slug: string): Verse | undefined {
  return VERSES.find((verse) => verse.slug === slug);
}

/** The verse a product's design carries, for the link on its product page. */
export function verseForProduct(productSlug: string): Verse | undefined {
  return VERSES.find((verse) => verse.productSlugs.includes(productSlug));
}
