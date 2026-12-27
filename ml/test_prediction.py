import os
import unittest
import tempfile
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import joblib
import pandas as pd
from bson import ObjectId
from fastapi.testclient import TestClient
from pymongo import MongoClient
from sklearn.linear_model import LinearRegression

from data import full_mock, synthetic, samples, normalize, features, MIN_HISTORY
from train import partitions, folds, META
import service


class Dataset(unittest.TestCase):
    def setUp(self):
        self.rows = list(synthetic(students=2))[:20]

    def test_full_paper_only(self):
        template = dict(name="Mock",durationMs=10800000,sections=[{"subjects":["Physics","Chemistry","Mathematics"]}])
        self.assertTrue(full_mock(template,{}))
        self.assertFalse(full_mock(template,{"practice":{"mode":"standard"}}))
        self.assertFalse(full_mock(dict(template,durationMs=3600000),{}))
        self.assertFalse(full_mock(dict(template,sections=[{"subjects":["Physics"]}]),{}))
        self.assertFalse(full_mock(dict(template,name="Filtered practice test"),{}))

    def test_target_is_not_input(self):
        a = samples(self.rows)
        key = self.rows[0]["pattern"]
        first = a[key].iloc[0]
        self.assertEqual(first.target,self.rows[MIN_HISTORY]["score"])
        self.rows[MIN_HISTORY].update(score=999,accuracy=-10,physics=999)
        other = samples(self.rows)[key].iloc[0]
        pd.testing.assert_series_equal(first.drop(META),other.drop(META))
        self.assertFalse({"student","attempt","pattern","target","testId"} & set(features(self.rows[:3])))

    def test_no_overlap_or_cross_pattern(self):
        self.assertFalse(samples(self.rows[:3]))
        rows = self.rows[:4]
        rows[-1]["start"] = rows[-2]["end"]
        self.assertFalse(samples(rows))
        rows[-1]["pattern"] = "other"
        self.assertFalse(samples(rows))

    def test_time_splits(self):
        for frame in samples(list(synthetic(students=12))).values():
            a,b,c = partitions(frame)
            for train, future in [(a,b),(b,c),*folds(a)]:
                self.assertLess(train.label_time.max(),future["asof"].min())

    def test_consistency_and_numerical_zero(self):
        now = datetime.now(timezone.utc)
        row = dict(_id=1,userId=2,testId=3,exam="JEE Main",startedAt=now,endsAt=now+timedelta(hours=1),
            submittedAt=now+timedelta(minutes=10),score=-1,totalMarks=4,questionIds=[1],
            responses=[dict(questionId=1,selectedOption=0,marksAwarded=-1,isCorrect=False)],
            correctCount=0,wrongCount=1,unattemptedCount=0)
        meta = {1:dict(subject="Physics",difficulty=3,chapter="Heat")}
        template = dict(marking={"wrong":1},durationMs=3600000)
        self.assertEqual(normalize(row,meta,template)["incorrect"],1)
        for changes in [dict(score=2),dict(totalMarks=0),dict(questionIds=[1,1]),dict(practice={"mode":"x"})]:
            with self.assertRaises(ValueError):
                normalize({**row,**changes},meta,template)

    def test_demo_provenance_and_format(self):
        seq = self.rows[:4]
        key = seq[-1]["pattern"]
        seq[-1].update(marking=dict(mode="UNIFORM_NEGATIVE", correct=4, wrong=1),
                       subject_counts=dict(physics=24, chemistry=21, mathematics=21))
        pattern = key + "-fixture"
        info = dict(source="synthetic",version="demo",patterns={key:dict(winner="Linear")})
        with tempfile.TemporaryDirectory() as tmp, patch.object(service, "STORE", Path(tmp)):
            folder = Path(tmp)/"synthetic"/"demo"
            folder.mkdir(parents=True)
            x = pd.DataFrame({"previous":[10,20]})
            model = LinearRegression().fit(x,[12,16])
            bundle = dict(model=model,columns=["previous"],reference={"previous":15},pattern=key)
            for source, expected in [("real","demo_unavailable"), ("synthetic","experimental")]:
                joblib.dump(dict(bundle,source=source), folder/(key+".joblib"))
                card = service.experimental_card(pattern, seq, info)
                self.assertEqual(card["status"], expected)
            self.assertIsNotNone(card["prediction"])
            seq[-1]["marking"]["wrong"] = 0
            self.assertEqual(service.experimental_card(pattern, seq, info)["status"],"unsupported")
            self.assertEqual(service.experimental_card(pattern, seq[:2], info)["status"],"short_history")

    def test_synthetic_never_enabled(self):
        seq = self.rows[:4]
        p = seq[0]["pattern"]
        info = {"source":"synthetic","patterns":{p:{"enabled":True}}}
        self.assertIsNone(service.forecast(None,None,p,seq,info)["prediction"])
        self.assertEqual(service.forecast(None,None,p,seq[:2],info)["status"],"short_history")


