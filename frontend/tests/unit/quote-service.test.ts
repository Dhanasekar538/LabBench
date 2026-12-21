import { beforeEach, describe, expect, it, vi } from "vitest";

type Res = { data: unknown; error: { code?: string; message?: string } | null };
const db: {
  equipment: Res;
  profiles: Res;
  credit_ledger: Res;
  calls: Array<[string, string, ...unknown[]]>;
} = {
  equipment: { data: null, error: null },
  profiles: { data: null, error: null },
  credit_ledger: { data: [], error: null },
  calls: [],
};

vi.mock("@/utils/supabase/service", () => ({
  createServiceClient: () => ({
    from(table: "equipment" | "profiles" | "credit_ledger") {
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

import { getQuote, isMissingTableError, QuoteNotFoundError } from "@/utils/quote-service";

// Own ids for this story. Fixed clock 2026-03-02T08:00:00Z; no Date.now().
const USER = "U-US004-01";
const GROUP = "G-BIO";
// E-102 (3 credits) Mon 18:00-19:00 UTC = 6 credits
const INPUT = {
  userId: USER,
  equipmentId: "E-102",
  start: "2026-03-09T18:00:00Z",
  end: "2026-03-09T19:00:00Z",
};

beforeEach(() => {
  db.equipment = { data: { credits_per_slot: 3 }, error: null };
  db.profiles = { data: { group_id: GROUP }, error: null };
  db.credit_ledger = { data: [], error: null };
  db.calls = [];
});

describe("quote service balance", () => {
  it("[TC-013][AC-013] sums credit_ledger.amount for the group and UTC YYYY-MM of start", async () => {
    db.credit_ledger = { data: [{ amount: 100 }, { amount: -10 }, { amount: "5" }], error: null };
    const r = await getQuote(INPUT);
    expect(r.credits).toBe(6);
    expect(r.balance).toBe(95);
    expect(r.balanceAfter).toBe(89);
    expect(db.calls).toContainEqual(["credit_ledger", "eq", "group_id", GROUP]);
    expect(db.calls).toContainEqual(["credit_ledger", "eq", "period", "2026-03"]);
    expect(db.calls).toContainEqual(["profiles", "eq", "user_id", USER]);
    expect(db.calls).toContainEqual(["credit_ledger", "select", "amount"]);
  });

  it("[TC-013][AC-013] period is the UTC month of start (late 31 Mar start stays March)", async () => {
    await getQuote({ ...INPUT, start: "2026-03-31T18:00:00Z", end: "2026-03-31T19:00:00Z" });
    expect(db.calls).toContainEqual(["credit_ledger", "eq", "period", "2026-03"]);
  });

  it("[TC-014][AC-014] balance equal to cost gives balanceAfter 0", async () => {
    db.equipment = { data: { credits_per_slot: 6 }, error: null };
    db.credit_ledger = { data: [{ amount: 36 }], error: null };
    const r = await getQuote({
      ...INPUT,
      start: "2026-03-04T10:00:00Z",
      end: "2026-03-04T12:00:00Z",
    });
    expect(r.credits).toBe(36);
    expect(r.balance).toBe(36);
    expect(r.balanceAfter).toBe(0);
  });

  it("[TC-013][AC-013] no group gives balance 0 and does not read credit_ledger", async () => {
    db.profiles = { data: { group_id: null }, error: null };
    const r = await getQuote(INPUT);
    expect(r.balance).toBe(0);
    expect(r.balanceAfter).toBe(-6);
    expect(db.calls.some(([t]) => t === "credit_ledger")).toBe(false);
  });

  it("[TC-013][AC-013] missing credit_ledger table (42P01) gives balance 0 and balanceAfter = -credits", async () => {
    db.credit_ledger = {
      data: null,
      error: { code: "42P01", message: 'relation "credit_ledger" does not exist' },
    };
    const r = await getQuote(INPUT);
    expect(r.balance).toBe(0);
    expect(r.credits).toBe(6);
    expect(r.balanceAfter).toBe(-6);
  });

  it("[TC-013][AC-013] missing credit_ledger table (PGRST205) gives balance 0 and balanceAfter = -credits", async () => {
    db.credit_ledger = {
      data: null,
      error: {
        code: "PGRST205",
        message: "Could not find the table 'public.credit_ledger' in the schema cache",
      },
    };
    const r = await getQuote(INPUT);
    expect(r.balance).toBe(0);
    expect(r.balanceAfter).toBe(-6);
  });

  it("[TC-013][AC-013] schema-cache message without a code also counts as missing table", () => {
    expect(
      isMissingTableError({
        message: "Could not find the table 'public.credit_ledger' in the schema cache",
      }),
    ).toBe(true);
  });

  it("[TC-013][AC-013] a permission error is NOT swallowed", async () => {
    db.credit_ledger = {
      data: null,
      error: { code: "42501", message: "permission denied for table credit_ledger" },
    };
    await expect(getQuote(INPUT)).rejects.toMatchObject({ code: "42501" });
  });

  it("[TC-013][AC-013] a connection error is NOT swallowed", async () => {
    db.credit_ledger = { data: null, error: { message: "fetch failed: connection refused" } };
    await expect(getQuote(INPUT)).rejects.toMatchObject({
      message: "fetch failed: connection refused",
    });
  });

  it("[TC-013][AC-013] an error on another table (equipment, profiles) is not turned into 0", async () => {
    db.profiles = {
      data: null,
      error: { code: "42P01", message: 'relation "profiles" does not exist' },
    };
    await expect(getQuote(INPUT)).rejects.toMatchObject({ code: "42P01" });
    db.profiles = { data: { group_id: GROUP }, error: null };
    db.equipment = { data: null, error: { code: "08006", message: "connection failure" } };
    await expect(getQuote(INPUT)).rejects.toMatchObject({ code: "08006" });
  });

  it("[TC-013][AC-013] unknown equipment throws QuoteNotFoundError", async () => {
    db.equipment = { data: null, error: null };
    await expect(getQuote({ ...INPUT, equipmentId: "E-999" })).rejects.toBeInstanceOf(
      QuoteNotFoundError,
    );
  });

  it("[TC-013][AC-013] selects only the needed columns", async () => {
    await getQuote(INPUT);
    expect(db.calls).toContainEqual(["equipment", "select", "credits_per_slot"]);
    expect(db.calls).toContainEqual(["profiles", "select", "group_id"]);
  });
});
