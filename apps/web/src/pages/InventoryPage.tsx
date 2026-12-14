import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Item } from "@tradecards/shared";
import { Link } from "react-router";
import { api } from "../api/client";
import { keys, useMyItems } from "../api/hooks";
import { CardGrid, ItemCard } from "../components/ItemCard";
import { ErrorText } from "../components/ErrorText";

/** Your inventory: everything you own. Clearly split into what others see (public) and what only you see (private). */
export function InventoryPage() {
  const { data: items, isLoading } = useMyItems();
  const qc = useQueryClient();
  const setVisibility = useMutation({
    mutationFn: ({ id, visibility }: { id: string; visibility: Item["visibility"] }) =>
      api(`/items/${id}`, { method: "PATCH", body: { visibility } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.myItems }),
  });

  if (isLoading) return <p className="muted">Loading…</p>;
  const pub = items?.filter((i) => i.visibility === "PUBLIC") ?? [];
  const priv = items?.filter((i) => i.visibility === "PRIVATE") ?? [];

  const card = (item: Item) => (
    <ItemCard
      key={item.id}
      item={item}
      to={`/items/${item.id}`}
      tag={item.reservedIn ? `With ${item.reservedIn.partner.displayName}` : item.inTrade ? "In a trade" : undefined}
      tagTone="sky"
      footer={
        <div className="row">
          <button
            className="btn small"
            disabled={setVisibility.isPending}
            onClick={() => setVisibility.mutate({ id: item.id, visibility: item.visibility === "PUBLIC" ? "PRIVATE" : "PUBLIC" })}
          >
            {item.visibility === "PUBLIC" ? "Make private" : "Make public"}
          </button>
          <Link className="btn small" to={`/inventory/${item.id}/edit`}>
            Edit
          </Link>
        </div>
      }
    />
  );

  return (
    <>
      <div className="section-head">
        <h1>Inventory</h1>
        <Link className="btn primary" to="/inventory/new">
          + Add item
        </Link>
      </div>
      <ErrorText error={setVisibility.error} />

      <h2>Public · others can see these ({pub.length})</h2>
      {pub.length > 0 ? <CardGrid>{pub.map(card)}</CardGrid> : <p className="muted">Nothing public yet. Make an item public to list it.</p>}

      <h2>Private · only you can see these ({priv.length})</h2>
      {priv.length > 0 ? <CardGrid>{priv.map(card)}</CardGrid> : <p className="muted">No private items.</p>}
    </>
  );
}
