# TradeCards

A card-game-themed barter platform. Users keep an **inventory** of items, list some publicly as cards, and
negotiate trades: items for items, optionally with an agreed money amount that's paid off-platform.

![Trade page](docs/screenshots/trade-negotiating.png)

Design notes: [docs/DESIGN.md](docs/DESIGN.md).

## What's in the MVP

- Accounts (email + password, session cookies)
- Your inventory: add/edit/delete items, public or private, up to 5 photos (uploaded to Vercel Blob or pasted as links; colour placeholders when there are none), condition
- Browse & search public cards by text, category and condition; user profiles with their public items
- Trades: propose (items and/or money) → **Add** / **Ask for more** → **Done** (passes the turn) → **Accept** (freezes the offer) → **Accept** (completes) — or **Decline** any time
- Item locking that can't be abused, atomic transfers, automatic expiry (max 7 days)
- One timeline per trade with system events and chat interleaved
- Contact info revealed automatically on completion (or shared early by choice)
- "I received my items" confirmation → reputation counts confirmed trades with distinct partners
- Notifications (polling), light/dark mode

## Stack

Modular monolith, one deployable:

- **API**: Node 22 + TypeScript, Fastify, Drizzle ORM, Postgres (`apps/api`)
- **Web**: React 19 + Vite, React Router, TanStack Query (`apps/web`)
- **Shared**: enums, Zod request schemas, response types (`packages/shared`)

## Run it locally

You need Node 22+, pnpm (`corepack enable`), and Postgres 16 (or Docker).

```bash
corepack enable
```

```bash
pnpm install
```

```bash
cp .env.example .env
```

Start Postgres if you don't have one running (creates both the dev and test databases):

```bash
docker compose up -d
```

```bash
pnpm db:migrate
```

Optional demo data. Log in as `drazil@demo.dev` (also `alexis@`, `amanda@`, `bob@demo.dev`), password `password123`:

```bash
pnpm db:seed
```

```bash
pnpm dev
```

Open http://localhost:5173. The API runs on :3000 and Vite proxies `/api` to it.

## Tests

```bash
pnpm test
```

29 integration tests run against a real Postgres (`TEST_DATABASE_URL`). They cover the full trade lifecycle,
griefing protection, failed accepts, expiry, concurrency races, chat and contact rules, and check the global
invariants from `docs/TRADE_RULES.md` after every test.

```bash
pnpm typecheck
```

## Deploy

Free setup: **Vercel** (the web app as static files, the API as one Vercel Function) + **Neon** (Postgres) + **Vercel Blob** (photos).
Vercel deploys every push from GitHub: `main` goes to production (migrations run during that build), other branches get preview links.
CI runs typecheck, tests, build and a smoke test of the Vercel build. A Docker image is kept as a fallback for long-running hosts.

Step by step, including the free-tier limits: [docs/DEPLOY.md](docs/DEPLOY.md).

## Docs

- [`docs/TRADE_RULES.md`](docs/TRADE_RULES.md): the trade engine spec. **Read this before touching trades.**
- [`docs/API.md`](docs/API.md): every endpoint and the events it writes
- [`docs/DEPLOY.md`](docs/DEPLOY.md): hosting on Vercel, environment variables, the CI/deploy pipeline
- [`docs/ROADMAP.md`](docs/ROADMAP.md): what's next and where it plugs in
- [`CLAUDE.md`](CLAUDE.md): guide for AI agents working on this repo
