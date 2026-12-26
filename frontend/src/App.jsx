import React, { lazy, Suspense } from "react";
import { LoadingPanel } from "./components/ui/Identity";
import { createBrowserRouter, Navigate } from "react-router-dom";
import { RootLayout } from "./components/RootLayout.jsx";
const LoginPage = lazy(() => import("./pages/LoginPage.jsx").then(module => ({ default: module.LoginPage })));
const RegisterPage = lazy(() => import("./pages/RegisterPage.jsx").then(module => ({ default: module.RegisterPage })));
const DashboardPage = lazy(() => import("./pages/DashboardPage.jsx").then(module => ({ default: module.DashboardPage })));
const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage.jsx").then(module => ({ default: module.AnalyticsPage })));
const InstructionsPage = lazy(() => import("./pages/InstructionsPage.jsx").then(module => ({ default: module.InstructionsPage })));
const ExamInterfacePageUI = lazy(() => import("./pages/ExamInterfacePageUI.jsx").then(module => ({ default: module.ExamInterfacePageUI })));
const ResultsPage = lazy(() => import("./pages/ResultsPage.jsx").then(module => ({ default: module.ResultsPage })));
const TestSelectionPage = lazy(() => import("./pages/TestSelectionPage.jsx").then(module => ({ default: module.TestSelectionPage })));
const ParentDashboardPage = lazy(() => import("./pages/ParentDashboardPage.jsx").then(module => ({ default: module.ParentDashboardPage })));
const AdminPanelPage = lazy(() => import("./pages/AdminPanelPage.jsx").then(module => ({ default: module.AdminPanelPage })));
const ProfilePage = lazy(() => import("./pages/ProfilePage.jsx").then(module => ({ default: module.ProfilePage })));

const PersonalizedPage = lazy(() => import("./pages/PersonalizedPage.jsx"));

export const router = createBrowserRouter([
  {
    path: "/",
    element: <Suspense fallback={<LoadingPanel />}><RootLayout /></Suspense>,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "login", element: <LoginPage /> },
      { path: "register", element: <RegisterPage /> },
      { path: "analytics", element: <AnalyticsPage /> },
      { path: "instructions/:testId", element: <InstructionsPage /> },
      { path: "exam/:testId", element: <ExamInterfacePageUI /> },
      { path: "result/:attemptId", element: <ResultsPage /> },
      { path: "exam/results", element: <ResultsPage /> },
      { path: "personalized", element: <PersonalizedPage /> },
      { path: "select-test", element: <TestSelectionPage /> },
      { path: "profile", element: <ProfilePage /> },
      { path: "parent-dashboard", element: <ParentDashboardPage /> },
      { path: "admin", element: <AdminPanelPage /> },
      { path: "*", element: <Navigate to="/" /> }
    ]
  }
]);

