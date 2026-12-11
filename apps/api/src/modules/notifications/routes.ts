import type { Notification, TradeEventType } from "@tradecards/shared";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { notifications, tradeEvents, tradeMessages, users } from "../../db/schema";
import { requireUser } from "../../lib/auth-hook";
import { parse } from "../../lib/validate";

const idParams = z.object({ id: z.string().uuid() });

/** Polling-based for the MVP: the web app refetches these every few seconds. */
export async function notificationRoutes(app: FastifyInstance) {
  const { db } = app;

  app.get("/notifications", async (req): Promise<Notification[]> => {
    const user = requireUser(req);
    const rows = await db
      .select({ n: notifications, event: tradeEvents, message: tradeMessages, actorName: users.displayName, actorId: users.id })
      .from(notifications)
      .leftJoin(tradeEvents, eq(tradeEvents.id, notifications.tradeEventId))
      .leftJoin(tradeMessages, eq(tradeMessages.id, notifications.tradeMessageId))
      .leftJoin(users, sql`${users.id} = coalesce(${tradeEvents.actorId}, ${tradeMessages.senderId})`)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
    return rows.map(({ n, event, message, actorName, actorId }) => ({
      id: n.id,
      tradeId: n.tradeId,
      kind: message ? "message" : "event",
      eventType: (event?.eventType as TradeEventType) ?? null,
      actor: actorId && actorName ? { id: actorId, displayName: actorName } : null,
      preview: message ? message.body.slice(0, 120) : ((event?.payload?.message as string | undefined) ?? null),
      readAt: n.readAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    }));
  });

  app.get("/notifications/unread-count", async (req) => {
    const user = requireUser(req);
    const [row] = await db
      .select({ n: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
    return { count: row?.n ?? 0 };
  });

  app.post("/notifications/:id/read", async (req) => {
    const user = requireUser(req);
    const { id } = parse(idParams, req.params);
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.id, id), eq(notifications.userId, user.id), isNull(notifications.readAt)));
    return { ok: true };
  });

  app.post("/notifications/read-all", async (req) => {
    const user = requireUser(req);
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
    return { ok: true };
  });
}
