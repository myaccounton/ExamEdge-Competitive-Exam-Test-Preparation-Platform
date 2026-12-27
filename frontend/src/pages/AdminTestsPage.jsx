import React,{useEffect,useState} from "react";
import {useStudio,Pick,Preview,Cards,Audit,family,subject,pct,date,unique} from "./AdminQuestionsPage";
import {ExamGuide} from "./InstructionsPage";
const steps=["Details","Pattern","Questions","Scoring","Access","Preview"];
const defaults={name:"",exam:"JEE Main",minutes:180,pc:90,correct:4,wrong:1,access:"standard",limit:0,shuffle:false,shuffleOptions:false,hideResults:false,usePoints:false,opens:"",closes:"",instructions:"",ids:[]};
const local=d=>d?new Date(Date.parse(d)-new Date(d).getTimezoneOffset()*60000).toISOString().slice(0,16):"";
import {status,group,filters,active,summary} from "./testStatus";
const completed=t=>t.rows.filter(a=>a.status!=="in_progress");
function remaining(end,now){
 if(!end)return "—";
 const s=Math.max(0,Math.ceil((Date.parse(end)-now)/1000));
 return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,"0")).join(":");
}
export function LiveMonitoring({go}){
 const {data,msg,load}=useStudio("papers");
 const [now,tick]=useState(Date.now),[search,find]=useState("");
 useEffect(()=>{
   const clock=setInterval(()=>tick(Date.now()),1000);
   const timer=setInterval(load,15000);
   return ()=>{clearInterval(clock);clearInterval(timer)};
 },[]);
 const rows=(data?.tests||[]).flatMap(t=>active(t,now).map(a=>({...a,test:t.name,exam:t.exam})));
 const matches=rows.filter(a=>[a.student,a.test,a.exam].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
 return <div className="sm studio">
  <div className="ee-admin-line"><div><h1>Live Monitoring</h1><p>Mock test attempts · Updates every 15 seconds</p></div>
    <button onClick={()=>go("tests")}>← Test Management</button></div>
  {msg&&<p role="alert">Refresh failed · {msg}</p>}
  {data&&<Cards values={{"Live Attempts":rows.length,"Students":new Set(rows.map(a=>a.uid)).size,"Recorded events":rows.reduce((n,a)=>n+a.events,0)}}/>}
  <section className="ee-admin-box">
    <div className="ee-admin-line"><input aria-label="Search live attempts" placeholder="Student, test or exam" value={search} onChange={e=>find(e.target.value)}/><button className="ee-admin-create" onClick={load}>Refresh</button></div>
    {!data?<p>Waiting for attempt data…</p>:!matches.length?<p className="sm-empty">{rows.length?"No matching attempts":"No ongoing attempts"}</p>:
    <div className="sm-scroll"><table><thead><tr>{["Student","Test","Time left","Saved answers","Events","Last sync"].map(k=><th key={k}>{k}</th>)}</tr></thead>
    <tbody>{matches.map(a=><tr key={a._id}><td>{a.student}</td><td>{a.test}<br/><small>{a.exam}</small></td>
      <td><strong>{remaining(a.endsAt,now)}</strong></td><td>{a.saved}</td><td>{a.events}</td>
      <td>{date(a.lastSavedAt)}<br/><small>{now-Date.parse(a.lastSavedAt)<60000?"Recently synced":"Connection unknown"}</small></td></tr>)}</tbody></table></div>}
  </section>
 </div>;
}
const average=a=>a.length?(a.reduce((s,v)=>s+v,0)/a.length).toFixed(1):"—";
function Report({t,bank}){
 const rows=completed(t).sort((a,b)=>b.score-a.score),scores=rows.map(a=>a.score);
 const subjects={};
 for(const q of t.stats){const k=subject(bank.get(q.id)?.subject||"Unknown");const v=subjects[k]??={n:0,h:0};v.n+=q.n;v.h+=q.hits}
 return <><h2>{t.name}</h2><Cards values={{Participants:new Set(t.rows.map(a=>a.uid)).size,Completed:rows.length,Live:active(t).length,High:scores[0]??"—",Low:scores.at(-1)??"—",Mean:average(scores),"Mean minutes":average(rows.map(a=>(Date.parse(a.finalizedAt)-Date.parse(a.startedAt))/60000).filter(Number.isFinite)),Events:t.rows.reduce((n,a)=>n+a.events,0)}}/>

 <div className="st-split"><section className="ee-admin-box"><h2>Score distribution</h2>{["Below 25%","25–49%","50–74%","75% and above"].map((k,i)=>{const n=rows.filter(a=>Math.max(0,Math.min(3,Math.floor(4*a.score/a.totalMarks)))===i).length;return <p key={k}>{k} <progress value={n} max={rows.length||1}/> {n}</p>})}</section>
 <section className="ee-admin-box"><h2>Subject accuracy</h2>{Object.entries(subjects).map(([k,v])=><p key={k}>{k} · {pct(v.h,v.n)} correct</p>)}</section></div>
 <section className="ee-admin-box"><div className="ee-admin-line"><h2>Leaderboard</h2><button disabled={!rows.length} onClick={async()=>{const papa=(await import("papaparse")).default;const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([papa.unparse(rows.map(r=>({student:r.student,score:r.score,total:r.totalMarks,date:date(r.finalizedAt),events:r.events})),{escapeFormulae:true})]));a.download="results.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}}>Download CSV</button></div>
 {rows.map((a,i)=><article key={a._id}>{i+1}. {a.student} · {a.score}/{a.totalMarks} · {date(a.finalizedAt)} · {a.events} events</article>)}
 <details><summary>Question accuracy</summary>{t.stats.map(q=><p key={q.id}>{pct(q.hits,q.n)} · {bank.get(q.id)?.text||q.id}</p>)}</details><Audit item={t}/></section></>
}
export function AdminTestsPage({go}){
 const api=useStudio("papers"),lib=useStudio("bank"),{data,msg,busy,notice,call,load,run}=api;
 const [filter,show]=useState("All"),[search,find]=useState(""),[report,view]=useState(""),[step,next]=useState(-1),[b,set]=useState(defaults),[mode,choose]=useState("Manual"),[rules,configure]=useState({}),[term,query]=useState(""),[index,jump]=useState(0),[agree,check]=useState(false);
 useEffect(()=>{if(step<0){const timer=setInterval(load,15000);return()=>clearInterval(timer)}},[step]);
 const tests=data?.tests||[],bank=new Map((lib.data?.items||[]).map(q=>[q._id,q])),t=tests.find(x=>x._id===report);
 const cet=family(b.exam)==="MHT",third=/PCB/.test(b.exam)?"Biology":"Mathematics",subjects=["Physics","Chemistry",third];
 const selected=b.ids.map(k=>bank.get(k)).filter(Boolean);
 const pool=[...bank.values()].filter(q=>q.state==="published"&&family(q.exam)===family(b.exam)&&subjects.includes(subject(q.subject))&&(!cet||q.type==="MCQ"));
 const change=(k,v)=>set({...b,[k]:v});
 function start(p,copy=false){
  set(p?{...defaults,...p,edit:copy?undefined:p._id,revision:p.updatedAt,name:p.name+(copy?" copy":""),minutes:p.durationMs/60000,pc:p.sections[0]?.durationMs/60000||90,correct:p.marking.correct,wrong:Math.abs(p.marking.wrong),opens:local(p.opens),closes:local(p.closes),exam:family(p.exam)==="JEE"?"JEE Main":/PCB/.test(p.exam)?"MHT-CET (PCB)":"MHT-CET (PCM)"}:defaults);
  choose(p?.ids.length?"Manual":"Automatic");configure({});next(0);jump(0);check(false);notice("");query("");
 }
 function generate(){
  const ids=mode==="Hybrid"?[...b.ids]:[];
  const seen=new Set(ids.map(k=>bank.get(k)?.text.trim().toLowerCase()));
  const gaps=[];
  for(const s of subjects){
   const r=rules[s]||{},n=Number(r.count??(cet?50:25));
   if(!Number.isInteger(n)||n<0||n>300)return notice("Use whole counts from 0 to 300");
   const list=pool.filter(q=>subject(q.subject)===s&&(!r.chapter||q.chapter===r.chapter)&&(!r.level||q.difficulty===Number(r.level)));
   let need=n-ids.filter(k=>subject(bank.get(k)?.subject)===s).length;
   while(need>0&&list.length){const [q]=list.splice(Math.floor(Math.random()*list.length),1),key=q.text.trim().toLowerCase();if(seen.has(key))continue;ids.push(q._id);seen.add(key);need--}
   if(need>0)gaps.push(s+" needs "+need+" more");
  }
  if(gaps.length)return notice(gaps.join(" · "));
  notice("");change("ids",ids);jump(0)
 }
 const field=(k,label,type="text")=><label>{label}<input type={type} value={b[k]??""} onChange={e=>change(k,type==="number"?Number(e.target.value):e.target.value)}/></label>;
 function save(state){run(async()=>{
  const values={...b,state,opens:b.opens?new Date(b.opens).toISOString():null,closes:b.closes?new Date(b.closes).toISOString():null};
  await call("papers",Object.fromEntries([...Object.keys(defaults),"state","edit","revision"].map(k=>[k,values[k]])));
  next(-1);show("All");find("");notice("Test saved");await load()
 })}
 const now=Date.now();
 const matching=tests.filter(p=>(filter==="All"||group(p,now)===filter)&&p.name.toLowerCase().includes(search.toLowerCase()));
 return <div className="sm studio">
 <div className="ee-admin-line"><h1>Test Management</h1>{step>=0||t?<button onClick={()=>{view("");next(-1);notice("")}}>← All tests</button>:<button className="ee-admin-create" onClick={()=>start()}>＋ Create test</button>}</div>
 {(msg||lib.msg)&&<p role="status">{msg||lib.msg}</p>}
 {!data||!lib.data?<button onClick={()=>{load();lib.load()}}>Loading · retry</button>:t?<Report t={t} bank={bank}/>:step<0?<><Cards values={summary(tests,now)} onLive={()=>go("live")}/>
 <div className="sm-controls sm-tabs"><input placeholder="Find test" value={search} onChange={e=>find(e.target.value)}/>{Object.entries(filters).map(([k,label])=><button key={k} aria-pressed={filter===k} onClick={()=>show(k)}>{label}</button>)}</div>
 {filter==="archived"&&<p>Includes manually archived tests and tests whose availability window has ended.</p>}
 {!matching.length&&"No matching tests"}
 <div className="st-grid">{matching.map(p=><section key={p._id} className="ee-admin-box"><div className="ee-admin-line"><small>{p.exam}</small><span className={status(p,now)==="expired"?"sm-bad":"sm-ok"}>{status(p,now)==="expired"?"Expired":p.state==="draft"?"Draft":filters[status(p,now)]}</span></div>
 <h2>{p.name}</h2><p>{p.totalQuestions} questions · {p.durationMs/60000} min · {p.access||"standard"}</p>
 <p>{p.rows.length} attempts · {active(p).length} live · Mean {average(completed(p).map(a=>a.score))}</p>
 {status(p,now)==="expired"?<small>Expired {date(p.closes)}</small>:p.opens&&<small>Opens {date(p.opens)}</small>}
 <div className="sm-controls"><button onClick={()=>view(p._id)}>Analytics</button><button onClick={()=>start(p,true)}>Duplicate</button>
 {!p.rows.length&&<button onClick={()=>start(p)}>Edit</button>}
 {["published","draft","archived"].filter(k=>k!==p.state&&!(status(p,now)==="expired"&&k==="archived")).map(k=><button key={k} disabled={busy||!!active(p).length} onClick={()=>{if(confirm("Set "+p.name+" to "+k+"?"))run(async()=>{await call("papers",{testId:p._id,state:k},"PATCH");await load()})}}>{k==="published"?"Publish":k==="draft"?group(p,now)==="archived"?"Restore draft":"Unpublish":"Archive"}</button>)}</div></section>)}</div></>
 :<><div className="sm-controls sm-tabs">{steps.map((k,i)=><button key={k} aria-pressed={step===i} onClick={()=>next(i)}>{i+1} · {k}</button>)}</div>
 <section className="ee-admin-box"><h2>{steps[step]} · {b.ids.length} selected</h2>
 {step===0&&<div className="sm-controls">{field("name","Test name")}<Pick label="Exam" values={["JEE Main","MHT-CET (PCM)","MHT-CET (PCB)"]} value={b.exam} set={exam=>{const j=family(exam)==="JEE";set({...b,exam,ids:[],correct:j?4:1,wrong:j?1:0,pc:90});configure({})}}/></div>}
 {step===1&&<div className="sm-controls">{field("minutes","Total minutes","number")}{cet?<>{field("pc","Physics + Chemistry minutes","number")}<p>{third} · {b.minutes-b.pc} minutes</p></>:<p>All subjects available throughout · MCQ and numerical</p>}</div>}
 {step===2&&<><Pick label="Selection" values={["Manual","Automatic","Hybrid"]} value={mode} set={choose}/>
 {mode!=="Manual"&&<>{subjects.map(s=>{const r=rules[s]||{},put=(k,v)=>configure({...rules,[s]:{...r,[k]:v}});return <div key={s} className="sm-controls"><label>{s} total<input type="number" value={r.count??(cet?50:25)} onChange={e=>put("count",e.target.value)}/></label><Pick label="Chapter" all values={unique(pool.filter(q=>subject(q.subject)===s).map(q=>q.chapter))} value={r.chapter} set={v=>put("chapter",v)}/><Pick label="Difficulty" all values={[1,2,3,4,5]} value={r.level} set={v=>put("level",v)}/></div>})}<button className="ee-admin-create" onClick={generate}>Generate selection</button></>}
 <div className="sm-controls"><button onClick={()=>change("ids",[])}>Clear selection</button>{subjects.map(s=><span key={s}>{s} · {selected.filter(q=>subject(q.subject)===s).length}</span>)}</div>
 {mode!=="Automatic"&&<><input placeholder="Search question or chapter" value={term} onChange={e=>query(e.target.value)}/><div style={{maxHeight:400,overflow:"auto"}}>{pool.filter(q=>(q.text+q.chapter+q.subject).toLowerCase().includes(term.toLowerCase())).map(q=><article key={q._id}><label><input type="checkbox" checked={b.ids.includes(q._id)} onChange={e=>change("ids",e.target.checked?[...b.ids,q._id]:b.ids.filter(k=>k!==q._id))}/> {q.subject} · {q.chapter} · {q.text}</label></article>)}</div></>}</>}
 {step===3&&<div className="sm-controls">{field("correct","Correct","number")}{field("wrong","Wrong penalty","number")}<label><input type="checkbox" checked={b.usePoints} onChange={e=>change("usePoints",e.target.checked)}/> Use question marks when available</label></div>}
 {step===4&&<><label>Instructions<textarea value={b.instructions} onChange={e=>change("instructions",e.target.value)}/></label><div className="sm-controls"><Pick label="Access" values={["standard","free","premium"]} value={b.access} set={v=>change("access",v)}/>{field("limit","Max attempts · 0 unlimited","number")}{field("opens","Open locally","datetime-local")}{field("closes","Close locally","datetime-local")}
 {[["shuffle","Shuffle questions"],["shuffleOptions","Shuffle options"],["hideResults","Hide result details"]].map(([k,l])=><label key={k}><input type="checkbox" checked={!!b[k]} onChange={e=>change(k,e.target.checked)}/> {l}</label>)}</div></>}
 {step===5&&<><p>{b.name} · {b.exam} · {b.minutes} minutes · {b.access}</p><details><summary>Preview instructions</summary><ExamGuide agreed={agree} onAgree={check} onStart={()=>notice("Preview only. No attempt started.")} onBack={()=>next(4)} data={{test:{...b,durationMs:b.minutes*60000,totalQuestions:b.ids.length,marking:{mode:"UNIFORM_NEGATIVE",correct:b.correct,wrong:b.wrong},sections:(cet?["Physics + Chemistry",third]:["JEE Main"]).map((name,i)=>({name,sectionId:String(i),durationMs:(cet?i?b.minutes-b.pc:b.pc:b.minutes)*60000,subjects:cet?i?[third]:subjects.slice(0,2):subjects}))}}}/></details>
 {selected[index]&&<Preview key={index} q={{...selected[index],usePoints:b.usePoints,points:selected[index].points??b.correct,penalty:selected[index].penalty??b.wrong}} i={index+1} n={selected.length}/>}
 <div className="sm-controls"><button disabled={!index} onClick={()=>jump(index-1)}>Previous question</button><button disabled={index>=selected.length-1} onClick={()=>jump(index+1)}>Next question</button></div></>}
 </section><div className="sm-controls"><button disabled={!step} onClick={()=>next(step-1)}>Back</button><button disabled={busy} onClick={()=>save("draft")}>Save draft</button>{step<5?<button className="ee-admin-create" onClick={()=>next(step+1)}>Continue →</button>:<button className="ee-admin-create" disabled={busy} onClick={()=>save("published")}>Publish test</button>}</div></>}
 </div>
}

