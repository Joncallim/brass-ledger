import assert from "node:assert/strict";
import test from "node:test";
import { resolveKestrelContent } from "@brass-ledger/content";
import { v2OpeningCampaignRecords, type V2LatticeTarget, type V2Session, type V2StandingIntent } from "@brass-ledger/shared";
import {
  createKestrelAgendaProvider, createV2IntentDeclarationLedgerEntry, createV2PublicCaseBasisProvider,
  createV2RavellanDecisionLedgerEntry, createV2VerifiedCommandSetLedgerEntry, deriveKestrelStaffAdvice,
  deriveV2CampaignIntelligence, initializeV2RavellanState, validateV2ReplayAndCreateContext,
  v2FinalSessionDigest, v2InitialStateDigest, v2Sha256, v2StateHash,
} from "./index";

const content = resolveKestrelContent();
const feint = "kestrel-proof-0", testing = "kestrel-proof-1", preparing = "kestrel-proof-2";
const sequence = "operational-sequence", landing = "landing-force-staging", auxiliary = "auxiliary-tasking";

/** Real staff and order paths. Each alternate catalogue has its own test-only identity. */
function play(seed: string, options: {
  orders?: string[]; tasks?: [V2LatticeTarget, V2LatticeTarget];
  priority?: V2StandingIntent["mainPriority"]; shortenPublicWindow?: boolean;
  alternateReport?: "opposing-indicator" | "private-landing";
} = {}) {
  const model = { ...content.recommendation };
  const identity = { ...content.identity };
  if (options.shortenPublicWindow || options.alternateReport) {
    const definitions = new Map(model.definitions);
    if (options.shortenPublicWindow) {
      const report = definitions.get("focused-staging-buildup")!;
      definitions.set(report.definitionId, { ...report, publicCaseRelevance: { kind: "fixed", observedCycle: 4, currentThroughCycle: 5 } });
    }
    if (options.alternateReport === "opposing-indicator") {
      const report = definitions.get("lattice-auxiliary-mixed")!;
      definitions.set(report.definitionId, { ...report, implication: "coercion" });
    }
    if (options.alternateReport === "private-landing") {
      const report = definitions.get("lattice-landing-concentration")!;
      definitions.set(report.definitionId, { ...report, publicCaseRole: "none", publicCaseRelevance: { kind: "none" } });
    }
    model.definitions = definitions;
    model.beliefDigest = v2Sha256([...definitions]);
    identity.contentDigest = v2Sha256([identity.contentDigest, model.beliefDigest]);
  }
  const agenda = createKestrelAgendaProvider(model);
  const basis = createV2PublicCaseBasisProvider(model.definitions, model.beliefDigest, model.collection);
  const opening = initializeV2RavellanState({ campaignSeed: seed, rulesetId: identity.ruleset, scenarioId: identity.scenarioId });
  const initialState: V2Session["state"] = {
    cycle: 1, seed, standingIntent: null, campaign: v2OpeningCampaignRecords, ravellan: { ...opening, observations: [] },
  };
  const intent = {
    mainPriority: options.priority ?? "ravellan-understanding", redLine: "reserve-readiness",
    toleratedCost: "weaker-deterrence", defaultStyle: "quiet-preparation",
  };
  const log: V2Session["actionLedger"] = [createV2IntentDeclarationLedgerEntry(initialState, 0, { cycle: 1, expectedRevision: 0, intent })];
  const seal = () => {
    const data = { id: "report-test", campaignId: identity.scenarioId, updatedAt: "2026-12-13T00:00:00.000Z", initialState,
      initialStateDigest: v2InitialStateDigest(identity, initialState), identity,
      state: log.at(-1)!.postState, revision: log.length, actionLedger: [...log] };
    return { ...data, finalStateDigest: v2FinalSessionDigest(data) };
  };
  const contextAt = (cycle: number, archive = seal()) =>
    validateV2ReplayAndCreateContext(archive, identity, cycle, agenda, basis, model.collection, "seeded-opening").context;
  const live = new Map<number, ReturnType<typeof deriveV2CampaignIntelligence>>();
  for (let cycle = 1; cycle <= 6; cycle++) {
    log.push(createV2RavellanDecisionLedgerEntry(log.at(-1)!.postState, log.length));
    const context = contextAt(cycle);
    live.set(cycle, deriveV2CampaignIntelligence(context, model));
    if (cycle === 6) break;
    const dispositions = deriveKestrelStaffAdvice(context, model).agenda.map(({ id, authoredOrders, recommendedOrderId }) => {
      const order = authoredOrders.find((candidate) => options.orders?.includes(candidate.id));
      return order && order.id !== recommendedOrderId ? { issueId: id, kind: "intervene", orderId: order.id }
        : { issueId: id, kind: "delegate" };
    });
    log.push(createV2VerifiedCommandSetLedgerEntry(seal(), identity, agenda, {
      cycle, expectedRevision: log.length, dispositions, latticeTargetOverride: options.tasks?.[cycle - 4] ?? null,
    }, { publicCaseBasisProvider: basis, collectionModel: model.collection }));
  }
  return { at: (cycle: number) => live.get(cycle)!, contextAt, archive: seal(), model };
}

