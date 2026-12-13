---
type: v2-hq-belief-evidence-catalog
status: active
---

# HQ Belief Evidence Catalog

Backlink: [[README]]

This is the exact content authority for the Kestrel intelligence vocabulary.

- [[23-HQ-BELIEF-AND-EVIDENCE]] owns product meaning.
- [[23A-HQ-BELIEF-EXECUTION-ARCHITECTURE]] owns code/replay seams.
- [[23B-HQ-BELIEF-STATE-SPACE-AUDIT]] owns generated coverage.
- [[26-LATTICE-COLLECTION-MATRIX]] owns #102 task persistence and player target flow.

There are two identity domains:

1. `kestrel-hq-belief-v1` — owned/implemented by #100: evidence meanings, role relevance, ordinary/reroute/focused production, reducers and player copy.
2. `kestrel-collection-v1` — owned/implemented by #102: Lattice/liaison target selection, result timing and raw-fact → predeclared definition mapping.

#100 predeclares the Lattice/liaison evidence **definitions** so #102 cannot redefine their meaning. #100 does not implement live task production.

# 1. Closed identifiers

## Claim

- `ravellan-intent`

## Question IDs

- `ravellan-intent-general`
- `landing-force-staging`
- `auxiliary-tasking`
- `operational-sequence`

The former ID `political-operational-sync` is invalid. The authorised source observes operational action sequence, not political messaging.

## Producer kinds

- `ordinary`
- `reroute`
- `focused`
- `lattice`
- `liaison`

## Supersession policies

- `explicit-only`
- `replace-older-same-question`

## Corroboration groups

Public credibility uses explicit independence groups, not arbitrary source labels:

- `physical-staging`
- `auxiliary-tasking`
- `operational-sequence`
- `partner-liaison`

Focused staging and Lattice landing share `physical-staging`; they do not independently corroborate each other, and the newer landing occurrence replaces the older focused occurrence.

# 2. Exact 19 evidence definitions

Role notation:

- `A` — assessment relevance;
- `W` — tactical-warning relevance;
- `P` — public-case relevance;
- `—` — role unavailable;
- `R–C6` — actual result cycle through C6.

| # | Definition ID | Question | Implication | Class | Producer | Source group | Corroboration group | A | W | P | Supersession |
| ---: | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `opening-pressure-ambiguous` | general | ambiguous | indicator | ordinary | `routine-opening-pressure` | — | C1–C2 | — | — | explicit only |
| 2 | `shipping-probe-ambiguous` | general | ambiguous | indicator | ordinary | `routine-maritime-pressure` | — | C2–C3 | — | — | explicit only |
| 3 | `staging-logistics-anomaly` | general | preparation | indicator | ordinary | `routine-regional-logistics` | — | C3–C4 | — | — | explicit only |
| 4 | `combat-elements-dispersed` | general | coercion | indicator | ordinary | `routine-force-disposition` | — | C3–C4 | — | — | explicit only |
| 5 | `cycle4-pressure-pattern-ambiguous` | general | ambiguous | indicator | ordinary | `routine-visible-pattern` | — | C4–C5 | — | — | explicit only |
| 6 | `reroute-auxiliary-coercive` | auxiliary | coercion | indicator | reroute | `reroute-auxiliary-monitoring` | — | C3–C5 | — | — | replace same question |
| 7 | `reroute-auxiliary-unclear` | auxiliary | ambiguous | indicator | reroute | `reroute-auxiliary-monitoring` | — | C3–C5 | — | — | replace same question |
| 8 | `focused-staging-buildup` | landing | preparation | indicator | focused | `focused-staging-collection` | `physical-staging` | C4–C6 | **C4–C5** | C4–C6 | replace same question; explicitly supersedes #4 |
| 9 | `focused-staging-empty` | landing | coercion | indicator | focused | `focused-staging-collection` | `physical-staging` | **C4–C5** | — | C4–C6 | replace same question; explicitly supersedes #3 |
| 10 | `lattice-landing-concentration` | landing | preparation | diagnostic | lattice | `lattice-landing-collection` | `physical-staging` | R–C6 | R–C6 | R–C6 | replace same question |
| 11 | `lattice-landing-dispersed` | landing | coercion | indicator | lattice | `lattice-landing-collection` | `physical-staging` | R–C6 | — | R–C6 | replace same question |
| 12 | `lattice-auxiliary-coercive` | auxiliary | coercion | diagnostic | lattice | `lattice-auxiliary-collection` | `auxiliary-tasking` | R–C6 | — | R–C6 | replace same question |
| 13 | `lattice-auxiliary-mixed` | auxiliary | ambiguous | indicator | lattice | `lattice-auxiliary-collection` | — | R–C6 | — | — | replace same question |
| 14 | `lattice-sync-preparation-sequence` | sequence | preparation | diagnostic | lattice | `lattice-sequence-analysis` | `operational-sequence` | R–C6 | — | R–C6 | explicit only |
| 15 | `lattice-sync-preparation-signal` | sequence | preparation | indicator | lattice | `lattice-sequence-analysis` | `operational-sequence` | R–C6 | — | R–C6 | explicit only |
| 16 | `lattice-sync-coercive-sequence` | sequence | coercion | indicator | lattice | `lattice-sequence-analysis` | `operational-sequence` | R–C6 | — | R–C6 | explicit only |
| 17 | `lattice-sync-partial` | sequence | ambiguous | indicator | lattice | `lattice-sequence-analysis` | — | R–C6 | — | — | explicit only |
| 18 | `liaison-auxiliary-coercive-links` | auxiliary | coercion | indicator | liaison | `partner-liaison-reporting` | `partner-liaison` | C5–C6 | — | C5–C6 | replace same question |
| 19 | `liaison-auxiliary-unclear` | auxiliary | ambiguous | indicator | liaison | `partner-liaison-reporting` | — | C5–C6 | — | — | replace same question |

