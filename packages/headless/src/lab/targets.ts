import assert from "node:assert/strict";
import type { V2HqBeliefSnapshot } from "@brass-ledger/shared";
import { type Examined } from "./choices";
import { count, outcomeKey, routeSet, type Dictionary } from "./terminal";
import { commandBefore, content, directions, type World } from "./tree";

function headlines(intel: V2HqBeliefSnapshot) {
  return [
    [intel.assessment.direction, intel.assessment.picture, intel.assessment.basisPattern].join("/"),
    intel.warning.state,
    intel.publicCaseBasis.state + "/" + intel.publicCaseBasis.direction,
  ];
}

type Sequence = {
  fifth: string[];
  final: string[];
  defaults: Set<string>;
  priorities: Set<string>;
  choices: Map<string, { costs: Map<number, number>; menu: string; outcomes: string }>;
};

function differs(a: Set<string>, b: Set<string>) {
  return a.size !== b.size || [...a].some((p) => !b.has(p));
}

/**
 * Pair all six target orders, fixing the C4 pre-task history, hidden opening
 * and operational order. Compare C6 effects only where a common C5 package is
 * affordable under a common direction. Distinct reports alone earn no credit.
 */
export function targetAudit() {
  const contrast: Dictionary = {};
  const advantages: Record<string, Set<string>> = {};
  const defaultComparisons: Record<string, Set<string>> = {};
  const orders = Object.entries(content.recommendation.collection.defaultOrder)
    .map(([priority, order]) => [priority, order.slice(0, 2).map((id) => id.split("-")[0]).join("→")] as const);
  let positions = 0;
  function start() {
    const cases = new Map<string, Map<string, Sequence>>();
    function observe(group: World[], branches: Examined[]) {
      for (const [i, world] of group.entries()) {
        const { prefix } = world;
        const operation = commandBefore(prefix).finalOrders.map((o) => o.orderId).join("/");
        const key = prefix.state.seed + "/" + operation;
        const sequences = cases.get(key) ?? new Map<string, Sequence>();
        cases.set(key, sequences);
        for (const branch of branches) {
          const final = branch.worlds[i]!;
          const tasks = final.prefix.state.latticeTasks;
          assert.ok(tasks?.[1] && tasks[0].target !== tasks[1].target);
          const label = tasks.map((task) => task.target.split("-")[0]!).join("→");
          const entry = sequences.get(label) ?? {
            fifth: headlines(world.intel), final: headlines(final.intel), defaults: new Set<string>(), priorities: new Set<string>(), choices: new Map(),
          };
          // An unspent source has the same C5 physical orders with an optional
          // Hold issue as without it. Compare those branches as a matched pair.
          const actions = branch.choice.orders.filter((o) => o !== "hold-attribution").join("/");
          for (const id of branch.ids) entry.priorities.add(directions[id]!.mainPriority);
          const delegated = branch.ids.filter((id) => !branch.cost.get(id));
          if (delegated.length) entry.defaults.add(actions + "/" + delegated.join(","));
          const results = branch.ends![i]!.results;
          entry.choices.set(actions, { costs: branch.cost, menu: routeSet([...results.keys()]),
            outcomes: [...results.values()].map(outcomeKey).sort().join(",") });
          sequences.set(label, entry);
        }
      }
    }
    function finish() {
      for (const sequences of cases.values()) {
        positions++;
        assert.equal(sequences.size, 6, "Not all six ordered sets of Lattice targets reached the finale.");
        const pairs = [...sequences];
        for (const [i, [first, a]] of pairs.entries()) for (const [second, b] of pairs.slice(i + 1)) {
          count(contrast, "comparisons");
          const betterA = advantages[first + " vs " + second] ??= new Set<string>();
          const betterB = advantages[second + " vs " + first] ??= new Set<string>();
          function record(label: string, priorities: Set<string>, better: Set<string>, kind: string) {
            better.add(kind);
            for (const [priority, staff] of orders) {
              if (staff === label && priorities.has(priority)) {
                (defaultComparisons[priority] ??= new Set()).add(label === first ? second : first);
              }
            }
          }
          for (const [priority] of orders) defaultComparisons[priority] ??= new Set();
          for (const window of ["fifth", "final"] as const) {
            const labels = ["assessment", "warning", "case"];
            for (let k = 0; k < 3; k++) {
              if (a[window][k] === b[window][k]) continue;
              count(contrast, window + "/" + labels[k]);
              if (k === 1) {
                if (a[window][k] === "usable") record(first, a.priorities, betterA, window + "/warning");
                if (b[window][k] === "usable") record(second, b.priorities, betterB, window + "/warning");
              }
              // At C5 count a public case only if a valid package can use it.
              // A different claim direction by itself never counts as better.
              if (window === "fifth" && k === 2) {
                const users = (seq: Sequence) => new Set([...seq.choices].flatMap(([orders, entry]) =>
                  orders.includes("use-attribution") ? [...entry.costs.keys()].map((id) => directions[id]!.mainPriority) : []));
                const left = users(a), right = users(b);
                if (left.size && !right.size) record(first, left, betterA, "fifth/case");
                if (right.size && !left.size) record(second, right, betterB, "fifth/case");
              }
            }
          }
          if (differs(a.defaults, b.defaults)) count(contrast, "staff");
          let different = a.choices.size !== b.choices.size, routes = false, ending = false;
          for (const [actions, candidate] of a.choices) {
            const paired = b.choices.get(actions);
            if (!paired) { different = true; continue; }
            const common = [...candidate.costs].find(([id]) => paired.costs.has(id));
            if (!common) { different = true; continue; }
            if (candidate.costs.size !== paired.costs.size
              || [...candidate.costs].some(([id, tokens]) => paired.costs.get(id) !== tokens)) different = true;
            if (candidate.menu.includes("hold") !== paired.menu.includes("hold")) {
              const matched = new Set([...candidate.costs.keys()].filter((id) => paired.costs.has(id)).map((id) => directions[id]!.mainPriority));
              if (candidate.menu.includes("hold")) record(first, matched, betterA, "final/hold");
              else record(second, matched, betterB, "final/hold");
            }
            routes ||= candidate.menu !== paired.menu;
            ending ||= candidate.outcomes !== paired.outcomes;
          }
          if (different) count(contrast, "affordablePackages");
          if (routes) count(contrast, "menu");
          if (ending) count(contrast, "outcomes");
        }
      }
    }
    return { observe, finish };
  }
  function summary() {
    const capabilityWitnesses = Object.fromEntries(Object.entries(advantages).map(([label, values]) => [label, [...values].sort()]));
    const defaultAdvantages = Object.fromEntries(Object.entries(defaultComparisons).map(([priority, against]) => [priority, [...against].sort()]));
    return { positions, contrast, capabilityWitnesses, defaultAdvantages,
      noWarningOrDisclosureAdvantage: Object.keys(advantages).filter((key) => !advantages[key]!.size) };
  }
  return { start, summary };
}
