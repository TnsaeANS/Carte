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

/**
 * Neon's pooled host has `-pooler` in its name (ep-x-pooler.eu-central-1...). Migrations need a direct connection,
 * so they use DATABASE_URL_UNPOOLED when set (Neon's Vercel integration sets it), or this pooled URL minus `-pooler`.
 */
export function directDatabaseUrl(url: string) {
  return url.replace(/-pooler\./, ".");
}

/**
 * `serverless`: one Vercel Function instance serves one request at a time, so it keeps a single connection and closes
 * it when idle. It talks to Neon's pooler (PgBouncer, transaction mode), which can't keep named prepared statements.
 */
export function createDb(url: string, opts: { serverless?: boolean } = {}) {
  const client = postgres(
    normalizeDatabaseUrl(url),
    opts.serverless ? { max: 1, idle_timeout: 20, prepare: false, onnotice: () => {} } : { max: 10, onnotice: () => {} },
  );
  const db = drizzle(client, { schema });
  return { db, client };
}

export type Db = ReturnType<typeof createDb>["db"];
/** A transaction handle; same query API as Db. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;
