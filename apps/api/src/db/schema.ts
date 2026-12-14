// Database schema. Change this file, then run `pnpm db:generate` to create a migration.
// Trade rules that this schema enforces are documented in docs/TRADE_RULES.md.
import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
/**
 * For timeline rows: real wall-clock time, not transaction start time, so several events
 * written in one transaction get increasing timestamps. Ties are broken by `seq`.
 */
const timelineCreatedAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().default(sql`clock_timestamp()`);
const ts = (name: string) => timestamp(name, { withTimezone: true });

// ---------- users & auth ----------

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  bio: text("bio").notNull().default(""),
  createdAt: createdAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** sha256 of the cookie token; the raw token is never stored. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Contact methods. Never public: shown only to a trade partner after reveal. */
export const userContacts = pgTable(
  "user_contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    label: text("label"),
    value: text("value").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("user_contacts_user_idx").on(t.userId),
    check("user_contacts_kind_chk", sql`${t.kind} IN ('EMAIL','PHONE','HANDLE','OTHER')`),
  ],
);

// ---------- trades ----------

export const trades = pgTable(
  "trades",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proposerId: uuid("proposer_id")
      .notNull()
      .references(() => users.id),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => users.id),
    status: text("status").notNull().default("NEGOTIATING"),
    /** Whose turn it is while NEGOTIATING. Proposing is the proposer's first turn, so the recipient goes next. */
    turn: text("turn").notNull().default("RECIPIENT"),
    expiresAt: ts("expires_at").notNull(),
    acceptedByProposerAt: ts("accepted_by_proposer_at"),
    acceptedByRecipientAt: ts("accepted_by_recipient_at"),
    lastAskedMoreAt: ts("last_asked_more_at"),
    lastAskedMoreBy: uuid("last_asked_more_by").references(() => users.id),
    receivedByProposerAt: ts("received_by_proposer_at"),
    receivedByRecipientAt: ts("received_by_recipient_at"),
    /** Future: public trade history. Unused in the MVP. */
    isPublic: boolean("is_public").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("trades_proposer_idx").on(t.proposerId, t.updatedAt),
    index("trades_recipient_idx").on(t.recipientId, t.updatedAt),
    index("trades_active_expiry_idx")
      .on(t.expiresAt)
      .where(sql`${t.status} IN ('NEGOTIATING','LOCKED')`),
    check(
      "trades_status_chk",
      sql`${t.status} IN ('NEGOTIATING','LOCKED','COMPLETED','DECLINED','EXPIRED','CANCELLED')`,
    ),
    check("trades_turn_chk", sql`${t.turn} IN ('PROPOSER','RECIPIENT')`),
    check("trades_distinct_parties_chk", sql`${t.proposerId} <> ${t.recipientId}`),
    // LOCKED means exactly one side has accepted; COMPLETED means both have.
    check(
      "trades_accept_state_chk",
      sql`(${t.status} <> 'LOCKED' OR (${t.acceptedByProposerAt} IS NULL) <> (${t.acceptedByRecipientAt} IS NULL))
      AND (${t.status} <> 'COMPLETED' OR (${t.acceptedByProposerAt} IS NOT NULL AND ${t.acceptedByRecipientAt} IS NOT NULL))`,
    ),
  ],
);

// ---------- items ----------

