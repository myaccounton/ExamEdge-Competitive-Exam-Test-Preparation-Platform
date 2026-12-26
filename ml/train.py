"""Run python train.py [--synthetic]. Model selection never reads test outcomes."""
import argparse
from collections import Counter
from datetime import datetime, timezone
import json
import joblib
import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.ensemble import RandomForestRegressor, GradientBoostingRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import TimeSeriesSplit
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.inspection import permutation_importance
from data import ROOT, extract, database, synthetic, samples

BASE = "Recent average"
STORE = ROOT / "artifacts"
META = ["student", "asof", "label_time", "target"]


def candidates():
    yield "Linear", {}, LinearRegression()
    for depth in (3, 6):
        yield "Random forest", {"max_depth": depth}, RandomForestRegressor(
            n_estimators=60, min_samples_leaf=5, random_state=42, max_depth=depth, n_jobs=1)
        yield "Gradient boosting", {"max_depth": depth}, GradientBoostingRegressor(
            n_estimators=50, learning_rate=.05, max_depth=depth, random_state=42)
    try:
        from xgboost import XGBRegressor
    except ImportError:
        return
    for depth in (2, 4):
        yield "XGBoost", {"max_depth": depth}, XGBRegressor(
            n_estimators=70, learning_rate=.05, max_depth=depth, n_jobs=1, random_state=42)


def metrics(y, pred):
    mse = float(mean_squared_error(y, pred))
    return dict(n=len(y), MAE=float(mean_absolute_error(y, pred)), MSE=mse,
                RMSE=float(np.sqrt(mse)), R2=float(r2_score(y, pred)) if len(set(y)) > 1 else None,
                bias=float(np.mean(pred - np.array(y))), p90=float(np.percentile(abs(pred-np.array(y)),90)))


def partitions(frame):
    dates = frame["asof"].dt.floor("D")
    days = np.sort(dates.unique())
    if len(days) < 12:
        return None
    a, b = days[int(.6*len(days))], days[int(.8*len(days))]
    return (frame[(dates < a) & (frame.label_time < a)],
            frame[(dates >= a) & (dates < b) & (frame.label_time < b)],
            frame[dates >= b])


def folds(train):
    days = train["asof"].dt.floor("D")
    unique = np.sort(days.unique())
    for _, idx in TimeSeriesSplit(n_splits=3).split(unique):
        prior = train[train.label_time < unique[idx[0]]]
        future = train[days.isin(unique[idx])]
        if len(prior) >= 10 and len(future):
            yield prior, future


def plot(path, test, pred, title):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, axes = plt.subplots(1,2,figsize=(10,4),layout="constrained")
    y = test.target.to_numpy()
    axes[0].scatter(y,pred,alpha=.5,color="#5146dd",s=14)
    axes[0].plot([min(y),max(y)],[min(y),max(y)],"--",color="#172047")
    axes[0].set(xlabel="Actual marks", ylabel="Predicted marks")
    axes[1].hist(y-pred,bins=16,color="#087f78",edgecolor="white")
    axes[1].axvline(0,color="#172047",linestyle="--")
    axes[1].set(xlabel="Residual (actual − predicted)",ylabel="Samples")
    fig.suptitle(title)
    fig.savefig(path,dpi=130)
    plt.close(fig)


