"use client";

import { useEffect, useState, type CSSProperties } from "react";
import type { Availability, Slot, SlotState } from "@/types/availability-type";
import { BookingPanel } from "@/components/booking";

interface AvailabilityViewProps {
  equipmentId: string;
  equipmentName: string;
  /** Today in UTC (YYYY-MM-DD), derived on the server from the injectable clock. */
  today: string;
  /** Last bookable date (today + 14 days, UTC). */
  maxDate: string;
}

type Outcome =
  | { key: string; kind: "ok"; data: Availability }
  | { key: string; kind: "window" }
  | { key: string; kind: "error" };

const ICON: Record<SlotState, string> = {
  free: "\u2713",
  booked: "\u25CF",
  past: "\u2298",
  unavailable: "\u2717",
};
const LABEL: Record<SlotState, string> = {
  free: "Free",
  booked: "Booked",
  past: "Past",
  unavailable: "Unavailable",
};
const SLOT_STYLE: Record<SlotState, CSSProperties> = {
  free: { background: "#ecfdf3", color: "#05603a", borderColor: "#05603a", borderStyle: "solid" },
  booked: {
    background: "#e8eefc",
    color: "#1b3a8a",
    borderColor: "#1b3a8a",
    borderStyle: "solid",
  },
  past: { background: "#eceff3", color: "#4a5568", borderColor: "#9aa5b4", borderStyle: "dashed" },
  unavailable: {
    background: "#fdecec",
    color: "#8a1c1c",
    borderColor: "#8a1c1c",
    borderStyle: "dotted",
  },
};

const styles: Record<string, CSSProperties> = {
  controls: {
    display: "flex",
    flexWrap: "wrap",
    gap: 12,
    alignItems: "flex-end",
    margin: "0 0 16px",
  },
  field: { display: "flex", flexDirection: "column", gap: 4, fontWeight: 600 },
  control: { padding: 8, font: "inherit", border: "1px solid #c9d2de", borderRadius: 6 },
  banner: {
    background: "#b42318",
    color: "#fff",
    padding: "12px 16px",
    borderRadius: 6,
    fontWeight: 600,
    marginBottom: 16,
    display: "flex",
    gap: 8,
    alignItems: "center",
  },
  alert: {
    border: "1px solid #b42318",
    background: "#fdecec",
    color: "#7a1212",
    padding: "12px 16px",
    borderRadius: 6,
  },
  legend: {
    display: "flex",
    flexWrap: "wrap",
    gap: 12,
    fontSize: 14,
    margin: "0 0 12px",
    padding: 0,
    listStyle: "none",
  },
  grid: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
    gap: 8,
  },
  slot: { borderWidth: 2, borderRadius: 6, padding: "8px 10px", minHeight: 64, cursor: "default" },
  selected: { outline: "3px solid #1d4ed8", outlineOffset: 1 },
  pick: {
    marginTop: 6,
    padding: "2px 10px",
    font: "inherit",
    fontSize: 13,
    border: "1px solid #05603a",
    borderRadius: 6,
    background: "#fff",
    color: "#05603a",
    cursor: "pointer",
  },
  toast: {
    position: "fixed",
    right: 16,
    bottom: 16,
    border: "2px solid #166534",
    borderRadius: 8,
    padding: "12px 16px",
    background: "#f0fdf4",
    color: "#166534",
    fontWeight: 700,
    zIndex: 5,
  },
  skeleton: { height: 64, borderRadius: 6, background: "#e4e8ee" },
  meta: { fontSize: 13, color: "#4a5568", marginTop: 12 },
  retry: {
    marginLeft: 8,
    padding: "4px 12px",
    font: "inherit",
    border: "1px solid #1d4ed8",
    borderRadius: 6,
    background: "#fff",
    color: "#1d4ed8",
    cursor: "pointer",
  },
};

function utcTime(iso: string): string {
  // ISO 8601 UTC, e.g. 2026-03-03T10:00:00Z -> "10:00". No browser time zone conversion.
  return iso.slice(11, 16);
}

function bookedText(slot: Slot): string {
  const by = slot.bookedBy ?? "";
  if (by === "You") return "booked by You";
  // Lab Manager / Auditor get "Rina Shah (G-BIO)": a name plus group code, no "group" prefix.
  return by.includes("(") ? `booked by ${by}` : `booked by group ${by}`;
}

function slotName(slot: Slot): string {
  const range = `${utcTime(slot.start)} to ${utcTime(slot.end)}`;
  if (slot.state === "booked") return `${range}, ${bookedText(slot)}`;
  if (slot.state === "unavailable")
    return `${range}, unavailable${slot.reason ? `, ${slot.reason}` : ""}`;
  return `${range}, ${slot.state}`;
}

