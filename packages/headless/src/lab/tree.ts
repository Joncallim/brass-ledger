import assert from "node:assert/strict";
import { resolveKestrelContent } from "@brass-ledger/content";
import {
  v2DefaultStyleSchema, v2MainPrioritySchema, v2RedLineSchema, v2ToleratedCostSchema,
  type V2AgendaIssue, type V2EvidenceDefinitionId, type V2HqBeliefSnapshot,
  type V2LatticeTarget, type V2Session, type V2StandingIntent,
} from "@brass-ledger/shared";
import {
  createKestrelAgendaProvider, createV2CommandSetLedgerEntry, createV2PublicCaseBasisProvider,
  createV2RavellanDecisionLedgerEntry, deriveV2CampaignIntelligence, deriveV2HqBeliefHistory,
  getV2LatticeTargets, initializeV2RavellanState, validateV2ReplayAndCreateContext, v2FinalSessionDigest,
  V2ConsequenceError,
} from "@brass-ledger/sim";
// Use sim's own deterministic functions for public policy and ordinary reports.
// Only the replay validator may supply trusted intelligence contexts.
import { produceOrdinaryEvidence } from "../../../sim/src/v2-hq-belief";
import { recommendKestrelFromPublicState } from "../../../sim/src/v2-recommendation";
import { startKestrelCampaign } from "../v2-campaign";
import { actualProducts, projectionKey, scheduleKey, type Product } from "./envelope";
import { count, type Dictionary } from "./terminal";

export const content = resolveKestrelContent();
const model = content.recommendation;
const agendaProvider = createKestrelAgendaProvider(model);
const basis = createV2PublicCaseBasisProvider(model.definitions, model.beliefDigest, model.collection);

export const directions: V2StandingIntent[] = [];
for (const mainPriority of v2MainPrioritySchema.options)
for (const redLine of v2RedLineSchema.options)
for (const toleratedCost of v2ToleratedCostSchema.options)
for (const defaultStyle of v2DefaultStyleSchema.options)
  directions.push({ mainPriority, redLine, toleratedCost, defaultStyle });

function openingSeeds() {
  const distinct = new Map<string, string>();
  for (let i = 0; distinct.size < 3 && i < 256; i++) {
    const campaignSeed = "kestrel-lab-" + i;
    const opening = initializeV2RavellanState({ rulesetId: content.identity.ruleset,
      scenarioId: content.identity.scenarioId, campaignSeed });
    if (!distinct.has(opening.posture)) distinct.set(opening.posture, campaignSeed);
  }
  assert.equal(distinct.size, 3, "Missing opening posture");
  return [...distinct.values()];
}
export const seeds = openingSeeds();

export type Prefix = Omit<V2Session, "finalStateDigest">;
type Witness = (intent: number) => Prefix;
export type Selection = { orders: string[]; target?: V2LatticeTarget };
export type Branch = { choice: Selection; cost: Map<number, number>; ids: number[]; worlds: World[] };
export type World = {
  get: Witness;
  prefix: Prefix;
  intel: V2HqBeliefSnapshot;
  visible: string;
  reports: V2EvidenceDefinitionId[][];
};
type PublicPlan = { agenda: V2AgendaIssue[]; targets: readonly V2LatticeTarget[] };
type Plan = PublicPlan & { ids: number[] };
const exceptional = ["public-accusation", "request-partner-liaison", "use-attribution"];

export function cartesian<T>(domains: T[][]): T[][] {
  return domains.reduce<T[][]>((prefixes, items) => prefixes.flatMap((p) => items.map((item) => [...p, item])), [[]]);
}

function memoize(make: Witness): Witness {
  const cache = new Map<number, Prefix>();
  return (id) => {
    let item = cache.get(id);
    if (!item) cache.set(id, item = make(id));
    return item;
  };
}

