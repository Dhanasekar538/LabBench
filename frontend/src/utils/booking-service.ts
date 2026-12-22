import type { Booking, BookingRequest } from "../types/booking-type";
import { hashBookingRequest, toBookingStatus } from "./booking-query";
import { priceSlots, refundFor } from "./quote-pricing";
import { createServiceClient } from "./supabase/service";

export type BookingServiceErrorCode =
  | "SLOT_CONFLICT"
  | "EQUIPMENT_UNAVAILABLE"
  | "CERT_REQUIRED"
  | "INSUFFICIENT_CREDITS"
  | "IDEMPOTENCY_KEY_REUSED"
  | "FORBIDDEN_ROLE"
  | "NOT_FOUND";

const STATUS_BY_CODE: Record<BookingServiceErrorCode, number> = {
  SLOT_CONFLICT: 409,
  EQUIPMENT_UNAVAILABLE: 409,
  CERT_REQUIRED: 422,
  INSUFFICIENT_CREDITS: 422,
  IDEMPOTENCY_KEY_REUSED: 422,
  FORBIDDEN_ROLE: 403,
  NOT_FOUND: 404,
};

const MESSAGE_BY_CODE: Record<BookingServiceErrorCode, string> = {
  SLOT_CONFLICT: "The requested time overlaps an existing booking",
  EQUIPMENT_UNAVAILABLE: "Equipment is not available for booking",
  CERT_REQUIRED: "A valid certification is required for this equipment",
  INSUFFICIENT_CREDITS: "Not enough credits for this booking",
  IDEMPOTENCY_KEY_REUSED: "Idempotency-Key was already used with a different request",
  FORBIDDEN_ROLE: "Your role cannot create bookings",
  NOT_FOUND: "Equipment not found",
};

export class BookingServiceError extends Error {
  readonly code: BookingServiceErrorCode;
  readonly status: number;
  /** For SLOT_CONFLICT: the conflicting window only (UTC ISO), never who holds it. */
  readonly details?: { conflictStart: string; conflictEnd: string };

  constructor(code: BookingServiceErrorCode, details?: BookingServiceError["details"]) {
    super(MESSAGE_BY_CODE[code]);
    this.name = "BookingServiceError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.details = details;
  }
}

export interface CreateBookingResult {
  /** true when the same Idempotency-Key and payload returned the stored booking (HTTP 200). */
  replay: boolean;
  booking: Booking;
}

interface RpcBooking {
  bookingId: string;
  equipmentId: string;
  userId: string;
  groupId: string;
  start: string;
  end: string;
  status: string;
  credits: number;
}

function toIso(value: string): string {
  return new Date(value).toISOString();
}

function toBooking(row: RpcBooking): Booking {
  return {
    bookingId: row.bookingId,
    equipmentId: row.equipmentId,
    userId: row.userId,
    groupId: row.groupId,
    start: toIso(row.start),
    end: toIso(row.end),
    status: toBookingStatus(row.status),
    credits: Number(row.credits),
  };
}

const KNOWN_CODES = new Set<string>(Object.keys(STATUS_BY_CODE));

/** The first Confirmed booking that overlaps the range, as a window only (no identity columns selected). */
async function findConflictWindow(
  equipmentId: string,
  start: string,
  end: string,
): Promise<BookingServiceError["details"] | undefined> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("bookings")
    .select("start_at, end_at")
    .eq("equipment_id", equipmentId)
    .eq("status", "Confirmed")
    .lt("start_at", end)
    .gt("end_at", start)
    .order("start_at", { ascending: true })
    .limit(1);
  if (error || !data || data.length === 0) return undefined;
  return { conflictStart: toIso(data[0].start_at), conflictEnd: toIso(data[0].end_at) };
}

/**
 * Create a booking. Prices with the same priceSlots function as the quote, then calls
 * the create_booking RPC, which writes booking, Debit ledger row and activity_log in one
 * transaction. Known RPC errors become BookingServiceError; anything else is thrown as-is.
 */
export async function createBooking(
  userId: string,
  body: BookingRequest,
  idempotencyKey: string,
  requestId: string,
): Promise<CreateBookingResult> {
  const supabase = createServiceClient();

  const { data: equipment, error: equipmentError } = await supabase
    .from("equipment")
    .select("credits_per_slot")
    .eq("equipment_id", body.equipmentId)
    .maybeSingle();
  if (equipmentError) throw equipmentError;
  if (
    !equipment ||
    equipment.credits_per_slot === null ||
    equipment.credits_per_slot === undefined
  ) {
    throw new BookingServiceError("NOT_FOUND");
  }

  const { credits } = priceSlots(Number(equipment.credits_per_slot), body.start, body.end);

  const { data, error } = await supabase.rpc("create_booking", {
    p_user_id: userId,
    p_equipment_id: body.equipmentId,
    p_start: toIso(body.start),
    p_end: toIso(body.end),
    p_credits: credits,
    p_idempotency_key: idempotencyKey,
    p_request_hash: hashBookingRequest(body),
    p_request_id: requestId,
  });

  if (error) {
    const code = (error.message ?? "").trim();
    if (KNOWN_CODES.has(code)) {
      const typed = code as BookingServiceErrorCode;
      const details =
        typed === "SLOT_CONFLICT"
          ? await findConflictWindow(body.equipmentId, toIso(body.start), toIso(body.end))
          : undefined;
      throw new BookingServiceError(typed, details);
    }
    throw new Error(error.message);
  }

  const result = data as { replay: boolean; booking: RpcBooking };
  return { replay: Boolean(result.replay), booking: toBooking(result.booking) };
}

/** The caller's own bookings only, newest start first. */
export async function listMyBookings(userId: string, now: Date): Promise<Booking[]> {
  const supabase = createServiceClient();
  const nowMs = now.getTime();
  const { data, error } = await supabase
    .from("bookings")
    .select(
      "booking_id, equipment_id, user_id, group_id, start_at, end_at, status, credits, version",
    )
    .eq("user_id", userId)
    .order("start_at", { ascending: false })
    // Deviation: api_contract.yaml defines no paging for GET /bookings; capped at 100 (LAB-5 FIX-004)
    .limit(100);
  if (error) throw new Error(error.message);

  const ids = [...new Set((data ?? []).map((row) => row.equipment_id as string))];
  const names = new Map<string, string>();
  if (ids.length > 0) {
    const { data: eq, error: eqError } = await supabase
      .from("equipment")
      .select("equipment_id, name")
      .in("equipment_id", ids);
    if (eqError) throw new Error(eqError.message);
    for (const e of eq ?? []) names.set(e.equipment_id as string, e.name as string);
  }

  return (data ?? []).map((row) => {
    const startMs = new Date(row.start_at).getTime();
    const credits = Number(row.credits);
    const cancellable = row.status === "Confirmed" && startMs > nowMs;
    return {
      bookingId: row.booking_id,
      equipmentId: row.equipment_id,
      equipmentName: names.get(row.equipment_id),
      userId: row.user_id,
      groupId: row.group_id,
      start: toIso(row.start_at),
      end: toIso(row.end_at),
      status: toBookingStatus(row.status),
      credits,
      version: Number(row.version),
      cancellable,
      refundPreview: cancellable ? refundFor(credits, startMs, nowMs) : 0,
    };
  });
}
