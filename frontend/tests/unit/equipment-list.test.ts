import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/equipment",
}));

import { EquipmentList } from "@/components/equipment";
import type { Equipment } from "@/types/equipment-type";

const item = (over: Partial<Equipment>): Equipment => ({
  equipmentId: "E-101",
  name: "Confocal Microscope",
  category: "Imaging",
  location: "Bio Wing 1",
  creditsPerSlot: 4,
  requiresCert: false,
  status: "Available",
  version: 1,
  ...over,
});

const render = (equipment: Equipment[], filters = {}) =>
  renderToStaticMarkup(createElement(EquipmentList, { equipment, filters }));

/** Returns the markup of each <li> (equipment row); the filter <select> options live outside these. */
const rows = (html: string): string[] => html.match(/<li\b[\s\S]*?<\/li>/g) ?? [];

/** Returns the text of every Badge element (<span class="badge">) inside one row. */
const badges = (row: string): string[] =>
  [...row.matchAll(/<span class="badge"[^>]*>([\s\S]*?)<\/span>/g)].map((m) => m[1]);

describe("EquipmentList", () => {
  it("[TC-005][AC-005] renders name, category, location, credits per 30 min and status text", () => {
    const html = render([item({})]);
    expect(html).toContain("Confocal Microscope");
    expect(html).toContain("Imaging");
    expect(html).toContain("Bio Wing 1");
    expect(html).toContain("4 credits per 30 min");
    const [row] = rows(html);
    expect(badges(row)).toContain("Status: Available");
  });

  it("[TC-005][AC-005] list has the accessible name 'Equipment list' and one item per equipment", () => {
    const html = render([item({}), item({ equipmentId: "E-102", name: "Second" })]);
    expect(html).toContain('aria-label="Equipment list"');
    expect(html.match(/<li\b/g)).toHaveLength(2);
  });

  it("[TC-005][AC-005] shows 'Certification required' only where requiresCert is true", () => {
    const html = render([
      item({ requiresCert: true }),
      item({ equipmentId: "E-102", name: "Plain", requiresCert: false }),
    ]);
    expect(html.match(/Certification required/g)).toHaveLength(1);
  });

  it("[TC-005][AC-005] status is a text badge for Out of Service (not colour only)", () => {
    const html = render([item({ equipmentId: "E-302", status: "Out of Service" })]);
    const list = rows(html);
    expect(list).toHaveLength(1);
    expect(badges(list[0])).toEqual(["Status: Out of Service"]);
    expect(html).not.toContain("Status: Available");
  });

  it("[TC-008][AC-008] empty list shows the exact empty message and a Clear filters button", () => {
    const html = render([], { category: "Imaging", q: "laser" });
    expect(html).toContain("No equipment matches your filters");
    expect(html).toMatch(/<button[^>]*>Clear filters<\/button>/);
    expect(html).not.toContain('aria-label="Equipment list"');
  });

  it("[TC-006][AC-006] category select offers Imaging and reflects the selected filter", () => {
    const html = render([item({})], { category: "Imaging" });
    expect(html).toMatch(/<option value="Imaging" selected/);
  });

  it("[TC-007][AC-007] status select offers Available and Out of Service", () => {
    const html = render([item({})], { status: "Out of Service" });
    expect(html).toMatch(/<option value="Available"[^>]*>Available<\/option>/);
    expect(html).toMatch(/<option value="Out of Service" selected[^>]*>Out of Service<\/option>/);
  });
});
