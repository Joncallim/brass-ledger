/**
 * #100 — HQ belief reduction core.
 *
 * Canonical implementation per 23/23A/23B/23C/23D.
 *
 * This module is sim-private. All types and functions are internal.
 *
 * The core accepts a complete list of evidence occurrences and runs:
 *   validation → persistent supersession → role-current sets
 *   → reducers → total delta → briefing selection
 *
 * Pure computation: no global state, no caller-supplied evidence.
 */

import {
  type V2HqAssessment,
  type V2HqWarning,
  type V2HqPublicCaseBasis,
  type V2BasisPattern,
  type V2EvidenceDefinitionId,
  type V2EvidenceImplication,
  type V2EvidenceDefinition,
  type V2EvidenceSummary,
  type V2HqBeliefDelta,
  type V2HqBeliefSnapshot,
  type V2HqBeliefOutput,
  type V2AssessmentChange,
  type V2WarningChange,
  type V2PublicCaseStateChange,
  type V2PublicCaseDirectionChange,
  type V2PublicCaseSupportChange,
  type V2AssessmentBasisChange,
  type V2UpdateCause,
} from "@brass-ledger/shared";

// ═════════════════════════════════════════════════════════════════════
// Evidence occurrence types (sim-private)
// ═════════════════════════════════════════════════════════════════════

/** Canonical ledger entry ref for origin binding. */
export type V2CanonicalLedgerEntryRef = Readonly<{
  kind: "command-set" | "ravellan-decision";
  cycle: 1 | 2 | 3 | 4 | 5 | 6;
  preRevision: number;
  postRevision: number;
  postStateHash: string;
}>;

/** Authoritative origin discriminator per 23A §10. */
export type V2HqEvidenceOrigin =
  | { kind: "ordinary"; cycle: 1 | 2 | 3 | 4; slotId: string }
  | {
      kind: "reroute" | "focused";
      triggerEntry: V2CanonicalLedgerEntryRef;
      observationEntries: [V2CanonicalLedgerEntryRef];
      producerSlotId: string;
    }
  | {
      kind: "lattice" | "liaison";
      triggerEntry: V2CanonicalLedgerEntryRef;
      observationEntries: V2CanonicalLedgerEntryRef[];
    };

/** A single evidence occurrence: a historical observation instance per 23A §10. */
export type V2HqEvidence = Readonly<{
  instanceId: string;
  definitionId: V2EvidenceDefinitionId;
  origin: V2HqEvidenceOrigin;
  observedCycle: 1 | 2 | 3 | 4 | 5 | 6;
  assessmentCurrentThroughCycle: 1 | 2 | 3 | 4 | 5 | 6 | null;
  warningCurrentThroughCycle: 1 | 2 | 3 | 4 | 5 | 6 | null;
  publicCaseCurrentThroughCycle: 1 | 2 | 3 | 4 | 5 | 6 | null;
  // Copied from canonical definition only:
  claimId: "ravellan-intent";
  questionId: string;
  implication: V2EvidenceImplication;
  diagnosticity: "indicator" | "diagnostic";
  sourceGroupId: string;
  corroborationGroupId: string | null;
  sourceContextRef: string;
  limitationRef: string;
  summaryRef: string;
  warningRole: "none" | "usable";
  publicCaseRole: "none" | "source-sensitive";
}>;

/** @deprecated Use V2HqEvidence instead. */
export type V2EvidenceOccurrence = V2HqEvidence;

/** @deprecated Use V2HqEvidenceOrigin instead. */
export type V2OccurrenceOrigin = V2HqEvidenceOrigin;

/** Resolved evidence definition (sim-internal). */
export type V2ResolvedEvidenceDef = V2EvidenceDefinition;

// ═════════════════════════════════════════════════════════════════════
// Supersession state
// ═════════════════════════════════════════════════════════════════════

export type V2SupersessionState = {
  readonly superseded: ReadonlySet<string>;
  readonly supersededBy: ReadonlyMap<string, string>;
  readonly questionAnswers: ReadonlyMap<string, string>;
};

/**
 * Compute persistent supersession from all occurrences observed by query cycle Q.
 *
 * Rules per 23C §8:
 * 1. If evidence A supersedes B (explicit supersedesDefinitionIds), B is superseded.
 * 2. If `replace-older-same-question`, newer occurrence replaces older same-question.
 * 3. Supersession is permanent: superseded evidence never becomes current again.
 */
