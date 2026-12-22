# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.

"""The entry script of test/py-js/cases/run-event-table-*.json: loads Claude Code's run-event.py as a module and prints
what its table() gives, with this script's own command line standing for run-event's (the data directory is its first
argument), and whether that is TABLE itself. RE_ARGV, when set, is JSON for the argv handed to table()."""
import importlib.util
import json
import os
import sys

HOOKS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "..", "chat", "claude-plugin",
                     "agent-work-plan", "hooks")


def main():
    spec = importlib.util.spec_from_file_location("run_event", os.path.join(HOOKS, "run-event.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    given = os.environ.get("RE_ARGV")
    got = module.table(json.loads(given)) if given else module.table()
    print(json.dumps({"table": got, "whole": got is module.TABLE}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
