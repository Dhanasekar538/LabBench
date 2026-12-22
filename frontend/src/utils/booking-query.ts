import { createHash } from "node:crypto";
import { z } from "zod";
import type { BookingRequest, BookingStatus } from "@/types/booking-type";

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;
const MAX_KEY_LENGTH = 255;

function isoUtc(field: string) {
  return z
    .string({ error: `${field} is required` })
    .refine((value) => ISO_UTC.test(value) && !Number.isNaN(Date.parse(value)), {
      message: `${field} must be an ISO 8601 UTC date-time ending in Z`,
    });
}

export const bookingBodySchema = z.object({
  equipmentId: z
    .string({ error: "equipmentId is required" })
    .min(1, { message: "equipmentId is required" }),
  start: isoUtc("start"),
  end: isoUtc("end"),
});

// Compile-time check that the schema output matches the shared request type.
const _typeCheck: BookingRequest = {} as z.infer<typeof bookingBodySchema>;
void _typeCheck;

/** Maps the database booking status to the API value; only NeedsReschedule differs. */
export function toBookingStatus(dbStatus: string): BookingStatus {
  return dbStatus === "NeedsReschedule" ? "Needs Reschedule" : (dbStatus as BookingStatus);
}

export type ParseResult<T> = { ok: true; data: T } | { ok: false; fields: string[] };

/** Validates the POST /bookings body. On failure `fields` goes into details.fields of a 400 VALIDATION_ERROR. */
export function parseBookingBody(json: unknown): ParseResult<BookingRequest> {
  const parsed = bookingBodySchema.safeParse(json);
  if (parsed.success) return { ok: true, data: parsed.data };
  const fields = [
    ...new Set(parsed.error.issues.map((issue) => String(issue.path.join(".") || "body"))),
  ];
  return { ok: false, fields };
}

/** Reads the Idempotency-Key header. A missing or blank value is a 400 VALIDATION_ERROR with fields ["Idempotency-Key"]. */
export function requireIdempotencyKey(request: Request): ParseResult<string> {
  const key = request.headers.get("Idempotency-Key")?.trim() ?? "";
  if (key.length === 0 || key.length > MAX_KEY_LENGTH) {
    return { ok: false, fields: ["Idempotency-Key"] };
  }
  return { ok: true, data: key };
}

function normaliseInstant(value: string): string {
  return new Date(value).toISOString();
}

/** SHA-256 (hex) of the normalised payload: same payload gives the same hash, a changed range changes it. */
export function hashBookingRequest(body: BookingRequest): string {
  const normalised = JSON.stringify({
    equipmentId: body.equipmentId.trim(),
    start: normaliseInstant(body.start),
    end: normaliseInstant(body.end),
  });
  return createHash("sha256").update(normalised).digest("hex");
}
