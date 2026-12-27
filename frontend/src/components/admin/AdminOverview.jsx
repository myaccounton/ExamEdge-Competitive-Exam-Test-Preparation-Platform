import React from "react";
import {Users, Library, Files, ClipboardCheck, Plus, RefreshCw, ArrowUpRight, Clock3} from "lucide-react";
import {AreaChart, Area, ResponsiveContainer, XAxis, YAxis, CartesianGrid, Tooltip} from "recharts";
import {LoadingPanel} from "../ui/Identity";
import {actions} from "./Sidebar";

const stats=[
  ["students","Registered students",Users,"#2563eb"],
  ["questions","Active questions",Library,"#7c3aed"],
  ["tests","Available tests",Files,"#059669"],
  ["attempts","Completed attempts",ClipboardCheck,"#ea580c"]
];
const colors=["#574de7","#10b39b","#f59e0b","#3b82f6"];
const formatTime=(date,withDate=false)=>new Date(date).toLocaleString("en-IN",{
  timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",...(withDate?{month:"short",day:"numeric"}:{})
});
const dayLabel=value=>new Date(value+"T00:00:00Z").toLocaleDateString("en-GB",{timeZone:"UTC",day:"numeric",month:"short"});

function Distribution({exams,total}) {
  let offset=0;
  return <section className="ad-box">
    <h2>Exam distribution</h2>
    <div className="ad-ring">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="50" stroke="var(--line)"/>
        {Object.entries(exams).map(([name,n],i)=>{
          const width=total?100*n/total:0;
          const start=offset;
          offset+=width;
          return <circle key={name} cx="60" cy="60" r="50" pathLength="100" stroke={colors[i]}
            strokeDasharray={Math.max(0,width-(width===100?0:0.65))+" 100"} strokeDashoffset={-start}/>;
        })}
      </svg>
      <div><strong>{total}</strong><small>Attempts</small></div>
    </div>
    {Object.entries(exams).map(([name,n],i)=><div className="ad-key" key={name}>
      <i style={{background:colors[i]}}/>{name}<b>{n}</b><small>{total?Number((100*n/total).toFixed(2))+"%":"—"}</small>
    </div>)}
  </section>;
}

function Activity({data,total}) {
  const change=data.prior ? Math.round((total-data.prior)*100/data.prior):null;
  return <section className="ad-box">
    <div className="ad-line"><h2>Student activity</h2><small>Completed attempts</small></div>
    <div className="ad-trend"><strong>{total}</strong>
      {change!==null && <span>{change>0?"+":""}{change}%</span>}
      <small>{change===null?"Last "+data.days+" days":"vs. previous "+data.days+" days"}</small>
    </div>
    <div className="ad-chart">
      {total ? <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data.series} margin={{top:8,right:14,left:0,bottom:2}}>
          <defs><linearGradient id="ad-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#6759ef" stopOpacity=".32"/><stop offset="100%" stopColor="#6759ef" stopOpacity=".02"/>
          </linearGradient></defs>
          <CartesianGrid vertical={false} strokeDasharray="4 5" stroke="var(--line)"/>
          <XAxis dataKey="date" tickFormatter={dayLabel} minTickGap={24} interval="preserveStartEnd" tickLine={false} axisLine={false} tickMargin={10}/>
          <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={32}/>
          <Tooltip labelFormatter={dayLabel} contentStyle={{borderRadius:12,borderColor:"var(--line)",background:"var(--surface)"}}/>
          <Area type="monotone" dataKey="attempts" name="Attempts" stroke="#6659ee" strokeWidth={3} fill="url(#ad-fill)" animationDuration={400}/>
        </AreaChart>
      </ResponsiveContainer> : <p>No submissions in this period.</p>}
    </div>
  </section>;
}