test("verified reporting links each arrival to its paid order and its actual observation cut", () => {
  const { at, contextAt, archive, model } = play(preparing, { tasks: [sequence, landing] });
  assert.equal(at(2).receipt, null);
  assert.deepEqual(at(3).receipt, { kind: "reroute", definitionId: "reroute-auxiliary-unclear", target: null, personal: false });
  assert.ok(at(3).snapshot.brief.basisEvidence.every((item) => item.definitionId !== at(3).receipt!.definitionId));
  assert.deepEqual(at(4).receipt, { kind: "focused", definitionId: "focused-staging-buildup", target: null, personal: false });
  assert.deepEqual(at(5).receipt, { kind: "lattice", definitionId: "lattice-sync-preparation-sequence", target: sequence, personal: true });
  assert.equal(at(6).receipt?.target, landing);
  assert.equal(at(6).pressure, null);
  const reference = (kind: "command-set" | "ravellan-decision", cycle: number) => {
    const preRevision = cycle * 2 - (kind === "ravellan-decision" ? 1 : 0);
    const entry = archive.actionLedger[preRevision]!;
    assert.equal(entry.kind, kind);
    return { kind, cycle, preRevision, postRevision: preRevision + 1, postStateHash: v2StateHash(entry.postState) };
  };
  for (const [arrival, trigger, observation, kind, producerSlotId] of [
    [3, 2, 2, "reroute", "reroute"], [4, 3, 4, "focused", "focused-staging"],
  ] as const) {
    const expected = v2Sha256({
      tag: "kestrel-hq-evidence-instance-v1", modelSemanticDigest: model.beliefDigest,
      definitionId: at(arrival).receipt!.definitionId, observedCycle: arrival,
      origin: { kind, producerSlotId, triggerEntry: reference("command-set", trigger),
        observationEntries: [reference("ravellan-decision", observation)] },
    });
    assert.ok(at(arrival).snapshot.delta.addedInstanceIds.includes(expected));
    if (kind === "focused") assert.equal(at(4).snapshot.warning.basisEvidenceInstanceId, expected);
  }
  for (let cycle = 1; cycle <= 6; cycle++) assert.deepEqual(deriveV2CampaignIntelligence(contextAt(cycle), model), at(cycle));
  const tampered = structuredClone(archive);
  tampered.actionLedger[4]!.postStateHash = "0".repeat(64);
  tampered.finalStateDigest = v2FinalSessionDigest(tampered);
  assert.throws(() => contextAt(3, tampered), /invalid canonical state evidence/);
  assert.throws(() => deriveV2CampaignIntelligence({}, model), /forged handle/);
});

test("a steady judgement can rest on a new report or a changed supporting pair", () => {
  const { at } = play(feint, { tasks: [sequence, landing] });
  for (const cycle of [2, 5, 6]) {
    const { assessment, brief, delta } = at(cycle).snapshot;
    const prior = at(cycle - 1).snapshot;
    assert.deepEqual(assessment, prior.assessment);
    assert.notDeepEqual(brief.basisEvidence, prior.brief.basisEvidence);
    assert.equal(delta.assessmentChange, "unchanged");
    assert.equal(delta.assessmentBasisChange, "changed");
    assert.notEqual(delta.updateCause, "none");
  }
  assert.equal(at(2).snapshot.delta.updateCause, "new-evidence");
});

test("directed receipts distinguish interventions, staff questions and the narrower liaison fallback", () => {
  const directed = play(preparing, { priority: "beacon-security", orders: [
    "protect-lattice-c1", "protect-lattice-c2", "protect-lattice-c3", "reroute-and-monitor", "focus-staging-collection",
  ] });
  assert.deepEqual([3, 4, 5, 6].map((cycle) => directed.at(cycle).receipt?.personal), [true, true, false, false]);
  const liaison = play(testing, { orders: [
    "leave-lattice-unprotected-c1", "request-partner-liaison", "quiet-escort", "maintain-current-coverage",
  ] });
  for (const cycle of [3, 4, 6]) assert.equal(liaison.at(cycle).receipt, null);
  assert.deepEqual(liaison.at(5).receipt, { kind: "liaison", definitionId: "liaison-auxiliary-coercive-links", target: null, personal: true });
});

