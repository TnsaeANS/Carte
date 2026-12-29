import { buildApp } from "./app";
import { config } from "./config";
import { createDb } from "./db/client";
import { runMigrations } from "./db/migrate";
import { startExpiryJob } from "./jobs/expire-trades";

await runMigrations(config.databaseUrl);
const { db } = createDb(config.databaseUrl);
const app = await buildApp({ db, logger: true, serveWeb: config.isProduction, blobToken: config.blobToken, uploadDir: config.uploadDir });
if (config.isProduction && !config.blobToken) {
  app.log.warn("BLOB_READ_WRITE_TOKEN is not set: uploaded photos are stored on this server's disk, so keep that disk across deploys");
}
startExpiryJob(db, app.log, config.expirySweepMs);
await app.listen({ port: config.port, host: "0.0.0.0" });
