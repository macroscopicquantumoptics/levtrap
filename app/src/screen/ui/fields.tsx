"use client";

import { useState, type ReactNode } from "react";
import { parseQuantity, toFieldText, unitSymbols, type Quantity } from "../../lib/units.ts";
import { WhyButton } from "./Why.tsx";
import styles from "./ui.module.css";

/**
 * What a field can say under it (#223):
 * - `note`, the grey helper sentence, shows only while the pointer is over the field or it has focus;
 * - `status` stays in sight: a problem, or a button (an ⓘ) a touch screen must be able to reach;
 * - `why` says why the field, or one of its options, is greyed out: an (i) beside the label opens it
 *   by a tap, and it also shows on hover and on keyboard focus. `whyLabel` is the (i)'s name.
 * A sentence of the field's own error is never hidden.
 */
export interface FieldNotes {
  note?: ReactNode;
  status?: ReactNode;
  why?: ReactNode;
  whyLabel?: string;
}

/** The label, with the small buttons beside it: an action (Find the limit) and the (i) of `why`. */
function FieldLabel({ id, label, action, why, whyLabel, open, onToggle }: { id: string; label: ReactNode; action?: ReactNode; why?: ReactNode; whyLabel?: string; open: boolean; onToggle(): void }) {
  const labelled = (
    <label className={styles.fieldLabel} htmlFor={`field-${id}`}>
      {label}
    </label>
  );
  if (!action && !why) return labelled;
  return (
    <span className={styles.fieldLabelRow}>
      {labelled}
      <span className={styles.fieldLabelButtons}>
        {why ? <WhyButton label={whyLabel ?? "Why it is greyed out"} open={open} onToggle={onToggle} controls={`field-${id}-why`} testId={`field-${id}-why`} /> : null}
        {action}
      </span>
    </span>
  );
}

/** The sentences under a field, and the ids a control is described by. */
function FieldFooter({ id, note, status, why, open }: FieldNotes & { id: string; open: boolean }) {
  return (
    <>
      {status && <div className={styles.fieldStatus}>{status}</div>}
      {why && (
        <p className={styles.why} id={`field-${id}-why`} data-open={open || undefined} data-testid={`field-${id}-why-note`}>
          {why}
        </p>
      )}
      {note && (
        <p className={styles.fieldNote} id={`field-${id}-note`}>
          {note}
        </p>
      )}
    </>
  );
}

const describedBy = (...ids: (string | null)[]) => ids.filter(Boolean).join(" ") || undefined;

export interface NumberFieldProps extends FieldNotes {
  /** also the test id: `field-${id}` */
  id: string;
  label: ReactNode;
  /** the label in plain text, for the unit menu's accessible name, when the label is not a string (a <Notation>, #119) */
  name?: string;
  /** SI value */
  value: number;
  quantity: Quantity;
  /** the unit shown until another is typed or chosen */
  unit?: string;
  onCommit(value: number): void;
  /** a sentence when the value cannot be used */
  check?(value: number): string | null;
  disabled?: boolean;
  /**
   * Significant figures shown. 6 keeps what was typed; a value the screen
   * worked out (a mass from the radius, a waist from the NA, a target from
   * the result) shows DERIVED_DIGITS, as the files keep full precision (#119).
   */
  digits?: number;
  /**
   * The typed value while it is not applied yet, or null when the text is not
   * a valid value (or was put back): a form whose button runs it (the Sweep's
   * Run) applies it then, not only on Enter or leaving the field (#138).
   */
  onDraft?(value: number | null): void;
  /** a small button beside the label (Find the limit, #200) */
  action?: ReactNode;
}

/** Significant figures for a value worked out, not typed (#119). */
export const DERIVED_DIGITS = 4;

/**
 * A number with its unit. Type a value, optionally with a unit ("200 mW");
 * Enter or leaving the field applies it, Esc puts the old value back.
 */
export function NumberField({ id, label, name, value, quantity, unit: firstUnit = "", onCommit, check, note, status, why, whyLabel, disabled, digits = 6, onDraft, action }: NumberFieldProps) {
  const [unit, setUnit] = useState(firstUnit);
  const [whyOpen, setWhyOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const units = unitSymbols(quantity);
  const text = draft ?? toFieldText(value, quantity, unit, digits);

  function commit() {
    if (draft === null) return;
    const parsed = parseQuantity(draft, quantity, unit);
    if (!parsed.ok) return setError(parsed.error);
    const problem = check?.(parsed.value) ?? null;
    if (problem) return setError(problem);
    setDraft(null);
    setError(null);
    if (parsed.unit && parsed.unit !== unit) setUnit(parsed.unit);
    if (parsed.value !== value) onCommit(parsed.value);
  }

  return (
    <div className={styles.field}>
      <FieldLabel id={id} label={label} action={action} why={why} whyLabel={whyLabel} open={whyOpen} onToggle={() => setWhyOpen((o) => !o)} />
      <div className={styles.control} data-invalid={error ? "" : undefined} data-disabled={disabled ? "" : undefined}>
        <input
          id={`field-${id}`}
          data-testid={`field-${id}`}
          className={styles.input}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={text}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(error ? `field-${id}-error` : note ? `field-${id}-note` : null, why ? `field-${id}-why` : null)}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
            if (onDraft) {
              const parsed = parseQuantity(e.target.value, quantity, unit);
              onDraft(parsed.ok && !check?.(parsed.value) ? parsed.value : null);
            }
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape" && (draft !== null || error)) {
              e.stopPropagation();
              setDraft(null);
              setError(null);
              onDraft?.(null);
            }
          }}
        />
        {units.length > 1 ? (
          <select
            className={styles.unit}
            aria-label={`Unit of ${name ?? (typeof label === "string" ? label : id)}`}
            data-testid={`unit-${id}`}
            value={unit}
            disabled={disabled}
            onChange={(e) => {
              setUnit(e.target.value);
              setDraft(null);
              setError(null);
            }}
          >
            {units.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        ) : (
          units.length === 1 && <span className={styles.unitFixed}>{units[0]}</span>
        )}
      </div>
      {error && (
        <p className={styles.fieldError} id={`field-${id}-error`} role="alert">
          {error}
        </p>
      )}
      <FieldFooter id={id} note={error ? undefined : note} status={status} why={why} open={whyOpen} />
    </div>
  );
}

export interface SelectFieldProps<T extends string> extends FieldNotes {
  id: string;
  label: ReactNode;
  value: T;
  options: { value: T; label: string; disabled?: boolean }[];
  onChange(value: T): void;
}

export function SelectField<T extends string>({ id, label, value, options, onChange, note, status, why, whyLabel }: SelectFieldProps<T>) {
  const [whyOpen, setWhyOpen] = useState(false);
  return (
    <div className={styles.field}>
      <FieldLabel id={id} label={label} why={why} whyLabel={whyLabel} open={whyOpen} onToggle={() => setWhyOpen((o) => !o)} />
      <div className={styles.control}>
        <select
          id={`field-${id}`}
          data-testid={`field-${id}`}
          className={styles.select}
          value={value}
          aria-describedby={describedBy(note ? `field-${id}-note` : null, why ? `field-${id}-why` : null)}
          onChange={(e) => onChange(e.target.value as T)}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <FieldFooter id={id} note={note} status={status} why={why} open={whyOpen} />
    </div>
  );
}
