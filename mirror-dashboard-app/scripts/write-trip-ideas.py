"""Writes the wall's trip ideas with Claude on the PC.

With TRAVEL_DEALS_WRITER=pc the Pi does not pay for Claude to write them. Windows
Task Scheduler runs this on Monday, Wednesday and Friday mornings: it fetches the
request from the Pi, has `claude -p` answer it on the family's Claude subscription,
and posts the ideas back. The Pi checks them and finds the photos. Later runs the
same day do nothing once a batch is in, so they only matter if the first one failed.

Uses the package reader's config file (see read-package-emails.py). Standard library only.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import logging
import subprocess
import sys
from logging.handlers import RotatingFileHandler
from pathlib import Path

spec = importlib.util.spec_from_file_location("package_reader", Path(__file__).with_name("read-package-emails.py"))
package_reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package_reader)

CLAUDE_TIMEOUT_S = 10 * 60
INSTRUCTIONS = "You plan family trips for a wall display. Fill in the form with the trip ideas asked for."

log = logging.getLogger("trip-ideas")


def ask_claude(prompt: str, schema: dict, work_dir: Path) -> list[dict]:
    # No tools, plugins, MCP servers or settings: Claude only answers the request.
    command = [package_reader.find_claude(), "-p", "--model", "sonnet", "--output-format", "json",
               "--no-session-persistence", "--tools", "", "--strict-mcp-config", "--setting-sources", "",
               "--system-prompt", INSTRUCTIONS, "--json-schema", json.dumps(schema)]
    proc = subprocess.run(command, input=prompt, cwd=str(work_dir), capture_output=True, text=True,
                          encoding="utf-8", errors="replace", timeout=CLAUDE_TIMEOUT_S,
                          creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    try:
        data = json.loads((proc.stdout or "").strip().splitlines()[-1])
    except (json.JSONDecodeError, IndexError):
        raise RuntimeError(f"claude exited {proc.returncode}: {(proc.stderr or proc.stdout)[-300:]}")
    if data.get("is_error") or not isinstance(data.get("structured_output"), dict):
        raise RuntimeError(f"claude did not fill the form: {str(data.get('result'))[-300:]}")
    return data["structured_output"].get("deals", [])


def run(base_url: str, token: str, work_dir: Path, force: bool = False, ask=ask_claude, http=package_reader.call) -> bool:
    """True when a new batch went to the wall."""
    request = http(f"{base_url}/api/travel/deals/request", token)
    if request["latest"] == request["forDate"] and not force:
        log.info("today's ideas are already on the wall")
        return False
    work_dir.mkdir(parents=True, exist_ok=True)
    deals = ask(request["prompt"], request["schema"], work_dir)
    saved = http(f"{base_url}/api/travel/deals", token, {"deals": deals})
    log.info("sent %d ideas: %s", len(saved["deals"]), "; ".join(d["destination"] for d in saved["deals"]))
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    # Required, never a default beside the script: the file holds the token and this repo is public.
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--force", action="store_true", help="replace today's ideas if there already are some")
    args = parser.parse_args()
    env = package_reader.load_env(args.config)
    handler = RotatingFileHandler(args.config.with_name("trip-ideas.log"), maxBytes=200_000, backupCount=1, encoding="utf-8")
    logging.basicConfig(level=logging.INFO, handlers=[handler, logging.StreamHandler(sys.stdout)],
                        format="%(asctime)s %(levelname)s %(message)s")
    try:
        run(env["MIRROR_URL"].rstrip("/"), env["MIRROR_TOKEN"], args.config.parent / "work", args.force)
        return 0
    except Exception:
        log.exception("trip ideas failed")
        return 1


if __name__ == "__main__":
    sys.exit(main())
