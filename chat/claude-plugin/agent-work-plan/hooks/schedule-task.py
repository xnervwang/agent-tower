#!/usr/bin/env python3
# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: agent-tower shared/plugin/claude/schedule-task.py; sync-shared.js copies it, so edit it there.

"""Agent Tower's scheduled tasks for this conversation: a prompt Agent Tower sends to it at the times the task names.

    python3 schedule-task.py create [<plugin data directory>] <<'EOF'
    {"name": "...", "prompt": "...", "every_minutes": 30}
    EOF
    python3 schedule-task.py list [<plugin data directory>]
    python3 schedule-task.py update [<plugin data directory>] <<'EOF'
    {"id": "<task id>", "prompt": "..."}
    EOF
    python3 schedule-task.py delete [<plugin data directory>] <<'EOF'
    {"id": "<task id>"}
    EOF

The parameters are one JSON object on standard input, the same as the schedule_* tools of the other agents take:
create takes name, prompt, one of every_minutes, cron (five fields) and at (YYYY-MM-DDTHH:MM), and may take tz (an IANA
zone; the user's when left out), catch_up, expires_in_days (seven when left out, at most 30) and max_run_minutes;
update takes id, may take revision, and changes the ones it gives; delete takes id. Give them in a here-document on the
script's own line, as above: Agent Tower's background host reads the command back from this conversation to confirm
that it made the request, and does nothing for one it cannot find there.

Run from a Claude Code conversation: its session id comes from the variable plan_agent.SELF_ENV names. The plugin data
directory, when given, is where the script reads the extension's settings (config.json); the tools are off while it
says scheduleTools is not true. Prints scheduling.describe() of the answer, and exits 0 when it was done, 1 when it was
not, 2 when the command was wrongly used.
"""
import json
import os
import sys

sys.dont_write_bytecode = not getattr(sys, "pycache_prefix", None)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import importlib.util  # noqa: E402
import plan_agent as A  # noqa: E402
from plan_common import data_dir, settings, utf8_output  # noqa: E402
import scheduling  # noqa: E402

USAGE = __doc__.split("\n\n")[1]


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


def main(argv):
    utf8_output()
    args = argv[1:]
    if not args or args[0] not in scheduling.OPS or len(args) > 2 or (len(args) == 2 and not os.path.isabs(args[1])):
        print(USAGE)
        return 2
    op = args[0]
    directory = args[1] if len(args) == 2 else data_dir()
    if not scheduling.on(settings(directory)):
        print(scheduling.OFF)
        return 1
    text = "" if sys.stdin is None or sys.stdin.isatty() else sys.stdin.read()
    try:
        call = json.loads(text) if text.strip() else {}
    except ValueError:
        print("Not done: the parameters are not JSON. Give them as one JSON object in a here-document.")
        return 2
    if not isinstance(call, dict) or (op != "list" and not call):
        print("Not done: give the parameters as one JSON object in a here-document.")
        return 2
    caller = scheduling.caller_key(A.SOURCE_ID, os.environ.get(A.SELF_ENV, ""))
    if not caller:
        print("Not done: %s is not set, so this was not run from a %s conversation." % (A.SELF_ENV, A.AGENT))
        return 1
    got = scheduling.request(op, caller, call, via="command", zone=reader_zone(directory) if op == "create" else "")
    print(scheduling.describe(got, op))
    return 0 if scheduling.succeeded(got) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
