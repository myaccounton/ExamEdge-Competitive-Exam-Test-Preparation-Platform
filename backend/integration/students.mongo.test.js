import test from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {randomUUID} from "node:crypto";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import express from "express";
import {studentRoutes} from "../routes/studentRoutes.js";
import {User} from "../models/User.js";
import {errorHandler} from "../middleware/errorHandler.js";


test("student management isolation, analytics, filters and audited actions",async t=>{
  const name="examedge_student_test_"+randomUUID().replaceAll("-","");
  process.env.JWT_ACCESS_SECRET=randomUUID();
  await mongoose.connect("mongodb://127.0.0.1:27017/"+name,{autoIndex:false,serverSelectionTimeoutMS:5000});
  t.after(async()=>{
    if(mongoose.connection.name===name) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const db=mongoose.connection.db;
  const oid=()=>new mongoose.Types.ObjectId();
  const [admin,student,parent,other]=["admin","student","parent","student"].map((role,i)=>({
    _id:oid(),role,name:role+i,email:i+"@example.invalid",passwordHash:"private",refreshTokens:[{tokenHash:"private"}],createdAt:new Date()
  }));
  student.student={targetExam:"JEE_MAIN",class:"11"};
  parent.parentOf=[student._id];
  other.name="Demo Student";other.isPremium=true;other.student={targetExam:"MHT_CET_PCM",class:"12"};
  await db.collection("users").insertMany([admin,student,parent,other]);
  const userId=student._id,questionId=oid(),testId=oid();
  await db.collection("questions").insertOne({_id:questionId,subject:"Physics",chapter:"Waves",correctOptionKey:"private"});
  await db.collection("tests").insertOne({_id:testId,name:"Mock"});
  await db.collection("testattempts").insertMany(["submitted","in_progress"].map(status=>({
    userId,testId,status,exam:"JEE Main",correctCount:1,wrongCount:1,submittedAt:new Date(),responses:[{questionId,selectedOption:"A",isCorrect:true}]
  })));
  await db.collection("cheatinglogs").insertOne({userId,eventType:"tab_switch",details:"private"});
  await db.collection("payments").insertOne({userId,amount:500,status:"success",paymentId:"private"});
  const app=express();
  app.use(express.json());app.use("/students",studentRoutes);app.use(errorHandler);
  const server=app.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>server.close());
  const call=(path="",u=admin,body)=>fetch("http://127.0.0.1:"+server.address().port+"/students"+path,{
    method:body?"PATCH":"GET",body:JSON.stringify(body),headers:{"Content-Type":"application/json",...(u?{Authorization:"Bearer "+jwt.sign({sub:String(u._id)},process.env.JWT_ACCESS_SECRET)}:{})}
  });
  const patch=(action,fields={},id=userId)=>call("/"+id,admin,{action,reason:"Testing changes",...fields});
  assert.equal((await call("",null)).status,401);
  for(const u of [student,parent])assert.equal((await call("/"+userId,u)).status,403);
  assert.equal((await patch("block",{},admin._id)).status,404);
  assert.equal((await call("?size=100")).status,400);
  assert.equal((await call("?from=2026-03-02&to=2026-01-01")).status,400);
  const list=await (await call("?sort=accuracy&recent=active&exam=JEE&plan=free&demo=exclude&q=1%40example")).json();
  assert.equal(list.total,1);
  assert.equal(list.totals.total,2);
  assert.equal(list.rows[0].accuracy,.5);
  assert.equal(list.rows[0].attempts,1);
  assert.equal((await (await call("?page=2")).json()).rows.length,0);
  assert.equal((await patch("block",{reason:""})).status,400);
  assert.equal((await patch("grant",{role:"admin"})).status,400);
  assert.equal((await patch("revoke",{},other._id)).status,409);
  assert.equal((await patch("grant")).status,200);
  assert.equal((await User.findById(userId)).isPremium,true);
  assert.equal((await patch("grant")).status,409);
  await User.updateOne({_id:userId},{$set:{isPremium:true}});
  assert.equal((await patch("revoke")).status,200);
  assert.equal((await User.findById(userId)).isPremium,true);
  assert.equal((await patch("block")).status,200);
  assert.equal((await User.findById(userId)).refreshTokens.length,0);
  assert.equal((await (await call("?status=blocked")).json()).total,1);
  assert.equal((await patch("unblock")).status,200);
  assert.equal((await patch("edit",{name:"Updated",grade:"12",target:"MHT_CET_PCM"})).status,200);
  const profile=await (await call("/"+userId)).json();
  assert.equal(profile.student.name,"Updated");
  assert.equal(profile.actions.length,5);
  assert.equal(profile.actions[0].by,admin.name);
  assert.equal(profile.subjects[0].correct,1);
  assert.equal(profile.chapters[0].label,"Physics · Waves");
  assert.equal(profile.attempts[0].title,"Mock");
  assert.equal(profile.parents.length,1);
  assert.equal(profile.payments.length,1);
  assert.equal(profile.events.length,1);
  assert.doesNotMatch(JSON.stringify([list,profile]),/private|refreshTokens|passwordHash/);
});
