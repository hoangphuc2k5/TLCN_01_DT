# Phase 2.9 - Tuyen sinh online (4.6)

Branch: `feat/phase2-online-admissions`.

- Added public admission submission by school code/subdomain, generated tracking code and public status lookup.
- Added `AdmissionApplication` workflow: SUBMITTED, UNDER_REVIEW, ACCEPTED, REJECTED and WAITLISTED, with scoped staff review and notes.
- Added staff API, public React application/tracking form and management table. Sensitive reviewer fields stay out of public tracking responses.

Validation: `node --test test/online-admission.test.js` -> **2/2**; dedicated Playwright E2E -> **1/1**; production build passed.

## Enrollment validation and transaction remediation

The local remediation at code commit `db1acc2` requires a receiving class in the admission's school, ACTIVE class/year, matching requested grade and an available seat. Missing or foreign classes return 400; invalid lifecycle/grade/year/capacity returns 409. The UI limits choices by school, grade and active class status; the API remains authoritative for year/capacity validation.

Student creation and admission linking use one MongoDB transaction. Enrollment shares the school lock with class transfers, re-reads the admission and capacity in that transaction, returns the existing student on repeated enrollment and rolls back the account if linking fails. Concurrent tests cover enrollment/enrollment, repeated enrollment and enrollment/class-transfer competition; these are scoped integration tests, not a benchmark of every write path.

Current commands: `node --test src/tests/admin/online-admission.integration.test.js` from ExpressJS (7/7), and `npm run test:e2e -- online-admissions.spec.js` from ReactJS (2/2). The full production-preview suite passed 74/74. See `docs/quality/report-remediation.md` for the tested version and remaining CI/UAT work. The validation line above is historical.
