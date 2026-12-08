"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { requireAdmin } from "@/lib/admin-dal";
import { setDropCountdown, type DropCountdownSpot } from "@/lib/settings";
import { parseCardFit } from "@/lib/card-fit";
import { getSupabaseAdmin } from "@/lib/supabase";
import { pingIndexNow } from "@/lib/indexnow";
import { cartesianCombinations, parseOptionsText, PRODUCT_CATEGORIES } from "@/lib/product-options";
import {
  appendProductImages,
  createProduct,
  deleteProduct,
  getProductWithVariants,
  removeProductImage,
  reorderProducts,
  replaceVariants,
  setCoverImage,
  setProductImages,
  setProductPriceEverywhere,
  setProductSaleEnabled,
  setProductSold,
  setProductStatus,
  setVideoPoster,
  updateProduct,
  variantOptionKey,
  type DesiredVariant,
  type ProductFilter,
  type ProductStatus,
} from "@/lib/products";

/**
 * Server actions for the admin product catalog.
 *
 * Every action calls `requireAdmin()` first — a page-level session check does
 * NOT cover these: server actions are reachable by direct POST no matter which
 * page declared them (see admin/actions.ts for the same note).
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const MAX_NAME_LENGTH = 200;
// Generous headroom over the plain-text era's limit: this now stores HTML
// from the rich-text editor, and tag markup adds real overhead per character
// of visible text.
const MAX_DESCRIPTION_LENGTH = 20000;
const MAX_IMAGE_ALT_LENGTH = 200;
// Search engines truncate well before these, but the cap is about storing
// something sane, not about enforcing the display limit — the editor shows a
// live counter with the recommended length instead.
const MAX_META_TITLE_LENGTH = 200;
const MAX_META_DESCRIPTION_LENGTH = 400;
/** Material / fit / care / made-in: one line each on the product page. */
const MAX_DETAIL_LENGTH = 200;
// Per-file size ceilings (8MB image / 50MB video) live in AddImageTile, not
// here: the file never reaches this server any more — it goes browser ->
// Supabase with a signed token — so the only checks that can actually stop an
// oversized upload are the client's, for a friendly message, and the bucket's
// own file_size_limit, which is what truly enforces it (20260919000001).
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
// MP4 only. An iPhone .mov is usually HEVC, which Chrome on Android and most
// Windows browsers will not play — it would upload fine and look correct to
// an admin on a Mac while showing a black box to real customers, and there is
// no transcoding step here to normalize it.
const ALLOWED_VIDEO_TYPES = new Set(["video/mp4"]);

const EXTENSION_BY_TYPE: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "video/mp4": "mp4",
};

function requireId(formData: FormData): string {
  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) throw new Error("Invalid product id");
  return id;
}

function optionalText(value: FormDataEntryValue | null, maxLength: number) {
  const text = String(value ?? "").trim();
  if (text.length === 0) return null;
  return text.slice(0, maxLength);
}

/** Dollars-as-typed ("49.00") -> integer cents. Null if not a valid non-negative amount. */
function parsePriceDollars(value: FormDataEntryValue | null): number | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const dollars = Number(text);
  if (!Number.isFinite(dollars) || dollars < 0) return null;
  return Math.round(dollars * 100);
}

/**
 * An ISO timestamp from SaleFields' hidden inputs. The browser converts the
 * date/time Greg typed into an exact moment before submitting (a bare
 * datetime-local value would be read as UTC on Vercel), so this only has to
 * parse it. Blank -> null; anything unparseable is rejected.
 */
function parseIsoTimestamp(value: FormDataEntryValue | null): string | null | "invalid" {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? "invalid" : new Date(ms).toISOString();
}

/** Stripe refuses a charge under $0.50. */
const MIN_SALE_PRICE_CENTS = 50;

/**
 * The sale fields from the product editor. A blank sale price clears the
 * whole sale, dates included, so a removed sale can't linger half-set.
 * SaleFields validates all of this in the browser first; these throws are
 * the backstop for a request that skipped it.
 */
