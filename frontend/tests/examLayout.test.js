import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
function layout(name) {
  const entry = new URL("../src/components/exam/layouts/ExamLayout" + name + ".jsx", import.meta.url);
  const result = buildSync({
    entryPoints: [fileURLToPath(entry)], bundle: true, write: false, platform: "node",
    external: ["react", "react-katex", "lucide-react"], loader: { ".css": "empty" }
  });
  const mod = {};
  new Function("module", "require", result.outputFiles[0].text)(mod, require);
  return mod.exports.default;
}

const jee = layout("JEE");
const cet = layout("MHTCET");
const sample = {
  testName: "Sample", currentIndex: 0, indexes: [0], totalQuestions: 1,
  secondsLeft: 5400, currentQuestion: { subject: "Physics", type: "MCQ",
    text: "Sample question", options: [{ key: "A", text: "Sample answer" }] }
};

function render(component, props) {
  const html = renderToStaticMarkup(React.createElement(component, { ...sample, ...props }));
  for (const part of ["study-exam", "study-grid", "study-key", "answer-key", "exam-footer"]) {
    assert.ok(html.includes(part), part);
  }
  assert.doesNotMatch(html, /mhtcet-question-card|mhtcet-content/);
  return html;
}

test("standard and practice exams share the study layout", () => {
  render(jee, {});
  render(cet, { subjects: ["pc"], showSubmit: true });
  render(cet, { sections: [{ sectionId: "p", name: "Practice" }], showSubmit: true });
});

test("combined MHT-CET keeps section clocks, locks and footer actions", () => {
  const props = { subjects: ["pc", "mathematics"], subjectTimers: { pc: 5391, mathematics: 5400 } };
  const first = render(cet, { ...props, activeSection: "pc", activeSubject: "physics",
    sectionStatus: { pc: "active", mathematics: "locked" }, showNextSection: true, nextSectionLabel: "Next Section" });
  assert.match(first, /89:51/);
  assert.match(first, /Next Section/);
  const mathTab = html => html.match(/<button[^>]*>[\s\S]*?<\/button>/g).find(b => b.includes("Mathematics"));
  assert.match(mathTab(first), /disabled=/);
  const last = render(cet, { ...props, activeSection: "mathematics",
    sectionStatus: { pc: "completed", mathematics: "active" }, showSubmit: true });
  assert.doesNotMatch(mathTab(last), /disabled=/);
  assert.match(last, /Submit Test/);
});

