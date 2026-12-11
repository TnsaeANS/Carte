import { itemInputSchema, itemUpdateSchema } from "@tradecards/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../../lib/auth-hook";
import { parse } from "../../lib/validate";
import * as service from "./service";

const idParams = z.object({ id: z.string().uuid() });

export async function itemRoutes(app: FastifyInstance) {
  const { db } = app;

  app.get("/me/items", async (req) => service.listMyItems(db, requireUser(req).id));

  app.post("/items", async (req, reply) => {
    const user = requireUser(req);
    const item = await service.createItem(db, user.id, parse(itemInputSchema, req.body));
    return reply.code(201).send(item);
  });

  app.get("/items/:id", async (req) => {
    const { id } = parse(idParams, req.params);
    return service.getItem(db, req.user?.id ?? null, id);
  });

  app.patch("/items/:id", async (req) => {
    const user = requireUser(req);
    const { id } = parse(idParams, req.params);
    return service.updateItem(db, user.id, id, parse(itemUpdateSchema, req.body));
  });

  app.delete("/items/:id", async (req, reply) => {
    const user = requireUser(req);
    const { id } = parse(idParams, req.params);
    await service.deleteItem(db, user.id, id);
    return reply.code(204).send();
  });
}
