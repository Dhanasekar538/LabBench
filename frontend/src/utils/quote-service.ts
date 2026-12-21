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
    if (ledgerError) throw ledgerError;
    balance = (rows ?? []).reduce((sum, row) => sum + Number(row.amount), 0);
  }

  return { credits, breakdown, balance, balanceAfter: balance - credits };
}
