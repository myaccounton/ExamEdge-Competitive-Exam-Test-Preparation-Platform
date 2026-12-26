import React from "react";
import { Lock, Clock } from "lucide-react";
import { Button } from "../../ui/Button.jsx";
import { StudyExamLayout } from "./StudyExamLayout.jsx";

export function ExamLayoutMHTCET({
  subjectTimers = {}, subjects = [], activeSection, activeSubject, onSwitchSubject,
  sectionStatus, currentIndex, activeQuestionIndex, showNextSection, onNextSection,
  nextSectionLabel = "Next Section", showSubmit, ...exam
}) {
  function formatSeconds(value) {
    const sec = Math.max(0, Number(value || 0));
    const mm = String(Math.floor(sec / 60)).padStart(2, "0");
    const ss = String(sec % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }


  const combined = !!sectionStatus?.pc && subjects.length !== 1;
  const tabs = combined && (
    <div className="study-tabs flex flex-wrap gap-2">
      {["physics", "chemistry", "mathematics"].map(key => {
        const math = key === "mathematics";
        const locked = math
          ? sectionStatus.mathematics === "locked" || sectionStatus.pc !== "completed"
          : activeSection !== "pc" || sectionStatus.pc === "completed";
        const selected = math ? activeSection === key : activeSection === "pc" && activeSubject === key;
        return (
          <Button key={key} size="sm" variant={selected ? "primary" : "ghost"}
            disabled={locked} aria-pressed={selected} onClick={() => onSwitchSubject?.(key)}>
            {locked && <Lock size={13} aria-hidden/>}
            {key[0].toUpperCase() + key.slice(1)}
          </Button>
        );
      })}
    </div>
  );
  const clocks = combined ? ["pc", "mathematics"] : subjects.length > 1 ? subjects : [];
  const sectionClocks = clocks.length > 0 && (
    <div className="study-clocks">
      {clocks.map(key => (
        <div key={key} data-active={activeSection === key}>
          <Clock size={16}/>
          {key === "pc" ? "Physics + Chemistry" : key[0].toUpperCase() + key.slice(1)}
          <strong>{formatSeconds(subjectTimers[key])}</strong>
        </div>
      ))}
    </div>
  );
  const finalAction = showSubmit
    ? { label: "Submit Test", variant: "danger", onClick: exam.onSubmit }
    : showNextSection && subjects.length !== 1
      ? { label: nextSectionLabel + " →", variant: "outline", onClick: onNextSection }
      : null;

  return <StudyExamLayout {...exam}
    currentIndex={activeQuestionIndex ?? currentIndex}
    questionNumber={currentIndex + 1}
    subjectTabs={tabs}
    sectionClocks={sectionClocks}
    finalAction={finalAction}
  />;
}

export default ExamLayoutMHTCET;
