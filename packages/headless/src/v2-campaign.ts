import { isResolvedKestrelContent, type resolveKestrelContent } from "@brass-ledger/content";
import {
  kestrelOrdersSchema, kestrelPlaySchema, v2CommandSetSchema, v2OpeningCampaignRecords, v2SessionSchema,
  v2StandingIntentSchema, v2TerminalCommandSchema, type KestrelBeat, type KestrelDebrief, type KestrelDraftReview,
  type KestrelOrders, type KestrelPlay, type V2CampaignWindow, type V2Session, type V2StandingIntent,
} from "@brass-ledger/shared";
import {
  createKestrelAgendaProvider, createV2IntentDeclarationLedgerEntry, createV2PublicCaseBasisProvider,
  createV2RavellanDecisionLedgerEntry, createV2VerifiedCommandSetLedgerEntry, createV2VerifiedTerminalEntry,
  deriveV2BaseHqBeliefAtCycle, initializeV2RavellanState, validateV2ReplayAndCreateContext,
  v2FinalSessionDigest, v2InitialStateDigest, V2CommandValidationError, V2ConsequenceError, V2ReplayValidationError,
  type V2VerifiedProjectionContext,
} from "@brass-ledger/sim";
import { consequence, debriefFor, draftNotices } from "./kestrel-reveal";
import { safeCampaignWindow } from "./kestrel-window";

export { kestrelLabel } from "@brass-ledger/shared";
type Content = ReturnType<typeof resolveKestrelContent>;
type Opening = { content: Content; seed: string; intent: V2StandingIntent };
type Provider = (window: V2CampaignWindow, review: (draft: unknown) => KestrelDraftReview) => unknown | Promise<unknown>;
const commandReply = v2CommandSetSchema.omit({ cycle: true, expectedRevision: true });
const finalReply = v2TerminalCommandSchema.omit({ expectedRevision: true });

function configuration(content: Content) {
  if (!isResolvedKestrelContent(content)) throw new Error("The campaign requires a trusted resolved Kestrel content bundle.");
  const { definitions, beliefDigest, collection } = content.recommendation;
  const agenda = createKestrelAgendaProvider(content.recommendation);
  const basis = createV2PublicCaseBasisProvider(definitions, beliefDigest, collection);
  const terminalIntel = (context: V2VerifiedProjectionContext) => {
    const result = deriveV2BaseHqBeliefAtCycle(context, 6, definitions, beliefDigest, collection);
    if (result.kind !== "ready") throw new Error("The final briefing is not ready.");
    return result.snapshot;
  };
  const validate = (raw: unknown, cycle: number) => validateV2ReplayAndCreateContext(
    raw, content.identity, cycle, agenda, basis, collection, "seeded-opening", terminalIntel,
  );
  return { agenda, basis, collection, terminalIntel, validate };
}

function append(session: V2Session, entry: V2Session["actionLedger"][number]): V2Session {
  const changed = { ...session, state: entry.postState, revision: entry.postRevision, actionLedger: [...session.actionLedger, entry] };
  return { ...changed, finalStateDigest: v2FinalSessionDigest(changed) };
}

function openWindow(session: V2Session) {
  return append(session, createV2RavellanDecisionLedgerEntry(session.state, session.revision));
}

/** The archive stays with the caller that owns the session. Providers receive only a public window. */
export function startKestrelCampaign(input: Opening): V2Session {
  if (!input.seed.trim()) throw new Error("Enter a nonempty campaign seed.");
  configuration(input.content);
  const { identity } = input.content;
  const intent = v2StandingIntentSchema.parse(input.intent);
  const ravellan = initializeV2RavellanState({ campaignSeed: input.seed, rulesetId: identity.ruleset, scenarioId: identity.scenarioId });
  const initialState: V2Session["state"] = {
    seed: input.seed, cycle: 1, campaign: v2OpeningCampaignRecords, standingIntent: null, ravellan: { ...ravellan, observations: [] },
  };
  const initialStateDigest = v2InitialStateDigest(identity, initialState);
  const root = { id: `kestrel-${initialStateDigest.slice(0, 20)}`, campaignId: identity.scenarioId, identity,
    state: initialState, initialState, initialStateDigest, revision: 0, actionLedger: [], updatedAt: "1970-01-01T00:00:00.000Z" };
  const initial = { ...root, finalStateDigest: v2FinalSessionDigest(root) };
  return openWindow(append(initial, createV2IntentDeclarationLedgerEntry(initialState, 0, { cycle: 1, expectedRevision: 0, intent })));
}