export const items = pgTable(
  "items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    category: text("category").notNull(),
    condition: text("condition").notNull(),
    /** Retired: no longer read or written by the app. Kept so existing values aren't lost. */
    rarity: text("rarity"),
    authenticityNotes: text("authenticity_notes"),
    /** Who can see it. Independent of locking. */
    visibility: text("visibility").notNull().default("PRIVATE"),
    /** The lock. Non-null means reserved by that (active) trade. */
    reservedByTradeId: uuid("reserved_by_trade_id").references(() => trades.id),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("items_owner_idx").on(t.ownerId),
    index("items_reserved_idx").on(t.reservedByTradeId),
    // Browse index: public, unlocked, not deleted.
    index("items_browse_idx")
      .on(t.category, t.createdAt)
      .where(sql`${t.visibility} = 'PUBLIC' AND ${t.deletedAt} IS NULL AND ${t.reservedByTradeId} IS NULL`),
    check("items_visibility_chk", sql`${t.visibility} IN ('PRIVATE','PUBLIC')`),
    check("items_condition_chk", sql`${t.condition} IN ('NEW','LIKE_NEW','GOOD','FAIR','POOR')`),
    check(
      "items_rarity_chk",
      sql`${t.rarity} IS NULL OR ${t.rarity} IN ('COMMON','UNCOMMON','RARE','EPIC','LEGENDARY')`,
    ),
    check("items_deleted_unlocked_chk", sql`${t.deletedAt} IS NULL OR ${t.reservedByTradeId} IS NULL`),
  ],
);

export const itemImages = pgTable(
  "item_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [uniqueIndex("item_images_position_uq").on(t.itemId, t.position)],
);

export const tradeOfferEntries = pgTable(
  "trade_offer_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tradeId: uuid("trade_id")
      .notNull()
      .references(() => trades.id),
    side: text("side").notNull(),
    kind: text("kind").notNull(),
    itemId: uuid("item_id").references(() => items.id),
    /** Minor units (cents). */
    moneyAmountMinor: bigint("money_amount_minor", { mode: "number" }),
    currency: text("currency"),
    createdAt: createdAt(),
  },
  (t) => [
    index("entries_trade_idx").on(t.tradeId),
    index("entries_item_idx").on(t.itemId),
    uniqueIndex("entries_item_once_per_trade_uq").on(t.tradeId, t.itemId),
    // Decision: one money card per trade.
    uniqueIndex("entries_one_money_per_trade_uq")
      .on(t.tradeId)
      .where(sql`${t.kind} = 'MONEY'`),
    check("entries_side_chk", sql`${t.side} IN ('PROPOSER','RECIPIENT')`),
    check(
      "entries_kind_chk",
      sql`(${t.kind} = 'ITEM' AND ${t.itemId} IS NOT NULL AND ${t.moneyAmountMinor} IS NULL AND ${t.currency} IS NULL)
       OR (${t.kind} = 'MONEY' AND ${t.itemId} IS NULL AND ${t.moneyAmountMinor} > 0 AND ${t.currency} IS NOT NULL)`,
    ),
  ],
);

/** Append-only audit log. Never UPDATE or DELETE rows. */
export const tradeEvents = pgTable(
  "trade_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tradeId: uuid("trade_id")
      .notNull()
      .references(() => trades.id),
    /** Null for system events (expiry, auto-removal). */
    actorId: uuid("actor_id").references(() => users.id),
    eventType: text("event_type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    /** Insertion order; tie-breaker for the timeline. */
    seq: bigserial("seq", { mode: "number" }).notNull(),
    createdAt: timelineCreatedAt(),
  },
  (t) => [index("trade_events_trade_idx").on(t.tradeId, t.createdAt)],
);

export const tradeMessages = pgTable(
  "trade_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tradeId: uuid("trade_id")
      .notNull()
      .references(() => trades.id),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => users.id),
    body: text("body").notNull(),
    seq: bigserial("seq", { mode: "number" }).notNull(),
    createdAt: timelineCreatedAt(),
    editedAt: ts("edited_at"),
    deletedAt: ts("deleted_at"),
  },
  (t) => [
    index("trade_messages_trade_idx").on(t.tradeId, t.createdAt),
    index("trade_messages_sender_idx").on(t.senderId, t.createdAt),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tradeId: uuid("trade_id")
      .notNull()
      .references(() => trades.id),
    tradeEventId: uuid("trade_event_id").references(() => tradeEvents.id),
    tradeMessageId: uuid("trade_message_id").references(() => tradeMessages.id),
    readAt: ts("read_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("notifications_user_idx").on(t.userId, t.createdAt),
    check(
      "notifications_one_target_chk",
      sql`(${t.tradeEventId} IS NULL) <> (${t.tradeMessageId} IS NULL)`,
    ),
  ],
);
