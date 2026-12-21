import { beforeEach, describe, expect, it, vi } from "vitest";

type Res = { data: unknown; error: { code?: string; message?: string } | null };
const db: {
  lab_groups: Res;
  credit_ledger: Res;
  calls: Array<[string, string, ...unknown[]]>;
} = {
  lab_groups: { data: null, error: null },
  credit_ledger: { data: [], error: null },
  calls: [],
};

vi.mock("@/utils/supabase/service", () => ({
  createServiceClient: () => ({
    from(table: "lab_groups" | "credit_ledger") {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) {
        b[m] = (...args: unknown[]) => {
          db.calls.push([table, m, ...args]);
          return b;
        };
      }
      b.maybeSingle = () => Promise.resolve(db[table]);
      b.then = (resolve: (v: unknown) => unknown) => resolve(db[table]);
      return b;
    },
  }),
}));

import {
  computeRunningBalance,
  computeTotals,
  CreditsGroupNotFoundError,
  getGroupCredits,
  type LedgerRow,
} from "@/utils/credits-service";
import { parseCreditsQuery } from "@/utils/credits-query";

// Fixed clock 2026-03-02T08:00:00Z; no Date.now().
const NOW = new Date("2026-03-02T08:00:00Z");

// G-BIO March: allocation 400, debits 36, 18, 6 (stored signed).
const ROWS: LedgerRow[] = [
  {
    entry_id: "L-US007-01",
    entry_type: "Allocation",
    amount: 400,
    booking_id: null,
    created_at: "2026-03-01T00:00:00Z",
  },
  {
    entry_id: "L-US007-02",
    entry_type: "Debit",
    amount: -36,
    booking_id: "BK-US007-01",
    created_at: "2026-03-01T09:00:00Z",
  },
  {
    entry_id: "L-US007-03",
    entry_type: "Debit",
    amount: -18,
    booking_id: "BK-US007-02",
    created_at: "2026-03-01T10:00:00Z",
  },
  {
    entry_id: "L-US007-04",
    entry_type: "Debit",
    amount: -6,
    booking_id: "BK-US007-03",
    created_at: "2026-03-01T11:00:00Z",
  },
];

beforeEach(() => {
  db.lab_groups = { data: { group_id: "G-BIO" }, error: null };
  db.credit_ledger = { data: ROWS, error: null };
  db.calls = [];
});

describe("credits totals", () => {
  it("[TC-035][AC-035] allocation 400 and debits 36, 18, 6 give allocated 400, used 60, balance 340", () => {
    expect(computeTotals(ROWS)).toEqual({ allocated: 400, used: 60, balance: 340 });
  });

  it("[TC-035][AC-035] getGroupCredits returns allocated 400, used 60, balance 340 for G-BIO 2026-03", async () => {
    const r = await getGroupCredits("G-BIO", "2026-03");
    expect(r.groupId).toBe("G-BIO");
    expect(r.period).toBe("2026-03");
    expect(r.allocated).toBe(400);
    expect(r.used).toBe(60);
    expect(r.balance).toBe(340);
    expect(db.calls).toContainEqual(["credit_ledger", "eq", "group_id", "G-BIO"]);
    expect(db.calls).toContainEqual(["credit_ledger", "eq", "period", "2026-03"]);
  });

  it("[TC-035][AC-035] string amounts are summed numerically", () => {
    const t = computeTotals([
      { entry_type: "Allocation", amount: "400" },
      { entry_type: "Debit", amount: "-60" },
    ]);
    expect(t).toEqual({ allocated: 400, used: 60, balance: 340 });
  });

  it("[TC-035][AC-035] refund raises balance and adjustment counts toward balance only", () => {
    const t = computeTotals([
      ...ROWS,
      { entry_type: "Refund", amount: 6 },
      { entry_type: "Adjustment", amount: 10 },
    ]);
    expect(t.allocated).toBe(400);
    expect(t.used).toBe(60);
    expect(t.balance).toBe(356);
  });

  it("[TC-035][AC-035] a group with no rows has zero totals", () => {
    expect(computeTotals([])).toEqual({ allocated: 0, used: 0, balance: 0 });
  });

  it("[TC-035][AC-035] unknown group throws CreditsGroupNotFoundError", async () => {
    db.lab_groups = { data: null, error: null };
    await expect(getGroupCredits("G-NOPE", "2026-03")).rejects.toBeInstanceOf(
      CreditsGroupNotFoundError,
    );
  });

  it("[TC-035][AC-035] a database error is thrown, not swallowed", async () => {
    db.credit_ledger = { data: null, error: { message: "boom" } };
    await expect(getGroupCredits("G-BIO", "2026-03")).rejects.toEqual({ message: "boom" });
  });
});

