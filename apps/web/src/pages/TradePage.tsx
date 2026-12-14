// The trade table: the other person's zone, your zone, the action bar, your inventory underneath,
// and a floating chat on the right. Buttons come from `trade.allowedActions` (the server decides);
// this file never re-implements a trade rule.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Item, Trade, TradeAction, TradeEntry, UserSummary } from "@tradecards/shared";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../api/client";
import { keys, useMe, useMyItems, useProfile, useTimeline, useTrade } from "../api/hooks";
import { ConfirmDialog, Dialog } from "../components/Dialog";
import { ErrorText } from "../components/ErrorText";
import { ItemCard } from "../components/ItemCard";
import { PhotoViewer } from "../components/PhotoViewer";
import { Timeline } from "../components/Timeline";
import { conditionLabel, formatMoney, initials, parseMoney, statusLabel, timeLeft } from "../lib/format";

type Act = (v: { path: string; method?: string; body?: unknown }) => void;
type Pop =
  | { kind: "accept" }
  | { kind: "decline" }
  | { kind: "askMore" }
  | { kind: "cancel" }
  | { kind: "share" }
  | { kind: "problem" }
  | { kind: "money" }
  | { kind: "item"; item: Item; entryId: string | null };

export function TradePage() {
  const { id = "" } = useParams();
  const { data: trade, error } = useTrade(id);
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [pop, setPop] = useState<Pop | null>(null);
  const close = () => setPop(null);

  const act = useMutation({
    mutationFn: ({ path, method = "POST", body }: { path: string; method?: string; body?: unknown }) =>
      api<Trade>(`/trades/${id}${path}`, { method, body }),
    onSuccess: (fresh) => {
      qc.setQueryData(keys.trade(id), fresh);
      qc.invalidateQueries({ queryKey: keys.timeline(id) });
      qc.invalidateQueries({ queryKey: keys.myItems });
      qc.invalidateQueries({ queryKey: ["trades"] });
    },
  });
  const run: Act = (v) => {
    close();
    act.mutate(v);
  };

  if (error) return <ErrorText error={error} />;
  if (!trade || !me) return <p className="muted">Loading…</p>;

  const can = (a: TradeAction) => trade.allowedActions.includes(a);
  const them = trade.mySide === "PROPOSER" ? trade.recipient : trade.proposer;
  const theirSide = trade.mySide === "PROPOSER" ? "RECIPIENT" : "PROPOSER";
  const myEntries = trade.entries.filter((e) => e.side === trade.mySide);
  const theirEntries = trade.entries.filter((e) => e.side === theirSide);
  const iAccepted = !!(trade.mySide === "PROPOSER" ? trade.acceptedByProposerAt : trade.acceptedByRecipientAt);
  const active = trade.status === "NEGOTIATING" || trade.status === "LOCKED";
  const ended = trade.status === "DECLINED" || trade.status === "EXPIRED" || trade.status === "CANCELLED";
  // For wording only. What you can actually do comes from allowedActions.
  const negotiating = trade.status === "NEGOTIATING";
  const myTurn = negotiating && trade.turn === trade.mySide;
  const waitingForTurn = negotiating && !myTurn;
  const iAskedMore = trade.lastAskedMoreBy === me.id;
  const sideEmpty = myEntries.length === 0;
  const entryForItem = new Map(trade.entries.flatMap((e) => (e.item ? [[e.item.id, e.id] as const] : [])));
  const removeEntry = (entryId: string) => run({ path: `/entries/${entryId}`, method: "DELETE" });

  return (
    <div className="trade-layout">
      <div className="trade-main">
        <TradeHeader trade={trade} them={them} active={active} />

        {trade.status === "LOCKED" && (
          <div className="banner locked" role="status">
            <LockIcon />
            <span className="grow">
              {iAccepted ? (
                <>
                  <strong>Offer frozen.</strong> You accepted — nothing can be added or removed. Waiting for {them.displayName}.
                </>
              ) : (
                <>
                  <strong>{them.displayName} accepted.</strong> The offer is frozen. Accept to complete the trade, or decline.
                </>
              )}
            </span>
          </div>
        )}
        {trade.status === "COMPLETED" && (
          <div className="banner done" role="status">
            <CheckIcon />
            <span className="grow">
              <strong>Trade completed.</strong> The items now belong to each other. Arrange the hand-over below.
            </span>
          </div>
        )}
        {ended && (
          <div className="banner ended" role="status">
            <span className="grow">
              <strong>This trade has ended ({statusLabel[trade.status].toLowerCase()}).</strong> Every card went back to its owner.
            </span>
            <Link className="btn small" to={`/users/${them.id}`}>
              See {them.displayName}’s items
            </Link>
          </div>
        )}
        {trade.hasUnavailableItems && active && (
          <div className="banner warn" role="alert">
            Some items are no longer available. Their owner needs to take them back before anyone can accept.
          </div>
        )}

        <section className={`table ${trade.status === "LOCKED" ? "locked" : ""}`} aria-label="Trade table">
          <Zone title={`${them.displayName} gives`} entries={theirEntries} onOpen={(item, entryId) => setPop({ kind: "item", item, entryId })} />
          <Zone
            title="You give"
            hint={
              waitingForTurn
                ? `You’re done for now. Waiting for ${them.displayName} to finish their turn.`
                : can("ADD")
                  ? "Your turn. Tap a card in your inventory to play it here, then press Done."
                  : undefined
            }
            waiting={waitingForTurn}
            entries={myEntries}
            onOpen={(item, entryId) => setPop({ kind: "item", item, entryId })}
            onRemove={can("REMOVE") ? removeEntry : undefined}
          />
        </section>

        <div className="action-bar">
          {can("ASK_MORE") && (
            <button className="btn" disabled={act.isPending} onClick={() => setPop({ kind: "askMore" })}>
              Request more
            </button>
          )}
          {can("END_TURN") && (
            <button className="btn accent" disabled={act.isPending} onClick={() => run({ path: "/end-turn" })}>
              Done with my turn
            </button>
          )}
          {can("CONFIRM_RECEIPT") && (
            <button className="btn primary" disabled={act.isPending} onClick={() => run({ path: "/confirm-receipt" })}>
              I received my items
            </button>
          )}
          {trade.status === "COMPLETED" && !can("CONFIRM_RECEIPT") && (
            <button className="btn" disabled>
              Receipt confirmed
            </button>
          )}
          {can("REPORT_PROBLEM") && (
            <button className="btn" onClick={() => setPop({ kind: "problem" })}>
              Something went wrong
            </button>
          )}
          {can("DECLINE") && (
            <button className="btn danger" disabled={act.isPending} onClick={() => setPop({ kind: "decline" })}>
              {iAskedMore ? "Decline (final)" : "Decline"}
            </button>
          )}
          {can("ACCEPT") ? (
            <button
              className="btn primary"
              disabled={act.isPending || (trade.status === "NEGOTIATING" && sideEmpty)}
              title={trade.status === "NEGOTIATING" && sideEmpty ? "Put something on your side first" : undefined}
              onClick={() => setPop({ kind: "accept" })}
            >
              {trade.status === "LOCKED" ? "Accept & complete" : "Accept"}
            </button>
          ) : (
            (trade.status === "LOCKED" || waitingForTurn) && (
              <button className="btn" disabled>
                Waiting for {them.displayName}…
              </button>
            )
          )}
          {(can("SHARE_CONTACT") || can("CANCEL")) && <span className="spacer" />}
          {can("SHARE_CONTACT") && (
            <button className="btn link" onClick={() => setPop({ kind: "share" })}>
              Share my contact
            </button>
          )}
          {can("CANCEL") && (
            <button className="btn link" onClick={() => setPop({ kind: "cancel" })}>
              Cancel trade
            </button>
          )}
        </div>
        <ErrorText error={act.error} />

        {trade.theirContacts && <ContactsPanel name={them.displayName} trade={trade} />}

        <InventoryRail
          trade={trade}
          canAdd={can("ADD")}
          canRemove={can("REMOVE")}
          entryForItem={entryForItem}
          onAdd={(itemId) => run({ path: "/entries", body: { itemId } })}
          onRemove={removeEntry}
          onMoney={() => setPop({ kind: "money" })}
          onInfo={(item) => setPop({ kind: "item", item, entryId: entryForItem.get(item.id) ?? null })}
        />
      </div>

      <aside className="chat" aria-label="Chat">
        <div className="chat-head">
          <ChatIcon />
          <span className="px" style={{ fontSize: "1.1rem" }}>
            Chat
          </span>
          <span className="with">with {them.displayName}</span>
        </div>
        <TradeTimeline tradeId={trade.id} myId={me.id} />
        {can("MESSAGE") ? <Composer tradeId={trade.id} /> : <p className="chat-closed">This trade has ended. The conversation is read-only.</p>}
      </aside>

      {pop?.kind === "accept" && (
        <ConfirmDialog
          title={trade.status === "LOCKED" ? "Complete this trade?" : "Accept this offer?"}
          body={
            trade.status === "LOCKED"
              ? `The items change hands right away, and you both see each other’s contact info.`
              : `This freezes the table: nothing can be added or taken back. When ${them.displayName} accepts too, the trade completes and you both see each other’s contact info.`
          }
          confirmLabel={trade.status === "LOCKED" ? "Yes, complete" : "Yes, accept"}
          onConfirm={() => run({ path: "/accept" })}
          onCancel={close}
        />
      )}
      {pop?.kind === "decline" && (
        <ConfirmDialog
          title="Decline this trade?"
          body="This ends the trade for both of you and every card goes back to its owner. It can’t be undone."
          confirmLabel="Yes, decline"
          cancelLabel="Keep trading"
          tone="danger"
          onConfirm={() => run({ path: "/decline" })}
          onCancel={close}
          extra={
            can("ASK_MORE") && !iAskedMore ? (
              <button className="btn link" onClick={() => setPop({ kind: "askMore" })}>
                Ask for more instead
              </button>
            ) : undefined
          }
        />
      )}
      {pop?.kind === "cancel" && (
        <ConfirmDialog
          title="Cancel this trade?"
          body="You proposed it, so you can withdraw it. Every card goes back to its owner."
          confirmLabel="Yes, cancel"
          cancelLabel="Keep it"
          tone="danger"
          onConfirm={() => run({ path: "/cancel" })}
          onCancel={close}
        />
      )}
      {pop?.kind === "share" && (
        <ConfirmDialog
          title="Share your contact now?"
          body={`${them.displayName} will see your contact info from Settings before the trade completes. This is one-way and can’t be undone.`}
          confirmLabel="Share"
          onConfirm={() => run({ path: "/share-contact" })}
          onCancel={close}
        />
      )}
      {pop?.kind === "askMore" && (
        <TextDialog
          title={`Ask ${them.displayName} for more?`}
          body={`Nothing on the table changes. They get a notification and can add something.${myTurn ? " This also ends your turn." : ""}`}
          placeholder="Optional: what would make it worth it?"
          confirmLabel="Send request"
          onSubmit={(text) => run({ path: "/ask-more", body: { message: text || undefined } })}
          onCancel={close}
        />
      )}
      {pop?.kind === "problem" && (
        <TextDialog
          title="Something went wrong?"
          body="Tell us what happened. It’s recorded on this trade’s timeline."
          placeholder="What went wrong?"
          required
          confirmLabel="Report"
          tone="danger"
          onSubmit={(text) => run({ path: "/report-problem", body: { reason: text } })}
          onCancel={close}
        />
      )}
      {pop?.kind === "money" && <MoneyDialog onCancel={close} onSubmit={(money) => run({ path: "/entries", body: { money } })} />}
      {pop?.kind === "item" && (
        <ItemDialog
          item={pop.item}
          mine={pop.item.owner.id === me.id}
          ownerName={pop.item.owner.id === me.id ? "You" : pop.item.owner.displayName}
          onTable={pop.entryId !== null}
          canAdd={can("ADD") && pop.entryId === null && !pop.item.inTrade}
          canRemove={can("REMOVE") && pop.entryId !== null && pop.item.owner.id === me.id}
          onAdd={() => run({ path: "/entries", body: { itemId: pop.item.id } })}
          onRemove={() => removeEntry(pop.entryId!)}
          onClose={close}
        />
      )}
    </div>
  );
}

