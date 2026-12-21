import type { BookingErrorCode } from "@/types/booking-type";
import { validateSlotShape } from "@/utils/quote-pricing";

const HOUR_MS = 60 * 60 * 1000;
const MAX_ADVANCE_MS = 14 * 24 * HOUR_MS;

type DateInput = string | Date;

export type BookingRuleResult =
  | { ok: true }
  | {
      ok: false;
      code: Extract<BookingErrorCode, "INVALID_SLOT" | "OUTSIDE_BOOKING_WINDOW">;
      rule: string;
      field: "start" | "end";
    };

function toMs(value: DateInput): number {
  return value instanceof Date ? value.getTime() : Date.parse(value);
}

/** AC-022 slot shape: 30-minute alignment, 30 min minimum, 4 h maximum, 08:00-20:00 UTC. */
export function validateBookingSlot(start: DateInput, end: DateInput): BookingRuleResult {
  const shape = validateSlotShape(start, end);
  if (shape.ok) return { ok: true };
  return { ok: false, code: "INVALID_SLOT", rule: shape.rule, field: shape.field };
}

/** AC-020 booking window: start at least 1 h and at most 14 days after `now`. Pure: `now` is a parameter. */
export function checkBookingWindow(start: DateInput, now: DateInput): BookingRuleResult {
  const s = toMs(start);
  const n = toMs(now);
  if (Number.isNaN(s) || Number.isNaN(n)) {
    return { ok: false, code: "OUTSIDE_BOOKING_WINDOW", rule: "VALID_DATETIME", field: "start" };
  }
  const lead = s - n;
  if (lead < HOUR_MS) {
    return { ok: false, code: "OUTSIDE_BOOKING_WINDOW", rule: "MIN_LEAD_1_HOUR", field: "start" };
  }
  if (lead > MAX_ADVANCE_MS) {
    return {
      ok: false,
      code: "OUTSIDE_BOOKING_WINDOW",
      rule: "MAX_ADVANCE_14_DAYS",
      field: "start",
    };
  }
  return { ok: true };
}
