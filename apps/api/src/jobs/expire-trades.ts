import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import { timingSafeEqual } from "node:crypto";
import type { Db } from "../db/client";
import { AppError } from "../lib/errors";
import { expireOverdue } from "../modules/trades/engine";

/**
 * Background sweep that expires overdue trades and frees their items (long-running server: `pnpm dev`, Docker).
 * Lazy expiry on read also exists; this makes sure nobody's items stay stuck if no one opens the trade.
 */
export function startExpiryJob(db: Db, log: FastifyBaseLogger, intervalMs: number) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const n = await expireOverdue(db);
      if (n > 0) log.info({ expired: n }, "expired overdue trades");
    } catch (err) {
      log.error(err, "expiry job failed");
    } finally {
      running = false;
    }
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

/**
 * The same sweep as an HTTP route, for hosts without background processes (Vercel Cron calls it; schedule in
 * apps/api/scripts/build-vercel.ts). Only registered when a secret is configured; callers must send
 * `Authorization: Bearer <secret>`. Safe to call twice: each expiry locks its trade row.
 */
export function expiryCronRoutes(secret: string | null) {
  return async (app: FastifyInstance) => {
    if (!secret) return;
    const expected = Buffer.from(`Bearer ${secret}`);
    app.get("/cron/expire-trades", async (req) => {
      const got = Buffer.from(req.headers.authorization ?? "");
      if (got.length !== expected.length || !timingSafeEqual(got, expected)) {
        throw new AppError(401, "UNAUTHENTICATED", "Wrong or missing cron secret");
      }
      const expired = await expireOverdue(app.db);
      if (expired > 0) req.log.info({ expired }, "expired overdue trades");
      return { expired };
    });
  };
}
