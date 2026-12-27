import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { roleMiddleware } from "../middleware/roleMiddleware.js";
import { adminCreateTest, adminDeleteTest, adminUpdateTest } from "../controllers/adminTestController.js";

import {TestAttempt} from "../models/TestAttempt.js";
import {Test} from "../models/Test.js";
async function protect(req,res,next){
 try{
  if(await Test.exists({_id:req.params.id,state:{$exists:true}})||await TestAttempt.exists({testId:req.params.id}))return res.status(409).json({message:"Use Test Management for this paper"});
  next();
 }catch(e){next(e)}
}
export const adminTestRoutes = Router();

adminTestRoutes.post("/", authMiddleware(), roleMiddleware(["admin"]), adminCreateTest);
adminTestRoutes.put("/:id", authMiddleware(), roleMiddleware(["admin"]), protect, adminUpdateTest);
adminTestRoutes.delete("/:id", authMiddleware(), roleMiddleware(["admin"]), protect, adminDeleteTest);

