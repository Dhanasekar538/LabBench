"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { AUTHENTICATED_PATH } from "@/utils/routes";
import type { Booking } from "@/types/booking-type";

type Outcome = { key: number; kind: "ok"; data: Booking[] } | { key: number; kind: "error" };

const styles: Record<string, CSSProperties> = {
  table: { width: "100%", borderCollapse: "collapse" },
  th: { textAlign: "left", padding: "8px 10px", borderBottom: "2px solid #c3ccd8" },
  td: { padding: "8px 10px", borderBottom: "1px solid #c3ccd8" },
  empty: { padding: 24, textAlign: "center" },
  dialog: {
    width: "100%",
    maxWidth: 440,
    padding: 20,
    borderRadius: 8,
    background: "var(--card)",
  },
  button: {
    marginTop: 12,
    padding: "8px 16px",
    font: "inherit",
    fontWeight: 600,
    border: "1px solid var(--primary)",
    borderRadius: 8,
    background: "var(--card)",
    color: "var(--primary)",
    cursor: "pointer",
  },
  danger: {
    border: "1px solid var(--danger)",
    color: "var(--danger)",
  },
  dangerFilled: {
    border: "1px solid var(--danger)",
    background: "var(--danger)",
    color: "#fff",
  },
  secondary: {
    border: "1px solid #c3ccd8",
    color: "var(--foreground)",
  },
  muted: { color: "var(--muted)", fontSize: 14 },
  rebook: {
    display: "inline-block",
    padding: "4px 0",
    color: "var(--primary)",
    fontWeight: 600,
    textDecoration: "underline",
  },
  actions: { display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 },
};

/** Below 768px each row becomes a card; the header row stays available to screen readers. */
const RESP_CSS = `@media (max-width: 767px) {
  table.resp, table.resp tbody, table.resp tr, table.resp td { display: block; width: 100%; }
  table.resp thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  table.resp tr { border: 1px solid #c3ccd8; border-radius: 8px; margin-bottom: 12px; padding: 4px 0; }
  table.resp td { display: flex; justify-content: space-between; gap: 12px; border-bottom: 0 !important; }
  table.resp td::before { content: attr(data-label); font-weight: 600; }
}`;

