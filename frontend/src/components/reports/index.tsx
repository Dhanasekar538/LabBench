"use client";

import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import type { UtilizationReport, UtilizationRow } from "@/types/report-type";

interface Run {
  from: string;
  to: string;
  attempt: number;
}

type Outcome =
  | { run: Run; kind: "ok"; data: UtilizationReport }
  | { run: Run; kind: "error"; code: string; message: string; requestId: string };

const styles: Record<string, CSSProperties> = {
  controls: {
    display: "flex",
    flexWrap: "wrap",
    gap: 16,
    alignItems: "flex-end",
    marginBottom: 16,
  },
  label: { display: "flex", flexDirection: "column", gap: 4, fontWeight: 600 },
  input: {
    minWidth: 200,
    padding: 8,
    font: "inherit",
    border: "1px solid #6b7688",
    borderRadius: 8,
  },
  button: {
    display: "inline-block",
    padding: "8px 16px",
    font: "inherit",
    fontWeight: 600,
    border: "1px solid var(--primary)",
    borderRadius: 8,
    background: "var(--card)",
    color: "var(--primary)",
    cursor: "pointer",
    textDecoration: "none",
  },
  disabled: { cursor: "not-allowed", opacity: 0.55 },
  card: {
    border: "1px solid #c3ccd8",
    borderRadius: 8,
    padding: 16,
    marginBottom: 16,
    background: "var(--card)",
  },
  center: { textAlign: "center", padding: 24 },
  error: { color: "var(--danger)", fontWeight: 600 },
  mono: { fontFamily: "monospace", overflowWrap: "anywhere" },
  scroll: { overflowX: "auto" },
  table: { width: "100%", borderCollapse: "collapse", background: "var(--card)" },
  caption: { textAlign: "left", fontWeight: 600, padding: "8px 0" },
  th: { textAlign: "left", padding: "8px 10px", borderBottom: "2px solid #c3ccd8" },
  td: { padding: "8px 10px", borderBottom: "1px solid #c3ccd8", whiteSpace: "nowrap" },
  num: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
  // Flex wrapping puts the name on its own line on narrow screens.
  barRow: { display: "flex", flexWrap: "wrap", gap: "4px 12px", alignItems: "center" },
  barName: { flex: "0 1 220px" },
  track: {
    flex: "1 1 160px",
    height: 18,
    overflow: "hidden",
    border: "1px solid #6b7688",
    borderRadius: 4,
    background: "var(--background)",
  },
  barValue: { width: 64, textAlign: "right", fontVariantNumeric: "tabular-nums" },
  values: { columns: "2 260px", margin: "4px 0 0", paddingLeft: 20, fontSize: "0.875rem" },
};

function percent(row: UtilizationRow): string {
  return (row.utilizationPct ?? 0).toFixed(1);
}

function reportUrl(run: Run): string {
  const params = new URLSearchParams({ from: run.from, to: run.to });
  return `/api/reports/utilization?${params.toString()}`;
}

