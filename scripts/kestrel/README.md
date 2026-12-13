# Private Kestrel downloads

[Build the campaign](../../README.md#play-kestrel-strait) first. The desktop release and the private playtest use separate Vite entry points, staging directories and launchers. Run builds one at a time because the workspaces share compiled output.

## Package a build

Use Python 3 and a fresh output directory outside the checkout. From the repository root, run

```sh
npm run release:kestrel
python3 scripts/package-kestrel.py /tmp/kestrel-portable
```

The portable ZIP contains the game, local server, CLI, production modules, third-party notices and launchers. It requires a local Node.js 22 or newer. The packaging script uses only Python's standard library. It reads a single snapshot of the staged build, rejects symlinks in the payload and excludes save folders and development files.

To include the runtime, place the unmodified official archives from [Node.js 24.22.3](https://nodejs.org/dist/v24.22.3/) in a local directory. Use the Darwin ARM64, Darwin x64 and Linux x64 `.tar.xz` files and the Windows x64 `.zip`. Before updating runtime pins, verify the signed SHASUMS256.txt using the [Node.js release keys](https://github.com/nodejs/release-keys) and compare the archive digests. The packer checks its pinned SHA-256 values before extracting the executable and licence.

```sh
python3 scripts/package-kestrel.py /tmp/kestrel-downloads --runtimes /tmp/alpha-node-24
(cd /tmp/kestrel-downloads && sha256sum -c SHA256SUMS.txt)
python3 scripts/kestrel/smoke.py --runtimes /tmp/alpha-node-24
```

Add `--target Linux-x64`, `--target Mac-Intel`, `--target Mac-Apple-Silicon` or `--target Windows-x64` to package one platform alongside the portable build. Keep the output private. These builds are unsigned.

## Verify the launcher

The smoke test builds and extracts a fresh native ZIP, launches it from a folder containing spaces, plays six turns over loopback and checks export, import, stale submissions, the CLI replay and the separation from V1. It uses a disposable save directory and never opens the user's browser. With `--download-runtime` in place of `--runtimes`, it fetches only the official archive for the current host and checks the same pin. The desktop build workflow runs this check on each runner without publishing the playtest.

For a manual check set `BRASS_LEDGER_SAVE_DIR` to a temporary directory and `BRASS_LEDGER_NO_OPEN=1`. Run the platform launcher in the extracted folder. The default URL is `http://127.0.0.1:4318/kestrel/`. A busy port stops launch. The server uses the Kestrel subdirectory of the local save store and skips legacy migration. Changing port or browser profile gives a different set of local links. Stop the game with Ctrl+C.

## Art and fonts

The private alpha reuses the original coastal illustration from the Kestrel screen study. The source file is [coast.png](../../apps/web/src/kestrel/coast.png), SHA-256 `fa67b8301b3d4a2e6e24933e865e367871ef9662b6e97703d26c9044eedf00a3`. It was produced with ImageGen for that study. No new Higgsfield model or commercial-use attestation is included. The production artwork review is open. Keep this illustration and the review screenshots out of the standard release.

The locally served Newsreader and IBM Plex Sans fonts come from the [map-room font set](../../prototypes/map-room/public/fonts). Both OFL notices travel with the files in [public/kestrel](../../apps/web/public/kestrel). The private package also carries the React, React DOM, Scheduler and runtime licences where applicable.
