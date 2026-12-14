# Guide for AI agents

## Layout

```
apps/api/src/
  app.ts                 route registration (add new modules here)
  db/schema.ts           the whole DB schema (Drizzle)  → `pnpm db:generate` after changes
  modules/<name>/        one folder per feature: routes.ts (HTTP), service/engine (logic)
  modules/trades/engine.ts   trade state machine — ALL trade mutations live here
  modules/trades/views.ts    trade read side + allowedActions()
  lib/                   errors, validation, auth hook
apps/api/test/           integration tests against real Postgres
apps/web/src/
  api/hooks.ts           all queries + query keys + polling intervals
  pages/                 one file per route (pages and pop-outs are listed in App.tsx)
  components/ItemCard.tsx  the one card component (+ placeholder photos); reuse it
  components/Dialog.tsx    pop-ups and confirmations
  styles.css             design tokens (colours, fonts) at the top
packages/shared/src/     enums, Zod request schemas, response types (used by both apps)
docs/TRADE_RULES.md      trade spec — the source of truth
docs/DESIGN.md           visual language: palette, fonts, components, why
```

## Rules

1. **Read `docs/TRADE_RULES.md` before changing anything in `modules/trades` or item locking.** Update it in the same change if a rule changes.
2. Every trade mutation: one transaction, lock the trade row first, write events with `recordEvent()` in that transaction, check row counts on conditional UPDATEs.
3. `trade_events` is append-only. Never UPDATE or DELETE event rows.
4. Money is integer minor units (`amountMinor`). Never floats.
5. The UI shows buttons from `trade.allowedActions`. Don't re-implement trade rules in React.
6. Enum values live in `packages/shared/src/enums.ts`. Add new ones there, plus the DB CHECK constraint in `schema.ts`.
7. Add or change a request shape in `packages/shared/src/schemas.ts` and response types in `types.ts`, so both apps stay in sync.
8. Schema changes: edit `schema.ts`, run `pnpm db:generate`, commit the generated SQL in `apps/api/drizzle/`. Never edit an already-committed migration.
9. UI changes follow `docs/DESIGN.md`: palette tokens from `styles.css`, pixel font only for buttons and names, and every destructive or freezing action goes through a confirm dialog.
10. Throw `AppError` (`lib/errors.ts`) for expected failures; the error handler formats them.

## Before you finish

```bash
pnpm typecheck && pnpm test
```

New trade behaviour needs a test in `apps/api/test/trades.test.ts`. The `afterEach` invariant check must stay green.
