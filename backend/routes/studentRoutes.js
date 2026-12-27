import {Router} from "express";
import {mlFetch} from "../config/mlGateway.js";
import {z} from "zod";
import {authMiddleware} from "../middleware/authMiddleware.js";
import {roleMiddleware} from "../middleware/roleMiddleware.js";
import {badRequest,notFound,HttpError} from "../middleware/errorHandler.js";
import {User} from "../models/User.js";
import {TestAttempt} from "../models/TestAttempt.js";
import {Question} from "../models/Question.js";
import {CheatingLog} from "../models/CheatingLog.js";
import {Test} from "../models/Test.js";
import {Payment} from "../models/Payment.js";

const router = Router();
export {router as studentRoutes};
const wrap = fn => (req,res,next)=>fn(req,res,next).catch(next);
router.use(authMiddleware(),roleMiddleware(["admin"]),(req,res,next)=>{
  res.set("Cache-Control","no-store");
  next();
});
const done=["submitted","timeout","expired"];
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v));
const query=z.object({
  q:z.string().trim().max(100),plan:z.enum(["","premium","free"]),status:z.enum(["","blocked","enabled"]),
  exam:z.enum(["","JEE","MHT"]),demo:z.enum(["","only","exclude"]),from:date.or(z.literal("")),to:date.or(z.literal("")),
  recent:z.enum(["","joined","active"]),sort:z.enum(["name","attempts","accuracy","createdAt","oldest"]),
  page:z.coerce.number().int().min(1).max(100000),size:z.enum(["10","25","50"])
}).partial().strict();
const demo=/^demo[\s_-]*student\b/i;
export async function listStudents(params){
  const f=query.parse(params), page=f.page||1,size=Number(f.size||10);
  if(f.from && f.to && f.from>f.to) throw badRequest("Check the registration date range");
  const cutoff=new Date(Date.now()-7*86400000);
  const match={};
  if(f.q){
    const search=new RegExp(f.q.replace(/[.*+?^$()|[\]\\]/g,"\\$&"),"i");
    match.$or=[{name:search},{email:search}];
  }
  if(f.demo) match.demo=f.demo==="only";
  if(f.plan) match.premium=f.plan==="premium";
  if(f.status) match.banned=f.status==="blocked";
  if(f.exam) match.target=new RegExp("^"+f.exam,"i");
  if(f.from||f.to||f.recent==="joined"){
    match.createdAt={};
    if(f.from) match.createdAt.$gte=new Date(f.from+"T00:00:00+05:30");
    if(f.to) match.createdAt.$lte=new Date(f.to+"T23:59:59.999+05:30");
    if(f.recent==="joined" && !(match.createdAt.$gte>cutoff)) match.createdAt.$gte=cutoff;
  }
  if(f.recent==="active") match.lastAttempt={$gte:cutoff};
  const sort={name:{name:1},oldest:{createdAt:1},attempts:{attempts:-1},accuracy:{accuracy:-1}}[f.sort]||{createdAt:-1};
  const count=condition=>({$sum:{$cond:[condition,1,0]}});
  const [result]=await User.aggregate([
    {$match:{role:"student"}},
    {$project:{name:1,email:1,createdAt:1,target:"$student.targetExam",grade:"$student.class",
      banned:{$ifNull:["$banned",false]},manualPremium:{$ifNull:["$manualPremium",false]},
      premium:{$or:["$isPremium","$manualPremium"]},paid:{$ifNull:["$isPremium",false]},
      demo:{$regexMatch:{input:"$name",regex:demo}}}},
    {$lookup:{from:TestAttempt.collection.name,localField:"_id",foreignField:"userId",pipeline:[
      {$match:{status:{$in:done}}},
      {$group:{_id:null,attempts:{$sum:1},lastAttempt:{$max:{$ifNull:["$finalizedAt","$submittedAt"]}},
        correct:{$sum:"$correctCount"},wrong:{$sum:"$wrongCount"}}}
    ],as:"stats"}},
    {$unwind:{path:"$stats",preserveNullAndEmptyArrays:true}},
    {$set:{attempts:{$ifNull:["$stats.attempts",0]},lastAttempt:"$stats.lastAttempt",
      accuracy:{$let:{vars:{n:{$add:["$stats.correct","$stats.wrong"]}},in:{$cond:[{$gt:["$$n",0]},{$divide:["$stats.correct","$$n"]},null]}}}}},
    {$unset:"stats"},
    {$facet:{
      totals:[{$group:{_id:null,total:{$sum:1},premium:count("$premium"),blocked:count("$banned"),
        active:count({$gte:["$lastAttempt",cutoff]}),joined:count({$gte:["$createdAt",cutoff]})}}],
      rows:[{$match:match},{$sort:{...sort,_id:1}},{$skip:(page-1)*size},{$limit:size}],
      matches:[{$match:match},{$count:"n"}]
    }}
  ]).collation({locale:"en",strength:2});
  const totals=result.totals[0]||{total:0,premium:0,blocked:0,active:0,joined:0};
  return {totals:{...totals,free:totals.total-totals.premium},rows:result.rows,total:result.matches[0]?.n||0};
}
router.get("/",wrap(async(req,res)=>res.json(await listStudents(req.query))));
const id=z.string().regex(/^[0-9a-f]{24}$/i);
router.use("/:id",wrap(async(req,res,next)=>{
  req.student=await User.findOne({_id:id.parse(req.params.id),role:"student"})
    .select("name email student.class student.targetExam createdAt banned childOf purchasedTests isPremium manualPremium testsAttempted +adminActions").lean();
  if(!req.student) throw notFound("Student not found");
  next();
}));

