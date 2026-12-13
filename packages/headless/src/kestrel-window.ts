import { kestrelBriefCopy, type resolveKestrelContent } from "@brass-ledger/content";
import {
  type V2CampaignRecords, type V2CampaignWindow, type V2IntelligenceBrief, type V2StaffReason, type V2RavellanDecisionLedgerEntry,
  v2CampaignWindowSchema, v2CampaignPositionSchema, v2EvidenceDefinitionIdSchema,
} from "@brass-ledger/shared";
import {
  deriveKestrelStaffAdvice, deriveV2CampaignIntelligence, getV2AgendaPublicState, getV2LatticeTargets,
  getV2TerminalContext, getV2TerminalOffers, quietReinforceBeaconReserveDelta, v2CrisisFamily,
  type V2VerifiedProjectionContext,
} from "@brass-ledger/sim";

type Content = ReturnType<typeof resolveKestrelContent>;
type Intel = ReturnType<typeof deriveV2CampaignIntelligence>;

function copy(ref: string): string {
  const line = kestrelBriefCopy[ref];
  if (!line) throw new Error(`Missing Kestrel brief text: ${ref}`);
  return line;
}

export function campaignPosition({ attributionSourceUse, ...position }: V2CampaignRecords) {
  const used = attributionSourceUse.state === "used";
  return v2CampaignPositionSchema.parse({
    ...position, sourceUsed: used,
    usedClaim: used ? { turn: attributionSourceUse.usedAtCycle, claim: copy(`intel.public-claim.${attributionSourceUse.direction}`) } : null,
  });
}

function reasonText(reason: V2StaffReason): string {
  switch (reason.kind) {
    case "boundary": return `You asked us to protect ${reason.value.replace(/-/g, " ")}.`;
    case "no-clean-option": return `Every option risks ${reason.value.replace(/-/g, " ")}.`;
    case "priority": return {
      "partner-cooperation": "You put the partnership first.",
      "beacon-security": "Your priority is to hold Beacon.",
      "ravellan-understanding": "You asked us to find out what Ravellan intends.",
    }[reason.value];
    case "style": return {
      "quiet-preparation": "You asked us to work quietly.",
      "visible-deterrence": "You asked us to show strength.",
      "partner-consultation": "You asked us to consult the partner.",
    }[reason.value];
    case "tolerated-cost": return `You accepted ${reason.value.replace(/-/g, " ")} for now.`;
    case "commitment": return "This keeps our word to the partner.";
    case "commitment-breach": return `This will break the ${reason.value.replace(/-/g, " ")}.`;
    case "professional-tie": return "The other options also fit your instructions. This is our preference.";
    case "staff-baseline": return "Staff can handle this under standing orders.";
    case "immediate-authority": return "This secures the authority to act now.";
    case "unilateral-tempo": return "Acting first saves time at a cost to the partnership.";
    case "authority-fallback": return "We lack authority for immediate visible action.";
    case "warning-boundary-tension": return "We have a direct warning, but your orders protect the reserve.";
  }
}

function receiptText(receipt: Intel["receipt"], content: Content, cycle: number): string | null {
  if (!receipt) return null;
  const owner = receipt.personal ? "You" : "Staff";
  switch (receipt.kind) {
    case "reroute": return `${owner} diverted shipping on turn 2. The monitoring report has arrived.`;
    case "focused": return `${owner} shifted the watch away from Beacon on turn 3 to get this closer look.`;
    case "liaison": return "The liaison you requested has reported. You still owe the partner a say in this turn’s decision.";
    case "lattice": {
      const question = content.story.questions[receipt.target!].label.toLowerCase();
      return receipt.personal ? `On turn ${cycle - 1} you redirected Lattice to study ${question}.`
        : `Lattice reports on ${question}, the question staff chose on turn ${cycle - 1}.`;
    }
  }
}

const caseChange = {
  stale: "The earlier case depended on a report that has aged out. The source is still protected.",
  contrary: "New evidence contradicts the earlier case. The source is still protected.",
  superseded: "A newer report replaced support for the earlier case. The source is still protected.",
  mixed: "Some evidence has changed and earlier support no longer holds. The source is still protected.",
  replaced: "New reporting changed which evidence supports a public claim. The source is still protected.",
};

function evidenceText(definitionId: string, content: Content) {
  const def = content.recommendation.definitions.get(v2EvidenceDefinitionIdSchema.parse(definitionId));
  if (!def) throw new Error("The verified report is missing from the evidence catalogue.");
  return { report: copy(def.summaryRef), source: copy(def.sourceContextRef), limitations: def.limitationRefs.map(copy) };
}

