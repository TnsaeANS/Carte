import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * Hosted Postgres URLs (Neon's, for one) end in `?sslmode=require&channel_binding=require`.
 * postgres.js understands sslmode but would send channel_binding to the server as a setting, which fails,
 * so it's dropped here. Everything else in the URL is kept as written.
 */
export function normalizeDatabaseUrl(url: string) {
  return url.replace(/([?&])channel_binding=[^&]*(&|$)/, (_, sep: string, end: string) => (end ? sep : "")).replace(/[?&]$/, "");
}

export function createDb(url: string) {
  const client = postgres(normalizeDatabaseUrl(url), { max: 10, onnotice: () => {} });
  const db = drizzle(client, { schema });
  return { db, client };
}

export type Db = ReturnType<typeof createDb>["db"];
/** A transaction handle; same query API as Db. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;
