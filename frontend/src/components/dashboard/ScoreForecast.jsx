import React, { useEffect, useState } from "react";
import { TrendingUp } from "lucide-react";
import { apiFetch } from "../../services/api.js";
import "./scoreForecast.css";

function Forecast({card, history}) {
  const { pattern, family, previous, average, maximum, prediction, count, minimum, subjects, tips, factors } = card;
  if (!count) return <section className="forecast-body">
    <h3>{family === "JEE" ? "JEE Main" : "MHT-CET"}</h3>
    <p>Complete at least {minimum} comparable full mocks to build a score history.</p>
  </section>;
  const records = history.filter(item => item.pattern === pattern);
  const status = {
    short_history: `Complete ${minimum - count} more comparable mock(s) to meet the history minimum. A validated model is also required.`,
    not_validated: "Your history meets the minimum. There isn’t enough validation evidence to show a reliable forecast for this format.",
    in_progress: "Finish your current exam before requesting another forecast.",
    out_of_range: "The estimate fell outside the supported range."
  };
  const [, , questions, duration, stream] = pattern.split("-");
  return <section className="forecast-body">
    <div className="forecast-title">
      <h3>{family === "JEE" ? "JEE Main" : "MHT-CET"}</h3>
      <small>{stream} · {questions} questions · {Math.round(duration/60)} min · {count} completed</small>
    </div>
    <dl>{[["Previous", previous], ["Recent average",average],["Predicted next",prediction]].map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{value == null ? "Withheld" : <>{value} <small>/ {maximum}</small></>}</dd></div>)}</dl>
    {status[card.status] && <p>{status[card.status]}</p>}
    {Object.keys(subjects).length > 0 && <>
      <h4>Recent accuracy on attempted questions</h4>
      <div className="forecast-subjects">{Object.entries(subjects).map(([key, value]) =>
        <label key={key}>{key} · {value}%<progress value={value} max="100"/></label>)}</div>
    </>}
    {tips.map(tip => <p key={tip}>{tip}</p>)}
    {factors.length > 0 && <details><summary>What influenced this forecast?</summary>
      <p>Change in predicted marks compared with replacing one feature by its typical value. These effects are not causal or additive.</p>
      {factors.map(([key,value]) => <p key={key}>{key.replaceAll("_"," ")} {value>0?"+":""}{value}</p>)}
    </details>}
    {records.length > 0 && <div className="overflow-x-auto"><table>
      <caption>Forecast history</caption>
      <thead><tr><th>Date</th><th>Predicted</th><th>Actual</th></tr></thead>
      <tbody>{records.map(row => <tr key={row.created}>
        <td>{new Date(row.created).toLocaleDateString()}</td><td>{row.prediction}</td><td>{row.actual ?? "Pending"}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}

export function ScoreForecast({ token, refresh }) {
  const [result,setResult] = useState(null);
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    apiFetch("/api/predictions/predict", {method:"POST",token,signal:controller.signal})
      .then(data => {if (!controller.signal.aborted) setResult(data);})
      .catch(() => {if (!controller.signal.aborted) setResult({failed:true});});
    return () => controller.abort();
  },[token,refresh,retry]);
  return <section className="card forecast">
    <h2><TrendingUp size={21}/>Next mock score</h2>
    {!result ? <p role="status">Checking comparable test history…</p> :
      result.failed ? <p>Forecast service unavailable. Your exam results are unaffected. <button onClick={()=>setRetry(n=>n+1)}>Retry</button></p> :
      ["JEE","MHT"].map(family => {
        const card = result.cards?.find(item => item.family === family && (!item.count ||
          (Number(item.pattern?.split("-")[3]) >= 10800 && ["PCM","PCB"].includes(item.pattern?.split("-")[4]))));
        return <Forecast key={family} card={card || {family,count:0,minimum:result.minimum || 3}} history={result.history || []}/>;
      })}
  </section>;
}
