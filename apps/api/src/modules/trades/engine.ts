// THE TRADE ENGINE. Every rule here is specified in docs/TRADE_RULES.md — read it before changing anything.
//
// Ground rules for this file:
//  1. Every mutation runs in ONE transaction that first locks the trade row (SELECT ... FOR UPDATE).
//  2. Every state change writes its trade event(s) in that same transaction (recordEvent).
//  3. An item is reserved only when its OWNER commits it: by proposing/adding it, or by accepting.
//  4. Item reservation/transfer uses conditional UPDATEs and checks the row count.
import { MESSAGES_PER_MINUTE, type AddEntryInput, type ItemFailure, type ProposeTradeInput, type Side } from "@tradecards/shared";
import { and, count, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client";
import { items, notifications, tradeMessages, tradeOfferEntries, trades, users } from "../../db/schema";
import { AppError, badRequest, conflict, forbidden, notFound } from "../../lib/errors";
import { loadItems, type ItemRow } from "../items/queries";
import { recordEvent } from "./events";

export type TradeRow = typeof trades.$inferSelect;
export type EntryRow = typeof tradeOfferEntries.$inferSelect;

const ACTIVE = ["NEGOTIATING", "LOCKED"] as const;
const isActive = (t: TradeRow) => (ACTIVE as readonly string[]).includes(t.status);

// ---------- small helpers ----------

export function sideOf(trade: TradeRow, userId: string): Side {
  if (trade.proposerId === userId) return "PROPOSER";
  if (trade.recipientId === userId) return "RECIPIENT";
  throw notFound("Trade"); // don't reveal that the trade exists
}
export const ownerOfSide = (trade: TradeRow, side: Side) => (side === "PROPOSER" ? trade.proposerId : trade.recipientId);
const otherParty = (trade: TradeRow, userId: string) => (trade.proposerId === userId ? trade.recipientId : trade.proposerId);

function requireStatus(trade: TradeRow, ...allowed: string[]) {
  if (!allowed.includes(trade.status)) {
    throw conflict("INVALID_TRADE_STATE", `This action isn't allowed while the trade is ${trade.status}`);
  }
}

/** Only the side whose turn it is may change the offer or be the first to accept it. */
function requireTurn(trade: TradeRow, userId: string) {
  if (trade.turn !== sideOf(trade, userId)) {
    throw conflict("NOT_YOUR_TURN", "It's the other trader's turn. You can make changes again once they're done.");
  }
}

/** Hand the turn to the other side. The caller must hold the trade lock and record the event. */
async function passTurn(tx: Tx, trade: TradeRow, userId: string) {
  const from = sideOf(trade, userId);
  const updated = await tx
    .update(trades)
    .set({ turn: from === "PROPOSER" ? "RECIPIENT" : "PROPOSER" })
    .where(and(eq(trades.id, trade.id), eq(trades.status, "NEGOTIATING"), eq(trades.turn, from)))
    .returning({ id: trades.id });
  if (updated.length !== 1) throw conflict("INVALID_TRADE_STATE", "The trade changed. Refresh and try again.");
}

async function lockTrade(tx: Tx, tradeId: string) {
  const [trade] = await tx.select().from(trades).where(eq(trades.id, tradeId)).for("update");
  if (!trade) throw notFound("Trade");
  return trade;
}

/**
 * Why an item in an offer can't be traded right now, or null if it can.
 * Reserved-by-this-trade items are fine. Unreserved items must still be owned by their side and PUBLIC.
 */
export function unavailableReason(trade: TradeRow, entry: EntryRow, item: ItemRow): ItemFailure["reason"] | null {
  if (item.deletedAt) return "DELETED";
  if (item.ownerId !== ownerOfSide(trade, entry.side as Side)) return "NOT_OWNED";
  if (item.reservedByTradeId === trade.id) return null;
  if (item.reservedByTradeId !== null) return "RESERVED_BY_OTHER_TRADE";
  if (item.visibility !== "PUBLIC") return "NOT_PUBLIC";
  return null;
}

async function loadEntriesWithItems(tx: Tx | Db, tradeId: string) {
  const entries = await tx.select().from(tradeOfferEntries).where(eq(tradeOfferEntries.tradeId, tradeId));
  const itemIds = entries.flatMap((e) => (e.itemId ? [e.itemId] : []));
  const loaded = await loadItems(tx, itemIds);
  return { entries, items: loaded };
}

function failuresFor(trade: TradeRow, entries: EntryRow[], loaded: Awaited<ReturnType<typeof loadItems>>) {
  const failures: ItemFailure[] = [];
  for (const entry of entries) {
    if (!entry.itemId) continue;
    const item = loaded.get(entry.itemId)!;
    const reason = unavailableReason(trade, entry, item.row);
    if (reason) failures.push({ itemId: item.id, itemName: item.name, reason });
  }
  return failures;
}

/** Reserve `userId`'s own items on their side that aren't reserved yet. Unavailable ones are simply skipped here. */
async function reserveOwnSide(tx: Tx, trade: TradeRow, userId: string, entries: EntryRow[]) {
  const side = sideOf(trade, userId);
  const ids = entries.filter((e) => e.side === side && e.itemId).map((e) => e.itemId!);
  if (ids.length === 0) return;
  await tx
    .update(items)
    .set({ reservedByTradeId: trade.id, updatedAt: new Date() })
    .where(and(inArray(items.id, ids), eq(items.ownerId, userId), isNull(items.reservedByTradeId), isNull(items.deletedAt)));
}

// ---------- expiry ----------

/**
 * End a trade and release every item it reserved. Shared by Decline, Cancel and Expire.
 * The caller must hold the trade lock.
 */
async function endTrade(
  tx: Tx,
  trade: TradeRow,
  status: "DECLINED" | "CANCELLED" | "EXPIRED",
  actorId: string | null,
  payload: Record<string, unknown> = {},
) {
  const updated = await tx
    .update(trades)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(trades.id, trade.id), inArray(trades.status, [...ACTIVE])))
    .returning({ id: trades.id });
  if (updated.length !== 1) throw conflict("INVALID_TRADE_STATE", "This trade has already ended");
  await tx
    .update(items)
    .set({ reservedByTradeId: null, updatedAt: new Date() })
    .where(eq(items.reservedByTradeId, trade.id));
  await recordEvent(tx, { trade, actorId, type: status, payload, notify: [trade.proposerId, trade.recipientId] });
}