export function computeSupersession(
  occurrences: readonly V2HqEvidence[],
  definitions: ReadonlyMap<string, V2ResolvedEvidenceDef>,
): V2SupersessionState {
  const supersededBy = new Map<string, string>();
  const questionAnswers = new Map<string, string>();

  // Sort by observed cycle then instanceId for deterministic ordering
  const sorted = [...occurrences].sort((a, b) =>
    a.observedCycle !== b.observedCycle
      ? a.observedCycle - b.observedCycle
      : a.instanceId.localeCompare(b.instanceId),
  );

  for (const occ of sorted) {
    const def = definitions.get(occ.definitionId);
    if (!def) continue;

    // Explicit supersession
    for (const supersededId of def.supersedesDefinitionIds) {
      for (const other of sorted) {
        if (other.definitionId === supersededId && other.observedCycle < occ.observedCycle && !supersededBy.has(other.instanceId)) {
          supersededBy.set(other.instanceId, occ.instanceId);
        }
      }
    }

    // replace-older-same-question
    if (def.supersessionPolicy === "replace-older-same-question") {
      const priorId = questionAnswers.get(occ.questionId);
      if (priorId !== undefined && !supersededBy.has(priorId)) {
        supersededBy.set(priorId, occ.instanceId);
      }
      questionAnswers.set(occ.questionId, occ.instanceId);
    }
  }

  return { superseded: new Set(supersededBy.keys()), supersededBy, questionAnswers };
}

// ═════════════════════════════════════════════════════════════════════
// Role-current filtering
// ═════════════════════════════════════════════════════════════════════

/**
 * Filter occurrences to those current for a given role at cycle Q.
 *
 * An occurrence is current if (per 23A §16):
 * - It is not superseded
 * - The current cycle Q falls within its current-through window for that role
 */
export function roleCurrentOccurrences(
  occurrences: readonly V2HqEvidence[],
  supersession: V2SupersessionState,
  role: "assessment" | "warning" | "public-case",
  cycle: number,
): V2HqEvidence[] {
  return occurrences.filter((occ) => {
    if (supersession.superseded.has(occ.instanceId)) return false;

    const through = role === "assessment"
      ? occ.assessmentCurrentThroughCycle
      : role === "warning"
        ? occ.warningCurrentThroughCycle
        : occ.publicCaseCurrentThroughCycle;

    if (through === null) return false;
    return occ.observedCycle <= cycle && cycle <= through;
  });
}

// ═════════════════════════════════════════════════════════════════════
// Assessment reducer — kestrel-binary-hypothesis-v1
// ═════════════════════════════════════════════════════════════════════

/**
 * Exact 16-row truth table per 23B §5.
 *
 * No weighted score, no vote counting. Evidence multiplicity does not
 * change the categorical result.
 */
export function reduceAssessment(
  assessmentCurrent: readonly V2HqEvidence[],
  definitions: ReadonlyMap<string, V2ResolvedEvidenceDef>,
): { assessment: V2HqAssessment; basisPattern: V2BasisPattern } {
  const hasDiagnosticPrep = assessmentCurrent.some((occ) => {
    const def = definitions.get(occ.definitionId);
    return def && occ.implication === "preparation" && def.diagnosticity === "diagnostic";
  });
  const hasDiagnosticCoercion = assessmentCurrent.some((occ) => {
    const def = definitions.get(occ.definitionId);
    return def && occ.implication === "coercion" && def.diagnosticity === "diagnostic";
  });
  const hasIndicatorPrep = assessmentCurrent.some((occ) => {
    const def = definitions.get(occ.definitionId);
    return def && occ.implication === "preparation" && def.diagnosticity === "indicator";
  });
  const hasIndicatorCoercion = assessmentCurrent.some((occ) => {
    const def = definitions.get(occ.definitionId);
    return def && occ.implication === "coercion" && def.diagnosticity === "indicator";
  });

  const dp = hasDiagnosticPrep ? 1 : 0;
  const dc = hasDiagnosticCoercion ? 1 : 0;
  const ip = hasIndicatorPrep ? 1 : 0;
  const ic = hasIndicatorCoercion ? 1 : 0;
  const row = (dp << 3) | (dc << 2) | (ip << 1) | ic;

  let assessment: V2HqAssessment;
  let basisPattern: V2BasisPattern;

  switch (row) {
    case 0b0000:
      assessment = { direction: "unclear", picture: "weak", basisPattern: "no-direction" };
      basisPattern = "no-direction";
      break;
    case 0b0001:
      assessment = { direction: "coercion", picture: "weak", basisPattern: "indicator-coercion" };
      basisPattern = "indicator-coercion";
      break;
    case 0b0010:
      assessment = { direction: "preparation", picture: "weak", basisPattern: "indicator-preparation" };
      basisPattern = "indicator-preparation";
      break;
    case 0b0011:
      assessment = { direction: "unclear", picture: "conflicted", basisPattern: "indicator-conflict" };
      basisPattern = "indicator-conflict";
      break;
    case 0b0100:
      assessment = { direction: "coercion", picture: "coherent", basisPattern: "diagnostic-coercion-clear" };
      basisPattern = "diagnostic-coercion-clear";
      break;
    case 0b0101:
      assessment = { direction: "coercion", picture: "coherent", basisPattern: "diagnostic-coercion-clear" };
      basisPattern = "diagnostic-coercion-clear";
      break;
    case 0b0110:
      assessment = { direction: "coercion", picture: "weak", basisPattern: "diagnostic-coercion-qualified" };
      basisPattern = "diagnostic-coercion-qualified";
      break;
    case 0b0111:
      assessment = { direction: "coercion", picture: "weak", basisPattern: "diagnostic-coercion-qualified" };
      basisPattern = "diagnostic-coercion-qualified";
      break;
    case 0b1000:
      assessment = { direction: "preparation", picture: "coherent", basisPattern: "diagnostic-preparation-clear" };
      basisPattern = "diagnostic-preparation-clear";
      break;
    case 0b1001:
      assessment = { direction: "preparation", picture: "weak", basisPattern: "diagnostic-preparation-qualified" };
      basisPattern = "diagnostic-preparation-qualified";
      break;
    case 0b1010:
      assessment = { direction: "preparation", picture: "coherent", basisPattern: "diagnostic-preparation-clear" };
      basisPattern = "diagnostic-preparation-clear";
      break;
    case 0b1011:
      assessment = { direction: "preparation", picture: "weak", basisPattern: "diagnostic-preparation-qualified" };
      basisPattern = "diagnostic-preparation-qualified";
      break;
    case 0b1100:
      assessment = { direction: "unclear", picture: "conflicted", basisPattern: "diagnostic-conflict" };
      basisPattern = "diagnostic-conflict";
      break;
    case 0b1101:
      assessment = { direction: "unclear", picture: "conflicted", basisPattern: "diagnostic-conflict" };
      basisPattern = "diagnostic-conflict";
      break;
    case 0b1110:
      assessment = { direction: "unclear", picture: "conflicted", basisPattern: "diagnostic-conflict" };
      basisPattern = "diagnostic-conflict";
      break;
    case 0b1111:
      assessment = { direction: "unclear", picture: "conflicted", basisPattern: "diagnostic-conflict" };
      basisPattern = "diagnostic-conflict";
      break;
    default:
      assessment = { direction: "unclear", picture: "weak", basisPattern: "no-direction" };
      basisPattern = "no-direction";
  }

  return { assessment, basisPattern };
}

