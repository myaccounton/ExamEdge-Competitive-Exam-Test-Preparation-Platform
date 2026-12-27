import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import express from "express";
import {once} from "node:events";
import {prepareDatabase} from "../config/prepareDatabase.js";
import {validateEnvironment} from "../config/production.js";
import {checkoutEnabled,paymentHandlers} from "../controllers/paymentController.js";
import {errorHandler} from "../middleware/errorHandler.js";
import {Payment,PaymentOrder} from "../models/Payment.js";
import {User} from "../models/User.js";
import {TestAttempt} from "../models/TestAttempt.js";
import {paymentMode} from "../utils/razorpay.js";

test("production configuration rejects unsafe defaults",()=>{
 const env={NODE_ENV:"production",JWT_ACCESS_SECRET:crypto.randomUUID(),JWT_REFRESH_SECRET:crypto.randomUUID(),
   CORS_ORIGIN:"https://exam.example.org",MONGO_URI:"mongodb://127.0.0.1:27017/fixture"};
 validateEnvironment(env);
 assert.equal(paymentMode(env),"off");
 for(const patch of [{TRUST_PROXY:"true"},{ML_SERVICE_URL:"http://remote.invalid"},{ML_SERVICE_KEY:"short"},{CORS_ORIGIN:"*"},{CORS_ORIGIN:"http://localhost"},{JWT_ACCESS_SECRET:env.JWT_REFRESH_SECRET},
    {JWT_ACCESS_SECRET:"short"},{MONGO_URI:"mongodb://localhost"},{PAYMENT_MODE:"live",RAZORPAY_KEY_ID:"rzp_test_fixture"}])
   assert.throws(()=>validateEnvironment({...env,...patch}));
});

test("production indexes, demo isolation, order binding and retry-safe fulfillment",async t=>{
 const name="examedge_checkout_"+crypto.randomUUID().replaceAll("-","");
 const secret=crypto.randomUUID();
 Object.assign(process.env,{NODE_ENV:"production",PAYMENT_MODE:"off",RAZORPAY_KEY_ID:"rzp_test_fixture",RAZORPAY_KEY_SECRET:secret});
 await mongoose.connect("mongodb://127.0.0.1:27017/"+name,{autoIndex:false,serverSelectionTimeoutMS:5000});
 t.after(async()=>{
   if(mongoose.connection.name===name)await mongoose.connection.dropDatabase();
   await mongoose.disconnect();
 });
 const db=mongoose.connection.db;
 const demo=await db.collection("users").insertOne({email:"demo.admin@examedge.local"});
 await assert.rejects(prepareDatabase(),/Demo accounts/);
 await db.collection("users").deleteOne({_id:demo.insertedId});
 await prepareDatabase();
 await prepareDatabase();
 assert.ok((await TestAttempt.listIndexes()).some(i=>i.unique&&i.partialFilterExpression&&i.key.submitIdempotencyKey));
 assert.ok((await User.listIndexes()).some(i=>i.unique&&i.key.email));
 const uid=new mongoose.Types.ObjectId(),other=new mongoose.Types.ObjectId(),testId=new mongoose.Types.ObjectId();
 await db.collection("users").insertOne({_id:uid,role:"student",email:"fixture@example.invalid",isPremium:false});
 await db.collection("tests").insertOne({_id:testId,isActive:true});
 let calls=0,paid={};
 const provider={orders:{create:async options=>({...options,id:"order_"+(++calls)})},
   payments:{fetch:async id=>({id,currency:"INR",captured:true,status:"captured",...paid})}};
 const handlers=paymentHandlers(()=>provider);
 const app=express();
 app.use(express.json(),(req,res,next)=>{req.user={id:String(req.headers.other?other:uid)};next()},checkoutEnabled);
 app.post("/create",handlers.createOrder);
 app.post("/verify",handlers.verifyPayment);
 app.use(errorHandler);
 const server=app.listen(0,"127.0.0.1");await once(server,"listening");t.after(()=>server.close());
 async function send(route,body,status=200,asOther=false){
   const r=await fetch("http://127.0.0.1:"+server.address().port+"/"+route,{method:"POST",
     headers:{"Content-Type":"application/json",...(asOther?{other:"1"}:{})},body:JSON.stringify(body)});
   const out=await r.json();assert.equal(r.status,status,out.message);return out;
 }
 const purchase={type:"single",testId:String(testId)};
 await send("create",purchase,503);assert.equal(calls,0);
 process.env.PAYMENT_MODE="test";
 const order=await send("create",purchase,201);
 assert.equal(order.amount,9900);
 function receipt(id,pid){
   return {razorpay_order_id:id,razorpay_payment_id:pid,razorpay_signature:crypto.createHmac("sha256",secret).update(id+"|"+pid).digest("hex")};
 }
 const body={...receipt(order.order_id,"pay_1"),...purchase};
 await send("verify",body,404,true);
 await send("verify",{...body,type:"full"},409);
 await send("verify",{...body,testId:String(other)},409);
 await send("verify",{...body,razorpay_signature:"0".repeat(64)},400);
 const valid={amount:9900,order_id:order.order_id};
 for(const patch of [{currency:"USD"},{amount:1},{order_id:"different"},{captured:false},{status:"authorized"},{amount_refunded:1}]){
   paid={...valid,...patch};await send("verify",body,409);
 }
 assert.equal(await Payment.countDocuments(),0);
 paid=valid;
 await Promise.all(Array.from({length:5},()=>send("verify",body)));
 await send("verify",body);
 await send("verify",receipt(order.order_id,"pay_2"),409);
 assert.equal(await Payment.countDocuments(),1);
 const student=await User.findById(uid);
 assert.equal(student.purchasedTests.length,1);assert.equal(student.isPremium,false);
 const full=await send("create",{type:"full"},201);
 paid={amount:29900,order_id:full.order_id};
 await send("verify",receipt(full.order_id,"pay_3"));
 assert.equal((await User.findById(uid)).isPremium,true);
 assert.equal(await PaymentOrder.countDocuments({fulfilledAt:{$ne:null}}),2);
});
