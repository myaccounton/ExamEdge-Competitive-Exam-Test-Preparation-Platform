# ExamEdge score prediction | Technical guide

**Status** • Integrated locally. Real predictions are withheld. See [the measured results and plots](reports/README.md) before demonstrating this project. All scores are marks for a specific configured mock, not ranks, percentiles or official exam scores.

## Run from the ExamEdge1 project root

Use Python 3.12, Node 22 and MongoDB. The existing backend/.env supplies MONGO_URI with a database name. Use the same database for Express and Python. No external AI provider, browser API key or new student fields are needed. In a fresh checkout install the frontend and backend packages with npm ci in each directory. Run the following in PowerShell.

```powershell
python -m venv ml/.venv
ml/.venv/Scripts/python -m pip install -r ml/requirements.txt
ml/.venv/Scripts/python ml/train.py
ml/.venv/Scripts/python ml/train.py --synthetic
ml/.venv/Scripts/python ml/check_history.py
ml/.venv/Scripts/python -m uvicorn service:app --app-dir ml --host 127.0.0.1 --port 8017 --no-access-log
```

On this workstation the environment already exists and inherits the installed scientific packages. The two synthetic commands are optional. XGBoost can be omitted by removing its requirement when unsupported. Startup creates a random local ml/.service-key if missing. Keep it private and out of Git. Run one worker. In two other terminals from the same root run `npm --prefix backend start` and `npm --prefix frontend run dev`. Open http://localhost:5173/analytics as a student. The API is private to the Express host. Docker Compose was not changed. A container deployment requires a private network, secret injection, separate persistent model volume and an appropriate service URL instead of loopback.

Tested versions were Python 3.12.4, NumPy 2.4.1, Pandas 2.3.3, scikit-learn 1.8.0, XGBoost 3.1.3, Joblib 1.5.3, Matplotlib 3.10.9, PyMongo 4.20.3, FastAPI 0.168.5, Uvicorn 0.54.0, python-dotenv 1.2.5 and HTTPX 0.28.1. Retrain before changing library versions. Never load untrusted Joblib files.

## Verification

```powershell
npm test
npm run test:practice
npm --prefix frontend run build
node backend/integration/predictions.mjs
Set-Location ml
$env:ML_TEST_MONGO='1'
.venv/Scripts/python -m unittest -v
```

The gateway check uses an ephemeral Express server, stub user lookup, isolated JWT secret and the running private service. Python integration tests use an automatically removed random local database on port 27017 and a temporary fixture model. Omit ML_TEST_MONGO to skip that test. The fixture only verifies wiring. Node tests include the offline fallback and UI states. The existing practice test exercises HTTP submission, scoring and history in a separate namespace.

## Architecture and data dictionary

1. MongoDB → ml/data.py reads final TestAttempt records and joins Test and Question metadata. ExamEdge's evaluationService.js computes awarded marks and maximum marks per question. Reuse the stored results, including negative marks and subject weights. Chapter performance is derived from the historical responses used for analytics without requesting answers or current AI summaries.
2. ml/train.py builds supervised one-step samples, fits pipelines, writes versioned local artifacts and atomically publishes a JSON manifest. Real and synthetic roots are separate. The running API reads only artifacts/real/latest.json. Old versions remain under the timestamp. The fixed evidence in reports/ is not overwritten by later runs.
3. React ScoreForecast calls Express on student analytics load or refresh. Express authenticates the requester, checks role, derives the student from the session and calls private FastAPI. A 6.5-second timeout returns 503 to the panel. Exam start, timer, answer saving and scoring make no forecast calls.
4. FastAPI computes descriptive summaries even when a model is unavailable. On an approved prediction it stores a single record in scorepredictions per student, pattern and latest finalized attempt (anchor). Fields include created time in UTC, prediction, version, maximum, factors and initially null actual. The first eligible subsequent paper starting after forecast creation supplies actual, actualAttempt and resolved. A five-minute sweep and history reads reconcile pending predictions. No backfilled predictions. Pending forecasts are not guaranteed if the dashboard is never opened. History is limited to the latest 40 records. Old unresolved rows are retained for audit. Restrict access and define a retention policy before deployment.

**Eligibility.** Accept finalized submitted, timeout or expired standard attempts with valid timestamps, a recognized exam family, positive maximum, consistent question sets, counts and awarded sums. Reject personalized attempts, missing subjects or template, changed duration, nonfinite or implausible scores. A numerical answer of zero counts as an attempt. A format key encodes family, scale, question count, duration and stream, plus a deterministic identifier for exam label, subject counts and configured marking. The key, student and attempt identifiers are excluded from feature matrices. The local dataset is small enough for in-memory batch reads. Large deployments need streaming and indexed incremental extraction.

**Prediction time.** For student u and format p, sort by finalization time. After at least three papers, compute x from the prefix ending at t. Target y is the stored score on the next comparable paper, whose start must follow t. Exclude overlapping next attempts. Calendar splits remove labels unavailable at the next partition boundary. The feature snapshot is frozen at the latest completion, even if analytics is opened later. Days since last attempt measures the gap between the last two completions at that snapshot. Using time until the future exam would leak its date.

