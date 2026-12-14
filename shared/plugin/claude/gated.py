#!/usr/bin/env python3
# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: vscode-agent-tower shared/plugin/claude/gated.py; sync-shared.js copies it, so edit it there.

"""Runs one of the plugin's hooks, in this process, only while the machine's switch record (switch_record.py) gives
Agent Tower the claude part. Agent Tower's copy of the plugin names every hook through this script:

    python3 gated.py "<hook script beside this one>" "<plugin data directory>" < hook input

While the part is legacy or migrating, Claude Code Plus's plugin keeps the plans, and this one does nothing at all: it
reads no input, writes nothing and exits 0, so that a conversation that loaded both plugins hears from one only. A
script that is not in this folder is not run.
"""
import os
import runpy
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import switch_record  # noqa: E402


def main():
    if len(sys.argv) < 2 or switch_record.read("claude") != "agent-tower":
        return 0
    script = os.path.abspath(sys.argv[1])
    if os.path.dirname(script) != HERE or not os.path.isfile(script):
        return 0
    sys.argv = [script] + sys.argv[2:]
    runpy.run_path(script, run_name="__main__")
    return 0


if __name__ == "__main__":
    sys.exit(main())
