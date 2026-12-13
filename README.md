# Brass Ledger

Brass Ledger is a headless-first strategic leadership simulator about running a joint headquarters under political, military, and industrial pressure. The browser is a client and workbench; the deterministic engine is the source of truth.

The project is built as a solo-developer-friendly TypeScript monorepo with shared schemas, replay validation, a compiled CLI, a Fastify API, and an Obsidian-style design vault.

## Play Kestrel Strait

The private alpha takes you through one six-turn campaign. Keep Beacon in coalition hands while keeping the local partner on your side. Decide what to trust, which staff orders to change and how much of your reserve to commit.

If you have an offline download, extract it and follow `READ ME.txt`. To build the same game from a fresh checkout with Node.js 22 or newer, run

```bash
npm ci
npm run release:kestrel
node kestrel-release/play.mjs
```

The launcher opens `http://127.0.0.1:4318/kestrel/`. Keep the terminal open and press Ctrl+C when you finish. In a development build, visit `/kestrel/` on the server printed by `npm run dev`. The regular desktop distribution keeps its original campaign.

- Choose **Begin campaign** and give the staff four instructions. On each of the first five turns, leave their orders alone or change up to two. **Review orders** shows commitments and costs before you confirm.
- Issued orders save locally. Use the same browser profile and address to resume. Closing a draft discards unissued changes.
- On turn six, choose a response and read the outcome. The debrief compares the reports you had with what Ravellan actually did. **Save replay** exports the full record, including the opponent’s history. **Campaigns & replays** opens a completed record from the same build as a separate campaign.
- The prototype version is `0.8.0-prototype` with story content `kestrel-prototype-3`. Saves and replays must match both. Older V2 records remain untouched.

The [playtest notes](production/epics/brass-ledger-v2-kestrel-strait-slice/ALPHA-PLAYTEST.md) describe the current limits, the human study and the open ending decision. The [packaging guide](scripts/kestrel/README.md) covers offline downloads.

## Workspace Layout

| Path | Purpose |
| --- | --- |
| `apps/server` | Fastify server for the browser app, authoritative session API, and headless campaign API. |
| `apps/cli` | Compiled `brass-ledger` command for headless runs, replay checks, exports, and sprite payloads. |
| `apps/web` | React + Tailwind browser workbench. |
| `packages/headless` | Shared headless runner used by both the CLI and API. |
| `packages/sim` | Deterministic turn resolver, preview, replay validation, and engine tests. |
| `packages/shared` | Zod schemas, serializable contracts, readout helpers, and advisor helpers. |
| `packages/content` | Scenario data and content validation. |
| per-user application data | Local JSON saves used by the server (`BRASS_LEDGER_SAVE_DIR` can override the location). |
| `Brass Ledge Documentation/` | Obsidian vault. The folder name is historical; the project name is Brass Ledger. |

## Getting Started

```bash
npm install
npm run lint:grocer
npm run lint:content
npm test
npm run build
npm run dev
```

`npm run dev` builds the workspaces and starts the packaged server on one URL. Open the printed URL, usually `http://127.0.0.1:4000/`.

For a production-style single-process launch:

```bash
npm run start
```

For the older split setup with the Vite dev server:

```bash
npm run dev:split
```

On macOS, the Finder launcher is:

The `Launch Brass Ledger.command` script (in the repo root) starts the packaged server, reuses an already running Brass Ledger instance if one exists, and opens the game in your browser. Keep the launcher in the repository root so it can resolve the release files beside it.

## Play Kestrel Strait in the terminal

After installing the workspace dependencies, start the six-turn V2 campaign:

```bash
npm run kestrel --workspace @brass-ledger/cli
```

Choose your standing direction at the opening. During the campaign, press Enter to keep a staff order or choose a numbered alternative. Lattice target changes are free when it is operational. The final confrontation ends with the result, what HQ believed, and what Ravellan actually did.

To watch staff play through a fixed seed and save the completed archive:

```bash
npm run kestrel --workspace @brass-ledger/cli -- --demo --seed beacon-channel --export /tmp/kestrel-run.json
npm run kestrel --workspace @brass-ledger/cli -- --replay /tmp/kestrel-run.json
```

The archive includes the private campaign history and is written only after the finale. Choose a new export path for each run. The CLI and browser can open each other’s completed replays from the same build.

Run `npm run check:kestrel` for a focused TypeScript check. For a quick offline check of the campaign rules run `npm run --silent kestrel:lab -- --quick --summary`. The [full lab](packages/headless/src/lab/README.md) explores every legal campaign and contains spoilers.

## Release Build

To produce a self-contained, runnable artifact (no `tsx` or Vite dev server needed at runtime):

```bash
npm run release
```

This builds all workspaces, assembles the Node server and CLI with their locked production dependencies, and copies the web client and Electron shell into `release/`. A failed final replacement restores the previous release, and an existing `release/saves/` directory is migrated into the new artifact. Run the browser-hosted server with:

```bash
cd release && ./start.sh
```

`start.sh` is the POSIX launcher. On Windows, use the packaged desktop target or run `node server/index.js` from the release directory.

For a headless CLI run from the release:

```bash
node release/cli/brass-ledger --turns 3
```

To launch or package the desktop shell, install the exact dependencies from the committed release lockfile:

```bash
cd release
npm ci
npm start
```

Create an unpacked platform application with:

```bash
cd release && npm run package
```