function parseSale(formData: FormData, regularCents: number) {
  const salePriceCents = parsePriceDollars(formData.get("sale_price"));
  if (salePriceCents === null) {
    return { salePriceCents: null, saleStartsAt: null, saleEndsAt: null, saleShippingCents: null };
  }
  if (salePriceCents < MIN_SALE_PRICE_CENTS) throw new Error("Sale price must be at least $0.50");
  if (salePriceCents >= regularCents) throw new Error("Sale price must be below the base price");

  const saleStartsAt = parseIsoTimestamp(formData.get("sale_starts_at"));
  const saleEndsAt = parseIsoTimestamp(formData.get("sale_ends_at"));
  if (saleStartsAt === "invalid" || saleEndsAt === "invalid") throw new Error("Invalid sale date");
  if (saleStartsAt && saleEndsAt && Date.parse(saleEndsAt) <= Date.parse(saleStartsAt)) {
    throw new Error("Sale must end after it starts");
  }

  // Blank = normal shipping during the sale; parsePriceDollars rejects negatives.
  const saleShippingText = String(formData.get("sale_shipping") ?? "").trim();
  const saleShippingCents = parsePriceDollars(saleShippingText);
  if (saleShippingText && saleShippingCents === null) throw new Error("Invalid sale shipping");

  return { salePriceCents, saleStartsAt, saleEndsAt, saleShippingCents };
}

function parseOptionalInt(value: FormDataEntryValue | null): number | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

/** Drops anything not in the fixed list (e.g. a forged POST) rather than throwing. */
function optionalCategory(formData: FormData): string | null {
  const value = String(formData.get("category") ?? "").trim();
  if (!value) return null;
  return (PRODUCT_CATEGORIES as readonly string[]).includes(value) ? value : null;
}

function revalidateProduct(id?: string, slug?: string) {
  revalidatePath("/admin/products");
  if (id) revalidatePath(`/admin/products/${id}`);
  revalidatePath("/");
  if (slug) {
    revalidatePath(`/products/${slug}`);
    // Tell Bing the product page changed (and the AI summary that lists it).
    // after(), so the save isn't slowed down; it still runs to completion on
    // Vercel instead of being frozen once the response is sent.
    after(() => pingIndexNow([`/products/${slug}`, "/llms.txt"]));
  }
}

export type CreateProductResult = {
  ok: boolean;
  message: string;
};

/**
 * Creates the shell record only. Images and per-variant prices need a
 * productId to attach to, so this redirects straight to the edit page rather
 * than trying to do everything in one form.
 */
export async function createProductAction(
  _prev: CreateProductResult | null,
  formData: FormData,
): Promise<CreateProductResult> {
  await requireAdmin();

  const name = optionalText(formData.get("name"), MAX_NAME_LENGTH);
  const slug = optionalText(formData.get("slug"), 200)?.toLowerCase() ?? null;
  const priceCents = parsePriceDollars(formData.get("price"));

  if (!name) return { ok: false, message: "Name is required." };
  if (!slug || !SLUG_RE.test(slug)) {
    return {
      ok: false,
      message: "Slug is required and must be lowercase letters, numbers, and hyphens only.",
    };
  }
  if (priceCents === null) {
    return { ok: false, message: "Enter a valid, non-negative price." };
  }

  const options = parseOptionsText(String(formData.get("options") ?? ""));
  const shippingCents = parsePriceDollars(formData.get("shipping")) ?? 0;
  const weightOz = parseOptionalInt(formData.get("weight_oz"));
  const taxCode = optionalText(formData.get("tax_code"), 60) ?? "txcd_30011000";
  const description = optionalText(formData.get("description"), MAX_DESCRIPTION_LENGTH);
  const category = optionalCategory(formData);

  let id: string;
  try {
    id = await createProduct({
      slug,
      name,
      description,
      priceCents,
      currency: "usd",
      shippingCents,
      weightOz,
      taxCode,
      category,
      options,
    });
  } catch {
    // The most likely cause here is a duplicate slug (unique constraint);
    // createProduct()'s fail() helper already logged the real DB error.
    return { ok: false, message: "Could not create product — is that slug already in use?" };
  }

  // Seed one variant per option combination at the base price, so the
  // product is immediately sellable without a second trip through the form.
  const combos = cartesianCombinations(options);
  if (combos.length > 0) {
    await replaceVariants(
      id,
      combos.map((optionValues) => ({ optionValues, priceCents })),
    );
  } else {
    await replaceVariants(id, [{ optionValues: {}, priceCents }]);
  }

  revalidateProduct(id, slug);
  redirect(`/admin/products/${id}`);
}