export async function profile(s){
  const userId=s._id;
  const [parents,attempts,events,payments,admins]=await Promise.all([
    User.find({role:"parent",$or:[{parentOf:userId},...(s.childOf?[{_id:s.childOf}]:[])]}).select("name email").lean(),
    TestAttempt.find({userId,status:{$in:done}}).select("testId exam practice.mode status submittedAt finalizedAt correctCount wrongCount unattemptedCount score totalMarks timeUsed responses").sort({finalizedAt:-1,submittedAt:-1}).lean(),
    CheatingLog.find({userId}).select("eventType timestamp examType testAttemptId").sort({timestamp:-1}).lean(),
    Payment.find({userId}).select("amount status type testId createdAt").sort({createdAt:-1}).lean(),
    User.find({_id:{$in:(s.adminActions||[]).map(a=>a.actor)}}).select("name").lean()
  ]);
  const [tests,questions]=await Promise.all([
    Test.find({_id:{$in:[...(s.purchasedTests||[]),...attempts.map(a=>a.testId),...payments.map(p=>p.testId)].filter(Boolean)}}).select("name durationMs sections.subjects").lean(),
    Question.find({_id:{$in:attempts.flatMap(a=>(a.responses||[]).map(r=>r.questionId))}}).select("subject chapter").lean()
  ]);
  const titles=new Map(tests.map(t=>[String(t._id),t.name]));
  const meta=new Map(questions.map(q=>[String(q._id),q]));
  const subjects=new Map(),chapters=new Map();
  function record(map,label,correct){
    const row=map.get(label)||{label,n:0,correct:0};
    row.n++; if(correct) row.correct++;
    map.set(label,row);
  }
  for(const a of attempts){
    a.title=titles.get(String(a.testId))||a.exam;
    const test=tests.find(t=>String(t._id)===String(a.testId));
    const mix=new Set(test?.sections?.flatMap(section=>section.subjects||[]).map(v=>v.trim().toLowerCase()));
    a.fullMock=!!(!a.practice && test?.durationMs>=10800000 && !/filtered|practice/i.test(test.name)
      && mix.has("physics") && mix.has("chemistry")
      && (/PCB/i.test(a.exam)?mix.has("biology"):mix.has("math")||mix.has("mathematics")));
    for(const r of a.responses||[]){
      const q=meta.get(String(r.questionId));
      if(!q || r.selectedOption==null || r.selectedOption==="") continue;
      record(subjects,q.subject,r.isCorrect);
      if(q.chapter) record(chapters,q.subject+" · "+q.chapter,r.isCorrect);
    }
    delete a.responses;
  }
  for(const p of payments) p.title=titles.get(String(p.testId));
  return {student:{_id:userId,name:s.name,email:s.email,createdAt:s.createdAt,target:s.student?.targetExam,grade:s.student?.class,
    premium:!!(s.isPremium||s.manualPremium),paid:!!s.isPremium,manualPremium:!!s.manualPremium,banned:!!s.banned,
    testsAttempted:s.testsAttempted||0,demo:demo.test(s.name)},
    parents,attempts,events,payments,purchases:(s.purchasedTests||[]).map(t=>titles.get(String(t))||String(t)),
    subjects:[...subjects.values()],chapters:[...chapters.values()],
    actions:(s.adminActions||[]).slice().reverse().map(a=>({...a,by:admins.find(u=>u._id.equals(a.actor))?.name||String(a.actor)}))};
}
router.get("/:id",wrap(async(req,res)=>res.json(await profile(req.student))));
router.get("/:id/forecast/:mode",wrap(async(req,res)=>{
  const mode=z.enum(["production","experimental"]).parse(req.params.mode);
  try{

    const path=mode==="experimental"?"experimental":"preview";
    const response=await mlFetch(path+"/"+req.student._id,"POST",10000);
    if(!response.ok) throw Error();
    res.json(await response.json());
  }catch{throw new HttpError(503,"Forecast service unavailable");}
}));

const reason=z.string().trim().min(3).max(300);
const change=z.union([
  z.object({action:z.enum(["block","unblock","grant","revoke"]),reason}).strict(),
  z.object({action:z.literal("edit"),reason,name:z.string().trim().min(1).max(90),
    target:z.enum(["JEE_MAIN","JEE Main","MHT_CET_PCM","MHT_CET_PCB"]),grade:z.enum(["9","10","11","12","dropper"])}).strict()
]);
router.patch("/:id",wrap(async(req,res)=>{
  const s=req.student,b=change.parse(req.body),{action,reason}=b;
  const filter={_id:s._id,role:"student"};
  let set={},before={},after={};
  if(action==="edit"){
    Object.assign(filter,{name:s.name,"student.targetExam":s.student?.targetExam??null,"student.class":s.student?.class??null});
    before={name:s.name,target:s.student?.targetExam,grade:s.student?.class};
    after={name:b.name,target:b.target,grade:b.grade};
    set={name:b.name,"student.targetExam":b.target,"student.class":b.grade};
  }else if(action==="block"||action==="unblock"){
    const banned=action==="block";
    filter.banned=banned?{$ne:true}:true;
    before={banned:!banned};after={banned};
    set=banned?{banned,refreshTokens:[]}:after;
  }else{
    const manualPremium=action==="grant";
    filter.manualPremium=manualPremium?{$ne:true}:true;
    if(manualPremium) filter.isPremium={$ne:true};
    before={manualPremium:!manualPremium};after=set={manualPremium};
  }
  const result=await User.updateOne(filter,{$set:set,$push:{adminActions:{actor:req.user.id,at:new Date(),action,reason,before,after}}},{runValidators:true});
  if(!result.matchedCount) throw new HttpError(409,"Student details changed or action unavailable. Refresh and try again.");
  res.json({ok:true});
}));
