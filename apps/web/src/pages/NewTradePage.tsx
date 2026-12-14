import { useMutation } from "@tanstack/react-query";
import { CURRENCY, DEFAULT_TRADE_HOURS, MAX_TRADE_HOURS, type ProposeTradeInput, type Trade } from "@tradecards/shared";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { api } from "../api/client";
import { useMyItems, useProfile, useUserItems } from "../api/hooks";
import { CardGrid, ItemCard } from "../components/ItemCard";
import { ErrorText } from "../components/ErrorText";
import { MoneyNotes } from "../components/MoneyNotes";
import { Select } from "../components/Select";
import { parseMoney } from "../lib/format";

/** Build an offer: what you want from them, what you give, optional money, and how long it stays open. */
export function NewTradePage() {
  const [params] = useSearchParams();
  const recipientId = params.get("with") ?? "";
  const { data: them } = useProfile(recipientId);
  const { data: theirItems } = useUserItems(recipientId);
  const { data: myItems } = useMyItems();
  const navigate = useNavigate();

  const [requested, setRequested] = useState<string[]>(params.getAll("request"));
  const [offered, setOffered] = useState<string[]>([]);
  const [moneyText, setMoneyText] = useState("");
  const [moneySide, setMoneySide] = useState<"PROPOSER" | "RECIPIENT">("PROPOSER");
  const [hours, setHours] = useState(DEFAULT_TRADE_HOURS);
  const [message, setMessage] = useState("");

  const propose = useMutation({
    mutationFn: (body: ProposeTradeInput) => api<Trade>("/trades", { method: "POST", body }),
    onSuccess: (trade) => navigate(`/trades/${trade.id}`),
  });

  const toggle = (list: string[], set: (v: string[]) => void, id: string) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const amountMinor = moneyText ? parseMoney(moneyText) : null;
  const moneyInvalid = moneyText !== "" && amountMinor === null;

  const submit = () =>
    propose.mutate({
      recipientId,
      offeredItemIds: offered,
      requestedItemIds: requested,
      money: amountMinor ? { side: moneySide, amountMinor, currency: CURRENCY } : undefined,
      expiresInHours: hours,
      message: message.trim() || undefined,
    });

  if (!recipientId) return <p className="error">Pick someone to trade with from their profile.</p>;

  return (
    <>
      <h1>New trade with {them?.displayName ?? "…"}</h1>

      <h2>What you want from them</h2>
      <CardGrid>
        {theirItems
          ?.filter((i) => !i.inTrade)
          .map((item) => (
            <ItemCard key={item.id} item={item} selected={requested.includes(item.id)} onClick={() => toggle(requested, setRequested, item.id)} />
          ))}
      </CardGrid>

      <h2>What you offer</h2>
      <p className="muted">Items you offer are locked as soon as you propose, until the trade ends.</p>
      <CardGrid>
        {myItems
          ?.filter((i) => !i.inTrade)
          .map((item) => (
            <ItemCard key={item.id} item={item} selected={offered.includes(item.id)} onClick={() => toggle(offered, setOffered, item.id)} />
          ))}
      </CardGrid>

      <div className="panel">
        <h2>Money (optional)</h2>
        <p className="muted">Money is agreed here and paid however you two decide. The platform doesn't process payments.</p>
        <div className="row">
          <Select
            label="Who pays"
            value={moneySide}
            options={[
              { value: "PROPOSER", label: "I pay" },
              { value: "RECIPIENT", label: "They pay" },
            ]}
            onChange={setMoneySide}
          />
          <input inputMode="decimal" aria-label="Amount" placeholder="0.00" value={moneyText} onChange={(e) => setMoneyText(e.target.value)} />
          <span className="mono">{CURRENCY}</span>
        </div>
        {/* Money is optional here, so tapping the chosen note again clears it. */}
        <MoneyNotes value={moneyText} onChange={(v) => setMoneyText(v === moneyText ? "" : v)} />
        {moneyInvalid && <p className="error">Enter a positive amount.</p>}

        <h2>Open for</h2>
        <Select
          label="Open for"
          value={String(hours)}
          options={[24, 48, 72, 120, MAX_TRADE_HOURS].map((h) => ({ value: String(h), label: `${h / 24} day${h === 24 ? "" : "s"}` }))}
          onChange={(v) => setHours(Number(v))}
        />

        <h2>Message (optional)</h2>
        <textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} placeholder="Say hi, explain your offer…" />

        <ErrorText error={propose.error} />
        <button className="btn primary" disabled={propose.isPending || moneyInvalid} onClick={submit}>
          Propose trade
        </button>
      </div>
    </>
  );
}
