import { describe, expect, it } from "vitest";
import { priceSlots, refundFor, validateSlotShape } from "@/utils/quote-pricing";

const NOW_MS = Date.parse("2026-03-02T08:00:00Z");
const HOUR_MS = 60 * 60 * 1000;

describe("refund rule", () => {
  it("[TC-030][AC-030] exactly 24 h before start with cost 9 refunds the full 9", () => {
    expect(refundFor(9, NOW_MS + 24 * HOUR_MS, NOW_MS)).toBe(9);
  });

  it("[TC-030][AC-030] 23 h 59 min before start with cost 9 refunds 4 (half rounded down)", () => {
    expect(refundFor(9, NOW_MS + 24 * HOUR_MS - 60 * 1000, NOW_MS)).toBe(4);
  });

  it("[TC-030][AC-030] 26 h before start with cost 36 refunds the full 36", () => {
    expect(refundFor(36, NOW_MS + 26 * HOUR_MS, NOW_MS)).toBe(36);
  });

  it("[TC-030][AC-030] 10 h before start with cost 6 refunds 3", () => {
    expect(refundFor(6, NOW_MS + 10 * HOUR_MS, NOW_MS)).toBe(3);
  });

  it("[TC-030][AC-030] cost 1 under 24 h refunds 0 (no ledger row is written for 0)", () => {
    expect(refundFor(1, NOW_MS + 10 * HOUR_MS, NOW_MS)).toBe(0);
  });
});

const q = (rate: number, start: string, end: string) => priceSlots(rate, start, end);

describe("quote pricing", () => {
  it("[TC-013][AC-013] E-102 (3) Mon 2026-03-09 18:00-19:00 = 6 credits, two slots at 1.0", () => {
    const r = q(3, "2026-03-09T18:00:00Z", "2026-03-09T19:00:00Z");
    expect(r.credits).toBe(6);
    expect(r.breakdown).toEqual([
      { slotStart: "2026-03-09T18:00:00.000Z", rate: 3, multiplier: 1.0 },
      { slotStart: "2026-03-09T18:30:00.000Z", rate: 3, multiplier: 1.0 },
    ]);
  });

  it("[TC-014][AC-014] E-101 (6) Wed 2026-03-04 10:00-12:00 = 36 credits, four slots at 1.5", () => {
    const r = q(6, "2026-03-04T10:00:00Z", "2026-03-04T12:00:00Z");
    expect(r.credits).toBe(36);
    expect(r.breakdown).toHaveLength(4);
    expect(r.breakdown.map((l) => l.multiplier)).toEqual([1.5, 1.5, 1.5, 1.5]);
    expect(r.breakdown.map((l) => l.slotStart)).toEqual([
      "2026-03-04T10:00:00.000Z",
      "2026-03-04T10:30:00.000Z",
      "2026-03-04T11:00:00.000Z",
      "2026-03-04T11:30:00.000Z",
    ]);
  });

  it("[TC-015][AC-015] E-201 (4) Thu 2026-03-05 08:00-10:00 = 20 (4+4+6+6): 08:30 off-peak, 09:00 first peak", () => {
    const r = q(4, "2026-03-05T08:00:00Z", "2026-03-05T10:00:00Z");
    expect(r.credits).toBe(20);
    expect(r.breakdown.map((l) => l.multiplier)).toEqual([1.0, 1.0, 1.5, 1.5]);
  });

  it("[TC-015][AC-015] E-102 (3) Mon 2026-03-09 16:00-17:30 = 12 (4.5+4.5+3): 16:30 last peak, 17:00 off-peak", () => {
    const r = q(3, "2026-03-09T16:00:00Z", "2026-03-09T17:30:00Z");
    expect(r.credits).toBe(12);
    expect(r.breakdown.map((l) => l.multiplier)).toEqual([1.5, 1.5, 1.0]);
  });

  it("[TC-016][AC-016] E-101 (6) Sat 2026-03-07 10:00-11:00 = 12, no weekend peak", () => {
    const r = q(6, "2026-03-07T10:00:00Z", "2026-03-07T11:00:00Z");
    expect(r.credits).toBe(12);
    expect(r.breakdown.map((l) => l.multiplier)).toEqual([1.0, 1.0]);
  });

  it("[TC-016][AC-016] Sunday has no peak multiplier", () => {
    const r = q(6, "2026-03-08T10:00:00Z", "2026-03-08T10:30:00Z");
    expect(r.credits).toBe(6);
    expect(r.breakdown[0].multiplier).toBe(1.0);
  });

  it("[TC-016][AC-016] E-102 (3) Mon 2026-03-09 09:00-09:30 = 4.5 rounded up to 5", () => {
    const r = q(3, "2026-03-09T09:00:00Z", "2026-03-09T09:30:00Z");
    expect(r.credits).toBe(5);
    expect(r.breakdown).toEqual([
      { slotStart: "2026-03-09T09:00:00.000Z", rate: 3, multiplier: 1.5 },
    ]);
  });

  it("[TC-016][AC-016] rounding is applied once on the sum, not per slot", () => {
    // 2 x 4.5 = 9 (per-slot rounding would give 10)
    expect(q(3, "2026-03-09T09:00:00Z", "2026-03-09T10:00:00Z").credits).toBe(9);
  });

  it("[TC-015][AC-015] rate 2 Mon 2026-03-09 08:00-12:00 has 8 slots: 2 off-peak (08:00, 08:30) and 6 peak (09:00-11:30) = 2+2+6*3 = 22 credits", () => {
    const r = q(2, "2026-03-09T08:00:00Z", "2026-03-09T12:00:00Z");
    expect(r.breakdown).toHaveLength(8);
    expect(r.breakdown.map((l) => l.multiplier)).toEqual([1, 1, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5]);
    expect(r.credits).toBe(2 + 2 + 3 * 6);
  });
});

