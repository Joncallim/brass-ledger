# Kestrel campaign lab

This is a deterministic, offline structural review for GROCER V2 document 31. The output contains hidden openings, unchosen results and complete replay instructions. Keep it out of the game, staff advice, saves and player-facing readouts.

From the repository root with workspace dependencies installed, run any of these commands.

```sh
npm run --silent kestrel:lab > /tmp/kestrel-review.json
npm run --silent kestrel:lab -- --summary
npm run --silent kestrel:lab -- --quick --summary
node --import tsx --test packages/headless/src/v2-lab.test.ts
```

A full run takes several minutes on one worker. The quick run takes a few seconds and covers the abstract terminal table, intelligence envelope and reducer algebra. It skips the legal graph and policy runs. Each full invocation recomputes everything. Use `--silent` to keep npm's script banner out of the JSON.

Broken replay, inconsistent intelligence, a missing response or an incorrect outcome stops the run. The `flags` array lists design findings that need review even when every assertion passes. Human comprehension, tension, ownership and voluntary replay remain separate playtest questions.

## What the numbers mean

- **Three openings.** The first distinct seeded examples of testing, genuine preparation and coercive feint represent the three possible starting postures. Current Kestrel uses the seed at opening. The graph would need another dimension if any later decision used it.
- **Eighty-one standing directions.** Enumerate the four three-answer fields. For every final order package and Lattice task keep the exact set of directions that could afford the entire path. Recalculate the recommendations and price for each surviving direction. A different representative reconstructs its own earlier ledger. The graph never remixes the cheapest turn from several directions.
- **Real turns.** Begin with the production seeded opening. Apply real sim command entries and Ravellan decisions to immutable prefixes, including package-level authority rejections. A protected Lattice branches into all unused questions for free. Each distinct order and target shape gets a reversed submission check on its first occurrence. The lab compares effects, observations and ledger results. It does not try every permutation on every history.
- **Visible history.** Keep openings together while earlier choices, visible pressure, delivered reports and the brief agree. Confirm that the current campaign position and staff inputs agree before sharing a decision. At each split, survival requires some legal order for every still-indistinguishable opening. After a visible difference the next order can differ. This tests whether an informed strategy exists. It does not establish that a new player will discover one.
- **Evidence.** `envelope.ts` combines an independent signal generator and independent evidence rules with the actual Ravellan policy. It compares five generated SHA-256 values with `Brass Ledge Documentation/GROCER/POTATO/V2/23D-HQ-BELIEF-STATE-SPACE-VECTORS.json`. The legal graph starts from commands instead of generated signals. It asks the replay validator for a real context at each distinct decision, shipping, focus and task prefix. It checks ordinary reports, directed receipts, all six historical snapshots, warning transitions, public-case blockers and support groups against the independently derived schedule. Full ledger identities remain on the witness. Only mechanical comparisons share snapshots with identical intelligence inputs. Authoritative source spends always use the live provider.
- **Outcome comparisons.** A better result keeps Beacon, access, consent, reserve, commitments and classification at least as good, introduces no different severe cost and improves at least one dimension. The terminal reference directly implements the contract 27 decision table, including the currently effective warning and the exact pair of supporting reports. Both claim directions run in every abstract context. The separate 27A grid deliberately includes unreachable combinations.
- **Local choices.** Compare complete packages changing one order at fixed targets across all compatible openings. A substitute may consume no more attention and must preserve every affordable combination of edits to the other issues, including retargeting. On turns 1–4 only equal successors qualify. This conservative check can miss opportunities that converge much later. On turn 5 require the same overt crisis and a result at least as good on every retained response. A cheaper equivalent and a strictly stronger substitute appear separately. Counts describe local comparisons and can overlap. They do not establish one universally superior course.
- **Information.** Compare all 15 pairs of ordered two-question sequences at each reachable pre-task position and turn 4 operational choice. Turn 5 packages match on the same physical orders, treating an optional, unspent Hold as no disclosure. Final outcome comparisons require a common standing direction and affordable package. A distinct warning, a legal disclosure or a new Hold and Expose route provides evidence of an advantage. Different labels, report counts and claim direction alone earn no credit.
- **Public policies.** Delegate, maximum legal intervention and deterministic random valid orders each play 243 campaigns. Random proposals use a hash of standing direction, turn and public orders. The four named strategies hold one stated direction each across the three openings. Each uses only the public window and the real draft validator. When a fixed strategy faces a generic one, compare it against every generic direction on the same opening. The first displayed final response breaks ties unless a policy explicitly prefers a response. All runs pass through provider, live validation, final replay and debrief.

## Reading the JSON

