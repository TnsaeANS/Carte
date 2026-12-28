# Trade rules

This is the specification for the trade engine (`apps/api/src/modules/trades/engine.ts`).
If code and this document disagree, one of them is a bug. Change both together.

## 1. Concepts

| Concept | What it is | Table |
|---|---|---|
| **Item** | A thing a user owns. Exactly one owner. | `items` |
| **Listing** | The public, browsable view of an item. A *query*, not a table: public + not deleted + not locked. | (`listings` module) |
| **Offer entry** | One thing on the table in a trade: an item, or a money amount. | `trade_offer_entries` |
| **Trade event** | Append-only record of every state change. | `trade_events` |
| **Message** | Free-text chat between the two parties. | `trade_messages` |

An item has two independent properties:

- **visibility**: `PRIVATE` (owner only) or `PUBLIC` (shown in browse and on the profile).
- **lock**: `reserved_by_trade_id`. If it isn't null, the item is locked in that trade.

There is no "traded" status. After a trade, the item simply has a new owner and starts `PRIVATE` in their hand.

**Money is never an item.** It's an offer entry with `kind = 'MONEY'`, an amount in minor units (cents) and a currency.
The currency is always **ETB** (`CURRENCY` in `enums.ts`); anything else is refused. Older trades may still show the currency they were made in.
The platform doesn't process payments; the two parties settle off-platform. There is at most **one money entry per trade**.

## 2. States

```
NEGOTIATING ──accept #1──▶ LOCKED ──accept #2──▶ COMPLETED
     │                       │
     ├──decline──────────────┼──▶ DECLINED
     ├──timer runs out───────┼──▶ EXPIRED
     └──cancel (proposer)────┘──▶ CANCELLED   (cancel only from NEGOTIATING)
```

- **NEGOTIATING**: the only state where the offer can change (Add / Remove).
- **LOCKED**: one party accepted. The offer is frozen and the other party's Accept completes it.
- **COMPLETED**: ownership has been transferred. Chat stays open; receipt confirmation happens here.
- **DECLINED / EXPIRED / CANCELLED**: terminal and read-only. All locks are released.

### Turns

While NEGOTIATING, exactly one side has the turn (`trades.turn`). Proposing is the proposer's first turn, so the recipient goes next.

- **Only the side whose turn it is** can Add, Remove or make Accept #1. Anything else gets `409 NOT_YOUR_TURN`.
- You can make as many changes as you like in one turn. It ends when you press **Done** (End turn), or when you Ask for more.
- Ending a turn without changing anything is a pass. There is no limit on passes.
- The waiting side can still Decline, Cancel (proposer), Ask for more, chat and share contact info, so nobody is ever trapped.
- A turn has no timer of its own; the trade's expiry covers it.
- Turns don't apply once the trade is LOCKED: the party that hasn't accepted can always Accept or Decline.
- Making an item private or deleting it (§6) isn't a trade action and works on either side's turn.

## 3. The locking rule (most important)

> **An item is locked only when its owner commits it**: by proposing or adding it, or by pressing Accept.

So:

- The proposer's offered items lock at propose time.
- An item someone adds to their own side locks immediately.
- Items the proposer *requested* from the recipient are **not** locked until the **recipient** accepts.
- **Accept locks only the acceptor's own items.** If the proposer accepts first, the recipient's items stay free.
  This stops anyone from tying up a stranger's items by proposing and instantly accepting.

Locks are taken with a conditional `UPDATE ... WHERE reserved_by_trade_id IS NULL`, and the row count is checked.

## 4. Actions

