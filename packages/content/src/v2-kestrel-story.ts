import type { V2LatticeTarget, V2RavellanDecisionLedgerEntry, V2StandingIntent } from "@brass-ledger/shared";

const direction: { [K in keyof V2StandingIntent]: {
  question: string; answers: Record<V2StandingIntent[K], string>;
} } = {
  mainPriority: {
    question: "What matters most?",
    answers: { "beacon-security": "Keep Beacon secure", "partner-cooperation": "Keep the partner on side", "ravellan-understanding": "Understand Ravellan" },
  },
  redLine: {
    question: "What must staff protect?",
    answers: { "civilian-shipping": "Civilian shipping", "partner-consultation": "Partner consultation", "reserve-readiness": "Reserve readiness" },
  },
  toleratedCost: {
    question: "Which temporary cost can you accept?",
    answers: { "weaker-deterrence": "A weaker show of force", "political-friction": "Political friction", "reserve-strain": "Strain on the reserve" },
  },
  defaultStyle: {
    question: "How should staff usually act?",
    answers: { "quiet-preparation": "Prepare quietly", "visible-deterrence": "Show strength", "partner-consultation": "Consult the partner" },
  },
};

const questions: Record<V2LatticeTarget, { label: string; purpose: string }> = {
  "landing-force-staging": {
    label: "Landing forces",
    purpose: "Are landing forces gathering? A direct sighting could give us warning in time to act.",
  },
  "auxiliary-tasking": {
    label: "Pressure vessels",
    purpose: "Who is directing the vessels? Their orders could show that the aim is to intimidate shipping.",
  },
  "operational-sequence": {
    label: "Recent operations",
    purpose: "Do recent moves form a pattern of preparation? A pattern can support a public case without giving direct warning.",
  },
};

const titles: Record<string, string> = {
  "beacon-watch": "Beacon watch", "partner-consultation": "The partner’s request", "lattice-investment": "Lattice intelligence team",
  "shipping-response": "Shipping lanes", "public-posture": "Public statement", "reserve-posture": "Reserve readiness",
  "focused-collection": "Surveillance", "partner-reassurance": "Partner relations", "exploit-lull": "Beacon and the reserve",
  "partner-liaison": "Partner intelligence", "beacon-posture": "Beacon defence", "reserve-decision": "Final reserve commitment",
  "partner-authority": "Authority to act", "attribution": "The protected source",
};

