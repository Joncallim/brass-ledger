import type { resolveKestrelContent } from "@brass-ledger/content";
import {
  kestrelBeatSchema, kestrelDebriefSchema, kestrelLabel,
  type KestrelBeat, type KestrelDebrief, type V2CampaignWindow, type V2CommandSetLedgerEntry,
  type V2RavellanDecisionLedgerEntry, type V2Session,
} from "@brass-ledger/shared";
import { getV2LatticeTargets, quietReinforceBeaconReserveDelta, resolveV2Consequences, type V2TerminalIntel } from "@brass-ledger/sim";
import { campaignPosition, orderDescription } from "./kestrel-window";

type Content = ReturnType<typeof resolveKestrelContent>;

function describeChoices(entry: V2CommandSetLedgerEntry, ids: string[], content: Content) {
  const groups = new Map<string, string[]>();
  for (const { orderId, disposition } of entry.finalOrders) {
    if (!orderId || !ids.includes(orderId)) continue;
    const actor = disposition === "delegate" ? "staff" : "you";
    const choices = groups.get(actor) ?? [];
    choices.push(`“${orderDescription(content, orderId)[0]}”`);
    groups.set(actor, choices);
  }
  return Array.from(groups, ([actor, choices]) => `${actor} chose ${choices.join(" and ")}`).join(" and ");
}

function describesReserveOffset(entry: V2CommandSetLedgerEntry) {
  const has = (id: string) => entry.finalOrders.some(order => order.orderId === id);
  return has("emergency-consolidation") && (has("visible-reinforce-beacon")
    || has("quiet-reinforce-beacon") && quietReinforceBeaconReserveDelta(entry.preState.campaign.beaconPreparation) < 0);
}

export function draftNotices(entry: V2CommandSetLedgerEntry) {
  const before = entry.preState.campaign;
  const after = entry.postState.campaign;
  const notices: string[] = [];
  const has = (id: string) => entry.finalOrders.some(order => order.orderId === id);
  if (has("emergency-consolidation") && (has("quiet-reinforce-beacon") || has("visible-reinforce-beacon"))) {
    const result = before.reserveCondition === after.reserveCondition
      ? (describesReserveOffset(entry) ? "Reinforcement uses the readiness gained from consolidation. " : "") + `The reserve stays ${after.reserveCondition}.`
      : `The reserve moves from ${before.reserveCondition} to ${after.reserveCondition}.`;
    notices.push(`Reinforcing Beacon and consolidating the reserve cancel each other’s effect on coverage. ${result}`);
  }
  if (after.reserveCondition === "brittle" && before.reserveCondition !== "brittle") {
    notices.push("These orders leave the reserve brittle. A depleted reserve will limit your options.");
  }
  if (has("reroute-and-monitor") && has("joint-non-attributive-warning")) {
    notices.push("The joint warning offsets the strain on the partnership. Ships still face a detour.");
  }
  if (has("visible-patrol-surge") && has("joint-non-attributive-warning") && before.consultationPromise !== "active") {
    notices.push("The joint warning reassures the partner. Without the fast channel from turn 1, it cannot coordinate this patrol.");
  }
  if (after.latticeInvestment.state === "unreachable" && before.latticeInvestment.state === "on-track") {
    notices.push("This is the last chance to keep Lattice on schedule. Releasing the team closes it for this campaign.");
  }
  if (before.consultationPromise === "active" && after.consultationPromise === "breached") {
    if (has("visible-patrol-surge")) {
      notices.push(has("public-accusation")
        ? "The patrol would go ahead without a joint warning. Both the patrol and your public accusation break your promise to consult the partner."
        : "Sending the patrol without a joint warning would break your promise to consult the partner.");
    } else notices.push("These orders break your promise to consult the partner.");
  }
  if (before.liaisonObligation === "active" && after.liaisonObligation === "breached") notices.push("Acting first breaks the liaison agreement.");
  if (before.partnerConsent !== "withdrawn" && after.partnerConsent === "withdrawn") notices.push("The partner will withdraw access.");
  if (before.politicalConcession === "none" && after.politicalConcession === "active") notices.push("The concession carries a severe political cost through the finale.");
  if (before.attributionSourceUse.state === "unspent" && after.attributionSourceUse.state === "used") notices.push("Publishing the claim will permanently expose the source.");
  return notices;
}

