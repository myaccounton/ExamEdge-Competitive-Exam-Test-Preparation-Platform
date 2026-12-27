import { Router } from "express";
import { checkoutEnabled, createOrder, verifyPayment, getKey } from "../controllers/paymentController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { forbidden } from "../middleware/errorHandler.js";

export const paymentRoutes=Router();
paymentRoutes.use(authMiddleware(),(req,res,next)=>req.user.role==="student"?next():next(forbidden("Student account required")),checkoutEnabled);
paymentRoutes.get("/get-key",getKey);
paymentRoutes.post("/create-order",createOrder);
paymentRoutes.post("/verify-payment",verifyPayment);
