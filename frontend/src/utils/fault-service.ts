import type { EquipmentStatus } from "../types/equipment-type";
import type { FaultReportResult, FaultSeverity, MaintenanceTicket } from "../types/ticket-type";
import { createServiceClient } from "./supabase/service";

export class FaultServiceError extends Error {
  readonly code = "NOT_FOUND";
  readonly status = 404;

  constructor() {
    super("Equipment not found");
    this.name = "FaultServiceError";
  }
}

function toIso(value: string): string {
  return new Date(value).toISOString();
}

/**
 * Report a fault through the report_fault RPC, which saves the ticket, writes the
 * activity_log rows and, for Critical, takes the equipment out of service in one
 * transaction. The caller passes the injectable-clock time; this function never reads
 * the wall clock.
 */
export async function reportFault(
  equipmentId: string,
  reporterId: string,
  reporterRole: string,
  severity: FaultSeverity,
  description: string,
  now: Date,
  requestId: string,
): Promise<FaultReportResult> {
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("report_fault", {
    p_equipment_id: equipmentId,
    p_reporter_id: reporterId,
    p_reporter_role: reporterRole,
    p_severity: severity,
    p_description: description,
    p_now: now.toISOString(),
    p_request_id: requestId,
  });

  if (error) {
    if ((error.message ?? "").trim() === "NOT_FOUND") throw new FaultServiceError();
    throw new Error(error.message);
  }

  const result = data as { ticket: MaintenanceTicket; equipmentStatus: EquipmentStatus };
  const row = result.ticket;
  const ticket: MaintenanceTicket = {
    ticketId: row.ticketId,
    equipmentId: row.equipmentId,
    reportedBy: row.reportedBy,
    severity: row.severity,
    status: row.status,
    description: row.description,
    version: Number(row.version),
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
  return {
    ticket,
    equipmentStatus: result.equipmentStatus,
    // Flagging and refunding future bookings arrives with US-010. The fault policy text on
    // the form already promises it, so that sentence is not true until US-010 ships.
    affectedBookings: [],
  };
}
