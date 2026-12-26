import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { Test } from "../models/Test.js";
import { Question } from "../models/Question.js";
import { TestAttempt } from "../models/TestAttempt.js";

// Never point this test at the application database. Create a new local namespace per run.
test("personalized practice: HTTP, Mongo, scoring and history", async t => {
  const dbName = "examedge_practice_test_" + randomUUID().replaceAll("-","");
  process.env.JWT_ACCESS_SECRET = randomUUID();
  process.env.NODE_ENV = "test";
  await mongoose.connect("mongodb://127.0.0.1:27017/"+dbName,
    {autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:5000});
  t.after(async()=>{
    try {
      if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    } finally { await mongoose.disconnect(); }
  });
  const {app}=await import("../app.js");
  const server=app.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>server.close());
  const student=await User.create({email:"student@example.test",name:"Test",passwordHash:"unused",role:"student",
    student:{targetExam:"JEE Main",class:"12"}});
  const parent=await User.create({email:"parent@example.test",name:"Test",passwordHash:"unused",role:"parent"});
  const call=async(path,code,body,actor=student)=>{
    const headers={"Content-Type":"application/json"};
    if(actor) headers.Authorization="Bearer "+jwt.sign({sub:actor.id},process.env.JWT_ACCESS_SECRET,{expiresIn:"2m"});
    const res=await fetch("http://127.0.0.1:"+server.address().port+"/api/"+path,{
      method:body?"POST":"GET",headers,body:body?JSON.stringify(body):undefined});
    const data=await res.json();
    assert.equal(res.status,code,path+" "+(data.message || ""));
    return data;
  };
  const template=await Test.create({exam:"JEE Main",name:"Integration",durationMs:600000,totalQuestions:4,
    sections:[{sectionId:"A",order:0,name:"Physics",subjects:["Physics"],durationMs:600000,
      questionCountBySubject:{Physics:4},allowedQuestionTypes:["MCQ"]}],
    marking:{mode:"UNIFORM_NEGATIVE",correct:4,wrong:1,unanswered:0},
    blueprint:{difficultyDistribution:{1:2,2:2}}});
  const preview="personalized/"+template.id;
  const start="personalized/start";
  const body={testId:template.id,sessionId:randomUUID()};
  await call(preview,401,undefined,null);
  await call(preview,403,undefined,parent);
  await call("personalized/not-an-id",400);
  await call(start,400,{...body,userId:parent.id});
  await call(start,422,body);
  assert.equal((await User.findById(student.id)).testsAttempted,0);
  assert.equal(await TestAttempt.countDocuments(),0);
  for(let i=0;i<16;i++) await Question.create({exam:template.exam,subject:"Physics",chapter:"Motion",topic:"Speed",
    type:"MCQ",difficulty:1+i%2,text:"Fixture "+i,options:[{key:"A",text:"one"},{key:"B",text:"two"}],correctOptionKey:"A"});
  const baseline=await call(preview,200);
  assert.equal(baseline.history,"cold");
  assert.equal(baseline.mode,"standard");
  assert.ok(!JSON.stringify(baseline).includes("correctOptionKey"));
  const session=await call(start,201,body);
  assert.equal((await call(start,200,body)).testSessionId,session.testSessionId);
  assert.equal((await User.findById(student.id)).testsAttempted,1);
  const path="test-sessions/"+session.testSessionId;
  const boot=await call(path,200);
  assert.equal(boot.test.practiceMode,"standard");
  assert.equal(boot.attempt.questionIds.length,4);
  const selected=await call("questions/byIds",200,{ids:boot.attempt.questionIds});
  assert.deepEqual(selected.items.map(q=>q.difficulty).sort(),[1,1,2,2]);
  assert.ok(selected.items.every(q=>!q.correctOptionKey));
  await Test.updateOne({_id:template._id},{$set:{"marking.correct":8}});
  const responses=boot.attempt.questionIds.slice(0,3).map((questionId,i)=>({
    questionId,type:"MCQ",selectedOption:i===0?"A":"B",timeTaken:23000
  }));
  const done=await call(path+"/submit",200,{responses,sessionId:body.sessionId,submitIdempotencyKey:randomUUID()});
  assert.equal(done.result.score,2);
  assert.equal(done.result.totalMarks,16);
  const result=await call("tests/attempts/"+boot.attempt.id+"/result",200);
  assert.equal(result.result.practiceMode,"standard");
  const trend=await call("analytics/"+student.id,200);
  assert.equal(trend.analytics.totalTests,1);
  const scoped=await call("analytics/"+student.id+"?scope=full",200);
  assert.equal(scoped.analytics.totalTests,0);
  assert.equal(scoped.analytics.practiceCount,1);
  assert.ok(scoped.analytics.practiceSubjects.length);
  const insight=await call(preview,200);
  assert.equal(insight.mode,"personalized");
  assert.equal(insight.chapters[0].incorrect,2);
  assert.equal(insight.chapters[0].skipped,1);
  assert.equal(insight.repeated,0);
  const second=await call(start,201,{...body,sessionId:randomUUID()});
  assert.equal(second.mode,"personalized");
  const next=await call("test-sessions/"+second.testSessionId,200);
  assert.ok(next.attempt.questionIds.every(id=>!boot.attempt.questionIds.includes(id)));
  const locked=await Test.create({...template.toObject(),_id:new mongoose.Types.ObjectId(),name:"Other"});
  await call(start,403,{testId:locked.id,sessionId:randomUUID()});
  assert.equal(await Test.countDocuments(),2);

  // A second, unrelated preset exercises separate exam history, unequal
  // windows, scoring weights and a numeric zero without modifying live data.
  await User.updateOne({_id:student._id},{$set:{isPremium:true}});
  const mht=await Test.create({exam:"MHT-CET (PCM)",name:"Integration PCM",durationMs:420000,totalQuestions:3,
    sections:[
      {sectionId:"pc",name:"Combined",order:0,durationMs:180000,subjects:["Physics","Chemistry"],
        questionCountBySubject:{Physics:1,Chemistry:1},allowedQuestionTypes:["MCQ"]},
      {sectionId:"m",name:"Mathematics",order:1,durationMs:240000,subjects:["Mathematics"],
        questionCountBySubject:{Mathematics:1},allowedQuestionTypes:["NUMERICAL"]}
    ],
    marking:{mode:"SUBJECT_WEIGHTS",weights:{Physics:{correct:1},Chemistry:{correct:1},Mathematics:{correct:2}}}
  });
  for (const subject of ["Physics","Chemistry","Mathematics"]) {
    await Question.create({exam:"MHT-CET",subject,chapter:"Intro",topic:"Unit",text:"Question for "+subject,
      ...(subject==="Mathematics" ? {type:"NUMERICAL",numericalAnswer:0}
        : {type:"MCQ",options:[{key:"A",text:"one"},{key:"B",text:"two"}],correctOptionKey:"A"})});
  }
  const mhtPreview=await call("personalized/"+mht.id,200);
  assert.equal(mhtPreview.history,"cold");
  assert.deepEqual(mhtPreview.types,{MCQ:2,NUMERICAL:1});
  const pcm=await call(start,201,{...body,testId:mht.id});
  const pcmPath="test-sessions/"+pcm.testSessionId;
  const pcmBoot=await call(pcmPath,200);
  assert.equal(pcmBoot.testSession.sectionTimers.pc,180);
  assert.equal(pcmBoot.testSession.sectionTimers.mathematics,240);
  assert.equal(pcmBoot.test.durationMs,420000);
  const pcmResult=await call(pcmPath+"/submit",200,{sessionId:body.sessionId,
    responses:pcmBoot.attempt.questionIds.map((questionId,i)=>({
      questionId,type:i===2?"NUMERICAL":"MCQ",selectedOption:i===2?0:"A"
    }))});
  assert.equal(pcmResult.result.score,4);
  assert.equal(pcmResult.result.totalMarks,4);
  const history=await call("test-sessions/user/"+student.id,200);
  assert.ok(JSON.stringify(history).includes("Integration PCM"));
});