export async function saveProductDetails(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = requireId(formData);

  const name = optionalText(formData.get("name"), MAX_NAME_LENGTH);
  const slug = optionalText(formData.get("slug"), 200)?.toLowerCase() ?? null;
  const priceCents = parsePriceDollars(formData.get("price"));

  if (!name) throw new Error("Name is required");
  if (!slug || !SLUG_RE.test(slug)) throw new Error("Invalid slug");
  if (priceCents === null) throw new Error("Invalid price");

  const shippingCents = parsePriceDollars(formData.get("shipping")) ?? 0;
  const weightOz = parseOptionalInt(formData.get("weight_oz"));
  const taxCode = optionalText(formData.get("tax_code"), 60) ?? "txcd_30011000";
  const description = optionalText(formData.get("description"), MAX_DESCRIPTION_LENGTH);
  const category = optionalCategory(formData);
  // Blank fields stay NULL rather than becoming "", so generateMetadata's
  // "no override -> derive from name/description" fallback keeps working.
  const metaTitle = optionalText(formData.get("meta_title"), MAX_META_TITLE_LENGTH);
  const metaDescription = optionalText(
    formData.get("meta_description"),
    MAX_META_DESCRIPTION_LENGTH,
  );

  // Drop date and edition size (DropFields). Blank clears either.
  const launchAt = parseIsoTimestamp(formData.get("launch_at"));
  if (launchAt === "invalid") throw new Error("Invalid launch date");
  const editionSize = parseOptionalInt(formData.get("edition_size"));

  // Product facts (DetailsFields). Blank stays NULL, so the line is left off
  // the product page instead of showing an empty "Material:".
  const material = optionalText(formData.get("material"), MAX_DETAIL_LENGTH);
  const fit = optionalText(formData.get("fit"), MAX_DETAIL_LENGTH);
  const care = optionalText(formData.get("care"), MAX_DETAIL_LENGTH);
  const madeIn = optionalText(formData.get("made_in"), MAX_DETAIL_LENGTH);

  await updateProduct(id, {
    material,
    fit,
    care,
    madeIn,
    name,
    slug,
    description,
    launchAt,
    editionSize: editionSize && editionSize > 0 ? editionSize : null,
    priceCents,
    shippingCents,
    weightOz,
    taxCode,
    category,
    metaTitle,
    metaDescription,
    ...parseSale(formData, priceCents),
  });

  // Image labels and drag order live in the same form (no separate save
  // button for them — see image_url/image_alt pairs in the edit page), so
  // persist them here too. FormData.getAll() preserves DOM order, which is
  // exactly the order the admin left the images in.
  const imageUrls = formData.getAll("image_url").map(String);
  const imageAlts = formData.getAll("image_alt").map((v) => String(v ?? "").trim());
  if (imageUrls.length > 0) {
    await setProductImages(
      id,
      imageUrls.map((url, i) => ({ url, alt: (imageAlts[i] ?? "").slice(0, MAX_IMAGE_ALT_LENGTH) })),
    );
  }

  // Options/variants live in this same form too — see SizeOptionsField's
  // hidden "options" input — so the one Save button persists the size
  // picker instead of silently leaving it unsaved until a second button
  // is clicked. Existing combos keep their current price (and their id, so
  // cart lines / historical orders referencing them stay valid); brand-new
  // combos start at the product's base price; removed combos are deleted.
  if (formData.has("options")) {
    const options = parseOptionsText(String(formData.get("options") ?? ""));
    const product = await getProductWithVariants(id);
    if (!product) throw new Error("Product not found");

    const existingByKey = new Map(product.variants.map((v) => [v.optionKey, v]));
    const combos = cartesianCombinations(options);
    const desired: DesiredVariant[] =
      combos.length > 0
        ? combos.map((optionValues) => {
            const key = variantOptionKey(optionValues);
            const existing = existingByKey.get(key);
            return { optionValues, priceCents: existing?.priceCents ?? priceCents };
          })
        : [{ optionValues: {}, priceCents }];

    await updateProduct(id, { options });
    await replaceVariants(id, desired);
  }

  revalidateProduct(id, slug);
}

/** Bulk price update for the existing variant table — one field per variant id. */
export async function saveVariantPrices(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = requireId(formData);

  const product = await getProductWithVariants(id);
  if (!product) throw new Error("Product not found");

  const desired: DesiredVariant[] = product.variants.map((variant) => {
    const priceCents = parsePriceDollars(formData.get(`price_${variant.id}`)) ?? variant.priceCents;
    const sku = optionalText(formData.get(`sku_${variant.id}`), 100);
    return { optionValues: variant.optionValues, priceCents, sku };
  });

  await replaceVariants(id, desired);
  revalidateProduct(id, product.slug);
}