Canonical aliases in this table:

- general → `ravellan-intent-general`;
- landing → `landing-force-staging`;
- auxiliary → `auxiliary-tasking`;
- sequence → `operational-sequence`.

# 3. Removed/invalid definitions

Reject:

- `reroute-auxiliary-integrated`;
- `lattice-auxiliary-integrated`;
- `liaison-auxiliary-military-links`.

The exact #99 temporal state space cannot produce the required preparation + active shipping-probe combination at those result cuts.

# 4. #100 ordinary schedule

Exactly:

```text
C1 → opening-pressure-ambiguous
C2 → shipping-probe-ambiguous
C3 → combat-elements-dispersed + staging-logistics-anomaly
C4 → cycle4-pressure-pattern-ambiguous
C5 → none
C6 → none
```

Schedule lists use lexical definition-ID order. Directed definitions never instantiate from this schedule.

# 5. #100 producer mappings

## C2 `reroute-and-monitor` → C3

Inputs: verified C2 normal action + C2 post-decision preparation only.

| Post-preparation | C2 action | Source fact | Definition |
| --- | --- | --- | --- |
| none | `probe_shipping` | `coercive-tasking` | `reroute-auxiliary-coercive` |
| none | `seed_deception` | `coercive-tasking` | `reroute-auxiliary-coercive` |
| every other legal C2 combination | — | `unclear` | `reroute-auxiliary-unclear` |

`pause_consolidate` is illegal in C2 and fails validation rather than mapping.

## C3 focused staging → C4

Input: verified C4 post-decision preparation only.

| Preparation | Source fact | Definition |
| --- | --- | --- |
| none | `no-concentration-observed` | `focused-staging-empty` |
| developing | `concentration-observed` | `focused-staging-buildup` |
| ready | `concentration-observed` | `focused-staging-buildup` |

# 6. Future #102 collection-producer overlay

The following mappings are frozen design inputs for `kestrel-collection-v1`, not #100 production code.

## Lattice landing

| Result-cut preparation | Definition |
| --- | --- |
| none | `lattice-landing-dispersed` |
| developing/ready | `lattice-landing-concentration` |

## Lattice auxiliary

