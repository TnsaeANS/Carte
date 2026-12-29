// Vercel Function entry: every /api request on Vercel lands here (routing in scripts/build-vercel.ts).
// The same Fastify app as src/server.ts, minus what a function can't do: migrations run at build time,
// the expiry sweep is a Vercel Cron call, and the web app is served by Vercel as static files.
import type { IncomingMessage, ServerResponse } from "node:http";
import { buildApp } from "./app";
import { config } from "./config";
import { createDb } from "./db/client";

// Built once per function instance, then reused by every request that instance serves.
const ready = (async () => {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set for this deployment (Vercel → Settings → Environment Variables)");
  const { db } = createDb(config.databaseUrl, { serverless: true });
  const app = await buildApp({ db, logger: true, blobToken: config.blobToken, cronSecret: config.cronSecret });
  if (!config.blobToken) app.log.warn("BLOB_READ_WRITE_TOKEN is not set: photo uploads will fail (connect a Blob store to this project)");
  if (!config.cronSecret) app.log.warn("CRON_SECRET is not set: the daily expiry sweep (/api/cron/expire-trades) is off");
  await app.ready();
  return app;
})();

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const app = await ready;
  app.server.emit("request", req, res);
}