function advance(prefix: Prefix, plan: PublicPlan, selection: Selection, reverse = false) {
  const { state, revision } = prefix;
  const dispositions = plan.agenda.map(({ id, recommendedOrderId }, i) => selection.orders[i] === recommendedOrderId
    ? { kind: "delegate", issueId: id } : { kind: "intervene", issueId: id, orderId: selection.orders[i]! });
  const command = {
    expectedRevision: revision, cycle: state.cycle, dispositions: reverse ? dispositions.reverse() : dispositions,
    latticeTargetOverride: selection.target === plan.targets[0] ? null : selection.target,
  };
  const entry = createV2CommandSetLedgerEntry(state, revision, plan.agenda, command,
    { history: prefix, publicCaseBasisProvider: basis, collectionModel: model.collection });
  const decision = createV2RavellanDecisionLedgerEntry(entry.postState, entry.postRevision);
  return { ...prefix, actionLedger: [...prefix.actionLedger, entry, decision],
    state: decision.postState, revision: decision.postRevision };
}

export function commands(prefix: Prefix) {
  return prefix.actionLedger.filter((entry) => entry.kind === "command-set");
}

export function commandBefore(prefix: Prefix) {
  const entry = prefix.actionLedger.at(-2);
  assert.ok(entry?.kind === "command-set");
  return entry;
}

function schedule(prefix: Prefix) {
  const decisions = prefix.actionLedger.filter((entry) => entry.kind === "ravellan-decision").map((entry) => entry.decision);
  const orders = commands(prefix);
  const shipping = orders[1]?.finalOrders.find(({ issueId }) => issueId === "c2-shipping-response")?.orderId ?? "";
  const focused = !!orders[2]?.finalOrders.some((o) => o.orderId === "focus-staging-collection");
  const liaison = !!orders[3]?.finalOrders.some((o) => o.orderId === "request-partner-liaison");
  const targets = prefix.state.latticeTasks?.map(({ target }) => target) ?? [];
  const projection = projectionKey(shipping, decisions);
  const key = scheduleKey(projection, focused, liaison ? ["liaison"] : targets);
  return { key, projection };
}

function publicPlan(prefix: Prefix, intel: V2HqBeliefSnapshot, intent: V2StandingIntent) {
  const { state, revision } = prefix;
  const { attributionSourceUse, ...records } = state.campaign;
  const publicInputs = {
    cycle: state.cycle, standingIntent: intent, revision, latticeTasks: state.latticeTasks ?? [],
    campaign: { ...records, attributionSourceState: attributionSourceUse.state },
  };
  const { agenda, advice } = recommendKestrelFromPublicState(publicInputs, intel, model);
  const targets = getV2LatticeTargets({ ...state, standingIntent: intent }, model.collection);
  return { agenda, advice, targets };
}

function auditSchedule(expected: Product[], actual: V2HqBeliefSnapshot[], reports: World["reports"]) {
  assert.equal(actual.length, 6);
  for (const [i, cut] of actual.entries()) {
    const { headline, basis, support, blocker, warningId } = expected[i]!;
    assert.deepEqual(actualProducts(cut), { headline, basis, support, blocker }, "A legal history disagrees with the 23D reducers.");
    assert.deepEqual(reports.slice(0, i + 1).flat(), expected[i]!.seen, "The producer changed a report or its arrival.");
    const prior = expected[i - 1]?.warningId;
    const transition = !i ? "initial" : warningId === prior ? "unchanged" : !prior ? "gained" : warningId ? "refreshed" : "lost-stale";
    assert.equal(cut.delta.warningChange, transition, "The warning changed differently from its reporting window.");
    assert.equal(cut.brief.warning.basisEvidence?.definitionId ?? null, warningId);
    if (cut.publicCaseBasis.state === "credible-source-sensitive") {
      assert.equal(new Set(cut.publicCaseBasis.supportingInstanceIds).size, 2);
      assert.equal(new Set(cut.publicCaseBasis.supportingCorroborationGroupIds).size, 2);
    }
  }
}