export function consequence(
  entry: V2CommandSetLedgerEntry,
  prefix: V2Session["actionLedger"],
  derivePublicCaseBasis: () => V2TerminalIntel["publicCaseBasis"],
  content: Content,
): KestrelBeat {
  const { campaign: before } = entry.preState;
  const { campaign: after } = entry.postState;
  const { cycle } = entry.commandSet;
  const { facts } = resolveV2Consequences({ cycle, pre: before, finalOrders: entry.finalOrders, priorLedger: prefix, derivePublicCaseBasis });
  const find = (id: string) => entry.finalOrders.find((order) => order.orderId === id);
  const owner = (id: string) => find(id)?.disposition === "delegate" ? "Staff" : "You";
  const signature = (id: string) => `${owner(id)} · ${orderDescription(content, id)[0]}`;
  const responsibility = (ids: string[]) => describeChoices(entry, ids, content);
  const orders = entry.finalOrders.map((order) => order.orderId ? signature(order.orderId) : "Deferred");
  const changes: string[] = [];
  let headline = "";
  const story = (line: string) => {
    if (!headline) headline = line;
    else changes.push(line);
  };
  const patrolBreach = before.consultationPromise === "active" && after.consultationPromise === "breached"
    && !!find("visible-patrol-surge");
  if (after.consultationPromise !== before.consultationPromise) {
    const reason = facts.find((fact) => fact.stateField === "consultationPromise")!.sourceOrderIds[0]!;
    if (after.consultationPromise === "active") story(`${owner(reason)} opened a fast channel. The partner expects consultation before a major show of force or a public accusation.`);
    if (patrolBreach) {
      const cause = find("public-accusation") ? "The patrol and your public accusation" : "That";
      story(`${owner("visible-patrol-surge")} sent the patrol without a joint warning. ${cause} broke the consultation promise and closed the fast channel.`);
    } else if (after.consultationPromise === "breached" && cycle !== 5) {
      story(`${owner(reason)} chose “${orderDescription(content, reason)[0]}”. That broke the consultation promise and closed the fast channel.`);
    }
    if (after.consultationPromise === "honoured") story(`${owner(reason)} kept the consultation promise.`);
  }
  if (before.liaisonObligation !== after.liaisonObligation) {
    if (after.liaisonObligation === "active") story("You secured a liaison report for turn 5. The partner expects consultation or a concession in return.");
    if (after.liaisonObligation === "fulfilled") story("The partner considers the liaison agreement fulfilled.");
    if (after.liaisonObligation === "breached") story("Acting before consulting the partner broke the liaison agreement.");
  }
  if (after.partnerAuthority !== before.partnerAuthority) {
    const action = entry.finalOrders.find((order) => order.issueId === "c5-partner-authority")!.orderId!;
    const result = {
      joint: "The partner authorised joint action in the final confrontation.",
      concession: "The partner granted joint authority. The concession carries a lasting political cost.",
      unilateral: "We acted alone. The partner has given no authority for a joint response.",
      none: "Consultation could not restore access. The partner still denies it.",
      pending: "Authority is still undecided.",
    }[after.partnerAuthority];
    const breach = before.consultationPromise === "active" && after.consultationPromise === "breached"
      ? "That broke the consultation promise and closed the fast channel. " : "";
    story(`${owner(action)} chose “${orderDescription(content, action)[0]}”. ${breach}${result}`);
  }
  if (after.attributionSourceUse.state === "used" && before.attributionSourceUse.state === "unspent") {
    const subject = after.attributionSourceUse.direction === "preparation" ? "seizure preparations" : "coercion or deception";
    story(`You made the case for ${subject} public. Two independent reports supported the claim. The source is exposed and cannot be used again.`);
  } else if (find("hold-attribution")) story("The source is protected. The case will depend on which reports still hold up in the finale.");
  if (find("reroute-and-monitor")) story(`${owner("reroute-and-monitor")} diverted civilian ships. Delays are mounting. A report on the vessels will follow on turn 3.`);
  if (find("quiet-escort")) story(`${owner("quiet-escort")} escorted traffic through the pressure. Ships are still losing time.`);
  if (find("visible-patrol-surge")) {
    const coordinated = facts.some((fact) => fact.stateField === "partnerConsent" && fact.contributionRef === "0" && fact.sourceOrderIds.includes("visible-patrol-surge"));
    story(coordinated ? "The fast channel and joint warning brought the partner into the patrol. Shipping delays were limited."
      : patrolBreach ? "The patrol limited shipping delays."
      : find("joint-non-attributive-warning") ? "The patrol limited shipping delays. The joint warning reassured the partner, but coordination needed a fast channel from turn 1."
      : "The patrol limited shipping delays, but it went ahead without the partner’s agreement.");
  }
  if (find("public-accusation")) story("You publicly accused Ravellan over Intelligence’s objection. The partner lost confidence in us.");
  if (find("hold-reserve")) story(`${owner("hold-reserve")} held the reserve back. Beacon still has only a routine defence plan.`);
  if (find("reassure-partner")) story(before.partnerConsent === "cooperative"
    ? `${owner("reassure-partner")} reassured an ally already on side. The coalition presented a united front.`
    : `${owner("reassure-partner")} offered reassurance. The partner is more willing to cooperate.`);
  if (find("focus-staging-collection")) story(`${owner("focus-staging-collection")} diverted surveillance from Beacon. The closer look at staging areas will arrive on turn 4.`);
  if (after.latticeInvestment.state === "unreachable" && before.latticeInvestment.state !== "unreachable") {
    story(`${owner(`leave-lattice-unprotected-c${cycle}`)} released the team. Lattice is closed. You can seek help from a partner liaison on turn 4.`);
  }
  if (after.latticeInvestment.state === "operational" && before.latticeInvestment.state === "on-track") {
    story("Lattice is operational. Your team can now answer two different questions without using personal interventions.");
  }
  if (after.latticeInvestment.state === "on-track") {
    changes.push(`${owner(`protect-lattice-c${cycle}`)} protected Lattice for turn ${cycle} of 3. It needs protection again next turn.`);
  }
  const task = entry.postState.latticeTasks?.find((item) => item.cycle === cycle);
  if (task) {
    const selection = task.target !== getV2LatticeTargets(entry.preState, content.recommendation.collection)[0];
    story(`${selection ? "You redirected Lattice to study" : "Staff tasked Lattice to study"} ${kestrelLabel(task.target).toLowerCase()}. Expect the answer on turn ${cycle + 1}.`);
  }
  for (const [key, label] of [
    ["beaconExposure", "Beacon exposure"], ["beaconPreparation", "Beacon defence"],
    ["reserveCondition", "Reserve"], ["partnerConsent", "Partner consent"],
  ] as const) {
    const field = facts.filter((item) => item.stateField === key);
    const drivers = field.filter((fact) => fact.contributionRef !== undefined && fact.contributionRef !== "0");
    // 'net' and zero-cost facts include bystanders. A concession's recovery floor is an exception.
    const sources = key === "beaconPreparation" ? field.flatMap((item) => item.sourceOrderIds)
      : key === "partnerConsent" && before.partnerConsent === "withdrawn" && after.partnerConsent !== "withdrawn"
        ? ["political-concession"] : drivers.flatMap((item) => item.sourceOrderIds);
    if (before[key] !== after[key]) {
      changes.push(`${label} changed from ${before[key]} to ${after[key]} because ${responsibility(sources)}.`);
    } else if (drivers.length > 1) {
      changes.push(`${label} stayed ${after[key]} after ${responsibility(sources)}.`);
    }
  }
  if (!headline) headline = changes.shift() ?? "The current position holds.";
  const next = content.story.nextDecision[cycle - 1]!;
  const advance = cycle === 5 ? "Face the confrontation" : cycle === 4 ? "Meet the partner’s deadline"
    : find("reroute-and-monitor") || find("focus-staging-collection") ? "Read the new reports" : "Return to command";
  return kestrelBeatSchema.parse({ cycle, headline, changes, orders, next, advance });
}

