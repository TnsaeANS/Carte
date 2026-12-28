// Photo uploads (see apps/api/src/modules/uploads). With Cloudinary the API signs and the browser sends the file
// straight to Cloudinary; without it the file goes to the API, which keeps it on disk.
import { MAX_UPLOAD_BYTES, type UploadStatus, type UploadTicket } from "@tradecards/shared";
import { api, ApiError } from "./client";

const TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Uploads one image and returns the URL to store in the item's `imageUrls`. */
export async function uploadPhoto(file: File, mode: UploadStatus["mode"]): Promise<string> {
  if (!TYPES.includes(file.type)) throw new Error(`${file.name}: only JPEG, PNG and WebP photos can be uploaded`);
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(`${file.name} is over ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
  return mode === "cloudinary" ? toCloudinary(file) : toServer(file);
}

async function toCloudinary(file: File) {
  const ticket = await api<UploadTicket>("/uploads/sign", { method: "POST" });
  const form = new FormData();
  for (const [k, v] of Object.entries(ticket.fields)) form.append(k, v);
  form.append("file", file);

  const res = await fetch(ticket.uploadUrl, { method: "POST", body: form });
  const data = (await res.json().catch(() => ({}))) as { secure_url?: string; error?: { message?: string } };
  if (!res.ok || !data.secure_url) throw new Error(data.error?.message ?? `Couldn't upload ${file.name}`);
  return data.secure_url;
}

async function toServer(file: File) {
  const res = await fetch("/api/uploads/file", {
    method: "POST",
    headers: { "Content-Type": file.type },
    body: file,
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({ error: "UNKNOWN", message: `Couldn't upload ${file.name}` }));
  if (!res.ok) throw new ApiError(res.status, data);
  return (data as { url: string }).url;
}
