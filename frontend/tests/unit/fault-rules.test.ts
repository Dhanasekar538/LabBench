import { describe, expect, it } from "vitest";

import { FAULT_POLICY, parseFaultReport } from "@/utils/fault-rules";

const SEVERITY_MESSAGE = "Choose a severity: Minor, Major or Critical";
const SHORT_MESSAGE = "Describe the fault in at least 10 characters";
const LONG_MESSAGE = "Keep the description to 500 characters or fewer";

const text = (length: number): string => "a".repeat(length);

describe("parseFaultReport", () => {
  it("[TC-041][AC-041] a 4-character description and severity 'Urgent' give one field error for each", () => {
    expect(parseFaultReport({ severity: "Urgent", description: "abcd" })).toEqual({
      ok: false,
      fields: ["severity", "description"],
      messages: [SEVERITY_MESSAGE, SHORT_MESSAGE],
    });
  });

  it("[TC-041][AC-041] 9 characters are rejected with the exact too-short message", () => {
    expect(parseFaultReport({ severity: "Minor", description: text(9) })).toEqual({
      ok: false,
      fields: ["description"],
      messages: [SHORT_MESSAGE],
    });
  });

  it.each([10, 500])("[TC-041][AC-041] %i characters are accepted (boundary)", (length) => {
    expect(parseFaultReport({ severity: "Minor", description: text(length) })).toEqual({
      ok: true,
      data: { severity: "Minor", description: text(length) },
    });
  });

  it("[TC-041][AC-041] 501 characters are rejected", () => {
    expect(parseFaultReport({ severity: "Minor", description: text(501) })).toEqual({
      ok: false,
      fields: ["description"],
      messages: [LONG_MESSAGE],
    });
  });

  it("[TC-041][AC-041] surrounding spaces do not count towards the 10 characters", () => {
    expect(parseFaultReport({ severity: "Minor", description: `   ${text(9)}   ` })).toEqual({
      ok: false,
      fields: ["description"],
      messages: [SHORT_MESSAGE],
    });
  });

  it("[TC-039][AC-039] the trimmed description is the value that is kept", () => {
    expect(parseFaultReport({ severity: "Minor", description: `  ${text(10)}\n` })).toEqual({
      ok: true,
      data: { severity: "Minor", description: text(10) },
    });
  });

  it("[TC-041][AC-041] characters outside the basic plane count once each", () => {
    const nine = parseFaultReport({ severity: "Minor", description: "\u{1F527}".repeat(9) });
    expect(nine).toEqual({ ok: false, fields: ["description"], messages: [SHORT_MESSAGE] });
    expect(parseFaultReport({ severity: "Minor", description: "\u{1F527}".repeat(500) }).ok).toBe(
      true,
    );
  });

  it.each(["Minor", "Major", "Critical"])(
    "[TC-041][AC-041] severity %s is accepted",
    (severity) => {
      expect(parseFaultReport({ severity, description: text(10) })).toEqual({
        ok: true,
        data: { severity, description: text(10) },
      });
    },
  );

  it.each([undefined, null, "Minor", 42, {}])(
    "[TC-041][AC-041] a missing or unreadable body (%j) names both required fields",
    (input) => {
      expect(parseFaultReport(input)).toEqual({
        ok: false,
        fields: ["severity", "description"],
        messages: [SEVERITY_MESSAGE, SHORT_MESSAGE],
      });
    },
  );

  it("[TC-041][AC-041] the fault policy text matches policies.md word for word", () => {
    expect(FAULT_POLICY).toBe(
      "Choose Critical only if the instrument is unsafe or unusable. Critical faults take the instrument offline and refund future bookings.",
    );
  });
});
