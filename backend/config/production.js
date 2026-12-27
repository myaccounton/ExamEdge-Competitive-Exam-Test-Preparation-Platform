export const demoEmail=/^demo\.(admin|student)@examedge\.local$/i;
export const blockedDemo=email=>process.env.NODE_ENV==="production"&&demoEmail.test(email);
export function validateEnvironment(env){
  if(env.NODE_ENV!=="production")return;
  const fail=k=>{throw new Error("Unsafe or missing production configuration: "+k)};
  for(const key of ["JWT_ACCESS_SECRET","JWT_REFRESH_SECRET"]){
    const value=env[key]||"";
    if(value.trim().length<32||new Set(value).size<10||/replace.me|change.me|example|placeholder/i.test(value))fail(key);
  }
  if(env.JWT_ACCESS_SECRET===env.JWT_REFRESH_SECRET)fail("independent JWT secrets");
  if(!/^mongodb(\+srv)?:\/\/[^/]+\/[^/?]+(\?|$)/.test(env.MONGO_URI||""))fail("MONGO_URI with explicit database");
  for(const origin of (env.CORS_ORIGIN||"").split(",").map(x=>x.trim())){
    if(!URL.canParse(origin)||new URL(origin).protocol!=="https:"||new URL(origin).origin!==origin)fail("CORS_ORIGIN must contain exact HTTPS origins");
  }
  if(!["off","loopback"].includes(env.TRUST_PROXY||"off"))fail("TRUST_PROXY");
  if(env.ML_SERVICE_URL){
    if(!URL.canParse(env.ML_SERVICE_URL))fail("ML_SERVICE_URL");
    const base=new URL(env.ML_SERVICE_URL);
    const local=["localhost","127.0.0.1","[::1]"].includes(base.hostname);
    if(base.origin!==env.ML_SERVICE_URL.replace(/\/$/,"")||!(base.protocol==="https:"||(local&&base.protocol==="http:")))fail("ML_SERVICE_URL");
    if(!local&&!env.ML_SERVICE_KEY)fail("ML_SERVICE_KEY");
  }
  if(env.ML_SERVICE_KEY&&env.ML_SERVICE_KEY.trim().length<32)fail("ML_SERVICE_KEY");
  const mode=env.PAYMENT_MODE||"off";
  if(!["off","test","live"].includes(mode))fail("PAYMENT_MODE");
  if(mode!=="off"&&(!env.RAZORPAY_KEY_ID?.startsWith("rzp_"+mode+"_")||!env.RAZORPAY_KEY_SECRET||/replace|example/i.test(env.RAZORPAY_KEY_SECRET)))fail("Razorpay mode or credentials");
  for(const k of ["JWT_ACCESS_TTL_SEC","JWT_REFRESH_TTL_SEC","PORT"]){
    if(env[k]&&(!Number.isSafeInteger(+env[k])||+env[k]<=0))fail(k);
  }
}
