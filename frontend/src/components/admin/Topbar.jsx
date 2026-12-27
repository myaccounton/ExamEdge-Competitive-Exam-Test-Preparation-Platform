import React, {useRef,useState} from "react";
import {Bell, PanelLeft, Search, X, ArrowUpRight} from "lucide-react";
import {ThemeToggle} from "../ui/Identity";
import {sections,actions} from "./Sidebar";

export function Topbar({tab,go,toggle,expanded,alerts,user,settingsOpen}) {
  const dialog = useRef(null);
  const [query,setQuery] = useState("");
  const matches = [...sections,...actions].filter(([,name])=>name.toLowerCase().includes(query.trim().toLowerCase()));
  function jump(id) {
    dialog.current.close();
    go(id);
  }
  return <header className="ad-top">
    <button className="ad-icon" aria-label="Toggle navigation" aria-controls="admin-navigation" aria-expanded={expanded} onClick={toggle}><PanelLeft/></button>
    <strong>Admin console</strong><span className="ad-crumb">/　{sections.find(([id])=>id===tab)?.[1] || "Bulk upload"}</span>
    <button className="ad-search" aria-label="Search admin tools" onClick={()=>{
      setQuery(""); dialog.current.showModal(); dialog.current.querySelector("input").focus();
    }}><Search/><span>Search tools…</span></button>
    <ThemeToggle key={String(settingsOpen)}/>
    <button className="ad-icon ad-bell" title="Cheating logs in the past 24 hours" aria-label="Open cheating logs" onClick={()=>go("cheating")}>
      <Bell/>{alerts>0 && <b>{alerts>99?"99+":alerts}</b>}
    </button>
    <button className="ad-avatar" aria-label="Admin profile" onClick={()=>go("profile")}>{user.name?.[0]?.toUpperCase() || "A"}</button>
    <dialog ref={dialog} className="ad-dialog" aria-label="Search admin tools">
      <div className="ad-line"><h2>Search tools</h2><button aria-label="Close search" onClick={()=>dialog.current.close()}><X/></button></div>
      <input type="search" placeholder="Search pages and actions" aria-label="Pages and actions" value={query}
        onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter" && matches.length) jump(matches[0][0]);}}/>
      {matches.map(([id,label,Icon])=><button className="ad-action" key={label} onClick={()=>jump(id)}><Icon/>{label}<ArrowUpRight/></button>)}
      {!matches.length && <p>No matching tools.</p>}
    </dialog>
  </header>;
}
