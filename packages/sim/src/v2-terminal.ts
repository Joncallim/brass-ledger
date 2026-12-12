import {
  v2AttributionSourceUseSchema,
  type V2CampaignRecords, type V2CrisisFamily, type V2HqBeliefSnapshot,
  type V2RavellanAction, type V2TerminalResult, type V2TerminalRoute,
} from "@brass-ledger/shared";
import type { V2VerifiedProjectionContext } from "./v2-hq-verified-context";

export type V2TerminalIntel = Pick<V2HqBeliefSnapshot, "warning" | "publicCaseBasis">;
export type V2TerminalIntelProvider = (context: V2VerifiedProjectionContext) => V2TerminalIntel;

export function v2CrisisFamily(action: V2RavellanAction): V2CrisisFamily {
  switch (action) {
    case "attempt_seizure": return "seizure-underway";
    case "threshold_challenge": return "threshold-confrontation";
    case "abort_and_pressure": return "pressure-receding";
    default: throw new Error("The confrontation requires the terminal Ravellan decision.");
  }
}

function terminalFacts(state: V2CampaignRecords, crisis: V2CrisisFamily, intel: V2TerminalIntel) {
  const seizure = crisis === "seizure-underway";
  const threshold = crisis === "threshold-confrontation";
  const prepared = state.beaconPreparation === "prepared";
  const controlled = state.beaconExposure !== "open";
  const access = state.partnerConsent !== "withdrawn";
  const alliance = access && (state.partnerAuthority === "joint" || state.partnerAuthority === "concession");
  const cooperative = state.partnerConsent === "cooperative";
  const quietClean = prepared && controlled && intel.warning.state === "usable";
  const quietLate = prepared && state.reserveCondition === "usable" && !quietClean;
  const credible = prepared || controlled;
  const jointBase = alliance && state.reserveCondition !== "brittle" && credible;
  const emergencyHolds = state.reserveCondition !== "brittle" || prepared;
  const basis = intel.publicCaseBasis;
  const source = state.attributionSourceUse.state === "unspent" && basis.state === "credible-source-sensitive"
    ? v2AttributionSourceUseSchema.safeParse({
      state: "used", usedAtCycle: 6, direction: basis.direction,
      supportingEvidenceInstanceIds: basis.supportingInstanceIds,
      supportingCorroborationGroupIds: basis.supportingCorroborationGroupIds,
    }) : null;
  const quiet = !seizure || quietClean || (quietLate && !jointBase);
  const joint = (seizure || threshold) && alliance && state.reserveCondition !== "brittle"
    && (!seizure || credible) && !(cooperative && (seizure ? quietClean : credible));
  const expose = source?.success === true && access && (seizure ? prepared && controlled && !(quietClean && cooperative)
    : threshold ? !cooperative || !credible : !cooperative);
  const emergency = seizure && !quiet && !joint && (emergencyHolds || !expose);
  const routes: V2TerminalRoute[] = [];
  if (quiet) routes.push("quiet-denial");
  if (joint) routes.push("joint-visible-denial");
  if (emergency) routes.push("emergency-mobilisation");
  if (expose) routes.push("hold-and-expose");
  return { routes, seizure, threshold, quietClean, credible, alliance, emergencyHolds, sourceUse: source?.success ? source.data : null };
}

export function getV2TerminalRoutes(state: V2CampaignRecords, crisis: V2CrisisFamily, intel: V2TerminalIntel): readonly V2TerminalRoute[] {
  return terminalFacts(state, crisis, intel).routes;
}

export function getV2TerminalOffers(state: V2CampaignRecords, crisis: V2CrisisFamily, intel: V2TerminalIntel) {
  const facts = terminalFacts(state, crisis, intel);
  return facts.routes.map((route) => {
    switch (route) {
      case "quiet-denial":
        return { route, term: facts.seizure && !facts.quietClean ? "late-reaction"
          : facts.threshold && !facts.credible ? "exposed-threshold" : "prepared-position" } as const;
      case "joint-visible-denial": return { route, term: "joint-reserve" } as const;
      case "hold-and-expose": return { route, term: "expose-source" } as const;
      case "emergency-mobilisation": return { route, term: facts.emergencyHolds ? "emergency-hold" : "best-effort" } as const;
    }
  });
}

const worsenReserve = (reserve: V2CampaignRecords["reserveCondition"]) => reserve === "usable" ? "strained" : "brittle";
const improvePartner = (p: V2CampaignRecords["partnerConsent"]) => p === "conditional" ? "uneasy" : p === "uneasy" ? "cooperative" : p;
const worsenPartner = (p: V2CampaignRecords["partnerConsent"]) => p === "cooperative" ? "uneasy" : p === "uneasy" ? "conditional" : "withdrawn";

export function resolveV2TerminalRoute(
  before: V2CampaignRecords, crisis: V2CrisisFamily, intel: V2TerminalIntel, route: V2TerminalRoute,
): { campaign: V2CampaignRecords; terminal: V2TerminalResult } {
  const facts = terminalFacts(before, crisis, intel);
  if (!facts.routes.includes(route)) throw new Error("That final response is unavailable in the current position.");
  const campaign = { ...before };
  const severeCosts: V2TerminalResult["severeCosts"] = [];
  let beaconHeld = true;
  switch (route) {
    case "quiet-denial":
      if (facts.seizure && !facts.quietClean) {
        campaign.reserveCondition = worsenReserve(before.reserveCondition);
        severeCosts.push("late-reaction");
      } else if (facts.threshold && !facts.credible) campaign.partnerConsent = worsenPartner(before.partnerConsent);
      break;
    case "joint-visible-denial":
      campaign.reserveCondition = worsenReserve(before.reserveCondition);
      campaign.partnerConsent = improvePartner(before.partnerConsent);
      if (facts.threshold && (campaign.reserveCondition === "brittle" || before.partnerAuthority === "concession")) severeCosts.push("overreaction");
      break;
    case "emergency-mobilisation":
      beaconHeld = facts.emergencyHolds;
      if (beaconHeld) {
        campaign.reserveCondition = worsenReserve(before.reserveCondition);
        severeCosts.push("emergency-surge");
        if (!facts.alliance) campaign.partnerConsent = worsenPartner(before.partnerConsent);
      }
      break;
    case "hold-and-expose":
      if (facts.sourceUse === null) throw new Error("The public claim lacks its required corroboration.");
      campaign.attributionSourceUse = facts.sourceUse;
      campaign.partnerConsent = improvePartner(before.partnerConsent);
      break;
  }
  if (campaign.reserveCondition === "brittle") severeCosts.push("reserve-brittle");
  if (campaign.consultationPromise === "breached") severeCosts.push("promise-breached");
  if (campaign.politicalConcession === "active") severeCosts.push("concession-active");
  if (campaign.liaisonObligation === "breached") severeCosts.push("liaison-breached");
  if (campaign.attributionSourceUse.state === "used") severeCosts.push("attribution-source-exposed");
  const partnerAccess = campaign.partnerConsent !== "withdrawn";
  const classification = !beaconHeld ? "operational-defeat" : !partnerAccess ? "political-defeat"
    : severeCosts.length > 0 ? "costly-success" : "strategic-success";
  return { campaign, terminal: { beaconHeld, partnerAccess, classification, severeCosts } };
}
