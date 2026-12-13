# Story 008: Consequence Reveal, deepened (#106)

> **Epic**: Brass Ledger — V2 Kestrel Strait slice
> **Status**: Blocked — formal acceptance awaits #107 review and three fresh players under 29 §1.
> **Layer**: Presentation
> **Type**: UI
> **Estimate**: L
> **Build step**: deepen — consequence reveal and debrief UI
> **Manifest Version**: N/A (minimal — no control manifest)
> **Last Updated**: 2026-12-13

[See how this story fits the playable campaign](CAMPAIGN-ROADMAP.md#what-each-development-story-adds-to-the-playthrough).

## Context

**GDD**: `design/game-brief.md`; system doc `design/gdd/consequence-reveal.md`
**Requirement**: Brief Your systems: consequence reveal and debrief UI
**Contract**: `GROCER/POTATO/V2/29-CONSEQUENCE-REVEAL-CONTRACT.md` (canonical).

The [private alpha](ALPHA-PLAYTEST.md) exercises this flow. Its automated checks leave the human gate open.

**ADR Governing Implementation**: N/A (minimal — no ADRs)
**ADR Decision Summary**: N/A (minimal — no ADRs)
**ADR Version**: N/A (minimal — no ADRs)

**Engine**: Web 8.1.5 | **Risk**: HIGH (`docs/engine-reference/web/VERSION.md`: Vite 8)
**Engine Notes**: none (no ADR engine-compatibility analysis at minimal). React 19.2.4 in `apps/web`.

**Control Manifest Rules (this layer)**: N/A (minimal — no control manifest)

---

## Acceptance Criteria

- [ ] **AC-1** · Identify staff and personal decisions separately and explain combined effects once, including promises, liaison and authority.
- [ ] **AC-2** · Connect reports to previous decisions and distinguish a new warning, a refreshed warning and one that expired. Preserve limitations and the public claim as it was made.
- [ ] **AC-3** · Show the result after the response. Reveal Ravellan’s actions only in the debrief, alongside the original turn records.
- [ ] **AC-4** · Keep a maximum of five changes in the initial view and preserve the rest in the record. Keep the V1 After Action experience intact.

---

## Implementation Notes

See the [Consequence Reveal reference](../../../design/gdd/consequence-reveal.md). The numbered contracts remain authoritative.

---

## Out of Scope

- Story 006: what the thin stand-in already built.

---

## Files

- `apps/web/src/` (reveal and debrief)
- `production/qa/evidence/` (screenshots)

---

## QA Test Cases

Compare the two partner journeys, the warning expiry and refresh paths, and both source decisions. Check the initial reveal, expanded record and exported replay against the same turn in the server history. Ask a fresh player to explain one consequence after the run and record which link in the story was unclear.

---

## Test Evidence

**Story Type**: UI
**Required evidence**: a retained screenshot of each screen touched in `production/qa/evidence/` (BLOCKING).

[Private build evidence](../../qa/evidence/kestrel/README.md) is available for review. Formal sign-off remains open.

---

## Dependencies

- Depends on: `production/epics/brass-ledger-v2-kestrel-strait-slice/story-006-consequence-reveal-thin.md`; `design/gdd/consequence-reveal.md`
- Unlocks: #108 browser E2E