/** Expire one trade if it's overdue. Safe to call anywhere, any time (lazy expiry on read). */
export async function expireIfDue(db: Db, tradeId: string) {
  await db.transaction(async (tx) => {
    const trade = await lockTrade(tx, tradeId).catch(() => null);
    if (trade && isActive(trade) && trade.expiresAt <= new Date()) {
      await endTrade(tx, trade, "EXPIRED", null);
    }
  });
}

/** Expire every overdue trade, optionally only those involving one user. Used by the background job. */
export async function expireOverdue(db: Db, opts: { userId?: string } = {}) {
  const rows = await db
    .select({ id: trades.id })
    .from(trades)
    .where(
      and(
        inArray(trades.status, [...ACTIVE]),
        lte(trades.expiresAt, new Date()),
        opts.userId ? or(eq(trades.proposerId, opts.userId), eq(trades.recipientId, opts.userId)) : undefined,
      ),
    );
  for (const { id } of rows) await expireIfDue(db, id);
  return rows.length;
}

/** Expire overdue trades that are holding items in this trade, so they don't block it. */
async function expireBlockers(db: Db, tradeId: string) {
  const rows = await db
    .selectDistinct({ id: trades.id })
    .from(tradeOfferEntries)
    .innerJoin(items, eq(items.id, tradeOfferEntries.itemId))
    .innerJoin(trades, eq(trades.id, items.reservedByTradeId))
    .where(
      and(
        eq(tradeOfferEntries.tradeId, tradeId),
        sql`${trades.id} <> ${tradeId}`,
        inArray(trades.status, [...ACTIVE]),
        lte(trades.expiresAt, new Date()),
      ),
    );
  for (const { id } of rows) await expireIfDue(db, id);
}

/**
 * Run a mutation on a trade: lazy-expire it, then lock it and check the user is a participant.
 * If the trade expired, the mutation is refused.
 */
async function withTrade<T>(db: Db, tradeId: string, userId: string, fn: (tx: Tx, trade: TradeRow) => Promise<T>) {
  await expireIfDue(db, tradeId);
  return db.transaction(async (tx) => {
    const trade = await lockTrade(tx, tradeId);
    sideOf(trade, userId); // participant check
    return fn(tx, trade);
  });
}

// ---------- propose ----------

