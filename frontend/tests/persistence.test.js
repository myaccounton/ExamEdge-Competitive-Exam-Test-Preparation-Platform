import test from "node:test";
import assert from "node:assert/strict";
import { createSaveQueue, saveEvents, saveBackup } from "../src/utils/examPersistence.js";

test("interval saves coalesce; section switch waits for the new revision", async () => {
  const queue = createSaveQueue();
  const revisions = [];
  let revision = 0;
  const save = async () => {
    revisions.push(revision);
    await new Promise(resolve => setImmediate(resolve));
    revision++;
  };
  await Promise.all([queue(save,true),queue(save,true),queue(save)]);
  assert.deepEqual(revisions,[0,1]);
});

test("failed autosave retains both queues; success only acknowledges sent events", async () => {
  const queue = createSaveQueue();
  const cheats = [1], network = [2];
  const send = fn => queue(() => saveEvents(cheats,network,fn));
  await assert.rejects(send(async () => { throw new Error("offline"); }));
  await send(async payload => {
    cheats.push(3);
    network.push(4);
    assert.deepEqual(payload,{cheatEvents:[1],networkEvents:[2]});
  });
  assert.deepEqual(cheats,[3]);
  assert.deepEqual(network,[4]);
});

test("storage failure is nonfatal",t=>{
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{setItem(){throw new Error("quota");}}});
  t.after(()=>delete globalThis.localStorage);
  assert.equal(saveBackup("test",{}),false);
});
