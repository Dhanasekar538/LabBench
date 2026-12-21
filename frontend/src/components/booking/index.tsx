"use client";

import { useEffect, useState, type CSSProperties } from "react";
import type { Booking } from "@/types/booking-type";
import type { QuoteResponse } from "@/types/quote-type";

interface BookingPanelProps {
  equipmentId: string;
  equipmentName?: string;
  /** ISO 8601 UTC start */
  start: string;
  /** ISO 8601 UTC end */
  end: string;
  onBooked?: (booking: Booking) => void;
}

interface ApiError {
  error?: { code?: string; message?: string };
}

const GENERIC_ERROR = "The booking could not be completed. Try again.";

const styles: Record<string, CSSProperties> = {
  card: { border: "1px solid #c3ccd8", borderRadius: 8, padding: 16 },
  list: { display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 16px", margin: "12px 0" },
  alert: {
    border: "2px solid #b91c1c",
    borderRadius: 8,
    padding: "8px 12px",
    margin: "12px 0",
    color: "#7f1d1d",
    background: "#fef2f2",
    fontWeight: 600,
  },
  button: {
    padding: "8px 16px",
    font: "inherit",
    fontWeight: 600,
    border: "1px solid #1d4ed8",
    borderRadius: 8,
    background: "#1d4ed8",
    color: "#fff",
    cursor: "pointer",
  },
};

function formatUtc(iso: string): string {
  return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

function slotCount(start: string, end: string): number {
  return Math.round((new Date(end).getTime() - new Date(start).getTime()) / (30 * 60 * 1000));
}

export function BookingPanel({
  equipmentId,
  equipmentName,
  start,
  end,
  onBooked,
}: BookingPanelProps) {
  const [result, setResult] = useState<{
    key: string;
    quote: QuoteResponse | null;
    error: string | null;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [bookError, setBookError] = useState<{ key: string; message: string } | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const key = `${equipmentId}|${start}|${end}|${refresh}`;
    fetch("/api/bookings/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ equipmentId, start, end }),
      signal: controller.signal,
    })
      .then(async (res) => {
        const body = (await res.json()) as { data?: QuoteResponse } & ApiError;
        if (res.ok && body.data) {
          setResult({ key, quote: body.data, error: null });
        } else {
          setResult({ key, quote: null, error: body.error?.message ?? GENERIC_ERROR });
        }
      })
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setResult({ key, quote: null, error: GENERIC_ERROR });
      });
    return () => controller.abort();
  }, [equipmentId, start, end, refresh]);

  const rangeKey = `${equipmentId}|${start}|${end}`;
  const currentKey = `${rangeKey}|${refresh}`;
  const loading = result === null || result.key !== currentKey;
  const quote = loading ? null : result.quote;
  const bookMessage = bookError !== null && bookError.key === rangeKey ? bookError.message : null;
  const message = bookMessage ?? (loading ? null : result.error);
  const insufficient = quote !== null && quote.balanceAfter < 0;
  const canBook = quote !== null && !insufficient && !submitting && !loading;

  async function book() {
    if (!canBook) return;
    setSubmitting(true);
    setBookError(null);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({ equipmentId, start, end }),
      });
      const body = (await res.json()) as { data?: Booking } & ApiError;
      if (res.ok && body.data) {
        onBooked?.(body.data);
        setRefresh((n) => n + 1);
      } else {
        setBookError({ key: rangeKey, message: body.error?.message ?? GENERIC_ERROR });
      }
    } catch {
      setBookError({ key: rangeKey, message: GENERIC_ERROR });
    } finally {
      setSubmitting(false);
    }
  }

  const slots = slotCount(start, end);

  return (
    <aside aria-labelledby="booking-panel-title" style={styles.card}>
      <h2 id="booking-panel-title" style={{ margin: "0 0 4px", fontSize: "1.1rem" }}>
        Booking panel
      </h2>
      <p style={{ margin: 0 }}>
        {equipmentName ?? equipmentId}, {formatUtc(start)} to {formatUtc(end)} ({slots}{" "}
        {slots === 1 ? "slot" : "slots"})
      </p>

      {loading && <p role="status">Loading quote</p>}

      {quote && (
        <dl aria-label="Quote" style={styles.list}>
          <dt>Credits</dt>
          <dd style={{ margin: 0 }}>{quote.credits}</dd>
          <dt>Balance now</dt>
          <dd style={{ margin: 0 }}>{quote.balance}</dd>
          <dt>Balance after</dt>
          <dd style={{ margin: 0 }}>{quote.balanceAfter}</dd>
        </dl>
      )}

      {insufficient && quote && (
        <div role="alert" style={styles.alert}>
          Not enough credits: this booking costs {quote.credits} and your balance is {quote.balance}
          . Book is disabled.
        </div>
      )}

      {message && (
        <div role="alert" style={styles.alert}>
          Error: {message}
        </div>
      )}

      <button
        type="button"
        onClick={book}
        disabled={!canBook}
        aria-label={`${submitting ? "Booking" : "Book"} ${equipmentName ?? equipmentId}`}
        aria-busy={submitting}
        style={{
          ...styles.button,
          opacity: canBook ? 1 : 0.5,
          cursor: canBook ? "pointer" : "not-allowed",
        }}
      >
        {submitting ? "Booking" : "Book"}
      </button>
    </aside>
  );
}
