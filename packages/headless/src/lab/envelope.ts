// Independent test oracle for 23B–D. The broad signal combinations intentionally
// include impossible orders. Only graph.ts counts real playable packages.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  v2LatticeTargetSchema, type V2EvidenceDefinitionId as Definition,
  type V2HqBeliefSnapshot, type V2LatticeTarget, type V2RavellanDecision as Decision,
  type V2RavellanObservation as Observation, type V2RavellanPosture,
} from "@brass-ledger/shared";
import { activeV2RavellanObservations, chooseV2RavellanAction, v2Sha256 } from "@brass-ledger/sim";
import { count, type Dictionary } from "./terminal";

const vectorsPath = "../../../../Brass Ledge Documentation/GROCER/POTATO/V2/23D-HQ-BELIEF-STATE-SPACE-VECTORS.json";
export const vectors = JSON.parse(readFileSync(new URL(vectorsPath, import.meta.url), "utf8"));

const shipping = ["quiet-escort", "visible-patrol-surge", "reroute-and-monitor"];
const options = [false, true] as const;
type SignalPackage = {
  coverage?: "credible" | "weak";
  unity?: "coherent" | "fractured";
  visibility?: "demonstrated" | "withheld";
  discovery?: boolean;
  deployment?: boolean;
  transport?: string;
};

// Independent public-signal envelope from 37A, including the otherwise
// restricted C5 authority and public-use combinations.
function signalDomains() {
  const domains: SignalPackage[][] = [[], [], [], [], []];
  for (const reinforced of options) for (const promise of options) {
    domains[0]!.push({ coverage: reinforced ? "credible" : "weak", unity: promise ? "coherent" : undefined });
  }
  for (const transport of shipping) for (const unity of [undefined, "coherent", "fractured"] as const) {
    const deployment = transport === "visible-patrol-surge";
    domains[1]!.push({ transport, deployment, coverage: deployment ? "credible" : undefined, unity,
      discovery: unity === "fractured", visibility: deployment ? "demonstrated" : "withheld" });
  }
  for (const deployment of options) for (const reassure of options) {
    domains[2]!.push({ deployment, coverage: deployment ? "credible" : undefined, unity: reassure ? "coherent" : undefined });
  }
  domains[3]!.push({ coverage: "weak" }, { coverage: "credible", discovery: true },
    { coverage: "credible", visibility: "demonstrated", deployment: true });
  for (const beacon of ["quiet", "visible", "hold"]) for (const forward of options)
  for (const authority of ["joint", "concession", "unilateral", "withdrawn"]) for (const disclose of options) {
    domains[4]!.push({
      coverage: beacon === "visible" || forward ? "credible" : beacon === "hold" ? "weak" : undefined,
      discovery: beacon === "visible" || disclose,
      visibility: beacon === "visible" ? "demonstrated" : undefined,
      unity: authority === "withdrawn" ? undefined : authority === "unilateral" ? "fractured" : "coherent",
    });
  }
  return domains;
}

export function projectionKey(shippingOrder: string, decisions: readonly Decision[]) {
  // C1 preserves its opening values. Every later pre-state is the previous post-state.
  return [shippingOrder, ...decisions.map((d) =>
    [d.matchedPolicyRowId, d.action, d.nextPosture, d.nextPreparation].join("/"))].join("|");
}