| Result-cut preparation | Latest normal action | Definition |
| --- | --- | --- |
| none | `probe_shipping` or `seed_deception` | `lattice-auxiliary-coercive` |
| every other combination | any | `lattice-auxiliary-mixed` |

## Lattice operational sequence

Input: latest two verified **normal** Ravellan actions C4/C5. The R6 terminal action is excluded.

| Action pattern | Definition |
| --- | --- |
| two `prepare_beacon_seizure` | `lattice-sync-preparation-sequence` |
| exactly one `prepare_beacon_seizure` | `lattice-sync-preparation-signal` |
| no prepare + at least one `probe_shipping` or `seed_deception` | `lattice-sync-coercive-sequence` |
| otherwise | `lattice-sync-partial` |

## C4 liaison → C5

| C5 preparation | C5 normal action | Definition |
| --- | --- | --- |
| none | `probe_shipping` or `seed_deception` | `liaison-auxiliary-coercive-links` |
| every other combination | any | `liaison-auxiliary-unclear` |

# 7. #102 target timing and default order

Future #102 owns this in `kestrel-collection-v1`:

- operational Lattice tasks exactly one unused target in C4 and one different unused target in C5;
- C4 task → C5 occurrence;
- C5 task → C6 occurrence using latest-normal/pre-manifestation facts;
- no same-target retask;
- no zero-cost no-task while unused targets remain;
- ordinary focused staging does not consume the stronger Lattice landing target.

Stable target IDs:

- `landing-force-staging`
- `auxiliary-tasking`
- `operational-sequence`

Default target order by main priority:

| Main priority | First → second → third |
| --- | --- |
| `beacon-security` | landing → sequence → auxiliary |
| `partner-cooperation` | sequence → auxiliary → landing |
| `ravellan-understanding` | auxiliary → sequence → landing |

The player may retarget to another unused target at zero normal intervention cost. Leaving the selection untouched executes the HQ default.

# 8. Supersession

Supersession is computed from all occurrences observed by the query cycle, before role-current filtering.

## Same-question replacement

A later occurrence with `replace-older-same-question` replaces every older occurrence of the same question.

This covers:

- Lattice landing replacing focused staging;
- liaison/Lattice auxiliary replacing C2 reroute;
- a future valid later same-question occurrence replacing an earlier one.

## Explicit asymmetric replacement

- `focused-staging-buildup` supersedes `combat-elements-dispersed`.
- `focused-staging-empty` supersedes `staging-logistics-anomaly`.

Replacement is persistent. Older evidence never resurrects after the replacement becomes stale or is itself replaced.

# 9. Source-context copy

| Ref | Exact copy |
| --- | --- |
| `intel.source.routine-opening` | Channel watch |
| `intel.source.routine-maritime` | Shipping patrols |
| `intel.source.routine-logistics` | Regional supply reports |
| `intel.source.routine-disposition` | Routine patrol sightings |
| `intel.source.visible-pattern` | Channel activity reports |
| `intel.source.reroute-monitoring` | Monitoring after the shipping reroute |
| `intel.source.focused-staging` | Focused watch on the staging area |
| `intel.source.lattice-landing` | Lattice report on landing forces |
| `intel.source.lattice-auxiliary` | Lattice report on vessel orders |
| `intel.source.lattice-sequence` | Lattice review of recent operations |
| `intel.source.partner-liaison` | Partner liaison report |

# 10. Limitation copy

