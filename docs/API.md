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