export type KestrelCampaignRun = {
  session: V2Session; windows: V2CampaignWindow[]; consequences: KestrelBeat[]; debrief: KestrelDebrief;
};

// Archive metadata is outside the game hash. Accept only the deterministic
// opening produced here, never another seed format or a client-selected id.
function archive(raw: unknown): V2Session {
  const session = v2SessionSchema.parse(raw);
  if (!session.initialState.seed.trim() || session.campaignId !== session.identity.scenarioId
    || session.id !== `kestrel-${session.initialStateDigest.slice(0, 20)}`
    || session.updatedAt !== "1970-01-01T00:00:00.000Z") {
    throw new V2ReplayValidationError("v2_ledger_transition_invalid", "This is not a canonical Kestrel campaign.");
  }
  const tail = session.actionLedger.at(-1);
  if (tail?.kind !== "ravellan-decision" && tail?.kind !== "terminal-response") {
    throw new V2ReplayValidationError("v2_ledger_transition_invalid", "The campaign has no current command window.");
  }
  return session;
}

function reconstruct(raw: unknown, content: Content) {
  const { validate, basis } = configuration(content);
  const first = validate(archive(raw), 1);
  const { session } = first;
  const tail = session.actionLedger.at(-1)!;
  const contexts = session.actionLedger.filter((entry) => entry.kind === "ravellan-decision").map((cut) =>
    ({ cut, context: cut.cycle === 1 ? first.context : validate(session, cut.cycle).context }));
  const windows = contexts.map(({ cut, context }) => safeCampaignWindow(cut, context, content));
  const consequences = session.actionLedger.filter((entry) => entry.kind === "command-set").map((entry) => consequence(
    entry, session.actionLedger.slice(0, entry.preRevision),
    () => basis(contexts[entry.commandSet.cycle - 1]!.context, entry.commandSet.cycle), content,
  ));
  const debrief = tail.kind === "terminal-response" ? debriefFor(session, windows, content) : null;
  const play = kestrelPlaySchema.parse({ windows, consequences, revision: session.revision, debrief });
  return { session, play };
}

/** Rebuild only legitimate historical cuts and the current public view. */
export function readKestrelCampaign(raw: unknown, content: Content): KestrelPlay {
  return reconstruct(raw, content).play;
}

export function replayKestrelCampaign(raw: unknown, content: Content): KestrelCampaignRun {
  const { session, play: { windows, consequences, debrief } } = reconstruct(raw, content);
  if (!debrief) throw new Error("The campaign has no final response to replay.");
  return { session, windows, consequences, debrief };
}

export class KestrelOrderError extends Error {
  constructor(readonly cycle: number, readonly stage: "command" | "confrontation", readonly checkpoint: V2Session,
    readonly reason: string, cause: unknown) {
    super(`Turn ${cycle} could not accept the order: ${reason}`, { cause });
    this.name = "KestrelOrderError";
    Object.defineProperty(this, "checkpoint", { enumerable: false });
  }
}

function resolveOrder(session: V2Session, content: Content, orders: KestrelOrders) {
  const { agenda, basis, collection, terminalIntel } = configuration(content);
  const models = { publicCaseBasisProvider: basis, collectionModel: collection };
  if (session.actionLedger.at(-1)?.kind !== "ravellan-decision" || session.state.cycle !== orders.cycle) {
    throw new V2CommandValidationError("v2_wrong_cycle", "This is not the current command window.");
  }
  if ("route" in orders) {
    const { cycle: _, ...command } = orders;
    return createV2VerifiedTerminalEntry(session, content.identity, agenda, command, models, terminalIntel);
  }
  return createV2VerifiedCommandSetLedgerEntry(session, content.identity, agenda, orders, models);
}

/** Commit only a player command. A new command window includes its own verified system decision. */
export function submitKestrelOrders(raw: unknown, content: Content, draft: unknown): V2Session {
  const session = archive(raw);
  const entry = resolveOrder(session, content, kestrelOrdersSchema.parse(draft));
  const next = append(session, entry);
  return entry.kind === "terminal-response" ? next : openWindow(next);
}