The unpacked application is written under `release/dist/`. Signing and notarization credentials are intentionally external to the repository and are required before distributing a production installer.

To run the compiled server directly (without `tsx`) during development:

```bash
npm run start:dist
```

This boots `node dist/index.js` in the server workspace.

## Headless CLI

Build the CLI, then run a campaign without the browser or server:

```bash
npm run build --workspace @brass-ledger/cli
npm run run --workspace @brass-ledger/cli -- --turns 3
npm run run --workspace @brass-ledger/cli -- --turns 1 --json --sprites --validate
```

Generated default turns automatically record the projected accepted-risk warnings. If you pass an input file, the CLI requires `acceptedRiskOverrides` to be present unless you explicitly choose unattended acceptance:

```bash
npm run run --workspace @brass-ledger/cli -- --input turn.json --auto-accept-risks
```

Useful flags:

| Flag | Use |
| --- | --- |
| `--turns N` | Run up to `N` turns. |
| `--batch N` | Run a deterministic balance cohort. Combine with `--scenario id` to inspect any installed scenario's authored campaign problem. |
| `--scenario id` | Start a new campaign using an installed scenario ID. Saved sessions always retain their own scenario. |
| `--seed value` | Use a repeatable campaign identity for a new run, including its authored opening variation. |
| `--pressure id` | Start a new campaign with a scenario-authored command-pressure profile; its visible opening conditions are recorded in the save. |
| `--assistance id` | Start a new campaign with a staff-assistance presentation profile; it changes forecast/explanation detail, never simulation outcomes. |
| `--json` | Print machine-readable output. |
| `--input file.json` | Use one turn input or an array of turn inputs. |
| `--session file.json` | Continue from a saved `GameSession` or exported session JSON. |
| `--export file.json` | Write a replayable session export. |
| `--validate` | Validate replay after the run. |
| `--sprites` | Include advisor SVG payloads in JSON output. |
| `--auto-accept-risks` | Fill missing accepted-risk overrides for supplied inputs. |
| `--resume id` | Resume a session by ID from the save store. |
| `--save` | Save the session to the save store after the run. |
| `--list` | List all saved sessions. |

Saves are stored in a stable per-user directory (e.g. `~/Library/Application Support/Brass Ledger/saves` on macOS, `~/.local/share/brass-ledger/saves` on Linux). Override with `BRASS_LEDGER_SAVE_DIR`. Sessions can be resumed across CLI and server runs; replay hashes and the campaign-bound action ledger are checked before an imported campaign is accepted. Corrupt or incompatible files remain visible in Records for deletion or recovery rather than silently disappearing. Action-free older saves can migrate to the current format; older conversation ledgers that lack independently verifiable campaign provenance remain explicitly incompatible rather than being trusted.

## Headless API

The server exposes the same headless runner at:

```http
POST /api/headless/run
```

Example request:

```json
{
  "turns": 3,
  "validate": true
}
```

Supplying your own turn input keeps the accepted-risk contract strict:

```json
{
  "exportData": {
    "exportedAt": "2026-06-12T00:00:00.000Z",
    "session": {}
  },
  "input": {
    "turn": 1,
    "selectedActionIds": [],
    "selections": [],
    "acceptedRiskOverrides": []
  }
}
```

Use either a full `session` object or a full exported session as `exportData`. If projected S1-S5 warnings are not acknowledged, the API returns `428` with `acceptedRiskCandidates`. Add those candidates to `acceptedRiskOverrides`, or set `"autoAcceptRisks": true` for unattended batch simulation.

The endpoint is intended for custom front-ends, tools, and batch runners. It does not persist sessions; use the session routes when you need authoritative saved campaigns in the configured per-user save directory.

## Browser And Session API

The browser uses the authoritative session API:

- `GET /api/scenario`
- `POST /api/sessions`
- `GET /api/sessions`
- `GET /api/sessions/:id`
- `DELETE /api/sessions/:id`
- `POST /api/sessions/:id/preview-turn`
- `POST /api/sessions/:id/resolve-turn`
- `GET /api/sessions/:id/export`
- `POST /api/sessions/import`
- `GET /api/sessions/:id/replay`

Mutating session routes support `expectedRevision` and reject stale writes. Whole-session client saves are disabled.

## Documentation

Open `Brass Ledge Documentation/` directly in Obsidian. The canonical vault index is:

`Brass Ledge Documentation/GROCER/GROCER.md`

Primary implementation-facing docs:

- `Brass Ledge Documentation/GROCER/POTATO/POTATO.md`
- `Brass Ledge Documentation/GROCER/POTATO/development-stages.md`
- `Brass Ledge Documentation/GROCER/POTATO/compiled-engine-roadmap.md`
- `Brass Ledge Documentation/GROCER/POTATO/backend-review/api-surface.md`

The sibling `POTATO/`, `CELERY/`, `CARROT/`, and `CAPSICUM/` directories are
legacy archival copies. Do not use them as implementation inputs; all active
documentation changes belong under `GROCER/`.

## Development Notes

- `npm run replay:demo` runs a deterministic three-turn sample campaign.
- `npm run lint:content` validates scenario references from `packages/content/src/validate-content.ts`.
- `npm run lint:potato` validates the POTATO/GROCER documentation structure.
- Turn results emit S1-S5 readouts, explainability entries, accepted-risk records, tech/industry summaries, advisor reactions, and replay hashes.