// Independent lexicographic comparison for the C5 political officer. This is
// a tie audit, never an order generator or a scalar preference score.
function checkAuthority(plan: ReturnType<typeof publicPlan>, intent: V2StandingIntent, { state: { campaign } }: Prefix, ties: Dictionary) {
  const rapid = campaign.consultationPromise === "active";
  const immediate = rapid && campaign.partnerConsent !== "withdrawn";
  const sensitive = plan.agenda.some((issue) => issue.recommendedOrderId === "visible-reinforce-beacon");
  const honour = !sensitive || immediate;
  const fragile = ["withdrawn", "conditional"].includes(campaign.partnerConsent);
  const order = honour ? ["honour-consultation", "political-concession", "act-then-inform"]
    : fragile ? ["political-concession", "act-then-inform"] : ["act-then-inform", "political-concession"];
  const political = model.agenda[5].find((issue) => issue.id === "c5-partner-authority")!;
  const candidates = political.courses.filter((c) => order.includes(c.id) && (sensitive || c.id !== "act-then-inform"))
    .map((c) => ({
      id: c.id, tie: order.indexOf(c.id),
      priorities: [
        !c.crossesBoundary?.includes(intent.redLine), c.supports?.includes(intent.mainPriority) ?? false,
        c.style === intent.defaultStyle, c.costs?.includes(intent.toleratedCost) ?? false,
        c.id !== "act-then-inform" || (!rapid && campaign.liaisonObligation !== "active"),
      ].map(Number).join(""),
    })).sort((a, b) => a.priorities === b.priorities ? a.tie - b.tie : a.priorities > b.priorities ? -1 : 1);
  const actual = plan.agenda.find((issue) => issue.id === "c5-partner-authority")!;
  assert.equal(actual.recommendedOrderId, candidates[0]!.id, "The political recommendation ignored a boundary or tie.");
  if (candidates[0]!.priorities === candidates[1]?.priorities) {
    const label = honour ? "honour-available" : fragile ? "fragile" : "accessible";
    count(ties, label + "/" + candidates[0]!.id);
  }
}

function checkPolicy(plan: ReturnType<typeof publicPlan>, intent: V2StandingIntent, prefix: Prefix, ties: Dictionary) {
  const partnerDirection = intent.mainPriority === "partner-cooperation" || intent.defaultStyle === "partner-consultation";
  for (const issue of plan.agenda) {
    const id = issue.recommendedOrderId;
    assert.ok(!exceptional.includes(id), "Commander-only authority leaked into a staff default.");
    switch (issue.id) {
      case "c1-partner-consultation":
        assert.equal(id, partnerDirection ? "formal-consultation-agreement" : "informal-liaison"); break;
      case "c2-public-posture":
        assert.equal(id, partnerDirection ? "joint-non-attributive-warning" : "remain-silent"); break;
      case "c3-partner-reassurance":
        assert.equal(id, partnerDirection ? "reassure-partner" : "routine-contact"); break;
      case "c5-attribution":
        assert.equal(id, "hold-attribution"); break;
      case "c5-partner-authority":
        if (intent.redLine === "partner-consultation") assert.notEqual(id, "act-then-inform");
        break;
    }
  }
  const { state: { campaign, cycle, latticeTasks } } = prefix;
  if (cycle === 5) checkAuthority(plan, intent, prefix, ties);
  const operational = campaign.latticeInvestment.state === "operational" && (cycle === 4 || cycle === 5);
  assert.equal(plan.targets.length, operational ? 7 - cycle : 0);
  if (operational) {
    const prior = latticeTasks?.[0]?.target;
    assert.deepEqual(plan.targets, model.collection.defaultOrder[intent.mainPriority].filter((q) => q !== prior));
  }
}

/**
 * Counterfactuals branch by *final orders*, never by a fictional combined
 * commander. Every node retains the exact intents that can still afford its
 * entire history. For each new representative, lazily re-execute its own
 * parent ledgers from the original opening (including its own recommendations).
 */
