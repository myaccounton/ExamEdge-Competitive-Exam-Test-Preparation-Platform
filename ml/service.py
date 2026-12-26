"""Private loopback API. Express is the identity and role boundary."""
import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import json
import logging
import secrets
import threading

from bson import ObjectId
from fastapi import FastAPI, HTTPException, Depends, Header, BackgroundTasks
import joblib
import numpy as np
import pandas as pd
from pymongo.errors import DuplicateKeyError

from data import ROOT, MIN_HISTORY, SUBJECTS, database, extract, groups, features
from train import STORE, run

KEY = ROOT / ".service-key"
training = threading.Lock()
last_job = "idle"


def manifest():
    file = STORE / "real/latest.json"
    if not file.exists():
        return {"source":"real", "patterns":{}}
    info = json.loads(file.read_text())
    if info.get("source") != "real":
        raise HTTPException(503, "Invalid artifact provenance")
    return info


def authorize(x_service_key: str = Header(default="")):
    if not x_service_key or not secrets.compare_digest(x_service_key, KEY.read_text().strip()):
        raise HTTPException(403, "Private endpoint")


def reconcile(db, uid, histories):
    for row in db.scorepredictions.find({"student":uid,"actual":None}):
        seq = histories.get((row["pattern"],str(uid)), [])
        matches = [r for r in seq if r["start"] > row["created"]]
        if matches:
            target = min(matches, key=lambda x:x["start"])
            db.scorepredictions.update_one({"_id":row["_id"],"actual":None},
                {"$set":{"actual":target["score"],"actualAttempt":target["attempt"],
                         "resolved":target["end"]}})


def sweep(db):
    for uid in db.scorepredictions.distinct("student", {"actual":None}):
        reconcile(db,uid,groups(extract(db,uid)[0]))


async def monitor(db):
    while True:
        try:
            await asyncio.to_thread(sweep,db)
        except Exception:
            logging.exception("Prediction reconciliation failed")
        await asyncio.sleep(300)


@asynccontextmanager
async def lifespan(app):
    if not KEY.exists():
        KEY.write_text(secrets.token_urlsafe(36))
    db = database()
    app.state.db = db
    db.scorepredictions.create_index([("student",1),("pattern",1),("anchor",1)],unique=True)
    task = asyncio.create_task(monitor(db))
    try:
        yield
    finally:
        task.cancel()
        db.client.close()


app = FastAPI(lifespan=lifespan, dependencies=[Depends(authorize)], docs_url=None, redoc_url=None)


@app.get("/health")
def health():
    app.state.db.command("ping")
    info = manifest()
    return dict(ok=True, job=last_job, version=info.get("version"),
                enabled=sum(bool(v["enabled"]) for v in info["patterns"].values()))


@app.get("/metrics")
def metrics():
    return manifest()


def history(db,uid,seqs):
    fields = dict.fromkeys(["created","pattern","version","prediction","actual","resolved","maximum"],1)
    return list(db.scorepredictions.find({"student":uid,"pattern":{"$in":[p for p,_ in seqs]}},{**fields,"_id":0}).sort("created",-1).limit(40))


def student_data(student):
    if not ObjectId.is_valid(student):
        raise HTTPException(400,"Invalid student")
    db = app.state.db
    uid = ObjectId(student)
    sequences = groups(extract(db,uid)[0])
    reconcile(db,uid,sequences)
    return db,uid,sequences


@app.get("/history/{student}")
def previous(student: str):
    db,uid,seqs = student_data(student)
    return {"history":history(db,uid,seqs)}


def describe(pattern,seq):
    last = seq[-1]
    subjects = {}
    for key in SUBJECTS:
        rates = [r[key] for r in seq[-3:] if np.isfinite(r[key])]
        if rates:
            subjects[key] = round(100*float(np.mean(rates)),1)
    tips = []
    if last["chapters"]:
        weakest = min(last["chapters"],key=last["chapters"].get)
        if last["chapters"][weakest] < .7:
            tips.append("Review missed questions in " + weakest.replace("/", " · ") + ".")
    if last["skipped"] > .2:
        tips.append("Try a timed section and reserve the last five minutes for skipped questions.")
    if not tips and subjects:
        tips.append("Revisit " + min(subjects,key=subjects.get) + " before your next mock.")
    return dict(pattern=pattern, family=last["family"], maximum=last["maximum"],
                count=len(seq), previous=last["score"], minimum=MIN_HISTORY,
                average=round(float(np.mean([r["score"] for r in seq[-3:]])),2),
                subjects=subjects, tips=tips, prediction=None, factors=[])


def forecast(db,uid,pattern,seq,info):
    card = describe(pattern,seq)
    if len(seq)<MIN_HISTORY:
        return dict(card,status="short_history")
    report = info["patterns"].get(pattern,{})
    bucket = "3-5" if len(seq)<6 else "6+"
    if (info["source"]!="real" or not report.get("enabled") or bucket not in report["approved"]
            or not report.get("checks") or not all(report["checks"].values())):
        return dict(card,status="not_validated")
    if db.testattempts.find_one({"userId":uid,"status":"in_progress"},{"_id":1}):
        return dict(card,status="in_progress")
    last = seq[-1]
    key = dict(student=uid,pattern=pattern,anchor=last["attempt"])
    saved = db.scorepredictions.find_one(key)
    if not saved:
        bundle = joblib.load(STORE/"real"/info["version"]/(pattern+".joblib"))
        if bundle.get("source") != "real" or bundle.get("pattern") != pattern:
            raise HTTPException(503, "Artifact mismatch")
        model = bundle["model"]
        x = pd.DataFrame([features(seq)])[bundle["columns"]]
        value = float(model.predict(x)[0])
        if not np.isfinite(value) or not -last["maximum"] <= value <= last["maximum"]:
            return dict(card,status="out_of_range")
        deltas = {}
        for col in x.columns:
            changed = x.copy()
            changed[col] = bundle["reference"][col]
            deltas[col] = round(value - float(model.predict(changed)[0]),2)
        factors = sorted(deltas.items(),key=lambda pair:-abs(pair[1]))[:3]
        row = dict(**key, created=datetime.now(timezone.utc), version=info["version"],
                   prediction=round(value,1),maximum=last["maximum"],actual=None,factors=factors)
        try:
            db.scorepredictions.insert_one(row)
        except DuplicateKeyError:
            pass
        saved = db.scorepredictions.find_one(key)
    return dict(card,status="ready",prediction=saved["prediction"],factors=saved["factors"],
                version=saved["version"])


@app.post("/predict/{student}")
def predict(student: str):
    db,uid,seqs = student_data(student)
    info = manifest()
    # Pick one recent format per family without pooling different marking scales.
    latest = {}
    for (pattern, _), seq in sorted(seqs.items(), key=lambda item: item[1][-1]["end"]):
        latest[seq[-1]["family"]] = (pattern, seq)
    cards = [forecast(db, uid, *latest[family], info) if family in latest else
             dict(family=family, status="no_history", count=0, minimum=MIN_HISTORY, prediction=None)
             for family in ("JEE", "MHT")]
    return dict(cards=cards,history=history(db,uid,seqs),minimum=MIN_HISTORY)


def retrain():
    global last_job
    try:
        run()
        last_job = "completed"
    except Exception:
        logging.exception("Retraining failed")
        last_job = "failed"
    finally:
        training.release()


@app.post("/retrain",status_code=202)
def enqueue(tasks: BackgroundTasks):
    global last_job
    if not training.acquire(blocking=False):
        raise HTTPException(409,"Training in progress")
    last_job = "training"
    tasks.add_task(retrain)
    return {"job":last_job}
