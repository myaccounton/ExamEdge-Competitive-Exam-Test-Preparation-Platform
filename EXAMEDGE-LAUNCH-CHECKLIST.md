# ExamEdge local release checklist

**Local preparation only.** No server, DNS, production account, live checkout, backup schedule or remote Git branch has been provisioned.

## Repeatable checks

Use Node 22.12 or newer in the Node 22 line, Python 3.12 and a local MongoDB server. Run these from the repository root in a clean checkout. The integration tests create and remove isolated databases on 127.0.0.1.

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
npm.cmd run audit:app
npm.cmd test
npm.cmd run test:integration
npm.cmd run build
python -m venv ml/.venv
ml/.venv/Scripts/python -m pip install -r ml/requirements.txt
Set-Location ml
$env:ML_TEST_MONGO="1"
.\.venv\Scripts\python.exe -m unittest test_prediction
Set-Location ..
```

The build produces frontend/dist. In a working copy with local API overrides, explicitly set VITE_API_URL=/api for a same-origin build. Keep VITE_PAYMENT_MODE=off. A separate frontend must use the exact HTTPS API origin. Build separately from secrets.

## Production configuration for a later release

1. Use a fresh, private database. Import only reviewed tests and questions, preserving their references. Review sample content before publishing. Do not copy demo accounts, refresh tokens, development payments or student data. Never run seed:demo in production. Provision a private administrator through your controlled database process.
2. Inject NODE_ENV=production, PORT=4001, HOST=127.0.0.1, CORS_ORIGIN set to the exact HTTPS site origin, MONGO_URI including the database name, and two independently generated high-entropy JWT_ACCESS_SECRET and JWT_REFRESH_SECRET values of at least 32 characters each. Keep them out of Git. Production server startup does not read the working copy's backend/.env when NODE_ENV is supplied by the environment.
3. Set TRUST_PROXY=loopback only behind a local reverse proxy that overwrites forwarding headers. Use nginx.examedge.conf.example inside a TLS server block, with the real dist path. Never serve the repository root. Keep Express, MongoDB and the ML service private. Validate the proxy configuration before use. The APIs include /auth/ and /tests/ alongside /api/. Direct links such as /admin and /analytics need SPA fallback.
4. The root start command launches the API only. In production it validates configuration, rejects demo accounts and creates missing indexes before listening. It does not delete indexes or deduplicate records. Resolve conflicting indexes and duplicate identifiers on a backup first. Validate /api/ready and /api/health. Keep one Node process for the in-memory rate limiter, or add a shared store before scaling.
5. Run a single ML worker with the same named database and the same private ML_SERVICE_KEY as Express. On one host, run python -m uvicorn service:app --app-dir ml --host 127.0.0.1 --port 8017 --no-access-log. For separate hosts use a private HTTPS ML_SERVICE_URL and an independent secret with at least 32 characters. Persist trusted artifacts, and follow ml/README.md for training. Production predictions still require validation. GROQ_API_KEY is optional for external commentary. Do not provide it unless external processing is intended.
6. Production checkout defaults off. Both PAYMENT_MODE and VITE_PAYMENT_MODE must match. Test with test-mode provider keys and confirm payment capture, interruption, duplicate callbacks and account access before considering live mode. Store provider secrets only on the API. An interrupted callback can retry the same signed verification. A missing callback still requires reconciliation. The receipt log is not a subscription system.
7. Configure encrypted backups, retention and recovery monitoring before real use. For an always-on hosted database, prefer provider snapshots with point-in-time recovery where available. Monitor failed autosaves, API errors, ML availability and database latency. Test TLS, proxy headers, campus networks, long exams and rollback on staging. Never restart during active attempts.

## Backup and recovery

Install MongoDB Database Tools and put mongodump and mongorestore on PATH. For a local drill use npm run db:drill -- <private-output-folder>. It creates disposable databases and verifies example data and indexes after a restore. It leaves a test archive in that folder.

For a real logical backup, put a database-specific MongoDB URI in a private MongoDB tools YAML configuration file outside the repository. Use read-only backup credentials. Run npm run db:backup -- <private-output-folder> <private-config-file> during a quiescent window. Compression is not encryption. Use encrypted storage with strict access controls and keep an off-host copy. Schedule backups on the future host. Restore into a new database, verify counts, indexes and sign-in, and switch over only after validation. Never overwrite the source during a drill.

## Scope of local verification

Local checks used disposable records for payment events and database recovery. No real charge, external hosting, live credentials, customer backup, production restore or public-scale capacity test was performed. The simulated checkout tests cover order ownership, product, signature, amount, currency, capture status, refunds and concurrent verification. Browser checks used a temporary Brave profile and a local same-origin QA server.

[Express proxy settings](https://expressjs.com/en/guide/behind-proxies.html) · [Razorpay checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) · [MongoDB backup](https://www.mongodb.com/docs/database-tools/mongodump/) · [MongoDB restore](https://www.mongodb.com/docs/database-tools/mongorestore/)