| Field | Meaning |
| --- | --- |
| `identity`, `scope`, `flags` | Exact rules and content digests, full or abstract coverage, review findings |
| `algebra`, `envelope`, `terminal` | Reducer truth and presentation tests, independent producer model, abstract responses |
| `graph.counts` | Cumulative histories on arrival at each turn, with and without standing directions |
| `graph.mechanics` | Trusted replay cuts, reachable intelligence, observations, policy rows, ties and rejected attempts |
| `graph.endings`, `menus`, `crises`, `emergency` | Response outcomes, available menus, crisis mix and Emergency breakdown by exposure, preparation and reserve |
| `graph.choice` | Authority costs, single personal decisions, local comparisons, paired examples and immediate recovery |
| `graph.lattice` | Matched target comparisons and observed advantages for each staff default |
| `graph.frontier` | Best achievable trade-offs by opening, using hidden truth only in this offline review |
| `graph.witnesses`, `digests` | Seed, direction, five full order lists, targets, final response and actual provider replay digest for each example |
| `policies` | Completed runs, interventions, classifications, paired dominance and standing-answer comparisons |

Each `actionHistories` count includes the opening, final orders and targets. `withDirections` counts the reachable standing directions on each path. `responses` and `endings` also count each legal final response. These counts cannot be interpreted as player odds. `distinctTerminalInputs` merges exact evidence-instance hashes and retains the semantic position, claim and support groups.

## Canonical findings

The current graph reaches every one of the 4,112 intelligence schedules in the broader 62,208-history model. Its 257 projections produce 156 evidence histories, 50 headline trajectories and 53 detailed trajectories using all 19 report definitions. In all 138 histories where focused collection finds a buildup, choosing landing first improves the fifth-turn assessment. All 16 assessment truth rows, 10 legal assessment and warning combinations, 15 distinct presentation combinations and 36 assessment changes pass. Actual producers reach 9 and 11 of the respective presentation sets.

The original 23D `warningTransitionsAcross4112Schedules.headlineTrajectoriesContainingLoss` value was 11. Filtering the hash-matched trajectories on a usable warning becoming unavailable gives **10 of 50 headline trajectories** and **11 of 53 detailed basis trajectories**. There are 24 distinct evidence histories containing a loss and 552 losses across all schedules. The corrected reference stores both counts. The CLI requires an exact match for each.

The 27A reference exercises 20,736 states, 27,936 responses and 8,160 displayed response pairs. No menu is empty and no pair contains a strictly dominated response. For all 6,912 matched claim pairs, direction changes what the commander claims and records while leaving physical consequences unchanged.

The legal graph reaches 404,644 order histories and 12,891,020 final situations including standing directions. All eight menus, three crisis families and 21 adversary policy rows occur. The 15,218,478 affordable final choices include 1,620,714 strategic successes, 12,936,193 costly successes and 661,571 political defeats.

The graph checked 2,592 Lattice positions and 38,880 pairs of question sequences. Changing the sequence affected final menus and outcomes in 19,520 pairs, staff choices in 4,224 and available packages or their prices in 10,336. Each priority's default sequence has a warning or disclosure advantage over each of the five alternatives in at least one context. Clean victories also occur with liaison alone or neither collection capability. Turns 3 and 5 each have positions with four competing personal choices against the two-intervention limit.

Across 15,438,912 fifth-turn local comparisons, 2,394,243 substitutions retain the same outcomes at a lower price and 1,922,297 improve an outcome or preserve an additional response at equal or lower cost. For example, if visible reinforcement already requires immediate authority, publishing the case on turn 5 in one witnessed position consumes an extra intervention, exposes the source and leaves only Quiet Denial. Holding the claim in that position retains Quiet Denial and adds Hold and Expose. The `use-attribution → hold-attribution` entry in `graph.choice.witnesses` supplies the exact path.

Several findings warrant review before treating the campaign as balanced.

1. **Beacon never falls under the audited rule.** A routine position requires holding the posture and consolidating the reserve on turn 5. In that combination, consolidation always improves a brittle reserve to at least strained. The current emergency rule consequently holds in all playable seizure emergencies. Open coverage, routine preparation and strained reserves reach 1,600 order histories or 55,266 direction-weighted situations in one opening. They currently split into 50,464 costly successes and 4,802 political defeats.
2. **All three openings share one undominated outcome profile.** Each can reach a clean victory with cooperative access and usable reserves. The recovery policy wins cleanly across all three openings, while the deterrence policy loses politically across all three. No tested policy dominates the entire cohort. The all-delegate controls yield 55 strategic successes, 170 costly successes and 18 political defeats.
3. **Late choices can close the campaign.** All 81 standing directions can preserve Beacon and access without consulting hidden truth. Every earlier reachable position retains at least one such continuation. After the fifth turn, 622,143 situations already force loss of partner access. Review the concrete local substitutions in `graph.choice.witnesses` before making rule changes.
4. **Reserve recovery deserves a separate check.** In 42,556 of the 664,575 fifth-turn information sets with depleted reserves, the available choices cannot improve readiness within the intervention limit. Every such position has staff recommending visible reinforcement, keeping the reserve forward and acting before consultation. Improving readiness means changing the first two decisions and either securing another form of authority or adding a public claim. That requires three interventions. In the 14,593 strained cases, consolidation can prevent deterioration. The remaining 27,963 already have brittle reserves. The focused suite replays a concrete example. Earlier reserve recovery and the other measured recovery options remain available.

Run the sim’s import, replay and tampering tests alongside the lab. The checks cover specific known faults. Confirm the usefulness of persisted fields and the human playtest criteria separately.
