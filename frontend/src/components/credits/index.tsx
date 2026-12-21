"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Badge } from "@/components/ui/badge";
import type { CreditsResponse } from "@/types/credits-type";

const GROUP_CODES = ["G-BIO", "G-CHEM", "G-PHYS"] as const;
const PERIOD_COUNT = 6;

type Outcome =
  | { key: string; kind: "ok"; data: CreditsResponse }
  | { key: string; kind: "error"; code: string; message: string; requestId: string };

const styles: Record<string, CSSProperties> = {
  controls: { display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 16 },
  label: { display: "flex", flexDirection: "column", gap: 4, fontWeight: 600 },
  select: {
    minWidth: 200,
    padding: 8,
    font: "inherit",
    border: "1px solid #c3ccd8",
    borderRadius: 8,
  },
  card: {
    border: "1px solid #c3ccd8",
    borderRadius: 8,
    padding: 16,
    marginBottom: 16,
    background: "#fff",
  },
  balance: { fontSize: "2rem", fontWeight: 700 },
  stats: { display: "flex", gap: 24, flexWrap: "wrap" },
  table: { width: "100%", borderCollapse: "collapse" },
  th: { textAlign: "left", padding: "8px 10px", borderBottom: "2px solid #c3ccd8" },
  td: { padding: "8px 10px", borderBottom: "1px solid #c3ccd8", whiteSpace: "nowrap" },
  num: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
  center: { textAlign: "center", padding: 24 },
  button: {
    padding: "8px 16px",
    font: "inherit",
    fontWeight: 600,
    border: "1px solid #1d4ed8",
    borderRadius: 8,
    background: "#fff",
    color: "#1d4ed8",
    cursor: "pointer",
  },
};

