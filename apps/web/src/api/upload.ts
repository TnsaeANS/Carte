// Photo uploads (see apps/api/src/modules/uploads). With Vercel Blob the API hands out a one-photo ticket and the
// browser sends the file straight to Blob storage; without it the file goes to the API, which keeps it on disk.
// Either way, big photos are shrunk here first, so uploads are quick on a phone connection and storage stays small.
import { MAX_UPLOAD_BYTES, UPLOAD_CONTENT_TYPES, type UploadContentType, type UploadStatus, type UploadTicket } from "@tradecards/shared";
import { api, ApiError } from "./client";

/** Longest side after shrinking: plenty for the photo viewer, a fraction of a phone photo's size. */
const MAX_SIDE = 1600;
/** Photos already this small and within MAX_SIDE are uploaded as they are. */
const SMALL_ENOUGH = 1.5 * 1024 * 1024;
const JPEG_QUALITY = 0.85;

/** A photo ready to upload, with the format it's encoded in. */
interface Photo {
  blob: Blob;
  type: UploadContentType;
}

const isUploadType = (t: string): t is UploadContentType => (UPLOAD_CONTENT_TYPES as readonly string[]).includes(t);

/** Uploads one image and returns the URL to store in the item's `imageUrls`. */
export async function uploadPhoto(file: File, mode: UploadStatus["mode"]): Promise<string> {
  if (!isUploadType(file.type)) throw new Error(`${file.name}: only JPEG, PNG and WebP photos can be uploaded`);
  const photo = await shrink(file, file.type);
  if (photo.blob.size > MAX_UPLOAD_BYTES) throw new Error(`${file.name} is over ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
  return mode === "blob" ? toBlobStore(photo, file.name) : toServer(photo, file.name);
}

/**
 * Scales the photo down to MAX_SIDE (keeping its orientation) and re-encodes it: PNG stays PNG (it may be transparent),
 * everything else becomes JPEG. Returns the original when it's already small, or when shrinking doesn't make it smaller.
 */
async function shrink(file: File, fileType: UploadContentType): Promise<Photo> {
  const original = { blob: file, type: fileType };
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return original; // the browser can't decode it; let the server's checks decide
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= SMALL_ENOUGH) {
    bitmap.close();
    return original;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, fileType === "image/png" ? "image/png" : "image/jpeg", JPEG_QUALITY));
  // Some browsers fall back to another format; only use the result if it's one we accept and actually smaller.
  return blob && isUploadType(blob.type) && blob.size < file.size ? { blob, type: blob.type } : original;
}

async function toBlobStore(photo: Photo, name: string) {
  const ticket = await api<UploadTicket>("/uploads/sign", { method: "POST", body: { contentType: photo.type } });
  // Loaded on first upload, so the SDK isn't in the bundle every visitor downloads.
  const { put } = await import("@vercel/blob/client");
  try {
    const result = await put(ticket.pathname, photo.blob, { access: "public", token: ticket.clientToken, contentType: photo.type });
    return result.url;
  } catch (err) {
    throw new Error(`Couldn't upload ${name}${err instanceof Error ? `: ${err.message}` : ""}`);
  }
}

async function toServer(photo: Photo, name: string) {
  const res = await fetch("/api/uploads/file", {
    method: "POST",
    headers: { "Content-Type": photo.type },
    body: photo.blob,
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({ error: "UNKNOWN", message: `Couldn't upload ${name}` }));
  if (!res.ok) throw new ApiError(res.status, data);
  return (data as { url: string }).url;
}
