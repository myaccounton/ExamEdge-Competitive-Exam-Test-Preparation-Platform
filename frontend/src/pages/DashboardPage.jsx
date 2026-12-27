import "../utils/study.css";
import { Metric } from "../components/ui/Metric";
import { Atom, ArrowRight, ChartColumn, Sparkles, Library, ClipboardCheck, GraduationCap } from "lucide-react";
import { LoadingPanel } from "../components/ui/Identity";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { updatePaymentState } from "../store/authSlice.js";
import { useDispatch, useSelector } from "react-redux";
import { apiFetch } from "../services/api.js";
import { normalizeTestsListResponse } from "../utils/testsApi.js";
import { Card, CardBody } from "../components/ui/Card";

import { Alert } from "../components/ui/Alert";
import { TestCard } from "../components/dashboard/TestCard";
import { PaymentButton } from "../components/ui/PaymentButton";
import { LandingPage } from "../components/landing/LandingPage.jsx";

function normalizeExam(examValue) {
  const v = String(examValue || "").toUpperCase();
  if (v.includes("JEE")) return "JEE Main";
  if (v.includes("MHT")) return "MHT-CET";
  return "Other";
}

export function DashboardPage({ libraryOnly = false }) {
  const dispatch = useDispatch();
  const { state } = useLocation();
  const [query, setQuery] = useState("");
  const [tests, setTests] = useState([]);
  const [filter, setFilter] = useState(["JEE Main", "MHT-CET"].includes(state?.exam) ? state.exam : "All");
  const exams = ["All", ...new Set(tests.map(t => normalizeExam(t.exam)))];
  const term = query.trim().toLowerCase();
  const visible = tests.filter(t => (filter === "All" || normalizeExam(t.exam) === filter)
    && [t.name, t.description, t.topic, normalizeExam(t.exam)].some(value => String(value || "").toLowerCase().includes(term)));
  const nav = useNavigate();
  const { accessToken, user } = useSelector((s) => s.auth);
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");
  const [successPaymentMessage, setSuccessPaymentMessage] = useState("");

  const isPremium = user?.isPremium;
  const testsAttempted = user?.testsAttempted || 0;
  const testsRemaining = Math.max(0, 2 - testsAttempted);
  const isLockedOut = !isPremium && testsAttempted >= 2;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!accessToken) return;
      try {
        const data = await apiFetch("/api/tests", { token: accessToken });
        if (!cancelled) setTests(normalizeTestsListResponse(data));
        const me = await apiFetch("/api/auth/me", { token: accessToken }).catch(() => null);
        if (!cancelled && me?.user) {
          const { isPremium, purchasedTests, testsAttempted } = me.user;
          dispatch(updatePaymentState({ isPremium, purchasedTests, testsAttempted }));
        }
      } catch (e) {
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [accessToken, dispatch]);

  const welcomeName = useMemo(() => (user?.name ? user.name.split(" ")[0] : ""), [user?.name]);

  if (!accessToken) {
    return <LandingPage />;
  }

  return (
    <div className="study container-centered py-6">
      <section className="study-hero">
        <Atom className="orbit" aria-hidden="true" strokeWidth={0.65}/>
        <small>{libraryOnly ? "EXAMEDGE PRACTICE" : "STUDY DASHBOARD"}</small>
        <h1 className="text-3xl font-bold text-secondary-900">
          {libraryOnly ? "Practice library" : `Welcome back${welcomeName ? `, ${welcomeName}` : ""}`}
        </h1>
        <div className="study-actions">
        <Link className="btn btn-primary" to={libraryOnly ? "/" : "/select-test"}>{libraryOnly ? "Dashboard" : "Browse tests"} <ArrowRight size={16}/></Link>
        {user?.role === "student" && <Link className="btn btn-outline" to="/personalized"><Sparkles size={16}/>Personalized practice</Link>}
        <Link className="btn btn-outline" to="/analytics"><ChartColumn size={16}/>View analytics</Link>
      </div>      </section>

      {error ? (
        <Alert variant="error" dismissible onDismiss={() => setError("")} className="mb-6">
          {error}
        </Alert>
      ) : null}

      {successPaymentMessage ? (
        <Alert variant="success" dismissible onDismiss={() => setSuccessPaymentMessage("")} className="mb-6 bg-green-50 text-green-800 border-green-200">
          <strong className="font-bold">Success!</strong> {successPaymentMessage}
        </Alert>
      ) : null}

      {!libraryOnly && <div className="study-stats grid gap-3 mb-6 sm:grid-cols-3">
        <Metric icon={Library} title="Tests in library" value={loading || error ? null : visible.length}/>
        <Metric icon={ClipboardCheck} title="Tests attempted" value={testsAttempted}/>
        <Metric icon={GraduationCap} title="Your plan" value={isPremium ? "Premium" : "Free"}/>
      </div>}

      {!isPremium && (
        <div className={`mb-6 p-4 rounded-xl border ${isLockedOut ? 'bg-red-50 border-red-200' : 'bg-blue-50 border-blue-200'}`}>
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div>
              <h3 className={`text-lg font-bold ${isLockedOut ? 'text-red-800' : 'text-blue-800'}`}>
                {isLockedOut ? "Free Limit Reached" : "Free Tier"}
              </h3>
              <p className={`text-sm mt-1 ${isLockedOut ? 'text-red-700' : 'text-blue-700'}`}>
                {isLockedOut 
                  ? "You have used all 2 of your free mock tests. Upgrade to Premium to access all tests permanently." 
                  : `You have ${testsRemaining} free test${testsRemaining === 1 ? '' : 's'} remaining before requiring a Premium upgrade.`}
              </p>
            </div>
            {isLockedOut && (
              <PaymentButton onPaymentSuccess={() => {
                setSuccessPaymentMessage("Your account has been upgraded to Premium! You now have permanent access to all tests.");
              }} />
            )}
          </div>
        </div>
      )}

      <div className="study-tools">
        <h2 className="text-xl">Mock tests <span>{visible.length}</span></h2>
        <input type="search" aria-label="Search tests" placeholder="Search tests by name or topic"
          className="study-search" value={query} onChange={e => setQuery(e.target.value)}/>
        {exams.length > 2 && <div role="group" aria-label="Filter mock tests">
          {exams.map(exam => <button key={exam} aria-pressed={filter === exam}
            onClick={() => setFilter(exam)}>{exam}</button>)}
        </div>}
      </div>
      {visible.length > 0 && <p className="text-sm mb-4">Review the instructions first. The timer starts when you confirm Start Test.</p>}
      {loading ? <LoadingPanel/> : error ? null : tests.length ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visible.map((t) => (
            <TestCard
              key={t._id ?? t.id}
              testId={t._id ?? t.id}
              title={t.name || "Untitled Test"}
              examType={normalizeExam(t.exam)}
              duration={Math.round(Number(t.durationMs || 0) / 60000)}
              totalQuestions={t.totalQuestions || 0}
              difficulty={t.difficulty || "Not specified"}
              description={t.description || ""}
              status={t.status || "available"}
              locked={!isPremium && t.access!=="free" && (isLockedOut || t.access==="premium") && !(user?.purchasedTests || []).some(id => String(id) === String(t._id ?? t.id))}
              onStart={() => nav(`/instructions/${t._id ?? t.id}?mode=mock`)}
            />
          ))}
        </div>
      ) : (
        <Card>
          <CardBody className="py-10 text-center">
            <p className="text-secondary-600">{tests.length ? "No matching tests. Try another name or filter." : "No tests available yet."}</p>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
