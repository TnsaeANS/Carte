// Fallback photo storage on the server's own disk, used when Vercel Blob isn't configured (local development).
// Files are named by random id, checked by their first bytes (not the browser's claim), and served from /api/files/<name>.
// Most hosts wipe the disk on every deploy (and Vercel Functions can't write at all), so production uses Vercel Blob.
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** apps/api/uploads (git-ignored). Override with UPLOAD_DIR. */
export const defaultUploadDir = fileURLToPath(new URL("../../../uploads", import.meta.url));

export const LOCAL_FILE_NAME = /^[a-f0-9]{32}\.(jpg|png|webp)$/;

const CONTENT_TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;
export type LocalExt = keyof typeof CONTENT_TYPES;
export const contentTypeOf = (name: string) => CONTENT_TYPES[name.split(".").pop() as LocalExt];

/** The real format, from the file's magic bytes. */
export function sniffImage(buf: Buffer): LocalExt | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

/** Saves the image and returns its URL path. */
export async function saveLocalImage(dir: string, buf: Buffer, ext: LocalExt) {
  await mkdir(dir, { recursive: true });
  const name = `${randomBytes(16).toString("hex")}.${ext}`;
  await writeFile(join(dir, name), buf);
  return `/api/files/${name}`;
}
