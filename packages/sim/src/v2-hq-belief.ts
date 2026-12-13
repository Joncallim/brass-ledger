/**
 * #100 — HQ belief producers and composed Kestrel API.
 *
 * This module implements:
 * - Ordinary evidence producers (ordinary cycle evidence)
 * - C2 reroute evidence producer
 * - C3 focused staging evidence producer
 * - The composed Kestrel HQ belief derivation function
 * - The verified Lattice and liaison results due at each historical cut
 *
 * Production sim never imports @brass-ledger/content. The resolved semantic
 * model is passed explicitly.
 *
 * Task selection and result extraction live in v2-lattice.
 */

import { collectionResultAt, getV2LatticeTargets } from "./v2-lattice";
import { createHash } from "node:crypto";
import { canonicalV2Json } from "@brass-ledger/shared";
import type {
  V2CollectionModel,
  V2EvidenceDefinition,
  V2HqBeliefOutput,
  V2HqBeliefSnapshot,
  V2LatticeTarget,
  V2RavellanAction,
  V2RavellanPreparation,
} from "@brass-ledger/shared";
import {
  type V2HqEvidence,
  type V2HqEvidenceOrigin,
  type V2ResolvedEvidenceDef,
  type V2PreviousSnapshotState,
  computeSupersession,
  roleCurrentOccurrences,
  reduceHqBelief,
  notReadyOutput,
} from "./v2-hq-belief-core";
import {
  type V2VerifiedProjectionContext,
  getV2AgendaPublicState,
  hasRavellanDecisionInContext,
  getCommandSetInContext,
  getRavellanLedgerEntryInContext,
} from "./v2-hq-verified-context";

// ═════════════════════════════════════════════════════════════════════
// Occurrence constructor — per 23A §11
// ═════════════════════════════════════════════════════════════════════

/**
 * Compute deterministic instance ID per 23A §10.
 *
 * Instance ID is SHA-256 of canonical JSON for:
 *   { tag, modelSemanticDigest, definitionId, observedCycle, origin }
 */
function computeInstanceId(
  modelSemanticDigest: string,
  definitionId: string,
  observedCycle: number,
  origin: V2HqEvidenceOrigin,
): string {
  const payload = {
    tag: "kestrel-hq-evidence-instance-v1",
    modelSemanticDigest,
    definitionId,
    observedCycle,
    origin,
  };
  return createHash("sha256").update(canonicalV2Json(payload)).digest("hex");
}

/**
 * Resolve role current-through cycle from a definition's relevance rule.
 */
function resolveCurrentThrough(
  relevance: V2EvidenceDefinition["assessmentRelevance"],
  observedCycle: number,
): number | null {
  if (relevance.kind === "none") return null;
  if (relevance.kind === "fixed") return relevance.currentThroughCycle;
  if (relevance.kind === "result-through-terminal") return 6;
  return null;
}

/**
 * Instantiate a single evidence occurrence from a definition and origin.
 *
 * Per 23A §11:
 * 1. Resolves the exact definition
 * 2. Validates producer kind against origin
 * 3. Validates timing
 * 4. Derives all three role-current-through values
 * 5. Copies every semantic field from the definition
 * 6. Computes instance ID
 * 7. Rejects caller-supplied semantic overrides
 */
