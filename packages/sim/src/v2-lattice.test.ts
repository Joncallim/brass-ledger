import assert from "node:assert/strict";
import { test } from "node:test";
import { kestrelCollectionModel as model, kestrelCollectionModelDigest, kestrelHqBeliefModelDigest, v2EvidenceDefinitionMap } from "@brass-ledger/content";
import {
  canonicalV2Json,
  type V2AgendaIssue,
  type V2LatticeTarget,
  type V2RavellanPosture,
  type V2Session,
  type V2StandingIntent,
  v2CurrentRulesetVersion,
  v2OpeningCampaignRecords,
} from "@brass-ledger/shared";
import {
  createV2CommandSetLedgerEntry,
  createV2IntentDeclarationLedgerEntry,
  createV2RavellanDecisionLedgerEntry,
  validateV2ReplayAndCreateContext,
  v2FinalSessionDigest,
  v2InitialStateDigest,
  v2Sha256,
  v2StateHash,
} from "./v2";
import { deriveV2BaseHqBeliefAtCycle } from "./v2-hq-belief";
import { collectionResultAt, getV2LatticeTargets } from "./v2-lattice";
import { createLiveProjectionContext } from "./v2-hq-verified-context";

const landing = "landing-force-staging";
const auxiliary = "auxiliary-tasking";
const sequence = "operational-sequence";

function fixture(priority: V2StandingIntent["mainPriority"] = "beacon-security", miss?: 1 | 2 | 3, posture: V2RavellanPosture = "genuine_preparation", focus = false) {
  const identity = { ruleset: "v2" as const, rulesetVersion: v2CurrentRulesetVersion, scenarioId: "kestrel-strait", contentVersion: "test", contentDigest: "1".repeat(64) };
  const initialState: V2Session["state"] = {
    cycle: 1, seed: "collection", standingIntent: null, campaign: v2OpeningCampaignRecords,
    ravellan: { posture, preparation: posture === "genuine_preparation" ? "developing" : "none", observations: [] },
  };
  const initialStateDigest = v2InitialStateDigest(identity, initialState);
  const actionLedger: V2Session["actionLedger"] = [];
  let state = initialState;
  const push = (entry: V2Session["actionLedger"][number]) => { actionLedger.push(entry); state = entry.postState; };
  const agenda = (current: Pick<V2Session["state"], "cycle"> & { campaign: Pick<V2Session["state"]["campaign"], "latticeInvestment"> }): V2AgendaIssue[] => {
    const cycle = current.cycle;
    if (cycle === 4 && miss !== undefined) return [{
      id: "liaison", responsibleOfficer: "intelligence", recommendedOrderId: "do-not-request-liaison",
      authoredOrders: [{ id: "do-not-request-liaison" }, { id: "request-partner-liaison" }], mayDefer: false,
    }];
    if (cycle <= 3 && current.campaign.latticeInvestment.state === "on-track") return [{
      id: "lattice", responsibleOfficer: "intelligence", recommendedOrderId: `protect-lattice-c${cycle}`,
      authoredOrders: [{ id: `protect-lattice-c${cycle}` }, { id: `leave-lattice-unprotected-c${cycle}` }], mayDefer: true,
    }, ...(cycle === 3 && focus ? [{
      id: "focus", responsibleOfficer: "intelligence" as const, recommendedOrderId: "focus-staging-collection",
      authoredOrders: [{ id: "focus-staging-collection" }, { id: "routine-intel" }], mayDefer: false,
    }] : [])];
    return [{ id: "routine", responsibleOfficer: "operations", recommendedOrderId: "routine-watch",
      authoredOrders: [{ id: "routine-watch" }, { id: "change-watch" }], mayDefer: false }];
  };
  const intent: V2StandingIntent = { mainPriority: priority, redLine: "civilian-shipping", toleratedCost: "political-friction", defaultStyle: "quiet-preparation" };
  push(createV2IntentDeclarationLedgerEntry(state, 0, { cycle: 1, expectedRevision: 0, intent }));

  function command(target?: V2LatticeTarget | null, requestLiaison = false) {
    const issues = agenda(state);
    const dispositions = issues.map(({ id }) => id === "liaison" && requestLiaison
      ? { issueId: id, kind: "intervene", orderId: "request-partner-liaison" }
      : { issueId: id, kind: state.cycle === miss ? "defer" : "delegate" });
    const entry = createV2CommandSetLedgerEntry(state, actionLedger.length, issues, {
      cycle: state.cycle, expectedRevision: actionLedger.length, dispositions,
      ...(target === undefined ? {} : { latticeTargetOverride: target }),
    }, { history: { initialState, initialStateDigest, actionLedger }, collectionModel: model });
    push(entry);
    return entry;
  }

  const decide = () => push(createV2RavellanDecisionLedgerEntry(state, actionLedger.length));
  for (let c = 1; c <= 3; c += 1) {
    decide();
    command();
  }
  const snapshot = (): V2Session => {
    const data = { id: "lattice-test", campaignId: "kestrel-strait", revision: actionLedger.length, identity, initialState, initialStateDigest,
      state, actionLedger: [...actionLedger], updatedAt: "2026-12-10T00:00:00.000Z" };
    return { ...data, finalStateDigest: v2FinalSessionDigest(data) };
  };
  const context = (cycle: number, raw: unknown = snapshot()) =>
    validateV2ReplayAndCreateContext(raw, identity, cycle, agenda, undefined, model).context;
  const belief = (cycle: number) => deriveV2BaseHqBeliefAtCycle(context(cycle), cycle, v2EvidenceDefinitionMap, kestrelHqBeliefModelDigest(), model);
  return { decide, command, snapshot, context, belief, targets: () => getV2LatticeTargets(state, model) };
}

