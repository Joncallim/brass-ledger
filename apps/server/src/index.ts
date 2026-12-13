import { registerKestrel } from "./kestrel";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import Fastify, { type FastifyReply } from "fastify";
import cors from "@fastify/cors";
import { getDefaultScenario, getScenario, listScenarios, spriteVisualLanguage } from "@brass-ledger/content";
import { HeadlessAcceptedRiskError, HeadlessIneligibleNegotiationError, runHeadlessCampaign } from "@brass-ledger/headless";
import {
  createFileSystemSaveStore,
  migrateSessionPayload,
  resolveSaveDirWithMigration,
  resolveDefaultSaveDir,
  InvalidSessionIdError,
  LockTimeoutError,
  RevisionMismatchError,
  SaveStoreCorruptError,
  SaveStoreIOError,
  SessionExistsError,
  SessionNotFoundError,
  type SaveRecord,
  type SaveStore,
} from "@brass-ledger/save-store";
import {
  buildChiefPositions,
  campaignDisplayName,
  buildDirectorateBurden,
  buildStaffFunctionReadouts,
  continueChiefConversation,
  countMetCampaignObjectives,
  createInitialGameSession,
  directorateLabel,
  gameSessionSchema,
  isV2ExportPayload,
  getConversationRecordForTurn,
  replayValidationSchema,
  relationshipDeltaLabel,
  memoSelectionSchema,
  sessionExportSchema,
  v2IdentitySchema,
  v2SessionExportSchema,
  startChiefConversation,
  summarizeState,
  turnInputSchema,
  updateChiefAgendaMemoryFromConversation,
  updateCommitmentsFromChiefConversation,
  type AcceptedRiskOverride,
  type ChiefConversationRecord,
  type GameSession,
  type ReplayValidation,
  type TurnInput,
} from "@brass-ledger/shared";
import { campaignStateHash, deriveDecisionMemos, ineligibleStaffNegotiations, previewTurn, resolveTurn, validateReplaySession, validateV2ReplayIntegrity, V2ReplayValidationError } from "@brass-ledger/sim";

const playtestOnly = process.env.BRASS_LEDGER_KESTREL_PLAYTEST === "1";
export const app = Fastify({ logger: process.env.NODE_ENV === "test" ? false : playtestOnly ? { level: "warn" } : true });

const explicitCorsOrigins = new Set(
  (process.env.CORS_ORIGINS ||
    "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4000,http://localhost:4000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

// API routes keep this strict allow-list. The static-shell/asset routes below
// override it per-route to accept any origin: they serve public, non-credentialed
// content, and a deployment host that isn't in CORS_ORIGINS must still be able to
// load its own bundle (see issue #36 - a mismatched allow-list here silently
// blank-pages the app instead of just rejecting API calls).
await app.register(cors, {
  origin(origin, callback) {
    if (!origin || explicitCorsOrigins.has(origin)) {
      callback(null, true);
      return;
    }
    callback(null, false);
  },
});

const moduleDir = path.dirname(fileURLToPath(import.meta.url));

function resolveExistingPath(candidates: string[]) {
  for (const candidate of candidates) {
    const resolved = path.resolve(moduleDir, candidate);
    if (existsSync(resolved)) {
      return resolved;
    }
  }
  return path.resolve(moduleDir, candidates[0]);
}

function resolveDataDir(): string {
  // An extracted playtest may be anywhere on disk. Never search its parent
  // folders for legacy saves or initiate a V1 migration from that launch.
  if (playtestOnly) return resolveDefaultSaveDir();
  return resolveSaveDirWithMigration([
    path.resolve(moduleDir, "../saves"),
    path.resolve(moduleDir, "../../../../data/saves"),
    path.resolve(moduleDir, "../../../data/saves"),
  ]);
}

const dataDir = resolveDataDir();
const saveStore: SaveStore = createFileSystemSaveStore(dataDir);
const webDistDir = process.env.BRASS_LEDGER_WEB_DIST_DIR
  ? path.resolve(process.env.BRASS_LEDGER_WEB_DIST_DIR)
  : resolveExistingPath(["../web", "../../../web/dist", "../../web/dist"]);
const webIndexPath = path.join(webDistDir, "index.html");
const kestrelIndexPath = path.join(webDistDir, "kestrel/index.html");
if (playtestOnly) {
  if (!existsSync(kestrelIndexPath)) throw new Error("The Kestrel Strait download is incomplete. Extract the whole folder before playing.");
  // Limit the offline launch to this campaign. Match the registered route so
  // query strings and encoded paths can never expose the V1 save endpoints.
  app.addHook("onRequest", async (request, reply) => {
    const route = request.routeOptions.url ?? "";
    if (route.startsWith("/api/") && route !== "/api/health" && !route.startsWith("/api/kestrel/")) {
      return reply.callNotFound();
    }
  });
}
// Standalone Vite provides its own shell during split development. Desktop
// packages supply a web directory explicitly and opt in by including the page.
if (existsSync(kestrelIndexPath) || process.argv.includes("--vite")) {
  await app.register(registerKestrel, { prefix: "/api/kestrel", directory: dataDir });
}
const sessionIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sessionLocks = new Map<string, Promise<unknown>>();

function assertSessionId(sessionId: string) {
  if (!sessionIdPattern.test(sessionId)) {
    throw new Error("That is not a valid campaign id.");
  }
}

function assertExpectedRevision(session: GameSession, expectedRevision: unknown) {
  if (expectedRevision === undefined) {
    return;
  }
  if (typeof expectedRevision !== "number" || !Number.isInteger(expectedRevision) || expectedRevision < 0) {
    throw new Error("expectedRevision must be a non-negative integer.");
  }
  if (expectedRevision !== session.revision) {
    throw new RevisionMismatchError(expectedRevision, session.revision);
  }
}

function advanceSessionRevision(session: GameSession) {
  return {
    ...session,
    revision: session.revision + 1,
    updatedAt: new Date().toISOString(),
  };
}

async function withSessionLock<T>(sessionId: string, operation: () => Promise<T>) {
  assertSessionId(sessionId);
  const previous = sessionLocks.get(sessionId) ?? Promise.resolve();
  let release: () => void = () => {};
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => current, () => current);
  sessionLocks.set(sessionId, tail);

  try {
    await previous.catch(() => undefined);
    return await operation();
  } finally {
    release();
    if (sessionLocks.get(sessionId) === tail) {
      sessionLocks.delete(sessionId);
    }
  }
}

function contentTypeFor(filePath: string) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js" || ext === ".mjs") return "text/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".png") return "image/png";
  if (ext === ".ico") return "image/x-icon";
  if (ext === ".woff") return "font/woff";
  if (ext === ".woff2") return "font/woff2";
  return "application/octet-stream";
}

