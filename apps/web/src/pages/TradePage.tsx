// The trade page: offer board + action bar + merged timeline (events and chat) + composer.
// Buttons are driven by `trade.allowedActions` from the server — don't re-implement the rules here.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Trade, TradeAction, TradeEntry } from "@tradecards/shared";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { api } from "../api/client";
import { keys, useMe, useMyItems, useTimeline, useTrade } from "../api/hooks";
import { ErrorText } from "../components/ErrorText";
import { CardGrid, ItemCard } from "../components/ItemCard";
import { Timeline } from "../components/Timeline";
import { formatMoney, parseMoney, statusLabel, timeLeft } from "../lib/format";

export function TradePage() {
  const { id = "" } = useParams();
  const { data: trade, error } = useTrade(id);
  const { data: me } = useMe();
  const qc = useQueryClient();

  const act = useMutation({
    mutationFn: ({ path, method = "POST", body }: { path: string; method?: string; body?: unknown }) =>
      api<Trade>(`/trades/${id}${path}`, { method, body }),
    onSuccess: (fresh) => {
      qc.setQueryData(keys.trade(id), fresh);
      qc.invalidateQueries({ queryKey: keys.timeline(id) });
      qc.invalidateQueries({ queryKey: keys.myItems });
    },
  });

  if (error) return <ErrorText error={error} />;
  if (!trade || !me) return <p className="muted">Loading…</p>;

  const can = (a: TradeAction) => trade.allowedActions.includes(a);
  const them = trade.mySide === "PROPOSER" ? trade.recipient : trade.proposer;
  const theirSide = trade.mySide === "PROPOSER" ? "RECIPIENT" : "PROPOSER";
  const myEntries = trade.entries.filter((e) => e.side === trade.mySide);
  const theirEntries = trade.entries.filter((e) => e.side === theirSide);
  const iAccepted = trade.mySide === "PROPOSER" ? trade.acceptedByProposerAt : trade.acceptedByRecipientAt;
  const active = trade.status === "NEGOTIATING" || trade.status === "LOCKED";

  return (
    <div className="trade-page">
      <header className="trade-head">
        <div>
          <h1>
            Trade with <Link to={`/users/${them.id}`}>{them.displayName}</Link>
          </h1>
          <span className={`status status-${trade.status.toLowerCase()}`}>{statusLabel[trade.status]}</span>
          {active && <span className="muted"> · {timeLeft(trade.expiresAt)}</span>}
        </div>
      </header>

      {trade.status === "LOCKED" && (
        <p className="notice">
          {iAccepted
            ? `You accepted. The offer is frozen — waiting for ${them.displayName} to accept.`
            : `${them.displayName} accepted. The offer is frozen — accept to complete the trade, or decline.`}
        </p>
      )}
      {trade.hasUnavailableItems && active && (
        <p className="error">Some items are no longer available. Their owner needs to remove or replace them before anyone can accept.</p>
      )}

      <div className="offer-board">
        <OfferSide title={`${them.displayName} gives`} entries={theirEntries} />
        <OfferSide
          title="You give"
          entries={myEntries}
          onRemove={can("REMOVE") ? (entryId) => act.mutate({ path: `/entries/${entryId}`, method: "DELETE" }) : undefined}
        />
      </div>

      <ActionBar trade={trade} can={can} act={act.mutate} pending={act.isPending} />
      <ErrorText error={act.error} />

      {trade.theirContacts && <ContactsPanel name={them.displayName} trade={trade} />}

      <section className="panel timeline-panel">
        <h2>Timeline</h2>
        <TradeTimeline tradeId={trade.id} myId={me.id} />
        {can("MESSAGE") ? <Composer tradeId={trade.id} /> : <p className="muted">This trade has ended. The conversation is read-only.</p>}
      </section>
    </div>
  );
}