function enumerateProjections() {
  const domains = signalDomains();
  const projections = new Map<string, { decisions: Decision[]; reroute: boolean }>();
  let histories = 0;
  function walk(posture: V2RavellanPosture, preparation: Decision["nextPreparation"], prior: Decision[],
    observations: Observation[], deployed: boolean, transport: string) {
    const cycle = prior.length + 1;
    const next = chooseV2RavellanAction({ cycle, posture, preparation, activeObservations: activeV2RavellanObservations(observations, cycle) });
    const decisions = [...prior, next];
    if (cycle === 6) {
      histories++;
      projections.set(projectionKey(transport, decisions), { decisions, reroute: transport === "reroute-and-monitor" });
      return;
    }
    const origin = { observedCycle: cycle, source: "envelope" };
    for (const p of domains[cycle - 1]!) {
      const seen = [...observations];
      if (p.coverage) seen.push({ ...origin, signal: "beacon_coverage_signal", value: p.coverage });
      if (p.visibility) seen.push({ ...origin, signal: "visible_denial_signal", value: p.visibility });
      if (p.unity) seen.push({ ...origin, signal: "coalition_unity_signal", value: p.unity });
      if (p.discovery) seen.push({ ...origin, signal: "ravellan_discovery_signal", value: "suspected" });
      if (deployed && p.deployment) seen.push({ ...origin, signal: "reserve_exhaustion_signal", value: "suspected" });
      walk(next.nextPosture, next.nextPreparation, decisions, seen, deployed || !!p.deployment, p.transport ?? transport);
    }
  }
  walk("testing", "none", [], [], false, "");
  walk("genuine_preparation", "developing", [], [], false, "");
  walk("coercive_feint", "none", [], [], false, "");
  return { histories, projections };
}

type Result = V2LatticeTarget | "liaison";
export function scheduleKey(projection: string, focused: boolean, tasks: readonly Result[]) {
  return [projection, Number(focused), ...tasks].join("|");
}

function collectionSchedules() {
  const schedules: Result[][] = [[], ["liaison"]];
  for (const a of v2LatticeTargetSchema.options) for (const b of v2LatticeTargetSchema.options) {
    if (a !== b) schedules.push([a, b]);
  }
  return schedules;
}

// Each record is [direction, diagnostic, assessment through, warning through,
// independent public group]. An eligible report remains public-current to C6.
const reports = {
  "opening-pressure-ambiguous": [null, false, 2, 0, null],
  "shipping-probe-ambiguous": [null, false, 3, 0, null],
  "staging-logistics-anomaly": ["preparation", false, 4, 0, null],
  "combat-elements-dispersed": ["coercion", false, 4, 0, null],
  "cycle4-pressure-pattern-ambiguous": [null, false, 5, 0, null],
  "reroute-auxiliary-coercive": ["coercion", false, 5, 0, null],
  "reroute-auxiliary-unclear": [null, false, 5, 0, null],
  "focused-staging-buildup": ["preparation", false, 6, 5, "physical-staging"],
  "focused-staging-empty": ["coercion", false, 5, 0, "physical-staging"],
  "lattice-landing-concentration": ["preparation", true, 6, 6, "physical-staging"],
  "lattice-landing-dispersed": ["coercion", false, 6, 0, "physical-staging"],
  "lattice-auxiliary-coercive": ["coercion", true, 6, 0, "auxiliary-tasking"],
  "lattice-auxiliary-mixed": [null, false, 6, 0, null],
  "lattice-sync-preparation-sequence": ["preparation", true, 6, 0, "operational-sequence"],
  "lattice-sync-preparation-signal": ["preparation", false, 6, 0, "operational-sequence"],
  "lattice-sync-coercive-sequence": ["coercion", false, 6, 0, "operational-sequence"],
  "lattice-sync-partial": [null, false, 6, 0, null],
  "liaison-auxiliary-coercive-links": ["coercion", false, 6, 0, "partner-liaison"],
  "liaison-auxiliary-unclear": [null, false, 6, 0, null],
} as const satisfies Record<Definition, readonly [string | null, boolean, number, number, string | null]>;

type Occurrence = [number, Definition];
const coercive = (decision: Decision) => ["probe_shipping", "seed_deception"].includes(decision.action);

