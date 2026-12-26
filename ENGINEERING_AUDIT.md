# ExamEdge engineering audit

Scope: the active React routes, API client, Express middleware and controllers, MongoDB read paths, exam persistence, analytics and checkout integration. This is a code and runtime review, not production load testing or certification. The pre-audit working tree already contained the UI redesign and unrelated changes. No framework migration, schema change, data backfill or dependency upgrade was needed.

## Evidence

| Check | Before | After | Method |
| --- | --- | --- | --- |
| Latest two attempts from scores 10, 20, 40, 80 | 10, 20 | 40, 80 | Same controller-service fixture; limit 2, chronological display |
| Legacy accuracy: 1 right, 3 wrong | 100% | 25% | Projection-aware model double |
| Metadata lookup, 100 distinct assigned IDs, same one answered in two attempts | 100 IDs | 1 ID | Captured Mongo query input, not a latency estimate |
| Attempts with no question IDs | 1 question query | 0 | Model call counter |
| Peak concurrent reads after session ownership lookup | 1 | 2 | Instrumented delayed reads; same three queries overall |
| Local attempts query, 4 matched results | 6 documents examined, collection scan + sort | 4 documents and 4 index keys examined, ordered index scans + merge | MongoDB executionStats, identical filter, descending start time and limit 40 |
| Analytics JavaScript, empty history | 514.77 kB | 17.88 kB | Vite production route chunk, uncompressed, rounded; chart code deferred |
| Analytics JS with charts | 514.77 kB | 392.07 kB | Route plus 374.19 kB chart chunk; excludes shared chunks |
| Initial CSS | 111,622 bytes | 82,290 bytes | Production entry stylesheet immediately before/after deferring KaTeX |
| Initial payment SDK tags | 1 | 0 | HTML inspection and browser resource entries |
| Initial regression suite | 2 passed, 11 failed | 13 passed, 0 failed | Same 13 checks; optional Vite environment access was added for Node execution before baseline |
| Expanded suite | — | 28 passed, 0 failed | Node test runner, including HTTP subtests |

The local database had just six attempts. The change of plan is meaningful; the numbers do not establish a production latency improvement. The local read-only aggregate also returned four trend points for four completed attempts and finite accuracy. Bundle sizes are build artifacts, not page-load times. The remaining entry JS is 340.23 kB (110.97 kB gzip). No wall-clock speedup is inferred from build duration.

## Findings and fixes

### High priority: correctness and recovery

- [Analytics](backend/services/analyticsService.js): the ascending limit selected the oldest records. Fetch newest by start time using the declared index and reverse the bounded window for charting. Include the missing wrong-count field, drop unused fields and reuse computed scores. Match response or legacy answer IDs against assigned questions before one deduplicated metadata query. Preserve numerical zero, exclude blank answers and skip empty lookups. Completion dates are still the chart labels; window membership uses start time.
- [Session bootstrap](backend/controllers/testSessionController.js): keep the user-scoped session read first. Project the fields consumed by the response and overlap the independent test and attempt reads. [Autosave](backend/services/testEngineService.js) reads only test sections. [Question retrieval](backend/controllers/questionController.js) now restores requested order instead of relying on MongoDB membership query order, retaining unique active items.
- [Exam session](frontend/src/pages/ExamInterfacePageUI.jsx): an attempt could enable the backup effect before the questions arrived, replacing recoverable local work. Delay activation, merge local answers over saved server answers and isolate state between route IDs. Restore timer offset with the actual attempt ID. Track the final active answer's elapsed time on submission, guard duplicate submission and release the in-flight guard on failure. A storage exception no longer prevents server saving or navigation after a successful submit.
- [Write coordination](frontend/src/utils/examPersistence.js): serialize revisioned saves, coalesce redundant interval ticks and queue section changes. Acknowledge only successfully sent event prefixes. Events collected during a save remain queued. This is client-side ordering, not a distributed lock or exactly-once delivery guarantee.
- [API client](frontend/src/services/api.js): split transient errors from invalid credentials, share refresh per session, reuse a completed rotation on a delayed 401, and reject stale refresh results after logout. Do not retry public login calls under a stored identity. Pass cancellation through to fetch, reject successful non-JSON responses and retain empty 204/205 support. [Profile bootstrap](frontend/src/components/RootLayout.jsx) offers retry on temporary failure instead of signing users out.

### Defensive defaults and operations

