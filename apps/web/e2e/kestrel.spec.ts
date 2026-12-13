import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { KestrelSessionView, V2CampaignWindow, V2LatticeTarget, V2StandingIntent } from "@brass-ledger/shared";

const url = "/kestrel/";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const finalResponse = (page: Page) => page.locator(".responses input");
const issue = (page: Page, id: string) => page.locator(".assignment").filter({ has: page.locator("#" + id) });
const payloads = /"seed":|publicCaseBasis|matchedPolicyRowId|actionLedger|initialState|definitionId|evidenceOrigin|instanceId|diagnosticity|basisPattern|genuine_preparation|coercive_feint/;
const asView = (data: KestrelSessionView) => {
  expect(JSON.stringify(data)).not.toMatch(payloads);
  if (!data.play.debrief) expect(JSON.stringify(data)).not.toMatch(/whatActuallyHappened|whatHqBelieved/);
  return data;
};

async function start(page: Page) {
  await page.goto(url);
  await button(page, "Begin campaign").click();
  await expect(page.getByText(/Ravellan is harassing ships/)).toBeVisible();
  await expect(button(page, "Take command")).toBeDisabled();
  for (const name of ["Keep Beacon secure", "Partner consultation", "Strain on the reserve", "Prepare quietly"]) {
    await page.getByRole("radio", { name, exact: true }).check();
  }
  const created = page.waitForResponse(response => response.url().endsWith("/api/kestrel/sessions"));
  await button(page, "Take command").click();
  const response = await created;
  expect(Object.keys(response.request().postDataJSON())).toEqual(["intent"]);
  await expect(page.getByRole("heading", { name: "Set the watch" })).toBeVisible();
  return asView(await response.json());
}

