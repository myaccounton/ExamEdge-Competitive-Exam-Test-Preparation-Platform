import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  if(mode==="production"){
    const api=(env.VITE_API_URL||env.VITE_API_BASE_URL||"").trim();
    if(api && api!=="/api" && (!URL.canParse(api)||new URL(api).protocol!=="https:"||new URL(api).origin!==api.replace(/\/$/,"")))
      throw new Error("Use an HTTPS API origin or set VITE_API_URL=/api for same-origin builds.");
  }
  const backendTarget = env.VITE_DEV_BACKEND_URL || "http://127.0.0.1:4001";

  return {
    plugins: [react()],
    server: {
      port: 5173,
      historyApiFallback: true,
      proxy: {
        "/api": { target: backendTarget, changeOrigin: true },
        "/auth": { target: backendTarget, changeOrigin: true },
        "/tests": { target: backendTarget, changeOrigin: true },
        "/analytics": {
          target: backendTarget,
          changeOrigin: true,
          bypass(req) {
            if (req.headers.accept?.includes("text/html")) return "/index.html";
          },
        },
        "/ai": { target: backendTarget, changeOrigin: true },
      },
    },
  };
});

