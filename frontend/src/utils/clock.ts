/**
 * The only place in the app that reads the wall clock (NFR-012).
 * Outside production a valid X-Test-Now header overrides the time.
 */
export function getNow(request: Request): Date {
  if (process.env.NODE_ENV !== "production") {
    const header = request.headers.get("X-Test-Now");
    if (header) {
      const parsed = new Date(header);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
  }
  return new Date();
}