// The resolver supplies availability, costs and consequences. These are the player's descriptions of those choices.
const orders: Record<string, [string, string]> = {
  "ordinary-watch": ["Keep the routine watch", "Save the reserve. Thin coverage will be visible to Ravellan."],
  "reinforce-watch": ["Reinforce the watch", "Strengthen coverage at Beacon. This strains the reserve."],
  "informal-liaison": ["Keep talks informal", "Keep your freedom to act. There will be no fast channel for joint decisions."],
  "formal-consultation-agreement": ["Promise consultation", "Open a fast channel. Consult the partner before major visible escalation or public accusations."],
  "protect-lattice": ["Protect Lattice", "Keep the team on schedule. Three turns of protection earn two reports, one on turn 5 and one on turn 6."],
  "leave-lattice-unprotected": ["Release the team", "Lattice will close for the rest of the campaign. The partner can still help with one narrower report."],
  "quiet-escort": ["Escort ships quietly", "Limit delays and keep the reserve back. Ravellan sees little resistance."],
  "visible-patrol-surge": ["Send a visible patrol", "Spend reserve to contest the channel. Without both the fast channel and a joint warning, the partner loses trust and any active promise breaks."],
  "reroute-and-monitor": ["Reroute and monitor", "Disrupt shipping and risk partner consent to study the pressure vessels. Expect a report on turn 3."],
  "remain-silent": ["Stay silent", "Avoid a public commitment. A visible patrol would go ahead without coordination."],
  "joint-non-attributive-warning": ["Issue a joint warning", "Stand together without assigning blame. A fast consultation channel lets this warning cover a visible patrol."],
  "public-accusation": ["Accuse Ravellan publicly", "Intelligence objects. The evidence is inconclusive. An accusation harms consent and breaks any active promise."],
  "forward-reserve-preparation": ["Move the reserve forward", "Prepare Beacon now at the cost of reserve readiness."],
  "hold-reserve": ["Hold the reserve", "Preserve readiness. Beacon gets no extra preparation this turn."],
  "maintain-current-coverage": ["Keep watch at Beacon", "Maintain coverage. Staging areas will remain hard to see."],
  "focus-staging-collection": ["Watch the staging area", "Leave Beacon more exposed for a report on turn 4. Any warning needs a fresh look before the final confrontation."],
  "routine-contact": ["Keep routine contact", "Leave consent as it stands."],
  "reassure-partner": ["Reassure the partner", "Show unity and repair strained relations. A broken promise stays on the record."],
  "recover-reserve": ["Rest the reserve", "Restore readiness at the cost of thinner coverage at Beacon."],
  "prepare-beacon-quietly": ["Prepare Beacon quietly", "Improve coverage and prepare a defence. The work draws on the reserve."],
  "press-visible-advantage": ["Make a show of strength", "Contest the channel openly. This strains the reserve, hurts consent and breaks any active promise."],
  "do-not-request-liaison": ["Rely on our own reports", "Go without the partner’s extra report and take on no new obligation."],
  "request-partner-liaison": ["Request a partner liaison", "Get a narrow report on the pressure vessels on turn 5. You owe the partner consultation or a political concession then. Acting first breaks that obligation."],
  "quiet-reinforce-beacon": ["Reinforce Beacon quietly", "Improve coverage without a public show of force."],
  "visible-reinforce-beacon": ["Reinforce Beacon openly", "Improve coverage and demonstrate resolve. This spends reserve and needs immediate authority."],
  "hold-beacon-posture": ["Hold the current position", "Make no further commitment at Beacon. Gaps in coverage remain."],
  "keep-reserve-forward": ["Keep the reserve forward", "Secure a prepared defence at the cost of reserve readiness."],
  "emergency-consolidation": ["Consolidate the reserve", "Restore one step of readiness at the cost of one step of Beacon coverage."],
  "honour-consultation": ["Honour consultation", "Keep commitments and seek joint authority. Acting openly this turn needs the fast channel and an accessible partner."],
  "act-then-inform": ["Act then inform", "Only with open reinforcement or a public claim. Go ahead alone, lose consent and break outstanding commitments."],
  "political-concession": ["Make a political concession", "Buy immediate joint authority, even after withdrawal. The concession is a severe cost that rules out a clean victory."],
  "hold-attribution": ["Protect the source", "Keep the source in reserve. Later reports may change what we can prove."],
  "use-attribution": ["Make the public claim", "Expose the protected source once and for all. This needs immediate authority and ends the option of using it in the finale."],
};

const nextDecision = [
  "Shipping crews are asking for a response. Your next patrol and statement will be judged together.",
  "Intelligence is comparing the reports. Decide how much of the reserve to risk.",
  "Your next choice will pit reserve recovery against a stronger position at Beacon.",
  "The partner’s deadline is approaching. Your choice of authority will determine what we can do together.",
  "Beacon will have to face the confrontation with the defence, reserve and authority now in place.",
] as const;

// This record belongs to the verified debrief. It never enters the opening briefing or a command.
const openingPostures = {
  genuine_preparation: "Ravellan was already preparing a real attempt on Beacon.",
  coercive_feint: "The opening threat was a bluff intended to provoke a costly reaction.",
  testing: "Ravellan was testing for a weakness before committing to a course.",
} as const;

