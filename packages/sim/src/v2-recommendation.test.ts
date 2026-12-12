import assert from "node:assert/strict";
import test from "node:test";
import {
  kestrelAgendaContent, kestrelCollectionModel, kestrelHqBeliefModelDigest, v2EvidenceDefinitionMap,
} from "@brass-ledger/content";
import {
  type V2HqBeliefSnapshot, type V2Session, type V2StandingIntent,
  v2CurrentRulesetVersion, v2DefaultStyleSchema, v2MainPrioritySchema,
  v2OpeningCampaignRecords, v2RedLineSchema, v2ToleratedCostSchema,
} from "@brass-ledger/shared";
import {
  createV2VerifiedCommandSetLedgerEntry, createV2IntentDeclarationLedgerEntry, createV2RavellanDecisionLedgerEntry,
  initializeV2RavellanState, validateV2ReplayAndCreateContext, validateV2ReplaySkeleton,
  v2FinalSessionDigest, v2InitialStateDigest, type V2TrustedAgendaProvider,
} from "./v2";
import {
  createKestrelAgendaProvider, deriveKestrelStaffAdvice, recommendKestrelFromPublicState, type V2KestrelRecommendationContent,
} from "./v2-recommendation";
import { createV2PublicCaseBasisProvider } from "./v2-consequences";
import { getContextProvenance, getLatestCommandCycle, type V2AgendaPublicState } from "./v2-hq-verified-context";

const content: V2KestrelRecommendationContent = {
  agenda: kestrelAgendaContent, definitions: v2EvidenceDefinitionMap, beliefDigest: kestrelHqBeliefModelDigest(),
  collection: kestrelCollectionModel, reassurance: "accessible",
};
const provider = createKestrelAgendaProvider(content);
const basis = createV2PublicCaseBasisProvider(content.definitions, content.beliefDigest, content.collection);
const identity = {
  ruleset: "v2", rulesetVersion: v2CurrentRulesetVersion,
  scenarioId: "kestrel-strait", contentVersion: "test", contentDigest: "2".repeat(64),
} as const;
const intent: V2StandingIntent = {
  mainPriority: "beacon-security", redLine: "civilian-shipping", defaultStyle: "quiet-preparation", toleratedCost: "political-friction",
};

function run(standingIntent: V2StandingIntent, seed: string, observe?: V2TrustedAgendaProvider): V2Session {
  const initialState: V2Session["state"] = {
    cycle: 1, seed, standingIntent: null, campaign: v2OpeningCampaignRecords,
    ravellan: { ...initializeV2RavellanState({ rulesetId: "v2", scenarioId: identity.scenarioId, campaignSeed: seed }), observations: [] },
  };
  const initialStateDigest = v2InitialStateDigest(identity, initialState);
  const actionLedger: V2Session["actionLedger"] = [];
  const history = { initialState, initialStateDigest, actionLedger };
  actionLedger.push(createV2IntentDeclarationLedgerEntry(initialState, 0, { cycle: 1, expectedRevision: 0, intent: standingIntent }));
  for (let cycle = 1; cycle <= 5; cycle += 1) {
    actionLedger.push(createV2RavellanDecisionLedgerEntry(actionLedger.at(-1)!.postState, actionLedger.length));
    const snapshot = seal(history);
    const { context } = validateV2ReplayAndCreateContext(snapshot, identity, cycle, provider, basis, content.collection, "seeded-opening");
    const agenda = deriveKestrelStaffAdvice(context, content).agenda;
    const dispositions = agenda.map(({ id }) => ({ issueId: id, kind: "delegate" }));
    assert.ok(agenda.every(({ recommendedOrderId }) => !["public-accusation", "request-partner-liaison", "use-attribution"].includes(recommendedOrderId)));
    actionLedger.push(createV2VerifiedCommandSetLedgerEntry(snapshot, identity, observe ?? provider,
      { cycle, expectedRevision: actionLedger.length, dispositions }, { publicCaseBasisProvider: basis, collectionModel: content.collection }));
  }
  return seal(history);
}

function seal(history: Pick<V2Session, "initialState" | "initialStateDigest" | "actionLedger">): V2Session {
  const data = { ...history, identity, id: "staff-run", campaignId: identity.scenarioId, updatedAt: "2026-12-10T00:00:00.000Z",
    revision: history.actionLedger.length, state: history.actionLedger.at(-1)!.postState };
  return { ...data, finalStateDigest: v2FinalSessionDigest(data) };
}

