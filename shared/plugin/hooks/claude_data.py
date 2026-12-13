# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: vscode-agent-plus shared/plugin/hooks/claude_data.py; sync-shared.js copies it, so edit it there.

"""Which folder is Claude Code Plus's plugin data folder, the one that holds Claude Code's plans, the supervisors' table
and the relay folder.

Claude Code names a plugin's data folder <plugin>-<marketplace> in <config>/plugins/data (<config> being
CLAUDE_CONFIG_DIR, else ~/.claude). The plugin's marketplace was renamed, so the folder has a second name, and Claude
Code Plus moves the folder to the new name when it starts. It leaves a link of the earlier name to the moved folder (a
junction on Windows), so that what still uses the earlier name reaches the same files: a conversation that loaded the
plugin under the marketplace's earlier name, and an earlier release of an extension that reads the folder. Claude Code
Plus removes the link only when nothing can still be using the earlier name.

Readers use the path named NAME only if that folder holds the file MARK. Otherwise they use the path named EARLIER_NAME,
regardless of which folders exist.

If no folder named NAME holds files yet, Claude Code Plus writes MARK into the folder named EARLIER_NAME and then
renames that folder to NAME. If a conversation runs under the new marketplace name before the move, Claude Code creates
the folder named NAME and hooks write to it. Claude Code Plus copies the files from EARLIER_NAME into NAME if NAME
already holds files or if the rename fails. It copies any intervening writes to EARLIER_NAME into NAME before replacing
EARLIER_NAME with the link. With either method, MARK appears in NAME only after the files are there, so no reader
selects NAME while it is empty.

Before moving anything, Claude Code Plus checks whether it can create a link named EARLIER_NAME in
<config>/plugins/data. If it cannot, nothing moves and the plugin stays registered under the earlier marketplace name.

Once the machine's switch record (~/.agent-plus/switch.json, read by switch_record.py) says Agent Plus keeps the
supervisors, the supervisors'
table, the relay folder and their window entries are in the folder SUPERVISORS of Agent Plus's shared folder
(supervisors()), and Agent Plus's own Claude Code plugin keeps Claude Code's plans in its data folder AGENT_PLUS_NAME
(claude_plans()). Claude Code deletes a plugin's data folder when the plugin is uninstalled, so Agent Plus moves the
table out of Claude Code Plus's folder when it takes the supervisors over.

Which folder is in use is worked out again on every call: the move can happen while a script runs, and some scripts run
as long as a conversation. Only os is imported, so that a hook can ask this before it decides whether it has anything to
do; switch_record.py is imported only when a function needs the switch record.
"""
import os

NAME = "agent-work-plan-claude-code-plus"
# The folder's name before the move, still recognised for a machine where the move has not happened yet and for what
# still uses the link of this name.
EARLIER_NAME = "agent-work-plan-claude-code-extras"
NAMES = (NAME, EARLIER_NAME)
MARK = "data-folder.json"
# Agent Plus's own Claude Code plugin keeps its data folder under this name, used while Agent Plus keeps the supervisors.
AGENT_PLUS_NAME = "agent-work-plan-agent-plus"
# For tests only: names the folder of the supervisors' table outright. A long-running process keeps the environment it
# was started with, so no running process takes the folder from it.
SUPERVISORS_ENV = "AGENT_PLUS_SUPERVISORS"
# The folder Agent Plus keeps the supervisors' table in, under its shared folder.
SUPERVISORS = "supervisors"
# The machine's switch record (switch_record.py): which extension keeps each part of what Agent Plus takes over from the
# Plus extensions. A part is "legacy" (the Plus extension keeps it), "migrating" or "agent-plus", and moves only forward;
# a state this script does not know comes from a later Agent Plus and counts as past "agent-plus". The supervisors'
# table is the part SUPERVISORS_PART, and it is in Agent Plus's folder once the part is past "migrating".
SUPERVISORS_PART = "supervisors"
NOT_YET = ("legacy", "migrating")


def folder_in(parent):
    """The folder in use in `parent`, a <config>/plugins/data folder."""
    new = os.path.join(parent, NAME)
    return new if os.path.isfile(os.path.join(new, MARK)) else os.path.join(parent, EARLIER_NAME)


def config_dir(env=None):
    """Claude Code's configuration folder: CLAUDE_CONFIG_DIR, else ~/.claude."""
    env = os.environ if env is None else env
    return env.get("CLAUDE_CONFIG_DIR") or os.path.join(os.path.expanduser("~"), ".claude")


def folder(env=None):
    """folder_in() for <config>/plugins/data, <config> being config_dir(env)."""
    return folder_in(os.path.join(config_dir(env), "plugins", "data"))


def shared_home(env=None):
    """Agent Plus's shared folder: AGENT_WORK_PLAN_HOME, else ~/.agent-work-plan (its src/files.js sharedHome)."""
    env = os.environ if env is None else env
    return env.get("AGENT_WORK_PLAN_HOME") or os.path.join(os.path.expanduser("~"), ".agent-work-plan")


def part_state(part):
    """The state of `part` in the machine's switch record, read by switch_record.py; "legacy" when that module is not
    beside this one or gives no state."""
    try:
        import switch_record
        state = switch_record.read(part)
    except Exception:
        return "legacy"
    if isinstance(state, dict):
        state = state.get("state")
    return state if isinstance(state, str) and state else "legacy"


def kept_by_agent_plus(env=None):
    """The folder of the supervisors' table when Agent Plus keeps the table, else "": once the switch record has
    SUPERVISORS_PART past "migrating". SUPERVISORS_ENV, set in a test, names it outright."""
    env = os.environ if env is None else env
    given = env.get(SUPERVISORS_ENV, "")
    if given and os.path.isabs(given):
        return given
    return "" if part_state(SUPERVISORS_PART) in NOT_YET else os.path.join(shared_home(env), SUPERVISORS)


def supervisors(data=None, env=None):
    """The folder of the supervisors' table, the relay folder and the window entries that go with them: Agent Plus's
    while it keeps them (kept_by_agent_plus), else Claude Code Plus's plugin data folder, `data` when given."""
    return kept_by_agent_plus(env) or (followed(data) if data else folder(env))


def claude_plans(data=None, env=None):
    """The folder of Claude Code's plans: `data` when given, the plugin data folder of the Claude Code conversation
    asking; else Agent Plus's Claude Code plugin's while Agent Plus keeps the supervisors, else Claude Code Plus's."""
    if data:
        return followed(data)
    if kept_by_agent_plus(env):
        return os.path.join(config_dir(env), "plugins", "data", AGENT_PLUS_NAME)
    return folder(env)


def followed(path):
    """`path` with a folder of either name in it replaced by the folder in use in the same parent folder; any other path
    as it is.
    """
    if not isinstance(path, str) or not path:
        return path
    head, rest = os.path.normpath(path), []
    while True:
        name = os.path.basename(head)
        parent = os.path.dirname(head)
        if name in NAMES:
            return os.path.join(folder_in(parent), *reversed(rest))
        if not name or parent == head:
            return path
        rest.append(name)
        head = parent
