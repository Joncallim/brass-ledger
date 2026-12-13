// Test-only synthetic reports exercise the algebra even when no normal
// producer combination can create a particular qualification or warning.
import assert from "node:assert/strict";
import { kestrelBriefCopy } from "@brass-ledger/content";
import type { V2EvidenceDefinitionId, V2HqAssessment } from "@brass-ledger/shared";
import {
  buildBrief, computeDelta, reduceAssessment, reducePublicCase, reduceWarning, type V2HqEvidence,
} from "../../../sim/src/v2-hq-belief-core";
import { vectors } from "./envelope";
import { content } from "./tree";

const definitions = content.recommendation.definitions;

export function report(id: V2EvidenceDefinitionId): V2HqEvidence {
  const def = definitions.get(id)!;
  return {
    ...def, instanceId: id, observedCycle: 4, limitationRef: def.limitationRefs[0]!,
    origin: { kind: "ordinary", cycle: 4, slotId: "synthetic" },
    assessmentCurrentThroughCycle: 6,
    warningCurrentThroughCycle: def.warningRole === "usable" ? 6 : null,
    publicCaseCurrentThroughCycle: def.publicCaseRole === "source-sensitive" ? 6 : null,
  };
}

function deltaTable(assessments: Map<string, V2HqAssessment>) {
  // Rows and columns follow the same public judgement order.
  const order = ["unclear/weak", "unclear/conflicted", "preparation/weak", "preparation/coherent", "coercion/weak", "coercion/coherent"];
  const table = [
    ["unchanged", "conflicted", "narrowed", "narrowed", "narrowed", "narrowed"],
    ["cleared-conflict", "unchanged", "narrowed", "narrowed", "narrowed", "narrowed"],
    ["reopened", "conflicted", "unchanged", "strengthened", "reversed", "reversed"],
    ["reopened", "conflicted", "weakened", "unchanged", "reversed", "reversed"],
    ["reopened", "conflicted", "reversed", "reversed", "unchanged", "strengthened"],
    ["reopened", "conflicted", "reversed", "reversed", "weakened", "unchanged"],
  ];
  const empty = new Set<string>();
  const fixture = {
    warning: reduceWarning([]), publicCaseBasis: reducePublicCase([], []), currentInstanceIds: empty,
    warningCurrentInstanceIds: empty, publicCaseCurrentInstanceIds: empty, supersededIds: empty, occurrences: [],
    staleForAssessmentIds: empty, staleForWarningIds: empty, staleForPublicCaseIds: empty,
    addedInstanceIds: empty, independentAddedInstanceIds: empty, newlySupersededInstanceIds: empty,
  };
  for (const [i, previous] of order.entries()) for (const [j, current] of order.entries()) {
    const delta = computeDelta({ ...fixture, assessment: assessments.get(previous)! }, { ...fixture, assessment: assessments.get(current)! });
    assert.equal(delta.assessmentChange, table[i]![j], previous + " to " + current);
  }
  return order.length ** 2;
}

function corroboration(check: typeof reducePublicCase) {
  const diagnostic = report("lattice-landing-concentration");
  const physical = report("focused-staging-buildup");
  const timing = report("lattice-sync-preparation-signal");
  const contrary = report("combat-elements-dispersed");
  const claim = (a: V2HqEvidence[], b = a) => check(a, b);
  assert.equal(claim([diagnostic]).state, "tentative");
  assert.equal(claim([diagnostic, physical]).state, "tentative", "Two sources repeat one corroboration group.");
  assert.equal(claim([timing, physical]).state, "tentative", "Two indicators lack diagnostic weight.");
  assert.equal(claim([diagnostic, timing], [diagnostic, timing, contrary]).state, "tentative");
  assert.equal(claim([report("lattice-auxiliary-coercive"), diagnostic]).direction, null);
  assert.equal(claim([report("opening-pressure-ambiguous")]).state, "none");
  const pair = claim([{ ...timing, sourceGroupId: diagnostic.sourceGroupId }, diagnostic]);
  assert.equal(pair.state, "credible-source-sensitive", "Corroboration is independent of source group.");
  assert.equal(pair.direction, "preparation");
  assert.deepEqual(pair.supportingInstanceIds, [diagnostic.instanceId, timing.instanceId]);
  assert.deepEqual(pair.supportingCorroborationGroupIds, ["physical-staging", "operational-sequence"]);
}

