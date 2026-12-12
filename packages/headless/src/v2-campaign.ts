import { isResolvedKestrelContent, kestrelBriefCopy, type resolveKestrelContent } from "@brass-ledger/content";
import {
  type V2CampaignWindow, type V2EvidenceSummary, type V2Session, type V2StaffReason, type V2StandingIntent,
  type V2TerminalResult, v2CampaignWindowSchema, v2CommandSetSchema, v2OpeningCampaignRecords,
  v2StandingIntentSchema, v2TerminalCommandSchema,
} from "@brass-ledger/shared";
import {
  createKestrelAgendaProvider, createV2IntentDeclarationLedgerEntry, createV2PublicCaseBasisProvider,
  createV2RavellanDecisionLedgerEntry, resolveV2Consequences, createV2VerifiedCommandSetLedgerEntry, createV2VerifiedTerminalEntry,
  deriveKestrelStaffAdvice, deriveV2BaseHqBeliefAtCycle, getV2AgendaPublicState, getV2LatticeTargets,
  getV2TerminalOffers, getV2DueCollectionDefinition, initializeV2RavellanState, validateV2ReplayAndCreateContext, v2CrisisFamily,
  v2FinalSessionDigest, v2InitialStateDigest, type V2VerifiedProjectionContext, type V2TerminalIntel,
} from "@brass-ledger/sim";

type Content = ReturnType<typeof resolveKestrelContent>;
type Provider = (window: V2CampaignWindow) => unknown | Promise<unknown>;
type Beat = { cycle: number; changes: string[]; orders: string[] };
const commandReply = v2CommandSetSchema.omit({ cycle: true, expectedRevision: true });
const finalReply = v2TerminalCommandSchema.omit({ expectedRevision: true });
const exceptional = new Set(["public-accusation", "request-partner-liaison", "use-attribution"]);
const situations = [
  "Commercial traffic is under pressure. Set Beacon’s watch and decide what to promise the partner.",
  "Ships still report interference. Decide how to respond on the water and in public.",
  "Routine reports point in different directions. Decide how much reserve and intelligence coverage to commit.",
  "The visible pressure pattern has changed. Use the window to recover, prepare, or demonstrate strength.",
  "Beacon, the reserve, and the partner need a decision together. Review current warning and authority.",
] as const;
const crisisText = {
  "seizure-underway": "An attempt to seize Beacon is underway.",
  "threshold-confrontation": "Ravellan is openly challenging coalition control at Beacon.",
  "pressure-receding": "The immediate pressure at Beacon is receding.",
};
const truthText = {
  probe_shipping: "Ravellan pressured commercial shipping.",
  seed_deception: "Ravellan tried to mislead coalition intelligence.",
  prepare_beacon_seizure: "Ravellan advanced preparations for a seizure.",
  pause_consolidate: "Ravellan paused to consolidate.",
  attempt_seizure: "Ravellan attempted to seize Beacon.",
  threshold_challenge: "Ravellan challenged the coalition at the threshold.",
  abort_and_pressure: "Ravellan stood down from the confrontation and returned to pressure.",
};

