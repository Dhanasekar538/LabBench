import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpcMock = vi.fn();
const profileMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/equipment",
}));

vi.mock("@/utils/supabase/service", () => ({
  createServiceClient: () => ({ rpc: (...args: unknown[]) => rpcMock(...args) }),
}));

vi.mock("@/utils/supabase/server", () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "auth-US008-mock" } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => profileMock() }) }) }),
  }),
}));

import { POST } from "@/app/api/equipment/[equipmentId]/faults/route";
import { EquipmentList } from "@/components/equipment";
import { ReportFaultDialog } from "@/components/equipment/report-fault-dialog";
import type { Equipment } from "@/types/equipment-type";

const NOW = "2026-03-02T08:00:00.000Z";
const DESCRIPTION = "Stage drifts while imaging";
const EQUIPMENT_ID = "E-US008-01";

function signedInAs(role: string): void {
  profileMock.mockResolvedValue({ data: { user_id: "U-07", role }, error: null });
}

function report(body: unknown, equipmentId = EQUIPMENT_ID): Promise<Response> {
  const request = new Request(`http://localhost/api/equipment/${equipmentId}/faults`, {
    method: "POST",
    headers: { "content-type": "application/json", "X-Test-Now": "2026-03-02T08:00:00Z" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return POST(request, { params: Promise.resolve({ equipmentId }) });
}

function saved(severity: string, equipmentStatus: string) {
  return {
    data: {
      ticket: {
        ticketId: "T-US008-01",
        equipmentId: EQUIPMENT_ID,
        reportedBy: "U-07",
        severity,
        status: "Reported",
        description: DESCRIPTION,
        version: 1,
        createdAt: "2026-03-02T08:00:00+00:00",
        updatedAt: "2026-03-02T08:00:00+00:00",
      },
      equipmentStatus,
    },
    error: null,
  };
}

/** Status, envelope request id and body of one response. */
async function read(res: Response) {
  const body = await res.json();
  expect(res.headers.get("X-Request-Id")).toBeTruthy();
  expect(body.meta.requestId).toBe(res.headers.get("X-Request-Id"));
  return { status: res.status, body };
}

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  rpcMock.mockReset();
  profileMock.mockReset();
  signedInAs("Researcher");
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  errorSpy.mockRestore();
});

describe("POST /equipment/{equipmentId}/faults (DB mocked)", () => {
  it("[TC-039][AC-039] a Minor fault returns 201 with a Reported ticket and the equipment still Available", async () => {
    rpcMock.mockResolvedValue(saved("Minor", "Available"));

    const { status, body } = await read(
      await report({ severity: "Minor", description: `  ${DESCRIPTION}  ` }),
    );

    expect(status).toBe(201);
    expect(body.data).toEqual({
      ticket: {
        ticketId: "T-US008-01",
        equipmentId: EQUIPMENT_ID,
        reportedBy: "U-07",
        severity: "Minor",
        status: "Reported",
        description: DESCRIPTION,
        version: 1,
        createdAt: NOW,
        updatedAt: NOW,
      },
      equipmentStatus: "Available",
      affectedBookings: [],
    });
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith("report_fault", {
      p_equipment_id: EQUIPMENT_ID,
      p_reporter_id: "U-07",
      p_reporter_role: "Researcher",
      p_severity: "Minor",
      p_description: DESCRIPTION,
      p_now: NOW,
      p_request_id: body.meta.requestId,
    });
  });

  it("[TC-040][AC-040] a Critical fault is one database call and returns the Out of Service status", async () => {
    rpcMock.mockResolvedValue(saved("Critical", "Out of Service"));

    const { status, body } = await read(
      await report({ severity: "Critical", description: DESCRIPTION }),
    );

    expect(status).toBe(201);
    expect(body.data.ticket.severity).toBe("Critical");
    expect(body.data.equipmentStatus).toBe("Out of Service");
    expect(body.data.affectedBookings).toEqual([]);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][1]).toMatchObject({ p_severity: "Critical", p_now: NOW });
  });

  it.each(["Lab Manager", "Lab Technician"])(
    "[TC-039][AC-039] a %s may also report",
    async (role) => {
      signedInAs(role);
      rpcMock.mockResolvedValue(saved("Minor", "Available"));

      const res = await report({ severity: "Minor", description: DESCRIPTION });

      expect(res.status).toBe(201);
      expect(rpcMock.mock.calls[0][1]).toMatchObject({ p_reporter_role: role });
    },
  );

  it("[TC-039][AC-039] an Auditor gets 403 FORBIDDEN_ROLE and nothing is saved", async () => {
    signedInAs("Auditor");

    const { status, body } = await read(
      await report({ severity: "Minor", description: DESCRIPTION }),
    );

    expect(status).toBe(403);
    expect(body.error.code).toBe("FORBIDDEN_ROLE");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("[TC-041][AC-041] severity 'Urgent' and a 4-character description give 400 with an error for each, nothing saved", async () => {
    const { status, body } = await read(await report({ severity: "Urgent", description: "abcd" }));

    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details).toEqual({
      fields: ["severity", "description"],
      messages: [
        "Choose a severity: Minor, Major or Critical",
        "Describe the fault in at least 10 characters",
      ],
    });
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("[TC-041][AC-041] unreadable JSON gives 400 naming both fields", async () => {
    const { status, body } = await read(await report("{not json"));

    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details.fields).toEqual(["severity", "description"]);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("[TC-039][AC-039] unknown equipment gives 404 NOT_FOUND", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { code: "P0001", message: "NOT_FOUND" } });

    const { status, body } = await read(
      await report({ severity: "Minor", description: DESCRIPTION }, "E-US008-99"),
    );

    expect(status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.message).toBe("Equipment not found");
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("[TC-040][AC-040] a failed transaction returns a generic 500 without database detail", async () => {
    rpcMock.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "permission denied for table maintenance_tickets" },
    });

    const { status, body } = await read(
      await report({ severity: "Critical", description: DESCRIPTION }),
    );

    expect(status).toBe(500);
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(body)).not.toContain("maintenance_tickets");
    expect(body.data).toBeUndefined();
  });
});

