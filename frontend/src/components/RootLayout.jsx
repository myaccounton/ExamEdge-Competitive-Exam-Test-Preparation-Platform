import React, { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { apiFetch } from "../services/api.js";
import { clearSession, setSession } from "../store/authSlice.js";
import { Navbar } from "./ui/Navbar.jsx";

export function RootLayout() {
  const nav = useNavigate();
  const dispatch = useDispatch();
  const location = useLocation();
  const { user, accessToken } = useSelector((s) => s.auth);

  const [retry, setRetry] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const isGuestHome = location.pathname === "/" && !accessToken;

  useEffect(() => {
    const controller = new AbortController();
    setUnavailable(false);
    async function loadMe() {
      if (!accessToken) return;
      try {
        const data = await apiFetch("/auth/me", { token: accessToken, signal: controller.signal });
        if (!controller.signal.aborted) dispatch(setSession({ user: data.user }));
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error.status === 401 || error.code === "BANNED") dispatch(clearSession());
        else setUnavailable(true);
      }
    }
    loadMe();
    return () => {
      controller.abort();
    };
  }, [accessToken, dispatch, retry]);

  const isMinimalRoute =
    location.pathname.startsWith("/exam/") || location.pathname === "/login" || location.pathname === "/register";

  if (location.pathname === "/admin" && user?.role === "admin" && accessToken && !unavailable) return <Outlet />;
  if (isMinimalRoute) {
    return <Outlet />;
  }

  if (isGuestHome) {
    return (
      <div className="min-h-screen bg-white">
        <Outlet />
      </div>
    );
  }

  const links = [
    { href: "/", label: "Dashboard", active: location.pathname === "/" },
    { href: "/analytics", label: "Analytics", active: location.pathname.startsWith("/analytics") },
  ];

  if (user) {
    links.push({
      href: "/profile",
      label: "Profile",
      active: location.pathname.startsWith("/profile"),
    });

    links.push({
      href: "/select-test",
      label: "Practice",
      active: location.pathname.startsWith("/select-test"),
    });

    if (String(user.role || "").toLowerCase().includes("parent")) {
      links.push({
        href: "/parent-dashboard",
        label: "Parent Dashboard",
        active: location.pathname.startsWith("/parent-dashboard"),
      });
    }

    if (String(user.role || "").toLowerCase().includes("admin")) {
      links.push({
        href: "/admin",
        label: "Admin",
        active: location.pathname.startsWith("/admin"),
      });
    }
  }

  return (
    <div className="min-h-screen bg-[#FAFBFC]">
      <Navbar
        logo="ExamEdge"
        user={user}
        onLogout={() => {
          dispatch(clearSession());
          nav("/login");
        }}
        links={links}
      />

      {unavailable && accessToken && <div role="alert" className="container-centered py-3">
        Could not load your profile. <button className="btn btn-outline" onClick={() => setRetry(n => n + 1)}>Retry</button>
      </div>}
      <main className={location.pathname === "/admin" ? "" : "container-centered py-6"}>
        <Outlet />
      </main>

      <footer className="container-centered py-10 text-xs text-secondary-600">
        ExamEdge — JEE Main + MHT-CET (PCM/PCB).
      </footer>
    </div>
  );
}
