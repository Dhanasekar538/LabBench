# Code Review Report: LAB-3

**Date:** 2026-12-20  
**Reviewers:** code-reviewer (quality axis + spec axis, read-only)  
**Verdict:** APPROVED  |  **Rounds:** 1  |  **Files reviewed:** 14

## Summary

| Severity | Count | Status |
| -------- | ----- | ------ |
| 🔴 Blocking (P0/P1) | 0 | None |
| 🟡 Should fix (P2) | 0 | None |
| 🟢 Suggestions (P3) | 4 | Noted |

## Findings

### 🔴 MUST FIX
- none

### 🟡 SHOULD FIX
- none

### 🟢 SUGGESTION
- **95de65e6 [P3]** `frontend/src/components/availability/index.tsx:118` - The UI picks the 'booked by' wording by checking whether the bookedBy string contains '('. This ties the client to the exact text format the server sends, so a change to that format would silently change the label.
  - Evidence: `return by.includes("(") ? `booked by ${by}` : `booked by group ${by}`;`
  - Fix: Have the server return a structured value, for example bookedBy: { kind: 'self' | 'group' | 'named', group, name? }, and choose the wording from kind instead of parsing the string.
- **60ef0e5f [P3]** `frontend/src/app/api/equipment/[equipmentId]/availability/route.ts:35` - The booking-window check runs after getAvailability (line 31). A date outside the window still runs the database queries before the 422 is returned.
  - Evidence: `if (!isInsideBookingWindow(date, now)) {`
  - Fix: Run the isInsideBookingWindow check before getAvailability, or do a cheap check that the equipment exists first if the 404-before-422 order must stay, and only then call getAvailability.
- **a1777841 [P3]** `frontend/src/app/api/equipment/[equipmentId]/availability/route.ts:45` - The catch block throws the error away and logs nothing, so a 500 cannot be traced from its requestId.
  - Evidence: `} catch {`
  - Fix: Catch the error as `catch (err)` and log it on the server with the requestId (for example console.error({ requestId, err })) before returning the 500 envelope.
- **7ee94229 [P3]** `frontend/src/app/(private)/equipment/[equipmentId]/availability/page.tsx:16` - To find one equipment name, the page loads the whole equipment list and filters it in memory.
  - Evidence: `const equipment = (await listEquipment({})).find((e) => e.equipmentId === equipmentId);`
  - Fix: Add a getEquipmentById(equipmentId) helper that selects only equipment_id and name with .eq('equipment_id', id).maybeSingle(), or reuse the equipment name that getAvailability already returns.
