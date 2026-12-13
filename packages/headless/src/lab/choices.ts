// Local comparisons have a much stronger requirement than hindsight. Each
// candidate must preserve the commander's remaining choices, in every
// compatible opening. Claims below are sufficient tests, not balance scores.
import assert from "node:assert/strict";
import { v2BeaconExposureSchema, v2PartnerConsentSchema, v2ReserveConditionSchema,
  type V2CrisisFamily, type V2TerminalRoute } from "@brass-ledger/shared";
import { noWorse, outcomeKey, count, type Dictionary, type Outcome } from "./terminal";
import { actualProducts } from "./envelope";
import { commandBefore, commands, directions, type Branch, type World } from "./tree";

export type End = { crisis: V2CrisisFamily; results: Map<V2TerminalRoute, Outcome> };
export type Examined = Branch & { ends?: End[] };

// At C5 no source or advisory model is consulted to predict results. Branches
// have already executed all their actual C6 responses. Compare like routes
// and keep unique response options as compensating value.
export function canSubstitute(a: End[], b: End[]) {
  return b.every(({ crisis, results }, i) => {
    const other = a[i]!;
    return other.crisis === crisis && [...results].every(([route, outcome]) => {
      const replacement = other.results.get(route);
      return replacement && noWorse(replacement, outcome);
    });
  });
}

function successor(world: World) {
  const { campaign, ravellan, latticeTasks } = world.prefix.state;
  // Prior deployments matter at C3/C4 even after a coverage signal expires.
  const deployed = commandBefore(world.prefix).finalOrders.some((o) =>
    ["visible-patrol-surge", "forward-reserve-preparation"].includes(o.orderId ?? ""));
  return JSON.stringify([campaign, ravellan, latticeTasks, deployed, actualProducts(world.intel)]);
}

function differences(a: string[], b: string[]) {
  return a.flatMap((order, i) => order === b[i] ? [] : [i]);
}

function neighbors(branches: Examined[]) {
  const edges = branches.map(() => new Map<string, number>());
  for (const [i, a] of branches.entries()) for (let j = i + 1; j < branches.length; j++) {
    const b = branches[j]!;
    if (a.choice.target !== b.choice.target) continue;
    const changed = differences(a.choice.orders, b.choice.orders);
    if (changed.length !== 1) continue;
    const issue = changed[0]!;
    edges[i]!.set(b.choice.orders[issue]!, j);
    edges[j]!.set(a.choice.orders[issue]!, i);
  }
  return edges;
}

/** B may have a higher token cost and still preserve an option that A forecloses. */
function preservesEdits(branches: Examined[], edges: Map<string, number>[], a: number, b: number, id: number) {
  const focal = differences(branches[a]!.choice.orders, branches[b]!.choice.orders)[0]!;
  const original = branches[b]!.choice.orders[focal];
  const replacement = branches[a]!.choice.orders[focal]!;
  // Include simultaneous edits of *all* other issues and any free retarget.
  // Preserving only immediate neighbours can miss a joint authority conflict.
  for (let index = 0; index < branches.length; index++) {
    if (branches[index]!.choice.orders[focal] !== original || !branches[index]!.cost.has(id)) continue;
    const substitute = edges[index]!.get(replacement);
    if (substitute === undefined || !branches[substitute]!.cost.has(id)) return false;
  }
  return true;
}

function contrast(worlds: World[], id: number, original: Examined, replacement: Examined) {
  function consequences(branch: Examined) {
    return {
      orders: branch.choice.orders, price: branch.cost.get(id),
      outcomes: branch.ends?.map((end) => Object.fromEntries([...end.results].map(([route, result]) => [route, outcomeKey(result)]))),
    };
  }
  const { prefix } = worlds[0]!;
  return {
    seeds: worlds.map((world) => world.prefix.state.seed), intent: directions[id]!,
    prior: commands(prefix).map((entry) => entry.finalOrders.map((o) => o.orderId!)),
    targets: original.worlds[0]!.prefix.state.latticeTasks?.map((t) => t.target) ?? [],
    original: consequences(original), replacement: consequences(replacement),
  };
}

