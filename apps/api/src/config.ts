import { parseCloudinaryUrl } from "./modules/uploads/cloudinary";
import { defaultUploadDir } from "./modules/uploads/local";

export const config = {
  databaseUrl: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/tradecards",
  port: Number(process.env.PORT ?? 3000),
  isProduction: process.env.NODE_ENV === "production",
  sessionDays: 30,
  /** How often the background job expires overdue trades. */
  expirySweepMs: 60_000,
  /** Photo uploads go to Cloudinary when this is set... */
  cloudinary: parseCloudinaryUrl(process.env.CLOUDINARY_URL),
  /** ...otherwise to this folder on the server's disk (fine locally; wiped on every deploy on most hosts). */
  uploadDir: process.env.UPLOAD_DIR ?? defaultUploadDir,
};