const opponentRecord: Record<V2RavellanDecisionLedgerEntry["decision"]["matchedPolicyRowId"], string> = {
  C1: "Ravellan began by interfering with commercial traffic.",
  "GP-1": "Ravellan suspected it had been spotted. A defended channel and a united coalition made it pause and switch to political pressure.",
  "GP-2": "Ravellan saw weak coverage and pushed ahead with preparations to seize Beacon.",
  "GP-3": "Suspecting discovery, Ravellan tried to mislead our analysts.",
  "GP-4": "Ravellan exploited signs of division by putting shipping under more pressure.",
  "GP-5": "Ravellan continued to prepare a seizure out of sight of the shipping lanes.",
  "CF-1": "Weak coverage, little visible resistance and a divided coalition turned a bluff into real preparation.",
  "CF-2": "Ravellan suspected the reserve was wearing out and pressed shipping again.",
  "CF-3": "Ravellan saw the partnership fraying and tried to mislead the coalition.",
  "CF-4": "Signs of resistance or unity prompted Ravellan to pause its pressure campaign.",
  "CF-5": "Ravellan kept harassing shipping to extract a reaction.",
  "T-1": "A thin watch and a divided coalition convinced Ravellan to begin real preparations.",
  "T-2": "A credible watch and a united coalition convinced Ravellan to pause and turn to coercion.",
  "T-3": "Ravellan suspected reserve strain and tested the shipping lanes again.",
  "T-4": "Ravellan suspected discovery and tried to confuse our picture of its intentions.",
  "T-5": "Ravellan continued testing the coalition through commercial shipping.",
  "R6-1": "Its preparations were complete. Ravellan tried to seize Beacon.",
  "R6-2": "Ravellan stopped short of a seizure and challenged control of the channel openly.",
  "R6-3": "Ravellan wanted to force a reaction. It challenged us openly without trying to seize Beacon.",
  "R6-4": "Ravellan saw a gap in coverage or coalition unity and tested our control openly.",
  "R6-5": "The test revealed no obvious opening. Ravellan withdrew from the immediate confrontation.",
};

export const kestrelStory = {
  opening: {
    situation: "You command the coalition in Kestrel Strait. Beacon, our relay in the shipping channel, operates with the local partner’s permission. Ravellan is harassing ships. We don’t yet know whether it intends to seize the relay.",
    mission: "Hold Beacon and keep the partner’s permission to operate.",
    command: "For five turns, your staff follows these instructions. You can change up to two orders each turn. Unused changes expire. On turn 6 you authorise the response. Your earlier orders may leave only one option.",
    direction,
  },
  turns: [
    ["Set the watch", "The partner wants to know how you’ll respond. Set the watch at Beacon and decide how closely to work together."],
    ["Ships under pressure", "Merchant crews need a safe passage. Your patrol orders and public statement will be judged together."],
    ["Conflicting reports", "Two reports tell different stories. Decide how much of the reserve and Beacon’s watch to commit."],
    ["A change in the channel", "You have a window to rest the reserve, prepare Beacon or act openly."],
    ["The partner’s deadline", "Your partner needs an answer now. Settle Beacon’s defence, the reserve and who can act before the confrontation."],
    ["The confrontation", ""],
  ],
  pressure: {
    continuing: "Ravellan is shadowing merchant ships in the channel.",
    contradictory: "Reports from the water conflict with Ravellan’s public statements.",
    thinning: "Activity in the shipping lanes has levelled off. Movements farther out are hard to read.",
    easing: "Ravellan’s patrols have pulled back from the channel. It is too soon to say why.",
  },
  sustainedPressure: {
    continuing: "Ravellan has shadowed merchant ships for {turns} turns in a row.",
    contradictory: "For {turns} turns, reports from the water have contradicted Ravellan’s public statements.",
    thinning: "Activity in the shipping lanes has been steady for {turns} turns. Movements farther out remain hard to read.",
    easing: "Ravellan’s patrols have kept their distance for {turns} turns. The lull alone tells us little about their intentions.",
  },
  // Debrief only. Staying ready is different from reaching readiness for the first time.
  holdingReady: {
    "GP-2": "Ravellan saw weak coverage and kept its forces ready to seize Beacon.",
    "GP-5": "Ravellan kept its forces ready out of sight of the shipping lanes.",
    "CF-1": "Seeing weak coverage and a divided coalition, Ravellan returned to its plan to seize Beacon. Its forces were still ready.",
  },
  sustainedReadiness: "Ravellan remained ready for another turn. Its forces stayed out of sight of the shipping lanes.",
  continuedPause: "Ravellan kept the pressure campaign on hold for {turns} turns in a row. It still saw signs of resistance or unity.",
  crises: {
    "seizure-underway": "An attempt to seize Beacon is under way.",
    "threshold-confrontation": "Ravellan is openly challenging coalition control of Beacon.",
    "pressure-receding": "Ravellan is drawing back. The immediate pressure on Beacon is lifting.",
  },
  questions, titles, orders, nextDecision, openingPostures, opponentRecord,
} as const;
