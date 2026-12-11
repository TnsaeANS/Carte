# Roadmap

What's deliberately **not** in the MVP, and where each piece plugs in. The schema already leaves room for most of it.

## Next (small, high value)

| Feature | Where it goes |
|---|---|
| **Image upload** (instead of URLs) | New `uploads` module: presigned upload to S3/R2 → store the URL in `item_images`. The UI's image field changes; nothing else does. |
| **Reports & moderation** | `reports` table + an admin role on `users`. `PROBLEM_REPORTED` events already capture post-trade problems. |
| **Email notifications** | A worker reads new `notifications` rows and sends a digest. Rows already exist for every event. |
| **Ratings** (stars and a comment) | Add to the confirm-receipt step: a `trade_ratings` table keyed by (trade, rater). Reputation query in `users/routes.ts`. |
| **Edit/delete own chat messages** | Columns `edited_at` / `deleted_at` already exist on `trade_messages`. Add PATCH/DELETE routes. |
| **Rate limiting on auth** | `@fastify/rate-limit` on `/auth/*`. |

## Later

| Feature | Notes |
|---|---|
| **Real-time** (SSE or WebSockets) | Replace `refetchInterval` in `apps/web/src/api/hooks.ts`. Server: push after `recordEvent()` and `postMessage()` commit (Postgres `LISTEN/NOTIFY` fits a single instance well). |
| **Public trade history** | `trades.is_public` exists. Rule decided: public only when **both** parties opt in; either can revoke; log `PUBLICITY_CHANGED`. Show events only, money as "money offered". |
| **Timeline pagination** | `getTimeline()` returns everything (trades are short). Add a keyset cursor on `(created_at, seq)` if trades get long. |
| **Full-text search** | Swap `ILIKE` in `listings/routes.ts` for a Postgres `tsvector` column + GIN index. |
| **Wishlists / "notify me when listed"** | New module; hook into item create/visibility change. |
| **Password reset, email verification** | Auth module. Needs an email provider. |
| **Mobile app** | The REST API is already client-agnostic. |

## Scaling notes

The modular monolith scales a long way: a single Postgres + a couple of app instances behind a load balancer.
If you run more than one instance, the expiry job is safe to run on all of them (each expiry locks its trade row),
but you may want to move it to one worker. Extract a module into its own service only when a real constraint forces it.