// Only called after the final response has passed trusted replay.
function hiddenHistory(decisions: V2RavellanDecisionLedgerEntry[], content: Content) {
  let pauseTurns = 0;
  return decisions.map((entry, index) => {
    const decision = entry.decision;
    pauseTurns = decision.action === "pause_consolidate" ? pauseTurns + 1 : 0;
    const previous = decisions[index - 1];
    const stillReady = previous?.preState.ravellan.preparation === "ready" && previous.decision.matchedPolicyRowId === "GP-5";
    return pastDecision(entry, pauseTurns, stillReady, content);
  });
}

function pastDecision(entry: V2RavellanDecisionLedgerEntry, pauseTurns: number, stillReady: boolean, content: Content) {
  const before = entry.preState.ravellan;
  const decision = entry.decision;
  const row = decision.matchedPolicyRowId;
  const { story } = content;
  let report = story.opponentRecord[row];
  if (before.preparation === "ready" && (row === "GP-2" || row === "GP-5" || row === "CF-1")) {
    report = row === "GP-5" && stillReady ? story.sustainedReadiness : story.holdingReady[row];
  } else if (row === "CF-4" && pauseTurns > 1) {
    report = story.continuedPause.replace("{turns}", String(pauseTurns));
  }
  const result = [report];
  if (entry.cycle === 1) result.unshift(content.story.openingPostures[before.posture]);
  if (decision.nextPreparation !== before.preparation && decision.nextPreparation === "ready") result.push("Its preparations were now complete.");
  if (decision.matchedPolicyRowId === "R6-2") result.push(before.preparation === "ready"
    ? "It was ready, but believed we had spotted it and saw a defended channel and a united coalition."
    : "Its preparations were incomplete.");
  return result.join(" ");
}

