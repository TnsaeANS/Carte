# Deploying Carte

Everything runs on free plans:

| Piece | Service | What it holds |
|---|---|---|
| Web app + API | **Vercel** | the web app as static files, the API as one Vercel Function (`vercel.json`, `apps/api/scripts/build-vercel.ts`) |
| Database | **Neon** Postgres | users, items, trades |
| Photos | **Vercel Blob** (public store) | uploaded item photos (the database only stores their URLs) |
| Checks | **GitHub Actions** | `.github/workflows/ci.yml` |

Free-plan limits change, so check each provider's pricing page. At the time of writing, roughly:
- **Vercel Hobby** is for personal, non-commercial projects. Cron jobs run at most once a day.
- **Neon** gives 0.5 GB of storage and pauses the database when idle, so the first query after a pause takes a moment.
- **Vercel Blob** on Hobby: about 1 GB stored and 10 GB transfer a month. Going over doesn't cost money: Blob is switched off
  for 30 days. Photos are shrunk in the browser to at most 1600 px before upload (`apps/web/src/api/upload.ts`), so 1 GB holds
  thousands of them.

## How it runs on Vercel

The API is the same Fastify app as in development, run differently:

| | Long-running server (`pnpm dev`, Docker) | Vercel |
|---|---|---|
| Entry | `apps/api/src/server.ts` | `apps/api/src/vercel.ts`, bundled with esbuild into `.vercel/output/functions/api.func` |
| Web app | served by the API | `.vercel/output/static`, served by Vercel's CDN; unknown paths get `index.html` for the client-side router |
| Migrations | on every start | during production builds only (`VERCEL_ENV=production`) |
| Expiry sweep | every 60 s in the background | `GET /api/cron/expire-trades`, called by Vercel Cron daily at 04:00 UTC |
| Database connections | pool of 10 | 1 per function instance, through Neon's pooler |
| Photo uploads | Vercel Blob, or the server's disk | Vercel Blob only (a function can't keep files) |

Trades stay correct between sweeps. An overdue trade is expired whenever someone opens it, acts on it, or needs its items
(`docs/TRADE_RULES.md` §7). The daily sweep only frees items that are still locked by an overdue trade nobody has opened.

The function runs in Frankfurt (`fra1`), next to the Neon database. If you move the database, change `REGION` in
`build-vercel.ts` too.

## Two databases

| | Database | Config |
|---|---|---|
| Local development (works offline) | Docker Postgres from `docker-compose.yml`, port 5433 | `.env` |
| The live site | Neon | environment variables in Vercel; `.env.neon` (git-ignored, copy `.env.neon.example`) to run scripts against it from your machine |

Production builds migrate Neon on every deploy, so you rarely need `pnpm db:migrate:neon`. `pnpm db:seed:neon` adds demo data (step 5).
Don't point `pnpm dev` at Neon: local experiments would land in the live data.

## How a change reaches production

1. **Push any branch**: Vercel builds a **preview** with its own link. GitHub Actions runs CI in parallel:
   - **Typecheck, test, build**: `pnpm typecheck`, the API integration tests against a real Postgres, `pnpm build`.
   - **Vercel build smoke test**: runs `pnpm vercel-build` against an empty Postgres, so migrations run from scratch.
     It then serves the output the way Vercel routes it, and checks the web app, a client-side route, a demo photo,
     the API, a 404 and the cron route.
   - **Docker image smoke test**: the fallback image (see the end of this page).
2. **Merge to `main`**: Vercel builds **production**. `pnpm vercel-build` builds the web app, bundles the API,
   writes the routes, then applies migrations to Neon. The new version goes live only if the whole build succeeds.
   A failed build keeps the previous version live.

Vercel doesn't wait for GitHub Actions. To keep red code out of production, merge to `main` through pull requests and
make CI a required check: GitHub → Settings → Branches → add a rule for `main` → "Require status checks to pass".

Preview builds never migrate, and they don't get the database variables (step 3). So a preview shows the web app, but its
API calls fail. That keeps preview code away from live data.

## One-time setup

### 1. Neon (database)

1. Use the project in region **AWS Europe Central 1 (Frankfurt)**.
2. On the dashboard, click **Connect** with **Connection pooling turned on**, and copy the string. Its host contains `-pooler`.
   It looks like `postgresql://user:password@ep-xxx-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require`.
   Paste it as is: the app drops `channel_binding`, which the Postgres driver doesn't support (`db/client.ts`).
   - The app uses the pooled host because every function instance opens its own connection.
   - Migrations need a direct connection, so the build removes `-pooler` from the host for them. Set `DATABASE_URL_UNPOOLED` only if your direct host is different.

### 2. Vercel Blob (photos)

Done in the Vercel dashboard after the project exists (step 3), no other account needed:

1. The project → **Storage** → **Create** → **Blob**.
2. Choose **Public** access (item photos are shown to everyone). This can't be changed later.
3. Connect it to the project. Tick **Production** (and **Development** to try real uploads locally), and make sure
   **Add a read-write token env var** is ticked: that adds `BLOB_READ_WRITE_TOKEN`, which the API needs.
4. Redeploy (**Deployments → ⋯ → Redeploy**) so the function picks the token up.