/** "2026-03-02T09:30:00.000Z" -> "2026-03-02 09:30 UTC" (never the browser zone). */
function utcStamp(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

/** The newest PERIOD_COUNT UTC months ending at `latest` (YYYY-MM), newest first. Pure arithmetic, no clock. */
function periodOptions(latest: string): string[] {
  const year = Number(latest.slice(0, 4));
  const month = Number(latest.slice(5, 7));
  const out: string[] = [];
  for (let i = 0; i < PERIOD_COUNT; i += 1) {
    const index = year * 12 + (month - 1) - i;
    const y = Math.floor(index / 12);
    const m = (index % 12) + 1;
    out.push(`${y}-${String(m).padStart(2, "0")}`);
  }
  return out;
}

function signed(amount: number): string {
  return amount > 0 ? `+${amount}` : String(amount);
}

function errorHeading(code: string): string {
  if (code === "FORBIDDEN_GROUP") return "You cannot view this group";
  if (code === "NOT_FOUND") return "Group not found";
  if (code === "VALIDATION_ERROR") return "That request was not valid";
  return "Credits could not be loaded";
}

export function Credits({ fixedGroupId }: { fixedGroupId: string | null }) {
  const [groupId, setGroupId] = useState<string>(fixedGroupId ?? GROUP_CODES[0]);
  // null = let the route default to the current UTC month.
  const [period, setPeriod] = useState<string | null>(null);
  const [latestPeriod, setLatestPeriod] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const requestKey = `${groupId}|${period ?? ""}|${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    const query = period ? `?period=${encodeURIComponent(period)}` : "";
    fetch(`/api/groups/${encodeURIComponent(groupId)}/credits${query}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as {
          data?: CreditsResponse;
          error?: { code: string; message: string };
          meta?: { requestId: string };
        } | null;
        if (res.ok && body?.data) {
          const data = body.data;
          setLatestPeriod((prev) => prev ?? data.period);
          setOutcome({ key: requestKey, kind: "ok", data });
        } else {
          setOutcome({
            key: requestKey,
            kind: "error",
            code: body?.error?.code ?? "INTERNAL_ERROR",
            message: body?.error?.message ?? "The server could not complete the request",
            requestId: body?.meta?.requestId ?? res.headers.get("X-Request-Id") ?? "",
          });
        }
      })
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setOutcome({
          key: requestKey,
          kind: "error",
          code: "NETWORK_ERROR",
          message: "The server could not be reached",
          requestId: "",
        });
      });
    return () => controller.abort();
  }, [groupId, period, requestKey]);

  const current = outcome && outcome.key === requestKey ? outcome : null;
  const selectedPeriod = period ?? latestPeriod ?? "";
  const options = latestPeriod ? periodOptions(latestPeriod) : [];
  if (selectedPeriod && !options.includes(selectedPeriod)) options.push(selectedPeriod);

  return (
    <section aria-label="Credits">
      <h1 style={{ marginTop: 0 }}>Credits</h1>
      <div style={styles.controls}>
        {fixedGroupId ? (
          <div>
            <span style={{ display: "block", fontWeight: 600, marginBottom: 4 }}>Group</span>
            <span
              data-testid="credits-group-fixed"
              style={{ ...styles.card, display: "inline-block", padding: "8px 10px", margin: 0 }}
            >
              {fixedGroupId} (your group)
            </span>
          </div>
        ) : (
          <label style={styles.label}>
            Group
            <select
              aria-label="Group"
              data-testid="credits-group"
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              style={styles.select}
            >
              {GROUP_CODES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
        )}
        <label style={styles.label}>
          Period (UTC month)
          <select
            aria-label="Period"
            data-testid="credits-period"
            value={selectedPeriod}
            disabled={options.length === 0}
            onChange={(e) => setPeriod(e.target.value)}
            style={styles.select}
          >
            {options.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!current && (
        <div style={styles.card} role="status" aria-busy="true" aria-live="polite">
          Loading credits...
        </div>
      )}

      {current?.kind === "error" && (
        <div role="alert" style={{ ...styles.card, ...styles.center, borderColor: "#a4161a" }}>
          <h2 style={{ marginTop: 0, color: "#a4161a" }}>{errorHeading(current.code)}</h2>
          <p>{current.message}</p>
          <p style={{ fontFamily: "monospace" }}>{current.code}</p>
          {current.requestId && (
            <p style={{ fontFamily: "monospace" }}>Request id: {current.requestId}</p>
          )}
          {current.code !== "FORBIDDEN_GROUP" && (
            <button type="button" style={styles.button} onClick={() => setAttempt((n) => n + 1)}>
              Retry
            </button>
          )}
        </div>
      )}

      {current?.kind === "ok" && (
        <>
          <div style={styles.card} role="status" aria-live="polite">
            <div
              data-testid="credits-balance"
              style={styles.balance}
              aria-label={`Balance ${current.data.balance} of ${current.data.allocated} credits`}
            >
              {current.data.balance}{" "}
              <small style={{ fontSize: "1rem", fontWeight: 400 }}>
                of {current.data.allocated}
              </small>
            </div>
            <div style={styles.stats}>
              <span>
                Allocated <b>{current.data.allocated}</b>
              </span>
              <span>
                Used <b>{current.data.used}</b>
              </span>
              <span>
                Balance <b>{current.data.balance}</b>
              </span>
              <span>
                Period <b>{current.data.period} (UTC)</b>
              </span>
            </div>
          </div>

          {current.data.entries.length === 0 ? (
            <div style={{ ...styles.card, ...styles.center }} role="status">
              <h2 style={{ marginTop: 0 }}>No credit movements</h2>
              <p>
                {current.data.groupId} has no ledger entries for {current.data.period} (UTC). Choose
                another period.
              </p>
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                style={styles.table}
                aria-label={`Credit ledger for ${current.data.groupId}, ${current.data.period}, newest first`}
              >
                <caption style={{ textAlign: "left", fontWeight: 600, padding: "8px 0" }}>
                  Ledger, newest first ({current.data.entries.length}{" "}
                  {current.data.entries.length === 1 ? "entry" : "entries"})
                </caption>
                <thead>
                  <tr>
                    <th scope="col" style={styles.th}>
                      Time (UTC)
                    </th>
                    <th scope="col" style={styles.th}>
                      Type
                    </th>
                    <th scope="col" style={{ ...styles.th, ...styles.num }}>
                      Amount
                    </th>
                    <th scope="col" style={styles.th}>
                      Booking
                    </th>
                    <th scope="col" style={{ ...styles.th, ...styles.num }}>
                      Balance after
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {current.data.entries.map((entry) => (
                    <tr key={entry.ledgerId} data-ledger-id={entry.ledgerId}>
                      <td style={styles.td}>{utcStamp(entry.createdAt)}</td>
                      <td style={styles.td}>
                        <Badge>{entry.type}</Badge>
                      </td>
                      <td style={{ ...styles.td, ...styles.num }}>{signed(entry.amount)}</td>
                      <td style={styles.td}>{entry.bookingId ?? "none"}</td>
                      <td style={{ ...styles.td, ...styles.num }}>{entry.balanceAfter}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