function instantiateEvidence(
  definition: V2EvidenceDefinition,
  modelSemanticDigest: string,
  observedCycle: number,
  origin: V2HqEvidenceOrigin,
): V2HqEvidence {
  // Validate producer kind matches origin
  const originKind = origin.kind;
  if (originKind !== definition.producerKind) {
    throw new Error(
      `Producer kind mismatch: origin ${originKind} cannot produce definition ${definition.definitionId} (kind: ${definition.producerKind})`,
    );
  }

  // Derive current-through values
  const assessmentCurrentThrough = resolveCurrentThrough(definition.assessmentRelevance, observedCycle);
  const warningCurrentThrough = resolveCurrentThrough(definition.warningRelevance, observedCycle);
  const publicCaseCurrentThrough = resolveCurrentThrough(definition.publicCaseRelevance, observedCycle);

  // Compute instance ID
  const instanceId = computeInstanceId(modelSemanticDigest, definition.definitionId, observedCycle, origin);

  // Take first limitation ref for the occurrence (the schema uses array)
  const limitationRef = definition.limitationRefs[0] ?? "";

  return {
    instanceId,
    definitionId: definition.definitionId,
    origin,
    observedCycle: observedCycle as 1 | 2 | 3 | 4 | 5 | 6,
    assessmentCurrentThroughCycle: assessmentCurrentThrough as 1 | 2 | 3 | 4 | 5 | 6 | null,
    warningCurrentThroughCycle: warningCurrentThrough as 1 | 2 | 3 | 4 | 5 | 6 | null,
    publicCaseCurrentThroughCycle: publicCaseCurrentThrough as 1 | 2 | 3 | 4 | 5 | 6 | null,
    claimId: "ravellan-intent",
    questionId: definition.questionId,
    implication: definition.implication,
    diagnosticity: definition.diagnosticity,
    sourceGroupId: definition.sourceGroupId,
    corroborationGroupId: definition.corroborationGroupId,
    sourceContextRef: definition.sourceContextRef,
    limitationRef,
    summaryRef: definition.summaryRef,
    warningRole: definition.warningRole,
    publicCaseRole: definition.publicCaseRole,
  };
}

// ═════════════════════════════════════════════════════════════════════
// Ordinary evidence producer — per 23C §4
// ═════════════════════════════════════════════════════════════════════

/**
 * Produce ordinary evidence occurrences for a given cycle.
 *
 * Ordinary evidence is the default evidence that exists independently
 * of player orders or directed collection.
 *
 * Per 23C §4 exact schedule:
 *   C1 → opening-pressure-ambiguous
 *   C2 → shipping-probe-ambiguous
 *   C3 → combat-elements-dispersed + staging-logistics-anomaly
 *   C4 → cycle4-pressure-pattern-ambiguous
 *   C5 → none
 *   C6 → none
 */
export function produceOrdinaryEvidence(
  cycle: number,
  definitions: ReadonlyMap<string, V2ResolvedEvidenceDef>,
  modelSemanticDigest: string,
): V2HqEvidence[] {
  const occurrences: V2HqEvidence[] = [];

  const schedule: Array<{ cycle: number; definitionId: string }> = [
    { cycle: 1, definitionId: "opening-pressure-ambiguous" },
    { cycle: 2, definitionId: "shipping-probe-ambiguous" },
    { cycle: 3, definitionId: "staging-logistics-anomaly" },
    { cycle: 3, definitionId: "combat-elements-dispersed" },
    { cycle: 4, definitionId: "cycle4-pressure-pattern-ambiguous" },
  ];

  for (const entry of schedule) {
    if (entry.cycle === cycle) {
      const def = definitions.get(entry.definitionId);
      if (!def) {
        throw new Error(`Unknown definition ID in ordinary schedule: ${entry.definitionId}`);
      }
      const origin: V2HqEvidenceOrigin = {
        kind: "ordinary",
        cycle: cycle as 1 | 2 | 3 | 4,
        slotId: entry.definitionId,
      };
      occurrences.push(instantiateEvidence(def, modelSemanticDigest, cycle, origin));
    }
  }

  return occurrences;
}

// ═════════════════════════════════════════════════════════════════════
// Directed reporting from C2 and C3, per 23C §5 and 23D origins
// ═════════════════════════════════════════════════════════════════════

const collectionOrders = {
  reroute: "reroute-and-monitor",
  focused: "focus-staging-collection",
  liaison: "request-partner-liaison",
} as const;

/** Pure mappings. Only the verified producer below can supply occurrence identities. */
export function rerouteEvidenceId(preparation: V2RavellanPreparation, action: V2RavellanAction) {
  if (action !== "probe_shipping" && action !== "seed_deception" && action !== "prepare_beacon_seizure") {
    throw new Error("A reroute report requires a legal turn 2 observation.");
  }
  return preparation === "none" && (action === "probe_shipping" || action === "seed_deception")
    ? "reroute-auxiliary-coercive" : "reroute-auxiliary-unclear";
}

