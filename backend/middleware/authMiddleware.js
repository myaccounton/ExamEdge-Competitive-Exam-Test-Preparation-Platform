import jwt from "jsonwebtoken";
import {blockedDemo} from "../config/production.js";
import { User } from "../models/User.js";
import { unauthorized, forbidden } from "./errorHandler.js";

export function authMiddleware() {
  return async (req, _res, next) => {
    try {
      const header = req.headers.authorization || "";
      const token = header.startsWith("Bearer ") ? header.slice(7) : "";
      if (!token) throw unauthorized("Missing access token");

      let payload;
      try {
        payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
      } catch {
        throw unauthorized("Invalid access token");
      }
      const user = await User.findById(payload.sub).select("_id email name role banned isPremium manualPremium testsAttempted purchasedTests").lean();
      if (!user) throw unauthorized("User not found");
      if (user.banned || blockedDemo(user.email)) throw forbidden("User is banned", "BANNED");
      req.user = { id: user._id.toString(), email: user.email, name: user.name, role: user.role, isPremium: Boolean(user.isPremium || user.manualPremium), testsAttempted: user.testsAttempted, purchasedTests: user.purchasedTests };
      next();
    } catch (error) {
      next(error);
    }
  };
}

