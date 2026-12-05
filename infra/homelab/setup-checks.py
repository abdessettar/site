#!/usr/bin/env python3
"""Create or update the website's healthchecks.io checks (PLAN.md, phase 8b). Idempotent.

Reads the project API key from ~/.config/home-lab-alerts/env (HC_API_KEY=..., never printed).
Saves the ping URLs in ~/.config/site-alerts/checks.json (mode 600, never in git).

    setup-checks.py list     show the project's checks (names, status, timings)
    setup-checks.py setup    create or update the 4 checks

A check that has never been pinged stays "new" and sends no alert.
"""
import json
import os
import sys
import urllib.request
from pathlib import Path

KEY_FILE = Path.home() / ".config" / "home-lab-alerts" / "env"
CONF = Path.home() / ".config" / "site-alerts"
API = "https://healthchecks.io/api/v3/checks/"
UA = "site-checks/1"
TAG = "website"

MIN, HOUR, DAY = 60, 3600, 86400
# name, description, expected every (s), grace (s)
CHECKS = [
    ("site-origin", "Homelab probe of the public site. Fails when the fallback serves or the site is down.",
     5 * MIN, 5 * MIN),
    ("site-deploy", "Pinged by every deploy run on the Pi (every 5 min, new release or not); /fail when a deploy "
     "fails. Down: the deploy timer stopped or GitHub has been unreachable for hours.", HOUR, 3 * HOUR),
    ("site-backup", "Nightly restic backup of the Pi.", DAY, 2 * HOUR),
    ("pi-heartbeat", "Pinged by the Pi every 5 minutes. Catches the Pi being off while the fallback serves.",
     5 * MIN, 5 * MIN),
]


def api_key() -> str:
    for line in KEY_FILE.read_text().splitlines():
        if line.startswith("HC_API_KEY="):
            return line.split("=", 1)[1].strip().strip('"')
    raise SystemExit(f"No HC_API_KEY= line in {KEY_FILE}")


def call(method: str, payload: dict | None = None) -> dict:
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(API, data=data, method=method, headers={
        "X-Api-Key": api_key(), "Content-Type": "application/json", "User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def existing() -> list[dict]:
    return call("GET")["checks"]


def show() -> None:
    for c in existing():
        print(f"{c['name'] or '(unnamed)':20} {c['status']:7} every {c.get('timeout', 0) // 60} min, "
              f"grace {c['grace'] // 60} min, tags: {c['tags'] or '-'}")


def setup() -> None:
    # Never take over a check of the same name that this script did not create.
    clash = [c["name"] for c in existing()
             if c["name"] in {n for n, *_ in CHECKS} and TAG not in c["tags"].split()]
    if clash:
        raise SystemExit(f"Already exist without the '{TAG}' tag, not touching them: {', '.join(clash)}")
    urls = {}
    for name, desc, timeout, grace in CHECKS:
        c = call("POST", {"name": name, "desc": desc, "timeout": timeout, "grace": grace,
                          "tags": TAG, "channels": "*", "unique": ["name"]})
        urls[name] = c["ping_url"]
        print(f"{name}: ok")
    CONF.mkdir(mode=0o700, parents=True, exist_ok=True)
    tmp = CONF / ".checks.json.tmp"
    with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        json.dump(urls, f, indent=1)
    tmp.replace(CONF / "checks.json")
    print(f"Ping URLs saved in {CONF / 'checks.json'} (not printed)")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    {"list": show, "setup": setup}.get(cmd, lambda: print(__doc__))()
