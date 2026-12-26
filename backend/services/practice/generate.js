import { TestAttempt } from "../../models/TestAttempt.js";
import { Question } from "../../models/Question.js";
import { HttpError } from "../../middleware/errorHandler.js";
import { compileBlueprint, examPool, pinsFor, matches, contentIdentity } from "./blueprint.js";
import { buildProfile, chapterKey } from "./profile.js";
import { selectPaper } from "./selection.js";

const metadata = "_id exam subject chapter topic type difficulty";
const maxPool = 12000;

export async function generatePractice(test, userId) {
  const attempts = await TestAttempt.find({
    userId, exam: { $in: examPool(test.exam) }, status: { $in:["submitted","timeout","expired"] }
  }).select("startedAt submittedAt finalizedAt questionIds responses answers")
    .sort({startedAt:-1}).limit(30).lean();
  const pins = pinsFor(test);
  if (!Array.isArray(pins) || pins.some(id => !/^[a-f0-9]{24}$/i.test(String(id)))) {
    throw new HttpError(422,"Invalid reference paper.","INVALID_BLUEPRINT");
  }
  const ids = new Set([...pins, ...attempts.flatMap(a => a.questionIds)].map(String));
  const legacy = attempts.some(a => !a.responses?.length && a.answers?.length);
  const rows = ids.size ? await Question.find({_id:{$in:[...ids]}})
    .select(metadata + (legacy ? " correctOptionKey numericalAnswer" : "")).lean() : [];
  const byId = new Map(rows.map(q => [String(q._id),q]));
  const plan = compileBlueprint(test,byId);
  const profile = buildProfile(attempts,byId,plan);
  // Project only selection fields; solutions and answer keys stay off the wire.
  const cursor = Question.find({
    exam:{$in:plan.exams}, isActive:true, subject:{$in:Object.keys(plan.subjects)},
    type:{$in:[...new Set(plan.groups.flatMap(g=>g.types))]},
    $and:[{ $or:[
      {type:"MCQ", "options.1":{$exists:true}, correctOptionKey:{$type:"string",$ne:""},
        $expr:{$in:["$correctOptionKey",{$ifNull:["$options.key",[]]}]}},
      {type:"NUMERICAL", numericalAnswer:{$type:"number"}}
    ]}],
    $or:plan.groups.map(g => ({
      subject:g.subject,
      ...(g.level ? {difficulty:g.level} : {}),
      ...(g.chapter ? {chapter:exact(g.chapter)} : {}),
      ...(g.topic ? {topic:exact(g.topic)} : {})
    }))
  }).select(metadata + " isActive text statement options").limit(maxPool+1).lean().cursor();
  const bank = [];
  for await (const row of cursor) {
    // Keep the candidate set small even for long LaTeX statements.
    const {text, statement, options, ...q} = row;
    bank.push({...q, contentHash:contentIdentity(row)});
  }
  if (bank.length > maxPool) throw new HttpError(422,"Choose a narrower template for this large question pool.","POOL_LIMIT");
  const eligible = new Set(bank.filter(q => plan.groups.some(g => matches(g,q))).map(chapterKey));
  const chapters = profile.chapters.filter(c => eligible.has(c.key));
  // Stable tie order for preview/start until history or bank contents change.
  bank.sort((a,b) => a.contentHash.localeCompare(b.contentHash));
  const { paper, mix, usage } = selectPaper(plan,bank,profile,()=>0);
  const focused = chapters.filter(c => c.weak && usage.has(c.key));
  const mode = focused.length ? "personalized" : "standard";
  const summary = {
    mode, history:profile.state, attempts:profile.attempts, templateId:String(test._id),
    subjects:plan.subjects, total:plan.total, durationMs:plan.durationMs, marking:plan.marking, ...mix,
    chapterCount:usage.size, repeated:paper.filter(q => profile.recent.has(String(q._id))).length,
    chapters:chapters.map(({key,...c}) => ({...c, selected:usage.get(key) || 0})),
    explanation: focused.length ? "Weak chapters receive extra weight within the original exam quotas."
      : profile.state === "cold" ? "No completed attempts for this exam. Start with a balanced baseline."
      : profile.state === "limited" ? "Not enough chapter evidence yet. Start with a balanced paper."
      : "No eligible weak chapter could be prioritized. A balanced paper fits this blueprint."
  };
  return { summary, questionIds:paper.map(q=>q._id) };
}

function exact(text) {
  return new RegExp("^" + text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i");
}