// ---------- header ----------

function TradeHeader({ trade, them, active }: { trade: Trade; them: UserSummary; active: boolean }) {
  const { data: profile } = useProfile(them.id);
  const partners = profile?.stats.confirmedPartners;
  return (
    <header className="trade-head">
      <span className="initials lg">{initials(them.displayName)}</span>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <Link className="name" to={`/users/${them.id}`}>
          {them.displayName}
        </Link>
        <span className="sub">
          {partners === undefined ? " " : `${partners} confirmed trade partner${partners === 1 ? "" : "s"}`}
        </span>
      </div>
      <span className="spacer" />
      <span className={`status status-${trade.status.toLowerCase()}`}>{statusLabel[trade.status]}</span>
      {active && (
        <span className="time-left">
          <ClockIcon /> {timeLeft(trade.expiresAt)}
        </span>
      )}
    </header>
  );
}

// ---------- table ----------

function Zone({
  title,
  hint,
  waiting,
  entries,
  onOpen,
  onRemove,
}: {
  title: string;
  hint?: string;
  /** Greyed out: this side is done and waiting for the other trader. */
  waiting?: boolean;
  entries: TradeEntry[];
  onOpen: (item: Item, entryId: string) => void;
  onRemove?: (entryId: string) => void;
}) {
  return (
    <div className={`zone ${waiting ? "waiting" : ""}`}>
      <div className="zone-title">{title}</div>
      {hint && (
        <div className="zone-hint" role="status">
          {hint}
        </div>
      )}
      <div className="zone-cards">
        {entries.length === 0 && <span className="zone-empty">Nothing on this side yet</span>}
        {entries.map((e) =>
          e.item ? (
            <ItemCard
              key={e.id}
              item={e.item}
              onClick={() => onOpen(e.item!, e.id)}
              label={`View ${e.item.name}`}
              unavailable={!e.item.available}
              dimmed={!e.item.available}
              tag={!e.item.available ? "Unavailable" : undefined}
              tagTone="danger"
              onRemove={onRemove ? () => onRemove(e.id) : undefined}
            />
          ) : (
            <div key={e.id} className="card money-card static" style={{ width: 132 }}>
              <CoinIcon />
              <div className="money-amount">{formatMoney(e.money!)}</div>
              <div className="card-meta">Money · paid off-platform</div>
              {onRemove && (
                <button type="button" className="remove-chip" onClick={() => onRemove(e.id)} aria-label="Take back the money">
                  ×
                </button>
              )}
            </div>
          ),
        )}
      </div>
    </div>
  );
}

