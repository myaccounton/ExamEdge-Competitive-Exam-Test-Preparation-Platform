import { execFileSync } from "node:child_process";

if (process.env.RENDER === "true" && !process.env.ML_SERVICE_URL) {
  execFileSync("bash", ["scripts/render-build.sh"], { stdio: "inherit" });
}
