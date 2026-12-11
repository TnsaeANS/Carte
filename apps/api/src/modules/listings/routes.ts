// Listings = the read-side "browse" view over items. The trade engine never uses this module.
// Browse shows items that are PUBLIC, not deleted, and not locked in a trade.
import { listingsQuerySchema } from "@tradecards/shared";
import { and, desc, eq, ilike, isNull, or, type SQL } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { items } from "../../db/schema";
import { parse } from "../../lib/validate";
import { loadItems, publicItem } from "../items/queries";

export async function listingRoutes(app: FastifyInstance) {
  const { db } = app;

  app.get("/listings", async (req) => {
    const q = parse(listingsQuerySchema, req.query);
    const filters: SQL[] = [
      eq(items.visibility, "PUBLIC"),
      isNull(items.deletedAt),
      isNull(items.reservedByTradeId),
    ];
    if (q.category) filters.push(eq(items.category, q.category));
    if (q.condition) filters.push(eq(items.condition, q.condition));
    if (q.rarity) filters.push(eq(items.rarity, q.rarity));
    if (q.q) {
      const pattern = `%${q.q.replace(/[%_\\]/g, "\\$&")}%`;
      filters.push(or(ilike(items.name, pattern), ilike(items.description, pattern))!);
    }
    // Fetch one extra row to know whether there's another page.
    const rows = await db
      .select({ id: items.id })
      .from(items)
      .where(and(...filters))
      .orderBy(desc(items.createdAt), desc(items.id))
      .limit(q.limit + 1)
      .offset(q.offset);
    const page = rows.slice(0, q.limit);
    const loaded = await loadItems(db, page.map((r) => r.id));
    return { items: page.map((r) => publicItem(loaded.get(r.id)!)), hasMore: rows.length > q.limit };
  });
}
