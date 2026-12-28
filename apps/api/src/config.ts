import { directDatabaseUrl } from "./db/client";
import { parseCloudinaryUrl } from "./modules/uploads/cloudinary";
import { defaultUploadDir } from "./modules/uploads/local";

const databaseUrl = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/tradecards";

export const config = {
  databaseUrl,
  /** Migrations need a direct (unpooled) connection. Same as databaseUrl except on Neon's pooled host. */
  migrationDatabaseUrl: process.env.DATABASE_URL_UNPOOLED ?? directDatabaseUrl(databaseUrl),
  port: Number(process.env.PORT ?? 3000),
  isProduction: process.env.NODE_ENV === "production",
  sessionDays: 30,
  /** How often the background job expires overdue trades. */
  expirySweepMs: 60_000,
  /** Photo uploads go to Cloudinary when this is set... */
  cloudinary: parseCloudinaryUrl(process.env.CLOUDINARY_URL),
  /** ...otherwise to this folder on the server's disk (fine locally; wiped on every deploy on most hosts). */
  uploadDir: process.env.UPLOAD_DIR ?? defaultUploadDir,
  /** Vercel Cron sends this as `Authorization: Bearer <secret>`. Unset = no /api/cron routes. */
  cronSecret: process.env.CRON_SECRET || null,
};
