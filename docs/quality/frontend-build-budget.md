# Frontend build budgets

The build now runs `scripts/check-build-budget.mjs` through npm's `postbuild` lifecycle. It measures the physical bytes of the module script referenced by `dist/index.html`, rather than selecting an arbitrary file named `index`. It writes `dist/build-metrics.json` and fails if either budget is exceeded:

- Application entry: **100,000 bytes** before compression, the original report commitment.
- Entry plus HTML modulepreloads: **600,000 bytes** before compression, an additional regression guard for bootstrap dependencies.

The report baseline contained 227,367 bytes in the entry and 1,394,234 bytes across the entry and three modulepreloads. The first measured build after the source changes and dependency updates contains a 24,708-byte entry and 476,169 bootstrap bytes. Keep the generated metrics and build log for the final commit; dependency versions and hashes can change these values.

The authenticated layout is loaded on demand. Ant Design form/date-picker/table groups are no longer forced into large shared manual chunks that get preloaded on the initial route. React, HTTP and shared Ant Design provider code retain stable vendor groups for caching. Layout and page components remain separate dynamic imports.

Bootstrap bytes do not include every dynamically requested login/page chunk, CSS, images, Google Sign-In or fonts, and do not establish a browser performance score. Gzip sizes are recorded separately and are not substituted for the uncompressed commitment.

To test the actual production chunks with the existing isolated MongoDB fixture:

```powershell
npm run build
$env:E2E_USE_PREVIEW = 'true'
npm run test:e2e
```

The default E2E configuration continues to use Vite's development server. Both modes keep the same frontend/API ports and role fixtures; neither uses a production database.
