import {
  v2RavellanNormalActionSchema,
  type V2CollectionModel,
  type V2LatticeTarget,
  type V2RavellanNormalAction,
  type V2RavellanPreparation,
  type V2Session,
} from "@brass-ledger/shared";
import { getCommandSetInContext, getRavellanLedgerEntryInContext, hasRavellanDecisionInContext, type V2VerifiedProjectionContext } from "./v2-hq-verified-context";
import type { V2CanonicalLedgerEntryRef, V2HqEvidenceOrigin } from "./v2-hq-belief-core";

export function getV2LatticeTargets(
  state: V2Session["state"],
  model: V2CollectionModel,
): readonly V2LatticeTarget[] {
  if (state.campaign.latticeInvestment.state !== model.taskPolicy.maturity
    || (state.cycle !== 4 && state.cycle !== 5) || state.standingIntent === null) return [];
  const used = new Set(state.latticeTasks?.map(({ target }) => target));
  return model.defaultOrder[state.standingIntent.mainPriority].filter((target) => !used.has(target));
}

function auxiliaryFact(model: V2CollectionModel, preparation: V2RavellanPreparation, action: V2RavellanNormalAction) {
  const rule = model.auxiliaryRule;
  return preparation === rule.coerciveWhenPreparation && rule.coerciveActions.includes(action) ? "coercive-tasking" : "mixed";
}

type CollectionOrigin = Extract<V2HqEvidenceOrigin, { kind: "lattice" | "liaison" }>;

export function collectionResultAt(
  context: V2VerifiedProjectionContext,
  arrival: 5 | 6,
  model: V2CollectionModel | undefined,
) {
  // Check phase without reading the arrival decision (at C6 it is terminal).
  if (!hasRavellanDecisionInContext(context, arrival)) return null;
  const taskCycle = arrival === 5 ? 4 : 5;
  const task = getCommandSetInContext(context, taskCycle);
  if (!task) return null;
  const liaison = taskCycle === 4 && task.finalOrders.some(({ orderId }) => orderId === "request-partner-liaison");
  const target = task.postState.latticeTasks?.find(({ cycle }) => cycle === taskCycle)?.target;
  if (target === undefined && !liaison) return null;
  if (model === undefined) throw new Error("A collection model is required to derive a due result.");
  const window = model.resultWindows[taskCycle];
  if (window.arrival !== arrival) throw new Error("Collection delivery does not match the authored window.");
  const latest = getRavellanLedgerEntryInContext(context, window.normalCut);
  if (!latest) throw new Error("Collection result lacks its verified normal Ravellan decision.");
  const triggerEntry: V2CanonicalLedgerEntryRef = {
    kind: task.kind, cycle: taskCycle, preRevision: task.preRevision, postRevision: task.postRevision, postStateHash: task.postStateHash,
  };
  const latestRef: V2CanonicalLedgerEntryRef = {
    kind: latest.kind, cycle: window.normalCut, preRevision: latest.preRevision, postRevision: latest.postRevision, postStateHash: latest.postStateHash,
  };
  const origin: CollectionOrigin = { kind: liaison ? "liaison" : "lattice", triggerEntry, observationEntries: [latestRef] };
  const preparation = latest.decision.nextPreparation;
  if (target === "landing-force-staging") {
    return { definitionId: model.definitions.landing[model.landingFacts[preparation]], origin };
  }
  const action = v2RavellanNormalActionSchema.parse(latest.decision.action);
  if (liaison || target === "auxiliary-tasking") {
    const definitions = liaison ? model.definitions.liaison : model.definitions.auxiliary;
    return { definitionId: definitions[auxiliaryFact(model, preparation, action)], origin };
  }
  const rule = model.sequenceRule;
  const earlier = getRavellanLedgerEntryInContext(context, rule.normalCuts[0]);
  if (!earlier) throw new Error("Sequence result lacks its verified C4 Ravellan decision.");
  const actions = [v2RavellanNormalActionSchema.parse(earlier.decision.action), action];
  const count = actions.filter((item) => item === rule.preparationAction).length;
  const source = count === 2 || count === 1 ? rule.preparationCounts[count]
    : actions.some((item) => model.auxiliaryRule.coerciveActions.includes(item))
      ? rule.fallback.withCoerciveAction : rule.fallback.otherwise;
  origin.observationEntries.unshift({
    kind: earlier.kind, cycle: rule.normalCuts[0], preRevision: earlier.preRevision, postRevision: earlier.postRevision, postStateHash: earlier.postStateHash,
  });
  return { definitionId: model.definitions.sequence[source], origin };
}

/** An identifier from the authored evidence catalog, with no raw observation or origin. */
export function getV2DueCollectionDefinition(context: V2VerifiedProjectionContext, cycle: 5 | 6, model: V2CollectionModel) {
  return collectionResultAt(context, cycle, model)?.definitionId ?? null;
}