test("priority defaults and all six distinct ordered target pairs resolve at zero intervention cost", () => {
  for (const [priority, expected] of [
    ["beacon-security", [landing, sequence, auxiliary]],
    ["partner-cooperation", [sequence, auxiliary, landing]],
    ["ravellan-understanding", [auxiliary, sequence, landing]],
  ] as const) {
    for (const first of expected) {
      const run = fixture(priority);
      assert.deepEqual(run.targets(), expected);
      run.decide();
      assert.equal(run.command(first === expected[0] ? null : first).postState.latticeTasks?.at(-1)?.target, first);
      run.decide();
      assert.throws(() => run.command(first), /unused Lattice target/);
      const second = run.command();
      assert.equal(second.postState.latticeTasks?.at(-1)?.target, expected.find((item) => item !== first));
      assert.equal(second.interventionCost, 0);
      run.decide();
      run.context(6);
      assert.throws(() => run.command(landing), /current cycle/);
    }
  }
  const targets = [landing, auxiliary, sequence] as const;
  for (const first of targets) {
    for (const second of targets.filter((target) => target !== first)) {
      const run = fixture();
      run.decide();
      assert.equal(run.command(first).postState.latticeTasks?.at(-1)?.target, first);
      run.decide();
      assert.equal(run.command(second).postState.latticeTasks?.at(-1)?.target, second);
      run.context(5);
    }
  }
});

test("every missed window rules out tasks and allows only the authored C4 liaison fallback", () => {
  for (const miss of [1, 2, 3] as const) {
    const run = fixture("beacon-security", miss);
    assert.deepEqual(run.snapshot().state.campaign.latticeInvestment, { state: "unreachable", missedAtCycle: miss });
    assert.deepEqual(run.targets(), []);
    run.decide();
    assert.throws(() => run.command(landing), /no task/);
    const entry = run.command(undefined, true);
    assert.equal(entry.interventionCost, 1);
    assert.equal(entry.postState.campaign.liaisonObligation, "active");
    run.decide();
    const result = collectionResultAt(run.context(5), 5, model);
    assert.equal(result?.origin.kind, "liaison");
    assert.equal(result?.definitionId, "liaison-auxiliary-unclear");
  }
});

test("results arrive only after the due decision and bind exclusively to the consumed normal cuts", () => {
  const run = fixture();
  run.decide();
  run.command(landing);
  assert.deepEqual(run.belief(5), { kind: "not-ready", cycle: 5, reason: "ravellan-decision-missing" });
  run.decide();
  const landingResult = collectionResultAt(run.context(5), 5, model);
  assert.equal(landingResult?.definitionId, "lattice-landing-concentration");
  assert.deepEqual(landingResult?.origin.observationEntries.map((entry) => entry.cycle), [5]);
  const belief = run.belief(5);
  assert.equal(belief.kind === "ready" && belief.snapshot.warning.state, "usable");
  run.command(sequence);
  assert.equal(collectionResultAt(run.context(6), 6, model), null);
  run.decide();
  const sequenceResult = collectionResultAt(run.context(6), 6, model);
  assert.equal(sequenceResult?.origin.triggerEntry.cycle, 5);
  assert.deepEqual(sequenceResult?.origin.observationEntries.map((entry) => entry.cycle), [4, 5]);
  assert.equal(kestrelCollectionModelDigest, v2Sha256(model));
});

test("replay rejects missing or substituted target evidence and rejects the predecessor version", () => {
  const run = fixture();
  run.decide();
  run.command();
  for (const target of [undefined, sequence] as const) {
    const save = structuredClone(run.snapshot());
    const entry = save.actionLedger.at(-1);
    assert.ok(entry?.kind === "command-set");
    if (target === undefined) delete entry.postState.latticeTasks;
    else entry.postState.latticeTasks = [{ cycle: 4, target }];
    entry.postStateHash = v2StateHash(entry.postState);
    save.state = entry.postState;
    save.finalStateDigest = v2FinalSessionDigest(save);
    assert.throws(() => run.context(5, save), /authoritative re-execution/);
  }
  const predecessor = JSON.parse(canonicalV2Json(run.snapshot()));
  for (const version of ["0.5.0-prototype", "0.6.0-prototype", "0.7.0-prototype"]) {
    predecessor.identity.rulesetVersion = version;
    assert.throws(() => run.context(5, predecessor),
      (error: unknown) => error instanceof Error && error.message.includes(v2CurrentRulesetVersion));
  }
});

