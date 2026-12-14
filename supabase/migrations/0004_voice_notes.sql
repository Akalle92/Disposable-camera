-- Voice notes: a guest can attach one short recording (up to 30 seconds) to a shot.
-- The recording lives in its own private bucket and follows the same rules as the photo:
-- only the guest who took the shot can add it, once, and only viewers see it after the unlock.

alter table public.photos
  add column voice_path text unique,
  add column voice_seconds smallint check (voice_seconds is null or voice_seconds between 1 and 30);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voices', 'voices', false, 2097152,
        array['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/aac', 'audio/x-m4a'])
on conflict (id) do nothing;

-- The only names a guest may upload for a shot: <event>/<photo id>.<ext>
create or replace function private.can_upload_voice(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.photos p
    where p.guest_id = auth.uid()
      and p.voice_path is null
      and path in (p.event || '/' || p.id::text || '.webm',
                   p.event || '/' || p.id::text || '.m4a',
                   p.event || '/' || p.id::text || '.ogg')
  );
$$;

create or replace function private.can_view_voice(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.photos p
    where p.voice_path = path and p.uploaded and private.can_view_event(p.event)
  );
$$;

revoke all on function private.can_upload_voice(text) from public, anon;
revoke all on function private.can_view_voice(text) from public, anon;
grant execute on function private.can_upload_voice(text) to authenticated;
grant execute on function private.can_view_voice(text) to authenticated;

create policy "guests upload a voice note for their shot" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'voices' and private.can_upload_voice(name));

create policy "viewers hear developed voice notes" on storage.objects
  for select to authenticated
  using (bucket_id = 'voices' and private.can_view_voice(name));

-- Called after the recording upload finishes. One voice note per shot; it can't be replaced.
create or replace function public.set_photo_voice(photo_id uuid, path text, secs int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare found boolean;
begin
  update public.photos p
     set voice_path = path,
         voice_seconds = least(greatest(coalesce(secs, 1), 1), 30)
   where p.id = photo_id
     and p.guest_id = auth.uid()
     and p.voice_path is null
     and path in (p.event || '/' || p.id::text || '.webm',
                  p.event || '/' || p.id::text || '.m4a',
                  p.event || '/' || p.id::text || '.ogg')
     and exists (select 1 from storage.objects o where o.bucket_id = 'voices' and o.name = path);
  get diagnostics found = row_count;
  return found;
end;
$$;
revoke all on function public.set_photo_voice(uuid, text, int) from public, anon;
grant execute on function public.set_photo_voice(uuid, text, int) to authenticated;

-- Guests can't set these columns directly when they add a shot.
create or replace function private.photos_clear_voice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.voice_path := null;
  new.voice_seconds := null;
  return new;
end;
$$;
revoke all on function private.photos_clear_voice() from public, anon, authenticated;
create trigger photos_clear_voice before insert on public.photos
  for each row execute function private.photos_clear_voice();