function OfferSide({ title, entries, onRemove }: { title: string; entries: TradeEntry[]; onRemove?: (entryId: string) => void }) {
  return (
    <section className="panel offer-side">
      <h2>{title}</h2>
      {entries.length === 0 && <p className="muted">Nothing yet.</p>}
      <CardGrid>
        {entries.map((e) =>
          e.item ? (
            <ItemCard
              key={e.id}
              item={e.item}
              to={`/items/${e.item.id}`}
              dimmed={!e.item.available}
              badge={!e.item.available ? "Unavailable" : e.item.reservedHere ? "🔒 Locked" : undefined}
              footer={onRemove && <button className="btn small" onClick={() => onRemove(e.id)}>Remove</button>}
            />
          ) : (
            <div key={e.id} className="card money-card">
              <div className="card-click">
                <div className="money-amount">{formatMoney(e.money!)}</div>
                <div className="card-meta">Money · paid off-platform</div>
              </div>
              {onRemove && (
                <div className="card-footer">
                  <button className="btn small" onClick={() => onRemove(e.id)}>
                    Remove
                  </button>
                </div>
              )}
            </div>
          ),
        )}
      </CardGrid>
    </section>
  );
}

type Act = (v: { path: string; method?: string; body?: unknown }) => void;

function ActionBar({ trade, can, act, pending }: { trade: Trade; can: (a: TradeAction) => boolean; act: Act; pending: boolean }) {
  const [panel, setPanel] = useState<null | "add" | "ask" | "decline" | "problem">(null);
  const [text, setText] = useState("");
  const close = () => {
    setPanel(null);
    setText("");
  };
  const askedBefore = trade.lastAskedMoreBy !== null;
  const myId = trade.mySide === "PROPOSER" ? trade.proposer.id : trade.recipient.id;
  const iAskedMore = trade.lastAskedMoreBy === myId;

  if (trade.allowedActions.filter((a) => a !== "MESSAGE").length === 0) return null;

  return (
    <div className="action-bar panel">
      <div className="row wrap">
        {can("ACCEPT") && (
          <button className="btn primary" disabled={pending} onClick={() => act({ path: "/accept" })}>
            {trade.status === "LOCKED" ? "Accept & complete" : "Accept"}
          </button>
        )}
        {can("ADD") && (
          <button className="btn" onClick={() => setPanel(panel === "add" ? null : "add")}>
            + Add to my side
          </button>
        )}
        {can("ASK_MORE") && (
          <button className="btn link" onClick={() => setPanel(panel === "ask" ? null : "ask")}>
            Ask for more
          </button>
        )}
        {can("SHARE_CONTACT") && (
          <button
            className="btn link"
            disabled={pending}
            onClick={() => confirm("Share your contact info with the other party now? This can't be undone.") && act({ path: "/share-contact" })}
          >
            Share my contact
          </button>
        )}
        {can("CONFIRM_RECEIPT") && (
          <button className="btn primary" disabled={pending} onClick={() => act({ path: "/confirm-receipt" })}>
            I received my items
          </button>
        )}
        {can("REPORT_PROBLEM") && (
          <button className="btn link" onClick={() => setPanel(panel === "problem" ? null : "problem")}>
            Something went wrong
          </button>
        )}
        <span className="spacer" />
        {can("CANCEL") && (
          <button className="btn link" disabled={pending} onClick={() => confirm("Cancel this trade?") && act({ path: "/cancel" })}>
            Cancel trade
          </button>
        )}
        {can("DECLINE") && (
          <button
            className="btn danger"
            disabled={pending}
            onClick={() => (trade.status === "NEGOTIATING" && !askedBefore ? setPanel("decline") : act({ path: "/decline" }))}
          >
            {iAskedMore ? "Decline (final)" : "Decline"}
          </button>
        )}
      </div>

      {panel === "add" && <AddPanel act={act} onDone={close} trade={trade} />}
      {panel === "ask" && (
        <form
          className="subpanel"
          onSubmit={(e) => {
            e.preventDefault();
            act({ path: "/ask-more", body: { message: text.trim() || undefined } });
            close();
          }}
        >
          <input placeholder="Optional: what would make it worth it?" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
          <button className="btn primary">Send request</button>
        </form>
      )}
      {panel === "decline" && (
        <div className="subpanel">
          <span>Want to ask them to add more instead?</span>
          <button className="btn primary" onClick={() => setPanel("ask")}>
            Ask for more
          </button>
          <button
            className="btn danger"
            onClick={() => {
              act({ path: "/decline" });
              close();
            }}
          >
            Decline anyway
          </button>
        </div>
      )}
      {panel === "problem" && (
        <form
          className="subpanel"
          onSubmit={(e) => {
            e.preventDefault();
            act({ path: "/report-problem", body: { reason: text } });
            close();
          }}
        >
          <input placeholder="What went wrong?" value={text} onChange={(e) => setText(e.target.value)} required maxLength={1000} />
          <button className="btn danger">Report</button>
        </form>
      )}
    </div>
  );
}

