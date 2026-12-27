import mongoose from "mongoose";
import {CheatingLog} from "../models/CheatingLog.js";
import {Router} from "express";
import {z} from "zod";
import {User} from "../models/User.js";
import {Question} from "../models/Question.js";
import {Test} from "../models/Test.js";
import {TestAttempt} from "../models/TestAttempt.js";
import {authMiddleware} from "../middleware/authMiddleware.js";
import {roleMiddleware} from "../middleware/roleMiddleware.js";
import {badRequest,notFound,HttpError} from "../middleware/errorHandler.js";

export const studio=Router();
studio.use(authMiddleware(),roleMiddleware(["admin"]),(req,res,next)=>{res.set("Cache-Control","no-store");next()});
export const wrap=fn=>async(req,res,next)=>{try{res.json(await fn(req))}catch(e){next(e)}};
export const id=z.string().regex(/^[a-f\d]{24}$/i);
export const label=z.string().trim().min(1).max(140);
export const done=["submitted","expired","timeout"];
export const idsOf=t=>t.blueprint?.topicFilters?.__preselectedQuestionIds||[];
export const audit=(req,action)=>({actor:req.user.id,at:new Date(),action});
export const conflict=message=>{throw new HttpError(409,message)};
export const family=v=>/^JEE/i.test(v)?"JEE":/^MHT/i.test(v)?"MHT":v;
export const subject=v=>/^math/i.test(v)?"Mathematics":v;
const fields="exam subject chapter topic type difficulty text statement latex options +correctOptionKey +numericalAnswer +solution.steps +solution.finalAnswerText diagram points penalty state isActive createdAt updatedAt +changes";
const key=q=>[family(q.exam),subject(q.subject),q.text.trim().replace(/\s+/g," ")].join("|").toLowerCase();
const schema=z.object({
  exam:label,subject:label,chapter:label,topic:label,type:z.enum(["MCQ","NUMERICAL"]),
  difficulty:z.number().int().min(1).max(5),text:z.string().trim().min(1).max(12000),
  options:z.array(z.object({key:z.string().regex(/^[A-Z]$/),text:z.string().trim().min(1).max(3000)})).min(2).max(10).optional(),
  correctOptionKey:z.string().optional(),numericalAnswer:z.number().finite().optional(),
  explanation:z.string().max(12000).default(""),diagram:z.string().max(500000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/).optional(),
  points:z.number().positive().max(100).optional(),penalty:z.number().min(0).max(100).optional(),
  latex:z.boolean().default(false),state:z.enum(["draft","published"])
}).superRefine((q,ctx)=>{
  const issue=message=>ctx.addIssue({code:"custom",message});
  if(q.type==="MCQ"){
    if(!q.options?.some(o=>o.key===q.correctOptionKey)) issue("Select a correct option");
    if(new Set(q.options?.map(o=>o.key)).size!==q.options?.length||new Set(q.options?.map(o=>o.text)).size!==q.options?.length) issue("Options must be distinct");
  }else if(q.numericalAnswer==null) issue("Enter a numerical answer");
});
export async function bank(){
  const [items,tests,attempts]=await Promise.all([
    Question.find().select(fields).sort({createdAt:-1}).lean(),
    Test.find().select("name blueprint.topicFilters isActive").lean(),
    TestAttempt.find().select("questionIds testId responses status").lean()
  ]);
  const index=new Map(items.map(q=>{
    q.state=q.state||(q.isActive?"published":"archived");
    q.stats={tests:new Set(),seen:0,n:0,hits:0,ms:0,choices:Object.create(null),live:false};
    return [String(q._id),q.stats];
  }));
  const titles=new Map(tests.map(t=>[String(t._id),t.name]));
  for(const t of tests)for(const k of idsOf(t))index.get(String(k))?.tests.add(String(t._id));
  for(const a of attempts){
    const answers=new Map((a.responses||[]).map(r=>[String(r.questionId),r]));
    for(const k of a.questionIds||[]){
      const s=index.get(String(k));if(!s)continue;
      s.tests.add(String(a.testId));
      if(a.status==="in_progress")s.live=true;
      if(!done.includes(a.status))continue;
      const r=answers.get(String(k));if(!r)continue;
      s.seen++;
      if(r.selectedOption==null||r.selectedOption==="")continue;
      s.n++;s.ms+=r.timeTaken||0;if(r.isCorrect)s.hits++;
      const answer=String(r.selectedOption);
      s.choices[answer]=(s.choices[answer]||0)+1;
    }
  }
  for(const s of index.values())s.tests=[...s.tests].map(k=>titles.get(k)||"Legacy attempt");
  return {items};
}
studio.get("/bank",wrap(bank));

