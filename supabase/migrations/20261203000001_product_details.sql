-- Product facts for the "Details" list on the product page (AEO phase 2).
--
-- AI assistants and Google answer questions like "what is it made of?" and
-- "does it run small?" from facts on the page. The descriptions tell the
-- story but not these, so each is its own optional field, edited in the
-- product admin. Null or blank means the line is simply left out.
--
--   material: e.g. "100% cotton, heavyweight 6.5 oz"
--   fit:      e.g. "Oversized; size down for a regular fit"
--   care:     e.g. "Wash cold inside out; hang dry"
--   made_in:  e.g. "Hand-finished in Los Angeles, CA"
alter table products add column if not exists material text;
alter table products add column if not exists fit text;
alter table products add column if not exists care text;
alter table products add column if not exists made_in text;
