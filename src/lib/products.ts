import "server-only";

import type { CardFit } from "./card-fit";
import { isVideoUrl } from "./media";
import { assertServiceRoleConfigured, getSupabaseAdmin } from "./supabase";
import { buildVariantLabel, variantOptionKey, type ProductOption } from "./variant";
import { getSiteSettings } from "./settings";

export { buildVariantLabel, variantOptionKey };
export type { ProductOption };

/**
 * Product catalog reads/writes.
 *
 * RLS is enabled and FORCED on `products`/`product_variants` with no
 * policies, so every query here goes through the service-role client, which
 * bypasses RLS. That key must never reach the browser — `server-only` turns
 * an accidental client import into a build error. Mirrors the conventions in
 * admin-orders.ts: explicit column lists (never `select("*")`), row->domain
 * mappers, a `fail()` helper that never leaks raw DB errors to the client.
 */

export type ProductStatus = "draft" | "active" | "archived";

export type ProductImage = {
  url: string;
  alt: string;
  position: number;
  /** Still frame shown before a video plays. Meaningless for a photo entry. */
  posterUrl?: string | null;
  /** Where the subject sits in the square product card; see lib/card-fit. Photos only. */
  cardFit?: CardFit | null;
};

export type Product = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  status: ProductStatus;
  priceCents: number;
  currency: string;
  shippingCents: number;
  weightOz: number | null;
  taxCode: string;
  /** Free-standing label (T-Shirt, Hoodie, ...) — not enforced by the DB. */
  category: string | null;
  /**
   * Claimed, independent of `status`. Only meaningful for "One of One"
   * pieces — a sold one stays status=active so it keeps showing on the
   * storefront with a sold-out treatment instead of disappearing the way
   * archiving a product does.
   */
  sold: boolean;
  /**
   * Optional SEO overrides for the page <title> and meta description.
   *
   * Null means "derive from the name and description at render time" — see
   * generateMetadata in products/[slug]/page.tsx. The columns existed since
   * 20260827000001 but nothing read them until now, so every product page
   * served the site-wide homepage title and Google saw seven duplicates.
   */
  metaTitle: string | null;
  metaDescription: string | null;
  /** Scheduled sale — see SaleWindow and priceWithSale in lib/product.ts. */
  salePriceCents: number | null;
  saleStartsAt: string | null;
  saleEndsAt: string | null;
  /** Shipping while the sale is live; null keeps normal shipping. */
  saleShippingCents: number | null;
  /** The sale's on/off switch; off keeps it saved but not applied. */
  saleEnabled: boolean;
  /**
   * Drop date (ISO). While in the future the product shows as coming soon
   * and can't be bought; see lib/drops.ts. Null = on sale normally.
   */
  launchAt: string | null;
  /** "Limited edition of N" label. A label only: stock isn't counted. */
  editionSize: number | null;
  /**
   * Optional facts for the product page's Details list and its Product
   * schema (material, fit, care, where it's made). Null = leave the line out.
   */
  material: string | null;
  fit: string | null;
  care: string | null;
  madeIn: string | null;
  options: ProductOption[];
  images: ProductImage[];
  /** Manual storefront display order — lower shows first. */
  position: number;
  createdAt: string;
  updatedAt: string;
};

export type ProductVariant = {
  id: string;
  productId: string;
  optionValues: Record<string, string>;
  optionKey: string;
  priceCents: number;
  sku: string | null;
  position: number;
};

export type ProductWithVariants = Product & { variants: ProductVariant[] };

function isProductStatus(value: unknown): value is ProductStatus {
  return value === "draft" || value === "active" || value === "archived";
}

const PRODUCT_COLUMNS = [
  "id",
  "slug",
  "name",
  "description",
  "status",
  "price_cents",
  "currency",
  "shipping_cents",
  "weight_oz",
  "tax_code",
  "category",
  "sold",
  "meta_title",
  "meta_description",
  "sale_price_cents",
  "sale_starts_at",
  "sale_ends_at",
  "sale_shipping_cents",
  "sale_enabled",
  "launch_at",
  "edition_size",
  "material",
  "fit",
  "care",
  "made_in",
  "options",
  "images",
  "position",
  "created_at",
  "updated_at",
].join(", ");

const VARIANT_COLUMNS = [
  "id",
  "product_id",
  "option_values",
  "option_key",
  "price_cents",
  "sku",
  "position",
].join(", ");

type ProductRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  status: string;
  price_cents: number;
  currency: string;
  shipping_cents: number;
  weight_oz: number | null;
  tax_code: string;
  category: string | null;
  sold: boolean;
  meta_title: string | null;
  meta_description: string | null;
  sale_price_cents: number | null;
  sale_starts_at: string | null;
  sale_ends_at: string | null;
  sale_shipping_cents: number | null;
  sale_enabled: boolean | null;
  launch_at: string | null;
  edition_size: number | null;
  material: string | null;
  fit: string | null;
  care: string | null;
  made_in: string | null;
  options: unknown;
  images: unknown;
  position: number;
  created_at: string;
  updated_at: string;
};

type VariantRow = {
  id: string;
  product_id: string;
  option_values: unknown;
  option_key: string;
  price_cents: number;
  sku: string | null;
  position: number;
};

function toProduct(row: ProductRow): Product {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    status: isProductStatus(row.status) ? row.status : "draft",
    priceCents: row.price_cents,
    currency: row.currency,
    shippingCents: row.shipping_cents,
    weightOz: row.weight_oz,
    taxCode: row.tax_code,
    category: row.category,
    sold: row.sold,
    metaTitle: row.meta_title,
    metaDescription: row.meta_description,
    salePriceCents: row.sale_price_cents,
    saleStartsAt: row.sale_starts_at,
    saleEndsAt: row.sale_ends_at,
    saleShippingCents: row.sale_shipping_cents,
    saleEnabled: row.sale_enabled ?? true,
    launchAt: row.launch_at,
    editionSize: row.edition_size,
    material: row.material,
    fit: row.fit,
    care: row.care,
    madeIn: row.made_in,
    options: Array.isArray(row.options) ? (row.options as ProductOption[]) : [],
    images: Array.isArray(row.images) ? (row.images as ProductImage[]) : [],
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toVariant(row: VariantRow): ProductVariant {
  return {
    id: row.id,
    productId: row.product_id,
    optionValues:
      row.option_values && typeof row.option_values === "object"
        ? (row.option_values as Record<string, string>)
        : {},
    optionKey: row.option_key,
    priceCents: row.price_cents,
    sku: row.sku,
    position: row.position,
  };
}

function fail(context: string, error: { code?: string; message?: string }): never {
  console.error(`[products] ${context}`, {
    code: error.code,
    message: error.message,
  });
  throw new Error(`Failed to ${context}`);
}

/**
 * Fisher-Yates, in place on a copy.
 *
 * Not `sort(() => Math.random() - 0.5)`: that is not a uniform shuffle. A
 * comparator that answers inconsistently for the same pair leaves the result
 * biased toward the original order — with a two-product catalog that is very
 * visible, because the bias is exactly "the first one stays first".
 */
function shuffled<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Storefront grid: every active product.
 *
 * Ordered by the manual `position` unless the admin has turned on
 * randomization, in which case the order is shuffled per call so the product
 * shown first rotates between visitors instead of always being whoever holds
 * position 0.
 *
 * The shuffle happens here rather than in the database: postgres can do
 * `order by random()`, but keeping it in application code means the query is
 * identical either way and the toggle is one readable branch. The page is
 * `force-dynamic`, so this runs per request and a refresh really does
 * re-order — a cached page would shuffle once at build and look broken.
 *
 * An optional `category` narrows the grid to one free-text category label
 * (e.g. the /shop/hoodies, /shop/tees, /shop/headwear pages) — same query, same
 * pin/shuffle behavior, just scoped first.
 */
export async function listActiveProducts(category?: string): Promise<Product[]> {
  assertServiceRoleConfigured();

  let query = getSupabaseAdmin()
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("status", "active");

  if (category) query = query.eq("category", category);

  const { data, error } = await query.order("position", { ascending: true });

  if (error) fail("list active products", error);

  const products = (data as unknown as ProductRow[]).map(toProduct);

  const { randomizeProducts, pinnedProductId } = await getSiteSettings();
  if (!randomizeProducts) return products;

  // A pinned product holds first place and only the rest are shuffled. The
  // pin is looked up in the list we actually fetched rather than trusted, so
  // a product that has since been drafted or archived simply is not found
  // and the whole catalog shuffles — it can never reappear on the storefront
  // just because it is still named here.
  const pinnedIndex = pinnedProductId
    ? products.findIndex((product) => product.id === pinnedProductId)
    : -1;

  if (pinnedIndex === -1) return shuffled(products);

  const pinned = products[pinnedIndex];
  const rest = products.filter((_, i) => i !== pinnedIndex);
  return [pinned, ...shuffled(rest)];
}

/** Storefront detail page. Draft/archived products are treated as not found. */
export async function getProductBySlug(slug: string): Promise<ProductWithVariants | null> {
  assertServiceRoleConfigured();

  const { data: productRow, error: productError } = await getSupabaseAdmin()
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("slug", slug)
    .eq("status", "active")
    .maybeSingle();

  if (productError) fail("load product", productError);
  if (!productRow) return null;

  const product = toProduct(productRow as unknown as ProductRow);

  const { data: variantRows, error: variantError } = await getSupabaseAdmin()
    .from("product_variants")
    .select(VARIANT_COLUMNS)
    .eq("product_id", product.id)
    .order("position", { ascending: true });

  if (variantError) fail("load product variants", variantError);

  return {
    ...product,
    variants: (variantRows as unknown as VariantRow[]).map(toVariant),
  };
}

export type ProductFilter = "active" | "draft" | "archived" | "all";

export type AdminProductSummary = Product & {
  variantCount: number;
  minPriceCents: number;
  maxPriceCents: number;
};

/**
 * Admin products list, with a variant-count/price-range rollup per product.
 * An optional `category` scopes this to one free-text category (e.g. "One of
 * One"), same as the storefront's listActiveProducts — used by the Products
 * page's category tab so an admin can view/reorder just that slice.
 */
export async function listAllProductsForAdmin(
  filter: ProductFilter = "all",
  category?: string,
): Promise<AdminProductSummary[]> {
  assertServiceRoleConfigured();

  let query = getSupabaseAdmin()
    .from("products")
    .select(PRODUCT_COLUMNS)
    .order("position", { ascending: true });

  if (filter !== "all") query = query.eq("status", filter);
  if (category) query = query.eq("category", category);

  const { data, error } = await query;
  if (error) fail("list products", error);

  const products = (data as unknown as ProductRow[]).map(toProduct);
  if (products.length === 0) return [];

  const { data: variantRows, error: variantError } = await getSupabaseAdmin()
    .from("product_variants")
    .select("product_id, price_cents")
    .in(
      "product_id",
      products.map((p) => p.id),
    );

  if (variantError) fail("summarize product variants", variantError);

  const byProduct = new Map<string, number[]>();
  for (const row of variantRows as unknown as { product_id: string; price_cents: number }[]) {
    const prices = byProduct.get(row.product_id) ?? [];
    prices.push(row.price_cents);
    byProduct.set(row.product_id, prices);
  }

  return products.map((product) => {
    const prices = byProduct.get(product.id) ?? [];
    return {
      ...product,
      variantCount: prices.length,
      minPriceCents: prices.length > 0 ? Math.min(...prices) : product.priceCents,
      maxPriceCents: prices.length > 0 ? Math.max(...prices) : product.priceCents,
    };
  });
}

/**
 * Every variant of the given products in one query, in display order — for
 * the Merchant Center feed, which lists each size as its own item.
 */
export async function listVariantsForProducts(productIds: string[]): Promise<ProductVariant[]> {
  assertServiceRoleConfigured();
  if (productIds.length === 0) return [];

  const { data, error } = await getSupabaseAdmin()
    .from("product_variants")
    .select(VARIANT_COLUMNS)
    .in("product_id", productIds)
    .order("position", { ascending: true });

  if (error) fail("list variants for products", error);
  return (data as unknown as VariantRow[]).map(toVariant);
}

/** Admin edit page: the product plus every variant, in display order. */
export async function getProductWithVariants(id: string): Promise<ProductWithVariants | null> {
  assertServiceRoleConfigured();

  const { data: productRow, error: productError } = await getSupabaseAdmin()
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (productError) fail("load product", productError);
  if (!productRow) return null;

  const product = toProduct(productRow as unknown as ProductRow);

  const { data: variantRows, error: variantError } = await getSupabaseAdmin()
    .from("product_variants")
    .select(VARIANT_COLUMNS)
    .eq("product_id", id)
    .order("position", { ascending: true });

  if (variantError) fail("load product variants", variantError);

  return {
    ...product,
    variants: (variantRows as unknown as VariantRow[]).map(toVariant),
  };
}

export type NewProductInput = {
  slug: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  shippingCents: number;
  weightOz: number | null;
  taxCode: string;
  category: string | null;
  options: ProductOption[];
};

/** Creates the shell record. Images/variants are added afterward, once an id exists. */
export async function createProduct(input: NewProductInput): Promise<string> {
  assertServiceRoleConfigured();
  const supabase = getSupabaseAdmin();

  // New products go to the end of the display order by default.
  const { data: maxRow, error: maxError } = await supabase
    .from("products")
    .select("position")
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (maxError) fail("determine new product position", maxError);
  const nextPosition = ((maxRow as { position: number } | null)?.position ?? -1) + 1;

  const { data, error } = await supabase
    .from("products")
    .insert({
      slug: input.slug,
      name: input.name,
      description: input.description,
      price_cents: input.priceCents,
      currency: input.currency,
      shipping_cents: input.shippingCents,
      weight_oz: input.weightOz,
      tax_code: input.taxCode,
      category: input.category,
      options: input.options,
      position: nextPosition,
    })
    .select("id")
    .single();

  if (error) fail("create product", error);

  return (data as { id: string }).id;
}

export type ProductPatch = Partial<{
  slug: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  shippingCents: number;
  weightOz: number | null;
  taxCode: string;
  category: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  salePriceCents: number | null;
  saleStartsAt: string | null;
  saleEndsAt: string | null;
  saleShippingCents: number | null;
  launchAt: string | null;
  editionSize: number | null;
  material: string | null;
  fit: string | null;
  care: string | null;
  madeIn: string | null;
  options: ProductOption[];
}>;

export async function updateProduct(id: string, patch: ProductPatch): Promise<void> {
  assertServiceRoleConfigured();

  const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.slug !== undefined) row.slug = patch.slug;
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.description !== undefined) row.description = patch.description;
  if (patch.priceCents !== undefined) row.price_cents = patch.priceCents;
  if (patch.currency !== undefined) row.currency = patch.currency;
  if (patch.shippingCents !== undefined) row.shipping_cents = patch.shippingCents;
  if (patch.weightOz !== undefined) row.weight_oz = patch.weightOz;
  if (patch.taxCode !== undefined) row.tax_code = patch.taxCode;
  if (patch.category !== undefined) row.category = patch.category;
  if (patch.metaTitle !== undefined) row.meta_title = patch.metaTitle;
  if (patch.metaDescription !== undefined) row.meta_description = patch.metaDescription;
  if (patch.salePriceCents !== undefined) row.sale_price_cents = patch.salePriceCents;
  if (patch.saleStartsAt !== undefined) row.sale_starts_at = patch.saleStartsAt;
  if (patch.saleEndsAt !== undefined) row.sale_ends_at = patch.saleEndsAt;
  if (patch.saleShippingCents !== undefined) row.sale_shipping_cents = patch.saleShippingCents;
  if (patch.launchAt !== undefined) row.launch_at = patch.launchAt;
  if (patch.editionSize !== undefined) row.edition_size = patch.editionSize;
  if (patch.material !== undefined) row.material = patch.material;
  if (patch.fit !== undefined) row.fit = patch.fit;
  if (patch.care !== undefined) row.care = patch.care;
  if (patch.madeIn !== undefined) row.made_in = patch.madeIn;
  if (patch.options !== undefined) row.options = patch.options;

  const { error } = await getSupabaseAdmin().from("products").update(row).eq("id", id);
  if (error) fail("update product", error);
}

