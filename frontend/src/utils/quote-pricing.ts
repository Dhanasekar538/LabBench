import type { QuoteBreakdownLine } from "@/types/quote-type";

const SLOT_MS = 30 * 60 * 1000;
const MAX_MS = 4 * 60 * 60 * 1000;
const OPEN_MINUTES = 8 * 60;
const CLOSE_MINUTES = 20 * 60;
const PEAK_START_MINUTES = 9 * 60;
const PEAK_LAST_SLOT_MINUTES = 16 * 60 + 30;
const PEAK_MULTIPLIER = 1.5;
const OFF_PEAK_MULTIPLIER = 1.0;

export type SlotShapeResult = { ok: true } | { ok: false; rule: string; field: "start" | "end" };

type DateInput = string | Date;

function toMs(value: DateInput): number {
  return value instanceof Date ? value.getTime() : Date.parse(value);
}

function minutesOfUtcDay(ms: number): number {
  const d = new Date(ms);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

function utcDayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** BR-001 slot shape check. Pure: no IO, no clock. */
export function validateSlotShape(start: DateInput, end: DateInput): SlotShapeResult {
  const s = toMs(start);
  const e = toMs(end);

  if (Number.isNaN(s)) return { ok: false, rule: "VALID_DATETIME", field: "start" };
  if (Number.isNaN(e)) return { ok: false, rule: "VALID_DATETIME", field: "end" };

  if (s % SLOT_MS !== 0) return { ok: false, rule: "THIRTY_MINUTE_BOUNDARY", field: "start" };
  if (e % SLOT_MS !== 0) return { ok: false, rule: "THIRTY_MINUTE_BOUNDARY", field: "end" };

  if (e - s < SLOT_MS) return { ok: false, rule: "MIN_DURATION_30_MINUTES", field: "end" };
  if (e - s > MAX_MS) return { ok: false, rule: "MAX_DURATION_4_HOURS", field: "end" };

  if (utcDayKey(s) !== utcDayKey(e - 1)) {
    return { ok: false, rule: "SAME_UTC_DAY", field: "end" };
  }

  if (minutesOfUtcDay(s) < OPEN_MINUTES) {
    return { ok: false, rule: "OPERATING_HOURS_08_00_20_00_UTC", field: "start" };
  }
  const endMinutes = minutesOfUtcDay(e - 1) + 1;
  if (endMinutes > CLOSE_MINUTES) {
    return { ok: false, rule: "OPERATING_HOURS_08_00_20_00_UTC", field: "end" };
  }

  return { ok: true };
}

const FULL_REFUND_MS = 24 * 60 * 60 * 1000;

/** BR-004 refund: full cost at 24 h or more before start, else half rounded down. */
export function refundFor(cost: number, startMs: number, nowMs: number): number {
  return startMs - nowMs >= FULL_REFUND_MS ? cost : Math.floor(cost / 2);
}

/** Peak: slot start 09:00-16:30 UTC, Monday to Friday. */
function isPeakSlot(slotStartMs: number): boolean {
  const day = new Date(slotStartMs).getUTCDay();
  if (day === 0 || day === 6) return false;
  const minutes = minutesOfUtcDay(slotStartMs);
  return minutes >= PEAK_START_MINUTES && minutes <= PEAK_LAST_SLOT_MINUTES;
}

/**
 * Price a range that already passed validateSlotShape.
 * Sums rate x multiplier over all 30-minute slots, rounded up once on the sum.
 */
export function priceSlots(
  rate: number,
  start: DateInput,
  end: DateInput,
): { credits: number; breakdown: QuoteBreakdownLine[] } {
  const s = toMs(start);
  const e = toMs(end);
  const breakdown: QuoteBreakdownLine[] = [];
  let total = 0;

  for (let t = s; t < e; t += SLOT_MS) {
    const multiplier = isPeakSlot(t) ? PEAK_MULTIPLIER : OFF_PEAK_MULTIPLIER;
    breakdown.push({ slotStart: new Date(t).toISOString(), rate, multiplier });
    total += rate * multiplier;
  }

  return { credits: Math.ceil(total), breakdown };
}