export function focusedStagingEvidenceId(preparation: V2RavellanPreparation) {
  return preparation === "none" ? "focused-staging-empty" : "focused-staging-buildup";
}

function directedEvidenceAt(
  context: V2VerifiedProjectionContext,
  arrival: 3 | 4,
  definitions: ReadonlyMap<string, V2ResolvedEvidenceDef>,
  digest: string,
) {
  const kind = arrival === 3 ? "reroute" : "focused";
  const triggerCycle = arrival === 3 ? 2 : 3;
  const observationCycle = arrival === 3 ? 2 : 4;
  const trigger = getCommandSetInContext(context, triggerCycle);
  if (!trigger?.finalOrders.some((order) => order.orderId === collectionOrders[kind])) return null;
  const observation = getRavellanLedgerEntryInContext(context, observationCycle);
  if (!observation) throw new Error("Directed collection lacks the required verified observation.");
  const { decision } = observation;
  const definitionId = kind === "reroute" ? rerouteEvidenceId(decision.nextPreparation, decision.action)
    : focusedStagingEvidenceId(decision.nextPreparation);
  const definition = definitions.get(definitionId);
  if (!definition) throw new Error(`Missing directed collection definition: ${definitionId}`);
  return instantiateEvidence(definition, digest, arrival, {
    kind, producerSlotId: kind === "reroute" ? "reroute" : "focused-staging",
    triggerEntry: {
      kind: trigger.kind, cycle: triggerCycle, preRevision: trigger.preRevision,
      postRevision: trigger.postRevision, postStateHash: trigger.postStateHash,
    },
    observationEntries: [{
      kind: observation.kind, cycle: observationCycle, preRevision: observation.preRevision,
      postRevision: observation.postRevision, postStateHash: observation.postStateHash,
    }],
  });
}

// ═════════════════════════════════════════════════════════════════════
// Combined occurrence seam — per 23A §2
// ═════════════════════════════════════════════════════════════════════

/**
 * Combine base occurrences with additional collection occurrences.
 *
 * The collection producer supplies any occurrences due at this cut.
 * The combined list is fed through the reduction pipeline exactly once.
 * Duplicate instance IDs are rejected (not silently deduped).
 */
export function combineOccurrences(
  baseOccurrences: readonly V2HqEvidence[],
  additionalOccurrences: readonly V2HqEvidence[] = [],
): V2HqEvidence[] {
  const seen = new Set<string>();
  const combined: V2HqEvidence[] = [];

  for (const occ of [...baseOccurrences, ...additionalOccurrences]) {
    if (seen.has(occ.instanceId)) {
      throw new Error(`Duplicate occurrence instance ID: ${occ.instanceId}`);
    }
    seen.add(occ.instanceId);
    combined.push(occ);
  }

  return combined;
}

// ═════════════════════════════════════════════════════════════════════
// Composed Kestrel HQ belief derivation
// ═════════════════════════════════════════════════════════════════════

/**
 * Derive base HQ belief for a given cycle from a verified projection context.
 *
 * Per 23 §20 and 23A §3:
 * - For historical cycle Q, include Ravellan decisions through Q,
 *   command sets through Q−1, no command Q, no future entries.
 * - Current-cycle intelligence is ready only after Ravellan decision Q exists.
 * - Not-ready returns a typed phase result, not plausible intelligence.
 *
 * @param ctx - Verified projection context (from trusted replay or live authority).
 * @param cycle - The cycle to derive intelligence for.
 * @param definitions - Resolved evidence definitions map.
 * @param modelSemanticDigest - The semantic model digest for content identity binding.
 * @returns The HQ belief output (discriminated: not-ready | ready).
 */
export function deriveV2BaseHqBeliefAtCycle(
  ctx: V2VerifiedProjectionContext,
  cycle: number,
  definitions: ReadonlyMap<string, V2ResolvedEvidenceDef>,
  modelSemanticDigest: string,
  collectionModel?: V2CollectionModel,
): V2HqBeliefOutput {
  return deriveBeliefCut(ctx, cycle, definitions, modelSemanticDigest, collectionModel).output;
}

