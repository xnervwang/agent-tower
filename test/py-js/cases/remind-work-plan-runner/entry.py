# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.

"""The entry script of test/py-js/cases/remind-work-plan-runner-*.json: runs hook_runner.main() over Claude Code's
hooks folder with the table and host its environment gives, so that remind-work-plan runs inside the runner's process
as an extension's entry script runs it. HR_TABLE is the table with each script named without its extension, which is
this side's (.py)."""
import json
import os
import sys

HOOKS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "..", "chat", "claude-plugin",
                     "agent-work-plan", "hooks")
sys.path.insert(0, HOOKS)

import hook_runner  # noqa: E402


def main():
    table = {event: [(name + ".py", seconds) for name, seconds in scripts]
             for event, scripts in json.loads(os.environ["HR_TABLE"]).items()}
    return hook_runner.main(table, os.environ["HR_HOST"], folder=HOOKS)


if __name__ == "__main__":
    sys.exit(main())