| Ref | Exact copy |
| --- | --- |
| `intel.limit.pressure-ambiguous` | Ravellan could be trying to intimidate us, testing us or covering preparations. |
| `intel.limit.surface-only` | Patrols can see the channel. They cannot see where forces might be gathering. |
| `intel.limit.logistics-indirect` | Extra supplies alone cannot tell us if a force is ready to take Beacon. |
| `intel.limit.routine-coverage` | Our patrols can miss movements outside the areas they cover. |
| `intel.limit.pattern-ambiguous` | Ravellan might be backing off, hiding a move, regrouping or keeping up pressure elsewhere. |
| `intel.limit.reroute-tasking-only` | This watch covers the vessels harassing ships. It cannot tell us where the landing forces are. |
| `intel.limit.focused-positive-intent` | Seeing forces gather leaves Ravellan’s wider purpose unclear. |
| `intel.limit.focused-positive-warning` | This sighting gives us direct warning only through turn 5. |
| `intel.limit.focused-negative-currency` | Preparations could start after the watch ends. |
| `intel.limit.landing-positive-timing` | The gathering forces point strongly to preparations. The timing is still unclear. |
| `intel.limit.landing-negative-pivot` | The forces could still gather later. |
| `intel.limit.auxiliary-current-tasking` | These orders tell us what the vessels are doing now. Ravellan could change course. |
| `intel.limit.auxiliary-mixed` | The orders could fit either intimidation or preparations for a seizure. |
| `intel.limit.sequence-window` | The pattern points to preparations. It gives no direct warning of an imminent move. |
| `intel.limit.sequence-single` | One step alone cannot establish a pattern. |
| `intel.limit.sequence-negative` | Earlier preparations may still stand even if we see no new ones. |
| `intel.limit.sequence-partial` | There are gaps in our account of recent operations. |
| `intel.limit.liaison-narrow` | The partner sees only part of the activity. We need a second report to confirm it. |
| `intel.limit.liaison-unclear` | The partner could not trace the orders back to their source. |

`focused-staging-buildup` carries both focused-positive limitation refs: one about intent and one about warning currency. The definition schema may use a non-empty ordered `limitationRefs` array rather than one scalar field.

# 11. Evidence summary copy

| Definition | Summary ref | Exact copy |
| --- | --- | --- |
| `opening-pressure-ambiguous` | `intel.evidence.opening-pressure` | Ravellan is stepping up pressure on ships in Beacon Channel. |
| `shipping-probe-ambiguous` | `intel.evidence.shipping-pressure` | Ravellan’s vessels continue to follow and obstruct merchant ships. |
| `staging-logistics-anomaly` | `intel.evidence.logistics-anomaly` | More supplies than usual are moving near the staging areas. |
| `combat-elements-dispersed` | `intel.evidence.combat-dispersed` | Our patrols see the main units needed for a quick seizure still spread apart. |
| `cycle4-pressure-pattern-ambiguous` | `intel.evidence.pressure-pattern` | Ravellan has changed how it pressures ships. The reason is unclear. |
| `reroute-auxiliary-coercive` | `intel.evidence.reroute-coercive` | After the reroute, we found signs that the vessels have orders to intimidate shipping. |
| `reroute-auxiliary-unclear` | `intel.evidence.reroute-unclear` | After the reroute, we still cannot tell what orders the vessels received. |
| `focused-staging-buildup` | `intel.evidence.focused-buildup` | The closer watch found forces gathering near the staging areas. They could be preparing to seize Beacon. |
| `focused-staging-empty` | `intel.evidence.focused-empty` | The closer watch found no force gathering for a quick seizure. |
| `lattice-landing-concentration` | `intel.evidence.lattice-landing-concentration` | Lattice confirms that units from earlier landing exercises are gathering. |
| `lattice-landing-dispersed` | `intel.evidence.lattice-landing-dispersed` | Lattice finds the landing forces still spread apart. |
| `lattice-auxiliary-coercive` | `intel.evidence.lattice-auxiliary-coercive` | Lattice traced the vessels’ orders to an effort to intimidate shipping. It found no matching preparations to seize Beacon. |
| `lattice-auxiliary-mixed` | `intel.evidence.lattice-auxiliary-mixed` | Lattice found conflicting orders. They could point to intimidation or to preparations for a seizure. |
| `lattice-sync-preparation-sequence` | `intel.evidence.lattice-sequence-preparation` | Lattice identified two steps in a row toward a seizure. |
| `lattice-sync-preparation-signal` | `intel.evidence.lattice-sequence-signal` | Lattice found one sign of preparation among otherwise mixed reports. |
| `lattice-sync-coercive-sequence` | `intel.evidence.lattice-sequence-coercive` | Ravellan kept up the pressure on shipping. Lattice found no new step toward a seizure. |
| `lattice-sync-partial` | `intel.evidence.lattice-sequence-partial` | Lattice could not piece together enough recent activity to tell which explanation fits. |
| `liaison-auxiliary-coercive-links` | `intel.evidence.liaison-coercive` | The partner reports signs that the vessels have orders to intimidate shipping. |
| `liaison-auxiliary-unclear` | `intel.evidence.liaison-unclear` | The partner could not establish what the vessels were ordered to do. |

