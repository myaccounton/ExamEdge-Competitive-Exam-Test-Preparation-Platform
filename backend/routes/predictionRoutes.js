import { Router } from "express";
import { readFile } from "node:fs/promises";
import { authMiddleware } from "../middleware/authMiddleware.js";

export const predictionRoutes = Router();
predictionRoutes.use(authMiddleware());

function forward(path, role = null) {
  return async (req, res) => {
    if (role && req.user.role !== role) return res.status(403).json({ message: "Not allowed" });
    res.set("Cache-Control", "no-store");
    try {
      const key = await readFile(new URL("../../ml/.service-key", import.meta.url), "utf8");
      const suffix = role === "student" ? "/" + encodeURIComponent(req.user.id) : "";
      const response = await fetch("http://127.0.0.1:8017/" + path + suffix, {
        method: req.method, headers: { "X-Service-Key": key.trim() },
        signal: AbortSignal.timeout(6500), redirect: "error"
      });
      if (response.status === 409) return res.status(409).json({message:"Training in progress"});
      if (!response.ok) throw new Error("Prediction service unavailable");
      return res.status(response.status).json(await response.json());
    } catch {
      return res.status(503).json({message:"Score forecasts temporarily unavailable."});
    }
  };
}

predictionRoutes.get("/health", forward("health"));
predictionRoutes.get("/metrics", forward("metrics", "admin"));
predictionRoutes.post("/predict", forward("predict", "student"));
predictionRoutes.get("/history", forward("history", "student"));
predictionRoutes.post("/retrain", forward("retrain", "admin"));
