// Keep the same local origin on each launch so saved browser pointers still work.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const host = "127.0.0.1";
const port = Number(process.env.PORT || 4318);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Choose a valid local port.");
const origin = "http://" + host + ":" + port;
const url = origin + "/kestrel/";
process.env.BRASS_LEDGER_NO_LISTEN = "1";
process.env.BRASS_LEDGER_KESTREL_PLAYTEST = "1";
process.env.BRASS_LEDGER_WEB_DIST_DIR = fileURLToPath(new URL("./web/", import.meta.url));
process.env.CORS_ORIGINS = origin;

// The local server is the same authority used by the browser tests. Open the
// page only after our own listener is ready, never reuse an unknown service.
const { app } = await import("./server/index.js");
try {
  await app.listen({ host, port });
} catch (error) {
  if (error.code !== "EADDRINUSE") throw error;
  console.error("The local game port is busy. Close the other instance of Kestrel Strait before starting again.");
  process.exit(1);
}

console.log("\nKestrel Strait is ready. Open " + url);
console.log("Keep this window open while you play. Press Ctrl+C to stop the game.\n");
if (process.env.BRASS_LEDGER_NO_OPEN !== "1" && !process.argv.includes("--no-open")) {
  const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer.exe" : "xdg-open";
  const child = spawn(opener, [url], { detached: true, stdio: "ignore", windowsHide: true });
  child.once("error", () => console.warn("Open the game in your browser at " + url));
  child.unref();
}

let closing = false;
async function stop() {
  if (closing) return;
  closing = true;
  await app.close();
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
