import { describe, expect, it } from "vitest";
import { equipmentQuerySchema } from "@/utils/equipment-query";

describe("equipmentQuerySchema", () => {
  it("[TC-006][AC-006] accepts category=Imaging and passes it through", () => {
    const r = equipmentQuerySchema.safeParse({ category: "Imaging" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.category).toBe("Imaging");
      expect(r.data.status).toBeUndefined();
      expect(r.data.q).toBeUndefined();
    }
  });

  it("[TC-006][AC-006] empty category, status and q mean no filter", () => {
    const r = equipmentQuerySchema.safeParse({ category: "", status: "", q: "" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.category).toBeUndefined();
      expect(r.data.status).toBeUndefined();
      expect(r.data.q).toBeUndefined();
    }
  });

  it("[TC-005][AC-005] no params at all means no filter (all equipment)", () => {
    const r = equipmentQuerySchema.safeParse({});
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data).toEqual({});
    }
  });

  it("[TC-007][AC-007] accepts status=Out of Service", () => {
    const r = equipmentQuerySchema.safeParse({ status: "Out of Service" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.status).toBe("Out of Service");
  });

  it("[TC-007][AC-007] accepts status=Available", () => {
    const r = equipmentQuerySchema.safeParse({ status: "Available" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.status).toBe("Available");
  });

  it("[TC-007][AC-007] rejects an invalid status value", () => {
    const r = equipmentQuerySchema.safeParse({ status: "Broken" });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.length).toBeGreaterThan(0);
      expect(r.error.issues[0].path).toEqual(["status"]);
    }
  });

  it("[TC-007][AC-007] trims q and keeps the case as typed", () => {
    const r = equipmentQuerySchema.safeParse({ q: "  laser  " });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.q).toBe("laser");
  });

  it("[TC-008][AC-008] whitespace-only q is treated as no filter", () => {
    const r = equipmentQuerySchema.safeParse({ q: "   " });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.q).toBeUndefined();
  });

  it("[TC-008][AC-008] combines category=Imaging and q=laser", () => {
    const r = equipmentQuerySchema.safeParse({ category: "Imaging", q: "laser" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.category).toBe("Imaging");
      expect(r.data.q).toBe("laser");
    }
  });
});
