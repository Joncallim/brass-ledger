// No policy sees the private world, a frontier, a simulation result, a future
// branch, or the campaign seed. The normal draft validator checks legality.
import assert from "node:assert/strict";
import type { V2CampaignWindow, V2StandingIntent } from "@brass-ledger/shared";
import { v2Sha256 } from "@brass-ledger/sim";
import { runKestrelCampaign, type KestrelCampaignRun } from "../v2-campaign";
import { cartesian, commands, content, directions, seeds } from "./tree";
import { count, noWorse, routeSet, type Dictionary, type Outcome } from "./terminal";
import type { auditGraph } from "./graph";

const generic = ["delegate-all", "intervene-all-where-legal", "random-valid"] as const;
// Four fixed directions. A list of priorities breaks ties lexicographically,
// never by adding up points or looking at which package would win.
const fixed = {
  "recovery-first": {
    intent: { mainPriority: "beacon-security", redLine: "reserve-readiness", toleratedCost: "weaker-deterrence", defaultStyle: "quiet-preparation" },
    priorities: ["ordinary-watch", "quiet-escort", "hold-reserve", "recover-reserve", "emergency-consolidation", "honour-consultation", "quiet-reinforce-beacon", "quiet-denial"],
  },
  "deterrence-first": {
    intent: { mainPriority: "beacon-security", redLine: "civilian-shipping", toleratedCost: "reserve-strain", defaultStyle: "visible-deterrence" },
    priorities: ["reinforce-watch", "visible-patrol-surge", "forward-reserve-preparation", "press-visible-advantage", "visible-reinforce-beacon", "keep-reserve-forward", "joint-visible-denial"],
  },
  "intelligence-first": {
    intent: { mainPriority: "ravellan-understanding", redLine: "partner-consultation", toleratedCost: "political-friction", defaultStyle: "quiet-preparation" },
    priorities: ["protect-lattice-c1", "protect-lattice-c2", "protect-lattice-c3", "reroute-and-monitor", "focus-staging-collection", "operational-sequence", "landing-force-staging", "hold-attribution", "hold-and-expose"],
  },
  "coalition-first": {
    intent: { mainPriority: "partner-cooperation", redLine: "partner-consultation", toleratedCost: "weaker-deterrence", defaultStyle: "partner-consultation" },
    priorities: ["formal-consultation-agreement", "joint-non-attributive-warning", "reassure-partner", "request-partner-liaison", "honour-consultation", "joint-visible-denial"],
  },
} satisfies Record<string, { intent: V2StandingIntent; priorities: string[] }>;
type Style = typeof generic[number] | keyof typeof fixed;
type Provider = Parameters<typeof runKestrelCampaign>[0]["provider"];
type Command = Extract<V2CampaignWindow, { kind: "command" }>;

function draft(window: Command, actions: readonly string[]) {
  const target = window.collection?.targets.find((id) => actions.includes(id));
  return {
    dispositions: window.issues.map(({ id, recommendedOrderId }, i) => actions[i] === recommendedOrderId
      ? { kind: "delegate", issueId: id } : { kind: "intervene", issueId: id, orderId: actions[i] }),
    latticeTargetOverride: target === window.collection?.defaultTarget ? null : target,
  };
}

export function choose(style: Style): Provider {
  return (window, review) => {
    const alternatives = window.kind === "confrontation" ? window.routes.map((route) => [route])
      : cartesian(window.issues.map((issue) => issue.orders.map((o) => o.id))).flatMap((orders) =>
        window.collection ? window.collection.targets.map((target) => [...orders, target]) : [orders]);
    const tokens = (ids: string[]) => window.kind === "command"
      ? window.issues.filter((issue, i) => issue.recommendedOrderId !== ids[i]).length : 0;
    const proposals = alternatives.filter((ids) => window.kind === "confrontation" || tokens(ids) <= window.attention);
    if (style === "random-valid") {
      // A hash permutation is deterministic for the public decision window.
      const order = new Map(proposals.map((ids) => [ids, v2Sha256([window.standingIntent, window.cycle, ids])]));
      proposals.sort((a, b) => order.get(a) === order.get(b) ? 0 : order.get(a)! < order.get(b)! ? -1 : 1);
    } else if (style === "intervene-all-where-legal") proposals.sort((a, b) => tokens(b) - tokens(a));
    else {
      const priorities = style === "delegate-all" ? [] : fixed[style].priorities;
      proposals.sort((a, b) => {
        for (const order of priorities) if (a.includes(order) !== b.includes(order)) return a.includes(order) ? -1 : 1;
        return tokens(a) - tokens(b);
      });
    }
    for (const proposal of proposals) {
      if (window.kind === "confrontation") return { route: proposal[0] };
      const result = draft(window, proposal);
      // Staff defaults must succeed outright. Never substitute a different
      // decision to rescue a broken all-delegate package.
      if (style === "delegate-all" || review(result).valid) return result;
    }
    throw new Error("No legal complete order package.");
  };
}

export function policyDominates(a: Outcome[], b: Outcome[]) {
  assert.equal(a.length, b.length);
  return a.every((value, i) => noWorse(value, b[i]!)) && a.some((value, i) => !noWorse(b[i]!, value));
}

