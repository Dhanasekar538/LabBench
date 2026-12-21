import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getQuoteMock = vi.fn();

vi.mock("@/utils/require-role", () => ({
  requireRole: vi.fn(async () => ({ user: { userId: "U-US004-MOCK", role: "Researcher" } })),
}));

vi.mock("@/utils/quote-service", () => {
  class QuoteNotFoundError extends Error {}
  return { getQuote: (...args: unknown[]) => getQuoteMock(...args), QuoteNotFoundError };
});

import { POST } from "@/app/api/bookings/quote/route";
import { QuoteNotFoundError } from "@/utils/quote-service";

const validBody = {
  equipmentId: "E-102",
  start: "2026-03-09T18:00:00Z",
  end: "2026-03-09T19:00:00Z",
};

function req(): Request {
  return new Request("http://localhost/api/bookings/quote", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(validBody),
  });
}

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  getQuoteMock.mockReset();
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  errorSpy.mockRestore();
});

describe("quote route error handling (decisions.md #1)", () => {
  it("[TC-013][AC-013] decisions.md #1: a real DB error (42501) returns generic 500 INTERNAL_ERROR and is logged server-side with requestId, code and message", async () => {
    getQuoteMock.mockRejectedValue({
      code: "42501",
      message: "permission denied for table credit_ledger",
    });

    const res = await POST(req());
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.error.message).toBe("The server could not complete the request");
    const text = JSON.stringify(body);
    expect(text).not.toContain("permission denied");
    expect(text).not.toContain("credit_ledger");
    expect(text).not.toContain("42501");

    const header = res.headers.get("X-Request-Id");
    expect(header).toBeTruthy();
    expect(body.meta.requestId).toBe(header);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith({
      requestId: body.meta.requestId,
      code: "42501",
      message: "permission denied for table credit_ledger",
    });
  });

  it("[TC-013][AC-013] decisions.md #1: QuoteNotFoundError returns 404 NOT_FOUND and nothing is logged as an error", async () => {
    getQuoteMock.mockRejectedValue(new QuoteNotFoundError());

    const res = await POST(req());
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.message).toBe("Equipment not found");
    expect(body.meta.requestId).toBe(res.headers.get("X-Request-Id"));
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
