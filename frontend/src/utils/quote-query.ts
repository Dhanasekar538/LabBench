import { z } from "zod";
import type { QuoteRequest } from "@/types/quote-type";

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;

function isoUtc(field: string) {
  return z
    .string({ error: `${field} is required` })
    .refine((value) => ISO_UTC.test(value) && !Number.isNaN(Date.parse(value)), {
      message: `${field} must be an ISO 8601 UTC date-time ending in Z`,
    });
}

export const quoteBodySchema = z.object({
  equipmentId: z
    .string({ error: "equipmentId is required" })
    .min(1, { message: "equipmentId is required" }),
  start: isoUtc("start"),
  end: isoUtc("end"),
});

// Compile-time check that the schema output matches the shared request type.
export type QuoteBody = z.infer<typeof quoteBodySchema>;
const _typeCheck: QuoteRequest = {} as QuoteBody;
void _typeCheck;
