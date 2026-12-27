function resolveApiBase() {
  const raw = String(import.meta.env?.VITE_API_URL || import.meta.env?.VITE_API_BASE_URL || "").trim();
  if (raw && raw !== "undefined") {
    let base = raw.replace(/\/$/, "");
    if (/\/api$/i.test(base)) base = base.replace(/\/api$/i, "");
    return base;
  }
  if (import.meta.env?.DEV) return "";
  return ""; // Production defaults to the same origin.
}

const API_URL = resolveApiBase();

const refreshRequests = new Map();
// A request started before a successful rotation can receive its 401 later.
// Share the rotation result with those callers, not with another login.
let generation = {};

async function doFetch(path, { method = "GET", token = "", body, signal } = {}) {
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  return fetch(`${API_URL}${path}`, {
    method,
    signal,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body != null && !isFormData ? { "Content-Type": "application/json" } : {})
    },
    credentials: "include",
    body: isFormData ? body : body !== undefined && body !== null ? JSON.stringify(body) : undefined
  });
}

function requestError(message, status, code) {
  return Object.assign(new Error(message), { status, code });
}

async function readJsonSafe(res) {
  if (res.status === 204 || res.status === 205) return {};
  try {
    return await res.json();
  } catch (error) {
    if (error.name !== "SyntaxError") throw error;
    if (!res.ok) return { ok: false, message: "Request failed (" + res.status + ")" };
    throw requestError("Expected a JSON response", res.status, "INVALID_RESPONSE");
  }
}

function expired() {
  return requestError("Session expired. Please login again.", 401, "SESSION_EXPIRED");
}

async function rotateSession(refreshToken) {
  const res = await doFetch("/auth/refresh", { method: "POST", body: { refreshToken } });
  const data = await readJsonSafe(res);
  // Logout or an account switch must win over a delayed response.
  if (localStorage.getItem("examedge_refresh") !== refreshToken) throw expired();
  if (res.status === 401 || res.status === 403) {
    localStorage.removeItem("examedge_access");
    localStorage.removeItem("examedge_refresh");
    throw expired();
  }
  if (!res.ok || data?.ok === false || !data?.accessToken) {
    throw requestError(data?.message || "Unable to refresh session", res.status, "REFRESH_FAILED");
  }
  generation.next = { previous: refreshToken, access: data.accessToken };
  generation = {};
  localStorage.setItem("examedge_access", data.accessToken);
  if (data.refreshToken) localStorage.setItem("examedge_refresh", data.refreshToken);
  return data.accessToken;
}

function refreshAccessToken(refreshToken) {
  if (!refreshRequests.has(refreshToken)) {
    // One caller cancelling must not cancel another caller's refresh.
    const pending = rotateSession(refreshToken).finally(() => refreshRequests.delete(refreshToken));
    refreshRequests.set(refreshToken, pending);
  }
  return refreshRequests.get(refreshToken);
}

export async function apiFetch(path, { method = "GET", token = "", body, allowOkFalse = false, signal, responseType = 'json' } = {}) {
  const publicAuth = /^\/(?:api\/)?auth\/(login|register|refresh|logout)(?:[/?]|$)/.test(path);
  const initialToken = publicAuth ? "" : localStorage.getItem("examedge_access") || token || "";
  const refreshToken = localStorage.getItem("examedge_refresh");
  const started = generation;
  const send = access => doFetch(path, { method, token: access, body, signal });
  let res = await send(initialToken);
  if (res.status === 401 && initialToken) {
    signal?.throwIfAborted();
    const rotated = started.next?.previous === refreshToken ? started.next.access : null;
    if (!refreshToken || (!rotated && localStorage.getItem("examedge_refresh") !== refreshToken)) {
      throw expired();
    }
    const refreshed = rotated || await refreshAccessToken(refreshToken);
    signal?.throwIfAborted();
    if (localStorage.getItem("examedge_access") !== refreshed) throw expired();
    res = await send(refreshed);
  }
  if (res.ok && responseType === "pdf") {
    const blob = await res.blob();
    if ((await blob.slice(0,5).text()) !== "%PDF-" || !(await blob.slice(-1024).text()).includes("%%EOF")) {
      throw requestError("The report was incomplete or invalid. Please retry.", res.status, "INVALID_PDF");
    }
    return blob;
  }
  const data = await readJsonSafe(res);

  if ((!res.ok || data?.ok === false) && !allowOkFalse) {
    throw requestError(data?.message || "Request failed (" + res.status + ")", res.status, data?.code || "REQUEST_FAILED");
  }
  return data;
}

