import test from "node:test";
import assert from "node:assert/strict";
import { v2OpeningCampaignRecords } from "@brass-ledger/shared";
import { getV2TerminalRoutes, resolveV2TerminalRoute, type V2TerminalIntel } from "@brass-ledger/sim";
import { buildBrief, computeSupersession, reduceAssessment, reducePublicCase, reduceWarning, roleCurrentOccurrences } from "../../sim/src/v2-hq-belief-core";
import { recommendKestrelFromPublicState } from "../../sim/src/v2-recommendation";
import { auditAlgebra, report } from "./lab/algebra";
import { canSubstitute, choiceAudit, type End, type Examined } from "./lab/choices";
import { auditEnvelope } from "./lab/envelope";
import { choose, policyDominates } from "./lab/policies";
import { auditTerminal, checkTerminal, dominates, type Outcome } from "./lab/terminal";
import { commands, content, directions, makeTree, seeds, split } from "./lab/tree";
import { runKestrelCampaign } from "./v2-campaign";

test("the independent signal and evidence model reproduces all five 23D hashes", () => {
  const { schedules, summary: { counts, upgrade, warningTransitions: warnings, basisTrajectoriesContainingLoss } } = auditEnvelope();
  assert.equal(schedules.size, 4112);
  assert.equal(counts.rawCommandAdversaryHistories, 62208);
  assert.equal(counts.trustedHqRelevantHistoryProjections, 257);
  assert.deepEqual([counts.semanticEvidenceHistories, counts.headlineProductTrajectories, counts.basisPatternProductTrajectories], [156, 50, 53]);
  assert.deepEqual([counts.evidenceDefinitions, counts.maxEvidenceHistoryOccurrences, counts.maxCurrentOccurrencesAnyRole], [19, 9, 4]);
  assert.deepEqual([warnings.gained, warnings.refreshed, warnings.lostStale], [1656, 552, 552]);
  assert.deepEqual([warnings.headlineTrajectoriesContainingLoss, basisTrajectoriesContainingLoss], [10, 11]);
  assert.equal(Object.values(upgrade).reduce((a, b) => a + b), 138);
});

test("weighted voting, contrary vetoes, copy collisions, one-source claims and silent warnings fail the algebra", () => {
  assert.deepEqual(auditAlgebra(), { truthRows: 16, assessmentWarning: 10, basisWarning: 15, deltas: 36 });
  const authority = { reduceAssessment, reducePublicCase, reduceWarning, buildBrief };
  assert.throws(() => auditAlgebra({ ...authority, reduceAssessment(items, definitions) {
    // Count repeated indicators as decisive, as a faulty majority rule would.
    const majority = items.find((item) => items.filter((i) => i.implication === item.implication).length > items.length / 2);
    return reduceAssessment(majority && items.length > 3 ? [majority] : items, definitions);
  } }), /Repetition changed/);
  assert.throws(() => auditAlgebra({ ...authority, reduceAssessment(items, definitions) {
    const conflict = new Set(items.map((item) => item.implication)).size > 1;
    return reduceAssessment(conflict ? [] : items, definitions);
  } }), /truth table/);
  assert.throws(() => auditAlgebra({ ...authority, buildBrief(...args) {
    const actual = buildBrief(...args);
    if (args[0].direction === "coercion" && args[1].state === "usable") {
      return { ...actual, keyGapRef: "intel.gap.no-direction", watchForRef: "intel.watch.no-direction" };
    }
    return actual;
  } }), /identical gap/);
  assert.throws(() => auditAlgebra({ ...authority, reduceWarning: () => reduceWarning([]) }));
  assert.throws(() => auditAlgebra({ ...authority, reducePublicCase: () => ({
    state: "credible-source-sensitive", direction: "preparation",
    supportingInstanceIds: ["same", "same"], supportingCorroborationGroupIds: ["physical-staging", "physical-staging"],
  }) }));
});

test("expiry is role-specific and a superseded observation never revives", () => {
  const { definitions } = content.recommendation;
  const focused = { ...report("focused-staging-buildup"), warningCurrentThroughCycle: 5 as const };
  const empty = { ...report("focused-staging-empty"), assessmentCurrentThroughCycle: 5 as const };
  for (const [item, lengths] of [[focused, [1, 0, 1]], [empty, [0, 0, 1]]] as const) {
    const history = [item];
    const status = computeSupersession(history, definitions);
    assert.deepEqual((["assessment", "warning", "public-case"] as const)
      .map((role) => roleCurrentOccurrences(history, status, role, 6).length), lengths);
    assert.equal(history.length, 1);
  }
  const replacement = {
    ...report("lattice-landing-dispersed"), observedCycle: 5 as const, assessmentCurrentThroughCycle: 5 as const,
  };
  const history = [focused, replacement];
  const status = computeSupersession(history, definitions);
  assert.equal(roleCurrentOccurrences([replacement], computeSupersession([replacement], definitions), "assessment", 4).length, 0);
  assert.deepEqual(roleCurrentOccurrences(history, status, "assessment", 5), [replacement]);
  assert.deepEqual(roleCurrentOccurrences(history, status, "assessment", 6), []);
  assert.equal(history.length, 2);
});