export type UploadImagesResult = {
  ok: boolean;
  message: string;
};

export type SignedUploadResult =
  | { ok: true; path: string; token: string; publicUrl: string }
  | { ok: false; message: string };

/**
 * Mint a one-file signed upload token so the BROWSER can PUT straight to
 * Supabase Storage, never routing the bytes through a server action.
 *
 * This exists because of a hard platform ceiling, not a preference:
 * **Vercel caps a function's request body at 4.5MB** and returns 413
 * FUNCTION_PAYLOAD_TOO_LARGE above it. That limit is infrastructure-level and
 * cannot be raised by config — `serverActions.bodySizeLimit` only ever lowers
 * the ceiling within it, so a larger value there is fiction in production. Any
 * video worth uploading is far past 4.5MB, so `uploadProductImages` (which
 * receives the file itself) can never carry one on Vercel.
 *
 * Only the short-lived token crosses the function boundary here, so the
 * request stays kilobytes regardless of file size. The admin gate still
 * applies: requireAdmin() runs before a token is issued, and the token is
 * scoped to one exact path that this action chooses — the client never names
 * its own destination, so it cannot write anywhere else in the bucket.
 *
 * Size and type are NOT enforceable here (there is no file to inspect yet).
 * The bucket's own allowed_mime_types and file_size_limit are what actually
 * reject a bad upload, server-side, at the moment of the PUT.
 */
export async function createProductUploadUrl(
  productId: string,
  contentType: string,
): Promise<SignedUploadResult> {
  await requireAdmin();
  if (!UUID_RE.test(productId)) return { ok: false, message: "Invalid product id" };

  const isVideo = ALLOWED_VIDEO_TYPES.has(contentType);
  if (!isVideo && !ALLOWED_IMAGE_TYPES.has(contentType)) {
    return { ok: false, message: "Only PNG, JPEG, WEBP images or MP4 video are allowed." };
  }

  const ext = EXTENSION_BY_TYPE[contentType];
  const path = `products/${productId}/${crypto.randomUUID()}.${ext}`;

  const { data, error } = await getSupabaseAdmin()
    .storage.from("images")
    .createSignedUploadUrl(path);

  if (error || !data) {
    return { ok: false, message: `Could not start upload (${error?.message ?? "unknown"}).` };
  }

  const { data: pub } = getSupabaseAdmin().storage.from("images").getPublicUrl(path);
  return { ok: true, path: data.path, token: data.token, publicUrl: pub.publicUrl };
}

type VerifiedUpload = { ok: true; publicUrl: string } | { ok: false; message: string };

/**
 * Confirms a file the browser already PUT to storage actually landed there,
 * rather than trusting the client's word: the signed PUT happens outside
 * this server's sight, so a failed or spoofed upload would otherwise leave a
 * product row pointing at a 404 — which renders as a broken tile on the live
 * storefront (or, for a poster, silently fails to replace the video's frame).
 */
async function verifyProductUpload(productId: string, path: string): Promise<VerifiedUpload> {
  // The path must be the one we handed out for THIS product — never a
  // client-supplied path pointing at another product's folder.
  if (!path.startsWith(`products/${productId}/`)) {
    return { ok: false, message: "Invalid upload path." };
  }

  const slash = path.lastIndexOf("/");
  const { data: listed, error: listError } = await getSupabaseAdmin()
    .storage.from("images")
    .list(path.slice(0, slash), { search: path.slice(slash + 1), limit: 1 });

  if (listError) return { ok: false, message: `Could not verify upload (${listError.message}).` };
  if (!listed || listed.length === 0) {
    return { ok: false, message: "Upload did not complete — nothing was stored." };
  }

  const { data: pub } = getSupabaseAdmin().storage.from("images").getPublicUrl(path);
  return { ok: true, publicUrl: pub.publicUrl };
}

