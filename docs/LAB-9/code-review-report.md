# Code Review Report: LAB-9

**Date:** 2026-12-22  
**Reviewers:** code-reviewer (quality axis + spec axis, read-only)  
**Verdict:** APPROVED  |  **Rounds:** 1  |  **Files reviewed:** 14

## Summary

| Severity | Count | Status |
| -------- | ----- | ------ |
| 🔴 Blocking (P0/P1) | 0 | None |
| 🟡 Should fix (P2) | 2 | 2 open |
| 🟢 Suggestions (P3) | 4 | Noted |

## Findings

### 🔴 MUST FIX
- none

### 🟡 SHOULD FIX
- **66a42b18 [P2]** `frontend/src/components/tickets/index.tsx:146` - While one Advance request is in flight, clicking Advance on any other ticket is silently dropped. The busy flag is a single board-wide ref, so it causes no re-render: the other buttons stay enabled and nothing tells the user the click was ignored.
  - Evidence: `if (!next || busyRef.current) return;`
  - Fix: Track the busy state in useState (as components/bookings/index.tsx does with `busy`) and disable the Advance buttons while a request is pending. Alternatively, keep a per-ticket set of pending ids so different tickets can be advanced independently.
- **91c0924c [P2]** `frontend/src/components/tickets/index.tsx:52` - Copy-pasted helper. utcStamp is now identical in components/bookings/index.tsx:67 and components/tickets/index.tsx:52, and a function of the same name is in components/credits/index.tsx:51. The same change also adds another copy of internalError (app/api/tickets/[ticketId]/status/route.ts:19, already in the faults, bookings and cancel routes) and of toIso (utils/ticket-service.ts:75, already in the booking, cancel and fault services). frontend-structure.md: 'If the same UI pattern or code appears in 2 or more modules' extract it, with shared functions in /src/utils.
  - Evidence: `function utcStamp(iso: string): string {`
  - Fix: Move utcStamp and toIso to a shared file in frontend/src/utils and internalError to utils/api-envelope.ts, then import them in the new ticket files. Existing callers can move over in the same change or a follow-up.

### 🟢 SUGGESTION
- **2e8c5273 [P3]** `frontend/src/app/(private)/tickets/page.tsx:5` - The list of roles that may view the board is written out three times: here, as TICKET_BOARD_ROLES in components/hoc/header.tsx:5, and inline in app/api/tickets/route.ts:9. The comment above this one says it must match the API, but nothing enforces that, so the link, page and API can drift apart.
  - Evidence: `const BOARD_ROLES = ["Lab Technician", "Lab Manager", "Auditor"];`
  - Fix: Export one TICKET_BOARD_ROLES constant, for example from utils/ticket-rules.ts, and use it in the page, the header and requireRole.
- **d34ed2a2 [P3]** `frontend/src/types/ticket-type.ts:48` - TicketAdvanceResult understates the PATCH response. The RPC and advanceTicket return equipmentName and history, but the type omits both. The board therefore bypasses the type with its own cast to { ticket: BoardTicket }, and the compiler would not notice if history were dropped from the response.
  - Evidence: `ticket: Omit<MaintenanceTicket, "reportedBy">;`
  - Fix: Declare ticket as Omit<BoardTicket, "reportedBy"> and use TicketAdvanceResult for the response type in the board's advance().
- **b66a676f [P3]** `frontend/src/app/api/tickets/[ticketId]/status/route.ts:22` - The logged code is always undefined for unexpected database errors. advanceTicket rethrows them as `throw new Error(error.message)` (utils/ticket-service.ts:167), which drops the Postgres code this line tries to log. The existing faults route and service follow the same pattern.
  - Evidence: `console.error({ requestId, code: detail?.code, message: detail?.message });`
  - Fix: In ticket-service.ts keep the code when rethrowing, for example `throw Object.assign(new Error(error.message), { code: error.code })`.
- **8c918469 [P3]** `frontend/src/components/hoc/header.tsx:58` - AC-045 screen: the approved mockup marks the Tickets header link as the current page with aria-current="page", but the implemented link never sets it. The difference is not declared in plan.md or in the implementation-report.md rulings.
  - Evidence: `href={AUTHENTICATED_PATH.TICKETS}`
  - Fix: Set aria-current="page" on the Tickets link when the current path is /tickets. The header is a server component, so this needs a small client link using usePathname. Alternatively, record the omission as a declared deviation, since the existing My bookings and Credits links do not set it either.
