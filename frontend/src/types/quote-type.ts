export interface QuoteRequest {
  equipmentId: string;
  /** ISO 8601 UTC start */
  start: string;
  /** ISO 8601 UTC end */
  end: string;
}

export interface QuoteBreakdownLine {
  /** ISO 8601 UTC start of the 30-minute slot */
  slotStart: string;
  /** Equipment credits_per_slot */
  rate: number;
  /** 1.5 for a peak slot, otherwise 1.0 */
  multiplier: number;
}

export interface QuoteResponse {
  credits: number;
  breakdown: QuoteBreakdownLine[];
  balance: number;
  balanceAfter: number;
}
