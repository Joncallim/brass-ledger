import { createHash } from "node:crypto";
import {
  canonicalV2Json, v2CurrentRulesetVersion, v2IdentitySchema,
  type V2Identity, type V2KestrelReassurancePolicy,
} from "@brass-ledger/shared";
import { kestrelBriefCopy } from "./v2-kestrel-brief-copy";
import { kestrelStory } from "./v2-kestrel-story";
import { kestrelAgendaContent } from "./v2-kestrel-agenda";
import { kestrelCollectionModel, kestrelCollectionModelDigest } from "./v2-kestrel-collection";
import { KESTREL_HQ_BELIEF_SCENARIO_ID, kestrelHqBeliefModelDigest, kestrelHqBeliefModelV1 } from "./v2-kestrel-hq-belief";

const resolvedBundles = new WeakSet<object>();
const contentVersion = "kestrel-prototype-2";

function digest(value: unknown): string {
  return createHash("sha256").update(canonicalV2Json(value)).digest("hex");
}

function freezeData<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) freezeData(child);
    Object.freeze(value);
  }
  return value;
}

function readOnlyMap<K, V>(data: Map<K, V>): ReadonlyMap<K, V> {
  const view: ReadonlyMap<K, V> = {
    get size() { return data.size; },
    get: data.get.bind(data),
    has: data.has.bind(data),
    entries: data.entries.bind(data),
    keys: data.keys.bind(data),
    values: data.values.bind(data),
    [Symbol.iterator]: data[Symbol.iterator].bind(data),
    forEach(visitor, thisArg) {
      data.forEach((value, key) => visitor.call(thisArg, value, key, view));
    },
  };
  return Object.freeze(view);
}

/**
 * Resolve both authored models and bind their contents to the identity.
 * The default is the approved campaign policy. A saved identity is comparison
 * input only and never selects the policy or model definitions.
 */
export function resolveKestrelContent(reassurance: V2KestrelReassurancePolicy = "accessible", expectedIdentity?: unknown) {
  if (reassurance !== "repair-only" && reassurance !== "accessible") {
    throw new Error("Kestrel content requires an explicit reassurance policy.");
  }
  const beliefDigest = kestrelHqBeliefModelDigest();
  const collectionDigest = digest(kestrelCollectionModel);
  if (collectionDigest !== kestrelCollectionModelDigest) {
    throw new Error("Kestrel collection content no longer matches its authored semantic digest.");
  }
  const header = {
    ruleset: "v2",
    rulesetVersion: v2CurrentRulesetVersion,
    scenarioId: KESTREL_HQ_BELIEF_SCENARIO_ID,
    contentVersion,
  } as const;
  const identity: V2Identity = {
    ...header,
    contentDigest: digest({
      tag: "kestrel-content-v1", ...header, beliefDigest, collectionDigest,
      agenda: kestrelAgendaContent, briefCopy: kestrelBriefCopy, story: kestrelStory, reassurance,
    }),
  };
  if (expectedIdentity !== undefined && canonicalV2Json(v2IdentitySchema.parse(expectedIdentity)) !== canonicalV2Json(identity)) {
    throw new Error("Kestrel identity does not match the trusted campaign content.");
  }
  const bundle = Object.freeze({
    identity: freezeData(identity),
    story: freezeData(kestrelStory),
    collectionDigest,
    recommendation: Object.freeze({
      agenda: freezeData(structuredClone(kestrelAgendaContent)),
      definitions: readOnlyMap(new Map(kestrelHqBeliefModelV1.definitions.map((definition) => [definition.definitionId, freezeData(structuredClone(definition))]))),
      beliefDigest,
      collection: freezeData(structuredClone(kestrelCollectionModel)),
      reassurance,
    }),
  });
  resolvedBundles.add(bundle);
  return bundle;
}

export function isResolvedKestrelContent(value: unknown): value is ReturnType<typeof resolveKestrelContent> {
  return typeof value === "object" && value !== null && resolvedBundles.has(value);
}
