import type { Equipment, EquipmentStatus } from "../types/equipment-type";
import type { EquipmentQuery } from "./equipment-query";
import { createServerClient } from "./supabase/server";

const COLUMNS =
  "equipment_id, name, category, location, credits_per_slot, requires_cert, status, version";

interface EquipmentRow {
  equipment_id: string;
  name: string;
  category: string;
  location: string;
  credits_per_slot: number;
  requires_cert: boolean;
  status: EquipmentStatus;
  version: number;
}

/** Escapes LIKE wildcards so user text is matched literally. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function toEquipment(row: EquipmentRow): Equipment {
  return {
    equipmentId: row.equipment_id,
    name: row.name,
    category: row.category,
    location: row.location,
    creditsPerSlot: row.credits_per_slot,
    requiresCert: row.requires_cert,
    status: row.status,
    version: row.version,
  };
}

export async function listEquipment(query: EquipmentQuery): Promise<Equipment[]> {
  const supabase = await createServerClient();
  let builder = supabase.from("equipment").select(COLUMNS);

  if (query.category) builder = builder.eq("category", query.category);
  if (query.status) builder = builder.eq("status", query.status);
  if (query.q) builder = builder.ilike("name", `%${escapeLike(query.q)}%`);

  const { data, error } = await builder.order("equipment_id", { ascending: true });
  if (error) throw new Error(error.message);

  return ((data ?? []) as unknown as EquipmentRow[]).map(toEquipment);
}
