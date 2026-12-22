# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.

"""The entry script of test/py-js/cases/hook_runner-*.json, as an extension's entry script: runs hook_runner.main() with
the table, host, budget and folder its environment gives. HR_TABLE is the table with each script named without its
extension, which is this side's (.py)."""
import json
import os
import sys

HOOKS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "..", "chat", "claude-plugin",
                     "agent-work-plan", "hooks")
sys.path.insert(0, HOOKS)
sys.path.insert(0, os.environ["HR_FOLDER"])

import hook_runner  # noqa: E402


def main():
    table = {event: [(name + ".py", seconds) for name, seconds in scripts]
             for event, scripts in json.loads(os.environ["HR_TABLE"]).items()}
    return hook_runner.main(table, os.environ["HR_HOST"], budget=json.loads(os.environ.get("HR_BUDGET") or "null"),
                            folder=os.environ["HR_FOLDER"])


if __name__ == "__main__":
    sys.exit(main())
