import { readInstructions, startAfterAgreement } from "../utils/examStart.js";
import React, { useState, useEffect } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { apiFetch } from "../services/api.js";
import { TimerBar } from "../components/exam/TimerBar.jsx";
import { Clock, FileText, Layers, ShieldCheck, Maximize, ArrowLeft, Compass, Calculator, Loader2 } from "lucide-react";
import "./instructions.css";

function Marking({ marking, sections }) {
  if (!marking) return <p>Scoring details are unavailable.</p>;
  const weighted = marking.mode === "SUBJECT_WEIGHTS";
  const subjects = [...new Set(sections.flatMap(s => s.subjects?.length ? s.subjects : Object.keys(s.questionCountBySubject || {})))];
  const rows = weighted ? (subjects.length ? subjects : Object.keys(marking.weights || {})) : ["All"];
  return <div className="guide-score">
    <table aria-label="Marks per question">
      <thead><tr><th>Subject</th><th>Correct</th><th>Wrong</th><th>Blank</th></tr></thead>
      <tbody>{rows.map(subject => {
        const rule = weighted ? marking.weights?.[subject] : marking.mode === "UNIFORM_NEGATIVE" ? marking : { correct: 1 };
        return <tr key={subject}>
          <th scope="row">{subject}</th>
          <td>+{rule?.correct || 0}</td>
          <td>{-Math.abs(rule?.wrong || 0)}</td>
          <td>{marking.unanswered || 0}</td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

export function InstructionsPage() {
  const { testId } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const mode = params.get("mode");
  const busy = React.useRef(false);
  const [starting, setStarting] = useState(false);
  const { accessToken } = useSelector(s => s.auth);
  const [agreed, setAgreed] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setAgreed(false);
    setData(null);
    setError("");
    if (!accessToken) return;
    readInstructions(apiFetch, accessToken, testId, mode)
      .then(session => {
        if (!session?.test) throw new Error("Test details unavailable.");
        if (!cancelled) setData(session);
      })
      .catch(err => { if (!cancelled) setError(err.message || "Unable to load instructions."); });
    return () => { cancelled = true; };
  }, [testId, accessToken, retry, mode]);

  const handleStartTest = async () => {
    if (!agreed || busy.current || !data) return;
    busy.current = true;
    setStarting(true);
    const root = document.documentElement;
    const fullscreen = !document.fullscreenElement && root.requestFullscreen
      ? root.requestFullscreen().catch(() => {}) : null;
    try {
      const id = await startAfterAgreement(apiFetch, accessToken, testId, mode, agreed);
      sessionStorage.setItem("instructions_agreed_" + id, "true");
      navigate("/exam/" + id, { replace: true });
    } catch (err) {
      await fullscreen;
      if (fullscreen && document.fullscreenElement === root) await document.exitFullscreen().catch(() => {});
      busy.current = false;
      setStarting(false);
      setError(err.message || "Unable to start the test.");
    }
  };

  if (error) return <div className="guide guide-panel" role="alert">
    <p>{error}</p>
    <button className="btn btn-outline" onClick={() => navigate(-1)}>Go back</button>
    <button className="btn btn-primary" onClick={() => setRetry(n => n + 1)}>Retry</button>
  </div>;
  if (!data) return <div className="guide guide-row" role="status"><Loader2 className="animate-spin"/> Loading instructions…</div>;

  return <ExamGuide starting={starting} data={data} agreed={agreed} onAgree={setAgreed} onBack={() => navigate(-1)} onStart={handleStartTest}/>;
}

export function ExamGuide({ starting, data, agreed, onAgree, onBack, onStart }) {
  const { test, testSession, attempt } = data;
  const sections = test.sections || [];
  const cet = /MHT/i.test(test.exam);
  const filtered = test.isFiltered || /filtered/i.test(test.type || test.exam);
  const end = attempt?.endsAt || testSession?.endTime;
  const minutes = Math.ceil(test.durationMs / 60000);
  return <main className="guide">
    <header className="guide-banner">
      <div>
        <strong>{test.practiceMode ? "Personalized practice" : test.exam?.replaceAll("_", " ") || "Mock test"}</strong>
        <h1>Exam instructions</h1>
        <p>{test.name}</p>
      </div>
      {end && <TimerBar endsAt={end}/>}
    </header>
    <div className="guide-grid">
      <div className="guide-stack">
        <section className="guide-panel">
          <h2><Layers/>Exam format</h2>
          <div className="guide-row">
            {minutes > 0 && <span><Clock/>{minutes} min</span>}
            {test.totalQuestions > 0 && <span><FileText/>{test.totalQuestions} questions</span>}
          </div>
          <div className="guide-sections">
            {sections.map((s,i) => <div key={s.sectionId || i}>
              <b>{String(i+1).padStart(2,"0")}</b>{s.name}
              {(cet || test.practiceMode) && s.durationMs > 0 && <small>{Math.ceil(s.durationMs / 60000)} min</small>}
            </div>)}
          </div>
          {filtered ? <p>Answer questions in any order. You can return to any question before submitting.</p>
            : cet && sections.length > 1 ? <p>Complete Physics and Chemistry first. Mathematics unlocks when you submit the first section or its time expires. You cannot return to the first section.</p>
            : /JEE/i.test(test.exam) && !test.practiceMode ? <p>All subjects are open from the start. You can switch between them at any time.</p>
            : <p>Use the question palette to move within the active section.</p>}
        </section>
        <section className="guide-panel">
          <h2><Compass/>Answering questions</h2>
          <dl>
            <div><dt>Save &amp; Next</dt><dd>Save your answer and move to the next question.</dd></div>
            <div><dt>Mark for Review</dt><dd>Flag a question to revisit before the section closes.</dd></div>
            <div><dt>Question palette</dt><dd>Select a number to jump to that question. Check the status colors to find unanswered questions.</dd></div>
          </dl>
        </section>
      </div>
      <div className="guide-stack">
        <section className="guide-panel">
          <h2><Calculator/>Marking scheme</h2>
          {test.usePoints?<p>Question-specific marks apply. Default +{test.marking.correct} / −{test.marking.wrong}.</p>:<Marking marking={test.marking} sections={sections}/>}
        </section>
        <section className="guide-panel guide-rules">
          <h2><ShieldCheck/>Exam rules</h2>
          {test.instructions&&<p style={{whiteSpace:"pre-wrap"}}>{test.instructions}</p>}
          <ul>
            <li>{end ? "This attempt is already timed. Going back won’t pause it." : "The timer starts when you click Start Test below. Resuming an existing attempt keeps its original deadline."}</li>
            <li>Stay in fullscreen. Avoid switching tabs, refreshing the page or right-clicking.</li>
            <li>Repeated violations can automatically submit your test.</li>
          </ul>
        </section>
      </div>
    </div>
    <footer className="guide-panel">
      <label><input type="checkbox" disabled={starting} checked={agreed} onChange={e => onAgree(e.target.checked)}/>
        I have read and understood the instructions and agree to follow the exam rules.
      </label>
      <div className="guide-row">
        <button className="btn btn-outline" disabled={starting} onClick={onBack}><ArrowLeft/>Go back</button>
        <button className="btn btn-primary" disabled={!agreed || starting} onClick={onStart}><Maximize/>{starting ? "Starting…" : "Start Test"}</button>
      </div>
    </footer>
  </main>;
}
