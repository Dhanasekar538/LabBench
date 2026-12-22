"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { ReportFaultDialog, type FaultTarget } from "@/components/equipment/report-fault-dialog";
import { AUTHENTICATED_PATH } from "@/utils/routes";
import { EQUIPMENT_CATEGORIES, EQUIPMENT_STATUSES } from "@/utils/equipment-query";
import type { Equipment } from "@/types/equipment-type";

const SEARCH_DEBOUNCE_MS = 300;
const ALL = "";

export interface EquipmentFilters {
  category?: string;
  status?: string;
  q?: string;
}

interface EquipmentListProps {
  equipment: Equipment[];
  filters: EquipmentFilters;
  /** False disables "Report fault" (Auditor). The API role guard is the real check. */
  canReportFault?: boolean;
}

const styles: Record<string, CSSProperties> = {
  bar: { display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-end", margin: "0 0 16px" },
  field: { display: "flex", flexDirection: "column", gap: 4, fontWeight: 600 },
  control: { padding: "8px 10px", font: "inherit", border: "1px solid #c3ccd8", borderRadius: 8 },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 },
  item: { border: "1px solid #c3ccd8", borderRadius: 8, padding: 16 },
  badges: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 },
  empty: { padding: 24, textAlign: "center" },
  button: {
    marginTop: 12,
    padding: "8px 16px",
    font: "inherit",
    fontWeight: 600,
    border: "1px solid #1d4ed8",
    borderRadius: 8,
    background: "#fff",
    color: "#1d4ed8",
    cursor: "pointer",
  },
  actions: { display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center", marginTop: 12 },
  reportDisabled: { opacity: 0.55, cursor: "not-allowed" },
};

export function EquipmentList({ equipment, filters, canReportFault = false }: EquipmentListProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [search, setSearch] = useState(filters.q ?? "");
  const [syncedQ, setSyncedQ] = useState(filters.q);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [reporting, setReporting] = useState<FaultTarget | null>(null);

  if (syncedQ !== filters.q) {
    setSyncedQ(filters.q);
    setSearch(filters.q ?? "");
  }

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function update(next: EquipmentFilters) {
    const params = new URLSearchParams();
    if (next.category) params.set("category", next.category);
    if (next.status) params.set("status", next.status);
    if (next.q && next.q.trim()) params.set("q", next.q.trim());
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  }

  function onSearchChange(value: string) {
    setSearch(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => update({ ...filters, q: value }), SEARCH_DEBOUNCE_MS);
  }

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (timer.current) clearTimeout(timer.current);
    update({ ...filters, q: search });
  }

  function clearFilters() {
    if (timer.current) clearTimeout(timer.current);
    setSearch("");
    router.replace(pathname);
  }

  return (
    <section>
      <ReportFaultDialog equipment={reporting} onClose={() => setReporting(null)} />
      <div role="search" aria-label="Equipment filters" style={styles.bar}>
        <label style={styles.field}>
          Category
          <select
            name="category"
            value={filters.category ?? ALL}
            onChange={(e) => update({ ...filters, category: e.target.value })}
            style={styles.control}
          >
            <option value={ALL}>All</option>
            {EQUIPMENT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label style={styles.field}>
          Status
          <select
            name="status"
            value={filters.status ?? ALL}
            onChange={(e) => update({ ...filters, status: e.target.value })}
            style={styles.control}
          >
            <option value={ALL}>All</option>
            {EQUIPMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label style={styles.field}>
          Search by name
          <input
            name="q"
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={onSearchKey}
            style={styles.control}
          />
        </label>
      </div>

      {equipment.length === 0 ? (
        <div role="status" style={styles.empty}>
          <p>No equipment matches your filters</p>
          <button type="button" onClick={clearFilters} style={styles.button}>
            Clear filters
          </button>
        </div>
      ) : (
        <ul aria-label="Equipment list" style={styles.list}>
          {equipment.map((item) => (
            <li key={item.equipmentId} data-equipment-id={item.equipmentId} style={styles.item}>
              <h2 style={{ margin: "0 0 4px", fontSize: "1.1rem" }}>{item.name}</h2>
              <div>{item.category}</div>
              <div>{item.location}</div>
              <div>{item.creditsPerSlot} credits per 30 min</div>
              <div style={styles.badges}>
                <Badge>Status: {item.status}</Badge>
                {item.requiresCert && <Badge>Certification required</Badge>}
              </div>
              <div style={styles.actions}>
                <Link
                  href={`${AUTHENTICATED_PATH.EQUIPMENT}/${encodeURIComponent(item.equipmentId)}/availability`}
                  aria-label={`Availability for ${item.name}`}
                  style={{ color: "#1d4ed8", fontWeight: 600 }}
                >
                  Availability
                </Link>
                <button
                  type="button"
                  disabled={!canReportFault}
                  aria-label={`Report fault for ${item.name}`}
                  onClick={(e) =>
                    setReporting({
                      equipmentId: item.equipmentId,
                      name: item.name,
                      opener: e.currentTarget,
                    })
                  }
                  style={{
                    ...styles.button,
                    marginTop: 0,
                    ...(canReportFault ? {} : styles.reportDisabled),
                  }}
                >
                  Report fault
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
