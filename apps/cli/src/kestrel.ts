import { createInterface } from "node:readline";
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { resolveKestrelContent } from "@brass-ledger/content";
import { replayKestrelCampaign, runKestrelCampaign, type KestrelCampaignRun } from "@brass-ledger/headless";
import {
  kestrelLabel, kestrelLatticeLabel, kestrelReports, v2DefaultStyleSchema, v2MainPrioritySchema, v2RedLineSchema, v2ToleratedCostSchema,
  type V2CampaignWindow, type V2IssueDisposition, type V2LatticeTarget, type KestrelDraftReview,
} from "@brass-ledger/shared";

const baseline = {
  mainPriority: "ravellan-understanding", redLine: "civilian-shipping",
  toleratedCost: "weaker-deterrence", defaultStyle: "partner-consultation",
} as const;

function showPosition(position: V2CampaignWindow["position"]) {
  console.log(`Beacon · ${position.beaconExposure} exposure, ${position.beaconPreparation} defence. Reserve · ${position.reserveCondition}.`);
  console.log(`Partner · ${position.partnerConsent}. Consultation · ${position.consultationPromise}. Authority · ${position.partnerAuthority}.`);
  console.log(`Lattice · ${kestrelLatticeLabel(position.latticeInvestment)}. Liaison · ${position.liaisonObligation}. Concession · ${position.politicalConcession}.`);
  if (position.usedClaim) console.log(`Source exposed on turn ${position.usedClaim.turn}. ${position.usedClaim.claim}`);
}

function showBrief(window: V2CampaignWindow, historical = false) {
  const { brief } = window;
  console.log(`\nTurn ${window.cycle} — ${window.title}\n${window.situation}\n`);
  console.log(`${brief.heading} · ${brief.judgement}\n${brief.warning.text}`);
  if (brief.update) console.log(brief.update);
  if (brief.caseUpdate) console.log(brief.caseUpdate);
  if (brief.collectionNote) console.log(brief.collectionNote);
  const reports = kestrelReports(brief);
  if (window.claim) {
    for (const item of window.claimSupport ?? []) {
      const previous = reports.find(({ report }) => report.source === item.source && report.report === item.report);
      if (previous) previous.roles.push("Public case");
      else reports.push({ report: item, roles: ["Public case"] });
    }
  }
  for (const { report, roles } of reports) {
    console.log(`  ${roles.join(" / ")} · ${report.report}\n    ${report.source}. ${report.limitations.join(" ")}`);
  }
  console.log(`Gap · ${brief.gap}\n${brief.watch}`);
  if (window.claim) console.log(`${window.claim} ${window.claimCost ?? ""}`);
  if (!historical) showPosition(window.position);
}

function showEnding({ debrief, windows }: KestrelCampaignRun) {
  const { outcome } = debrief;
  console.log(`\nOutcome — ${kestrelLabel(outcome.classification)}`);
  console.log(`Beacon ${outcome.beaconHeld ? "held" : "lost"}. Partner access ${outcome.partnerAccess ? "survived" : "was withdrawn"}.`);
  if (outcome.severeCosts.length) console.log(`Severe costs · ${outcome.severeCosts.map(kestrelLabel).join(", ")}.`);
  for (const line of debrief.recap) console.log(`  ${line}`);
  showPosition(debrief.position);
  console.log("\nWhat HQ believed");
  for (const window of windows) showBrief(window, true);
  console.log("\nWhat actually happened");
  debrief.whatActuallyHappened.forEach((line, i) => console.log(`  Turn ${i + 1} · ${line}`));
}

type Choose = <T>(question: string, options: readonly T[], display: (option: T) => string, defaultIndex?: number) => Promise<T>;

