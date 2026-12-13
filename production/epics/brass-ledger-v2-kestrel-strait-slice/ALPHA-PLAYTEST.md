# Kestrel Strait private alpha

**13 December 2026 · Internal review · Contains spoilers**

[Play the campaign](../../../README.md#play-kestrel-strait) · [Story roadmap](CAMPAIGN-ROADMAP.md) · [Screen record](../../qa/evidence/kestrel/README.md) · [Full campaign audit](../../../packages/headless/src/lab/README.md)

The browser and terminal play the same six turns. This build is ready to play privately. The ending decision below and the human tests are still open. The standard desktop game and the separate map-room study stay outside this playtest.

## What to try

Start with a full run of your own. When the final response is locked in, read the outcome, compare the original reports with Ravellan’s actions and save the replay. The replay reveals the opponent’s hidden history. Keep it away from fresh players.

For an internal review, compare these paths after the first run.

| Story | First run | Different run | What should be clear |
| --- | --- | --- | --- |
| The promise | Promise consultation, then pair a visible patrol with a joint warning. | Make the promise, accuse Ravellan and reassure the partner when offered. | The fast channel can coordinate a patrol. Reassurance can repair consent while the breach stays on the record. |
| The reserve | Prepare Beacon before the deadline. | Delay preparation and try to recover readiness while reinforcing. | The review says when the effects offset each other. The ending accounts for the reserve after the response. |
| The intelligence team | Protect Lattice three times and redirect one free question. | Release the team and request a partner liaison when available. | A second Lattice question must differ. A liaison report is narrower and comes with an obligation. |
| The warning | Focus on staging and seek a fresh report on landing forces. | Follow a different lead. | A sighting can become too old for a direct warning even when the assessment still points to preparation. The campaign log preserves the old report. |
| The source | Make a public claim under compatible authority. | Hold the claim until the crisis. | Publishing permanently exposes the source. Waiting can preserve a response or cost the evidence that supported it. |
| The confrontation | Keep authority and reserves available. | Spend the reserve, act alone or buy consent. | Different preparations change the final menu. Saving Beacon can still cost the coalition access. |

## Why Beacon always holds

**BLOCKED: PRODUCT DECISION REQUIRED**

[Contract 27](../../../Brass%20Ledge%20Documentation/GROCER/POTATO/V2/27-KESTREL-TERMINAL-MATRIX.md) governs the last resort. [Contract 34](../../../Brass%20Ledge%20Documentation/GROCER/POTATO/V2/34-BROWSER-E2E-CONTRACT.md) requires all four outcomes from real campaigns. The last resort can currently fail only with a routine defence and a brittle reserve. The only turn-five combination that leaves a routine defence also restores the reserve to at least strained. No legal sequence reaches that failure.

- **Recommendation** · During a seizure, let the last resort fail if Beacon is exposed, no defence plan is prepared and the reserve is strained. Warn the player on turn five while there is still time to change orders. This preserves existing choices and gives the fourth ending a clear cause.
- **Impact** · Under that proposal, 1,600 distinct order histories would change. Counting all compatible standing directions gives 55,266 final positions, currently 50,464 costly successes and 4,802 political defeats. It would affect one of the three openings. Check fairness in that opening.
- **Alternative** · Keep the existing rule and accept three reachable endings. That protects players from losing Beacon at the last moment. The stated fourth ending and the browser acceptance criterion would need revision.
- **Current build** · The rule is unchanged. The abstract tests cover operational defeat, but no end-to-end campaign can produce it. Do not insert an artificial loss into a player's save.

## What the checks establish

The [lab](../../../packages/headless/src/lab/README.md) examined 404,644 distinct legal order histories. Including the standing directions compatible with each history gives 12,891,020 final positions. Those positions offer 15,218,478 responses in eight different menus.

| Final result | Legal response count |
| --- | ---: |
| Strategic success | 1,620,714 |
| Costly success | 12,936,193 |
| Political defeat | 661,571 |
| Operational defeat | 0 |

These are counts of choices. They cannot predict how often people will win. The audit covers all 21 opponent decisions and all 4,112 report schedules. Changing the sequence of Lattice questions changed the final menu in 19,520 of 38,880 matched comparisons.

Other findings to watch during play include the following.

- All three openings can reach the same best result. Check whether the player had to reason differently to get there.
- In 42,556 of 664,575 turn-five positions with depleted reserves, two changes cannot buy an immediate improvement. Look for players who feel the staff left them no real choice. Some choices can prevent further damage.
- Some late choices spend an intervention or expose a source with no better final options. Ask whether players could see the trade. Both public claims have the same physical effect, although they make different accusations and leave different records.
- In 622,143 positions the loss of partner access is unavoidable by the time the final confrontation starts. Check whether the decision that closed off access was understandable at the time.

The [browser tests](../../../apps/web/e2e/kestrel.spec.ts) use real saves and real decisions. They cover individual orders, delegation, stale tabs, interruption before and after a save, keyboard play, claim disclosure, warning changes, the three reachable results and altered replay rejection. [Component tests](../../../apps/web/test/kestrel-intelligence.test.tsx) also exercise four intelligence displays that the current campaign cannot produce. No hidden test state is available through the game.

## Independent automated playthroughs

Three reviewers played the packaged text campaign with different seeds. Each saw the ordinary opening and chose orders without seeing the rules or the other runs. The table records software tests. Keep these seeds and results separate from human evidence.

| Seed | What happened | Change prompted by the run |
| --- | --- | --- |
| `tide-6728` | A coordinated patrol preserved consultation. A direct warning arrived, but the reserve was brittle. Quiet denial held Beacon at a cost. | The debrief now distinguishes completing preparations from staying ready. |
| `dawn-3507` | The commander asked about pressure vessels, then landing forces. A cooperative partner and an adequate defence left no benefit in an additional joint response. | The last briefing explains why joint authority can exist without a joint option. |
| `beam-2290` | The commander chose the same conventional orders as the second reviewer with different standing instructions and a different first intelligence question. Both won cleanly. | The report identifies whose patrols pulled back and how long the lull has lasted. The final prompt acknowledges when only confirmation remains. |

All three original decision sequences were played again on `kestrel-prototype-3` with identical turn records and results. The revised story has its own identity. Earlier archives must stay with their original build. The six-turn rules and save format are unchanged.

## Human study status

No fresh-player results have been recorded. Keep machine and reviewer findings out of the [human register](../../../Brass%20Ledge%20Documentation/GROCER/POTATO/V2/80-HUMAN-PLAYTESTS.md).

1. Resolve the lab findings. Then use the [study protocol](../../../Brass%20Ledge%20Documentation/GROCER/POTATO/V2/35-HUMAN-PLAYTEST-HARNESS.md) with **three fresh players** in the [plain-text campaign](../../../README.md#play-kestrel-strait-in-the-terminal). Keep this page, the gallery, example replays and audit away from participants. Give only the neutral introduction. Let each person play without coaching.
2. Stop and redesign if at least two cannot explain a major consequence, at least two cannot form a next plan, or at least two have no voluntary desire to continue while a decision remains. Repeated severe qualitative problems also stop progression.
3. After browser acceptance, outcome coverage and protocol review, recruit **eight different fresh players** for the [formal study](../../../Brass%20Ledge%20Documentation/GROCER/POTATO/V2/40-EVALUATION-CONTRACT.md). The product owner evaluates the evidence. Test passes and simulated players cannot satisfy this gate.

### Blank observation sheet

Use a separate copy per participant. Record only a participant code and coarse experience. Preserve the distinction between what they said on their own, what they did and what they said when asked. Transfer only anonymised human observations to the register.

| Participant code | Stage | Experience | Build and run ID | Standing direction |
| --- | --- | --- | --- | --- |
| | | | | |

| Turn | Words volunteered before prompting | Orders left or changed, reports read | Confusion or help needed | Advanced voluntarily |
| --- | --- | --- | --- | --- |
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |
| 4 | | | | |
| 5 | | | | |
| 6 | | | | |

Record the result and whether they actually chose another run. Then use the open questions, followed by the neutral follow-ups in section 7 of the study protocol. Keep those answers separate. Record a concern in the player’s words before proposing a change.
