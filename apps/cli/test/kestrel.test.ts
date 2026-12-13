import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

function play(args: string[], input = "") {
  const result = spawnSync(process.execPath, ["--import", "tsx", "src/kestrel.ts", ...args], {
    cwd: path.resolve(import.meta.dirname, ".."), input, encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr + result.stdout.slice(-800));
  return result.stdout;
}

test("the commander can review at the cap, correct incompatible turn 5 orders and replay the same ending", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "kestrel-cli-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "campaign.json");
  const commands = [
    1, 2, 3, 1,               // Beacon, consultation, reserve strain, quiet.
    2, 2, 3, 2, 1, 2, "",     // Promise, Lattice. Inspect a third change at the limit.
    1, 3, 3, 2, "",           // Reroute and keep Lattice.
    1, 2, 4, 2, "",           // Hold and finish Lattice.
    2, 2, "",                 // Redirect to operations.
    2, 2, 3, 2, 3, 1, "",     // Consolidate, then correct Act then inform.
    1, "",
  ];
  const log = play(["--seed", "crosswind-ledger-31", "--export", file], commands.join("\n"));
  assert.ok(log.indexOf("Ravellan is harassing ships") < log.indexOf("What matters most?"));
  assert.match(log, /Return one of your two orders/);
  assert.match(log, /Orders need revision · Act then inform needs open reinforcement/);
  assert.equal(log.match(/After turn 5/g)?.length, 1);
  assert.match(log, /After turn 5 — Staff kept the consultation promise/);
  assert.match(log, /Outcome — Strategic success/);
  const third = log.split("Turn 3 —")[1]!.split("After turn 3")[0]!;
  assert.match(third, /You diverted shipping on turn 2/);
  assert.equal(third.match(/Monitoring after the shipping reroute/g)?.length, 1);
  assert.doesNotMatch(log, /Partner consent changed[^\n]*Stay silent/);
  assert.doesNotMatch(log, /Reserve changed[^\n]*Reinforce Beacon quietly/);
  assert.doesNotMatch(log, /\bC[1-6]\b/);
  const ending = log.slice(log.indexOf("Outcome —"));
  assert.equal(play(["--replay", file]).trim(), ending.trim());
});

test("a single final response asks for confirmation and explains why joint action would add nothing", () => {
  const commands = [
    2, 1, 3, 1,               // Partnership, shipping, reserve strain, quiet.
    3, 2, "",                 // Keep the intelligence team.
    1, 2, 3, 2, "",           // Escort quietly and protect Lattice.
    1, 2, 4, 2, "",           // Hold and finish Lattice.
    2, 2, "",                 // Ask about pressure vessels.
    1, 2, 2, 2, 4, 2, "",     // Reinforce quietly, consolidate and ask about landing forces.
    1, "",
  ];
  const log = play(["--seed", "dawn-3507"], commands.join("\n"));
  assert.match(log, /already fully behind us.*spend reserves/);
  assert.match(log, /Only one response remains\. Confirm it to finish the campaign\./);
  assert.doesNotMatch(log, /Choose the final response\./);
  assert.match(log, /Outcome — Strategic success/);
});