export async function proposeTrade(db: Db, proposerId: string, input: ProposeTradeInput) {
  if (input.recipientId === proposerId) throw badRequest("You can't trade with yourself");
  const recipient = await db.query.users.findFirst({ where: eq(users.id, input.recipientId) });
  if (!recipient) throw notFound("User");

  const offered = [...new Set(input.offeredItemIds)];
  const requested = [...new Set(input.requestedItemIds)];
  if (offered.length + (input.money?.side === "PROPOSER" ? 1 : 0) === 0) {
    throw badRequest("Offer at least one item or money", "EMPTY_SIDE");
  }
  if (requested.length + (input.money?.side === "RECIPIENT" ? 1 : 0) === 0) {
    throw badRequest("Request at least one item or money", "EMPTY_SIDE");
  }
  if (offered.length + requested.length === 0) throw badRequest("A trade needs at least one item", "EMPTY_SIDE");

  return db.transaction(async (tx) => {
    const [trade] = await tx
      .insert(trades)
      .values({
        proposerId,
        recipientId: input.recipientId,
        turn: "RECIPIENT", // proposing was the proposer's turn
        expiresAt: new Date(Date.now() + input.expiresInHours * 3_600_000),
      })
      .returning();

    // Requested items must be the recipient's, PUBLIC, and not locked. They are NOT reserved (rule 3).
    const loaded = await loadItems(tx, [...offered, ...requested]);
    const failures: ItemFailure[] = [];
    for (const id of requested) {
      const it = loaded.get(id);
      if (!it) throw notFound("Item");
      const reason = unavailableReason(trade!, { side: "RECIPIENT" } as EntryRow, it.row);
      if (reason) failures.push({ itemId: id, itemName: it.name, reason });
    }
    // Offered items: the proposer commits them now, so reserve them.
    if (offered.length > 0) {
      const reserved = await tx
        .update(items)
        .set({ reservedByTradeId: trade!.id, updatedAt: new Date() })
        .where(
          and(inArray(items.id, offered), eq(items.ownerId, proposerId), isNull(items.reservedByTradeId), isNull(items.deletedAt)),
        )
        .returning({ id: items.id });
      const got = new Set(reserved.map((r) => r.id));
      for (const id of offered.filter((i) => !got.has(i))) {
        const it = loaded.get(id);
        if (!it) throw notFound("Item");
        failures.push({
          itemId: id,
          itemName: it.name,
          reason: it.row.deletedAt ? "DELETED" : it.row.ownerId !== proposerId ? "NOT_OWNED" : "RESERVED_BY_OTHER_TRADE",
        });
      }
    }
    if (failures.length > 0) throw conflict("ITEMS_UNAVAILABLE", "Some items can't be traded right now", failures);

    const entryValues = [
      ...offered.map((itemId) => ({ tradeId: trade!.id, side: "PROPOSER", kind: "ITEM", itemId })),
      ...requested.map((itemId) => ({ tradeId: trade!.id, side: "RECIPIENT", kind: "ITEM", itemId })),
      ...(input.money
        ? [
            {
              tradeId: trade!.id,
              side: input.money.side,
              kind: "MONEY",
              moneyAmountMinor: input.money.amountMinor,
              currency: input.money.currency,
            },
          ]
        : []),
    ];
    await tx.insert(tradeOfferEntries).values(entryValues);

    await recordEvent(tx, {
      trade: trade!,
      actorId: proposerId,
      type: "TRADE_PROPOSED",
      payload: {
        offered: offered.map((id) => ({ itemId: id, itemName: loaded.get(id)!.name })),
        requested: requested.map((id) => ({ itemId: id, itemName: loaded.get(id)!.name })),
        money: input.money ?? null,
      },
      notify: [input.recipientId],
    });
    if (input.message) {
      await tx.insert(tradeMessages).values({ tradeId: trade!.id, senderId: proposerId, body: input.message });
    }
    return trade!.id;
  });
}

// ---------- negotiate ----------

