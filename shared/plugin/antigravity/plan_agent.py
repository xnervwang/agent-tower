# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: agent-tower shared/plugin/antigravity/plan_agent.py; sync-shared.js copies it, so edit it there.

"""Antigravity's side of the work plan hooks in the plugin Agent Tower puts in ~/.gemini/config/plugins/: where the
plans are, how the plugin's turn record is read, its MCP server, and what it calls things. plan_common.py imports this
module, which imports nothing from the plugin.

Antigravity runs a plugin's hooks.json commands with the plugin's folder as the working directory and the event, in
its own camelCase fields, on standard input. The plugin's hooks/run-event.py turns that event into the fields the
shared scripts read (session_id, prompt, tool_name, tool_input, turn_id) and runs them. Antigravity's transcript.jsonl
has no documented format, so run-event.py keeps a short turn record of its own for each conversation and passes it as
transcript_path, one JSON object per line, in the shape fixture_* below write:

  {"type": "user_message", "timestamp": TIME, "text": TEXT}
  {"type": "tool_call", "timestamp": TIME, "name": TOOL, "input": {...}}

The model changes rows through the plugin's MCP server, whose tools take the plan file's path, and with the row command
from a shell where the server is not there.
"""
import json
import os
import re

AGENT = "Antigravity"
SETTING_PREFIX = "agentTower.chat"
# The id its conversations are registered under in Agent Tower (messaging.py names the sender with it).
SOURCE_ID = "antigravity"

# The plans folder is named as Claude Code's and Codex's are, in Antigravity's folder. Antigravity also gives a plugin
# a data folder of its own (PLUGIN_DATA), but that is not where the plans go: its place is not documented, and
# Antigravity clears plugin data it no longer recognizes.
PLUGIN_DIR_NAME = "agent-work-plan-agent-tower"
DATA_ENV = ()

# Said after a write a command of the model's was refused (plan_common.refused_write): agy's terminal sandbox lets a
# command write only in the workspace, temporary folders and the folders its permissions allow, and the plans and
# Agent Tower's requests are in none of them (https://antigravity.google/docs/sandbox). The other agents' plan_agent.py
# do not set it.
WRITE_REFUSED = ("agy runs commands in its terminal sandbox (with --sandbox in the channel's args in "
                 "agentTower.chat.antigravity.channels, or in Auto mode), which does not let them write here: run this "
                 "command again outside the sandbox, or take --sandbox out of the channel's args and try again.")


def gemini_home():
    """Antigravity's folder: the one this copy of the plugin is installed in (<folder>/config/plugins/<plugin>/hooks/),
    else ~/.gemini."""
    here = os.path.dirname(os.path.realpath(os.path.abspath(__file__)))
    plugin = os.path.dirname(here)
    plugins = os.path.dirname(plugin)
    config = os.path.dirname(plugins)
    if os.path.basename(here) == "hooks" and os.path.basename(plugins) == "plugins" and os.path.basename(config) == "config":
        return os.path.dirname(config)
    return os.path.join(os.path.expanduser("~"), ".gemini")


FALLBACK = os.path.join(gemini_home(), "plugins", "data", PLUGIN_DIR_NAME)


def chat_home():
    """The folder of Agent Tower's chat pages: AGENT_TOWER_CHAT_HOME, else ~/.agent-tower-chat."""
    return os.environ.get("AGENT_TOWER_CHAT_HOME") or os.path.join(os.path.expanduser("~"), ".agent-tower-chat")


EXTRA_DEFAULTS = {
    # True while Agent Tower's token mode is Interface features, which turns the plugin off. A conversation that
    # started before goes on running the hooks it loaded, so the notes with no setting of their own read this to add
    # nothing (run-event.py), as the other hooks do through the settings the mode turns off.
    "unloaded": False,
}

# A conversation id is a UUID, in hex with hyphens. plan_common.py reads plans by this pattern, so it must not match any
# other file in the data directory.
SESSION_ID = r"[0-9A-Fa-f][0-9A-Fa-f-]{7,}"
# The hooks' self-tests name their conversations with ids made from this one.
EXAMPLE_SESSION_ID = "a9000000-0000-4000-8000-000000000000"

