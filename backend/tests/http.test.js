import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { TestAttempt } from "../models/TestAttempt.js";

// Production middleware, ephemeral loopback server, no database or provider calls.
process.env.NODE_ENV = "production";
process.env.CORS_ORIGIN = "https://example.test, https://student.example.test";
process.env.JWT_ACCESS_SECRET = "only-for-this-isolated-test-process";
const { app } = await import("../app.js");

test("HTTP compatibility and failure boundaries", async t => {
  const server = app.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const id = "0123456789abcdef01234567";
  const token = jwt.sign({sub:id},process.env.JWT_ACCESS_SECRET,{expiresIn:"1m"});
  const headers = {Authorization:"Bearer " + token,Origin:"https://student.example.test"};
  const chain = result => ({
    select(){return this;},sort(){return this;},limit(){return this;},lean:async()=>result
  });
  const user=t.mock.method(User,"findById",()=>chain({_id:id,role:"student"}));
  t.mock.method(TestAttempt,"find",()=>chain([]));

  await t.test("health is live but readiness reflects disconnected Mongo", async()=>{
    assert.equal((await fetch(base + "/api/health")).status,200);
    assert.equal((await fetch(base + "/api/ready")).status,503);
  });
  await t.test("both route prefixes and both analytics shapes agree",async()=>{
    for (const prefix of ["/analytics/","/api/analytics/"]) {
      for (const segment of ["","student/"]) {
        const res=await fetch(base+prefix+segment+id,{headers});
        assert.equal(res.status,200);
        assert.equal(res.headers.get("access-control-allow-origin"),headers.Origin);
        assert.ok(res.headers.has("ratelimit"));
        assert.deepEqual((await res.json()).analytics.scoreTrend,[]);
      }
    }
  });
  await t.test("analytics work without an external commentary key",async t=>{
    const saved=process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEY;
    t.after(()=>{if(saved!==undefined)process.env.GROQ_API_KEY=saved});
    t.mock.method(TestAttempt,"findOne",()=>chain(null));
    const response=await fetch(base+"/api/ai/analysis",{method:"POST",headers});
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{available:false});
  });
  await t.test("profile reads propagate infrastructure failure, not a credential rejection",async()=>{
    user.mock.mockImplementationOnce(()=>{throw new Error("private driver detail");});
    const res=await fetch(base+"/auth/me",{headers});
    assert.equal(res.status,500);
    assert.deepEqual(await res.json(),{ok:false,code:"INTERNAL_ERROR",message:"Internal server error"});
  });
  await t.test("a disabled profile retains the intended forbidden response",async()=>{
    user.mock.mockImplementationOnce(()=>chain({_id:id,banned:true}));
    const res=await fetch(base+"/auth/me",{headers});
    assert.equal(res.status,403);
    assert.equal((await res.json()).code,"BANNED");
  });
});
