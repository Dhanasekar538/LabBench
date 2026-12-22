import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: [string, unknown[]][] = [];
let stored: Record<string, unknown>[] = [];

vi.mock("@/utils/supabase/service", () => ({
  createServiceClient: () => {
    const builder: Record<string, unknown> = {};
    for (const method of ["from", "select", "or", "order"]) {
      builder[method] = (...args: unknown[]) => {
        calls.push([method, args]);
        return builder;
      };
    }
    builder.limit = (count: number) => {
      calls.push(["limit", [count]]);
      return Promise.resolve({ data: stored.slice(0, count), error: null });
    };
    return builder;
  },
}));

import { decodeActivityCursor, encodeActivityCursor } from "@/utils/activity-cursor";
import { getActivityFeed } from "@/utils/activity-service";

const ID = "00000000-0000-4000-8000-000000110001";
const AT = "2026-03-02T08:00:00.123456+00:00";

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

// Already newest first, as the database returns them.
function makeRows(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(110100 - i).padStart(12, "0")}`,
    at: `2026-03-02T07:${String(59 - i).padStart(2, "0")}:00+00:00`,
    actor_role: i === 0 ? null : "Researcher",
    action: "booking.create",
    entity_type: "booking",
    entity_id: `BK-US011-${String(i + 1).padStart(2, "0")}`,
    request_id: `req-us011-${i + 1}`,
  }));
}

beforeEach(() => {
  calls.length = 0;
  stored = [];
});

describe("activity cursor", () => {
  it("[TC-054][AC-054] round-trips at and id exactly as stored, keeping microseconds", () => {
    expect(decodeActivityCursor(encodeActivityCursor({ at: AT, id: ID }))).toEqual({
      at: AT,
      id: ID,
    });
  });

  it.each([
    ["empty", ""],
    ["not base64 JSON", "not-a-cursor"],
    ["a missing id", encode({ at: AT })],
    ["a bad timestamp", encode({ at: "yesterday", id: ID })],
    ["a filter injection in id", encode({ at: AT, id: `${ID}),id.not.is.null` })],
  ])("[TC-054][AC-054] rejects a cursor that is %s", (_label, cursor) => {
    expect(decodeActivityCursor(cursor)).toBeNull();
  });
});

describe("activity feed page", () => {
  it("[TC-054][AC-054] returns 20 events with actor role, action, entity and requestId, newest first, plus a cursor to the 20th", async () => {
    stored = makeRows(21);
    const feed = await getActivityFeed(null);

    expect(feed.events).toHaveLength(20);
    expect(feed.events[1]).toEqual({
      id: stored[1].id,
      at: "2026-03-02T07:58:00.000Z",
      actorRole: "Researcher",
      action: "booking.create",
      entityType: "booking",
      entityId: "BK-US011-02",
      requestId: "req-us011-2",
    });
    expect(feed.events[0].actorRole).toBeNull();
    expect(decodeActivityCursor(feed.nextCursor!)).toEqual({
      at: stored[19].at,
      id: stored[19].id,
    });
    expect(calls.filter(([method]) => method === "order").map(([, args]) => args)).toEqual([
      ["at", { ascending: false }],
      ["id", { ascending: false }],
    ]);
    expect(calls).toContainEqual(["limit", [21]]);
  });

  it("[TC-054][AC-054] has a null cursor when exactly 20 events remain", async () => {
    stored = makeRows(20);
    const feed = await getActivityFeed(null);
    expect(feed.events).toHaveLength(20);
    expect(feed.nextCursor).toBeNull();
  });

  it("[TC-054][AC-054] continues strictly after the cursor row and never selects actor_id", async () => {
    await getActivityFeed({ at: AT, id: ID });
    expect(calls).toContainEqual(["or", [`at.lt."${AT}",and(at.eq."${AT}",id.lt."${ID}")`]]);
    const columns = String(calls.find(([method]) => method === "select")![1][0]);
    expect(columns).not.toContain("actor_id");
  });
});
