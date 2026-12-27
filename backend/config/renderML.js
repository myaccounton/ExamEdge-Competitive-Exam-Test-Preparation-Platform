import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { mlFetch } from "./mlGateway.js";

// Only the Express gateway is public. Rotate the private key at every boot.
export async function startRenderML() {
  process.env.ML_SERVICE_KEY = randomBytes(36).toString("hex");
  process.env.ML_SERVICE_URL = "http://127.0.0.1:8017";
  const { PATH, HOME, MONGO_URI, ML_SERVICE_KEY } = process.env;
  const worker = spawn(".ml-venv/bin/python", [
    "-m", "uvicorn", "service:app", "--app-dir", ".ml-app",
    "--host", "127.0.0.1", "--port", "8017", "--no-access-log"
  ], {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    env: { PATH, HOME, MONGO_URI, ML_SERVICE_KEY,
      OPENBLAS_NUM_THREADS:"1", MKL_NUM_THREADS:"1", OMP_NUM_THREADS:"1" },
    stdio: ["ignore", "inherit", "inherit"]
  });
  process.once("exit", () => worker.kill());
  worker.once("error", () => { console.error("ML launch failed"); process.exit(1); });
  worker.once("exit", () => { console.error("ML worker stopped"); process.exit(1); });
  for (let i = 0; i < 90; i++) {
    try {
      const response = await mlFetch("health","GET",3000);
      if (response.ok && (await response.json()).ok) {
        console.log("Private prediction service ready");
        return;
      }
    } catch { /* Python imports and Atlas connection still warming up. */ }
    await delay(500);
  }
  throw new Error("ML startup timed out");
}
