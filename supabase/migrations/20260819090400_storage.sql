-- ===========================================================================
-- Storage buckets and policies.
--
-- Mirrors src/lib/validation/upload.ts. The limits are declared twice on
-- purpose: the application rejects a bad upload with a translated message, and
-- Storage rejects it again even if the application is bypassed entirely.
--
-- Object paths always start with the owner's uuid. The policies below compare
-- that first path segment with auth.uid(), which is what makes it impossible to
-- write into — or enumerate — another person's folder.
-- ===========================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'avatars',
    'avatars',
    true,
    2097152, -- 2 MB
    array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
  ),
  (
    'impact-media',
    'impact-media',
    false,
    8388608, -- 8 MB
    array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
  )
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- avatars — public read, owner-only write
-- ---------------------------------------------------------------------------
create policy "avatars: public read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'avatars');

create policy "avatars: owner uploads into own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "avatars: owner replaces own object"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "avatars: owner deletes own object"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ---------------------------------------------------------------------------
-- impact-media — private.
--
-- Only the owner can read an object directly. Everyone else receives a
-- short-lived signed URL issued server-side *after* an authorization check
-- against the parent story's visibility, so media can never be more public
-- than the story it belongs to.
-- ---------------------------------------------------------------------------
create policy "impact-media: owner reads own object"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'impact-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "impact-media: owner uploads into own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'impact-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "impact-media: owner replaces own object"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'impact-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'impact-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "impact-media: owner deletes own object"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'impact-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
