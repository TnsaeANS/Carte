// Our own dropdown, so selects look like the top bar's menu. Keyboard: arrows, Home/End, Enter, Escape.
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";

/** Close an open dropdown on an outside click or Escape. */
export function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) latest.current();
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation(); // close the dropdown, not the pop-out it's in
      latest.current();
      ref.current?.querySelector<HTMLElement>("button")?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, ref]);
}

export function Caret() {
  return (
    <svg className="caret" viewBox="0 0 8 8" width="12" height="12" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M0 2h8v1H7v1H6v1H5v1H3V5H2V4H1V3H0z" />
    </svg>
  );
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  /** Accessible name, e.g. "Condition". */
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
    list.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  const current = options.find((o) => o.value === value) ?? options[0];
  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "Tab") return setOpen(false);
    const els = [...(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    const at = els.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: Math.min(at + 1, els.length - 1), ArrowUp: Math.max(at - 1, 0), Home: 0, End: els.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    els[to]?.focus();
  };

  return (
    <div className="menu select" ref={ref} onKeyDown={onKeyDown}>
      <button
        type="button"
        className="menu-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current?.label ?? ""}`}
        onClick={() => setOpen(!open)}
      >
        <span className="grow">{current?.label}</span>
        <Caret />
      </button>
      {open && (
        <div className="menu-panel pop" role="listbox" aria-label={label} ref={list}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              tabIndex={-1}
              className="menu-link as-button"
              onClick={() => {
                onChange(o.value);
                setOpen(false);
                ref.current?.querySelector<HTMLElement>(".menu-btn")?.focus();
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
