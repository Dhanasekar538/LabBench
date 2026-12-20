import { describe, expect, it } from "vitest";
import { availabilityQuerySchema, isInsideBookingWindow } from "@/utils/availability-query";

const NOW = new Date("2026-03-02T08:00:00Z");

describe("availability query validation", () => {
  it("[TC-012][AC-012] 2026-03-16 (14 days ahead) is inside the booking window", () => {
    expect(isInsideBookingWindow("2026-03-16", NOW)).toBe(true);
  });

  it("[TC-012][AC-012] 2026-03-17 (15 days ahead) is outside the booking window", () => {
    expect(isInsideBookingWindow("2026-03-17", NOW)).toBe(false);
  });

  it("[TC-012][AC-012] today and a past date are inside the window", () => {
    expect(isInsideBookingWindow("2026-03-02", NOW)).toBe(true);
    expect(isInsideBookingWindow("2026-02-27", NOW)).toBe(true);
  });

  it("[TC-012][AC-012] the window is judged by the UTC date, late in the day too", () => {
    expect(isInsideBookingWindow("2026-03-16", new Date("2026-03-02T23:59:59Z"))).toBe(true);
    expect(isInsideBookingWindow("2026-03-17", new Date("2026-03-02T23:59:59Z"))).toBe(false);
  });

  it("[TC-012][AC-012] a malformed date is not inside the window", () => {
    expect(isInsideBookingWindow("2026-02-30", NOW)).toBe(false);
  });

  it("[TC-012][AC-012] the schema accepts a real YYYY-MM-DD date", () => {
    expect(availabilityQuerySchema.safeParse({ date: "2026-03-03" }).success).toBe(true);
  });

  it("[TC-012][AC-012] the schema rejects missing, malformed and impossible dates", () => {
    expect(availabilityQuerySchema.safeParse({}).success).toBe(false);
    expect(availabilityQuerySchema.safeParse({ date: "03/03/2026" }).success).toBe(false);
    expect(availabilityQuerySchema.safeParse({ date: "2026-3-3" }).success).toBe(false);
    expect(availabilityQuerySchema.safeParse({ date: "2026-02-30" }).success).toBe(false);
    expect(availabilityQuerySchema.safeParse({ date: "2026-13-01" }).success).toBe(false);
  });
});
