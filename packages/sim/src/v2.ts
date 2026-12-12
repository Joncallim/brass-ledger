import {
  canonicalV2Json,
  type V2AgendaIssue,
  type V2CollectionModel,
  type V2LatticeTarget,
  type V2CommandSet,
  type V2CommandSetLedgerEntry,
  type V2FinalOrder,
  type V2Identity,
  type V2IntentDeclaration,
  type V2IntentDeclarationLedgerEntry,
  type V2RavellanAction,
  type V2RavellanDecision,
  type V2RavellanDecisionLedgerEntry,
  type V2RavellanNormalAction,
  type V2RavellanObservation,
  type V2RavellanPosture,
  type V2RavellanState,
  type V2Session,
  type V2TerminalLedgerEntry,
  v2TerminalCommandSchema,
  v2AgendaIssueSchema,
  v2CommandSetSchema,
  v2IntentDeclarationSchema,
  v2OpeningCampaignRecords,
  v2SessionSchema,
} from "@brass-ledger/shared";

import { createHash } from "node:crypto";

export { canonicalV2Json };
import { V2VerifiedProjectionContext, createLiveProjectionContext, createVerifiedProjectionContext, getV2AgendaPublicState, type V2AgendaPublicState } from "./v2-hq-verified-context";
import { resolveV2TerminalRoute, getV2TerminalRoutes, v2CrisisFamily, type V2TerminalIntelProvider } from "./v2-terminal";
import { getV2LatticeTargets } from "./v2-lattice";
import { V2ConsequenceError, resolveV2Consequences, type V2PublicCaseBasisProvider } from "./v2-consequences";

/** SHA-256 digest of canonical V2 JSON representation (sim-local, uses node:crypto). */
export function v2Sha256(value: unknown): string {
  return createHash("sha256").update(canonicalV2Json(value)).digest("hex");
}

/** #99's narrow, non-omniscient policy input. Do not widen this to campaign state. */
export type V2RavellanPolicyInput = Readonly<{
  cycle: number;
  posture: V2RavellanPosture;
  preparation: V2RavellanState["preparation"];
  activeObservations: readonly V2RavellanObservation[];
}>;

/** Identity and seed are intentionally accepted here, and nowhere in normal policy. */
export function initializeV2RavellanState(input: Readonly<{ rulesetId: string; scenarioId: string; campaignSeed: string }>): Pick<V2RavellanState, "posture" | "preparation"> {
  const digest = v2Sha256({ rulesetId: input.rulesetId, scenarioId: input.scenarioId, campaignSeed: input.campaignSeed, tag: "ravellan-opening" });
  const posture = (["genuine_preparation", "coercive_feint", "testing"] as const)[Number.parseInt(digest.slice(0, 8), 16) % 3]!;
  return { posture, preparation: posture === "genuine_preparation" ? "developing" : "none" };
}

const observationLifetime: Record<V2RavellanObservation["signal"], number> = {
  beacon_coverage_signal: 2,
  visible_denial_signal: 1,
  coalition_unity_signal: 2,
  reserve_exhaustion_signal: 2,
  ravellan_discovery_signal: 1,
};

/** Normalizes persisted public observations; a signal is first usable next cycle. */
export function activeV2RavellanObservations(records: readonly V2RavellanObservation[], cycle: number): readonly V2RavellanObservation[] {
  const newest = new Map<V2RavellanObservation["signal"], V2RavellanObservation>();
  for (const record of records) {
    if (record.observedCycle >= cycle || cycle > record.observedCycle + observationLifetime[record.signal]) continue;
    const prior = newest.get(record.signal);
    if (prior !== undefined && prior.observedCycle === record.observedCycle && prior.value !== record.value) {
      throw new TypeError(`Contradictory Ravellan observation '${record.signal}' at cycle ${record.observedCycle}.`);
    }
    if (prior === undefined || record.observedCycle > prior.observedCycle) newest.set(record.signal, record);
  }
  return [...newest.values()].sort((left, right) => left.signal < right.signal ? -1 : left.signal > right.signal ? 1 : 0);
}

/** Persist only observations which can still affect a future policy decision. */
function canonicalizeV2RavellanObservations(records: readonly V2RavellanObservation[], cycle: number): V2RavellanObservation[] {
  const newest = new Map<V2RavellanObservation["signal"], V2RavellanObservation>();
  for (const record of records) {
    if (record.observedCycle > cycle) throw new TypeError("Ravellan observations cannot be recorded from a future cycle.");
    const prior = newest.get(record.signal);
    if (prior !== undefined && prior.observedCycle === record.observedCycle && prior.value !== record.value) {
      throw new TypeError(`Contradictory Ravellan observation '${record.signal}' at cycle ${record.observedCycle}.`);
    }
    if (prior === undefined || record.observedCycle > prior.observedCycle) newest.set(record.signal, record);
  }
  return [...newest.values()]
    .filter((record) => cycle <= record.observedCycle + observationLifetime[record.signal])
    .sort((left, right) => left.signal < right.signal ? -1 : left.signal > right.signal ? 1 : 0);
}

function hasObservation(observations: readonly V2RavellanObservation[], signal: V2RavellanObservation["signal"], value: string): boolean {
  return observations.some((observation) => observation.signal === signal && observation.value === value);
}
function advancePreparation(preparation: V2RavellanState["preparation"]): V2RavellanState["preparation"] {
  return preparation === "none" ? "developing" : preparation === "developing" ? "ready" : "ready";
}
function legalNormalAction(cycle: number, action: V2RavellanNormalAction): boolean {
  return action === "probe_shipping" ? cycle >= 1 && cycle <= 5
    : action === "pause_consolidate" ? cycle >= 3 && cycle <= 5
      : cycle >= 2 && cycle <= 5;
}

