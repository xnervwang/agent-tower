# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: vscode-agent-tower shared/plugin/hooks/claude_data.py; sync-shared.js copies it, so edit it there.

"""Where the work plan plugin keeps Claude Code's plans, and where the supervisors' table is.

Claude Code names a plugin's data folder <plugin>-<marketplace> in <config>/plugins/data (<config> being
CLAUDE_CONFIG_DIR, else ~/.claude); for Agent Tower's work plan plugin that is NAME. A hook is handed that folder by
Claude Code and uses it as it is given.

The supervisors' table, the relay folder and their window entries are in the folder SUPERVISORS of Agent Tower's shared
folder (supervisors()).

Only os is imported, so that a hook can ask this before it decides whether it has anything to do.
"""
import os

# The data folder of the plugin as Agent Tower registers it.
NAME = "agent-work-plan-agent-tower"
# For tests only: names the folder of the supervisors' table outright. A long-running process keeps the environment it
# was started with, so no running process takes the folder from it.
SUPERVISORS_ENV = "AGENT_TOWER_SUPERVISORS"
# The folder Agent Tower keeps the supervisors' table in, under its shared folder.
SUPERVISORS = "supervisors"


def folder_in(parent):
    """The plugin's data folder in `parent`, a <config>/plugins/data folder."""
    return os.path.join(parent, NAME)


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


def kept_by_agent_tower(env=None):
    """The folder of the supervisors' table: SUPERVISORS in Agent Tower's shared folder. SUPERVISORS_ENV, set in a test,
    names it outright."""
    env = os.environ if env is None else env
    given = env.get(SUPERVISORS_ENV, "")
    if given and os.path.isabs(given):
        return given
    return os.path.join(shared_home(env), SUPERVISORS)


def supervisors(data=None, env=None):
    """The folder of the supervisors' table, the relay folder and the window entries that go with them
    (kept_by_agent_tower()). `data`, the plugin data folder of the conversation asking, does not change it."""
    return kept_by_agent_tower(env)


def claude_plans(data=None, env=None):
    """The folder of Claude Code's plans: `data` when given, the plugin data folder of the Claude Code conversation
    asking; else folder(env)."""
    return data if data else folder(env)
