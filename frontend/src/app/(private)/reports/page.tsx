import { Reports } from "@/components/reports";
import { createServerClient } from "@/utils/supabase/server";

export default async function ReportsPage() {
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

  // Only decides what the screen shows. The API enforces the role and words the refusal.
  const canRun = role === "Lab Manager" || role === "Auditor";

  return (
    <main className="app-main">
      <Reports canRun={canRun} />
    </main>
  );
}