@unittest.skipUnless(os.environ.get("ML_TEST_MONGO")=="1","requires disposable local MongoDB")
class Integration(unittest.TestCase):
    def test_private_api_and_outcomes(self):
        client = MongoClient("mongodb://127.0.0.1:27017",tz_aware=True,serverSelectionTimeoutMS=3000)
        name = "examedge_ml_test_" + uuid.uuid4().hex
        db = client[name]
        self.addCleanup(client.close)
        def cleanup():
            with MongoClient("mongodb://127.0.0.1:27017") as cleanup_client:
                cleanup_client.drop_database(name)
        self.addCleanup(cleanup)
        uid = ObjectId()
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            key = root/"test-key"
            key.write_text("fixture")
            with patch.object(service,"database",return_value=db), patch.object(service,"KEY",key), TestClient(service.app) as api:
                self.assertEqual(api.get("/health").status_code,403)
                api.headers["X-Service-Key"]="fixture"
                self.assertEqual(api.get("/health").status_code,200)
                self.assertEqual([c["family"] for c in api.post("/predict/"+str(uid)).json()["cards"]],["JEE","MHT"])
                demo = api.post("/experimental/"+str(uid)).json()
                self.assertEqual(demo["mode"], "experimental")
                self.assertEqual(demo["history"], [])
                self.assertEqual(db.scorepredictions.count_documents({}), 0)
                self.assertEqual(api.get("/metrics").json()["source"],"real")
                with patch.object(service,"run") as job:
                    self.assertEqual(api.post("/retrain").status_code,202)
                    job.assert_called_once()
                # Isolated model fixture exercises storage, not an evaluation result.
                seq = list(synthetic(students=1))[:5]
                for r in seq:
                    r["student"]=str(uid)
                pattern = seq[0]["pattern"]
                info = dict(version="fixture",source="real",patterns={pattern:
                    dict(enabled=True,approved=["3-5"],checks={"fixture":True})})
                folder = root/"real"/"fixture"
                folder.mkdir(parents=True)
                x = pd.DataFrame([features(seq[:3]), features(seq[:4])])[["previous"]]
                model = LinearRegression().fit(x,[80,90])
                joblib.dump(dict(model=model,source="real",pattern=pattern,columns=["previous"],
                            reference={"previous":80}),folder/(pattern+".joblib"))
                with patch.object(service,"STORE",root),patch.object(service,"manifest",return_value=info),patch.object(service,"extract",return_value=(seq,0)):
                    for _ in range(2):
                        data = api.post("/predict/"+str(uid)).json()
                        self.assertEqual(data["cards"][0]["status"],"ready")
                        self.assertEqual(len(data["history"]),1)
                    self.assertEqual(api.get("/history/"+str(ObjectId())).json()["history"],[])
                    now = datetime.now(timezone.utc)
                    seq.append(dict(seq[-1],attempt="next",score=88,start=now+timedelta(seconds=2),end=now+timedelta(hours=1)))
                    self.assertEqual(api.get("/history/"+str(uid)).json()["history"][0]["actual"],88)
