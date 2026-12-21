import type { Booking, CancelResult } from "../types/booking-type";
import { createServiceClient } from "./supabase/service";

export type CancelServiceErrorCode =
  | "NOT_FOUND"
  | "FORBIDDEN_NOT_OWNER"
  | "ALREADY_CANCELLED"
  | "BOOKING_STARTED"
  | "VERSION_MISMATCH";

const STATUS_BY_CODE: Record<CancelServiceErrorCode, number> = {
  NOT_FOUND: 404,
  FORBIDDEN_NOT_OWNER: 403,
  ALREADY_CANCELLED: 409,
  BOOKING_STARTED: 409,
  VERSION_MISMATCH: 412,
};

const MESSAGE_BY_CODE: Record<CancelServiceErrorCode, string> = {
  NOT_FOUND: "Booking not found",
  FORBIDDEN_NOT_OWNER: "You can only cancel your own bookings",
  ALREADY_CANCELLED: "Booking is already cancelled",
  BOOKING_STARTED: "Booking has already started and cannot be cancelled",
  VERSION_MISMATCH: "Booking was changed by someone else; reload and try again",
};

const KNOWN_CODES = new Set<string>(Object.keys(STATUS_BY_CODE));

export class CancelServiceError extends Error {
  readonly code: CancelServiceErrorCode;
  readonly status: number;

  constructor(code: CancelServiceErrorCode) {
    super(MESSAGE_BY_CODE[code]);
    this.name = "CancelServiceError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
  }
}

interface RpcCancelBooking {
  bookingId: string;
  equipmentId: string;
  userId: string;
  groupId: string;
  start: string;
  end: string;
  status: string;
  credits: number;
  version: number;
}

function toIso(value: string): string {
  return new Date(value).toISOString();
}

/**
 * Cancel a booking through the cancel_booking RPC, which changes the booking, writes the
 * Refund ledger row and the activity_log row in one transaction. The caller passes the
 * injectable-clock time; this function never reads the wall clock.
 */
export async function cancelBooking(
  bookingId: string,
  actorUserId: string,
  actorRole: string,
  ifMatch: number,
  now: Date,
  requestId: string,
): Promise<CancelResult> {
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("cancel_booking", {
    p_booking_id: bookingId,
    p_actor_user_id: actorUserId,
    p_actor_role: actorRole,
    p_if_match: ifMatch,
    p_now: now.toISOString(),
    p_request_id: requestId,
  });

  if (error) {
    const code = (error.message ?? "").trim();
    if (KNOWN_CODES.has(code)) throw new CancelServiceError(code as CancelServiceErrorCode);
    throw new Error(error.message);
  }

  const result = data as { booking: RpcCancelBooking; refund: number };
  const row = result.booking;
  const booking: Booking = {
    bookingId: row.bookingId,
    equipmentId: row.equipmentId,
    userId: row.userId,
    groupId: row.groupId,
    start: toIso(row.start),
    end: toIso(row.end),
    status: "Cancelled",
    credits: Number(row.credits),
    version: Number(row.version),
  };
  return { booking, refund: { credits: Number(result.refund) } };
}
