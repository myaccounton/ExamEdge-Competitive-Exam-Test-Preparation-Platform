import test from "node:test";
import assert from "node:assert/strict";
import { compileBlueprint, validatePaper, contentIdentity } from "../services/practice/blueprint.js";
import { buildProfile, chapterKey } from "../services/practice/profile.js";
import { selectPaper } from "../services/practice/selection.js";

function section(subject,n,extra={}) {
  return {name:subject, sectionId:subject,order:0,subjects:[subject],questionCountBySubject:{[subject]:n},
    durationMs:60000,allowedQuestionTypes:["MCQ"],...extra};
}
function template(sections,blueprint={}) {
  return {sections,blueprint,exam:"JEE Main",durationMs:sections.length*60000,
    totalQuestions:sections.reduce((sum,s)=>sum+Object.values(s.questionCountBySubject)[0],0),
    marking:{mode:"UNIFORM_NEGATIVE",correct:4,wrong:1,unanswered:0}};
}
function q(id,extra={}) {
  return {_id:String(id),exam:"JEE Main",subject:"Physics",chapter:"Waves",topic:"Sound",
    type:"MCQ",isActive:true,contentHash:"content"+id,difficulty:2,...extra};
}
const plan = compileBlueprint(template([section("Physics",4)]),new Map());
const cold = buildProfile([],new Map(),plan);
const rows = Array.from({length:8},(_,i)=>q(i,{chapter:i<4?"Waves":"Light"}));

test("cold start balances chapters without inventing performance",()=>{
  assert.equal(cold.state,"cold");
  assert.deepEqual(cold.chapters,[]);
  const result=selectPaper(plan,rows,cold);
  assert.deepEqual([...result.usage.values()],[2,2]);
});
test("weak chapters get more slots but the paper retains coverage",()=>{
  const profile={recent:new Set(),chapters:[{weak:true,key:chapterKey(rows[0]),priority:60}]};
  const result=selectPaper(plan,rows,profile,()=>0);
  assert.equal(result.usage.get(chapterKey(rows[0])),3);
  assert.equal(result.usage.size,2);
});
test("avoid recent IDs if replacements exist; allow them to satisfy hard quotas",()=>{
  const profile={...cold,recent:new Set(["0","1","2","3"])};
  assert.ok(selectPaper(plan,rows,profile).paper.every(x=>!profile.recent.has(x._id)));
  assert.equal(selectPaper(plan,rows.slice(0,4),profile).paper.length,4);
});
test("residual edges preserve scarce levels for constrained subjects",()=>{
  const p=compileBlueprint(template([section("Physics",1),section("Chemistry",1)],{difficultyDistribution:{1:1,2:1}}),new Map());
  const {paper}=selectPaper(p,[q(1,{difficulty:1}),q(2),q(3,{subject:"Chemistry",difficulty:1})],cold);
  assert.deepEqual(paper.map(x=>x._id),["2","3"]);
});
test("reference mix preserves numerical counts and subject-specific difficulty",()=>{
  const ref=[q(1,{type:"NUMERICAL",difficulty:4}),q(2)];
  const paper=template([section("Physics",2,{allowedQuestionTypes:["NUMERICAL","MCQ"]})],
    {topicFilters:{__preselectedQuestionIds:["1","2"]}});
  const p=compileBlueprint(paper,new Map(ref.map(x=>[x._id,x])));
  const selected=selectPaper(p,[q(4),q(5,{type:"NUMERICAL",difficulty:4}),q(6,{difficulty:4})],cold);
  assert.deepEqual(selected.mix,{levels:{2:1,4:1},types:{NUMERICAL:1,MCQ:1}});
  assert.throws(()=>validatePaper(p,[q(6,{difficulty:4}),q(4)]),{code:"INVALID_BLUEPRINT"});
});
test("validator rejects wrong duration, subject, marking, difficulty and unsupported filters",()=>{
  for(const patch of [{durationMs:1},{marking:{mode:"SUBJECT_WEIGHTS",weights:{}}},
    {blueprint:{difficultyDistribution:{2:3}}},{blueprint:{subjectQuestionCounts:{Physics:1}}},
    {blueprint:{topicFilters:{unknown:true}}}]) {
    assert.throws(()=>compileBlueprint({...template([section("Physics",4)]),...patch},new Map()),{code:"INVALID_BLUEPRINT"});
  }
});
test("duplicate content, IDs, inactive questions and foreign exams cannot fill shortages",()=>{
  for(const bad of [q(0),q(9,{contentHash:"content0"}),q(9,{exam:"MHT-CET"}),q(9,{isActive:false}),q(9,{subject:"Chemistry"}),q(9,{type:"NUMERICAL"})]) {
    const pool=[...rows.slice(0,3),bad];
    assert.throws(()=>selectPaper(plan,pool,cold),{code:"INSUFFICIENT_QUESTIONS"});
    assert.throws(()=>validatePaper(plan,pool),{code:"INVALID_BLUEPRINT"});
  }
});
test("filtered practice never relaxes chapter, topic or section difficulty",()=>{
  const p=compileBlueprint(template([section("Physics",1,{chapter:"waves",topic:"sound",difficulty:2})]),new Map());
  const pool=[q(1,{chapter:"Light"}),q(2,{topic:"Other"}),q(3,{difficulty:4})];
  assert.throws(()=>selectPaper(p,pool,cold),{code:"INSUFFICIENT_QUESTIONS"});
});
test("history distinguishes incorrect, skipped, zero and missing metadata; measures pace and urgency",()=>{
  const meta=new Map(rows.map(x=>[x._id,x]));
  meta.set("0",q(0,{type:"NUMERICAL",numericalAnswer:0}));
  const attempt={questionIds:["0","1","2","missing"],startedAt:new Date("2025-01-01"),
    responses:[{questionId:"0",selectedOption:0,isCorrect:true,timeTaken:40000},
      {questionId:"1",selectedOption:"A",isCorrect:false,timeTaken:20000}]};
  const now=Date.parse("2025-01-23");
  const item=buildProfile([attempt],meta,plan,now).chapters[0];
  assert.deepEqual([item.accuracy,item.incorrect,item.skipped,item.averageSeconds,item.daysSinceReview],[50,1,1,30,22]);
  assert.deepEqual(item.difficulty[2],{correct:1,incorrect:1,skipped:1});
  assert.ok(item.weak);
  assert.ok(item.priority > buildProfile([attempt],meta,plan,+attempt.startedAt).chapters[0].priority);
  const limited=buildProfile([{...attempt,questionIds:["0"],responses:[],answers:[{questionId:"0",numericalValue:0}]}],meta,plan,now);
  assert.equal(limited.state,"limited");
  assert.equal(limited.chapters[0].accuracy,100);
  assert.equal(limited.chapters[0].priority,null);
});

