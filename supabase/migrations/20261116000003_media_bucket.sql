-- Public-read media bucket. Objects are written only by the server (service
-- role) after validation and EXIF stripping; storage.objects has no insert or
-- update policies for anon/authenticated, so browsers cannot upload directly.
-- Object paths are random UUIDs, so URLs are unguessable.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media',
  'media',
  true,
  52428800,
  array['image/webp', 'video/mp4', 'video/quicktime', 'video/webm']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