async function editOrders(
  window: Extract<V2CampaignWindow, { kind: "command" }>, choose: Choose,
  review: (draft: unknown) => KestrelDraftReview, demo: boolean,
) {
  const { issues, collection } = window;
  const dispositions: V2IssueDisposition[] = issues.map(({ id }) => ({ issueId: id, kind: "delegate" }));
  let latticeTargetOverride: V2LatticeTarget | null = null;
  const orderOptions = issues.map((issue) => {
    const staff = issue.orders.find(({ id }) => id === issue.recommendedOrderId)!;
    console.log(`\n${kestrelLabel(issue.officer)} · ${issue.title}\n  Staff — ${staff.label}. ${issue.reasons.join(" ")}`);
    if (issue.dissent) console.log(`  ${issue.dissent}`);
    const ordered = [staff, ...issue.orders.filter(({ id }) => id !== staff.id)];
    for (const order of ordered) console.log(`  ${order.label}${order.personal ? " (commander only)" : ""} — ${order.terms.join(" ")}`);
    return ordered;
  });
  if (collection) {
    console.log("\nLattice · Change the question without spending a personal intervention.");
    if (collection.previous) console.log(`  Already asked — ${collection.questions[collection.previous].label}`);
    for (const id of collection.targets) console.log(`  ${collection.questions[id].label} — ${collection.questions[id].purpose}`);
  }
  while (true) {
    const draft = { dispositions, latticeTargetOverride };
    const result = review(draft);
    const used = dispositions.filter(({ kind }) => kind === "intervene").length;
    console.log(`\nReview orders · ${used} of ${window.attention} personal interventions used`);
    const labels = issues.map((issue, index) => {
      const selected = dispositions[index]!;
      const id = selected.kind === "intervene" ? selected.orderId : issue.recommendedOrderId;
      return `${selected.kind === "intervene" ? "You" : "Staff"} · ${issue.orders.find((order) => id === order.id)!.label}`;
    });
    if (collection) labels.push(`${latticeTargetOverride ? "You" : "Staff"} · Lattice — ${collection.questions[latticeTargetOverride ?? collection.defaultTarget].label} (free)`);
    if (result.valid) result.notices.forEach((line) => console.log(`  Note · ${line}`));
    else console.log(`  Orders need revision · ${result.message}`);
    if (demo) {
      labels.forEach((label) => console.log(`  ${label}`));
      return draft;
    }
    const options = labels.map((_, index) => index);
    if (result.valid) options.push(-1);
    const edit = await choose("Select an order to change it or return it to staff.", options,
      (index) => index === -1 ? "Issue orders" : labels[index]!, result.valid ? options.length - 1 : undefined);
    if (edit === -1) return draft;
    if (edit === issues.length && collection) {
      const target: V2LatticeTarget = await choose("Choose a Lattice question.", collection.targets,
        (id) => `${collection.questions[id].label} — ${collection.questions[id].purpose}${id === collection.defaultTarget ? " (staff choice)" : ""}`,
        collection.targets.indexOf(latticeTargetOverride ?? collection.defaultTarget));
      latticeTargetOverride = target === collection.defaultTarget ? null : target;
      continue;
    }
    const issue = issues[edit]!;
    const current = dispositions[edit]!;
    const choices = orderOptions[edit]!;
    const choice = await choose(issue.title, choices,
      (order) => `${order.id === issue.recommendedOrderId ? "Staff" : "You"} · ${order.label} — ${order.terms.join(" ")}`,
      current.kind === "intervene" ? choices.findIndex(({ id }) => current.orderId === id) : 0);
    if (choice.id === issue.recommendedOrderId) dispositions[edit] = { issueId: issue.id, kind: "delegate" };
    else if (used >= window.attention && current.kind === "delegate") console.log("Return one of your two orders to staff before changing another.");
    else dispositions[edit] = { issueId: issue.id, kind: "intervene", orderId: choice.id };
  }
}

async function main() {
  const { values } = parseArgs({
    options: { seed: { type: "string", default: "beacon-channel" }, demo: { type: "boolean" }, replay: { type: "string" }, export: { type: "string" } },
  });
  const content = resolveKestrelContent();
  if (values.replay) {
    showEnding(replayKestrelCampaign(JSON.parse(await readFile(values.replay, "utf8")), content));
    return;
  }
  const io = values.demo ? undefined : createInterface({ input: process.stdin, output: process.stdout });
  const lines = io?.[Symbol.asyncIterator]();
  async function choose<T>(question: string, options: readonly T[], display: (option: T) => string, defaultIndex?: number): Promise<T> {
    if (!lines) throw new Error("Interactive input is unavailable.");
    console.log(`\n${question}`);
    options.forEach((option, index) => console.log(`  ${index + 1}. ${display(option)}${index === defaultIndex ? " [Enter]" : ""}`));
    while (true) {
      process.stdout.write("Choose a number > ");
      const line = await lines.next();
      if (line.done) throw new Error("Input ended before the campaign was complete.");
      const answer = line.value.trim();
      if (answer === "" && defaultIndex !== undefined) return options[defaultIndex]!;
      if (/^\d+$/.test(answer) && Number(answer) >= 1 && Number(answer) <= options.length) return options[Number(answer) - 1]!;
      console.log("Choose one of the numbered options.");
    }
  }
  try {
    const { situation, mission, command, direction } = content.story.opening;
    console.log(`BRASS LEDGER · KESTREL STRAIT\n\n${situation}\n${mission}\n\n${command}`);
    const intent = values.demo ? baseline : {
      mainPriority: await choose(direction.mainPriority.question, v2MainPrioritySchema.options, (id) => direction.mainPriority.answers[id]),
      redLine: await choose(direction.redLine.question, v2RedLineSchema.options, (id) => direction.redLine.answers[id]),
      toleratedCost: await choose(direction.toleratedCost.question, v2ToleratedCostSchema.options, (id) => direction.toleratedCost.answers[id]),
      defaultStyle: await choose(direction.defaultStyle.question, v2DefaultStyleSchema.options, (id) => direction.defaultStyle.answers[id]),
    };
    const run = await runKestrelCampaign({
      content, seed: values.seed!, intent,
      async provider(window, review) {
        showBrief(window);
        if (window.kind === "command") return editOrders(window, choose, review, !!values.demo);
        for (const line of window.routeContext) console.log(line);
        const terms = (route: typeof window.routes[number]) => `${kestrelLabel(route)} — ${window.routeTerms[route]}`;
        if (values.demo) window.routes.forEach((route) => console.log(terms(route)));
        const prompt = window.routes.length === 1
          ? "Only one response remains. Confirm it to finish the campaign."
          : "Choose the final response.";
        return { route: values.demo ? window.routes[0] : await choose(prompt, window.routes, terms) };
      },
      onConsequence(beat) {
        console.log(`\nAfter turn ${beat.cycle} — ${beat.headline}`);
        for (const line of beat.changes) console.log(`  ${line}`);
        console.log(beat.next);
      },
    });
    showEnding(run);
    if (values.export) await writeFile(values.export, JSON.stringify(run.session, null, 2) + "\n", { flag: "wx" });
  } finally {
    io?.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