test("focused collection keeps landing available and a later landing result refreshes warning", () => {
  const run = fixture("beacon-security", undefined, "genuine_preparation", true);
  run.decide();
  const c4 = run.belief(4);
  assert.equal(c4.kind === "ready" && c4.snapshot.warning.state, "usable");
  assert.ok(run.targets().includes(landing));
  run.command(sequence);
  run.decide();
  run.command(landing);
  run.decide();
  const c6 = run.belief(6);
  assert.equal(c6.kind === "ready" && c6.snapshot.warning.state, "usable");
  assert.equal(c6.kind === "ready" && c6.snapshot.delta.warningChange, "refreshed");
});

test("a collection command cannot precede the current decision or carry client result semantics", () => {
  const run = fixture();
  assert.throws(() => run.command(), /require the current normal Ravellan decision/);
  run.decide();
  run.command();
  const forged = structuredClone(run.snapshot());
  Object.assign(forged.actionLedger.at(-1)!, { resultDefinitionId: "lattice-landing-dispersed" });
  forged.finalStateDigest = v2FinalSessionDigest(forged);
  assert.throws(() => run.context(5, forged), /resultDefinitionId/);
});

test("same-revision prefixes from different C4 targets cannot be interchanged", () => {
  const left = fixture();
  const right = fixture();
  for (const [run, target] of [[left, landing], [right, auxiliary]] as const) {
    run.decide();
    run.command(target);
    run.decide();
  }
  const current = left.snapshot();
  const swapped = right.snapshot();
  assert.equal(current.revision, swapped.revision);
  assert.throws(() => createV2CommandSetLedgerEntry(current.state, current.revision, [{
    id: "watch", responsibleOfficer: "operations", recommendedOrderId: "wait",
    authoredOrders: [{ id: "wait" }, { id: "watch" }], mayDefer: false,
  }], { cycle: 5, expectedRevision: current.revision, dispositions: [{ issueId: "watch", kind: "delegate" }] }, {
    history: swapped, collectionModel: model,
  }), /full validated ledger prefix/);
});

test("a focused warning expires before C6 if collection did not refresh it", () => {
  const run = fixture("beacon-security", undefined, "genuine_preparation", true);
  run.decide();
  run.command(sequence);
  run.decide();
  run.command(auxiliary);
  run.decide();
  const c6 = run.belief(6);
  assert.equal(c6.kind === "ready" && c6.snapshot.warning.state, "none");
  assert.equal(c6.kind === "ready" && c6.snapshot.delta.warningChange, "lost-stale");
  assert.equal(c6.kind === "ready" && c6.snapshot.delta.staleForWarningInstanceIds.length, 1);
});

test("the production producer distinguishes every authored fact branch without reading posture", () => {
  type Decision = Extract<V2Session["actionLedger"][number], { kind: "ravellan-decision" }>["decision"];
  const branches = [
    [landing, "none", "probe_shipping", "probe_shipping", "lattice-landing-dispersed"],
    [landing, "developing", "probe_shipping", "seed_deception", "lattice-landing-concentration"],
    [landing, "ready", "probe_shipping", "pause_consolidate", "lattice-landing-concentration"],
    [auxiliary, "none", "probe_shipping", "probe_shipping", "lattice-auxiliary-coercive"],
    [auxiliary, "none", "probe_shipping", "seed_deception", "lattice-auxiliary-coercive"],
    [auxiliary, "none", "probe_shipping", "pause_consolidate", "lattice-auxiliary-mixed"],
    [auxiliary, "developing", "probe_shipping", "probe_shipping", "lattice-auxiliary-mixed"],
    [sequence, "ready", "prepare_beacon_seizure", "prepare_beacon_seizure", "lattice-sync-preparation-sequence"],
    [sequence, "ready", "prepare_beacon_seizure", "probe_shipping", "lattice-sync-preparation-signal"],
    [sequence, "none", "pause_consolidate", "seed_deception", "lattice-sync-coercive-sequence"],
    [sequence, "none", "pause_consolidate", "pause_consolidate", "lattice-sync-partial"],
  ] as const satisfies readonly (readonly [V2LatticeTarget, Decision["nextPreparation"], Decision["action"], Decision["action"], string])[];
  for (const [target, preparation, c4, c5, expected] of branches) {
    const run = fixture();
    run.decide();
    run.command(target);
    run.decide();
    const variants = (["testing", "genuine_preparation", "coercive_feint"] as const).map((posture) => {
      // Isolate the extractor from policy. Keep reference IDs and all authorised
      // facts fixed while varying posture; fixture variants are not imported.
      const session = structuredClone(run.snapshot());
      for (const entry of session.actionLedger) {
        if (entry.kind !== "ravellan-decision" || (entry.cycle !== 4 && entry.cycle !== 5)) continue;
        entry.decision = { ...entry.decision, nextPosture: posture, nextPreparation: preparation, action: entry.cycle === 4 ? c4 : c5 };
      }
      return collectionResultAt(createLiveProjectionContext(session, 5), 5, model);
    });
    assert.equal(variants[0]?.definitionId, expected);
    assert.deepEqual(variants, [variants[0], variants[0], variants[0]]);
  }
});
