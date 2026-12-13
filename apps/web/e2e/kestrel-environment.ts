import type { FullConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import path from "node:path";

// Playwright reloads the config in each worker. Pass the runner's actual scratch
// directory to the worker, without exposing a seed or fixture route in the app.
export default function setup(config: FullConfig) {
  const directory = config.webServer?.env?.BRASS_LEDGER_SAVE_DIR;
  if (!directory || path.dirname(directory) !== path.resolve(tmpdir()) || !/^brass-ledger-e2e-\w{6}$/.test(path.basename(directory))) {
    throw new Error("Kestrel fixtures require the isolated Playwright save directory.");
  }
  process.env.KESTREL_PLAYWRIGHT_TEMP = directory;
}