test("relabelled copies with reordered options share one identity",()=>{
  const a={...q(1),text:"Select  a value",options:[{text:"1"},{text:"2"}]};
  const b={...q(2),text:"Select a value ",chapter:"Another",options:[...a.options].reverse()};
  assert.equal(contentIdentity(a),contentIdentity(b));
  assert.notEqual(contentIdentity(a),contentIdentity({...b,text:"A different prompt"}));
});

test("a recent weak chapter is not excluded by abundant familiar material",()=>{
  const profile={recent:new Set(["0","1","2","3"]),chapters:[{key:chapterKey(rows[0]),weak:true,priority:80}]};
  const {usage}=selectPaper(plan,rows,profile);
  assert.ok(usage.get(chapterKey(rows[0]))>0);
  assert.equal(usage.size,2);
});
test("subject weight and difficulty affect priority independently of raw accuracy",()=>{
  const p=compileBlueprint(template([section("Physics",3),section("Chemistry",1)]),new Map());
  const qs=Array.from({length:9},(_,i)=>q(i,{subject:i<6?"Physics":"Chemistry",difficulty:i<3?1:5,chapter:i<3?"Easy":"Hard"}));
  const meta=new Map(qs.map(x=>[x._id,x]));
  const a={questionIds:[...meta.keys()],startedAt:new Date(),responses:qs.map(x=>({questionId:x._id,selectedOption:"A",isCorrect:false}))};
  const c=buildProfile([a],meta,p).chapters;
  assert.ok(c[0].priority>c[1].priority && c[1].priority>c[2].priority);
  assert.equal(c[0].chapter,"Easy");
  assert.equal(c[2].subject,"Chemistry");
});
