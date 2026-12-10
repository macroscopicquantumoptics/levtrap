"use client";

import { useEffect, useRef, useState } from "react";
import { pythonDocs } from "./python.ts";
import { Icon } from "../ui/Icon.tsx";
import ui from "../ui/ui.module.css";
import styles from "./PythonDialog.module.css";

/** What the dialog says above the code: "Copy as Python" and its line, or a sweep's (#120). */
export interface PythonText {
  title: string;
  lead: string;
  /** the dialog's test id */
  testId: string;
}

const SETUP_TEXT: PythonText = { title: "Copy as Python", lead: "The same numbers, computed with the levtrap package.", testId: "python" };

/** The Python that computes this setup, or a sweep of it, to read and to copy. */
export function PythonDialog({ open, code, onClose, text = SETUP_TEXT }: { open: boolean; code: string; onClose(): void; text?: PythonText }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`${ui.island} ${styles.dialog}`}
      aria-labelledby="python-title"
      data-testid={text.testId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && <Body code={code} onClose={onClose} text={text} />}
    </dialog>
  );
}

/** The dialog's content: mounted while open, so "Copied" starts afresh each time. */
function Body({ code, onClose, text }: { code: string; onClose(): void; text: PythonText }) {
  const [copied, setCopied] = useState(false);
  const docs = pythonDocs(code);
  return (
        <div className={styles.body}>
          <header className={styles.head}>
            <div>
              <h2 id="python-title" className={styles.title}>
                {text.title}
              </h2>
              <p className={styles.lead}>{text.lead}</p>
              {docs.length > 0 && (
                <p className={styles.lead} data-testid="python-docs">
                  Documentation:{" "}
                  {docs.map((d, i) => (
                    <span key={d.url}>
                      {i > 0 && " · "}
                      <a href={d.url} target="_blank" rel="noreferrer">
                        {d.label}
                      </a>
                    </span>
                  ))}
                </p>
              )}
            </div>
            <button
              type="button"
              className={ui.button}
              data-testid="python-copy"
              onClick={() => {
                void navigator.clipboard?.writeText(code).then(
                  () => setCopied(true),
                  () => setCopied(false),
                );
              }}
            >
              <Icon name={copied ? "check" : "copy"} />
              {copied ? "Copied" : "Copy"}
            </button>
            <button type="button" className={ui.iconButton} aria-label="Close" onClick={onClose}>
              <Icon name="close" />
            </button>
          </header>
          <pre className={styles.code} tabIndex={0} data-testid="python-code">
            {code}
          </pre>
        </div>
  );
}