export function kestrelDraftMessage(error: unknown): string {
  if (error instanceof V2ConsequenceError || error instanceof V2CommandValidationError) {
    switch (error.code) {
      case "v2_act_without_sensitive_action":
        return "Act then inform needs open reinforcement or a public claim. Change the authority order or add one of those actions.";
      case "v2_sensitive_action_without_authority":
        return "Open reinforcement or a public claim needs immediate authority. Consultation alone is too slow without an active channel and an accessible partner. Change the action or choose a concession or Act then inform.";
      case "v2_intervention_limit": return "You can change two orders. Return one to staff before choosing another.";
      case "v2_illegal_collection": return "Choose a remaining Lattice question or keep the staff choice.";
      case "v2_illegal_terminal": return "Choose an available response to this confrontation.";
      case "v2_wrong_cycle":
      case "v2_stale_revision": return "The campaign has moved on. Refresh the briefing before issuing orders.";
    }
  }
  return "Review all the orders for this turn. One or more choices are unavailable.";
}

/** No ledger entry, state patch, judgement or outcome leaves this dry run. */
export function reviewKestrelOrders(raw: unknown, content: Content, draft: unknown): KestrelDraftReview {
  const orders = kestrelOrdersSchema.safeParse(draft);
  if (!orders.success) return { valid: false, message: kestrelDraftMessage(null) };
  const session = archive(raw);
  try {
    const entry = resolveOrder(session, content, orders.data);
    return { valid: true, notices: entry.kind === "command-set" ? draftNotices(entry) : [] };
  } catch (error) {
    if (!(error instanceof V2ConsequenceError || error instanceof V2CommandValidationError)) throw error;
    return { valid: false, message: kestrelDraftMessage(error) };
  }
}

function playerDraft(reply: unknown, window: V2CampaignWindow) {
  const order = window.kind === "command" ? commandReply.parse(reply) : finalReply.parse(reply);
  return { ...order, cycle: window.cycle, expectedRevision: window.revision };
}

/** Execute one provider call per turn. Reviewing a draft never alters the checkpoint or advances the simulation. */
export async function runKestrelCampaign(input: Opening & { provider: Provider; onConsequence?: (beat: KestrelBeat) => void }): Promise<KestrelCampaignRun> {
  const { content } = input;
  const { validate, basis } = configuration(content);
  let session = startKestrelCampaign(input);
  const windows: V2CampaignWindow[] = [];
  for (let cycle = 1; cycle <= 6; cycle += 1) {
    const verified = validate(session, cycle);
    const cut = verified.session.actionLedger.at(-1);
    if (cut?.kind !== "ravellan-decision") throw new Error("The current briefing is not ready.");
    const window = safeCampaignWindow(cut, verified.context, content);
    windows.push(window);
    const checkpoint = session;
    const review = (draft: unknown): KestrelDraftReview => {
      const schema = window.kind === "command" ? commandReply : finalReply;
      if (!schema.safeParse(draft).success) return { valid: false, message: kestrelDraftMessage(null) };
      return reviewKestrelOrders(checkpoint, content, playerDraft(draft, window));
    };
    try {
      const reply = await input.provider(structuredClone(window), review);
      session = submitKestrelOrders(checkpoint, content, playerDraft(reply, window));
    } catch (error) {
      throw new KestrelOrderError(cycle, window.kind, structuredClone(checkpoint), error instanceof Error ? error.message : String(error), error);
    }
    const accepted = session.actionLedger[checkpoint.revision];
    if (accepted?.kind === "command-set" && input.onConsequence) {
      input.onConsequence(consequence(accepted, checkpoint.actionLedger, () => basis(verified.context, cycle), content));
    }
  }
  const replayed = replayKestrelCampaign(session, content);
  if (JSON.stringify(replayed.windows) !== JSON.stringify(windows)) throw new Error("The replayed briefings do not match the live campaign.");
  return replayed;
}

/** Small, deterministic batches for the design lab. Each run owns a fresh ledger. */
export async function runKestrelBatch(content: Content, scenarios: readonly { seed: string; intent: V2StandingIntent; provider: Provider }[]): Promise<KestrelCampaignRun[]> {
  if (scenarios.length === 0 || scenarios.length > 512) throw new RangeError("A Kestrel batch requires between 1 and 512 campaigns.");
  const results: KestrelCampaignRun[] = [];
  for (const scenario of scenarios) results.push(await runKestrelCampaign({ ...scenario, content }));
  return results;
}
