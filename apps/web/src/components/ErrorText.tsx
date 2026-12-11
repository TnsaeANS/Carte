import { ApiError } from "../api/client";

/** Shows an API error, including per-item failures from ITEMS_UNAVAILABLE. */
export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : "Something went wrong";
  const failures = error instanceof ApiError ? error.body.failures : undefined;
  const reasons: Record<string, string> = {
    DELETED: "was deleted",
    NOT_OWNED: "was already traded",
    RESERVED_BY_OTHER_TRADE: "is locked in another trade",
    NOT_PUBLIC: "is no longer public",
  };
  return (
    <div className="error" role="alert">
      {message}
      {failures && (
        <ul>
          {failures.map((f) => (
            <li key={f.itemId}>
              {f.itemName} {reasons[f.reason] ?? f.reason}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
