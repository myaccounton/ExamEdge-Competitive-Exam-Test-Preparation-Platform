export async function readInstructions(request, token, id, mode) {
  if (!mode) return request("/api/test-sessions/" + id, { token });
  const { test } = await request("/api/tests/" + id, { token });
  if (!test) throw new Error("Test details unavailable.");
  return { test: { ...test, practiceMode: mode === "practice" } };
}

export async function startAfterAgreement(request, token, id, mode, agreed) {
  if (!agreed) throw new Error("Accept the exam rules before starting.");
  if (!mode) return id; // Already timed session, e.g. following an exam redirect.
  const sessionId = crypto.randomUUID();
  const endpoint = mode === "practice" ? "/api/personalized/start" : "/api/test-sessions/start";
  const { testSessionId } = await request(endpoint, {
    method: "POST", token, body: { testId: id, sessionId }
  });
  if (!testSessionId) throw new Error("Missing exam session. Please retry.");
  try {
    localStorage.setItem("examedge_attempt_session_" + testSessionId, sessionId);
  } catch { /* Storage may be disabled. */ }
  return testSessionId;
}
