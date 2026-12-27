import test from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {randomUUID} from "node:crypto";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import express from "express";
import {adminCheatingRoutes} from "../routes/cheatingRoutes.js";
import {listCheatingLogs} from "../services/cheatingService.js";
import {errorHandler} from "../middleware/errorHandler.js";
test("admin downloads complete filtered PDF beyond the page limit",async t=>{
 const name="examedge_pdf_"+randomUUID().replaceAll("-","");
 process.env.JWT_ACCESS_SECRET=randomUUID();
 await mongoose.connect("mongodb://127.0.0.1:27017/"+name,{autoIndex:false});
 t.after(async()=>{if(mongoose.connection.name===name)await mongoose.connection.dropDatabase();await mongoose.disconnect()});
 const db=mongoose.connection.db;
 const [admin,student]=["admin","student"].map(role=>({_id:new mongoose.Types.ObjectId(),role,name:role}));
 await db.collection("users").insertMany([admin,student]);
 await db.collection("cheatinglogs").insertMany(Array.from({length:206},(_,i)=>({
   userId:student._id,examType:i?"JEE":"MHT",eventType:"tab_switch",timestamp:new Date(),details:i===2?"long ".repeat(500):{}
 })));
 const {items}=await listCheatingLogs({examType:"JEE",exportAll:true});
 let n=0;for await(const item of items){assert.equal(item.examType,"JEE");n++}
 assert.equal(n,205);
 const app=express();app.use(adminCheatingRoutes);app.use(errorHandler);
 const server=app.listen(0,"127.0.0.1");await once(server,"listening");t.after(()=>server.close());
 const get=(user,exam)=>fetch("http://127.0.0.1:"+server.address().port+"/export?examType="+exam,{
 headers:{Authorization:"Bearer "+jwt.sign({sub:String(user._id)},process.env.JWT_ACCESS_SECRET)}});
 assert.equal((await get(student,"JEE")).status,403);
 for(const exam of ["JEE","empty"]){
   const res=await get(admin,exam);
   assert.equal(res.status,200);
   assert.match(res.headers.get("content-type"),/application\/pdf/);
   assert.match(res.headers.get("content-disposition"),/attachment/);
   const bytes=Buffer.from(await res.arrayBuffer()).toString("latin1");
   assert.match(bytes,/^%PDF-/);assert.match(bytes,/%%EOF\s*$/);
   if(exam==="JEE")assert.ok(bytes.split("/Type /Page\n").length>3);
 }
});
