import { addEntrySchema, askMoreSchema, messageSchema, problemSchema, proposeTradeSchema } from "@tradecards/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../../lib/auth-hook";
import { parse } from "../../lib/validate";
import * as engine from "./engine";
import * as views from "./views";

const idParams = z.object({ id: z.string().uuid() });
const entryParams = z.object({ id: z.string().uuid(), entryId: z.string().uuid() });
const listQuery = z.object({ filter: z.enum(["active", "past", "all"]).default("all") });

export async function tradeRoutes(app: FastifyInstance) {
  const { db } = app;

  app.get("/trades", async (req) => {
    const user = requireUser(req);
    return views.listTrades(db, user.id, parse(listQuery, req.query).filter);
  });

  app.post("/trades", async (req, reply) => {
    const user = requireUser(req);
    const id = await engine.proposeTrade(db, user.id, parse(proposeTradeSchema, req.body));
    return reply.code(201).send(await views.getTrade(db, user.id, id));
  });

  app.get("/trades/:id", async (req) => {
    const user = requireUser(req);
    return views.getTrade(db, user.id, parse(idParams, req.params).id);
  });

  app.get("/trades/:id/timeline", async (req) => {
    const user = requireUser(req);
    return views.getTimeline(db, user.id, parse(idParams, req.params).id);
  });

  /** Helper for "do an action, then return the fresh trade view". */
  const action = (path: string, run: (userId: string, tradeId: string, body: unknown) => Promise<unknown>) =>
    app.post(path, async (req) => {
      const user = requireUser(req);
      const { id } = parse(idParams, req.params);
      await run(user.id, id, req.body);
      return views.getTrade(db, user.id, id);
    });

  action("/trades/:id/entries", (u, t, body) => engine.addEntry(db, u, t, parse(addEntrySchema, body)));
  action("/trades/:id/ask-more", (u, t, body) => engine.askForMore(db, u, t, parse(askMoreSchema, body ?? {}).message));
  action("/trades/:id/end-turn", (u, t) => engine.endTurn(db, u, t));
  action("/trades/:id/accept", (u, t) => engine.acceptTrade(db, u, t));
  action("/trades/:id/decline", (u, t) => engine.declineTrade(db, u, t));
  action("/trades/:id/cancel", (u, t) => engine.cancelTrade(db, u, t));
  action("/trades/:id/share-contact", (u, t) => engine.shareContact(db, u, t));
  action("/trades/:id/confirm-receipt", (u, t) => engine.confirmReceipt(db, u, t));
  action("/trades/:id/report-problem", (u, t, body) => engine.reportProblem(db, u, t, parse(problemSchema, body).reason));

  app.delete("/trades/:id/entries/:entryId", async (req) => {
    const user = requireUser(req);
    const { id, entryId } = parse(entryParams, req.params);
    await engine.removeEntry(db, user.id, id, entryId);
    return views.getTrade(db, user.id, id);
  });

  app.post("/trades/:id/messages", async (req, reply) => {
    const user = requireUser(req);
    const { id } = parse(idParams, req.params);
    const message = await engine.postMessage(db, user.id, id, parse(messageSchema, req.body).body);
    return reply.code(201).send({ id: message.id, createdAt: message.createdAt.toISOString() });
  });
}
