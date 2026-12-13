import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

test("the offline launcher serves the private campaign alone and cannot mutate the regular game's records", async (t) => {
  const temp = await mkdtemp(path.join(tmpdir(), "kestrel-private-host-"));
  const web = path.join(temp, "web");
  const saves = path.join(temp, "saves");
  await mkdir(path.join(web, "kestrel"), { recursive: true });
  await mkdir(saves);
  await writeFile(path.join(web, "kestrel/index.html"), "<title>Offline playtest</title>");
  await writeFile(path.join(saves, "regular.json"), "leave this record alone");
  t.after(() => rm(temp, { recursive: true, force: true }));
  process.env.BRASS_LEDGER_NO_LISTEN = "1";
  process.env.BRASS_LEDGER_KESTREL_PLAYTEST = "1";
  process.env.BRASS_LEDGER_SAVE_DIR = saves;
  process.env.BRASS_LEDGER_WEB_DIST_DIR = web;
  process.env.NODE_ENV = "test";
  const { app } = await import("./index");
  t.after(() => app.close());
  const root = await app.inject({ url: "/" });
  assert.equal(root.statusCode, 302);
  assert.equal(root.headers.location, "/kestrel/");
  for (const url of ["/kestrel", "/kestrel/", "/kestrel/index.html"]) {
    assert.equal((await app.inject({ url })).body, "<title>Offline playtest</title>");
  }
  for (const url of ["/api/health", "/api/kestrel/briefing"]) {
    assert.equal((await app.inject({ url })).statusCode, 200);
  }
  for (const url of ["/api/sessions?list", "/api/scenarios", "/api/scenario", "/api/sessions/regular/export"]) {
    assert.equal((await app.inject({ url })).statusCode, 404);
  }
  assert.equal((await app.inject({ method: "POST", url: "/api/sessions", payload: {} })).statusCode, 404);
  assert.equal((await app.inject({ method: "DELETE", url: "/api/sessions/regular" })).statusCode, 404);
  assert.deepEqual(await readdir(saves), ["regular.json"]);
});