export function kestrelLabel(id: string): string {
  const words = id.replace(/-c[1-3]$/, "").replace(/-/g, " ");
  return words[0]?.toUpperCase() + words.slice(1);
}
function copy(ref: string): string {
  const line = kestrelBriefCopy[ref];
  if (line === undefined) throw new Error(`Missing Kestrel brief text: ${ref}`);
  return line;
}
function reasonText(reason: V2StaffReason): string {
  switch (reason.kind) {
    case "boundary": return `Protects ${reason.value.replace(/-/g, " ")}.`;
    case "no-clean-option": return `Every staff option puts ${reason.value.replace(/-/g, " ")} at risk.`;
    case "priority": return `Supports ${reason.value.replace(/-/g, " ")}.`;
    case "style": return `Follows your preference for ${reason.value.replace(/-/g, " ")}.`;
    case "tolerated-cost": return `Accepts ${reason.value.replace(/-/g, " ")} under your direction.`;
    case "commitment": return "Keeps a standing commitment.";
    case "commitment-breach": return `Breaks the ${reason.value.replace(/-/g, " ")}.`;
    case "professional-tie": return "This is the responsible officer’s preference among otherwise equal orders.";
    case "staff-baseline": return "Staff recommends the routine course.";
    case "immediate-authority": return "The partner’s authority allows immediate action.";
    case "unilateral-tempo": return "Acting first buys time at a cost to the partnership.";
    case "authority-fallback": return "Staff stays with a quieter option because visible action lacks compatible authority.";
    case "warning-boundary-tension": return "There is a current warning, but your direction protects the reserve.";
  }
}
function readBelief(context: V2VerifiedProjectionContext, cycle: number, content: Content) {
  const { definitions, beliefDigest, collection } = content.recommendation;
  const belief = deriveV2BaseHqBeliefAtCycle(context, cycle, definitions, beliefDigest, collection);
  if (belief.kind !== "ready") throw new Error(`The turn ${cycle} briefing is not ready.`);
  return belief.snapshot;
}
function safeCampaignWindow(session: V2Session, context: V2VerifiedProjectionContext, content: Content): V2CampaignWindow {
  const publicState = getV2AgendaPublicState(context);
  const { cycle, revision, standingIntent, campaign: { attributionSourceState, ...fields } } = publicState;
  const snapshot = readBelief(context, cycle, content);
  const brief = snapshot.brief;
  const summaries = (items: V2EvidenceSummary[]) => items.map((item) => ({
    report: copy(item.summaryRef), source: copy(item.sourceContextRef),
    limitations: (content.recommendation.definitions.get(item.definitionId)?.limitationRefs ?? [item.limitationRef]).map(copy),
  }));
  const due = cycle === 5 || cycle === 6 ? getV2DueCollectionDefinition(context, cycle, content.recommendation.collection) : null;
  const definition = due === null ? undefined : content.recommendation.definitions.get(due);
  const newCollectionReport = definition ? {
    report: copy(definition.summaryRef), source: copy(definition.sourceContextRef), limitations: definition.limitationRefs.map(copy),
  } : null;
  const warningUpdate = snapshot.delta.warningChange;
  const updates: string[] = [];
  if (["gained", "refreshed", "lost-stale", "lost-superseded", "lost-mixed"].includes(warningUpdate)) updates.push(copy(`intel.warning.${warningUpdate}`));
  const judgementChange = snapshot.delta.assessmentChange;
  if (judgementChange !== "initial" && judgementChange !== "unchanged") updates.push(copy(`intel.change.${judgementChange}`));
  const update = updates.join(" ") || null;
  const warningBasis = brief.warning.basisEvidence;
  const separateWarning = warningBasis && ![...brief.basisEvidence, ...brief.contraryEvidence].some(({ definitionId, observedCycle }) =>
    definitionId === warningBasis.definitionId && observedCycle === warningBasis.observedCycle)
    ? summaries([warningBasis])[0] ?? null : null;
  const common = {
    cycle, revision, standingIntent,
    position: { ...fields, sourceUsed: attributionSourceState === "used" },
    brief: {
      heading: cycle === 6 ? "What Intelligence knew immediately before the confrontation became overt" : "Intelligence brief",
      judgement: copy(brief.judgementRef), basis: summaries(brief.basisEvidence), contrary: summaries(brief.contraryEvidence),
      gap: copy(brief.keyGapRef), watch: copy(brief.watchForRef),
      warning: { state: brief.warning.state, text: copy(brief.warning.state === "usable" ? "intel.warning.usable" : "intel.warning.none-late"), report: separateWarning },
      update, newCollectionReport,
    },
  };
  if (cycle === 6) {
    const last = session.actionLedger.find((entry) => entry.kind === "ravellan-decision" && entry.cycle === 6);
    if (last?.kind !== "ravellan-decision") throw new Error("The confrontation is not ready.");
    const crisis = v2CrisisFamily(last.decision.action);
    const offers = getV2TerminalOffers(session.state.campaign, crisis, snapshot);
    const routes = offers.map(({ route }) => route);
    const claim = routes.includes("hold-and-expose") && snapshot.publicCaseBasis.direction !== null
      ? copy(`intel.public-claim.${snapshot.publicCaseBasis.direction}`) : null;
    return v2CampaignWindowSchema.parse({
      ...common, kind: "confrontation", crisis, situation: crisisText[crisis], routes, claim,
      claimCost: claim ? "Public use exposes the protected source permanently." : null,
      routeTerms: Object.fromEntries(offers.map(({ route, term }) => [route, routeTerms[term]])),
    });
  }
  const staff = deriveKestrelStaffAdvice(context, content.recommendation);
  const targets = getV2LatticeTargets(session.state, content.recommendation.collection);
  const issues = staff.agenda.map((issue, index) => ({
    id: issue.id, officer: issue.responsibleOfficer, recommendedOrderId: issue.recommendedOrderId, mayDefer: issue.mayDefer,
    orders: issue.authoredOrders.map(({ id }) => ({
      id, label: kestrelLabel(id), personal: exceptional.has(id),
      terms: orderTerms(content, cycle, issue.id, id, common.position),
    })),
    reasons: staff.advice[index]!.reasons.map(reasonText),
    dissent: staff.advice[index]!.dissent ? "Intelligence recommends holding the reserve while the reports conflict." : null,
  }));
  return v2CampaignWindowSchema.parse({
    ...common, kind: "command", situation: situations[cycle - 1], attention: 2, issues,
    collection: targets[0] ? { defaultTarget: targets[0], targets } : null,
    claim: staff.attributionClaim ? copy(`intel.public-claim.${staff.attributionClaim}`) : null,
    claimCost: staff.attributionClaim ? "Public use exposes the source permanently and requires immediate partner authority or acting first." : null,
  });
}