function produce(decisions: Decision[], reroute: boolean, focused: boolean, tasks: Result[]): Occurrence[] {
  const c2 = decisions[1]!, c4 = decisions[3]!, c5 = decisions[4]!;
  const history: Occurrence[] = [[1, "opening-pressure-ambiguous"], [2, "shipping-probe-ambiguous"],
    [3, "combat-elements-dispersed"], [3, "staging-logistics-anomaly"], [4, "cycle4-pressure-pattern-ambiguous"]];
  if (reroute) history.push([3, c2.nextPreparation === "none" && coercive(c2) ? "reroute-auxiliary-coercive" : "reroute-auxiliary-unclear"]);
  if (focused) history.push([4, c4.nextPreparation === "none" ? "focused-staging-empty" : "focused-staging-buildup"]);
  // Both questions observe the same C5 facts. No terminal decision is read.
  const links = c5.nextPreparation === "none" && coercive(c5);
  const preparations = [c4, c5].filter((d) => d.action === "prepare_beacon_seizure").length;
  const mapped: Record<Result, Definition> = {
    "landing-force-staging": c5.nextPreparation === "none" ? "lattice-landing-dispersed" : "lattice-landing-concentration",
    "auxiliary-tasking": links ? "lattice-auxiliary-coercive" : "lattice-auxiliary-mixed",
    "operational-sequence": preparations === 2 ? "lattice-sync-preparation-sequence" : preparations === 1
      ? "lattice-sync-preparation-signal" : [c4, c5].some(coercive) ? "lattice-sync-coercive-sequence" : "lattice-sync-partial",
    liaison: links ? "liaison-auxiliary-coercive-links" : "liaison-auxiliary-unclear",
  };
  tasks.forEach((task, i) => history.push([5 + i, mapped[task]]));
  return history.sort();
}

export type Product = {
  headline: (string | null)[];
  basis: (string | null)[];
  warningId: Definition | null;
  support: string[];
  blocker: string | null;
  seen: Definition[];
  current: number[];
};

function products(records: Occurrence[], cycle: number): Product {
  const seen = records.filter(([c]) => c <= cycle).map(([, id]) => id);
  const current = seen.filter((id) => {
    if (id.startsWith("reroute-")) return !seen.some((d) => d.startsWith("lattice-auxiliary-") || d.startsWith("liaison-"));
    if (id.startsWith("focused-")) return !seen.some((d) => d.startsWith("lattice-landing-"));
    if (id === "combat-elements-dispersed") return !seen.includes("focused-staging-buildup");
    if (id === "staging-logistics-anomaly") return !seen.includes("focused-staging-empty");
    return true;
  });
  const assessment = current.filter((id) => reports[id][2] >= cycle);
  const warning = current.filter((id) => reports[id][3] >= cycle);
  const eligible = current.filter((id) => reports[id][4] !== null)
    .sort((a, b) => Number(reports[b][1]) - Number(reports[a][1]) || seen.indexOf(b) - seen.indexOf(a));
  const direction = (id: Definition) => reports[id][0];
  const p = "preparation", c = "coercion";
  const diagnostics = assessment.filter((id) => reports[id][1]).map(direction);
  const directions = assessment.map(direction);
  const lead = diagnostics.length ? diagnostics : directions;
  const answer = lead.includes(p) === lead.includes(c) ? "unclear" : lead.includes(p) ? p : c;
  const mixed = directions.includes(p) && directions.includes(c);
  const picture = answer === "unclear" && mixed ? "conflicted" : diagnostics.length && !mixed ? "coherent" : "weak";
  const grade = diagnostics.length ? "diagnostic" : "indicator";
  const pattern = answer === "unclear" ? (mixed ? grade + "-conflict" : "no-direction")
    : grade + "-" + answer + (diagnostics.length ? (mixed ? "-qualified" : "-clear") : "");
  const candidate = eligible[0];
  const competing = eligible.map(direction).includes(p) && eligible.map(direction).includes(c);
  const support = competing ? [eligible.find((id) => direction(id) === p)!, eligible.find((id) => direction(id) === c)!]
    : eligible.slice(0, 2);
  const groups = support.map((id) => reports[id][4]!);
  const opposing = candidate && directions.some((d) => d && d !== direction(candidate));
  const claim = !candidate ? "none" : !competing && !opposing && reports[candidate][1] && new Set(groups).size === 2
    ? "credible-source-sensitive" : "tentative";
  const blocker = claim !== "tentative" ? null : competing ? "competing-public-cases" : opposing ? "contrary-current-evidence"
    : candidate && reports[candidate][1] ? "no-independent-corroboration" : "no-diagnostic-basis";
  const tail = [warning.length ? "usable" : "none", claim, !candidate || competing ? null : direction(candidate)];
  return { headline: [answer, picture, ...tail], basis: [pattern, ...tail], warningId: warning[0] ?? null, seen, support: groups, blocker,
    current: [new Set([...assessment, ...warning, ...eligible]).size, assessment.length, warning.length, eligible.length] };
}

