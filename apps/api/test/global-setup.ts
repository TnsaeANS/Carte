import postgres from "postgres";
import { runMigrations } from "../src/db/migrate";

export const TEST_DB_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/tradecards_test";

/** Fresh schema for every test run. */
export default async function setup() {
  const sql = postgres(TEST_DB_URL, { onnotice: () => {} });
  await sql`DROP SCHEMA IF EXISTS public CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`CREATE SCHEMA public`;
  await sql.end();
  await runMigrations(TEST_DB_URL);
}