function orderTerms(content: Content, cycle: number, issueId: string, orderId: string, state: V2CampaignWindow["position"]): string[] {
  const issue = content.recommendation.agenda[cycle as 1 | 2 | 3 | 4 | 5].find(({ id }) => id === issueId);
  const order = issue?.courses.find(({ id }) => id === orderId);
  const terms = (order?.costs ?? []).map((cost) => `Trade-off: ${cost.replace(/-/g, " ")}.`);
  switch (orderId) {
    case "formal-consultation-agreement": terms.push("Opens a rapid channel and commits HQ to consult before major escalation."); break;
    case "visible-patrol-surge": terms.push("Without an active channel and joint warning, allied consent worsens and an active promise is breached."); break;
    case "reroute-and-monitor": terms.push("Disrupts shipping and yields a narrower report next turn."); break;
    case "focus-staging-collection": terms.push("Costs Beacon coverage now and returns a focused report next turn."); break;
    case "reassure-partner": terms.push(state.partnerConsent === "cooperative" ? "Signals unity without changing consent." : "Improves consent and signals unity."); break;
    case "request-partner-liaison": terms.push("Creates an obligation in exchange for one narrower report next turn."); break;
    case "recover-reserve":
    case "emergency-consolidation": terms.push("Recovers readiness at a cost to Beacon coverage."); break;
    case "quiet-reinforce-beacon": terms.push(state.beaconPreparation === "prepared" ? "Uses the prepared plan without spending more reserve." : "Preparing the plan costs reserve."); break;
    case "visible-reinforce-beacon":
    case "use-attribution": terms.push("Requires immediate authority: a concession, acting first, or Honour with an active channel and accessible ally."); break;
    case "honour-consultation": terms.push("Immediate sensitive orders still need an active channel and an accessible ally."); break;
    case "act-then-inform": terms.push("Requires a sensitive order. Can break commitments and worsens consent."); break;
    case "political-concession": terms.push("Buys immediate authority at a severe political cost."); break;
  }
  return terms;
}

const routeTerms = {
  "late-reaction": "Hold through a late reaction. This spends reserve and carries a severe cost.",
  "exposed-threshold": "Hold Beacon, but the exposed position worsens ally consent.",
  "prepared-position": "Use the position already in place without a fresh reserve commitment.",
  "joint-reserve": "Use allied authority. Spend reserve and improve consent where there is room.",
  "expose-source": "Preserve Beacon while making the public claim. Exposes the source permanently.",
  "emergency-hold": "Can hold Beacon at severe cost, using the reserve.",
  "best-effort": "Last resort. The current reserve cannot hold Beacon.",
};

function configuration(content: Content) {
  if (!isResolvedKestrelContent(content)) throw new Error("The campaign requires a trusted resolved Kestrel content bundle.");
  const { definitions, beliefDigest, collection } = content.recommendation;
  const agenda = createKestrelAgendaProvider(content.recommendation);
  const basis = createV2PublicCaseBasisProvider(definitions, beliefDigest, collection);
  const terminalIntel = (context: V2VerifiedProjectionContext) => readBelief(context, 6, content);
  return { content, agenda, basis, collection, terminalIntel };
}

function append(session: V2Session, entry: V2Session["actionLedger"][number]): V2Session {
  const changed = { ...session, state: entry.postState, revision: entry.postRevision, actionLedger: [...session.actionLedger, entry] };
  return { ...changed, finalStateDigest: v2FinalSessionDigest(changed) };
}

