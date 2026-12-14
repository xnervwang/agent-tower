# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: vscode-agent-tower shared/plugin/hooks/claude_data.py; sync-shared.js copies it, so edit it there.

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

Agent Tower registers the same plugin under a marketplace of its own once it takes the plans over, and Claude Code names
that plugin's data folder AGENT_TOWER_NAME. Once the machine's switch record (switch_record.py) gives Agent Tower the
claude part and that folder is there, it is the folder in use, ahead of both names above. A path into a folder of
either of Claude Code Plus's names is still followed between those two only: the hooks of Claude Code Plus's plugin are
handed their own folder, and the hooks of Agent Tower's plugin are handed AGENT_TOWER_NAME.

Once the switch record says Agent Tower keeps the supervisors, their table, the relay folder and their window entries
are in the folder SUPERVISORS of Agent Tower's shared folder (supervisors()); until then they stay in the folder of
Claude Code Plus's two names in use. Claude Code deletes a plugin's data folder when the plugin is uninstalled, so Agent
Tower moves the table out of Claude Code Plus's folder when it takes the supervisors over.

Which folder is in use is worked out again on every call: the move can happen while a script runs, and some scripts run
as long as a conversation. Only os and switch_record (which needs json alone) are imported, so that a hook can ask this
before it decides whether it has anything to do.
"""
import os

import switch_record

NAME = "agent-work-plan-claude-code-plus"
# The folder's name before the move, still recognised for a machine where the move has not happened yet and for what
# still uses the link of this name.
EARLIER_NAME = "agent-work-plan-claude-code-extras"
NAMES = (NAME, EARLIER_NAME)
MARK = "data-folder.json"
# The data folder of the plugin as Agent Tower registers it.
AGENT_TOWER_NAME = "agent-work-plan-agent-tower"
# For tests only: names the folder of the supervisors' table outright. A long-running process keeps the environment it
# was started with, so no running process takes the folder from it.
SUPERVISORS_ENV = "AGENT_TOWER_SUPERVISORS"
# The folder Agent Tower keeps the supervisors' table in, under its shared folder.
SUPERVISORS = "supervisors"
# The part of the switch record that says who keeps the supervisors' table; Agent Tower keeps it once the part is no
# longer "legacy".
SUPERVISORS_PART = "supervisors"


def cc_plus_folder_in(parent):
    """The folder of Claude Code Plus's two names in use in `parent`, a <config>/plugins/data folder."""
    new = os.path.join(parent, NAME)
    return new if os.path.isfile(os.path.join(new, MARK)) else os.path.join(parent, EARLIER_NAME)


def folder_in(parent):
    """The folder in use in `parent`, a <config>/plugins/data folder."""
    agent_tower = os.path.join(parent, AGENT_TOWER_NAME)
    if switch_record.read("claude") == "agent-tower" and os.path.isdir(agent_tower):
        return agent_tower
    return cc_plus_folder_in(parent)


def config_dir(env=None):
    """Claude Code's configuration folder: CLAUDE_CONFIG_DIR, else ~/.claude."""
    env = os.environ if env is None else env
    return env.get("CLAUDE_CONFIG_DIR") or os.path.join(os.path.expanduser("~"), ".claude")


def folder(env=None):
    """folder_in() for <config>/plugins/data, <config> being config_dir(env)."""
    return folder_in(os.path.join(config_dir(env), "plugins", "data"))


def shared_home(env=None):
    """Agent Tower's shared folder: AGENT_WORK_PLAN_HOME, else ~/.agent-work-plan (its src/files.js sharedHome)."""
    env = os.environ if env is None else env
    return env.get("AGENT_WORK_PLAN_HOME") or os.path.join(os.path.expanduser("~"), ".agent-work-plan")


def legacy(part):
    """Whether the Plus extension still keeps `part`, by the switch record."""
    try:
        return switch_record.is_legacy(part)
    except Exception:
        return True


def kept_by_agent_tower(env=None):
    """The folder of the supervisors' table when Agent Tower keeps the table, else "": once the switch record no longer
    has SUPERVISORS_PART "legacy". SUPERVISORS_ENV, set in a test, names it outright."""
    env = os.environ if env is None else env
    given = env.get(SUPERVISORS_ENV, "")
    if given and os.path.isabs(given):
        return given
    return "" if legacy(SUPERVISORS_PART) else os.path.join(shared_home(env), SUPERVISORS)


def supervisors(data=None, env=None):
    """The folder of the supervisors' table, the relay folder and the window entries that go with them: Agent Tower's
    while it keeps them (kept_by_agent_tower); else `data` when given, the plugin data folder of the Claude Code
    conversation asking, followed between Claude Code Plus's two names; else the one of those two in use. Given Agent
    Tower's own plugin folder before Agent Tower keeps the table, the table is still in Claude Code Plus's folder beside it."""
    kept = kept_by_agent_tower(env)
    if kept:
        return kept
    if not data:
        return cc_plus_folder_in(os.path.join(config_dir(env), "plugins", "data"))
    data = os.path.normpath(data)
    if os.path.basename(data) == AGENT_TOWER_NAME:
        return cc_plus_folder_in(os.path.dirname(data))
    return followed(data)


def claude_plans(data=None, env=None):
    """The folder of Claude Code's plans: `data` when given, the plugin data folder of the Claude Code conversation
    asking, followed between Claude Code Plus's two names; else folder(env)."""
    return followed(data) if data else folder(env)

def followed(path):
    """`path` with a folder of either of Claude Code Plus's names in it replaced by the one of those two in use in the
    same parent folder; any other path as it is.
    """
    if not isinstance(path, str) or not path:
        return path
    head, rest = os.path.normpath(path), []
    while True:
        name = os.path.basename(head)
        parent = os.path.dirname(head)
        if name in NAMES:
            return os.path.join(cc_plus_folder_in(parent), *reversed(rest))
        if not name or parent == head:
            return path
        rest.append(name)
        head = parent
