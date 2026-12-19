import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = [string, ...unknown[]];

const state: {
  calls: Call[];
  result: { data: unknown; error: { message: string } | null };
  table?: string;
} = {
  calls: [],
  result: { data: [], error: null },
};

vi.mock("@/utils/supabase/server", () => {
  const builder: Record<string, unknown> = {};
  for (const m of ["select", "eq", "ilike"]) {
    builder[m] = (...args: unknown[]) => {
      state.calls.push([m, ...args]);
      return builder;
    };
  }
  builder.order = (...args: unknown[]) => {
    state.calls.push(["order", ...args]);
    return Promise.resolve(state.result);
  };
  return {
    createServerClient: async () => ({
      from: (t: string) => {
        state.table = t;
        return builder;
      },
    }),
  };
});

import { listEquipment } from "@/utils/equipment-service";

const row = (id: string, name: string, category: string, status = "Available") => ({
  equipment_id: id,
  name,
  category,
  location: "Room 1",
  credits_per_slot: 4,
  requires_cert: false,
  status,
  version: 1,
});

const callsOf = (name: string) => state.calls.filter((c) => c[0] === name);

beforeEach(() => {
  state.calls = [];
  state.result = { data: [], error: null };
  state.table = undefined;
});

describe("listEquipment", () => {
  it("[TC-005][AC-005] reads the equipment table, orders by equipment_id ascending, no filters", async () => {
    state.result = { data: [row("E-101", "Confocal", "Imaging")], error: null };
    const out = await listEquipment({});
    expect(state.table).toBe("equipment");
    expect(callsOf("eq")).toHaveLength(0);
    expect(callsOf("ilike")).toHaveLength(0);
    expect(callsOf("order")[0]).toEqual(["order", "equipment_id", { ascending: true }]);
    expect(out).toHaveLength(1);
  });

  it("[TC-005][AC-005] selects only the contract columns", async () => {
    await listEquipment({});
    const cols = String(callsOf("select")[0][1])
      .split(",")
      .map((s) => s.trim());
    expect(cols.sort()).toEqual(
      [
        "category",
        "credits_per_slot",
        "equipment_id",
        "location",
        "name",
        "requires_cert",
        "status",
        "version",
      ].sort(),
    );
  });

  it("[TC-005][AC-005] maps rows to camelCase fields with exact values", async () => {
    state.result = {
      data: [
        { ...row("E-201", "HPLC", "Chromatography"), requires_cert: true, credits_per_slot: 6 },
      ],
      error: null,
    };
    const out = await listEquipment({});
    expect(out).toEqual([
      {
        equipmentId: "E-201",
        name: "HPLC",
        category: "Chromatography",
        location: "Room 1",
        creditsPerSlot: 6,
        requiresCert: true,
        status: "Available",
        version: 1,
      },
    ]);
  });

  it("[TC-005][AC-005] returns an empty array when data is null", async () => {
    state.result = { data: null, error: null };
    expect(await listEquipment({})).toEqual([]);
  });

  it("[TC-005][AC-005] throws when the database returns an error", async () => {
    state.result = { data: null, error: { message: "boom" } };
    await expect(listEquipment({})).rejects.toThrow("boom");
  });

  it("[TC-006][AC-006] category filter is an exact eq on category", async () => {
    await listEquipment({ category: "Imaging" });
    expect(callsOf("eq")).toEqual([["eq", "category", "Imaging"]]);
    expect(callsOf("ilike")).toHaveLength(0);
  });

  it("[TC-007][AC-007] status filter is an exact eq on status", async () => {
    await listEquipment({ status: "Out of Service" });
    expect(callsOf("eq")).toEqual([["eq", "status", "Out of Service"]]);
  });

  it("[TC-007][AC-007] q uses a case-insensitive ilike on name wrapped in %", async () => {
    await listEquipment({ q: "laser" });
    expect(callsOf("ilike")).toEqual([["ilike", "name", "%laser%"]]);
    expect(callsOf("eq")).toHaveLength(0);
  });

  it("[TC-007][AC-007] q passes mixed-case text to ilike unchanged (matching is the DB's)", async () => {
    await listEquipment({ q: "LaSeR" });
    expect(callsOf("ilike")).toEqual([["ilike", "name", "%LaSeR%"]]);
  });

  it("[TC-007][AC-007] escapes % in q so it matches literally", async () => {
    await listEquipment({ q: "50%" });
    expect(callsOf("ilike")[0][2]).toBe("%50\\%%");
  });

  it("[TC-007][AC-007] escapes _ in q so it matches literally", async () => {
    await listEquipment({ q: "a_b" });
    expect(callsOf("ilike")[0][2]).toBe("%a\\_b%");
  });

  it("[TC-007][AC-007] escapes backslash in q", async () => {
    await listEquipment({ q: "a\\b" });
    expect(callsOf("ilike")[0][2]).toBe("%a\\\\b%");
  });

  it("[TC-008][AC-008] category and q are combined (AND) and an empty result is []", async () => {
    state.result = { data: [], error: null };
    const out = await listEquipment({ category: "Imaging", q: "laser" });
    expect(callsOf("eq")).toEqual([["eq", "category", "Imaging"]]);
    expect(callsOf("ilike")).toEqual([["ilike", "name", "%laser%"]]);
    expect(out).toEqual([]);
  });

  it("[TC-008][AC-008] category, status and q all apply together", async () => {
    await listEquipment({ category: "Imaging", status: "Available", q: "x" });
    expect(callsOf("eq")).toEqual([
      ["eq", "category", "Imaging"],
      ["eq", "status", "Available"],
    ]);
    expect(callsOf("ilike")).toHaveLength(1);
  });
});