describe("credits ledger listing", () => {
  it("[TC-036][AC-036] entries are newest first with type, signed amount, booking and running balance", () => {
    const e = computeRunningBalance(ROWS);
    expect(e.map((x) => x.ledgerId)).toEqual([
      "L-US007-04",
      "L-US007-03",
      "L-US007-02",
      "L-US007-01",
    ]);
    expect(e.map((x) => x.type)).toEqual(["Debit", "Debit", "Debit", "Allocation"]);
    expect(e.map((x) => x.amount)).toEqual([-6, -18, -36, 400]);
    expect(e.map((x) => x.bookingId)).toEqual(["BK-US007-03", "BK-US007-02", "BK-US007-01", null]);
    expect(e.map((x) => x.balanceAfter)).toEqual([340, 346, 364, 400]);
    expect(e[0].createdAt).toBe("2026-03-01T11:00:00.000Z");
  });

  it("[TC-036][AC-036] the newest entry's balanceAfter equals the reported balance", async () => {
    const r = await getGroupCredits("G-BIO", "2026-03");
    expect(r.entries[0].balanceAfter).toBe(r.balance);
    expect(r.entries[0].balanceAfter).toBe(340);
  });

  it("[TC-036][AC-036] ordering does not depend on input order", () => {
    const e = computeRunningBalance([...ROWS].reverse());
    expect(e.map((x) => x.balanceAfter)).toEqual([340, 346, 364, 400]);
  });

  it("[TC-036][AC-036] balance equals allocation minus debits plus refunds after a refund", () => {
    const rows: LedgerRow[] = [
      ...ROWS,
      {
        entry_id: "L-US007-05",
        entry_type: "Refund",
        amount: 6,
        booking_id: "BK-US007-03",
        created_at: "2026-03-01T12:00:00Z",
      },
    ];
    const e = computeRunningBalance(rows);
    expect(e[0].type).toBe("Refund");
    expect(e[0].balanceAfter).toBe(346);
    expect(computeTotals(rows).balance).toBe(346);
  });

  it("[TC-036][AC-036] entries expose no user id or name", async () => {
    const r = await getGroupCredits("G-BIO", "2026-03");
    for (const entry of r.entries) {
      expect(Object.keys(entry).sort()).toEqual(
        ["amount", "balanceAfter", "bookingId", "createdAt", "ledgerId", "type"].sort(),
      );
    }
    expect(Object.keys(r).sort()).toEqual(
      ["allocated", "balance", "entries", "groupId", "period", "used"].sort(),
    );
  });

  it("[TC-036][AC-036] rows with equal timestamps keep a stable order by entry id", () => {
    const same = "2026-03-01T09:00:00Z";
    const e = computeRunningBalance([
      {
        entry_id: "L-US007-12",
        entry_type: "Debit",
        amount: -2,
        booking_id: null,
        created_at: same,
      },
      {
        entry_id: "L-US007-11",
        entry_type: "Allocation",
        amount: 10,
        booking_id: null,
        created_at: same,
      },
    ]);
    expect(e.map((x) => x.ledgerId)).toEqual(["L-US007-12", "L-US007-11"]);
    expect(e.map((x) => x.balanceAfter)).toEqual([8, 10]);
  });
});

describe("credits query", () => {
  it("[TC-035][AC-035] accepts an explicit period 2026-03", () => {
    expect(parseCreditsQuery("G-BIO", "2026-03", NOW)).toEqual({
      ok: true,
      data: { groupId: "G-BIO", period: "2026-03" },
    });
  });

  it("[TC-035][AC-035] omitted period defaults to the current UTC month of the injected clock", () => {
    expect(parseCreditsQuery("G-BIO", null, NOW)).toEqual({
      ok: true,
      data: { groupId: "G-BIO", period: "2026-03" },
    });
    expect(parseCreditsQuery("G-BIO", undefined, NOW)).toEqual({
      ok: true,
      data: { groupId: "G-BIO", period: "2026-03" },
    });
  });

  it("[TC-035][AC-035] the default uses UTC at a month boundary", () => {
    const r = parseCreditsQuery("G-BIO", null, new Date("2026-03-31T23:59:59Z"));
    expect(r).toEqual({ ok: true, data: { groupId: "G-BIO", period: "2026-03" } });
    const r2 = parseCreditsQuery("G-BIO", null, new Date("2026-04-01T00:00:00Z"));
    expect(r2).toEqual({ ok: true, data: { groupId: "G-BIO", period: "2026-04" } });
  });

  it.each(["2026-13", "2026-00", "2026-3", "202603", "March", "2026-03-01", ""])(
    "[TC-035][AC-035] rejects bad period %j with the format message",
    (bad) => {
      expect(parseCreditsQuery("G-BIO", bad, NOW)).toEqual({
        ok: false,
        message: "period must be YYYY-MM",
      });
    },
  );

  it("[TC-035][AC-035] rejects an empty group id", () => {
    expect(parseCreditsQuery("", "2026-03", NOW)).toEqual({
      ok: false,
      message: "groupId is required",
    });
  });
});
