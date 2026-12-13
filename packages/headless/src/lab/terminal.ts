// Offline only. Contract 27A includes unreachable states deliberately. Never expose
// this oracle (including the outcomes of unchosen routes) to a player or to HQ.
import assert from "node:assert/strict";
import {
  v2AttributionSourceUseSchema, v2BeaconExposureSchema, v2BeaconPreparationSchema, v2OpeningCampaignRecords,
  v2PartnerConsentSchema, v2ReserveConditionSchema, v2TerminalRouteSchema,
  type V2CampaignRecords, type V2CrisisFamily, type V2TerminalResult, type V2TerminalRoute,
} from "@brass-ledger/shared";
import { getV2TerminalRoutes, resolveV2TerminalRoute, type V2TerminalIntel } from "@brass-ledger/sim";

export type Outcome = ReturnType<typeof resolveV2TerminalRoute>;
export type Dictionary = Record<string, number>;
export function count(table: Dictionary, key: string, n = 1) {
  table[key] = (table[key] ?? 0) + n;
}

const classes = ["strategic-success", "costly-success", "political-defeat", "operational-defeat"] as const;
const consent = v2PartnerConsentSchema.options;
const readiness = v2ReserveConditionSchema.options;
const crises = ["seizure-underway", "threshold-confrontation", "pressure-receding"] as const;

// The ordinal axes run best to worst. Broken commitments are separate severe
// flags. A different severe flag cannot compensate for another one.
export function noWorse(a: Outcome, b: Outcome): boolean {
  return (a.terminal.beaconHeld || !b.terminal.beaconHeld)
    && (a.terminal.partnerAccess || !b.terminal.partnerAccess)
    && consent.indexOf(a.campaign.partnerConsent) <= consent.indexOf(b.campaign.partnerConsent)
    && readiness.indexOf(a.campaign.reserveCondition) <= readiness.indexOf(b.campaign.reserveCondition)
    && classes.indexOf(a.terminal.classification) <= classes.indexOf(b.terminal.classification)
    && a.terminal.severeCosts.every((cost) => b.terminal.severeCosts.includes(cost));
}

export function dominates(a: Outcome, b: Outcome): boolean {
  return noWorse(a, b) && !noWorse(b, a);
}

export function outcomeKey({ campaign: s, terminal: t }: Outcome) {
  return [t.beaconHeld, t.partnerAccess, s.partnerConsent, s.reserveCondition, t.classification,
    ...[...t.severeCosts].sort()].join("/");
}

export function routeSet(routes: readonly V2TerminalRoute[]): string {
  return routes.map((r) => r.split("-")[0]!).sort().join("+");
}

function intelFixture(warning: boolean, direction: "preparation" | "coercion" | null): V2TerminalIntel {
  return {
    warning: warning ? { state: "usable", basisEvidenceInstanceId: "movement" }
      : { state: "none", basisEvidenceInstanceId: null },
    publicCaseBasis: direction ? {
      state: "credible-source-sensitive", direction,
      supportingInstanceIds: [direction + "-one", direction + "-two"],
      supportingCorroborationGroupIds: ["physical-staging", "operational-sequence"],
    } : { state: "none", direction: null, supportingInstanceIds: [], supportingCorroborationGroupIds: [] },
  };
}

/**
 * Independent 27 reference, expressed as a crisis decision table. This is
 * comparison data for the lab, never a route provider or an opening strategy.
 */
function expectedResponses(s: V2CampaignRecords, crisis: V2CrisisFamily, intel: V2TerminalIntel) {
  const staffed = s.reserveCondition !== "brittle";
  const allied = s.partnerConsent !== "withdrawn";
  const authority = allied && ["joint", "concession"].includes(s.partnerAuthority);
  const disclose = allied && s.attributionSourceUse.state === "unspent"
    && intel.publicCaseBasis.state === "credible-source-sensitive";
  const room = s.partnerConsent !== "cooperative";
  const prepared = s.beaconPreparation === "prepared";
  const covered = s.beaconExposure !== "open";
  const early = prepared && covered && intel.warning.state === "usable";
  const emergency = staffed || prepared;
  const offers = new Map<V2TerminalRoute, Outcome>();
  function offer(route: V2TerminalRoute, reserve: boolean, partnerSteps: number, ...flags: V2TerminalResult["severeCosts"]) {
    const beaconHeld = route !== "emergency-mobilisation" || emergency;
    const reserveCondition = readiness[Math.min(2, readiness.indexOf(s.reserveCondition) + Number(reserve))]!;
    const partnerConsent = consent[Math.max(0, Math.min(3, consent.indexOf(s.partnerConsent) + partnerSteps))]!;
    const partnerAccess = partnerConsent !== "withdrawn";
    const campaign = { ...s, partnerConsent, reserveCondition };
    if (route === "hold-and-expose") {
      const current = intel.publicCaseBasis;
      assert.equal(current.state, "credible-source-sensitive");
      campaign.attributionSourceUse = v2AttributionSourceUseSchema.parse({
        state: "used", direction: current.direction, usedAtCycle: 6,
        supportingEvidenceInstanceIds: current.supportingInstanceIds,
        supportingCorroborationGroupIds: current.supportingCorroborationGroupIds,
      });
    }
    if (route === "joint-visible-denial" && crisis === "threshold-confrontation"
      && (s.partnerAuthority === "concession" || reserveCondition === "brittle")) flags.push("overreaction");
    if (reserveCondition === "brittle") flags.push("reserve-brittle");
    if (s.politicalConcession === "active") flags.push("concession-active");
    if (s.consultationPromise === "breached") flags.push("promise-breached");
    if (s.liaisonObligation === "breached") flags.push("liaison-breached");
    if (campaign.attributionSourceUse.state === "used") flags.push("attribution-source-exposed");
    offers.set(route, { campaign, terminal: {
      beaconHeld, partnerAccess, severeCosts: flags.sort(),
      classification: !beaconHeld ? "operational-defeat" : !partnerAccess ? "political-defeat"
        : flags.length ? "costly-success" : "strategic-success",
    } });
  }

  switch (crisis) {
    case "pressure-receding":
      offer("quiet-denial", false, 0);
      if (disclose && room) offer("hold-and-expose", false, -1);
      break;
    case "threshold-confrontation": {
      const secure = prepared || covered;
      offer("quiet-denial", false, secure ? 0 : 1);
      if (!secure || room) {
        if (authority && staffed) offer("joint-visible-denial", true, -1);
        if (disclose) offer("hold-and-expose", false, -1);
      }
      break;
    }
    case "seizure-underway":
      if (early) offer("quiet-denial", false, 0);
      if (!early || room) {
        if (authority && staffed && (prepared || covered)) offer("joint-visible-denial", true, -1);
        else if (!early && prepared && s.reserveCondition === "usable") offer("quiet-denial", true, 0, "late-reaction");
        if (disclose && prepared && covered) offer("hold-and-expose", false, -1);
      }
      if (!offers.has("quiet-denial") && !offers.has("joint-visible-denial")) {
        if (emergency) offer("emergency-mobilisation", true, authority ? 0 : 1, "emergency-surge");
        else if (!offers.size) offer("emergency-mobilisation", false, 0);
      }
      break;
  }
  return offers;
}

