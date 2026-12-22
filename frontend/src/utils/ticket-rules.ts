import type { TicketStatus, TicketStep } from "@/types/ticket-type";

export const TICKET_STATUSES: readonly TicketStatus[] = [
  "Reported",
  "Triaged",
  "InRepair",
  "Resolved",
];

export type TicketTransitionResult =
  { ok: true; step: TicketStep } | { ok: false; code: "TICKET_CLOSED" | "INVALID_TRANSITION" };

/** The only status a ticket may move to from `status`, or null when it is Resolved. */
export function nextTicketStatus(status: TicketStatus): TicketStatus | null {
  return TICKET_STATUSES[TICKET_STATUSES.indexOf(status) + 1] ?? null;
}

/** AC-042, AC-044: one step forward only, and no change once Resolved. Pure: `now` is a parameter. */
export function checkTicketTransition(
  from: TicketStatus,
  to: TicketStatus,
  actorId: string,
  now: Date,
): TicketTransitionResult {
  const next = nextTicketStatus(from);
  if (next === null) return { ok: false, code: "TICKET_CLOSED" };
  if (to !== next) return { ok: false, code: "INVALID_TRANSITION" };
  return { ok: true, step: { from, to, actorId, at: now.toISOString() } };
}
