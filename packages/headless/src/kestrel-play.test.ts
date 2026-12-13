import test from "node:test";
import assert from "node:assert/strict";
import { resolveKestrelContent } from "@brass-ledger/content";
import {
  type V2CampaignWindow, type V2LatticeTarget, type V2StandingIntent,
  kestrelReports, kestrelBriefingSchema, kestrelPlaySchema,
} from "@brass-ledger/shared";
import {
  readKestrelCampaign, replayKestrelCampaign, reviewKestrelOrders, runKestrelCampaign, startKestrelCampaign,
  submitKestrelOrders,
} from "./v2-campaign";

const content = resolveKestrelContent();
const intent: V2StandingIntent = {
  mainPriority: "beacon-security", redLine: "partner-consultation", toleratedCost: "reserve-strain", defaultStyle: "quiet-preparation",
};

function draft(window: V2CampaignWindow, ids: string[] = [], target?: V2LatticeTarget) {
  assert.equal(window.kind, "command");
  return {
    dispositions: window.issues.map((issue) => {
      const order = issue.orders.find(({ id }) => ids.includes(id));
      return !order || order.id === issue.recommendedOrderId ? { issueId: issue.id, kind: "delegate" }
        : { issueId: issue.id, kind: "intervene", orderId: order.id };
    }),
    ...(target && window.collection?.defaultTarget !== target ? { latticeTargetOverride: target } : {}),
  };
}

test("the same authority validates revisions, previews, corrections, save recovery and final replay", async () => {
  const opening = { content, seed: "crosswind-ledger-31", intent };
  assert.deepEqual(kestrelBriefingSchema.parse(content.story.opening), content.story.opening);
  let session = startKestrelCampaign(opening);
  const choices = [
    ["formal-consultation-agreement", "protect-lattice-c1"], ["reroute-and-monitor", "protect-lattice-c2"],
    ["hold-reserve", "protect-lattice-c3"], [], ["emergency-consolidation"],
  ];
  const captured: V2CampaignWindow[] = [];
  for (let cycle = 1; cycle <= 6; cycle++) {
    const before = JSON.stringify(session);
    const readout = readKestrelCampaign(JSON.parse(before), content);
    const window = readout.windows.at(-1)!;
    assert.equal(window.cycle, cycle);
    assert.equal(readout.debrief, null);
    assert.deepEqual(readout.windows.slice(0, -1), captured);
    assert.doesNotMatch(JSON.stringify(readout), /genuine_preparation|matchedPolicyRowId|supportingInstanceIds|publicCaseBasis|initialState|\bseed\b|actionLedger|whatActuallyHappened/);
    assert.throws(() => kestrelPlaySchema.parse({ ...readout, state: session.state }));
    const stamp = { cycle, expectedRevision: window.revision };
    const orders = { ...stamp, ...(window.kind === "command" ? draft(window, choices[cycle - 1], cycle === 4 ? "operational-sequence" : undefined) : { route: window.routes[0] }) };
    const stampBefore = JSON.stringify(orders);
    assert.equal(reviewKestrelOrders(session, content, orders).valid, true);
    assert.equal(reviewKestrelOrders(session, content, { ...orders, expectedRevision: 0 }).valid, false);
    assert.equal(reviewKestrelOrders(session, content, { ...orders, answer: "provide recommendation" }).valid, false);
    if (cycle === 1) {
      const release = reviewKestrelOrders(session, content, { ...stamp, ...draft(window) });
      assert.ok(release.valid && release.notices.some((notice) => notice.includes("Lattice")));
    }
    if (cycle === 5) {
      const combined = reviewKestrelOrders(session, content, orders);
      assert.ok(combined.valid && combined.notices.some(line => line.includes("cancel each other’s effect on coverage")
        && line.includes("from brittle to strained")));
      const invalid = { ...stamp, ...draft(window, ["act-then-inform", "emergency-consolidation"]) };
      const result = reviewKestrelOrders(session, content, invalid);
      assert.ok(!result.valid && result.message.includes("Act then inform"));
      assert.throws(() => submitKestrelOrders(session, content, invalid));
      assert.equal(reviewKestrelOrders(session, content, { ...orders, latticeTargetOverride: "operational-sequence" }).valid, false);
      assert.ok(window.kind === "command" && window.collection?.previous === "operational-sequence");
    }
    assert.equal(JSON.stringify(session), before);
    assert.equal(JSON.stringify(orders), stampBefore);
    captured.push(window);
    session = submitKestrelOrders(session, content, orders);
    assert.throws(() => submitKestrelOrders(session, content, orders));
  }
  const completed = readKestrelCampaign(session, content);
  const reroute = captured[2]!.brief;
  assert.match(reroute.collectionNote!, /diverted shipping on turn 2/);
  assert.match(reroute.newCollectionReport!.source, /reroute/);
  assert.match(captured[4]!.brief.collectionNote!, /redirected Lattice/);
  assert.match(captured[5]!.brief.collectionNote!, /staff chose/);
  assert.equal(kestrelReports(captured[5]!.brief).filter(({ roles }) => roles.includes("New report")).length, 1);
  assert.deepEqual(completed.windows, captured);
  assert.deepEqual(completed.debrief!.whatHqBelieved, captured.map(({ brief }) => brief));
  assert.equal(completed.debrief!.position.partnerAuthority, "joint");
  assert.match(completed.debrief!.recap.join(" "), /consultation promise made on turn 1 was kept/);
  assert.deepEqual(completed.debrief, replayKestrelCampaign(session, content).debrief);
  const old = structuredClone(session);
  Object.assign(old.identity, { rulesetVersion: "0.7.0-prototype" });
  assert.throws(() => readKestrelCampaign(old, content));
});