// ---------- inventory rail ----------

const CARD_W = 124;
const GAP = 14;

/** How many cards fit in the rail, recomputed when the window resizes. */
function useFit(ref: React.RefObject<HTMLDivElement | null>, extra: number) {
  const [fit, setFit] = useState(4);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setFit(Math.max(1, Math.floor((el.clientWidth - extra + GAP) / (CARD_W + GAP))));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, extra]);
  return fit;
}

function InventoryRail({
  trade,
  canAdd,
  canRemove,
  entryForItem,
  onAdd,
  onRemove,
  onMoney,
  onInfo,
}: {
  trade: Trade;
  canAdd: boolean;
  canRemove: boolean;
  entryForItem: Map<string, string>;
  onAdd: (itemId: string) => void;
  onRemove: (entryId: string) => void;
  onMoney: () => void;
  onInfo: (item: Item) => void;
}) {
  const { data: items } = useMyItems();
  const cardsRef = useRef<HTMLDivElement>(null);
  const perPage = useFit(cardsRef, CARD_W + GAP); // the money card takes one slot
  const [page, setPage] = useState(0);
  const all = items ?? [];
  const pages = Math.max(1, Math.ceil(all.length / perPage));
  const safePage = Math.min(page, pages - 1);
  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [page, safePage]);
  const shown = all.slice(safePage * perPage, safePage * perPage + perPage);

  const hasMoney = trade.entries.some((e) => e.kind === "MONEY");
  const onThisTable = all.filter((i) => entryForItem.has(i.id)).length;
  const elsewhere = all.filter((i) => i.reservedIn && i.reservedIn.tradeId !== trade.id);
  const summary = [`${all.length} item${all.length === 1 ? "" : "s"}`, `${onThisTable} on this table`];
  if (elsewhere.length > 0) summary.push(`${elsewhere.length} in other trades`);

  return (
    <section className="inventory" aria-label="Your inventory">
      <div className="inventory-head">
        <span className="initials me" style={{ width: 36, height: 36 }}>
          You
        </span>
        <span className="px" style={{ fontSize: "1.05rem" }}>
          Your inventory
        </span>
        <span className="muted" style={{ fontSize: "0.8rem" }}>
          {summary.join(" · ")}
        </span>
      </div>
      <div className={`inventory-rail ${canAdd || canRemove ? "" : "frozen"}`}>
        <button className="btn primary icon" onClick={() => setPage(safePage - 1)} disabled={safePage === 0} aria-label="Previous items">
          <ArrowIcon dir="left" />
        </button>
        <div className="inventory-cards" ref={cardsRef}>
          <button
            type="button"
            className="card money-card bounce"
            style={{ width: CARD_W, flex: `0 0 ${CARD_W}px`, border: 0, cursor: canAdd && !hasMoney ? "pointer" : "not-allowed", font: "inherit" }}
            onClick={onMoney}
            disabled={!canAdd || hasMoney}
            aria-label="Add money to your side"
          >
            <CoinIcon />
            <span className="card-title">Money</span>
            <span className="card-meta">{hasMoney ? "Already on the table" : "Add an amount"}</span>
          </button>
          {shown.map((item) => {
            const entryId = entryForItem.get(item.id);
            const other = item.reservedIn && item.reservedIn.tradeId !== trade.id ? item.reservedIn : null;
            const inPlay = !!entryId;
            const clickable = inPlay ? canRemove : canAdd && !other;
            return (
              <ItemCard
                key={item.id}
                item={item}
                onClick={() => (inPlay ? onRemove(entryId) : onAdd(item.id))}
                label={inPlay ? `Take ${item.name} back` : other ? `${item.name}, in your trade with ${other.partner.displayName}` : `Play ${item.name}`}
                disabled={!clickable}
                dimmed={inPlay || !!other}
                tag={
                  inPlay ? (
                    "In play"
                  ) : other ? (
                    <span title={`In your trade with ${other.partner.displayName}`} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <LockIcon size={9} /> {other.partner.displayName}
                    </span>
                  ) : undefined
                }
                tagTone={inPlay ? "lime" : "sky"}
                onInfo={() => onInfo(item)}
              />
            );
          })}
          {all.length === 0 && (
            <Link to="/inventory/new" className="zone-empty" style={{ alignSelf: "center" }}>
              Add your first item
            </Link>
          )}
        </div>
        <button className="btn primary icon" onClick={() => setPage(safePage + 1)} disabled={safePage >= pages - 1} aria-label="Next items">
          <ArrowIcon dir="right" />
        </button>
      </div>
      {all.length > 0 && (
        <div className="page-label">
          {safePage * perPage + 1}–{Math.min(all.length, safePage * perPage + perPage)} of {all.length}
        </div>
      )}
    </section>
  );
}

