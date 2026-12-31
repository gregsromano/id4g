-- Photos and a short video clip on customer reviews.
--
-- reviews.media is a list of {path, kind} objects, kind 'image' or 'video'
-- (up to 3 images and 1 video, enforced in submitReviewAction). path is the
-- object's key in the review-media bucket: '<orderId>/<productId>/<uuid>.<ext>'.
-- Existing reviews get an empty list, so nothing about them changes.
alter table reviews add column if not exists media jsonb not null default '[]'::jsonb;

-- Its own bucket rather than the product `images` bucket: customers upload
-- here (through one-file signed tokens minted only for a valid review link),
-- and iPhone video arrives as QuickTime .mov, which the product bucket
-- deliberately refuses. Public read so approved media can show on product
-- pages; object names are random UUIDs, and nothing links to a file until its
-- review is approved. Writes go only through signed tokens or the service
-- role, so no storage policies are needed.
--
-- 50MB matches the project's global upload ceiling and the product bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'review-media',
  'review-media',
  true,
  52428800, -- 50MB
  array['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/quicktime']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