/** draft/active/archived. No delete function exists anywhere — past orders may reference a variant. */
export async function setProductStatus(id: string, status: ProductStatus): Promise<void> {
  assertServiceRoleConfigured();

  const { error } = await getSupabaseAdmin()
    .from("products")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) fail("update product status", error);
}

/** Toggles the "claimed" flag on a one-of-one piece. See `Product.sold`. */
/** The sale's on/off switch. Writes nothing else, so an unsaved edit form can't be clobbered. */
export async function setProductSaleEnabled(id: string, enabled: boolean): Promise<void> {
  assertServiceRoleConfigured();

  const { error } = await getSupabaseAdmin()
    .from("products")
    .update({ sale_enabled: enabled, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) fail("set product sale enabled", error);
}

/**
 * One price for the whole product: the base price and every variant's price,
 * which is what checkout actually charges. Variant rows are updated in place,
 * so their ids (referenced by carts and past orders) and skus are untouched.
 */
export async function setProductPriceEverywhere(id: string, priceCents: number): Promise<void> {
  assertServiceRoleConfigured();
  const now = new Date().toISOString();

  const { error } = await getSupabaseAdmin()
    .from("products")
    .update({ price_cents: priceCents, updated_at: now })
    .eq("id", id);
  if (error) fail("update product price", error);

  const { error: variantError } = await getSupabaseAdmin()
    .from("product_variants")
    .update({ price_cents: priceCents, updated_at: now })
    .eq("product_id", id);
  if (variantError) fail("update variant prices", variantError);
}

export async function setProductSold(id: string, sold: boolean): Promise<void> {
  assertServiceRoleConfigured();

  const { error } = await getSupabaseAdmin()
    .from("products")
    .update({ sold, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) fail("update product sold flag", error);
}

export type DesiredVariant = {
  optionValues: Record<string, string>;
  priceCents: number;
  sku?: string | null;
};

/**
 * Regenerates a product's variant rows from its current option definitions.
 * Diffs against existing rows by option_key: updates prices/skus for combos
 * that still exist, inserts new combos, deletes combos no longer offered.
 * Existing variantIds are preserved for unchanged combos, which matters
 * because cart lines and historical orders reference variant ids directly.
 */
export async function replaceVariants(
  productId: string,
  desired: DesiredVariant[],
): Promise<void> {
  assertServiceRoleConfigured();
  const supabase = getSupabaseAdmin();

  const { data: existingRows, error: existingError } = await supabase
    .from("product_variants")
    .select(VARIANT_COLUMNS)
    .eq("product_id", productId);

  if (existingError) fail("load existing variants", existingError);

  const existing = (existingRows as unknown as VariantRow[]).map(toVariant);
  const existingByKey = new Map(existing.map((v) => [v.optionKey, v]));

  const desiredByKey = new Map(
    desired.map((d) => [variantOptionKey(d.optionValues), d] as const),
  );

  const toInsert = [...desiredByKey.entries()]
    .filter(([key]) => !existingByKey.has(key))
    .map(([key, d]) => ({
      product_id: productId,
      option_values: d.optionValues,
      option_key: key,
      price_cents: d.priceCents,
      sku: d.sku ?? null,
      position: 0,
    }));

  const toUpdate = [...desiredByKey.entries()].filter(([key]) => existingByKey.has(key));

  const toDeleteIds = existing
    .filter((v) => !desiredByKey.has(v.optionKey))
    .map((v) => v.id);

  if (toInsert.length > 0) {
    const { error } = await supabase.from("product_variants").insert(toInsert);
    if (error) fail("insert product variants", error);
  }

  for (const [key, d] of toUpdate) {
    const existingVariant = existingByKey.get(key)!;
    const { error } = await supabase
      .from("product_variants")
      .update({
        price_cents: d.priceCents,
        sku: d.sku ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existingVariant.id);
    if (error) fail("update product variant", error);
  }

  if (toDeleteIds.length > 0) {
    const { error } = await supabase
      .from("product_variants")
      .delete()
      .in("id", toDeleteIds);
    if (error) fail("delete product variants", error);
  }
}

export async function appendProductImages(
  productId: string,
  newImages: { url: string; alt: string; cardFit?: CardFit | null }[],
): Promise<void> {
  assertServiceRoleConfigured();
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from("products")
    .select("images")
    .eq("id", productId)
    .single();

  if (error) fail("load product images", error);

  const current = Array.isArray((data as { images: unknown }).images)
    ? ((data as { images: ProductImage[] }).images)
    : [];

  const images = [
    ...current,
    ...newImages.map((img, i) => ({ ...img, position: current.length + i })),
  ];

  const { error: updateError } = await supabase
    .from("products")
    .update({ images, updated_at: new Date().toISOString() })
    .eq("id", productId);

  if (updateError) fail("save product images", updateError);
}

export async function removeProductImage(productId: string, url: string): Promise<void> {
  assertServiceRoleConfigured();
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from("products")
    .select("images")
    .eq("id", productId)
    .single();

  if (error) fail("load product images", error);

  const current = Array.isArray((data as { images: unknown }).images)
    ? ((data as { images: ProductImage[] }).images)
    : [];

  const images = current
    .filter((img) => img.url !== url)
    .map((img, position) => ({ ...img, position }));

  const { error: updateError } = await supabase
    .from("products")
    .update({ images, updated_at: new Date().toISOString() })
    .eq("id", productId);

  if (updateError) fail("remove product image", updateError);
}

/**
 * Each product's cover photo — the first entry that isn't a video, or its
 * poster frame when only videos come first. Keyed by product id; a product
 * with no photo is left out. Used by emails, which can't play a video.
 */
export async function getProductCoverPhotos(productIds: string[]): Promise<Map<string, string>> {
  assertServiceRoleConfigured();
  const covers = new Map<string, string>();
  if (productIds.length === 0) return covers;

  const { data, error } = await getSupabaseAdmin()
    .from("products")
    .select("id, images")
    .in("id", productIds);
  if (error) fail("load product cover photos", error);

  for (const row of (data ?? []) as { id: string; images: unknown }[]) {
    const images = Array.isArray(row.images) ? (row.images as ProductImage[]) : [];
    const photo = images.find((i) => i?.url && !isVideoUrl(i.url))?.url;
    const poster = images.find((i) => i?.posterUrl)?.posterUrl;
    const url = photo ?? poster;
    if (url) covers.set(row.id, url);
  }
  return covers;
}

/**
 * Moves an image to position 0 — the storefront grid and gallery both use
 * `images[0]` as the cover/first-shown photo, so this is how an admin
 * chooses which upload is "the" image without needing full drag-reorder.
 */
export async function setCoverImage(productId: string, url: string): Promise<void> {
  assertServiceRoleConfigured();
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from("products")
    .select("images")
    .eq("id", productId)
    .single();

  if (error) fail("load product images", error);

  const current = Array.isArray((data as { images: unknown }).images)
    ? ((data as { images: ProductImage[] }).images)
    : [];

  const chosen = current.find((img) => img.url === url);
  if (!chosen) return;

  const images = [chosen, ...current.filter((img) => img.url !== url)].map(
    (img, position) => ({ ...img, position }),
  );

  const { error: updateError } = await supabase
    .from("products")
    .update({ images, updated_at: new Date().toISOString() })
    .eq("id", productId);

  if (updateError) fail("set cover image", updateError);
}

/**
 * Sets (or, with `null`, clears) the poster frame for one video entry.
 * Stored on that entry's own `posterUrl` rather than as a separate gallery
 * item, so removing the video drops its poster for free and reordering
 * never has to keep the two in sync by hand.
 */
export async function setVideoPoster(
  productId: string,
  videoUrl: string,
  posterUrl: string | null,
): Promise<void> {
  assertServiceRoleConfigured();
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from("products")
    .select("images")
    .eq("id", productId)
    .single();

  if (error) fail("load product images", error);

  const current = Array.isArray((data as { images: unknown }).images)
    ? ((data as { images: ProductImage[] }).images)
    : [];

  const images = current.map((img) => (img.url === videoUrl ? { ...img, posterUrl } : img));

  const { error: updateError } = await supabase
    .from("products")
    .update({ images, updated_at: new Date().toISOString() })
    .eq("id", productId);

  if (updateError) fail("set video poster", updateError);
}

/** Caption/alt text for one image, e.g. "Front", "Back", "Detail". */
/**
 * Reorders images to match `entries`' order and updates each one's caption —
 * used when labels are edited and/or images are drag-reordered in the same
 * form as the rest of the product details, saved together in one submission.
 * `position` is reassigned sequentially from the submitted order; any
 * current image not present in `entries` (shouldn't normally happen —
 * removal is its own separate action) is kept, appended after the submitted
 * ones, rather than silently dropped.
 */
export async function setProductImages(
  productId: string,
  entries: { url: string; alt: string }[],
): Promise<void> {
  assertServiceRoleConfigured();
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from("products")
    .select("images")
    .eq("id", productId)
    .single();

  if (error) fail("load product images", error);

  const current = Array.isArray((data as { images: unknown }).images)
    ? ((data as { images: ProductImage[] }).images)
    : [];
  const currentByUrl = new Map(current.map((img) => [img.url, img]));

  const reordered = entries
    .filter((e) => currentByUrl.has(e.url))
    .map((e) => ({ ...currentByUrl.get(e.url)!, alt: e.alt }));

  const submittedUrls = new Set(entries.map((e) => e.url));
  const leftover = current.filter((img) => !submittedUrls.has(img.url));

  const images = [...reordered, ...leftover].map((img, position) => ({ ...img, position }));

  const { error: updateError } = await supabase
    .from("products")
    .update({ images, updated_at: new Date().toISOString() })
    .eq("id", productId);

  if (updateError) fail("save product images", updateError);
}

/**
 * Swaps a product's display position with its neighbor in the given filtered
 * view (e.g. "active"), so an admin's up/down click always visibly swaps two
 * adjacent rows in whatever list they're looking at, rather than jumping past
 * a hidden draft/archived product in between.
 */
/**
 * Reassigns positions to match `orderedIds` (drag-and-drop's resulting
 * order) within the given filtered view. Reuses that same filtered set's
 * OWN current position values (just permuted to the new id order) rather
 * than fresh sequential integers, so products outside this filter (e.g.
 * drafts interleaved with an "active" reorder) keep their correct relative
 * placement — the same principle a pairwise swap would preserve, generalized
 * to an arbitrary permutation.
 *
 * `category`, when given, narrows the view the same way `listAllProductsForAdmin`
 * does, so reordering the "One of One" tab only touches that category's own
 * relative order among themselves — it still shares the single `position`
 * column with every other product, same as listActiveProducts' category scope.
 */
export async function reorderProducts(
  orderedIds: string[],
  filter: ProductFilter,
  category?: string,
): Promise<void> {
  assertServiceRoleConfigured();
  const supabase = getSupabaseAdmin();

  let query = supabase
    .from("products")
    .select("id, position")
    .order("position", { ascending: true });
  if (filter !== "all") query = query.eq("status", filter);
  if (category) query = query.eq("category", category);

  const { data, error } = await query;
  if (error) fail("load products for reorder", error);

  const rows = (data ?? []) as { id: string; position: number }[];
  const rowIds = new Set(rows.map((row) => row.id));
  const finalOrder = orderedIds.filter((id) => rowIds.has(id));

  // A mismatch means the client's view was stale (e.g. a product was
  // added/removed from this filter elsewhere between load and drop) — bail
  // rather than risk assigning positions from a set that doesn't match.
  if (finalOrder.length !== rows.length) {
    fail("reorder products", { message: "Reorder set did not match current products" });
  }

  const positions = rows.map((row) => row.position);
  for (let i = 0; i < finalOrder.length; i++) {
    const { error: updateError } = await supabase
      .from("products")
      .update({ position: positions[i] })
      .eq("id", finalOrder[i]);
    if (updateError) fail("reorder product", updateError);
  }
}

export type CheckoutVariant = {
  variantId: string;
  productId: string;
  optionValues: Record<string, string>;
  priceCents: number;
  product: {
    id: string;
    name: string;
    slug: string;
    status: ProductStatus;
    sold: boolean;
    currency: string;
    shippingCents: number;
    taxCode: string;
    weightOz: number | null;
    options: ProductOption[];
    salePriceCents: number | null;
    saleStartsAt: string | null;
    saleEndsAt: string | null;
    saleShippingCents: number | null;
    saleEnabled: boolean;
    launchAt: string | null;
  };
};

/**
 * The one lookup `/api/checkout` calls. Never trust a client-submitted price:
 * this returns the server-side price/currency/tax_code/product status for
 * each requested variant id, batched in a single query.
 */
export async function getVariantsForCheckout(
  variantIds: string[],
): Promise<CheckoutVariant[]> {
  assertServiceRoleConfigured();

  if (variantIds.length === 0) return [];

  const { data, error } = await getSupabaseAdmin()
    .from("product_variants")
    .select(
      `id, product_id, option_values, price_cents, products (id, name, slug, status, sold, currency, shipping_cents, tax_code, weight_oz, options, sale_price_cents, sale_starts_at, sale_ends_at, sale_shipping_cents, sale_enabled, launch_at)`,
    )
    .in("id", variantIds);

  if (error) fail("load variants for checkout", error);

  type JoinedRow = {
    id: string;
    product_id: string;
    option_values: unknown;
    price_cents: number;
    products: {
      id: string;
      name: string;
      slug: string;
      status: string;
      sold: boolean;
      currency: string;
      shipping_cents: number;
      tax_code: string;
      weight_oz: number | null;
      options: unknown;
      sale_price_cents: number | null;
      sale_starts_at: string | null;
      sale_ends_at: string | null;
      sale_shipping_cents: number | null;
      sale_enabled: boolean | null;
      launch_at: string | null;
    } | null;
  };

  return (data as unknown as JoinedRow[])
    .filter((row): row is JoinedRow & { products: NonNullable<JoinedRow["products"]> } =>
      row.products !== null,
    )
    .map((row) => ({
      variantId: row.id,
      productId: row.product_id,
      optionValues:
        row.option_values && typeof row.option_values === "object"
          ? (row.option_values as Record<string, string>)
          : {},
      priceCents: row.price_cents,
      product: {
        id: row.products.id,
        name: row.products.name,
        slug: row.products.slug,
        status: isProductStatus(row.products.status) ? row.products.status : "draft",
        sold: row.products.sold,
        currency: row.products.currency,
        shippingCents: row.products.shipping_cents,
        taxCode: row.products.tax_code,
        weightOz: row.products.weight_oz,
        salePriceCents: row.products.sale_price_cents,
        saleStartsAt: row.products.sale_starts_at,
        saleEndsAt: row.products.sale_ends_at,
        saleShippingCents: row.products.sale_shipping_cents,
        saleEnabled: row.products.sale_enabled ?? true,
        launchAt: row.products.launch_at,
        options: Array.isArray(row.products.options)
          ? (row.products.options as ProductOption[])
          : [],
      },
    }));
}


export type NextDrop = { id: string; name: string; slug: string; launchAt: string; image: ProductImage | null };

/**
 * The soonest upcoming drop (an active product whose launch date is still in
 * the future), for the homepage section and the countdown banner. Null when
 * nothing is coming. Light query: it runs on every storefront page when the
 * banner countdown is on.
 */
export async function getNextDrop(): Promise<NextDrop | null> {
  assertServiceRoleConfigured();
  const { data, error } = await getSupabaseAdmin()
    .from("products")
    .select("id, name, slug, launch_at, images")
    .eq("status", "active")
    .gt("launch_at", new Date().toISOString())
    .order("launch_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as { id: string; name: string; slug: string; launch_at: string; images: unknown };
  const images = Array.isArray(row.images) ? (row.images as ProductImage[]) : [];
  const cover =
    [...images].sort((a, b) => a.position - b.position).find((image) => !isVideoUrl(image.url)) ?? null;
  return { id: row.id, name: row.name, slug: row.slug, launchAt: row.launch_at, image: cover };
}

export type DeleteImpact = { orders: number; reviews: number; waitlist: number };

/**
 * What deleting a product takes with it, for the confirmation in the editor.
 * Orders are only counted: each keeps its own copy of the items it bought
 * (name, size, price), so order history isn't affected.
 */
export async function productDeleteImpact(id: string): Promise<DeleteImpact> {
  assertServiceRoleConfigured();
  const db = getSupabaseAdmin();
  const [orders, reviews, waitlist] = await Promise.all([
    // jsonb containment: orders whose items array has a line for this product.
    db
      .from("orders")
      .select("id", { count: "exact", head: true })
      .filter("items", "cs", JSON.stringify([{ productId: id }])),
    db.from("reviews").select("id", { count: "exact", head: true }).eq("product_id", id),
    db.from("product_waitlist").select("id", { count: "exact", head: true }).eq("product_id", id),
  ]);
  return { orders: orders.count ?? 0, reviews: reviews.count ?? 0, waitlist: waitlist.count ?? 0 };
}

/**
 * Permanently deletes a product. The database removes its sizes, reviews and
 * waitlist signups with it (on delete cascade) and un-pins it; its uploaded
 * photos and videos are removed from storage too. Past orders are untouched —
 * they hold their own copy of each item.
 */
export async function deleteProduct(id: string): Promise<void> {
  assertServiceRoleConfigured();
  const db = getSupabaseAdmin();

  const { error } = await db.from("products").delete().eq("id", id);
  if (error) fail("delete product", error);

  // After the row is gone, so a storage hiccup can never leave a live
  // product with missing photos. Leftover files are harmless.
  const folder = `products/${id}`;
  const { data: files } = await db.storage.from("images").list(folder, { limit: 1000 });
  const paths = (files ?? []).map((file) => `${folder}/${file.name}`);
  if (paths.length > 0) {
    const { error: removeError } = await db.storage.from("images").remove(paths);
    if (removeError) console.error("[products] product deleted but photos not removed", { id, message: removeError.message });
  }
}