test("synthetic ties exercise both unavailable-Honour priorities independently of content array order", () => {
  const model = content.recommendation;
  const intel = makeTree(new Map()).opening()[0]!.intel;
  const { attributionSourceUse, ...position } = v2OpeningCampaignRecords;
  // Force a visible posture while keeping political courses unchanged.
  // In ordinary play an earlier standing preference usually resolves this tie.
  const standingIntent = {
    mainPriority: "ravellan-understanding", redLine: "civilian-shipping",
    toleratedCost: "weaker-deterrence", defaultStyle: "quiet-preparation",
  } as const;
  for (const reverse of [true, false]) {
    const fifth = model.agenda[5].map((issue) => {
      if (issue.id === "c5-beacon-posture") return { ...issue, courses: issue.courses.filter((c) => c.id === "visible-reinforce-beacon") };
      return reverse ? { ...issue, courses: [...issue.courses].reverse() } : issue;
    });
    for (const partnerConsent of ["cooperative", "uneasy", "conditional", "withdrawn"] as const)
    for (const consultationPromise of ["active", "none"] as const) {
      const { agenda } = recommendKestrelFromPublicState({
        cycle: 5, revision: 10, standingIntent, latticeTasks: [],
        campaign: { ...position, partnerConsent, consultationPromise, attributionSourceState: attributionSourceUse.state },
      }, intel, { ...model, agenda: { ...model.agenda, 5: fifth } });
      const expected = consultationPromise === "active" && partnerConsent !== "withdrawn" ? "honour-consultation"
        : ["conditional", "withdrawn"].includes(partnerConsent) ? "political-concession" : "act-then-inform";
      assert.equal(agenda.find((issue) => issue.id === "c5-partner-authority")!.recommendedOrderId, expected);
    }
  }
});

test("27A covers every abstract state, every final class and every pairwise route comparison", () => {
  const result = auditTerminal();
  assert.deepEqual([result.states, result.responses, result.comparisons, result.directionPairs], [20736, 27936, 8160, 6912]);
  assert.deepEqual(result.menus, {
    emergency: 3840, joint: 960, quiet: 9696, "hold+quiet": 4320, "hold+joint": 192,
    "joint+quiet": 480, "hold+joint+quiet": 960, "emergency+hold": 288,
  });
  assert.deepEqual(result.classesByRoute, {
    "quiet-denial": [2736, 8496, 4224, 0], "joint-visible-denial": [324, 2268, 0, 0],
    "hold-and-expose": [0, 5760, 0, 0], "emergency-mobilisation": [0, 1536, 1440, 1152],
  });
});

test("the final-route oracle catches empty offers, spurious emergencies and direction-based pruning", () => {
  const position = { ...v2OpeningCampaignRecords, partnerConsent: "conditional" as const };
  const intel: V2TerminalIntel = {
    warning: { state: "none", basisEvidenceInstanceId: null },
    publicCaseBasis: { state: "credible-source-sensitive", direction: "coercion", supportingInstanceIds: ["one", "two"],
      supportingCorroborationGroupIds: ["physical-staging", "auxiliary-tasking"] },
  };
  const run = (offers: typeof getV2TerminalRoutes) => checkTerminal(position, "pressure-receding", intel, {
    resolveV2TerminalRoute, getV2TerminalRoutes: offers,
  });
  assert.equal(run(getV2TerminalRoutes).size, 2);
  assert.throws(() => run(() => []), /empty final menu/);
  assert.throws(() => run(() => ["emergency-mobilisation"]), /Route eligibility/);
  assert.throws(() => run((s, c, i) => i.publicCaseBasis.direction === "coercion"
    ? ["quiet-denial"] : getV2TerminalRoutes(s, c, i)), /Route eligibility/);
});

const clean: Outcome = {
  campaign: { ...v2OpeningCampaignRecords, reserveCondition: "usable", partnerConsent: "cooperative" },
  terminal: { beaconHeld: true, partnerAccess: true, classification: "strategic-success", severeCosts: [] },
};
const costly: Outcome = {
  campaign: { ...clean.campaign, consultationPromise: "breached" },
  terminal: { ...clean.terminal, classification: "costly-success", severeCosts: ["promise-breached"] },
};
function end(result: Outcome): End {
  return { crisis: "pressure-receding", results: new Map([["quiet-denial", result]]) };
}