// ═════════════════════════════════════════════════════════════════════
// Warning reducer — per 23 §9 / 23A §17
// ═════════════════════════════════════════════════════════════════════

/**
 * Warning uses only warning-current, non-superseded preparation evidence
 * with warningRole = "usable". Deterministic basis occurrence selection.
 */
export function reduceWarning(
  warningCurrent: readonly V2HqEvidence[],
): V2HqWarning {
  const usable = warningCurrent.filter(
    (occ) => occ.implication === "preparation" && occ.warningRole === "usable",
  );

  if (usable.length === 0) {
    return { state: "none", basisEvidenceInstanceId: null };
  }

  // Sort by: newest observed cycle, then diagnostic before indicator,
  // then definition ID, then instance ID
  const sorted = [...usable].sort((a, b) => {
    if (a.observedCycle !== b.observedCycle) return b.observedCycle - a.observedCycle;
    const aDiag = a.diagnosticity === "diagnostic" ? 0 : 1;
    const bDiag = b.diagnosticity === "diagnostic" ? 0 : 1;
    if (aDiag !== bDiag) return aDiag - bDiag;
    if (a.definitionId !== b.definitionId) return a.definitionId.localeCompare(b.definitionId);
    return a.instanceId.localeCompare(b.instanceId);
  });

  return { state: "usable", basisEvidenceInstanceId: sorted[0]!.instanceId };
}

// ═════════════════════════════════════════════════════════════════════
// Public-case reducer — per 23 §10 / 23A §17
// ═════════════════════════════════════════════════════════════════════

function newestFirst(a: V2HqEvidence, b: V2HqEvidence) {
  if (a.observedCycle !== b.observedCycle) return b.observedCycle - a.observedCycle;
  if (a.definitionId !== b.definitionId) return a.definitionId < b.definitionId ? -1 : 1;
  return a.instanceId === b.instanceId ? 0 : a.instanceId < b.instanceId ? -1 : 1;
}

type Candidate = V2HqEvidence & { implication: "preparation" | "coercion"; corroborationGroupId: string };