function signature(run: KestrelCampaignRun) {
  return JSON.stringify([commands(run.session).map((e) => e.finalOrders.map((o) => o.orderId)), run.session.state.latticeTasks,
    run.debrief.response, run.debrief.outcome]);
}

export async function policyAudit() {
  const styles: Style[] = [...generic, ...Object.keys(fixed) as (keyof typeof fixed)[]];
  const results = new Map<Style, { outcome: Outcome; signature: string }[]>();
  const outcomes: Record<string, Dictionary> = {};
  const effort: Record<string, Dictionary> = {};
  let completed = 0;
  for (const style of styles) {
    const rows: { outcome: Outcome; signature: string }[] = [];
    const intents = style in fixed ? [fixed[style as keyof typeof fixed].intent] : directions;
    const provider = choose(style);
    for (const seed of seeds) for (const intent of intents) {
      const run = await runKestrelCampaign({ content, seed, intent, provider });
      const { campaign, terminal } = run.session.state;
      assert.ok(terminal);
      assert.deepEqual(run.windows.map(({ brief }) => brief), run.debrief.whatHqBelieved);
      count(outcomes[style] ??= {}, terminal.classification);
      for (const command of commands(run.session)) count(effort[style] ??= {}, String(command.interventionCost));
      rows.push({ outcome: { campaign, terminal }, signature: signature(run) });
      completed++;
    }
    results.set(style, rows);
  }

  // Compare generic policies on all 243 matched pairs. A fixed policy keeps
  // its stated direction for each seed, even against an 81-direction cohort.
  const dominates: string[] = [];
  const same: string[] = [];
  for (const a of styles) for (const b of styles) if (a !== b) {
    const left = results.get(a)!, right = results.get(b)!;
    const n = Math.max(left.length, right.length);
    const expand = (list: typeof left) => Array.from({ length: n }, (_, i) => list[Math.floor(i * list.length / n)]!);
    const x = expand(left), y = expand(right);
    if (policyDominates(x.map((v) => v.outcome), y.map((v) => v.outcome))) dominates.push(a + " over " + b);
    if (a < b && x.every((v, i) => v.signature === y[i]!.signature)) same.push(a + " and " + b);
  }
  const defaultRuns = results.get("delegate-all")!;
  const changes: Dictionary = {};
  for (const field of Object.keys(directions[0]!) as (keyof V2StandingIntent)[]) {
    for (const [i, a] of directions.entries()) for (const [j, b] of directions.entries()) {
      if (i >= j || a[field] === b[field] || JSON.stringify({ ...a, [field]: b[field] }) !== JSON.stringify(b)) continue;
      const label = field + "/" + a[field] + " vs " + b[field];
      changes[label] ??= 0;
      for (let seed = 0; seed < seeds.length; seed++) {
        const offset = seed * directions.length;
        if (defaultRuns[i + offset]!.signature !== defaultRuns[j + offset]!.signature) count(changes, label);
      }
    }
  }
  return { completed, outcomes, effort, dominates, same, changes,
    universal: styles.filter((style) => dominates.filter((label) => label.startsWith(style + " over ")).length === styles.length - 1) };
}

export async function replayExamples(witnesses: ReturnType<typeof auditGraph>["witnesses"]) {
  const digests: Record<string, string> = {};
  for (const [reason, { seed, intent, orders, targets, route }] of Object.entries(witnesses)) {
    const run = await runKestrelCampaign({ content, seed, intent, provider(window) {
      if (window.kind === "confrontation") return { route };
      const actions = [...orders[window.cycle - 1]!];
      if (window.collection) actions.push(targets[window.cycle - 4]!);
      return draft(window, actions);
    } });
    const terminal = run.session.actionLedger.at(-1);
    assert.ok(terminal?.kind === "terminal-response");
    assert.equal(terminal.terminalCommand.route, route);
    assert.deepEqual(commands(run.session).map((e) => e.finalOrders.map((o) => o.orderId)), orders);
    assert.deepEqual(run.session.state.latticeTasks?.map((task) => task.target) ?? [], targets);
    const window = run.windows.at(-1)!;
    assert.equal(window.kind, "confrontation");
    const [kind, expected] = reason.split("/");
    if (kind === "outcome" || kind === "emergency") assert.equal(run.debrief.outcome.classification, expected);
    if (kind === "crisis") assert.equal(window.crisis, expected);
    if (kind === "menu") assert.equal(routeSet(window.routes), expected);
    if (kind === "route") assert.equal(route, expected);
    if (kind === "overreaction") assert.ok(run.debrief.outcome.severeCosts.includes("overreaction"));
    if (kind === "held" || kind === "used") {
      const source = run.session.state.campaign.attributionSourceUse;
      assert.equal(source.state, "used");
      assert.equal(source.direction, expected);
      assert.equal(source.usedAtCycle, kind === "held" ? 6 : 5);
      assert.equal(new Set(source.supportingEvidenceInstanceIds).size, 2);
      assert.equal(new Set(source.supportingCorroborationGroupIds).size, 2);
      if (kind === "used") {
        assert.deepEqual(commands(run.session)[4]!.postState.campaign.attributionSourceUse, source);
        assert.ok(!window.routes.includes("hold-and-expose"));
      }
    }
    digests[reason] = run.session.finalStateDigest;
  }
  return digests;
}
