import { beforeEach, describe, expect, it, vi } from "vitest";

const db: {
  equipment: { data: unknown; error: { message: string } | null };
  bookings: { data: unknown[]; error: { message: string } | null };
  profiles: { data: unknown[]; error: { message: string } | null };
  calls: Array<[string, string, ...unknown[]]>;
} = {
  equipment: { data: null, error: null },
  bookings: { data: [], error: null },
  profiles: { data: [], error: null },
  calls: [],
};

vi.mock("@/utils/supabase/service", () => ({
  createServiceClient: () => ({
    from(table: "equipment" | "bookings" | "profiles") {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "lt", "gt", "in"]) {
        b[m] = (...args: unknown[]) => {
          db.calls.push([table, m, ...args]);
          return b;
        };
      }
      b.maybeSingle = () => Promise.resolve(db.equipment);
      b.then = (resolve: (v: unknown) => unknown) => resolve(db[table]);
      return b;
    },
  }),
}));

import { buildSlots, getAvailability, OUT_OF_SERVICE_REASON } from "@/utils/availability-service";

const NOW = new Date("2026-03-02T08:00:00Z");
const DAY = "2026-03-03";

// Own ids for this story; BK-1001/BK-1002 shaped data (10:00-12:00, 14:00-15:00).
const BK_1 = {
  userId: "U-US003-01",
  groupId: "G-BIO",
  startAt: "2026-03-03T10:00:00Z",
  endAt: "2026-03-03T12:00:00Z",
};
const BK_2 = {
  userId: "U-US003-02",
  groupId: "G-CHEM",
  startAt: "2026-03-03T14:00:00Z",
  endAt: "2026-03-03T15:00:00Z",
};
const researcher = { userId: "U-US003-02", role: "Researcher" };

