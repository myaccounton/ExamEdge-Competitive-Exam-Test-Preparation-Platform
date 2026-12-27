import { Router } from "express";
import {mlFetch} from "../config/mlGateway.js";
import { authMiddleware } from "../middleware/authMiddleware.js";

export const predictionRoutes = Router();
predictionRoutes.use(authMiddleware());

function forward(path, role = null) {
  return async (req, res) => {
    if (role && req.user.role !== role) return res.status(403).json({ message: "Not allowed" });
    res.set("Cache-Control", "no-store");
    try {

      const suffix = role === "student" ? "/" + encodeURIComponent(req.user.id) : "";
      const response = await mlFetch(path+suffix,req.method);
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
predictionRoutes.post("/experimental", forward("experimental", "student"));
predictionRoutes.get("/history", forward("history", "student"));
predictionRoutes.post("/retrain", forward("retrain", "admin"));