/** 23D. A public claim needs independent support and no current contrary report. */
export function reducePublicCase(
  publicCaseCurrent: readonly V2HqEvidence[],
  assessmentCurrent: readonly V2HqEvidence[],
): V2HqPublicCaseBasis {
  const candidates = publicCaseCurrent.filter((item): item is Candidate =>
    item.publicCaseRole === "source-sensitive" && item.implication !== "ambiguous" && item.corroborationGroupId !== null,
  ).sort((a, b) => a.diagnosticity === b.diagnosticity ? newestFirst(a, b) : a.diagnosticity === "diagnostic" ? -1 : 1);
  const primary = candidates[0];
  if (!primary) return { state: "none", direction: null, supportingInstanceIds: [], supportingCorroborationGroupIds: [] };

  const preparation = candidates.find((item) => item.implication === "preparation");
  const coercion = candidates.find((item) => item.implication === "coercion");
  if (preparation && coercion) {
    return {
      state: "tentative", direction: null, blocker: "competing-public-cases",
      supportingInstanceIds: [preparation.instanceId, coercion.instanceId],
      supportingCorroborationGroupIds: [preparation.corroborationGroupId, coercion.corroborationGroupId],
    };
  }

  const corroborator = candidates.find((item) =>
    item.corroborationGroupId !== primary.corroborationGroupId && item.instanceId !== primary.instanceId);
  const contrary = (item: V2HqEvidence) => item.implication !== "ambiguous" && item.implication !== primary.implication;
  const opposed = assessmentCurrent.some(contrary) || publicCaseCurrent.some(contrary);
  if (!opposed && primary.diagnosticity === "diagnostic" && corroborator) {
    return {
      state: "credible-source-sensitive", direction: primary.implication,
      supportingInstanceIds: [primary.instanceId, corroborator.instanceId],
      supportingCorroborationGroupIds: [primary.corroborationGroupId, corroborator.corroborationGroupId],
    };
  }
  const support = corroborator ? [primary, corroborator] : [primary];
  return {
    state: "tentative", direction: primary.implication,
    blocker: opposed ? "contrary-current-evidence" : primary.diagnosticity !== "diagnostic"
      ? "no-diagnostic-basis" : "no-independent-corroboration",
    supportingInstanceIds: support.map((item) => item.instanceId),
    supportingCorroborationGroupIds: support.map((item) => item.corroborationGroupId),
  };
}

// ═════════════════════════════════════════════════════════════════════
// Delta computation — per 23D §9-15
// ═════════════════════════════════════════════════════════════════════

/** Previous snapshot state for delta computation. */
export type V2PreviousSnapshotState = {
  readonly assessment: V2HqAssessment;
  readonly warning: V2HqWarning;
  readonly publicCaseBasis: V2HqPublicCaseBasis;
  readonly currentInstanceIds: ReadonlySet<string>;
  readonly warningCurrentInstanceIds: ReadonlySet<string>;
  readonly publicCaseCurrentInstanceIds: ReadonlySet<string>;
  readonly supersededIds: ReadonlySet<string>;
};

/**
 * Compute assessment change per 23D §10.
 * Total over all 36 pairs.
 */
function computeAssessmentChange(
  prev: V2HqAssessment | null,
  current: V2HqAssessment,
): V2AssessmentChange {
  if (prev === null) return "initial";

  const prevStr = `${prev.direction}/${prev.picture}`;
  const curStr = `${current.direction}/${current.picture}`;

  if (prevStr === curStr) return "unchanged";

  // reversed: directional swap
  if (
    (prev.direction === "preparation" && current.direction === "coercion") ||
    (prev.direction === "coercion" && current.direction === "preparation")
  ) return "reversed";

  // Same direction: weak ↔ coherent
  if (prev.direction === current.direction && prev.direction !== "unclear") {
    if (prev.picture === "weak" && current.picture === "coherent") return "strengthened";
    if (prev.picture === "coherent" && current.picture === "weak") return "weakened";
  }

  // Current unclear/conflicted
  if (current.direction === "unclear" && current.picture === "conflicted") return "conflicted";

  // Previous unclear/conflicted → current unclear/weak
  if (prev.direction === "unclear" && prev.picture === "conflicted" && current.direction === "unclear" && current.picture === "weak") return "cleared-conflict";

  // Previous any unclear → current directional
  if (prev.direction === "unclear" && current.direction !== "unclear") return "narrowed";

  // Previous directional → current unclear/weak
  if (prev.direction !== "unclear" && current.direction === "unclear" && current.picture === "weak") return "reopened";

  return "unchanged";
}

function sameIds(before: readonly string[], after: readonly string[]) {
  return before.length === after.length && before.every((id, index) => id === after[index]);
}

// Re-select the prior brief against its historical role-current IDs. Neither
// supersession nor staleness in this window should rewrite that selection.
function computeAssessmentBasisChange(
  prev: V2PreviousSnapshotState | null,
  current: { assessment: V2HqAssessment; currentInstanceIds: ReadonlySet<string> },
  occurrences: readonly V2HqEvidence[],
): V2AssessmentBasisChange {
  if (prev === null) return "initial";
  if (prev.assessment.basisPattern !== current.assessment.basisPattern) return "changed";
  const ids = (cut: typeof current) => getAssessmentInstanceIds(cut.assessment,
    occurrences.filter(({ instanceId }) => cut.currentInstanceIds.has(instanceId)));
  return sameIds(ids(prev), ids(current)) ? "unchanged" : "changed";
}

/**
 * Compute warning change per 23D §11 / 23A §18.
 */