test("#98 all standing directions produce legal all-Delegate packages that trusted replay reproduces", () => {
  const seeds = new Map<string, string>();
  for (let i = 0; seeds.size < 3; i += 1) {
    const seed = `staff-seed-${i}`;
    seeds.set(initializeV2RavellanState({ rulesetId: "v2", scenarioId: identity.scenarioId, campaignSeed: seed }).posture, seed);
  }
  for (const seed of seeds.values()) for (const mainPriority of v2MainPrioritySchema.options)
    for (const redLine of v2RedLineSchema.options) for (const defaultStyle of v2DefaultStyleSchema.options)
      for (const toleratedCost of v2ToleratedCostSchema.options) {
        const session = run({ mainPriority, redLine, defaultStyle, toleratedCost }, seed);
        assert.deepEqual(validateV2ReplaySkeleton(session, identity, provider, basis, content.collection, "seeded-opening"), session);
      }
});

test("#98 live and replay provide the same public pre-command advice with no current or future orders", () => {
  const seen: string[] = [];
  const observe: V2TrustedAgendaProvider = (state, context) => {
    assert.equal(state.revision, state.cycle * 2);
    assert.equal(getLatestCommandCycle(context), state.cycle === 1 ? null : state.cycle - 1);
    assert.equal("ravellan" in state, false);
    assert.equal("seed" in state, false);
    assert.equal("attributionSourceUse" in state.campaign, false);
    assert.ok(Object.isFrozen(state.campaign));
    seen.push(getContextProvenance(context));
    return provider(state, context);
  };
  const session = run(intent, "prefix", observe);
  validateV2ReplaySkeleton(session, identity, observe, basis, content.collection);
  assert.equal(seen.filter((item) => item === "live-authority").length, 5);
  assert.equal(seen.filter((item) => item === "trusted-replay").length, 15);
  const first = validateV2ReplayAndCreateContext(session, identity, 1, provider, basis, content.collection, "seeded-opening");
  const past = seal({ ...session, actionLedger: session.actionLedger.slice(0, 2) });
  const comparison = validateV2ReplayAndCreateContext(past, identity, 1, provider, basis, content.collection, "seeded-opening");
  assert.deepEqual(deriveKestrelStaffAdvice(first.context, content), deriveKestrelStaffAdvice(comparison.context, content));
});

const conflicted: Pick<V2HqBeliefSnapshot, "assessment" | "warning" | "publicCaseBasis"> = {
  assessment: { direction: "unclear", picture: "conflicted", basisPattern: "indicator-conflict" },
  warning: { state: "none", basisEvidenceInstanceId: null },
  publicCaseBasis: { state: "none", direction: null, supportingInstanceIds: [], supportingCorroborationGroupIds: [] },
};
function publicState(cycle: number, standingIntent: V2StandingIntent = intent): V2AgendaPublicState {
  const { attributionSourceUse, ...campaign } = v2OpeningCampaignRecords;
  return { cycle, revision: cycle * 2, standingIntent, campaign: { ...campaign, attributionSourceState: attributionSourceUse.state }, latticeTasks: [] };
}

test("#98 C3 dissent reflects actual disagreement and stays silent when Operations recommends Hold", () => {
  const find = (state: V2AgendaPublicState) => recommendKestrelFromPublicState(state, conflicted, content)
    .advice.find(({ issueId }) => issueId === "c3-reserve-posture");
  const forward = find(publicState(3));
  assert.equal(forward?.recommendedOrderId, "forward-reserve-preparation");
  assert.equal(forward?.dissent?.preferredOrderId, "hold-reserve");
  const hold = find(publicState(3, { ...intent, redLine: "reserve-readiness" }));
  assert.equal(hold?.recommendedOrderId, "hold-reserve");
  assert.equal(hold?.dissent, undefined);
});

test("#98 C5 keeps warning, assessment and current attribution separate", () => {
  const state = publicState(5, { ...intent, mainPriority: "partner-cooperation", toleratedCost: "political-friction" });
  const input = { ...state, standingIntent: { ...state.standingIntent, defaultStyle: "partner-consultation" as const } };
  const issue = (value: V2AgendaPublicState, belief: typeof conflicted) => recommendKestrelFromPublicState(value, belief, content)
    .advice.find(({ issueId }) => issueId === "c5-beacon-posture");
  const warned = { ...conflicted, warning: { state: "usable", basisEvidenceInstanceId: "warning" } } as const;
  assert.equal(issue(input, conflicted)?.recommendedOrderId, "hold-beacon-posture");
  assert.equal(issue(input, warned)?.recommendedOrderId, "quiet-reinforce-beacon");
  assert.equal(issue({ ...input, standingIntent: { ...input.standingIntent, redLine: "reserve-readiness" } }, warned)
    ?.reasons.some(({ kind }) => kind === "warning-boundary-tension"), true);
  for (const direction of ["preparation", "coercion"] as const) {
    const available = recommendKestrelFromPublicState(input, { ...conflicted, publicCaseBasis: {
      state: "credible-source-sensitive", direction, supportingInstanceIds: ["first", "second"],
      supportingCorroborationGroupIds: ["physical-staging", "operational-sequence"],
    } }, content);
    assert.equal(available.attributionClaim, direction);
    assert.equal(available.agenda.find(({ id }) => id === "c5-attribution")?.recommendedOrderId, "hold-attribution");
    assert.ok(!JSON.stringify(available).includes("supportingInstanceIds"));
  }
});

