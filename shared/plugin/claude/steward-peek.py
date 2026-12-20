#!/usr/bin/env python3
# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: agent-tower shared/plugin/claude/steward-peek.py; sync-shared.js copies it, so edit it there.

"""Print one conversation's state, open plan rows and latest reply text, for a steward.

    python3 steward-peek.py <session id> [<plugin data directory>]
    python3 steward-peek.py --said <session id> [<plugin data directory>]

Prints the conversation's title and who set it, from the title record beside its plan (plan_common.read_title), its
state from Claude Code's session records, its plan's open rows with the questions it has for the user, and the text it
wrote after the user's last message, without tool calls, tool output or thinking.

--said prints the user's latest messages in that conversation instead, oldest first, each with its time: what was
typed into it, also while a turn ran, and not messages from other sessions or notices, nor a message another
conversation sent through Agent Tower, whose first line says so (messaging.is_message). A message a steward sent there
is marked with the steward's name: one sent for the user, and a lead's hand-over note or a new lead's first message,
whose first line Agent Tower writes (peeking.LEAD_LINE). A steward checks a handoff against them. Read-only.

The conversation asking is the one whose session id its agent names in plan_agent.SELF_ENV, whichever agent's plugin
carries this script. A plugin data directory given is taken for the folder of Claude Code's plans only when a Claude
Code conversation asks.

For another agent's conversation, whose key is "<source id>:<session id>" (steward_table.py), the state comes from
Agent Tower's attention files (agent_states.py) and the plan from the path the Supervisor panel recorded in stewards.json.
The latest reply and --said come from <session id>.reply.json, which its agent writes beside that plan at the end of
each turn: { format, at, lastUserAt, said: [{ text, at }], reply }. A conversation of another agent asking about itself,
which no supervisor manages and so has no recorded plan, is read from its plan in its agent's plans folder (own_dir()).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import plan_agent as A  # noqa: E402
from peeking import peek  # noqa: E402
import steward_table  # noqa: E402
from plan_common import utf8_output  # noqa: E402

USAGE = "usage: steward-peek.py <session id> [<plugin data directory>] | --said <session id> [<plugin data directory>]\n"


def caller():
    """The key of the conversation running this, from the session id its agent names in plan_agent.SELF_ENV: as given
    for a Claude Code one, "<plan_agent.SOURCE_ID>:<session id>" for another agent's; "" when it names none."""
    sid = os.environ.get(A.SELF_ENV, "") if A.SELF_ENV else ""
    if A.SOURCE_ID == steward_table.CLAUDE or not sid:
        return sid
    return steward_table.managed_id("%s:%s" % (A.SOURCE_ID, sid))


def data_of(given):
    """The plugin data directory named on the command line, for peek(): the folder of Claude Code's plans only when a
    Claude Code conversation runs this, so None for another agent's."""
    return given if A.SOURCE_ID == steward_table.CLAUDE else None


def own_dir():
    """The folder of this agent's plans, for peek() to read the conversation asking about itself: None for a Claude
    Code conversation, whose messages come from its transcript; else the folder its environment names
    (plan_agent.DATA_ENV), else plan_agent.FALLBACK."""
    if A.SOURCE_ID == steward_table.CLAUDE:
        return None
    for name in A.DATA_ENV:
        value = os.environ.get(name, "")
        if value and "$" not in value and os.path.isabs(value):
            return value
    return A.FALLBACK


def main(argv):
    utf8_output()
    me = caller()
    if len(argv) in (3, 4) and argv[1] == "--said" and steward_table.managed_id(argv[2]):
        print(peek(me, argv[2], said=True, data=data_of(argv[3] if len(argv) > 3 else None), own=own_dir()))
        return 0
    if len(argv) < 2 or not steward_table.managed_id(argv[1]):
        sys.stderr.write(USAGE)
        return 2
    print(peek(me, argv[1], data=data_of(argv[2] if len(argv) > 2 else None), own=own_dir()))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
