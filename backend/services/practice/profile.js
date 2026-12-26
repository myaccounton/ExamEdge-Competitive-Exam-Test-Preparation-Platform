const day = 86400000;
const clamp = value => Math.max(0, Math.min(1, value));
export const chapterKey = q => JSON.stringify([q.subject, q.chapter.trim().toLowerCase()]);

// Attempts are in descending start order. Missing metadata cannot be labelled a skip.
export function buildProfile(attempts, questions, plan, now = Date.now()) {
  const chapters = new Map();
  const recent = new Set();
  for (const [index, attempt] of attempts.entries()) {
    const evaluated = !!attempt.responses?.length;
    const rows = evaluated ? attempt.responses : attempt.answers || [];
    const answers = new Map(rows.map(row => [String(row.questionId), row]));
    for (const id of new Set(attempt.questionIds.map(String))) {
      const q = questions.get(id);
      if (!q || !Object.hasOwn(plan.subjects, q.subject)) continue;
      if (index < 3) recent.add(id);
      const key = chapterKey(q);
      const item = chapters.get(key) || {
        subject: q.subject, chapter: q.chapter, seen: 0, correct: 0, incorrect: 0, skipped: 0,
        timeMs: 0, timed: 0, difficulty: {}, last: 0
      };
      const level = item.difficulty[q.difficulty] ||= { correct: 0, incorrect: 0, skipped: 0 };
      const a = answers.get(id);
      const value = evaluated ? a?.selectedOption : q.type === "MCQ" ? a?.selectedOptionKey : a?.numericalValue;
      const attempted = q.type === "MCQ" ? typeof value === "string" && !!value.trim() : Number.isFinite(value);
      const correct = evaluated ? a?.isCorrect : q.type === "MCQ"
        ? value === q.correctOptionKey : Math.abs(value - q.numericalAnswer) <= 1e-6;
      const outcome = !attempted ? "skipped" : correct ? "correct" : "incorrect";
      item[outcome]++;
      level[outcome]++;
      item.seen++;
      const time = evaluated ? a?.timeTaken : a?.timeSpentMs;
      if (attempted && Number.isFinite(time) && time > 0) {
        item.timeMs += time;
        item.timed++;
      }
      item.last = Math.max(item.last, +new Date(attempt.finalizedAt || attempt.submittedAt || attempt.startedAt) || 0);
      chapters.set(key, item);
    }
  }

  const ranked = [];
  for (const [key, item] of chapters) {
    const { correct, incorrect, skipped, seen, subject, timed, timeMs, difficulty, last } = item;
    const answered = correct + incorrect;
    const accuracy = answered ? Math.round(100 * correct / answered) : null;
    const meanMs = timed ? timeMs / timed : null;
    const overdue = last ? Math.max(0, Math.floor((now - last) / day)) : null;
    const pace = meanMs ? clamp(meanMs / plan.pace[subject] - 1) : 0;
    const easyErrors = Object.entries(difficulty).reduce((sum, [d, bucket]) =>
      sum + bucket.incorrect * (6 - Number(d)) / 5, 0) / seen;
    const miss = answered ? incorrect / answered : 0;
    const weakness = 0.4 * miss + 0.15 * incorrect / seen + 0.6 * skipped / seen + 0.15 * easyErrors + 0.15 * pace;
    const relevance = plan.subjects[subject] / Math.max(...Object.values(plan.subjects));
    const urgency = clamp((overdue || 0) / 21);
    const sufficient = seen >= 3;
    const weak = sufficient && (weakness >= 0.22 || pace >= 0.75);
    const priority = sufficient ? Math.round(100 * clamp(weakness * 0.74 + relevance * 0.12 + urgency * 0.14)) : null;
    const reasons = [];
    if (!sufficient) reasons.push("Fewer than three questions seen; not ranked.");
    else {
      if (incorrect) reasons.push(incorrect + " incorrect out of " + answered + " answered.");
      if (skipped) reasons.push(skipped + " skipped out of " + seen + " shown.");
      if (pace > 0) reasons.push("Slower than the section's target pace.");
      if (overdue >= 7) reasons.push("Last reviewed " + overdue + " days ago.");
      if (!reasons.length) reasons.push("Keep this chapter in rotation for coverage.");
    }
    ranked.push({ key, subject, chapter: item.chapter, seen, correct, incorrect, skipped, accuracy,
      averageSeconds: timed ? Math.round(meanMs / 1000) : null, difficulty, daysSinceReview: overdue,
      priority, weak, reasons });
  }
  ranked.sort((a,b) => Number(b.weak) - Number(a.weak) || (b.priority ?? -1) - (a.priority ?? -1));
  const state = !attempts.length ? "cold" : !ranked.some(c => c.priority !== null) ? "limited"
    : ranked.some(c => c.weak) ? "targeted" : "balanced";
  return { state, chapters: ranked, recent, attempts: attempts.length };
}
