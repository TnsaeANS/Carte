import { CATEGORIES, CONDITIONS, type Category, type Condition } from "@tradecards/shared";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useListings } from "../api/hooks";
import { CardGrid, ItemCard } from "../components/ItemCard";
import { conditionLabel } from "../lib/format";

const PAGE = 24;

export function HomePage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const category = (params.get("category") as Category | null) ?? undefined;
  const condition = (params.get("condition") as Condition | null) ?? undefined;
  const offset = Number(params.get("offset") ?? 0);
  const [search, setSearch] = useState(q);
  useEffect(() => {
    setSearch(q);
  }, [q]);

  const { data, isLoading } = useListings({ q: q || undefined, category, condition, limit: PAGE, offset });

  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!("offset" in patch)) next.delete("offset");
    setParams(next);
  };

  return (
    <>
      <section className="hero">
        <h1>Trade what you have for what you want.</h1>
        <p>Browse what other people are trading, put together an offer, and negotiate until you both accept.</p>
      </section>

      <form
        className="search-row"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q: search.trim() || undefined });
        }}
      >
        <input type="search" placeholder="Search cards…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={condition ?? ""} onChange={(e) => update({ condition: e.target.value || undefined })}>
          <option value="">Any condition</option>
          {CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {conditionLabel[c]}
            </option>
          ))}
        </select>
        <button className="btn primary">Search</button>
      </form>

      <div className="chips">
        <button className={`chip ${!category ? "active" : ""}`} onClick={() => update({ category: undefined })}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button key={c} className={`chip ${category === c ? "active" : ""}`} onClick={() => update({ category: c })}>
            {c}
          </button>
        ))}
      </div>

      {isLoading ? (
        <p className="muted">Loading…</p>
      ) : data && data.items.length > 0 ? (
        <>
          <CardGrid>
            {data.items.map((item) => (
              <ItemCard key={item.id} item={item} to={`/items/${item.id}`} footer={<span className="muted">{item.owner.displayName}</span>} />
            ))}
          </CardGrid>
          <div className="pager">
            {offset > 0 && (
              <button className="btn" onClick={() => update({ offset: String(Math.max(0, offset - PAGE)) })}>
                ← Previous
              </button>
            )}
            {data.hasMore && (
              <button className="btn" onClick={() => update({ offset: String(offset + PAGE) })}>
                Next →
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="muted">No cards found. Try a different search.</p>
      )}
    </>
  );
}