# 12. Definition → source/limitation refs

| Definition(s) | Source ref | Limitation refs |
| --- | --- | --- |
| `opening-pressure-ambiguous` | `intel.source.routine-opening` | `intel.limit.pressure-ambiguous` |
| `shipping-probe-ambiguous` | `intel.source.routine-maritime` | `intel.limit.surface-only` |
| `staging-logistics-anomaly` | `intel.source.routine-logistics` | `intel.limit.logistics-indirect` |
| `combat-elements-dispersed` | `intel.source.routine-disposition` | `intel.limit.routine-coverage` |
| `cycle4-pressure-pattern-ambiguous` | `intel.source.visible-pattern` | `intel.limit.pattern-ambiguous` |
| both reroute definitions | `intel.source.reroute-monitoring` | `intel.limit.reroute-tasking-only` |
| `focused-staging-buildup` | `intel.source.focused-staging` | `intel.limit.focused-positive-intent`, `intel.limit.focused-positive-warning` |
| `focused-staging-empty` | `intel.source.focused-staging` | `intel.limit.focused-negative-currency` |
| `lattice-landing-concentration` | `intel.source.lattice-landing` | `intel.limit.landing-positive-timing` |
| `lattice-landing-dispersed` | `intel.source.lattice-landing` | `intel.limit.landing-negative-pivot` |
| `lattice-auxiliary-coercive` | `intel.source.lattice-auxiliary` | `intel.limit.auxiliary-current-tasking` |
| `lattice-auxiliary-mixed` | `intel.source.lattice-auxiliary` | `intel.limit.auxiliary-mixed` |
| `lattice-sync-preparation-sequence` | `intel.source.lattice-sequence` | `intel.limit.sequence-window` |
| `lattice-sync-preparation-signal` | `intel.source.lattice-sequence` | `intel.limit.sequence-single` |
| `lattice-sync-coercive-sequence` | `intel.source.lattice-sequence` | `intel.limit.sequence-negative` |
| `lattice-sync-partial` | `intel.source.lattice-sequence` | `intel.limit.sequence-partial` |
| `liaison-auxiliary-coercive-links` | `intel.source.partner-liaison` | `intel.limit.liaison-narrow` |
| `liaison-auxiliary-unclear` | `intel.source.partner-liaison` | `intel.limit.liaison-unclear` |

# 13. Judgement copy

| Assessment | Ref | Exact copy |
| --- | --- | --- |
| unclear/weak | `intel.judgement.unclear-weak` | We can’t tell whether Ravellan is trying to scare us or preparing to take Beacon. |
| unclear/conflicted | `intel.judgement.unclear-conflicted` | The reports conflict. Either explanation could still be right. |
| preparation/weak | `intel.judgement.preparation-weak` | Ravellan may be preparing to take Beacon. The evidence is still uncertain. |
| preparation/coherent | `intel.judgement.preparation-coherent` | The evidence points to real preparations to seize Beacon. |
| coercion/weak | `intel.judgement.coercion-weak` | Ravellan may just be trying to force a reaction. The evidence is still uncertain. |
| coercion/coherent | `intel.judgement.coercion-coherent` | The evidence points to an attempt to intimidate us. |

# 14. Warning/public-claim copy

