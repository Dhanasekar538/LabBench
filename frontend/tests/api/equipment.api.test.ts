import { beforeAll, describe, expect, it } from "vitest";
import { createServerClient } from "@supabase/ssr";

const BASE = process.env.API_BASE_URL ?? "http://localhost:3101";
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const PASSWORD = process.env.SEED_USER_PASSWORD!;

// Seed e-mail from LABBENCH_PACKAGE/seed/profiles.csv (synthetic).
const RESEARCHER_EMAIL = "rina.shah@labbench.test";

let cookie = "";

async function signIn(email: string): Promise<string> {
  const jar = new Map<string, string>();
  const supabase = createServerClient(URL_, KEY, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await supabase.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  return [...jar].map(([n, v]) => `${n}=${v}`).join("; ");
}

type Item = { equipmentId: string; name: string; category: string; status: string };

async function list(query = "", withCookie: string | undefined = cookie) {
  const res = await fetch(`${BASE}/api/equipment${query}`, {
    headers: withCookie ? { cookie: withCookie } : {},
  });
  const body = await res.json();
  // Rows created by other stories' tests (ids such as E-US008-01) are not seed rows.
  if (Array.isArray(body.data)) {
    body.data = body.data.filter((i: Item) => !i.equipmentId.includes("-US"));
  }
  return { res, body };
}

const ids = (body: { data: Item[] }) => body.data.map((i) => i.equipmentId);

const ALL_IDS = ["E-101", "E-102", "E-201", "E-202", "E-301", "E-302", "E-401", "E-402"];

beforeAll(async () => {
  expect(PASSWORD, "SEED_USER_PASSWORD must be set").toBeTruthy();
  cookie = await signIn(RESEARCHER_EMAIL);
});

describe("GET /api/equipment", () => {
  it("[TC-007][AC-007] status=Out of Service returns only E-302", async () => {
    const { res, body } = await list("?status=Out%20of%20Service");
    expect(res.status).toBe(200);
    expect(ids(body)).toEqual(["E-302"]);
    expect(body.data[0].status).toBe("Out of Service");
  });

  for (const term of ["laser", "LASER", "Laser"]) {
    it(`[TC-007][AC-007] q=${term} returns only E-402 (Laser Cutter), any case`, async () => {
      const { res, body } = await list(`?q=${term}`);
      expect(res.status).toBe(200);
      expect(ids(body)).toEqual(["E-402"]);
      expect(body.data[0].name).toBe("Laser Cutter");
    });
  }

  it("[TC-005][AC-005] unfiltered returns all eight seed items with name, category, location, credits, cert flag and status", async () => {
    const { res, body } = await list();
    expect(res.status).toBe(200);
    expect(ids(body)).toEqual(ALL_IDS);
    const e101 = body.data.find((i: Item) => i.equipmentId === "E-101");
    expect(e101).toMatchObject({
      name: "Confocal Microscope",
      category: "Imaging",
      location: "Room B12",
      creditsPerSlot: 6,
      requiresCert: true,
      status: "Available",
    });
    const e302 = body.data.find((i: Item) => i.equipmentId === "E-302");
    expect(e302).toMatchObject({ requiresCert: false, status: "Out of Service" });
  });

  it("[TC-006][AC-006] category=Imaging returns only E-101 and E-102", async () => {
    const { res, body } = await list("?category=Imaging");
    expect(res.status).toBe(200);
    expect(ids(body).sort()).toEqual(["E-101", "E-102"]);
  });

  it("[TC-008][AC-008] category=Imaging with q=laser returns an empty list", async () => {
    const { res, body } = await list("?category=Imaging&q=laser");
    expect(res.status).toBe(200);
    expect(body.data).toEqual([]);
  });

  it("[TC-005][AC-005] response carries X-Request-Id equal to meta.requestId", async () => {
    const { res, body } = await list();
    const header = res.headers.get("x-request-id");
    expect(header).toBeTruthy();
    expect(body.meta.requestId).toBe(header);
  });

  it("[TC-005][AC-005] body exposes no user ids or names", async () => {
    const { body } = await list();
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/U-0\d/);
    expect(text).not.toMatch(/auth_user_id|user_id|userId|owner/i);
    expect(text).not.toContain("Rina Shah");
    expect(text).not.toContain("@labbench.test");
  });

  it("[TC-005][AC-005] no session returns 401 UNAUTHENTICATED envelope", async () => {
    const { res, body } = await list("", "");
    expect(res.status).toBe(401);
    expect(body.error.code).toBe("UNAUTHENTICATED");
    expect(body.meta.requestId).toBe(res.headers.get("x-request-id"));
  });

  it("[TC-007][AC-007] invalid status returns 400 VALIDATION_ERROR envelope", async () => {
    const { res, body } = await list("?status=Broken");
    expect(res.status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.meta.requestId).toBeTruthy();
    expect(body.meta.requestId).toBe(res.headers.get("x-request-id"));
  });
});
