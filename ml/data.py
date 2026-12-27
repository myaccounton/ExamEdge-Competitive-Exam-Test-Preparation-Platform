"""Historical data only. An observation is one finalized paper."""
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
import os
import json
import uuid
from pathlib import Path
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent
MIN_HISTORY = 3
SUBJECTS = ["physics", "chemistry", "mathematics", "biology"]


def database():
    from dotenv import load_dotenv
    from pymongo import MongoClient
    load_dotenv(ROOT.parent / "backend/.env")
    return MongoClient(os.environ["MONGO_URI"], tz_aware=True,
                       serverSelectionTimeoutMS=3000).get_default_database()


def normalize(a, metadata, template):
    exam = a["exam"].upper()
    family = "JEE" if "JEE" in exam else "MHT" if "MHT" in exam else None
    end = a.get("finalizedAt") or a.get("submittedAt")
    start = a["startedAt"]
    responses = a["responses"]
    n = len(responses)
    maximum, score = float(a["totalMarks"]), float(a["score"])
    if (not template or not family or not n or not end or end < start or not a.get("testId")
            or not np.isfinite([score, maximum]).all() or maximum <= 0
            or score > maximum or score < -maximum or a.get("practice")
            or len(set(a["questionIds"])) != n or len(a["questionIds"]) != n
            or {r["questionId"] for r in responses} != set(a["questionIds"])
            or not np.isclose(sum(r["marksAwarded"] for r in responses), score)):
        raise ValueError("inconsistent or nonstandard attempt")
    counts = Counter()
    hits = defaultdict(list)
    for r in responses:
        q = metadata.get(r["questionId"], {})
        subject = str(q.get("subject", "")).lower().strip()
        if subject == "math":
            subject = "mathematics"
        if r.get("selectedOption") is None:
            counts["skip"] += 1
            continue
        correct = int(r["isCorrect"])
        counts["right" if correct else "wrong"] += 1
        if subject in SUBJECTS:
            hits[subject].append(correct)
        if q.get("chapter"):
            hits["chapter:" + subject + "/" + q["chapter"]].append(correct)
        level = q.get("difficulty")
        if level in range(1, 6):
            hits["easy" if level < 3 else "medium" if level == 3 else "hard"].append(correct)
    if [counts[k] for k in ("right", "wrong", "skip")] != [
            a["correctCount"], a["wrongCount"], a["unattemptedCount"]]:
        raise ValueError("counts disagree")
    attempted = n - counts["skip"]
    seconds = sum(r.get("timeTaken") or 0 for r in responses) / 1000
    chapters = {k[8:]: float(np.mean(v)) for k, v in hits.items() if k.startswith("chapter:")}
    duration = round((a["endsAt"] - start).total_seconds())
    if duration <= 0:
        raise ValueError("invalid duration")
    # No pooling across formats, question counts, durations or mark scales.
    pattern = f"{family}-{maximum:g}-{n}-{duration}-{'PCB' if 'PCB' in exam else 'PCM'}"
    marking = template.get("marking") or {}
    if not marking or template.get("durationMs") != duration*1000:
        raise ValueError("missing or changed configuration")
    subjects = Counter()
    for qid in a["questionIds"]:
        subject = metadata.get(qid, {}).get("subject")
        if not subject:
            raise ValueError("unknown subject")
        subjects[subject.strip().lower()] += 1
    config = json.dumps([subjects, marking, exam], sort_keys=True)
    # Opaque format key only, never a feature or a student identifier.
    pattern += "-" + uuid.uuid5(uuid.NAMESPACE_URL, config).hex
    if len(subjects) == 1:
        label = next(iter(subjects))
        label = label.title() if label in SUBJECTS else "Subject"
        pattern = pattern.replace("-PCM-", "-" + label + "-")
    return dict(marking=marking, subject_counts=dict(subjects), student=str(a["userId"]), attempt=str(a["_id"]), pattern=pattern,
                family=family, maximum=maximum, score=score, start=start, end=end,
                accuracy=counts["right"]/attempted if attempted else np.nan,
                correct=counts["right"]/n, incorrect=counts["wrong"]/n,
                skipped=counts["skip"]/n, seconds=seconds/n if 0 < seconds <= duration*1.1 else np.nan,
                chapters=chapters, **{k: float(np.mean(hits[k])) if hits[k] else np.nan
                                     for k in SUBJECTS + ["easy", "medium", "hard"]})


