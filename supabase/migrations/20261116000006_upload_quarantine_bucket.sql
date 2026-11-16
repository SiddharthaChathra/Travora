-- Private quarantine bucket for direct browser uploads.
-- The server hands out one-time signed upload URLs scoped to <userId>/<uuid>.
-- Nothing here is publicly readable; /api/upload/finalize validates each file,
-- re-encodes images, moves it to the public `media` bucket and deletes the original.
-- Direct uploads bypass the ~4.5 MB request-body limit of serverless functions.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'uploads-pending',
  'uploads-pending',
  false,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'video/webm']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
