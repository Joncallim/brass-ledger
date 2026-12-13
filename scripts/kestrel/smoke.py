"""Smoke the native launcher and bundled runtime in an isolated temporary directory."""
import argparse
import hashlib
import http.client
import json
import os
import platform
import runpy
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

PACKER = Path(__file__).resolve().parents[1] / "package-kestrel.py"
ARCHIVES = runpy.run_path(str(PACKER))["NODE"]
WINDOWS = sys.platform == "win32"


def native_label():
    machine = platform.machine().lower()
    if sys.platform == "darwin" and machine == "arm64":
        return "Mac-Apple-Silicon"
    if machine not in ("amd64", "x86_64"):
        raise RuntimeError(f"No bundled runtime for {sys.platform} {machine}")
    return {"darwin": "Mac-Intel", "win32": "Windows-x64", "linux": "Linux-x64"}[sys.platform]


def package(temp, runtimes):
    target = native_label()
    name = next(key for key, (label, _) in ARCHIVES.items() if label == target)
    if not runtimes:
        version = name.split("-")[1]
        url = f"https://nodejs.org/dist/{version}/{name}"
        with urllib.request.urlopen(url, timeout=60) as source, (temp / name).open("xb") as output:
            shutil.copyfileobj(source, output)
        runtimes = temp
    # The packer checks the SHA-256 pin before extracting the Node binary.
    output = temp / "packages"
    subprocess.run([sys.executable, PACKER, output, "--runtimes", runtimes, "--target", target], check=True)
    for line in (output / "SHA256SUMS.txt").read_text().splitlines():
        digest, filename = line.split()
        assert hashlib.sha256((output / filename).read_bytes()).hexdigest() == digest

    unpacked = temp / "Unpacked game"
    with zipfile.ZipFile(output / f"Kestrel-Strait-{target}.zip") as archive:
        assert archive.testzip() is None
        for entry in archive.infolist():
            assert entry.filename.startswith("Kestrel Strait/")
            assert ".." not in entry.filename.split("/")
            dest = Path(archive.extract(entry, unpacked))
            if not WINDOWS:
                dest.chmod(entry.external_attr >> 16 & 0o777)
    root = unpacked / "Kestrel Strait"
    assert (root / "runtime/LICENSE").is_file()
    assert not (root / "web/index.html").exists()
    assert not (root / "saves").exists()
    return root


def check_game(port, root, temp, env):
    def request(url, body=None, status=200):
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=12)
        try:
            conn.request("GET" if body is None else "POST", url,
                         None if body is None else json.dumps(body), {"Content-Type": "application/json"})
            response = conn.getresponse()
            raw = response.read()
            assert response.status == status, (url, response.status, raw[:150])
            return raw
        finally:
            conn.close()

    assert b"Kestrel Strait" in request("/kestrel/")
    request("/api/sessions", status=404)
    request("/api/sessions", {}, status=404)
    base = "/api/kestrel/sessions"
    briefing = json.loads(request("/api/kestrel/briefing"))
    intent = {key: next(iter(row["answers"])) for key, row in briefing["direction"].items()}
    state = json.loads(request(base, {"intent": intent}))
    endpoint = base + "/" + state["id"]
    request(endpoint + "/export", status=409)
    for cycle in range(1, 7):
        play = state["play"]
        assert play["debrief"] is None
        assert "actionLedger" not in play and "seed" not in play
        current = play["windows"][-1]
        assert current["cycle"] == cycle
        draft = {"cycle": cycle, "expectedRevision": play["revision"]}
        if cycle < 6:
            draft["dispositions"] = [{"issueId": issue["id"], "kind": "delegate"} for issue in current["issues"]]
        else:
            draft["route"] = current["routes"][0]
        assert json.loads(request(endpoint + "/review", draft))["valid"]
        state = json.loads(request(endpoint + "/orders", draft))
        request(endpoint + "/orders", draft, status=409)
        assert json.loads(request(endpoint)) == state
    replay = request(endpoint + "/export")
    restored = json.loads(request("/api/kestrel/replays", json.loads(replay)))
    assert restored["id"] != state["id"] and restored["play"] == state["play"]
    assert len(state["play"]["debrief"]["whatActuallyHappened"]) == 6
    record = temp / "completed campaign.json"
    record.write_bytes(replay)
    node = root / "runtime" / ("node.exe" if WINDOWS else "node")
    result = subprocess.run([node, root / "cli/kestrel.mjs", "--replay", record],
                            stdout=subprocess.PIPE, env=env, timeout=20, check=True)
    assert b"What HQ believed" in result.stdout
    print("Verified native launch, all six turns, stale orders, export and both replay clients.")


def smoke(root, temp):
    # Request a free loopback port. The launcher itself refuses any collision.
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    saves = temp / "isolated saves"
    env = dict(os.environ, BRASS_LEDGER_NO_OPEN="1", BRASS_LEDGER_SAVE_DIR=str(saves), PORT=str(port))
    command = ["cmd.exe", "/d", "/c", "Play Kestrel.cmd"] if WINDOWS else ["./Play Kestrel.command"]
    with (temp / "launch.log").open("wb") as log:
        process = subprocess.Popen(command, cwd=root, env=env, stdin=subprocess.DEVNULL, stdout=log,
                                   stderr=subprocess.STDOUT)
        try:
            deadline = time.monotonic() + 30
            ready = f"http://127.0.0.1:{port}/kestrel/".encode()
            while ready not in (temp / "launch.log").read_bytes():
                if process.poll() is not None or time.monotonic() > deadline:
                    raise RuntimeError((temp / "launch.log").read_text(errors="replace"))
                time.sleep(0.1)
            check_game(port, root, temp, env)
            assert len(list((saves / "kestrel").glob("*.json"))) == 2
        finally:
            if process.poll() is None:
                if WINDOWS:
                    subprocess.run(["taskkill.exe", "/PID", str(process.pid), "/T", "/F"], check=True)
                else:
                    process.terminate()
            process.wait(timeout=15)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--runtimes", type=Path, help="Use a directory of official Node archives")
    source.add_argument("--download-runtime", action="store_true", help="Fetch only the pinned host archive from nodejs.org")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="kestrel-smoke-") as directory:
        workspace = Path(directory)
        smoke(package(workspace, args.runtimes), workspace)
