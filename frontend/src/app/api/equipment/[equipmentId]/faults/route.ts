import { notImplemented } from "@/utils/api-envelope";
import { requireRole } from "@/utils/require-role";

// BR-013 stub: role guard only. Later stories add the real logic and activity_log.
export async function POST() {
  const guard = await requireRole(["Researcher", "Lab Manager", "Lab Technician"]);
  if ("response" in guard) return guard.response;
  return notImplemented();
}
