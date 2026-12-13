# Gauri & Aditya 2026 disposable camera

A wedding "disposable camera" web app. Guests scan a QR card, type their name and get 24 shots per event
(mehendi, reception, wedding). Each event has its own QR codes. They can add a note to a shot and never see the photos again. Ankur, Bhuvi, Gauri
and Adi see everything in a private gallery after the unlock time (29 Dec 2026, 10:00 IST).

Live at **https://akalle92.github.io/Disposable-camera/** (GitHub Pages).

- `/` guest camera. QR links look like `/?e=mehendi&loc=Entrance`.
- `/gallery` the private "darkroom" (email sign-in link).
- `/qr` printable QR cards, four per A4 page.

## Setup

1. **Supabase**: run the files in `supabase/migrations/` in order (already applied to the `Disposable Camera` project).
2. **Auth settings** (Dashboard › Authentication):
   - Turn on **Anonymous sign-ins** (guests get a silent identity per phone).
   - Set **Site URL** to the deployed address and add `<site>/gallery` to redirect URLs.
   - Optional: custom SMTP so sign-in emails don't hit the built-in hourly limit.
3. **Viewers**: `insert into public.viewers (email) values ('a@x.com'), ('b@x.com');` (lower case).
4. **Env**: copy `.env.example` to `.env` and fill in the project URL and publishable key.
5. `npm install && npm run dev`.

## Deploy (GitHub Pages)

Every push to `main` builds and deploys through `.github/workflows/pages.yml`
(Settings › Pages › Source: **GitHub Actions**). The workflow builds for the `/<repo-name>/` sub-path and copies
`index.html` to `404.html` so `/gallery` and `/qr` work on reload.

## Changing things later

```sql
update public.settings set shot_limit = 24, unlock_at = '2026-12-29 10:00+05:30', title = 'Gauri & Aditya 2026';
```

For a trial run, use cards for the `trial` event: viewers can see trial photos before the unlock.

## How privacy works

- Guests can only insert. A database trigger enforces the shot limit per guest per event.
- Uploads are only accepted for a shot the same guest just reserved; no edits or deletes from the app.
- Photos and files are readable only by the emails in `viewers`, and only after `unlock_at`
  (trial photos excepted).
- Shots are saved on the phone first (IndexedDB) and sent in the background, so weak signal loses nothing.
