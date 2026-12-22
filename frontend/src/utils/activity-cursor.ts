import { z } from "zod";

/** The last row of a page: `at` and `id` exactly as stored, so no precision is lost. */
export interface ActivityCursor {
  at: string;
  id: string;
}

// The decoded values go into a query filter, so both are validated strictly.
const cursorSchema = z.object({
  at: z.iso.datetime({ offset: true }),
  id: z.guid(),
});

export function encodeActivityCursor({ at, id }: ActivityCursor): string {
  return Buffer.from(JSON.stringify({ at, id }), "utf8").toString("base64url");
}

/** null when the text does not decode to a timestamp and a uuid. */
export function decodeActivityCursor(cursor: string): ActivityCursor | null {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const parsed = cursorSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