describe("buildSlots", () => {
  it("[TC-009][AC-009] returns 24 half-hour slots from 08:00 to 20:00 UTC", () => {
    const slots = buildSlots(DAY, NOW, "Available", [], researcher);
    expect(slots).toHaveLength(24);
    expect(slots[0]).toEqual({
      start: "2026-03-03T08:00:00Z",
      end: "2026-03-03T08:30:00Z",
      state: "free",
    });
    expect(slots[23]).toEqual({
      start: "2026-03-03T19:30:00Z",
      end: "2026-03-03T20:00:00Z",
      state: "free",
    });
  });

  it("[TC-009][AC-009] two bookings (2 h and 1 h) give 6 booked and 18 free slots", () => {
    const slots = buildSlots(DAY, NOW, "Available", [BK_1, BK_2], researcher);
    const booked = slots.filter((s) => s.state === "booked").map((s) => s.start);
    expect(booked).toEqual([
      "2026-03-03T10:00:00Z",
      "2026-03-03T10:30:00Z",
      "2026-03-03T11:00:00Z",
      "2026-03-03T11:30:00Z",
      "2026-03-03T14:00:00Z",
      "2026-03-03T14:30:00Z",
    ]);
    expect(slots.filter((s) => s.state === "free")).toHaveLength(18);
  });

  it("[TC-009][AC-009] a booking ending exactly at a slot start does not book that slot", () => {
    const slots = buildSlots(DAY, NOW, "Available", [BK_1], researcher);
    expect(slots.find((s) => s.start === "2026-03-03T09:30:00Z")?.state).toBe("free");
    expect(slots.find((s) => s.start === "2026-03-03T12:00:00Z")?.state).toBe("free");
    expect(slots.find((s) => s.start === "2026-03-03T11:30:00Z")?.state).toBe("booked");
  });

  it("[TC-009][AC-009] a booking that partly overlaps a slot books it", () => {
    const part = { ...BK_1, startAt: "2026-03-03T10:15:00Z", endAt: "2026-03-03T10:45:00Z" };
    const slots = buildSlots(DAY, NOW, "Available", [part], researcher);
    expect(slots.filter((s) => s.state === "booked").map((s) => s.start)).toEqual([
      "2026-03-03T10:00:00Z",
      "2026-03-03T10:30:00Z",
    ]);
  });

  it("[TC-009][AC-009] a day with no bookings has 24 free slots and no bookedBy", () => {
    const slots = buildSlots(DAY, NOW, "Available", [], researcher);
    expect(slots.every((s) => s.state === "free" && s.bookedBy === undefined)).toBe(true);
  });

  it("[TC-010][AC-010] other groups show the group code only, own booking shows You", () => {
    const slots = buildSlots(DAY, NOW, "Available", [BK_1, BK_2], researcher);
    expect(slots.find((s) => s.start === "2026-03-03T10:00:00Z")?.bookedBy).toBe("G-BIO");
    expect(slots.find((s) => s.start === "2026-03-03T14:00:00Z")?.bookedBy).toBe("You");
  });

  it("[TC-010][AC-010] a researcher result contains no user id and no name", () => {
    const names = { "U-US003-01": "Rina Shah", "U-US003-02": "Sam Roe" };
    const json = JSON.stringify(buildSlots(DAY, NOW, "Available", [BK_1, BK_2], researcher, names));
    expect(json).not.toContain("U-US003-01");
    expect(json).not.toContain("U-US003-02");
    expect(json).not.toContain("Rina Shah");
    expect(json).not.toContain("Sam Roe");
  });

  it("[TC-010][AC-010] Lab Manager and Auditor see the name with the group code, still no user id", () => {
    const names = { "U-US003-01": "Rina Shah" };
    for (const role of ["Lab Manager", "Auditor"]) {
      const slots = buildSlots(
        DAY,
        NOW,
        "Available",
        [BK_1],
        { userId: "U-US003-09", role },
        names,
      );
      const slot = slots.find((s) => s.start === "2026-03-03T10:00:00Z");
      expect(slot?.bookedBy).toBe("Rina Shah (G-BIO)");
      expect(JSON.stringify(slots)).not.toContain("U-US003-01");
    }
  });

  it("[TC-010][AC-010] Lab Technician does not see names", () => {
    const slots = buildSlots(
      DAY,
      NOW,
      "Available",
      [BK_1],
      { userId: "U-US003-09", role: "Lab Technician" },
      { "U-US003-01": "Rina Shah" },
    );
    expect(slots.find((s) => s.start === "2026-03-03T10:00:00Z")?.bookedBy).toBe("G-BIO");
  });

  it("[TC-010][AC-010] a manager viewing their own booking sees You", () => {
    const slots = buildSlots(
      DAY,
      NOW,
      "Available",
      [BK_1],
      { userId: "U-US003-01", role: "Lab Manager" },
      { "U-US003-01": "Rina Shah" },
    );
    expect(slots.find((s) => s.start === "2026-03-03T10:00:00Z")?.bookedBy).toBe("You");
  });

  it("[TC-011][AC-011] Out of Service makes every non-past slot unavailable with the reason", () => {
    const slots = buildSlots(DAY, NOW, "Out of Service", [BK_1], researcher);
    expect(slots).toHaveLength(24);
    for (const s of slots) {
      expect(s.state).toBe("unavailable");
      expect(s.reason).toBe("EQUIPMENT_OUT_OF_SERVICE");
      expect(s.bookedBy).toBeUndefined();
    }
    expect(OUT_OF_SERVICE_REASON).toBe("EQUIPMENT_OUT_OF_SERVICE");
  });

  it("[TC-011][AC-011] past wins over Out of Service", () => {
    const slots = buildSlots("2026-02-27", NOW, "Out of Service", [], researcher);
    expect(slots.every((s) => s.state === "past" && s.reason === undefined)).toBe(true);
  });

  it("[TC-012][AC-012] a past date gives 24 past slots even with a booking", () => {
    const old = { ...BK_1, startAt: "2026-02-27T10:00:00Z", endAt: "2026-02-27T12:00:00Z" };
    const slots = buildSlots("2026-02-27", NOW, "Available", [old], researcher);
    expect(slots).toHaveLength(24);
    expect(slots.every((s) => s.state === "past")).toBe(true);
  });

  it("[TC-012][AC-012] a slot starting exactly at now is not past; the one before is", () => {
    const slots = buildSlots("2026-03-02", NOW, "Available", [], researcher);
    expect(slots[0]).toEqual({
      start: "2026-03-02T08:00:00Z",
      end: "2026-03-02T08:30:00Z",
      state: "free",
    });
    const later = buildSlots(
      "2026-03-02",
      new Date("2026-03-02T08:30:00Z"),
      "Available",
      [],
      researcher,
    );
    expect(later[0].state).toBe("past");
    expect(later[1].state).toBe("free");
  });

  it("[TC-012][AC-012] on the current day, earlier slots are past and a booking in the past is not shown", () => {
    const now = new Date("2026-03-02T10:15:00Z");
    const bk = { ...BK_1, startAt: "2026-03-02T09:00:00Z", endAt: "2026-03-02T09:30:00Z" };
    const slots = buildSlots("2026-03-02", now, "Available", [bk], researcher);
    expect(slots.slice(0, 5).every((s) => s.state === "past")).toBe(true);
    expect(slots[5].state).toBe("free");
  });
});

