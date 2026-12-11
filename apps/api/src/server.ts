import { buildApp } from "./app";
import { config } from "./config";
import { createDb } from "./db/client";
import { runMigrations } from "./db/migrate";
import { startExpiryJob } from "./jobs/expire-trades";

await runMigrations(config.databaseUrl);
const { db } = createDb(config.databaseUrl);
const app = await buildApp({ db, logger: true, serveWeb: config.isProduction });
startExpiryJob(db, app.log, config.expirySweepMs);
await app.listen({ port: config.port, host: "0.0.0.0" });