| Ref | Exact copy |
| --- | --- |
| `intel.warning.usable` | We have direct warning of a possible move on Beacon. |
| `intel.warning.none-late` | We have no current direct warning of a move on Beacon. |
| `intel.warning.gained` | A new sighting gives us time to react. |
| `intel.warning.refreshed` | A fresh sighting extends our warning through the final confrontation. |
| `intel.warning.lost-stale` | The earlier sighting still informs our assessment, but it is too old to give direct warning now. |
| `intel.warning.lost-superseded` | A newer sighting cancels our earlier warning. |
| `intel.warning.lost-mixed` | The earlier sighting is too old to rely on, and the latest reports give us no fresh warning. |
| `intel.public-claim.preparation` | We can show that Ravellan is preparing to seize Beacon. |
| `intel.public-claim.coercion` | We can show that Ravellan is using pressure to intimidate or mislead us. |

At C5/C6 exactly one of `intel.warning.usable` or `intel.warning.none-late` is shown.

# 15. Fifteen basis-pattern/warning briefing mappings

Each row has one key-gap ref/copy and one watch-for ref/copy.

| Basis pattern | Warning | Gap ref — exact copy | Watch ref — exact copy |
| --- | --- | --- | --- |
| `no-direction` | none | `intel.gap.no-direction` — We haven’t linked the harassment to a force capable of seizing Beacon. | `intel.watch.no-direction` — Watch for forces gathering or new orders to the vessels. |
| `indicator-preparation` | none | `intel.gap.indicator-preparation-none` — We’ve seen signs of preparation. We don’t yet know if Ravellan could act. | `intel.watch.indicator-preparation-none` — Watch for forces gathering or several preparations in a row. |
| `indicator-preparation` | usable | `intel.gap.indicator-preparation-warning` — One sighting gives us time to react, but it leaves Ravellan’s wider aim unclear. | `intel.watch.indicator-preparation-warning` — Watch for further movements or orders that confirm a pattern. |
| `indicator-coercion` | none | `intel.gap.indicator-coercion` — We don’t know how quickly intimidation could turn into preparations for a seizure. | `intel.watch.indicator-coercion` — Watch for forces gathering or new steps toward a seizure. |
| `indicator-conflict` | none | `intel.gap.indicator-conflict-none` — One report suggests preparations. Another suggests intimidation. | `intel.watch.indicator-conflict-none` — Look for an independent report that could settle the question. |
| `indicator-conflict` | usable | `intel.gap.indicator-conflict-warning` — The movement gives us time to react. Another report still points to intimidation. | `intel.watch.indicator-conflict-warning` — Look for a series of preparations or clearer orders to intimidate shipping. |
| `diagnostic-preparation-clear` | none | `intel.gap.diagnostic-preparation-clear-none` — We have strong evidence of preparations. We still can’t tell if a move is imminent. | `intel.watch.diagnostic-preparation-clear-none` — Watch for fresh movement by the landing forces. |
| `diagnostic-preparation-clear` | usable | `intel.gap.diagnostic-preparation-clear-warning` — The biggest uncertainty is when Ravellan will act. | `intel.watch.diagnostic-preparation-clear-warning` — Watch for forces leaving the staging areas. |
| `diagnostic-preparation-qualified` | none | `intel.gap.diagnostic-preparation-qualified-none` — One report still suggests intimidation. We’ve seen no immediate move on Beacon. | `intel.watch.diagnostic-preparation-qualified-none` — Look for a fresh sighting or evidence that explains the conflicting report. |
| `diagnostic-preparation-qualified` | usable | `intel.gap.diagnostic-preparation-qualified-warning` — Despite the sighting, one report still suggests intimidation. | `intel.watch.diagnostic-preparation-qualified-warning` — Watch whether the forces move on or the harassment continues on its own. |
| `diagnostic-coercion-clear` | none | `intel.gap.diagnostic-coercion-clear` — We need to know if Ravellan’s efforts to intimidate us are changing. | `intel.watch.diagnostic-coercion-clear` — Watch for new preparations or forces gathering. |
| `diagnostic-coercion-qualified` | none | `intel.gap.diagnostic-coercion-qualified-none` — One report still suggests preparations for a seizure. | `intel.watch.diagnostic-coercion-qualified-none` — Watch whether the forces we’ve seen come together. |
| `diagnostic-coercion-qualified` | usable | `intel.gap.diagnostic-coercion-qualified-warning` — The sighting matters even if intimidation remains the likeliest aim. | `intel.watch.diagnostic-coercion-qualified-warning` — Watch whether the forces move on and whether the vessels keep the same orders. |
| `diagnostic-conflict` | none | `intel.gap.diagnostic-conflict-none` — We have strong evidence for both explanations and no way to choose between them. | `intel.watch.diagnostic-conflict-none` — Look for a fresh report that rules out one explanation. |
| `diagnostic-conflict` | usable | `intel.gap.diagnostic-conflict-warning` — Both explanations have strong support. The sighting still gives us time to react. | `intel.watch.diagnostic-conflict-warning` — Watch for a move on Beacon and any report that settles the dispute. |