export function makeTree(envelope: Map<string, Product[]>) {
  const intelCache = new Map<string, Pick<World, "intel" | "visible" | "reports">>();
  const checked = new Set<string>();
  const reached = new Set<string>();
  const projections = new Set<string>();
  const exclusions: Dictionary = {};
  const politicalTies: Dictionary = {};
  const policyRows = new Set<string>();
  const emissions = new Set<string>();
  const reasons = new Set<string>();
  let replayCuts = 0;
  const orderChecks = new Set<string>();

  function world(get: Witness, id: number, previous: World["reports"] = []): World {
    const prefix = get(id);
    const { state } = prefix;
    const { key, projection } = schedule(prefix);
    // Within an intelligence class only origin hashes and ownership labels
    // may vary. Never feed a cached basis to an authoritative ledger entry.
    let result = intelCache.get(key);
    if (!result) {
      const { context } = validateV2ReplayAndCreateContext({ ...prefix, finalStateDigest: v2FinalSessionDigest(prefix) },
        content.identity, state.cycle, agendaProvider, basis, model.collection, "seeded-opening");
      replayCuts++;
      const { snapshot, pressure, receipt } = deriveV2CampaignIntelligence(context, model);
      const arrivals = produceOrdinaryEvidence(state.cycle, model.definitions, model.beliefDigest).map((o) => o.definitionId);
      if (receipt) arrivals.push(receipt.definitionId);
      result = {
        intel: snapshot, reports: [...previous, arrivals.sort()],
        visible: JSON.stringify([pressure, receipt?.definitionId, snapshot.brief]),
      };
      intelCache.set(key, result);
      if (state.cycle === 6) {
        const expected = envelope.get(key);
        assert.ok(expected, "A playable campaign lies outside the 23D architecture envelope.");
        const cuts = deriveV2HqBeliefHistory(context, model.definitions, model.beliefDigest, model.collection);
        auditSchedule(expected, cuts, result.reports);
        projections.add(projection);
        reached.add(key);
      }
    }
    const tail = prefix.actionLedger.at(-1);
    assert.ok(tail?.kind === "ravellan-decision");
    policyRows.add(tail.decision.matchedPolicyRowId);
    const newest = tail.postState.ravellan.observations.filter((o) => o.observedCycle === state.cycle - 1);
    assert.equal(new Set(newest.map((o) => o.signal)).size, newest.length);
    for (const obs of newest) {
      assert.ok(obs.signal !== "reserve_exhaustion_signal" || obs.observedCycle < 5);
      emissions.add(obs.signal + "/" + obs.value);
    }
    return { get, prefix, ...result };
  }

  function opening() {
    return seeds.map((seed) => world(memoize((id) => {
      const { finalStateDigest: _, ...root } = startKestrelCampaign({ content, seed, intent: directions[id]! });
      return root;
    }), 0));
  }

  function branches(realities: World[], ids: number[]): Branch[] {
    const { prefix, intel } = realities[0]!;
    const { cycle } = prefix.state;
    for (const other of realities.slice(1)) {
      assert.deepEqual(other.prefix.state.campaign, prefix.state.campaign, "A hidden opening changed the public position.");
      assert.deepEqual(actualProducts(other.intel), actualProducts(intel), "A public group contains different staff inputs.");
    }
    const byIntent = new Map<number, Plan>();
    const groups = new Map<string, Plan>();
    for (const id of ids) {
      const input = directions[id]!;
      const plan = publicPlan(prefix, intel, input);
      checkPolicy(plan, input, prefix, politicalTies);
      for (const advice of plan.advice) {
        for (const reason of advice.reasons) if ("value" in reason) reasons.add(reason.kind + "/" + reason.value);
      }
      const signature = [plan.targets[0], ...plan.agenda.map((i) => i.recommendedOrderId)].join("/");
      let group = groups.get(signature);
      if (!group) groups.set(signature, group = { ...plan, ids: [] });
      group.ids.push(id);
      byIntent.set(id, group);
    }
    const first = byIntent.get(ids[0]!)!;
    const domains = first.agenda.map((issue) => issue.authoredOrders.map((order) => order.id));
    const targets = first.targets.length ? first.targets : [undefined];
    const result: Branch[] = [];
    for (const orders of cartesian(domains)) {
      const cost = new Map<number, number>();
      for (const group of groups.values()) {
        const tokens = group.agenda.filter((issue, i) => issue.recommendedOrderId !== orders[i]).length;
        if (tokens <= 2) for (const id of group.ids) cost.set(id, tokens);
      }
      if (!cost.size) continue;
      const legal = ids.filter((id) => cost.has(id));
      for (const target of targets) {
        const choice = { orders, target };
        // Prefer an untouched staff package as witness whenever possible.
        const witness = legal.find((id) => !cost.get(id) && target === byIntent.get(id)!.targets[0]) ?? legal[0]!;
        const children: World[] = [];
        let invalid = false;
        for (const reality of realities) {
          const get = memoize((id) => advance(reality.get(id), byIntent.get(id)!, choice));
          let prefix: Prefix;
          try {
            prefix = get(witness);
          } catch (error) {
            if (!(error instanceof V2ConsequenceError) ||
              !["v2_act_without_sensitive_action", "v2_sensitive_action_without_authority"].includes(error.code)) throw error;
            assert.ok(![...cost.values()].includes(0), "The all-delegate package is incompatible.");
            assert.equal(cycle, 5);
            count(exclusions, error.code, cost.size);
            invalid = true;
            continue;
          }
          const entry = commandBefore(prefix);
          assert.equal(entry.interventionCost, cost.get(witness));
          if (target) assert.equal(prefix.state.latticeTasks?.at(-1)?.target, target);
          const checkKey = [cycle, ...orders, target].join("/");
          if (!orderChecks.has(checkKey)) {
            const reversed = advance(reality.get(witness), byIntent.get(witness)!, choice, true);
            assert.deepEqual(reversed, prefix, "Reordering a command changed a consequence or a later observation.");
            orderChecks.add(checkKey);
          }
          for (const order of entry.finalOrders) {
            if (order.orderId && exceptional.includes(order.orderId)) {
              assert.equal(order.interventionCost, 1);
              checked.add(order.orderId);
            }
          }
          children.push(world(get, witness, reality.reports));
        }
        if (invalid) assert.equal(children.length, 0, "Private truth affected package legality.");
        else result.push({ choice, ids: legal, cost, worlds: children });
      }
    }
    assert.ok(result.length);
    return result;
  }

  function summarize() {
    const checkedDefinitions = new Set<string>();
    const trajectories = new Set<string>();
    const basisPatterns = new Set<string>();
    const evidence = new Set<string>();
    const states = [1, 2, 3, 4, 5, 6].map(() => new Set<string>());
    const warningTransitions: Dictionary = {};
    for (const key of reached) {
      const cuts = envelope.get(key)!;
      for (const definition of cuts[5]!.seen) checkedDefinitions.add(definition);
      evidence.add(JSON.stringify(cuts.map((c) => c.seen)));
      trajectories.add(JSON.stringify(cuts.map((c) => c.headline)));
      basisPatterns.add(JSON.stringify(cuts.map((c) => c.basis)));
      for (const [i, cut] of cuts.entries()) {
        states[i]!.add(JSON.stringify(cut.headline));
        if (!i || cuts[i - 1]!.warningId === cut.warningId) continue;
        count(warningTransitions, !cut.warningId ? "lost-stale" : cuts[i - 1]!.warningId ? "refreshed" : "gained");
      }
    }
    assert.deepEqual([...checked].sort(), [...exceptional].sort());
    return {
      replayCuts, projections: projections.size, schedules: reached.size, evidenceHistories: evidence.size,
      headlineTrajectories: trajectories.size, basisTrajectories: basisPatterns.size, warningTransitions,
      headlineByCycle: states.map((s) => s.size), definitions: checkedDefinitions.size,
      missingDefinitions: [...model.definitions.keys()].filter((id) => !checkedDefinitions.has(id)),
      policyRows: [...policyRows].sort(), signals: [...emissions].sort(), orderChecks: orderChecks.size,
      exceptional: [...checked].sort(), reasons: [...reasons].sort(), politicalTies, exclusions,
    };
  }
  return { opening, branches, summarize };
}

export function split(worlds: World[]): World[][] {
  const result = new Map<string, World[]>();
  for (const world of worlds) {
    if (!result.has(world.visible)) result.set(world.visible, []);
    result.get(world.visible)!.push(world);
  }
  return [...result.values()];
}
