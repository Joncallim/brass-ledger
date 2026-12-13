import assert from "node:assert/strict";
import test from "node:test";
import { type V2CampaignRecords, v2OpeningCampaignRecords } from "@brass-ledger/shared";
import { getV2TerminalContext, getV2TerminalOffers, getV2TerminalRoutes, resolveV2TerminalRoute, type V2TerminalIntel } from "./v2-terminal";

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

test("coordination explains the actual joint option across every terminal defence and partner position", () => {
  for (const crisis of ["seizure-underway", "threshold-confrontation", "pressure-receding"] as const)
  for (const partnerAuthority of ["none", "unilateral", "joint", "concession"] as const)
  for (const partnerConsent of ["cooperative", "uneasy", "conditional", "withdrawn"] as const)
  for (const reserveCondition of ["usable", "strained", "brittle"] as const)
  for (const beaconExposure of ["contained", "thin", "open"] as const)
  for (const beaconPreparation of ["routine", "prepared"] as const)
  for (const intel of [none, warning]) {
    const state = { ...v2OpeningCampaignRecords, partnerAuthority, partnerConsent, reserveCondition, beaconExposure, beaconPreparation };
    const { coordination } = getV2TerminalContext(state, crisis, intel);
    const offered = getV2TerminalOffers(state, crisis, intel).some(({ route }) => route === "joint-visible-denial");
    assert.equal(coordination === "joint" || coordination === "concession", offered);
    if (partnerConsent === "withdrawn") assert.equal(coordination, "withdrawn");
    else if (partnerAuthority === "none" || partnerAuthority === "unilateral") assert.equal(coordination, "unavailable");
    else if (reserveCondition === "brittle") assert.equal(coordination, "brittle");
    else if (crisis === "pressure-receding") assert.equal(coordination, "receding");
    else if (crisis === "seizure-underway" && beaconExposure === "open" && beaconPreparation === "routine") {
      assert.equal(coordination, "exposed");
    } else {
      const adequate = crisis === "threshold-confrontation"
        ? beaconExposure !== "open" || beaconPreparation === "prepared"
        : beaconExposure !== "open" && beaconPreparation === "prepared" && intel.warning.state === "usable";
      assert.equal(coordination, partnerConsent === "cooperative" && adequate ? "unneeded" : partnerAuthority);
    }
  }
});

test("the threshold offer discloses overreaction for a concession or an exhausted reserve, without counting inherited costs twice", () => {
  const crisis = "threshold-confrontation";
  const paid: V2CampaignRecords = { ...joint, partnerAuthority: "concession", politicalConcession: "active" };
  const offers = getV2TerminalOffers(paid, crisis, none);
  assert.deepEqual(getV2TerminalContext(paid, crisis, none), {
    position: "prepared", coordination: "concession", source: "unsupported",
  });
  assert.deepEqual(offers, [
    { route: "quiet-denial", term: "prepared-position", addedCosts: [], partnerEffect: "unchanged", reserveEffect: "unchanged" },
    { route: "joint-visible-denial", term: "joint-reserve", addedCosts: ["overreaction"], partnerEffect: "improve", reserveEffect: "worsen" },
  ]);
  const committed = resolveV2TerminalRoute(paid, crisis, none, "joint-visible-denial");
  assert.deepEqual(committed.terminal.severeCosts, ["overreaction", "concession-active"]);
  assert.deepEqual(getV2TerminalOffers({ ...joint, reserveCondition: "strained" }, crisis, none)[1]!.addedCosts,
    ["overreaction", "reserve-brittle"]);
  assert.deepEqual(getV2TerminalOffers(joint, crisis, none)[1]!.addedCosts, []);
  assert.deepEqual(getV2TerminalOffers(paid, "seizure-underway", warning)[1]!.addedCosts, []);
  assert.doesNotMatch(JSON.stringify(offers), /classification|beaconHeld|partnerAccess|supporting|priority/);
});

test("only known constraints and incremental costs appear with the final responses", () => {
  const crisis = "seizure-underway";
  const intel: V2TerminalIntel = { ...none, publicCaseBasis: {
    state: "credible-source-sensitive", direction: "preparation",
    supportingInstanceIds: ["private-a", "private-b"], supportingCorroborationGroupIds: ["physical-staging", "operational-sequence"],
  } };
  const fragile = { ...joint, reserveCondition: "brittle" } as const;
  const context = getV2TerminalContext(fragile, crisis, intel);
  assert.deepEqual(context, { position: "unprepared", coordination: "brittle", source: "available" });
  const offers = getV2TerminalOffers(fragile, crisis, intel);
  assert.deepEqual(offers, [
    { route: "emergency-mobilisation", term: "emergency-hold", addedCosts: ["emergency-surge"], partnerEffect: "unchanged", reserveEffect: "unchanged" },
    { route: "hold-and-expose", term: "expose-source", addedCosts: ["attribution-source-exposed"], partnerEffect: "improve", reserveEffect: "unchanged" },
  ]);
  assert.doesNotMatch(JSON.stringify({ offers, context }), /private-|physical-staging|operational-sequence|quiet-denial|joint-visible-denial/);
  const spent = resolveV2TerminalRoute(fragile, crisis, intel, "hold-and-expose").campaign;
  assert.equal(getV2TerminalContext(spent, crisis, intel).source, "used");
  assert.equal(getV2TerminalContext(prepared, crisis, none).position, "late");
  assert.equal(getV2TerminalContext(prepared, crisis, warning).position, "clean");
  assert.equal(getV2TerminalContext(prepared, "pressure-receding", intel).source, "unneeded");
  assert.equal(getV2TerminalContext({ ...prepared, partnerConsent: "withdrawn" }, crisis, intel).source, "inadequate");
  assert.equal(getV2TerminalOffers({ ...prepared, reserveCondition: "strained" }, crisis, none)[0]!.partnerEffect, "worsen");
});
