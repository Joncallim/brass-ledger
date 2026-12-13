// Test-only command. No lab output, including witnesses, is player-safe.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { auditAlgebra } from "./algebra";
import { auditEnvelope } from "./envelope";
import { auditGraph } from "./graph";
import { policyAudit, replayExamples } from "./policies";
import { auditTerminal } from "./terminal";
import { content } from "./tree";

const { values } = parseArgs({ options: { summary: { type: "boolean" }, quick: { type: "boolean" } } });
const { schedules, summary: envelope } = auditEnvelope();
const algebra = auditAlgebra();
const terminal = auditTerminal();
const flags: string[] = [];
const { counts, warningTransitions: warnings } = envelope;
const summary = [
  "Kestrel structural review for " + content.identity.rulesetVersion,
  `The architecture covers ${counts.rawCommandAdversaryHistories} histories, ${counts.trustedHqRelevantHistoryProjections} projections and ${counts.producerSchedules} intelligence schedules.`,
  `All five 23D hashes match across ${counts.semanticEvidenceHistories} report histories. Warnings appeared ${warnings.gained} times, refreshed ${warnings.refreshed} times and expired ${warnings.lostStale} times.`,
  `The reducers cover ${algebra.truthRows} rows, ${algebra.assessmentWarning} assessment and warning combinations, ${algebra.basisWarning} briefing mappings and ${algebra.deltas} judgement changes.`,
  `The abstract final decision covers ${terminal.states} states and ${terminal.responses} responses. None of the ${terminal.comparisons} pairs has a strictly worse option.`,
];
flags.push(`The claim direction changes the source record and leaves physical results identical across ${terminal.directionPairs} matched state pairs. Review the value of this distinction.`);

async function fullCampaign() {
  const graph = auditGraph(schedules);
  const { mechanics, choice, lattice } = graph;
  // Any change to these equalities requires a new reachability explanation.
  assert.equal(mechanics.projections, counts.trustedHqRelevantHistoryProjections);
  assert.equal(mechanics.schedules, counts.producerSchedules);
  assert.equal(mechanics.evidenceHistories, counts.semanticEvidenceHistories);
  assert.equal(mechanics.headlineTrajectories, counts.headlineProductTrajectories);
  assert.equal(mechanics.basisTrajectories, counts.basisPatternProductTrajectories);
  assert.equal(mechanics.definitions, counts.evidenceDefinitions);
  assert.deepEqual(mechanics.warningTransitions, { gained: warnings.gained, refreshed: warnings.refreshed, "lost-stale": warnings.lostStale });
  const digests = await replayExamples(graph.witnesses);
  const policies = await policyAudit();
  const final = graph.counts[5]!;
  summary.push(
    `All ${mechanics.definitions} reports and all ${mechanics.schedules} schedules occur in legal play. The graph reaches ${mechanics.policyRows.length} rival policy rows and ${mechanics.signals.length} signal values.`,
    `${final.actionHistories} order histories yield ${final.withDirections} final situations with standing orders counted and ${graph.responses} responses. Path counts do not estimate player odds.`,
    `There are ${Object.keys(graph.menus).length} different final menus. Every one offers a response, and no displayed response is strictly dominated.`,
    Object.entries(graph.endings).map(([key, n]) => n + " " + key.replaceAll("-", " ")).join(", ") + ".",
    `${graph.universalSurvival} of ${graph.standingDirections} standing directions have a survival strategy across all openings. ${final.noGuaranteedSurvival} final situations have no route to keep both partner access and Beacon.`,
    `The six target orders differ in ${lattice.contrast.menu} out of ${lattice.contrast.comparisons} menu comparisons. Turn 3 and 5 have up to ${choice.windows[2]!.maxSinglePersonalIssues} and ${choice.windows[4]!.maxSinglePersonalIssues} competing issues with two interventions.`,
    `The public provider completed ${policies.completed} policy runs and replayed ${Object.keys(digests).length} witnesses. ${policies.universal.length} policies dominate the whole cohort.`,
  );
  if (graph.universalSurvival !== graph.standingDirections || graph.counts.slice(0, 5).some((c) => c.noGuaranteedSurvival)) {
    flags.push("At least one earlier position lacks a guaranteed way to preserve Beacon and consent.");
  }
  if (!graph.endings["operational-defeat"]) flags.push("No legal history ends with loss of Beacon.");
  const profiles = new Set(Object.values(graph.frontier).flat());
  if (profiles.size === 1) flags.push("A single terminal profile dominates the alternatives across openings.");
  if (graph.inelastic.length) flags.push("No mechanical effect found for " + graph.inelastic.join(", ") + ".");
  if (lattice.noWarningOrDisclosureAdvantage.length) flags.push("Some target orders lack a distinct warning or disclosure advantage.");
  if (Object.values(lattice.defaultAdvantages).some((peers) => peers.length < 5)) flags.push("A standing target order lacks a distinct advantage over one of the alternatives.");
  if (policies.universal.length) flags.push("A policy dominates the whole cohort.");
  if (policies.same.length || Object.values(policies.changes).includes(0)) flags.push("Some tested strategies or standing answers are indistinguishable.");
  for (const [label, row] of Object.entries(choice.recovery)) {
    if (row.option < row.threatened) flags.push(`${label} has no immediate net improvement in ${row.threatened - row.option} threatened positions. Check which costs offset recovery.`);
  }
  for (const window of choice.windows) {
    if (window.betterForSameOrLess || window.cheaperEquivalent) {
      flags.push(`Turn ${window.cycle} has ${window.cheaperEquivalent} cheaper equivalent substitutions and ${window.betterForSameOrLess} stronger substitutions at equal or lower cost. Review the paired examples.`);
    }
    if ([3, 5].includes(window.cycle) && window.maxSinglePersonalIssues < 3) flags.push(`Turn ${window.cycle} lacks competing issues beyond the intervention budget.`);
  }
  return { graph, digests, policies };
}

const results = values.quick ? null : await fullCampaign();
const report = {
  schema: "kestrel-lab-v1", identity: content.identity, scope: values.quick ? "abstract" : "full",
  humanPlaytest: "unassessed", flags, algebra, envelope, terminal, ...results,
};
if (values.summary) {
  console.log([...summary, "", "Design findings for review", ...flags.map((flag) => "- " + flag),
    "", "Human comprehension, enjoyment and replay interest remain untested."].join("\n"));
} else console.log(JSON.stringify(report, null, 2));