function consequence(
  entry: Extract<V2Session["actionLedger"][number], { kind: "command-set" }>,
  prefix: V2Session["actionLedger"],
  derivePublicCaseBasis: () => V2TerminalIntel["publicCaseBasis"],
): Beat {
  const { campaign: before } = entry.preState;
  const { campaign: after } = entry.postState;
  const changes: string[] = [];
  const { facts } = resolveV2Consequences({
    cycle: entry.commandSet.cycle, pre: before, finalOrders: entry.finalOrders,
    priorLedger: prefix, derivePublicCaseBasis,
  });
  const authority = (ids: readonly string[]) => ids.map((id) => {
    const order = entry.finalOrders.find((candidate) => candidate.orderId === id);
    return `${order?.disposition === "delegate" ? "Staff" : "You"}: ${kestrelLabel(id)}`;
  }).join("; ");
  for (const [key, label] of [
    ["beaconExposure", "Beacon exposure"], ["beaconPreparation", "Beacon preparation"], ["reserveCondition", "Reserve"],
    ["partnerConsent", "Partner consent"], ["consultationPromise", "Consultation promise"], ["partnerAuthority", "Partner authority"],
    ["politicalConcession", "Political concession"], ["liaisonObligation", "Liaison obligation"],
  ] as const) {
    const sources = [...new Set(facts.filter(({ stateField }) => stateField === key).flatMap(({ sourceOrderIds }) => sourceOrderIds))];
    if (before[key] !== after[key]) changes.push(`${label}: ${before[key]} → ${after[key]}${sources.length ? ` (${authority(sources)})` : ""}.`);
    else if (facts.filter(({ stateField, contributionRef }) => stateField === key && contributionRef && contributionRef !== "+0").length > 1) {
      changes.push(`${label} stayed ${before[key]} after the orders took effect together (${authority(sources)}).`);
    }
  }
  if (after.attributionSourceUse.state !== before.attributionSourceUse.state) changes.push("The protected source was exposed and cannot be used again.");
  if (after.latticeInvestment.state !== before.latticeInvestment.state) changes.push(`Lattice is ${after.latticeInvestment.state === "unreachable" ? "no longer achievable" : "now operational"}.`);
  else if (after.latticeInvestment.state === "on-track" && before.latticeInvestment.state === "on-track"
    && after.latticeInvestment.protectedThroughCycle !== before.latticeInvestment.protectedThroughCycle) changes.push("Lattice remains on schedule.");
  const task = entry.postState.latticeTasks?.find(({ cycle }) => cycle === entry.commandSet.cycle);
  if (task) changes.push(`${kestrelLabel(task.target)} will report on turn ${task.cycle + 1}.`);
  return { cycle: entry.commandSet.cycle, changes, orders: entry.finalOrders.map((order) => order.orderId
    ? `${order.disposition === "delegate" ? "Staff" : "You"}: ${kestrelLabel(order.orderId)}` : `Deferred: ${kestrelLabel(order.issueId)}`) };
}

export type KestrelCampaignRun = {
  session: V2Session; windows: V2CampaignWindow[]; consequences: Beat[];
  debrief: { outcome: V2TerminalResult; whatHqBelieved: V2CampaignWindow["brief"][]; whatActuallyHappened: string[] };
};

/** Reconstruct a completed campaign and its original public briefings from trusted content. */
export function replayKestrelCampaign(raw: unknown, bundle: Content): KestrelCampaignRun {
  const { content, agenda, basis, collection, terminalIntel } = configuration(bundle);
  const validate = (cycle: number) => validateV2ReplayAndCreateContext(raw, content.identity, cycle, agenda, basis, collection, "seeded-opening", terminalIntel);
  const { session } = validate(6);
  const outcome = session.state.terminal;
  if (outcome === undefined) throw new Error("The campaign has no final response to replay.");
  const windows = Array.from({ length: 6 }, (_, i) => {
    const { session: verified, context } = validate(i + 1);
    // The public facts come from the verified cut even though the whole archive is available.
    const cut = verified.actionLedger.find((entry) => entry.kind === "ravellan-decision" && entry.cycle === i + 1);
    if (cut === undefined) throw new Error("The completed archive is missing a briefing cut.");
    return safeCampaignWindow({ ...verified, state: cut.postState }, context, content);
  });
  return {
    session, windows, consequences: session.actionLedger.filter((entry) => entry.kind === "command-set").map((entry) => consequence(
      entry, session.actionLedger.slice(0, entry.preRevision), () => basis(validate(entry.commandSet.cycle).context, entry.commandSet.cycle),
    )),
    debrief: {
      outcome, whatHqBelieved: windows.map(({ brief }) => brief),
      whatActuallyHappened: session.actionLedger.flatMap((entry) => entry.kind === "ravellan-decision" ? [truthText[entry.decision.action]] : []),
    },
  };
}