/** Exact ordered 22-policy evaluator: first matching legal authored row wins. */
export function chooseV2RavellanAction(input: V2RavellanPolicyInput): V2RavellanDecision {
  const { cycle, posture, preparation, activeObservations: observations } = input;
  if (!Number.isInteger(cycle) || cycle < 1 || cycle > 6) throw new RangeError("Ravellan policy only supports cycles 1 through 6.");
  if (cycle === 1) return { action: "probe_shipping", matchedPolicyRowId: "C1", nextPosture: posture, nextPreparation: preparation };
  const weak = hasObservation(observations, "beacon_coverage_signal", "weak");
  const credible = hasObservation(observations, "beacon_coverage_signal", "credible");
  const withheld = hasObservation(observations, "visible_denial_signal", "withheld");
  const demonstrated = hasObservation(observations, "visible_denial_signal", "demonstrated");
  const fractured = hasObservation(observations, "coalition_unity_signal", "fractured");
  const coherent = hasObservation(observations, "coalition_unity_signal", "coherent");
  const exhausted = hasObservation(observations, "reserve_exhaustion_signal", "suspected");
  const discovered = hasObservation(observations, "ravellan_discovery_signal", "suspected");
  if (cycle === 6) {
    if (posture === "genuine_preparation") return { action: preparation === "ready" && !(discovered && credible && coherent) ? "attempt_seizure" : "threshold_challenge", matchedPolicyRowId: preparation === "ready" && !(discovered && credible && coherent) ? "R6-1" : "R6-2", nextPosture: posture, nextPreparation: preparation };
    if (posture === "coercive_feint") return { action: "threshold_challenge", matchedPolicyRowId: "R6-3", nextPosture: posture, nextPreparation: preparation };
    if (weak || fractured) return { action: "threshold_challenge", matchedPolicyRowId: "R6-4", nextPosture: posture, nextPreparation: preparation };
    return { action: "abort_and_pressure", matchedPolicyRowId: "R6-5", nextPosture: posture, nextPreparation: preparation };
  }
  const choose = (rowId: V2RavellanDecision["matchedPolicyRowId"], matches: boolean, action: V2RavellanNormalAction, nextPosture: V2RavellanPosture = posture): V2RavellanDecision | undefined =>
    matches && legalNormalAction(cycle, action) ? { action, matchedPolicyRowId: rowId, nextPosture, nextPreparation: action === "prepare_beacon_seizure" ? advancePreparation(preparation) : preparation } : undefined;
  if (posture === "genuine_preparation") {
    return choose("GP-1", discovered && credible && coherent, "pause_consolidate", "coercive_feint")
      ?? choose("GP-2", weak, "prepare_beacon_seizure")
      ?? choose("GP-3", discovered, "seed_deception")
      ?? choose("GP-4", fractured, "probe_shipping")
      ?? choose("GP-5", true, "prepare_beacon_seizure")!;
  }
  if (posture === "coercive_feint") {
    return choose("CF-1", weak && withheld && fractured, "prepare_beacon_seizure", "genuine_preparation")
      ?? choose("CF-2", exhausted, "probe_shipping")
      ?? choose("CF-3", fractured, "seed_deception")
      ?? choose("CF-4", demonstrated || coherent, "pause_consolidate")
      ?? choose("CF-5", true, "probe_shipping")!;
  }
  return choose("T-1", weak && fractured, "prepare_beacon_seizure", "genuine_preparation")
    ?? choose("T-2", credible && coherent, "pause_consolidate", "coercive_feint")
    ?? choose("T-3", exhausted, "probe_shipping")
    ?? choose("T-4", discovered, "seed_deception")
    ?? choose("T-5", true, "probe_shipping")!;
}

export class V2ReplayValidationError extends Error {
  constructor(
    readonly code: "v2_content_identity_mismatch" | "v2_initial_state_digest_mismatch" | "v2_final_state_digest_mismatch" | "v2_nonempty_ledger_unsupported" | "v2_state_changed_without_ledger" | "v2_trusted_agenda_required" | "v2_ledger_transition_invalid" | "v2_ledger_pre_state_mismatch" | "v2_ledger_post_state_mismatch" | "v2_ledger_hash_mismatch" | "v2_ledger_revision_mismatch",
    message: string,
  ) {
    super(message);
    this.name = "V2ReplayValidationError";
  }
}

export class V2CommandValidationError extends Error {
  constructor(
    readonly code: "v2_invalid_command" | "v2_stale_revision" | "v2_wrong_cycle" | "v2_invalid_agenda" | "v2_disposition_count" | "v2_disposition_order" | "v2_illegal_intervention" | "v2_illegal_defer" | "v2_intervention_limit" | "v2_missing_standing_intent" | "v2_intent_already_declared" | "v2_invalid_intent_declaration" | "v2_illegal_collection" | "v2_illegal_terminal",
    message: string,
  ) {
    super(message);
    this.name = "V2CommandValidationError";
  }
}

/**
 * Trusted authored content provides agenda issues in the exact display/order
 * contract. It is never derived from a client command or saved ledger entry.
 */
export type V2TrustedAgendaProvider = (
  state: V2AgendaPublicState,
  context: V2VerifiedProjectionContext,
) => readonly V2AgendaIssue[];

type V2AgendaSource = readonly V2AgendaIssue[] | V2TrustedAgendaProvider;

