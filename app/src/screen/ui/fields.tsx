"use client";

import { useState, type ReactNode } from "react";
import { parseQuantity, toFieldText, unitSymbols, type Quantity } from "../../lib/units.ts";
import { InfoTip } from "./InfoTip.tsx";
import styles from "./ui.module.css";

export interface NumberFieldProps {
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
  note?: ReactNode;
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
export function NumberField({ id, label, name, value, quantity, unit: firstUnit = "", onCommit, check, note, disabled, digits = 6, onDraft, action }: NumberFieldProps) {
  const [unit, setUnit] = useState(firstUnit);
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

  const labelled = (
    <label className={styles.fieldLabel} htmlFor={`field-${id}`}>
      {label}
    </label>
  );
  return (
    <div className={styles.field}>
      {action ? (
        <span className={styles.fieldLabelRow}>
          {labelled}
          {action}
        </span>
      ) : (
        labelled
      )}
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
          aria-describedby={error ? `field-${id}-error` : undefined}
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
      {note && !error && <p className={`${styles.fieldNote} ${styles.revealedFloat}`}>{note}</p>}
    </div>
  );
}

export interface SelectFieldProps<T extends string> {
  id: string;
  label: ReactNode;
  value: T;
  options: { value: T; label: string; disabled?: boolean }[];
  onChange(value: T): void;
  note?: ReactNode;
  /** why a choice is not available: an (i) beside the label that opens it by tap (#223) */
  why?: ReactNode;
}

export function SelectField<T extends string>({ id, label, value, options, onChange, note, why }: SelectFieldProps<T>) {
  return (
    <div className={styles.field}>
      <span className={styles.fieldLabelRow}>
        <label className={styles.fieldLabel} htmlFor={`field-${id}`}>
          {label}
        </label>
        {why && <WhyTip id={id}>{why}</WhyTip>}
      </span>
      <div className={styles.control}>
        <select id={`field-${id}`} data-testid={`field-${id}`} className={styles.select} value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      {note && <p className={`${styles.fieldNote} ${styles.revealedFloat}`}>{note}</p>}
    </div>
  );
}

/**
 * The reason something is not available, behind a small (i) that opens on a tap, so a touch screen can read it
 * as well as a pointer or the keyboard (#223).
 */
export function WhyTip({ id, children }: { id: string; children: ReactNode }) {
  return (
    <InfoTip label="Why is this not available?" testId={`why-${id}`}>
      {children}
    </InfoTip>
  );
}
