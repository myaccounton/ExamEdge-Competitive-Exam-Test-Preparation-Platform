"""Independent synthetic stress test. Never used to change selection or production gates."""
import json
import joblib
import pandas as pd
from data import synthetic, groups, features
from train import STORE, metrics

def main():
    source = STORE/"synthetic"
    info = json.loads((source/"latest.json").read_text())
    assert info["source"] == "synthetic"
    folder = source/info["version"]
    cohorts = groups(list(synthetic(seed=1541,students=100,rounds=11)))
    results = {}
    for pattern in info["patterns"]:
        bundle = joblib.load(folder/(pattern+".joblib"))
        histories = [s for (p,_),s in cohorts.items() if p==pattern]
        results[pattern] = {}
        for length in [3,6,10]:
            x = pd.DataFrame([features(seq[:length]) for seq in histories])[bundle["columns"]]
            y = [seq[length]["score"] for seq in histories]
            estimate = bundle["model"].predict(x) if bundle["model"] is not None else x.recent.to_numpy()
            result = dict(selected=metrics(y,estimate),baseline=metrics(y,x.recent.to_numpy()))
            results[pattern][length] = result
            print(pattern,length,round(result["selected"]["MAE"],2),round(result["baseline"]["MAE"],2))
    (folder/"history.json").write_text(json.dumps(dict(source="synthetic",version=info["version"],
                    seed=1541,results=results),indent=2))

if __name__ == "__main__":
    main()