function slotLabel(slot: Slot): string {
  if (slot.state !== "booked") return LABEL[slot.state];
  const text = bookedText(slot);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function AvailabilityView({
  equipmentId,
  equipmentName,
  today,
  maxDate,
}: AvailabilityViewProps) {
  const [date, setDate] = useState(today);
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const key = `${date}#${attempt}`;
  const [reload, setReload] = useState(0);
  const [range, setRange] = useState<{ from: number; to: number } | null>(null);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [bookedNote, setBookedNote] = useState(false);

  useEffect(() => {
    if (!date) return;
    const controller = new AbortController();
    fetch(`/api/equipment/${encodeURIComponent(equipmentId)}/availability?date=${date}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (res.ok) {
          const body = (await res.json()) as { data: Availability };
          setOutcome({ key, kind: "ok", data: body.data });
        } else if (res.status === 422) {
          setOutcome({ key, kind: "window" });
        } else {
          setOutcome({ key, kind: "error" });
        }
      })
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setOutcome({ key, kind: "error" });
      });
    return () => controller.abort();
  }, [equipmentId, date, key, reload]);

  useEffect(() => {
    if (!bookedNote) return;
    const t = setTimeout(() => setBookedNote(false), 5000);
    return () => clearTimeout(t);
  }, [bookedNote]);

  const loading = !!date && outcome?.key !== key;
  const current = outcome && outcome.key === key ? outcome : null;
  const data = current?.kind === "ok" ? current.data : null;

  function pick(index: number) {
    if (!data) return;
    if (anchor === null || range === null || (range.from !== range.to && anchor !== null)) {
      // start a new selection
      if (range && range.from === index && range.to === index) {
        setRange(null);
        setAnchor(null);
        return;
      }
      setAnchor(index);
      setRange({ from: index, to: index });
      return;
    }
    if (index === anchor) {
      setRange(null);
      setAnchor(null);
      return;
    }
    const from = Math.min(anchor, index);
    const to = Math.max(anchor, index);
    const allFree = data.slots.slice(from, to + 1).every((sl) => sl.state === "free");
    if (allFree) {
      setRange({ from, to });
    } else {
      setAnchor(index);
      setRange({ from: index, to: index });
    }
  }

  function changeDate(value: string) {
    setDate(value);
    setRange(null);
    setAnchor(null);
    setBookedNote(false);
  }

  const first = data && range ? data.slots[range.from] : undefined;
  const last = data && range ? data.slots[range.to] : undefined;

  return (
    <section aria-label="Equipment availability">
      <h1 style={{ margin: "0 0 4px" }}>{equipmentName}</h1>
      <p style={{ margin: "0 0 16px", color: "#4a5568" }}>
        Availability for the day, 08:00 to 20:00 UTC, 30-minute slots.
      </p>
      <div style={styles.controls}>
        <label style={styles.field}>
          Date (UTC)
          <input
            name="date"
            type="date"
            value={date}
            max={maxDate}
            onChange={(e) => changeDate(e.target.value)}
            style={styles.control}
          />
        </label>
      </div>

      {loading && (
        <div aria-busy="true">
          <p role="status">Loading availability...</p>
          <div style={styles.grid}>
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} style={styles.skeleton} aria-hidden="true" />
            ))}
          </div>
        </div>
      )}

      {!loading && current?.kind === "window" && (
        <div role="alert" style={styles.alert}>
          <strong>Outside booking window.</strong> Availability can be viewed from today through 14
          days ahead (UTC). Choose a date up to {maxDate}.
        </div>
      )}

      {!loading && current?.kind === "error" && (
        <div role="alert" style={styles.alert}>
          <strong>Could not load availability.</strong> Something went wrong.
          <button
            type="button"
            style={styles.retry}
            onClick={() => {
              setRange(null);
              setAnchor(null);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}

      {!loading && !date && (
        <div role="status" style={styles.alert}>
          Choose a date to see availability.
        </div>
      )}

      {!loading && data && (
        <>
          {data.reason && (
            <div role="alert" style={styles.banner}>
              <span aria-hidden="true">&#9888;</span>
              <span>Out of Service</span>
              <span style={{ fontWeight: 400 }}>
                - this instrument cannot be booked right now. {data.reason}
              </span>
            </div>
          )}
          <ul aria-label="Legend" style={styles.legend}>
            {(Object.keys(LABEL) as SlotState[]).map((s) => (
              <li key={s}>
                <span aria-hidden="true">{ICON[s]}</span> {LABEL[s]}
              </li>
            ))}
          </ul>
          {data.slots.length === 0 ? (
            <p role="status">No slots are available on this date.</p>
          ) : (
            <ul aria-label={`Slots on ${data.date}, all times UTC`} style={styles.grid}>
              {data.slots.map((slot, index) => {
                const selected = !!range && index >= range.from && index <= range.to;
                return (
                  <li
                    key={slot.start}
                    aria-label={slotName(slot)}
                    style={{
                      ...styles.slot,
                      ...SLOT_STYLE[slot.state],
                      ...(selected ? styles.selected : {}),
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 14 }}>
                      {utcTime(slot.start)} to {utcTime(slot.end)} UTC
                    </div>
                    <div style={{ fontSize: 14 }}>
                      <span aria-hidden="true">{ICON[slot.state]}</span> {slotLabel(slot)}
                    </div>
                    {slot.state === "free" && (
                      <button
                        type="button"
                        aria-pressed={selected}
                        aria-label={`${selected ? "Selected" : "Select"} ${utcTime(slot.start)} to ${utcTime(slot.end)} UTC`}
                        onClick={() => pick(index)}
                        style={styles.pick}
                      >
                        {selected ? "Selected" : "Select"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <div role="status" aria-live="polite" style={bookedNote ? styles.toast : undefined}>
            {bookedNote ? "Booking confirmed" : null}
          </div>
          {first && last && (
            <div style={{ marginTop: 16 }}>
              <BookingPanel
                equipmentId={equipmentId}
                equipmentName={equipmentName}
                start={first.start}
                end={last.end}
                onBooked={() => {
                  setRange(null);
                  setAnchor(null);
                  setBookedNote(true);
                  setReload((n) => n + 1);
                }}
              />
            </div>
          )}
          <p style={styles.meta}>All times are UTC.</p>
        </>
      )}
    </section>
  );
}