function publicBrief(intel: Intel, content: Content): V2CampaignWindow["brief"] {
  const { cycle, brief, delta } = intel.snapshot;
  const updates: string[] = [];
  if (delta.warningChange !== "initial" && delta.warningChange !== "unchanged") {
    updates.push(copy(`intel.warning.${delta.warningChange}`));
  }
  if (delta.assessmentBasisChange === "changed") {
    if (delta.newlySupersededInstanceIds.length) updates.push("New reporting replaces an earlier answer to the same question.");
    if (delta.staleForAssessmentInstanceIds.length) updates.push("Older reporting has dropped out of the assessment.");
    if (!updates.length && delta.updateCause !== "none") updates.push(copy(`intel.change-cause.${delta.updateCause}`));
  }
  if (delta.assessmentChange !== "initial" && delta.assessmentChange !== "unchanged") {
    updates.push(copy(`intel.change.${delta.assessmentChange}`));
  } else if (delta.assessmentBasisChange === "changed") {
    updates.push("Our judgement still stands.");
  }
  return {
    ...projectBriefText(brief, cycle, content),
    update: updates.join(" ") || null,
    newCollectionReport: intel.receipt ? evidenceText(intel.receipt.definitionId, content) : null,
    collectionNote: receiptText(intel.receipt, content, cycle),
    caseUpdate: intel.heldCaseChange ? caseChange[intel.heldCaseChange] : null,
  };
}

/** Copy for one safe brief. This is also used to check the producer-unreachable combinations in 23C. */
export function projectBriefText(brief: V2IntelligenceBrief, cycle: number, content: Content) {
  const report = (item: { definitionId: string }) => evidenceText(item.definitionId, content);
  return {
    heading: cycle === 6 ? "What Intelligence knew just before the confrontation" : "Intelligence brief",
    judgement: copy(brief.judgementRef), basis: brief.basisEvidence.map(report), contrary: brief.contraryEvidence.map(report),
    gap: copy(brief.keyGapRef), watch: copy(brief.watchForRef),
    warning: {
      state: brief.warning.state, text: copy(brief.warning.state === "usable" ? "intel.warning.usable" : "intel.warning.none-late"),
      report: brief.warning.basisEvidence ? report(brief.warning.basisEvidence) : null,
    },
  };
}

function publicClaim(intel: Intel, available: boolean, content: Content) {
  const { caseSupport, snapshot: { publicCaseBasis: basis, cycle } } = intel;
  if (!available || !caseSupport || !basis.direction) return { claim: null, claimCost: null, claimSupport: null };
  const terms = ["Making this claim exposes the protected source permanently."];
  if (cycle === 5) {
    terms.push("It costs one personal intervention, needs immediate authority and prevents another use in the finale.");
    if (caseSupport.atRisk) terms.push("Some supporting reports will be too old after this turn unless new information backs them up.");
  }
  return {
    claim: copy(`intel.public-claim.${basis.direction}`), claimCost: terms.join(" "),
    claimSupport: caseSupport.definitionIds.map((id) => evidenceText(id, content)),
  };
}

const positionText = {
  clean: "The defence is prepared, coverage holds and the warning is current.",
  late: "The plan is ready, but a late response would have to draw on the reserve.",
  prepared: "Beacon has enough coverage or preparation to face the challenge in place.",
  exposed: "Beacon is exposed. Coverage alone cannot protect the position.",
  unprepared: "The current plan, warning and reserve cannot deliver a timely quiet response.",
  receding: "As pressure lifts, a show of force has no further role.",
};
const coordinationText = {
  withdrawn: "The partner has withdrawn permission to operate.",
  unavailable: "We do not have the partner’s authority for joint action.",
  brittle: "Our partner can act with us, but the reserve is too depleted for a joint response.",
  concession: "The concession secured joint authority. Its political cost remains.",
  joint: "The partner has authorised joint action.",
  unneeded: "The partner is already fully behind us. A joint show of force would spend reserves without improving our defence or their support.",
  exposed: "The partner agreed to act with us, but Beacon is exposed and we have no defence plan to put into action together.",
  receding: "The partner agreed to act with us. With the threat receding, there is no need to call on them.",
};
const sourceText = {
  used: "The protected source has already been exposed.",
  unsupported: "The current reports do not support a public claim.",
  available: "The protected source can still support a public claim.",
  unneeded: "Making a public case would gain no further protection or consent.",
  inadequate: "Evidence alone cannot make up for the state of Beacon or lost access.",
};

function offerText(offer: ReturnType<typeof getV2TerminalOffers>[number], position: V2CampaignWindow["position"]) {
  const terms = [{
    "late-reaction": "Use the prepared plan. The late reaction carries a severe cost.",
    "exposed-threshold": "Stand firm with an exposed position.",
    "prepared-position": "Rely on the position already in place. No new reserve commitment.",
    "joint-reserve": "Make a visible stand with the partner.",
    "expose-source": "Hold the position and make the public case. The protected source will be exposed permanently.",
    "emergency-hold": "Mobilise at short notice. The emergency surge carries a severe cost.",
    "best-effort": "Last resort. In its current condition the reserve cannot hold Beacon.",
  }[offer.term]];
  if (offer.reserveEffect === "worsen") terms.push(offer.addedCosts.includes("reserve-brittle") ? "This leaves the reserve brittle." : "This spends reserve.");
  if (offer.partnerEffect === "improve") terms.push("Partner consent improves.");
  if (offer.partnerEffect === "worsen") terms.push(position.partnerConsent === "conditional" ? "The partner will withdraw access." : "Partner consent worsens.");
  if (offer.addedCosts.includes("overreaction")) terms.push(position.partnerAuthority === "concession"
    ? "With a concession in force, this counts as overreaction." : "Exhausting the reserve here counts as overreaction.");
  return terms.join(" ");
}

