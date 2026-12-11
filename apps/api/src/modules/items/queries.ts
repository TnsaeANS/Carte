import type { Category, Condition, Item, Rarity, Visibility } from "@tradecards/shared";
import { asc, eq, inArray } from "drizzle-orm";
import type { DbOrTx } from "../../db/client";
import { itemImages, items, users } from "../../db/schema";

export type ItemRow = typeof items.$inferSelect;

/** Loads items (with owner and images) and returns them as API objects, keyed by id. */
export async function loadItems(db: DbOrTx, ids: string[]): Promise<Map<string, Item & { row: ItemRow }>> {
  const result = new Map<string, Item & { row: ItemRow }>();
  if (ids.length === 0) return result;
  const rows = await db
    .select({ item: items, ownerName: users.displayName })
    .from(items)
    .innerJoin(users, eq(users.id, items.ownerId))
    .where(inArray(items.id, ids));
  const images = await db
    .select()
    .from(itemImages)
    .where(inArray(itemImages.itemId, ids))
    .orderBy(asc(itemImages.position));

  for (const { item, ownerName } of rows) {
    result.set(item.id, {
      ...toItem(item, ownerName, images.filter((i) => i.itemId === item.id).map((i) => i.url)),
      row: item,
    });
  }
  return result;
}

export function toItem(item: ItemRow, ownerName: string, imageUrls: string[]): Item {
  return {
    id: item.id,
    owner: { id: item.ownerId, displayName: ownerName },
    name: item.name,
    description: item.description,
    category: item.category as Category,
    condition: item.condition as Condition,
    rarity: item.rarity as Rarity | null,
    authenticityNotes: item.authenticityNotes,
    visibility: item.visibility as Visibility,
    inTrade: item.reservedByTradeId !== null,
    imageUrls,
    createdAt: item.createdAt.toISOString(),
  };
}

/** Strip the internal row before sending to clients. */
export function publicItem<T extends Item & { row?: ItemRow }>(item: T): Item {
  const { row: _row, ...rest } = item;
  return rest;
}
