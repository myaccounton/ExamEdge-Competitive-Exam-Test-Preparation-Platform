import test from "node:test";
import assert from "node:assert/strict";
import { apiFetch } from "../src/services/api.js";

function fixture(t, handle) {
  const values = new Map([["examedge_access","old"],["examedge_refresh","refresh"]]);
  const storage = {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:storage});
  t.after(()=>delete globalThis.localStorage);
  t.mock.method(globalThis,"fetch",handle);
  return values;
}
const reply = (status,data={}) => Response.json(data,{status});
test("PDF downloads retry expired access and reject incomplete files",async t=>{
  fixture(t,async(url,opts)=>{
    if(url.endsWith("/refresh"))return reply(200,{accessToken:"new"});
    if(opts.headers.Authorization!=="Bearer new")return reply(401);
    return new Response(url.endsWith("/bad")?"%PDF-":"%PDF-1.3\n%%EOF");
  });
  const pdf=await apiFetch("/api/admin/cheating-logs/export",{responseType:"pdf"});
  assert.equal(await pdf.text(),"%PDF-1.3\n%%EOF");
  await assert.rejects(apiFetch("/bad",{responseType:"pdf"}),{code:"INVALID_PDF"});
});
test("concurrent 401s use a single refresh",async t=>{
  let calls=0;
  fixture(t,async (url,opts)=>{
    if(url.endsWith("/refresh")) { calls++; return reply(200,{accessToken:"new"}); }
    return opts.headers.Authorization==="Bearer new" ? reply(200,{ok:true}) : reply(401);
  });
  await Promise.all([apiFetch("/one"),apiFetch("/two")]);
  assert.equal(calls,1);
});
test("retry transport failure does not sign out the user",async t=>{
  const values=fixture(t,async (url,opts)=>{
    if(url.endsWith("/refresh")) return reply(200,{accessToken:"new"});
    if(opts.headers.Authorization==="Bearer new") throw new Error("offline");
    return reply(401);
  });
  await assert.rejects(apiFetch("/one"),/offline/);
  assert.equal(values.get("examedge_access"),"new");
});
test("invalid refresh credentials clear the expired session",async t=>{
  const values=fixture(t,async ()=>reply(401));
  await assert.rejects(apiFetch("/one"),{code:"SESSION_EXPIRED"});
  assert.equal(values.size,0);
});
test("a refresh completing after logout cannot restore the old account",async t=>{
  const values=fixture(t,async url=>{
    if(url.endsWith("/refresh")) { values.clear();return reply(200,{accessToken:"stale"}); }
    return reply(401);
  });
  await assert.rejects(apiFetch("/one"));
  assert.equal(values.size,0);
});
test("unexpected HTML is not treated as successful JSON",async t=>{
  fixture(t,async()=>new Response("<html>Not the API</html>"));
  await assert.rejects(apiFetch("/one"),{code:"INVALID_RESPONSE"});
});
test("cancellation reaches fetch",async t=>{
  const controller=new AbortController();
  fixture(t,async (_,opts)=>{assert.equal(opts.signal,controller.signal);return reply(200);});
  await apiFetch("/one",{signal:controller.signal});
});

test("a delayed 401 reuses the completed rotation",async t=>{
  let release;
  const delayed = new Promise(resolve => { release=resolve; });
  let rotations=0;
  fixture(t,async (url,opts)=>{
    if(url.endsWith("/refresh")) { rotations++; return reply(200,{accessToken:"new",refreshToken:"next"}); }
    if(opts.headers.Authorization==="Bearer new") return reply(200,{ok:true});
    if(url.endsWith("/slow")) await delayed;
    return reply(401);
  });
  const slow=apiFetch("/slow");
  await apiFetch("/fast");
  release();
  assert.equal((await slow).ok,true);
  assert.equal(rotations,1);
});

test("transient refresh failure preserves credentials",async t=>{
  const values=fixture(t,async url=>reply(url.endsWith("/refresh") ? 503 : 401));
  await assert.rejects(apiFetch("/one"),{status:503});
  assert.equal(values.get("examedge_refresh"),"refresh");
});

test("invalid login is never retried under a saved account",async t=>{
  let count=0;
  fixture(t,async (_,opts)=>{count++;assert.equal(opts.headers.Authorization,undefined);return reply(401,{message:"Invalid credentials"});});
  await assert.rejects(apiFetch("/auth/login",{method:"POST",body:{}}),/Invalid credentials/);
  assert.equal(count,1);
});