async function change(page: Page, id: string, choice: string) {
  const article = issue(page, id);
  const toggle = article.getByRole("button", { name: /^(Change|Close) / });
  if (await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
  await article.getByRole("radio", { name: new RegExp("^" + choice) }).check();
  await toggle.click();
}

async function commit(page: Page, terminal = false) {
  await button(page, terminal ? "Review response" : "Review orders").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const posted = page.waitForResponse(response => response.url().endsWith("/orders"));
  await button(page, terminal ? "Commit response" : "Issue orders").click();
  const response = await posted;
  expect(response.status()).toBe(200);
  const body = response.request().postDataJSON();
  expect(Object.keys(body).sort()).toEqual(terminal
    ? ["cycle", "expectedRevision", "route"] : ["cycle", "dispositions", "expectedRevision", "latticeTargetOverride"]);
  if (!terminal) {
    expect(body.dispositions.filter((order: { kind: string }) => order.kind === "intervene").length).toBeLessThanOrEqual(2);
    for (const order of body.dispositions) {
      expect(Object.keys(order).sort()).toEqual(order.kind === "delegate" ? ["issueId", "kind"] : ["issueId", "kind", "orderId"]);
    }
  }
  const view = asView(await response.json());
  await expect(page.locator(terminal ? ".outcome" : ".reveal")).toBeVisible();
  await expect(page.locator(".progress")).toContainText(terminal ? "Complete" : "Turn " + body.cycle + " / 6");
  return { body, view };
}

async function advance(page: Page) {
  await page.locator(".reveal .primary").click();
  await expect(page.locator(".agenda")).toBeVisible();
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await expect(page.locator(".action-bar .primary")).toBeInViewport();
}

test("Kestrel plays six turns, cancels and corrects drafts, imports the verified replay and rejects an altered file", async ({ page }) => {
  test.setTimeout(60_000);
  const errors: Error[] = [];
  page.on("pageerror", error => errors.push(error));
  const opening = await start(page);
  await expect(page.getByText("0 of 2 changes used")).toBeVisible();
  await button(page, "Review orders").click();
  await expect(page.getByRole("dialog")).toContainText(/Releasing the team closes it/);
  await button(page, "Edit").click();
  await change(page, "c1-partner-consultation", "Promise consultation");
  await change(page, "c1-lattice-investment", "Protect Lattice");
  await button(page, "Change Beacon watch").click();
  await expect(page.getByRole("radio", { name: /Keep the routine watch/ })).toBeDisabled();
  await expect(page.getByText(/Both changes are in use/)).toBeVisible();
  await issue(page, "c1-lattice-investment").getByRole("button", { name: "Return to staff" }).click();
  await expect(page.getByRole("radio", { name: /Keep the routine watch/ })).toBeEnabled();
  await change(page, "c1-lattice-investment", "Protect Lattice");
  const first = await commit(page);
  expect(first.body.dispositions[0]).toEqual({ issueId: "c1-beacon-watch", kind: "delegate" });
  expect(first.view.play.windows[0]).toEqual(opening.play.windows[0]);
  await page.reload();
  await expect(page.locator(".reveal")).toContainText(/opened a fast channel/);
  await expect(page.locator(".progress")).toContainText("Turn 1 / 6");
  await advance(page);
  await expect(page.locator(".progress")).toContainText("Turn 2 / 6");
  await change(page, "c2-shipping-response", "Reroute and monitor");
  await change(page, "c2-lattice-investment", "Protect Lattice");
  await commit(page);
  await expect(page.locator(".arrival")).toContainText(/You diverted shipping on turn 2/);
  await advance(page);
  await expect(page.locator(".arrival")).toHaveCount(1);
  await expect(page.locator(".arrival")).toContainText("Monitoring after the shipping reroute");
  await change(page, "c3-reserve-posture", "Hold the reserve");
  await change(page, "c3-lattice-investment", "Protect Lattice");
  await commit(page);
  await advance(page);
  const questions = page.locator(".questions");
  await expect(questions.getByRole("radio")).toHaveCount(3);
  await questions.getByRole("radio", { name: /Recent operations/ }).check();
  await expect(page.getByText("0 of 2 changes used")).toBeVisible();
  const fourth = await commit(page);
  expect(fourth.body.latticeTargetOverride).toBe("operational-sequence");
  expect(fourth.view.play.windows.at(-1)!.brief.collectionNote).toContain("you redirected Lattice");
  await advance(page);
  await expect(questions.getByRole("radio")).toHaveCount(2);
  await expect(questions.getByRole("radio", { name: /Recent operations/ })).toHaveCount(0);
  await change(page, "c5-reserve-decision", "Consolidate the reserve");
  await change(page, "c5-partner-authority", "Act then inform");
  await expect(page.getByRole("status")).toContainText("Act then inform needs open reinforcement or a public claim");
  await expect(button(page, "Review orders")).toBeDisabled();
  await expect(issue(page, "c5-reserve-decision")).toContainText("Consolidate the reserve");
  await change(page, "c5-partner-authority", "Honour consultation");
  await questions.getByRole("radio", { name: /Pressure vessels/ }).check();
  await questions.getByRole("radio", { name: /Landing forces/ }).check();
  await button(page, "Review orders").click();
  await expect(page.getByRole("dialog")).toContainText(/cancel each other’s effect on coverage/);
  await page.keyboard.press("Escape");
  const fifth = await commit(page);
  expect(fifth.body.latticeTargetOverride).toBeNull();
  await advance(page);
  await expect(button(page, "Review response")).toBeDisabled();
  await expect(page.locator(".briefing .warning")).toHaveCount(1);
  await expect(page.locator(".context")).toContainText("Joint");
  await finalResponse(page).first().check();
  const { view } = await commit(page, true);
  expect(view.play.debrief!.whatHqBelieved).toEqual(fifth.view.play.windows.map(w => w.brief));
  await expect(page.locator(".account")).toContainText("consultation promise made on turn 1 was kept");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Save replay" }).click();
  const replay = await readFile(await (await download).path());
  const archive = JSON.parse(replay.toString());
  expect(archive.state.terminal).toEqual(view.play.debrief!.outcome);
  await button(page, "Read debrief").click();
  await expect(page.locator(".compare")).toHaveCount(6);
  const history = await page.locator(".timeline").innerText();
  await page.reload();
  await expect(page.locator(".timeline")).toHaveText(history, { useInnerText: true });
  await button(page, "Main menu").click();
  await button(page, "Campaigns & replays").click();
  const file = page.getByLabel("Choose replay");
  await file.setInputFiles({ name: "altered.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...archive, revision: 100 })) });
  await expect(page.getByRole("alert")).toContainText("altered files cannot be opened");
  await file.setInputFiles({ name: "campaign.json", mimeType: "application/json", buffer: replay });
  await expect(page.locator(".timeline")).toHaveText(history, { useInnerText: true });
  await button(page, "Campaign log").click();
  await page.getByText("Turn 1 · Set the watch").click();
  await expect(page.getByRole("dialog")).toContainText("You · Promise consultation");
  await page.keyboard.press("Escape");
  await button(page, "Play again").click();
  await expect(button(page, "Take command")).toBeDisabled();
  expect(errors).toEqual([]);
});

test("two live windows cannot both advance a save, and a refresh never resends a draft", async ({ page, context }) => {
  const initial = await start(page);
  const second = await context.newPage();
  await second.goto(url);
  await button(second, "Continue · Turn 1").click();
  await change(second, "c1-partner-consultation", "Promise consultation");
  await button(second, "Review orders").click();
  const { view } = await commit(page);
  const conflict = second.waitForResponse(response => response.url().endsWith("/orders"));
  await button(second, "Issue orders").click();
  expect((await conflict).status()).toBe(409);
  await expect(second.getByText(/draft was discarded/)).toBeVisible();
  await expect(second.getByRole("heading", { name: "Ships under pressure" })).toBeVisible();
  await expect(second.getByText("0 of 2 changes used")).toBeVisible();
  await second.reload();
  await expect(second.getByRole("heading", { name: "Ships under pressure" })).toBeVisible();
  const session = await page.request.get("/api/kestrel/sessions/" + initial.id);
  expect(await session.json()).toEqual(view);
  expect((await page.request.get("/api/kestrel/sessions/" + initial.id + "/export")).status()).toBe(409);
  await second.close();
});

test("an interrupted issue preserves an unsent draft and recovers a saved decision without posting twice", async ({ page }) => {
  const first = await start(page);
  await change(page, "c1-partner-consultation", "Promise consultation");
  await button(page, "Review orders").click();
  const dialog = page.getByRole("dialog");
  const record = () => page.request.get("/api/kestrel/sessions/" + first.id).then(response => response.json());
  let attempts = 0;
  await page.route("**/orders", async route => {
    attempts++;
    // First lose the connection before dispatch. On retry let the real server
    // commit and then drop only its reply. Never invent a save or response.
    if (attempts > 1) expect((await route.fetch()).status()).toBe(200);
    await route.abort();
  });
  await button(page, "Issue orders").click();
  await expect(dialog.getByRole("alert")).toContainText("couldn’t confirm");
  await expect(dialog).toContainText("Promise consultation");
  expect(await record()).toEqual(first);
  expect(attempts).toBe(1);
  await button(page, "Issue orders").click();
  await expect(page.getByRole("status")).toContainText("connection dropped");
  await expect(page.locator(".reveal")).toContainText("opened a fast channel");
  await page.reload();
  await expect(page.locator(".reveal")).toContainText("opened a fast channel");
  expect((await record()).play.consequences).toHaveLength(1);
  expect(attempts).toBe(2);
});

test("phone command and reveal are usable by keyboard, including network recovery", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(url);
  await button(page, "Begin campaign").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("form")).toBeVisible();
  await fits(page);
  for (let index = 0; index < 4; index++) {
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
  }
  await expect(page.locator("input:checked")).toHaveCount(4);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(button(page, "Take command")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(button(page, "Review orders")).toBeEnabled();
  await fits(page);
  await page.keyboard.press("Tab");
  await expect(button(page, "Go to orders")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(button(page, "Change Beacon watch")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.route("**/review", route => route.abort(), { times: 1 });
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  await expect(button(page, "Try again")).toBeVisible();
  await expect(page.getByText(/out of reach/)).toBeVisible();
  await button(page, "Try again").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("1 of 2 changes used")).toBeVisible();
  await expect(button(page, "Review orders")).toBeEnabled();
  await button(page, "Review orders").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button(page, "Review orders")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(button(page, "Issue orders")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".reveal")).toBeVisible();
  await fits(page);
  await page.locator(".reveal .primary").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Ships under pressure" })).toBeVisible();
  await expect(page.getByText("0 of 2 changes used")).toBeVisible();
  await fits(page);
});

const intent: V2StandingIntent = {
  mainPriority: "beacon-security", redLine: "civilian-shipping",
  toleratedCost: "weaker-deterrence", defaultStyle: "quiet-preparation",
};
type Setup = {
  seed?: string; direction?: V2StandingIntent; lattice?: boolean; focused?: boolean; holdReserve?: boolean;
  targets?: V2LatticeTarget[]; fourth?: string; fifth?: string[];
};

async function resumeFixture(page: Page, setup: Setup) {
  const directory = process.env.KESTREL_PLAYWRIGHT_TEMP;
  if (!directory || path.dirname(directory) !== path.resolve(tmpdir())) throw new Error("No Playwright save directory");
  const { resolveKestrelContent } = await import("@brass-ledger/content");
  const { startKestrelCampaign, submitKestrelOrders, readKestrelCampaign } = await import("@brass-ledger/headless");
  const { createKestrelSaveStore } = await import("@brass-ledger/save-store");
  const content = resolveKestrelContent();
  const protect = (turn: number) => (setup.lattice ? "protect-lattice-c" : "leave-lattice-unprotected-c") + turn;
  const choices = [
    ["ordinary-watch", "informal-liaison", protect(1)],
    ["quiet-escort", "remain-silent", protect(2)],
    [setup.holdReserve ? "hold-reserve" : "forward-reserve-preparation", setup.focused ? "focus-staging-collection" : "maintain-current-coverage", "routine-contact", protect(3)],
    [setup.fourth ?? "recover-reserve", "do-not-request-liaison"],
    ...(setup.fifth ? [setup.fifth] : []),
  ];
  let session = startKestrelCampaign({ content, seed: setup.seed ?? "kestrel-lab-0", intent: setup.direction ?? intent });
  for (const [i, planned] of choices.entries()) {
    const current: V2CampaignWindow = readKestrelCampaign(session, content).windows.at(-1)!;
    if (current.kind !== "command") throw new Error("Overran campaign");
    const dispositions = current.issues.map(({ id, recommendedOrderId, orders }) => {
      const orderId = orders.find(order => planned.includes(order.id))?.id ?? recommendedOrderId;
      return orderId === recommendedOrderId ? { issueId: id, kind: "delegate" } : { issueId: id, kind: "intervene", orderId };
    });
    const target = setup.targets?.[i - 3];
    session = submitKestrelOrders(session, content, {
      expectedRevision: current.revision, cycle: current.cycle, dispositions,
      latticeTargetOverride: target && target !== current.collection?.defaultTarget ? target : null,
    });
  }
  // Store only through the normal backend adapter. The browser receives a resume link like any other player.
  const id = await createKestrelSaveStore(directory).create(session);
  // Establish the origin without starting another resume request that could race with this pointer.
  await page.goto("/kestrel/compass.svg");
  await page.evaluate(record => sessionStorage.setItem("brass-ledger:kestrel:tab", JSON.stringify(record)),
    { id, revision: session.revision, screen: "orders" });
  const opened = page.waitForResponse(response => response.url().endsWith("/sessions/" + id));
  await page.goto(url);
  const response = await opened;
  expect(response.status()).toEqual(200);
  const live = asView(await response.json());
  await expect(page.locator(".agenda")).toBeVisible();
  return live.play.windows.at(-1)!;
}

const quietForward = ["quiet-reinforce-beacon", "keep-reserve-forward", "honour-consultation"];
const visibleForward = ["visible-reinforce-beacon", "keep-reserve-forward", "act-then-inform"];

test("expiry keeps historical evidence, while a new landing report renews the warning", async ({ page }) => {
  const expired = await resumeFixture(page, { focused: true, fifth: quietForward });
  expect(expired.brief.warning.state).toBe("none");
  await expect(page.locator(".briefing .warning")).toContainText(/no current direct warning/);
  await expect(page.locator(".briefing")).toContainText(/too old to give direct warning/);
  await expect(page.getByRole("radio", { name: /Quiet denial/ })).toHaveCount(0);
  const fresh = await resumeFixture(page, { focused: true, lattice: true,
    targets: ["operational-sequence", "landing-force-staging"], fifth: [...quietForward, "hold-attribution"] });
  expect(fresh.brief.warning.state).toBe("usable");
  await expect(page.locator(".briefing .warning.active")).toHaveCount(1);
  await expect(page.locator(".briefing")).toContainText(/fresh sighting extends our warning/);
  await expect(page.getByRole("radio", { name: /Quiet denial/ })).toBeVisible();
  await page.getByRole("radio", { name: /Quiet denial/ }).check();
  await commit(page, true);
});

test("standing down and an emergency can each be the only option, with different stakes and outcomes", async ({ page }) => {
  const quiet = await resumeFixture(page, { seed: "kestrel-lab-2", fifth: quietForward });
  expect(quiet).toMatchObject({ kind: "confrontation", crisis: "pressure-receding", routes: ["quiet-denial"] });
  await expect(finalResponse(page)).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Confirm the only remaining response" })).toBeVisible();
  await expect(page.locator(".responses")).toContainText("As pressure lifts");
  await page.getByRole("radio", { name: /Quiet denial/ }).check();
  const won = await commit(page, true);
  expect(won.view.play.debrief!.outcome.classification).toBe("strategic-success");
  await expect(page.getByRole("heading", { name: "Strategic success" })).toBeVisible();
  const emergency = await resumeFixture(page, {
    direction: { ...intent, defaultStyle: "visible-deterrence" }, fourth: "press-visible-advantage", fifth: visibleForward,
  });
  expect(emergency).toMatchObject({ kind: "confrontation", crisis: "seizure-underway", routes: ["emergency-mobilisation"] });
  await expect(finalResponse(page)).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Confirm the only remaining response" })).toBeVisible();
  await page.getByRole("radio", { name: /Emergency mobilisation/ }).check();
  const lost = await commit(page, true);
  expect(lost.view.play.debrief!.outcome).toMatchObject({ classification: "political-defeat", beaconHeld: true, partnerAccess: false });
  await expect(page.getByRole("heading", { name: "Political defeat" })).toBeVisible();
  await expect(page.locator(".costs")).toContainText("Emergency surge");
});

for (const preparation of [true, false]) {
  const direction = preparation ? "preparation" : "coercion";
  const seed = preparation ? "kestrel-lab-0" : "kestrel-lab-2";
  const claim = preparation ? "preparing to seize Beacon" : "using pressure to intimidate or mislead us";

  test("the public " + direction + " claim needs authority and spends the source only once", async ({ page }) => {
    const current = await resumeFixture(page, {
      seed, focused: true, lattice: true, targets: [preparation ? "operational-sequence" : "auxiliary-tasking"],
    });
    expect(current.claim).toContain(claim);
    await expect(page.locator(".claim")).toContainText(claim);
    await expect(page.locator(".claim")).toContainText("permanently");
    await page.getByText("Reports supporting this claim").click();
    await expect(page.locator(".claim .receipt")).toHaveCount(2);
    await expect(issue(page, "c5-attribution").getByRole("heading")).toHaveText("Protect the source");
    await change(page, "c5-attribution", "Make the public claim");
    await expect(page.getByRole("status")).toContainText("needs immediate authority");
    await expect(button(page, "Review orders")).toBeDisabled();
    await change(page, "c5-partner-authority", "Act then inform");
    await expect(page.getByText("2 of 2 changes used")).toBeVisible();
    await page.getByRole("radio", { name: /Landing forces/ }).check();
    const fifth = await commit(page);
    expect(fifth.body.dispositions).toContainEqual({ kind: "intervene", issueId: "c5-attribution", orderId: "use-attribution" });
    await advance(page);
    await expect(page.getByRole("radio", { name: /Hold and expose/ })).toHaveCount(0);
    await expect(page.locator(".position")).toContainText(claim);
    await finalResponse(page).first().check();
    const { view } = await commit(page, true);
    expect(view.play.debrief!.position.usedClaim).toEqual({ turn: 5, claim: current.claim });
    expect(view.play.debrief!.outcome.severeCosts).toContain("attribution-source-exposed");
    await expect(page.locator(".costs")).toContainText("Protected source exposed");
    await expect(page.locator(".position")).toContainText(claim);
  });

  test("holding the " + direction + " case to the finale allows a distinct public response", async ({ page }) => {
    const current = await resumeFixture(page, {
      seed, lattice: true, direction: {
        ...intent, defaultStyle: "visible-deterrence",
        ...(!preparation && { mainPriority: "ravellan-understanding", toleratedCost: "political-friction" }),
      },
      targets: ["landing-force-staging", preparation ? "operational-sequence" : "auxiliary-tasking"], fifth: visibleForward,
    });
    expect(current.claim).toContain(claim);
    await expect(page.locator(".claim")).toContainText(claim);
    await page.getByRole("radio", { name: /Hold and expose/ }).check();
    await expect(page.locator(".responses")).toContainText("exposed permanently");
    const { view } = await commit(page, true);
    expect(view.play.debrief!.position.usedClaim).toEqual({ turn: 6, claim: current.claim });
    expect(view.play.debrief!.outcome.classification).toBe("costly-success");
    await expect(page.getByRole("heading", { name: "Costly success" })).toBeVisible();
    await expect(page.locator(".position")).toContainText(claim);
  });
}

test("when a seizure is underway, a joint response can exhaust the reserve without overreacting", async ({ page }) => {
  const end = await resumeFixture(page, {
    direction: { ...intent, redLine: "reserve-readiness", toleratedCost: "political-friction" }, lattice: true,
    targets: ["landing-force-staging", "operational-sequence"], fourth: "press-visible-advantage",
    fifth: ["quiet-reinforce-beacon", "emergency-consolidation", "political-concession"],
  });
  expect(end).toMatchObject({ kind: "confrontation", routes: ["quiet-denial", "joint-visible-denial", "hold-and-expose"] });
  await expect(finalResponse(page)).toHaveCount(3);
  await expect(page.getByRole("radio", { name: /Joint visible denial.*reserve brittle/ })).toBeVisible();
  await expect(page.locator(".responses")).not.toContainText("overreaction");
  await page.getByRole("radio", { name: /Joint visible denial/ }).check();
  const result = await commit(page, true);
  expect(result.view.play.debrief!.outcome.severeCosts).toContain("reserve-brittle");
  expect(result.view.play.debrief!.outcome.severeCosts).not.toContain("overreaction");
});

test("a visible response at a lesser confrontation flags overreaction before committing", async ({ page }) => {
  const end = await resumeFixture(page, {
    direction: { ...intent, mainPriority: "partner-cooperation", defaultStyle: "visible-deterrence" },
    holdReserve: true, fourth: "press-visible-advantage",
    fifth: ["visible-reinforce-beacon", "emergency-consolidation", "political-concession"],
  });
  expect(end).toMatchObject({ kind: "confrontation", crisis: "threshold-confrontation" });
  await expect(page.getByRole("radio", { name: /Joint visible denial.*overreaction/ })).toBeVisible();
  await page.getByRole("radio", { name: /Joint visible denial/ }).check();
  const response = await commit(page, true);
  expect(response.view.play.debrief!.outcome.severeCosts).toContain("overreaction");
  await expect(page.locator(".costs")).toContainText("Overreaction");
});

test("a coordinated patrol keeps the promise, and a missed Lattice investment leaves a narrower liaison path", async ({ page }) => {
  await start(page);
  await change(page, "c1-partner-consultation", "Promise consultation");
  await commit(page);
  await advance(page);
  await expect(issue(page, "c2-lattice-investment")).toHaveCount(0);
  await change(page, "c2-shipping-response", "Send a visible patrol");
  await change(page, "c2-public-posture", "Issue a joint warning");
  const second = await commit(page);
  expect(second.view.play.windows[2].position).toMatchObject({ consultationPromise: "active", partnerConsent: "cooperative" });
  await expect(page.locator(".account")).toContainText("brought the partner into the patrol");
  await advance(page);
  await expect(issue(page, "c3-reserve-posture")).toContainText("Intelligence recommends holding the reserve");
  await change(page, "c3-partner-reassurance", "Reassure the partner");
  await expect(issue(page, "c3-partner-reassurance")).toContainText("already cooperating fully");
  await commit(page);
  await advance(page);
  await expect(page.locator(".questions")).toHaveCount(0);
  await expect(issue(page, "c4-partner-liaison").getByRole("heading")).toHaveText("Rely on our own reports");
  await change(page, "c4-partner-liaison", "Request a partner liaison");
  await expect(issue(page, "c4-partner-liaison")).toContainText("owe the partner");
  const fourth = await commit(page);
  expect(fourth.body.latticeTargetOverride).toBeNull();
  await expect(page.locator(".arrival")).toContainText("Partner liaison report");
  await advance(page);
  await expect(page.locator(".position")).toContainText("Liaison obligation");
  await change(page, "c5-partner-authority", "Honour consultation");
  const fifth = await commit(page);
  expect(fifth.view.play.windows[5].position).toMatchObject({
    liaisonObligation: "fulfilled", partnerAuthority: "joint", consultationPromise: "honoured",
  });
  await advance(page);
  await finalResponse(page).first().check();
  await commit(page, true);
  await expect(page.locator(".account")).toContainText("liaison agreement was fulfilled");
});

test("an accusation is a deliberate personal order and the breach survives later reassurance", async ({ page }) => {
  await start(page);
  await change(page, "c1-partner-consultation", "Promise consultation");
  await commit(page);
  await advance(page);
  await change(page, "c2-shipping-response", "Send a visible patrol");
  await change(page, "c2-public-posture", "Accuse Ravellan publicly");
  await expect(issue(page, "c2-public-posture")).toContainText("Intelligence objects");
  await button(page, "Review orders").click();
  await expect(page.getByRole("dialog")).toContainText("Both the patrol and your public accusation break your promise");
  await button(page, "Edit").click();
  const second = await commit(page);
  expect(second.body.dispositions).toContainEqual({ issueId: "c2-public-posture", kind: "intervene", orderId: "public-accusation" });
  expect(second.view.play.windows[2].position).toMatchObject({ consultationPromise: "breached", partnerConsent: "conditional" });
  await expect(page.locator(".account")).toContainText("without a joint warning. The patrol and your public accusation broke the consultation promise");
  await advance(page);
  await change(page, "c3-partner-reassurance", "Reassure the partner");
  const third = await commit(page);
  expect(third.view.play.windows[3].position).toMatchObject({ consultationPromise: "breached", partnerConsent: "uneasy" });
  await advance(page);
  await change(page, "c4-partner-liaison", "Request a partner liaison");
  await commit(page);
  await advance(page);
  await change(page, "c5-beacon-posture", "Reinforce Beacon openly");
  await expect(button(page, "Review orders")).toBeDisabled();
  await change(page, "c5-partner-authority", "Make a political concession");
  const fifth = await commit(page);
  expect(fifth.view.play.windows[5].position).toMatchObject({
    liaisonObligation: "fulfilled", partnerAuthority: "concession", consultationPromise: "breached",
  });
  await advance(page);
  await finalResponse(page).first().check();
  const { view } = await commit(page, true);
  expect(view.play.debrief!.outcome.severeCosts).toEqual(expect.arrayContaining(["promise-breached", "concession-active"]));
  await expect(page.locator(".account")).toContainText("broke the consultation promise made on turn 1");
});
