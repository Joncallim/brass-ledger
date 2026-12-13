#!/usr/bin/env python3
"""Make private alpha ZIPs from npm run release:kestrel. No network or user save access."""
import argparse
import hashlib
import stat
import tarfile
import zipfile
from pathlib import Path

SOURCE = Path(__file__).resolve().parent.parent / "kestrel-release"
TOP = "Kestrel Strait/"
# Published in https://nodejs.org/dist/v24.22.3/SHASUMS256.txt
# Verify the detached Node release signature before updating these pins.
NODE = {
    "node-v24.22.3-linux-x64.tar.xz": ("Linux-x64", "4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb"),
    "node-v24.22.3-darwin-arm64.tar.xz": ("Mac-Apple-Silicon", "1d64136c8a43d648d1b3bad10797a4c995b1ca032d2bde8799de43b37f058fe5"),
    "node-v24.22.3-darwin-x64.tar.xz": ("Mac-Intel", "4daeec962855c1a6e66cda398a25037319dc1bbd4a0939188b3547afbbfb6490"),
    "node-v24.22.3-win-x64.zip": ("Windows-x64", "e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f"),
}


def digest(path):
    with path.open("rb") as stream:
        h = hashlib.sha256()
        for block in iter(lambda: stream.read(2 ** 20), b""):
            h.update(block)
        return h.hexdigest()


def runtime(path):
    if not path:
        return "Portable", {}
    label, expected = NODE[path.name]
    if digest(path) != expected:
        raise ValueError(f"Unexpected SHA-256 for {path.name}")
    if path.name.endswith(".zip"):
        root = path.name[:-4] + "/"
        with zipfile.ZipFile(path) as source:
            return label, {"runtime/node.exe": source.read(root + "node.exe"),
                           "runtime/LICENSE": source.read(root + "LICENSE")}
    root = path.name[:-7] + "/"
    with tarfile.open(path, "r:xz") as source:
        return label, {"runtime/node": source.extractfile(root + "bin/node").read(),
                       "runtime/LICENSE": source.extractfile(root + "LICENSE").read()}


def files():
    # Explicit allow-list. Never walk the release root, which may also contain saves.
    if SOURCE.is_symlink() or not (SOURCE / "web/kestrel/index.html").is_file():
        raise ValueError("Build the private playtest with npm run release:kestrel first.")
    for name in ["server/index.js", "cli/kestrel.mjs", "play.mjs", "Play Kestrel.cmd",
                 "Play Kestrel.command", "READ ME.txt", "package.json"]:
        path = SOURCE / name
        if path.is_symlink() or path.parent.is_symlink() or not path.is_file():
            raise ValueError(f"Unexpected release file {name}")
        yield path
    for folder in ("web", "node_modules"):
        root = SOURCE / folder
        if root.is_symlink() or not root.is_dir():
            raise ValueError(f"Invalid release directory {folder}")
        for path in sorted(root.rglob("*")):
            parts = path.relative_to(root).parts
            if any(part.startswith(".") or part in ("test", "tests", "benchmarks", "examples") for part in parts):
                continue
            if path.is_symlink():
                raise ValueError(f"Unexpected link in release {path}")
            if path.is_file():
                yield path


def add(archive, name, data):
    if name == "Play Kestrel.cmd":
        data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
    info = zipfile.ZipInfo(TOP + name)
    info.create_system = 3
    mode = 0o755 if name in ("runtime/node", "Play Kestrel.command") else 0o644
    info.external_attr = (stat.S_IFREG | mode) << 16
    archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="A new directory for the packages")
    parser.add_argument("--runtimes", type=Path, help="Optional directory of verified official Node archives")
    parser.add_argument("--target", choices=[label for label, _ in NODE.values()], help="Package only this runtime alongside the portable ZIP")
    args = parser.parse_args()
    if args.target and not args.runtimes:
        parser.error("--target requires --runtimes")
    # All operating systems must get identical campaign code, even if another
    # release is staged while the ZIPs are being compressed.
    first = SOURCE.stat()
    included = [(path.relative_to(SOURCE).as_posix(), path.read_bytes()) for path in files()]
    last = SOURCE.stat()
    if (first.st_dev, first.st_ino) != (last.st_dev, last.st_ino):
        raise ValueError("The build was replaced while loading it. Run packaging again.")
    args.output.mkdir(parents=True, exist_ok=False)
    checksums = []
    names = [name for name, (label, _) in NODE.items() if not args.target or args.target == label]
    inputs = [None] + ([args.runtimes / name for name in names] if args.runtimes else [])
    for source in inputs:
        label, bundled = runtime(source)
        dest = args.output / f"Kestrel-Strait-{label}.zip"
        with zipfile.ZipFile(dest, "x") as archive:
            for name, data in included:
                if label != "Portable" and name == "Play Kestrel." + ("command" if label.startswith("Windows") else "cmd"):
                    continue
                add(archive, name, data)
            for name, data in bundled.items():
                add(archive, name, data)
        checksums.append(f"{digest(dest)}  {dest.name}\n")
        print(dest)
    (args.output / "SHA256SUMS.txt").write_text("".join(checksums), encoding="ascii")


if __name__ == "__main__":
    main()
