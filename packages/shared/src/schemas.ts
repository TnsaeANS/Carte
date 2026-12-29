// Request body schemas. The API validates with these; the web app can reuse them for forms.
import { z } from "zod";
import {
  CATEGORIES,
  CONDITIONS,
  CONTACT_KINDS,
  CURRENCY,
  MAX_IMAGES_PER_ITEM,
  MAX_MESSAGE_LENGTH,
  MAX_TRADE_HOURS,
  UPLOAD_CONTENT_TYPES,
  VISIBILITIES,
} from "./enums";

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(200),
  displayName: z.string().trim().min(2).max(40),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const updateMeSchema = z.object({
  displayName: z.string().trim().min(2).max(40).optional(),
  bio: z.string().trim().max(500).optional(),
});

export const contactSchema = z.object({
  kind: z.enum(CONTACT_KINDS),
  label: z.string().trim().max(40).optional(),
  value: z.string().trim().min(1).max(200),
});
export type ContactInput = z.infer<typeof contactSchema>;

/**
 * An item photo: an http(s) URL (Vercel Blob uploads, pasted links), a photo the server stored itself
 * (`/api/files/<id>.<ext>`, when Vercel Blob isn't configured), or a demo photo bundled with the web app
 * (`/seed/<name>.jpg`, see apps/web/public/seed).
 */
export const imageUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .refine((s) => /^\/seed\/[a-z0-9-]+\.jpg$/.test(s) || /^\/api\/files\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(s) || (z.string().url().safeParse(s).success && /^https?:\/\//i.test(s)), {
    message: "Must be an http(s) link to an image",
  });

export const itemInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(2000).default(""),
  category: z.enum(CATEGORIES),
  condition: z.enum(CONDITIONS),
  authenticityNotes: z.string().trim().max(1000).nullable().optional(),
  visibility: z.enum(VISIBILITIES).default("PRIVATE"),
  imageUrls: z.array(imageUrlSchema).max(MAX_IMAGES_PER_ITEM).default([]),
});
export type ItemInput = z.infer<typeof itemInputSchema>;
export const itemUpdateSchema = itemInputSchema.partial();
export type ItemUpdate = z.infer<typeof itemUpdateSchema>;

export const listingsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.enum(CATEGORIES).optional(),
  condition: z.enum(CONDITIONS).optional(),
  limit: z.coerce.number().int().min(1).max(60).default(24),
  offset: z.coerce.number().int().min(0).default(0),
});
export type ListingsQuery = z.infer<typeof listingsQuerySchema>;

/** Money is stored in minor units (cents). Never use floats for money. */
export const moneySchema = z.object({
  amountMinor: z.number().int().positive().max(1_000_000_000_00),
  currency: z.string().trim().toUpperCase().pipe(z.literal(CURRENCY)),
});
export type MoneyInput = z.infer<typeof moneySchema>;

export const proposeTradeSchema = z.object({
  recipientId: z.string().uuid(),
  offeredItemIds: z.array(z.string().uuid()).max(20).default([]),
  requestedItemIds: z.array(z.string().uuid()).max(20).default([]),
  /** Optional money card; `side` says who pays. */
  money: moneySchema.extend({ side: z.enum(["PROPOSER", "RECIPIENT"]) }).optional(),
  expiresInHours: z.number().int().min(1).max(MAX_TRADE_HOURS).default(72),
  message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH).optional(),
});
export type ProposeTradeInput = z.infer<typeof proposeTradeSchema>;

/** Add something to YOUR OWN side of the offer. */
export const addEntrySchema = z.union([
  z.object({ itemId: z.string().uuid() }),
  z.object({ money: moneySchema }),
]);
export type AddEntryInput = z.infer<typeof addEntrySchema>;

export const askMoreSchema = z.object({
  message: z.string().trim().max(500).optional(),
});

export const messageSchema = z.object({
  body: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
});

export const problemSchema = z.object({
  reason: z.string().trim().min(1).max(1000),
});

/** POST /api/uploads/sign: the format of the photo about to be uploaded (after the browser shrinks it). */
export const uploadSignSchema = z.object({
  contentType: z.enum(UPLOAD_CONTENT_TYPES),
});
export type UploadSignInput = z.infer<typeof uploadSignSchema>;
