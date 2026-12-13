# Hand-off to Codex — Brass Ledger

> **Update for 2026-12-13** · The original handoff below describes an earlier revision. Stories 001–004 are complete. Start with the [private campaign and open decisions](../../production/epics/brass-ledger-v2-kestrel-strait-slice/ALPHA-PLAYTEST.md) and [launch instructions](../../README.md#play-kestrel-strait). The human tests are still outstanding.

> **Written**: 2026-12-10, at the end of a Claude Code session.
> **Branch**: `claude/modest-wright-2d3n96` · **PR**: [Joncallim/brass-ledger#125](https://github.com/Joncallim/brass-ledger/pull/125)
> **Head at hand-off**: `8b54f6f` plus the commit adding this file. All work is pushed; nothing is uncommitted.
> **CI at `8b54f6f`**: verify, map-room, GitGuardian and the three desktop builds all pass. PR is mergeable; `main` has not moved (branch is 60 commits ahead).

Read `AGENTS.md` first (the binding rules), then this file.

---

## 1. What this branch contains

PR #125 started as the map-room prototype and now carries three bodies of work. Its title still
names only the first. Splitting or retitling it is the product owner's call.

1. **Map-room presentation prototype** (`prototypes/map-room/`, Phaser 3.90 + Vite, isolated, not a
   workspace). Reviews 1–10 and playtests 5–7 are done. History: `prototypes/map-room/README.md`,
   `RULES-REVIEW.md`, `PLAYTEST.md`, `ROADMAP.md`.
2. **Claude Code Game Studios install** (`.claude/`, `design/`, `docs/`, `production/`,
   `studio-tests/`, `project.yaml`), with the old `AGENTS.md` rules moved into `CLAUDE.md`. Settings:
   rigor `standard`, review mode `full`, workflow pinned to `minimal` (GROCER stays the only design
   source; `design/game-brief.md` points to it). Adoption plan: `docs/adoption-plan-2026-11-18.md`.
3. **V2 Kestrel Strait slice, story 001 (#101 persistent consequences)** — implemented, reviewed,
   green. Stories 002–008 are written and waiting.

## 2. Set-up

Node 22 (`v22.23.5` in the last container). On a fresh checkout `node_modules` is absent:

```bash
npm ci
npm run lint:grocer && npm run lint:content && npm test && npm run build
npm run replay:demo                     # V1 replay evidence; expect {"ok":true,...}
```

Tests are `node:test` run through `tsx` (`node --import tsx --test`), not Vitest. Installed versions
win over `docs/engine-reference/web/VERSION.md` (which pins newer TypeScript 7 / Phaser 4): TypeScript
5.9.3, Vite 8.1.5, Playwright 1.62.1, React 19.2.4, Zod 4.3.6, Phaser 3.90.0 (map room only). Do not
upgrade dependencies without the product owner.

## 3. The work queue

Stories live in `production/epics/brass-ledger-v2-kestrel-strait-slice/` (epic: `EPIC.md`). Each story
carries its acceptance criteria, QA test cases (from a QA-lead review), open items and the contract
sections it comes from. Build order follows `GROCER/POTATO/V2/50-EXECUTION-PLAN.md`.

| # | Story | Status | Notes |
|---|---|---|---|
| 001 | Persistent consequences (#101) | **In Progress → ready to close** | See §4. Only the formal close is left. |
| 002 | Lattice capability and collection tasks (#102) | Ready | **Next to build.** Depends on 001. |
| 003 | Staff recommendation and dissent (#98) | Ready | Depends on 001, 002. |
| 004 | Six-cycle headless run + content identity (#103/#104) | Ready | Depends on 001–003. |
| 005 | Command Room, thin (#105) | Blocked | Start gate: #104 done, #107 lab done, formative smoke passes. |
| 006 | Consequence Reveal, thin (#106) | Blocked | Same gate. |
| 007 | Command Room, deepened | Blocked | Gate + needs `design/gdd/command-room.md` (pointer to contract 28). |
| 008 | Consequence Reveal, deepened | Blocked | Gate + needs `design/gdd/consequence-reveal.md` (pointer to contract 29). |

Not in the epic and not machine-closable: the #107 headless design lab, the three-player formative
smoke, #108–#110. **No automated gate can pass the human fun gate (#110).**

### Closing story 001

Its four acceptance criteria are met and tested. To close: set `> **Status**: Complete` in
`story-001-persistent-consequences.md`, tick its acceptance-criteria and Test Evidence boxes, and set
the `EPIC.md` row to Complete. (In Claude Code this was `/story-done`.)

## 4. Story 001 — what was built (commits `8dfc44f`, `35d384c`, `2725f35`, `3d2332b`, `8b54f6f`)

- **`packages/shared/src/v2.ts`**: the ten campaign records of contract 25 §2 on V2 state
  (`campaign`), exact opening state `v2OpeningCampaignRecords`, strict Lattice and source-use unions.
  **Ruleset `0.4.0-prototype` → `0.5.0-prototype`**; earlier payloads are rejected, no migration.
  `0.5.0` exists only on this branch (`main` is `0.4.0`).
- **`packages/sim/src/v2-consequences.ts`** (new): `resolveV2Consequences`, a pure function of cycle,
  pre-command records, the complete final orders and trusted history. C2/C5 contributions are summed
  then clamped once (order-independent; also applied to C1/C3/C4 as the deliberate reading). Also
  `deriveV2AttributionAvailability`, `createV2PublicCaseBasisProvider`, `V2ConsequenceError`.
- **`packages/sim/src/v2.ts`**: consequences run inside the existing `command-set` resolver; no new
  ledger entry kind; `ravellan-decision` not widened. **API change**: `resolveV2CommandSet` and
  `createV2CommandSetLedgerEntry` take a required 5th argument `inputs: { history, publicCaseBasisProvider? }`.
  `history` must be the full validated ledger prefix ending at the current state (length equals the
  revision and the last entry's `postRevision`/`postStateHash` match), else `v2_history_mismatch`.
  Live calls get a `live-authority` projection context; only replay gets `trusted-replay`.
- **Tests**: `packages/sim/src/v2-consequences.test.ts` (AC-1..AC-4, live/replay equivalence,
  provenance, malformed basis, D51–D53); fixtures updated in `v2.test.ts`, `packages/shared/src/v2.test.ts`
  and `apps/server/src/index.test.ts`. At hand-off: sim 273 pass, 0 todo; whole repo green.
- **Reviews**: an independent determinism/replay review found two defects (live entry could diverge
  from replay; caller history stamped as trusted), both fixed, then approved; a further nit (stale
  same-length prefix) fixed; the D51–D53 commit approved. Engine/toolchain check: nothing found.

### Interpretations the implementer made (not stated by the contracts)

Effects key off canonical order IDs (contract 36); 37A reverse observations are emitted in the same
resolver; the reserve-exhaustion signal fires at a qualifying C2/C3/C4 deployment when an earlier
qualifying cycle exists; C5 legality (commander-only never delegated; Act needs a partner-sensitive
action; a sensitive action needs Honour with a pre-package active promise and accessible partner, or
Concession, or Act); "accessible" means not withdrawn; Concession lifts withdrawn to conditional before
the clamp; consequence facts are returned, never persisted; C6 `hold-and-expose` only stores the source
use (route legality is contract 27's). Review them against the contracts when building 002–004.

## 5. Decisions taken and decisions still open

**Decided** (delegated by the product owner, recorded in `GROCER/POTATO/V2/60-DECISION-LOG.md`,
provisional until the #107 lab; contract 25 points to them):

- **D51** — `quiet-reinforce-beacon` costs reserve −1 exactly when pre-package Beacon preparation is
  `routine`; 0 when already `prepared`.
- **D52** — a coordinated C5 package (Honour or Concession) improves the partner at most one step in total;
  Honour + `use-attribution` do not stack (Use adds its +1 only under Concession).
- **D53** — "partner accessible" is judged on the pre-package partner.

**Open — escalate, do not resolve by inference** (`GROCER/POTATO/V2/README.md`: stop with
`BLOCKED: PRODUCT DECISION REQUIRED` on a genuine contradiction):

1. `60-DECISION-LOG` **D50** says #101 persists `used|expired`; contract **25 §2** persists only
   `unspent|used`. Code follows 25.
2. **D49** and contract **26A** still use the retired target ID `political-operational-sync` and the model
   name `kestrel-collection-producer-v1`; contract **26 §4/§8** require `operational-sequence` and
   `kestrel-collection-v1`. Story 002 follows 26. **Before coding 002**, check 26A's landing and auxiliary
   rows against `23C` (only the sequence rows were cross-checked).
3. 26A §5 leaves the #102 task-selection persisted transition and ledger discriminator to the implementer:
   choose the smallest replay-verifiable one.
4. C3 Intelligence dissent: contract 36 §6 says "may", contract 24 requires it (story 003 asserts existence).
   C5 Operations/Political dissent is not authored anywhere and is out of story 003.

## 6. How to work here (conventions the last sessions followed)

- **One story at a time, in build order.** Implement against the story's acceptance criteria and QA test
  cases; do not invent test cases or gameplay rules.
- **Replay-touching stories (001–004) need an independent replay/determinism review** before they are
  called done, by someone other than the implementer. Ask it to try to break live/replay equivalence,
  tamper rejection, version handling and issue-order independence.
- **Prove a test guards something**: break the code, watch the test fail, restore.
- Commits: Conventional Commits (`feat(#102): …`, `fix:`, `test:`, `docs:`, `chore:`), with
  `Story: <story path>` in the body. Commit only green work; push after each verified step.
- The map room has no automated link to V2 (it uses its own prototype rules); it is one candidate look for
  #105, to be decided after the smoke test.

## 7. Still open outside the code

- **Map room**: uncoached human playtests (script in `prototypes/map-room/PLAYTEST.md`, review 10 section),
  and the product owner's balance review of the "reinforce and reposition the guns" order
  (`npm run reposition-compare -- 150` in the map room).
- **Not carried over**: `production/session-state/active.md` (gitignored session checkpoint) — this file
  replaces it.
