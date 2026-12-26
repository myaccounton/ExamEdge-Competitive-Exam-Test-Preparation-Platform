import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { forbidden } from "../middleware/errorHandler.js";
import { getTestById } from "../services/testEngineService.js";
import { generatePractice } from "../services/practice/generate.js";
import { startSession } from "../controllers/testSessionController.js";

export const practiceRoutes = Router();
practiceRoutes.use(authMiddleware(), (req,res,next) => {
  if (req.user.role !== "student") return next(forbidden("Student account required.","STUDENT_ONLY"));
  next();
}, rateLimit({windowMs:60000,limit:30,keyGenerator:req=>String(req.user.id),
  message:{ok:false,code:"RATE_LIMIT",message:"Please wait a minute before trying again."}}));

const id = z.string().regex(/^[a-f0-9]{24}$/i,"Choose a valid test.");
practiceRoutes.get("/:testId", async (req,res,next) => {
  try {
    const test = await getTestById(id.parse(req.params.testId));
    const {summary} = await generatePractice(test,req.user.id);
    res.set("Cache-Control","private, no-store").json({ok:true,...summary});
  } catch (error) { next(error); }
});

practiceRoutes.post("/start", (req,res,next) => {
  const body = z.object({testId:id,sessionId:z.string().uuid()}).strict().parse(req.body);
  req.body = body;
  return startSession(req,res,next,true);
});
