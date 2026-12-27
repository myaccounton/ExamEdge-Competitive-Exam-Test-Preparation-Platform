import React,{useState,useEffect} from "react";
import {useSelector} from "react-redux";
import Papa from "papaparse";
import {apiFetch} from "../services/api";
import {QuestionCard} from "../components/exam/QuestionCard";
import "./studio.css";

export const family=v=>/^JEE/i.test(v)?"JEE":"MHT";
export const subject=v=>/^math/i.test(v)?"Mathematics":v;
export const pct=(x,n)=>n?Math.round(100*x/n)+"%":"—";
export const unique=a=>[...new Set(a)].sort();
export const date=d=>d?new Date(d).toLocaleString("en-IN"):"—";
export function useStudio(path){
 const token=useSelector(s=>s.auth.accessToken);
 const [data,set]=useState(),[msg,notice]=useState(""),[busy,wait]=useState(false);
 const call=(path,body,method=body?"POST":"GET")=>apiFetch("/api/admin/studio/"+path,{token,method,body});
 async function load(){try{set(await call(path));notice(old=>old.startsWith("Load failed")?"":old)}catch(e){notice("Load failed · "+e.message)}}
 useEffect(()=>{load()},[path,token]);
 async function run(fn){wait(true);notice("");try{await fn()}catch(e){notice(e.message)}finally{wait(false)}}
 return {data,msg,busy,notice,call,load,run};
}
export function Pick({label,value,values,set,all=false}){
 return <label>{label}<select value={value??""} onChange={e=>set(e.target.value)}>{all&&<option value="">All</option>}{values.map(v=><option key={v} value={v}>{v}</option>)}</select></label>
}
export function Cards({values,onLive}){return <div className="st-cards">{Object.entries(values).map(([k,v])=>k==="Live Attempts"&&onLive?<button key={k} className="ee-admin-box" style={{display:"block",width:"100%"}} onClick={onLive}>{k} ↗<strong>{v}</strong></button>:<div key={k} className="ee-admin-box">{k}<strong>{v}</strong></div>)}</div>}
export function Preview({q,i=1,n=1}){
 const [a,set]=useState({});
 return <div className="study-grid"><QuestionCard question={q} answer={a} onAnswer={set} questionNumber={i} totalQuestions={n} variant={family(q.exam)==="JEE"?"jee":"mhtcet"}/></div>
}
export function Audit({item}){return <details><summary>Change history</summary>{item.changes?.length?item.changes.slice().reverse().map((c,i)=><p key={i}>{date(c.at)} · {c.action} · Admin {c.actor}</p>):"No recorded changes"}</details>}
const blank={exam:"JEE Main",subject:"Physics",chapter:"",topic:"",difficulty:3,type:"MCQ",text:"",A:"",B:"",C:"",D:"",answer:"",explanation:"",points:4,penalty:1};
const flat=q=>({...Object.fromEntries(Object.keys(blank).map(k=>[k,q[k]??""])),...Object.fromEntries((q.options||[]).map(o=>[o.key,o.text])),answer:q.correctOptionKey??q.numericalAnswer??"",explanation:q.solution?.finalAnswerText||"",diagram:q.diagram,latex:q.latex});
const convert=(r,state="draft")=>{
 const q={...r,state,difficulty:Number(r.difficulty),diagram:r.diagram||undefined,latex:String(r.latex)==="true"};
 for(const k of ["points","penalty"])q[k]=r[k]==null||r[k]===""?undefined:Number(r[k]);
 if(r.type==="MCQ"){q.options=Array.from("ABCDEFGHIJ").filter(k=>String(r[k]??"").trim()).map(key=>({key,text:String(r[key])}));q.correctOptionKey=String(r.answer||"").trim().toUpperCase()}
 else q.numericalAnswer=String(r.answer??"").trim()?Number(r.answer):undefined;
 for(const k of [..."ABCDEFGHIJ","answer"])delete q[k];return q;
};
function download(rows,json=false){
 const a=document.createElement("a");a.download="questions."+(json?"json":"csv");
 a.href=URL.createObjectURL(new Blob([json?JSON.stringify(rows):Papa.unparse(rows,{escapeFormulae:true})]));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500);
}
function level(q){return q.difficulty<3?"Easy":q.difficulty===3?"Medium":"Hard"}
function analysis(q){
 const s=q.stats,wrong=Object.entries(s.choices).filter(([k])=>k!==String(q.correctOptionKey??q.numericalAnswer)).sort((a,b)=>b[1]-a[1])[0];
 return s.n<5?"Insufficient answers":s.hits/s.n<.2||wrong?.[1]/s.n>=.6?"Review":s.hits/s.n>=.75?"Easy":s.hits/s.n>=.45?"Medium":"Hard";
}
export function AdminQuestionsPage({initialMode}){
 const {data,msg,busy,notice,call,load,run}=useStudio("bank");
 const [tab,go]=useState(initialMode==="upload"?"Import":"Library"),[f,filter]=useState({}),[page,num]=useState(0),[ids,select]=useState([]),[item,edit]=useState(),[r,set]=useState(blank),[batch,preview]=useState(),[bulk,change]=useState("difficulty"),[value,input]=useState("");
 const qs=data?.items||[],chosen=qs.filter(q=>ids.includes(q._id));
 function open(q){edit(q);set(q?flat(q):blank);go("Editor");notice("")}
 const update=(k,v)=>set({...r,[k]:v});
 const field=(k,type="text")=><label key={k}>{k}<input type={type} value={r[k]??""} onChange={e=>update(k,e.target.value)}/></label>;
 const pick=(k,values)=><Pick label={k} values={unique([...values,r[k]])} value={r[k]} set={v=>update(k,v)}/>;
 function reset(){filter({});num(0);select([])}
 async function save(body,method){const out=await call("bank",body,method);notice(out.copy?"New revision saved. Linked papers retain the original.":out.saved+" saved");reset();preview(null);go("Library");await load()}
 function patch(patch){if(ids.length&&confirm("Apply to "+ids.length+" questions?"))run(()=>save({ids,patch},"PATCH"))}
 async function parse(file){
   preview(null);if(!file)return;
   let rows;
   if(/\.xlsx$/i.test(file.name)){const [keys,...lines]=await (await import("read-excel-file")).default(file);rows=lines.map(row=>Object.fromEntries(keys.map((k,i)=>[k,String(row[i]??"")])))}
   else if(/\.json$/i.test(file.name))rows=JSON.parse(await file.text());
   else {const out=Papa.parse(await file.text(),{header:true,skipEmptyLines:"greedy"});if(out.errors.length)throw Error(out.errors[0].message);rows=out.data}
   const list=rows.map(v=>convert(v.options?flat(v):v));
   const {errors}=await call("bank",{rows:list,preview:true});preview({list,errors})
 }
 const keys={exam:q=>family(q.exam),subject:q=>subject(q.subject),chapter:q=>q.chapter,topic:q=>q.topic,type:q=>q.type,difficulty:level,state:q=>q.state,usage:q=>q.stats.tests.length?"Used":"Unused",assessment:analysis};
 function apply(k,v){filter({...f,[k]:v});num(0)}
 const rows=qs.filter(q=>Object.entries(keys).every(([k,fn])=>!f[k]||fn(q)===f[k])&&(!f.search||(q.text+q._id).toLowerCase().includes(f.search.toLowerCase()))&&(!f.date||q.createdAt?.slice(0,10)===f.date));
 if(f.sort==="Oldest")rows.reverse();if(f.sort==="Difficulty")rows.sort((a,b)=>b.difficulty-a.difficulty);if(f.sort==="Most answered")rows.sort((a,b)=>b.stats.n-a.stats.n);
 const slice=rows.slice(page*15,page*15+15);
 return <div className="sm studio">
 <div className="ee-admin-line"><h1>Question Bank</h1><button className="ee-admin-create" onClick={()=>open()}>＋ Add question</button></div>
 <div className="sm-controls sm-tabs">{["Library","Import","Analytics","Archived"].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>{reset();go(t);notice("");if(t==="Archived")filter({state:"archived"})}}>{t}</button>)}</div>
 {msg&&<p role="status">{msg}</p>}{busy&&"Working…"}
 {!data?<button onClick={load}>{msg?"Retry":"Loading…"}</button>:tab==="Editor"?<div className="st-split"><section className="ee-admin-box">
 <h2>{item?"Edit question":"New question"}</h2>{!!item?.stats.tests.length&&<p>Saving creates a revision. Existing papers stay unchanged.</p>}
 <div className="sm-controls">{pick("exam",["JEE Main","MHT-CET"])}{pick("subject",["Physics","Chemistry","Mathematics","Biology"])}{field("chapter")}{field("topic")}{pick("type",["MCQ","NUMERICAL"])}{field("difficulty","number")}</div>
 <label>Question · **bold**, _italic_, $LaTeX$<textarea rows="5" value={r.text} onChange={e=>update("text",e.target.value)}/></label>
 <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files[0];if(!file)return;if(file.size>370000)return notice("Choose a diagram under 370 KB");const reader=new FileReader();reader.onload=()=>update("diagram",reader.result);reader.readAsDataURL(file)}}/>
 {r.diagram&&<button onClick={()=>update("diagram","")}>Remove diagram</button>}
 <div className="sm-controls">{r.type==="MCQ"&&Array.from("ABCDEFGHIJ").filter(k=>k in r).map(k=>field(k))}{field("answer")}{field("points","number")}{field("penalty","number")}</div>
 <label>Explanation<textarea value={r.explanation} onChange={e=>update("explanation",e.target.value)}/></label>
 <div className="sm-controls">{["draft","published"].map(state=><button key={state} disabled={busy} className="ee-admin-create" onClick={()=>run(()=>save({rows:[convert(r,state)],edit:item?._id,revision:item?.updatedAt||""}))}>{state==="draft"?"Save draft":"Publish"}</button>)}</div>
 {item&&<Audit item={item}/>}</section><section className="ee-admin-box"><h2>Student preview</h2><Preview key={item?._id} q={convert(r)}/></section></div>
 :tab==="Import"?<section className="ee-admin-box"><h2>Import questions</h2><p>CSV, XLSX or JSON · up to 500 rows per batch, under 1 MB. Imported questions start as drafts.</p>
 <div className="sm-controls"><button onClick={()=>download([blank])}>CSV template</button><button onClick={()=>download([blank],true)}>JSON template</button><input type="file" accept=".csv,.xlsx,.json" onChange={e=>{const file=e.target.files[0];run(()=>parse(file))}}/></div>
 {batch&&<><button disabled={busy||!!batch.errors.length} className="ee-admin-create" onClick={()=>run(()=>save({rows:batch.list}))}>Import {batch.list.length} drafts</button>{batch.list.map((q,i)=><p key={i}>{i+1} · {q.text} · {batch.errors.find(e=>e.row===i+1)?.message||"Ready"}</p>)}</>}</section>
 :<><Cards values={{Total:qs.length,...Object.fromEntries(["exam","subject","difficulty","type","usage"].flatMap(k=>unique(qs.map(keys[k])).map(v=>[v,qs.filter(q=>keys[k](q)===v).length])))}}/>
 <section className="ee-admin-box"><div className="sm-controls"><input placeholder="Question or ID" value={f.search||""} onChange={e=>apply("search",e.target.value)}/>{Object.entries(keys).map(([k,fn])=><Pick key={k} label={k} values={unique(qs.map(fn))} value={f[k]} all set={v=>apply(k,v)}/>)}<label>Added<input type="date" value={f.date||""} onChange={e=>apply("date",e.target.value)}/></label><Pick label="Sort" values={["Newest","Oldest","Difficulty","Most answered"]} value={f.sort} set={v=>apply("sort",v)}/><button onClick={reset}>Reset</button></div>
 <div className="sm-controls"><button onClick={()=>select(rows.map(q=>q._id))}>Select all {rows.length}</button><button onClick={()=>select([])}>Clear {ids.length}</button>
 {!!ids.length&&<>{["published","archived"].map(state=><button disabled={busy} key={state} onClick={()=>patch({state})}>{state==="published"?"Publish / restore":"Archive"}</button>)}<button onClick={()=>download(chosen.map(flat),true)}>Export JSON</button><button onClick={()=>download(chosen.map(flat))}>Export CSV</button><Pick label="Bulk edit" values={["difficulty","subject","chapter"]} value={bulk} set={change}/><input placeholder="New value" value={value} onChange={e=>input(e.target.value)}/><button disabled={busy} onClick={()=>patch({[bulk]:bulk==="difficulty"?Number(value):value})}>Apply</button></>}</div>
 {slice.map(q=>{const s=q.stats;return <article key={q._id}><div className="ee-admin-line"><label><input type="checkbox" checked={ids.includes(q._id)} onChange={e=>select(e.target.checked?[...ids,q._id]:ids.filter(k=>k!==q._id))}/> {q.exam} · {q.subject} / {q.chapter} · {level(q)} · {q.state}</label><button onClick={()=>open(q)}>Edit</button></div>
 <strong>{q.text}</strong><details open={tab==="Analytics"}><summary>{s.seen} appearances · {s.n} answers · {pct(s.hits,s.n)} accuracy · {analysis(q)}</summary>
 <p>{q._id} · {pct(s.seen-s.n,s.seen)} skipped · {s.n?(s.ms/s.n/1000).toFixed(1)+" s":"—"} average · {Object.entries(s.choices).map(([k,n])=>k+" × "+n).join(" · ")}</p>
 <p>Tests · {s.tests.join(", ")||"Unused"}</p></details></article>})}
 <div className="sm-controls"><button disabled={!page} onClick={()=>num(page-1)}>Previous</button>{rows.length} matches · Page {page+1}<button disabled={(page+1)*15>=rows.length} onClick={()=>num(page+1)}>Next</button></div></section></>}
 </div>
}