export function choiceAudit() {
  const windows = [1, 2, 3, 4, 5].map((cycle) => ({
    cycle, minIssues: 99, maxIssues: 0, maxElasticAlternatives: 0, maxElasticIssues: 0, maxSinglePersonalIssues: 0, maxChoices: 0,
    informationSets: 0, comparisons: 0, indifferent: 0, tokenCostProtected: 0, otherChoiceProtected: 0,
    dominated: {} as Dictionary, cheaperEquivalent: 0, betterForSameOrLess: 0, attention: {} as Dictionary,
  }));
  const witnesses = new Map<string, ReturnType<typeof contrast>>();
  const recovery: Record<string, { threatened: number; option: number }> = {};
  const blockedRecovery: Dictionary = {};
  const elastic = new Set<string>();
  const exposure = v2BeaconExposureSchema.options;
  const consent = v2PartnerConsentSchema.options;
  const reserve = v2ReserveConditionSchema.options;

  function inspect(worlds: World[], ids: number[], branches: Examined[]) {
    const { state: { cycle, campaign: before } } = worlds[0]!.prefix;
    const summary = windows[cycle - 1]!;
    const issues = branches[0]!.choice.orders.length;
    summary.minIssues = Math.min(summary.minIssues, issues);
    summary.maxIssues = Math.max(summary.maxIssues, issues);
    summary.informationSets += ids.length;
    const edges = neighbors(branches);
    const next = branches.map((b) => b.ends ? "" : b.worlds.map(successor).join("|"));
    // Early test is conservative: accept a substitution only for an identical
    // successor. This preserves future recovery, policy, investment and timing.
    const covers = (a: number, b: number) => cycle === 5
      ? canSubstitute(branches[a]!.ends!, branches[b]!.ends!) : next[a] === next[b];
    const comparable = edges.map((neighbors, i) => new Set([...neighbors.values()].filter((j) => covers(i, j))));
    const profiles = new Map<string, number[]>();
    for (const id of ids) {
      const key = branches.map((b) => b.cost.get(id) ?? "-").join("");
      if (!profiles.has(key)) profiles.set(key, []);
      profiles.get(key)!.push(id);
    }

    for (const profile of profiles.values()) {
      const id = profile[0]!;
      const eligible = branches.filter((b) => b.cost.has(id));
      const untouched = eligible.find((b) => b.cost.get(id) === 0);
      assert.ok(untouched, "Missing the untouched staff package.");
      summary.maxChoices = Math.max(summary.maxChoices, eligible.length);
      const changed = new Set<string>();
      const collision = new Set<number>();
      const personal = new Map<number, number>();
      const eclipsed = new Set<number>();
      for (const [i, a] of branches.entries()) {
        const price = a.cost.get(id);
        if (price === undefined) continue;
        count(summary.attention, String(price), profile.length);
        for (const [alternate, j] of edges[i]!) {
          const b = branches[j]!;
          const otherPrice = b.cost.get(id);
          if (otherPrice === undefined) continue;
          const issue = differences(a.choice.orders, b.choice.orders)[0]!;
          const order = a.choice.orders[issue]!;
          const matches = comparable[i]!.has(j);
          const reverse = comparable[j]!.has(i);
          if (i < j) {
            summary.comparisons += profile.length;
            if (matches && reverse) summary.indifferent += profile.length;
          }
          if (price === 1 && otherPrice === 0 && !reverse) personal.set(i, issue);
          if (!matches || !reverse) {
            elastic.add(order);
            if (order !== untouched.choice.orders[issue] && (!reverse || price < otherPrice)) {
              changed.add(order);
              collision.add(issue);
            }
          }
          if (!matches || (reverse && price === otherPrice)) continue;
          if (price > otherPrice) {
            summary.tokenCostProtected += profile.length;
            continue;
          }
          if (!preservesEdits(branches, edges, i, j, id)) {
            summary.otherChoiceProtected += profile.length;
            continue;
          }
          eclipsed.add(j);
          if (reverse) summary.cheaperEquivalent += profile.length;
          else summary.betterForSameOrLess += profile.length;
          const key = alternate + " → " + order;
          count(summary.dominated, key, profile.length);
          if (!witnesses.has(key)) witnesses.set(key, contrast(worlds, id, b, a));
        }
      }
      const priced = new Set([...personal].filter(([i]) => !eclipsed.has(i)).map(([, issue]) => issue));
      summary.maxSinglePersonalIssues = Math.max(summary.maxSinglePersonalIssues, priced.size);
      summary.maxElasticAlternatives = Math.max(summary.maxElasticAlternatives, changed.size);
      summary.maxElasticIssues = Math.max(summary.maxElasticIssues, collision.size);
      const successors = eligible.map((b) => b.worlds[0]!.prefix.state.campaign);
      const check = (field: string, needed: boolean, exists: boolean) => {
        if (!needed) return;
        const row = recovery[cycle + "/" + field] ??= { threatened: 0, option: 0 };
        row.threatened += profile.length;
        if (exists) row.option += profile.length;
        else count(blockedRecovery, [cycle, field, before.reserveCondition, before.beaconPreparation,
          ...untouched.choice.orders].join("/"), profile.length);
      };
      if (cycle === 4 || cycle === 5) {
        check("reserve", before.reserveCondition !== "usable",
          successors.some((s) => reserve.indexOf(s.reserveCondition) < reserve.indexOf(before.reserveCondition)));
        check("coverage", before.beaconExposure !== "contained",
          successors.some((s) => exposure.indexOf(s.beaconExposure) < exposure.indexOf(before.beaconExposure)));
      }
      if (cycle === 3 || cycle === 5) {
        check("partner", before.partnerConsent !== "cooperative",
          successors.some((s) => consent.indexOf(s.partnerConsent) < consent.indexOf(before.partnerConsent)));
        check("preparation", before.beaconPreparation === "routine", successors.some((s) => s.beaconPreparation === "prepared"));
      }
      if (cycle === 4) check("liaison", before.latticeInvestment.state === "unreachable",
        successors.some((s) => s.liaisonObligation === "active"));
      if (cycle === 5) check("withdrawal", before.partnerConsent === "withdrawn",
        successors.some((s) => s.partnerConsent === "conditional" && s.politicalConcession === "active"));
    }
  }
  return { inspect, summary: () => ({ windows, recovery, blockedRecovery, elastic: [...elastic].sort(), witnesses: Object.fromEntries(witnesses) }) };
}