function Bank({subjects,total}) {
  return <section className="ad-box ad-bank">
    <div className="ad-line"><h2>Question bank overview</h2><small>{total.toLocaleString()} active questions</small></div>
    <div className="ad-subjects">{subjects.map((s,i)=><div key={s.subject}>
      <div className="ad-line"><b>{s.subject}</b><strong>{s.count}</strong></div>
      <div className="ad-bar"><div style={{width:(100*s.count/total)+"%",background:colors[i%4]}}/></div>
      <small>{s.chapters} chapters · {s.easy} easy · {s.medium} medium · {s.hard} hard</small>
    </div>)}</div>
    {!total && <p>No active questions yet.</p>}
  </section>;
}

export function AdminOverview({data,busy,error,go,days,setDays,user,refresh}) {
  const total=data?.series.reduce((n,row)=>n+row.attempts,0) || 0;
  return <div className="ad-overview">
    <div className="ad-line ad-intro">
      <div><h1>Welcome back, {user.name?.split(" ")[0] || "Admin"}</h1>
        <p>Here’s what’s happening on ExamEdge.</p></div>
      <div className="ad-controls">
        <button className="ad-icon" disabled={busy} onClick={refresh} title="Refresh dashboard" aria-label="Refresh dashboard"><RefreshCw className={busy?"animate-spin":""}/></button>
        <button className="ad-create" onClick={()=>go("tests")}><Plus/>Create test</button>
      </div>
    </div>
    {error && <div role="alert" className="ad-box">{error} <button onClick={refresh}>Retry</button></div>}
    {busy && !data && <LoadingPanel/>}
    {data && <>
      <div className="ad-stats">{stats.map(([key,label,Icon,color])=>
        <section className="ad-box" key={key}><span style={{"--tone":color}}><Icon/></span>
          <div>{key==="students"?<button className="sm-jump" onClick={()=>go("students")}><small>{label} ↗</small><strong>{data.totals[key].toLocaleString()}</strong></button>:<><small>{label}</small><strong>{data.totals[key].toLocaleString()}</strong></>}</div>
        </section>)}</div>
      <div className="ad-line">
        <small className="ad-sync"><Clock3/>Updated {formatTime(data.updatedAt)} IST</small>
        <div role="group" aria-label="Chart time range" className="ad-period">
          {[7,30,90].map(n=><button key={n} aria-pressed={n===days} onClick={()=>setDays(n)}>{n} days</button>)}
        </div>
      </div>
      {busy && data.days!==days ? <LoadingPanel/> : <div className="ad-columns">
        <Activity {...{data,total}}/><Distribution exams={data.exams} total={total}/>
      </div>}
      <div className="ad-columns">
        <section className="ad-box">
          <div className="ad-line"><h2>Recent attempts</h2><small>Latest submissions · IST</small></div>
          <div className="ad-scroll"><table><thead><tr>
            {["Student","Exam","Score","Accuracy","Submitted"].map(title=><th key={title}>{title}</th>)}
          </tr></thead><tbody>{data.recent.map(row=><tr key={row.id}>
            <td><b>{row.name}</b></td><td><span className="ad-tag" data-cet={row.exam==="MHT-CET"}>{row.exam}</span></td>
            <td>{row.score} / {row.maximum || "—"}</td><td>{row.accuracy==null?"—":row.accuracy+"%"}</td>
            <td>{row.submitted?formatTime(row.submitted,true):"—"}</td>
          </tr>)}</tbody></table></div>
          {!data.recent.length && <p>No completed attempts yet.</p>}
        </section>
        <section className="ad-box ad-actions"><h2>Quick actions</h2>
          {actions.map(([id,title,Icon])=><button key={id} className="ad-action" onClick={()=>go(id)}>
            <Icon/>{title}<ArrowUpRight/>
          </button>)}
          <small>{data.alerts} proctoring events in the last 24 hours</small>
        </section>
      </div>
      <Bank subjects={data.subjects} total={data.totals.questions}/>
    </>}
  </div>;
}