/** Add an item or money to YOUR OWN side. Your item is reserved immediately. */
export async function addEntry(db: Db, userId: string, tradeId: string, input: AddEntryInput) {
  return withTrade(db, tradeId, userId, async (tx, trade) => {
    requireStatus(trade, "NEGOTIATING");
    requireTurn(trade, userId);
    const side = sideOf(trade, userId);

    if ("money" in input) {
      const [existing] = await tx
        .select({ id: tradeOfferEntries.id })
        .from(tradeOfferEntries)
        .where(and(eq(tradeOfferEntries.tradeId, trade.id), eq(tradeOfferEntries.kind, "MONEY")));
      if (existing) throw conflict("MONEY_EXISTS", "This trade already has a money card. Remove it first.");
      await tx.insert(tradeOfferEntries).values({
        tradeId: trade.id,
        side,
        kind: "MONEY",
        moneyAmountMinor: input.money.amountMinor,
        currency: input.money.currency,
      });
      await recordEvent(tx, {
        trade,
        actorId: userId,
        type: "MONEY_ADDED",
        payload: { side, ...input.money },
        notify: [otherParty(trade, userId)],
      });
      return;
    }

    const [already] = await tx
      .select({ id: tradeOfferEntries.id })
      .from(tradeOfferEntries)
      .where(and(eq(tradeOfferEntries.tradeId, trade.id), eq(tradeOfferEntries.itemId, input.itemId)));
    if (already) throw conflict("ALREADY_IN_TRADE", "That item is already in this trade");

    const item = (await loadItems(tx, [input.itemId])).get(input.itemId);
    if (!item || item.row.deletedAt) throw notFound("Item");
    if (item.row.ownerId !== userId) throw forbidden("You can only add your own items. Use “Ask for more” to request items.");

    const reserved = await tx
      .update(items)
      .set({ reservedByTradeId: trade.id, updatedAt: new Date() })
      .where(and(eq(items.id, input.itemId), isNull(items.reservedByTradeId), isNull(items.deletedAt)))
      .returning({ id: items.id });
    if (reserved.length !== 1) {
      throw conflict("ITEMS_UNAVAILABLE", "That item is locked in another trade", [
        { itemId: item.id, itemName: item.name, reason: "RESERVED_BY_OTHER_TRADE" },
      ]);
    }
    await tx.insert(tradeOfferEntries).values({ tradeId: trade.id, side, kind: "ITEM", itemId: input.itemId });
    await recordEvent(tx, {
      trade,
      actorId: userId,
      type: "ITEM_ADDED",
      payload: { side, itemId: item.id, itemName: item.name },
      notify: [otherParty(trade, userId)],
    });
  });
}

/** Remove an entry from YOUR OWN side. Your item is unlocked immediately. */
export async function removeEntry(db: Db, userId: string, tradeId: string, entryId: string) {
  return withTrade(db, tradeId, userId, async (tx, trade) => {
    requireStatus(trade, "NEGOTIATING");
    requireTurn(trade, userId);
    const side = sideOf(trade, userId);
    const [entry] = await tx
      .select()
      .from(tradeOfferEntries)
      .where(and(eq(tradeOfferEntries.id, entryId), eq(tradeOfferEntries.tradeId, trade.id)));
    if (!entry) throw notFound("Offer entry");
    if (entry.side !== side) throw forbidden("Only the owner can remove things from their side");

    await tx.delete(tradeOfferEntries).where(eq(tradeOfferEntries.id, entry.id));
    if (entry.kind === "ITEM") {
      const [item] = await tx
        .update(items)
        .set({ reservedByTradeId: null, updatedAt: new Date() })
        .where(and(eq(items.id, entry.itemId!), eq(items.reservedByTradeId, trade.id)))
        .returning({ name: items.name });
      const name = item?.name ?? (await tx.select({ name: items.name }).from(items).where(eq(items.id, entry.itemId!)))[0]?.name;
      await recordEvent(tx, {
        trade,
        actorId: userId,
        type: "ITEM_REMOVED",
        payload: { side, itemId: entry.itemId, itemName: name },
        notify: [otherParty(trade, userId)],
      });
    } else {
      await recordEvent(tx, {
        trade,
        actorId: userId,
        type: "MONEY_REMOVED",
        payload: { side, amountMinor: entry.moneyAmountMinor, currency: entry.currency },
        notify: [otherParty(trade, userId)],
      });
    }
  });
}

/** "I'm done with my turn." Hands the turn over; with no changes made, it's a pass. */
export async function endTurn(db: Db, userId: string, tradeId: string) {
  return withTrade(db, tradeId, userId, async (tx, trade) => {
    requireStatus(trade, "NEGOTIATING");
    requireTurn(trade, userId);
    await passTurn(tx, trade, userId);
    await recordEvent(tx, {
      trade,
      actorId: userId,
      type: "TURN_ENDED",
      payload: { side: sideOf(trade, userId) },
      notify: [otherParty(trade, userId)],
    });
  });
}

/**
 * "Your side isn't worth it." A message + notification; never touches the offer.
 * On your own turn it also ends the turn, so the other side can respond. While waiting it's just a nudge.
 */