function Results({ run, rows }: { run: Run; rows: UtilizationRow[] }) {
  if (rows.length === 0) {
    return (
      <div id="r-empty" role="status" style={{ ...styles.card, ...styles.center }}>
        No equipment to report on.
      </div>
    );
  }

  return (
    <div id="r-results">
      {rows.every((row) => row.bookingCount === 0) && (
        <p id="r-zero" role="status">
          No confirmed bookings in this range. Every instrument shows zero.
        </p>
      )}
      <p>
        <a href={`${reportUrl(run)}&format=csv`} style={styles.button}>
          Download CSV
        </a>
      </p>
      <div style={styles.scroll} tabIndex={0} role="region" aria-label="Utilization table">
        <table style={styles.table}>
          <caption style={styles.caption}>
            Utilization by equipment, {run.from} to {run.to} (UTC)
          </caption>
          <thead>
            <tr>
              <th scope="col" style={styles.th}>
                Equipment id
              </th>
              <th scope="col" style={styles.th}>
                Name
              </th>
              <th scope="col" style={{ ...styles.th, ...styles.num }}>
                Bookings
              </th>
              <th scope="col" style={{ ...styles.th, ...styles.num }}>
                Booked minutes
              </th>
              <th scope="col" style={{ ...styles.th, ...styles.num }}>
                Credits spent
              </th>
              <th scope="col" style={{ ...styles.th, ...styles.num }}>
                Utilization %
              </th>
            </tr>
          </thead>
          <tbody id="rows">
            {rows.map((row) => (
              <tr key={row.key}>
                <td style={styles.td}>{row.key}</td>
                <td style={styles.td}>{row.name}</td>
                <td style={{ ...styles.td, ...styles.num }}>{row.bookingCount}</td>
                <td style={{ ...styles.td, ...styles.num }}>{row.bookedMinutes}</td>
                <td style={{ ...styles.td, ...styles.num }}>{row.creditsSpent}</td>
                <td style={{ ...styles.td, ...styles.num }}>{percent(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section aria-labelledby="h-chart" style={{ ...styles.card, marginTop: 16 }}>
        <h2 id="h-chart" style={{ fontSize: "1.1rem" }}>
          Utilization percent per equipment
        </h2>
        {/* The bars are visual only; the list below carries the same values as text. */}
        <div id="chart" aria-hidden="true">
          {rows.map((row) => (
            <div key={row.key} style={{ ...styles.barRow, marginBottom: 8 }}>
              <span style={styles.barName}>
                {row.name} ({row.key})
              </span>
              <div style={styles.track}>
                <div
                  style={{
                    width: `${percent(row)}%`,
                    height: "100%",
                    background: "var(--primary)",
                  }}
                />
              </div>
              <span style={styles.barValue}>{percent(row)}%</span>
            </div>
          ))}
        </div>
        <h3 style={{ fontSize: "0.875rem", margin: "12px 0 0" }}>Chart values</h3>
        <ul id="values" style={styles.values}>
          {rows.map((row) => (
            <li key={row.key}>
              {row.name} ({row.key}): {percent(row)}%
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function Reports({ canRun }: { canRun: boolean }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  // A role that cannot run reports asks once, so the page shows the API's own 403 message.
  const [run, setRun] = useState<Run | null>(canRun ? null : { from: "", to: "", attempt: 0 });
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    if (!run) return;
    const controller = new AbortController();
    fetch(reportUrl(run), { signal: controller.signal })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as {
          data?: UtilizationReport;
          error?: { code: string; message: string };
          meta?: { requestId: string };
        } | null;
        if (res.ok && body?.data) {
          setOutcome({ run, kind: "ok", data: body.data });
        } else {
          setOutcome({
            run,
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
          run,
          kind: "error",
          code: "NETWORK_ERROR",
          message: "The server could not be reached",
          requestId: "",
        });
      });
    return () => controller.abort();
  }, [run]);

  const current = outcome && outcome.run === run ? outcome : null;
  const loading = run !== null && current === null;
  const failure = current?.kind === "error" ? current : null;
  const denied = failure?.code === "FORBIDDEN_ROLE";
  const invalid = failure?.code === "VALIDATION_ERROR";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRun((previous) => ({ from, to, attempt: (previous?.attempt ?? 0) + 1 }));
  }

  return (
    <section aria-labelledby="h-reports">
      <h1 id="h-reports" style={{ marginTop: 0 }}>
        Utilization report
      </h1>

      {canRun && !denied && (
        <form id="report-form" noValidate onSubmit={handleSubmit}>
          <div style={styles.controls}>
            <label style={styles.label}>
              From (UTC date)
              <input
                type="date"
                id="from"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                style={styles.input}
              />
            </label>
            <label style={styles.label}>
              To (UTC date)
              <input
                type="date"
                id="to"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                style={styles.input}
              />
            </label>
            <button
              type="submit"
              id="run"
              disabled={loading}
              style={loading ? { ...styles.button, ...styles.disabled } : styles.button}
            >
              Run report
            </button>
          </div>
        </form>
      )}

      {!run && <p id="r-hint">Choose a date range and press &apos;Run report&apos;.</p>}

      {loading && (
        <div id="r-loading" role="status" style={styles.card}>
          Loading report...
        </div>
      )}

      {invalid && (
        <div id="r-invalid" role="alert" style={styles.card}>
          <p style={styles.error}>
            The date range is not valid. Check From and To: From must not be after To, and the range
            can be at most 92 days.
          </p>
          <p style={styles.mono}>{failure.code}</p>
          {failure.requestId && <p style={styles.mono}>Request id: {failure.requestId}</p>}
        </div>
      )}

      {denied && (
        <div id="r-denied" role="alert" style={{ ...styles.card, ...styles.center }}>
          <p style={styles.error}>{failure.message}</p>
          <p style={styles.mono}>{failure.code}</p>
        </div>
      )}

      {failure && !denied && !invalid && (
        <div id="r-error" role="alert" style={{ ...styles.card, ...styles.center }}>
          <p style={styles.error}>Report could not be loaded</p>
          <p style={styles.mono}>{failure.code}</p>
          {failure.requestId && <p style={styles.mono}>Request id: {failure.requestId}</p>}
          <button
            type="button"
            style={styles.button}
            onClick={() => setRun({ ...failure.run, attempt: failure.run.attempt + 1 })}
          >
            Retry
          </button>
        </div>
      )}

      {current?.kind === "ok" && <Results run={current.run} rows={current.data.rows} />}
    </section>
  );
}
