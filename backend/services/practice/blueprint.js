import { createHash } from "node:crypto";
import { HttpError } from "../../middleware/errorHandler.js";

export function requirePlan(ok, message = "The published test has inconsistent blueprint settings.") {
  if (!ok) throw new HttpError(422, message, "INVALID_BLUEPRINT");
}

export function examPool(exam) {
  if (["JEE", "JEE Main", "JEE Main (PCM)"].includes(exam)) return ["JEE", "JEE Main", "JEE Main (PCM)"];
  if (exam.startsWith("MHT-CET")) return [...new Set([exam, "MHT-CET"])];
  return [exam];
}

const sum = counts => Object.values(counts).reduce((a,b) => a+b,0);
const sameCounts = (a,b) => [...new Set([...Object.keys(a), ...Object.keys(b)])]
  .every(k => (a[k] ?? 0) === (b[k] ?? 0));
const validLevel = d => Number.isInteger(d) && d >= 1 && d <= 5;
const clean = s => (s || "").trim().toLowerCase();
export const pinsFor = test => test.blueprint?.topicFilters?.__preselectedQuestionIds || [];

// The model hash includes taxonomy and answer metadata. A relabelled copy
// should not occupy two exam slots, even when the options were reordered.
export function contentIdentity(q) {
  const normalize = text => text.trim().replace(/\s+/g," ");
  const prompt = q.statement?.length ? q.statement.map(b => normalize(b.value)).join(" ") : normalize(q.text);
  const options = (q.options || []).map(o => normalize(o.text)).sort();
  return createHash("sha256").update(JSON.stringify([prompt,options])).digest("hex");
}

export function matches(group, q) {
  return q.subject === group.subject && group.types.includes(q.type) &&
    (!group.level || group.level === q.difficulty) &&
    (!group.chapter || clean(q.chapter) === group.chapter) && (!group.topic || clean(q.topic) === group.topic);
}

