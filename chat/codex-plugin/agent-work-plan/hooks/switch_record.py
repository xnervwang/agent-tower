# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: vscode-agent-tower shared/plugin/hooks/switch_record.py; sync-shared.js copies it, so edit it there.

"""Reads the machine's switch record, <home>/.agent-tower/switch.json: for each part of what the Plus extensions kept on
this machine, who keeps it now. Agent Tower writes it (src/switch-record.js, which says what the parts and states are);
this module only reads it, the same way.

A part is "legacy" when the file is missing, cannot be read, is not JSON, does not name the part, or gives the part the
state "legacy". Anything else means the Plus extension no longer keeps it, a state this module does not know included.
Only os and json are imported, so that a hook can ask this before it decides whether it has anything to do.
"""
import json
import os

PARTS = ("claude", "codex", "opencode", "supervisors")
STATES = ("legacy", "migrating", "agent-tower")


def home_dir(home=None):
    """<home>/.agent-tower, or `home` when given."""
    return home or os.path.join(os.path.expanduser("~"), ".agent-tower")


def read(part, home=None):
    """"legacy" when the record does not take `part` from the Plus extension; otherwise its state, which can be one this
    module does not know ("unknown" when it is not a string at all)."""
    try:
        with open(os.path.join(home_dir(home), "switch.json"), encoding="utf-8") as fh:
            record = json.load(fh)
    except Exception:
        return "legacy"
    parts = record.get("parts") if isinstance(record, dict) else None
    if not isinstance(parts, dict) or parts.get(part) is None:
        return "legacy"
    entry = parts[part]
    state = entry.get("state") if isinstance(entry, dict) else None
    if state == "legacy":
        return "legacy"
    return state if isinstance(state, str) and state else "unknown"


def is_legacy(part, home=None):
    """Whether the Plus extension still keeps `part`."""
    return read(part, home) == "legacy"
