import { useState } from "react";
import { Link } from "react-router";
import { useMe, useTrades } from "../api/hooks";
import { statusLabel, timeAgo, timeLeft } from "../lib/format";

export function TradesPage() {
  const [filter, setFilter] = useState<"active" | "past">("active");
  const { data: trades, isLoading } = useTrades(filter);
  const { data: me } = useMe();

  return (
    <>
      <h1>Trades</h1>
      <div className="chips">
        <button className={`chip ${filter === "active" ? "active" : ""}`} onClick={() => setFilter("active")}>
          Active
        </button>
        <button className={`chip ${filter === "past" ? "active" : ""}`} onClick={() => setFilter("past")}>
          Past
        </button>
      </div>
      {isLoading && <p className="muted">Loading…</p>}
      {trades?.length === 0 && (
        <p className="muted">
          No {filter} trades. <Link to="/#browse">Browse cards</Link> to start one.
        </p>
      )}
      <ul className="list">
        {trades?.map((t) => {
          const incoming = t.recipient.id === me?.id;
          const other = incoming ? t.proposer : t.recipient;
          return (
            <li key={t.id}>
              <Link to={`/trades/${t.id}`} className="list-row">
                <span>
                  {incoming ? "From" : "To"} <strong>{other.displayName}</strong> · {t.itemCount} item{t.itemCount === 1 ? "" : "s"}
                </span>
                <span className={`status status-${t.status.toLowerCase()}`}>{statusLabel[t.status]}</span>
                <span className="muted">
                  {t.status === "NEGOTIATING" || t.status === "LOCKED" ? timeLeft(t.expiresAt) : timeAgo(t.updatedAt)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
