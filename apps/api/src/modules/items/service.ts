// Item CRUD. Items are the owned things; see docs/TRADE_RULES.md for how trades lock them.
import type { ItemInput, ItemUpdate } from "@tradecards/shared";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import type { Db, Tx } from "../../db/client";
import { itemImages, items, tradeOfferEntries, trades, users } from "../../db/schema";
import { conflict, forbidden, notFound } from "../../lib/errors";
import { recordEvent } from "../trades/events";
import { loadItems, publicItem } from "./queries";

export async function createItem(db: Db, ownerId: string, input: ItemInput) {
  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(items)
      .values({
        ownerId,
        name: input.name,
        description: input.description,
        category: input.category,
        condition: input.condition,
        rarity: input.rarity ?? null,
        authenticityNotes: input.authenticityNotes ?? null,
        visibility: input.visibility,
      })
      .returning({ id: items.id });
    await replaceImages(tx, row!.id, input.imageUrls);
    return row!.id;
  });
  return getItemForOwner(db, ownerId, id);
}

export async function updateItem(db: Db, userId: string, itemId: string, input: ItemUpdate) {
  await db.transaction(async (tx) => {
    const item = await lockOwnedItem(tx, userId, itemId);
    const { visibility, imageUrls, ...content } = input;
    const changesContent = Object.keys(content).length > 0 || imageUrls !== undefined;

    // Freeze item details while it's in any active trade, so the other party sees what they agreed to.
    if (changesContent && (await activeTradeIdsForItem(tx, itemId)).length > 0) {
      throw conflict("ITEM_IN_TRADE", "This item is part of an active trade. Edit it after the trade ends.");
    }
    if (visibility === "PRIVATE" && item.visibility === "PUBLIC") {
      await withdrawFromTrades(tx, item, "MADE_PRIVATE");
    }
    await tx
      .update(items)
      .set({ ...content, ...(visibility ? { visibility } : {}), updatedAt: new Date() })
      .where(eq(items.id, itemId));
    if (imageUrls !== undefined) await replaceImages(tx, itemId, imageUrls);
  });
  return getItemForOwner(db, userId, itemId);
}

/** Soft delete so trade history keeps working. */
export async function deleteItem(db: Db, userId: string, itemId: string) {
  await db.transaction(async (tx) => {
    const item = await lockOwnedItem(tx, userId, itemId);
    if (item.reservedByTradeId) {
      throw conflict("ITEM_IN_TRADE", "This item is locked in an active trade. Remove it from the trade first.");
    }
    await withdrawFromTrades(tx, item, "DELETED");
    await tx.update(items).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(items.id, itemId));
  });
}

export async function getItem(db: Db, viewerId: string | null, itemId: string) {
  const item = (await loadItems(db, [itemId])).get(itemId);
  if (!item || item.row.deletedAt) throw notFound("Item");
  const isOwner = viewerId === item.row.ownerId;
  if (item.visibility !== "PUBLIC" && !isOwner) {
    // Participants of a trade containing the item may also see it.
    const visibleViaTrade =
      viewerId !== null &&
      (await db
        .select({ id: trades.id })
        .from(tradeOfferEntries)
        .innerJoin(trades, eq(trades.id, tradeOfferEntries.tradeId))
        .where(
          and(
            eq(tradeOfferEntries.itemId, itemId),
            or(eq(trades.proposerId, viewerId), eq(trades.recipientId, viewerId)),
          ),
        )
        .limit(1)
        .then((rows) => rows.length > 0));
    if (!visibleViaTrade) throw notFound("Item");
  }
  return publicItem(item);
}

async function getItemForOwner(db: Db, ownerId: string, itemId: string) {
  const item = (await loadItems(db, [itemId])).get(itemId);
  if (!item || item.row.ownerId !== ownerId) throw notFound("Item");
  return publicItem(item);
}

/**
 * The owner's whole inventory: public and private, excluding deleted.
 * Each item also says which trade (and partner) holds it, so the UI can show "With Amanda".
 */
