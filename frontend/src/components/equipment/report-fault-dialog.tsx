"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import { FAULT_POLICY, FAULT_SEVERITIES, parseFaultReport } from "@/utils/fault-rules";
import type { FaultField } from "@/utils/fault-rules";
import type { ErrorBody } from "@/utils/api-envelope";
import type { FaultReportRequest } from "@/types/ticket-type";

const REQUEST_FAILED = "Something went wrong. Try again.";

type FieldErrors = Partial<Record<FaultField, string>>;

export interface FaultTarget {
  equipmentId: string;
  name: string;
  /** Gets the focus back when the dialog is closed without a report. */
  opener?: HTMLElement | null;
}

interface ReportFaultDialogProps {
  /** The equipment being reported; null while the dialog is closed. */
  equipment: FaultTarget | null;
  onClose: () => void;
}

const styles: Record<string, CSSProperties> = {
  notice: { fontWeight: 600 },
  dialog: {
    width: "100%",
    maxWidth: 440,
    maxHeight: "calc(100vh - 32px)",
    overflowY: "auto",
    padding: 20,
    borderRadius: 8,
    background: "var(--card)",
  },
  title: { marginTop: 0, fontSize: "1.25rem" },
  fieldset: { border: 0, margin: "0 0 12px", padding: 0 },
  legend: { fontWeight: 600, padding: 0, marginBottom: 4 },
  choices: { display: "flex", flexWrap: "wrap", gap: 16 },
  label: { display: "block", fontWeight: 600, marginBottom: 4 },
  textarea: {
    width: "100%",
    minHeight: 110,
    resize: "vertical",
    boxSizing: "border-box",
    padding: "8px 10px",
    font: "inherit",
    border: "1px solid #c3ccd8",
    borderRadius: 8,
  },
  invalid: { borderColor: "var(--danger)" },
  error: { color: "var(--danger)", fontWeight: 600, margin: "4px 0 0" },
  policy: { color: "var(--muted)", fontSize: 14 },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 12,
  },
  button: {
    padding: "8px 16px",
    font: "inherit",
    fontWeight: 600,
    border: "1px solid var(--primary)",
    borderRadius: 8,
    background: "var(--primary)",
    color: "#fff",
    cursor: "pointer",
  },
  secondary: {
    border: "1px solid #c3ccd8",
    background: "var(--card)",
    color: "var(--foreground)",
  },
};

function byField(fields: FaultField[], messages: string[]): FieldErrors {
  return Object.fromEntries(fields.map((field, i) => [field, messages[i]]));
}

interface FaultFormProps {
  equipment: FaultTarget;
  onCancel: () => void;
  onReported: () => void;
}

/** Mounted only while the dialog is open, so every opening starts empty. */
function FaultForm({ equipment, onCancel, onReported }: FaultFormProps) {
  const [severity, setSeverity] = useState("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [requestError, setRequestError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const severityRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    severityRef.current?.focus();
  }, []);

  function focusFirstInvalid(next: FieldErrors) {
    if (next.severity) severityRef.current?.focus();
    else if (next.description) descriptionRef.current?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (!busy) onCancel();
      return;
    }
    if (e.key !== "Tab") return;
    const items = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>("input, textarea, button:not([disabled])") ??
        [],
      // Tab reaches only the checked radio of a group, so the others are not an end of the trap.
    ).filter((el) => !(severity && el instanceof HTMLInputElement && el.value !== severity));
    if (items.length === 0) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  async function send(report: FaultReportRequest) {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/equipment/${encodeURIComponent(equipment.equipmentId)}/faults`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(report),
        },
      );
      if (res.status === 201) {
        onReported();
        return;
      }
      const { error } = (await res.json()) as ErrorBody;
      const { fields, messages } = error.details ?? {};
      if (Array.isArray(fields) && Array.isArray(messages)) {
        setErrors(byField(fields as FaultField[], messages as string[]));
      }
      setRequestError(error.message);
    } catch {
      setRequestError(REQUEST_FAILED);
    }
    setBusy(false);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setRequestError(null);
    const parsed = parseFaultReport({ severity, description });
    if (!parsed.ok) {
      const next = byField(parsed.fields, parsed.messages);
      setErrors(next);
      focusFirstInvalid(next);
      return;
    }
    setErrors({});
    void send(parsed.data);
  }

  return (
    <div className="cancel-overlay">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fault-title"
        onKeyDown={onKeyDown}
        style={styles.dialog}
      >
        <h2 id="fault-title" style={styles.title}>
          Report a fault for {equipment.name}
        </h2>
        <form noValidate aria-busy={busy} onSubmit={onSubmit}>
          {requestError && (
            <p role="alert" style={styles.error}>
              {requestError}
            </p>
          )}
          <fieldset
            aria-describedby={errors.severity ? "sev-error" : undefined}
            style={styles.fieldset}
          >
            <legend style={styles.legend}>Severity</legend>
            <div style={styles.choices}>
              {FAULT_SEVERITIES.map((value, i) => (
                <label key={value}>
                  <input
                    ref={i === 0 ? severityRef : undefined}
                    type="radio"
                    name="severity"
                    value={value}
                    checked={severity === value}
                    onChange={() => setSeverity(value)}
                  />{" "}
                  {value}
                </label>
              ))}
            </div>
            {errors.severity && (
              <p id="sev-error" style={styles.error}>
                {errors.severity}
              </p>
            )}
          </fieldset>
          <label htmlFor="desc" style={styles.label}>
            Description
          </label>
          <textarea
            ref={descriptionRef}
            id="desc"
            name="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            aria-invalid={Boolean(errors.description)}
            aria-describedby={errors.description ? "desc-error policy" : "policy"}
            style={{ ...styles.textarea, ...(errors.description ? styles.invalid : {}) }}
          />
          {errors.description && (
            <p id="desc-error" style={styles.error}>
              {errors.description}
            </p>
          )}
          <p id="policy" style={styles.policy}>
            {FAULT_POLICY}
          </p>
          <div style={styles.actions}>
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              style={{ ...styles.button, ...styles.secondary }}
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} style={styles.button}>
              Submit report
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * The dialog and the "Fault reported" notice. Keep it mounted and pass `equipment={null}` while
 * closed, so the notice stays on screen after a report.
 */
export function ReportFaultDialog({ equipment, onClose }: ReportFaultDialogProps) {
  const router = useRouter();
  const [reported, setReported] = useState(false);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);

  // Focus management: back to the notice or the opener when the dialog closes.
  useEffect(() => {
    if (equipment) {
      wasOpen.current = true;
      openerRef.current = equipment.opener ?? null;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    if (noticeRef.current) noticeRef.current.focus();
    else if (openerRef.current?.isConnected) openerRef.current.focus();
  }, [equipment]);

  function cancel() {
    setReported(false);
    onClose();
  }

  function succeed() {
    setReported(true);
    onClose();
    router.refresh();
  }

  return (
    <>
      {reported && !equipment && (
        <p ref={noticeRef} tabIndex={-1} role="status" style={styles.notice}>
          Fault reported
        </p>
      )}
      {equipment && (
        <FaultForm
          key={equipment.equipmentId}
          equipment={equipment}
          onCancel={cancel}
          onReported={succeed}
        />
      )}
    </>
  );
}
