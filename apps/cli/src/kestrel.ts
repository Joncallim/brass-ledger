import { createInterface } from "node:readline";
import { readFile, writeFile } from "node:fs/promises";
import { resolveKestrelContent } from "@brass-ledger/content";
import { parseArgs } from "node:util";
import { kestrelLabel, replayKestrelCampaign, runKestrelCampaign, type KestrelCampaignRun } from "@brass-ledger/headless";
import {
  v2DefaultStyleSchema, v2MainPrioritySchema, v2RedLineSchema, v2ToleratedCostSchema,
  type V2CampaignWindow, type V2IssueDisposition,
} from "@brass-ledger/shared";

const baseline = {
  mainPriority: "ravellan-understanding", redLine: "civilian-shipping",
  toleratedCost: "weaker-deterrence", defaultStyle: "partner-consultation",
} as const;

function showBrief(window: V2CampaignWindow) {
  const { brief, position } = window;
  console.log(`\nTurn ${window.cycle} — ${window.situation}\n`);
  console.log(`${brief.heading}: ${brief.judgement}`);
  for (const report of brief.basis) console.log(`  ${report.report}\n    ${report.source}. ${report.limitations.join(" ")}`);
  for (const report of brief.contrary) console.log(`  Contrary report: ${report.report} ${report.limitations.join(" ")}`);
  console.log(`Gap: ${brief.gap}\n${brief.watch}\n${brief.warning.text}`);
  if (brief.warning.report) console.log(`Warning source: ${brief.warning.report.report} ${brief.warning.report.limitations.join(" ")}`);
  if (brief.update) console.log(brief.update);
  if (brief.newCollectionReport) console.log(`New collection report: ${brief.newCollectionReport.report} ${brief.newCollectionReport.limitations.join(" ")}`);
  console.log(`Beacon: ${position.beaconExposure} / ${position.beaconPreparation}. Reserve: ${position.reserveCondition}. Partner: ${position.partnerConsent}. Consultation: ${position.consultationPromise}.`);
  if (window.claim) console.log(`${window.claim} ${window.claimCost ?? ""}`);
}

function showEnding({ debrief }: KestrelCampaignRun) {
  console.log(`\nOutcome — ${kestrelLabel(debrief.outcome.classification)}`);
  console.log(`Beacon ${debrief.outcome.beaconHeld ? "held" : "lost"}. Partner access ${debrief.outcome.partnerAccess ? "survived" : "was withdrawn"}.`);
  if (debrief.outcome.severeCosts.length) console.log(`Severe costs: ${debrief.outcome.severeCosts.map(kestrelLabel).join(", ")}.`);
  console.log("\nWhat HQ believed");
  debrief.whatHqBelieved.forEach((brief, i) => {
    console.log(`  Turn ${i + 1}: ${brief.judgement} ${brief.warning.text}`);
    for (const line of [...brief.basis, ...brief.contrary]) console.log(`    ${line.report}`);
    if (brief.newCollectionReport) console.log(`    ${brief.newCollectionReport.report}`);
    if (brief.update) console.log(`    ${brief.update}`);
  });
  console.log("\nWhat actually happened");
  debrief.whatActuallyHappened.forEach((line, i) => console.log(`  Turn ${i + 1}: ${line}`));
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
    options.forEach((option, index) => console.log(`  ${index + 1}. ${display(option)}${index === defaultIndex ? " (staff default)" : ""}`));
    while (true) {
      process.stdout.write(defaultIndex === undefined ? "Choose a number: " : "Choose a number, or Enter to keep the default: ");
      const line = await lines.next();
      if (line.done) throw new Error("Input ended before the campaign was complete.");
      const answer = line.value.trim();
      if (answer === "" && defaultIndex !== undefined) return options[defaultIndex]!;
      if (/^\d+$/.test(answer) && Number(answer) >= 1 && Number(answer) <= options.length) return options[Number(answer) - 1]!;
      console.log("Choose one of the numbered options.");
    }
  }
  try {
    console.log("BRASS LEDGER · KESTREL STRAIT\nYou command the coalition HQ charged with keeping Beacon and retaining partner access.");
    const intent = values.demo ? baseline : {
      mainPriority: await choose("What matters most?", v2MainPrioritySchema.options, kestrelLabel),
      redLine: await choose("What must staff protect?", v2RedLineSchema.options, kestrelLabel),
      toleratedCost: await choose("Which temporary cost can you accept?", v2ToleratedCostSchema.options, kestrelLabel),
      defaultStyle: await choose("How should HQ normally act?", v2DefaultStyleSchema.options, kestrelLabel),
    };
    const run = await runKestrelCampaign({
      content, seed: values.seed!, intent,
      async provider(window) {
        showBrief(window);
        if (window.kind === "confrontation") return {
          route: values.demo ? window.routes[0] : await choose("Choose the final response.", window.routes, (route) => `${kestrelLabel(route)} — ${window.routeTerms[route]}`),
        };
        const dispositions: V2IssueDisposition[] = [];
        let remaining: number = window.attention;
        for (const issue of window.issues) {
          const defaults = issue.orders.find(({ id }) => id === issue.recommendedOrderId)!;
          console.log(`\n${kestrelLabel(issue.officer)} · ${kestrelLabel(issue.id.replace(/^c\d-/, ""))}: ${defaults.label}\n  ${issue.reasons.join(" ")}`);
          if (issue.dissent) console.log(`  ${issue.dissent}`);
          const options = [defaults, ...issue.orders.filter(({ id }) => id !== defaults.id)];
          const choice = values.demo || remaining === 0 ? defaults : await choose(
            `Order for this issue (${remaining} personal interventions left)`, options,
            ({ label, id, terms }) => `${id === defaults.id ? "Delegate" : "Intervene"} · ${label}${terms.length ? ` — ${terms.join(" ")}` : ""}`, 0,
          );
          if (choice.id === defaults.id) dispositions.push({ issueId: issue.id, kind: "delegate" });
          else {
            dispositions.push({ issueId: issue.id, kind: "intervene", orderId: choice.id });
            remaining -= 1;
          }
        }
        const target = window.collection && !values.demo
          ? await choose("Lattice: which question should HQ ask? This costs no intervention.",
            window.collection.targets, kestrelLabel, 0) : null;
        return { dispositions, ...(target ? { latticeTargetOverride: target } : {}) };
      },
      onConsequence(beat) {
        console.log(`\nAfter turn ${beat.cycle}`);
        for (const line of [...beat.orders, ...beat.changes]) console.log(`  ${line}`);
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