| Action | Who | From state | Effect | Event(s) |
|---|---|---|---|---|
| Propose | anyone (not yourself) | — | Creates the trade; locks the proposer's offered items. Requested items must be the recipient's, public and unlocked. Both sides must be non-empty. | `TRADE_PROPOSED` |
| Add | the party whose turn it is, **own side only** | NEGOTIATING | Adds your item (locks it) or money (if the trade has no money entry yet). | `ITEM_ADDED` / `MONEY_ADDED` |
| Remove | the party whose turn it is, **own side only** | NEGOTIATING | Removes the entry and unlocks your item. | `ITEM_REMOVED` / `MONEY_REMOVED` |
| Ask for more | either party | NEGOTIATING | Sets `last_asked_more_*` and notifies. **Never touches the offer.** Optional message. If it's your turn, this also ends it (payload `endedTurn: true`); otherwise it's only a nudge. | `ASKED_FOR_MORE` |
| End turn | the party whose turn it is | NEGOTIATING | Gives the turn to the other side and notifies them. | `TURN_ENDED` |
| Accept #1 | the party whose turn it is | NEGOTIATING | Locks the acceptor's items, checks every item is still available → LOCKED. | `ACCEPTED`, `OFFER_FROZEN` |
| Accept #2 | the party that hasn't accepted | LOCKED | Locks their items, transfers every item to the other side (unlocked, `PRIVATE`) → COMPLETED. | `ACCEPTED`, `COMPLETED`, `CONTACT_REVEALED` |
| Decline | either party | NEGOTIATING, LOCKED | Ends the trade, unlocks everything. **Always available — never trap a user.** Payload `afterAskMore` is true if the decliner had asked for more ("Decline (final)" in the UI). | `DECLINED` |
| Cancel | proposer | NEGOTIATING | Same as decline. | `CANCELLED` |
| Expire | system | NEGOTIATING, LOCKED | Same as decline. The timer covers the whole trade, including LOCKED. | `EXPIRED` |
| Share contact | either party | NEGOTIATING, LOCKED | Shows *your own* contacts to the other party early. One-way, can't be undone. | `CONTACT_SHARED` |
| Confirm receipt | either party | COMPLETED | Records that you received your side. Feeds reputation. Once per party. | `RECEIPT_CONFIRMED` |
| Report problem | either party | COMPLETED | Logs a problem with a reason. (Moderation queue: future.) | `PROBLEM_REPORTED` |
| Message | either party | NEGOTIATING, LOCKED, COMPLETED | Chat. Max 2000 chars, 10/minute. | (none; it's a message) |

Either party can be the first to accept, on their turn. Simultaneous accepts are serialized by the trade row lock: the side with the turn makes Accept #1, and the other side's accept is either Accept #2 (if it ran second) or refused with `NOT_YOUR_TURN` (if it ran first).

## 5. Failed accept

If any item in the offer can't be traded when someone presses Accept:

- The whole transaction rolls back. **Nothing changes**: the trade stays as it was, the acceptor hasn't accepted, and nothing new is locked.
- The API returns `409 ITEMS_UNAVAILABLE` with `failures: [{ itemId, itemName, reason }]`.
  Reasons: `DELETED`, `NOT_OWNED` (already traded away), `RESERVED_BY_OTHER_TRADE`, `NOT_PUBLIC`.
- `hasUnavailableItems` is **computed on every read**, never stored. While it's true, Accept is hidden.
- The trade is never auto-voided. The item's owner can remove it, or either party can decline.

## 6. Items changing underneath a trade

| Owner does this… | Item is locked by the trade | Item is in a NEGOTIATING trade, unlocked | Item is in a LOCKED trade, unlocked |
|---|---|---|---|
| Make private | allowed; the trade is unaffected | entry auto-removed; system `ITEM_REMOVED` event (`reason: MADE_PRIVATE`) | **refused** (409) |
| Delete (soft) | **refused**; remove it from the trade first | entry auto-removed; system `ITEM_REMOVED` (`reason: DELETED`) | **refused** (409) |
| Edit name, description, images… | **refused** while in any active trade | **refused** | **refused** |

Edits are frozen so the other party always sees what they agreed to. Item deletion is always a soft delete (`deleted_at`) so history survives.

## 7. Expiry

- The proposer picks 1 hour to 7 days (`MAX_TRADE_HOURS = 168`).
- **Lazy**: any read or action on an overdue trade expires it first.
- **Sweep**: expires overdue trades nobody has opened. On a long-running server (`pnpm dev`, Docker) a background job runs every 60s;
  on Vercel it's `GET /api/cron/expire-trades`, called by Vercel Cron once a day (the free plan's limit). Lazy expiry and
  the blocker rule keep trades correct between sweeps: the sweep only tidies items still locked by an overdue trade nobody has opened.
- **Blockers**: before an Accept, overdue trades that hold this trade's items are expired so they don't block it.

## 8. Contacts and reputation

- Contacts (`user_contacts`) are never public.
- The other party's contacts are visible when the trade is `COMPLETED` (both ways), or after they pressed "Share my contact".
- Reputation = number of **distinct partners** with a trade where **both** sides confirmed receipt.
  Completed-but-unconfirmed trades are shown separately and don't count toward reputation.

## 9. Visibility

- Trades, timelines and messages are visible **only to the two participants**. Everyone else gets 404, so the API doesn't even reveal the trade exists.
- `trades.is_public` exists for the future public-history feature and is unused for now.

## 10. Global invariants

These are checked after every test (`apps/api/test/helpers.ts → checkInvariants`). Any violation is a bug.

1. A locked item's trade is in `NEGOTIATING` or `LOCKED`.
2. A locked item is owned by the party whose side it's on in that trade.
3. A locked item has an offer entry in the trade that locks it.
4. Every trade has at least one event.
5. (Enforced by DB constraints) LOCKED ⇒ exactly one accept timestamp; COMPLETED ⇒ both; a deleted item is never locked; an entry is either an item or money, never both.

## 11. Engine coding rules

1. Every mutation runs in **one transaction** that starts by locking the trade row (`SELECT … FOR UPDATE`).
2. Every state change writes its event(s) **in the same transaction** via `recordEvent()`.
3. Reservations and transfers use conditional `UPDATE`s and **check the row count**.
4. Throwing inside the transaction rolls everything back. That's how a failed accept leaves no trace.
5. `allowedActions()` in `views.ts` decides which buttons a user sees. It must agree with the engine.
   The engine is the authority; the UI never re-implements the rules.
