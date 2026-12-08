-- Keep policy helpers out of the public API (applied 8 Dec 2026).
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.gallery_unlocked() returns boolean
language sql stable security definer set search_path = '' as $$
  select now() >= (select unlock_at from public.settings);
$$;

create or replace function private.can_view_event(e text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_viewer() and (
    private.gallery_unlocked()
    or exists (select 1 from public.events where slug = e and always_visible)
  );
$$;

create or replace function private.can_upload_photo(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.photos p
    where p.storage_path = path and p.guest_id = auth.uid() and not p.uploaded
  );
$$;

create or replace function private.can_view_photo(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.photos p
    where p.storage_path = path and private.can_view_event(p.event)
  );
$$;

revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

alter policy "viewers see developed photos" on public.photos
  using (uploaded and private.can_view_event(event));
alter policy "guests upload their reserved shot" on storage.objects
  with check (bucket_id = 'photos' and private.can_upload_photo(name));
alter policy "viewers read developed photos" on storage.objects
  using (bucket_id = 'photos' and private.can_view_photo(name));

revoke all on function public.can_view_photo(text) from public, anon, authenticated;
revoke all on function public.can_upload_photo(text) from public, anon, authenticated;
revoke all on function public.can_view_event(text) from public, anon, authenticated;
revoke all on function public.gallery_unlocked() from public, anon, authenticated;

revoke all on function public.is_viewer() from public, anon;
grant execute on function public.is_viewer() to authenticated;
