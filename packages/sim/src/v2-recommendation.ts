import type {
  V2AgendaIssue, V2CollectionModel, V2EvidenceDefinition, V2HqBeliefSnapshot,
  V2KestrelAgendaContent, V2KestrelReassurancePolicy, V2StaffAdvice, V2StaffCourse, V2StaffIssue, V2StaffReason, V2StandingIntent,
} from "@brass-ledger/shared";
import { deriveV2BaseHqBeliefAtCycle } from "./v2-hq-belief";
import { getV2AgendaPublicState, type V2AgendaPublicState, type V2VerifiedProjectionContext } from "./v2-hq-verified-context";
import { quietReinforceBeaconReserveDelta } from "./v2-consequences";
import type { V2TrustedAgendaProvider } from "./v2";

export type V2KestrelRecommendationContent = Readonly<{
  agenda: V2KestrelAgendaContent;
  definitions: ReadonlyMap<string, V2EvidenceDefinition>;
  beliefDigest: string;
  collection: V2CollectionModel;
  /** Contract 36 requires material relevance; this policy must be supplied by scenario content. */
  reassurance: V2KestrelReassurancePolicy;
}>;

type Chosen = { order: V2StaffCourse; reasons: V2StaffReason[] };

function recommend(
  issue: V2StaffIssue,
  intent: V2StandingIntent,
  applicable: (course: V2StaffCourse) => boolean,
  professionalOrder: readonly string[],
  keepsCommitment?: (course: V2StaffCourse) => boolean,
): Chosen {
  let remaining = issue.courses.filter((course) => !course.requiresIntervention && applicable(course));
  if (remaining.length === 0) throw new Error(`No recommendation-applicable course for ${issue.id}.`);
  const reasons: V2StaffReason[] = [];
  function prefer(predicate: (course: V2StaffCourse) => boolean, reason: V2StaffReason) {
    const preferred = remaining.filter(predicate);
    if (preferred.length > 0 && preferred.length < remaining.length) {
      remaining = preferred;
      reasons.push(reason);
    }
  }
  const withinBoundary = (course: V2StaffCourse) => !course.crossesBoundary?.includes(intent.redLine);
  if (remaining.every((course) => !withinBoundary(course))) reasons.push({ kind: "no-clean-option", value: intent.redLine });
  else prefer(withinBoundary, { kind: "boundary", value: intent.redLine });
  prefer((course) => course.supports?.includes(intent.mainPriority) ?? false, { kind: "priority", value: intent.mainPriority });
  prefer((course) => course.style === intent.defaultStyle, { kind: "style", value: intent.defaultStyle });
  prefer((course) => course.costs?.includes(intent.toleratedCost) ?? false, { kind: "tolerated-cost", value: intent.toleratedCost });
  if (keepsCommitment) prefer(keepsCommitment, { kind: "commitment" });
  if (remaining.length === 1) return { order: remaining[0]!, reasons: reasons.length === 0 ? [{ kind: "staff-baseline" }] : reasons };
  if (remaining.some((course) => !professionalOrder.includes(course.id))) {
    throw new Error(`Missing authored professional tie for ${issue.id}.`);
  }
  const order = professionalOrder.map((id) => remaining.find((course) => course.id === id)).find((course) => course !== undefined);
  if (!order) throw new Error(`Missing recommendation for ${issue.id}.`);
  return { order, reasons: [...reasons, { kind: "professional-tie" }] };
}

type AdviceResult = {
  agenda: V2AgendaIssue[];
  advice: V2StaffAdvice[];
  attributionClaim: "preparation" | "coercion" | null;
};

const always = () => true;

