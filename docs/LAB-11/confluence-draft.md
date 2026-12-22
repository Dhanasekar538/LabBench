# LAB-11: Review utilization and activity

## Summary
 As a lab manager I want a utilization report with CSV export and an activity feed so that I can plan purchases and audit changes (US-011, FR-011, FR-012, NFR-007).
  Jira ticket LAB-11  &middot;  Pull request 13 

## What changed
 -   GET /api/reports/utilization  (by equipment or group, JSON or CSV) and  GET /api/activity  (newest first, 20 per page with a cursor), both for Lab Manager and Auditor.
 -  A  /reports  page with a table, a utilization bar chart with its values as text and a Download CSV link; a read-only  /activity  page with Load more; two header links.
  
## How it works
 Each handler checks the role on the server, then reads existing tables. The report counts Confirmed bookings by the UTC date of their start against 720 bookable minutes per day. CSV cells starting with =, +, - or @ get an apostrophe. The feed never selects the actor id.

## Acceptance criteria and evidence
     Criterion
   Result
   Evidence
     AC-049: utilization by equipment
   Pass
   Unit and API tests
     AC-050: utilization by group
   Pass
   Unit and API tests
     AC-051: range and role rules
   Pass
   Unit and API tests
     AC-052: safe CSV export
   Pass
   Unit and API tests
     AC-053: report page
   Pass
   Browser tests; screenshots 08 to 12
     AC-054: activity feed
   Pass
   Unit, API and browser tests; screenshots 13 to 16
    
## API and data changes
 Two new read-only endpoints. No migration, grant or policy change. An omitted groupBy or format defaults to equipment and json, as the API contract declares.

## Testing
     Tier
   Result
     Unit
   250 of 250
     API
   161 of 161
     Browser
   55 of 55
     Code review and PR review approved. Security, accessibility, design and HIPAA audits clear. No CI is configured, so these are local runs. API tests now share one sign-in per seed user because of the Supabase sign-in rate limit; the session tokens of those synthetic users stay in the OS temp folder.

## Known gaps and waivers
 No waivers.
 -  The header link row does not wrap; it is expected to overflow on narrow screens (not checked in a browser).
 -  A loaded report is not announced to screen readers; the date error is not linked to its inputs; focus, row headers, nav landmark and aria-current points are open.
 -  A range ending 9999-12-31 is expected to return 500.
 -  A failed CSV download shows the raw JSON error.
 -  The UTC formatting helper is duplicated in four components; border colours are hard-coded; the activity screen omits some mockup ids.
 -  Report controls do not stack below 768px; layouts at 375 and 768px were not rendered.
  
## Screenshots
  08. AC-053: report with table, chart, values and Download CSV 
      09. AC-053: CSV download 
      10. AC-053: auditor, 2026-03-03 values 
      11. AC-053: From after To 
      12. AC-053: researcher refused 
      13. AC-054: manager feed with Load more 
      14. AC-054: auditor feed 
      15. AC-054: last page 
      16. AC-054: researcher refused 
    

Links: https://github.com/Dhanasekar538/LabBench/pull/13 · https://bitcot-team-fxa09g1l.atlassian.net/browse/LAB-11
Screenshots: see evidence/manifest.json (08 to 16)
