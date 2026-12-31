-- Reviews of custom pieces that aren't products on the store.
--
-- Greg adds a sale by hand with a "custom item" line (just a name). That line
-- lives in orders.items with its own random id and custom = true. Its review
-- has no product: product_id is null and custom_item_id / custom_item_name
-- say which line of the order it reviews. Such reviews show on the /reviews
-- page only, never on a product page or in a product's schema.
alter table reviews alter column product_id drop not null;
alter table reviews add column if not exists custom_item_id uuid;
alter table reviews add column if not exists custom_item_name text;

alter table reviews drop constraint if exists reviews_product_or_custom_item;
alter table reviews add constraint reviews_product_or_custom_item check (
  product_id is not null or (custom_item_id is not null and custom_item_name is not null)
);

-- One review per custom line per order, like reviews_one_per_order_product
-- does for products (which can't catch these: their product_id is null).
create unique index if not exists reviews_one_per_order_custom_item
  on reviews (order_id, custom_item_id)
  where custom_item_id is not null;

-- The /reviews page lists every approved review, newest first.
create index if not exists reviews_status_created on reviews (status, created_at desc);
