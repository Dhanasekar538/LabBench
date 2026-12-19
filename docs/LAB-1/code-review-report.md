# Code Review Report: LAB-1

**Date:** 2026-12-19  
**Reviewers:** code-reviewer (quality axis + spec axis, read-only)  
**Verdict:** APPROVED  |  **Rounds:** 2  |  **Files reviewed:** 35

## Summary

| Severity | Count | Status |
| -------- | ----- | ------ |
| 🔴 Blocking (P0/P1) | 0 | None |
| 🟡 Should fix (P2) | 1 | All fixed |
| 🟢 Suggestions (P3) | 1 | Fixed |

## Findings

### 🔴 MUST FIX
- none

### 🟡 SHOULD FIX
- **8b4d7762 [P2]** `frontend/src/proxy.ts:26` - When an unauthenticated API request comes in, the proxy copies the refreshed Supabase auth cookies onto the 401 response as bare name=value pairs. This drops each cookie's Path, HttpOnly, SameSite, Secure and Max-Age/Expires. The browser then gives the cookie a default path under /api/..., treats it as a session cookie, and loses the security flags. This also differs from the redirect branches, which use withCookies and keep the attributes. (fixed)
  - Evidence: `.forEach((cookie) => denied.headers.append("Set-Cookie", `${cookie.name}=${cookie.value}`));`
  - Fix: Build the 401 as a NextResponse.json(...) carrying the same envelope body and X-Request-Id header, then run it through withCookies(denied, getResponse()) so the full cookie options are kept. Or serialise each cookie with all of its attributes.

### 🟢 SUGGESTION
- **be0e793c [P3]** `frontend/src/utils/require-role.ts:30` - The error from the profiles query is thrown away. If the database fails, the request gets a 401 UNAUTHENTICATED instead of a server error, which hides outages and misleads clients. (fixed)
  - Evidence: `const { data: profile } = await supabase
    .from("profiles")
    .select("user_id, role")`
  - Fix: Destructure error as well, and when it is set return errorResponse(500, "INTERNAL", ...) using the contract's error code.