# The field of a hook's input that names the turn: run-event.py gives each turn an id from its first model call until
# the loop stops.
TURN_FIELD = "turn_id"

# Antigravity names the conversation running a shell command in this variable of the command's environment, which
# message.py and the supervisor's scripts read.
SELF_ENV = "ANTIGRAVITY_CONVERSATION_ID"
# Antigravity offers no way to rename a conversation over ACP, so the plugin has neither the retitle skill nor retitle.py
# (shared/copies.json), and the injection does not remind the conversation of its title (inject-work-plan.py
# title_due). The other agents' plan_agent.py do not set it.
RENAMES = False
# agy cannot delete a conversation (src/engines/registry.js deletes), so none can be temporary: steward-relay.py refuses
# --open --temp, since a supervisor opens a conversation of its own agent. The other agents' plan_agent.py do not set it.
TEMPORARY = False
NO_GROUPING = "its conversations are kept by id, not by project"

# The MCP server in the plugin's mcp_config.json, and its name to the model: Antigravity puts the plugin's name in
# front of a plugin's server.
MCP_SERVER = "work_plan"
MCP_NAME = "agent-work-plan_" + MCP_SERVER
MCP_TOOLS = "the `set_row` and `add_row` tools of the `%s` MCP server" % MCP_NAME
PLAN_TOOLS = ("set_row", "add_row", "set_summary", "set_status")


def _row(line, kind):
    if '"%s"' % kind not in line:
        return None
    try:
        row = json.loads(line)
    except ValueError:
        return None
    return row if isinstance(row, dict) and row.get("type") == kind else None


def reply_text(line):
    """The text of an assistant reply on a turn record line, or None. The record keeps none: no event gives the reply."""
    row = _row(line, "assistant_text")
    return str(row.get("text") or "") if row else None


def usage_of(line):
    row = _row(line, "usage")
    value = row.get("tokens") if row else None
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def window_of(line):
    row = _row(line, "usage")
    value = row.get("window") if row else None
    return value if isinstance(value, int) and not isinstance(value, bool) and value > 0 else None


"""The injected block and the reminders tell the model to change rows through the MCP server's tools, whose arguments
are named this way; the row command is the fallback from a shell."""
WAITING_ON_WORD = "waiting_on"
QUESTION_WORD = "question"
AWAITS_WORD = "awaits"
AWAITS_TITLE_WORD = "awaits_title"
NOTE_WORD = "note"
# The waiting_on value that takes who a row waits on off it. Gemini refuses a function declaration whose enum has an
# empty value, which is how the other agents say it, so the row tools and the row command take this word instead.
WAITING_ON_NONE = "none"
SESSION_HINT = "If a subagent you started is working on it, set the row to doing."
READ_HINT = "Read it with a tool (read_file is enough)"


# A word that Windows PowerShell, PowerShell 7 and cmd.exe all pass on to the program as it is, unquoted.
WINDOWS_BARE = re.compile(r"[A-Za-z0-9_.:\\/+-]+\Z", re.ASCII)
# What PowerShell reads inside double quotes: a variable or subexpression after $, an escape after a backquote, and the
# end of the string at a double quote, which it also reads in the typographic ones (no Windows path holds the plain one).
POWERSHELL_ONLY = re.compile('[$`"\u201c\u201d\u201e]')
# The characters PowerShell takes as a single quote; inside single quotes each is written twice.
POWERSHELL_SINGLE = re.compile("(['\u2018\u2019\u201a\u201b])")


def windows_line(words):
    """`words`, the program and its arguments, as one command line for run_command on Windows, whose shell this
    plugin does not know: Windows PowerShell, PowerShell 7 and cmd.exe each read it as these words.

    A word of WINDOWS_BARE characters is left bare, and any other is put in double quotes, which all three read alike.
    The program's word is quoted from its second character on: PowerShell reads a line that starts with a quote as a
    string, and cmd.exe /c without /s drops the first and the last quote of such a line, while both read C"..." as
    one word. cmd.exe still puts the value of a variable it has in place of %NAME% inside double quotes, and of !NAME!
    with delayed expansion on.

    A word that holds $, a backquote or a double quote cannot be written for all three: the line is then the one Windows
    PowerShell and PowerShell 7 read, the shell run_command uses on Windows, with each word that needs it in single
    quotes and & in front of a quoted program."""
    first = words[0]
    if not any(POWERSHELL_ONLY.search(w) for w in words) and (WINDOWS_BARE.match(first) or re.match(r"[A-Za-z]", first)):
        program = first if WINDOWS_BARE.match(first) else '%s"%s"' % (first[0], first[1:])
        return " ".join([program] + [w if WINDOWS_BARE.match(w) else '"%s"' % w for w in words[1:]])
    quoted = [w if WINDOWS_BARE.match(w) else "'%s'" % POWERSHELL_SINGLE.sub(r"\1\1", w) for w in words]
    return ("& " if quoted[0] != first else "") + " ".join(quoted)


