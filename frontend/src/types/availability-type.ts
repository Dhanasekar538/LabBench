export type SlotState = "free" | "booked" | "past" | "unavailable";

export interface Slot {
  /** ISO 8601 UTC start, e.g. 2026-03-03T10:00:00Z */
  start: string;
  /** ISO 8601 UTC end */
  end: string;
  state: SlotState;
  /** "You", a group code, or (Lab Manager and Auditor only) a name with the group code */
  bookedBy?: string;
  reason?: string;
}

export interface Availability {
  equipmentId: string;
  date: string;
  reason?: string;
  slots: Slot[];
}
