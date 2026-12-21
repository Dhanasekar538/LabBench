import { describe, expect, it } from "vitest";
import { hashBookingRequest, parseBookingBody, requireIdempotencyKey } from "@/utils/booking-query";

const BODY = {
  equipmentId: "E-101",
  start: "2026-03-04T10:00:00Z",
  end: "2026-03-04T12:00:00Z",
};

function req(key?: string) {
  const headers = new Headers();
  if (key !== undefined) headers.set("Idempotency-Key", key);
  return new Request("http://localhost/api/bookings", { method: "POST", headers });
}

describe("idempotency hash and key (AC-025)", () => {
  it("[TC-025][AC-025] the same payload gives the same 64-char hex hash", () => {
    const a = hashBookingRequest(BODY);
    expect(a).toBe(hashBookingRequest({ ...BODY }));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it("[TC-025][AC-025] an equivalent instant (with seconds / millis) hashes the same", () => {
    expect(hashBookingRequest({ ...BODY, start: "2026-03-04T10:00:00.000Z" })).toBe(
      hashBookingRequest(BODY),
    );
  });

  it("[TC-025][AC-025] a changed end, start or equipment changes the hash", () => {
    const base = hashBookingRequest(BODY);
    expect(hashBookingRequest({ ...BODY, end: "2026-03-04T12:30:00Z" })).not.toBe(base);
    expect(hashBookingRequest({ ...BODY, start: "2026-03-04T10:30:00Z" })).not.toBe(base);
    expect(hashBookingRequest({ ...BODY, equipmentId: "E-102" })).not.toBe(base);
  });

  it("[TC-025][AC-025] a present Idempotency-Key is returned trimmed", () => {
    expect(requireIdempotencyKey(req("  key-US005-01 "))).toEqual({
      ok: true,
      data: "key-US005-01",
    });
  });

  it("[TC-025][AC-025] a missing or blank key is a validation failure on Idempotency-Key", () => {
    expect(requireIdempotencyKey(req())).toEqual({ ok: false, fields: ["Idempotency-Key"] });
    expect(requireIdempotencyKey(req("   "))).toEqual({ ok: false, fields: ["Idempotency-Key"] });
  });

  it("[TC-025][AC-025] a key over 255 characters is rejected, 255 accepted", () => {
    expect(requireIdempotencyKey(req("k".repeat(256)))).toEqual({
      ok: false,
      fields: ["Idempotency-Key"],
    });
    expect(requireIdempotencyKey(req("k".repeat(255)))).toMatchObject({ ok: true });
  });
});

describe("booking body parsing (AC-017)", () => {
  it("[TC-017][AC-017] a valid body parses to the same values", () => {
    expect(parseBookingBody(BODY)).toEqual({ ok: true, data: BODY });
  });

  it("[TC-017][AC-017] missing and malformed fields are named", () => {
    expect(parseBookingBody({ start: "2026-03-04T10:00:00Z" })).toMatchObject({
      ok: false,
      fields: expect.arrayContaining(["equipmentId", "end"]),
    });
    expect(parseBookingBody({ ...BODY, start: "2026-03-04 10:00" })).toEqual({
      ok: false,
      fields: ["start"],
    });
    expect(parseBookingBody(null)).toMatchObject({ ok: false });
  });
});
