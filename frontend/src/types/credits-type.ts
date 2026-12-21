export type CreditsEntryType = "Allocation" | "Debit" | "Refund";

export interface CreditsEntry {
  ledgerId: string;
  type: CreditsEntryType;
  /** Signed: Allocation and Refund positive, Debit negative */
  amount: number;
  bookingId: string | null;
  /** ISO 8601 UTC */
  createdAt: string;
  /** Group balance right after this entry */
  balanceAfter: number;
}

export interface CreditsResponse {
  groupId: string;
  /** YYYY-MM (UTC) */
  period: string;
  allocated: number;
  used: number;
  balance: number;
  /** Newest first */
  entries: CreditsEntry[];
}
