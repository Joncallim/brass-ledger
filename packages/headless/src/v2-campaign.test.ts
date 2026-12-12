import assert from "node:assert/strict";
import test from "node:test";
import { resolveKestrelContent } from "@brass-ledger/content";
import { type V2CampaignWindow, v2CampaignWindowSchema } from "@brass-ledger/shared";
import { initializeV2RavellanState, v2FinalSessionDigest, v2StateHash } from "@brass-ledger/sim";
import { replayKestrelCampaign, runKestrelCampaign } from "./v2-campaign";

const content = resolveKestrelContent();
const intent = {
  mainPriority: "ravellan-understanding", redLine: "civilian-shipping",
  toleratedCost: "weaker-deterrence", defaultStyle: "partner-consultation",
} as const;
const delegate = (window: V2CampaignWindow) => window.kind === "confrontation" ? { route: window.routes[0] }
  : { dispositions: window.issues.map(({ id }) => ({ issueId: id, kind: "delegate" })) };

test("each opening completes deterministically and replay reconstructs the original six public briefings", async () => {
  const seeds = new Map<string, string>();
  const { identity } = resolveKestrelContent();
  for (let i = 0; seeds.size < 3; i++) {
    const seed = `campaign-${i}`;
    seeds.set(initializeV2RavellanState({ rulesetId: identity.ruleset, scenarioId: identity.scenarioId, campaignSeed: seed }).posture, seed);
  }
  for (const seed of seeds.values()) {
    const exposed: V2CampaignWindow[] = [];
    const run = await runKestrelCampaign({ content, intent, seed, provider(window) {
      assert.deepEqual(v2CampaignWindowSchema.parse(window), window);
      assert.doesNotMatch(JSON.stringify(window), /"ravellan"|"posture"|"initialState"|"actionLedger"|"basisPattern"|"supportingInstanceIds"|"origin"|"matchedPolicyRowId"|genuine_preparation|coercive_feint|attempt_seizure/);
      exposed.push(window);
      return delegate(window);
    } });
    assert.equal(run.windows.length, 6);
    assert.equal(run.session.actionLedger.at(-1)?.kind, "terminal-response");
    assert.deepEqual(run.windows, exposed);
    assert.deepEqual(run.debrief.whatHqBelieved, exposed.map(({ brief }) => brief));
    assert.equal(run.debrief.whatActuallyHappened.length, 6);
    assert.deepEqual(replayKestrelCampaign(JSON.parse(JSON.stringify(run.session)), content), run);
    assert.deepEqual(await runKestrelCampaign({ content, intent, seed, provider: delegate }), run);
    const targets = run.session.state.latticeTasks;
    assert.ok(targets?.length === 2 && targets[0].target !== targets[1].target);
  }
});

test("final classification cannot be changed by recomputing its state and archive digests", async () => {
  const run = await runKestrelCampaign({ content, intent, seed: "terminal-tamper", provider: delegate });
  const archive = structuredClone(run.session);
  const last = archive.actionLedger.at(-1);
  assert.ok(last?.kind === "terminal-response" && last.postState.terminal);
  last.postState.terminal.beaconHeld = !last.postState.terminal.beaconHeld;
  last.postStateHash = v2StateHash(last.postState);
  archive.state = last.postState;
  archive.finalStateDigest = v2FinalSessionDigest(archive);
  assert.throws(() => replayKestrelCampaign(archive, content), /authoritative re-execution/);
});

test("invalid orders stop at that window and a caller cannot inject campaign truth", async () => {
  const visited: number[] = [];
  await assert.rejects(runKestrelCampaign({
    content, intent, seed: "bad-command", provider(window) {
      visited.push(window.cycle);
      return window.cycle === 2 ? { ...delegate(window), campaign: { reserve: "fresh" } } : delegate(window);
    },
  }), /Turn 2 could not accept the order/);
  assert.deepEqual(visited, [1, 2]);
  await assert.rejects(runKestrelCampaign({
    content, intent, seed: "bad-route", provider: (window) => window.kind === "confrontation" ? { route: "invented-route" } : delegate(window),
  }), /Turn 6 could not accept the order/);
});

test("the runner rejects an unresolved model and replay rejects another authored identity", async () => {
  await assert.rejects(runKestrelCampaign({ content: { ...content }, intent, seed: "copy", provider: delegate }), /trusted resolved/);
  const run = await runKestrelCampaign({ content, intent, seed: "trusted-bundle", provider: delegate });
  assert.throws(() => replayKestrelCampaign(run.session, resolveKestrelContent("repair-only")), /live registry/);
});
