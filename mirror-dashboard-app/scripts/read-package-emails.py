"""Reads the wall's queued shipping emails with Claude on the PC, and sends back what each says.

The Pi collects shipping emails from Gmail but, with PACKAGES_READER=pc, does not
pay for Claude to read them. This script runs on the PC every couple of hours
(Windows Task Scheduler): it fetches the queue and the form from the Pi, has
`claude -p` fill the form for each email on the family's Claude subscription,
and posts the answers back. The Pi checks every answer and applies it exactly as
it would its own. Standard library only.

Config is a .env file kept outside the repo, passed as --config, with:
    MIRROR_URL=http://connor:4174
    MIRROR_TOKEN=<the Pi's CLIPS_TOKEN>
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import shutil
import subprocess
import sys
import urllib.request
from logging.handlers import RotatingFileHandler
from pathlib import Path

BATCH = 8  # emails per Claude run: few enough that one bad email costs little
CLAUDE_TIMEOUT_S = 10 * 60

log = logging.getLogger("package-reader")


def load_env(path: Path) -> dict[str, str]:
    values = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip()
    return values


def find_claude() -> str:
    found = shutil.which("claude")
    return found or str(Path(os.environ.get("APPDATA", "")) / "npm" / "claude.cmd")


def batch_schema(form: dict) -> dict:
    """One filled-in form per email, tagged with the email's id."""
    item = json.loads(json.dumps(form))
    item["properties"] = {"id": {"type": "string"}, **item["properties"]}
    item["required"] = ["id", *item["required"]]
    return {
        "type": "object",
        "additionalProperties": False,
        "properties": {"results": {"type": "array", "items": item}},
        "required": ["results"],
    }


def batch_prompt(emails: list[dict]) -> str:
    parts = [f"Fill in the form once for each of these {len(emails)} emails, copying each email's id exactly."]
    for email in emails:
        parts.append(f"=== Email id: {email['id']} ===\n{email['text']}")
    return "\n\n".join(parts)


def read_batch(emails: list[dict], instructions: str, schema: dict, work_dir: Path, claude: str) -> list[dict]:
    """Claude's form for each email it read; an email missing from the answer counts as unread."""
    # No tools, plugins, MCP servers or settings: Claude only reads the text it is given.
    command = [claude, "-p", "--model", "haiku", "--output-format", "json", "--no-session-persistence",
               "--tools", "", "--strict-mcp-config", "--setting-sources", "",
               "--system-prompt", instructions, "--json-schema", json.dumps(batch_schema(schema))]
    proc = subprocess.run(command, input=batch_prompt(emails), cwd=str(work_dir), capture_output=True,
                          text=True, encoding="utf-8", errors="replace", timeout=CLAUDE_TIMEOUT_S,
                          creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    try:
        data = json.loads((proc.stdout or "").strip().splitlines()[-1])
    except (json.JSONDecodeError, IndexError):
        raise RuntimeError(f"claude exited {proc.returncode}: {(proc.stderr or proc.stdout)[-300:]}")
    if data.get("is_error") or not isinstance(data.get("structured_output"), dict):
        raise RuntimeError(f"claude did not fill the form: {str(data.get('result'))[-300:]}")
    wanted = {email["id"] for email in emails}
    return [r for r in data["structured_output"].get("results", []) if isinstance(r, dict) and r.get("id") in wanted]


def call(url: str, token: str, body: dict | None = None) -> dict:
    request = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(),
                                     headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)


def run(base_url: str, token: str, work_dir: Path, read=read_batch, http=call) -> dict:
    queue = http(f"{base_url}/api/packages/queue?limit=40", token)
    emails = queue["emails"]
    totals = {"applied": 0, "failed": 0, "ignored": 0}
    if not emails:
        log.info("nothing waiting")
        return totals
    work_dir.mkdir(parents=True, exist_ok=True)
    claude = find_claude()
    for start in range(0, len(emails), BATCH):
        chunk = emails[start:start + BATCH]
        try:
            forms = read(chunk, queue["instructions"], queue["schema"], work_dir, claude)
        except Exception as err:
            # Nothing is sent back, so the emails wait for the next run without using a try.
            log.warning("could not read %d emails: %s", len(chunk), err)
            continue
        found = {form["id"]: form for form in forms}
        results = [{"id": e["id"], "update": {k: v for k, v in found[e["id"]].items() if k != "id"}}
                   if e["id"] in found else {"id": e["id"]} for e in chunk]
        outcome = http(f"{base_url}/api/packages/queue", token, {"results": results})
        for key in totals:
            totals[key] += outcome.get(key, 0)
    log.info("read %d emails: %s", len(emails), totals)
    return totals


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    # Required, never a default beside the script: the file holds the token and this repo is public.
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--log", type=Path, help="log file (default: package-reader.log beside the config)")
    args = parser.parse_args()
    env = load_env(args.config)
    log_path = args.log or args.config.with_suffix(".log")
    handler = RotatingFileHandler(log_path, maxBytes=200_000, backupCount=1, encoding="utf-8")
    logging.basicConfig(level=logging.INFO, handlers=[handler, logging.StreamHandler(sys.stdout)],
                        format="%(asctime)s %(levelname)s %(message)s")
    try:
        run(env["MIRROR_URL"].rstrip("/"), env["MIRROR_TOKEN"], args.config.parent / "work")
        return 0
    except Exception:
        log.exception("package reader failed")
        return 1


if __name__ == "__main__":
    sys.exit(main())
