# Deploying Carte

Everything runs on free plans:

| Piece | Service | What it holds |
|---|---|---|
| App (API + web) | **Render**, one free Docker web service | `Dockerfile`, described by `render.yaml` |
| Database | **Neon** Postgres | users, items, trades |
| Photos | **Cloudinary** | uploaded item photos (the database only stores their URLs) |
| Pipeline | **GitHub Actions** | `.github/workflows/ci.yml` |

Free-plan limits change, so check each provider's pricing page. At the time of writing, roughly: Neon gives 0.5 GB of
storage and pauses the database when idle; Render's free service sleeps after 15 minutes without traffic and takes
30–60 s to wake; Cloudinary's free plan has a monthly credit allowance (storage + bandwidth + transformations) and a 10 MB per-image cap.

## Two databases

| | Database | Config |
|---|---|---|
| Local development (works offline) | Docker Postgres from `docker-compose.yml`, port 5433 | `.env` |
| The live site | Neon | `DATABASE_URL` in Render; `.env.neon` (git-ignored, copy `.env.neon.example`) for running scripts against it from your machine |

`pnpm db:migrate:neon` and `pnpm db:seed:neon` run against Neon. The server also migrates on every boot, so you rarely need the first one.
Don't point `pnpm dev` at Neon: local experiments would land in the live data.

## How a change reaches production

1. Push a branch or open a PR → CI runs two jobs:
   - **Typecheck, test, build**: `pnpm typecheck`, the API integration tests against a real Postgres, `pnpm build`.
   - **Docker image smoke test**: builds the production image, starts it against an empty Postgres (so migrations run
     from scratch), checks `/api/health`, the web app, a client-side route, a demo photo and the API 404, then runs the seed.
2. Merge to `main` → CI runs again → when every check is green, Render builds and deploys (`autoDeployTrigger: checksPass`
   in `render.yaml`). A red check means no deploy.
3. On boot the server applies any new migrations, then starts serving. Render only switches traffic over once
   `/api/health` answers, so a broken start keeps the old version live.

## One-time setup

### 1. Neon (database)

1. Create a project. Pick region **AWS Europe Central 1 (Frankfurt)**, the same region as the Render service.
2. On the dashboard, click **Connect** and copy the connection string with **Connection pooling turned off**
   (the host must *not* contain `-pooler`). The server keeps its own pool of 10 connections, and migrations need a direct connection.
   It looks like `postgresql://user:password@ep-xxx.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require`.
   Paste it as is: the app drops `channel_binding`, which the Postgres driver doesn't support (`db/client.ts`).

### 2. Cloudinary (photos)

1. Sign up, then open **Settings → API Keys** (or the dashboard's "API environment variable").
2. Copy the `CLOUDINARY_URL`: `cloudinary://<api_key>:<api_secret>@<cloud_name>`. It's a secret; it only goes in Render.

Nothing else to configure: every upload is signed by the API with fixed rules (folder `carte/items/<userId>`,
jpg/png/webp only, shrunk to at most 1600 px).

Without `CLOUDINARY_URL`, uploads are saved on the server's own disk (`apps/api/uploads`, or `UPLOAD_DIR`) and served from
`/api/files/...`. That's what local development uses. **Don't run production that way on Render**: its disk is wiped on every
deploy, so those photos would disappear. The server logs a warning on boot if it's in production without Cloudinary.

### 3. Render (app)

1. Push this repo to GitHub (Render reads `render.yaml` from it).
2. In Render: **New → Blueprint**, pick the repo. It creates the `carte` web service from `render.yaml`.
3. When it asks for the secret values, set:
   - `DATABASE_URL`: the Neon string from step 1
   - `CLOUDINARY_URL`: the Cloudinary URL from step 2
   (`NODE_ENV=production` is already in the blueprint. It turns on secure cookies and serving the web app. Render sets `PORT`.)
4. The first deploy starts. When it's live, open `https://<service>.onrender.com/api/health` → `{"ok":true}`.

### 4. Demo data (optional)

The seed fills an **empty** database with four demo users, their items (with photos from `apps/web/public/seed/`)
and two trades. Run it once from your machine against Neon:

```bash
DATABASE_URL="<neon url>" pnpm --filter @tradecards/api exec tsx src/db/seed.ts
```

PowerShell:

```powershell
$env:DATABASE_URL = "<neon url>"; pnpm --filter @tradecards/api exec tsx src/db/seed.ts; Remove-Item Env:DATABASE_URL
```

Log in as `drazil@demo.dev` / `password123`. Don't seed a database real people use: anyone can log in as the demo users.

### 5. Keep it awake (optional)

A sleeping free service means the first visitor waits 30–60 s, and the job that expires overdue trades
pauses (overdue trades are still expired when someone opens them). To avoid both, add a free monitor
(UptimeRobot or cron-job.org) that requests `https://<service>.onrender.com/api/health` every 10 minutes.
One always-on service fits inside Render's 750 free instance hours a month.

### 6. Your own domain (optional)

Render → the service → **Settings → Custom Domains**. Free plans get HTTPS automatically.

## Environment variables

| Name | Where | Notes |
|---|---|---|
| `DATABASE_URL` | Render (secret) | Neon direct connection string |
| `CLOUDINARY_URL` | Render (secret) | unset = photos saved on the server's disk (local dev only) |
| `UPLOAD_DIR` | optional | where disk uploads go; default `apps/api/uploads` |
| `NODE_ENV` | `render.yaml` | `production` |
| `PORT` | set by Render | defaults to 3000 locally |

Locally they live in `.env` (copy `.env.example`).

## Why not Vercel for the app?

Vercel runs short-lived functions. This server runs migrations on boot, keeps a database pool, and has a background
job that expires trades every minute, so it needs a long-running process. Vercel could serve just the static web app,
with a rewrite sending `/api/*` to Render, but that adds a second deploy without speeding up the API, which is where
any wait happens.

## When something goes wrong

- **Deploy didn't happen**: check the GitHub Actions run for the commit. Render only deploys green commits.
- **Deploy failed**: Render → the service → **Logs**. Migration errors show up first, before `Server listening`.
- **`unrecognized configuration parameter`** on start: a setting in `DATABASE_URL` the driver passes to Postgres. Remove it from the URL.
- **Uploads fail with "Invalid Signature"**: `CLOUDINARY_URL` is wrong or from another account. Copy it again.
- **Roll back**: Render → the service → **Events** → pick an earlier deploy → **Rollback**. Migrations aren't rolled
  back, so a rollback only works if the older code still runs on the newer schema.
