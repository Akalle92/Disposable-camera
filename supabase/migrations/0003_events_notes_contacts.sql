-- Events are mehendi, reception and wedding (sangeet is dropped; it had no photos).
insert into public.events (slug, name, sort, always_visible) values ('reception', 'Reception', 2, false)
  on conflict (slug) do update set name = excluded.name, sort = excluded.sort;
update public.events set sort = 1 where slug = 'mehendi';
update public.events set sort = 3 where slug = 'wedding';
delete from public.events where slug = 'sangeet' and not exists (select 1 from public.photos where event = 'sangeet');

-- A note is optional and can be added after the shot is sent.
create or replace function public.set_photo_note(photo_id uuid, n text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare found boolean;
begin
  update public.photos
     set note = nullif(left(btrim(n), 280), '')
   where id = photo_id and guest_id = auth.uid();
  get diagnostics found = row_count;
  return found;
end;
$$;
revoke all on function public.set_photo_note(uuid, text) from public, anon;
grant execute on function public.set_photo_note(uuid, text) to authenticated;

-- Guests who finish their roll can leave an email or WhatsApp number for the curated photos.
create table public.guest_contacts (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  guest_name text not null check (char_length(btrim(guest_name)) between 1 and 60),
  email text check (email is null or (email = lower(email) and char_length(email) <= 120 and email like '%_@_%._%')),
  whatsapp text check (whatsapp is null or whatsapp ~ '^\+?[0-9]{8,15}$'),
  created_at timestamptz not null default now(),
  check (email is not null or whatsapp is not null)
);
alter table public.guest_contacts enable row level security;
create policy "guests leave their own contact" on public.guest_contacts
  for insert to authenticated with check (guest_id = auth.uid());
create policy "viewers see guest contacts" on public.guest_contacts
  for select to authenticated using (public.is_viewer());
revoke all on public.guest_contacts from anon;
