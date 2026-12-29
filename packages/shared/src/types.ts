// API response shapes. Keep in sync with the serializers in apps/api.
import type {
  Category,
  Condition,
  ContactKind,
  Side,
  TradeEventType,
  TradeStatus,
  UnavailableReason,
  Visibility,
} from "./enums";

export interface UserSummary {
  id: string;
  displayName: string;
}

export interface Me extends UserSummary {
  email: string;
  bio: string;
}

export interface Profile extends UserSummary {
  bio: string;
  createdAt: string;
  stats: {
    /** Trades both sides confirmed as received, counted once per distinct partner. */
    confirmedPartners: number;
    completedTrades: number;
  };
}

export interface Contact {
  id: string;
  kind: ContactKind;
  label: string | null;
  value: string;
}

export interface Item {
  id: string;
  owner: UserSummary;
  name: string;
  description: string;
  category: Category;
  condition: Condition;
  authenticityNotes: string | null;
  visibility: Visibility;
  /** True while reserved by an active trade. */
  inTrade: boolean;
  /**
   * Which trade holds the item, and with whom. Only sent to the item's owner (in `/me/items`);
   * absent everywhere else so strangers never learn who you're trading with.
   */
  reservedIn?: { tradeId: string; partner: UserSummary } | null;
  imageUrls: string[];
  createdAt: string;
}

export interface Money {
  amountMinor: number;
  currency: string;
}

export interface TradeEntry {
  id: string;
  side: Side;
  kind: "ITEM" | "MONEY";
  item: (Item & { available: boolean; unavailableReason: UnavailableReason | null; reservedHere: boolean }) | null;
  money: Money | null;
}

/** Every action the server will accept from the viewer right now. The UI renders buttons from this. */
export type TradeAction =
  | "ADD"
  | "REMOVE"
  | "ASK_MORE"
  | "END_TURN"
  | "ACCEPT"
  | "DECLINE"
  | "CANCEL"
  | "MESSAGE"
  | "SHARE_CONTACT"
  | "CONFIRM_RECEIPT"
  | "REPORT_PROBLEM";

export interface Trade {
  id: string;
  proposer: UserSummary;
  recipient: UserSummary;
  status: TradeStatus;
  /** Whose turn it is to change the offer. Only meaningful while NEGOTIATING. */
  turn: Side;
  expiresAt: string;
  acceptedByProposerAt: string | null;
  acceptedByRecipientAt: string | null;
  lastAskedMoreAt: string | null;
  lastAskedMoreBy: string | null;
  receivedByProposerAt: string | null;
  receivedByRecipientAt: string | null;
  createdAt: string;
  entries: TradeEntry[];
  hasUnavailableItems: boolean;
  mySide: Side;
  allowedActions: TradeAction[];
  /** The other party's contacts, or null if not revealed to you yet. */
  theirContacts: Contact[] | null;
  iSharedContact: boolean;
}

export interface TradeListItem {
  id: string;
  status: TradeStatus;
  proposer: UserSummary;
  recipient: UserSummary;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  itemCount: number;
}

export type TimelineItem =
  | {
      kind: "event";
      id: string;
      type: TradeEventType;
      actor: UserSummary | null;
      payload: Record<string, unknown>;
      createdAt: string;
    }
  | {
      kind: "message";
      id: string;
      sender: UserSummary;
      body: string;
      createdAt: string;
    };

export interface Notification {
  id: string;
  tradeId: string;
  kind: "event" | "message";
  eventType: TradeEventType | null;
  actor: UserSummary | null;
  preview: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface ItemFailure {
  itemId: string;
  itemName: string;
  reason: UnavailableReason;
}

export interface ApiErrorBody {
  error: string;
  message: string;
  failures?: ItemFailure[];
}

/**
 * Where photo uploads go (GET /api/uploads/status): straight to Vercel Blob (ticket from POST /api/uploads/sign),
 * or to this server (POST /api/uploads/file) when Vercel Blob isn't configured.
 */
export interface UploadStatus {
  mode: "blob" | "local";
}

/**
 * Permission to upload one photo straight to Vercel Blob (POST /api/uploads/sign), valid for 10 minutes.
 * The browser calls `put(pathname, file, { access: "public", token: clientToken, contentType })` from `@vercel/blob/client`;
 * the result's `url` is the image URL. The token only allows this pathname, this content type and MAX_UPLOAD_BYTES.
 */
export interface UploadTicket {
  pathname: string;
  clientToken: string;
}
