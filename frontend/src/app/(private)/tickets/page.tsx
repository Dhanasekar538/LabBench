import { TicketBoard } from "@/components/tickets";
import { createServerClient } from "@/utils/supabase/server";

/** The same roles GET /api/tickets allows. */
const BOARD_ROLES = ["Lab Technician", "Lab Manager", "Auditor"];

export default async function TicketsPage() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let role = "";
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("auth_user_id", user.id)
      .maybeSingle();
    role = profile?.role ?? "";
  }

  return (
    <main className="app-main">
      <h1 style={{ marginTop: 0 }}>Maintenance tickets</h1>
      {BOARD_ROLES.includes(role) ? (
        <TicketBoard canAdvance={role === "Lab Technician"} />
      ) : (
        <p>You are not allowed to view maintenance tickets.</p>
      )}
    </main>
  );
}
