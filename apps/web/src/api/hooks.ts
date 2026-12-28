// Query hooks. Query keys live here so cache invalidation stays consistent.
import type { Contact, Item, ListingsQuery, Me, Notification, Profile, TimelineItem, Trade, TradeListItem, UploadStatus } from "@tradecards/shared";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "./client";

export const keys = {
  me: ["me"] as const,
  myItems: ["me", "items"] as const,
  contacts: ["me", "contacts"] as const,
  listings: (q: Partial<ListingsQuery>) => ["listings", q] as const,
  item: (id: string) => ["item", id] as const,
  profile: (id: string) => ["user", id] as const,
  userItems: (id: string) => ["user", id, "items"] as const,
  trades: (filter: string) => ["trades", filter] as const,
  trade: (id: string) => ["trade", id] as const,
  timeline: (id: string) => ["trade", id, "timeline"] as const,
  notifications: ["notifications"] as const,
  unread: ["notifications", "unread"] as const,
  uploadStatus: ["uploads", "status"] as const,
};

/** Polling intervals (MVP real-time). Swap for SSE/WebSockets later without touching pages. */
export const POLL = { trade: 4000, notifications: 15000 };

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: () =>
      api<Me>("/me").catch((e) => {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }),
    staleTime: 60_000,
  });
}

export const useMyItems = () => useQuery({ queryKey: keys.myItems, queryFn: () => api<Item[]>("/me/items") });
export const useContacts = () => useQuery({ queryKey: keys.contacts, queryFn: () => api<Contact[]>("/me/contacts") });

export function useListings(q: Partial<ListingsQuery>) {
  const params = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== "") as [string, string][]);
  return useQuery({
    queryKey: keys.listings(q),
    queryFn: () => api<{ items: Item[]; hasMore: boolean }>(`/listings?${params}`),
  });
}

/** Where photo uploads go: Cloudinary, or this server when Cloudinary isn't configured. */
export const useUploadStatus = () =>
  useQuery({ queryKey: keys.uploadStatus, queryFn: () => api<UploadStatus>("/uploads/status"), staleTime: Infinity });

export const useItem = (id: string) => useQuery({ queryKey: keys.item(id), queryFn: () => api<Item>(`/items/${id}`) });
export const useProfile = (id: string) => useQuery({ queryKey: keys.profile(id), queryFn: () => api<Profile>(`/users/${id}`) });
export const useUserItems = (id: string) =>
  useQuery({ queryKey: keys.userItems(id), queryFn: () => api<Item[]>(`/users/${id}/items`) });

export const useTrades = (filter: "active" | "past" | "all", enabled = true) =>
  useQuery({ queryKey: keys.trades(filter), queryFn: () => api<TradeListItem[]>(`/trades?filter=${filter}`), enabled });

export const useTrade = (id: string) =>
  useQuery({ queryKey: keys.trade(id), queryFn: () => api<Trade>(`/trades/${id}`), refetchInterval: POLL.trade });
export const useTimeline = (id: string) =>
  useQuery({ queryKey: keys.timeline(id), queryFn: () => api<TimelineItem[]>(`/trades/${id}/timeline`), refetchInterval: POLL.trade });

export const useNotifications = () =>
  useQuery({ queryKey: keys.notifications, queryFn: () => api<Notification[]>("/notifications") });
export const useUnreadCount = (enabled: boolean) =>
  useQuery({
    queryKey: keys.unread,
    queryFn: () => api<{ count: number }>("/notifications/unread-count"),
    refetchInterval: POLL.notifications,
    enabled,
  });
