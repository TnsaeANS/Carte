import { CURRENCY, MONEY_NOTES } from "@tradecards/shared";

/** Quick amounts for a money field. `value` is the field's text. */
export function MoneyNotes({ value, onChange }: { value: string; onChange: (amount: string) => void }) {
  return (
    <div className="money-chips">
      {MONEY_NOTES.map((n) => {
        const v = String(n);
        return (
          <button key={v} type="button" className={value === v ? "active" : ""} aria-pressed={value === v} onClick={() => onChange(v)}>
            {v} {CURRENCY}
          </button>
        );
      })}
    </div>
  );
}
