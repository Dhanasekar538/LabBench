import type { EquipmentStatus } from "../types/equipment-type";
import type {
  BoardTicket,
  FaultSeverity,
  TicketAdvanceResult,
  TicketHistoryEntry,
  TicketListResult,
  TicketStatus,
} from "../types/ticket-type";
import type { UserRole } from "./require-role";
import { createServiceClient } from "./supabase/service";
import { TICKET_STATUSES } from "./ticket-rules";

export type TicketServiceErrorCode =
  "NOT_FOUND" | "TICKET_CLOSED" | "VERSION_MISMATCH" | "INVALID_TRANSITION";

const STATUS_BY_CODE: Record<TicketServiceErrorCode, number> = {
  NOT_FOUND: 404,
  TICKET_CLOSED: 409,
  VERSION_MISMATCH: 412,
  INVALID_TRANSITION: 409,
};

const MESSAGE_BY_CODE: Record<TicketServiceErrorCode, string> = {
  NOT_FOUND: "Ticket not found",
  TICKET_CLOSED: "Ticket is resolved and cannot be changed",
  VERSION_MISMATCH: "Ticket was changed by someone else; reload and try again",
  INVALID_TRANSITION: "Ticket can only move to the next status",
};

const KNOWN_CODES = new Set<string>(Object.keys(STATUS_BY_CODE));

/** Roles that may see who reported a ticket. */
const REPORTER_ROLES: readonly UserRole[] = ["Lab Manager", "Auditor"];

const TICKET_COLUMNS =
  "ticket_id, equipment_id, severity, status, description, version, created_at, updated_at, " +
  "equipment(name), ticket_events(from_status, to_status, actor_id, at, profiles(display_name))";

/** Largest value of the int parameter p_if_match. */
const MAX_VERSION = 2147483647;

export class TicketServiceError extends Error {
  readonly code: TicketServiceErrorCode;
  readonly status: number;

  constructor(code: TicketServiceErrorCode) {
    super(MESSAGE_BY_CODE[code]);
    this.name = "TicketServiceError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
  }
}

interface TicketRow {
  ticket_id: string;
  equipment_id: string;
  reported_by?: string;
  severity: FaultSeverity;
  status: TicketStatus;
  description: string;
  version: number | string;
  created_at: string;
  updated_at: string;
  equipment: { name: string };
  ticket_events: {
    from_status: TicketStatus;
    to_status: TicketStatus;
    actor_id: string;
    at: string;
    profiles: { display_name: string };
  }[];
}

function toIso(value: string): string {
  return new Date(value).toISOString();
}

/** Oldest first. Steps can share one timestamp, so the forward-only status order breaks ties. */
function compareSteps(a: TicketHistoryEntry, b: TicketHistoryEntry): number {
  return (
    Date.parse(a.at) - Date.parse(b.at) ||
    TICKET_STATUSES.indexOf(a.to) - TICKET_STATUSES.indexOf(b.to)
  );
}

function toBoardTicket(row: TicketRow): BoardTicket {
  return {
    ticketId: row.ticket_id,
    equipmentId: row.equipment_id,
    equipmentName: row.equipment.name,
    severity: row.severity,
    status: row.status,
    description: row.description,
    version: Number(row.version),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    history: row.ticket_events
      .map((event) => ({
        from: event.from_status,
        to: event.to_status,
        actorId: event.actor_id,
        actorName: event.profiles.display_name,
        at: toIso(event.at),
      }))
      .sort(compareSteps),
  };
}

/**
 * All tickets, optionally of one status, ordered by createdAt then ticketId. reportedBy is
 * read and returned only for Lab Manager and Auditor. Reads only; writes nothing.
 */
export async function listTickets(
  viewerRole: UserRole,
  status?: TicketStatus,
): Promise<TicketListResult> {
  const supabase = createServiceClient();
  const showReporter = REPORTER_ROLES.includes(viewerRole);
  const columns: string = showReporter ? `${TICKET_COLUMNS}, reported_by` : TICKET_COLUMNS;

  let query = supabase.from("maintenance_tickets").select(columns);
  if (status) query = query.eq("status", status);
  const { data, error } = await query.order("created_at").order("ticket_id");
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as unknown as TicketRow[];
  return {
    tickets: rows.map((row) => {
      const ticket = toBoardTicket(row);
      return showReporter ? { ...ticket, reportedBy: row.reported_by } : ticket;
    }),
  };
}

/**
 * Move a ticket one step through the advance_ticket RPC, which checks the ticket, saves the
 * step, writes the activity_log rows and, for the last open Critical ticket, restores the
 * equipment in one transaction. A null or non-integer ifMatch counts as stale. The caller
 * passes the injectable-clock time; this function never reads the wall clock.
 */
export async function advanceTicket(
  ticketId: string,
  toStatus: TicketStatus,
  actorId: string,
  actorRole: UserRole,
  ifMatch: number | null,
  now: Date,
  requestId: string,
): Promise<TicketAdvanceResult> {
  const supabase = createServiceClient();
  const isVersion =
    ifMatch !== null && Number.isInteger(ifMatch) && Math.abs(ifMatch) <= MAX_VERSION;
  const { data, error } = await supabase.rpc("advance_ticket", {
    p_ticket_id: ticketId,
    p_to_status: toStatus,
    p_actor_id: actorId,
    p_actor_role: actorRole,
    p_if_match: isVersion ? ifMatch : null,
    p_now: now.toISOString(),
    p_request_id: requestId,
  });

  if (error) {
    const code = (error.message ?? "").trim();
    if (KNOWN_CODES.has(code)) throw new TicketServiceError(code as TicketServiceErrorCode);
    throw new Error(error.message);
  }

  const result = data as { ticket: BoardTicket; equipmentStatus: EquipmentStatus };
  const ticket: BoardTicket = {
    ...result.ticket,
    version: Number(result.ticket.version),
    createdAt: toIso(result.ticket.createdAt),
    updatedAt: toIso(result.ticket.updatedAt),
    history: result.ticket.history.map((step) => ({ ...step, at: toIso(step.at) })),
  };
  return { ticket, equipmentStatus: result.equipmentStatus };
}
