import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { ArrowRight, Clock3, ListChecks, Target, SlidersHorizontal, BookOpenCheck } from "lucide-react";
import { apiFetch } from "../services/api";
import { normalizeTestsListResponse } from "../utils/testsApi";
import { LoadingPanel } from "../components/ui/Identity";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";

const labels = { cold:"First assessment", limited:"Building your baseline", balanced:"Balanced practice", targeted:"Revision priorities" };

function Chapter({ item }) {
  return <details className="rounded-xl border border-secondary-200 p-4">
    <summary className="cursor-pointer">
      <span className="font-semibold">{item.chapter}</span>
      <span className="ml-2 text-sm text-secondary-600">{item.subject}</span>
      <div className="my-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <strong className="text-primary-700">{item.priority === null ? "Limited evidence" : "Priority " + item.priority + "/100"}</strong>
        <span>{item.accuracy === null ? "None answered" : item.accuracy + "% accuracy"}</span>
        <span>{item.skipped} skipped</span>
        <span>{item.averageSeconds == null ? "No timing data" : item.averageSeconds + "s per answer"}</span>
      </div>
      {item.priority !== null && <div className="h-1.5 rounded-full bg-secondary-100 overflow-hidden">
        <div className="h-full bg-indigo-500" style={{width:item.priority+"%"}}/>
      </div>}
      <p className="text-sm mt-3">{item.reasons.join(" ")}</p>
    </summary>
    <div className="mt-4 text-sm">
      <p>{item.selected} questions in this preview · {item.daysSinceReview == null ? "Review date unavailable" : item.daysSinceReview + " days since review"}</p>
      <table className="w-full text-left mt-3">
        <caption className="text-left font-semibold mb-2">Performance by difficulty</caption>
        <thead><tr>{["Level","Right","Wrong","Skipped"].map(x=><th scope="col" key={x}>{x}</th>)}</tr></thead>
        <tbody>{Object.entries(item.difficulty).map(([level,row])=><tr key={level}>
          <th scope="row">{level}</th><td>{row.correct}</td><td>{row.incorrect}</td><td>{row.skipped}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </details>;
}

function Configuration({ preview }) {
  const marking = preview.marking;
  return <>
    <div className="flex flex-wrap gap-4 py-4 text-sm font-semibold">
      <span className="inline-flex gap-2"><ListChecks size={18}/>{preview.total} questions</span>
      <span className="inline-flex gap-2"><Clock3 size={18}/>{preview.durationMs/60000} min</span>
    </div>
    <div className="space-y-3 text-sm border-y border-secondary-200 py-4">
      {Object.entries(preview.subjects).map(([name,n])=>{
        const rule = marking.mode === "SUBJECT_WEIGHTS" ? marking.weights[name] : marking;
        return <div key={name} className="flex flex-wrap justify-between gap-2">
          <strong>{name} · {n}</strong><span>+{rule.correct} / {-(Math.abs(rule.wrong || 0))}</span>
        </div>;
      })}
      <p>Correct / wrong marks · Blank: {marking.unanswered || 0}</p>
      <p>{Object.entries(preview.types).map(([type,n])=>n+" "+type).join(" · ")}</p>
    </div>
    <h3 className="text-sm mt-4">Difficulty mix</h3>
    <div className="flex flex-wrap gap-2 my-3">{Object.entries(preview.levels).map(([d,n])=>
      <span key={d} className="bg-secondary-100 rounded-lg px-2 py-1 text-sm">L{d} · {n}</span>)}</div>
    <p className="text-sm mb-4">{preview.chapterCount} chapters · {preview.repeated} questions seen in the last three tests</p>
  </>;
}

export default function PersonalizedPage() {
  const { user, accessToken } = useSelector(s=>s.auth);
  const navigate = useNavigate();
  const [tests,setTests] = useState([]);
  const [id,setId] = useState("");
  const [preview,setPreview] = useState(null);
  const [error,setError] = useState(null);
  const [retry,setRetry] = useState(0);
  const [confirm,setConfirm] = useState(false);
  const student = user?.role === "student";
  const test = tests.find(t=>t._id === id);

  useEffect(()=>{
    if (!student || !accessToken) return;
    const controller = new AbortController();
    const {signal} = controller;
    setError(null);
    setPreview(null);
    async function load() {
      try {
        if (!id) {
          const list = normalizeTestsListResponse(await apiFetch("/api/tests",{token:accessToken,signal}));
          if (signal.aborted) return;
          if (!list.length) throw new Error("No published tests are available yet.");
          setTests(list);
          setId(list[0]._id);
        } else {
          const data = await apiFetch("/api/personalized/"+id,{token:accessToken,signal});
          if (!signal.aborted) setPreview(data);
        }
      } catch(e) { if (!signal.aborted) setError(e); }
    }
    load();
    return ()=>controller.abort();
  },[id,student,accessToken,retry]);

  function start() {
    setConfirm(false);
    navigate("/instructions/" + id + "?mode=practice");
  }

  if (!accessToken) return <Link className="btn btn-primary" to="/login">Sign in to practise</Link>;
  if (!user) return <LoadingPanel/>;
  if (!student) return <p role="alert">Personalized practice is available with a student account.</p>;
  const weak = preview?.chapters.filter(c=>c.weak) || [];
  const other = preview?.chapters.filter(c=>!c.weak) || [];
  return <div className="py-4 space-y-6">
    <header>
      <div className="flex gap-2 items-center text-sm text-primary-700 font-semibold mb-2"><Target size={18}/> Study plan</div>
      <h1>Personalized practice</h1>
      <p className="mt-2">Choose a published paper. Your history guides the questions, not the exam rules.</p>
    </header>
    <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,390px)] gap-6 items-start">
      <section className="card p-5 min-w-0 lg:col-start-2 lg:row-start-1">
        <h2 className="flex items-center gap-2 text-xl"><SlidersHorizontal size={19}/> Test configuration</h2>
        <label className="block text-sm font-medium mt-5">Exam and template
          <select className="w-full mt-2" disabled={!tests.length} value={id}
            onChange={e=>{setPreview(null);setError(null);setId(e.target.value);}}>
            {tests.map(t=><option key={t._id} value={t._id}>{t.exam} · {t.name}</option>)}
          </select>
        </label>
        {error && <div role="alert" className="mt-4 space-y-3 text-sm">
          <p>{error.message}</p>
          {["PAYMENT_REQUIRED","STANDARD_ACTIVE"].includes(error.code)
            ? <Link className="btn btn-outline" to="/select-test">Open practice library</Link>
            : <Button variant="outline" onClick={()=>setRetry(n=>n+1)}>Retry</Button>}
        </div>}
        {preview && test && <>
          <Configuration preview={preview}/>
          <Button className="w-full" onClick={()=>setConfirm(true)}>
            {preview.mode === "personalized" ? "Start personalized test" : "Start balanced test"} <ArrowRight size={17}/>
          </Button>
          <p className="text-xs mt-3">Normal test access limits apply. An active personalized session will resume.</p>
        </>}
      </section>
      <section className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1" aria-live="polite">
        {!preview ? error ? <div className="card p-6"><h2 className="text-xl">Preview unavailable</h2><p className="mt-2">Try another paper. The question count and marking rules cannot be relaxed.</p></div> : <LoadingPanel/> :
        <>
          <div className="revision">
            <h2 className="flex items-center gap-2 text-xl"><BookOpenCheck size={22}/>{labels[preview.history]}</h2>
            <p className="mt-2">{preview.explanation}</p>
            <p className="text-sm mt-3">{preview.attempts} completed tests reviewed · {weak.length} weak chapters in scope</p>
          </div>
          <div className="card p-5 space-y-4">
            <h2 className="text-xl">Recommended revision</h2>
            {weak.length ? <p className="text-sm">Ranked by performance, subject weight and time since revision. Expand a chapter for the breakdown.</p>
              : <p>No weak chapters identified for this paper yet. Complete a test to update your recommendations.</p>}
            {weak.map(c=><Chapter key={c.subject+":"+c.chapter} item={c}/>)}
            {!!other.length && <details><summary className="cursor-pointer font-semibold">Other chapters ({other.length})</summary>
              <div className="mt-4 space-y-3">{other.map(c=><Chapter key={c.subject+":"+c.chapter} item={c}/>)}</div>
            </details>}
            <Link className="inline-flex items-center gap-2 font-semibold text-sm" to="/analytics">View analytics <ArrowRight size={16}/></Link>
          </div>
        </>}
      </section>
    </div>
    <Modal isOpen={confirm} title="Review test instructions?" onClose={()=>setConfirm(false)} onSubmit={start} submitLabel="Continue">
      <p>{test?.name} · {preview?.total} questions. Review the instructions before starting the timer. The bank is checked again before starting.</p>
    </Modal>
  </div>;
}
