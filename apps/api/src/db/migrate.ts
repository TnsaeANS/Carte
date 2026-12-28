import { migrate } from "drizzle-orm/postgres-js/migrator";
import { fileURLToPath } from "node:url";
import { config } from "../config";
import { createDb } from "./client";

export const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

export async function runMigrations(url: string) {
  const { db, client } = createDb(url);
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await client.end();
  }
}

// Run directly: `pnpm db:migrate`
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await runMigrations(config.migrationDatabaseUrl);
  console.log("Migrations applied.");
}