const item: Equipment = {
  equipmentId: EQUIPMENT_ID,
  name: "Test Centrifuge",
  category: "Imaging",
  location: "Bio Wing 1",
  creditsPerSlot: 4,
  requiresCert: false,
  status: "Available",
  version: 1,
};

const renderList = (canReportFault: boolean) =>
  renderToStaticMarkup(
    createElement(EquipmentList, { equipment: [item], filters: {}, canReportFault }),
  );

const reportButton = (html: string): string =>
  html.match(/<button[^>]*aria-label="Report fault for Test Centrifuge"[^>]*>/)?.[0] ?? "";

describe("Report fault UI (static markup)", () => {
  it("[TC-041][AC-041] each card has an enabled 'Report fault' button named after the equipment", () => {
    const html = renderList(true);
    expect(reportButton(html)).not.toBe("");
    expect(reportButton(html)).not.toContain("disabled");
    expect(html).toContain(">Report fault</button>");
  });

  it("[TC-041][AC-041] the button is disabled when the role may not report (Auditor)", () => {
    expect(reportButton(renderList(false))).toContain('disabled=""');
  });

  it("[TC-041][AC-041] the open form offers the three severities, a description field and the fault policy", () => {
    const html = renderToStaticMarkup(
      createElement(ReportFaultDialog, {
        equipment: { equipmentId: EQUIPMENT_ID, name: "Test Centrifuge" },
        onClose: () => {},
      }),
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain("Report a fault for Test Centrifuge");
    expect(
      [...html.matchAll(/type="radio" name="severity" value="([^"]+)"/g)].map((m) => m[1]),
    ).toEqual(["Minor", "Major", "Critical"]);
    expect(html).toMatch(/<label for="desc"[^>]*>Description<\/label>/);
    expect(html).toMatch(/<textarea[^>]*id="desc"/);
    expect(html).toContain(
      "Choose Critical only if the instrument is unsafe or unusable. Critical faults take the instrument offline and refund future bookings.",
    );
    expect(html).not.toContain("Describe the fault in at least 10 characters");
  });

  it("[TC-041][AC-041] the closed dialog renders nothing", () => {
    const html = renderToStaticMarkup(
      createElement(ReportFaultDialog, { equipment: null, onClose: () => {} }),
    );
    expect(html).toBe("");
  });
});
