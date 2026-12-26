import { getByIds } from "../controllers/questionController.js";
import test from "node:test";
import assert from "node:assert/strict";
import { TestAttempt } from "../models/TestAttempt.js";
import { TestSession } from "../models/TestSession.js";
import { Test } from "../models/Test.js";
import { Question } from "../models/Question.js";
import { buildStudentAnalytics } from "../services/analyticsService.js";
import { getSessionBootstrap } from "../controllers/testSessionController.js";
import { errorHandler } from "../middleware/errorHandler.js";

const id = "0123456789abcdef01234567";
function query(read) {
  return {
    select(fields) { this.fields = fields; return this; },
    sort(order) { this.order = order; return this; },
    limit(n) { this.n = n; return this; },
    lean() { return read(this); }
  };
}

function analyticsFixture(t, attempts) {
  const lookups = [];
  t.mock.method(TestAttempt, "find", () => query(({order,n,fields}) =>
    attempts.slice().sort((a,b) => (a.startedAt - b.startedAt) * order.startedAt)
      .slice(0,n).map(row => Object.fromEntries(Object.entries(row).filter(([k]) => fields.split(" ").includes(k))))));
  t.mock.method(Question, "find", filter => query(() => {
    lookups.push(filter._id.$in.length);
    return [{_id:id, type:"NUMERICAL", subject:"Physics", chapter:"Motion", topic:"Speed", numericalAnswer:0}];
  }));
  return lookups;
}

test("latest limited attempts displayed oldest to newest; no metadata read for empty IDs", async t => {
  const reads = analyticsFixture(t, [10,20,40,80].map((score,i) => ({
    score, totalMarks:100, startedAt:new Date(2025,0,i+1), status:"submitted"
  })));
  const data = await buildStudentAnalytics(id,{attemptsLimit:2});
  const scores = data.scoreTrend.map(x=>x.score);
  t.diagnostic(JSON.stringify({scores,questionReads:reads.length}));
  assert.deepEqual(scores,[40,80]);
  assert.equal(reads.length,0);
  assert.equal(data.improvementPercent,40);
});

test("legacy totals include wrong answers", async t => {
  analyticsFixture(t,[{correctCount:1,wrongCount:3,status:"submitted"}]);
  assert.equal((await buildStudentAnalytics(id)).accuracy,25);
});

test("zero is an answer; batch only answered IDs, once across attempts", async t => {
  const questionIds = Array.from({length:100},(_,i)=>i.toString(16).padStart(24,"0"));
  questionIds[0] = id;
  const reads = analyticsFixture(t,[
    {questionIds, responses:[{questionId:id,selectedOption:0,isCorrect:true}]},
    {questionIds, answers:[{questionId:id,numericalValue:0}]}
  ]);
  const data = await buildStudentAnalytics(id);
  t.diagnostic("IDs in metadata query: " + reads.join(","));
  assert.equal(data.accuracy,100);
  assert.deepEqual(reads,[1]);
});

test("bootstrap authorizes first, then overlaps independent reads", async t => {
  let active=0, peak=0, authorized=false;
  t.mock.method(TestSession,"findOne",filter=>query(()=>{
    assert.equal(filter.userId,id);
    authorized=true;
    return {_id:id,testId:id,attemptId:id};
  }));
  function read() {
    return query(async () => {
      assert.ok(authorized);
      peak=Math.max(peak,++active);
      await new Promise(resolve=>setImmediate(resolve));
      active--;
      return {_id:id,durationMs:60000,startedAt:new Date(0)};
    });
  }
  t.mock.method(TestAttempt,"findById",read);
  t.mock.method(Test,"findById",read);
  let payload;
  await getSessionBootstrap({params:{testSessionId:id},user:{id}},{json(data){payload=data;}},e=>{throw e;});
  assert.equal(payload.attempt.endsAt.getTime(),60000);
  t.diagnostic("Peak concurrent dependent reads: "+peak);
  assert.equal(peak,2);
});

for (const [err,status] of [[{code:11000},409],[{name:"CastError"},400],[{type:"entity.parse.failed",statusCode:400},400]]) {
  test("safe response for "+(err.name||err.code||err.type),()=>{
    let actual, body;
    errorHandler({...err,message:"private database details"}, {}, {
      status(n){actual=n;return this;},json(data){body=data;}
    },()=>{});
    assert.equal(actual,status);
    assert.equal(body.ok,false);
    assert.ok(!body.message.includes("private"));
  });
}

test("question lookup follows requested order without duplicates or missing IDs",async t=>{
  const other="abcdef0123456789abcdef01";
  t.mock.method(Question,"find",filter=>{
    assert.equal(filter.isActive,true);
    return query(()=>[{_id:other},{_id:id}]);
  });
  let body;
  await getByIds({body:{ids:[id,other,id,"000000000000000000000000"]}},{json(data){body=data;}},e=>{throw e;});
  assert.deepEqual(body.items.map(q=>q._id),[id,other]);
});

test("no secondary reads when the session is missing",async t=>{
  t.mock.method(TestSession,"findOne",()=>query(()=>null));
  const read=t.mock.method(TestAttempt,"findById",()=>assert.fail("unexpected attempt read"));
  let error;
  await getSessionBootstrap({params:{testSessionId:id},user:{id}}, {}, e=>{error=e;});
  assert.equal(error.statusCode,404);
  assert.equal(read.mock.callCount(),0);
});

test("headers already sent are delegated to Express",()=>{
  const error = new Error("late error");
  let delegated;
  errorHandler(error,{}, {headersSent:true},e=>{delegated=e;});
  assert.equal(delegated,error);
});