/**
 * Trusted history a command set extends. `history` is REQUIRED and must be the
 * full validated session prefix: exactly one ledger entry per revision, so
 * `history.actionLedger.length === revision`. Its ledger drives the
 * reserve-deployment history and the #100 cut; the provider re-derives the
 * public-case basis. Neither comes from a client. A partial or empty prefix is
 * refused (`v2_history_mismatch`) rather than silently diverging from replay.
 */
export type V2ConsequenceInputs = Readonly<{
  history: Pick<V2Session, "initialState" | "initialStateDigest" | "actionLedger">;
  publicCaseBasisProvider?: V2PublicCaseBasisProvider;
  collectionModel?: V2CollectionModel;
}>;

export type V2ResolvedCommandSet = {
  /** Derived 25 section 4 consequence facts; recomputed, never persisted. */
  consequenceFacts: ReturnType<typeof resolveV2Consequences>["facts"];
  finalOrders: V2FinalOrder[];
  interventionCost: number;
  postState: V2Session["state"];
  postRevision: number;
};

export type V2ResolvedIntentDeclaration = {
  postState: V2Session["state"];
  postRevision: number;
};

export type V2ResolvedRavellanDecision = {
  decision: V2RavellanDecision;
  postState: V2Session["state"];
  postRevision: number;
};

/**
 * Records the immutable opening direction. It is deliberately not an order:
 * it leaves cycle and intervention budget unchanged while occupying exactly
 * one revisioned, replayable action.
 */
export function declareV2StandingIntent(
  state: V2Session["state"],
  revision: number,
  rawDeclaration: unknown,
): V2ResolvedIntentDeclaration {
  let declaration: V2IntentDeclaration;
  try {
    declaration = v2IntentDeclarationSchema.parse(rawDeclaration);
  } catch {
    throw new V2CommandValidationError("v2_invalid_intent_declaration", "The opening intent declaration does not match the authoritative contract.");
  }
  if (revision !== 0) {
    throw new V2CommandValidationError("v2_invalid_intent_declaration", "The opening standing intent must be the first V2 revision.");
  }
  if (declaration.expectedRevision !== revision) {
    throw new V2CommandValidationError("v2_stale_revision", "The opening intent declaration was created for a stale revision.");
  }
  if (state.cycle !== 1 || declaration.cycle !== state.cycle) {
    throw new V2CommandValidationError("v2_wrong_cycle", "Standing intent can only be declared during cycle 1.");
  }
  if (state.standingIntent !== null) {
    throw new V2CommandValidationError("v2_intent_already_declared", "Standing intent is immutable once declared.");
  }
  return { postState: { ...state, standingIntent: declaration.intent }, postRevision: revision + 1 };
}

function validateTrustedAgenda(agenda: readonly V2AgendaIssue[]): void {
  if (agenda.length === 0) {
    throw new V2CommandValidationError("v2_invalid_agenda", "A trusted agenda must contain at least one issue.");
  }
  const issueIds = new Set<string>();
  for (const rawIssue of agenda) {
    let issue: V2AgendaIssue;
    try {
      issue = v2AgendaIssueSchema.parse(rawIssue);
    } catch {
      throw new V2CommandValidationError("v2_invalid_agenda", "Trusted agenda has an invalid issue contract.");
    }
    if (issueIds.has(issue.id)) {
      throw new V2CommandValidationError("v2_invalid_agenda", `Trusted agenda repeats issue '${issue.id}'.`);
    }
    issueIds.add(issue.id);
    const orderIds = new Set<string>();
    for (const order of issue.authoredOrders) {
      if (orderIds.has(order.id)) {
        throw new V2CommandValidationError("v2_invalid_agenda", `Trusted agenda repeats order '${order.id}' for '${issue.id}'.`);
      }
      orderIds.add(order.id);
    }
    if (!orderIds.has(issue.recommendedOrderId)) {
      throw new V2CommandValidationError("v2_invalid_agenda", `Trusted recommendation '${issue.recommendedOrderId}' is not an authored order for '${issue.id}'.`);
    }
  }
}

/**
 * Accept any complete client submission order, then turn it into the one
 * persisted/replayed agenda order. This removes incidental UI ordering from
 * canonical evidence while still rejecting missing, duplicated, and extra IDs.
 */
export function canonicalizeV2CommandSet(trustedAgenda: readonly V2AgendaIssue[], rawCommandSet: unknown): V2CommandSet {
  let commandSet: V2CommandSet;
  try {
    commandSet = v2CommandSetSchema.parse(rawCommandSet);
  } catch {
    throw new V2CommandValidationError("v2_invalid_command", "The command set does not match the authoritative command contract.");
  }
  validateTrustedAgenda(trustedAgenda);
  if (commandSet.dispositions.length !== trustedAgenda.length) {
    throw new V2CommandValidationError("v2_disposition_count", "A command set must contain exactly one disposition for every trusted agenda issue.");
  }
  const dispositionsByIssue = new Map<string, V2CommandSet["dispositions"][number]>();
  for (const disposition of commandSet.dispositions) {
    if (dispositionsByIssue.has(disposition.issueId) || !trustedAgenda.some((issue) => issue.id === disposition.issueId)) {
      throw new V2CommandValidationError("v2_disposition_order", "A command set must contain every trusted agenda issue exactly once.");
    }
    dispositionsByIssue.set(disposition.issueId, disposition);
  }
  const { latticeTargetOverride, ...command } = commandSet;
  return { ...command, ...(latticeTargetOverride == null ? {} : { latticeTargetOverride }), dispositions: trustedAgenda.map((issue) => dispositionsByIssue.get(issue.id)!) };
}

/**
 * Resolves an entire cycle atomically from a pre-resolved agenda.
 * Live staff games use the history-backed entry point below.
 */
