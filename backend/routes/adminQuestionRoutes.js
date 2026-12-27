import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { roleMiddleware } from "../middleware/roleMiddleware.js";
import { uploadMemory } from "../middleware/uploadMemory.js";
import {
  adminBulkCreateQuestions,
  adminBulkUploadQuestions,
  adminCreateQuestion,
  adminDeleteQuestion,
  adminUpdateQuestion
} from "../controllers/questionController.js";

/**
 * All admin question endpoints (single mount point for /admin/questions and /api/admin/questions).
 * Keep /bulk-upload before /:id for clarity (POST paths do not collide with :id).
 */
export const adminQuestionRoutes = Router();

import {references,id} from "./studio.js";
async function protect(req,res,next){
 try{
  const k=id.parse(req.params.id).toLowerCase();
  if((await references([k])).used.has(k))return res.status(409).json({message:"Use Question Bank to revise a referenced question"});
  next();
 }catch(e){next(e)}
}
const guard = [authMiddleware(), roleMiddleware(["admin"])];

adminQuestionRoutes.post("/", ...guard, adminCreateQuestion);
adminQuestionRoutes.post("/bulk", ...guard, adminBulkCreateQuestions);
adminQuestionRoutes.post("/bulk-upload", ...guard, uploadMemory.single("file"), adminBulkUploadQuestions);
adminQuestionRoutes.put("/:id", ...guard, protect, adminUpdateQuestion);
adminQuestionRoutes.delete("/:id", ...guard, protect, adminDeleteQuestion);