test("turn 4 visible pressure varies independently from ordinary evidence and the short brief", () => {
  const ordinary = ["quiet-escort", "maintain-current-coverage"];
  const windows = [
    play(feint, { orders: ordinary }), play(feint, { orders: [...ordinary, "reassure-partner"] }),
    play(preparing, { orders: ordinary }), play(feint, { orders: [...ordinary, "reinforce-watch", "public-accusation"] }),
  ].map(({ at }) => at(4));
  assert.deepEqual(windows.map(({ pressure }) => pressure), ["continuing", "easing", "thinning", "contradictory"]);
  for (const readout of windows) assert.deepEqual(readout.snapshot, windows[0]!.snapshot);
});

test("a contrary reroute indicator blocks a turn 5 public case until that evidence expires", () => {
  const run = play(feint, { tasks: [sequence, landing], orders: ["public-accusation", "reassure-partner"] });
  const { snapshot, caseSupport } = run.at(5);
  assert.equal(snapshot.assessment.direction, "preparation");
  assert.equal(snapshot.brief.contraryEvidence[0]?.definitionId, "reroute-auxiliary-coercive");
  assert.equal(caseSupport, null);
  assert.equal(deriveKestrelStaffAdvice(run.contextAt(5), run.model).attributionClaim, null);
  assert.deepEqual(run.at(6).caseSupport?.definitionIds, ["lattice-landing-concentration", "lattice-sync-preparation-sequence"]);
  assert.equal(run.at(6).heldCaseChange, null);
});

test("source use freezes the displayed pair and holding can replace it without rewriting the earlier case", () => {
  const held = play(preparing, { tasks: [sequence, landing] });
  const used = play(preparing, { tasks: [sequence, landing], orders: ["use-attribution", "political-concession"] });
  assert.deepEqual(held.at(5), used.at(5));
  assert.deepEqual(held.at(5).caseSupport, {
    definitionIds: ["lattice-sync-preparation-sequence", "focused-staging-buildup"], currentThroughCycle: 6, atRisk: false,
  });
  assert.equal(held.at(6).heldCaseChange, "replaced");
  assert.deepEqual(held.at(6).caseSupport?.definitionIds, ["lattice-landing-concentration", "lattice-sync-preparation-sequence"]);
  const source = used.archive.state.campaign.attributionSourceUse;
  assert.equal(source.state, "used");
  assert.deepEqual(source.supportingEvidenceInstanceIds, held.at(5).snapshot.publicCaseBasis.supportingInstanceIds);
  assert.equal(used.at(6).heldCaseChange, null);
  assert.equal(used.at(6).caseSupport, null);
  assert.deepEqual(deriveV2CampaignIntelligence(used.contextAt(5), used.model), held.at(5));
});

test("public support lifetime is independent of assessment and warning currency", () => {
  const empty = play(feint);
  assert.deepEqual(empty.at(5).caseSupport, {
    definitionIds: ["lattice-auxiliary-coercive", "focused-staging-empty"], currentThroughCycle: 6, atRisk: false,
  });
  const regular = play(preparing, { tasks: [sequence, auxiliary] });
  assert.equal(regular.at(6).snapshot.delta.warningChange, "lost-stale");
  assert.deepEqual(regular.at(6).caseSupport, regular.at(5).caseSupport);
  assert.equal(regular.at(6).heldCaseChange, null);
  const early = play(preparing, { tasks: [sequence, auxiliary], shortenPublicWindow: true });
  assert.deepEqual(early.at(5).caseSupport, { ...regular.at(5).caseSupport, currentThroughCycle: 5, atRisk: true });
  assert.equal(early.at(6).caseSupport, null);
  assert.equal(early.at(6).heldCaseChange, "stale");
  assert.equal(early.archive.state.campaign.attributionSourceUse.state, "unspent");
});

test("loss of a held case distinguishes a contrary indicator, a replacement and multiple causes", () => {
  for (const [alternateReport, shortenPublicWindow, reason] of [
    ["opposing-indicator", false, "contrary"],
    ["opposing-indicator", true, "mixed"],
    ["private-landing", false, "superseded"],
  ] as const) {
    const run = play(preparing, {
      alternateReport, shortenPublicWindow, tasks: [sequence, alternateReport === "private-landing" ? landing : auxiliary],
    });
    assert.ok(run.at(5).caseSupport);
    const current = run.at(6);
    assert.equal(current.caseSupport, null);
    assert.equal(current.heldCaseChange, reason);
    if (alternateReport === "opposing-indicator") {
      const report = run.model.definitions.get(current.receipt!.definitionId)!;
      assert.equal(report.diagnosticity, "indicator");
      assert.equal(report.publicCaseRole, "none");
      assert.equal(current.snapshot.brief.contraryEvidence[0]?.definitionId, report.definitionId);
    }
  }
});