All 15 mappings are required even though canonical producers currently reach 11.

# 16. Assessment/evidence-change copy

Assessment-change refs:

| Kind | Ref | Exact copy |
| --- | --- | --- |
| initial | `intel.change.initial` | This is our opening assessment. |
| unchanged | `intel.change.unchanged` | Our judgement still stands. |
| narrowed | `intel.change.narrowed` | One explanation now looks more likely. |
| strengthened | `intel.change.strengthened` | We’re more confident in our assessment. |
| weakened | `intel.change.weakened` | We’re less confident than before. |
| conflicted | `intel.change.conflicted` | The reports now conflict. |
| cleared-conflict | `intel.change.cleared-conflict` | The reports no longer conflict, but we still know too little. |
| reopened | `intel.change.reopened` | The reports no longer support our earlier conclusion. |
| reversed | `intel.change.reversed` | We now favour the opposite explanation. |

Evidence-cause refs:

| Cause | Ref | Exact copy |
| --- | --- | --- |
| none | `intel.change-cause.none` | The evidence behind this assessment is unchanged. |
| new-evidence | `intel.change-cause.new-evidence` | We received new information. |
| staleness | `intel.change-cause.staleness` | Earlier reports are now too old to rely on. |
| supersession | `intel.change-cause.supersession` | A newer report replaced an earlier answer to the same question. |
| mixed | `intel.change-cause.mixed` | Some earlier reports have expired or been replaced. We received new information. |

Normal presentation may suppress initial/unchanged/none when they add no decision value. It may not suppress warning acquisition/loss, an actionable public-case change, or a player-tasked result merely because the assessment sentence stayed unchanged.

# 17. Model validation

`kestrel-hq-belief-v1` rejects unless it proves:

- exact 19 definition IDs;
- exact four question IDs/five producer kinds;
- no invalid old sequence ID or integrated-auxiliary ID;
- exact ordinary/reroute/focused mappings;
- diagnostic implies directional;
- warning role/relevance implies preparation;
- public role/relevance implies directional + corroboration group;
- role windows exact, including focused buildup warning C4–C5 and focused empty assessment C4–C5;
- all source/context/limitation/summary refs resolve;
- focused buildup has both required limitation refs;
- supersession IDs valid, unique and acyclic;
- exact 15 basis-pattern/warning mappings;
- exact copy refs resolve once;
- semantic maps canonicalised without changing authored target-order arrays.

`kestrel-collection-v1` later rejects unless it proves:

- exact three target IDs;
- exact target/result mappings and timing;
- no target repeated;
- no no-task while unused targets remain;
- focused collection does not consume landing;
- default orders contain each target exactly once;
- every result definition exists in the #100 model.

# 18. Digest boundary

The #100 semantic digest includes:

- all 19 evidence definitions and three role relevance rules;
- ordinary/reroute/focused mappings;
- reducer semantic ID;
- source/corroboration/supersession metadata;
- all exact decision-significant copy.

The future #102 producer digest includes:

- target IDs;
- target timing/one-shot/no-task rules;
- target and liaison producer mappings;
- default target orders;
- references to exact #100 definition IDs.

#103 binds both into final Kestrel content identity. Reordering unordered maps canonicalises; changing any semantic value changes the relevant digest.