export function resolveV2CommandSet(
  state: V2Session["state"],
  revision: number,
  agendaSource: readonly V2AgendaIssue[],
  rawCommandSet: unknown,
  inputs: V2ConsequenceInputs,
): V2ResolvedCommandSet {
  const { commandSet: _canonical, ...resolved } = resolveCommandSetWith(state, revision, agendaSource, rawCommandSet, inputs, createLiveProjectionContext);
  return resolved;
}

/** Replay-only entry: the sole path that stamps a context as trusted-replay. */
function resolveCommandSetWith(
  state: V2Session["state"],
  revision: number,
  agendaSource: V2AgendaSource,
  rawCommandSet: unknown,
  inputs: V2ConsequenceInputs,
  makeContext: typeof createLiveProjectionContext,
): V2ResolvedCommandSet & { commandSet: V2CommandSet } {
  const priorLedger = inputs.history.actionLedger;
  const tail = priorLedger.at(-1);
  // A stale or swapped prefix of the right length would otherwise write an entry that replay later rejects.
  if (priorLedger.length !== revision || (tail !== undefined && (tail.postRevision !== revision || tail.postStateHash !== v2StateHash(state)))) {
    throw new V2ConsequenceError("v2_history_mismatch", "The supplied history must be the full validated ledger prefix ending at the current state.");
  }
  let context: V2VerifiedProjectionContext | undefined;
  const verifiedContext = () => context ??= makeContext(inputs.history, state.cycle);
  if (typeof agendaSource === "function" && (tail?.kind !== "ravellan-decision" || tail.cycle !== state.cycle)) {
    throw new V2CommandValidationError("v2_wrong_cycle", "Staff advice requires the current verified pre-command history.");
  }
  const trustedAgenda = typeof agendaSource === "function"
    ? agendaSource(getV2AgendaPublicState(verifiedContext()), verifiedContext())
    : agendaSource;
  const commandSet = canonicalizeV2CommandSet(trustedAgenda, rawCommandSet);
  if (commandSet.expectedRevision !== revision) {
    throw new V2CommandValidationError("v2_stale_revision", "The command set was created for a stale revision.");
  }
  if (commandSet.cycle !== state.cycle || state.cycle > 5) {
    throw new V2CommandValidationError("v2_wrong_cycle", "The command set does not target the current cycle.");
  }
  if (state.standingIntent === null) {
    throw new V2CommandValidationError("v2_missing_standing_intent", "The opening standing intent must be declared before any command set.");
  }
  let interventions = 0;
  const finalOrders: V2FinalOrder[] = [];
  for (let index = 0; index < trustedAgenda.length; index += 1) {
    const issue = trustedAgenda[index]!;
    const disposition = commandSet.dispositions[index]!;
    if (disposition.kind === "delegate") {
      finalOrders.push({ issueId: issue.id, responsibleOfficer: issue.responsibleOfficer, disposition: "delegate", orderId: issue.recommendedOrderId, interventionCost: 0 });
      continue;
    }
    if (disposition.kind === "defer") {
      if (!issue.mayDefer) {
        throw new V2CommandValidationError("v2_illegal_defer", `Issue '${issue.id}' cannot be deferred.`);
      }
      finalOrders.push({ issueId: issue.id, responsibleOfficer: issue.responsibleOfficer, disposition: "defer", orderId: null, interventionCost: 0 });
      continue;
    }
    if (!issue.authoredOrders.some((order) => order.id === disposition.orderId)) {
      throw new V2CommandValidationError("v2_illegal_intervention", `Order '${disposition.orderId}' is not an authored intervention for '${issue.id}'.`);
    }
    if (disposition.orderId === issue.recommendedOrderId) {
      throw new V2CommandValidationError("v2_illegal_intervention", `Intervention for '${issue.id}' must select an authored order other than the staff recommendation.`);
    }
    interventions += 1;
    if (interventions > 2) {
      throw new V2CommandValidationError("v2_intervention_limit", "A cycle permits at most two personal interventions.");
    }
    finalOrders.push({ issueId: issue.id, responsibleOfficer: issue.responsibleOfficer, disposition: "intervene", orderId: disposition.orderId, interventionCost: 1 });
  }

  const operational = state.campaign.latticeInvestment.state === "operational";
  const taskWindow = operational && (state.cycle === 4 || state.cycle === 5);
  const requestsLiaison = finalOrders.some(({ orderId }) => orderId === "request-partner-liaison");
  if ((taskWindow || requestsLiaison) && (tail?.kind !== "ravellan-decision" || tail.cycle !== state.cycle)) {
    throw new V2CommandValidationError("v2_illegal_collection", "Collection orders require the current normal Ravellan decision.");
  }
  let latticeTarget: V2LatticeTarget | undefined;
  if (taskWindow) {
    if (state.cycle === 5 && state.latticeTasks?.length !== 1) {
      throw new V2CommandValidationError("v2_illegal_collection", "The C5 task requires the recorded C4 target.");
    }
    if (!inputs.collectionModel) {
      throw new V2CommandValidationError("v2_illegal_collection", "Operational Lattice requires trusted collection content.");
    }
    const available = getV2LatticeTargets(state, inputs.collectionModel);
    latticeTarget = commandSet.latticeTargetOverride ?? available[0];
    if (latticeTarget === undefined || !available.includes(latticeTarget)) {
      throw new V2CommandValidationError("v2_illegal_collection", "Select one unused Lattice target.");
    }
  } else if (commandSet.latticeTargetOverride !== undefined) {
    throw new V2CommandValidationError("v2_illegal_collection", "Lattice has no task this cycle.");
  }
  if (requestsLiaison && (inputs.collectionModel === undefined
    || state.cycle !== inputs.collectionModel.liaisonPolicy.cycle
    || state.campaign.latticeInvestment.state !== inputs.collectionModel.liaisonPolicy.maturity)) {
    throw new V2CommandValidationError("v2_illegal_collection", "Partner liaison is available only in C4 when Lattice is unreachable.");
  }

  const provider = inputs.publicCaseBasisProvider;
  const consequences = resolveV2Consequences({
    cycle: state.cycle,
    pre: state.campaign,
    finalOrders,
    priorLedger: inputs.history.actionLedger,
    derivePublicCaseBasis: provider === undefined ? undefined
      : () => provider(verifiedContext(), state.cycle),
  });
  let ravellan = state.ravellan;
  if (consequences.observations.length > 0) {
    try {
      ravellan = { ...state.ravellan, observations: canonicalizeV2RavellanObservations([...state.ravellan.observations, ...consequences.observations], state.cycle) };
    } catch (error) {
      if (error instanceof TypeError) throw new V2ConsequenceError("v2_contradictory_observation", error.message);
      throw error;
    }
  }
  // Skipping the required protection window also misses it when no funding
  // order was submitted. Direct consequence queries may use partial orders.
  const campaign = consequences.campaign;
  const investment = campaign.latticeInvestment;
  const cycle = state.cycle;
  const missed = (cycle === 1 || cycle === 2 || cycle === 3)
    && investment.state === "on-track" && investment.protectedThroughCycle < cycle;
  const firstTask = state.latticeTasks?.[0];
  const latticeTasks: V2Session["state"]["latticeTasks"] = latticeTarget === undefined ? state.latticeTasks
    : firstTask === undefined ? [{ cycle: 4, target: latticeTarget }] : [firstTask, { cycle: 5, target: latticeTarget }];
  return {
    commandSet,
    consequenceFacts: consequences.facts,
    finalOrders,
    interventionCost: interventions,
    postState: { ...state, ...(latticeTasks === undefined ? {} : { latticeTasks }), cycle: state.cycle + 1, campaign: missed ? { ...campaign, latticeInvestment: { state: "unreachable", missedAtCycle: cycle } } : campaign, ravellan },
    postRevision: revision + 1,
  };
}

