// One timeline, two kinds of rows: system-style event lines and chat bubbles.
import type { TimelineItem } from "@tradecards/shared";
import { describeEvent, timeAgo } from "../lib/format";

export function Timeline({ items, myId }: { items: TimelineItem[]; myId: string }) {
  if (items.length === 0) return <p className="muted">Nothing yet.</p>;
  return (
    <>
      {items.map((item) =>
        item.kind === "event" ? (
          <EventRow key={item.id} item={item} myId={myId} />
        ) : (
          <MessageBubble key={item.id} item={item} mine={item.sender.id === myId} />
        ),
      )}
    </>
  );
}

function EventRow({ item, myId }: { item: Extract<TimelineItem, { kind: "event" }>; myId: string }) {
  const who = item.actor ? (item.actor.id === myId ? "You" : item.actor.displayName) : "System";
  const important = item.type === "OFFER_FROZEN" || item.type === "COMPLETED";
  return (
    <div className={`event-row ${important ? "important" : ""}`}>
      <span>{describeEvent(item.type, who, item.payload)}</span>
      <time title={new Date(item.createdAt).toLocaleString()}>{timeAgo(item.createdAt)}</time>
    </div>
  );
}

function MessageBubble({ item, mine }: { item: Extract<TimelineItem, { kind: "message" }>; mine: boolean }) {
  return (
    <div className={`bubble-row ${mine ? "mine" : "theirs"}`}>
      <div className="bubble">
        {!mine && <div className="bubble-author">{item.sender.displayName}</div>}
        <div className="pre">{item.body || <em className="muted">message deleted</em>}</div>
        <time title={new Date(item.createdAt).toLocaleString()}>{timeAgo(item.createdAt)}</time>
      </div>
    </div>
  );
}
