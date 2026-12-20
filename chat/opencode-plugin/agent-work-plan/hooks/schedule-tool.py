#!/usr/bin/env python3
# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.

"""Runs one of the scheduled-task tools for the Agent Tower plugin: schedule_create, schedule_list, schedule_update and
schedule_delete.

    schedule-tool.py <plans folder> < {"op": "create" | "list" | "update" | "delete", "session": "<session id>",
                                       "call": <the tool's parameters>}

The plugin knows which session runs the tool and passes it in; the caller's key is "opencode:<session id>"
(scheduling.caller_key()). The parameters are passed on as the model gave them, so that the request matches the call
Agent Tower's conversation host finds in this conversation's events. It prints scheduling.describe() of the answer.
The tools refuse while config.json in the plans folder does not switch them on. This file is the plugin's own, not one
of the scripts copied from Agent Tower.
"""
import importlib.util
import json
import os
import sys

# Set before the imports below: see inject-work-plan.py.
sys.dont_write_bytecode = True
# The script's folder on the import path: see inject-work-plan.py.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import plan_agent  # noqa: E402
from plan_common import settings  # noqa: E402
import scheduling  # noqa: E402

UNREAD = "Not done: the tool could not read its request."


def reader_zone(directory):
    """The reader's zone the extension wrote for tell-time-zone.py, or ""."""
    try:
        spec = importlib.util.spec_from_file_location("tell_time_zone", os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                                                                    "tell-time-zone.py"))
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module.reported_zone(directory)
    except Exception:
        return ""


def main():
    # Python on Windows writes a pipe in the console's code page and ends lines with CRLF; the plugin reads UTF-8 lines.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    try:
        asked = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        print(UNREAD)
        return 2
    if not isinstance(asked, dict) or asked.get("op") not in scheduling.OPS or not isinstance(asked.get("session"), str) \
            or not isinstance(asked.get("call"), dict):
        print(UNREAD)
        return 2
    plans = sys.argv[1] if len(sys.argv) > 1 and os.path.isabs(sys.argv[1]) else ""
    if not plans or not scheduling.on(settings(plans)):
        print(scheduling.OFF)
        return 1
    op = asked["op"]
    caller = scheduling.caller_key(plan_agent.SOURCE_ID, asked["session"])
    got = scheduling.request(op, caller, asked["call"], via="tool", zone=reader_zone(plans) if op == "create" else "")
    print(scheduling.describe(got, op))
    return 0 if scheduling.succeeded(got) else 1


if __name__ == "__main__":
    sys.exit(main())
