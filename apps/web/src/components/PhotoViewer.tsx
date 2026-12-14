// Big photo + thumbnails. Uses the item's real photos, or placeholders until uploads exist.
import type { Item } from "@tradecards/shared";
import { useState } from "react";
import { photosOf, PhotoView } from "./ItemCard";

export function PhotoViewer({ item }: { item: Pick<Item, "id" | "name" | "imageUrls"> }) {
  const photos = photosOf(item);
  const [index, setIndex] = useState(0);
  const current = photos[Math.min(index, photos.length - 1)]!;
  return (
    <div className="photo-viewer">
      <div className="photo-main" style={{ background: current.tint }}>
        {current.url ? <img src={current.url} alt={item.name} /> : <PhotoView photo={current} alt={item.name} iconSize={48} />}
      </div>
      <div className="photo-count">
        Photo {index + 1} of {photos.length}
        {!photos[0]!.url && " · placeholder"}
      </div>
      {photos.length > 1 && (
        <div className="thumbs">
          {photos.map((p, i) => (
            <button
              key={i}
              type="button"
              className={i === index ? "active" : ""}
              style={{ background: p.tint }}
              onClick={() => setIndex(i)}
              aria-label={`Show photo ${i + 1}`}
              aria-pressed={i === index}
            >
              {p.url && <img src={p.url} alt="" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
