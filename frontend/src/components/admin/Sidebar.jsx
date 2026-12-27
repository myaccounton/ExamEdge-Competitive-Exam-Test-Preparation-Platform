import React from "react";
import { Link } from "react-router-dom";
import { Users, LayoutDashboard, Library, Files, Radio, ShieldAlert, GraduationCap, LogOut, Settings, FilePlus2, Upload, Plus, ArrowUpRight } from "lucide-react";

export const sections = [
  ["dashboard","Dashboard",LayoutDashboard],
  ["students","Students",Users],
  ["questions","Question Bank",Library],
  ["tests","Test Management",Files],
  ["live","Live Monitoring",Radio],
  ["cheating","Cheating logs",ShieldAlert]
];
export const actions = [
  ["questions","Question Bank",FilePlus2],
  ["tests","Test Management",Plus],
  ["upload","Bulk upload",Upload],
  ["cheating","View cheating logs",ShieldAlert]
];

export function Sidebar({tab,go,user,logout,settings}) {
  return <aside className="ee-admin-rail" id="admin-navigation">
    <Link to="/" className="ee-admin-brand" title="ExamEdge home"><GraduationCap/><span>ExamEdge</span></Link>
    <nav aria-label="Admin sections">
      <small>Workspace</small>
      {sections.map(([id,title,Icon]) => <button key={id} title={title} aria-label={title}
        aria-current={(tab==="upload"?"questions":tab)===id?"page":undefined}
        onClick={()=>go(id)}><Icon/><span>{title}</span></button>)}
    </nav>
    <div className="ee-admin-bottom">
      <Link to="/" title="Back to site" aria-label="Back to site"><ArrowUpRight/><span>Back to site</span></Link>
      <button title="Settings" aria-label="Settings" onClick={settings}><Settings/><span>Settings</span></button>
      <div className="ee-admin-account">
        <Link to="/profile" title="Profile"><b>{user.name?.[0]?.toUpperCase() || "A"}</b><span>{user.name}<em>Administrator</em></span></Link>
        <button title="Log out" aria-label="Log out" onClick={logout}><LogOut/></button>
      </div>
    </div>
  </aside>;
}
