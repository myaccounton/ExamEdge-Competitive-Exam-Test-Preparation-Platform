# ExamEdge | Next comparable mock score

## Experimental report for project review

**No real-world accuracy claim is supported.** The local database is a development source. Even genuine stored records can belong to demo accounts. The experiment below evaluates the implementation with simulated histories. No synthetic forecast is served to students.

### Data audit

The read-only scan found 16 submitted attempts across three accounts. Two personalized MHT-CET papers were excluded because their selection policy targets weaknesses. The following table counts standard papers. The student count under eligible pairs is especially important. Only one account contributed targets in either full format.

| Local format | Standard attempts | Eligible next-score pairs | Decision |
|---|---:|---:|---|
| JEE, 66 questions, 264 marks, 180 min | 6 | 2 | Withhold |
| JEE Physics, 10 questions, 40 marks, 60 min | 1 | 0 | Withhold |
| MHT-CET PCM, 150 questions, 150 marks, 180 min | 7 | 3 | Withhold |

These are configured ExamEdge scales. The JEE paper has 24 Physics, 21 Chemistry and 21 Mathematics questions, +4 correct and −1 wrong. The local CET template has 50 per subject and +1/0. Extrapolation to a 300-mark JEE or 200-mark CET paper would be unjustified. See [eligibility.json](eligibility.json).

### Experimental design

For each family, a seeded generator (42) produced 60 simulated students × 20 rounds. Each student has a latent skill, personal growth rate and random exam-day shock. Completion and correct counts use binomial draws. Historical subject and chapter rates are noisy proxies for that round's skill. They are not independent empirical observations. Marks are derived from the simulated counts. Timing and scheduling are simplified. Nothing is inserted into MongoDB.

Each format produced 1,020 pairs after a three-paper warmup. Calendar-day cuts at roughly 60% and 80%, followed by boundary purging, yielded 540 training, 120 validation and 240 held-out samples. Another 120 pairs had labels crossing a cut. Three expanding training folds use an analogous purge. Students recur across time, which tests the intended returning-student use case. Within the final time block earlier outcomes can inform later predictions only after they were available. This is rolling one-step evaluation, not a single multi-step forecast.

### Model selection on synthetic data

All numbers below are **MAE in marks**, lower is better. CV is the unweighted mean across forward folds for the best depth within each model. Train is in-sample. Validation selected one winner per format before evaluating any final test outcome.

| Model | JEE CV | Train | Validation | CET CV | Train | Validation |
|---|---:|---:|---:|---:|---:|---:|
| Mean of previous three | 25.00 | 24.81 | 20.86 | 9.73 | 9.85 | 10.38 |
| Linear regression | 24.78 | 22.86 | **19.10** | 10.79 | 9.57 | **9.94** |
| Random forest | 25.07 | 21.49 | 20.83 | 10.55 | 8.75 | 10.33 |
| Gradient boosting | 26.38 | 19.93 | 22.31 | 11.21 | 8.27 | 10.68 |
| XGBoost | 25.42 | 20.83 | 20.93 | 10.89 | 8.61 | 10.52 |

Depth 3 won for both random forest and gradient boosting, depth 2 for XGBoost. Gradient boosting's lower training error did not generalize. CET linear regression already trailed the simple average in forward CV. The selection rule still chose it on validation and the release gate independently checks CV.

### Frozen test results on synthetic data

| Pattern | Model | MAE | MSE | RMSE | R² | Mean prediction minus actual | 90th percentile absolute error |
|---|---|---:|---:|---:|---:|---:|---:|
| JEE | Linear | 23.08 | 852.11 | 29.19 | 0.839 | +3.22 | 45.28 |
| JEE | Recent mean | 24.27 | 930.78 | 30.51 | 0.824 | −4.19 | 48.43 |
| CET | Linear | 10.54 | 172.29 | 13.13 | 0.868 | −0.97 | 21.65 |
| CET | Recent mean | 10.53 | 178.50 | 13.36 | 0.863 | −1.41 | 22.03 |

JEE improved MAE by about 4.89%, below the 5% threshold. CET was about 0.12% worse on MAE despite a slightly lower RMSE. The chosen loss prioritizes typical absolute mark errors. The test results were not used to switch learners. R² measures explained variation, not the probability that an estimate is correct.

![Synthetic JEE held-out points and residuals](JEE-264-66-10800-PCM.png)

![Synthetic MHT-CET held-out points and residuals](MHT-150-150-10800-PCM.png)

The diagonal represents perfect agreement. A negative plotted residual means overprediction. The JEE tail includes a large overestimate, so an average error cannot be used as a personal error bound. No calibrated interval is available.

Validation permutation importance (increase in MAE after shuffling, four repeats) put historical accuracy and chapter mean first for both formats. In JEE the increases were 16.47 and 10.22 marks. In CET they were 4.41 and 2.26. Correlated inputs and simulated skill proxies limit interpretation. See [full comparison, folds, tuning, checks and importances](synthetic.json).

### History length sensitivity

The main held-out block contains only six-or-more-history cases. A separate synthetic cohort (seed 1541, 100 new simulated students per exam) exercised the frozen pipelines with different amounts of history. Each cell gives selected MAE / recent-mean MAE.

| Prior papers | JEE | CET |
|---:|---:|---:|
| 3 | 21.62 / 23.28 | 9.55 / 10.18 |
| 6 | 23.70 / 24.65 | 10.35 / 10.81 |
| 10 | 20.58 / 20.98 | 10.46 / 11.07 |

Three is the minimum required by the lag design. These results verify computation at the boundary, not a clinically or educationally validated threshold. This independent simulation does not override the original holdout or the real-data support checks. See [history metrics](history.json).

### Limitations and next study

Collect representative completed mocks under consistent marking policies with appropriate permissions and retention controls. Preserve immutable subject, chapter, difficulty and scoring snapshots per attempt. Current joins use the present question metadata and test configuration, so later edits or deletions can affect historical features. Use a fresh, prospectively locked time window for each promotion review. Repeatedly testing on the same history is not independent validation. Conduct a student-disjoint evaluation, assess cohort drift, estimate student-clustered uncertainty on MAE gains, check subgroup errors and reserve an independent calibration block for conformal intervals. Until then, withhold numerical advice. No score estimate should decide admissions or grades.

