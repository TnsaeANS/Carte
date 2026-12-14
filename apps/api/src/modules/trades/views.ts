// Read side of trades: the trade page, the trade list, and the merged timeline.
import type { Contact, ContactKind, Side, TimelineItem, Trade, TradeAction, TradeEventType, TradeListItem, TradeStatus } from "@tradecards/shared";
import { and, asc, count, desc, eq, inArray, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "../../db/client";
import { tradeEvents, tradeMessages, tradeOfferEntries, trades, userContacts, users } from "../../db/schema";
import { notFound } from "../../lib/errors";
import { loadItems, publicItem } from "../items/queries";
import { expireIfDue, expireOverdue, sideOf, unavailableReason, type TradeRow } from "./engine";

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** The single place that decides which buttons a viewer gets. Must agree with engine.ts. */
export function allowedActions(
  trade: TradeRow,
  side: Side,
  ctx: { hasUnavailableItems: boolean; bothSidesFilled: boolean; iSharedContact: boolean },
): TradeAction[] {
  const actions: TradeAction[] = [];
  const iAccepted = side === "PROPOSER" ? trade.acceptedByProposerAt : trade.acceptedByRecipientAt;
  const iReceived = side === "PROPOSER" ? trade.receivedByProposerAt : trade.receivedByRecipientAt;
  const canAccept = !iAccepted && !ctx.hasUnavailableItems && ctx.bothSidesFilled;

  switch (trade.status as TradeStatus) {
    case "NEGOTIATING":
      // Only the side whose turn it is can change or accept the offer. Everything else stays open to both.
      if (trade.turn === side) {
        actions.push("ADD", "REMOVE", "END_TURN");
        if (canAccept) actions.push("ACCEPT");
      }
      actions.push("ASK_MORE");
      actions.push("DECLINE");
      if (side === "PROPOSER") actions.push("CANCEL");
      actions.push("MESSAGE");
      if (!ctx.iSharedContact) actions.push("SHARE_CONTACT");
      break;
    case "LOCKED":
      if (canAccept) actions.push("ACCEPT");
      actions.push("DECLINE", "MESSAGE");
      if (!ctx.iSharedContact) actions.push("SHARE_CONTACT");
      break;
    case "COMPLETED":
      actions.push("MESSAGE");
      if (!iReceived) actions.push("CONFIRM_RECEIPT");
      actions.push("REPORT_PROBLEM");
      break;
    default:
      break; // DECLINED / EXPIRED / CANCELLED are read-only
  }
  return actions;
}

export async function getTrade(db: Db, viewerId: string, tradeId: string): Promise<Trade> {
  await expireIfDue(db, tradeId);
  const proposer = alias(users, "proposer");
  const recipient = alias(users, "recipient");
  const [row] = await db
    .select({ trade: trades, proposerName: proposer.displayName, recipientName: recipient.displayName })
    .from(trades)
    .innerJoin(proposer, eq(proposer.id, trades.proposerId))
    .innerJoin(recipient, eq(recipient.id, trades.recipientId))
    .where(eq(trades.id, tradeId));
  if (!row) throw notFound("Trade");
  const { trade } = row;
  const mySide = sideOf(trade, viewerId); // 404s for non-participants
  const theirId = mySide === "PROPOSER" ? trade.recipientId : trade.proposerId;

  const entries = await db
    .select()
    .from(tradeOfferEntries)
    .where(eq(tradeOfferEntries.tradeId, trade.id))
    .orderBy(asc(tradeOfferEntries.createdAt));
  const loaded = await loadItems(db, entries.flatMap((e) => (e.itemId ? [e.itemId] : [])));
  const active = trade.status === "NEGOTIATING" || trade.status === "LOCKED";

  const viewEntries = entries.map((e) => {
    const item = e.itemId ? loaded.get(e.itemId)! : null;
    const reason = item && active ? unavailableReason(trade, e, item.row) : null;
    return {
      id: e.id,
      side: e.side as Side,
      kind: e.kind as "ITEM" | "MONEY",
      item: item
        ? { ...publicItem(item), available: reason === null, unavailableReason: reason, reservedHere: item.row.reservedByTradeId === trade.id }
        : null,
      money: e.kind === "MONEY" ? { amountMinor: e.moneyAmountMinor!, currency: e.currency! } : null,
    };
  });
  const hasUnavailableItems = viewEntries.some((e) => e.item && !e.item.available);

  const shares = await db
    .select({ actorId: tradeEvents.actorId })
    .from(tradeEvents)
    .where(and(eq(tradeEvents.tradeId, trade.id), eq(tradeEvents.eventType, "CONTACT_SHARED")));
  const completed = trade.status === "COMPLETED";
  const iSharedContact = completed || shares.some((s) => s.actorId === viewerId);
  const theyShared = completed || shares.some((s) => s.actorId === theirId);

  let theirContacts: Contact[] | null = null;
  if (theyShared) {
    const rows = await db.select().from(userContacts).where(eq(userContacts.userId, theirId)).orderBy(asc(userContacts.createdAt));
    theirContacts = rows.map((c) => ({ id: c.id, kind: c.kind as ContactKind, label: c.label, value: c.value }));
  }

  return {
    id: trade.id,
    proposer: { id: trade.proposerId, displayName: row.proposerName },
    recipient: { id: trade.recipientId, displayName: row.recipientName },
    status: trade.status as TradeStatus,
    turn: trade.turn as Side,
    expiresAt: trade.expiresAt.toISOString(),
    acceptedByProposerAt: iso(trade.acceptedByProposerAt),
    acceptedByRecipientAt: iso(trade.acceptedByRecipientAt),
    lastAskedMoreAt: iso(trade.lastAskedMoreAt),
    lastAskedMoreBy: trade.lastAskedMoreBy,
    receivedByProposerAt: iso(trade.receivedByProposerAt),
    receivedByRecipientAt: iso(trade.receivedByRecipientAt),
    createdAt: trade.createdAt.toISOString(),
    entries: viewEntries,
    hasUnavailableItems,
    mySide,
    allowedActions: allowedActions(trade, mySide, {
      hasUnavailableItems,
      bothSidesFilled: entries.some((e) => e.side === "PROPOSER") && entries.some((e) => e.side === "RECIPIENT"),
      iSharedContact,
    }),
    theirContacts,
    iSharedContact,
  };
}

export async function listTrades(db: Db, userId: string, filter: "active" | "past" | "all"): Promise<TradeListItem[]> {
  await expireOverdue(db, { userId });
  const proposer = alias(users, "proposer");
  const recipient = alias(users, "recipient");
  const statusFilter =
    filter === "active"
      ? inArray(trades.status, ["NEGOTIATING", "LOCKED"])
      : filter === "past"
        ? inArray(trades.status, ["COMPLETED", "DECLINED", "EXPIRED", "CANCELLED"])
        : undefined;
  const rows = await db
    .select({
      trade: trades,
      proposerName: proposer.displayName,
      recipientName: recipient.displayName,
      itemCount: count(tradeOfferEntries.itemId),
    })
    .from(trades)
    .innerJoin(proposer, eq(proposer.id, trades.proposerId))
    .innerJoin(recipient, eq(recipient.id, trades.recipientId))
    .leftJoin(tradeOfferEntries, eq(tradeOfferEntries.tradeId, trades.id))
    .where(and(or(eq(trades.proposerId, userId), eq(trades.recipientId, userId)), statusFilter))
    .groupBy(trades.id, proposer.displayName, recipient.displayName)
    .orderBy(desc(trades.updatedAt))
    .limit(100);
  return rows.map(({ trade, proposerName, recipientName, itemCount }) => ({
    id: trade.id,
    status: trade.status as TradeStatus,
    proposer: { id: trade.proposerId, displayName: proposerName },
    recipient: { id: trade.recipientId, displayName: recipientName },
    expiresAt: trade.expiresAt.toISOString(),
    createdAt: trade.createdAt.toISOString(),
    updatedAt: trade.updatedAt.toISOString(),
    itemCount: Number(itemCount),
  }));
}

/**
 * Events and chat messages merged into one list, oldest first, ties broken by insertion order (seq).
 * MVP: trades are short, so we return the whole thing. Add keyset pagination when needed.
 */
export async function getTimeline(db: Db, viewerId: string, tradeId: string): Promise<TimelineItem[]> {
  const [trade] = await db.select().from(trades).where(eq(trades.id, tradeId));
  if (!trade) throw notFound("Trade");
  sideOf(trade, viewerId); // participants only (messages are private)

  const nameOf = new Map<string, string>();
  const parties = await db
    .select({ id: users.id, name: users.displayName })
    .from(users)
    .where(inArray(users.id, [trade.proposerId, trade.recipientId]));
  for (const p of parties) nameOf.set(p.id, p.name);
  const summary = (id: string) => ({ id, displayName: nameOf.get(id) ?? "Unknown" });

  const events = await db.select().from(tradeEvents).where(eq(tradeEvents.tradeId, tradeId));
  const messages = await db.select().from(tradeMessages).where(eq(tradeMessages.tradeId, tradeId));

  const timeline: (TimelineItem & { seq: number })[] = [
    ...events.map((e) => ({
      kind: "event" as const,
      id: e.id,
      type: e.eventType as TradeEventType,
      actor: e.actorId ? summary(e.actorId) : null,
      payload: e.payload,
      createdAt: e.createdAt.toISOString(),
      seq: e.seq,
    })),
    ...messages.map((m) => ({
      kind: "message" as const,
      id: m.id,
      sender: summary(m.senderId),
      body: m.deletedAt ? "" : m.body,
      createdAt: m.createdAt.toISOString(),
      seq: m.seq,
    })),
  ];
  // ISO strings only have millisecond precision, so sort on the Date values plus seq.
  return timeline
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.kind.localeCompare(b.kind) || a.seq - b.seq)
    .map(({ seq: _seq, ...item }) => item);
}