const reducers = { reduceAssessment, reducePublicCase, reduceWarning, buildBrief };
export function auditAlgebra(sim = reducers) {
  const assessments = new Map<string, V2HqAssessment>();
  const judgements = new Set<string>();
  const presentation = new Map<string, string>();
  const bits = new Set<string>();
  for (const row of vectors.assessmentTruthTable) {
    const values = [row.Pdiag, row.Cdiag, row.Pind, row.Cind];
    bits.add(values.map(Number).join(""));
    for (const warning of row.Pdiag || row.Pind ? ["none", "usable"] : ["none"]) {
      const active = [
        report(warning === "usable" ? "lattice-landing-concentration" : "lattice-sync-preparation-sequence"),
        report("lattice-auxiliary-coercive"),
        report(warning === "usable" ? "focused-staging-buildup" : "staging-logistics-anomaly"),
        report("combat-elements-dispersed"),
      ].filter((_, i) => values[i]);
      const expected = { ...row.assessment, basisPattern: row.basisPattern };
      const { assessment } = sim.reduceAssessment(active, definitions);
      assert.deepEqual(assessment, expected, "Assessment differs from the 23D truth table.");
      assessments.set(assessment.direction + "/" + assessment.picture, assessment);
      for (const occurrence of active) {
        const skewed = [...active].reverse().concat([1, 2, 3].map((n) => ({ ...occurrence, instanceId: "repeat-" + n })));
        assert.deepEqual(sim.reduceAssessment(skewed, definitions).assessment, expected, "Repetition changed the assessment.");
      }
      const current = active.filter((item) => item.warningRole === "usable");
      const alert = sim.reduceWarning(current);
      assert.equal(alert.state, warning);
      const brief = sim.buildBrief(assessment, alert, active, current);
      assert.equal(!!brief.warningBasisEvidence, warning === "usable");
      assert.equal(brief.warningStatementRef, "intel.warning." + warning);
      assert.equal(brief.contraryEvidence.length, row.basisPattern.endsWith("-qualified") ? 1 : 0);
      if (brief.contraryEvidence.length) assert.notEqual(definitions.get(brief.contraryEvidence[0]!.definitionId)!.implication, assessment.direction);
      if (assessment.picture === "conflicted") assert.equal(brief.basisEvidence.length, 2);
      const copy = [brief.judgementRef, brief.keyGapRef, brief.watchForRef,
        warning === "usable" ? brief.warningStatementRef : "intel.warning.none-late"].map((id) => kestrelBriefCopy[id]);
      assert.ok(copy.every(Boolean), "Missing a player-facing assessment or warning.");
      const key = [row.basisPattern, warning].join("/");
      const text = copy.slice(1, 3).join("/");
      assert.equal(presentation.get(key) ?? text, text);
      presentation.set(key, text);
      judgements.add([assessment.direction, assessment.picture, warning].join("/"));
    }
  }
  const expected = (rows: string[][]) => new Set(rows.map((row) => row.join("/")));
  assert.equal(bits.size, 16);
  assert.deepEqual(judgements, expected(vectors.algebraicallyLegalAssessmentWarningStates));
  assert.deepEqual(new Set(presentation.keys()), expected(vectors.algebraicallyLegalBasisPatternWarningStates));
  assert.equal(new Set(presentation.values()).size, presentation.size, "Different briefings have identical gap and watch guidance.");
  corroboration(sim.reducePublicCase);
  return { truthRows: bits.size, assessmentWarning: judgements.size, basisWarning: presentation.size, deltas: deltaTable(assessments) };
}