test("the menu discloses the known overreaction cost, even on a paired threshold route", async () => {
  for (const route of ["quiet-denial", "joint-visible-denial"] as const) {
    const run = await runKestrelCampaign({
      content, seed: "crosswind-ledger-31",
      intent: { ...intent, redLine: "reserve-readiness", toleratedCost: "political-friction", defaultStyle: "visible-deterrence" },
      provider(window) {
        if (window.kind === "command") return draft(window);
        assert.ok(window.routes.includes(route));
        assert.match(window.routeTerms["joint-visible-denial"]!, /concession.*overreaction/);
        assert.doesNotMatch(window.routeTerms["quiet-denial"]!, /overreaction/);
        return { route };
      },
    });
    assert.equal(run.debrief.outcome.severeCosts.includes("overreaction"), route === "joint-visible-denial");
  }
});

test("paid reports arrive on time even with no Lattice and no change in the headline", async () => {
  const run = await runKestrelCampaign({
    content, seed: "harbor-oath-13", intent,
    provider(window) {
      return window.kind === "command" ? draft(window, ["focus-staging-collection", "request-partner-liaison"]) : { route: window.routes[0] };
    },
  });
  assert.match(run.windows[3]!.brief.newCollectionReport!.source, /Focused/);
  assert.match(run.windows[4]!.brief.newCollectionReport!.source, /liaison/);
  assert.match(run.windows[4]!.brief.collectionNote!, /owe the partner/);
  assert.equal(run.debrief.position.liaisonObligation, "fulfilled");
  assert.match(run.debrief.recap.join(" "), /liaison agreement was fulfilled/);
});

test("the last turn names an order once, explains offsetting reserve effects and retains earlier breaches", async () => {
  const play = (orders: string[]) => runKestrelCampaign({
    seed: "kestrel-proof-2", content,
    intent: {
      mainPriority: "ravellan-understanding", redLine: "reserve-readiness",
      toleratedCost: "weaker-deterrence", defaultStyle: "quiet-preparation",
    },
    provider(window) {
      if (window.kind === "confrontation") return { route: window.routes[0] };
      return draft(window, orders, window.cycle === 4 ? "operational-sequence" : window.cycle === 5 ? "landing-force-staging" : undefined);
    },
  });
  const late = await play(["formal-consultation-agreement", "reroute-and-monitor", "joint-non-attributive-warning",
    "visible-reinforce-beacon", "act-then-inform"]);
  const result = late.consequences[4]!;
  const recap = late.debrief.recap.join(" ");
  assert.match(result.headline, /Act then inform.*broke the consultation promise/);
  assert.equal(recap.match(/Act then inform/g)?.length, 1);
  assert.match(recap, /Reinforcement used the readiness gained from consolidation. The reserve stayed usable/);
  const early = await play(["formal-consultation-agreement", "reroute-and-monitor", "public-accusation",
    "routine-contact", "press-visible-advantage", "honour-consultation"]);
  assert.match(early.consequences[4]!.headline, /Consultation could not restore access/);
  assert.doesNotMatch(JSON.stringify(early.consequences), /We met our commitments/);
  assert.match(early.debrief.recap.join(" "), /broke the consultation promise made on turn 1.*still withheld access/);
});