function computeWarningChange(
  prev: V2HqWarning | null,
  current: V2HqWarning,
  prevSupersededIds: ReadonlySet<string>,
  currentSupersededIds: ReadonlySet<string>,
  staleForWarningIds: ReadonlySet<string>,
): V2WarningChange {
  if (prev === null) return "initial";

  const prevState = prev.state;
  const curState = current.state;

  if (prevState === "none" && curState === "none") return "unchanged";
  if (prevState === "none" && curState === "usable") return "gained";
  if (prevState === "usable" && curState === "none") {
    // Determine cause
    const wasSuperseded = prev.basisEvidenceInstanceId !== null && currentSupersededIds.has(prev.basisEvidenceInstanceId);
    const wasStale = prev.basisEvidenceInstanceId !== null && staleForWarningIds.has(prev.basisEvidenceInstanceId);
    if (wasSuperseded && wasStale) return "lost-mixed";
    if (wasSuperseded) return "lost-superseded";
    return "lost-stale";
  }
  // Both usable
  if (prevState === "usable" && curState === "usable") {
    if (prev.basisEvidenceInstanceId === current.basisEvidenceInstanceId) return "unchanged";
    return "refreshed";
  }

  return "unchanged";
}

/**
 * Compute public-case state change per 23D §12.
 */
function computePublicCaseStateChange(
  prev: V2HqPublicCaseBasis | null,
  current: V2HqPublicCaseBasis,
): V2PublicCaseStateChange {
  if (prev === null) return "initial";
  if (prev.state === current.state) return "unchanged";
  if (prev.state === "none" && current.state !== "none") return "opened";
  if (prev.state !== "none" && current.state === "none") return "closed";
  if (prev.state === "tentative" && current.state === "credible-source-sensitive") return "strengthened";
  if (prev.state === "credible-source-sensitive" && current.state === "tentative") return "weakened";
  return "unchanged";
}

/**
 * Compute public-case direction change per 23D §13.
 */
function computePublicCaseDirectionChange(
  prev: V2HqPublicCaseBasis | null,
  current: V2HqPublicCaseBasis,
): V2PublicCaseDirectionChange {
  if (prev === null) return "initial";
  if (prev.direction === current.direction) return "unchanged";

  // Previous none/null → current directional
  if (prev.direction === null && current.direction !== null) {
    // If previous was tentative/null, it's "clarified"; otherwise "established"
    if (prev.state === "tentative") return "clarified";
    return "established";
  }
  // Previous directional → current none/null
  if (prev.direction !== null && current.direction === null) {
    if (current.state === "none") return "cleared";
    return "became-conflicted";
  }
  // Opposite directions
  if (prev.direction !== null && current.direction !== null && prev.direction !== current.direction) return "reversed";

  return "unchanged";
}

/**
 * Compute public-case support change per 23D §14.
 */
function computePublicCaseSupportChange(
  prev: V2HqPublicCaseBasis | null,
  current: V2HqPublicCaseBasis,
): V2PublicCaseSupportChange {
  if (prev === null) return "initial";

  if (sameIds(prev.supportingInstanceIds, current.supportingInstanceIds)
    && sameIds(prev.supportingCorroborationGroupIds, current.supportingCorroborationGroupIds)) return "unchanged";
  if (prev.supportingInstanceIds.length > 0 && current.supportingInstanceIds.length === 0) return "cleared";
  return "changed";
}

/**
 * Compute update cause per 23D §15.
 */
function computeUpdateCause(
  addedIds: ReadonlySet<string>,
  staleForAnyRole: ReadonlySet<string>,
  newlySupersededIds: ReadonlySet<string>,
  hasProductChange: boolean,
): V2UpdateCause {
  const hasNew = addedIds.size > 0 && hasProductChange;
  const hasStale = staleForAnyRole.size > 0 && hasProductChange;
  const hasSupersession = newlySupersededIds.size > 0 && hasProductChange;

  const causes = (hasNew ? 1 : 0) + (hasStale ? 1 : 0) + (hasSupersession ? 1 : 0);
  if (causes >= 2) return "mixed";
  if (hasSupersession) return "supersession";
  if (hasStale) return "staleness";
  if (hasNew) return "new-evidence";
  return "none";
}

/**
 * Compute the total product/evidence delta between previous and current state.
 */