def full_mock(template, attempt):
    if not template or attempt.get("practice") or template.get("durationMs", 0) < 10800000:
        return False
    name = template.get("name", "").lower()
    if "filtered" in name or "practice" in name:
        return False
    subjects = {str(subject).strip().lower() for section in template.get("sections", [])
                for subject in section.get("subjects", [])}
    third = {"biology"} if "PCB" in attempt.get("exam", "").upper() else {"mathematics", "math"}
    return {"physics", "chemistry"} <= subjects and bool(third & subjects)


def extract(db, user=None):
    query = {"status": {"$in": ["submitted", "timeout", "expired"]}}
    if user is not None:
        query["userId"] = user
    keys = "userId testId exam startedAt endsAt submittedAt finalizedAt responses totalMarks score questionIds correctCount wrongCount unattemptedCount practice"
    docs = list(db.testattempts.find(query, dict.fromkeys(keys.split(), 1)))
    ids = list({i for a in docs for i in a.get("questionIds", [])})
    meta = {q["_id"]: q for q in db.questions.find({"_id": {"$in": ids}},
                                                    {"subject": 1, "chapter": 1, "difficulty": 1})}
    templates = {t["_id"]: t for t in db.tests.find({}, {"durationMs":1,"marking":1,"name":1,"sections.subjects":1})}
    rows = []
    for a in docs:
        try:
            template = templates.get(a.get("testId"))
            if full_mock(template, a):
                rows.append(normalize(a, meta, template))
        except (TypeError, ValueError, KeyError, AttributeError, OverflowError):
            continue
    return rows, len(docs) - len(rows)


def groups(rows):
    result = defaultdict(list)
    for row in rows:
        result[row["pattern"], row["student"]].append(row)
    return {key: sorted(seq, key=lambda r: (r["end"], r["attempt"])) for key, seq in result.items()}


def features(history):
    recent = history[-3:]
    scores = np.array([r["score"] for r in recent])
    out = dict(previous=scores[-1], lag2=scores[-2], lag3=scores[-3],
               recent=scores.mean(), trend=(scores[-1]-scores[0])/2,
               variance=scores.var(), consistency=1/(1+scores.std()), completed=len(history),
               days_since_last=(history[-1]["end"]-history[-2]["end"]).total_seconds()/86400)
    for k in SUBJECTS + ["easy", "medium", "hard", "accuracy", "correct", "incorrect", "skipped", "seconds"]:
        values = [r[k] for r in recent if np.isfinite(r[k])]
        out[k] = np.mean(values) if values else np.nan
    out["completion"] = 1 - out["skipped"]
    chapters = [v for r in recent for v in r["chapters"].values()]
    out["chapter_mean"] = np.mean(chapters) if chapters else np.nan
    out["weak_chapters"] = np.mean(np.array(chapters) < .5) if chapters else np.nan
    return out


def samples(rows):
    by_pattern = defaultdict(list)
    for (pattern, student), seq in groups(rows).items():
        for i in range(MIN_HISTORY, len(seq)):
            target = seq[i]
            if seq[i-1]["end"] >= target["start"]:
                continue
            by_pattern[pattern].append(dict(**features(seq[:i]), target=target["score"],
                asof=seq[i-1]["end"], label_time=target["end"], student=student))
    return {p: pd.DataFrame(v).sort_values("asof").reset_index(drop=True) for p, v in by_pattern.items()}


def synthetic(seed=42, students=60, rounds=20):
    rng = np.random.default_rng(seed)
    for family, n, positive, penalty in [("JEE", 66, 4, 1), ("MHT", 150, 1, 0)]:
        for u in range(students):
            skill = rng.uniform(.25, .85)
            growth = rng.uniform(-.005, .015)
            for i in range(rounds):
                start = datetime(2024, 1, 1, tzinfo=timezone.utc) + timedelta(days=4*i, minutes=u)
                ability = np.clip(skill + growth*i + rng.normal(0,.055), .1,.98)
                attempted = rng.binomial(n, .55+.44*ability)
                right = rng.binomial(attempted, ability)
                wrong = attempted-right
                def rate(delta=0):
                    return float(np.clip(ability+delta+rng.normal(0,.1),0,1))
                yield dict(pattern=f"{family}-{n*positive}-{n}-10800-PCM", student=str(u),
                    attempt=str(i), start=start, end=start+timedelta(hours=3),
                    score=positive*right-penalty*wrong, maximum=n*positive, family=family,
                    accuracy=right/max(1,attempted), correct=right/n, incorrect=wrong/n,
                    skipped=1-attempted/n, seconds=rng.uniform(30,65),
                    physics=rate(), chemistry=rate(), mathematics=rate(), biology=np.nan,
                    easy=rate(.1), medium=rate(), hard=rate(-.15),
                    chapters={str(j): rate() for j in range(6)})
