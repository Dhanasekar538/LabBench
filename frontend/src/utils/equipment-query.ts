import { z } from "zod";

export const EQUIPMENT_CATEGORIES = [
  "Imaging",
  "Chromatography",
  "Spectrometry",
  "Sample Prep",
  "Fabrication",
] as const;

export const EQUIPMENT_STATUSES = ["Available", "Out of Service"] as const;

/** Turns empty or whitespace-only strings into undefined (no filter). */
const emptyToUndefined = (value: unknown): unknown => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
};

export const equipmentQuerySchema = z.object({
  category: z.preprocess(emptyToUndefined, z.string().optional()),
  status: z.preprocess(emptyToUndefined, z.enum(EQUIPMENT_STATUSES).optional()),
  q: z.preprocess(emptyToUndefined, z.string().optional()),
});

export type EquipmentQuery = z.infer<typeof equipmentQuerySchema>;
