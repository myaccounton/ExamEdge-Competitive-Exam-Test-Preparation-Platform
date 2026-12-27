import {studio} from "./routes/studio.js";
import {studentRoutes} from "./routes/studentRoutes.js";
import { dashboardRoutes } from "./routes/dashboardRoutes.js";
import { predictionRoutes } from "./routes/predictionRoutes.js";
import { practiceRoutes } from "./routes/practiceRoutes.js";
import mongoose from "mongoose";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import compression from "compression";
import morgan from "morgan";
import hpp from "hpp";

import { apiLimiter,identifyRateAccount } from "./middleware/rateLimiter.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { authRoutes } from "./routes/authRoutes.js";
import { questionRoutes } from "./routes/questionRoutes.js";
import { testRoutes } from "./routes/testRoutes.js";
import { analyticsShallowRoutes } from "./routes/analyticsRoutes.js";
import { aiRoute } from "./routes/aiRoute.js";
import { adminTestRoutes } from "./routes/adminTestRoutes.js";
import { adminCheatingRoutes, cheatingRoutes } from "./routes/cheatingRoutes.js";
import { testSessionRoutes } from "./routes/testSessionRoutes.js";
import { adminQuestionRoutes } from "./routes/adminQuestionRoutes.js";
import { paymentRoutes } from "./routes/paymentRoute.js";

export const app = express();

app.disable("x-powered-by");
if(process.env.TRUST_PROXY==="loopback")app.set("trust proxy","loopback");

app.use(helmet());
app.use(
  cors({
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",").map(origin => origin.trim()).filter(Boolean) : process.env.NODE_ENV !== "production",
    credentials: true
  })
);
app.use(compression());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false }));
app.use(hpp());
app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
app.use(["/api", "/auth", "/questions", "/admin", "/tests", "/analytics", "/ai"], identifyRateAccount, apiLimiter);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "backend", ts: new Date().toISOString() });
});

// Distinguish process liveness from database readiness.
app.get("/api/ready", (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ ok: ready, service: "backend" });
});

// Public base routes (as required)
app.use("/auth", authRoutes);
app.use("/questions", questionRoutes);
app.use("/admin/questions", adminQuestionRoutes);
app.use("/tests", testRoutes);
app.use("/analytics", analyticsShallowRoutes);
app.use("/ai", aiRoute);

// Also expose under /api for compatibility
app.use("/api/auth", authRoutes);
app.use("/api/questions", questionRoutes);
app.use("/api/admin/studio",studio);
app.use("/api/admin/students", studentRoutes);
app.use("/api/admin/dashboard", dashboardRoutes);
app.use("/api/admin/questions", adminQuestionRoutes);
app.use("/api/tests", testRoutes);
app.use("/api/personalized", practiceRoutes);
app.use("/api/test-sessions", testSessionRoutes);
app.use("/api/predictions", predictionRoutes);
app.use("/api/analytics", analyticsShallowRoutes);
app.use("/api/cheating", cheatingRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/ai", aiRoute);
app.use("/api/admin/cheating-logs", adminCheatingRoutes);

app.use("/admin/tests", adminTestRoutes);
app.use("/api/admin/tests", adminTestRoutes);


app.use(errorHandler);