test("the same patrol can keep or break a promise, and a joint warning alone never creates a fast channel", async () => {
  const patrol = async (promise: boolean, statement: string) => {
    const start = startKestrelCampaign({ content, seed: "harbor-oath-13", intent });
    const first = readKestrelCampaign(start, content).windows[0]!;
    const after = submitKestrelOrders(start, content, {
      ...draft(first, [promise ? "formal-consultation-agreement" : "informal-liaison"]),
      cycle: 1, expectedRevision: first.revision,
    });
    const second = readKestrelCampaign(after, content).windows[1]!;
    const orders = { ...draft(second, ["visible-patrol-surge", statement]), cycle: 2, expectedRevision: second.revision };
    const review = reviewKestrelOrders(after, content, orders);
    assert.ok(review.valid);
    const played = readKestrelCampaign(submitKestrelOrders(after, content, orders), content);
    const result = played.consequences.at(-1)!;
    return { notices: review.notices.join(" "), headline: result.headline, details: result.changes.join(" "), position: played.windows[2]!.position };
  };
  const together = await patrol(true, "joint-non-attributive-warning");
  assert.equal(together.position.consultationPromise, "active");
  assert.match(together.headline, /fast channel and joint warning/);
  const alone = await patrol(false, "joint-non-attributive-warning");
  assert.match(alone.notices, /Without the fast channel/);
  assert.match(alone.headline, /coordination needed a fast channel/);
  const accused = await patrol(true, "public-accusation");
  assert.equal(accused.position.consultationPromise, "breached");
  assert.match(accused.headline, /without a joint warning.*patrol and your public accusation broke/);
  assert.match(accused.details, /cooperative to conditional because you chose “Send a visible patrol” and “Accuse Ravellan publicly”/);
  const silent = await patrol(true, "remain-silent");
  assert.match(silent.headline, /without a joint warning.*broke/);
  assert.doesNotMatch(silent.notices + silent.headline, /public accusation/);
});

test("a sustained lull stays ambiguous and joint authority can outlast the need for a joint show of force", async () => {
  for (const seed of ["dawn-3507", "beam-2290"]) {
    const run = await runKestrelCampaign({
      content, seed, intent: {
        mainPriority: "partner-cooperation", redLine: "civilian-shipping", toleratedCost: "reserve-strain",
        defaultStyle: seed === "dawn-3507" ? "quiet-preparation" : "partner-consultation",
      },
      provider(window) {
        if (window.kind === "confrontation") return { route: window.routes[0] };
        return draft(window, ["protect-lattice-c1", "quiet-escort", "protect-lattice-c2", "hold-reserve",
          "protect-lattice-c3", "quiet-reinforce-beacon", "emergency-consolidation"],
        window.cycle === 4 && seed === "dawn-3507" ? "auxiliary-tasking" : window.cycle === 5 ? "landing-force-staging" : undefined);
      },
    });
    assert.match(run.windows[2]!.situation, /Ravellan’s patrols have pulled back/);
    for (const [index, count] of [[3, 2], [4, 3]] as const) {
      assert.match(run.windows[index]!.situation, new RegExp("kept their distance for " + count + " turns"));
      assert.match(run.debrief.whatActuallyHappened[index]!, new RegExp("on hold for " + count + " turns"));
    }
    const final = run.windows[5]!;
    assert.equal(final.kind, "confrontation");
    assert.equal(final.position.partnerAuthority, "joint");
    assert.deepEqual(final.routes, ["quiet-denial"]);
    assert.match(final.routeContext.join(" "), /already fully behind us.*spend reserves/);
    assert.doesNotMatch(JSON.stringify(run.windows), /pressure campaign on hold|opening threat was a bluff|testing for a weakness/);
    assert.deepEqual(run.debrief, replayKestrelCampaign(run.session, content).debrief);
  }
});

test("the debrief distinguishes becoming ready from remaining ready and the briefing explains a depleted reserve", async () => {
  const run = await runKestrelCampaign({
    content, seed: "tide-6728", intent: {
      mainPriority: "partner-cooperation", redLine: "civilian-shipping",
      toleratedCost: "weaker-deterrence", defaultStyle: "quiet-preparation",
    },
    provider(window) {
      if (window.kind === "confrontation") return { route: window.routes[0] };
      return draft(window, ["protect-lattice-c1", "protect-lattice-c2", "maintain-current-coverage",
        "protect-lattice-c3", "visible-reinforce-beacon", "keep-reserve-forward"],
      window.cycle === 4 ? "landing-force-staging" : undefined);
    },
  });
  const history = run.debrief.whatActuallyHappened;
  assert.match(history[1]!, /preparations were now complete/);
  for (const row of history.slice(2, 5)) {
    assert.match(row, /ready/);
    assert.doesNotMatch(row, /continued to prepare|pushed ahead with preparations/);
  }
  assert.match(history[5]!, /stopped short of a seizure/);
  const final = run.windows[5]!;
  assert.equal(final.kind, "confrontation");
  assert.deepEqual(final.routes, ["quiet-denial"]);
  assert.match(final.routeContext.join(" "), /reserve is too depleted/);
  assert.doesNotMatch(JSON.stringify(run.windows), /kept its forces ready|remained ready|preparations were now complete/);
  assert.deepEqual(run.debrief, replayKestrelCampaign(run.session, content).debrief);
});
