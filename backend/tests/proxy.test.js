import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {randomUUID} from "node:crypto";
import jwt from "jsonwebtoken";
process.env.NODE_ENV="production";
process.env.TRUST_PROXY="loopback";
process.env.JWT_ACCESS_SECRET=randomUUID();
const {app}=await import("../app.js");
test("trusted proxy separates visitors and signed-in students on a shared network",async t=>{
 const server=app.listen(0,"127.0.0.1");await once(server,"listening");
 t.after(()=>server.close());
 async function remaining(ip,token){
   const r=await fetch("http://127.0.0.1:"+server.address().port+"/api/health",{
    headers:{"X-Forwarded-For":ip,...(token?{Authorization:"Bearer "+token}:{})}
   });
   assert.equal(r.status,200);
   return Number(r.headers.get("ratelimit").match(/remaining=(\d+)/)[1]);
 }
 const a="192.0.2.10",b="192.0.2.11";
 const first=await remaining(a);
 assert.equal(await remaining(a),first-1);
 assert.equal(await remaining(b),first);
 const sign=sub=>jwt.sign({sub},process.env.JWT_ACCESS_SECRET);
 assert.equal(await remaining(a,sign("1")),299);
 assert.equal(await remaining(a,sign("2")),299);
 assert.equal(await remaining(b,sign("1")),298);
});