export async function attachProductUpload(
  productId: string,
  path: string,
  alt: string,
  /** Measured in the browser before upload (AddImageTile); validated, never trusted as-is. */
  cardFit?: unknown,
): Promise<UploadImagesResult> {
  await requireAdmin();
  if (!UUID_RE.test(productId)) return { ok: false, message: "Invalid product id" };

  const verified = await verifyProductUpload(productId, path);
  if (!verified.ok) return verified;

  const fit = parseCardFit(cardFit);
  await appendProductImages(productId, [
    {
      url: verified.publicUrl,
      alt: alt.slice(0, MAX_IMAGE_ALT_LENGTH),
      ...(fit ? { cardFit: fit } : {}),
    },
  ]);
  revalidateProduct(productId);

  return { ok: true, message: "Uploaded." };
}

/**
 * Attaches a poster image to one video entry — either a frame the admin
 * captured client-side from the video itself, or a separate image they
 * uploaded, both of which already went through the same signed-URL path as
 * any other upload (see createProductUploadUrl/AddImageTile). `videoUrl`
 * identifies which gallery entry the poster belongs to; it is matched
 * against the product's own stored images rather than trusted blindly, so a
 * stale or forged url just does nothing instead of attaching to the wrong
 * entry (setVideoPoster's .map is a no-op when nothing matches).
 */
export async function attachVideoPosterAction(
  productId: string,
  videoUrl: string,
  path: string,
): Promise<UploadImagesResult> {
  await requireAdmin();
  if (!UUID_RE.test(productId)) return { ok: false, message: "Invalid product id" };

  const verified = await verifyProductUpload(productId, path);
  if (!verified.ok) return verified;

  await setVideoPoster(productId, videoUrl, verified.publicUrl);
  revalidateProduct(productId);

  return { ok: true, message: "Thumbnail set." };
}

export async function clearVideoPosterAction(productId: string, videoUrl: string): Promise<void> {
  await requireAdmin();
  if (!UUID_RE.test(productId)) throw new Error("Invalid product id");

  await setVideoPoster(productId, videoUrl, null);
  revalidateProduct(productId);
}

/**
 * The image url arrives as a BOUND argument, not a form field, for both of
 * these: React replaces a submit button's `name` with its own $ACTION_ID_…
 * when that button carries a `formAction` server action, so name/value never
 * survives the round trip. The product id still comes from the form, where a
 * hidden input carries it.
 */
export async function removeProductImageAction(url: string, formData: FormData): Promise<void> {
  await requireAdmin();
  const id = requireId(formData);
  if (!url) throw new Error("Missing image url");

  await removeProductImage(id, url);
  revalidateProduct(id);
}

export async function setCoverImageAction(url: string, formData: FormData): Promise<void> {
  await requireAdmin();
  const id = requireId(formData);
  if (!url) throw new Error("Missing image url");

  await setCoverImage(id, url);
  revalidateProduct(id);
}

function requireStatus(formData: FormData): ProductStatus {
  const status = String(formData.get("status") ?? "");
  if (status !== "draft" && status !== "active" && status !== "archived") {
    throw new Error("Invalid status");
  }
  return status;
}

export async function setProductStatusAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = requireId(formData);
  const status = requireStatus(formData);

  await setProductStatus(id, status);
  revalidateProduct(id);
}

/**
 * The Sale section's on/off switch. Called directly (not via the details
 * form) so it takes effect the moment it's flipped and never rides along
 * with — or gets overwritten by — the main Save.
 */
