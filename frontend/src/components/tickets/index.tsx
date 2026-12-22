"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Badge } from "@/components/ui/badge";
import { nextTicketStatus, TICKET_STATUSES } from "@/utils/ticket-rules";
import type { BoardTicket, TicketStatus } from "@/types/ticket-type";

type Outcome = { kind: "ok"; tickets: BoardTicket[] } | { kind: "error" };

const COLUMN_STATUSES = TICKET_STATUSES.filter((status) => status !== "Resolved");

const styles: Record<string, CSSProperties> = {
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 },
  heading: { fontSize: "1.1rem", margin: "0 0 8px" },
  item: {
    border: "1px solid #c3ccd8",
    borderRadius: 8,
    padding: 16,
    background: "var(--card)",
    overflowWrap: "anywhere",
  },
  title: { margin: "0 0 4px", fontSize: "1rem" },
  text: { margin: "4px 0" },
  muted: { margin: "4px 0", color: "var(--muted)", fontSize: "0.875rem" },
  badges: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 },
  historyTitle: { margin: "12px 0 4px", fontSize: "0.875rem" },
  history: { margin: 0, paddingLeft: 20, fontSize: "0.875rem" },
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
  disabled: { cursor: "not-allowed", opacity: 0.55 },
  center: { padding: 24, textAlign: "center" },
  error: { color: "var(--danger)", fontWeight: 600 },
};

const BOARD_CSS = `.ticket-board { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; align-items: start; }
.ticket-resolved { margin-top: 24px; }
.ticket-resolved ul { grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); align-items: start; }
@media (max-width: 767px) {
  .ticket-board, .ticket-resolved ul { grid-template-columns: minmax(0, 1fr); }
}`;

/** "2026-03-02T09:30:00.000Z" -> "2026-03-02 09:30 UTC" (never the browser zone). */
function utcStamp(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

function cardId(ticketId: string): string {
  return `ticket-card-${ticketId}`;
}

async function fetchTickets(signal?: AbortSignal): Promise<Outcome> {
  const res = await fetch("/api/tickets", { signal });
  if (!res.ok) return { kind: "error" };
  const body = (await res.json()) as { data: { tickets: BoardTicket[] } };
  return { kind: "ok", tickets: body.data.tickets };
}

interface TicketCardProps {
  ticket: BoardTicket;
  canAdvance: boolean;
  onAdvance: (ticket: BoardTicket) => void;
}

function TicketCard({ ticket, canAdvance, onAdvance }: TicketCardProps) {
  return (
    <li id={cardId(ticket.ticketId)} tabIndex={-1} style={styles.item}>
      <h3 style={styles.title}>
        {ticket.ticketId}: {ticket.equipmentName} ({ticket.equipmentId})
      </h3>
      <p style={styles.text}>{ticket.description}</p>
      <p style={styles.muted}>Reported at {utcStamp(ticket.createdAt)}</p>
      <div style={styles.badges}>
        <Badge>Severity: {ticket.severity}</Badge>
        <Badge>Status: {ticket.status}</Badge>
      </div>
      <h4 style={styles.historyTitle}>History</h4>
      {ticket.history.length > 0 ? (
        <ol style={styles.history}>
          {ticket.history.map((step) => (
            <li key={step.to}>
              {step.from} to {step.to} by {step.actorName} ({step.actorId}) at {utcStamp(step.at)}
            </li>
          ))}
        </ol>
      ) : (
        <p style={styles.muted}>No steps recorded yet</p>
      )}
      {ticket.status !== "Resolved" && (
        <button
          type="button"
          disabled={!canAdvance}
          aria-label={`Advance ticket ${ticket.ticketId}`}
          onClick={() => onAdvance(ticket)}
          style={canAdvance ? styles.button : { ...styles.button, ...styles.disabled }}
        >
          Advance
        </button>
      )}
    </li>
  );
}

export function TicketBoard({ canAdvance }: { canAdvance: boolean }) {
  const [attempt, setAttempt] = useState(0);
  // null = loading.
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [alert, setAlert] = useState<string | null>(null);
  const busyRef = useRef(false);
  const focusRef = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchTickets(controller.signal)
      .then(setOutcome)
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setOutcome({ kind: "error" });
      });
    return () => controller.abort();
  }, [attempt]);

  // Keep focus on a card that has just moved to another list.
  useEffect(() => {
    if (!focusRef.current) return;
    document.getElementById(cardId(focusRef.current))?.focus();
    focusRef.current = null;
  }, [outcome]);

  function retry() {
    setOutcome(null);
    setAttempt((n) => n + 1);
  }

  async function advance(ticket: BoardTicket) {
    const next = nextTicketStatus(ticket.status);
    if (!next || busyRef.current) return;
    busyRef.current = true;
    setNotice(null);
    setAlert(null);
    const failed = `Could not advance ticket ${ticket.ticketId}. Try again.`;
    try {
      const res = await fetch(`/api/tickets/${encodeURIComponent(ticket.ticketId)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "If-Match": String(ticket.version) },
        body: JSON.stringify({ status: next }),
      });
      if (res.ok) {
        const body = (await res.json()) as { data: { ticket: BoardTicket } };
        const saved = body.data.ticket;
        focusRef.current = saved.ticketId;
        setOutcome((prev) =>
          prev?.kind === "ok"
            ? {
                kind: "ok",
                tickets: prev.tickets.map((t) => (t.ticketId === saved.ticketId ? saved : t)),
              }
            : prev,
        );
      } else if (res.status === 412 || res.status === 409) {
        const reloaded = await fetchTickets().catch((): Outcome => ({ kind: "error" }));
        setOutcome(reloaded);
        if (reloaded.kind === "ok") setNotice("The ticket changed. The list has been reloaded.");
      } else {
        setAlert(failed);
      }
    } catch {
      setAlert(failed);
    } finally {
      busyRef.current = false;
    }
  }

  if (!outcome) return <p role="status">Loading tickets...</p>;

  if (outcome.kind === "error") {
    return (
      <div style={styles.center}>
        <p role="alert" style={styles.error}>
          Could not load tickets
        </p>
        <button type="button" onClick={retry} style={styles.button}>
          Retry
        </button>
      </div>
    );
  }

  const { tickets } = outcome;

  function column(status: TicketStatus, className?: string) {
    const items = tickets.filter((ticket) => ticket.status === status);
    return (
      <section key={status} className={className} aria-labelledby={`h-${status}`}>
        <h2 id={`h-${status}`} style={styles.heading}>
          {status}
        </h2>
        <ul style={styles.list}>
          {items.map((ticket) => (
            <TicketCard
              key={ticket.ticketId}
              ticket={ticket}
              canAdvance={canAdvance}
              onAdvance={(t) => void advance(t)}
            />
          ))}
          {items.length === 0 && <li style={styles.muted}>No tickets</li>}
        </ul>
      </section>
    );
  }

  return (
    <>
      {notice && (
        <p role="status" style={{ fontWeight: 600 }}>
          {notice}
        </p>
      )}
      {alert && (
        <p role="alert" style={styles.error}>
          {alert}
        </p>
      )}
      {tickets.length === 0 ? (
        <div role="status" style={styles.center}>
          <p>No maintenance tickets</p>
        </div>
      ) : (
        <>
          <style>{BOARD_CSS}</style>
          <div className="ticket-board">{COLUMN_STATUSES.map((status) => column(status))}</div>
          {column("Resolved", "ticket-resolved")}
        </>
      )}
    </>
  );
}
