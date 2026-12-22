import { beforeEach, describe, expect, it, vi } from "vitest";

const rpcMock = vi.fn();
const profileMock = vi.fn();

vi.mock("@/utils/supabase/service", () => ({
  createServiceClient: () => ({ rpc: (...args: unknown[]) => rpcMock(...args) }),
}));

vi.mock("@/utils/supabase/server", () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "auth-US009-mock" } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => profileMock() }) }) }),
  }),
}));

import { PATCH } from "@/app/api/tickets/[ticketId]/status/route";
import type { TicketStatus } from "@/types/ticket-type";
import { checkTicketTransition, nextTicketStatus } from "@/utils/ticket-rules";

const NOW = "2026-03-02T08:00:00.000Z";
const TICKET_ID = "T-US009-01";
const ACTOR = "U-US009-01";

describe("ticket lifecycle rules", () => {
  it("[TC-042][AC-042] Reported to Triaged to InRepair to Resolved, each step records actor and time", () => {
    const moves: [TicketStatus, TicketStatus, string][] = [
      ["Reported", "Triaged", "2026-03-02T08:00:00.000Z"],
      ["Triaged", "InRepair", "2026-03-02T09:00:00.000Z"],
      ["InRepair", "Resolved", "2026-03-02T10:00:00.000Z"],
    ];
    for (const [from, to, at] of moves) {
      expect(checkTicketTransition(from, to, ACTOR, new Date(at))).toEqual({
        ok: true,
        step: { from, to, actorId: ACTOR, at },
      });
    }
  });

  it.each<[TicketStatus, TicketStatus]>([
    ["Reported", "Resolved"],
    ["Reported", "InRepair"],
    ["Triaged", "Resolved"],
    ["Triaged", "Reported"],
    ["InRepair", "Triaged"],
    ["Reported", "Reported"],
    ["InRepair", "InRepair"],
  ])("[TC-042][AC-042] %s to %s is INVALID_TRANSITION", (from, to) => {
    expect(checkTicketTransition(from, to, ACTOR, new Date(NOW))).toEqual({
      ok: false,
      code: "INVALID_TRANSITION",
    });
  });

  it.each<TicketStatus>(["Reported", "Triaged", "InRepair", "Resolved"])(
    "[TC-044][AC-044] a Resolved ticket cannot move to %s (TICKET_CLOSED)",
    (to) => {
      expect(checkTicketTransition("Resolved", to, ACTOR, new Date(NOW))).toEqual({
        ok: false,
        code: "TICKET_CLOSED",
      });
    },
  );

  it("[TC-042][AC-042] the next status is one step forward, and Resolved has none", () => {
    expect(nextTicketStatus("Reported")).toBe("Triaged");
    expect(nextTicketStatus("Triaged")).toBe("InRepair");
    expect(nextTicketStatus("InRepair")).toBe("Resolved");
    expect(nextTicketStatus("Resolved")).toBeNull();
  });
});

function signedInAs(role: string): void {
  profileMock.mockResolvedValue({ data: { user_id: ACTOR, role }, error: null });
}

async function advance(status: string, ifMatch = "1") {
  const request = new Request(`http://localhost/api/tickets/${TICKET_ID}/status`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      "If-Match": ifMatch,
      "X-Test-Now": "2026-03-02T08:00:00Z",
    },
    body: JSON.stringify({ status }),
  });
  const res = await PATCH(request, { params: Promise.resolve({ ticketId: TICKET_ID }) });
  const body = await res.json();
  expect(res.headers.get("X-Request-Id")).toBeTruthy();
  expect(body.meta.requestId).toBe(res.headers.get("X-Request-Id"));
  return { status: res.status, body };
}

const refused = (message: string) => ({ data: null, error: { code: "P0001", message } });

describe("PATCH /tickets/{ticketId}/status (DB mocked)", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    profileMock.mockReset();
    signedInAs("Lab Technician");
  });

  it.each([
    ["Triaged", "1"],
    ["InRepair", "2"],
    ["Resolved", "3"],
  ])(
    "[TC-042][AC-042] a step to %s sends the signed-in actor and the clock time to the database",
    async (to, version) => {
      rpcMock.mockResolvedValue({
        data: {
          ticket: {
            ticketId: TICKET_ID,
            status: to,
            version: Number(version) + 1,
            createdAt: "2026-03-02T08:00:00+00:00",
            updatedAt: "2026-03-02T08:00:00+00:00",
            history: [{ to, actorId: ACTOR, at: "2026-03-02T08:00:00+00:00" }],
          },
          equipmentStatus: "Available",
        },
        error: null,
      });

      const { status, body } = await advance(to, version);

      expect(status).toBe(200);
      expect(body.data.ticket.status).toBe(to);
      expect(body.data.ticket.history).toEqual([{ to, actorId: ACTOR, at: NOW }]);
      expect(rpcMock).toHaveBeenCalledTimes(1);
      expect(rpcMock).toHaveBeenCalledWith("advance_ticket", {
        p_ticket_id: TICKET_ID,
        p_to_status: to,
        p_actor_id: ACTOR,
        p_actor_role: "Lab Technician",
        p_if_match: Number(version),
        p_now: NOW,
        p_request_id: body.meta.requestId,
      });
    },
  );

  it("[TC-042][AC-042] Reported to Resolved returns 409 INVALID_TRANSITION", async () => {
    rpcMock.mockResolvedValue(refused("INVALID_TRANSITION"));

    const { status, body } = await advance("Resolved");

    expect(status).toBe(409);
    expect(body.error.code).toBe("INVALID_TRANSITION");
    expect(body.error.message).toBe("Ticket can only move to the next status");
    expect(body.data).toBeUndefined();
  });

  it("[TC-044][AC-044] a technician changing a Resolved ticket gets 409 TICKET_CLOSED", async () => {
    rpcMock.mockResolvedValue(refused("TICKET_CLOSED"));

    const { status, body } = await advance("Resolved", "4");

    expect(status).toBe(409);
    expect(body.error.code).toBe("TICKET_CLOSED");
    expect(body.error.message).toBe("Ticket is resolved and cannot be changed");
  });

  it("[TC-044][AC-044] a stale If-Match returns 412 VERSION_MISMATCH", async () => {
    rpcMock.mockResolvedValue(refused("VERSION_MISMATCH"));

    const { status, body } = await advance("Triaged", "99");

    expect(status).toBe(412);
    expect(body.error.code).toBe("VERSION_MISMATCH");
  });

  it.each(["Researcher", "Lab Manager", "Auditor"])(
    "[TC-044][AC-044] a %s gets 403 FORBIDDEN_ROLE and the database is not called",
    async (role) => {
      signedInAs(role);

      const { status, body } = await advance("Triaged");

      expect(status).toBe(403);
      expect(body.error.code).toBe("FORBIDDEN_ROLE");
      expect(rpcMock).not.toHaveBeenCalled();
    },
  );
});
