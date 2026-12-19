import { describe, expect, it, vi, beforeEach } from "vitest";
import { decideRole, requireRole } from "@/utils/require-role";
import {
  errorResponse,
  forbiddenRole,
  notImplemented,
  successResponse,
  unauthenticated,
} from "@/utils/api-envelope";
import { AUTHENTICATED_PATH, PUBLIC_PATH } from "@/utils/routes";

const state: {
  user: { id: string } | null;
  profile: { user_id: string; role: string } | null;
  profileError: { message: string } | null;
} = {
  user: null,
  profile: null,
  profileError: null,
};

vi.mock("@/utils/supabase/server", () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: state.profile, error: state.profileError }),
        }),
      }),
    }),
  }),
}));

const BOOKING_ROLES = ["Researcher", "Lab Manager"] as const;

describe("routes", () => {
  it("[TC-001][AC-001] login is /login and equipment is /equipment", () => {
    expect(PUBLIC_PATH.LOGIN).toBe("/login");
    expect(AUTHENTICATED_PATH.EQUIPMENT).toBe("/equipment");
  });
});

describe("decideRole", () => {
  it("[TC-001][AC-001] missing role is unauthenticated (null and undefined)", () => {
    expect(decideRole(null, BOOKING_ROLES)).toBe("unauthenticated");
    expect(decideRole(undefined, BOOKING_ROLES)).toBe("unauthenticated");
  });

  it("[TC-003][AC-003] Auditor is forbidden for mutating routes", () => {
    expect(decideRole("Auditor", BOOKING_ROLES)).toBe("forbidden");
    expect(decideRole("Auditor", ["Researcher", "Lab Technician"])).toBe("forbidden");
  });

  it("[TC-004][AC-004] Lab Technician is forbidden for POST /bookings roles", () => {
    expect(decideRole("Lab Technician", BOOKING_ROLES)).toBe("forbidden");
  });

  it("[TC-002][AC-002] Researcher is allowed when in the allow list", () => {
    expect(decideRole("Researcher", BOOKING_ROLES)).toBe("allow");
  });

  it("[TC-003][AC-003] empty allow list forbids everyone with a role", () => {
    expect(decideRole("Researcher", [])).toBe("forbidden");
  });
});

describe("api envelope", () => {
  it("[TC-003][AC-003] forbiddenRole returns 403 FORBIDDEN_ROLE envelope with X-Request-Id", async () => {
    const res = forbiddenRole("req-1");
    expect(res.status).toBe(403);
    expect(res.headers.get("X-Request-Id")).toBe("req-1");
    expect(await res.json()).toEqual({
      error: {
        code: "FORBIDDEN_ROLE",
        message: "Your role is not allowed to do this",
        details: {},
      },
      meta: { requestId: "req-1" },
    });
  });

  it("[TC-001][AC-001] unauthenticated returns 401 UNAUTHENTICATED envelope", async () => {
    const res = unauthenticated("req-2");
    expect(res.status).toBe(401);
    expect(res.headers.get("X-Request-Id")).toBe("req-2");
    expect(await res.json()).toEqual({
      error: { code: "UNAUTHENTICATED", message: "Authentication is required", details: {} },
      meta: { requestId: "req-2" },
    });
  });

  it("[TC-004][AC-004] notImplemented returns 501 NOT_IMPLEMENTED envelope", async () => {
    const res = notImplemented("req-3");
    expect(res.status).toBe(501);
    expect(await res.json()).toEqual({
      error: {
        code: "NOT_IMPLEMENTED",
        message: "This operation is not implemented yet",
        details: {},
      },
      meta: { requestId: "req-3" },
    });
  });

  it("[TC-003][AC-003] generated request id matches header and meta.requestId", async () => {
    const res = forbiddenRole();
    const header = res.headers.get("X-Request-Id");
    expect(header).toMatch(/^[0-9a-f-]{36}$/);
    expect((await res.json()).meta.requestId).toBe(header);
  });

  it("[TC-002][AC-002] successResponse wraps data with meta.requestId and header", async () => {
    const res = successResponse({ a: 1 }, 201, "req-4");
    expect(res.status).toBe(201);
    expect(res.headers.get("X-Request-Id")).toBe("req-4");
    expect(await res.json()).toEqual({ data: { a: 1 }, meta: { requestId: "req-4" } });
  });

  it("[TC-003][AC-003] errorResponse keeps custom details", async () => {
    const res = errorResponse(400, "X", "m", { f: "v" }, "req-5");
    expect((await res.json()).error.details).toEqual({ f: "v" });
  });
});

describe("requireRole (mocked Supabase)", () => {
  beforeEach(() => {
    state.user = null;
    state.profile = null;
    state.profileError = null;
  });

  it("[TC-001][AC-001] no session returns 401 response", async () => {
    const r = await requireRole(["Researcher"]);
    expect("response" in r && r.response.status).toBe(401);
  });

  it("[TC-003][AC-003] Auditor session returns 403 FORBIDDEN_ROLE", async () => {
    state.user = { id: "a" };
    state.profile = { user_id: "U-06", role: "Auditor" };
    const r = await requireRole(["Researcher", "Lab Manager"]);
    expect("response" in r).toBe(true);
    if ("response" in r) {
      expect(r.response.status).toBe(403);
      expect((await r.response.json()).error.code).toBe("FORBIDDEN_ROLE");
    }
  });

  it("[TC-004][AC-004] Lab Technician session returns 403 for bookings", async () => {
    state.user = { id: "t" };
    state.profile = { user_id: "U-05", role: "Lab Technician" };
    const r = await requireRole(["Researcher", "Lab Manager"]);
    expect("response" in r && r.response.status).toBe(403);
  });

  it("[TC-002][AC-002] Researcher session is allowed and returns user", async () => {
    state.user = { id: "r" };
    state.profile = { user_id: "U-01", role: "Researcher" };
    const r = await requireRole(["Researcher"]);
    expect(r).toEqual({ user: { userId: "U-01", role: "Researcher" } });
  });

  it("[TC-001][AC-001] session without profile returns 401", async () => {
    state.user = { id: "x" };
    const r = await requireRole(["Researcher"]);
    expect("response" in r && r.response.status).toBe(401);
  });

  it("[TC-001][AC-001] no profile row and no error still returns 401 UNAUTHENTICATED", async () => {
    state.user = { id: "x" };
    state.profile = null;
    state.profileError = null;
    const r = await requireRole(["Researcher"]);
    expect("response" in r).toBe(true);
    if ("response" in r) {
      expect(r.response.status).toBe(401);
      const body = await r.response.json();
      expect(body.error.code).toBe("UNAUTHENTICATED");
      expect(body.error.message).toBe("Authentication is required");
    }
  });

  it("[TC-003][AC-003] profiles query error returns 500 INTERNAL_ERROR with matching request id", async () => {
    state.user = { id: "x" };
    state.profile = null;
    state.profileError = { message: "db down" };
    const r = await requireRole(["Researcher"]);
    expect("response" in r).toBe(true);
    if ("response" in r) {
      expect(r.response.status).toBe(500);
      const header = r.response.headers.get("X-Request-Id");
      expect(header).toMatch(/^[0-9a-f-]{36}$/);
      const body = await r.response.json();
      expect(body.error.code).toBe("INTERNAL_ERROR");
      expect(body.error.message).toBe("The server could not complete the request");
      expect(body.meta.requestId).toBe(header);
    }
  });
});
