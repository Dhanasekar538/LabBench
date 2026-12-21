import type { QuoteResponse } from "../types/quote-type";
import { priceSlots } from "./quote-pricing";
import { createServiceClient } from "./supabase/service";

export class QuoteNotFoundError extends Error {
  constructor(message = "Equipment not found") {
    super(message);
    this.name = "QuoteNotFoundError";
  }
}

export interface QuoteInput {
  userId: string;
  equipmentId: string;
  start: string;
  end: string;
}

interface DbError {
  code?: string;
  message?: string;
}

/**
 * True only for "table does not exist": Postgres undefined_table (42P01) or the
 * PostgREST schema-cache miss (PGRST205). Any other error is a real failure.
 */
export function isMissingTableError(error: DbError | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const message = error.message ?? "";
  return /Could not find the table .* in the schema cache/i.test(message);
}

/** UTC YYYY-MM of an ISO instant. */
function periodOf(iso: string): string {
  return new Date(iso).toISOString().slice(0, 7);
}

/**
 * Price the range and read the researcher's group balance from credit_ledger.
 * Throws QuoteNotFoundError for unknown equipment; any unexpected DB error is
 * thrown as-is (the route turns it into a 500). Writes nothing.
 */
export async function getQuote(input: QuoteInput): Promise<QuoteResponse> {
  const supabase = createServiceClient();

  const { data: equipment, error: equipmentError } = await supabase
    .from("equipment")
    .select("credits_per_slot")
    .eq("equipment_id", input.equipmentId)
    .maybeSingle();
  if (equipmentError) throw equipmentError;
  if (
    !equipment ||
    equipment.credits_per_slot === null ||
    equipment.credits_per_slot === undefined
  ) {
    throw new QuoteNotFoundError();
  }

  const { credits, breakdown } = priceSlots(
    Number(equipment.credits_per_slot),
    input.start,
    input.end,
  );

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("group_id")
    .eq("user_id", input.userId)
    .maybeSingle();
  if (profileError) throw profileError;

  let balance = 0;
  if (profile?.group_id) {
    const { data: rows, error: ledgerError } = await supabase
      .from("credit_ledger")
      .select("amount")
      .eq("group_id", profile.group_id)
      .eq("period", periodOf(input.start));
    if (ledgerError) {
      if (!isMissingTableError(ledgerError)) throw ledgerError;
      balance = 0;
    } else {
      balance = (rows ?? []).reduce((sum, row) => sum + Number(row.amount), 0);
    }
  }

  return { credits, breakdown, balance, balanceAfter: balance - credits };
}