How an upload works:
1. The browser shrinks the photo.
2. It asks `POST /api/uploads/sign` for a ticket. The ticket is valid for one path (`items/<userId>/<random>.<ext>`),
   one format and 10 MB, for 10 minutes.
3. The browser sends the file straight to Blob storage. The token itself never leaves the server.

Without `BLOB_READ_WRITE_TOKEN`, uploads on Vercel fail. Without it locally, uploads are saved in `apps/api/uploads` and served from `/api/files/...`.

### 3. Vercel (app)

1. **Add New → Project**, import `TnsaeANS/Carte`. Leave **Root Directory** as the repo root. `vercel.json` sets the rest:
   framework "Other", `pnpm install --frozen-lockfile`, and `pnpm vercel-build`.
2. Before the first deploy, open **Environment Variables** and add these, ticking **Production** only (not Preview or Development):

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | the pooled Neon string from step 1 |
   | `CRON_SECRET` | a random string of 32+ characters, e.g. from `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` |

   `BLOB_READ_WRITE_TOKEN` comes from connecting the Blob store (step 2), so you don't type it.
3. Deploy, then connect the Blob store (step 2) and redeploy. When it's live, check:
   - `https://<project>.vercel.app/api/health` returns `{"ok":true}`.
   - Sign up, add an item with a photo, and reload: the photo should come from `<store>.public.blob.vercel-storage.com`.
   - **Settings → Cron Jobs** lists `/api/cron/expire-trades`.
   - The deployment's **Functions** tab shows the `api` function in `fra1`.
4. Changing an environment variable only affects new deployments. After editing one, use **Deployments → ⋯ → Redeploy**.

### 4. Your own domain (optional)

Vercel → the project → **Settings → Domains**. HTTPS is automatic.

### 5. Demo data (optional)

The seed fills an **empty** database with four demo users, their items (with photos from `apps/web/public/seed/`)
and two trades. Run it once from your machine, with `.env.neon` holding the Neon string:

```bash
pnpm db:seed:neon
```

Log in as `drazil@demo.dev` / `password123`. Don't seed a database real people use: anyone can log in as the demo users.

## Try a Vercel build locally

```bash
pnpm vercel-build                              # writes .vercel/output (no migrations unless VERCEL_ENV=production)
pnpm --filter @tradecards/api serve:vercel     # serves it on PORT (default 3000), using DATABASE_URL etc. from your shell
```

The local server routes like Vercel but skips the response headers in `config.json`. The Vercel CLI (`vercel build`,
`vercel deploy --prebuilt`) also works once the folder is linked to the project with `vercel link`.

## Environment variables

| Name | Where | Notes |
|---|---|---|
| `DATABASE_URL` | Vercel, Production (secret) | Neon **pooled** connection string |
| `DATABASE_URL_UNPOOLED` | optional | direct string for migrations; default is `DATABASE_URL` without `-pooler` |
| `BLOB_READ_WRITE_TOKEN` | Vercel, added by connecting a Blob store | required on Vercel; unset locally means photos go on disk |
| `CRON_SECRET` | Vercel, Production (secret) | Vercel Cron sends it; unset means no `/api/cron` routes |
| `UPLOAD_DIR` | optional, long-running server only | where disk uploads go; default `apps/api/uploads` |
| `NODE_ENV` | | built in as `production` for the Vercel Function (secure cookies) |

Locally they live in `.env` (copy `.env.example`).

## When something goes wrong

- **The site shows nothing, a 404, or a list of files**: Vercel isn't using `vercel.json`. Check that the branch it builds
  (`main` for production) contains `vercel.json`. Then check **Settings → Build and Deployment**: Framework Preset
  **Other**, Root Directory empty, and no overrides for Build Command, Output Directory or Install Command. Redeploy after changing anything.
- **Build failed**: Vercel → the deployment → **Building** log. Migration errors appear right after "Vercel output written".
- **`DATABASE_URL is not set`** in the function logs: the variable is missing for that environment, or it was added after the deploy (redeploy).
- **`unrecognized configuration parameter`**: a setting in `DATABASE_URL` that the driver passes to Postgres. Remove it from the URL.
- **`prepared statement ... does not exist`**: the function isn't using the serverless client (`createDb(url, { serverless: true })` in `vercel.ts`).
- **Uploads fail right away**: no Blob store is connected for that environment, or the deploy predates it (redeploy).
  `BLOB_READ_WRITE_TOKEN must look like…` in the logs means the variable was pasted wrong. Reconnect the store instead.
- **Uploads fail with an access error**: the Blob store was probably created as Private (uploads here are public). Create a Public store and connect that instead.
- **Function logs**: Vercel → the project → **Logs** (filter by `/api`).
- **Roll back**: Vercel → **Deployments** → an earlier production deployment → **Instant Rollback**. Migrations aren't
  rolled back, so a rollback only works if the older code still runs on the newer schema.

## Fallback: Docker on a long-running host

The `Dockerfile` builds one image where the API serves the web app, migrates on start and runs the sweep every minute.
CI still builds and boots it, so it stays usable. Use it on any host that runs containers (Render, Fly, Railway, a VPS).
Set `DATABASE_URL` (direct Neon host), `NODE_ENV=production`, and either `BLOB_READ_WRITE_TOKEN` (a Vercel Blob store works
from anywhere) or a disk that survives deploys for `UPLOAD_DIR`.