export function actualProducts(snapshot: V2HqBeliefSnapshot) {
  const { assessment, warning, publicCaseBasis: claim } = snapshot;
  const tail = [warning.state, claim.state, claim.direction];
  return { headline: [assessment.direction, assessment.picture, ...tail], basis: [assessment.basisPattern, ...tail],
    support: claim.supportingCorroborationGroupIds, blocker: claim.state === "tentative" ? claim.blocker : null };
}

function sorted(rows: Iterable<string>) {
  return [...new Set(rows)].sort().map((row) => JSON.parse(row));
}
export function auditEnvelope() {
  const { histories, projections } = enumerateProjections();
  const schedules = new Map<string, Product[]>();
  const semantic = new Map<string, Product[]>();
  const terminal = new Map<string, Set<string>>();
  const upgrade: Dictionary = {};
  const warnings: Dictionary = {};
  for (const [projection, { decisions, reroute }] of projections) {
    let noTask: string | undefined;
    for (const focused of options) for (const tasks of collectionSchedules()) {
      const evidence = produce(decisions, reroute, focused, tasks);
      const key = JSON.stringify(evidence.map(([cycle, id]) => [id, cycle]).sort());
      let cuts = semantic.get(key);
      if (!cuts) {
        cuts = Array.from({ length: 6 }, (_, i) => products(evidence, i + 1));
        semantic.set(key, cuts);
      }
      schedules.set(scheduleKey(projection, focused, tasks), cuts);
      const action = decisions[5]!.action;
      if (!terminal.has(action)) terminal.set(action, new Set());
      terminal.get(action)!.add(JSON.stringify(cuts[5]!.headline));
      if (focused && cuts[3]!.warningId && tasks.length === 0) noTask = cuts[4]!.headline.slice(0, 2).join("/");
      if (noTask && tasks[0] === "landing-force-staging" && tasks[1] === "auxiliary-tasking") {
        count(upgrade, noTask + " → " + cuts[4]!.headline.slice(0, 2).join("/"));
      }
      cuts.forEach(({ warningId: now }, i) => {
        const prev = cuts![i - 1]?.warningId;
        const transition = !i ? "initialNone" : now === prev ? (now ? "unchangedUsable" : "unchangedNone")
          : !prev ? "gained" : !now ? "lostStale" : "refreshed";
        count(warnings, transition);
      });
    }
  }
  const series = [...semantic.values()];
  const cycles = [1, 2, 3, 4, 5, 6];
  const uniqueStates = (field: "headline" | "basis") => Object.fromEntries(cycles.map((c) => [c,
    sorted(series.map((cuts) => JSON.stringify(cuts[c - 1]![field]))) ]));
  const trajectories = (field: "headline" | "basis", subset = series) =>
    sorted(subset.map((cuts) => JSON.stringify(cuts.map((cut) => cut[field]))));
  const states = series.flat();
  const unique = (compute: (state: Product) => unknown) => sorted(states.map((state) => JSON.stringify(compute(state))));
  const assessmentWarning = unique((s) => s.headline.slice(0, 3));
  const basisWarning = unique((s) => s.basis.slice(0, 2));
  const losses = series.filter((cuts) => cuts.some((cut, i) => !cut.warningId && cuts[i - 1]?.warningId));
  const perCycleHeadline = uniqueStates("headline");
  const perCycleBasis = uniqueStates("basis");
  const counts = {
    rawCommandAdversaryHistories: histories, trustedHqRelevantHistoryProjections: projections.size,
    producerSchedules: schedules.size, evidenceDefinitions: new Set(states.flatMap((cut) => cut.seen)).size,
    semanticEvidenceHistories: semantic.size, headlineProductTrajectories: trajectories("headline").length,
    basisPatternProductTrajectories: trajectories("basis").length, headlineCompositeStates: unique((s) => s.headline).length,
    basisPatternCompositeStates: unique((s) => s.basis).length,
    producerReachableAssessmentWarningStates: assessmentWarning.length, producerReachableBasisPatternWarningStates: basisWarning.length,
    maxEvidenceHistoryOccurrences: Math.max(...states.map((s) => s.seen.length)),
    maxCurrentOccurrencesAnyRole: Math.max(...states.map((s) => s.current[0]!)),
    maxCurrentAssessmentOccurrences: Math.max(...states.map((s) => s.current[1]!)),
    maxCurrentWarningOccurrences: Math.max(...states.map((s) => s.current[2]!)),
    maxCurrentPublicCaseOccurrences: Math.max(...states.map((s) => s.current[3]!)),
  };
  const hashes = {
    basisPatternProductTrajectoriesSha256: v2Sha256(trajectories("basis")),
    headlineProductTrajectoriesSha256: v2Sha256(trajectories("headline")),
    perCycleBasisPatternStatesSha256: v2Sha256(perCycleBasis),
    perCycleHeadlineStatesSha256: v2Sha256(perCycleHeadline),
    semanticEvidenceHistoriesSha256: v2Sha256(sorted(semantic.keys())),
  };
  const warningTransitions = { gained: 0, refreshed: 0, lostStale: 0, lostMixed: 0, lostSuperseded: 0, ...warnings, semanticHistoriesContainingLoss: losses.length,
    headlineTrajectoriesContainingLoss: trajectories("headline", losses).length };
  const terminalCounts = Object.fromEntries([...terminal].map(([action, states]) => [action, states.size]));
  for (const [key, value] of Object.entries(counts)) assert.equal(value, vectors.counts[key], key);
  for (const c of cycles) {
    const expected = vectors.perCycleHeadlineStates[c].map((state: unknown) => JSON.stringify(state));
    assert.deepEqual(perCycleHeadline[c], sorted(expected));
  }
  assert.deepEqual(hashes, vectors.hashes);
  assert.equal(upgrade["preparation/weak → preparation/coherent"], vectors.focusedPositiveLandingUpgrade.preparationWeakToCoherent);
  assert.equal(upgrade["unclear/conflicted → preparation/weak"], vectors.focusedPositiveLandingUpgrade.unclearConflictedToPreparationWeak);
  const { headlineTrajectoriesContainingLoss: listedLosses, basisTrajectoriesContainingLoss: listedBasisLosses,
    ...listed } = vectors.warningTransitionsAcross4112Schedules;
  const { headlineTrajectoriesContainingLoss: observedLosses, ...measured } = warningTransitions;
  assert.deepEqual(measured, listed);
  // The original 23D file labelled the basis-pattern count as a headline
  // count. The two distinct trajectory SHA-256 values above bind both sets.
  const basisTrajectoriesContainingLoss = trajectories("basis", losses).length;
  assert.equal(observedLosses, 10);
  assert.equal(basisTrajectoriesContainingLoss, 11);
  assert.equal(basisTrajectoriesContainingLoss, listedBasisLosses);
  assert.equal(listedLosses, observedLosses);
  assert.deepEqual(terminalCounts, vectors.terminalActionHeadlineStateCounts);
  assert.deepEqual(assessmentWarning, vectors.producerReachableAssessmentWarningStates);
  assert.deepEqual(basisWarning, vectors.producerReachableBasisPatternWarningStates);
  return { schedules, summary: { counts, hashes, upgrade, warningTransitions, basisTrajectoriesContainingLoss, listedLosses, terminalCounts } };
}
