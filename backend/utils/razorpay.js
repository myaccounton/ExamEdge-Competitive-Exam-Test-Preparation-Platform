import Razorpay from "razorpay";

export function paymentMode(env=process.env) {
  // A production checkout must be opted into explicitly. Local development only uses sandbox keys.
  const mode=env.PAYMENT_MODE ?? (env.NODE_ENV==="production"?"off":"test");
  if(!["test","live"].includes(mode) || (mode==="live" && env.NODE_ENV!=="production")) return "off";
  if(!env.RAZORPAY_KEY_ID?.startsWith("rzp_"+mode+"_") || !env.RAZORPAY_KEY_SECRET) return "off";
  return mode;
}
export function gateway(){
  if(paymentMode()==="off") throw new Error("Payments disabled");
  return new Razorpay({key_id:process.env.RAZORPAY_KEY_ID,key_secret:process.env.RAZORPAY_KEY_SECRET});
}