function AddPanel({ trade, act, onDone }: { trade: Trade; act: Act; onDone: () => void }) {
  const { data: myItems } = useMyItems();
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const inTrade = new Set(trade.entries.map((e) => e.item?.id));
  const candidates = myItems?.filter((i) => !i.inTrade && !inTrade.has(i.id)) ?? [];
  const hasMoney = trade.entries.some((e) => e.kind === "MONEY");
  const amountMinor = parseMoney(amount);

  return (
    <div className="subpanel column">
      <p className="muted">Adding an item locks it in this trade until you remove it or the trade ends.</p>
      {candidates.length > 0 ? (
        <CardGrid>
          {candidates.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              onToggle={() => {
                act({ path: "/entries", body: { itemId: item.id } });
                onDone();
              }}
            />
          ))}
        </CardGrid>
      ) : (
        <p className="muted">No free items in your hand.</p>
      )}
      {!hasMoney && (
        <form
          className="row"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (!amountMinor) return;
            act({ path: "/entries", body: { money: { amountMinor, currency } } });
            onDone();
          }}
        >
          <span>Or add money I pay:</span>
          <input inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <input value={currency} maxLength={3} onChange={(e) => setCurrency(e.target.value.toUpperCase())} style={{ width: "5em" }} />
          <button className="btn" disabled={!amountMinor}>
            Add money
          </button>
        </form>
      )}
    </div>
  );
}

function ContactsPanel({ name, trade }: { name: string; trade: Trade }) {
  return (
    <section className="panel contacts">
      <h2>{name}'s contact info</h2>
      {trade.theirContacts!.length === 0 ? (
        <p className="muted">They haven't added any contact methods yet. Use the chat below.</p>
      ) : (
        <ul>
          {trade.theirContacts!.map((c) => (
            <li key={c.id}>
              <strong>{c.label || c.kind.toLowerCase()}:</strong> {c.value}
            </li>
          ))}
        </ul>
      )}
      <p className="notice">
        Stay safe: meet in a public place for physical items, and agree on who sends first before anyone sends anything. The platform doesn't
        hold payments or items.
      </p>
    </section>
  );
}

function TradeTimeline({ tradeId, myId }: { tradeId: string; myId: string }) {
  const { data: items } = useTimeline(tradeId);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, which React would treat as a cleanup.
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [items?.length]);
  return (
    <div className="timeline">
      {items && <Timeline items={items} myId={myId} />}
      <div ref={endRef} />
    </div>
  );
}

function Composer({ tradeId }: { tradeId: string }) {
  const [body, setBody] = useState("");
  const qc = useQueryClient();
  const send = useMutation({
    mutationFn: (text: string) => api(`/trades/${tradeId}/messages`, { method: "POST", body: { body: text } }),
    onSuccess: () => {
      setBody("");
      qc.invalidateQueries({ queryKey: keys.timeline(tradeId) });
    },
  });
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        if (body.trim()) send.mutate(body.trim());
      }}
    >
      <input placeholder="Write a message…" value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} />
      <button className="btn primary" disabled={send.isPending || !body.trim()}>
        Send
      </button>
      <ErrorText error={send.error} />
    </form>
  );
}
