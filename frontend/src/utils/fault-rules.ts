import type { FaultReportRequest, FaultSeverity } from "@/types/ticket-type";

export const FAULT_SEVERITIES: readonly FaultSeverity[] = ["Minor", "Major", "Critical"];

export const DESCRIPTION_MIN_LENGTH = 10;
export const DESCRIPTION_MAX_LENGTH = 500;

/** Fault policy from policies.md, shown on the fault form. */
export const FAULT_POLICY =
  "Choose Critical only if the instrument is unsafe or unusable. Critical faults take the instrument offline and refund future bookings.";

export const FAULT_MESSAGES = {
  severity: "Choose a severity: Minor, Major or Critical",
  descriptionTooShort: "Describe the fault in at least 10 characters",
  descriptionTooLong: "Keep the description to 500 characters or fewer",
} as const;

export type FaultField = keyof FaultReportRequest;

/** `messages[i]` is the sentence for `fields[i]`. */
export type FaultParseResult =
  { ok: true; data: FaultReportRequest } | { ok: false; fields: FaultField[]; messages: string[] };

function isSeverity(value: unknown): value is FaultSeverity {
  return FAULT_SEVERITIES.some((severity) => severity === value);
}

/** Pure parser shared by the route and the dialog. The description is trimmed and counted in code points. */
export function parseFaultReport(input: unknown): FaultParseResult {
  const body = (typeof input === "object" && input !== null ? input : {}) as Record<
    string,
    unknown
  >;
  const { severity } = body;
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const length = [...description].length;

  const fields: FaultField[] = [];
  const messages: string[] = [];

  if (!isSeverity(severity)) {
    fields.push("severity");
    messages.push(FAULT_MESSAGES.severity);
  }
  if (length < DESCRIPTION_MIN_LENGTH) {
    fields.push("description");
    messages.push(FAULT_MESSAGES.descriptionTooShort);
  } else if (length > DESCRIPTION_MAX_LENGTH) {
    fields.push("description");
    messages.push(FAULT_MESSAGES.descriptionTooLong);
  }

  if (!isSeverity(severity) || fields.length > 0) return { ok: false, fields, messages };
  return { ok: true, data: { severity, description } };
}