test("#98 C2 partner support depends on an actual consultation promise at risk", () => {
  const state = publicState(2, { ...intent, mainPriority: "partner-cooperation", defaultStyle: "visible-deterrence" });
  const select = (value: V2AgendaPublicState) => recommendKestrelFromPublicState(value, conflicted, content).advice
    .find(({ issueId }) => issueId === "c2-shipping-response");
  // With the partner withdrawn, Joint Warning is unavailable in either case.
  const withdrawn = { ...state, campaign: { ...state.campaign, partnerConsent: "withdrawn" as const } };
  const boundary = { ...withdrawn, standingIntent: { ...withdrawn.standingIntent, redLine: "reserve-readiness" as const } };
  assert.ok(!select(boundary)?.reasons.some(({ kind }) => kind === "priority"));
  const promised = { ...boundary, campaign: { ...boundary.campaign, consultationPromise: "active" as const } };
  assert.equal(select(promised)?.recommendedOrderId, "quiet-escort");
  assert.ok(select(promised)?.reasons.some(({ kind }) => kind === "priority"));
});

test("#98 explicit C4 recommendation says when a higher priority will breach the active promise", () => {
  const state = publicState(4, { ...intent, defaultStyle: "visible-deterrence" });
  const advice = recommendKestrelFromPublicState({
    ...state, campaign: { ...state.campaign, consultationPromise: "active" },
  }, conflicted, content).advice.find(({ issueId }) => issueId === "c4-exploit-lull");
  assert.equal(advice?.recommendedOrderId, "press-visible-advantage");
  assert.ok(advice?.reasons.some((reason) => reason.kind === "commitment-breach" && reason.value === "consultation-promise"));
});

test("#98 the open reassurance policy changes only whether a cooperative partner gets the C3 issue", () => {
  for (const consent of ["cooperative", "uneasy", "conditional", "withdrawn"] as const) {
    const state = publicState(3);
    const input = { ...state, campaign: { ...state.campaign, partnerConsent: consent } };
    const offers = (reassurance: V2KestrelRecommendationContent["reassurance"]) =>
      recommendKestrelFromPublicState(input, conflicted, { ...content, reassurance }).agenda
        .some(({ id }) => id === "c3-partner-reassurance");
    assert.equal(offers("repair-only"), consent === "uneasy" || consent === "conditional");
    assert.equal(offers("accessible"), consent !== "withdrawn");
  }
});

test("#98 an invalid import fails before it can generate live staff advice", () => {
  const session = run(intent, "bad-history");
  const firstCommand = session.actionLedger.find((entry) => entry.kind === "command-set")!;
  firstCommand.postStateHash = "0".repeat(64);
  const tampered = { ...session, finalStateDigest: v2FinalSessionDigest(session) };
  let liveAdvice = false;
  assert.throws(() => createV2VerifiedCommandSetLedgerEntry(tampered, identity, (state, context) => {
    if (getContextProvenance(context) === "live-authority") liveAdvice = true;
    return provider(state, context);
  }, {}, { publicCaseBasisProvider: basis, collectionModel: content.collection }), /invalid canonical state evidence/);
  assert.equal(liveAdvice, false);
});

test("#98 recomputed opening evidence cannot substitute a different seed-derived posture", () => {
  const { initialState: original } = run(intent, "opening-substitution");
  const initialState = {
    ...original, ravellan: { ...original.ravellan,
      posture: original.ravellan.posture === "testing" ? "coercive_feint" as const : "testing" as const,
      preparation: "none" as const,
    },
  };
  const data = { id: "opening-forgery", campaignId: identity.scenarioId, identity, initialState, state: initialState,
    initialStateDigest: v2InitialStateDigest(identity, initialState), revision: 0, actionLedger: [],
    updatedAt: "2026-12-10T00:00:00.000Z" };
  const candidate = { ...data, finalStateDigest: v2FinalSessionDigest(data) };
  assert.throws(() => createV2VerifiedCommandSetLedgerEntry(candidate, identity, provider, {}, { collectionModel: content.collection }),
    /opening Ravellan state does not match/);
});
