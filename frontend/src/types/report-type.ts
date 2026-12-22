export interface UtilizationRow {
  key: string;
  name: string;
  bookingCount: number;
  bookedMinutes: number;
  creditsSpent: number;
  /** Equipment rows only, 1 decimal */
  utilizationPct?: number;
}

export interface UtilizationReport {
  /** Ordered by key */
  rows: UtilizationRow[];
}
