import { contactSchema, updateMeSchema, type Profile } from "@tradecards/shared";
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { trades, userContacts, users } from "../../db/schema";
import { requireUser } from "../../lib/auth-hook";
import { notFound } from "../../lib/errors";
import { parse } from "../../lib/validate";
import { listPublicItemsOf } from "../items/service";

const idParams = z.object({ id: z.string().uuid() });

export async function userRoutes(app: FastifyInstance) {
  const { db } = app;

  app.get("/me", async (req) => requireUser(req));

  app.patch("/me", async (req) => {
    const user = requireUser(req);
    const input = parse(updateMeSchema, req.body);
    const [updated] = await db
      .update(users)
      .set(input)
      .where(eq(users.id, user.id))
      .returning({ id: users.id, email: users.email, displayName: users.displayName, bio: users.bio });
    return updated;
  });

  // Contacts: private. Shown only to a trade partner after reveal (see trades/views.ts).
  app.get("/me/contacts", async (req) => {
    const user = requireUser(req);
    const rows = await db.select().from(userContacts).where(eq(userContacts.userId, user.id)).orderBy(asc(userContacts.createdAt));
    return rows.map((c) => ({ id: c.id, kind: c.kind, label: c.label, value: c.value }));
  });

  app.post("/me/contacts", async (req, reply) => {
    const user = requireUser(req);
    const input = parse(contactSchema, req.body);
    const [c] = await db
      .insert(userContacts)
      .values({ userId: user.id, kind: input.kind, label: input.label ?? null, value: input.value })
      .returning();
    return reply.code(201).send({ id: c!.id, kind: c!.kind, label: c!.label, value: c!.value });
  });

  app.delete("/me/contacts/:id", async (req, reply) => {
    const user = requireUser(req);
    const { id } = parse(idParams, req.params);
    await db.delete(userContacts).where(and(eq(userContacts.id, id), eq(userContacts.userId, user.id)));
    return reply.code(204).send();
  });

  app.get("/users/:id", async (req): Promise<Profile> => {
    const { id } = parse(idParams, req.params);
    const user = await db.query.users.findFirst({ where: eq(users.id, id) });
    if (!user) throw notFound("User");
    const [stats] = await db
      .select({
        completedTrades: sql<number>`count(*)::int`,
        // Reputation: trades BOTH sides confirmed as received, counted once per distinct partner.
        confirmedPartners: sql<number>`count(DISTINCT CASE WHEN ${trades.proposerId} = ${id} THEN ${trades.recipientId} ELSE ${trades.proposerId} END)
          FILTER (WHERE ${isNotNull(trades.receivedByProposerAt)} AND ${isNotNull(trades.receivedByRecipientAt)})::int`,
      })
      .from(trades)
      .where(and(eq(trades.status, "COMPLETED"), sql`(${trades.proposerId} = ${id} OR ${trades.recipientId} = ${id})`));
    return {
      id: user.id,
      displayName: user.displayName,
      bio: user.bio,
      createdAt: user.createdAt.toISOString(),
      stats: { completedTrades: stats?.completedTrades ?? 0, confirmedPartners: stats?.confirmedPartners ?? 0 },
    };
  });

  app.get("/users/:id/items", async (req) => listPublicItemsOf(db, parse(idParams, req.params).id));
}