/**
 * The narrow policy is deliberately isolated from the broader session. This
 * system transition is the only place Ravellan state changes in #99.
 */
export function resolveV2RavellanDecision(
  state: V2Session["state"],
  revision: number,
): V2ResolvedRavellanDecision {
  if (state.standingIntent === null) {
    throw new V2CommandValidationError("v2_missing_standing_intent", "Ravellan cannot act before the opening standing intent is declared.");
  }
  const observations = canonicalizeV2RavellanObservations(state.ravellan.observations, state.cycle);
  const decision = chooseV2RavellanAction({
    cycle: state.cycle,
    posture: state.ravellan.posture,
    preparation: state.ravellan.preparation,
    activeObservations: activeV2RavellanObservations(observations, state.cycle),
  });
  return {
    decision,
    postState: {
      ...state,
      ravellan: {
        posture: decision.nextPosture,
        preparation: decision.nextPreparation,
        observations,
      },
    },
    postRevision: revision + 1,
  };
}

/* canonicalV2Json re-exported from @brass-ledger/shared; v2Sha256 implemented locally with node:crypto */

export type V2DigestEnvelope = {
  tag: "v2";
  ruleset: "v2";
  rulesetVersion: string;
  scenarioId: string;
  contentVersion: string;
  contentDigest: string;
  initialState: unknown;
  action: unknown;
  preState: unknown;
  postState: unknown;
};

export function v2DigestEnvelopeDigest(envelope: V2DigestEnvelope): string {
  return v2Sha256(envelope);
}

export function v2InitialStateDigest(identity: V2Identity, initialState: unknown): string {
  return v2DigestEnvelopeDigest({
    tag: "v2",
    ruleset: identity.ruleset,
    rulesetVersion: identity.rulesetVersion,
    scenarioId: identity.scenarioId,
    contentVersion: identity.contentVersion,
    contentDigest: identity.contentDigest,
    initialState,
    action: null,
    preState: initialState,
    postState: initialState,
  });
}

export function v2FinalSessionDigest(session: Pick<V2Session, "identity" | "initialState" | "state" | "actionLedger">): string {
  return v2DigestEnvelopeDigest({
    tag: "v2",
    ruleset: session.identity.ruleset,
    rulesetVersion: session.identity.rulesetVersion,
    scenarioId: session.identity.scenarioId,
    contentVersion: session.identity.contentVersion,
    contentDigest: session.identity.contentDigest,
    initialState: session.initialState,
    action: session.actionLedger,
    preState: session.initialState,
    postState: session.state,
  });
}

export function v2StateHash(state: V2Session["state"]): string {
  return v2Sha256(state);
}

/** Build replay evidence only after the full atomic command set has resolved. */
export function createV2CommandSetLedgerEntry(
  state: V2Session["state"],
  revision: number,
  agendaSource: readonly V2AgendaIssue[],
  rawCommandSet: unknown,
  inputs: V2ConsequenceInputs,
): V2CommandSetLedgerEntry {
  return createCommandSetEntry(state, revision, agendaSource, rawCommandSet, inputs);
}

/** History-dependent live commands derive their agenda from the same session
 * that will receive the new entry. Imports must pass trusted replay first. */
