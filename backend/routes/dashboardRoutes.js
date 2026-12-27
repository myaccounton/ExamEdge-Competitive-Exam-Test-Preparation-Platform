import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { roleMiddleware } from "../middleware/roleMiddleware.js";
import { User } from "../models/User.js";
import {availableTests} from "../services/testEngineService.js";
import { Test } from "../models/Test.js";
import { TestAttempt } from "../models/TestAttempt.js";
import { Question } from "../models/Question.js";
import { CheatingLog } from "../models/CheatingLog.js";

const day = 86400000;
const offset = 330 * 60000;
const dateKey = ms => new Date(ms + offset).toISOString().slice(0, 10);
const family = exam => /JEE/i.test(exam) ? "JEE Main" : /MHT/i.test(exam) ? "MHT-CET" : "Other";
const completed = { status: { $in: ["submitted", "timeout", "expired"] } };
const finished = { $ifNull: ["$finalizedAt", "$submittedAt"] };

export function period(days, now) {
  const start = Math.floor((now.getTime() + offset) / day) * day - offset - (days - 1) * day;
  return {
    start: new Date(start), previous: new Date(start - days * day),
    series: Array.from({length: days}, (_,i) => ({date:dateKey(start+i*day), attempts:0}))
  };
}

export async function overview(days, now = new Date()) {
  const { start, previous, series } = period(days, now);
  const [students, tests, bank, total, rows, recent, alerts] = await Promise.all([
    User.countDocuments({role:"student"}),
    Test.countDocuments(availableTests()),
    Question.aggregate([
      {$match:{isActive:true}},
      {$project:{
        subject:{$cond:[{$in:[{$toLower:"$subject"},["math","maths","mathematics"]]},"Mathematics","$subject"]},
        chapter:{$toLower:{$trim:{input:{$ifNull:["$chapter",""]}}}}, difficulty:1
      }},
      {$group:{_id:"$subject", count:{$sum:1}, chapters:{$addToSet:"$chapter"},
        easy:{$sum:{$cond:[{$in:["$difficulty",[1,2]]},1,0]}},
        medium:{$sum:{$cond:[{$eq:["$difficulty",3]},1,0]}},
        hard:{$sum:{$cond:[{$in:["$difficulty",[4,5]]},1,0]}}}},
      {$sort:{count:-1,_id:1}}
    ]),
    TestAttempt.countDocuments(completed),
    TestAttempt.aggregate([
      {$match:completed},
      {$project:{exam:1,finished}},
      {$match:{finished:{$gte:previous,$lte:now}}},
      {$group:{_id:{date:{$dateToString:{date:"$finished",timezone:"Asia/Kolkata",format:"%Y-%m-%d"}},exam:"$exam"},count:{$sum:1}}}
    ]),
    TestAttempt.aggregate([
      {$match:completed},
      {$project:{userId:1,exam:1,score:1,totalMarks:1,correctCount:1,wrongCount:1,finished}},
      {$sort:{finished:-1,_id:-1}}, {$limit:6},
      {$lookup:{from:User.collection.name,localField:"userId",foreignField:"_id",as:"student",pipeline:[{$project:{name:1}}]}},
      {$project:{exam:1,score:1,totalMarks:1,correctCount:1,wrongCount:1,finished:1,name:{$arrayElemAt:["$student.name",0]}}}
    ]),
    CheatingLog.countDocuments({timestamp:{$gte:new Date(now.getTime()-day),$lte:now}})
  ]);
  const seriesByDate = new Map(series.map(point => [point.date,point]));
  const exams = {"JEE Main":0,"MHT-CET":0};
  let prior = 0;
  for (const {_id,count} of rows) {
    const point = seriesByDate.get(_id.date);
    if (!point) { prior += count; continue; }
    point.attempts += count;
    const name = family(_id.exam);
    exams[name] = (exams[name] || 0) + count;
  }
  const subjects = bank.map(({_id,chapters,...rest}) => ({
    ...rest,subject:_id || "Unassigned",chapters:chapters.filter(Boolean).length
  }));
  return {
    days, updatedAt:now, alerts, series, exams, prior,
    totals:{students, tests, questions:subjects.reduce((n,s)=>n+s.count,0), attempts:total},
    subjects,
    recent:recent.map(r => {
      const answered = (r.correctCount || 0) + (r.wrongCount || 0);
      return {id:r._id, name:r.name || "Former student", exam:family(r.exam), score:r.score,
        maximum:r.totalMarks, accuracy:answered ? Math.round(100*r.correctCount/answered) : null,
        submitted:r.finished};
    })
  };
}

export const dashboardRoutes = Router();
dashboardRoutes.get("/", authMiddleware(), roleMiddleware(["admin"]), async (req,res,next) => {
  res.set("Cache-Control","private, no-store");
  const days = Number(req.query.days ?? 30);
  if (![7,30,90].includes(days)) return res.status(400).json({message:"Choose 7, 30 or 90 days."});
  try { res.json(await overview(days)); } catch (error) { next(error); }
});
