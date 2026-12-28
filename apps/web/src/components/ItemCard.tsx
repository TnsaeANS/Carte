// The one card component. Used in browse, inventory, profiles and trade offers — keep its data shape consistent.
import type { Item } from "@tradecards/shared";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { conditionLabel } from "../lib/format";
import type { CardView } from "./CardView";

/** Muted, non-brown, non-yellow tints so placeholders never clash with the light-blue card. */
const TINTS = ["#6E8296", "#7FA3A0", "#5E7FA8", "#8AA35E", "#66704F", "#6B6A8F", "#3F6E8C", "#7E9C8A", "#7D6AA0", "#4F8A8B", "#5C6B7A", "#4C4652"];
/** Until uploads exist, every item without real photos shows this many placeholder shots. */
export const PLACEHOLDER_PHOTOS = 3;

function hash(text: string) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** Lighten a hex colour toward white by `amount` (0–1). */
function lighten(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(c + (255 - c) * amount);
  return `rgb(${f((n >> 16) & 255)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

export interface Photo {
  url: string | null;
  tint: string;
}

/** The item's photos: its real image URLs, or placeholder shots in a colour derived from the item id. */
export function photosOf(item: Pick<Item, "id" | "imageUrls">): Photo[] {
  const base = TINTS[hash(item.id) % TINTS.length]!;
  if (item.imageUrls.length > 0) return item.imageUrls.map((url, i) => ({ url, tint: lighten(base, i * 0.12) }));
  return Array.from({ length: PLACEHOLDER_PHOTOS }, (_, i) => ({ url: null, tint: lighten(base, i * 0.12) }));
}

export function PhotoIcon({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 8 8" width={size} height={size} fill="currentColor" fillRule="evenodd" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M2 1h3v1H2z M0 2h8v5H0z M3 3h2v3H3z" />
    </svg>
  );
}

export function PhotoView({ photo, alt, iconSize }: { photo: Photo; alt: string; iconSize?: number }) {
  if (photo.url) return <img className="card-art" src={photo.url} alt={alt} loading="lazy" />;
  return (
    <div className="card-art card-art-placeholder" style={{ background: photo.tint }} role="img" aria-label={`${alt} (placeholder photo)`}>
      <PhotoIcon size={iconSize} />
    </div>
  );
}

interface Props {
  item: Item;
  /** Where clicking the card goes. */
  to?: string;
  /** Makes the card a button instead of a link. */
  onClick?: () => void;
  /** Accessible label for the button form. */
  label?: string;
  disabled?: boolean;
  selected?: boolean;
  /** Small pill in the photo's top-left corner. */
  tag?: ReactNode;
  tagTone?: "lime" | "sky" | "danger";
  /** Shows an "i" button that opens details. */
  onInfo?: () => void;
  footer?: ReactNode;
  dimmed?: boolean;
  unavailable?: boolean;
  /** Top-right × chip (e.g. take back from the table). */
  onRemove?: () => void;
}

export function ItemCard({ item, to, onClick, label, disabled, selected, tag, tagTone = "lime", onInfo, footer, dimmed, unavailable, onRemove }: Props) {
  const photos = photosOf(item);
  const body = (
    <>
      <div className="card-frame">
        <PhotoView photo={photos[0]!} alt={item.name} />
        {tag && <span className={`card-tag ${tagTone === "lime" ? "" : tagTone}`}>{tag}</span>}
        <span className="card-photos">
          {photos.length} {photos.length === 1 ? "photo" : "photos"}
        </span>
      </div>
      <div className="card-body">
        <div className="card-title" title={item.name}>
          {item.name}
        </div>
        <div className="card-meta">
          {item.category} · {conditionLabel[item.condition]}
        </div>
      </div>
    </>
  );
  const className = ["card", selected && "selected", dimmed && "dimmed", unavailable && "unavailable", disabled && "static"]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={className}>
      {onClick ? (
        <button type="button" className="card-click" onClick={onClick} disabled={disabled} aria-label={label} aria-pressed={selected}>
          {body}
        </button>
      ) : to ? (
        <Link className="card-click" to={to}>
          {body}
        </Link>
      ) : (
        <div className="card-click">{body}</div>
      )}
      {onInfo && (
        <button type="button" className="card-info" onClick={onInfo} aria-label={`Details for ${item.name}`}>
          i
        </button>
      )}
      {onRemove && (
        <button type="button" className="remove-chip" onClick={onRemove} aria-label={`Take back ${item.name}`}>
          ×
        </button>
      )}
      {footer && <div className="card-footer">{footer}</div>}
    </div>
  );
}

/** `view` changes the layout on phones only (see CardView.tsx). */
export function CardGrid({ children, view }: { children: ReactNode; view?: CardView }) {
  return <div className={`card-grid ${view ? `view-${view}` : ""}`}>{children}</div>;
}