def _command(path):
    """The row command for the plan at `path`, starting Python as plan_common.launcher() finds it."""
    from plan_common import ROW_TOOL, launcher, row_command
    if os.name == "nt":
        return windows_line(launcher() + [ROW_TOOL, path])
    return row_command(path)


def _quoted():
    """Whether the row command needs & in front in PowerShell, which a line of windows_line() carries itself."""
    from plan_common import launcher_quoted
    return os.name != "nt" and launcher_quoted()


def row_help(path, command, quoted):
    """The injected block's lines on how to change a row of the plan at `path`; `command` is the row command for it and
    `quoted` whether it needs & in front in PowerShell, as plan_common gives them. On Windows the command is
    windows_line()'s instead (_command())."""
    if os.name == "nt":
        command, quoted = _command(path), _quoted()
    return ["To change a row, use %s with plan=%s: set_row takes row, state, note, detail, waiting_on, question, awaits "
            "and awaits_title; add_row takes state, title, under, note, waiting_on, question, awaits and awaits_title. "
            "Both read the clock themselves. Call set_row and add_row through call_mcp_tool when they are missing from your "
            "tools. If the server is unavailable, use run_command with %s set|add ... and pass options as flags such as "
            "--waiting-on.%s"
            % (MCP_TOOLS, path, command, " In PowerShell, put & and a space in front of that command line." if quoted else ""),
            "Send set_row or add_row in the same reply as the tool call it goes with, not in a reply of its own: a reply "
            "that holds only a plan call costs a whole model call."]


def row_gist(path, command):
    """The few words on changing a row that the injected block gives on a turn when it leaves row_help out."""
    return "set_row or add_row of the `%s` MCP server, with plan=%s" % (MCP_NAME, path)


def fixture_reply(text):
    return json.dumps({"type": "assistant_text", "timestamp": "2026-01-01T00:00:00Z", "text": text})


def fixture_tool_call():
    return json.dumps({"type": "tool_call", "timestamp": "2026-01-01T00:00:01Z", "name": "run_command", "input": {}})


# A call to one of CHANGING_TOOLS always counts as a change; a call to SHELL_TOOLS counts when its command does
# (changes.py). Antigravity's own names for its file editors and its shell; Bash is the name the shared self-tests give
# a shell call.
CHANGING_TOOLS = ("write_file", "edit_file")
SHELL_TOOLS = ("Bash", "run_command")


"""The user's time zone (tell-time-zone.py). Antigravity does not tell the model the user's zone."""
TOLD_BY = "antigravity"


def agent_told(tail, zone):
    return False


def fixture_usage(tokens):
    return json.dumps({"type": "usage", "timestamp": "2026-01-01T00:00:00Z", "tokens": tokens, "window": 1000000})


def fixture_agent_told(zone):
    return ""


def fixture_compacted():
    return ""


"""Reading a turn back from the turn record, and speaking at its end (nudge-work-plan.py)."""
MAYBE_CALL = ('"tool_call"',)
MAYBE_USER = ('"user_message"',)
AFTER_OFFER = " Otherwise finish as you were."
# The skill the one offer of a plan names for what a row holds and what the states mean.
MAINTAIN_SKILL = "maintain"
# Antigravity's Stop hook keeps the loop going with a reason the model reads at once, so the Stop that follows comes back
# to the hook (run-event.py passes Antigravity's continuationActive on as stop_hook_active).
STOP_REENTERS = True


def tool_calls(row):
    if row.get("type") != "tool_call":
        return []
    return [(str(row.get("name") or ""), row.get("input"))]


