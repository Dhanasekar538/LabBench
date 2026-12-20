import type { Availability, Slot } from "../types/availability-type";
import type { EquipmentStatus } from "../types/equipment-type";
import { createServiceClient } from "./supabase/service";

export const OUT_OF_SERVICE_REASON = "EQUIPMENT_OUT_OF_SERVICE";

const SLOT_MS = 30 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const FIRST_HOUR = 8;
const SLOT_COUNT = 24;

export interface AvailabilityViewer {
  userId: string;
  role: string;
}

export interface BookingInput {
  userId: string;
  groupId: string;
  startAt: string;
  endAt: string;
}

function iso(ms: number): string {
  return new Date(ms).toISOString().replace(".000Z", "Z");
}

function canSeeNames(role: string): boolean {
  return role === "Lab Manager" || role === "Auditor";
}

/**
 * Pure: 24 half-hour slots 08:00-20:00 UTC. Per slot, past (start before now)
 * wins, then Out of Service gives unavailable, then a Confirmed overlap gives booked.
 * `bookings` must already be Confirmed only. `names` maps user id to display name
 * and is used only for Lab Manager and Auditor. No user id is placed in the result.
 */
export function buildSlots(
  date: string,
  now: Date,
  status: EquipmentStatus,
  bookings: BookingInput[],
  viewer: AvailabilityViewer,
  names: Record<string, string> = {},
): Slot[] {
  const dayStart = Date.parse(`${date}T00:00:00Z`) + FIRST_HOUR * HOUR_MS;
  const parsed = bookings.map((b) => ({
    ...b,
    start: Date.parse(b.startAt),
    end: Date.parse(b.endAt),
  }));
  const slots: Slot[] = [];

  for (let i = 0; i < SLOT_COUNT; i += 1) {
    const startMs = dayStart + i * SLOT_MS;
    const endMs = startMs + SLOT_MS;
    const base = { start: iso(startMs), end: iso(endMs) };

    if (startMs < now.getTime()) {
      slots.push({ ...base, state: "past" });
      continue;
    }
    if (status === "Out of Service") {
      slots.push({ ...base, state: "unavailable", reason: OUT_OF_SERVICE_REASON });
      continue;
    }
    const hit = parsed.find((b) => b.start < endMs && b.end > startMs);
    if (hit) {
      let bookedBy: string;
      if (hit.userId === viewer.userId) bookedBy = "You";
      else if (canSeeNames(viewer.role) && names[hit.userId]) {
        bookedBy = `${names[hit.userId]} (${hit.groupId})`;
      } else bookedBy = hit.groupId;
      slots.push({ ...base, state: "booked", bookedBy });
      continue;
    }
    slots.push({ ...base, state: "free" });
  }
  return slots;
}

/** Returns null for unknown equipment. Uses the service-role client: the caller must have checked the role. */
export async function getAvailability(
  equipmentId: string,
  date: string,
  viewer: AvailabilityViewer,
  now: Date,
): Promise<Availability | null> {
  const supabase = createServiceClient();

  const { data: equipment, error: equipmentError } = await supabase
    .from("equipment")
    .select("equipment_id, status")
    .eq("equipment_id", equipmentId)
    .maybeSingle();
  if (equipmentError) throw new Error(equipmentError.message);
  if (!equipment) return null;

  const dayStart = Date.parse(`${date}T00:00:00Z`);
  const { data: rows, error: bookingError } = await supabase
    .from("bookings")
    .select("user_id, group_id, start_at, end_at")
    .eq("equipment_id", equipmentId)
    .eq("status", "Confirmed")
    .lt("start_at", iso(dayStart + 24 * HOUR_MS))
    .gt("end_at", iso(dayStart));
  if (bookingError) throw new Error(bookingError.message);

  const bookings: BookingInput[] = (rows ?? []).map((r) => ({
    userId: r.user_id as string,
    groupId: r.group_id as string,
    startAt: r.start_at as string,
    endAt: r.end_at as string,
  }));

  const names: Record<string, string> = {};
  if (canSeeNames(viewer.role) && bookings.length > 0) {
    const ids = [...new Set(bookings.map((b) => b.userId))];
    const { data: profiles, error: profileError } = await supabase
      .from("profiles")
      .select("user_id, display_name")
      .in("user_id", ids);
    if (profileError) throw new Error(profileError.message);
    for (const p of profiles ?? []) names[p.user_id as string] = p.display_name as string;
  }

  const status = equipment.status as EquipmentStatus;
  const slots = buildSlots(date, now, status, bookings, viewer, names);
  const unavailable = slots.some((s) => s.state === "unavailable");

  return {
    equipmentId,
    date,
    ...(unavailable ? { reason: OUT_OF_SERVICE_REASON } : {}),
    slots,
  };
}