test("dominance requires full matched cohorts and preserves non-exchangeable severe costs and risky choices", () => {
  const debt: Outcome = {
    campaign: { ...clean.campaign, liaisonObligation: "breached" },
    terminal: { ...costly.terminal, severeCosts: ["liaison-breached"] },
  };
  assert.ok(dominates(clean, costly));
  assert.ok(!dominates(costly, debt) && !dominates(debt, costly));
  assert.ok(policyDominates([clean, costly], [costly, costly]));
  assert.ok(!policyDominates([clean, costly], [costly, clean]));
  assert.ok(!canSubstitute([end(clean), end(costly)], [end(costly), end(clean)]));
  assert.ok(!canSubstitute([end(clean)], [{ ...end(costly), crisis: "threshold-confrontation" }]));
});

test("one decision history retains its real surviving intents without ever mutating the source", () => {
  const tree = makeTree(new Map());
  const openings = tree.opening();
  const before = structuredClone(openings.map((root) => root.prefix));
  assert.equal(new Set(openings.map((root) => root.prefix.state.ravellan.posture)).size, 3);
  assert.equal(split(openings).length, 1);
  const branches = tree.branches(openings, directions.map((_, i) => i));
  assert.equal(branches.length, 8);
  assert.equal(branches.reduce((sum, b) => sum + b.worlds.length * b.ids.length, 0), 1701);
  for (const branch of branches) {
    for (const id of [branch.ids[0]!, branch.ids.at(-1)!]) {
      const prefix = branch.worlds[0]!.get(id);
      assert.deepEqual(prefix.state.standingIntent, directions[id]);
      assert.equal(commands(prefix)[0]!.interventionCost, branch.cost.get(id));
    }
  }
  assert.deepEqual(openings.map((root) => root.prefix), before);
});

test("price and foreclosed edits protect an otherwise inferior local order", () => {
  const tree = makeTree(new Map());
  let worlds = [tree.opening()[0]!];
  for (let cycle = 1; cycle <= 4; cycle++) worlds = tree.branches(worlds, [0]).find((b) => b.cost.get(0) === 0)!.worlds;
  const option = (orders: string[], price: number, result: Outcome): Examined => ({
    choice: { orders }, worlds, ids: [0], cost: new Map([[0, price]]), ends: [end(result)],
  });
  function inspect(...branches: Examined[]) {
    const audit = choiceAudit();
    audit.inspect(worlds, [0], branches);
    return audit.summary().windows[4]!;
  }
  const affordable = option(["a", "hold"], 0, costly);
  const expensive = option(["b", "hold"], 1, clean);
  assert.equal(inspect(affordable, expensive).tokenCostProtected, 1);
  const equivalent = inspect(affordable, option(["b", "hold"], 1, costly));
  assert.equal(equivalent.cheaperEquivalent, 1);
  assert.equal(equivalent.indifferent, 1);
  const retained = inspect(affordable, option(["b", "hold"], 0, clean), option(["a", "change"], 1, clean));
  assert.ok(retained.otherChoiceProtected > 0);
  assert.equal(retained.dominated["a → b"], undefined);
});

test("the turn-five reserve recovery gap has a legal campaign witness", () => {
  const tree = makeTree(auditEnvelope().schedules);
  const id = directions.findIndex((intent) => intent.mainPriority === "beacon-security" && intent.redLine === "civilian-shipping"
    && intent.toleratedCost === "weaker-deterrence" && intent.defaultStyle === "visible-deterrence");
  let worlds = [tree.opening()[0]!];
  const path = [
    ["ordinary-watch", "informal-liaison", "leave-lattice-unprotected-c1"],
    ["quiet-escort", "remain-silent"],
    ["forward-reserve-preparation", "maintain-current-coverage", "routine-contact"],
    ["prepare-beacon-quietly", "do-not-request-liaison"],
  ];
  for (const orders of path) {
    const next = tree.branches(worlds, [id]).find((branch) => orders.every((order) => branch.choice.orders.includes(order)));
    assert.ok(next);
    worlds = next.worlds;
  }
  const prior = worlds[0]!.prefix.state.campaign;
  assert.equal(prior.reserveCondition, "brittle");
  const branches = tree.branches(worlds, [id]);
  const staff = branches.find((branch) => branch.cost.get(id) === 0)!;
  assert.deepEqual(staff.choice.orders, ["visible-reinforce-beacon", "keep-reserve-forward", "act-then-inform"]);
  assert.ok(branches.some((b) => b.choice.orders.includes("emergency-consolidation")));
  assert.ok(branches.every((b) => b.worlds[0]!.prefix.state.campaign.reserveCondition === "brittle"));
});

test("seeded controls use the public provider and preserve actual visible histories through replay", async () => {
  for (const style of ["delegate-all", "random-valid"] as const) {
    const input = { content, seed: seeds[1]!, intent: directions[67]!, provider: choose(style) };
    const first = await runKestrelCampaign(input);
    const again = await runKestrelCampaign(input);
    assert.deepEqual(first, again);
    assert.equal(first.windows.length, 6);
    assert.deepEqual(first.windows.map((w) => w.brief), first.debrief.whatHqBelieved);
    if (style === "delegate-all") assert.ok(commands(first.session).every((entry) => entry.interventionCost === 0));
  }
});
