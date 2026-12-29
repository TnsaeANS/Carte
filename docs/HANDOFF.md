# Handoff: deploying Carte (state as of 2026-12-28)

Read this first, then `CLAUDE.md` and `docs/DEPLOY.md`.

## Goal

Put Carte on the web for free: **Vercel** (web app as static files + the API as one Vercel Function) + **Neon** (Postgres)
+ **Vercel Blob** (photos; Cloudinary was dropped because its dashboard was too slow for the user). GitHub Actions runs the checks. Local development stays on the Docker Postgres from
`docker-compose.yml`, so it works offline. The user first picked Render, then switched to Vercel (they already have an account).

## Where things stand

| Step | Status |
|---|---|
| Deploy pipeline, uploads, demo photos, homepage/footer work | Committed and on `main` (`dab1b9b`) |
| Vercel support + Vercel Blob photos | Merged to `main` 2026-12-29; 69 tests green, Vercel build served and smoke-tested locally |
| Neon database (Frankfurt) | Created by the user, migrated (10 tables), **empty, not seeded** |
| Vercel project | **Created by the user** (imported the repo). It showed no pages because `main` had no `vercel.json` yet; fixed by the merge, needs confirming |
| Vercel Blob | **Not set up.** The user creates a **Public** store in the project and connects it (adds `BLOB_READ_WRITE_TOKEN`). Uploads fail without it |

## How the Vercel build works

- `vercel.json`: framework "Other", install `pnpm install --frozen-lockfile`, build `pnpm vercel-build`.
- `pnpm vercel-build` = `pnpm build` (web) + `apps/api/scripts/build-vercel.ts`. That writes `.vercel/output` (Build Output API v3):
  - `static/`: the web app.
  - `functions/api.func`: `src/vercel.ts` bundled with esbuild into one ESM file, with a banner shimming `require` and `__dirname` for CJS dependencies. `NODE_ENV` is inlined as production. Runtime is `nodejs<build node major>.x`, region `fra1`.
  - `config.json`: `/api/*` → the function, then the filesystem, then `index.html`. Plus a daily cron at 04:00 UTC on `/api/cron/expire-trades`.
  - Migrations run only when `VERCEL_ENV=production`, against `config.migrationDatabaseUrl` (`DATABASE_URL_UNPOOLED`, or `DATABASE_URL` minus `-pooler`).
- `src/vercel.ts`: builds the Fastify app once per instance (`createDb(url, { serverless: true })` means max 1 connection, `prepare: false` for Neon's PgBouncer), then `app.server.emit("request", req, res)`.
- `GET /api/cron/expire-trades` (`jobs/expire-trades.ts`) needs `Authorization: Bearer $CRON_SECRET`. The test is in `trades.test.ts`.
  The Hobby plan allows crons only once a day; lazy expiry keeps trades correct (TRADE_RULES §7 updated).
- `pnpm --filter @tradecards/api serve:vercel` serves `.vercel/output` locally, mimicking Vercel's routing. CI's "Vercel build smoke test" job uses it.
- `render.yaml` was removed. The Dockerfile and its CI job stay as a fallback for long-running hosts.

## Not verified yet (check on the first real deploy)

- That Vercel picks up `.vercel/output` produced by the build command with framework "Other". It's the documented Build Output API path, but it was never tried on this project.
- That the function sees the original URL (`/api/items/...`) in `req.url` after the `dest: "/api"` route. If every API call 404s, this is why.
- A real upload to Vercel Blob. Ticket signing is checked against the SDK in tests, and the browser `put()` call has only been typechecked.
- Shrinking photos in the browser (`apps/web/src/api/upload.ts`) has never been tried in a real browser.
- The photo viewer and photo picker were never checked in a browser.

## Environment facts (this Windows machine)

- **`pnpm` is not on PATH.** Ask the user to run `corepack enable` once. Until then, put a `pnpm` shim and a `pnpm.cmd`
  shim (`@corepack pnpm %*`) on PATH: repo scripts call `pnpm` through cmd.exe.
- **`gh` is not logged in** (`gh auth login`), so PRs and CI runs can't be checked from here. Plain `git push` works.
- **Docker Desktop is off.** `.env` points at the Docker Postgres on **5433**, which holds the user's earlier local data.
- **Local PostgreSQL 17** (Windows, port 5432, `postgres`/`postgres`) has `carte_dev` (demo seed), `carte_ci_test` (tests wipe it)
  and `carte_vercel_smoke` (made for the Vercel smoke test; holds one test user "smoke"). All three can be dropped.
- Tests: `TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/carte_ci_test pnpm test`.
- `curl` to the internet needs `--ssl-no-revoke` here.

## Databases

| Database | Use | Notes |
|---|---|---|
| Docker Postgres, port 5433 (`.env`) | local dev, offline | user's old data |
| **Neon, AWS eu-central-1 (Frankfurt)** (`.env.neon`) | the live site | migrated, empty. Vercel gets the **pooled** string |
| Neon, ap-southeast-2 (Sydney) | **another app's database, not Carte's** | Don't touch it |

Both Neon passwords were pasted into an earlier chat. Recommend the user resets them (Neon → Settings → Roles), then
updates `.env.neon` and Vercel.

## Next steps, in order

1. Confirm the production deploy of `main` builds (needs `DATABASE_URL` for Production, or the build stops on purpose) and shows pages.
2. The user imports the repo in Vercel and sets `DATABASE_URL` (pooled) and `CRON_SECRET` for Production only, then connects a Public Blob store and redeploys.
3. Confirm `/api/health`, sign-up, a photo upload, the cron job listed, and the function in `fra1`.
4. Optional: seed the live database (`pnpm db:seed:neon`; demo users are public), a custom domain, and branch protection on `main`.

## Lessons from earlier sessions

- **Never wipe or reseed a database without checking it for real data and asking.** A `TRUNCATE` + reseed of `carte_dev`
  once deleted an account the user had just created.
- Don't point `pnpm dev` at Neon: local experiments would land in live data.
- Check a database's existing tables before migrating into it (the Sydney one belonged to another app).
