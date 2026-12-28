# Handoff: deploying Carte (state as of 2026-12-28)

Read this first, then `CLAUDE.md` and `docs/DEPLOY.md`. Nothing below is committed yet.

## Goal

Put Carte on the web for free: **Render** (one Docker web service; the API also serves the React app) + **Neon** (Postgres)
+ **Cloudinary** (photos), with **GitHub Actions** as the pipeline (Render deploys `main` only after CI passes).
Local development stays on the **Docker** Postgres from `docker-compose.yml`, so it works offline.

## Where things stand

| Step | Status |
|---|---|
| Code for deploy, uploads, photos | Done, tests green (62 passing), **not committed** |
| Neon database (Frankfurt) | Created by the user, migrated (10 tables), **empty, not seeded** |
| Commit + push to GitHub | **Waiting for the user's OK** (see "Decisions pending") |
| Render service | **Not created.** The user does this in the dashboard: New → Blueprint → repo → paste `DATABASE_URL` |
| Cloudinary | **Not set up.** Needed before real users upload photos on the live site |

## What was built in the last session (all uncommitted)

- **Deploy pipeline**: `render.yaml` (free Docker service, region frankfurt, `autoDeployTrigger: checksPass`,
  health check `/api/health`); `.github/workflows/ci.yml` gained a second job that builds the Docker image, boots it on an
  empty Postgres, curls the app/routes/a demo photo, and runs the seed. `Dockerfile` tweaked. Guide: `docs/DEPLOY.md`.
- **Neon fix**: `normalizeDatabaseUrl()` in `apps/api/src/db/client.ts` drops `channel_binding=...` from the URL
  (postgres.js would send it to the server as a setting and fail). Test: `apps/api/test/db-url.test.ts`.
- **Photo uploads** (`apps/api/src/modules/uploads/`): `GET /api/uploads/status` → `{ mode: "cloudinary" | "local" }`.
  - With `CLOUDINARY_URL`: `POST /api/uploads/sign` returns a signed ticket; the browser uploads straight to Cloudinary.
  - Without it: `POST /api/uploads/file` (raw body, jpeg/png/webp checked by magic bytes, 10 MB) saves to
    `apps/api/uploads/` (git-ignored, or `UPLOAD_DIR`), served at `GET /api/files/:name`. Fine locally; **Render's disk is
    wiped each deploy**, so production needs Cloudinary (the server logs a warning otherwise).
  - Shared: `imageUrlSchema` (http(s), `/api/files/<32 hex>.<ext>`, `/seed/<name>.jpg`), `UploadStatus`, `UploadTicket`,
    `MAX_UPLOAD_BYTES`. Tests: `apps/api/test/uploads.test.ts`.
- **Web**: `PhotoPicker.tsx` (upload from device, paste link, make cover, remove) replaces the image-URL textarea in
  `ItemFormPage.tsx`. `PhotoViewer.tsx` rewritten: whole photo (`object-fit: contain` on a blurred backdrop), ◀ ▶ arrows,
  sliding strip, swipe, ←/→ keys, dots, thumbnails. Card says "1 photo" not "1 photos". Styles at the photo-picker and
  photo-viewer blocks in `styles.css`.
- **Demo photos**: `apps/web/public/seed/` holds 20 real photos (CC0 / public domain / CC BY / CC BY-SA, credited in
  `seed/CREDITS.md`) plus close-up crops `<name>-2.jpg` and, for 11 items, `<name>-3.jpg`. `seed.ts` attaches every
  file that exists for an item. Two of Bob's items were renamed to fit their photos: "Castle Siege" → "Wooden Chess Set",
  "Storm Golem" → "Antique Card Deck"; a few descriptions were reworded to match photos.
- **Scripts**: `pnpm db:migrate:neon` / `pnpm db:seed:neon` read `.env.neon` (git-ignored; template `.env.neon.example`).
- Docs updated: README (Deploy), `docs/API.md` (uploads), `docs/DESIGN.md` (photos), `docs/ROADMAP.md` (upload item removed),
  `.env.example` (`CLOUDINARY_URL`).

