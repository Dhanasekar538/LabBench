import type { EquipmentStatus } from "@/types/equipment-type";

export type FaultSeverity = "Minor" | "Major" | "Critical";

export type TicketStatus = "Reported" | "Triaged" | "InRepair" | "Resolved";

export interface MaintenanceTicket {
  ticketId: string;
  equipmentId: string;
  reportedBy: string;
  severity: FaultSeverity;
  status: TicketStatus;
  description: string;
  version: number;
  /** ISO 8601 UTC */
  createdAt: string;
  /** ISO 8601 UTC */
  updatedAt: string;
}

/** One status change of a ticket. */
export interface TicketStep {
  from: TicketStatus;
  to: TicketStatus;
  actorId: string;
  /** ISO 8601 UTC */
  at: string;
}

export interface TicketHistoryEntry extends TicketStep {
  actorName: string;
}

/** A ticket as GET /tickets lists it. */
export interface BoardTicket extends Omit<MaintenanceTicket, "reportedBy"> {
  /** Sent to Lab Manager and Auditor only. */
  reportedBy?: string;
  equipmentName: string;
  history: TicketHistoryEntry[];
}

export interface TicketListResult {
  tickets: BoardTicket[];
}

/** Response of PATCH /tickets/{ticketId}/status. */
export interface TicketAdvanceResult {
  ticket: Omit<MaintenanceTicket, "reportedBy">;
  equipmentStatus: EquipmentStatus;
}

/** Body of POST /equipment/{equipmentId}/faults. */
export interface FaultReportRequest {
  severity: FaultSeverity;
  description: string;
}

export interface FaultReportResult {
  ticket: MaintenanceTicket;
  equipmentStatus: EquipmentStatus;
  /** Ids of the bookings flagged by the fault. */
  affectedBookings: string[];
}
