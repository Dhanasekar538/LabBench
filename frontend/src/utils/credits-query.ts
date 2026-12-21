import { z } from "zod";

const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export const creditsQuerySchema = z.object({
  groupId: z.string({ error: "groupId is required" }).min(1, { message: "groupId is required" }),
  period: z.string().regex(PERIOD_PATTERN, { message: "period must be YYYY-MM" }),
});

export type CreditsQuery = z.infer<typeof creditsQuerySchema>;

export type CreditsQueryResult = { ok: true; data: CreditsQuery } | { ok: false; message: string };

/** Current UTC month as YYYY-MM from the injectable clock value. */
function currentUtcPeriod(now: Date): string {
  return now.toISOString().slice(0, 7);
}

/** Validates the route params; an omitted period is the current UTC month. */
export function parseCreditsQuery(
  groupId: string,
  period: string | null | undefined,
  now: Date,
): CreditsQueryResult {
  const parsed = creditsQuerySchema.safeParse({
    groupId,
    period: period === null || period === undefined ? currentUtcPeriod(now) : period,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid query" };
  }
  return { ok: true, data: parsed.data };
}
