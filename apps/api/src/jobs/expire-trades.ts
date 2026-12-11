import type { FastifyBaseLogger } from "fastify";
import type { Db } from "../db/client";
import { expireOverdue } from "../modules/trades/engine";

/**
 * Background sweep that expires overdue trades and frees their items.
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
