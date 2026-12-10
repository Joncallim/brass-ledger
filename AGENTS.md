# AGENTS.md — Brass Ledger (for Codex and other non-Claude agents)

Start here: **`docs/handoff/CODEX-HANDOFF.md`** is the current state of the work and the next steps.

## Binding project rules

The project rules live in `CLAUDE.md`, section **"Brass Ledger Rules (from the former AGENTS.md)"**.
They bind every agent, not only Claude: read that section before changing anything. In short:

- Simulation rules only in `packages/sim`; shared contracts and Zod schemas only in `packages/shared`;
  scenario content only in `packages/content`.
- Preserve deterministic turn resolution, replay hashes and replay validation. A persisted V2 format
  change bumps the prototype version once, with no silent reinterpretation or migration. V1 stays untouched.
- The server owns authoritative session mutation (`expectedRevision` stale-write rejection). Keep the
  headless runner free of browser and server state.
- Replay/hash, save-format, concurrency, accepted-risk, import/export and file-path changes need an
  independent adversarial review before they are called done.
- V2 fun-first prototype priority: no new scenarios, graphics, doctrine, tutorials or meta-progression
  before the V2 human gate. Do not invent unspecified gameplay rules: escalate them.
- Never use real user save directories in tests. Signing credentials never enter the repo.

The design authority is the GROCER vault, `Brass Ledge Documentation/GROCER/` (V2 contracts in
`GROCER/POTATO/V2/`, read in numeric order). Where a story file and a contract disagree, the contract wins.

## Validation

```bash
npm ci                      # first, on a fresh checkout
npm run lint:grocer
npm run lint:content
npm test                    # node:test via tsx, not Vitest
npm run build
```

The map-room prototype (`prototypes/map-room/`, not a workspace) has its own gate:
`npm ci && npm test && npm run build && npm run test:browser` inside that folder.

## About `.claude/`

`.claude/`, `design/`, `docs/`, `production/` and `studio-tests/` come from Claude Code Game Studios.
Its skills, agents and hooks run only in Claude Code. Codex does not need them: the story files under
`production/epics/` are plain Markdown and are the work queue.
