import test from "node:test";
import assert from "node:assert/strict";
import { readInstructions, startAfterAgreement } from "../src/utils/examStart.js";

for (const exam of ["JEE Main", "MHT-CET (PCM)"]) {
  for (const mode of ["mock", "practice"]) {
    test(exam + " " + mode + " only starts after agreement and confirmation", async () => {
      const calls = [];
      const request = async (path, options) => {
        calls.push([path, options]);
        return options.method === "POST" ? { testSessionId: "session" } : { test: { exam } };
      };
      const args = [request, "token", "paper", mode];
      const preview = await readInstructions(...args);
      assert.equal(preview.test.exam, exam);
      assert.equal(preview.testSession, undefined);
      await assert.rejects(startAfterAgreement(...args, false));
      assert.deepEqual(calls, [["/api/tests/paper", { token: "token" }]]);
      assert.equal(await startAfterAgreement(...args, true), "session");
      assert.equal(calls.length, 2);
      assert.equal(calls[1][0], mode === "mock" ? "/api/test-sessions/start" : "/api/personalized/start");
      assert.equal(calls[1][1].method, "POST");
      assert.equal(calls[1][1].body.testId, "paper");
    });
  }
}
test("returning to an active session does not restart it", async () => {
  const request = async path => {
    assert.equal(path, "/api/test-sessions/existing");
    return { testSession: { endTime: 123 } };
  };
  const args = [request, "token", "existing", null];
  assert.equal((await readInstructions(...args)).testSession.endTime, 123);
  assert.equal(await startAfterAgreement(...args, true), "existing");
});
