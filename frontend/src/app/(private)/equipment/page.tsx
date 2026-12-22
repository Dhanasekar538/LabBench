import { EquipmentList } from "@/components/equipment";
import { equipmentQuerySchema, type EquipmentQuery } from "@/utils/equipment-query";
import { listEquipment } from "@/utils/equipment-service";
import { createServerClient } from "@/utils/supabase/server";

type SearchParams = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function EquipmentPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const raw = await searchParams;
  // Keep every valid field and drop only the invalid ones, so the list
  // matches the URL as far as it is valid.
  const filters: EquipmentQuery = {};
  for (const key of ["category", "status", "q"] as const) {
    const field = equipmentQuerySchema.shape[key].safeParse(firstValue(raw[key]));
    if (field.success && field.data !== undefined) {
      Object.assign(filters, { [key]: field.data });
    }
  }
  const equipment = await listEquipment(filters);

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
  // Every role but Auditor may report a fault; an unknown role may not.
  const canReportFault = role !== "" && role !== "Auditor";

  return (
    <main className="app-main">
      <h1 style={{ marginTop: 0 }}>Equipment</h1>
      <EquipmentList equipment={equipment} filters={filters} canReportFault={canReportFault} />
    </main>
  );
}