export async function listMyItems(db: Db, userId: string) {
  const rows = await db
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.ownerId, userId), isNull(items.deletedAt)))
    .orderBy(desc(items.createdAt));
  const loaded = await loadItems(db, rows.map((r) => r.id));

  const tradeIds = [...new Set([...loaded.values()].map((i) => i.row.reservedByTradeId).filter((id): id is string => id !== null))];
  const partners = new Map<string, { id: string; displayName: string }>();
  if (tradeIds.length > 0) {
    const tradeRows = await db
      .select({ id: trades.id, proposerId: trades.proposerId, recipientId: trades.recipientId })
      .from(trades)
      .where(inArray(trades.id, tradeIds));
    const otherIds = tradeRows.map((t) => (t.proposerId === userId ? t.recipientId : t.proposerId));
    const names = await db.select({ id: users.id, displayName: users.displayName }).from(users).where(inArray(users.id, otherIds));
    for (const t of tradeRows) {
      const otherId = t.proposerId === userId ? t.recipientId : t.proposerId;
      const other = names.find((u) => u.id === otherId);
      if (other) partners.set(t.id, other);
    }
  }

  return rows.map((r) => {
    const item = loaded.get(r.id)!;
    const tradeId = item.row.reservedByTradeId;
    const partner = tradeId ? partners.get(tradeId) : undefined;
    return { ...publicItem(item), reservedIn: tradeId && partner ? { tradeId, partner } : null };
  });
}

/** What others see on a profile: public, not deleted. Items in a trade are shown with inTrade=true. */
export async function listPublicItemsOf(db: Db, userId: string) {
  const rows = await db
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.ownerId, userId), eq(items.visibility, "PUBLIC"), isNull(items.deletedAt)))
    .orderBy(desc(items.createdAt));
  const loaded = await loadItems(db, rows.map((r) => r.id));
  return rows.map((r) => publicItem(loaded.get(r.id)!));
}

// ---------- helpers ----------

async function lockOwnedItem(tx: Tx, userId: string, itemId: string) {
  const [item] = await tx.select().from(items).where(eq(items.id, itemId)).for("update");
  if (!item || item.deletedAt) throw notFound("Item");
  if (item.ownerId !== userId) throw forbidden("You don't own this item");
  return item;
}

async function replaceImages(tx: Tx, itemId: string, urls: string[]) {
  await tx.delete(itemImages).where(eq(itemImages.itemId, itemId));
  if (urls.length > 0) {
    await tx.insert(itemImages).values(urls.map((url, position) => ({ itemId, url, position })));
  }
}

async function activeTradeIdsForItem(tx: Tx, itemId: string) {
  const rows = await tx
    .select({ tradeId: trades.id })
    .from(tradeOfferEntries)
    .innerJoin(trades, eq(trades.id, tradeOfferEntries.tradeId))
    .where(and(eq(tradeOfferEntries.itemId, itemId), inArray(trades.status, ["NEGOTIATING", "LOCKED"])));
  return rows.map((r) => r.tradeId);
}

/**
 * The owner is pulling an UNRESERVED item (delist or delete). Unreserved items in a trade are
 * always ones the other party requested. Rule (TRADE_RULES.md §6):
 *   - in a LOCKED trade: refuse (the offer is frozen)
 *   - in a NEGOTIATING trade: remove the entry and log a system ITEM_REMOVED event
 * Reserved items are left alone: making a reserved item private doesn't affect its trade.
 */
async function withdrawFromTrades(tx: Tx, item: typeof items.$inferSelect, reason: "MADE_PRIVATE" | "DELETED") {
  const rows = await tx
    .select({ entryId: tradeOfferEntries.id, trade: trades })
    .from(tradeOfferEntries)
    .innerJoin(trades, eq(trades.id, tradeOfferEntries.tradeId))
    .where(and(eq(tradeOfferEntries.itemId, item.id), inArray(trades.status, ["NEGOTIATING", "LOCKED"])))
    .for("update", { of: trades });

  for (const { entryId, trade } of rows) {
    if (trade.id === item.reservedByTradeId) continue;
    if (trade.status === "LOCKED") {
      throw conflict("ITEM_IN_TRADE", "This item is in a trade that's waiting for final acceptance. Decline it first.");
    }
    await tx.delete(tradeOfferEntries).where(eq(tradeOfferEntries.id, entryId));
    await recordEvent(tx, {
      trade,
      actorId: null,
      type: "ITEM_REMOVED",
      payload: { itemId: item.id, itemName: item.name, side: trade.proposerId === item.ownerId ? "PROPOSER" : "RECIPIENT", reason },
      notify: [trade.proposerId, trade.recipientId],
    });
  }
}
