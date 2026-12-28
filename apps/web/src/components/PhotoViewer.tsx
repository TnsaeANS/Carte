// Big photo + thumbnails. Uses the item's real photos, or placeholders when it has none.
// Photos are shown whole (never cropped) on a sliding strip: arrows, thumbnails, swipe or ←/→ to move.
import type { Item } from "@tradecards/shared";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { photosOf, PhotoView } from "./ItemCard";

function Arrow({ dir }: { dir: "left" | "right" }) {
  const d = dir === "left" ? "M5 0h2v2H5z M3 2h2v2H3z M1 4h2v1H1z M3 5h2v2H3z M5 7h2v1H5z" : "M1 0h2v2H1z M3 2h2v2H3z M5 4h2v1H5z M3 5h2v2H3z M1 7h2v1H1z";
  return (
    <svg viewBox="0 0 8 8" width="18" height="18" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function PhotoViewer({ item }: { item: Pick<Item, "id" | "name" | "imageUrls"> }) {
  const photos = photosOf(item);
  const [rawIndex, setIndex] = useState(0);
  const index = Math.min(rawIndex, photos.length - 1);
  const many = photos.length > 1;
  const go = (i: number) => setIndex((i + photos.length) % photos.length);

  // Swipe: follow the finger, then snap to the next/previous photo past a small threshold.
  const start = useRef<{ x: number; y: number } | null>(null);
  const [drag, setDrag] = useState(0);
  const onPointerDown = (e: PointerEvent) => {
    if (!many || e.pointerType === "mouse") return;
    start.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!start.current) return;
    const dx = e.clientX - start.current.x;
    if (Math.abs(dx) > Math.abs(e.clientY - start.current.y)) setDrag(dx);
  };
  const onPointerEnd = () => {
    if (!start.current) return;
    if (drag < -40) go(index + 1);
    else if (drag > 40) go(index - 1);
    start.current = null;
    setDrag(0);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!many) return;
    if (e.key === "ArrowLeft") go(index - 1);
    else if (e.key === "ArrowRight") go(index + 1);
    else return;
    e.preventDefault();
  };

  return (
    <div className="photo-viewer">
      <div
        className="photo-main"
        role="group"
        aria-roledescription="carousel"
        aria-label={`Photos of ${item.name}`}
        tabIndex={many ? 0 : undefined}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <div
          className={`photo-track ${drag ? "dragging" : ""}`}
          style={{ transform: `translateX(calc(${-index * 100}% + ${drag}px))` }}
        >
          {photos.map((p, i) => (
            <div
              key={i}
              className="photo-slide"
              style={p.url ? undefined : { background: p.tint }}
              aria-hidden={i !== index}
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${photos.length}`}
            >
              {p.url ? (
                <>
                  {/* Blurred copy fills the frame behind the whole photo, so odd shapes don't leave bare bars. */}
                  <img className="photo-backdrop" src={p.url} alt="" draggable={false} />
                  <img className="photo-full" src={p.url} alt={i === index ? item.name : ""} draggable={false} />
                </>
              ) : (
                <PhotoView photo={p} alt={item.name} iconSize={48} />
              )}
            </div>
          ))}
        </div>
        {many && (
          <>
            <button type="button" className="photo-nav prev" onClick={() => go(index - 1)} aria-label="Previous photo">
              <Arrow dir="left" />
            </button>
            <button type="button" className="photo-nav next" onClick={() => go(index + 1)} aria-label="Next photo">
              <Arrow dir="right" />
            </button>
            <div className="photo-dots" aria-hidden="true">
              {photos.map((_, i) => (
                <span key={i} className={i === index ? "on" : ""} />
              ))}
            </div>
          </>
        )}
      </div>
      <div className="photo-count" aria-live="polite">
        Photo {index + 1} of {photos.length}
        {!photos[0]!.url && " · placeholder"}
      </div>
      {many && (
        <div className="thumbs">
          {photos.map((p, i) => (
            <button
              key={i}
              type="button"
              className={i === index ? "active" : ""}
              style={{ background: p.tint }}
              onClick={() => go(i)}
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
