import React from "react";
import { Link } from "react-router-dom";
import { GraduationCap, Moon, Sun } from "lucide-react";

export function Brand() {
  return <Link to="/" className="brand"><GraduationCap aria-hidden />ExamEdge</Link>;
}

export function ThemeToggle() {
  const [dark, setDark] = React.useState(() => document.documentElement.classList.contains("dark"));
  const label = dark ? "Use light mode" : "Use dark mode";
  return <button type="button" aria-label={label} title={label} className="theme-switch" onClick={() => {
    document.documentElement.classList.toggle("dark", !dark);
    setDark(!dark);
    try { localStorage.setItem("examedge-theme", dark ? "light" : "dark"); } catch {}
  }}>{dark ? <Sun size={18}/> : <Moon size={18}/>}</button>;
}

export function AuthHeader() {
  return <header className="flex w-full max-w-md items-center justify-between mb-6"><Brand/><ThemeToggle/></header>;
}

export function LoadingPanel() {
  return <div role="status" className="card p-6 space-y-4">
    <span className="sr-only">Loading…</span>
    <div className="skeleton h-6 w-1/3"/><div className="skeleton h-4 w-3/4"/><div className="skeleton h-4 w-1/2"/>
  </div>;
}
