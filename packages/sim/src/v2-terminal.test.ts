import assert from "node:assert/strict";
import test from "node:test";
import { type V2CampaignRecords, v2OpeningCampaignRecords } from "@brass-ledger/shared";
import { getV2TerminalRoutes, resolveV2TerminalRoute, type V2TerminalIntel } from "./v2-terminal";

const none: V2TerminalIntel = {
  warning: { state: "none", basisEvidenceInstanceId: null },
  publicCaseBasis: { state: "none", direction: null, supportingInstanceIds: [], supportingCorroborationGroupIds: [] },
};
const warning: V2TerminalIntel = { ...none, warning: { state: "usable", basisEvidenceInstanceId: "recent-report" } };
const prepared: V2CampaignRecords = { ...v2OpeningCampaignRecords, beaconPreparation: "prepared" };
const joint: V2CampaignRecords = { ...prepared, partnerConsent: "uneasy", partnerAuthority: "joint" };

test("terminal pruning distinguishes direct warning, authority and a best-effort response", () => {
  assert.deepEqual(getV2TerminalRoutes(prepared, "seizure-underway", warning), ["quiet-denial"]);
  assert.deepEqual(getV2TerminalRoutes(joint, "seizure-underway", none), ["joint-visible-denial"]);
  assert.deepEqual(getV2TerminalRoutes(joint, "seizure-underway", warning), ["quiet-denial", "joint-visible-denial"]);
  const noDefence = { ...v2OpeningCampaignRecords, beaconExposure: "open", reserveCondition: "brittle" } as const;
  assert.deepEqual(getV2TerminalRoutes(noDefence, "seizure-underway", none), ["emergency-mobilisation"]);
  assert.equal(resolveV2TerminalRoute(noDefence, "seizure-underway", none, "emergency-mobilisation").terminal.classification, "operational-defeat");
  const withoutAccess = { ...prepared, partnerConsent: "withdrawn" } as const;
  assert.equal(resolveV2TerminalRoute(withoutAccess, "pressure-receding", none, "quiet-denial").terminal.classification, "political-defeat");
  assert.equal(resolveV2TerminalRoute(prepared, "seizure-underway", none, "quiet-denial").terminal.classification, "costly-success");
  assert.equal(resolveV2TerminalRoute(prepared, "seizure-underway", warning, "quiet-denial").terminal.classification, "strategic-success");
});

test("Hold And Expose consumes the exact current claim once and claim direction does not change physical legality", () => {
  for (const direction of ["coercion", "preparation"] as const) {
    const intel: V2TerminalIntel = { ...none, publicCaseBasis: { state: "credible-source-sensitive", direction,
      supportingInstanceIds: ["first", "second"], supportingCorroborationGroupIds: ["physical-staging", "operational-sequence"] } };
    const state = { ...prepared, partnerConsent: "uneasy", reserveCondition: "brittle" } as const;
    assert.deepEqual(getV2TerminalRoutes(state, "seizure-underway", intel), ["emergency-mobilisation", "hold-and-expose"]);
    const result = resolveV2TerminalRoute(state, "seizure-underway", intel, "hold-and-expose");
    assert.deepEqual(result.campaign.attributionSourceUse, { state: "used", direction, usedAtCycle: 6,
      supportingEvidenceInstanceIds: ["first", "second"], supportingCorroborationGroupIds: ["physical-staging", "operational-sequence"] });
    assert.ok(!getV2TerminalRoutes(result.campaign, "seizure-underway", intel).includes("hold-and-expose"));
  }
});

test("two groups with the same evidence instance cannot support Hold And Expose", () => {
  const duplicate: V2TerminalIntel = { ...none, publicCaseBasis: {
    state: "credible-source-sensitive", direction: "preparation",
    supportingInstanceIds: ["same", "same"], supportingCorroborationGroupIds: ["physical-staging", "operational-sequence"],
  } };
  assert.ok(!getV2TerminalRoutes(joint, "pressure-receding", duplicate).includes("hold-and-expose"));
});
