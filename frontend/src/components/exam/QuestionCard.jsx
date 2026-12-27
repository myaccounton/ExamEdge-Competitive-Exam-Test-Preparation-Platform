import "katex/dist/katex.min.css";
import React from "react";
import { BlockMath, InlineMath } from "./MathText";
import { OptionButton } from "./OptionButton.jsx";

const RenderStatement = React.memo(function RenderStatement({ q }) {
  const blocks = q?.statement?.length
    ? q.statement
    : [{ kind: q?.latex ? "LATEX" : "TEXT", value: q?.text || "" }];

  return (
    <div className="space-y-2">
      {q.usePoints&&<small>+{q.points} / −{q.penalty}</small>}
      {q.diagram&&<img src={q.diagram} alt="Question diagram" style={{maxHeight:320}}/>}
      {blocks.map((b, i) => {
        if (b.kind === "LATEX") return <BlockMath key={i}>{b.value}</BlockMath>;
        return (
          <div key={i} className="whitespace-pre-wrap leading-relaxed">
            {b.value.split(/(\*\*.+?\*\*|_.+?_|\$[^$]+\$)/g).map((v,j)=>j%2===0?v:v.startsWith("$")?<InlineMath key={j}>{v.slice(1,-1)}</InlineMath>:v.startsWith("_")?<em key={j}>{v.slice(1,-1)}</em>:<strong key={j}>{v.slice(2,-2)}</strong>)}
          </div>
        );
      })}
    </div>
  );
});

const AnswerLabel = React.memo(function AnswerLabel({ option, latex }) {
  return <>
    <span className="answer-key font-semibold">{option.key}.</span>{" "}
    {latex ? <InlineMath>{option.text}</InlineMath> : option.text}
  </>;
});

/**
 * Question Card component for displaying exam questions
 */
export function QuestionCard({
  questionNumber,
  totalQuestions,
  questionText,
  imageUrl,
  section,
  difficulty,
  hasImage = false,
  children,
  // New exam-driven mode (integrated with backend question objects)
  question,
  answer,
  onAnswer,
  variant = "jee", // 'jee' | 'mhtcet'
  footer,
}) {
  const dynamicMode = !!question;

  if (dynamicMode) {
    const a = answer || {};
    const q = question;
    const isMCQ = q?.type === "MCQ";
    const isNumerical = q?.type === "NUMERICAL";

    const selectedOptionKey = a?.selectedOptionKey;

    if (variant === "mhtcet") {
      return (
        <div className="mhtcet-question-card">
          <div className="mhtcet-question-header">
            <div className="mhtcet-question-number">
              Question {questionNumber} of {totalQuestions}
            </div>
          </div>

          <div className="mhtcet-question-body">
            <div className="mhtcet-question-text">
              <RenderStatement q={q} />
            </div>

            {isMCQ && (
              <div className="mhtcet-options-area">
                {(q.options || []).map((opt) => {
                  const label = <AnswerLabel option={opt} latex={q.latex} />;

                  return (
                    <OptionButton
                      key={opt.key}
                      id={opt.key}
                      label={label}
                      value={opt.key}
                      selected={selectedOptionKey === opt.key}
                      variant="mhtcet"
                      name={`q_${q._id}`}
                      onChange={(val) => onAnswer?.({ selectedOptionKey: val })}
                    />
                  );
                })}
              </div>
            )}

            {isNumerical && (
              <div className="mt-5">
                <div className="text-xs text-secondary-500 mb-1">Numerical Answer</div>
                <input aria-label="Numerical answer"
                  type="text"
                  className="mt-1 w-full"
                  inputMode="decimal"
                  placeholder="Enter numerical value"
                  value={typeof a.numericalValue === "number" ? String(a.numericalValue) : ""}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    onAnswer?.({ numericalValue: v === "" ? undefined : Number(v) });
                  }}
                  onCopy={(e) => e.preventDefault()}
                  onPaste={(e) => e.preventDefault()}
                  autoComplete="off"
                />
              </div>
            )}
          </div>
        </div>
      );
    }

    // Default: JEE mode
  return (
      <div className="question-area">
        <div className="question-header">
          <div className="question-meta">
            <div>
              <div className="text-xs text-secondary-500 mb-1">
                {q?.subject ? q.subject : section ? `Section: ${section}` : null}
              </div>
              <div className="question-number">
                Question {questionNumber} of {totalQuestions}
              </div>
              {(q?.chapter || q?.topic || q?.type) && (
                <div className="mt-1 text-xs text-secondary-600">
                  {[...new Set([q.chapter, q.topic, q.type].filter(Boolean))].join(" • ")}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="question-content">
          <div className="question-text">
            <RenderStatement q={q} />
          </div>

          {hasImage && imageUrl && (
            <img src={imageUrl} alt="Question" className="question-image" />
          )}

          {isMCQ && (
            <div className="options-container">
              {(q.options || []).map((opt) => {
                const label = <AnswerLabel option={opt} latex={q.latex} />;

                return (
                  <OptionButton
                    key={opt.key}
                    id={opt.key}
                    label={label}
                    value={opt.key}
                    selected={selectedOptionKey === opt.key}
                    name={`q_${q._id}`}
                    onChange={(val) => onAnswer?.({ selectedOptionKey: val })}
                  />
                );
              })}
            </div>
          )}

          {isNumerical && (
            <div className="mt-4">
              <div className="text-xs text-secondary-500 mb-1">Numerical Answer</div>
              <input aria-label="Numerical answer"
                type="text"
                className="mt-1 w-full"
                inputMode="decimal"
                placeholder="Enter numerical value"
                value={typeof a.numericalValue === "number" ? String(a.numericalValue) : ""}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  onAnswer?.({ numericalValue: v === "" ? undefined : Number(v) });
                }}
                onCopy={(e) => e.preventDefault()}
                onPaste={(e) => e.preventDefault()}
                autoComplete="off"
              />
            </div>
          )}
        </div>

        {footer ? footer : null}
      </div>
  );
  }

  // Back-compat mode for existing demo interfaces
  return (
    <div className="question-area">
      <div className="question-header">
        <div className="question-meta">
          <div>
            <div className="text-xs text-secondary-500 mb-1">{section && `Section: ${section}`}</div>
            <div className="question-number">
              Question {questionNumber} of {totalQuestions}
            </div>
          </div>
          {difficulty && (
            <div className="text-xs font-semibold">
              <span
                className={`px-2 py-1 rounded ${
                  difficulty === "Easy"
                    ? "bg-success-100 text-success-700"
                    : difficulty === "Medium"
                      ? "bg-warning-100 text-warning-700"
                      : "bg-error-100 text-error-700"
                }`}
              >
                {difficulty}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="question-content">
        <div className="question-text">{questionText}</div>

        {hasImage && imageUrl && <img src={imageUrl} alt="Question" className="question-image" />}

        <div className="options-container">{children}</div>
      </div>
    </div>
  );
}

export default QuestionCard;
