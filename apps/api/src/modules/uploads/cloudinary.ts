// Signed direct uploads to Cloudinary. The file goes from the browser straight to Cloudinary;
// the API only signs the upload parameters, so the secret never leaves the server.
// Spec: https://cloudinary.com/documentation/authentication_signatures
import type { UploadTicket } from "@tradecards/shared";
import { createHash } from "node:crypto";

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

/** Parses the `cloudinary://<api_key>:<api_secret>@<cloud_name>` URL from the Cloudinary dashboard. */
export function parseCloudinaryUrl(url: string | undefined): CloudinaryConfig | null {
  if (!url) return null;
  const m = /^cloudinary:\/\/([^:]+):([^@]+)@([^/?#]+)/.exec(url.trim());
  if (!m) throw new Error("CLOUDINARY_URL must look like cloudinary://<api_key>:<api_secret>@<cloud_name>");
  return { apiKey: decodeURIComponent(m[1]!), apiSecret: decodeURIComponent(m[2]!), cloudName: m[3]! };
}

/** Cloudinary's signature: SHA-1 of the params sorted by name, joined as k=v&k=v, followed by the secret. */
export function signParams(params: Record<string, string>, apiSecret: string) {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(toSign + apiSecret).digest("hex");
}

/** Upload rules baked into every signature, so a client can't change them. */
const UPLOAD_RULES = {
  // Formats every browser can show. (iPhones turn HEIC into JPEG when a web page asks for a photo.)
  allowed_formats: "jpg,jpeg,png,webp",
  // Shrinks big phone photos on the way in: at most 1600px on the long side, stored as a sensible quality.
  transformation: "c_limit,w_1600,h_1600/q_auto",
};

/** A one-off ticket to upload one photo into `carte/items/<userId>`. Cloudinary rejects it after an hour. */
export function uploadTicket(cfg: CloudinaryConfig, userId: string, now = Date.now()): UploadTicket {
  const params = {
    ...UPLOAD_RULES,
    folder: `carte/items/${userId}`,
    timestamp: String(Math.floor(now / 1000)),
  };
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${cfg.cloudName}/image/upload`,
    fields: { ...params, api_key: cfg.apiKey, signature: signParams(params, cfg.apiSecret) },
  };
}
