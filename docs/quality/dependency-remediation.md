# Dependency remediation

The 19 December 2026 audit of the report baseline recorded 12 backend and 9 frontend package findings, including 4 and 3 findings respectively with development dependencies omitted. Findings count affected packages and can share advisories.

The updated lockfiles resolve the complete dependency trees without reported npm audit findings at the time of remediation. Re-run `npm ci` and `npm audit --json` in both applications to verify a later snapshot; audit results depend on the registry's current advisory database.

## Compatibility decisions

- Mongoose moves from 8 to 9.13.6 or a compatible patch, bringing MongoDB driver 7.9 rather than forcing a different driver major beneath Mongoose 8. See the [Mongoose 9 migration guide](https://mongoosejs.com/docs/migrating_to_9.html). Node 22 meets its runtime requirement. Existing update options remain supported; the application has no callback-style schema pre middleware or update pipelines to migrate.
- mongodb-memory-server moves to 12.1.0. Its driver and semver dependencies include the relevant fixes. The test-only MongoDB binary remains pinned to 7.0.14 through package configuration so regression does not silently change the database server version at the same time. This configuration does not select or update a production MongoDB server.
- `ws` is updated within major 8. Frontend dependencies, including React Router, Axios and Vite, are refreshed within their declared ranges.
- Nodemon's minimatch dependency is scoped to major 11's patched releases. Nodemon uses the named `minimatch` API, and its watch matching is smoke-checked. This override is limited to nodemon.
- Both manifest and lockfile changes are intentional. Runtime and development dependency audits are retained separately in the verification evidence.
- Driver 7 wraps standalone transaction errors in `errorResponse.originalError`. The application unwraps this representation to preserve its existing HTTP 503 behavior; it does not retry the write outside a transaction.

## Verification

Use Node 22 for both installation and execution. Run backend lint/tests, frontend lint/unit tests/production build, and Playwright against the isolated fixture. Database tests require a replica set. Also exercise seed, file storage/backup, tenant scope, payments and realtime after the Mongoose/driver upgrade. Successful audit output alone does not establish application compatibility.
