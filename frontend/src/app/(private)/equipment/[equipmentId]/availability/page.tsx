import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { AvailabilityView } from "@/components/availability";
import { BOOKING_WINDOW_DAYS } from "@/utils/availability-query";
import { getNow } from "@/utils/clock";
import { listEquipment } from "@/utils/equipment-service";

const DAY_MS = 24 * 60 * 60 * 1000;

export default async function AvailabilityPage({
  params,
}: {
  params: Promise<{ equipmentId: string }>;
}) {
  const { equipmentId } = await params;
  const equipment = (await listEquipment({})).find((e) => e.equipmentId === equipmentId);
  if (!equipment) notFound();

  // "Today" comes from the injectable clock (honours X-Test-Now outside production).
  const now = getNow(new Request("http://localhost", { headers: await headers() }));
  const today = now.toISOString().slice(0, 10);
  const maxDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) +
      BOOKING_WINDOW_DAYS * DAY_MS,
  )
    .toISOString()
    .slice(0, 10);

  return (
    <main className="app-main">
      <AvailabilityView
        equipmentId={equipment.equipmentId}
        equipmentName={equipment.name}
        today={today}
        maxDate={maxDate}
      />
    </main>
  );
}
