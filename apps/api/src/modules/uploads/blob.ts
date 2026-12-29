// Direct uploads to Vercel Blob. The file goes from the browser straight to Blob storage; the API only hands out a
// short-lived client token, signed locally with BLOB_READ_WRITE_TOKEN, so that secret never leaves the server.
// Docs: https://vercel.com/docs/vercel-blob/client-upload
import { MAX_UPLOAD_BYTES, type UploadContentType, type UploadTicket } from "@tradecards/shared";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { randomBytes } from "node:crypto";

const EXT: Record<UploadContentType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
/** How long a ticket can be used. (The SDK's own default is only 30 seconds.) */
export const TICKET_MINUTES = 10;

/** Checks the token's shape early, so a mistyped env var fails on boot instead of at the first upload. */
export function parseBlobToken(token: string | undefined): string | null {
  if (!token) return null;
  if (!/^vercel_blob_rw_[A-Za-z0-9]+_\S+$/.test(token.trim())) {
    throw new Error("BLOB_READ_WRITE_TOKEN must look like vercel_blob_rw_<store>_<secret> (Vercel → Storage → your Blob store → .env.local)");
  }
  return token.trim();
}

/**
 * A ticket to upload one photo to `items/<userId>/<random>.<ext>`. The client token is bound to that exact path,
 * the declared format and the size limit, and it expires after TICKET_MINUTES, so it can't be reused for anything else.
 */
export async function blobUploadTicket(readWriteToken: string, userId: string, contentType: UploadContentType, now = Date.now()): Promise<UploadTicket> {
  const pathname = `items/${userId}/${randomBytes(16).toString("hex")}.${EXT[contentType]}`;
  const clientToken = await generateClientTokenFromReadWriteToken({
    token: readWriteToken,
    pathname,
    allowedContentTypes: [contentType],
    maximumSizeInBytes: MAX_UPLOAD_BYTES,
    validUntil: now + TICKET_MINUTES * 60_000,
    addRandomSuffix: false,
    allowOverwrite: false,
  });
  return { pathname, clientToken };
}
