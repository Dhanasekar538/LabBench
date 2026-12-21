# Code Review Report: LAB-7

**Date:** 2026-12-21  
**Reviewers:** code-reviewer (quality axis + spec axis, read-only)  
**Verdict:** APPROVED  |  **Rounds:** 1  |  **Files reviewed:** 11

## Summary

| Severity | Count | Status |
| -------- | ----- | ------ |
| 🔴 Blocking (P0/P1) | 0 | None |
| 🟡 Should fix (P2) | 2 | 2 open |
| 🟢 Suggestions (P3) | 2 | Noted |

## Findings

### 🔴 MUST FIX
- none

### 🟡 SHOULD FIX
- **05127ad6 [P2]** `frontend/src/components/credits/index.tsx:7` - The group picker uses a hardcoded list of group codes. The plan says /credits reads lab_groups on the server. Because the list is fixed, groups created by tests or added later (for example G-US007-01) can never be picked by a Lab Manager or Auditor, and the list goes stale when lab_groups changes.
  - Evidence: `const GROUP_CODES = ["G-BIO", "G-CHEM", "G-PHYS"] as const;`
  - Fix: In frontend/src/app/(private)/credits/page.tsx, select group_id from lab_groups ordered by group_id when the role is not Researcher. Pass the result as a `groups` prop to <Credits>, and drop the GROUP_CODES constant.
- **05127ad6 [P2]** `frontend/src/components/credits/index.tsx:7` - The plan (Approach step 5) says the /credits page reads lab_groups on the server to fill the group picker. The component hardcodes the three seed groups instead. A Lab Manager or Auditor therefore cannot pick any group added later, such as the test group G-US007-01. Also, frontend/src/app/(private)/credits/page.tsx never queries lab_groups.
  - Evidence: `const GROUP_CODES = ["G-BIO", "G-CHEM", "G-PHYS"] as const;`
  - Fix: In page.tsx, read group_id from lab_groups with the server or service client (select only group_id). Pass the list to <Credits groupCodes={...}/> and use it in place of GROUP_CODES. Or, if the hardcoded list is kept, record it as an accepted deviation in the plan.

### 🟢 SUGGESTION
- **ec999e02 [P3]** `frontend/src/app/api/groups/[groupId]/credits/route.ts:26` - requireRole already reads the profiles row, then the route makes a second server client and reads profiles again only to get group_id. That is an extra round trip and repeated lookup logic.
  - Evidence: `.from("profiles")
        .select("group_id")
        .eq("user_id", guard.user.userId)`
  - Fix: Add group_id to the requireRole profile select and return it on guard.user, then compare guard.user.groupId directly.
- **05b66695 [P3]** `frontend/src/components/credits/index.tsx:199` - In the 403 FORBIDDEN_GROUP error state, docs/LAB-7/mockup.html line 131 shows a 'Back to my group' button. The implementation shows no action at all: it hides Retry and does not add the mockup's button. This is a known deviation from the mockup. No AC requires the button.
  - Evidence: `{current.code !== "FORBIDDEN_GROUP" && (`
  - Fix: In the FORBIDDEN_GROUP branch, add a 'Back to my group' button that sets groupId to the user's own group. Or record the omission as an accepted mockup deviation.