export async function references(ids){
  const [tests,attempts]=await Promise.all([
    Test.find({"blueprint.topicFilters.__preselectedQuestionIds":{$in:[...ids,...ids.map(k=>new mongoose.Types.ObjectId(k))]}}).select("isActive blueprint.topicFilters").lean(),
    TestAttempt.find({questionIds:{$in:ids}}).select("questionIds status").lean()
  ]);
  const used=new Set(),locked=new Set();
  for(const t of tests)for(const k of idsOf(t)){used.add(String(k));if(t.isActive)locked.add(String(k))}
  for(const a of attempts)for(const k of a.questionIds){used.add(String(k));if(a.status==="in_progress")locked.add(String(k))}
  return {used,locked};
}
studio.post("/bank",wrap(async req=>{
  const body=z.object({rows:z.array(z.unknown()).min(1).max(500),preview:z.boolean().default(false),edit:id.optional(),revision:z.string().optional()}).parse(req.body);
  if(body.edit&&body.rows.length!==1)throw badRequest("Edit one question at a time");
  const old=body.edit?await Question.findById(body.edit).select(fields).lean():null;
  if(body.edit&&!old)throw notFound("Question not found");
  if(old&&String(old.updatedAt?.toISOString()||"")!==body.revision)conflict("Refresh this question before editing");
  const copy=old&&(await references([body.edit])).used.has(body.edit);
  const existing=await Question.find().select("text subject exam").lean();
  const keys=new Set(existing.filter(q=>String(q._id)!==body.edit).map(key));
  const errors=[],docs=[];
  for(const [i,row] of body.rows.entries()){
    const parsed=schema.safeParse(row);
    if(!parsed.success){errors.push({row:i+1,message:parsed.error.issues.map(x=>x.path.join(".")+" "+x.message).join(", ")});continue}
    const {explanation,...q}=parsed.data;
    if(keys.has(key(q))&&(!old||key(old)!==key(q))){errors.push({row:i+1,message:"Duplicate question in this exam and subject"});continue}
    keys.add(key(q));
    const doc=new Question({...q,revisionOf:copy?old._id:undefined,isActive:q.state==="published",solution:{finalAnswerText:explanation,steps:old?.solution?.steps||[]},
      source:body.rows.length>1?"bulk-upload":"manual",changes:[audit(req,copy?"Revision of "+body.edit:q.state)]});
    await doc.validate();
    docs.push(doc);
  }
  if(body.preview)return {errors};
  if(errors.length)throw badRequest("Row "+errors[0].row+" · "+errors[0].message);
  if(old&&!copy){
    const {_id,changes,...data}=docs[0].toObject();
    const unset={};
    for(const k of ["diagram","points","penalty","correctOptionKey","numericalAnswer","options"])if(data[k]==null)unset[k]=1;
    for(const k of ["usageCount","lastUsedAt","tags","poolId","source","subtopic"])delete data[k];
    const r=await Question.updateOne({_id:old._id,updatedAt:old.updatedAt},{$set:data,$unset:unset,$push:{changes:changes[0]}});
    if(!r.matchedCount)conflict("Question changed. Refresh and try again.");
  }else await Question.insertMany(docs);
  return {saved:docs.length,copy:!!copy};
}));
studio.patch("/bank",wrap(async req=>{
  const {ids,patch}=z.object({ids:z.array(id).min(1).max(2000),patch:z.object({
    state:z.enum(["published","archived","draft"]).optional(),chapter:label.optional(),subject:label.optional(),difficulty:z.number().int().min(1).max(5).optional()
  }).strict()}).parse(req.body);
  if(!Object.keys(patch).length)throw badRequest("Choose a change");
  const {locked,used}=await references(ids);
  if(patch.state&&patch.state!=="published"&&ids.some(k=>locked.has(k)))conflict("Unpublish linked tests and finish live attempts before archiving");
  if((patch.subject||patch.chapter||patch.difficulty)&&ids.some(k=>used.has(k)))conflict("Edit referenced questions individually to create a new revision");
  if(patch.state)patch.isActive=patch.state==="published";
  const docs=await Question.find({_id:{$in:ids}}).select(fields);
  if(docs.length!==ids.length)conflict("Refresh selection");
  if(patch.subject){
    const keys=new Set((await Question.find({_id:{$nin:ids}}).select("exam subject text").lean()).map(key));
    for(const doc of docs){const k=key({...doc.toObject(),subject:patch.subject});if(keys.has(k))conflict("Duplicate question in destination subject");keys.add(k)}
  }
  const changes=[];
  for(const doc of docs){
    doc.set(patch);
    const set={...patch};
    if(patch.subject||patch.chapter){await doc.validate();set.contentHash=doc.contentHash}
    changes.push({updateOne:{filter:{_id:doc._id,updatedAt:doc.updatedAt},update:{$set:set,$push:{changes:audit(req,JSON.stringify(patch))}}}});
  }
  const out=await Question.bulkWrite(changes);
  if(out.matchedCount!==ids.length)conflict("Some questions changed. Refresh the list.");
  return {saved:out.matchedCount};
}));
const lifecycle=z.enum(["published","draft","archived"]);
const paper=z.object({
 edit:id.optional(),revision:z.string().optional(),name:label,exam:z.enum(["JEE Main","MHT-CET (PCM)","MHT-CET (PCB)"]),
 ids:z.array(id).min(1).max(300),minutes:z.number().int().min(1).max(600),pc:z.number().int().min(1).max(599),
 correct:z.number().positive().max(100),wrong:z.number().min(0).max(100),state:lifecycle,
 instructions:z.string().max(6000),access:z.enum(["standard","free","premium"]),limit:z.number().int().min(0).max(999),
 shuffle:z.boolean(),shuffleOptions:z.boolean(),hideResults:z.boolean(),usePoints:z.boolean(),
 opens:z.string().datetime().nullable(),closes:z.string().datetime().nullable()
});
function checkDates(b){
 if(b.opens&&b.closes&&new Date(b.opens)>=new Date(b.closes))throw badRequest("End must follow the opening time");
}
async function unlocked(k){
 if(await TestAttempt.exists({testId:k,status:"in_progress"}))conflict("Finish ongoing attempts before changing the paper");
}
async function checkPool(ids){
 const questions=await Question.find({_id:{$in:ids},isActive:true}).select("text exam subject type").lean();
 if(questions.length!==ids.length||new Set(questions.map(key)).size!==ids.length)throw badRequest("Remove duplicates or unavailable questions");
 return questions;
}
studio.post("/papers",wrap(async req=>{
 const b=paper.parse(req.body);
 checkDates(b);
 const questions=await checkPool(b.ids);
 const cet=family(b.exam)==="MHT",third=/PCB/.test(b.exam)?"Biology":"Mathematics";
 const counts={};
 for(const q of questions){
   const k=subject(q.subject);
   if(family(q.exam)!==family(b.exam)||!["Physics","Chemistry",third].includes(k)||(cet&&q.type!=="MCQ"))throw badRequest("Question does not match the exam pattern");
   counts[k]=(counts[k]||0)+1;
 }
 if(cet&&(!counts[third]||!(counts.Physics||counts.Chemistry)||b.pc>=b.minutes))throw badRequest("CET requires both timed sections and a valid time split");
 const section=(name,order,duration,subjects)=>({name,sectionId:"section-"+order,order,durationMs:duration*60000,subjects,
   questionCountBySubject:Object.fromEntries(subjects.map(k=>[k,counts[k]||0])),hardWindowEnforced:cet,allowedQuestionTypes:cet?["MCQ"]:["MCQ","NUMERICAL"]});
 const sections=cet?[section("Physics + Chemistry",0,b.pc,["Physics","Chemistry"]),section(third,1,b.minutes-b.pc,[third])]:[section("JEE Main",0,b.minutes,Object.keys(counts))];
 const {edit,revision,ids,correct,wrong,minutes,pc,...config}=b;
 const data={...config,isActive:b.state==="published",totalQuestions:ids.length,durationMs:minutes*60000,sections,
  marking:{mode:"UNIFORM_NEGATIVE",correct,wrong,unanswered:0},blueprint:{subjectQuestionCounts:counts,topicFilters:{__preselectedQuestionIds:ids}}};
 const change=audit(req,"Saved "+b.state+" · "+b.name);
 if(edit){
  await unlocked(edit);
  if(await TestAttempt.exists({testId:edit}))conflict("Duplicate this attempted paper to preserve past results");
  const r=await Test.updateOne({_id:edit,updatedAt:revision},{$set:data,$inc:{version:1},$push:{changes:change}},{runValidators:true});
  if(!r.matchedCount)conflict("Refresh before editing");
  return {id:edit};
 }
 const t=await Test.create({...data,createdBy:req.user.id,changes:[change]});
 return {id:t._id};
}));
studio.patch("/papers",wrap(async req=>{
 const {testId,state}=z.object({testId:id,state:lifecycle}).parse(req.body);
 await unlocked(testId);
 const t=await Test.findById(testId).lean();
 if(!t)throw notFound("Missing test");
 if(state==="published"&&idsOf(t).length)await checkPool(idsOf(t));
 const out=await Test.updateOne({_id:testId,updatedAt:t.updatedAt},{$set:{state,isActive:state==="published"},$push:{changes:audit(req,state)}});
 if(!out.matchedCount)conflict("Refresh before publishing");
 return {ok:true};
}));
export async function papers(){
 const [tests,attempts,events]=await Promise.all([
  Test.find().select("+changes").sort({createdAt:-1}).lean(),
  TestAttempt.find({status:{$in:[...done,"in_progress"]},"practice.mode":{$exists:false}}).select("testId userId startedAt endsAt finalizedAt submittedAt status score totalMarks sectionStats responses.isCorrect responses.questionId responses.selectedOption answers.questionId lastSavedAt").populate("userId","name").lean(),
  CheatingLog.aggregate([{$group:{_id:"$testAttemptId",n:{$sum:1}}}])
 ]);
 const logs=new Map(events.map(e=>[String(e._id),e.n]));
 return {tests:tests.map(t=>{
  const stats=new Map();
  const rows=attempts.filter(a=>String(a.testId)===String(t._id)).map(a=>{
   const {responses,answers,userId,...rest}=a;
   if(a.status!=="in_progress")for(const r of responses||[]){
    const k=String(r.questionId),v=stats.get(k)||{id:k,n:0,hits:0};
    if(r.selectedOption!=null&&r.selectedOption!==""){v.n++;if(r.isCorrect)v.hits++}
    stats.set(k,v);
   }
   return {...rest,finalizedAt:a.finalizedAt||a.submittedAt,student:userId?.name||"Former student",uid:userId?._id||a._id,saved:answers?.length||0,events:logs.get(String(a._id))||0};
  });
  return {...t,state:t.state||(t.isActive?"published":"archived"),ids:idsOf(t),rows,stats:[...stats.values()]};
 })};
}
studio.get("/papers",wrap(papers));