def evaluate(frame, pattern, source, folder):
    parts = partitions(frame)
    report = dict(samples=len(frame), students=int(frame.student.nunique()), enabled=False)
    if parts is None or min(map(len,parts)) < 30 or len(parts[0]) < 100:
        return dict(report, status="insufficient chronological data")
    train, val, test = parts
    cv = list(folds(train))
    if len(cv) < 2:
        return dict(report, status="insufficient forward folds")
    cols = train.drop(columns=META).columns.tolist()
    def fit(model, data):
        return clone(model).fit(data[cols], data.target)
    def predict(model, data):
        return model.predict(data[cols]) if model is not None else data.recent.to_numpy()
    def score(model, data):
        return metrics(data.target, predict(model, data))
    models = {BASE: None}
    results = {BASE: dict(validation=score(None,val), train=score(None,train),
                          cv=[score(None,b)["MAE"] for _,b in cv])}
    tuning = {}
    for name, params, reg in candidates():
        pipe = make_pipeline(SimpleImputer(strategy="median",keep_empty_features=True),
                             StandardScaler(), reg)
        errors = [score(fit(pipe,a), b)["MAE"] for a,b in cv]
        tuning.setdefault(name,[]).append(dict(params=params, MAE=float(np.mean(errors))))
        if name not in results or np.mean(errors) < np.mean(results[name]["cv"]):
            fitted = fit(pipe, train)
            models[name] = fitted
            results[name] = dict(params=params, cv=errors, train=score(fitted,train),
                                 validation=score(fitted,val))
    winner = min(results, key=lambda k: results[k]["validation"]["MAE"])
    selected = models[winner]
    # Permute only validation columns. No test-driven tuning or reselection.
    if selected is None:
        importance = {"recent": 1.0}
    else:
        imp = permutation_importance(selected,val[cols],val.target,scoring="neg_mean_absolute_error",
                                     random_state=42,n_repeats=4)
        importance = dict(sorted(zip(cols,imp.importances_mean.tolist()),key=lambda x:-x[1]))
    dev = pd.concat([train,val])
    final = fit(selected,dev) if selected is not None else None
    pred = predict(final,test)
    hold = metrics(test.target,pred)
    baseline = score(None,test)
    buckets, approved = {}, []
    for name, mask in [("3-5",test.completed < 6), ("6+",test.completed >= 6)]:
        group = test[mask]
        if len(group):
            stats = metrics(group.target,pred[mask.to_numpy()])
            ref = score(None,group)
            buckets[name] = dict(selected=stats, baseline=ref,students=int(group.student.nunique()))
            if len(group)>=30 and group.student.nunique()>=10 and stats["MAE"] < ref["MAE"]:
                approved.append(name)
    best = results[winner]
    max_marks = float(pattern.split("-")[1])
    checks = dict(real=source=="real", learned=winner!=BASE, enough_train=len(train)>=300,
        diverse=train.student.nunique()>=50, validation=len(val)>=100, test=len(test)>=100,
        test_students=test.student.nunique()>=25,
        cv=bool(np.mean(best["cv"]) < np.mean(results[BASE]["cv"])),
        validation_gain=best["validation"]["MAE"] < .95*results[BASE]["validation"]["MAE"],
        holdout_gain=hold["MAE"] < .95*baseline["MAE"],
        generalization=best["validation"]["MAE"] <= 1.5*best["train"]["MAE"],
        absolute_error=hold["MAE"] < .1*max_marks, positive_r2=(hold["R2"] or 0)>0,
        supported_history=bool(approved))
    joblib.dump(dict(source=source, pattern=pattern, model=final, columns=cols, reference=dev[cols].median().fillna(0).to_dict()),
                folder/(pattern+".joblib"))
    plot(folder/(pattern+".png"),test,pred,f"{source.upper()} • {pattern} • {winner} • held-out")
    return dict(report,status="evaluated",winner=winner, comparison=results, tuning=tuning,
                splits=list(map(len,parts)),test=hold,baseline=baseline,importance=importance,
                history=buckets,approved=approved,checks=checks,enabled=all(checks.values()),
                last_label=frame.label_time.max().isoformat())


def run(sim=False):
    source = "synthetic" if sim else "real"
    version = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    folder = STORE/source/version
    folder.mkdir(parents=True)
    if sim:
        rows, excluded = list(synthetic()),0
    else:
        db = database()
        try:
            rows,excluded = extract(db)
        finally:
            db.client.close()
    frames = samples(rows)
    report = dict(version=version,source=source,included=len(rows),excluded=excluded,patterns={})
    for key,count in Counter(r["pattern"] for r in rows).items():
        detail = evaluate(frames[key],key,source,folder) if key in frames else dict(
            status="no eligible pairs",enabled=False,samples=0)
        report["patterns"][key] = dict(detail,attempts=count)
    payload = json.dumps(report,indent=2,allow_nan=False)
    (folder/"report.json").write_text(payload)
    latest = folder.parent/"latest.json"
    temp = folder/"publish.json"
    temp.write_text(payload)
    temp.replace(latest)
    print(folder, flush=True)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--synthetic", action="store_true")
    run(parser.parse_args().synthetic)

