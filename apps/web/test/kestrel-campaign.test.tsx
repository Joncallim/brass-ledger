import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { resolveKestrelContent } from "@brass-ledger/content";
import { readKestrelCampaign, startKestrelCampaign, submitKestrelOrders } from "@brass-ledger/headless";
import { kestrelLabel, type KestrelPlay, type V2CampaignWindow } from "@brass-ledger/shared";
import { Debrief, Outcome, Reveal } from "../src/kestrel/Campaign";
import { Orders } from "../src/kestrel/Orders";
import { Log } from "../src/kestrel/Reports";

const content = resolveKestrelContent();
const intent = {
  mainPriority: "beacon-security", redLine: "partner-consultation", toleratedCost: "reserve-strain", defaultStyle: "quiet-preparation",
} as const;
const id = "bf87067e-4549-4f2a-80b8-81ce087bd57d";
const noop = () => {};
const html = (value: string) => value.replaceAll("&", "&amp;").replaceAll("'", "&#x27;").replaceAll('"', "&quot;");
const view = (play: KestrelPlay) => ({ play, id });

function playthrough() {
  const choices = [
    ["formal-consultation-agreement", "protect-lattice-c1"], ["reroute-and-monitor", "protect-lattice-c2"],
    ["hold-reserve", "protect-lattice-c3"], [], ["emergency-consolidation"],
  ];
  let session = startKestrelCampaign({ content, seed: "crosswind-ledger-31", intent });
  const history = [readKestrelCampaign(session, content)];
  for (const cycle of [1, 2, 3, 4, 5, 6]) {
    const current: V2CampaignWindow = history.at(-1)!.windows.at(-1)!;
    const draft = current.kind === "confrontation" ? { route: current.routes[0] } : {
      dispositions: current.issues.map(issue => {
        const order = issue.orders.find(({ id }) => choices[cycle - 1]!.includes(id));
        return order && order.id !== issue.recommendedOrderId
          ? { issueId: issue.id, kind: "intervene", orderId: order.id } : { issueId: issue.id, kind: "delegate" };
      }),
      latticeTargetOverride: cycle === 4 ? "operational-sequence" : null,
    };
    session = submitKestrelOrders(session, content, { ...draft, cycle, expectedRevision: current.revision });
    history.push(readKestrelCampaign(session, content));
  }
  return history;
}

const run = playthrough();

test("every command presents the actual staff recommendations, dissent and current limits without foresight", () => {
  for (const play of run.slice(0, 6)) {
    const current = play.windows.at(-1)!;
    const markup = renderToStaticMarkup(<Orders view={view(play)} busy={false} error={null}
      submit={noop} refresh={noop} clearError={noop}/>);
    for (const text of [current.title, current.situation, current.brief.judgement, current.brief.warning.text]) {
      assert.ok(markup.includes(html(text)), text);
    }
    for (const secret of Object.values(content.story.opponentRecord)) assert.ok(!markup.includes(html(secret)));
    if (current.kind === "command") {
      assert.equal(markup.match(/class="assignment"/g)?.length, current.issues.length);
      assert.ok(markup.includes("0 of 2 changes used"));
      for (const issue of current.issues) {
        const staff = issue.orders.find(order => order.id === issue.recommendedOrderId)!;
        assert.ok(!staff.personal);
        assert.ok(markup.includes("<h3>" + html(staff.label) + "</h3>"));
        for (const line of issue.reasons) assert.ok(markup.includes(html(line)), line);
        if (issue.dissent) assert.ok(markup.includes(html(issue.dissent)));
      }
      if (current.collection) {
        assert.equal(markup.match(/name="question"/g)?.length, current.collection.targets.length);
        assert.equal(markup.match(/Staff choice/g)?.length, 1);
      }
    } else {
      assert.equal(markup.match(/name="route"/g)?.length, current.routes.length);
      for (const route of current.routes) assert.ok(markup.includes(kestrelLabel(route)));
    }
  }
});

test("a crowded reveal shows the key changes first, keeps the rest available and preserves the original log", () => {
  let overflow = 0;
  for (const play of run.slice(1, 6)) {
    const beat = play.consequences.at(-1)!;
    const markup = renderToStaticMarkup(<Reveal play={play} advance={noop}/>);
    const log = renderToStaticMarkup(<Log play={play}/>);
    const primary = markup.split('<details class="more">')[0]!;
    for (const line of [beat.headline, ...beat.changes.slice(0, 4)]) assert.ok(primary.includes(html(line)));
    for (const line of beat.changes.slice(4)) {
      overflow++;
      assert.ok(!primary.includes(html(line)));
      assert.ok(markup.includes(html(line)));
    }
    for (const line of [beat.headline, ...beat.changes, ...beat.orders]) assert.ok(log.includes(html(line)), line);
    for (const secret of Object.values(content.story.opponentRecord)) assert.ok(!markup.includes(html(secret)));
  }
  assert.ok(overflow > 0);
});

test("only the debrief reveals the opponent's history, alongside the six reports as originally displayed", () => {
  const play = run.at(-1)!;
  const outcome = renderToStaticMarkup(<Outcome view={view(play)} advance={noop}/>);
  const debrief = renderToStaticMarkup(<Debrief view={view(play)} back={noop} restart={noop}/>);
  assert.ok(outcome.includes(kestrelLabel(play.debrief!.outcome.classification)));
  for (const [i, earlier] of run.slice(0, 6).entries()) {
    const before = earlier.windows.at(-1)!;
    const truth = play.debrief!.whatActuallyHappened[i]!;
    assert.ok(!outcome.includes(html(truth)));
    for (const text of [truth, before.title, before.brief.judgement, before.brief.warning.text, before.brief.gap, before.brief.watch]) {
      assert.ok(debrief.includes(html(text)), text);
    }
  }
});
