import { CATEGORIES, CONDITIONS, type Category, type Condition } from "@tradecards/shared";
import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { useListings, useMe } from "../api/hooks";
import { CardViewSwitch, useCardView } from "../components/CardView";
import { BikeArt, BooksArt, CameraArt, GuitarArt, PlantArt } from "../components/Illustrations";
import { CardGrid, ItemCard } from "../components/ItemCard";
import { Select } from "../components/Select";
import { conditionLabel } from "../lib/format";

const PAGE = 24;
/** Phones show this many categories; the rest sit behind "More…". */
const SHORT_CATEGORIES = 3;

/** The landing hero: headline, give/find links, and item cards floating around it. */
function Landing() {
  const { data: me } = useMe();
  return (
    <section className="landing">
      <div className="float-card fc-books" style={{ background: "#D6ECFF" }}>
        <BooksArt />
      </div>
      <div className="float-card fc-bike" style={{ background: "#A9E34B" }}>
        <BikeArt />
      </div>
      <div className="float-card fc-camera" style={{ background: "#FFFFFF" }}>
        <CameraArt />
      </div>
      <div className="float-card fc-plant" style={{ background: "#D6ECFF" }}>
        <PlantArt />
      </div>
      <div className="float-card fc-guitar" style={{ background: "#4F772D" }}>
        <GuitarArt />
      </div>

      <h1 className="landing-title">
        Trade the <span className="outlined">things</span>
        <br />
        you have for what you <span className="swoosh">want</span>
      </h1>
      <p className="landing-sub">Put your cards on the table, negotiate in the chat, and swap when you both accept.</p>
      <div className="landing-ctas">
        <a href="#browse" className="landing-tab active">
          Find
        </a>
        <Link to={me ? "/inventory/new" : "/register"} className="landing-tab">
          Give
        </Link>
        <Link to={me ? "/trades" : "/register"} className="btn primary landing-cta">
          {me ? "My trades" : "Sign up"}
          <svg viewBox="0 0 8 8" width="14" height="14" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
            <path d="M0 3h4v2H0z M4 1h1v1h1v1h1v2H6v1H5v1H4z" />
          </svg>
        </Link>
      </div>
      <svg className="landing-ground" viewBox="0 0 1440 140" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 140V96C180 40 420 18 720 34s560 62 720 30v76z" />
      </svg>
    </section>
  );
}

const STEPS = [
  { n: "1", title: "Put cards down", text: "Pick items from your inventory, or add money. Ask for theirs." },
  { n: "2", title: "Negotiate", text: "Chat, ask for more, add or take back cards until it feels fair." },
  { n: "3", title: "Both accept", text: "The table freezes on the first accept. The second one swaps the items." },
];

export function HomePage() {
  const { hash, key } = useLocation();
  // Other pages link to a section here, e.g. /#browse.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, key]);
  return (
    <div className="home">
      <Landing />
      <section id="how" className="how">
        {STEPS.map((s) => (
          <div key={s.n} className="how-step">
            <span className="how-n px">{s.n}</span>
            <div>
              <div className="px how-title">{s.title}</div>
              <p>{s.text}</p>
            </div>
          </div>
        ))}
      </section>
      <section id="browse" className="browse">
        <Browse />
      </section>
    </div>
  );
}

function Browse() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const category = (params.get("category") as Category | null) ?? undefined;
  const condition = (params.get("condition") as Condition | null) ?? undefined;
  const offset = Number(params.get("offset") ?? 0);
  const [search, setSearch] = useState(q);
  const [allCategories, setAllCategories] = useState(false);
  const [view, setView] = useCardView();
  // The selected category always stays visible, taking the last short slot if it isn't one of the first few.
  const short: Category[] = CATEGORIES.slice(0, SHORT_CATEGORIES);
  if (category && !short.includes(category)) short[SHORT_CATEGORIES - 1] = category;
  const pickCategory = (c: Category | undefined) => {
    update({ category: c });
    setAllCategories(false);
  };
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
      <div className="browse-head">
        <h2 className="px browse-title">Browse</h2>
        <CardViewSwitch view={view} onChange={setView} />
      </div>
      <form
        className="search-row"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q: search.trim() || undefined });
        }}
      >
        <input type="search" placeholder="Search cards…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select
          label="Condition"
          value={condition ?? ""}
          options={[{ value: "", label: "Any condition" }, ...CONDITIONS.map((c) => ({ value: c, label: conditionLabel[c] }))]}
          onChange={(v) => update({ condition: v || undefined })}
        />
        <button className="btn primary">Search</button>
      </form>

      <div className={`chips category-chips ${allCategories ? "expanded" : ""}`}>
        <button className={`chip ${!category ? "active" : ""}`} onClick={() => pickCategory(undefined)}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c}
            className={`chip ${category === c ? "active" : ""} ${short.includes(c) ? "" : "extra"}`}
            onClick={() => pickCategory(c)}
          >
            {c}
          </button>
        ))}
        <button className="chip more" aria-expanded={allCategories} onClick={() => setAllCategories(!allCategories)}>
          {allCategories ? "Less" : "More…"}
        </button>
      </div>

      {isLoading ? (
        <p className="muted">Loading…</p>
      ) : data && data.items.length > 0 ? (
        <>
          <CardGrid view={view}>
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