describe("quote slot shape (BR-001)", () => {
  it("[TC-013][AC-013] accepts 30 minutes minimum", () => {
    expect(validateSlotShape("2026-03-09T18:00:00Z", "2026-03-09T18:30:00Z")).toEqual({ ok: true });
  });

  it("[TC-013][AC-013] accepts exactly 4 hours maximum", () => {
    expect(validateSlotShape("2026-03-09T10:00:00Z", "2026-03-09T14:00:00Z")).toEqual({ ok: true });
  });

  it("[TC-013][AC-013] accepts the 08:00 open and the 20:00 close boundaries", () => {
    expect(validateSlotShape("2026-03-09T08:00:00Z", "2026-03-09T08:30:00Z")).toEqual({ ok: true });
    expect(validateSlotShape("2026-03-09T19:30:00Z", "2026-03-09T20:00:00Z")).toEqual({ ok: true });
  });

  it("[TC-013][AC-013] rejects 4 h 30 min", () => {
    expect(validateSlotShape("2026-03-09T10:00:00Z", "2026-03-09T14:30:00Z")).toEqual({
      ok: false,
      rule: "MAX_DURATION_4_HOURS",
      field: "end",
    });
  });

  it("[TC-013][AC-013] rejects a start off the 30-minute boundary", () => {
    expect(validateSlotShape("2026-03-09T10:15:00Z", "2026-03-09T11:00:00Z")).toEqual({
      ok: false,
      rule: "THIRTY_MINUTE_BOUNDARY",
      field: "start",
    });
  });

  it("[TC-013][AC-013] rejects an end off the 30-minute boundary", () => {
    expect(validateSlotShape("2026-03-09T10:00:00Z", "2026-03-09T10:45:00Z")).toEqual({
      ok: false,
      rule: "THIRTY_MINUTE_BOUNDARY",
      field: "end",
    });
  });

  it("[TC-013][AC-013] rejects under 30 minutes (zero length)", () => {
    expect(validateSlotShape("2026-03-09T10:00:00Z", "2026-03-09T10:00:00Z")).toEqual({
      ok: false,
      rule: "MIN_DURATION_30_MINUTES",
      field: "end",
    });
  });

  it("[TC-013][AC-013] rejects a cross-midnight range under 4 hours (23:00 to 00:30 next day)", () => {
    expect(validateSlotShape("2026-03-09T23:00:00Z", "2026-03-10T00:30:00Z")).toEqual({
      ok: false,
      rule: "SAME_UTC_DAY",
      field: "end",
    });
  });

  it("[TC-013][AC-013] rejects a start before 08:00 UTC", () => {
    expect(validateSlotShape("2026-03-09T07:30:00Z", "2026-03-09T08:30:00Z")).toEqual({
      ok: false,
      rule: "OPERATING_HOURS_08_00_20_00_UTC",
      field: "start",
    });
  });

  it("[TC-013][AC-013] rejects an end after 20:00 UTC", () => {
    expect(validateSlotShape("2026-03-09T19:30:00Z", "2026-03-09T20:30:00Z")).toEqual({
      ok: false,
      rule: "OPERATING_HOURS_08_00_20_00_UTC",
      field: "end",
    });
  });

  it("[TC-013][AC-013] rejects an unparseable datetime", () => {
    expect(validateSlotShape("nope", "2026-03-09T10:00:00Z")).toEqual({
      ok: false,
      rule: "VALID_DATETIME",
      field: "start",
    });
  });
});