describe("getAvailability", () => {
  beforeEach(() => {
    db.calls = [];
    db.equipment = { data: { equipment_id: "E-101", status: "Available" }, error: null };
    db.bookings = { data: [], error: null };
    db.profiles = { data: [], error: null };
  });

  it("[TC-009][AC-009] returns null for unknown equipment", async () => {
    db.equipment = { data: null, error: null };
    expect(await getAvailability("E-NOPE", DAY, researcher, NOW)).toBeNull();
  });

  it("[TC-009][AC-009] queries only Confirmed bookings and only needed columns", async () => {
    db.bookings = {
      data: [
        { user_id: "U-US003-01", group_id: "G-BIO", start_at: BK_1.startAt, end_at: BK_1.endAt },
        { user_id: "U-US003-02", group_id: "G-CHEM", start_at: BK_2.startAt, end_at: BK_2.endAt },
      ],
      error: null,
    };
    const result = await getAvailability("E-101", DAY, researcher, NOW);
    expect(db.calls).toContainEqual(["bookings", "eq", "status", "Confirmed"]);
    expect(db.calls).toContainEqual(["bookings", "select", "user_id, group_id, start_at, end_at"]);
    expect(result?.equipmentId).toBe("E-101");
    expect(result?.date).toBe(DAY);
    expect(result?.reason).toBeUndefined();
    expect(result?.slots.filter((s) => s.state === "booked")).toHaveLength(6);
    expect(result?.slots.filter((s) => s.state === "free")).toHaveLength(18);
  });

  it("[TC-010][AC-010] a researcher causes no profile lookup and the result has no ids or names", async () => {
    db.bookings = {
      data: [
        { user_id: "U-US003-01", group_id: "G-BIO", start_at: BK_1.startAt, end_at: BK_1.endAt },
      ],
      error: null,
    };
    const result = await getAvailability("E-101", DAY, researcher, NOW);
    expect(db.calls.some((c) => c[0] === "profiles")).toBe(false);
    expect(JSON.stringify(result)).not.toContain("U-US003-01");
  });

  it("[TC-010][AC-010] a Lab Manager gets display names from profiles", async () => {
    db.bookings = {
      data: [
        { user_id: "U-US003-01", group_id: "G-BIO", start_at: BK_1.startAt, end_at: BK_1.endAt },
      ],
      error: null,
    };
    db.profiles = { data: [{ user_id: "U-US003-01", display_name: "Rina Shah" }], error: null };
    const result = await getAvailability(
      "E-101",
      DAY,
      { userId: "U-US003-09", role: "Lab Manager" },
      NOW,
    );
    expect(db.calls).toContainEqual(["profiles", "select", "user_id, display_name"]);
    expect(result?.slots.find((s) => s.start === "2026-03-03T10:00:00Z")?.bookedBy).toBe(
      "Rina Shah (G-BIO)",
    );
    expect(JSON.stringify(result)).not.toContain("U-US003-01");
  });

  it("[TC-011][AC-011] Out of Service equipment returns the top-level reason and unavailable slots", async () => {
    db.equipment = { data: { equipment_id: "E-302", status: "Out of Service" }, error: null };
    const result = await getAvailability("E-302", DAY, researcher, NOW);
    expect(result?.reason).toBe("EQUIPMENT_OUT_OF_SERVICE");
    expect(result?.slots.every((s) => s.state === "unavailable")).toBe(true);
  });

  it("[TC-012][AC-012] a fully past day for Out of Service equipment has no reason", async () => {
    db.equipment = { data: { equipment_id: "E-302", status: "Out of Service" }, error: null };
    const result = await getAvailability("E-302", "2026-02-27", researcher, NOW);
    expect(result?.reason).toBeUndefined();
    expect(result?.slots.every((s) => s.state === "past")).toBe(true);
  });

  it("[TC-009][AC-009] a database error is thrown, not hidden", async () => {
    db.bookings = { data: [], error: { message: "boom" } };
    await expect(getAvailability("E-101", DAY, researcher, NOW)).rejects.toThrow("boom");
  });
});