export function computeDelta(
  prev: V2PreviousSnapshotState | null,
  current: {
    occurrences: readonly V2HqEvidence[];
    assessment: V2HqAssessment;
    warning: V2HqWarning;
    publicCaseBasis: V2HqPublicCaseBasis;
    currentInstanceIds: ReadonlySet<string>;
    supersededIds: ReadonlySet<string>;
    staleForAssessmentIds: ReadonlySet<string>;
    staleForWarningIds: ReadonlySet<string>;
    staleForPublicCaseIds: ReadonlySet<string>;
    addedInstanceIds: ReadonlySet<string>;
    independentAddedInstanceIds: ReadonlySet<string>;
    newlySupersededInstanceIds: ReadonlySet<string>;
  },
): V2HqBeliefDelta {
  const assessmentChange = computeAssessmentChange(prev?.assessment ?? null, current.assessment);
  const assessmentBasisChange = computeAssessmentBasisChange(prev, current, current.occurrences);
  const warningChange = computeWarningChange(
    prev?.warning ?? null,
    current.warning,
    prev?.supersededIds ?? new Set(),
    current.supersededIds,
    current.staleForWarningIds,
  );
  const publicCaseStateChange = computePublicCaseStateChange(prev?.publicCaseBasis ?? null, current.publicCaseBasis);
  const publicCaseDirectionChange = computePublicCaseDirectionChange(prev?.publicCaseBasis ?? null, current.publicCaseBasis);
  const publicCaseSupportChange = computePublicCaseSupportChange(prev?.publicCaseBasis ?? null, current.publicCaseBasis);
  const blockerChanged = prev?.publicCaseBasis.state === "tentative" && current.publicCaseBasis.state === "tentative"
    && prev.publicCaseBasis.blocker !== current.publicCaseBasis.blocker;

  const staleForAnyRole = new Set<string>([...current.staleForAssessmentIds, ...current.staleForWarningIds, ...current.staleForPublicCaseIds]);
  const hasProductChange = assessmentChange !== "unchanged" || assessmentBasisChange !== "unchanged"
    || warningChange !== "unchanged" || publicCaseStateChange !== "unchanged"
    || publicCaseDirectionChange !== "unchanged" || publicCaseSupportChange !== "unchanged" || blockerChanged;
  const updateCause = computeUpdateCause(current.independentAddedInstanceIds, staleForAnyRole, current.newlySupersededInstanceIds, hasProductChange);

  return {
    assessmentChange,
    assessmentBasisChange,
    warningChange,
    publicCaseStateChange,
    publicCaseDirectionChange,
    publicCaseSupportChange,
    updateCause,
    addedInstanceIds: [...current.addedInstanceIds].sort(),
    staleForAssessmentInstanceIds: [...current.staleForAssessmentIds].sort(),
    staleForWarningInstanceIds: [...current.staleForWarningIds].sort(),
    staleForPublicCaseInstanceIds: [...current.staleForPublicCaseIds].sort(),
    newlySupersededInstanceIds: [...current.newlySupersededInstanceIds].sort(),
  };
}

// ═════════════════════════════════════════════════════════════════════
// Briefing selection — per 23 §16 / 23D §2-8
// ═════════════════════════════════════════════════════════════════════

/** The analytical brief prefers warning-bearing evidence within a class. Public support does not. */
function byAnalyticRank(a: V2HqEvidence, b: V2HqEvidence) {
  if (a.diagnosticity !== b.diagnosticity) return a.diagnosticity === "diagnostic" ? -1 : 1;
  if (a.warningRole !== b.warningRole) return a.warningRole === "usable" ? -1 : 1;
  return newestFirst(a, b);
}

function selectPrimaryBasis(current: readonly V2HqEvidence[], direction: "preparation" | "coercion") {
  return current.filter((item) => item.implication === direction).sort(byAnalyticRank)[0];
}

// Use one deterministic selection for the safe brief and exact internal delta.
function selectAssessmentReports(assessment: V2HqAssessment, current: readonly V2HqEvidence[]) {
  const basis: V2HqEvidence[] = [];
  const contrary: V2HqEvidence[] = [];
  if (assessment.direction === "unclear") {
    if (assessment.picture === "conflicted") {
      for (const direction of ["preparation", "coercion"] as const) {
        const report = selectPrimaryBasis(current, direction);
        if (report) basis.push(report);
      }
    } else {
      const latest = current.filter((item) => item.implication === "ambiguous").sort(newestFirst)[0];
      if (latest) basis.push(latest);
    }
  } else {
    const direction = assessment.direction;
    const primary = selectPrimaryBasis(current, direction);
    if (primary) {
      basis.push(primary);
      const remaining = current.filter((item) => item.implication === direction && item.instanceId !== primary.instanceId);
      const second = remaining.sort((a, b) =>
        Number(a.questionId === primary.questionId) - Number(b.questionId === primary.questionId)
        || Number(a.corroborationGroupId === primary.corroborationGroupId) - Number(b.corroborationGroupId === primary.corroborationGroupId)
        || byAnalyticRank(a, b))[0];
      if (second) basis.push(second);
    }
    const opposing = selectPrimaryBasis(current, direction === "preparation" ? "coercion" : "preparation");
    if (opposing) contrary.push(opposing);
  }
  return { basis, contrary };
}

