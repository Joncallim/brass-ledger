# Story 007: Command Room, deepened (#105)

> **Epic**: Brass Ledger — V2 Kestrel Strait slice
> **Status**: Blocked — formal acceptance awaits #107 review and three fresh players under 28 §1.
> **Layer**: Presentation
> **Type**: UI
> **Estimate**: L
> **Build step**: deepen — Command Room browser UI
> **Manifest Version**: N/A (minimal — no control manifest)
> **Last Updated**: 2026-12-13

[See how this story fits the playable campaign](CAMPAIGN-ROADMAP.md#what-each-development-story-adds-to-the-playthrough).

## Context

**GDD**: `design/game-brief.md`; system doc `design/gdd/command-room.md`
**Requirement**: Brief Your systems: Command Room browser UI
**Contract**: `GROCER/POTATO/V2/28-COMMAND-ROOM-INTERACTION-CONTRACT.md` (canonical).

The [private alpha](ALPHA-PLAYTEST.md) exercises this flow. Its automated checks leave the human gate open.

**ADR Governing Implementation**: N/A (minimal — no ADRs)
**ADR Decision Summary**: N/A (minimal — no ADRs)
**ADR Version**: N/A (minimal — no ADRs)

**Engine**: Web 8.1.5 | **Risk**: HIGH (`docs/engine-reference/web/VERSION.md`: Vite 8)
**Engine Notes**: none (no ADR engine-compatibility analysis at minimal). React 19.2.4 in `apps/web`.

**Control Manifest Rules (this layer)**: N/A (minimal — no control manifest)

---

## Acceptance Criteria

- [ ] **AC-1** · Give the player a staff choice for Lattice, allow a free change, show which earlier question is unavailable and preserve the choice through confirmation.
- [ ] **AC-2** · Show the current warning separately from any assessment or public claim. Show the supporting reports and the permanent cost of using the source.
- [ ] **AC-3** · Explain conflicting orders without changing them. Offer exactly the legal final responses. Recover from stale tabs and interrupted saves.
- [ ] **AC-4** · Operate a command and reveal using only the keyboard at a narrow viewport.

---

## Implementation Notes

See the [Command Room reference](../../../design/gdd/command-room.md). The numbered contracts remain authoritative.

---

## Out of Scope

- Story 005: what the thin stand-in already built.

---

## Files

- `apps/web/src/` (Command Room)
- `production/qa/evidence/` (screenshots)

---

## QA Test Cases

Run the Kestrel browser suite with real server saves. Include the turn-five authority conflict, both directions of the public claim, the second Lattice question, the keyboard journey, concurrent drafts and interruption before and after save. Compare the final menu with the server projection. Have a fresh player explain what will be issued before confirming.

---

## Test Evidence

**Story Type**: UI
**Required evidence**: a retained screenshot of each screen touched in `production/qa/evidence/` (BLOCKING).

[Private build evidence](../../qa/evidence/kestrel/README.md) is available for review. Formal sign-off remains open.

---

## Dependencies

- Depends on: `production/epics/brass-ledger-v2-kestrel-strait-slice/story-005-command-room-thin.md`; `design/gdd/command-room.md`
- Unlocks: #108 browser E2E
