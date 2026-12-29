// Single source of truth for enum values. The DB schema and the UI both import these.

export const CATEGORIES = [
  "cards",
  "collectibles",
  "games",
  "digital",
  "electronics",
  "books",
  "clothing",
  "art",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CONDITIONS = ["NEW", "LIKE_NEW", "GOOD", "FAIR", "POOR"] as const;
export type Condition = (typeof CONDITIONS)[number];

export const VISIBILITIES = ["PRIVATE", "PUBLIC"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const TRADE_STATUSES = [
  "NEGOTIATING",
  "LOCKED",
  "COMPLETED",
  "DECLINED",
  "EXPIRED",
  "CANCELLED",
] as const;
export type TradeStatus = (typeof TRADE_STATUSES)[number];

/** States in which a trade can still change and may hold item reservations. */
export const ACTIVE_TRADE_STATUSES = ["NEGOTIATING", "LOCKED"] as const satisfies readonly TradeStatus[];
/** States in which chat is open. DECLINED/EXPIRED/CANCELLED are read-only. */
export const CHAT_OPEN_STATUSES = ["NEGOTIATING", "LOCKED", "COMPLETED"] as const satisfies readonly TradeStatus[];

export const SIDES = ["PROPOSER", "RECIPIENT"] as const;
export type Side = (typeof SIDES)[number];

export const ENTRY_KINDS = ["ITEM", "MONEY"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export const TRADE_EVENT_TYPES = [
  "TRADE_PROPOSED",
  "ITEM_ADDED",
  "ITEM_REMOVED",
  "MONEY_ADDED",
  "MONEY_REMOVED",
  "ASKED_FOR_MORE",
  "TURN_ENDED",
  "ACCEPTED",
  "OFFER_FROZEN",
  "COMPLETED",
  "DECLINED",
  "EXPIRED",
  "CANCELLED",
  "CONTACT_SHARED",
  "CONTACT_REVEALED",
  "RECEIPT_CONFIRMED",
  "PROBLEM_REPORTED",
] as const;
export type TradeEventType = (typeof TRADE_EVENT_TYPES)[number];

export const CONTACT_KINDS = ["EMAIL", "PHONE", "HANDLE", "OTHER"] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

export const UNAVAILABLE_REASONS = [
  "DELETED",
  "NOT_OWNED",
  "RESERVED_BY_OTHER_TRADE",
  "NOT_PUBLIC",
] as const;
export type UnavailableReason = (typeof UNAVAILABLE_REASONS)[number];

/** Platform cap on how long a trade can stay open (decision: 7 days). */
export const MAX_TRADE_HOURS = 168;
export const DEFAULT_TRADE_HOURS = 72;
/** The only currency money can be offered in (Ethiopian birr). */
export const CURRENCY = "ETB";
/** Quick amounts in the money pickers, in whole birr. Any other amount can be typed. */
export const MONEY_NOTES = [100, 300, 500] as const;
export const MAX_IMAGES_PER_ITEM = 5;
/** Largest photo a user can upload, after the browser has shrunk it (apps/web/src/api/upload.ts). */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** Photo formats every browser can show. (iPhones turn HEIC into JPEG when a web page asks for a photo.) */
export const UPLOAD_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type UploadContentType = (typeof UPLOAD_CONTENT_TYPES)[number];
export const MAX_MESSAGE_LENGTH = 2000;
export const MESSAGES_PER_MINUTE = 10;
