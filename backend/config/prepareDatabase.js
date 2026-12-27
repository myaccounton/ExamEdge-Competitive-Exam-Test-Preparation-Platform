import mongoose from "mongoose";
import { demoEmail } from "./production.js";
import { User } from "../models/User.js";
import { TestAttempt } from "../models/TestAttempt.js";
import { TestSession } from "../models/TestSession.js";
import { Question } from "../models/Question.js";
import { Test } from "../models/Test.js";
import { Payment,PaymentOrder } from "../models/Payment.js";
import { CheatingLog } from "../models/CheatingLog.js";
import { AiAnalysis } from "../models/AiAnalysis.js";

export async function prepareDatabase(){
  if(await User.exists({email:demoEmail}))throw Error("Demo accounts found. Use a separate clean production database.");
  // createIndexes never drops existing indexes. Duplicate records or conflicting definitions stop startup.
  for(const model of [User,TestAttempt,TestSession,Question,Test,Payment,PaymentOrder,CheatingLog,AiAnalysis]){
    await model.createIndexes();
  }
  await mongoose.connection.db.collection("scorepredictions").createIndex({student:1,pattern:1,anchor:1},{unique:true});
}
