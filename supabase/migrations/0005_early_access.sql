-- Early access: listed viewers (Ankur) see photos, notes and voice notes as they arrive.
-- Everyone else still waits for the unlock time in settings.
alter table public.viewers add column if not exists early_access boolean not null default false;
update public.viewers set early_access = true where email = 'ankurkalle@gmail.com';

create or replace function private.has_early_access()
returns boolean language sql stable security definer set search_path to ''
as $$
  select exists (
    select 1 from public.viewers v
    where v.early_access and v.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

create or replace function private.can_view_event(e text)
returns boolean language sql stable security definer set search_path to ''
as $$
  select public.is_viewer() and (
    private.gallery_unlocked()
    or private.has_early_access()
    or exists (select 1 from public.events where slug = e and always_visible)
  );
$$;
