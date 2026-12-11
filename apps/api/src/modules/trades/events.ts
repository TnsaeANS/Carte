import type { TradeEventType } from "@tradecards/shared";
import { eq } from "drizzle-orm";
import type { Tx } from "../../db/client";
import { notifications, tradeEvents, trades } from "../../db/schema";

/**
 * Write one trade event, its notifications, and bump the trade's updated_at.
 * ALWAYS call this inside the same transaction as the state change it describes.
 */
export async function recordEvent(
  tx: Tx,
  args: {
    trade: { id: string };
    actorId: string | null;
    type: TradeEventType;
    payload?: Record<string, unknown>;
    /** Users to notify. The actor is filtered out automatically. */
    notify?: string[];
  },
) {
  const [event] = await tx
    .insert(tradeEvents)
    .values({ tradeId: args.trade.id, actorId: args.actorId, eventType: args.type, payload: args.payload ?? {} })
    .returning();
  const recipients = [...new Set(args.notify ?? [])].filter((id) => id !== args.actorId);
  if (recipients.length > 0) {
    await tx
      .insert(notifications)
      .values(recipients.map((userId) => ({ userId, tradeId: args.trade.id, tradeEventId: event!.id })));
  }
  await tx.update(trades).set({ updatedAt: new Date() }).where(eq(trades.id, args.trade.id));
  return event!;
}