export function createV2VerifiedCommandSetLedgerEntry(
  rawSession: unknown,
  trustedLiveIdentity: V2Identity,
  agendaProvider: V2TrustedAgendaProvider,
  rawCommandSet: unknown,
  models: Pick<V2ConsequenceInputs, "publicCaseBasisProvider" | "collectionModel">,
): V2CommandSetLedgerEntry {
  const session = validateV2ReplaySkeleton(rawSession, trustedLiveIdentity, agendaProvider, models.publicCaseBasisProvider, models.collectionModel, "seeded-opening");
  return createCommandSetEntry(session.state, session.revision, agendaProvider, rawCommandSet, { ...models, history: session });
}

function createCommandSetEntry(
  state: V2Session["state"],
  revision: number,
  agendaSource: V2AgendaSource,
  rawCommandSet: unknown,
  inputs: V2ConsequenceInputs,
): V2CommandSetLedgerEntry {
  const resolved = resolveCommandSetWith(state, revision, agendaSource, rawCommandSet, inputs, createLiveProjectionContext);
  return {
    kind: "command-set",
    commandSet: resolved.commandSet,
    finalOrders: resolved.finalOrders,
    interventionCost: resolved.interventionCost,
    preState: state,
    postState: resolved.postState,
    preRevision: revision,
    postRevision: resolved.postRevision,
    preStateHash: v2StateHash(state),
    postStateHash: v2StateHash(resolved.postState),
  };
}

export function createV2RavellanDecisionLedgerEntry(
  state: V2Session["state"],
  revision: number,
): V2RavellanDecisionLedgerEntry {
  const resolved = resolveV2RavellanDecision(state, revision);
  return {
    kind: "ravellan-decision",
    cycle: state.cycle,
    decision: resolved.decision,
    preState: state,
    postState: resolved.postState,
    preRevision: revision,
    postRevision: resolved.postRevision,
    preStateHash: v2StateHash(state),
    postStateHash: v2StateHash(resolved.postState),
  };
}

export function createV2IntentDeclarationLedgerEntry(
  state: V2Session["state"],
  revision: number,
  rawDeclaration: unknown,
): V2IntentDeclarationLedgerEntry {
  let intentDeclaration: V2IntentDeclaration;
  try {
    intentDeclaration = v2IntentDeclarationSchema.parse(rawDeclaration);
  } catch {
    throw new V2CommandValidationError("v2_invalid_intent_declaration", "The opening intent declaration does not match the authoritative contract.");
  }
  const resolved = declareV2StandingIntent(state, revision, intentDeclaration);
  return {
    kind: "intent-declaration",
    intentDeclaration,
    preState: state,
    postState: resolved.postState,
    preRevision: revision,
    postRevision: resolved.postRevision,
    preStateHash: v2StateHash(state),
    postStateHash: v2StateHash(resolved.postState),
  };
}

function terminalEntry(
  state: V2Session["state"], revision: number, history: V2ConsequenceInputs["history"],
  raw: unknown, intelProvider: V2TerminalIntelProvider, makeContext: typeof createLiveProjectionContext,
): V2TerminalLedgerEntry {
  const tail = history.actionLedger.at(-1);
  if (state.cycle !== 6 || state.terminal !== undefined || tail?.kind !== "ravellan-decision" || tail.cycle !== 6) {
    throw new V2CommandValidationError("v2_wrong_cycle", "A final response requires an unresolved confrontation.");
  }
  const command = v2TerminalCommandSchema.safeParse(raw);
  if (!command.success) throw new V2CommandValidationError("v2_illegal_terminal", "Submit one final response.");
  if (command.data.expectedRevision !== revision) throw new V2CommandValidationError("v2_stale_revision", "The response was created for a stale revision.");
  const crisis = v2CrisisFamily(tail.decision.action);
  const intel = intelProvider(makeContext(history, 6));
  if (!getV2TerminalRoutes(state.campaign, crisis, intel).includes(command.data.route)) {
    throw new V2CommandValidationError("v2_illegal_terminal", "That final response is unavailable.");
  }
  const postState = { ...state, ...resolveV2TerminalRoute(state.campaign, crisis, intel, command.data.route) };
  return { kind: "terminal-response", terminalCommand: command.data, preState: state, postState,
    preRevision: revision, postRevision: revision + 1, preStateHash: v2StateHash(state), postStateHash: v2StateHash(postState) };
}

export function createV2VerifiedTerminalEntry(
  rawSession: unknown, identity: V2Identity, agenda: V2TrustedAgendaProvider,
  rawCommand: unknown, models: Pick<V2ConsequenceInputs, "publicCaseBasisProvider" | "collectionModel">,
  intel: V2TerminalIntelProvider,
): V2TerminalLedgerEntry {
  const session = validateV2ReplaySkeleton(rawSession, identity, agenda, models.publicCaseBasisProvider, models.collectionModel, "seeded-opening", intel);
  return terminalEntry(session.state, session.revision, session, rawCommand, intel, createLiveProjectionContext);
}

/**
 * Verifies an imported V2 root against itself only. This is suitable for the
 * server import path: a non-empty ledger additionally requires a trusted agenda
 * provider so replay never treats saved client data as authored game content.
 */