- [Express](backend/app.js): credentialed production cross-origin access uses explicit origins; when unset it does not advertise cross-origin access. Configure CORS_ORIGIN as comma-separated frontend origins for a separate frontend host. Development fallback is unchanged. The API limiter also covers legacy aliases. Both analytics path shapes now use [one router](backend/routes/analyticsRoutes.js) under both prefixes.
- [Authentication middleware](backend/middleware/authMiddleware.js) uses projected lean profiles. JWT verification errors remain unauthorized, a disabled account remains forbidden and database errors are no longer converted to credential failures. [Refresh handling](backend/controllers/authController.js) follows the same separation. Token formats and login endpoints are unchanged.
- [Error middleware](backend/middleware/errorHandler.js): duplicate records return 409, malformed input and casting failures return 400, oversized bodies return 413. Avoid returning raw parser/database errors and delegate after headers have been sent. Removed analytics identifiers, order payloads, checkout options, payment replies and provider error bodies from the reviewed logging paths. Removed Vite's unused local debug ingestion and extra config import.
- [Demo controls](frontend/src/pages/LoginPage.jsx) are development-only. Production asset search found no embedded demo password or demo admin address. This does not disable accounts already seeded in a database. Never seed demo accounts in production; remove or rotate existing demo credentials before release.
- GET /api/health remains process liveness. GET /api/ready returns 200 for a connected Mongoose instance or 503 otherwise. Route traffic only after readiness. This is a connection-state check, not a transaction or a dependency-wide health probe.

### UI, network and maintainability

- [Question rendering](frontend/src/components/exam/QuestionCard.jsx): extract and memoize the statement and shared option label so timer renders do not remount static KaTeX. Move KaTeX CSS to its consumers. Memoize subject classification and section arrays, stabilize security callbacks, avoid redundant visited-state copies and keep the revision in a ref. Remove a one-second no-op MHT timer state clone. Real section clocks and the existing 5 s save / 10 s timer sync intervals remain.
- [Analytics page](frontend/src/pages/AnalyticsPage.jsx): cancel superseded work and ignore stale results, skip AI analysis for an empty history and load [memoized charts](frontend/src/components/dashboard/PerformanceCharts.jsx) only when data exists. Keep chart failures isolated. Replace the last active Framer Motion chip animation with a CSS hover transition; leave dependencies used by legacy components installed.
- [Checkout loader](frontend/src/utils/loadCheckout.js): both checkout entry points now load the SDK on demand before creating an order. Concurrent requests share a promise, and script failures/timeouts allow retry. Existing payment verification and purchase APIs remain in place.

## Reproduce

From the repository root with frontend and backend dependencies installed (verified on Node 22.12.0):

~~~sh
npm test
npm --prefix frontend run build
npm --prefix backend run db:analytics-index
~~~

[HTTP tests](backend/tests/http.test.js) run on an ephemeral loopback port with isolated fixtures. [Read-path tests](backend/tests/readPaths.test.js) mock model boundaries. [Client tests](frontend/tests/) cover refresh races, transport errors, cancellation, queue ordering, storage failure and checkout loading. No real credentials, live payment or seeded DB are needed for the suite. The index command is separate and requires the configured MongoDB connection.

The local collection initially contained only its default index. Automatic indexing is disabled in [database configuration](backend/config/database.js). The [index script](backend/scripts/analyticsIndex.js) reports a plan by default. To roll out the already-declared non-unique userId/status/startedAt index on a selected deployment, verify the backend Mongo URI and schedule an appropriate index-build window, then run:

~~~sh
npm --prefix backend run db:analytics-index -- --apply
~~~

This uses additive createIndex, not syncIndexes. It was applied to the local database only. No documents were modified by the index script. Do not drop unrelated indexes. On a larger installation, measure representative accounts, write overhead and p95 latency before expanding rollout.

## Browser checks and limitations

- Real local services: readiness, demo sign-in, profile, dashboard, test list, empty analytics, logout. One login during backend restart returned 500; after readiness the retry succeeded. Empty analytics produced zero chart-module, AI-analysis or checkout SDK loads in the checked flow.
- Isolated browser fixtures: three populated chart types, restored second option on the first question, stable statement DOM across timer ticks, three successful periodic saves, Save & Next, second answer, confirmation, ordered submission, cleared backup and result navigation. Both checkout buttons opened the simulated SDK. No actual order or charge. Browser automation did not grant fullscreen; manual proctoring and a full-duration MHT-CET run remain release checks.
- Still to validate in staging: provider callbacks, payment reconciliation and interrupted multi-write operations; concurrent submissions from different clients; real AI latency and quotas; multi-instance rate-limit coordination; production network behavior. Session tokens remain in browser storage for compatibility; a cookie-based migration would require coordinated CSRF, CORS and client changes. Backup storage is best-effort and client timer values are not an authoritative scoring clock.
- Separate legacy Styled pages and older exam components remain outside the active router. Do not delete them solely on route reachability; check the shared export barrel and external consumers first. The exam page still coordinates several timers and submission paths; future decomposition should be driven by end-to-end timing fixtures. The build still reports outdated Browserslist data; update that separately from application changes.
