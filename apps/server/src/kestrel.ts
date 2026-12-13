import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { resolveKestrelContent } from "@brass-ledger/content";
import {
  kestrelDraftMessage, readKestrelCampaign, replayKestrelCampaign, reviewKestrelOrders,
  startKestrelCampaign, submitKestrelOrders,
} from "@brass-ledger/headless";
import {
  createKestrelSaveStore, InvalidSessionIdError, LockTimeoutError, RevisionMismatchError,
  SaveStoreCorruptError, SessionNotFoundError,
} from "@brass-ledger/save-store";
import {
  kestrelBriefingSchema, kestrelDraftReviewSchema, kestrelOpeningSchema, kestrelOrdersSchema,
  kestrelSessionViewSchema, type V2Session,
} from "@brass-ledger/shared";
import { V2CommandValidationError, V2ConsequenceError, V2ReplayValidationError } from "@brass-ledger/sim";

type SessionPath = { Params: { id: string } };
const stale = { code: "stale", error: "The campaign changed in another window. Review the latest briefing. Your draft was not issued." };
const badOrder = { code: "orders", error: "These orders do not match the current set of decisions. Review the draft and try again." };

/** Separate local player API. A seed can be injected by the test host, never through a player request. */
export async function registerKestrel(app: FastifyInstance, options: { directory: string; newSeed?: () => string }) {
  const store = createKestrelSaveStore(options.directory);
  const content = resolveKestrelContent();
  const newSeed = options.newSeed ?? randomUUID;
  const view = (id: string, session: V2Session) => kestrelSessionViewSchema.parse({ id, play: readKestrelCampaign(session, content) });

  app.addHook("onRequest", async (_request, reply) => {
    reply.header("Cache-Control", "no-store").header("X-Content-Type-Options", "nosniff");
  });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof InvalidSessionIdError || error instanceof SessionNotFoundError) {
      return reply.code(404).send({ code: "missing", error: "This campaign is no longer on this computer." });
    }
    if (error instanceof RevisionMismatchError) return reply.code(409).send(stale);
    if (error instanceof LockTimeoutError) return reply.code(503).send({ code: "busy", error: "The campaign is being saved. Try again in a moment." });
    if (error instanceof V2CommandValidationError || error instanceof V2ConsequenceError) {
      return reply.code(422).send({ code: "orders", error: kestrelDraftMessage(error) });
    }
    if (error instanceof SaveStoreCorruptError || error instanceof V2ReplayValidationError) {
      return reply.code(409).send({ code: "incompatible", error: "This campaign failed its replay check. No changes were saved." });
    }
    if (error && typeof error === "object" && "statusCode" in error && typeof error.statusCode === "number"
      && error.statusCode >= 400 && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ code: "request", error: "This request could not be read." });
    }
    app.log.error({ err: error }, "Kestrel campaign request failed");
    return reply.code(500).send({ code: "unavailable", error: "The campaign could not be opened or saved. Check the server and try again." });
  });

  app.get("/briefing", async () => kestrelBriefingSchema.parse(content.story.opening));

  app.post("/sessions", async (request, reply) => {
    const parsed = kestrelOpeningSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: "direction", error: "Choose one answer for each of the four questions." });
    const session = startKestrelCampaign({ content, seed: newSeed(), intent: parsed.data.intent });
    const play = readKestrelCampaign(session, content);
    const id = await store.create(session);
    return kestrelSessionViewSchema.parse({ id, play });
  });

  app.get<SessionPath>("/sessions/:id", async ({ params: { id } }) => view(id, await store.read(id)));

  for (const action of ["review", "orders"] as const) {
    app.post<SessionPath>(`/sessions/:id/${action}`, async (request, reply) => {
      const parsed = kestrelOrdersSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send(badOrder);
      const { id } = request.params;
      const before = await store.read(id);
      if (before.revision !== parsed.data.expectedRevision || before.state.cycle !== parsed.data.cycle || before.state.terminal) {
        return reply.code(409).send(stale);
      }
      if (action === "review") return kestrelDraftReviewSchema.parse(reviewKestrelOrders(before, content, parsed.data));
      const after = submitKestrelOrders(before, content, parsed.data);
      const next = view(id, after);
      await store.advance(id, before, after);
      return next;
    });
  }

  // The raw archive contains hidden history. An unfinished game never crosses this boundary.
  app.get<SessionPath>("/sessions/:id/export", async ({ params: { id } }, reply) => {
    const saved = await store.read(id);
    if (!saved.state.terminal) return reply.code(409).send({ code: "unfinished", error: "Finish the campaign before exporting its replay." });
    const { session } = replayKestrelCampaign(saved, content);
    return reply.header("Content-Disposition", 'attachment; filename="Kestrel-Strait.json"').send(session);
  });

  app.post("/replays", { bodyLimit: 512 * 1024 }, async ({ body }, reply) => {
    let session: V2Session;
    try {
      session = replayKestrelCampaign(body, content).session;
    } catch {
      return reply.code(400).send({ code: "replay", error: "Choose a completed Kestrel replay from this alpha. Older, incomplete or altered files cannot be opened." });
    }
    const id = await store.create(session);
    return view(id, session);
  });
}