/** "2026-03-02T09:30:00.000Z" -> "2026-03-02 09:30 UTC" (never the browser zone). */
function utcStamp(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

function notCancellableReason(b: Booking): string {
  if (b.status === "Cancelled") return "Already cancelled";
  return "Booking has started or ended, cannot cancel";
}

export function MyBookings() {
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [confirming, setConfirming] = useState<Booking | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const wasOpen = useRef(false);

  // Focus management: into the dialog on open, back out when it closes.
  useEffect(() => {
    if (confirming) {
      wasOpen.current = true;
      keepRef.current?.focus();
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    const opener = openerRef.current;
    if (opener && opener.isConnected) opener.focus();
    else if (noticeRef.current) noticeRef.current.focus();
    else errorRef.current?.focus();
  }, [confirming]);

  function onDialogKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (!busy) setConfirming(null);
      return;
    }
    if (e.key !== "Tab") return;
    const items = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? [],
    );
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

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/bookings?mine=true", { signal: controller.signal })
      .then(async (res) => {
        if (res.ok) {
          const body = (await res.json()) as { data: Booking[] };
          setOutcome({ key: attempt, kind: "ok", data: body.data });
        } else {
          setOutcome({ key: attempt, kind: "error" });
        }
      })
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setOutcome({ key: attempt, kind: "error" });
      });
    return () => controller.abort();
  }, [attempt]);

  const current = outcome && outcome.key === attempt ? outcome : null;

  async function confirmCancel(b: Booking) {
    setBusy(true);
    setCancelError(null);
    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(b.bookingId)}/cancel`, {
        method: "POST",
        headers: { "If-Match": String(b.version ?? "") },
      });
      if (res.ok) {
        setOutcome((prev) =>
          prev && prev.kind === "ok"
            ? {
                ...prev,
                data: prev.data.map((x) =>
                  x.bookingId === b.bookingId
                    ? { ...x, status: "Cancelled", cancellable: false, refundPreview: 0 }
                    : x,
                ),
              }
            : prev,
        );
        setNotice(`Booking ${b.bookingId} cancelled`);
        setConfirming(null);
      } else if (res.status === 412) {
        setCancelError("This booking was changed by someone else. The list has been reloaded.");
        setConfirming(null);
        setAttempt((n) => n + 1);
      } else {
        setCancelError("The booking could not be cancelled. Try again.");
        setConfirming(null);
      }
    } catch {
      setCancelError("The booking could not be cancelled. Try again.");
      setConfirming(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="My bookings">
      <h1 style={{ marginTop: 0 }}>My bookings</h1>
      {cancelError && (
        <p
          ref={errorRef}
          tabIndex={-1}
          role="alert"
          style={{ color: "var(--danger)", fontWeight: 600 }}
        >
          {cancelError}
        </p>
      )}
      {notice && (
        <p ref={noticeRef} tabIndex={-1} role="status">
          {notice}
        </p>
      )}
      {confirming && (
        <div className="cancel-overlay">
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Cancel booking"
            onKeyDown={onDialogKeyDown}
            style={styles.dialog}
          >
            <h2 style={{ marginTop: 0 }}>Cancel this booking?</h2>
            <p>You will get {confirming.refundPreview ?? 0} credits back</p>
            {(confirming.refundPreview ?? 0) < confirming.credits && (
              <p style={styles.muted}>
                Full refund 24 h or more before start, otherwise 50% (rounded down). This booking
                starts less than 24 h from now.
              </p>
            )}
            <div style={styles.actions}>
              <button
                ref={keepRef}
                type="button"
                disabled={busy}
                onClick={() => setConfirming(null)}
                style={{ ...styles.button, ...styles.secondary, marginTop: 0 }}
              >
                Keep booking
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmCancel(confirming)}
                style={{ ...styles.button, ...styles.dangerFilled, marginTop: 0 }}
              >
                Confirm cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {!current && (
        <p role="status" aria-live="polite">
          Loading your bookings
        </p>
      )}
      {current?.kind === "error" && (
        <div role="alert" style={styles.empty}>
          <p>Your bookings could not be loaded.</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} style={styles.button}>
            Retry
          </button>
        </div>
      )}
      {current?.kind === "ok" && current.data.length === 0 && (
        <p role="status" style={styles.empty}>
          You have no bookings yet. Book equipment from the{" "}
          <Link
            href={AUTHENTICATED_PATH.EQUIPMENT}
            style={{ color: "var(--primary)", fontWeight: 600 }}
          >
            availability grid
          </Link>
          .
        </p>
      )}
      {current?.kind === "ok" && current.data.length > 0 && (
        <>
          <style>{RESP_CSS}</style>
          <table className="resp" style={styles.table}>
            <caption className="sr-only">My bookings, times in UTC</caption>
            <thead>
              <tr>
                <th scope="col" style={styles.th}>
                  Equipment
                </th>
                <th scope="col" style={styles.th}>
                  Start (UTC)
                </th>
                <th scope="col" style={styles.th}>
                  End (UTC)
                </th>
                <th scope="col" style={styles.th}>
                  Credits
                </th>
                <th scope="col" style={styles.th}>
                  Status
                </th>
                <th scope="col" style={styles.th}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {current.data.map((b) => (
                <tr key={b.bookingId} data-booking-id={b.bookingId}>
                  <td style={styles.td} data-label="Equipment">
                    {b.equipmentName ? `${b.equipmentName} (${b.equipmentId})` : b.equipmentId}
                  </td>
                  <td style={styles.td} data-label="Start (UTC)">
                    {utcStamp(b.start)}
                  </td>
                  <td style={styles.td} data-label="End (UTC)">
                    {utcStamp(b.end)}
                  </td>
                  <td style={styles.td} data-label="Credits">
                    {b.credits}
                  </td>
                  <td style={styles.td} data-label="Status">
                    <Badge>
                      {b.status === "Needs Reschedule"
                        ? "Needs reschedule - equipment out of service"
                        : `Status: ${b.status}`}
                    </Badge>
                  </td>
                  <td style={styles.td} data-label="Actions">
                    {b.status === "Needs Reschedule" ? (
                      <Link
                        href={`${AUTHENTICATED_PATH.EQUIPMENT}/${encodeURIComponent(b.equipmentId)}/availability`}
                        aria-label={`Rebook booking ${b.bookingId}`}
                        style={styles.rebook}
                      >
                        Rebook
                      </Link>
                    ) : b.cancellable ? (
                      <button
                        type="button"
                        aria-label={`Cancel booking ${b.bookingId}`}
                        onClick={(e) => {
                          openerRef.current = e.currentTarget;
                          setCancelError(null);
                          setNotice(null);
                          setConfirming(b);
                        }}
                        style={{ ...styles.button, ...styles.danger, marginTop: 0 }}
                      >
                        Cancel
                      </button>
                    ) : (
                      <span style={styles.muted}>{notCancellableReason(b)}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