export async function askForMore(db: Db, userId: string, tradeId: string, message?: string) {
  return withTrade(db, tradeId, userId, async (tx, trade) => {
    requireStatus(trade, "NEGOTIATING");
    const now = new Date();
    const endedTurn = trade.turn === sideOf(trade, userId);
    if (endedTurn) await passTurn(tx, trade, userId);
    await tx.update(trades).set({ lastAskedMoreAt: now, lastAskedMoreBy: userId }).where(eq(trades.id, trade.id));
    await recordEvent(tx, {
      trade,
      actorId: userId,
      type: "ASKED_FOR_MORE",
      payload: { ...(message ? { message } : {}), endedTurn },
      notify: [otherParty(trade, userId)],
    });
  });
}

// ---------- accept ----------

/**
 * Accept #1 (from NEGOTIATING, on your turn): freeze the offer → LOCKED. Reserves only the ACCEPTOR's own items.
 * Accept #2 (from LOCKED, by the other party): reserve their items, transfer everything → COMPLETED.
 * If any item can't be traded, nothing changes and a 409 lists the failures.
 */
export async function acceptTrade(db: Db, userId: string, tradeId: string) {
  await expireBlockers(db, tradeId);
  return withTrade(db, tradeId, userId, async (tx, trade) => {
    requireStatus(trade, "NEGOTIATING", "LOCKED");
    const side = sideOf(trade, userId);
    const myAcceptedAt = side === "PROPOSER" ? trade.acceptedByProposerAt : trade.acceptedByRecipientAt;
    if (myAcceptedAt) throw conflict("ALREADY_ACCEPTED", "You already accepted. Waiting for the other party.");
    if (trade.status === "NEGOTIATING") requireTurn(trade, userId);

    const { entries } = await loadEntriesWithItems(tx, trade.id);
    if (!entries.some((e) => e.side === "PROPOSER") || !entries.some((e) => e.side === "RECIPIENT")) {
      throw conflict("EMPTY_SIDE", "Both sides need something on the table before accepting");
    }

    await reserveOwnSide(tx, trade, userId, entries);
    const { items: loaded } = await loadEntriesWithItems(tx, trade.id);
    const failures = failuresFor(trade, entries, loaded);
    if (failures.length > 0) {
      // Throwing rolls back the reservation above. Trade stays exactly as it was.
      throw conflict("ITEMS_UNAVAILABLE", "Some items can't be traded right now. Remove or replace them.", failures);
    }

    const now = new Date();
    const acceptedField = side === "PROPOSER" ? { acceptedByProposerAt: now } : { acceptedByRecipientAt: now };
    const other = otherParty(trade, userId);

    if (trade.status === "NEGOTIATING") {
      const updated = await tx
        .update(trades)
        .set({ status: "LOCKED", ...acceptedField })
        .where(and(eq(trades.id, trade.id), eq(trades.status, "NEGOTIATING")))
        .returning({ id: trades.id });
      if (updated.length !== 1) throw conflict("INVALID_TRADE_STATE", "The trade changed. Refresh and try again.");
      await recordEvent(tx, { trade, actorId: userId, type: "ACCEPTED", notify: [other] });
      await recordEvent(tx, { trade, actorId: null, type: "OFFER_FROZEN" });
      return { status: "LOCKED" as const };
    }

    // LOCKED → COMPLETED. Every item must now be reserved by this trade; move each side's items to the other party.
    const itemEntries = entries.filter((e) => e.kind === "ITEM");
    const unreserved = itemEntries.filter((e) => loaded.get(e.itemId!)!.row.reservedByTradeId !== trade.id);
    if (unreserved.length > 0) throw new AppError(500, "INVARIANT_VIOLATION", "Unreserved item in a completing trade");

    for (const fromSide of ["PROPOSER", "RECIPIENT"] as const) {
      const ids = itemEntries.filter((e) => e.side === fromSide).map((e) => e.itemId!);
      if (ids.length === 0) continue;
      const moved = await tx
        .update(items)
        .set({
          ownerId: ownerOfSide(trade, fromSide === "PROPOSER" ? "RECIPIENT" : "PROPOSER"),
          reservedByTradeId: null,
          visibility: "PRIVATE", // lands in the new owner's hand; they choose whether to list it
          updatedAt: now,
        })
        .where(and(inArray(items.id, ids), eq(items.reservedByTradeId, trade.id), eq(items.ownerId, ownerOfSide(trade, fromSide))))
        .returning({ id: items.id });
      if (moved.length !== ids.length) throw new AppError(500, "INVARIANT_VIOLATION", "Item transfer count mismatch");
    }

    const updated = await tx
      .update(trades)
      .set({ status: "COMPLETED", ...acceptedField })
      .where(and(eq(trades.id, trade.id), eq(trades.status, "LOCKED")))
      .returning({ id: trades.id });
    if (updated.length !== 1) throw conflict("INVALID_TRADE_STATE", "The trade changed. Refresh and try again.");
    await recordEvent(tx, { trade, actorId: userId, type: "ACCEPTED", notify: [other] });
    await recordEvent(tx, { trade, actorId: null, type: "COMPLETED", notify: [trade.proposerId, trade.recipientId] });
    await recordEvent(tx, { trade, actorId: null, type: "CONTACT_REVEALED" });
    return { status: "COMPLETED" as const };
  });
}

