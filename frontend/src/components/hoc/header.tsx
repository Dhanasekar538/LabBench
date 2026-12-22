import Link from "next/link";
import { createServerClient } from "@/utils/supabase/server";
import { AUTHENTICATED_PATH } from "@/utils/routes";

const TICKET_BOARD_ROLES = ["Lab Technician", "Lab Manager", "Auditor"];
const OVERSIGHT_ROLES = ["Lab Manager", "Auditor"];

export default async function Header() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let displayName = "";
  let role = "";

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name, role")
      .eq("auth_user_id", user.id)
      .maybeSingle();
    displayName = profile?.display_name ?? "";
    role = profile?.role ?? "";
  }

  return (
    <header
      className="app-header"
      style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "space-between",
        alignItems: "center",
        gap: 8,
        background: "#10203a",
        color: "#fff",
      }}
    >
      <span style={{ fontWeight: 700 }}>LabBench</span>
      <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
        {user ? (
          <Link
            href={AUTHENTICATED_PATH.BOOKINGS}
            style={{ color: "#fff", textDecoration: "underline" }}
          >
            My bookings
          </Link>
        ) : null}
        {user ? (
          <Link
            href={AUTHENTICATED_PATH.CREDITS}
            style={{ color: "#fff", textDecoration: "underline" }}
          >
            Credits
          </Link>
        ) : null}
        {TICKET_BOARD_ROLES.includes(role) ? (
          <Link
            href={AUTHENTICATED_PATH.TICKETS}
            style={{ color: "#fff", textDecoration: "underline" }}
          >
            Tickets
          </Link>
        ) : null}
        {OVERSIGHT_ROLES.includes(role) ? (
          <Link
            href={AUTHENTICATED_PATH.REPORTS}
            style={{ color: "#fff", textDecoration: "underline" }}
          >
            Reports
          </Link>
        ) : null}
        {OVERSIGHT_ROLES.includes(role) ? (
          <Link
            href={AUTHENTICATED_PATH.ACTIVITY}
            style={{ color: "#fff", textDecoration: "underline" }}
          >
            Activity
          </Link>
        ) : null}
        <span className="sr-only">Signed in as </span>
        <span data-testid="header-display-name">{displayName}</span>
        <span className="sr-only">Role: </span>
        <span
          data-testid="header-role"
          style={{
            padding: "2px 10px",
            border: "1px solid #fff",
            borderRadius: 999,
            fontSize: "0.85rem",
          }}
        >
          {role}
        </span>
      </div>
    </header>
  );
}