export function validateV2ReplayIntegrity(rawSession: unknown, trustedAgendaProvider?: V2TrustedAgendaProvider, publicCaseBasisProvider?: V2PublicCaseBasisProvider, collectionModel?: V2CollectionModel, terminalIntel?: V2TerminalIntelProvider): V2Session {
  // Keep #95's registry-less import boundary stable for commands: the server
  // cannot trust a saved agenda without live authored content. An opening
  // intent declaration has no agenda and can be structurally replayed alone.
  if (trustedAgendaProvider === undefined
    && typeof rawSession === "object" && rawSession !== null
    && Array.isArray((rawSession as { actionLedger?: unknown }).actionLedger)
    && (rawSession as { actionLedger: Array<{ kind?: unknown }> }).actionLedger.some((entry) => entry?.kind === "command-set" || entry?.kind === "terminal-response")) {
    throw new V2ReplayValidationError("v2_nonempty_ledger_unsupported", "V2 actions cannot be replayed without a trusted authored agenda provider.");
  }
  const session = v2SessionSchema.parse(rawSession);
  const identity = session.identity;
  if (session.initialState.standingIntent !== null || session.initialState.latticeTasks !== undefined || session.initialState.terminal !== undefined) {
    throw new V2ReplayValidationError("v2_ledger_transition_invalid", "A V2 session must begin before its opening declaration and collection tasks.");
  }
  if (canonicalV2Json(session.initialState.campaign) !== canonicalV2Json(v2OpeningCampaignRecords)) {
    throw new V2ReplayValidationError("v2_ledger_transition_invalid", "A V2 session must begin at the exact opening campaign records.");
  }
  const initialDigest = v2InitialStateDigest(identity, session.initialState);
  if (session.initialStateDigest !== initialDigest) {
    throw new V2ReplayValidationError("v2_initial_state_digest_mismatch", "V2 initial-state digest does not match its canonical identity envelope.");
  }
  if (session.actionLedger.length === 0) {
    if (canonicalV2Json(session.state) !== canonicalV2Json(session.initialState)) {
      throw new V2ReplayValidationError("v2_state_changed_without_ledger", "A zero-action V2 ledger cannot change state.");
    }
    if (session.revision !== 0) {
      throw new V2ReplayValidationError("v2_ledger_revision_mismatch", "A zero-action V2 ledger must have revision zero.");
    }
  } else {
    let replayState = session.initialState;
    let replayRevision = 0;
    let openingIntentRecorded = false;
    let phase: "ravellan" | "command" | "terminal" | "complete" = "ravellan";
    const replayedLedger: V2Session["actionLedger"] = [];
    for (const entry of session.actionLedger) {
      if (canonicalV2Json(entry.preState) !== canonicalV2Json(replayState)) {
        throw new V2ReplayValidationError("v2_ledger_pre_state_mismatch", "A V2 ledger entry does not begin at the reconstructed state.");
      }
      const expectedRevision = entry.kind === "intent-declaration"
        ? entry.intentDeclaration.expectedRevision
        : entry.preRevision;
      if (entry.preRevision !== replayRevision || expectedRevision !== replayRevision) {
        throw new V2ReplayValidationError("v2_ledger_revision_mismatch", "A V2 ledger entry has an invalid revision chain.");
      }
      if (entry.preStateHash !== v2StateHash(entry.preState) || entry.postStateHash !== v2StateHash(entry.postState)) {
        throw new V2ReplayValidationError("v2_ledger_hash_mismatch", "A V2 ledger entry has invalid canonical state evidence.");
      }
      let resolved: V2ResolvedCommandSet | V2ResolvedIntentDeclaration | V2ResolvedRavellanDecision | V2TerminalLedgerEntry;
      try {
        if (entry.kind === "intent-declaration") {
          if (openingIntentRecorded || replayRevision !== 0 || replayState.cycle !== 1) {
            throw new V2CommandValidationError("v2_invalid_intent_declaration", "The opening declaration is out of canonical ledger order.");
          }
          resolved = declareV2StandingIntent(replayState, replayRevision, entry.intentDeclaration);
          openingIntentRecorded = true;
        } else if (entry.kind === "ravellan-decision") {
          if (!openingIntentRecorded || phase !== "ravellan" || entry.cycle !== replayState.cycle) {
            throw new V2CommandValidationError("v2_wrong_cycle", "The Ravellan decision is out of canonical ledger order.");
          }
          const terminal = entry.cycle === 6;
          const actionIsTerminal = entry.decision.action === "attempt_seizure" || entry.decision.action === "threshold_challenge" || entry.decision.action === "abort_and_pressure";
          if (terminal !== actionIsTerminal) {
            throw new V2CommandValidationError("v2_wrong_cycle", "Ravellan terminal behaviour is only legal in cycle 6.");
          }
          resolved = resolveV2RavellanDecision(replayState, replayRevision);
          phase = terminal ? "terminal" : "command";
        } else if (entry.kind === "terminal-response") {
          if (phase !== "terminal" || terminalIntel === undefined) {
            throw new V2CommandValidationError("v2_illegal_terminal", "Replay requires the live terminal rules and canonical phase.");
          }
          resolved = terminalEntry(replayState, replayRevision, {
            initialState: session.initialState, initialStateDigest: session.initialStateDigest, actionLedger: replayedLedger,
          }, entry.terminalCommand, terminalIntel, createVerifiedProjectionContext);
          phase = "complete";
        } else {
          if (!openingIntentRecorded || phase !== "command" || replayState.cycle === 6) {
            throw new V2CommandValidationError("v2_wrong_cycle", "The command set is out of canonical ledger order.");
          }
          if (trustedAgendaProvider === undefined) throw new V2CommandValidationError("v2_missing_standing_intent", "A V2 command requires its trusted authored agenda.");
          const command = resolveCommandSetWith(replayState, replayRevision, trustedAgendaProvider, entry.commandSet, {
            history: { initialState: session.initialState, initialStateDigest: session.initialStateDigest, actionLedger: replayedLedger },
            ...(publicCaseBasisProvider === undefined ? {} : { publicCaseBasisProvider }),
            ...(collectionModel === undefined ? {} : { collectionModel }),
          }, createVerifiedProjectionContext);
          if (canonicalV2Json(entry.commandSet) !== canonicalV2Json(command.commandSet)) {
            throw new V2CommandValidationError("v2_disposition_order", "A V2 ledger command is not stored in canonical agenda order.");
          }
          resolved = command;
          phase = "ravellan";
        }
      } catch (error) {
        if (error instanceof V2CommandValidationError || error instanceof V2ConsequenceError) {
          throw new V2ReplayValidationError("v2_ledger_transition_invalid", `A V2 ledger command is no longer legal: ${error.code}.`);
        }
        throw error;
      }
      const evidenceMatches = entry.kind === "command-set"
        ? (resolved as V2ResolvedCommandSet).interventionCost === entry.interventionCost
          && canonicalV2Json((resolved as V2ResolvedCommandSet).finalOrders) === canonicalV2Json(entry.finalOrders)
        : entry.kind === "ravellan-decision"
          ? canonicalV2Json((resolved as V2ResolvedRavellanDecision).decision) === canonicalV2Json(entry.decision)
          : true;
      if (!evidenceMatches
        || canonicalV2Json(entry.postState) !== canonicalV2Json(resolved.postState)) {
        throw new V2ReplayValidationError("v2_ledger_post_state_mismatch", "A V2 ledger entry does not match authoritative re-execution.");
      }
      if (entry.postRevision !== resolved.postRevision) {
        throw new V2ReplayValidationError("v2_ledger_revision_mismatch", "A V2 ledger entry has an invalid post-revision.");
      }
      replayState = resolved.postState;
      replayRevision = resolved.postRevision;
      replayedLedger.push(entry);
    }
    if (canonicalV2Json(session.state) !== canonicalV2Json(replayState)) {
      throw new V2ReplayValidationError("v2_ledger_post_state_mismatch", "The V2 session state does not match ledger re-execution.");
    }
    if (session.revision !== replayRevision) {
      throw new V2ReplayValidationError("v2_ledger_revision_mismatch", "The V2 session revision does not match ledger re-execution.");
    }
  }
  const finalDigest = v2FinalSessionDigest(session);
  if (session.finalStateDigest !== finalDigest) {
    throw new V2ReplayValidationError("v2_final_state_digest_mismatch", "V2 final-session digest does not match its canonical ledger envelope.");
  }
  return session;
}