/** Convert evidence to safe summary. */
function toSummary(occ: V2HqEvidence): V2EvidenceSummary {
  return {
    definitionId: occ.definitionId,
    observedCycle: occ.observedCycle,
    summaryRef: occ.summaryRef,
    sourceContextRef: occ.sourceContextRef,
    limitationRef: occ.limitationRef,
  };
}

/**
 * Build the player-safe intelligence brief per 23D §5-8.
 */
export function buildBrief(
  assessment: V2HqAssessment,
  warning: V2HqWarning,
  assessmentCurrent: readonly V2HqEvidence[],
  warningCurrent: readonly V2HqEvidence[],
): {
  judgementRef: string;
  basisEvidence: V2EvidenceSummary[];
  contraryEvidence: V2EvidenceSummary[];
  keyGapRef: string;
  watchForRef: string;
  updateLine: string | null;
  warningStatementRef: string;
  warningBasisEvidence: V2EvidenceSummary | null;
} {
  const bp = assessment.basisPattern;
  const warnState = warning.state;

  // Determine gap and watch-for refs from basisPattern + warning state (23D §3)
  const gapWatchMap: Record<string, { gap: string; watch: string }> = {
    "no-direction_none": { gap: "intel.gap.no-direction", watch: "intel.watch.no-direction" },
    "indicator-preparation_none": { gap: "intel.gap.indicator-preparation-none", watch: "intel.watch.indicator-preparation-none" },
    "indicator-preparation_usable": { gap: "intel.gap.indicator-preparation-warning", watch: "intel.watch.indicator-preparation-warning" },
    "indicator-coercion_none": { gap: "intel.gap.indicator-coercion", watch: "intel.watch.indicator-coercion" },
    "indicator-conflict_none": { gap: "intel.gap.indicator-conflict-none", watch: "intel.watch.indicator-conflict-none" },
    "indicator-conflict_usable": { gap: "intel.gap.indicator-conflict-warning", watch: "intel.watch.indicator-conflict-warning" },
    "diagnostic-preparation-clear_none": { gap: "intel.gap.diagnostic-preparation-clear-none", watch: "intel.watch.diagnostic-preparation-clear-none" },
    "diagnostic-preparation-clear_usable": { gap: "intel.gap.diagnostic-preparation-clear-warning", watch: "intel.watch.diagnostic-preparation-clear-warning" },
    "diagnostic-preparation-qualified_none": { gap: "intel.gap.diagnostic-preparation-qualified-none", watch: "intel.watch.diagnostic-preparation-qualified-none" },
    "diagnostic-preparation-qualified_usable": { gap: "intel.gap.diagnostic-preparation-qualified-warning", watch: "intel.watch.diagnostic-preparation-qualified-warning" },
    "diagnostic-coercion-clear_none": { gap: "intel.gap.diagnostic-coercion-clear", watch: "intel.watch.diagnostic-coercion-clear" },
    "diagnostic-coercion-qualified_none": { gap: "intel.gap.diagnostic-coercion-qualified-none", watch: "intel.watch.diagnostic-coercion-qualified-none" },
    "diagnostic-coercion-qualified_usable": { gap: "intel.gap.diagnostic-coercion-qualified-warning", watch: "intel.watch.diagnostic-coercion-qualified-warning" },
    "diagnostic-conflict_none": { gap: "intel.gap.diagnostic-conflict-none", watch: "intel.watch.diagnostic-conflict-none" },
    "diagnostic-conflict_usable": { gap: "intel.gap.diagnostic-conflict-warning", watch: "intel.watch.diagnostic-conflict-warning" },
  };

  const gwKey = `${bp}_${warnState}`;
  const gw = gapWatchMap[gwKey] ?? { gap: "intel.gap.no-direction", watch: "intel.watch.no-direction" };

  const { basis, contrary } = selectAssessmentReports(assessment, assessmentCurrent);
  const basisEvidence = basis.map(toSummary);
  const contraryEvidence = contrary.map(toSummary);

  // Warning block (23D §8)
  const warningStatementRef = warnState === "usable"
    ? "intel.warning.usable"
    : "intel.warning.none";

  let warningBasisEvidence: V2EvidenceSummary | null = null;
  if (warnState === "usable" && warning.basisEvidenceInstanceId !== null) {
    const basisOcc = warningCurrent.find((occ) => occ.instanceId === warning.basisEvidenceInstanceId);
    if (basisOcc) {
      warningBasisEvidence = toSummary(basisOcc);
    }
  }

  return {
    judgementRef: `intel.judgement.${assessment.direction}-${assessment.picture}`,
    basisEvidence,
    contraryEvidence,
    keyGapRef: gw.gap,
    watchForRef: gw.watch,
    updateLine: null, // Set by caller
    warningStatementRef,
    warningBasisEvidence,
  };
}

// ═════════════════════════════════════════════════════════════════════
// Main reduction pipeline
// ═════════════════════════════════════════════════════════════════════

/**
 * Run the complete reduction pipeline for a single cycle.
 *
 * Pure function: given occurrences, definitions, and optional previous state,
 * returns the complete output.
 */