**Not the last session's work, also uncommitted**: the user's own in-progress changes: `CardView.tsx`, `Footer.tsx`,
`HomePage.tsx`, `App.tsx`, parts of `styles.css` / `ItemCard.tsx` / `DESIGN.md`, and `docker-compose.yml` (port 5433).
Ask before committing these.

## Environment facts (this Windows machine)

- **`pnpm` is not on PATH.** Use `corepack pnpm ...`, or have the user run `corepack enable` once. Repo scripts call
  `pnpm` internally, so `corepack pnpm typecheck` fails unless pnpm is on PATH (a shim earlier worked around this).
- **Docker Desktop is off.** `.env` points at the Docker Postgres on **5433**, which holds the user's earlier local data
  (e.g. a user "alice"). Start Docker Desktop, `docker compose up -d`, then `pnpm dev` normally.
- **Local PostgreSQL 17** (installed on Windows, port 5432, user/password `postgres`) has two databases created last
  session: `carte_dev` (demo seed) and `carte_ci_test` (tests wipe it). Neither is needed once Docker runs; the user
  may want them dropped.
- Tests: `TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/carte_ci_test pnpm test` (or the Docker one).
- `curl` here needs `--ssl-no-revoke` (Windows certificate revocation check fails).
- Openverse allows only 10 anonymous searches a day; Wikimedia Commons API works. The photo-picking scripts lived in a
  temp folder and are gone.

## Databases

| Database | Use | Notes |
|---|---|---|
| Docker Postgres, port 5433 (`.env`) | local dev, offline | user's old data |
| **Neon, AWS eu-central-1 (Frankfurt)** (`.env.neon`) | the live site | migrated, empty. Use the **direct** host (no `-pooler`) |
| Neon, ap-southeast-2 (Sydney) | **another app's database, not Carte's** | Carte tables were added by mistake and then removed. Don't touch it |

Both Neon passwords were pasted into the last chat. Recommend the user resets them (Neon → Settings → Roles), then
updates `.env.neon` and Render.

## Decisions pending (ask the user)

1. **Commit and push to `main`?** Including or excluding their own unfinished homepage/footer/card-view changes.
   `gh` is not logged in; plain `git push` uses their git credentials.
2. **Seed the live database?** `pnpm db:seed:neon` adds 4 demo users (password `password123`, public) and their items.
   The seed refuses to run on a database that already has those users.
3. **Their own photos?** They asked about using local photos. Offered: they name a folder, we match photos to the 20 demo
   items and replace files in `apps/web/public/seed/` (same names). Remind them the photos become public.

## Next steps, in order

1. Get the answers above, commit, push. Watch the first CI run (the Docker smoke job has never run yet).
2. User creates the Render Blueprint and pastes `DATABASE_URL` (Frankfurt, direct). Confirm `https://<service>.onrender.com/api/health`.
3. User creates a Cloudinary account; add `CLOUDINARY_URL` in Render. Test one real upload (the Cloudinary path is
   covered by unit tests only, never tried against real Cloudinary).
4. Optional: UptimeRobot ping on `/api/health` every 10 min so the free service doesn't sleep.

## Not verified yet

- The new photo viewer and photo picker were not checked in a browser (typecheck/build pass; API paths tested).
- `autoDeployTrigger: checksPass` in `render.yaml` is from memory of Render's blueprint spec; confirm on first deploy
  that Render waits for CI.

## Lessons from last session

- **Never wipe or reseed a database without checking it for real data and asking.** A `TRUNCATE` + reseed of `carte_dev`
  deleted an account ("mural") the user had just created. It was not recoverable.
- Don't point `pnpm dev` at Neon: local experiments would land in live data.
- Check a database's existing tables before migrating into it (the Sydney one belonged to another app).