// Authoritative quotas come from sections. Pinned admin papers provide the
// otherwise unspecified question type and difficulty mix, not a new syllabus.
export function compileBlueprint(test, metadata) {
  const { sections, totalQuestions: total, durationMs, marking, blueprint = {} } = test;
  requirePlan(Number.isInteger(total) && total > 0 && total <= 300 && sections?.length);
  requirePlan(Number.isInteger(durationMs) && sections.reduce((n,s) => n+s.durationMs,0) === durationMs,
    "Section durations do not match the published duration.");
  requirePlan(new Set(sections.map(s => s.sectionId)).size === sections.length);
  requirePlan(marking && ["UNIFORM_NEGATIVE","SUBJECT_WEIGHTS"].includes(marking.mode),
    "This scoring mode is not supported for personalized tests.");
  requirePlan(Number.isFinite(marking.unanswered ?? 0));
  const filters = blueprint.topicFilters || {};
  requirePlan(Object.keys(filters).every(key => ["__preselectedQuestionIds","__preselectedQuestionIdsBySubject"].includes(key)),
    "This test has unsupported pool filters.");
  const subjects = {}, pace = {}, groups = [], types = {}, levels = {};
  const exams = examPool(test.exam);
  const pins = pinsFor(test);
  requirePlan(Array.isArray(pins) && (!pins.length || (pins.length === total && new Set(pins.map(String)).size === total)));
  const reference = pins.map(id => metadata.get(String(id)));
  requirePlan(reference.every(q => q && exams.includes(q.exam) && validLevel(q.difficulty)),
    "The original paper is missing question metadata. Choose another template.");
  const distribution = blueprint.difficultyDistribution || {};
  const explicit = Object.keys(distribution).length > 0;
  if (explicit) {
    requirePlan(Object.entries(distribution).every(([d,n]) => /^[1-5]$/.test(d) && Number.isInteger(n) && n >= 0)
      && sum(distribution) === total, "Difficulty quotas must be question counts for levels 1–5 and sum to the paper size.");
    Object.assign(levels, distribution);
  }
  for (const s of [...sections].sort((a,b) => a.order-b.order)) {
    const counts = s.questionCountBySubject || {};
    requirePlan(s.sectionId && Number.isInteger(s.durationMs) && s.durationMs >= 60000 && Object.keys(counts).length);
    requirePlan(Array.isArray(s.subjects) && Array.isArray(s.allowedQuestionTypes) && s.allowedQuestionTypes.length && s.allowedQuestionTypes.every(t => ["MCQ","NUMERICAL"].includes(t)));
    requirePlan(s.difficulty == null || validLevel(s.difficulty));
    for (const [subject,count] of Object.entries(counts)) {
      requirePlan(s.subjects.includes(subject) && Number.isInteger(count) && count > 0 && !(subject in subjects),
        "Every subject must map to one unambiguous exam section.");
      subjects[subject] = count;
      pace[subject] = s.durationMs / sum(counts);
      const rule = marking.mode === "SUBJECT_WEIGHTS" ? marking.weights?.[subject] : marking;
      requirePlan(rule?.correct > 0 && Number.isFinite(rule.correct) && Number.isFinite(rule.wrong ?? 0),
        "A subject is missing a valid marking rule.");
      const base = { subject, sectionId: s.sectionId, types: s.allowedQuestionTypes,
        chapter: clean(s.chapter), topic: clean(s.topic), level: s.difficulty };
      if (!pins.length) {
        groups.push({ ...base, count });
        if (base.types.length === 1) types[base.types[0]] = (types[base.types[0]] || 0) + count;
        if (!explicit && s.difficulty) levels[s.difficulty] = (levels[s.difficulty] || 0) + count;
        continue;
      }
      const rows = reference.filter(q => q.subject === subject);
      requirePlan(rows.length === count, "Published subject counts disagree with the original paper.");
      const buckets = new Map();
      for (const q of rows) {
        requirePlan(base.types.includes(q.type), "The original paper conflicts with allowed question types.");
        const level = s.difficulty || (explicit ? undefined : q.difficulty);
        const key = q.type + ":" + level;
        if (!buckets.has(key)) buckets.set(key, { ...base, types:[q.type], level, count:0 });
        buckets.get(key).count++;
        types[q.type] = (types[q.type] || 0) + 1;
        if (!explicit) levels[level] = (levels[level] || 0) + 1;
      }
      groups.push(...buckets.values());
    }
  }
  requirePlan(sum(subjects) === total);
  if (Object.keys(blueprint.subjectQuestionCounts || {}).length) {
    requirePlan(sameCounts(subjects, blueprint.subjectQuestionCounts), "Subject totals conflict with the section quotas.");
  }
  return { total, durationMs, marking, subjects, pace, groups, exams,
    types: sum(types) === total ? types : null, levels: sum(levels) === total ? levels : null };
}

export function validatePaper(plan, paper) {
  requirePlan(paper.length === plan.total, "Incorrect paper length.");
  const ids = new Set(), contents = new Set(), levels = {}, types = {};
  let cursor = 0;
  for (const group of plan.groups) {
    for (let i=0; i<group.count; i++) {
      const q = paper[cursor++];
      requirePlan(q?._id && q.isActive && q.contentHash && plan.exams.includes(q.exam) &&
        validLevel(q.difficulty) && matches(group,q), "Question does not match its blueprint slot.");
      ids.add(String(q._id));
      contents.add(q.contentHash);
      levels[q.difficulty] = (levels[q.difficulty] || 0) + 1;
      types[q.type] = (types[q.type] || 0) + 1;
    }
  }
  requirePlan(cursor === plan.total && ids.size === cursor && contents.size === cursor, "Duplicate question in generated paper.");
  requirePlan(!plan.levels || sameCounts(levels, plan.levels), "Incorrect difficulty mix.");
  requirePlan(!plan.types || sameCounts(types, plan.types), "Incorrect question type mix.");
  return { levels, types };
}