export function orderDescription(content: Content, id: string) {
  const authored = content.story.orders[id.replace(/-c[1-3]$/, "")];
  if (!authored) throw new Error(`Missing player description for ${id}.`);
  return authored;
}

function describeOrder(content: Content, id: string, state: V2CampaignWindow["position"], personal: boolean) {
  const [label, description] = orderDescription(content, id);
  const terms = [description];
  if (id === "quiet-reinforce-beacon") terms.push(quietReinforceBeaconReserveDelta(state.beaconPreparation) === 0
    ? "Prior preparation saves a further call on the reserve." : "Preparing the plan now draws on the reserve.");
  if (id === "honour-consultation" && state.partnerConsent === "withdrawn") {
    terms[0] = "Keep outstanding commitments. Consultation alone cannot restore access after withdrawal.";
  }
  if (id === "reassure-partner" && state.partnerConsent === "cooperative") terms[0] = "Show unity. The partner is already cooperating fully.";
  if (id === "protect-lattice-c3") terms[0] = "Finish the three-turn investment. Lattice can ask its first question next turn without costing you an intervention.";
  return { id, label, personal, terms };
}

/** The given cut is from the same replay as the opaque context. Only this turn's public records leave here. */
export function safeCampaignWindow(cut: V2RavellanDecisionLedgerEntry, context: V2VerifiedProjectionContext, content: Content): V2CampaignWindow {
  const { cycle, revision, standingIntent, latticeTasks } = getV2AgendaPublicState(context);
  const intel = deriveV2CampaignIntelligence(context, content.recommendation);
  const { story } = content;
  const [title, situation] = story.turns[cycle - 1]!;
  const position = campaignPosition(cut.postState.campaign);
  const common = { cycle, revision, standingIntent, position, title, brief: publicBrief(intel, content) };
  if (cycle === 6) {
    const crisis = v2CrisisFamily(cut.decision.action);
    const offers = getV2TerminalOffers(cut.postState.campaign, crisis, intel.snapshot);
    const facts = getV2TerminalContext(cut.postState.campaign, crisis, intel.snapshot);
    return v2CampaignWindowSchema.parse({
      ...common, kind: "confrontation", crisis, situation: story.crises[crisis],
      ...publicClaim(intel, offers.some(({ route }) => route === "hold-and-expose"), content),
      routes: offers.map(({ route }) => route),
      routeTerms: Object.fromEntries(offers.map((offer) => [offer.route, offerText(offer, position)])),
      routeContext: [positionText[facts.position], coordinationText[facts.coordination], sourceText[facts.source]],
    });
  }
  const staff = deriveKestrelStaffAdvice(context, content.recommendation);
  const targets = getV2LatticeTargets(cut.postState, content.recommendation.collection);
  const authored = content.recommendation.agenda[cycle as 1 | 2 | 3 | 4 | 5];
  const pressure = !intel.pressure ? null : intel.pressureTurns > 1
    ? story.sustainedPressure[intel.pressure].replace("{turns}", String(intel.pressureTurns))
    : story.pressure[intel.pressure];
  const issues = staff.agenda.map((issue, index) => {
    const courses = authored.find((item) => item.id === issue.id)!.courses;
    const advice = staff.advice[index]!;
    const reasons = advice.reasons.map(reasonText);
    if (issue.id === "c5-attribution" && intel.caseSupport?.atRisk) reasons.push("Holding keeps the source safe, but this evidence may be too old next turn.");
    return {
      id: issue.id, title: story.titles[issue.id.replace(/^c\d-/, "")], officer: issue.responsibleOfficer,
      recommendedOrderId: issue.recommendedOrderId, mayDefer: issue.mayDefer,
      orders: issue.authoredOrders.map(({ id }) => describeOrder(content, id, position, !!courses.find((course) => course.id === id)?.requiresIntervention)),
      reasons,
      dissent: advice.dissent ? "Intelligence recommends holding the reserve while the reports conflict." : null,
    };
  });
  return v2CampaignWindowSchema.parse({
    ...common, kind: "command", attention: 2, issues,
    situation: [pressure, situation].filter(Boolean).join(" "),
    collection: targets[0] ? { defaultTarget: targets[0], targets, previous: latticeTasks[0]?.target ?? null, questions: story.questions } : null,
    ...publicClaim(intel, staff.attributionClaim !== null, content),
  });
}
