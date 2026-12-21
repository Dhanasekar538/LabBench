import { Credits } from "@/components/credits";
import { createServerClient } from "@/utils/supabase/server";

export default async function CreditsPage() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let role = "";
  let ownGroupId: string | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, group_id")
      .eq("auth_user_id", user.id)
      .maybeSingle();
    role = profile?.role ?? "";
    ownGroupId = profile?.group_id ?? null;
  }

  // Lab Manager and Auditor pick any group; a Researcher is fixed to their own group.
  const fixedGroupId = role === "Researcher" ? ownGroupId : null;

  return (
    <main className="app-main">
      <Credits fixedGroupId={fixedGroupId} />
    </main>
  );
}
