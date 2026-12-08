-- Wedding disposable camera: schema, limits and privacy rules.
-- Guests sign in anonymously (one identity per phone). The four viewers sign in by email.

-- ---------- Settings ----------
create table public.settings (
  id boolean primary key default true check (id), -- single row
  title text not null default '#AdiGotGauried',
  shot_limit int not null default 24 check (shot_limit between 1 and 500),
  unlock_at timestamptz not null default '2026-12-29 10:00:00+05:30'
);
insert into public.settings default values;

create table public.events (
  slug text primary key check (slug ~ '^[a-z0-9-]{1,40}$'),
  name text not null,
  sort int not null default 0,
  always_visible boolean not null default false -- for trial runs: viewers can see these before unlock
);
insert into public.events (slug, name, sort, always_visible) values
  ('mehendi', 'Mehendi', 1, false),
  ('sangeet', 'Sangeet', 2, false),
  ('wedding', 'Wedding', 3, false),
  ('trial',   'Trial run', 9, true);

create table public.viewers (
  email text primary key check (email = lower(email))
);

-- ---------- Photos ----------
create table public.photos (
  id uuid primary key,                                   -- generated on the phone, so retries are safe
  guest_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  guest_name text not null check (char_length(btrim(guest_name)) between 1 and 60),
  event text not null references public.events(slug),
  location text check (location is null or char_length(location) <= 60),
  note text check (note is null or char_length(note) <= 280),
  storage_path text not null unique,
  uploaded boolean not null default false,
  taken_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index photos_guest_event on public.photos (guest_id, event);
create index photos_event_taken on public.photos (event, taken_at);

-- ---------- Helpers ----------
create or replace function public.is_viewer() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.viewers v
    where v.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

create or replace function public.gallery_unlocked() returns boolean
language sql stable security definer set search_path = '' as $$
  select now() >= (select unlock_at from public.settings);
$$;

create or replace function public.can_view_event(e text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_viewer() and (
    public.gallery_unlocked()
    or exists (select 1 from public.events where slug = e and always_visible)
  );
$$;

-- Shots this phone has used for an event (guests can't read the photos table).
create or replace function public.my_shot_count(e text) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.photos where guest_id = auth.uid() and event = e;
$$;

-- Enforce the shot limit and lock down what a guest can set.
create or replace function public.photos_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  used int;
  lim int;
begin
  new.guest_id := auth.uid();
  new.uploaded := false;
  new.created_at := now();
  -- the phone records when the shot was taken; keep it sane
  if new.taken_at is null or new.taken_at > now() + interval '5 minutes'
     or new.taken_at < now() - interval '14 days' then
    new.taken_at := now();
  end if;
  new.storage_path := new.event || '/' || new.id::text || '.jpg';
  new.guest_name := btrim(new.guest_name);
  new.note := nullif(btrim(coalesce(new.note, '')), '');

  perform pg_advisory_xact_lock(hashtext(new.guest_id::text || new.event));
  select shot_limit into lim from public.settings;
  select count(*) into used from public.photos where guest_id = new.guest_id and event = new.event;
  if used >= lim then
    raise exception 'SHOT_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger photos_before_insert before insert on public.photos
  for each row execute function public.photos_before_insert();

-- Called after the image upload finishes.
create or replace function public.confirm_photo(photo_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.photos p set uploaded = true
  where p.id = photo_id and p.guest_id = auth.uid()
    and exists (select 1 from storage.objects o where o.bucket_id = 'photos' and o.name = p.storage_path);
end;
$$;

-- ---------- Row level security ----------
alter table public.settings enable row level security;
alter table public.events   enable row level security;
alter table public.viewers  enable row level security;
alter table public.photos   enable row level security;

create policy "anyone reads settings" on public.settings for select using (true);
create policy "anyone reads events"   on public.events   for select using (true);
create policy "viewers see viewers"   on public.viewers  for select to authenticated using (public.is_viewer());

create policy "guests add their own photos" on public.photos
  for insert to authenticated with check (guest_id = auth.uid());
create policy "viewers see developed photos" on public.photos
  for select to authenticated using (uploaded and public.can_view_event(event));
-- No update/delete policies: shots can't be edited or removed from the app.

revoke all on function public.my_shot_count(text) from public, anon;
grant execute on function public.my_shot_count(text) to authenticated;
revoke all on function public.confirm_photo(uuid) from public, anon;
revoke all on function public.photos_before_insert() from public, anon, authenticated;
grant execute on function public.confirm_photo(uuid) to authenticated;

-- ---------- Storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 10485760, array['image/jpeg']);

-- Storage policies call definer functions, because guests can't read public.photos directly.
create or replace function public.can_upload_photo(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.photos p
    where p.storage_path = path and p.guest_id = auth.uid() and not p.uploaded
  );
$$;

create or replace function public.can_view_photo(path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.photos p
    where p.storage_path = path and public.can_view_event(p.event)
  );
$$;

create policy "guests upload their reserved shot" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and public.can_upload_photo(name));

create policy "viewers read developed photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'photos' and public.can_view_photo(name));

-- Counts only, for the "still developing" screen. Viewers only; no photos are exposed.
create or replace function public.photo_tally()
returns table (event text, photos int, guests int)
language sql stable security definer set search_path = '' as $$
  select p.event, count(*)::int, count(distinct p.guest_id)::int
  from public.photos p
  where p.uploaded and public.is_viewer()
  group by p.event;
$$;
revoke all on function public.photo_tally() from public, anon;
grant execute on function public.photo_tally() to authenticated;
