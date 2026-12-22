import type { ActivityFeed } from "../types/activity-type";
import { encodeActivityCursor, type ActivityCursor } from "./activity-cursor";
import { createServiceClient } from "./supabase/service";

const PAGE_SIZE = 20;

// actor_id is deliberately not read: the feed shows the actor's role only.
const ACTIVITY_COLUMNS = "id, at, actor_role, action, entity_type, entity_id, request_id";

interface ActivityRow {
  id: string;
  at: string;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  request_id: string | null;
}

/** One page of activity_log, newest first by at then id. Reads only; writes nothing. */
export async function getActivityFeed(after: ActivityCursor | null): Promise<ActivityFeed> {
  let query = createServiceClient().from("activity_log").select(ACTIVITY_COLUMNS);
  if (after) {
    query = query.or(`at.lt."${after.at}",and(at.eq."${after.at}",id.lt."${after.id}")`);
  }
  // One row more than a page shows whether a next page exists.
  const { data, error } = await query
    .order("at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as ActivityRow[];
  const page = rows.slice(0, PAGE_SIZE);
  return {
    events: page.map((row) => ({
      id: row.id,
      at: new Date(row.at).toISOString(),
      actorRole: row.actor_role,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      requestId: row.request_id,
    })),
    nextCursor: rows.length > PAGE_SIZE ? encodeActivityCursor(page[PAGE_SIZE - 1]) : null,
  };
}
