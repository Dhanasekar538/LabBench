import type { CreditsEntry, CreditsEntryType, CreditsResponse } from "../types/credits-type";
import { createServiceClient } from "./supabase/service";

export class CreditsGroupNotFoundError extends Error {
  constructor(message = "Group not found") {
    super(message);
    this.name = "CreditsGroupNotFoundError";
  }
}

/** A ledger row as read from credit_ledger (no user columns). */
export interface LedgerRow {
  entry_id: string;
  entry_type: string;
  amount: number | string;
  booking_id: string | null;
  created_at: string;
}

export interface CreditsTotals {
  allocated: number;
  used: number;
  balance: number;
}

/** allocated = Allocation rows; used = Debits as a positive number; balance = signed sum. */
export function computeTotals(
  rows: ReadonlyArray<Pick<LedgerRow, "entry_type" | "amount">>,
): CreditsTotals {
  let allocated = 0;
  let used = 0;
  let balance = 0;
  for (const row of rows) {
    const amount = Number(row.amount);
    balance += amount;
    if (row.entry_type === "Allocation") allocated += amount;
    else if (row.entry_type === "Debit") used += Math.abs(amount);
  }
  return { allocated, used, balance };
}

/** Running balance computed oldest first, returned newest first. */
export function computeRunningBalance(rows: ReadonlyArray<LedgerRow>): CreditsEntry[] {
  const oldestFirst = [...rows].sort((a, b) => {
    const byTime = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    return byTime !== 0 ? byTime : a.entry_id.localeCompare(b.entry_id);
  });
  let running = 0;
  const entries = oldestFirst.map((row): CreditsEntry => {
    const amount = Number(row.amount);
    running += amount;
    return {
      ledgerId: row.entry_id,
      type: row.entry_type as CreditsEntryType,
      amount,
      bookingId: row.booking_id,
      createdAt: new Date(row.created_at).toISOString(),
      balanceAfter: running,
    };
  });
  return entries.reverse();
}

/**
 * Totals and the newest-first ledger of one group for one UTC month.
 * Throws CreditsGroupNotFoundError for an unknown group; DB errors are thrown
 * as-is. Reads only; writes nothing.
 */
export async function getGroupCredits(groupId: string, period: string): Promise<CreditsResponse> {
  const supabase = createServiceClient();

  const { data: group, error: groupError } = await supabase
    .from("lab_groups")
    .select("group_id")
    .eq("group_id", groupId)
    .maybeSingle();
  if (groupError) throw groupError;
  if (!group) throw new CreditsGroupNotFoundError();

  const { data: rows, error: ledgerError } = await supabase
    .from("credit_ledger")
    .select("entry_id, entry_type, amount, booking_id, created_at")
    .eq("group_id", groupId)
    .eq("period", period);
  if (ledgerError) throw ledgerError;

  const ledger = (rows ?? []) as LedgerRow[];
  const { allocated, used, balance } = computeTotals(ledger);
  return {
    groupId,
    period,
    allocated,
    used,
    balance,
    entries: computeRunningBalance(ledger),
  };
}
