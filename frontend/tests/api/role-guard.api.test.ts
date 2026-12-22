import { beforeAll, describe, expect, it } from "vitest";
import { createServerClient } from "@supabase/ssr";

const BASE = process.env.API_BASE_URL ?? "http://localhost:3101";
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const PASSWORD = process.env.SEED_USER_PASSWORD!;

// Seed e-mails from LABBENCH_PACKAGE/seed/profiles.csv
const USERS = {
  Researcher: { id: "U-01", email: "rina.shah@labbench.test" },
  "Lab Manager": { id: "U-04", email: "marcus.odum@labbench.test" },
  "Lab Technician": { id: "U-05", email: "tessa.wu@labbench.test" },
  Auditor: { id: "U-06", email: "ivan.petrov@labbench.test" },
} as const;
type Role = keyof typeof USERS;

type Session = { cookie: string; count: () => Promise<number> };
const sessions = {} as Record<Role, Session>;

async function signIn(email: string): Promise<Session> {
  const jar = new Map<string, string>();
  const supabase = createServerClient(URL_, KEY, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await supabase.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  const cookie = [...jar].map(([n, v]) => `${n}=${v}`).join("; ");
  // Only table that exists in this story is profiles; count rows visible to this session.
  const count = async () => {
    const r = await supabase
      .from("profiles")
      .select("auth_user_id", { count: "exact", head: true });
    if (r.error) throw new Error(r.error.message);
    return r.count ?? 0;
  };
  return { cookie, count };
}

const ROUTES = [
  {
    name: "POST /api/bookings",
    method: "POST",
    path: "/api/bookings",
    // LAB-5: POST /bookings is implemented and Researcher-only (FORBIDDEN_ROLE for everyone else).
    allowed: ["Researcher"],
  },
  {
    name: "POST /api/equipment/{id}/faults",
    method: "POST",
    path: "/api/equipment/E-101/faults",
    allowed: ["Researcher", "Lab Manager", "Lab Technician"],
  },
  {
    name: "PATCH /api/tickets/{id}/status",
    method: "PATCH",
    path: "/api/tickets/T-1/status",
    allowed: ["Lab Technician", "Lab Manager"],
  },
] as const;
const ROLES = Object.keys(USERS) as Role[];

async function call(route: (typeof ROUTES)[number], cookie?: string) {
  const res = await fetch(`${BASE}${route.path}`, {
    method: route.method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify({}),
  });
  const body = await res.json();
  return { res, body };
}

function expectEnvelope(
  res: Response,
  body: { error: { code: string }; meta: { requestId: string } },
  status: number,
  code: string,
) {
  expect(res.status).toBe(status);
  expect(body.error.code).toBe(code);
  const header = res.headers.get("x-request-id");
  expect(header).toBeTruthy();
  expect(body.meta.requestId).toBeTruthy();
  expect(body.meta.requestId).toBe(header);
}

beforeAll(async () => {
  expect(PASSWORD, "SEED_USER_PASSWORD must be set").toBeTruthy();
  for (const role of ROLES) sessions[role] = await signIn(USERS[role].email);
});

describe("role matrix (BR-013)", () => {
  for (const route of ROUTES) {
    for (const role of ROLES) {
      const allowed = (route.allowed as readonly string[]).includes(role);
      const isAuditor = role === "Auditor";
      const isTechPostBookings = role === "Lab Technician" && route.path === "/api/bookings";
      // TC-003/AC-003: Auditor on all three routes. TC-004/AC-004: Technician on POST /bookings.
      const tag = isAuditor
        ? "[TC-003][AC-003]"
        : isTechPostBookings
          ? "[TC-004][AC-004]"
          : "[TC-003][AC-003]";
      // LAB-8: the faults route is implemented, so an empty body is a 400 there too.
      const implemented = route.path === "/api/bookings" || route.path.endsWith("/faults");
      const expectation = allowed
        ? implemented
          ? "400 VALIDATION_ERROR"
          : "501 NOT_IMPLEMENTED"
        : "403 FORBIDDEN_ROLE";
      it(`${tag} ${role} ${route.name} -> ${expectation}, X-Request-Id matches meta.requestId, no row written`, async () => {
        const s = sessions[role];
        const before = await s.count();
        const { res, body } = await call(route, s.cookie);
        if (allowed && implemented) expectEnvelope(res, body, 400, "VALIDATION_ERROR");
        else if (allowed) expectEnvelope(res, body, 501, "NOT_IMPLEMENTED");
        else expectEnvelope(res, body, 403, "FORBIDDEN_ROLE");
        const after = await s.count();
        expect(after).toBe(before);
      });
    }

    it(`[TC-003][AC-003] no session ${route.name} -> 401 UNAUTHENTICATED, X-Request-Id matches meta.requestId`, async () => {
      const { res, body } = await call(route);
      expectEnvelope(res, body, 401, "UNAUTHENTICATED");
    });
  }
});
