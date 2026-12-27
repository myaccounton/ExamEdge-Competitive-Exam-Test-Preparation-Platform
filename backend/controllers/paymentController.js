import crypto from "node:crypto";
import { z } from "zod";
import { gateway, paymentMode } from "../utils/razorpay.js";
import { User } from "../models/User.js";
import { Payment, PaymentOrder } from "../models/Payment.js";
import { Test } from "../models/Test.js";
import { availableTests } from "../services/testEngineService.js";
import { HttpError, badRequest, notFound } from "../middleware/errorHandler.js";

const prices={single:9900,full:29900};
const purchase=z.object({
  type:z.enum(["single","full"]),
  testId:z.string().regex(/^[a-f0-9]{24}$/i).nullish()
});
const verify=z.object({
  razorpay_order_id:z.string().regex(/^order_[a-zA-Z0-9]+$/).max(100),
  razorpay_payment_id:z.string().regex(/^pay_[a-zA-Z0-9]+$/).max(100),
  razorpay_signature:z.string().regex(/^[a-f0-9]{64}$/i),
  type:purchase.shape.type.optional(),testId:purchase.shape.testId
});
const conflict=()=>new HttpError(409,"Payment information does not match the saved order.","ORDER_CONFLICT");

export function checkoutEnabled(req,res,next){
  res.set("Cache-Control","no-store");
  if(paymentMode()==="off")return next(new HttpError(503,"Payments are currently disabled.","PAYMENTS_DISABLED"));
  next();
}
export function getKey(req,res){
  res.json({success:true,key:process.env.RAZORPAY_KEY_ID,mode:paymentMode(),currency:"INR"});
}
async function provider(fn){
  try{return await fn()}catch{
    throw new HttpError(502,"The payment provider is unavailable. Please retry verification.","PAYMENT_PROVIDER");
  }
}
export function paymentHandlers(client=gateway){
 async function createOrder(req,res,next){
  try{
    const {type,testId}=purchase.parse(req.body);
    if((type==="single")!==Boolean(testId))throw badRequest("Choose a single test or full access");
    if(req.user.isPremium)throw new HttpError(409,"Premium access is already active");
    if(testId){
      if(!await Test.exists({_id:testId,...availableTests(),access:{$ne:"free"}}))throw badRequest("Test unavailable for purchase");
      if(req.user.purchasedTests?.some(id=>String(id)===testId.toLowerCase()))throw new HttpError(409,"Already purchased");
    }
    const amount=prices[type],currency="INR",mode=paymentMode();
    const order=await provider(()=>client().orders.create({
      amount,currency,receipt:crypto.randomUUID(),notes:{source:"examedge",ptype:type,tid:testId||"na"}
    }));
    if(!/^order_[a-zA-Z0-9]+$/.test(order?.id||"")||Number(order.amount)!==amount||order.currency!==currency)throw conflict();
    await PaymentOrder.create({_id:order.id,userId:req.user.id,type,testId:testId||undefined,amount,currency,mode});
    const key=process.env.RAZORPAY_KEY_ID;
    res.status(201).json({success:true,ok:true,key,key_id:key,order:{id:order.id,amount,currency},
      order_id:order.id,amount,currency,type,testId:testId||null,mode});
  }catch(e){next(e)}
 }
 async function verifyPayment(req,res,next){
  try{
    const input=verify.parse(req.body);
    const paymentId=input.razorpay_payment_id;
    const order=await PaymentOrder.findOne({_id:input.razorpay_order_id,userId:req.user.id,mode:paymentMode()}).lean();
    if(!order)throw notFound("Payment order unavailable");
    if((input.type&&input.type!==order.type)||(input.testId&&input.testId.toLowerCase()!==String(order.testId)))throw conflict();
    const signature=crypto.createHmac("sha256",process.env.RAZORPAY_KEY_SECRET)
      .update(order._id+"|"+paymentId).digest();
    if(!crypto.timingSafeEqual(signature,Buffer.from(input.razorpay_signature,"hex")))throw badRequest("Invalid payment signature");
    if(order.paymentId&&order.paymentId!==paymentId)throw conflict();
    if(!order.fulfilledAt){
      const paid=await provider(()=>client().payments.fetch(paymentId));
      if(paid?.id!==paymentId||paid.order_id!==order._id||Number(paid.amount)!==order.amount||paid.currency!==order.currency)throw conflict();
      if(paid.status!=="captured"||paid.captured!==true||Number(paid.amount_refunded||0)>0)
        throw new HttpError(409,"Payment is not fully captured. Please check the transaction before retrying.","PAYMENT_NOT_CAPTURED");
      // Each write can be retried after an interruption, including on standalone MongoDB.
      const claim=await PaymentOrder.updateOne({_id:order._id,$or:[{paymentId:null},{paymentId}]},{$set:{paymentId}});
      if(!claim.matchedCount)throw conflict();
      const record={orderId:order._id,paymentId,userId:order.userId,type:order.type,amount:order.amount,status:"success"};
      if(order.testId)record.testId=order.testId;
      try{
        await Payment.updateOne({orderId:order._id,paymentId},{$setOnInsert:record},{upsert:true,runValidators:true});
      }catch(e){
        if(e.code!==11000||!await Payment.exists(record))throw e;
      }
      const grant=order.type==="single"?{$addToSet:{purchasedTests:order.testId}}:{$set:{isPremium:true}};
      const result=await User.updateOne({_id:order.userId,role:"student",banned:{$ne:true}},grant);
      if(!result.matchedCount)throw notFound("Student account unavailable");
      await PaymentOrder.updateOne({_id:order._id,paymentId,fulfilledAt:null},{$set:{fulfilledAt:new Date()}});
    }
    const user=await User.findById(order.userId).select("isPremium manualPremium purchasedTests");
    if(!user)throw notFound("Student account unavailable");
    res.json({success:true,ok:true,message:"Payment verified successfully",isPremium:user.isPremium,purchasedTests:user.purchasedTests});
  }catch(e){next(e)}
 }
 return {createOrder,verifyPayment};
}
export const {createOrder,verifyPayment}=paymentHandlers();
