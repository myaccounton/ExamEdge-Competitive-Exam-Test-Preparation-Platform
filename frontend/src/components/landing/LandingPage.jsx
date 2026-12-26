import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChartNoAxesCombined, Clock3, Crosshair, ShieldCheck, Atom, RotateCcw } from "lucide-react";
import { Brand, ThemeToggle } from "../ui/Identity";

const features = [
  [Clock3, "Timed mock tests", "Practise with exam-specific timers, section controls and a question palette."],
  [ChartNoAxesCombined, "Performance analytics", "Compare subject accuracy and track how your scores change across tests."],
  [Crosshair, "Focused revision", "Use your weakest topics to decide what to practise next."],
  [ShieldCheck, "Exam conditions", "Build focus with fullscreen sessions and tab-switch warnings."]
];

function SampleQuestion() {
  const [answer, choose] = React.useState(null);
  const [checked, check] = React.useState(false);
  return <section className="sample" aria-label="Practice question">
    <div className="flex items-center justify-between gap-2 text-sm font-semibold">
      <span className="flex items-center gap-2 text-primary-700"><Atom size={20}/> Physics</span>
      <span className="text-xs text-secondary-500">Sample question · JEE Main</span>
    </div>
    <svg viewBox="0 0 400 132" role="img" aria-label="A ball follows a parabolic path, launched at 45 degrees and landing at its original height.">
      <defs><pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="7" cy="7" r="1" fill="currentColor" opacity=".22"/></pattern></defs>
      <rect width="400" height="132" fill="url(#dots)"/>
      <path d="M24 111H376 M200 27V111" stroke="currentColor" opacity=".4" strokeDasharray="4 3"/>
      <path d="M32 111Q200 -57 368 111" stroke="currentColor" strokeWidth="2.5" fill="none" strokeDasharray="6 4"/>
      <path d="M32 111L99 44l-13 3m13-3-3 13 M75 111a43 43 0 0 0-13-30" fill="none" stroke="currentColor" strokeWidth="2"/>
      <circle cx="32" cy="111" r="5" fill="currentColor"/><circle cx="200" cy="27" r="6" fill="#0d9488"/>
      <text x="82" y="102" fill="currentColor" fontSize="13">45°</text><text x="46" y="34" fill="currentColor" fontSize="13">20 m/s</text>
    </svg>
    <fieldset disabled={checked}>
      <legend className="font-semibold leading-snug mb-4">A ball is launched at 20 m/s at 45°. What is its horizontal range? Ignore air resistance and take g = 10 m/s².</legend>
      <div className="grid grid-cols-2 gap-2">{[10,20,40,80].map((n,i) =>
        <button key={n} aria-pressed={answer === n} onClick={() => choose(n)} className="choice"><span>{"ABCD"[i]}</span>{n} m</button>)}</div>
    </fieldset>
    <div aria-live="polite">{checked && <p className="mt-4 text-sm">{answer === 40 ? "Correct!" : "The answer is 40 m."} R = v² sin(2θ) / g = 400 / 10.</p>}</div>
    <button className="btn btn-primary w-full mt-4" disabled={answer === null} onClick={() => {
      if (checked) choose(null);
      check(!checked);
    }}>{checked ? <>Try again <RotateCcw size={16}/></> : <>Check answer <ArrowRight size={16}/></>}</button>
  </section>;
}

export function LandingPage() {
  return <div className="landing">
    <header><nav className="edge-wrap flex items-center justify-between py-5">
      <Brand/><div className="flex items-center gap-3 sm:gap-6">
        <a href="#features" className="hidden sm:block">Features</a><ThemeToggle/>
        <Link to="/login">Sign in</Link><Link className="btn btn-primary hidden sm:inline-flex" to="/register">Get started</Link>
      </div>
    </nav></header>
    <main>
      <div className="edge-wrap intro">
        <div>
          <div className="eyebrow"><span/> JEE Main &amp; MHT-CET</div>
          <h1>Practise with<br/>purpose.<br/><em>See progress.</em></h1>
          <p className="max-w-md text-lg leading-relaxed text-secondary-600">Take timed mock tests, review every score and find the chapters that need your attention.</p>
          <div className="mt-8 flex items-center flex-wrap gap-5">
            <Link to="/register" className="btn btn-primary btn-lg">Start for free <ArrowRight size={18}/></Link>
            <a href="#features">Explore features ↓</a>
          </div>
          <p className="mt-4 text-sm text-secondary-500">2 free mock tests · No card required</p>
        </div>
        <SampleQuestion/>
      </div>
      <section id="features"><div className="edge-wrap py-16">
        <h2 className="text-3xl mb-8">From mock test to revision plan</h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">{features.map(([Icon,title,copy]) =>
          <article key={title}><Icon className="text-primary-600 mb-4"/><h3 className="text-lg">{title}</h3><p className="mt-2 text-sm leading-6">{copy}</p></article>)}</div>
      </div></section>
    </main>
    <footer className="edge-wrap py-6 text-sm">© {new Date().getFullYear()} ExamEdge · JEE Main &amp; MHT-CET (PCM/PCB)</footer>
  </div>;
}