// Keep the selected occurrences inside sim. The campaign readout joins a receipt
// and the exact two supporting reports to the same cut used by the reducers.
function deriveBeliefCut(
  ctx: V2VerifiedProjectionContext,
  cycle: number,
  definitions: ReadonlyMap<string, V2ResolvedEvidenceDef>,
  modelSemanticDigest: string,
  collectionModel?: V2CollectionModel,
) {
  // Fail closed if the phase is invalid (23 §20)
  // The current Ravellan decision must exist, even in the opening cycle.
  if (!hasRavellanDecisionInContext(ctx, cycle)) {
    return { output: notReadyOutput(cycle), occurrences: [], previous: null };
  }

  // Collect all occurrences from cycles 1 through cycle
  const allOccurrences: V2HqEvidence[] = [];
  let previous: V2PreviousSnapshotState | null = null;

  for (let c = 1; c <= cycle; c += 1) {
    // Ordinary evidence
    allOccurrences.push(...produceOrdinaryEvidence(c, definitions, modelSemanticDigest));

    if (c === 3 || c === 4) {
      const report = directedEvidenceAt(ctx, c, definitions, modelSemanticDigest);
      if (report) allOccurrences.push(report);
    }
    if (c === 5 || c === 6) {
      const result = collectionResultAt(ctx, c, collectionModel);
      if (result !== null) {
        const definition = definitions.get(result.definitionId);
        if (!definition) throw new Error(`Missing collection definition: ${result.definitionId}`);
        allOccurrences.push(instantiateEvidence(definition, modelSemanticDigest, c, result.origin));
      }
    }
    const combined = combineOccurrences(allOccurrences);
    const output = reduceHqBelief(combined, definitions, c, previous);
    if (c === cycle || output.kind !== "ready") return { output, occurrences: combined, previous };
    const supersession = computeSupersession(combined, definitions);
    previous = {
      assessment: output.snapshot.assessment,
      warning: output.snapshot.warning,
      publicCaseBasis: output.snapshot.publicCaseBasis,
      currentInstanceIds: new Set(roleCurrentOccurrences(combined, supersession, "assessment", c).map(({ instanceId }) => instanceId)),
      warningCurrentInstanceIds: new Set(roleCurrentOccurrences(combined, supersession, "warning", c).map(({ instanceId }) => instanceId)),
      publicCaseCurrentInstanceIds: new Set(roleCurrentOccurrences(combined, supersession, "public-case", c).map(({ instanceId }) => instanceId)),
      supersededIds: supersession.superseded,
    };
  }

  return { output: notReadyOutput(cycle), occurrences: [], previous: null };
}

/** A receipt records the actual order, even when the report does not make the short brief. */
function collectionReceipt(
  context: V2VerifiedProjectionContext,
  cycle: number,
  occurrences: V2HqEvidence[],
  collection: V2CollectionModel,
) {
  const report = occurrences.find((item) => item.observedCycle === cycle && item.origin.kind !== "ordinary");
  if (!report || report.origin.kind === "ordinary") return null;
  const { kind, triggerEntry } = report.origin;
  const trigger = getCommandSetInContext(context, triggerEntry.cycle);
  if (!trigger) throw new Error("The incoming report has no verified collection order.");
  let target: V2LatticeTarget | null = null;
  let personal: boolean;
  if (kind === "lattice") {
    const task = trigger.postState.latticeTasks?.find((entry) => entry.cycle === triggerEntry.cycle);
    if (!task) throw new Error("The Lattice report has no verified task.");
    target = task.target;
    personal = target !== getV2LatticeTargets(trigger.preState, collection)[0];
  } else {
    const order = trigger.finalOrders.find((item) => item.orderId === collectionOrders[kind]);
    if (!order) throw new Error("The incoming report does not match the collection order.");
    personal = order.disposition === "intervene";
  }
  return { definitionId: report.definitionId, kind, target, personal };
}

