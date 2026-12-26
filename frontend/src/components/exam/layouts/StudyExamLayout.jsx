import "../../../utils/study.css";
import { GraduationCap, LayoutGrid } from "lucide-react";
import React from "react";
import { TimerBar } from "../TimerBar.jsx";
import { QuestionPaletteVirtual } from "../QuestionPaletteVirtual.jsx";
import { QuestionCard } from "../QuestionCard.jsx";
import { ExamFooter } from "../ExamFooter.jsx";
import { SectionTabs } from "../SectionTabs.jsx";
import { Button } from "../../ui/Button.jsx";

/**
 * Shared by every exam format. Keep exam-specific rules in the calling adapter.
 * Header (timer + exam name) | Left question palette | Center question card
 */
export function StudyExamLayout({
  testName,
  endsAt,
  secondsLeft,
  sections,
  activeSectionId,
  onSwitchSection,
  indexes = [],
  currentIndex,
  questionNumber,
  subjectLabel,
  totalQuestions,
  getStatusForPalette,
  getPaletteLabel,
  onSelectQuestion,
  currentQuestion,
  currentAnswer,
  onAnswer,
  onToggleReview,
  onSaveAndNext,
  isMarkedForReview,
  onPrevious,
  onNext,
  canGoBack,
  canGoNext,
  onSubmit,
  subjectTabs,
  sectionClocks,
  finalAction,
}) {
  const counts = {};
  for (const index of indexes) {
    const status = getStatusForPalette?.(index) || "not-visited";
    counts[status] = (counts[status] || 0) + 1;
  }
  const visited = indexes.length - (counts["not-visited"] || 0);
  return (
    <div className="study-exam flex min-h-screen flex-col">
      <div className="jee-header">
        <div className="jee-header-top">
          <div>
            <div className="jee-logo"><GraduationCap size={28}/>{testName}</div>
          </div>

          <div className="flex items-center gap-3">
            <TimerBar endsAt={endsAt} secondsLeft={secondsLeft} />
            <Button variant="danger" size="sm" onClick={onSubmit}>
              Submit
            </Button>
          </div>
        </div>

        {subjectTabs}
        {sections?.length ? (
          <div className="study-tabs">
            <SectionTabs
              sections={sections}
              activeSectionId={activeSectionId}
              onSwitch={onSwitchSection}
            />
          </div>
        ) : null}
      </div>

      {sectionClocks}
      <div className="study-grid">
        {/* Left: Question palette */}
        <aside className="question-palette order-last lg:order-first ">
          <div className="px-3 py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold"><LayoutGrid size={17}/> Questions</div>
              <div className="text-xs text-secondary-600">{visited}/{indexes.length} visited</div>
            </div>

            <progress aria-label="Questions visited" value={visited} max={indexes.length || 1}/>
            <div className="study-numbers">
              <QuestionPaletteVirtual
                indexes={indexes}
                getLabel={(idx) => (getPaletteLabel ? getPaletteLabel(idx) : idx + 1)}
                getStatus={getStatusForPalette}
                activeIndex={currentIndex}
                onSelect={onSelectQuestion}
                height={Math.min(336, Math.ceil(indexes.length / 5) * 48)}
              />
            </div>

            <div className="study-key">
              {Object.entries({
                answered: "Answered", "marked-review": "Marked for review",
                "not-answered": "Not answered", "not-visited": "Not visited"
              }).map(([status, label]) => (
                <div key={status}><i className={`question-btn-${status}`}/>{label}<b>{counts[status] || 0}</b></div>
              ))}
            </div>
          </div>
        </aside>

        {/* Center: Active question */}
        <main className="min-w-0 lg:h-full">
          {currentQuestion ? (
            <QuestionCard
              variant="jee"
              questionNumber={questionNumber || currentIndex + 1}
              totalQuestions={totalQuestions}
              question={currentQuestion}
              subjectLabel={subjectLabel}
              answer={currentAnswer}
              onAnswer={onAnswer}
              footer={
                <ExamFooter
                  finalAction={finalAction}
                  questionNumber={questionNumber || currentIndex + 1}
                  totalQuestions={totalQuestions}
                  canGoBack={canGoBack}
                  canGoNext={canGoNext}
                  onPrevious={onPrevious}
                  onNext={onNext}
                  onMarkForReview={onToggleReview}
                  onSaveAndNext={onSaveAndNext}
                  isMarkedForReview={isMarkedForReview}
                />
              }
            />
          ) : (
            <div className="flex h-full items-center justify-center rounded-lg border border-secondary-200 bg-white p-6 text-secondary-600">
              No question loaded.
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default StudyExamLayout;