**Feature definitions.** Previous three raw marks, their mean, endpoint slope (last minus third-last)/2, population variance and 1/(1 + standard deviation), total completed count, gap in days. Recent rates are unweighted means across up to three papers. Accuracy = right/attempted. Correct, wrong and skipped shares divide by all questions. Completion = 1 − skipped share. Mean response seconds divide recorded milliseconds by 1000 and question count. Zero or implausibly high aggregate timings are missing. Subject and difficulty accuracies use attempted items only (easy 1–2, medium 3, hard 4–5). Chapter features average per-paper chapter rates and measure the proportion below 50%. Sparse chapters may be noisy. Training-fold median imputation retains completely empty columns as zero. Subject summaries omit missing values. Coaching tips are descriptive rules based on the latest weak chapter, skipped share and recent subject accuracy.

## Mathematical model and release decision

For scores s, the reference is (s[t] + s[t−1] + s[t−2])/3. The pipeline fits preprocessing on each training fold only. After median imputation and standardization, linear regression estimates an intercept and coefficients minimizing Σ(y − Xβ)². A random forest averages 60 randomized trees with leaf size ≥5. Gradient boosting adds 50 sequential residual-fitting trees with learning rate 0.05. XGBoost uses 70 regularized boosted trees at 0.05. Depth candidates are 3 and 6 for the first two tree methods and 2 and 4 for XGBoost. Seed 42. Some features are redundant by construction, so linear coefficients are unsuitable as standalone causal explanations.

Use distinct UTC observation days with expanding forward CV inside training. At least two usable folds are required, each with ≥10 prior training examples. Require ≥12 observation days, ≥100 training and ≥30 validation and test samples to compare at all. Tune depth by mean fold MAE. Choose the lowest validation MAE including the baseline. Refit only that learner on development data, then evaluate the untouched test block against the baseline. If the baseline wins, retain its deterministic rule and withhold learned forecasts. Do not select a replacement using test outcomes.

With e = predicted − actual, MAE = mean(|e|), MSE = mean(e²), RMSE = √MSE and R² = 1 − Σe²/Σ(y − mean(y))². R² is null when the denominator is zero. Validation permutation importance measures the rise in MAE after shuffling a feature. At inference the dashboard shows up to three largest signed differences f(x) − f(x with feature j replaced by its development median). These are local sensitivities, not a decomposition, probability or proof of causation.

**Release gates** are conservative engineering assumptions, not a statistical guarantee. All must pass for each format.

- Real provenance and learned winner. At least 300 training examples from 50 students, 100 validation examples and 100 test examples from at least 25 test students.
- Lower mean CV MAE than the baseline. More than 5% MAE improvement on both validation and held-out test. Validation MAE at most 1.5 times training MAE.
- Positive test R² and test MAE below 10% of maximum marks.
- For a student's specific history band (3–5 or 6+), at least 30 held-out observations from 10 students and lower MAE than baseline. No forecast below three attempts, during an active test, or outside the broad numeric range ±maximum. These bounds are only sanity checks.
- The exact manifest version, artifact provenance and format must agree. Uncalibrated intervals are omitted. Use a fresh prospective audit before relying on automated gates. A retrain publishes a new manifest even if it disables a formerly eligible model.

## API contract

All browser requests use the existing Bearer access token. No student ID or training paths are accepted from the browser. No body is needed.

| Express under /api/predictions | Role | Private FastAPI | Result |
|---|---|---|---|
| GET /health | Signed in | GET /health | Mongo health, job state, real version, enabled count |
| POST /predict | Student | POST /predict/{student} | cards, history and minimum. Repeated calls deduplicate by anchor |
| GET /history | Student | GET /history/{student} | predicted and observed scores, dates, versions |
| GET /metrics | Admin | GET /metrics | Latest real eligibility and validation metrics when available |
| POST /retrain | Admin | POST /retrain | 202 queues real-only training, 409 when busy. Poll health |

Private calls use X-Service-Key. The Express layer returns 401 for missing authentication, 403 for role mismatch, 503 for unavailable service. A successful response with prediction null is normal during cold start. Student card status is short_history, not_validated, in_progress, out_of_range or ready. Review reports/README.md for experimental results and future work.


### Dashboard scope update

The student dashboard requests scope=full. The only two forecast slots are JEE Main and MHT-CET. Within each family only the most recently completed eligible format is displayed. Training histories remain separate by format. Full mocks require at least 180 minutes, Physics and Chemistry plus Mathematics (Biology for PCB), no personalized attempt marker and no filtered or practice label in the template name. Other attempts appear in subject-wise practice analytics only. Subject percentages use answered questions in the latest 40 completed attempts. The unscoped analytics endpoint retains its previous behavior for compatibility.

The original report is a historical audit. After this scope change 13 standard full mocks remain and three practice papers are excluded. See reports/full-mock-eligibility.json.

## Experimental mode

Analytics → Next mock score defaults to Production. Choose Experimental to run the synthetic models on your own three or more recent comparable full mocks. Estimates are demonstrations only, with no real-world validation or confidence interval. They are never saved or used for production evaluation. Switching modes does not change training or production release gates.

The student-only POST /api/predictions/experimental uses the authenticated identity and calls private POST /experimental/{student}. It reads artifacts/synthetic/latest.json and the matching Joblib bundle. Run ml/.venv/Scripts/python ml/train.py --synthetic after a fresh checkout. Only the configured 180-minute PCM formats are supported (JEE 24/21/21, +4/−1 and MHT-CET 50/50/50, +1/0). Missing or mismatched models and incompatible histories do not receive a numerical estimate.