function publicCaseSupport(snapshot: V2HqBeliefSnapshot, occurrences: V2HqEvidence[]) {
  const basis = snapshot.publicCaseBasis;
  if (basis.state !== "credible-source-sensitive") return null;
  const report = (slot: 0 | 1) => {
    const item = occurrences.find((candidate) => candidate.instanceId === basis.supportingInstanceIds[slot]);
    if (!item || item.publicCaseCurrentThroughCycle === null || item.publicCaseCurrentThroughCycle < snapshot.cycle
      || item.corroborationGroupId !== basis.supportingCorroborationGroupIds[slot] || item.implication !== basis.direction) {
      throw new Error("A current public case requires two verified supporting reports.");
    }
    return { id: item.definitionId, through: item.publicCaseCurrentThroughCycle };
  };
  const first = report(0);
  const second = report(1);
  const currentThroughCycle = Math.min(first.through, second.through);
  return {
    definitionIds: [first.id, second.id] as [typeof first.id, typeof second.id],
    currentThroughCycle,
    atRisk: snapshot.cycle < 6 && snapshot.cycle === currentThroughCycle,
  };
}

// The general update cause includes unrelated reports and expiring warnings.
// For a held case, compare only the reports that actually supported the claim.
function heldCaseChange(
  context: V2VerifiedProjectionContext,
  snapshot: V2HqBeliefSnapshot,
  previous: V2PreviousSnapshotState | null,
  occurrences: V2HqEvidence[],
) {
  const held = previous?.publicCaseBasis;
  if (snapshot.cycle !== 6 || held?.state !== "credible-source-sensitive"
    || !getCommandSetInContext(context, 5)?.finalOrders.some((order) => order.orderId === "hold-attribution")) return null;
  const { delta, publicCaseBasis } = snapshot;
  if (publicCaseBasis.state === "credible-source-sensitive") {
    return delta.publicCaseSupportChange === "unchanged" ? null : "replaced";
  }
  const stale = held.supportingInstanceIds.some((id) => delta.staleForPublicCaseInstanceIds.includes(id));
  const superseded = held.supportingInstanceIds.some((id) => delta.newlySupersededInstanceIds.includes(id));
  const contrary = occurrences.some((item) => item.observedCycle === snapshot.cycle
    && item.implication !== "ambiguous" && item.implication !== held.direction
    && (item.publicCaseCurrentThroughCycle === snapshot.cycle || item.assessmentCurrentThroughCycle === snapshot.cycle));
  // A replacement is one event, even when the new answer points the other way.
  if (stale && (superseded || contrary)) return "mixed";
  if (stale) return "stale";
  if (superseded) return "superseded";
  if (contrary) return "contrary";
  throw new Error("The held public case changed without an evidence change.");
}

// Contract 37. Situation only. This never feeds an evidence or advice reducer.
function visiblePressure(context: V2VerifiedProjectionContext, cycle: number) {
  if (cycle === 6) return null;
  switch (getRavellanLedgerEntryInContext(context, cycle)?.decision.action) {
    case "probe_shipping": return "continuing";
    case "seed_deception": return "contradictory";
    case "prepare_beacon_seizure": return "thinning";
    case "pause_consolidate": return "easing";
    default: throw new Error("The current turn requires a normal situation report.");
  }
}

/**
 * Server/headless readout for one verified pre-command window. Like the snapshot,
 * definition IDs and currency remain internal. Project only authorised copy and
 * actionable supporting report text before handing control to the player.
 */
export function deriveV2CampaignIntelligence(
  context: V2VerifiedProjectionContext,
  model: { definitions: ReadonlyMap<string, V2ResolvedEvidenceDef>; beliefDigest: string; collection: V2CollectionModel },
) {
  const { cycle, campaign } = getV2AgendaPublicState(context);
  const { output, occurrences, previous } = deriveBeliefCut(context, cycle, model.definitions, model.beliefDigest, model.collection);
  if (output.kind !== "ready") throw new Error("The command briefing is not ready.");
  const { snapshot } = output;
  // Count only the uninterrupted run of the same public situation up to this
  // briefing. Its duration never feeds the evidence or recommendation models.
  const pressure = visiblePressure(context, cycle);
  let pressureTurns = 0;
  while (pressure && cycle > pressureTurns && visiblePressure(context, cycle - pressureTurns) === pressure) {
    pressureTurns++;
  }
  return {
    snapshot,
    receipt: collectionReceipt(context, cycle, occurrences, model.collection),
    caseSupport: campaign.attributionSourceState === "unspent" ? publicCaseSupport(snapshot, occurrences) : null,
    heldCaseChange: heldCaseChange(context, snapshot, previous, occurrences),
    pressure, pressureTurns,
  } as const;
}

