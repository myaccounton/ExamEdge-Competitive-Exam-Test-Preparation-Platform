import rateLimit,{ipKeyGenerator} from "express-rate-limit";
import jwt from "jsonwebtoken";

export function identifyRateAccount(req,res,next){
  const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if(token){
    try{
      const payload=jwt.verify(token,process.env.JWT_ACCESS_SECRET,{algorithms:["HS256"]});
      if(typeof payload.sub==="string")req.rateAccount="account:"+payload.sub;
    }catch{ /* Unauthenticated clients remain IP-limited. */ }
  }
  next();
}

export const apiLimiter = rateLimit({
  windowMs: 60_000,
  // Autosaves share a campus IP. Use the verified account for high-frequency API requests.
  limit: req=>req.rateAccount ? 300 : 1200,
  keyGenerator:req=>req.rateAccount || ipKeyGenerator(req.ip),
  standardHeaders: "draft-7",
  legacyHeaders: false
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  skipSuccessfulRequests:true,
  limit: 150,
  standardHeaders: "draft-7",
  legacyHeaders: false
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  // Limit failed logins. Successful class logins do not consume the shared IP budget.
  skipSuccessfulRequests:true,
  limit: process.env.NODE_ENV === "production" ? 20 : 120,
  standardHeaders: "draft-7",
  legacyHeaders: false
});