/** Bounded #98 policy. The input contains public campaign facts and only the three authorised HQ products. */
export function recommendKestrelFromPublicState(
  state: V2AgendaPublicState,
  intelligence: Pick<V2HqBeliefSnapshot, "assessment" | "warning" | "publicCaseBasis">,
  content: V2KestrelRecommendationContent,
): AdviceResult {
  const { cycle, standingIntent: intent, campaign } = state;
  if (cycle !== 1 && cycle !== 2 && cycle !== 3 && cycle !== 4 && cycle !== 5) {
    throw new Error("Staff issues are only defined for cycles 1–5.");
  }
  const rapid = campaign.consultationPromise === "active";
  const accessible = campaign.partnerConsent !== "withdrawn";
  const brittle = campaign.reserveCondition === "brittle";
  const { publicCaseBasis } = intelligence;
  const claim = cycle === 5 && campaign.attributionSourceState === "unspent" && publicCaseBasis.state === "credible-source-sensitive"
    && publicCaseBasis.supportingInstanceIds.length === 2 && new Set(publicCaseBasis.supportingCorroborationGroupIds).size === 2
    ? publicCaseBasis.direction : null;
  const reassurance = campaign.partnerConsent === "uneasy" || campaign.partnerConsent === "conditional"
    || (content.reassurance === "accessible" && accessible);
  const issues = content.agenda[cycle].filter((issue) => {
    switch (issue.id) {
      case "c2-lattice-investment": return campaign.latticeInvestment.state === "on-track" && campaign.latticeInvestment.protectedThroughCycle === 1;
      case "c3-lattice-investment": return campaign.latticeInvestment.state === "on-track" && campaign.latticeInvestment.protectedThroughCycle === 2;
      case "c3-partner-reassurance": return reassurance;
      case "c4-partner-liaison": return campaign.latticeInvestment.state === "unreachable";
      case "c5-attribution": return claim !== null;
      default: return true;
    }
  }).map((issue) => issue.id === "c2-public-posture" && !accessible
    ? { ...issue, courses: issue.courses.filter(({ id }) => id !== "joint-non-attributive-warning") }
    : issue);
  const decisions = new Map<string, Chosen>();
  const required = (id: string) => {
    const issue = issues.find((entry) => entry.id === id);
    if (!issue) throw new Error(`Missing authored Kestrel issue ${id}.`);
    return issue;
  };
  const select = (issue: V2StaffIssue, options: {
    eligible?: (course: V2StaffCourse) => boolean;
    tie?: readonly string[];
    commitment?: (course: V2StaffCourse) => boolean;
  } = {}) => {
    const choice = recommend(issue, intent, options.eligible ?? always, options.tie ?? issue.professionalOrder, options.commitment);
    decisions.set(issue.id, choice);
    return choice;
  };
  if (cycle === 2) {
    const posture = select(required("c2-public-posture"), {
      commitment: rapid ? ({ id }) => id !== "public-accusation" : undefined,
    });
    const coordinated = rapid && posture.order.id === "joint-non-attributive-warning";
    const shipping = required("c2-shipping-response");
    const courses = shipping.courses.map((course): V2StaffCourse => {
      if (coordinated) return course;
      if (course.id === "quiet-escort" && rapid) return { ...course, supports: ["partner-cooperation"] };
      if (course.id === "visible-patrol-surge") return {
        ...course, crossesBoundary: ["reserve-readiness", "partner-consultation"], costs: ["reserve-strain", "political-friction"],
      };
      return course;
    });
    const shippingChoice = select({ ...shipping, courses }, {
      commitment: rapid && !coordinated ? ({ id }) => id !== "visible-patrol-surge" : undefined,
    });
    if (rapid && !coordinated && shippingChoice.order.id === "visible-patrol-surge") {
      shippingChoice.reasons.push({ kind: "commitment-breach", value: "consultation-promise" });
    }
  }
  if (cycle === 4) {
    const choice = select(required("c4-exploit-lull"), {
      tie: brittle ? ["recover-reserve", "prepare-beacon-quietly", "press-visible-advantage"] : undefined,
      commitment: rapid ? ({ id }) => id !== "press-visible-advantage" : undefined,
    });
    if (rapid && choice.order.id === "press-visible-advantage") {
      choice.reasons.push({ kind: "commitment-breach", value: "consultation-promise" });
    }
  }
  if (cycle === 5) {
    const beacon = required("c5-beacon-posture");
    const chargeQuiet = quietReinforceBeaconReserveDelta(campaign.beaconPreparation) !== 0;
    const warning = intelligence.warning.state === "usable";
    const beaconTie = warning || intelligence.assessment.direction === "preparation"
      ? ["quiet-reinforce-beacon", "visible-reinforce-beacon", "hold-beacon-posture"]
      : beacon.professionalOrder;
    const beaconCourses = beacon.courses.map((course): V2StaffCourse => course.id === "quiet-reinforce-beacon" && chargeQuiet
      ? { ...course, crossesBoundary: ["reserve-readiness"], costs: ["reserve-strain"] }
      : course);
    const beaconIssue = { ...beacon, courses: beaconCourses };
    let preliminary = select(beaconIssue, { tie: beaconTie });
    select(required("c5-reserve-decision"), { tie: brittle ? ["emergency-consolidation", "keep-reserve-forward"] : undefined });
    const authority = required("c5-partner-authority");
    const immediate = ({ id }: V2StaffCourse) => id !== "honour-consultation" || (rapid && accessible);
    if (preliminary.order.id === "visible-reinforce-beacon") {
      const available = authority.courses.filter(immediate);
      const protectedPartner = intent.redLine === "partner-consultation";
      if (available.length === 0 || (protectedPartner && available.every(({ id }) => id === "act-then-inform"))) {
        preliminary = select(beaconIssue, { tie: beaconTie, eligible: ({ id }) => id !== "visible-reinforce-beacon" });
        preliminary.reasons.push({ kind: "authority-fallback" });
      }
    }
    const visible = preliminary.order.id === "visible-reinforce-beacon";
    if (warning && intent.redLine === "reserve-readiness" && preliminary.order.id === "hold-beacon-posture"
      && preliminary.reasons.some(({ kind }) => kind === "boundary")) {
      preliminary.reasons.push({ kind: "warning-boundary-tension" });
    }
    const authorityChoice = select(authority, {
      eligible: visible ? immediate : ({ id }) => id !== "act-then-inform",
      tie: rapid && accessible || !visible ? authority.professionalOrder
        : campaign.partnerConsent === "conditional" || !accessible ? ["political-concession", "act-then-inform"]
          : ["act-then-inform", "political-concession"],
      commitment: rapid || campaign.liaisonObligation === "active" ? ({ id }) => id !== "act-then-inform" : undefined,
    });
    if (visible) authorityChoice.reasons.push({ kind: authorityChoice.order.id === "act-then-inform" ? "unilateral-tempo" : "immediate-authority" });
    if (authorityChoice.order.id === "act-then-inform") {
      if (rapid) authorityChoice.reasons.push({ kind: "commitment-breach", value: "consultation-promise" });
      if (campaign.liaisonObligation === "active") authorityChoice.reasons.push({ kind: "commitment-breach", value: "liaison-obligation" });
    }
  }
  const agenda: V2AgendaIssue[] = [];
  const advice: V2StaffAdvice[] = [];
  for (const issue of issues) {
    const { order, reasons } = decisions.get(issue.id) ?? select(issue);
    const issueAdvice: V2StaffAdvice = {
      issueId: issue.id, responsibleOfficer: issue.officer, recommendedOrderId: order.id, reasons,
      ...(issue.id === "c3-reserve-posture" && order.id === "forward-reserve-preparation"
        && intelligence.assessment.direction === "unclear" && intelligence.assessment.picture === "conflicted"
        ? { dissent: { officer: "intelligence", reason: "conflicted-assessment", preferredOrderId: "hold-reserve" } } : {}),
    };
    advice.push(issueAdvice);
    agenda.push({
      id: issue.id, responsibleOfficer: issue.officer, recommendedOrderId: order.id,
      authoredOrders: issue.courses.map(({ id }) => ({ id })), mayDefer: false,
    });
  }
  return { agenda, advice, attributionClaim: claim };
}

/** Resolve safe staff advice from the same verified history used in replay. */
export function deriveKestrelStaffAdvice(
  context: V2VerifiedProjectionContext,
  content: V2KestrelRecommendationContent,
): AdviceResult {
  const state = getV2AgendaPublicState(context);
  const belief = deriveV2BaseHqBeliefAtCycle(context, state.cycle, content.definitions, content.beliefDigest, content.collection);
  if (belief.kind !== "ready") throw new Error("The current verified intelligence brief is not ready.");
  return recommendKestrelFromPublicState(state, belief.snapshot, content);
}

export function createKestrelAgendaProvider(content: V2KestrelRecommendationContent): V2TrustedAgendaProvider {
  return (_state, context) => deriveKestrelStaffAdvice(context, content).agenda;
}