export async function setProductSaleEnabledAction(
  id: string,
  enabled: boolean,
): Promise<{ error: string } | { ok: true }> {
  await requireAdmin();
  if (typeof id !== "string" || !id) return { error: "Missing product." };

  try {
    await setProductSaleEnabled(id, enabled);
  } catch {
    return { error: "Could not save that. Try again." };
  }

  revalidateProduct(id);
  // Sale prices show on every storefront listing, not just "/".
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * The Sale switch flipped ON: saves the sale price, sale shipping and dates
 * currently typed in the Sale section and switches the sale on, in one step
 * — so the switch works without pressing the main Save first. Validated
 * exactly like Save (parseSale).
 */
export async function turnOnProductSaleAction(
  id: string,
  draft: { price: string; shipping: string; startsAt: string; endsAt: string },
): Promise<{ error: string } | { ok: true }> {
  await requireAdmin();
  if (typeof id !== "string" || !id) return { error: "Missing product." };
  if (!String(draft.price ?? "").trim()) return { error: "Enter a sale price first." };

  const product = await getProductWithVariants(id);
  if (!product) return { error: "Product not found." };

  const formData = new FormData();
  formData.set("sale_price", String(draft.price ?? ""));
  formData.set("sale_shipping", String(draft.shipping ?? ""));
  formData.set("sale_starts_at", String(draft.startsAt ?? ""));
  formData.set("sale_ends_at", String(draft.endsAt ?? ""));

  try {
    const sale = parseSale(formData, product.priceCents);
    await updateProduct(id, sale);
    await setProductSaleEnabled(id, true);
  } catch (error) {
    return { error: error instanceof Error ? `${error.message}.` : "Could not save that." };
  }

  revalidateProduct(id, product.slug);
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * The products table's inline Price and Shipping edits. Price sets the base
 * price AND every size's price — the table shows variant prices, and those
 * are what Stripe charges — so a per-size price difference is flattened;
 * the table warns about that before saving.
 */
export async function updateProductMoneyAction(
  id: string,
  field: "price" | "shipping",
  dollars: string,
): Promise<{ error: string } | { ok: true; cents: number }> {
  await requireAdmin();
  if (typeof id !== "string" || !UUID_RE.test(id)) return { error: "Missing product." };
  if (field !== "price" && field !== "shipping") return { error: "Unknown field." };

  const cents = parsePriceDollars(dollars);
  if (cents === null) return { error: "Enter an amount like 49.99." };

  const product = await getProductWithVariants(id);
  if (!product) return { error: "Product not found." };

  try {
    if (field === "shipping") {
      await updateProduct(id, { shippingCents: cents });
    } else {
      if (cents < MIN_SALE_PRICE_CENTS) return { error: "Price must be at least $0.50." };
      // Same rule the editor's Save enforces (parseSale): a saved sale price
      // must stay below the regular price, even while the sale is ended or off.
      if (product.salePriceCents !== null && cents <= product.salePriceCents) {
        return {
          error: `Must be above the sale price (${(product.salePriceCents / 100).toFixed(2)}). Change the sale first.`,
        };
      }
      await setProductPriceEverywhere(id, cents);
    }
  } catch {
    return { error: "Could not save that. Try again." };
  }

  revalidateProduct(id, product.slug);
  revalidatePath("/", "layout");
  return { ok: true, cents };
}

export async function setProductSoldAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = requireId(formData);
  const sold = String(formData.get("sold") ?? "") === "true";

  await setProductSold(id, sold);
  revalidateProduct(id);
}

function isProductFilter(value: unknown): value is ProductFilter {
  return value === "active" || value === "draft" || value === "archived" || value === "all";
}

/**
 * Called directly from the products list's drag-and-drop handler (not bound
 * to a <form> — there's no form submission here, just a client callback), so
 * this takes plain arguments rather than FormData.
 */
export async function reorderProductsAction(
  ids: string[],
  filter: ProductFilter,
  category?: string,
): Promise<void> {
  await requireAdmin();
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string" || !UUID_RE.test(id))) {
    throw new Error("Invalid product ids");
  }
  if (!isProductFilter(filter)) throw new Error("Invalid filter");

  await reorderProducts(ids, filter, category);
  revalidatePath("/admin/products");
  revalidatePath("/");
}


export type DropCountdownState = { error: string } | { ok: true } | null;

/** One of the drop-countdown switches on the Products page. requireAdmin: see above. */
export async function setDropCountdownAction(
  spot: DropCountdownSpot,
  enabled: boolean,
): Promise<DropCountdownState> {
  await requireAdmin();
  if (spot !== "home" && spot !== "banner" && spot !== "card") return { error: "Unknown setting." };
  try {
    await setDropCountdown(spot, Boolean(enabled));
  } catch {
    return { error: "Could not save that. Try again." };
  }
  // The banner shows on every storefront page.
  revalidatePath("/", "layout");
  revalidatePath("/admin/products");
  return { ok: true };
}


/**
 * Permanently deletes a product (see deleteProduct). The editor makes the
 * admin type DELETE first; that's checked again here so a stray request
 * can't skip it.
 */
export async function deleteProductAction(id: string, confirmation: string): Promise<{ error: string } | void> {
  await requireAdmin();
  if (!UUID_RE.test(id)) return { error: "Unknown product." };
  if (confirmation.trim().toUpperCase() !== "DELETE") return { error: "Type DELETE to confirm." };
  try {
    await deleteProduct(id);
  } catch {
    return { error: "Could not delete the product. Try again." };
  }
  revalidatePath("/", "layout");
  revalidatePath("/admin/products");
  redirect("/admin/products");
}
