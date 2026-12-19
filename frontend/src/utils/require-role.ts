import { errorResponse, forbiddenRole, unauthenticated } from "./api-envelope";
import { createServerClient } from "./supabase/server";

export type UserRole = "Researcher" | "Lab Manager" | "Lab Technician" | "Auditor";

export interface AuthedUser {
  userId: string;
  role: UserRole;
}

export type RoleDecision = "allow" | "unauthenticated" | "forbidden";

/** Pure decision: 401 first (no role), then 403 if role is not in the allow list. */
export function decideRole(
  role: string | null | undefined,
  allowedRoles: readonly string[],
): RoleDecision {
  if (role === null || role === undefined) return "unauthenticated";
  return allowedRoles.includes(role) ? "allow" : "forbidden";
}

export type RequireRoleResult = { user: AuthedUser } | { response: Response };

export async function requireRole(allowedRoles: readonly UserRole[]): Promise<RequireRoleResult> {
  const supabase = await createServerClient();
  const { data: authData } = await supabase.auth.getUser();
  const authUser = authData?.user;
  if (!authUser) return { response: unauthenticated() };

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("user_id, role")
    .eq("auth_user_id", authUser.id)
    .maybeSingle();
  if (profileError) {
    return {
      response: errorResponse(500, "INTERNAL_ERROR", "The server could not complete the request"),
    };
  }

  const decision = decideRole(profile?.role, allowedRoles);
  if (decision === "unauthenticated") return { response: unauthenticated() };
  if (decision === "forbidden") return { response: forbiddenRole() };

  return { user: { userId: profile!.user_id as string, role: profile!.role as UserRole } };
}
