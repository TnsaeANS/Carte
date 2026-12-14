import type { Condition, Money, Rarity, TradeEventType, TradeStatus } from "@tradecards/shared";

export function formatMoney(m: Money) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: m.currency }).format(m.amountMinor / 100);
  } catch {
    return `${(m.amountMinor / 100).toFixed(2)} ${m.currency}`;
  }
}

/** "12.50" → 1250 (minor units). Returns null for invalid input. */
export function parseMoney(input: string): number | null {
  const n = Number(input.replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100);
}

export const conditionLabel: Record<Condition, string> = {
  NEW: "New",
  LIKE_NEW: "Like new",
  GOOD: "Good",
  FAIR: "Fair",
  POOR: "Poor",
};

export const rarityLabel: Record<Rarity, string> = {
  COMMON: "Common",
  UNCOMMON: "Uncommon",
  RARE: "Rare",
  EPIC: "Epic",
  LEGENDARY: "Legendary",
};

export const statusLabel: Record<TradeStatus, string> = {
  NEGOTIATING: "Negotiating",
  LOCKED: "Waiting for final accept",
  COMPLETED: "Completed",
  DECLINED: "Declined",
  EXPIRED: "Expired",
  CANCELLED: "Cancelled",
};

export function timeAgo(iso: string) {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function timeLeft(iso: string) {
  const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  if (s <= 0) return "expired";
  if (s < 3600) return `${Math.ceil(s / 60)}m left`;
  if (s < 86400) return `${Math.floor(s / 3600)}h left`;
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h left`;
}

/** Human text for a timeline event. `who` is the actor's name (or "System"). */
export function describeEvent(type: TradeEventType, who: string, payload: Record<string, unknown>): string {
  const item = (payload.itemName as string) ?? "an item";
  const money = payload.amountMinor ? formatMoney(payload as unknown as Money) : "money";
  switch (type) {
    case "TRADE_PROPOSED":
      return `${who} proposed this trade`;
    case "ITEM_ADDED":
      return `${who} added ${item}`;
    case "ITEM_REMOVED":
      return payload.reason ? `${item} was removed (no longer available)` : `${who} removed ${item}`;
    case "MONEY_ADDED":
      return `${who} added ${money}`;
    case "MONEY_REMOVED":
      return `${who} removed ${money}`;
    case "ASKED_FOR_MORE":
      return `${who} asked for more${payload.message ? `: “${payload.message as string}”` : ""}`;
    case "ACCEPTED":
      return `${who} accepted`;
    case "OFFER_FROZEN":
      return "Offer frozen — nothing can be added or removed now";
    case "COMPLETED":
      return "Trade completed 🎉";
    case "DECLINED":
      return payload.afterAskMore ? `${who} declined (final)` : `${who} declined`;
    case "EXPIRED":
      return "Trade expired";
    case "CANCELLED":
      return `${who} cancelled the trade`;
    case "CONTACT_SHARED":
      return `${who} shared their contact info`;
    case "CONTACT_REVEALED":
      return "Contact info is now visible to both of you";
    case "RECEIPT_CONFIRMED":
      return `${who} confirmed they received their items`;
    case "PROBLEM_REPORTED":
      return `${who} reported a problem${payload.reason ? `: “${payload.reason as string}”` : ""}`;
  }
}

/** "Alexis Moreau" → "AM", "drazil" → "DR". */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0]![0]! + parts[parts.length - 1]![0]! : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}
