// How cards are laid out on phones: one big card per row, a compact list, or a two-column grid.
// Wider screens always use the normal grid, so the switch is hidden there (styles.css).
import { useState } from "react";

export type CardView = "single" | "list" | "grid";

const VIEWS: { value: CardView; label: string; icon: string }[] = [
  { value: "single", label: "One card at a time", icon: "M1 0h6v8H1z" },
  { value: "list", label: "List", icon: "M0 0h2v2H0z M3 0h5v2H3z M0 3h2v2H0z M3 3h5v2H3z M0 6h2v2H0z M3 6h5v2H3z" },
  { value: "grid", label: "Grid", icon: "M0 0h3v3H0z M5 0h3v3H5z M0 5h3v3H0z M5 5h3v3H5z" },
];

/** The chosen view, remembered on this device. */
export function useCardView() {
  const [view, setView] = useState<CardView>(() => VIEWS.find((v) => v.value === localStorage.getItem("cardView"))?.value ?? "grid");
  const change = (next: CardView) => {
    localStorage.setItem("cardView", next);
    setView(next);
  };
  return [view, change] as const;
}

export function CardViewSwitch({ view, onChange }: { view: CardView; onChange: (view: CardView) => void }) {
  return (
    <div className="view-switch" role="group" aria-label="Card layout">
      {VIEWS.map((v) => (
        <button key={v.value} type="button" aria-pressed={view === v.value} aria-label={v.label} title={v.label} onClick={() => onChange(v.value)}>
          <svg viewBox="0 0 8 8" width="16" height="16" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
            <path d={v.icon} />
          </svg>
        </button>
      ))}
    </div>
  );
}
