"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { ActivityFeed } from "@/types/activity-type";

/** `code` is absent when the request never got an API error envelope. */
interface Failure {
  status?: number;
  code?: string;
  message?: string;
  requestId?: string;
}

type Outcome = { kind: "ok"; feed: ActivityFeed } | { kind: "error"; failure: Failure };

const styles: Record<string, CSSProperties> = {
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
  muted: { color: "var(--muted)", fontSize: "0.875rem" },
  scroll: { overflowX: "auto" },
  table: { width: "100%", borderCollapse: "collapse", background: "var(--card)" },
  caption: { textAlign: "left", fontWeight: 600, padding: "8px 0" },
  th: { textAlign: "left", padding: "8px 10px", borderBottom: "2px solid #c3ccd8" },
  td: { padding: "8px 10px", borderBottom: "1px solid #c3ccd8", whiteSpace: "nowrap" },
  button: {
    padding: "8px 16px",
    font: "inherit",
    fontWeight: 600,
    border: "1px solid var(--primary)",
    borderRadius: 8,
    background: "var(--card)",
    color: "var(--primary)",
    cursor: "pointer",
  },
  disabled: { cursor: "not-allowed", opacity: 0.55 },
};

/** "2026-03-02T09:30:00.000Z" -> "2026-03-02 09:30 UTC" (never the browser zone). */
function utcStamp(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

async function fetchActivity(cursor: string | null, signal?: AbortSignal): Promise<Outcome> {
  const query = cursor === null ? "" : `?${new URLSearchParams({ cursor })}`;
  const res = await fetch(`/api/activity${query}`, { signal });
  if (res.ok) {
    const body = (await res.json()) as { data: ActivityFeed };
    return { kind: "ok", feed: body.data };
  }
  const body = (await res.json().catch(() => null)) as {
    error?: { code?: string; message?: string };
    meta?: { requestId?: string };
  } | null;
  return {
    kind: "error",
    failure: {
      status: res.status,
      code: body?.error?.code,
      message: body?.error?.message,
      requestId: body?.meta?.requestId,
    },
  };
}

export function ActivityLog() {
  const [attempt, setAttempt] = useState(0);
  // null = loading the first page.
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchActivity(null, controller.signal)
      .then(setOutcome)
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setOutcome({ kind: "error", failure: {} });
      });
    return () => controller.abort();
  }, [attempt]);

  function retry() {
    setOutcome(null);
    setAttempt((n) => n + 1);
  }

  async function loadMore(cursor: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const next = await fetchActivity(cursor);
      if (next.kind === "ok") {
        setOutcome((prev) =>
          prev?.kind === "ok"
            ? {
                kind: "ok",
                feed: {
                  events: [...prev.feed.events, ...next.feed.events],
                  nextCursor: next.feed.nextCursor,
                },
              }
            : prev,
        );
      } else {
        setMoreFailed(true);
      }
    } catch {
      setMoreFailed(true);
    } finally {
      busyRef.current = false;
      setLoadingMore(false);
    }
  }

  if (!outcome) {
    return (
      <div role="status" style={styles.card}>
        Loading activity...
      </div>
    );
  }

  if (outcome.kind === "error") {
    const { status, code, message, requestId } = outcome.failure;
    const denied = status === 403;
    return (
      <div role="alert" style={{ ...styles.card, ...styles.center }}>
        <p style={styles.error}>{denied ? message : "Activity could not be loaded"}</p>
        {code && <p style={styles.mono}>{code}</p>}
        {!denied && (
          <>
            {requestId && <p style={styles.mono}>Request id: {requestId}</p>}
            <button type="button" onClick={retry} style={styles.button}>
              Retry
            </button>
          </>
        )}
      </div>
    );
  }

  const { events, nextCursor } = outcome.feed;

  if (events.length === 0) {
    return (
      <div role="status" style={{ ...styles.card, ...styles.center }}>
        No activity recorded
      </div>
    );
  }

  // More than one page was read and there is nothing after it.
  const reachedEnd = nextCursor === null && events.length > 20;

  return (
    <>
      <div style={styles.scroll} tabIndex={0} role="region" aria-label="Activity table">
        <table style={styles.table}>
          <caption style={styles.caption}>Changes in the lab, newest first</caption>
          <thead>
            <tr>
              {["Time (UTC)", "Actor role", "Action", "Entity", "Request id"].map((label) => (
                <th key={label} scope="col" style={styles.th}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr key={event.id}>
                <td style={styles.td}>{utcStamp(event.at)}</td>
                <td style={styles.td}>{event.actorRole ?? "System"}</td>
                <td style={styles.td}>{event.action}</td>
                <td style={styles.td}>
                  {event.entityType} {event.entityId}
                </td>
                <td style={{ ...styles.td, ...styles.mono }}>{event.requestId}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {moreFailed && (
        <p role="alert" style={styles.error}>
          Could not load more events. Try again.
        </p>
      )}
      {nextCursor !== null && (
        <p>
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadMore(nextCursor)}
            style={loadingMore ? { ...styles.button, ...styles.disabled } : styles.button}
          >
            Load more
          </button>
        </p>
      )}
      <p role="status" style={styles.muted}>
        {events.length} events shown{reachedEnd ? ". No more events." : ""}
      </p>
    </>
  );
}
