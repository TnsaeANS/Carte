// The one card component. Used in browse, hand, profiles and trade offers — keep its data shape consistent.
import type { Item } from "@tradecards/shared";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { conditionLabel, rarityLabel } from "../lib/format";

function hue(text: string) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function CardArt({ item }: { item: Pick<Item, "name" | "imageUrls"> }) {
  const url = item.imageUrls[0];
  if (url) return <img className="card-art" src={url} alt={item.name} loading="lazy" />;
  const h = hue(item.name);
  return (
    <div className="card-art card-art-placeholder" style={{ background: `linear-gradient(135deg, hsl(${h} 60% 45%), hsl(${(h + 60) % 360} 60% 35%))` }}>
      {item.name.slice(0, 1).toUpperCase()}
    </div>
  );
}

interface Props {
  item: Item;
  /** Where clicking the card goes. Omit when the card is selectable. */
  to?: string;
  selected?: boolean;
  onToggle?: () => void;
  badge?: ReactNode;
  footer?: ReactNode;
  dimmed?: boolean;
}

export function ItemCard({ item, to, selected, onToggle, badge, footer, dimmed }: Props) {
  const body = (
    <>
      <div className="card-frame">
        <CardArt item={item} />
        {badge && <div className="card-badge">{badge}</div>}
        {item.rarity && <div className="card-rarity">{rarityLabel[item.rarity]}</div>}
      </div>
      <div className="card-body">
        <div className="card-title" title={item.name}>
          {item.name}
        </div>
        <div className="card-meta">
          {conditionLabel[item.condition]} · {item.category}
        </div>
      </div>
    </>
  );
  const className = `card rarity-${(item.rarity ?? "none").toLowerCase()} ${selected ? "selected" : ""} ${dimmed ? "dimmed" : ""}`;

  return (
    <div className={className}>
      {onToggle ? (
        <button type="button" className="card-click" onClick={onToggle} aria-pressed={selected}>
          {body}
        </button>
      ) : to ? (
        <Link className="card-click" to={to}>
          {body}
        </Link>
      ) : (
        <div className="card-click">{body}</div>
      )}
      {footer && <div className="card-footer">{footer}</div>}
    </div>
  );
}

export function CardGrid({ children }: { children: ReactNode }) {
  return <div className="card-grid">{children}</div>;
}
