import test from "node:test";
import assert from "node:assert/strict";
import { loadCheckout } from "../src/utils/loadCheckout.js";

test("checkout loads on demand, shares concurrent work and recovers after failure",async t=>{
  const scripts=[];
  globalThis.window={};
  globalThis.document={
    createElement:()=>({remove(){this.removed=true;}}),
    head:{appendChild:script=>scripts.push(script)}
  };
  t.after(()=>{delete globalThis.window;delete globalThis.document;});
  const first=loadCheckout();
  assert.equal(first,loadCheckout());
  assert.equal(scripts.length,1);
  scripts[0].onerror();
  await assert.rejects(first,/retry/);
  assert.equal(scripts[0].removed,true);
  const retry=loadCheckout();
  window.Razorpay=class {};
  scripts[1].onload();
  await retry;
  await loadCheckout();
  assert.equal(scripts.length,2);
});
