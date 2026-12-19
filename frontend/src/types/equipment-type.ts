export type EquipmentStatus = "Available" | "Out of Service";

export interface Equipment {
  equipmentId: string;
  name: string;
  category: string;
  location: string;
  creditsPerSlot: number;
  requiresCert: boolean;
  status: EquipmentStatus;
  version: number;
}