function isPathInside(parentDir: string, candidatePath: string) {
  const relative = path.relative(parentDir, candidatePath);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

async function sendStaticFile(reply: FastifyReply, filePath: string) {
  const body = await readFile(filePath);
  reply.header("content-type", contentTypeFor(filePath));
  if (path.basename(filePath) === "index.html") {
    reply.header("cache-control", "no-cache");
  }
  return reply.send(body);
}

async function serveClientShell(reply: FastifyReply) {
  if (playtestOnly) return reply.redirect("/kestrel/");
  try {
    return await sendStaticFile(reply, webIndexPath);
  } catch {
    reply.type("text/html; charset=utf-8");
    return reply.send(
      `<!doctype html><html><head><meta charset="utf-8"/><title>Brass Ledger</title></head><body><main style="font-family:system-ui;padding:2rem;max-width:48rem;margin:0 auto"><h1>Brass Ledger</h1><p>The packaged web client is not built yet.</p><p>Run <code>npm run build</code> and then start the server again.</p></main></body></html>`,
    );
  }
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function scenarioForSession(session: Pick<GameSession, "scenarioId" | "contentVersion">) {
  const scenario = getScenario(session.scenarioId, session.contentVersion);
  if (!scenario) {
    throw new Error("This campaign belongs to a scenario or content version that is not installed here.");
  }
  return scenario;
}

function assertReplayableSession(session: GameSession) {
  const scenario = scenarioForSession(session);
  if (session.turnInputs.length !== session.history.length) {
    throw new Error("This campaign file is inconsistent: it records a different number of choices than results.");
  }
  const validation = replayValidationSchema.parse(validateReplaySession(scenario, session));
  if (!validation.ok) {
    throw new Error(
      `This campaign cannot be replayed from its own history, so it may have been edited or corrupted `
      + `(replay validation failed at: ${validation.failureKind}).`,
    );
  }
  // Closing pass 7 P1: replay consistency is not the only gate — every recorded
  // turn must also be input-valid under the staff-negotiation eligibility rule.
  // Re-running resolveTurn alone cannot catch this (its simulation boundary
  // accepts any schema-valid negotiation), so the headless and import paths
  // previously persisted replay-consistent sessions containing ineligible
  // negotiations. Each historical turn is checked against the state recorded
  // before it (already proven equal to the replayed state above).
  for (let index = 0; index < session.turnInputs.length; index += 1) {
    const ineligible = ineligibleStaffNegotiations(scenario, session.history[index].previousState, session.turnInputs[index]);
    if (ineligible.length > 0) {
      throw new Error(
        "This campaign file requests relief for directorates the recorded selections did not offer "
        + `(${ineligible.map((entry) => directorateLabel(entry.directorate)).join(", ")}), so it cannot be accepted.`,
      );
    }
  }
  return validation;
}

function migrateExportData(exportData: unknown): unknown {
  if (typeof exportData !== "object" || exportData === null) return exportData;
  const value = exportData as Record<string, unknown>;
  return { ...value, session: migrateSessionPayload(value.session) };
}

function assertCanonicalImport(session: GameSession) {
  if (session.engineVersion !== "0.1.0") {
    throw new Error("This campaign file was saved by a different version of the Brass Ledger engine. A campaign can only be opened by the version that saved it.");
  }
  const scenario = scenarioForSession(session);
  if (session.saveFormatVersion !== "8") {
    throw new Error("This campaign file uses a save format this version of Brass Ledger cannot read.");
  }
  const expectedOpening = createInitialGameSession(scenario, session.campaignId, session);
  if (session.openingVariantId !== expectedOpening.openingVariantId || stableJson(session.initialState) !== stableJson(expectedOpening.initialState)) {
    throw new Error("This campaign file does not start from the scenario's opening position, so it cannot be accepted as a genuine campaign.");
  }
  assertReplayableSession(session);
}

function assertCanonicalSession(session: GameSession) {
  const scenario = scenarioForSession(session);
  if (session.engineVersion !== "0.1.0" || session.saveFormatVersion !== "8") {
    throw new Error("This saved campaign belongs to an incompatible engine, scenario, content version, or save format.");
  }
  const expectedOpening = createInitialGameSession(scenario, session.campaignId, session);
  if (session.openingVariantId !== expectedOpening.openingVariantId || stableJson(session.initialState) !== stableJson(expectedOpening.initialState)) {
    throw new Error("This saved campaign does not match the current scenario opening state.");
  }
  return session;
}

function mapStorageError(reply: FastifyReply, error: unknown) {
  if (error instanceof InvalidSessionIdError) {
    reply.code(400);
    return { error: error.message };
  }
  if (error instanceof SessionNotFoundError) {
    reply.code(404);
    return { error: error.message };
  }
  if (error instanceof RevisionMismatchError) {
    reply.code(409);
    return { error: error.message };
  }
  if (error instanceof SessionExistsError) {
    reply.code(409);
    return { error: error.message };
  }
  if (error instanceof LockTimeoutError) {
    reply.code(503);
    app.log.error({ err: error }, "Save store lock timed out");
    return { error: "The save store is busy with another change to this campaign. Wait a moment and try again." };
  }
  if (error instanceof SaveStoreCorruptError || error instanceof SaveStoreIOError) {
    reply.code(500);
    app.log.error({ err: error }, "Save store operation failed");
    return { error: "The save store could not complete that request. Your campaign files may be unreadable or the disk may be full." };
  }
  return null;
}

/**
 * `logMessage` is for the operator reading the log; `playerMessage` is what the
 * browser shows. Never let an internal exception reach the player untranslated.
 */
function unexpectedServerError(reply: FastifyReply, error: unknown, logMessage: string, playerMessage: string) {
  app.log.error({ err: error }, logMessage);
  reply.code(500);
  return { error: playerMessage };
}

async function writeSession(session: GameSession, expectedRevision?: number) {
  assertCanonicalSession(session);
  await saveStore.write(session, expectedRevision);
}

async function readSession(sessionId: string) {
  return assertCanonicalSession(await saveStore.read(sessionId));
}

async function listSessionRecords() {
  const records = await saveStore.listRecords();
  return records.map((record): SaveRecord => {
    if (record.status !== "healthy" || !record.session) return record;
    try {
      assertCanonicalSession(record.session);
      return record;
    } catch {
      // A structurally readable record can still be unsafe to open here: never
      // discard it, but do not expose it as a playable campaign either.
      return {
        id: record.id,
        fileName: record.fileName,
        status: "incompatible",
        reason: "This campaign belongs to a different engine, scenario, content set, or save format and was not opened.",
      };
    }
  });
}

function createSession(scenarioId?: string, profiles: { commandPressureId?: string; staffAssistanceId?: string } = {}) {
  const scenario = scenarioId ? getScenario(scenarioId) : getDefaultScenario();
  if (!scenario) throw new Error("That scenario is not installed in this copy of Brass Ledger.");
  const sessionId = randomUUID();
  return {
    ...createInitialGameSession(scenario, sessionId, profiles),
    id: sessionId,
  };
}

function summarizeSession(session: GameSession) {
  const milestones = countMetCampaignObjectives(session.state);
  return {
    id: session.id,
    displayName: campaignDisplayName(session.state),
    scenarioId: session.scenarioId,
    contentVersion: session.contentVersion,
    saveFormatVersion: session.saveFormatVersion,
    revision: session.revision,
    updatedAt: session.updatedAt,
    turn: session.state.turn,
    milestonesMet: milestones.met,
    milestonesTotal: milestones.total,
    campaignStatus: session.state.campaignStatus,
    campaignScore: session.state.campaignScore,
    campaignOutcome: session.state.campaignOutcome,
    replayCount: session.history.length,
    summary: session.state.campaignOutcome ?? summarizeState(session.state),
  };
}

function summarizeSaveRecord(record: SaveRecord) {
  if (record.status === "healthy" && record.session) return summarizeSession(record.session);
  return {
    id: record.id,
    recordStatus: record.status,
    recordReason: record.reason ?? "This campaign could not be opened safely.",
  };
}

function sessionPayload(session: GameSession) {
  const scenario = scenarioForSession(session);
  const memos = deriveDecisionMemos(scenario, session.state);
  // Doctrine 3 (issue #57): the standing-session readouts must use the same lens as
  // resolveTurn, or the session screen would silently diverge from turn results.
  const directorateBurden = buildDirectorateBurden(memos, [], scenario.staffCapacities, [], scenario.doctrineLens.burdenBias);
  return {
    session,
    summary: summarizeSession(session),
    memos,
    staffFunctions: buildStaffFunctionReadouts(scenario.staffFunctions, directorateBurden, session.state, scenario.doctrineLens.burdenBias),
  };
}

function riskKey(risk: AcceptedRiskOverride) {
  return `${risk.staffFunctionId}\u0000${risk.warningText}`;
}

function missingAcceptedRiskCandidates(session: GameSession, input: TurnInput) {
  const preview = previewTurn(scenarioForSession(session), session.state, { ...input, acceptedRiskOverrides: [] });
  const accepted = new Set((input.acceptedRiskOverrides ?? []).map(riskKey));
  return preview.acceptedRiskCandidates.filter((candidate) => !accepted.has(riskKey(candidate)));
}

// Closing pass 6 P1 / closing pass 7 P1: the authoritative eligibility gate for
// relief negotiations now lives in the sim as the pure
// `ineligibleStaffNegotiations(scenario, state, input)` validator (extracted so
// /resolve-turn, import/replay validation, and the headless route share ONE
// derivation). A negotiation is legitimate ONLY for a directorate the CURRENT
// unnegotiated packet reports as strained/overloaded — a negotiation carried
// over from an earlier memo selection, or invented client-side, for a
// directorate that is not stretched must never reach the resolver: the sim
// would happily apply its costs (−2 political capital, −2 cabinet cover, +1
// media heat) even though no relief was on offer.

function parseHeadlessRunBody(body: unknown) {
  const value = (body ?? {}) as Record<string, unknown>;
  const turns = value.turns === undefined ? 1 : Number(value.turns);
  if (!Number.isInteger(turns) || turns < 0) {
    throw new Error("turns must be a non-negative integer.");
  }

  const rawInputs = value.inputs ?? value.input;
  const inputs = rawInputs === undefined
    ? []
    : (Array.isArray(rawInputs) ? rawInputs : [rawInputs]).map((entry) => turnInputSchema.parse(entry));

  const session = value.session
    ? gameSessionSchema.parse(migrateSessionPayload(value.session))
    : value.exportData
      ? sessionExportSchema.parse(migrateExportData(value.exportData)).session
      : undefined;

  return {
    turns,
    session,
    inputs,
    validate: value.validate === true,
    includeSprites: value.includeSprites === true || value.sprites === true,
    autoAcceptRisks: value.autoAcceptRisks === true,
    commandPressureId: typeof value.commandPressureId === "string" ? value.commandPressureId : undefined,
    staffAssistanceId: typeof value.staffAssistanceId === "string" ? value.staffAssistanceId : undefined,
  };
}

app.get("/", { config: { cors: { origin: true } } }, async (_request, reply) => serveClientShell(reply));

if (existsSync(kestrelIndexPath)) {
  for (const route of ["/kestrel", "/kestrel/"]) {
    app.get(route, { config: { cors: { origin: true } } }, async (_request, reply) =>
      sendStaticFile(reply, kestrelIndexPath));
  }
}

app.get("/api/health", async () => ({ ok: true }));

function scenarioPayload(scenario: ReturnType<typeof getDefaultScenario>) {
  return {
    id: scenario.id,
    title: scenario.title,
    description: scenario.description,
    contentVersion: scenario.contentVersion,
    trainingExercise: scenario.trainingExercise,
    maxTurns: scenario.maxTurns,
    openingVariants: scenario.openingVariants,
    commandPressureProfiles: scenario.commandPressureProfiles,
    staffAssistanceProfiles: scenario.staffAssistanceProfiles,
    chiefs: scenario.chiefs,
    staffCapacities: scenario.staffCapacities,
    staffFunctions: scenario.staffFunctions,
    decisionMemos: scenario.memoTemplates,
    capabilityPrograms: scenario.capabilityPrograms,
    externalConstraints: scenario.externalConstraints,
    events: scenario.events,
    doctrineLens: scenario.doctrineLens,
    staffModules: scenario.staffModules,
    spriteVisualLanguage,
  };
}

app.get("/api/scenarios", async () => ({ scenarios: listScenarios().map(scenarioPayload) }));
app.get("/api/scenario", async () => ({ scenario: scenarioPayload(getDefaultScenario()) }));

app.post("/api/headless/run", async (request, reply) => {
  try {
    const options = parseHeadlessRunBody(request.body);
    return await runHeadlessCampaign(options);
  } catch (error) {
    if (error instanceof HeadlessAcceptedRiskError) {
      reply.code(428);
      return {
        error: error.message,
        acceptedRiskCandidates: error.acceptedRiskCandidates,
      };
    }
    if (error instanceof HeadlessIneligibleNegotiationError) {
      // Closing pass 7 P1: the headless route shares the /resolve-turn
      // input-validity contract — an ineligible relief negotiation is a 400
      // (with the same payload shape), not a 200 that persists the request.
      reply.code(400);
      return {
        error:
          "This month cannot be committed: relief was requested for directorates your current selections no longer stretch "
          + `(${error.ineligibleNegotiations.map((entry) => directorateLabel(entry.directorate)).join(", ")}). `
          + "Remove those relief requests and try again.",
        ineligibleNegotiations: error.ineligibleNegotiations,
      };
    }
    reply.code(400);
    return { error: error instanceof Error ? error.message : "Failed to run headless campaign" };
  }
});

app.get("/api/sessions", async (_request, reply) => {
  try {
    const records = await listSessionRecords();
    return { sessions: records.map(summarizeSaveRecord) };
  } catch (error) {
    const mapped = mapStorageError(reply, error);
    if (mapped) return mapped;
    return unexpectedServerError(reply, error, "Failed to list sessions", "Could not list your saved campaigns.");
  }
});

app.post("/api/sessions", async (request, reply) => {
  try {
    const body = request.body as { scenarioId?: unknown; commandPressureId?: unknown; staffAssistanceId?: unknown } | undefined;
    const scenarioId = body?.scenarioId;
    if (scenarioId !== undefined && (typeof scenarioId !== "string" || !getScenario(scenarioId))) {
      reply.code(400);
      return { error: "That scenario is not installed in this copy of Brass Ledger." };
    }
    const scenario = typeof scenarioId === "string" ? getScenario(scenarioId)! : getDefaultScenario();
    const commandPressureId = body?.commandPressureId;
    const staffAssistanceId = body?.staffAssistanceId;
    if (commandPressureId !== undefined && (typeof commandPressureId !== "string" || !scenario.commandPressureProfiles.some((profile) => profile.id === commandPressureId))) {
      reply.code(400);
      return { error: "That command pressure profile is not available for this scenario." };
    }
    if (staffAssistanceId !== undefined && (typeof staffAssistanceId !== "string" || !scenario.staffAssistanceProfiles.some((profile) => profile.id === staffAssistanceId))) {
      reply.code(400);
      return { error: "That staff assistance profile is not available for this scenario." };
    }
    const session = createSession(typeof scenarioId === "string" ? scenarioId : undefined, {
      commandPressureId: typeof commandPressureId === "string" ? commandPressureId : undefined,
      staffAssistanceId: typeof staffAssistanceId === "string" ? staffAssistanceId : undefined,
    });
    await writeSession(session);
    return sessionPayload(session);
  } catch (error) {
    const mapped = mapStorageError(reply, error);
    if (mapped) return mapped;
    return unexpectedServerError(reply, error, "Failed to create session", "Could not start a new campaign.");
  }
});

app.get("/api/sessions/:id", async (request, reply) => {
  try {
    const session = await readSession((request.params as { id: string }).id);
    return sessionPayload(session);
  } catch (error) {
    const mapped = mapStorageError(reply, error);
    if (mapped) return mapped;
    return unexpectedServerError(reply, error, "Failed to read session", "Could not open that campaign.");
  }
});

app.delete("/api/sessions/:id", async (request, reply) => {
  try {
    const { id } = request.params as { id: string };
    await withSessionLock(id, async () => {
      // Deletion is an id-level operation, not a content-level one: an incompatible
      // or unreadable save (e.g. a stale 0.9.0 save that readSession refuses) must
      // still be deletable through the API. readSession is best-effort here; the
      // canonical checks stay fully enforced on load and mutate paths (round-2 F7).
      try {
        await readSession(id);
      } catch {
        // Incompatible or corrupt save — deletion still proceeds.
      }
      await saveStore.delete(id);
    });
    return { ok: true };
  } catch (error) {
    const mapped = mapStorageError(reply, error);
    if (mapped) return mapped;
    return unexpectedServerError(reply, error, "Failed to delete session", "Could not delete that campaign. It is still in your records.");
  }
});

app.post("/api/sessions/:id/save", async (request, reply) => {
  try {
    assertSessionId((request.params as { id: string }).id);
    reply.code(410);
    return { error: "Whole-session client saves are disabled. Use authoritative mutation endpoints instead." };
  } catch (error) {
    const mapped = mapStorageError(reply, error);
    if (mapped) return mapped;
    reply.code(400);
    return { error: error instanceof Error ? error.message : "That is not a valid campaign id." };
  }
});

app.post("/api/sessions/:id/preview-turn", async (request, reply) => {
  try {
    const session = await readSession((request.params as { id: string }).id);
    const scenario = scenarioForSession(session);
    const body = (request.body ?? {}) as { input?: unknown };
    const input = turnInputSchema.parse(body.input);
    const preview = previewTurn(scenario, session.state, input);
    return {
      ...preview,
      chiefPositions: preview.projectedResult.chiefPositions,
      chiefCoalitions: preview.projectedResult.chiefCoalitions,
      chiefsPaper: preview.projectedResult.chiefsPaper ?? preview.projectedResult.advisoryPaper,
      commandersEstimate: {
        title: preview.projectedResult.monthlyEstimate.chiefsPaperTitle,
        summary: preview.projectedResult.monthlyEstimate.commandersEstimate,
        recommendedFocus: preview.projectedResult.monthlyEstimate.chiefsPaperSummary,
        riskNote: preview.projectedResult.monthlyEstimate.uncertainty,
      },
      directorateBurden: preview.projectedResult.directorateBurden,
      memos: preview.projectedResult.memos,
    };
  } catch (error) {
    const mapped = mapStorageError(reply, error);
    if (mapped) return mapped;
    reply.code(400);
    return { error: error instanceof Error ? error.message : "Could not work out the forecast for these choices." };
  }
});

app.post("/api/sessions/:id/chiefs/:chiefId/conversation/open", async (request, reply) => {
  try {
    const { id, chiefId } = request.params as { id: string; chiefId: string };
    const body = (request.body ?? {}) as { memoId?: string; optionId?: string; selections?: unknown; expectedRevision?: unknown };
    if (!body.memoId || !body.optionId) {
      reply.code(400);
      return { error: "A conversation needs both a memoId and an optionId." };
    }

    return await withSessionLock(id, async () => {
      const session = await readSession(id);
      const scenario = scenarioForSession(session);
      assertExpectedRevision(session, body.expectedRevision);
      const selections = Array.isArray(body.selections) ? body.selections.map((selection) => memoSelectionSchema.parse(selection)) : [];
      const chief = scenario.chiefs.find((entry) => entry.id === chiefId);
      if (!chief) {
        reply.code(404);
        return { error: "There is no chief with that id in this scenario." };
      }

      const memos = deriveDecisionMemos(scenario, session.state);
      const memo = memos.find((entry) => entry.id === body.memoId);
      const option = memo?.options.find((entry) => entry.id === body.optionId);
      if (!memo || !option) {
        reply.code(400);
        return { error: "That option is no longer on the memo. Reload the campaign and choose again." };
      }

      if (!selections.some((selection) => selection.memoId === memo.id && selection.optionId === option.id)) {
        reply.code(409);
        return { error: "Chiefs can only be engaged on an option in the current decision packet. Return to the memos, select it, and refresh the forecast first." };
      }

      const existing = getConversationRecordForTurn(session.state, chiefId);
      if (existing && existing.memoId === memo.id && existing.optionId === option.id) {
        return {
          ...sessionPayload(session),
          conversation: existing,
        };
      }
      if (existing) {
        reply.code(409);
        return { error: "You have already engaged this chief this month. Their earlier position remains on the command ledger.", conversation: existing };
      }

      const selectedBurden = buildDirectorateBurden(
        memos,
        [{ memoId: memo.id, optionId: option.id }],
        scenario.staffCapacities,
        [],
        scenario.doctrineLens.burdenBias,
      );
      const position = buildChiefPositions(
        scenario.chiefs,
        session.state,
        memo,
        option,
        selectedBurden,
        scenario.staffFunctions,
        scenario.doctrineLens,
      ).find((entry) => entry.chiefId === chiefId);
      if (!position) {
        reply.code(400);
        return { error: "This chief has no position on that option, so there is nothing to discuss." };
      }

      const conversation = startChiefConversation(chief, memo, option, position, session.state);
      const nextState = {
        ...session.state,
        conversationHistory: [...session.state.conversationHistory, conversation],
      };
      const updatedSession = gameSessionSchema.parse(advanceSessionRevision({
        ...session,
        state: nextState,
        authoritativeActions: [...session.authoritativeActions, {
          type: "chief-conversation-open" as const, sequence: session.authoritativeActions.length + 1,
          turn: session.state.turn, revisionBefore: session.revision, revisionAfter: session.revision + 1,
          scenarioId: session.scenarioId, contentVersion: session.contentVersion,
          campaignId: session.campaignId,
          preStateHash: campaignStateHash(session.state), postStateHash: campaignStateHash(nextState),
          chiefId, memoId: memo.id, optionId: option.id, packetSelections: selections,
        }],
      }));

      await writeSession(updatedSession, session.revision);
      return {
        ...sessionPayload(updatedSession),
        conversation,
      };
    });
  } catch (error) {
    const mapped = mapStorageError(reply, error);
    if (mapped) return mapped;
    reply.code(400);
    return { error: error instanceof Error ? error.message : "Could not open a conversation with this chief." };
  }
});

app.post("/api/sessions/:id/chiefs/:chiefId/respond", async (request, reply) => {
  try {
    const { id, chiefId } = request.params as { id: string; chiefId: string };
    const body = (request.body ?? {}) as { responseId?: string; expectedRevision?: unknown };
    if (!body.responseId) {
      reply.code(400);
      return { error: "A reply needs a responseId." };
    }
    const responseId = body.responseId;

    return await withSessionLock(id, async () => {
      const session = await readSession(id);
      const scenario = scenarioForSession(session);
      assertExpectedRevision(session, body.expectedRevision);
      const chief = scenario.chiefs.find((entry) => entry.id === chiefId);
      if (!chief) {
        reply.code(404);
        return { error: "There is no chief with that id in this scenario." };
      }

      const conversation = getConversationRecordForTurn(session.state, chiefId);
      if (!conversation) {
        reply.code(404);
        return { error: "You have not opened a conversation with this chief this month." };
      }
      if (conversation.status === "completed") {
        reply.code(409);
        return { error: "This conversation is already finished. You can speak to each chief once a month.", conversation };
      }

      const memos = deriveDecisionMemos(scenario, session.state);
      const memo = memos.find((entry) => entry.id === conversation.memoId);
      const option = memo?.options.find((entry) => entry.id === conversation.optionId);
      if (!memo || !option) {
        reply.code(400);
        return { error: "That option is no longer on the memo. Reload the campaign and choose again." };
      }

      const nextConversation = continueChiefConversation(conversation, chief, memo, option, session.state, responseId);
      const nextChiefAgendaMemory =
        nextConversation.status === "completed"
          ? updateChiefAgendaMemoryFromConversation(session.state, chief, memo, option, nextConversation)
          : session.state.chiefAgendaMemory;
      const nextCommitments =
        nextConversation.status === "completed"
          ? updateCommitmentsFromChiefConversation(session.state, chief, memo, option, nextConversation)
          : session.state.activeCommitments;

      const nextState = {
        ...session.state,
        chiefTrust: { ...session.state.chiefTrust, [chiefId]: nextConversation.trustAfter },
        chiefAgendaMemory: nextChiefAgendaMemory,
        activeCommitments: nextCommitments,
        conversationHistory: session.state.conversationHistory.map((entry: ChiefConversationRecord) =>
          entry.turn === session.state.turn && entry.chiefId === chiefId ? nextConversation : entry,
        ),
      };
      const updatedSession = gameSessionSchema.parse(advanceSessionRevision({
        ...session,
        state: nextState,
        authoritativeActions: [...session.authoritativeActions, {
          type: "chief-conversation-response" as const, sequence: session.authoritativeActions.length + 1,
          turn: session.state.turn, revisionBefore: session.revision, revisionAfter: session.revision + 1,
          scenarioId: session.scenarioId, contentVersion: session.contentVersion,
          campaignId: session.campaignId,
          preStateHash: campaignStateHash(session.state), postStateHash: campaignStateHash(nextState),
          chiefId, responseId,
        }],
      }));

      await writeSession(updatedSession, session.revision);
      const selectedResponse = conversation.choices.find((entry) => entry.id === responseId);
      return {
        ...sessionPayload(updatedSession),
        conversation: nextConversation,
        response: selectedResponse
          ? {
              ...selectedResponse,
              trustAfter: nextConversation.trustAfter,
              relationshipEffect: relationshipDeltaLabel(selectedResponse.trustDelta),
            }
          : null,
      };
    });
  } catch (error) {
    const mapped = mapStorageError(reply, error);
    if (mapped) return mapped;
    reply.code(400);
    return { error: error instanceof Error ? error.message : "Could not record your reply to this chief." };
  }
});

app.post("/api/sessions/:id/resolve-turn", async (request, reply) => {
  try {
    const { id } = request.params as { id: string };
    const body = (request.body ?? {}) as { input?: unknown; expectedRevision?: unknown };
    const input = turnInputSchema.parse(body.input);
    return await withSessionLock(id, async () => {
      const session = await readSession(id);
      const scenario = scenarioForSession(session);
      assertExpectedRevision(session, body.expectedRevision);
      const detachedConversations = session.state.conversationHistory.filter((conversation) =>
        conversation.turn === session.state.turn
        && !input.selections.some((selection) => selection.memoId === conversation.memoId && selection.optionId === conversation.optionId),
      );
      if (detachedConversations.length > 0) {
        reply.code(409);
        return {
          error: "This month cannot be committed because a chief conversation is tied to an option no longer in the packet. Restore that option or return to Chiefs Paper and record a deliberate override next month.",
          detachedConversations,
        };
      }
      const ineligibleNegotiations = ineligibleStaffNegotiations(scenario, session.state, input);
      if (ineligibleNegotiations.length > 0) {
        reply.code(400);
        return {
          error:
            "This month cannot be committed: relief was requested for directorates your current selections no longer stretch "
            + `(${ineligibleNegotiations.map((entry) => directorateLabel(entry.directorate)).join(", ")}). `
            + "Remove those relief requests and try again.",
          ineligibleNegotiations,
        };
      }
      const missingAcceptedRisks = missingAcceptedRiskCandidates(session, input);
      if (missingAcceptedRisks.length > 0) {
        reply.code(428);
        return {
          error:
            "This month cannot be committed until every forecast S1-S5 staff warning has been accepted. "
            + "Accept each warning on the final review screen, or send them back in acceptedRiskOverrides.",
          acceptedRiskCandidates: missingAcceptedRisks,
        };
      }
      const result = resolveTurn(scenario, session.state, input);
      const nextSession = gameSessionSchema.parse(advanceSessionRevision({
        ...session,
        state: result.nextState,
        turnInputs: [...session.turnInputs, input],
        history: [...session.history, result],
      }));
      const validation: ReplayValidation = assertReplayableSession(nextSession);
      await writeSession(nextSession, session.revision);
      return {
        result,
        validation,
        ...sessionPayload(nextSession),
      };
    });
  } catch (error) {
    const mapped = mapStorageError(reply, error);
    if (mapped) return mapped;
    reply.code(400);
    return { error: error instanceof Error ? error.message : "Could not commit the month." };
  }
});

app.get("/api/sessions/:id/export", async (request, reply) => {
  try {
    const session = await readSession((request.params as { id: string }).id);
    const scenario = scenarioForSession(session);
    return sessionExportSchema.parse({
      exportedAt: new Date().toISOString(),
      session,
    });
  } catch (error) {
    const mapped = mapStorageError(reply, error);
    if (mapped) return mapped;
    return unexpectedServerError(reply, error, "Failed to export session", "Could not save that campaign to a file.");
  }
});

app.post("/api/sessions/import", async (request, reply) => {
  try {
    const body = (request.body ?? {}) as { exportData?: unknown };
    // V2 has a separately tagged save root.  There is no registered V2 scenario
    // or transition dispatcher at #95, so reject it explicitly instead of letting
    // the permissive legacy parser discard identity/ledger fields and misread it.
    if (isV2ExportPayload(body.exportData)) {
      try {
        // #95 has no V2 registry, so no imported identity can be trusted as
        // live content. Verify only internal ledger/digest/state integrity;
        // #103 must resolve trusted registry identity before full replay.
        const rawSession = (body.exportData as { session: unknown }).session;
        v2IdentitySchema.parse((rawSession as { identity: unknown }).identity);
        validateV2ReplayIntegrity(rawSession);
      } catch (error) {
        if (error instanceof V2ReplayValidationError) {
          reply.code(409);
          return { error: error.message, code: error.code };
        }
        throw error;
      }
      v2SessionExportSchema.parse(body.exportData);
      reply.code(409);
      return { error: "V2 campaign imports are not available until the V2 scenario registry and replay dispatcher are installed." };
    }
    const parsed = sessionExportSchema.parse(migrateExportData(body.exportData));
    const session = parsed.session;
    try {
      assertCanonicalImport(session);
    } catch (error) {
      reply.code(409);
      return { error: error instanceof Error ? error.message : "That campaign file did not pass its replay check, so it was not brought in." };
    }
    const importedSession = {
      ...session,
      id: randomUUID(),
      revision: 0,
      updatedAt: new Date().toISOString(),
    };
    await writeSession(importedSession);
    return sessionPayload(importedSession);
  } catch (error) {
    const mapped = mapStorageError(reply, error);
    if (mapped) return mapped;
    reply.code(400);
    return { error: error instanceof Error ? error.message : "That file is not a Brass Ledger campaign file." };
  }
});

app.get("/api/sessions/:id/replay", async (request, reply) => {
  try {
    const session = await readSession((request.params as { id: string }).id);
    const scenario = scenarioForSession(session);
    return {
      session,
      validation: replayValidationSchema.parse(validateReplaySession(scenario, session)),
    };
  } catch (error) {
    const mapped = mapStorageError(reply, error);
    if (mapped) return mapped;
    return unexpectedServerError(reply, error, "Failed to replay session", "Could not run the replay check on that campaign.");
  }
});

app.get("/*", { config: { cors: { origin: true } } }, async (request, reply) => {
  const pathname = new URL(request.url, "http://127.0.0.1").pathname;
  if (pathname.startsWith("/api/")) {
    return reply.callNotFound();
  }

  const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
  const filePath = path.resolve(webDistDir, relativePath);
  if (!isPathInside(webDistDir, filePath)) {
    reply.code(400);
    return { error: "Invalid asset path" };
  }

  try {
    if (path.extname(relativePath)) {
      return await sendStaticFile(reply, filePath);
    }
    return await serveClientShell(reply);
  } catch {
    reply.code(404);
    return { error: "Asset not found" };
  }
});

if (process.env.BRASS_LEDGER_NO_LISTEN !== "1") {
  const port = Number(process.env.PORT ?? "4000");
  const host = process.env.HOST ?? "127.0.0.1";
  app.listen({ port, host }).catch((error) => {
    app.log.error(error);
    process.exit(1);
  });
}
