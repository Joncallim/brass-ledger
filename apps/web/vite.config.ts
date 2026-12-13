import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { stripAssetCrossorigin } from "./src/build/stripAssetCrossorigin";

const apiProxyTarget = process.env.VITE_API_PROXY_TARGET ?? "http://127.0.0.1:4000";

function stripAssetCrossoriginPlugin(): Plugin {
  return {
    name: "strip-asset-crossorigin",
    transformIndexHtml: {
      order: "post",
      handler: stripAssetCrossorigin,
    },
  };
}

// The internal playtest uses the screen-study artwork. Keep it out of the
// regular desktop distribution until human and asset review are complete.
export default defineConfig(({ mode }) => ({
  publicDir: mode === "desktop" ? false : "public",
  plugins: [react(), stripAssetCrossoriginPlugin()],
  build: {
    outDir: mode === "desktop" ? "dist/standard" : mode === "playtest" ? "dist/playtest" : "dist",
    rolldownOptions: {
      input: {
        ...(mode === "playtest" ? {} : { main: path.resolve(__dirname, "index.html") }),
        ...(mode === "desktop" ? {} : { kestrel: path.resolve(__dirname, "kestrel/index.html") }),
      },
    },
  },
  resolve: {
    alias: {
      "@brass-ledger/shared": path.resolve(__dirname, "../../packages/shared/src/index.ts"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  },
}));