def spoke(row):
    """Whether the row is a message the user typed. run-event.py records only the user's own message of each turn."""
    return row.get("type") == "user_message"


def stop_output(payload, text):
    """A block with the reason, which run-event.py turns into Antigravity's {"decision": "continue", "reason"}."""
    return {"decision": "block", "reason": text}


def offer_how(path):
    """The offer of a plan comes before any injected block, so it also gives the row command for when the server is
    unavailable, starting Python as plan_common.launcher() finds it."""
    return "start one now with %s, plan=%s; if the server is unavailable, use run_command with %s add <state> TITLE%s" % (
        MCP_TOOLS, path, _command(path), " (in PowerShell, with & and a space in front)" if _quoted() else "")


def settle_how(path):
    return "Use %s (plan=%s)." % (MCP_TOOLS, path)


def ask_how(path):
    return "set_row with waiting_on user and question, or add_row for a new row (%s, plan=%s)." % (MCP_TOOLS, path)


def brief_how(path, parts):
    """The sentence that says how to write each of `parts`, which holds "summary", "status" or both."""
    forms = {"summary": "set_summary with text", "status": "set_status with doing, progress and next"}
    return "Use the `%s` MCP server's %s (plan=%s)." % (MCP_NAME, " and ".join(forms[p] for p in parts), path)


# The Stop hook (nudge-work-plan.py) asks about the brief only after a turn in which a row of the plan changed state:
# each time it asks, Antigravity runs the model once more before the turn ends.
BRIEF_AFTER_MOVES = True


def status_ahead(path, whole):
    """The sentence that ends the injected block while the brief is on. It asks for set_status during the turn, so that
    the call goes out with the turn's other tool calls."""
    if not whole:
        return "If you move a row during this turn, call set_status before your final reply."
    return ("If you move a row to another state during this turn, call set_status (doing, progress and next, plan=%s) "
            "before your final reply, in the same reply as your last other tool call if there is one." % path)


"""The reminder when a turn starts working with nothing `doing` (remind-work-plan.py)."""
REMIND_EVENT = "PostToolUse"


def event_calls(payload):
    """The one call a PostToolUse event reports, as a list."""
    return [(payload.get("tool_name"), payload.get("tool_input"))] if payload.get("tool_name") else []


def keeps_plan(tool, given, plan_name):
    """A call that names the plan file, or goes to the plan's own tools, directly or through call_mcp_tool, is the plan
    being kept."""
    said = json.dumps(given, ensure_ascii=False, default=str)
    return MCP_NAME in str(tool or "") or MCP_NAME in said or plan_name in said


def remind_how(path):
    return ("with %s (plan=%s): set_row with state doing, or add_row with state doing if this is new work the user "
            "asked for or something they asked you to look into. " % (MCP_TOOLS, path))


"""Where a conversation is shown, and the folder it keeps its own files in (tell-reply-images.py)."""
# in_panel() can give a conversation a different answer later: one agy process serves the chat page and another the
# terminal, and either can open the same conversation.
PANEL_FIXED = False
# Set to "1" in the environment of an agy process whose conversations Agent Tower's chat page shows; the hooks agy
# starts inherit it.
PANEL_ENV = "AGENT_TOWER_ANTIGRAVITY_PANEL"


def in_panel(payload):
    """run-event.py puts in_panel in the event: true when the agy process running the hook is one a chat page that draws
    a reply's images started."""
    return payload.get("in_panel") is True


def scratch_dir(payload):
    """The conversation's own folder: <AGENT_TOWER_CHAT_HOME, else ~/.agent-tower-chat>/scratch/<conversation id>/,
    outside the user's workspace and on the machine agy runs on, which is where the extension reads a reply's images.
    None unless the id has the shape of a conversation id, which keeps a name such as ../x from pointing outside the
    folder."""
    session = str(payload.get("session_id") or "").strip()
    if not re.match(r"^%s$" % SESSION_ID, session):
        return None
    return os.path.join(chat_home(), "scratch", session)


def fixture_scratch_suffix(session_id):
    return "/scratch/" + session_id


def fixture_session_meta(originator, cwd="/work/repo"):
    return ""

