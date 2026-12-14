// A modal pop-up. Closes on Escape or a click outside; focus moves into it on open and back on close.
import { useEffect, useRef, type ReactNode } from "react";

/** Open dialogs, oldest first. Only the top one reacts to Escape. */
const stack: object[] = [];

export function Dialog({
  title,
  onClose,
  children,
  wide,
  variant,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** Extra classes. "popup" (routed pop-outs, see App.tsx) also gets a × button. */
  variant?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Keep the latest onClose without re-running the focus effect on every render.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const me = {};
    stack.push(me);
    (ref.current?.querySelector<HTMLElement>("input, button:not([data-skip-focus])") ?? ref.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && stack[stack.length - 1] === me) close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      stack.splice(stack.indexOf(me), 1);
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, []);

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} className={`dialog pop ${wide ? "wide" : ""} ${variant ?? ""}`} role="dialog" aria-modal="true" aria-label={title}>
        {variant && (
          <div className="dialog-close">
            <button type="button" onClick={onClose} aria-label="Close" data-skip-focus>
              ×
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/** Yes/no confirmation. `extra` renders an additional action on the left (e.g. "Ask for more instead"). */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  cancelLabel = "Not yet",
  tone = "primary",
  onConfirm,
  onCancel,
  extra,
}: {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
  extra?: ReactNode;
}) {
  return (
    <Dialog title={title} onClose={onCancel}>
      <h2>{title}</h2>
      <p>{body}</p>
      <div className="dialog-actions">
        {extra}
        <span className="grow" />
        <button className="btn" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button className={`btn ${tone}`} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
