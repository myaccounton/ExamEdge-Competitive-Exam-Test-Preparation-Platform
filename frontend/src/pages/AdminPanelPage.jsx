import {StudentManagement} from "../components/admin/StudentManagement";
import React, {useEffect,useState,useRef} from "react";
import {useDispatch,useSelector} from "react-redux";
import {Link,useNavigate,useSearchParams} from "react-router-dom";
import {clearSession} from "../store/authSlice";
import {apiFetch} from "../services/api";
import {AdminQuestionsPage} from "./AdminQuestionsPage";
import {AdminTestsPage,LiveMonitoring} from "./AdminTestsPage";
import {AdminCheatingLogs} from "./AdminCheatingLogs";
import {Sidebar,sections} from "../components/admin/Sidebar";
import {Topbar} from "../components/admin/Topbar";
import {AdminOverview} from "../components/admin/AdminOverview";
import {ThemeToggle, LoadingPanel} from "../components/ui/Identity";
import "../components/admin/console.css";

export function AdminPanelPage() {
  const {accessToken,user} = useSelector(s=>s.auth);
  if (!accessToken || (user && user.role!=="admin")) return <div role="alert" className="card p-6">
    Administrator access required. <Link to={accessToken?"/":"/login"}>{accessToken?"Go home":"Sign in"}</Link>
  </div>;
  if (!user) return <LoadingPanel/>;
  return <Console user={user} token={accessToken}/>;
}

function Console({user,token}) {
  const [params,setParams]=useSearchParams();
  const target=params.get("tab");
  const tab=target==="upload" || sections.some(([id])=>id===target)?target:"dashboard";
  const nav=useNavigate(), dispatch=useDispatch();
  const settings=useRef(null);
  const [mobile,setMobile]=useState(()=>window.matchMedia("(max-width: 800px)").matches);
  const [collapsed,setCollapsed]=useState(false);
  const [open,setOpen]=useState(false);
  const [defaultDays,setDefaultDays]=useState(()=>{
    try {
      const value=Number(localStorage.getItem("examedge-admin-days"));
      return [7,30,90].includes(value)?value:30;
    } catch { return 30; }
  });
  const [days,setDays]=useState(defaultDays);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [revision,setRevision]=useState(0);
  const [data,setData]=useState(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(true);
  useEffect(()=>{
    const media=window.matchMedia("(max-width: 800px)");
    const change=()=>{setMobile(media.matches);setOpen(false);};
    media.addEventListener("change",change);
    return ()=>media.removeEventListener("change",change);
  },[]);
  useEffect(()=>{
    if(tab!=="dashboard") return;
    const controller=new AbortController();
    setBusy(true);setError("");
    apiFetch("/api/admin/dashboard?days="+days,{token,signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)setData(result);})
      .catch(err=>{if(!controller.signal.aborted){setError(err.message || "Dashboard unavailable");setData(null);}})
      .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
    return ()=>controller.abort();
  },[token,tab,days,revision]);
  useEffect(()=>{setOpen(false);window.scrollTo(0,0);},[tab]);
  function go(id) {
    setOpen(false);
    if(id==="profile") return nav("/profile");
    setParams(id==="dashboard"?{}:{tab:id});
  }
  const expanded=mobile?open:!collapsed;
  return <div className={"ee-admin-shell "+(!expanded?"ee-admin-compact ":"")+(open?"ee-admin-open":"")} onKeyDown={e=>{if(e.key==="Escape")setOpen(false);}}>
    {open && <button aria-label="Dismiss navigation" className="ee-admin-scrim" onClick={()=>setOpen(false)}/>}
    <Sidebar tab={tab} go={go} user={user} settings={()=>{setOpen(false);setSettingsOpen(true);settings.current.showModal();}}
      logout={()=>{dispatch(clearSession());nav("/login");}}/>
    <div className="ee-admin-work">
      <Topbar {...{tab,go,expanded,user,settingsOpen}} alerts={data?.alerts} toggle={()=>mobile?setOpen(!open):setCollapsed(!collapsed)}/>
      <main className="ee-admin-main">
        {tab==="dashboard" && <AdminOverview {...{data,error,busy,go,days,setDays,user}} refresh={()=>setRevision(r=>r+1)}/>}
        {(tab==="questions" || tab==="upload") && <AdminQuestionsPage key={tab} initialMode={tab==="upload"?"upload":"manual"}/>}
        {tab==="students" && <StudentManagement token={token}/>}
        {tab==="tests" && <AdminTestsPage go={go}/>}
        {tab==="live" && <LiveMonitoring go={go}/>}
        {tab==="cheating" && <AdminCheatingLogs/>}
      </main>
    </div>
    <dialog className="ee-admin-dialog" ref={settings} onClose={()=>setSettingsOpen(false)} aria-label="Dashboard settings">
      <h2>Dashboard settings</h2>
      <div className="ee-admin-line">Appearance {settingsOpen && <ThemeToggle/>}</div>
      <label className="ee-admin-line">Default chart range
        <select value={defaultDays} onChange={e=>{
          setDefaultDays(Number(e.target.value));
          setDays(Number(e.target.value));
          try { localStorage.setItem("examedge-admin-days",e.target.value); } catch { /* Session only */ }
        }}>{[7,30,90].map(n=><option key={n} value={n}>{n} days</option>)}</select>
      </label>
      <button className="btn btn-primary" onClick={()=>settings.current.close()}>Done</button>
    </dialog>
  </div>;
}

export default AdminPanelPage;