// ---------- end ----------

/** Either party, any active state. Always available — never trap a user. */
export async function declineTrade(db: Db, userId: string, tradeId: string) {
  return withTrade(db, tradeId, userId, async (tx, trade) => {
    requireStatus(trade, ...ACTIVE);
    await endTrade(tx, trade, "DECLINED", userId, { afterAskMore: trade.lastAskedMoreBy === userId });
  });
}

/** Proposer only, before anyone accepted. */
export async function cancelTrade(db: Db, userId: string, tradeId: string) {
  return withTrade(db, tradeId, userId, async (tx, trade) => {
    if (trade.proposerId !== userId) throw forbidden("Only the proposer can cancel. Use Decline instead.");
    requireStatus(trade, "NEGOTIATING");
    await endTrade(tx, trade, "CANCELLED", userId);
  });
}

// ---------- contact & after-trade ----------

/** Share MY contact info early (optional). Contacts are revealed to both automatically on completion. */
export async function shareContact(db: Db, userId: string, tradeId: string) {
  return withTrade(db, tradeId, userId, async (tx, trade) => {
    requireStatus(trade, ...ACTIVE);
    await recordEvent(tx, { trade, actorId: userId, type: "CONTACT_SHARED", notify: [otherParty(trade, userId)] });
  });
}

export async function confirmReceipt(db: Db, userId: string, tradeId: string) {
  return withTrade(db, tradeId, userId, async (tx, trade) => {
    requireStatus(trade, "COMPLETED");
    const side = sideOf(trade, userId);
    const field = side === "PROPOSER" ? "receivedByProposerAt" : "receivedByRecipientAt";
    if (trade[field]) throw conflict("ALREADY_CONFIRMED", "You already confirmed receipt");
    await tx.update(trades).set({ [field]: new Date() }).where(eq(trades.id, trade.id));
    await recordEvent(tx, { trade, actorId: userId, type: "RECEIPT_CONFIRMED", notify: [otherParty(trade, userId)] });
  });
}

export async function reportProblem(db: Db, userId: string, tradeId: string, reason: string) {
  return withTrade(db, tradeId, userId, async (tx, trade) => {
    requireStatus(trade, "COMPLETED");
    await recordEvent(tx, {
      trade,
      actorId: userId,
      type: "PROBLEM_REPORTED",
      payload: { reason },
      notify: [otherParty(trade, userId)],
    });
  });
}

// ---------- chat ----------

export async function postMessage(db: Db, userId: string, tradeId: string, body: string) {
  return withTrade(db, tradeId, userId, async (tx, trade) => {
    requireStatus(trade, "NEGOTIATING", "LOCKED", "COMPLETED");
    const [recent] = await tx
      .select({ n: count() })
      .from(tradeMessages)
      .where(and(eq(tradeMessages.senderId, userId), gt(tradeMessages.createdAt, new Date(Date.now() - 60_000))));
    if ((recent?.n ?? 0) >= MESSAGES_PER_MINUTE) {
      throw new AppError(429, "RATE_LIMITED", "You're sending messages too fast. Wait a moment.");
    }
    const [message] = await tx.insert(tradeMessages).values({ tradeId: trade.id, senderId: userId, body }).returning();
    await tx
      .insert(notifications)
      .values({ userId: otherParty(trade, userId), tradeId: trade.id, tradeMessageId: message!.id });
    await tx.update(trades).set({ updatedAt: new Date() }).where(eq(trades.id, trade.id));
    return message!;
  });
}
