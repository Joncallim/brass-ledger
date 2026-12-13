import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import Fastify from "fastify";
import { resolveKestrelContent } from "@brass-ledger/content";
import { replayKestrelCampaign } from "@brass-ledger/headless";
import { createFileSystemSaveStore, createKestrelSaveStore } from "@brass-ledger/save-store";
import {
  kestrelSessionViewSchema, type KestrelSessionView, type V2CampaignWindow,
} from "@brass-ledger/shared";
import { registerKestrel } from "./kestrel";

const intent = {
  mainPriority: "beacon-security", redLine: "partner-consultation", toleratedCost: "reserve-strain", defaultStyle: "quiet-preparation",
};
const prefix = "/api/kestrel";
async function host(directory: string, seed = "crosswind-ledger-31") {
  const app = Fastify();
  await app.register(registerKestrel, { prefix, directory, newSeed: () => seed });
  const post = (url: string, payload: Record<string, unknown>) => app.inject({ method: "POST", url: prefix + url, payload });
  const read = (id: string) => app.inject({ url: prefix + "/sessions/" + id });
  const start = async () => {
    const result = await post("/sessions", { intent });
    assert.equal(result.statusCode, 200, result.body.slice(0, 150));
    assert.equal(result.headers["cache-control"], "no-store");
    return kestrelSessionViewSchema.parse(result.json());
  };
  return { app, start, post, read };
}
function orders(view: KestrelSessionView, changes: string[] = []) {
  const window = view.play.windows.at(-1)!;
  const authority = { expectedRevision: view.play.revision, cycle: window.cycle };
  if (window.kind === "confrontation") return { ...authority, route: window.routes[0] };
  return {
    ...authority, dispositions: window.issues.map((issue) => {
      const pick = issue.orders.find(({ id }) => changes.includes(id) && id !== issue.recommendedOrderId);
      return pick ? { issueId: issue.id, kind: "intervene", orderId: pick.id } : { issueId: issue.id, kind: "delegate" };
    }),
  };
}

test("two servers can resume the same game, but only one writer wins each revision", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "kestrel-servers-"));
  const a = await host(dir);
  const b = await host(dir);
  t.after(async () => { await a.app.close(); await b.app.close(); await rm(dir, { recursive: true, force: true }); });
  const first = await a.start();
  const url = "/sessions/" + first.id;
  const normal = orders(first);
  const changed = orders(first, ["protect-lattice-c1"]);
  const { statusCode, body } = await a.post(url + "/review", normal);
  assert.equal(statusCode, 200);
  assert.match(body, /last chance/);
  assert.deepEqual((await b.read(first.id)).json(), first);
  const responses = await Promise.all([a.post(url + "/orders", normal), b.post(url + "/orders", changed)]);
  assert.deepEqual(responses.map(({ statusCode }) => statusCode).sort(), [200, 409]);
  const winner = responses.find((r) => r.statusCode === 200)!.json();
  assert.equal(winner.play.revision, 4);
  assert.equal((await b.post(url + "/review", normal)).statusCode, 409);
  assert.deepEqual((await a.read(first.id)).json(), winner);
  assert.deepEqual(await createFileSystemSaveStore(dir).listRecords(), []);
  assert.deepEqual(await readdir(path.join(dir, "kestrel")), [first.id + ".json"]);
  const store = createKestrelSaveStore(dir);
  await assert.rejects(store.read("../outside"), /valid campaign id/);
  const saved = path.join(dir, "kestrel", first.id + ".json");
  const data = JSON.parse(await readFile(saved, "utf8"));
  data.session.state.ravellan.preparation = "none";
  data.session.finalStateDigest = "0".repeat(64);
  await writeFile(saved, JSON.stringify(data));
  const rejected = await b.read(first.id);
  assert.equal(rejected.statusCode, 409);
  assert.doesNotMatch(rejected.body, /preparation|hash|digest|ledger|seed|initialState/i);
});

