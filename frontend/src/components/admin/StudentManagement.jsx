import React,{useEffect,useRef,useState} from "react";
import {useSearchParams} from "react-router-dom";
import {ArrowLeft,Download,MoreHorizontal,Search,Users,Crown,ShieldBan,Activity,UserPlus,GraduationCap} from "lucide-react";
import {apiFetch} from "../../services/api";
import {ScoreForecast} from "../dashboard/ScoreForecast";
import "./students.css";

const base="/api/admin/students";
const defaults={q:"",plan:"",status:"",exam:"",demo:"",from:"",to:"",recent:"",sort:"createdAt",size:"10",page:1};
const labels={edit:"Edit profile",block:"Block account",unblock:"Unblock account",grant:"Grant premium",revoke:"Revoke manual premium"};
const targets={JEE_MAIN:"JEE Main",MHT_CET_PCM:"MHT-CET PCM",MHT_CET_PCB:"MHT-CET PCB"};
const date=v=>v?new Date(v).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"}):"—";
const pct=x=>x==null?"—":Math.round(x*100)+"%";
const accuracy=a=>pct(a.correctCount+a.wrongCount?a.correctCount/(a.correctCount+a.wrongCount):null);
const plan=s=>s.paid?"Premium":s.manualPremium?"Manual premium":"Free";
const target=s=>targets[s.target]||s.target||"—";
const status=s=>s.banned?"Blocked":"Enabled";
const link=f=>base+"?"+new URLSearchParams(f);
const metrics=[
  ["Students","total",Users,{}],["Premium","premium",Crown,{plan:"premium"}],["Free","free",GraduationCap,{plan:"free"}],
  ["Blocked","blocked",ShieldBan,{status:"blocked"}],["Joined · 7d","joined",UserPlus,{recent:"joined"}],["Active · 7d","active",Activity,{recent:"active"}]
];
export function csv(name,rows){
  const cell=value=>{
    const s=String(value??"");
    return '"'+(/^\s*[=+@-]/.test(s)?"'":"")+s.replaceAll('"','""')+'"';
  };
  const url=URL.createObjectURL(new Blob(["\ufeff"+rows.map(row=>row.map(cell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.download=name+".csv";a.href=url;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Select({label,value,options,change}){
  return <select aria-label={label} value={value} onChange={e=>change(e.target.value)}>
    {Object.entries(options).map(([k,v])=><option key={k} value={k}>{v}</option>)}
  </select>;
}
function Table({headers,rows}){
  if(!rows.length)return <p className="sm-empty">No records to display.</p>;
  return <div className="sm-scroll"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div>;
}
function Identity({s}){
  return <span className="sm-person"><b>{s.name?.slice(0,1).toUpperCase()}</b><span><strong>{s.name}</strong>{s.demo&&" · Demo"}<small>{s.email}</small></span></span>;
}
export function Directory({data,f,update,open,manage,token}){
  const [exporting,setExporting]=useState(false),[error,setError]=useState("");
  const [q,setQ]=useState(f.q);
  useEffect(()=>{if(q===f.q)return;const timer=setTimeout(()=>update({q}),300);return ()=>clearTimeout(timer)},[q,f.q]);
  async function download(){
    setExporting(true);setError("");
    try{
      const rows=[];
      for(let page=1;;page++){
        const result=await apiFetch(link({...f,size:50,page}),{token});
        rows.push(...result.rows);
        if(rows.length>=result.total||!result.rows.length)break;
      }
      csv("students",[["ID","Name","Email","Target","Plan","Status","Joined IST","Completed","Accuracy","Last completed IST"],
        ...rows.map(s=>[s._id,s.name,s.email,target(s),plan(s),status(s),date(s.createdAt),s.attempts,pct(s.accuracy),date(s.lastAttempt)])]);
    }catch(e){setError(e.message)}finally{setExporting(false)}
  }
  const filter=(key,label,options)=><Select label={label} value={f[key]} options={options} change={value=>update({[key]:value})}/>;
  return <>
    <div className="ee-admin-line"><div><h1>Students</h1><p>Student accounts only · Active means a completed test in the last 7 days.</p></div>
      <button className="ee-admin-create" disabled={exporting||!data?.total} onClick={download}><Download/>{exporting?"Exporting…":"Export CSV"}</button></div>
    {error&&<p role="alert">{error}</p>}
    <div className="sm-stats">{metrics.map(([label,key,Icon,filter])=>
      <button className="ee-admin-box" key={key} aria-pressed={["plan","recent","status"].every(k=>f[k]===(filter[k]||""))}
        onClick={()=>{setQ("");update({...defaults,...filter})}}><Icon/><strong>{data?.totals[key]??"—"}</strong>{label}</button>)}</div>
    <section className="ee-admin-box">
      <div className="sm-controls">
        <label className="sm-search"><Search/><input aria-label="Search students" type="search" placeholder="Name or email" maxLength={100} value={q} onChange={e=>setQ(e.target.value)}/></label>
        {filter("plan","Plan",{"":"All plans",premium:"Premium",free:"Free"})}
        {filter("status","Account status",{"":"All statuses",blocked:"Blocked",enabled:"Enabled"})}
        {filter("exam","Exam",{"":"All exams",JEE:"JEE Main",MHT:"MHT-CET"})}
        {filter("demo","Demo accounts",{"":"Include demos",exclude:"Hide demos",only:"Demos only"})}
        {filter("recent","Activity",{"":"Any activity",active:"Active · 7d",joined:"Joined · 7d"})}
      </div>
      <div className="sm-controls">{["from","to"].map(k=><label key={k}>Joined {k} <input type="date" value={f[k]} onChange={e=>update({[k]:e.target.value})}/></label>)}
        {filter("sort","Sort by",{createdAt:"Newest first",oldest:"Oldest first",name:"Name A–Z",attempts:"Most attempts",accuracy:"Highest accuracy"})}
        <button onClick={()=>{setQ("");update(defaults)}}>Reset filters</button>
      </div>
      {data&&<>
        <Table headers={["Student","Target","Plan","Status","Completed","Accuracy","Joined · IST","Actions"]} rows={data.rows.map(s=>[
          <button onClick={()=>open(s._id)}><Identity s={s}/></button>,target(s),plan(s),<span className={s.banned?"sm-bad":"sm-ok"}>{status(s)}</span>,
          s.attempts,pct(s.accuracy),date(s.createdAt),<button aria-label={"Manage "+s.name} onClick={()=>manage(s)}><MoreHorizontal/></button>
        ])}/>
        <div className="sm-controls sm-pages"><span>{data.total} matching · Page {f.page} of {Math.max(1,Math.ceil(data.total/f.size))}</span>
          {filter("size","Rows per page",{10:"10 rows",25:"25 rows",50:"50 rows"})}
          <button disabled={f.page<=1} onClick={()=>update({page:f.page-1})}>Previous</button>
          <button disabled={f.page*f.size>=data.total} onClick={()=>update({page:f.page+1})}>Next</button>
        </div></>}
    </section>
  </>;
}

function Manage({s,close,token,saved,open}){
  const ref=useRef(null);
  const [action,setAction]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{ref.current.showModal()},[]);
  async function submit(e){
    e.preventDefault();setBusy(true);setError("");
    try{
      await apiFetch(base+"/"+s._id,{method:"PATCH",token,body:{action,...Object.fromEntries(new FormData(e.currentTarget))}});
      saved(labels[action]+" · Saved");
    }catch(e){setError(e.message);setBusy(false)}
  }
  return <dialog className="ee-admin-dialog" ref={ref} onCancel={e=>busy?e.preventDefault():close()} aria-label="Manage student">
    <div className="ee-admin-line"><h2>{labels[action]||"Manage student"}</h2><button aria-label="Close" disabled={busy} onClick={close}>✕</button></div>
    <Identity s={s}/>
    {!action?<div className="sm-menu">
      <button onClick={()=>{close();open(s._id)}}>View profile</button>
      {["edit",s.banned?"unblock":"block",s.manualPremium?"revoke":!s.paid?"grant":null].filter(Boolean).map(k=>
        <button key={k} onClick={()=>setAction(k)}>{labels[k]}</button>)}
      {s.paid&&<p>Existing premium access is protected.</p>}
    </div>:<form className="sm-menu" onSubmit={submit}>
      {action==="edit"&&<>
        <label>Name<input required name="name" maxLength={90} defaultValue={s.name}/></label>
        <label>Target exam<select required name="target" defaultValue={s.target==="JEE Main"?"JEE_MAIN":s.target||""}>
          <option value="">Select exam</option>{Object.entries(targets).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label>Class<select required name="grade" defaultValue={s.grade||""}><option value="">Select class</option>{["9","10","11","12","dropper"].map(v=><option key={v}>{v}</option>)}</select></label>
      </>}
      <p>{{block:"This will stop access and invalidate refresh sessions, including during a test.",unblock:"The student will be able to sign in again.",grant:"This enables premium access without a payment.",revoke:"Only the manual grant will be removed. Purchases are preserved."}[action]}</p>
      <label>Reason for change<textarea name="reason" required minLength={3} maxLength={300}/></label>
      {error&&<p role="alert">{error}</p>}
      <button className="ee-admin-create" disabled={busy}>{busy?"Saving…":"Confirm · "+labels[action]}</button>
      <button type="button" disabled={busy} onClick={close}>Cancel</button>
    </form>}
  </dialog>;
}

function Performance({attempts,subjects,chapters}){
  return <>
    <div className="sm-grid">{["JEE","MHT"].map(exam=>{
      const mocks=attempts.filter(a=>a.fullMock&&a.exam?.toUpperCase().startsWith(exam));
      const best=mocks.filter(a=>a.totalMarks>0).sort((a,b)=>b.score/b.totalMarks-a.score/a.totalMarks)[0];
      const valid=mocks.filter(a=>a.correctCount+a.wrongCount);
      const avg=valid.length?valid.reduce((sum,a)=>sum+a.correctCount/(a.correctCount+a.wrongCount),0)/valid.length:null;
      const trend=mocks.filter(a=>a.totalMarks>0).slice(0,12).reverse();
      return <section key={exam} className="ee-admin-box"><h2>{exam==="JEE"?"JEE Main":"MHT-CET"} · {mocks.length} mocks</h2>
        <p>Full papers only · Mean accuracy {pct(avg)} · Best by percentage {best?best.score+" / "+best.totalMarks:"—"}</p>
        {trend.length>0&&<><div className="sm-chart">{trend.map(a=><div key={a._id} title={date(a.finalizedAt||a.submittedAt)+" · "+a.score+"/"+a.totalMarks}>
          <small>{pct(a.score/a.totalMarks)}</small><i style={{height:Math.max(2,Math.min(100,a.score/a.totalMarks*100))}}/></div>)}</div>
          <small>Latest {trend.length} scores · oldest to newest</small></>}
      </section>;
    })}</div>
    <section className="ee-admin-box"><h2>Subject accuracy · includes practice</h2>
      {subjects.length===0&&<p>No evaluated responses available.</p>}
      {subjects.map(row=><div key={row.label} className="sm-meter"><span>{row.label}</span><progress value={row.correct} max={row.n}/>{pct(row.correct/row.n)} · {row.correct}/{row.n}</div>)}
      <h2>Chapters with at least three answers</h2>
      <Table headers={["Chapter","Correct","Accuracy","Assessment"]} rows={chapters.filter(c=>c.n>=3).sort((a,b)=>a.correct/a.n-b.correct/b.n).map(c=>
        [c.label,c.correct+"/"+c.n,pct(c.correct/c.n),c.correct/c.n<.5?"Needs review":c.correct/c.n>=.75?"Strong":"Developing"])}/>
    </section>
  </>;
}
const testHeaders=["Test","Exam","Finished · IST","Score","Accuracy"];
const testRow=a=>[a.practice?.mode?"Personalized practice":a.title,a.exam,date(a.finalizedAt||a.submittedAt),a.score+" / "+a.totalMarks,accuracy(a)];
export function Profile({data,manage,token}){
  const [tab,setTab]=useState("Overview");
  const {student:s,parents,attempts,purchases,payments,events,actions}=data;
  const logs=[...events,...attempts.filter(a=>["expired","timeout"].includes(a.status)&&!events.some(e=>e.testAttemptId===a._id&&e.eventType==="auto_submit_timer")).map(a=>({
    eventType:"Timed out · "+a.status,timestamp:a.finalizedAt||a.submittedAt,examType:a.exam,testAttemptId:a._id
  }))].sort((a,b)=>new Date(b.timestamp)-new Date(a.timestamp));
  const report=()=>csv("student-"+s._id,[
    ["Student ID","Name","Email","Target","Plan","Status","Registered IST"],[s._id,s.name,s.email,target(s),plan(s),status(s),date(s.createdAt)],
    [],[...testHeaders,"Correct","Wrong","Skipped","Status"],...attempts.map(a=>[...testRow(a),a.correctCount,a.wrongCount,a.unattemptedCount,a.status]),
    [],["Subject","Correct","Answered","Accuracy"],...data.subjects.map(c=>[c.label,c.correct,c.n,pct(c.correct/c.n)]),
    [],["Chapter","Correct","Answered","Accuracy"],...data.chapters.map(c=>[c.label,c.correct,c.n,pct(c.correct/c.n)])]);
  return <>
    <div className="ee-admin-box ee-admin-line"><Identity s={s}/><div className="sm-controls"><button onClick={report}><Download/>Report CSV</button>
      <button className="ee-admin-create" onClick={()=>manage(s)}>Manage student</button></div></div>
    <div className="sm-controls sm-tabs">{["Overview","Performance","Test history","Predictions","Integrity","Payments","Admin history"].map(t=>
      <button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
    {tab==="Overview"&&<section className="ee-admin-box"><h2>Account details</h2><dl className="sm-details">
      {[["Student ID",s._id],["Registered · IST",date(s.createdAt)],["Target",target(s)],["Class",s.grade||"—"],["Plan",plan(s)],["Status",status(s)],
        ["Completed tests",attempts.length],["Account attempt counter",s.testsAttempted],["Linked parents",parents.map(p=>p.name+" · "+p.email).join(", ")||"None"]].map(([k,v])=>
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p>Completed tests include practice and timed-out attempts. The account counter is tracked separately for access limits.</p></section>}
    {tab==="Performance"&&<Performance {...data}/>}
    {tab==="Test history"&&<section className="ee-admin-box"><h2>Completed tests · {attempts.length}</h2>
      <Table headers={[...testHeaders,"Result"]} rows={attempts.map(a=>[...testRow(a),<details><summary>View result</summary>
        <p>{a.status} · {a.correctCount} correct · {a.wrongCount} wrong · {a.unattemptedCount} skipped</p>
        <small>Attempt {a._id}</small></details>])}/></section>}
    {tab==="Predictions"&&<ScoreForecast token={token} studentId={s._id}/>}
    {tab==="Integrity"&&<section className="ee-admin-box"><h2>Exam activity · {logs.length}</h2>
      <p>Recorded events and timeouts are signals for review. An event alone does not establish misconduct.</p>
      <Table headers={["Event","Exam","Time · IST","Attempt"]} rows={logs.map(e=>[e.eventType.replaceAll("_"," "),e.examType,date(e.timestamp),e.testAttemptId])}/></section>}
    {tab==="Payments"&&<section className="ee-admin-box"><h2>{plan(s)} · {purchases.length} purchased tests</h2>
      <p>{purchases.join(" · ")||"No individual purchases"}</p>
      <Table headers={["Date · IST","Purchase","Amount","Status"]} rows={payments.map(p=>[date(p.createdAt),p.type==="full"?"Full access":p.title||p.testId,(p.amount/100).toLocaleString("en-IN",{style:"currency",currency:"INR"}),p.status])}/></section>}
    {tab==="Admin history"&&<section className="ee-admin-box"><h2>Account changes</h2>
      <Table headers={["Date · IST","Admin","Action","Changes","Reason"]} rows={actions.map(a=>[date(a.at),a.by,labels[a.action],Object.entries(a.after).map(([k,v])=>
        <div key={k}>{k} · {String(a.before[k]??"—")} → {String(v)}</div>),a.reason])}/></section>}
  </>;
}

export function StudentManagement({token}){
  const [params,setParams]=useSearchParams(),id=params.get("student");
  const [filters,setFilters]=useState(defaults),[student,manage]=useState(null),[rev,reload]=useState(0);
  const [result,setResult]=useState({}),[notice,setNotice]=useState("");
  const url=id?base+"/"+encodeURIComponent(id):link(filters);
  const key=url+"#"+rev;
  useEffect(()=>{
    const controller=new AbortController();
    apiFetch(url,{token,signal:controller.signal}).then(data=>{if(!controller.signal.aborted)setResult({key,data})})
      .catch(e=>{if(!controller.signal.aborted)setResult({key,error:e.message})});
    return ()=>controller.abort();
  },[key,token,url]);
  useEffect(()=>{window.scrollTo(0,0);setNotice("");manage(null)},[id]);
  const open=student=>setParams({tab:"students",student});
  const update=patch=>setFilters(f=>({...f,page:1,...patch}));
  const {data,error}=result.key===key?result:{};
  return <div className="sm">
    {id&&<button onClick={()=>setParams({tab:"students"})}><ArrowLeft/>All students</button>}
    {notice&&<p className="sm-ok" role="status">{notice}</p>}
    {id?data&&<Profile key={id} {...{token,data,manage}}/>:<Directory {...{token,data,manage,open,update}} f={filters}/>}
    {error?<p role="alert">{error} <button onClick={()=>reload(x=>x+1)}>Retry</button></p>:!data&&<p role="status">Loading student records…</p>}
    {student&&<Manage s={student} close={()=>manage(null)} {...{token,open}} saved={msg=>{manage(null);setNotice(msg);reload(x=>x+1)}}/>}
  </div>;
}
