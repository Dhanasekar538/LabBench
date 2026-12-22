import { ActivityLog } from "@/components/activity";

/** GET /api/activity enforces the role; other roles see its 403 message here. */
export default function ActivityPage() {
  return (
    <main className="app-main">
      <h1 style={{ marginTop: 0 }}>Activity</h1>
      <ActivityLog />
    </main>
  );
}
