import test from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {randomUUID} from "node:crypto";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import express from "express";
import {dashboardRoutes,period} from "../routes/dashboardRoutes.js";
import {errorHandler} from "../middleware/errorHandler.js";

test("IST calendar boundaries include today and fill missing days",()=>{
  const p=period(7,new Date("2026-12-31T18:30:00Z"));
  assert.equal(p.series[6].date,"2027-01-01");
  assert.equal(p.series[0].date,"2026-12-26");
  assert.equal(p.series[0].attempts,0);
});

test("admin dashboard permissions, activity and inventory", async t=>{
  const name="examedge_admin_test_"+randomUUID().replaceAll("-","");
  process.env.JWT_ACCESS_SECRET=randomUUID();
  await mongoose.connect("mongodb://127.0.0.1:27017/"+name,{autoIndex:false,serverSelectionTimeoutMS:5000});
  t.after(async()=>{
    if(mongoose.connection.name===name) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const db=mongoose.connection.db;
  const users=["admin","student","parent"].map(role=>({_id:new mongoose.Types.ObjectId(),role,name:role+" fixture"}));
  await db.collection("users").insertMany(users);
  const app=express();
  app.use("/api/admin/dashboard",dashboardRoutes);
  app.use(errorHandler);
  const server=app.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>server.close());
  const call=(user,days=30)=>fetch("http://127.0.0.1:"+server.address().port+"/api/admin/dashboard?days="+days,{
    headers:user?{Authorization:"Bearer "+jwt.sign({sub:String(user._id)},process.env.JWT_ACCESS_SECRET)}:{}
  });
  assert.equal((await call()).status,401);
  for(const user of users.slice(1)) assert.equal((await call(user)).status,403);
  assert.equal((await call(users[0],12)).status,400);
  const empty=await (await call(users[0])).json();
  assert.deepEqual(empty.totals,{students:1,tests:0,questions:0,attempts:0});
  assert.equal(empty.series.length,30);
  await db.collection("questions").insertMany([
    {subject:"Maths",chapter:"Algebra",difficulty:1,isActive:true},
    {subject:"Mathematics",chapter:"algebra",difficulty:5,isActive:true},
    {subject:"Physics",chapter:"Optics",difficulty:4,isActive:false}
  ]);
  await db.collection("tests").insertMany([{isActive:true},{isActive:false}]);
  const now=Date.now();
  const doc={userId:users[1]._id,exam:"JEE Main (PCM)",score:11,totalMarks:16,correctCount:3,wrongCount:1};
  await db.collection("testattempts").insertMany([
    {...doc,status:"submitted",finalizedAt:new Date(now-1000)},
    {...doc,status:"timeout",submittedAt:new Date(now-8*86400000),exam:"MHT-CET (PCM)"},
    {...doc,status:"abandoned",submittedAt:new Date(now-500)}
  ]);
  await db.collection("cheatinglogs").insertMany([{timestamp:new Date(now)},{timestamp:new Date(now-90000000)}]);
  for(const days of [7,30,90]){
    const response=await call(users[0],days);
    assert.equal(response.status,200);
    const r=await response.json();
    assert.equal(r.series.length,days);
    assert.deepEqual(r.totals,{students:1,tests:1,questions:2,attempts:2});
    assert.deepEqual(r.subjects,[{subject:"Mathematics",count:2,chapters:1,easy:1,medium:0,hard:1}]);
    assert.equal(r.alerts,1);
    assert.equal(r.exams["MHT-CET"],days===7?0:1);
    assert.equal(r.exams["JEE Main"],1);
    assert.equal(r.series.reduce((sum,x)=>sum+x.attempts,0),days===7?1:2);
    assert.equal(r.prior,days===7?1:0);
    assert.equal(r.recent[0].accuracy,75);
    assert.equal(r.recent[0].name,"student fixture");
    assert.equal(r.recent.length,2);
  }
});