// ---------- dialogs ----------

function TextDialog({
  title,
  body,
  placeholder,
  confirmLabel,
  required,
  tone = "primary",
  onSubmit,
  onCancel,
}: {
  title: string;
  body: string;
  placeholder: string;
  confirmLabel: string;
  required?: boolean;
  tone?: "primary" | "danger";
  onSubmit: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState("");
  return (
    <Dialog title={title} onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(text.trim());
        }}
      >
        <h2>{title}</h2>
        <p>{body}</p>
        <input placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} required={required} maxLength={1000} />
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onCancel}>
            Not now
          </button>
          <button className={`btn ${tone}`} disabled={required && !text.trim()}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function MoneyDialog({ onSubmit, onCancel }: { onSubmit: (m: { amountMinor: number; currency: string }) => void; onCancel: () => void }) {
  const [amount, setAmount] = useState("10");
  const [currency, setCurrency] = useState("USD");
  const amountMinor = parseMoney(amount);
  return (
    <Dialog title="Add money to your side" onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (amountMinor) onSubmit({ amountMinor, currency });
        }}
      >
        <h2>Add money to your side</h2>
        <p className="muted">You agree on it here and pay it outside Carte. A trade can hold one money card.</p>
        <div className="money-chips">
          {["5", "10", "20", "50"].map((v) => (
            <button key={v} type="button" className={amount === v ? "active" : ""} onClick={() => setAmount(v)}>
              {v}
            </button>
          ))}
        </div>
        <div className="row">
          <input className="mono" inputMode="decimal" aria-label="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <input aria-label="Currency" value={currency} maxLength={3} onChange={(e) => setCurrency(e.target.value.toUpperCase())} style={{ width: "5.5em", flex: "none" }} />
        </div>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn primary" disabled={!amountMinor || currency.length !== 3}>
            Put it on the table
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ItemDialog({
  item,
  mine,
  ownerName,
  onTable,
  canAdd,
  canRemove,
  onAdd,
  onRemove,
  onClose,
}: {
  item: Item;
  mine: boolean;
  ownerName: string;
  onTable: boolean;
  canAdd: boolean;
  canRemove: boolean;
  onAdd: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const where = onTable ? "on the table" : mine ? "in your inventory" : "";
  return (
    <Dialog title={item.name} onClose={onClose} wide>
      <div className="detail-grid">
        <PhotoViewer item={item} />
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2>{item.name}</h2>
          <span className="card-meta" style={{ fontSize: "0.9rem" }}>
            {item.category} · {conditionLabel[item.condition]}
          </span>
          {item.description && <p className="pre" style={{ margin: 0 }}>{item.description}</p>}
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            {mine ? "Your item" : `${ownerName}’s item`}
            {where && ` · ${where}`}
          </span>
          <span className="spacer" />
          <div className="dialog-actions">
            <Link className="btn link" to={`/items/${item.id}`} onClick={onClose}>
              Open item page
            </Link>
            <span className="grow" />
            <button className="btn" onClick={onClose} data-skip-focus>
              Close
            </button>
            {canAdd && (
              <button className="btn primary" onClick={onAdd}>
                Play this card
              </button>
            )}
            {canRemove && (
              <button className="btn danger" onClick={onRemove}>
                Take it back
              </button>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

// ---------- contacts + chat ----------

function ContactsPanel({ name, trade }: { name: string; trade: Trade }) {
  return (
    <section className="contacts" aria-label={`${name}'s contact info`}>
      <div>
        <div className="px" style={{ fontSize: "1.05rem", marginBottom: 6 }}>
          {name}’s contact
        </div>
        {trade.theirContacts!.length === 0 ? (
          <span>They haven’t added any contact methods yet. Use the chat.</span>
        ) : (
          <ul>
            {trade.theirContacts!.map((c) => (
              <li key={c.id}>
                {c.label || c.kind.toLowerCase()}: <span className="mono">{c.value}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="tip">
        Meet somewhere public for physical items, and agree who sends first before anyone sends anything. Carte doesn’t hold payments or items.
      </div>
    </section>
  );
}

function TradeTimeline({ tradeId, myId }: { tradeId: string; myId: string }) {
  const { data: items } = useTimeline(tradeId);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Scroll the chat box itself (not the page) to the newest entry.
    const box = boxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [items?.length]);
  return (
    <div className="timeline" ref={boxRef} aria-live="polite">
      {items && <Timeline items={items} myId={myId} />}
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
    <>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim()) send.mutate(body.trim());
        }}
      >
        <input placeholder="Type a message…" aria-label="Message" value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} />
        <button className="btn primary icon" disabled={send.isPending || !body.trim()} aria-label="Send">
          <svg viewBox="0 0 8 8" width="16" height="16" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
            <path d="M0 3h4v2H0z M4 1h1v1h1v1h1v2H6v1H5v1H4z" />
          </svg>
        </button>
      </form>
      <div style={{ padding: "0 14px" }}>
        <ErrorText error={send.error} />
      </div>
    </>
  );
}

// ---------- 8×8 pixel icons ----------

const px = { viewBox: "0 0 8 8", fill: "currentColor", shapeRendering: "crispEdges" as const, "aria-hidden": true };
function ArrowIcon({ dir }: { dir: "left" | "right" }) {
  return (
    <svg {...px} width={16} height={16}>
      <path
        d={
          dir === "left"
            ? "M4 1h1v1H4z M3 2h2v1H3z M2 3h3v2H2z M3 5h2v1H3z M4 6h1v1H4z M5 3h2v2H5z"
            : "M3 1h1v1H3z M3 2h2v1H3z M3 3h3v2H3z M3 5h2v1H3z M3 6h1v1H3z M1 3h2v2H1z"
        }
      />
    </svg>
  );
}
function ClockIcon() {
  return (
    <svg {...px} width={14} height={14}>
      <path d="M2 0h4v1H2z M1 1h1v1H1z M6 1h1v1H6z M0 2h1v4H0z M7 2h1v4H7z M1 6h1v1H1z M6 6h1v1H6z M2 7h4v1H2z M3 2h1v3H3z M4 4h2v1H4z" />
    </svg>
  );
}
function LockIcon({ size = 18 }: { size?: number }) {
  return (
    <svg {...px} width={size} height={size} fillRule="evenodd" style={{ color: "#4f772d", flex: "none" }}>
      <path d="M2 1h4v1H2z M1 2h1v2H1z M6 2h1v2H6z M1 4h6v4H1z M3 5h2v2H3z" />
    </svg>
  );
}
function CheckIcon() {
  return (
    <svg {...px} width={18} height={18} style={{ color: "#4f772d" }}>
      <path d="M1 4h1v1h1v1h1V5h1V4h1V3h1V2h1v2H7v1H6v1H5v1H4v1H3V7H2V6H1z" />
    </svg>
  );
}
function CoinIcon() {
  return (
    <svg {...px} width={28} height={28} fillRule="evenodd" style={{ color: "#4f772d" }}>
      <path d="M2 0h4v1H2z M1 1h6v6H1z M2 7h4v1H2z M0 2h1v4H0z M7 2h1v4H7z M3 2h2v4H3z" />
    </svg>
  );
}
function ChatIcon() {
  return (
    <svg {...px} width={18} height={18} style={{ color: "#4f772d" }}>
      <path d="M0 0h8v5H0z M1 5h2v2H1z" />
    </svg>
  );
}
