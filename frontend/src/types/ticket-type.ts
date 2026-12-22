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