export function debriefFor(session: V2Session, windows: V2CampaignWindow[], content: Content): KestrelDebrief {
  const { terminal: outcome, campaign } = session.state;
  const final = session.actionLedger.at(-1);
  const crisis = windows.at(-1);
  if (!outcome || final?.kind !== "terminal-response" || crisis?.kind !== "confrontation") {
    throw new Error("A debrief requires a completed campaign.");
  }
  const response = final.terminalCommand.route;
  const entries = session.actionLedger.filter((entry) => entry.kind === "command-set");
  const recap: string[] = [];
  const actions = (entry: V2CommandSetLedgerEntry, ids: string[]) => describeChoices(entry, ids, content);
  const defence = entries.find((entry) => entry.preState.campaign.beaconPreparation !== entry.postState.campaign.beaconPreparation);
  const last = entries.at(-1)!;
  if (!defence) recap.push("Beacon faced the confrontation with its routine watch and no prepared defence plan.");
  else if (defence !== last) recap.push(`On turn ${defence.commandSet.cycle}, ${actions(defence, ["forward-reserve-preparation", "prepare-beacon-quietly"])}. That put a defence plan in place.`);
  const prior = last.preState.campaign;
  const after = last.postState.campaign;
  const reserve = actions(last, ["keep-reserve-forward", "emergency-consolidation", "visible-reinforce-beacon", "quiet-reinforce-beacon"]);
  const preparation = defence === last ? "That put a defence plan in place. " : "";
  const offset = describesReserveOffset(last) ? "Reinforcement used the readiness gained from consolidation. " : "";
  const reserveEffect = prior.reserveCondition === after.reserveCondition
    ? `The reserve stayed ${after.reserveCondition}.`
    : `The reserve moved from ${prior.reserveCondition} to ${after.reserveCondition}.`;
  recap.push(`On turn 5, ${reserve}. ${preparation}${offset}${reserveEffect}`);
  const broken = entries.find(({ preState, postState }) => preState.campaign.consultationPromise === "active" && postState.campaign.consultationPromise === "breached");
  const political = actions(last, ["honour-consultation", "political-concession", "act-then-inform"]);
  const breach = broken && actions(broken, ["public-accusation", "visible-patrol-surge", "press-visible-advantage", "act-then-inform"]);
  const uncoordinated = broken?.finalOrders.some(order => order.orderId === "visible-patrol-surge");
  const accusation = broken?.finalOrders.some(order => order.orderId === "public-accusation");
  const cause = !uncoordinated ? "That" : accusation
    ? "The patrol went ahead without a joint warning. Both decisions" : "Sending the patrol without a joint warning";
  const promise = broken && broken !== last ? `On turn ${broken.commandSet.cycle}, ${breach}. ${cause} broke the consultation promise made on turn 1. `
    : after.consultationPromise === "honoured" ? "The consultation promise made on turn 1 was kept. " : "";
  const lastBreach = broken === last ? "That broke the consultation promise made on turn 1. " : "";
  const cooperation = {
    concession: prior.partnerConsent === "withdrawn" ? "It restored access at a lasting political cost." : "The partner agreed to joint action at a lasting political cost.",
    joint: "The partner granted joint authority.", unilateral: "The coalition acted without the partner’s agreement.",
    none: "The partner still withheld access.", pending: "",
  }[after.partnerAuthority];
  recap.push(`${promise}On turn 5, ${political}. ${lastBreach}${cooperation}${after.liaisonObligation === "none" ? "" : ` The liaison agreement was ${after.liaisonObligation}.`}`);
  if (campaign.attributionSourceUse.state === "used") {
    const used = campaign.attributionSourceUse;
    const subject = used.direction === "preparation" ? "preparations for seizure" : "coercion or deception";
    recap.push(`You exposed the protected source on turn ${used.usedAtCycle} to substantiate ${subject}. Two independent reports supported that claim.`);
  } else {
    const lastReport = crisis.brief.newCollectionReport?.report;
    const warned = crisis.brief.warning.state === "usable";
    const lapse = !warned && windows[4]!.brief.warning.state === "usable";
    const timing = warned ? "A current sighting gave the defence direct warning before the confrontation."
      : lapse ? "The earlier sighting was too old to give direct warning in the final confrontation." : null;
    const information = [lastReport, timing, crisis.brief.caseUpdate].filter(Boolean).join(" ");
    if (information) recap.push(information);
  }
  const effect = !outcome.beaconHeld ? "could not keep Beacon in coalition hands"
    : outcome.partnerAccess ? "held Beacon and kept partner access"
    : after.partnerConsent === "withdrawn" ? "held Beacon, but the partner had already withdrawn access"
    : "held Beacon at the cost of partner access";
  let finalCost = "";
  if (outcome.severeCosts.includes("overreaction")) finalCost = " The visible response was judged an overreaction.";
  else if (outcome.severeCosts.includes("late-reaction")) finalCost = " The defence plan had to be put into effect late.";
  else if (outcome.severeCosts.includes("emergency-surge")) finalCost = " The emergency surge carried a severe cost.";
  if (campaign.reserveCondition !== after.reserveCondition) finalCost += ` The final response left the reserve ${campaign.reserveCondition}.`;
  recap.push(`${kestrelLabel(response)} ${effect}.${finalCost}`);
  return kestrelDebriefSchema.parse({
    outcome, response, position: campaignPosition(campaign), recap, whatHqBelieved: windows.map(({ brief }) => brief),
    whatActuallyHappened: hiddenHistory(session.actionLedger.filter((entry) => entry.kind === "ravellan-decision"), content),
  });
}
