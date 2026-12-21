import { describe, expect, it } from "vitest";
import { checkBookingWindow, validateBookingSlot } from "@/utils/booking-rules";

// Fixed clock 2026-03-02T08:00:00Z (Monday). No Date.now().
const NOW = "2026-03-02T08:00:00Z";

describe("slot rules (AC-020)", () => {
  it("[TC-020][AC-020] start 10:15 is INVALID_SLOT naming the 30-minute boundary rule on start", () => {
    expect(validateBookingSlot("2026-03-04T10:15:00Z", "2026-03-04T11:00:00Z")).toEqual({
      ok: false,
      code: "INVALID_SLOT",
      rule: "THIRTY_MINUTE_BOUNDARY",
      field: "start",
    });
  });

  it("[TC-020][AC-020] a 20 minute booking is INVALID_SLOT", () => {
    expect(validateBookingSlot("2026-03-04T10:00:00Z", "2026-03-04T10:20:00Z")).toEqual({
      ok: false,
      code: "INVALID_SLOT",
      rule: "THIRTY_MINUTE_BOUNDARY",
      field: "end",
    });
  });

  it("[TC-020][AC-020] zero length is INVALID_SLOT with MIN_DURATION_30_MINUTES", () => {
    expect(validateBookingSlot("2026-03-04T10:00:00Z", "2026-03-04T10:00:00Z")).toEqual({
      ok: false,
      code: "INVALID_SLOT",
      rule: "MIN_DURATION_30_MINUTES",
      field: "end",
    });
  });

  it("[TC-020][AC-020] 4h30 is INVALID_SLOT with MAX_DURATION_4_HOURS", () => {
    expect(validateBookingSlot("2026-03-04T10:00:00Z", "2026-03-04T14:30:00Z")).toEqual({
      ok: false,
      code: "INVALID_SLOT",
      rule: "MAX_DURATION_4_HOURS",
      field: "end",
    });
  });

  it("[TC-020][AC-020] exactly 30 minutes is valid", () => {
    expect(validateBookingSlot("2026-03-04T10:00:00Z", "2026-03-04T10:30:00Z")).toEqual({
      ok: true,
    });
  });

  it("[TC-020][AC-020] exactly 4 hours is valid", () => {
    expect(validateBookingSlot("2026-03-04T10:00:00Z", "2026-03-04T14:00:00Z")).toEqual({
      ok: true,
    });
  });

  it("[TC-020][AC-020] 10:30 start (half hour) is valid", () => {
    expect(validateBookingSlot("2026-03-04T10:30:00Z", "2026-03-04T11:30:00Z")).toEqual({
      ok: true,
    });
  });

  it("[TC-020][AC-020] start 07:30 is outside operating hours", () => {
    expect(validateBookingSlot("2026-03-04T07:30:00Z", "2026-03-04T08:30:00Z")).toEqual({
      ok: false,
      code: "INVALID_SLOT",
      rule: "OPERATING_HOURS_08_00_20_00_UTC",
      field: "start",
    });
  });

  it("[TC-020][AC-020] last slot 19:30-20:00 is valid, 19:30-20:30 is not", () => {
    expect(validateBookingSlot("2026-03-04T19:30:00Z", "2026-03-04T20:00:00Z")).toEqual({
      ok: true,
    });
    expect(validateBookingSlot("2026-03-04T19:30:00Z", "2026-03-04T20:30:00Z")).toMatchObject({
      ok: false,
      code: "INVALID_SLOT",
    });
  });

  it("[TC-020][AC-020] an unparseable date is INVALID_SLOT VALID_DATETIME", () => {
    expect(validateBookingSlot("nope", "2026-03-04T10:30:00Z")).toEqual({
      ok: false,
      code: "INVALID_SLOT",
      rule: "VALID_DATETIME",
      field: "start",
    });
  });
});

describe("booking window (AC-022) with clock 2026-03-02T08:00:00Z", () => {
  it("[TC-022][AC-022] 08:30 (30 min ahead) is OUTSIDE_BOOKING_WINDOW MIN_LEAD_1_HOUR", () => {
    expect(checkBookingWindow("2026-03-02T08:30:00Z", NOW)).toEqual({
      ok: false,
      code: "OUTSIDE_BOOKING_WINDOW",
      rule: "MIN_LEAD_1_HOUR",
      field: "start",
    });
  });

  it("[TC-022][AC-022] 08:00 (now) is rejected", () => {
    expect(checkBookingWindow("2026-03-02T08:00:00Z", NOW)).toMatchObject({
      ok: false,
      code: "OUTSIDE_BOOKING_WINDOW",
    });
  });

  it("[TC-022][AC-022] exactly 09:00 (1 h ahead) is accepted", () => {
    expect(checkBookingWindow("2026-03-02T09:00:00Z", NOW)).toEqual({ ok: true });
  });

  it("[TC-022][AC-022] 2026-03-17 is OUTSIDE_BOOKING_WINDOW MAX_ADVANCE_14_DAYS", () => {
    expect(checkBookingWindow("2026-03-17T10:00:00Z", NOW)).toEqual({
      ok: false,
      code: "OUTSIDE_BOOKING_WINDOW",
      rule: "MAX_ADVANCE_14_DAYS",
      field: "start",
    });
  });

  it("[TC-022][AC-022] exactly 14 days ahead (2026-03-16T08:00Z) is accepted", () => {
    expect(checkBookingWindow("2026-03-16T08:00:00Z", NOW)).toEqual({ ok: true });
  });

  it("[TC-022][AC-022] 14 days plus 30 minutes is rejected", () => {
    expect(checkBookingWindow("2026-03-16T08:30:00Z", NOW)).toMatchObject({
      ok: false,
      rule: "MAX_ADVANCE_14_DAYS",
    });
  });

  it("[TC-022][AC-022] Date inputs behave like strings", () => {
    expect(checkBookingWindow(new Date("2026-03-02T09:00:00Z"), new Date(NOW))).toEqual({
      ok: true,
    });
  });
});