export class KestrelOrderError extends Error {
  constructor(readonly cycle: number, readonly stage: "command" | "confrontation", readonly checkpoint: V2Session,
    readonly reason: string, cause: unknown) {
    super(`Turn ${cycle} could not accept the order: ${reason}`, { cause });
    this.name = "KestrelOrderError";
    Object.defineProperty(this, "checkpoint", { enumerable: false });
  }
}

/** Execute the authored six-turn campaign with a player-safe command provider. */
export async function runKestrelCampaign(input: { content: Content; seed: string; intent: V2StandingIntent; provider: Provider; onConsequence?: (beat: Beat) => void }): Promise<KestrelCampaignRun> {
  if (!input.seed.trim()) throw new Error("Enter a nonempty campaign seed.");
  const { content, agenda, basis, collection, terminalIntel } = configuration(input.content);
  const { identity } = content;
  const intent = v2StandingIntentSchema.parse(input.intent);
  const ravellan = initializeV2RavellanState({ campaignSeed: input.seed, rulesetId: identity.ruleset, scenarioId: identity.scenarioId });
  const initialState: V2Session["state"] = {
    seed: input.seed, cycle: 1, campaign: v2OpeningCampaignRecords, standingIntent: null, ravellan: { ...ravellan, observations: [] },
  };
  const initialStateDigest = v2InitialStateDigest(identity, initialState);
  const root = { id: `kestrel-${initialStateDigest.slice(0, 20)}`, campaignId: identity.scenarioId, identity,
    state: initialState, initialState, initialStateDigest, revision: 0, actionLedger: [], updatedAt: "1970-01-01T00:00:00.000Z" };
  let session: V2Session = { ...root, finalStateDigest: v2FinalSessionDigest(root) };
  session = append(session, createV2IntentDeclarationLedgerEntry(session.state, 0, { cycle: 1, expectedRevision: 0, intent }));
  const windows: V2CampaignWindow[] = [];
  for (let cycle = 1; cycle <= 6; cycle += 1) {
    session = append(session, createV2RavellanDecisionLedgerEntry(session.state, session.revision));
    const verified = validateV2ReplayAndCreateContext(session, identity, cycle, agenda, basis, collection, "seeded-opening", terminalIntel);
    const window = safeCampaignWindow(verified.session, verified.context, content);
    windows.push(window);
    let acceptedCommand: Extract<V2Session["actionLedger"][number], { kind: "command-set" }> | undefined;
    try {
      const reply = await input.provider(structuredClone(window));
      if (window.kind === "command") {
        const command = { ...commandReply.parse(reply), cycle, expectedRevision: session.revision };
        const entry = createV2VerifiedCommandSetLedgerEntry(session, identity, agenda, command, { publicCaseBasisProvider: basis, collectionModel: collection });
        session = append(session, entry);
        acceptedCommand = entry;
      } else {
        const command = { ...finalReply.parse(reply), expectedRevision: session.revision };
        session = append(session, createV2VerifiedTerminalEntry(session, identity, agenda, command, { publicCaseBasisProvider: basis, collectionModel: collection }, terminalIntel));
      }
    } catch (error) {
      throw new KestrelOrderError(cycle, window.kind, structuredClone(session), error instanceof Error ? error.message : String(error), error);
    }
    if (acceptedCommand && input.onConsequence) {
      input.onConsequence(consequence(acceptedCommand, session.actionLedger.slice(0, acceptedCommand.preRevision), () => basis(verified.context, cycle)));
    }
  }
  const replayed = replayKestrelCampaign(session, content);
  if (JSON.stringify(replayed.windows) !== JSON.stringify(windows)) throw new Error("The replayed briefings do not match the live campaign.");
  return replayed;
}

/** Small, deterministic batches for the design lab. Each run owns a fresh ledger. */
export async function runKestrelBatch(
  content: Content,
  scenarios: readonly { seed: string; intent: V2StandingIntent; provider: Provider }[],
): Promise<KestrelCampaignRun[]> {
  if (scenarios.length === 0 || scenarios.length > 512) throw new RangeError("A Kestrel batch requires between 1 and 512 campaigns.");
  const results: KestrelCampaignRun[] = [];
  for (const scenario of scenarios) results.push(await runKestrelCampaign({ ...scenario, content }));
  return results;
}
