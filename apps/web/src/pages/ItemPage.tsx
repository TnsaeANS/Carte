import { Link, useParams } from "react-router";
import { useItem, useMe } from "../api/hooks";
import { PhotoViewer } from "../components/PhotoViewer";
import { ErrorText } from "../components/ErrorText";
import { conditionLabel, rarityLabel } from "../lib/format";

export function ItemPage() {
  const { id = "" } = useParams();
  const { data: item, error, isLoading } = useItem(id);
  const { data: me } = useMe();

  if (isLoading) return <p className="muted">Loading…</p>;
  if (error || !item) return <ErrorText error={error ?? new Error("Not found")} />;
  const isMine = me?.id === item.owner.id;

  return (
    <div className="item-detail">
      <PhotoViewer item={item} />
      <div className="panel">
        <h1>{item.name}</h1>
        <p className="muted">
          Owned by <Link to={`/users/${item.owner.id}`}>{item.owner.displayName}</Link>
        </p>
        <dl className="facts">
          <dt>Condition</dt>
          <dd>{conditionLabel[item.condition]}</dd>
          <dt>Category</dt>
          <dd>{item.category}</dd>
          {item.rarity && (
            <>
              <dt>Rarity</dt>
              <dd>{rarityLabel[item.rarity]}</dd>
            </>
          )}
          {item.authenticityNotes && (
            <>
              <dt>Authenticity</dt>
              <dd>{item.authenticityNotes}</dd>
            </>
          )}
        </dl>
        {item.description && <p className="pre">{item.description}</p>}
        {item.inTrade && <p className="notice">This item is currently locked in a trade.</p>}
        {isMine ? (
          <Link className="btn" to={`/inventory/${item.id}/edit`}>
            Edit item
          </Link>
        ) : me ? (
          !item.inTrade && (
            <Link className="btn primary" to={`/trades/new?with=${item.owner.id}&request=${item.id}`}>
              Propose a trade
            </Link>
          )
        ) : (
          <Link className="btn primary" to={`/login?next=/items/${item.id}`}>
            Log in to trade
          </Link>
        )}
      </div>
    </div>
  );
}