/**
 * Registry-aware replay entry point. Callers must pass an identity resolved
 * from trusted live content, never a field supplied by the imported save.
 */
export function validateV2ReplaySkeleton(
  rawSession: unknown,
  trustedLiveIdentity: V2Identity,
  trustedAgendaProvider?: V2TrustedAgendaProvider,
  publicCaseBasisProvider?: V2PublicCaseBasisProvider,
  collectionModel?: V2CollectionModel,
  opening?: "seeded-opening",
  terminalIntel?: V2TerminalIntelProvider,
): V2Session {
  // Resolve the identity boundary before interpreting any ledger transition.
  // An import from a different live registry must fail as that mismatch, not
  // because its historical agenda cannot be replayed by this registry.
  const parsed = v2SessionSchema.parse(rawSession);
  const identity = parsed.identity;
  if (identity.rulesetVersion !== trustedLiveIdentity.rulesetVersion
    || identity.scenarioId !== trustedLiveIdentity.scenarioId
    || identity.contentVersion !== trustedLiveIdentity.contentVersion
    || identity.contentDigest !== trustedLiveIdentity.contentDigest) {
    throw new V2ReplayValidationError("v2_content_identity_mismatch", "V2 content identity does not match the live registry.");
  }
  if (opening === "seeded-opening") {
    const { cycle, seed, ravellan } = parsed.initialState;
    const expected = initializeV2RavellanState({ rulesetId: identity.ruleset, scenarioId: identity.scenarioId, campaignSeed: seed });
    if (cycle !== 1 || ravellan.observations.length !== 0
      || ravellan.posture !== expected.posture || ravellan.preparation !== expected.preparation) {
      throw new V2ReplayValidationError("v2_ledger_transition_invalid", "The opening Ravellan state does not match the campaign seed.");
    }
  }
  return validateV2ReplayIntegrity(parsed, trustedAgendaProvider, publicCaseBasisProvider, collectionModel, terminalIntel);
}

/**
 * Validate a raw V2 session and, on success, create a verified projection context.
 *
 * This is the ONLY public path to obtain a verified context. It combines:
 * 1. Content-identity resolution against a trusted live identity
 * 2. Full replay validation (hashes, revisions, ledger transitions)
 * 3. Verified context creation with the correct historical cut
 *
 * External callers cannot promote an arbitrary V2Session to a verified context
 * through any other public API.
 *
 * @param rawSession - The raw imported session data.
 * @param trustedLiveIdentity - The trusted content identity (never from the save).
 * @param cutCycle - The cycle to cut historical evidence at.
 * @param trustedAgendaProvider - Required if the ledger contains command sets.
 * @returns The validated session and verified projection context.
 * @throws V2ReplayValidationError if validation fails.
 */
export function validateV2ReplayAndCreateContext(
  rawSession: unknown,
  trustedLiveIdentity: V2Identity,
  cutCycle: number,
  trustedAgendaProvider?: V2TrustedAgendaProvider,
  publicCaseBasisProvider?: V2PublicCaseBasisProvider,
  collectionModel?: V2CollectionModel,
  opening?: "seeded-opening",
  terminalIntel?: V2TerminalIntelProvider,
): { session: V2Session; context: V2VerifiedProjectionContext } {
  const session = validateV2ReplaySkeleton(rawSession, trustedLiveIdentity, trustedAgendaProvider, publicCaseBasisProvider, collectionModel, opening, terminalIntel);
  const context = createVerifiedProjectionContext(session, cutCycle);
  return { session, context };
}
