import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Db } from "./db/client";
import { expiryCronRoutes } from "./jobs/expire-trades";
import { registerAuthHook } from "./lib/auth-hook";
import { AppError } from "./lib/errors";
import { authRoutes } from "./modules/auth/routes";
import { itemRoutes } from "./modules/items/routes";
import { listingRoutes } from "./modules/listings/routes";
import { notificationRoutes } from "./modules/notifications/routes";
import { tradeRoutes } from "./modules/trades/routes";
import { defaultUploadDir } from "./modules/uploads/local";
import { uploadRoutes } from "./modules/uploads/routes";
import { userRoutes } from "./modules/users/routes";

declare module "fastify" {
  interface FastifyInstance {
    db: Db;
  }
}

export async function buildApp(opts: {
  db: Db;
  logger?: boolean;
  serveWeb?: boolean;
  /** Vercel Blob read-write token; null = photos are stored on this server's disk. */
  blobToken?: string | null;
  uploadDir?: string;
  /** Enables GET /api/cron/expire-trades (Vercel Cron). */
  cronSecret?: string | null;
}) {
  const app = Fastify({ logger: opts.logger ?? false });
  app.decorate("db", opts.db);
  await app.register(cookie);

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({ error: err.code, message: err.message, failures: err.failures });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) {
      return reply.code(status).send({ error: "BAD_REQUEST", message: (err as Error).message });
    }
    req.log.error(err);
    return reply.code(500).send({ error: "INTERNAL", message: "Something went wrong" });
  });

  // Every module registers its routes under /api. Add new modules here.
  await app.register(
    async (api) => {
      registerAuthHook(api);
      api.get("/health", async () => ({ ok: true }));
      await api.register(authRoutes);
      await api.register(userRoutes);
      await api.register(itemRoutes);
      await api.register(listingRoutes);
      await api.register(tradeRoutes);
      await api.register(notificationRoutes);
      await api.register(uploadRoutes({ blobToken: opts.blobToken ?? null, localDir: opts.uploadDir ?? defaultUploadDir }));
      await api.register(expiryCronRoutes(opts.cronSecret ?? null));
    },
    { prefix: "/api" },
  );

  // In production the API also serves the built React app (single deployable).
  const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));
  if (opts.serveWeb && existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api")) return reply.code(404).send({ error: "NOT_FOUND", message: "Route not found" });
      return reply.sendFile("index.html");
    });
  }
  return app;
}