export function reduceHqBelief(
  occurrences: readonly V2HqEvidence[],
  definitions: ReadonlyMap<string, V2ResolvedEvidenceDef>,
  cycle: number,
  prevState: V2PreviousSnapshotState | null,
): V2HqBeliefOutput {
  // 1. Supersession
  const supersession = computeSupersession(occurrences, definitions);

  // 2. Role-current sets
  const assessmentCurrent = roleCurrentOccurrences(occurrences, supersession, "assessment", cycle);
  const warningCurrent = roleCurrentOccurrences(occurrences, supersession, "warning", cycle);
  const publicCaseCurrent = roleCurrentOccurrences(occurrences, supersession, "public-case", cycle);

  // 3. Reducers
  const { assessment, basisPattern } = reduceAssessment(assessmentCurrent, definitions);
  const warning = reduceWarning(warningCurrent);
  const publicCaseBasis = reducePublicCase(publicCaseCurrent, assessmentCurrent);

  // 4. Briefing
  const brief = buildBrief(assessment, warning, assessmentCurrent, warningCurrent);

  // 5. Delta computation
  const currentInstanceIds = new Set(assessmentCurrent.map((o) => o.instanceId));

  // Determine stale-for-role: occurrences in previous current set but not in current
  const staleForAssessmentIds = new Set<string>();
  const staleForWarningIds = new Set<string>();
  const staleForPublicCaseIds = new Set<string>();
  const addedInstanceIds = new Set<string>();

  if (prevState) {
    for (const occurrence of occurrences) {
      const { instanceId: id } = occurrence;
      if (prevState.currentInstanceIds.has(id) && (occurrence.assessmentCurrentThroughCycle ?? cycle) < cycle) staleForAssessmentIds.add(id);
      if (prevState.warningCurrentInstanceIds.has(id) && (occurrence.warningCurrentThroughCycle ?? cycle) < cycle) staleForWarningIds.add(id);
      if (prevState.publicCaseCurrentInstanceIds.has(id) && (occurrence.publicCaseCurrentThroughCycle ?? cycle) < cycle) staleForPublicCaseIds.add(id);
    }
    for (const id of currentInstanceIds) {
      if (!prevState.currentInstanceIds.has(id)) addedInstanceIds.add(id);
    }
  } else {
    for (const id of currentInstanceIds) addedInstanceIds.add(id);
  }

  // Newly superseded
  const newlySupersededInstanceIds = new Set<string>();
  if (prevState) {
    for (const id of supersession.superseded) {
      if (!prevState.supersededIds.has(id)) newlySupersededInstanceIds.add(id);
    }
  } else {
    for (const id of supersession.superseded) newlySupersededInstanceIds.add(id);
  }

  const replacementIds = new Set(
    [...newlySupersededInstanceIds].map((id) => supersession.supersededBy.get(id)),
  );
  const delta = computeDelta(prevState, {
    occurrences,
    assessment,
    warning,
    publicCaseBasis,
    currentInstanceIds,
    supersededIds: new Set(supersession.superseded),
    staleForAssessmentIds,
    staleForWarningIds,
    staleForPublicCaseIds,
    addedInstanceIds,
    independentAddedInstanceIds: new Set([...addedInstanceIds].filter((id) => !replacementIds.has(id))),
    newlySupersededInstanceIds,
  });

  // Build snapshot
  const snapshot: V2HqBeliefSnapshot = {
    cycle: cycle as 1 | 2 | 3 | 4 | 5 | 6,
    assessment,
    warning,
    publicCaseBasis,
    delta,
    brief: {
      judgementRef: brief.judgementRef,
      basisEvidence: brief.basisEvidence,
      contraryEvidence: brief.contraryEvidence,
      keyGapRef: brief.keyGapRef,
      watchForRef: brief.watchForRef,
      updateLine: brief.updateLine,
      warning: {
        state: brief.warningStatementRef === "intel.warning.usable" ? "usable" : "none",
        statementRef: brief.warningStatementRef,
        basisEvidence: brief.warningBasisEvidence,
      },
    },
  };

  return { kind: "ready", snapshot };
}

/**
 * Create a "not ready" output when the phase is invalid (23 §20).
 */
export function notReadyOutput(cycle: number): V2HqBeliefOutput {
  return {
    kind: "not-ready",
    cycle: cycle as 1 | 2 | 3 | 4 | 5 | 6,
    reason: "ravellan-decision-missing",
  };
}

/** Get the current assessment instance IDs for computing basis change. */
export function getAssessmentInstanceIds(
  assessment: V2HqAssessment,
  assessmentCurrent: readonly V2HqEvidence[],
): string[] {
  const { basis, contrary } = selectAssessmentReports(assessment, assessmentCurrent);
  return [...basis, ...contrary].map(({ instanceId }) => instanceId);
}
