import type { ItemInput } from "@tradecards/shared";
import postgres from "postgres";
import { afterAll, beforeEach } from "vitest";
import { buildApp } from "../src/app";
import { createDb } from "../src/db/client";
import type { CloudinaryConfig } from "../src/modules/uploads/cloudinary";

const url = process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/tradecards_test";

/** The test app's CRON_SECRET (enables GET /api/cron/expire-trades). */
export const TEST_CRON_SECRET = "test-cron-secret-0123456789";

export async function setupTestApp(opts: { cloudinary?: CloudinaryConfig } = {}) {
  const { db, client } = createDb(url);
  const app = await buildApp({ db, cloudinary: opts.cloudinary ?? null, cronSecret: TEST_CRON_SECRET });
  const raw = postgres(url, { onnotice: () => {} });

  beforeEach(async () => {
    await raw`TRUNCATE users, sessions, user_contacts, items, item_images, trades, trade_offer_entries, trade_events, trade_messages, notifications CASCADE`;
  });
  afterAll(async () => {
    await app.close();
    await client.end();
    await raw.end();
  });

  let counter = 0;

  /** A logged-in test user with a tiny HTTP client bound to their session. */
  async function user(name = `user${++counter}`) {
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: `${name}-${Date.now()}-${counter}@test.dev`, password: "password123", displayName: name },
    });
    if (res.statusCode !== 201) throw new Error(res.body);
    const cookie = res.cookies.find((c) => c.name === "tc_session")!;
    const id = res.json().id as string;
    const call = async (method: "GET" | "POST" | "PATCH" | "DELETE", path: string, payload?: unknown) => {
      const r = await app.inject({ method, url: `/api${path}`, payload: payload as object, cookies: { tc_session: cookie.value } });
      return { status: r.statusCode, body: r.body ? r.json() : null };
    };
    const item = async (overrides: Partial<ItemInput> = {}) => {
      const r = await call("POST", "/items", {
        name: `Item ${++counter}`,
        category: "cards",
        condition: "GOOD",
        visibility: "PUBLIC",
        ...overrides,
      });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      return r.body.id as string;
    };
    return { id, name, call, item };
  }

  /**
   * Global invariants from docs/TRADE_RULES.md. Call after every scenario.
   * If any of these return rows, there's a bug in the engine.
   */
  async function checkInvariants() {
    const lockedByEndedTrade = await raw`
      SELECT i.id FROM items i JOIN trades t ON t.id = i.reserved_by_trade_id
      WHERE t.status NOT IN ('NEGOTIATING','LOCKED')`;
    const lockedByOtherOwner = await raw`
      SELECT i.id FROM items i
      JOIN trade_offer_entries e ON e.item_id = i.id AND e.trade_id = i.reserved_by_trade_id
      JOIN trades t ON t.id = e.trade_id
      WHERE i.owner_id <> CASE WHEN e.side = 'PROPOSER' THEN t.proposer_id ELSE t.recipient_id END`;
    const lockedWithoutEntry = await raw`
      SELECT i.id FROM items i WHERE i.reserved_by_trade_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM trade_offer_entries e WHERE e.item_id = i.id AND e.trade_id = i.reserved_by_trade_id)`;
    const tradesWithoutEvents = await raw`
      SELECT t.id FROM trades t WHERE NOT EXISTS (SELECT 1 FROM trade_events e WHERE e.trade_id = t.id)`;
    return {
      lockedByEndedTrade: lockedByEndedTrade.length,
      lockedByOtherOwner: lockedByOtherOwner.length,
      lockedWithoutEntry: lockedWithoutEntry.length,
      tradesWithoutEvents: tradesWithoutEvents.length,
    };
  }

  return { app, raw, user, checkInvariants };
}
