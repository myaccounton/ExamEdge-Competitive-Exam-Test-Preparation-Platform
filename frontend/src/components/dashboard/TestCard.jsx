import { PaymentButton } from "../ui/PaymentButton";
import { ArrowRight, Atom, Clock, FileText, FlaskConical } from "lucide-react";
import React from "react";

/**
 * Test card component for dashboard
 */
export function TestCard({
  testId,
  title,
  examType,
  duration,
  totalQuestions,
  difficulty,
  description,
  onStart, starting, disabled, locked,
  status = "available", // available | attempted | completed
}) {
  const statusLabels = {
    available: "Available",
    attempted: "In Progress",
    completed: "Completed",
  };

  const cet = examType === "MHT-CET";
  const Icon = cet ? FlaskConical : Atom;
  return (
    <article className="paper" data-cet={cet}>
      <div className="paper-top">
        <strong><Icon size={19}/> {examType}</strong>
        <span data-status={locked ? "locked" : status}>{locked ? "Locked" : statusLabels[status] || status}</span>
      </div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      <div className="paper-info">
        <span><Clock size={15}/>{duration} min</span>
        <span><FileText size={15}/>{totalQuestions} questions</span>
        {difficulty && difficulty !== "Not specified" && <span>{difficulty}</span>}
      </div>
      {locked ? (
        <PaymentButton type="single" testId={testId} className="mt-auto w-full" />
      ) : (
        <button disabled={disabled} type="button" onClick={onStart}>
          {starting ? "Starting…" : "Start test"} <ArrowRight size={17}/>
        </button>
      )}
    </article>
  );
}

export default TestCard;
