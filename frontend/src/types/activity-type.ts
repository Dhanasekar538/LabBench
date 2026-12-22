export interface ActivityEvent {
  id: string;
  /** ISO 8601 UTC */
  at: string;
  /** null for system events */
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string;
  requestId: string | null;
}

export interface ActivityFeed {
  /** Newest first */
  events: ActivityEvent[];
  /** null on the last page */
  nextCursor: string | null;
}