test("the API validates whole orders, rejects client truth, protects history until the finale and replays CLI files", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "kestrel-transport-"));
  const client = await host(dir);
  t.after(async () => { await client.app.close(); await rm(dir, { recursive: true, force: true }); });
  const { app, post, read } = client;
  assert.equal((await post("/sessions", { intent, seed: "override" })).statusCode, 400);
  let view = await client.start();
  const url = "/sessions/" + view.id;
  const history: V2CampaignWindow[] = [];
  for (const cycle of [1, 2, 3, 4, 5, 6]) {
    const window = view.play.windows.at(-1)!;
    assert.equal(window.cycle, cycle);
    assert.equal(view.play.debrief, null);
    assert.deepEqual(view.play.windows.slice(0, -1), history);
    assert.doesNotMatch(JSON.stringify(view), /actionLedger|initialState|finalStateDigest|postRevision|publicCaseBasis|supportingInstanceIds|genuine_preparation|coercive_feint|probe_shipping|matchedPolicyRowId|definitionId|whatActuallyHappened|crosswind-ledger/);
    assert.equal((await app.inject({ url: prefix + url + "/export" })).statusCode, 409);
    const draft = orders(view, ["formal-consultation-agreement", "protect-lattice-c1", "protect-lattice-c2", "protect-lattice-c3"]);
    for (const invalid of [{ ...draft, postState: {} }, { ...draft, expectedRevision: undefined }, { ...draft, finalOrders: [] }]) {
      assert.equal((await post(url + "/orders", invalid)).statusCode, 400);
    }
    if (cycle === 5) {
      const invalid = orders(view, ["act-then-inform"]);
      const preview = await post(url + "/review", invalid);
      assert.equal(preview.json().valid, false);
      const blocked = await post(url + "/orders", invalid);
      assert.equal(blocked.statusCode, 422);
      assert.equal(blocked.json().error, preview.json().message);
    }
    assert.deepEqual((await read(view.id)).json(), view);
    history.push(window);
    const result = await post(url + "/orders", draft);
    assert.equal(result.statusCode, 200, result.body.slice(0, 150));
    view = kestrelSessionViewSchema.parse(result.json());
  }
  assert.deepEqual(view.play.debrief?.whatHqBelieved, history.map(({ brief }) => brief));
  assert.equal(view.play.debrief?.whatActuallyHappened.length, 6);
  const raw = (await app.inject({ url: prefix + url + "/export" })).json();
  assert.deepEqual(replayKestrelCampaign(raw, resolveKestrelContent()).debrief, view.play.debrief);
  const imported = (await post("/replays", raw)).json();
  assert.notEqual(imported.id, view.id);
  assert.deepEqual(imported.play, view.play);
  const old = structuredClone(raw);
  old.identity.rulesetVersion = "0.7.0-prototype";
  const corrupt = structuredClone(raw);
  corrupt.actionLedger[1].decision.nextPosture = "forged";
  const unfinished = await createKestrelSaveStore(dir).read((await client.start()).id);
  for (const file of [old, corrupt, unfinished, { ...raw, unknown: "field" }]) {
    const result = await post("/replays", file);
    assert.equal(result.statusCode, 400);
    assert.doesNotMatch(result.body, /nextPosture|forged|standingIntent|actionLedger/);
  }
  assert.deepEqual((await read(view.id)).json(), view);
  assert.equal((await readdir(path.join(dir, "kestrel"))).length, 3);
});

test("different private openings leave the initial player view identical", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "kestrel-private-"));
  const a = await host(dir, "kestrel-proof-0");
  const b = await host(dir, "kestrel-proof-2");
  t.after(async () => { await a.app.close(); await b.app.close(); await rm(dir, { recursive: true, force: true }); });
  const first = await a.start();
  const second = await b.start();
  const store = createKestrelSaveStore(dir);
  assert.notEqual((await store.read(first.id)).state.ravellan.posture, (await store.read(second.id)).state.ravellan.posture);
  assert.deepEqual(first.play, second.play);
});
