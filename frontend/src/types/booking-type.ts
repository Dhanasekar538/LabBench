export interface BookingRequest {
  equipmentId: string;
  /** ISO 8601 UTC start */
  start: string;
  /** ISO 8601 UTC end */
  end: string;
}

export type BookingStatus = "Confirmed" | "Cancelled" | "Completed" | "Needs Reschedule";

export interface Booking {
  bookingId: string;
  equipmentId: string;
  /** Display name; present on the list response only. */
  equipmentName?: string;
  userId: string;
  groupId: string;
  /** ISO 8601 UTC start */
  start: string;
  /** ISO 8601 UTC end */
  end: string;
  status: BookingStatus;
  credits: number;
}

export type BookingErrorCode =
  | "SLOT_CONFLICT"
  | "EQUIPMENT_UNAVAILABLE"
  | "CERT_REQUIRED"
  | "INSUFFICIENT_CREDITS"
  | "IDEMPOTENCY_KEY_REUSED"
  | "INVALID_SLOT"
  | "OUTSIDE_BOOKING_WINDOW"
  | "FORBIDDEN_ROLE";