const authority = { getV2TerminalRoutes, resolveV2TerminalRoute };
export function checkTerminal(s: V2CampaignRecords, crisis: V2CrisisFamily, intel: V2TerminalIntel, simulation = authority) {
  const reference = expectedResponses(s, crisis, intel);
  const routes = simulation.getV2TerminalRoutes(s, crisis, intel);
  assert.ok(routes.length, "An empty final menu strands the commander.");
  assert.deepEqual([...routes].sort(), [...reference.keys()].sort(), "Route eligibility differs from contract 27.");
  const outcomes = new Map<V2TerminalRoute, Outcome>();
  for (const route of routes) {
    const result = simulation.resolveV2TerminalRoute(s, crisis, intel, route);
    assert.deepEqual({ ...result, terminal: { ...result.terminal, severeCosts: [...result.terminal.severeCosts].sort() } },
      reference.get(route), "Post-order state, source basis or classification differs from contract 27.");
    for (const alternative of outcomes.values()) {
      assert.ok(!dominates(result, alternative) && !dominates(alternative, result), "A displayed final response is strictly dominated.");
    }
    outcomes.set(route, result);
  }
  return outcomes;
}

export function auditTerminal() {
  const menus: Dictionary = {};
  const perCrisis: Record<string, Dictionary> = {};
  const classesByRoute = Object.fromEntries(v2TerminalRouteSchema.options.map((route) => [route, classes.map(() => 0)]));
  let states = 0, directionPairs = 0, comparisons = 0, responses = 0;
  for (const crisis of crises)
  for (const beaconExposure of v2BeaconExposureSchema.options)
  for (const beaconPreparation of v2BeaconPreparationSchema.options)
  for (const reserveCondition of readiness)
  for (const partnerConsent of consent)
  for (const partnerAuthority of ["none", "joint", "unilateral", "concession"] as const)
  for (const warning of [true, false])
  // Two independent 27A axes. A prior breach represents a severe history and
  // an outstanding liaison commitment remains unresolved (25 §13) without
  // a second automatic severe charge. Concession authority carries its cost.
  for (const liaisonObligation of ["fulfilled", "active"] as const)
  for (const consultationPromise of ["honoured", "breached"] as const) {
    const campaign: V2CampaignRecords = {
      ...v2OpeningCampaignRecords, beaconExposure, beaconPreparation, reserveCondition,
      partnerConsent, partnerAuthority, liaisonObligation, consultationPromise,
      politicalConcession: partnerAuthority === "concession" ? "active" : "none",
    };
    let preparationOutcomes: string[] = [];
    for (const direction of [null, "preparation", "coercion"] as const) {
      const results = checkTerminal(campaign, crisis, intelFixture(warning, direction));
      const shape = routeSet([...results.keys()]);
      count(menus, shape);
      count(perCrisis[crisis] ??= {}, shape);
      states++;
      responses += results.size;
      comparisons += results.size * (results.size - 1) / 2;
      const physical: string[] = [];
      for (const [route, result] of results) {
        classesByRoute[route]![classes.indexOf(result.terminal.classification)]!++;
        physical.push(route + "/" + outcomeKey(result));
      }
      if (direction === "preparation") preparationOutcomes = physical;
      if (direction === "coercion") {
        assert.deepEqual(physical, preparationOutcomes, "The direction of the claim changed physical feasibility.");
        directionPairs++;
      }
    }
  }
  return { states, menus, perCrisis, classOrder: classes, classesByRoute, responses, comparisons, directionPairs };
}
