# API

All routes are under `/api`. JSON in, JSON out. Auth is an httpOnly session cookie (`tc_session`).
Errors look like `{ "error": "CODE", "message": "…", "failures"?: [...] }`.

Request schemas: `packages/shared/src/schemas.ts`. Response types: `packages/shared/src/types.ts`.

## Auth

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register` | `{ email, password, displayName }` → sets cookie |
| POST | `/auth/login` | `{ email, password }` → sets cookie |
| POST | `/auth/logout` | |

## Me & users

| Method | Path | Notes |
|---|---|---|
| GET | `/me` | 401 if logged out |
| PATCH | `/me` | `{ displayName?, bio? }` |
| GET / POST | `/me/contacts` | private contact methods |
| DELETE | `/me/contacts/:id` | |
| GET | `/me/items` | your whole inventory (public and private). Each item has `reservedIn: { tradeId, partner } \| null`: which trade holds it and with whom. Only you see this. |
| GET | `/users/:id` | public profile + reputation stats |
| GET | `/users/:id/items` | their public items (`inTrade` flag on locked items, never who it's with) |

## Items & browse

| Method | Path | Notes |
|---|---|---|
| GET | `/listings?q=&category=&condition=&limit=&offset=` | browse: public, unlocked, not deleted |
| POST | `/items` | create |
| GET | `/items/:id` | public items, your own, or ones in your trades |
| PATCH | `/items/:id` | edit / change visibility (see TRADE_RULES §6) |
| DELETE | `/items/:id` | soft delete |

`imageUrls` (up to 5) accepts http(s) links, photos stored by this server (`/api/files/<id>.<ext>`) and the bundled demo photos `/seed/<name>.jpg`. Anything else is a 400.

## Photo uploads

| Method | Path | Notes |
|---|---|---|
| GET | `/uploads/status` | `{ mode }`: `"blob"` when `BLOB_READ_WRITE_TOKEN` is set, otherwise `"local"` |
| POST | `/uploads/sign` | Blob mode, logged in. Body `{ contentType: "image/jpeg"\|"image/png"\|"image/webp" }`. Returns an `UploadTicket` `{ pathname, clientToken }`, valid 10 minutes for that one path, that format and 10 MB: call `put(pathname, file, { access: "public", token: clientToken, contentType })` from `@vercel/blob/client` and put the returned `url` in the item's `imageUrls`. 400 for other formats, 409 in local mode. |
| POST | `/uploads/file` | Local mode, logged in. Body: the raw file, `Content-Type: image/jpeg\|png\|webp`, max 10 MB. The format is checked from the file's bytes. 201 `{ url }` (`/api/files/<id>.<ext>`). 409 in Blob mode, 413 too big, 400 `NOT_AN_IMAGE`. |
| GET | `/files/:name` | serves a locally stored photo |

## Trades

Every action returns the updated trade view, including `allowedActions`.
Adding, removing and the first accept need it to be your turn (`turn === mySide`), otherwise `409 NOT_YOUR_TURN` (see TRADE_RULES §2).

| Method | Path | Event(s) written |
|---|---|---|
| GET | `/trades?filter=active\|past\|all` | — |
| POST | `/trades` | `TRADE_PROPOSED` |
| GET | `/trades/:id` | — (may write `EXPIRED`) |
| GET | `/trades/:id/timeline` | — (events + messages merged) |
| POST | `/trades/:id/entries` | `ITEM_ADDED` / `MONEY_ADDED` — body `{ itemId }` or `{ money: { amountMinor, currency } }` |
| DELETE | `/trades/:id/entries/:entryId` | `ITEM_REMOVED` / `MONEY_REMOVED` |
| POST | `/trades/:id/ask-more` | `ASKED_FOR_MORE` — body `{ message? }`. Also ends your turn if it's yours |
| POST | `/trades/:id/end-turn` | `TURN_ENDED` |
| POST | `/trades/:id/accept` | `ACCEPTED` + `OFFER_FROZEN`, or `ACCEPTED` + `COMPLETED` + `CONTACT_REVEALED` |
| POST | `/trades/:id/decline` | `DECLINED` |
| POST | `/trades/:id/cancel` | `CANCELLED` |
| POST | `/trades/:id/share-contact` | `CONTACT_SHARED` |
| POST | `/trades/:id/confirm-receipt` | `RECEIPT_CONFIRMED` |
| POST | `/trades/:id/report-problem` | `PROBLEM_REPORTED` — body `{ reason }` |
| POST | `/trades/:id/messages` | — (message + notification) |

## Notifications (polled)

| Method | Path |
|---|---|
| GET | `/notifications` |
| GET | `/notifications/unread-count` |
| POST | `/notifications/:id/read` |
| POST | `/notifications/read-all` |

## Jobs

| Method | Path | Notes |
|---|---|---|
| GET | `/cron/expire-trades` | Only exists when `CRON_SECRET` is set. Needs `Authorization: Bearer <CRON_SECRET>` (401 otherwise). Expires overdue trades (TRADE_RULES §7) and returns `{ expired }`. Vercel Cron calls it daily. |
