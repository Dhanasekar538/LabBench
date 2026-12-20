import { z } from "zod";

const DAY_MS = 24 * 60 * 60 * 1000;
export const BOOKING_WINDOW_DAYS = 14;

/** Parses YYYY-MM-DD to UTC midnight; null when not a real calendar date. */
function parseUtcDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10) === value ? parsed : null;
}

export const availabilityQuerySchema = z.object({
  date: z.string({ error: "date is required" }).refine((value) => parseUtcDate(value) !== null, {
    message: "date must be a real date in YYYY-MM-DD format",
  }),
});

export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;

/** Today (UTC) through today + 14 days is allowed; past dates are allowed. */
export function isInsideBookingWindow(date: string, now: Date): boolean {
  const day = parseUtcDate(date);
  if (!day) return false;
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return day.getTime() <= todayUtc + BOOKING_WINDOW_DAYS * DAY_MS;
}
