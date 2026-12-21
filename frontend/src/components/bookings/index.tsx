"use client";

import { useEffect, useState, type CSSProperties } from "react";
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
  button: {
    marginTop: 12,
    padding: "8px 16px",
    font: "inherit",
    fontWeight: 600,
    border: "1px solid #1d4ed8",
    borderRadius: 8,
    background: "#fff",
    color: "#1d4ed8",
    cursor: "pointer",
  },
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

export function MyBookings() {
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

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

  return (
    <section aria-label="My bookings">
      <h1 style={{ marginTop: 0 }}>My bookings</h1>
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
          <Link href={AUTHENTICATED_PATH.EQUIPMENT} style={{ color: "#1d4ed8", fontWeight: 600 }}>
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
                    <Badge>Status: {b.status}</Badge>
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