/**
 * Derive current HQ belief from a verified projection context.
 *
 * Determines the current cycle from the context and derives intelligence.
 */
export function deriveV2CurrentHqBelief(
  ctx: V2VerifiedProjectionContext,
  definitions: ReadonlyMap<string, V2ResolvedEvidenceDef>,
  modelSemanticDigest: string,
  collectionModel?: V2CollectionModel,
): V2HqBeliefOutput {
  // Find the latest cycle with a Ravellan decision
  let latestCycle = 0;
  for (let c = 6; c >= 1; c -= 1) {
    if (hasRavellanDecisionInContext(ctx, c)) {
      latestCycle = c;
      break;
    }
  }

  if (latestCycle === 0) {
    return notReadyOutput(1);
  }

  return deriveV2BaseHqBeliefAtCycle(ctx, latestCycle, definitions, modelSemanticDigest, collectionModel);
}

/**
 * Derive full HQ belief history (cycles 1 through latest).
 *
 * Returns snapshots for all cycles where intelligence was ready.
 */
export function deriveV2HqBeliefHistory(
  ctx: V2VerifiedProjectionContext,
  definitions: ReadonlyMap<string, V2ResolvedEvidenceDef>,
  modelSemanticDigest: string,
  collectionModel?: V2CollectionModel,
): V2HqBeliefSnapshot[] {
  const snapshots: V2HqBeliefSnapshot[] = [];

  for (let c = 1; c <= 6; c += 1) {
    const output = deriveV2BaseHqBeliefAtCycle(ctx, c, definitions, modelSemanticDigest, collectionModel);
    if (output.kind === "ready") {
      snapshots.push(output.snapshot);
    }
  }

  return snapshots;
}

/**
 * Derive HQ belief with a fully explicit occurrence list.
 *
 * This is the low-level API used by #102 to inject collection occurrences.
 * Returns the snapshot only (ready assumed).
 */
export function deriveV2HqBeliefFromOccurrences(
  occurrences: readonly V2HqEvidence[],
  definitions: ReadonlyMap<string, V2ResolvedEvidenceDef>,
  cycle: number,
): V2HqBeliefSnapshot {
  const output = reduceHqBelief(occurrences, definitions, cycle, null);
  if (output.kind === "not-ready") {
    throw new Error("Unexpected not-ready from explicit occurrence derivation");
  }
  return output.snapshot;
}

/**
 * Derive HQ belief with previous state for delta computation.
 *
 * Used for multi-cycle derivation where delta tracking is needed.
 */
export function deriveV2HqBeliefWithPrevState(
  occurrences: readonly V2HqEvidence[],
  definitions: ReadonlyMap<string, V2ResolvedEvidenceDef>,
  cycle: number,
  prevState: V2PreviousSnapshotState | null,
): V2HqBeliefOutput {
  return reduceHqBelief(occurrences, definitions, cycle, prevState);
}

// ═════════════════════════════════════════════════════════════════════
// @deprecated legacy API — maintained for backward compatibility
// ═════════════════════════════════════════════════════════════════════

/** @deprecated Use deriveV2BaseHqBeliefAtCycle instead. */
export const deriveHqBelief = deriveV2BaseHqBeliefAtCycle;

/** @deprecated Use deriveV2HqBeliefFromOccurrences instead. */
export const deriveHqBeliefFromOccurrences = deriveV2HqBeliefFromOccurrences;

// Legacy type aliases
export type { V2HqEvidence as V2EvidenceOccurrence };
export type { V2HqEvidenceOrigin as V2OccurrenceOrigin };
