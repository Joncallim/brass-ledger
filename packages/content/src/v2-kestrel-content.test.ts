import assert from "node:assert/strict";
import test from "node:test";
import { kestrelCollectionModelDigest } from "./v2-kestrel-collection";
import { kestrelHqBeliefModelDigest } from "./v2-kestrel-hq-belief";
import { resolveKestrelContent } from "./v2-kestrel-content";

test("Kestrel resolves the exact authored evidence and collection bundles for trusted identity", () => {
  const { identity, recommendation, collectionDigest } = resolveKestrelContent("repair-only");
  assert.equal(recommendation.definitions.size, 19);
  assert.equal(recommendation.beliefDigest, kestrelHqBeliefModelDigest());
  assert.equal(collectionDigest, kestrelCollectionModelDigest);
  assert.deepEqual(resolveKestrelContent("repair-only", identity).identity, identity);
  assert.throws(() => resolveKestrelContent("accessible", identity), /does not match/);
  assert.throws(() => resolveKestrelContent("repair-only", { ...identity, contentDigest: "0".repeat(64) }), /does not match/);
  assert.throws(() => resolveKestrelContent("unresolved" as never), /explicit reassurance policy/);
});

test("resolved semantic content cannot change while keeping its identity", () => {
  const resolved = resolveKestrelContent("accessible");
  assert.equal("set" in resolved.recommendation.definitions, false);
  const first = resolved.recommendation.definitions.values().next().value!;
  assert.throws(() => Object.assign(first, { implication: "ambiguous" }), TypeError);
  assert.throws(() => Object.assign(resolved.recommendation.agenda[1][0]!.courses[0]!, { style: undefined }), TypeError);
  resolved.recommendation.definitions.forEach((_value, _key, definitions) => assert.equal("set" in definitions, false));
  assert.deepEqual(resolveKestrelContent("accessible", resolved.identity).identity, resolved.identity);
});


test("the accepted campaign offers C3 reassurance to a cooperative ally", () => {
  const approved = resolveKestrelContent();
  assert.equal(approved.recommendation.reassurance, "accessible");
  assert.deepEqual(approved.identity, resolveKestrelContent("accessible").identity);
  assert.notEqual(approved.identity.contentDigest, resolveKestrelContent("repair-only").identity.contentDigest);
});
