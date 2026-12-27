import test from "node:test";
import assert from "node:assert/strict";
import {filters,group,status,active,summary} from "../src/pages/testStatus.js";
const now=Date.parse("2026-12-01T12:00:00Z");
const at=ms=>new Date(now+ms).toISOString();
const paper=(state,extra={})=>({state,rows:[],...extra});
test("availability changes at exact boundaries without rewriting state",()=>{
 const t=paper("published",{opens:at(-1),closes:at(1)});
 assert.equal(status(t,now-2),"scheduled");
 assert.equal(status(t,now-1),"published");
 assert.equal(status(t,now+1),"expired");
 assert.equal(group(t,now+1),"archived");
 assert.equal(t.state,"published");
 for(const state of ["archived","draft"])assert.equal(status({...t,state},now+1),state);
});
test("five filters and five metrics keep ongoing attempts independent of availability",()=>{
 const expired=paper("published",{closes:at(0),rows:[
  {status:"in_progress",endsAt:at(5000)},{status:"in_progress",endsAt:at(0)},{status:"submitted",endsAt:at(5000)}
 ]});
 const tests=[expired,paper("archived"),paper("published"),paper("published",{opens:at(5)}),paper("draft")];
 assert.deepEqual(Object.values(filters),["All Tests","Published","Drafts","Scheduled","Archived"]);
 assert.equal(tests.filter(t=>group(t,now)==="archived").length,2);
 assert.deepEqual(summary(tests,now),{"Total Tests":5,Published:1,Drafts:1,Scheduled:1,"Live Attempts":1});
 assert.equal(active(expired,now+5000).length,0);
});
