import assert from "node:assert/strict";
import type { V2TerminalRoute } from "@brass-ledger/shared";
import { v2CrisisFamily } from "@brass-ledger/sim";
import { choiceAudit, type End, type Examined } from "./choices";
import { commands, content, directions, makeTree, seeds, split, type World } from "./tree";
import { actualProducts, type Product } from "./envelope";
import { checkTerminal, count, dominates, outcomeKey, routeSet, type Dictionary, type Outcome } from "./terminal";
import { targetAudit } from "./targets";

function example(world: World, route: V2TerminalRoute) {
  const { state } = world.prefix;
  return {
    seed: state.seed, intent: state.standingIntent!,
    orders: commands(world.prefix).map((command) => command.finalOrders.map((order) => order.orderId!)),
    targets: state.latticeTasks?.map((t) => t.target) ?? [], route,
  };
}

export function auditGraph(envelope: Map<string, Product[]>) {
  const tree = makeTree(envelope);
  const choices = choiceAudit();
  const targets = targetAudit();
  const terminals = new Set<string>();
  const frontiers = new Map<string, Map<string, Outcome>>();
  const counts = [1, 2, 3, 4, 5, 6].map((cycle) => ({ cycle, actionHistories: 0, withDirections: 0, noGuaranteedSurvival: 0 }));
  const endings: Dictionary = {};
  const crises: Dictionary = {};
  const menus: Dictionary = {};
  const byCapability: Record<string, Dictionary> = {};
  const cases: Dictionary = {};
  const emergency: Record<string, { histories: number; endings: Dictionary; seeds: Dictionary }> = {};
  const blockers: Dictionary = {};
  const witnesses: Record<string, ReturnType<typeof example>> = {};
  let comparisons = 0;
  let responses = 0;
  let finalSets = 0;

  function resolve(world: World, weight: number): End {
    const { prefix, intel } = world;
    const { campaign, seed } = prefix.state;
    const r6 = prefix.actionLedger.at(-1);
    assert.ok(r6?.kind === "ravellan-decision" && r6.cycle === 6);
    const crisis = v2CrisisFamily(r6.decision.action);
    const results = checkTerminal(campaign, crisis, intel);
    const menu = routeSet([...results.keys()]);
    const { attributionSourceUse: source, ...position } = campaign;
    // Stable semantic support and source information. Ledger hashes differ
    // between otherwise identical cases, so they are not player-state axes.
    terminals.add(JSON.stringify([crisis, position, source.state,
      source.state === "used" ? [source.direction, source.supportingCorroborationGroupIds] : null,
      actualProducts(intel)]));
    const capability = campaign.latticeInvestment.state === "operational" ? "lattice"
      : campaign.liaisonObligation === "none" ? "neither" : "liaison";
    count(crises, crisis, weight);
    count(menus, menu, weight);
    count(cases, intel.publicCaseBasis.state + "/" + intel.publicCaseBasis.direction, weight);
    if (intel.publicCaseBasis.state === "tentative") count(blockers, intel.publicCaseBasis.blocker, weight);
    if (source.state === "used") {
      assert.ok(!results.has("hold-and-expose"));
      witnesses["used/" + source.direction] ??= example(world, [...results.keys()][0]!);
    }
    if (crisis === "seizure-underway" && intel.publicCaseBasis.state === "credible-source-sensitive")
      assert.notEqual(intel.publicCaseBasis.direction, "coercion");
    for (const [route, result] of results) {
      const className = result.terminal.classification;
      if (route === "emergency-mobilisation") {
        const conditions = [campaign.beaconExposure, campaign.beaconPreparation, campaign.reserveCondition].join("/");
        const row = emergency[conditions] ??= { histories: 0, endings: {}, seeds: {} };
        row.histories++;
        count(row.endings, className, weight);
        count(row.seeds, seed, weight);
        if (conditions === "open/routine/strained") witnesses["emergency/" + className] ??= example(world, route);
      }
      witnesses["outcome/" + className] ??= example(world, route);
      witnesses["route/" + route] ??= example(world, route);
      witnesses["menu/" + menu] ??= example(world, route);
      witnesses["crisis/" + crisis] ??= example(world, route);
      witnesses["warning/" + intel.delta.warningChange] ??= example(world, route);
      if (route === "hold-and-expose") witnesses["held/" + intel.publicCaseBasis.direction] ??= example(world, route);
      if (result.terminal.severeCosts.includes("overreaction")) witnesses.overreaction ??= example(world, route);
      const profiles = frontiers.get(seed) ?? new Map<string, Outcome>();
      profiles.set(outcomeKey(result), result);
      frontiers.set(seed, profiles);
      count(endings, className, weight);
      count(byCapability[capability] ??= {}, className, weight);
    }
    comparisons += results.size * (results.size - 1) / 2;
    responses += weight * results.size;
    finalSets += results.size;
    return { crisis, results };
  }

  // Backward induction over observable histories. At each decision at least
  // one order has to work in *all* still-indistinguishable worlds. Later orders
  // can diverge only once the player has seen a different situation or report.
  function visit(worlds: World[], ids: number[], pairing?: ReturnType<typeof targets.start>) {
    const { cycle } = worlds[0]!.prefix.state;
    counts[cycle - 1]!.actionHistories += worlds.length;
    counts[cycle - 1]!.withDirections += worlds.length * ids.length;
    let viable = new Set(ids);
    for (const group of split(worlds)) {
      const lattice = cycle === 4 && group[0]!.prefix.state.campaign.latticeInvestment.state === "operational" ? targets.start() : undefined;
      const wins = new Set<number>();
      const branches: Examined[] = tree.branches(group, ids);
      for (const branch of branches) {
        if (cycle === 5) {
          branch.ends = branch.worlds.map((w) => resolve(w, branch.ids.length));
          const n = branch.worlds.length * branch.ids.length;
          counts[5]!.withDirections += n;
          counts[5]!.actionHistories += branch.worlds.length;
          // The response menu and the overt crisis are now visible. Contract
          // 27 uses only that public state, so the results are known by group.
          const failed = branch.ends.filter(({ results }) =>
            ![...results.values()].some(({ terminal: t }) => t.beaconHeld && t.partnerAccess));
          counts[5]!.noGuaranteedSurvival += failed.length * branch.ids.length;
          if (!failed.length) for (const id of branch.ids) wins.add(id);
        } else {
          for (const id of visit(branch.worlds, branch.ids, lattice)) wins.add(id);
        }
      }
      choices.inspect(group, ids, branches);
      pairing?.observe(group, branches);
      lattice?.finish();
      counts[cycle - 1]!.noGuaranteedSurvival += (ids.length - wins.size) * group.length;
      viable = new Set([...viable].filter((id) => wins.has(id)));
    }
    return viable;
  }
  const universalSurvival = visit(tree.opening(), directions.map((_, i) => i));
  const frontier = Object.fromEntries([...frontiers].map(([seed, candidates]) => [seed,
    [...candidates].filter(([, b]) => ![...candidates.values()].some((a) => dominates(a, b))).map(([key]) => key).sort()]));
  const mechanics = tree.summarize();
  const choice = choices.summary();
  const allOrders = Object.values(content.recommendation.agenda).flatMap((issues) => issues.flatMap((i) => i.courses.map((c) => c.id)));
  const inelastic = allOrders.filter((id) => !choice.elastic.includes(id));
  return {
    seeds, standingDirections: directions.length, counts, mechanics, universalSurvival: universalSurvival.size,
    responses, finalSets, comparisons, distinctTerminalInputs: terminals.size,
    endings, crises, menus, byCapability, cases, blockers, emergency, frontier, inelastic,
    choice, lattice: targets.summary(), witnesses,
  };
}
