import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpcMock = vi.fn();
const profileMock = vi.fn();
const bookingRowsMock = vi.fn();

vi.mock("@/utils/supabase/service", () => ({
  createServiceClient: () => ({
    rpc: (...args: unknown[]) => rpcMock(...args),
    from: (table: string) =>
      table === "bookings"
        ? {
            select: () => ({
              eq: () => ({ order: () => ({ limit: () => bookingRowsMock() }) }),
            }),
          }
        : {
            select: () => ({
              // equipment names for the list
              in: async () => ({
                data: [{ equipment_id: "E-US010-01", name: "Test Confocal" }],
                error: null,
              }),
              // price lookup before create_booking
              eq: () => ({
                maybeSingle: async () => ({ data: { credits_per_slot: 15 }, error: null }),
              }),
            }),
          },
  }),
}));

vi.mock("@/utils/supabase/server", () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "auth-US010-mock" } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => profileMock() }) }) }),
  }),
}));

import { POST } from "@/app/api/equipment/[equipmentId]/faults/route";
import { toBookingStatus } from "@/utils/booking-query";
import { createBooking, listMyBookings } from "@/utils/booking-service";

const NOW = "2026-03-02T08:00:00.000Z";
const EQUIPMENT_ID = "E-US010-01";

function report(): Promise<Response> {
  const request = new Request(`http://localhost/api/equipment/${EQUIPMENT_ID}/faults`, {
    method: "POST",
    headers: { "content-type": "application/json", "X-Test-Now": "2026-03-02T08:00:00Z" },
    body: JSON.stringify({ severity: "Critical", description: "Laser interlock is broken" }),
  });
  return POST(request, { params: Promise.resolve({ equipmentId: EQUIPMENT_ID }) });
}

function savedFault(extra: Record<string, unknown>) {
  return {
    data: {
      ticket: {
        ticketId: "T-US010-01",
        equipmentId: EQUIPMENT_ID,
        reportedBy: "U-07",
        severity: "Critical",
        status: "Reported",
        description: "Laser interlock is broken",
        version: 1,
        createdAt: "2026-03-02T08:00:00+00:00",
        updatedAt: "2026-03-02T08:00:00+00:00",
      },
      equipmentStatus: "Out of Service",
      ...extra,
    },
    error: null,
  };
}

function row(bookingId: string, start: string, end: string, status: string) {
  return {
    booking_id: bookingId,
    equipment_id: EQUIPMENT_ID,
    user_id: "U-03",
    group_id: "G-CHEM",
    start_at: start,
    end_at: end,
    status,
    credits: 30,
    version: 2,
  };
}

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  rpcMock.mockReset();
  profileMock.mockReset();
  bookingRowsMock.mockReset();
  profileMock.mockResolvedValue({ data: { user_id: "U-07", role: "Researcher" }, error: null });
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  errorSpy.mockRestore();
});

describe("Critical fault response (DB mocked)", () => {
  it("[TC-046][AC-046] the fault response lists the flagged booking ids in affectedBookings", async () => {
    rpcMock.mockResolvedValue(savedFault({ affectedBookings: ["BK-US010-01", "BK-US010-02"] }));

    const res = await report();
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(res.headers.get("X-Request-Id")).toBeTruthy();
    expect(body.meta.requestId).toBe(res.headers.get("X-Request-Id"));
    expect(body.data.equipmentStatus).toBe("Out of Service");
    expect(body.data.affectedBookings).toEqual(["BK-US010-01", "BK-US010-02"]);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith(
      "report_fault",
      expect.objectContaining({ p_severity: "Critical", p_now: NOW }),
    );
  });

  it("[TC-046][AC-046] affectedBookings is an empty list when the database function returns none", async () => {
    rpcMock.mockResolvedValue(savedFault({}));

    const res = await report();
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.affectedBookings).toEqual([]);
  });
});

describe("Needs Reschedule status (DB mocked)", () => {
  it("[TC-046][AC-046] the database value NeedsReschedule maps to 'Needs Reschedule'", () => {
    expect(toBookingStatus("NeedsReschedule")).toBe("Needs Reschedule");
  });

  it("[TC-047][AC-047] Confirmed and Cancelled keep their values", () => {
    expect(toBookingStatus("Confirmed")).toBe("Confirmed");
    expect(toBookingStatus("Cancelled")).toBe("Cancelled");
  });

  it("[TC-048][AC-048] GET bookings returns a flagged future booking as 'Needs Reschedule', not cancellable, with no refund preview", async () => {
    bookingRowsMock.mockResolvedValue({
      data: [
        row(
          "BK-US010-01",
          "2026-03-05T10:00:00+00:00",
          "2026-03-05T11:00:00+00:00",
          "NeedsReschedule",
        ),
      ],
      error: null,
    });

    const bookings = await listMyBookings("U-03", new Date(NOW));

    expect(bookings).toEqual([
      {
        bookingId: "BK-US010-01",
        equipmentId: EQUIPMENT_ID,
        equipmentName: "Test Confocal",
        userId: "U-03",
        groupId: "G-CHEM",
        start: "2026-03-05T10:00:00.000Z",
        end: "2026-03-05T11:00:00.000Z",
        status: "Needs Reschedule",
        credits: 30,
        version: 2,
        cancellable: false,
        refundPreview: 0,
      },
    ]);
  });

  it("[TC-047][AC-047] a booking running now is still listed as Confirmed", async () => {
    bookingRowsMock.mockResolvedValue({
      data: [
        row("BK-US010-02", "2026-03-02T07:30:00+00:00", "2026-03-02T08:30:00+00:00", "Confirmed"),
      ],
      error: null,
    });

    const [booking] = await listMyBookings("U-03", new Date(NOW));

    expect(booking.status).toBe("Confirmed");
    expect(booking.cancellable).toBe(false);
  });

  it("[TC-048][AC-048] replaying the create request of a flagged booking returns 'Needs Reschedule'", async () => {
    rpcMock.mockResolvedValue({
      data: {
        replay: true,
        booking: {
          bookingId: "BK-US010-01",
          equipmentId: EQUIPMENT_ID,
          userId: "U-03",
          groupId: "G-CHEM",
          start: "2026-03-05T10:00:00+00:00",
          end: "2026-03-05T11:00:00+00:00",
          status: "NeedsReschedule",
          credits: 30,
        },
      },
      error: null,
    });

    const result = await createBooking(
      "U-03",
      {
        equipmentId: EQUIPMENT_ID,
        start: "2026-03-05T10:00:00Z",
        end: "2026-03-05T11:00:00Z",
      },
      "idem-US010-01",
      "req-US010-01",
    );

    expect(result.replay).toBe(true);
    expect(result.booking.status).toBe("Needs Reschedule");
  });
});
