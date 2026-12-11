import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link } from "react-router";
import { api } from "../api/client";
import { keys, useMe, useNotifications } from "../api/hooks";
import { describeEvent, timeAgo } from "../lib/format";

export function NotificationsPage() {
  const { data: notes } = useNotifications();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const readAll = useMutation({
    mutationFn: () => api("/notifications/read-all", { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.unread }),
  });
  // Opening this page marks everything as read (after it has been shown once).
  useEffect(() => {
    if (notes?.some((n) => !n.readAt)) readAll.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes?.length]);

  return (
    <>
      <h1>Notifications</h1>
      {notes?.length === 0 && <p className="muted">You're all caught up.</p>}
      <ul className="list">
        {notes?.map((n) => {
          const who = n.actor ? (n.actor.id === me?.id ? "You" : n.actor.displayName) : "System";
          const text = n.kind === "message" ? `${who}: ${n.preview ?? ""}` : describeEvent(n.eventType!, who, n.preview ? { message: n.preview } : {});
          return (
            <li key={n.id}>
              <Link to={`/trades/${n.tradeId}`} className={`list-row ${n.readAt ? "" : "unread"}`}>
                <span>{text}</span>
                <span className="muted">{timeAgo(n.createdAt)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
