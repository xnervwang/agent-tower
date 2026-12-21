#!/usr/bin/env python3
# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.

"""The one hook command of the plugin in Antigravity: it turns Antigravity's event into the one the shared scripts
read, runs the scripts TABLE lists for it with hook_runner.py, and turns their merged answer into Antigravity's.

    python3 hooks/run-event.py [<plugin data directory>] < Antigravity's hook input

Antigravity runs it from the plugin's folder, with the event on standard input in its own camelCase fields, and reads
one JSON object from standard output; an object with a key it does not know for the event is dropped whole. So the
answer holds only:

  SessionStart, PreInvocation   {"injectSteps": [{"systemMessage": {"systemMessage": TEXT}}]}
  PostToolUse                   {"overwriteResult": TOOL OUTPUT + "\\n\\n" + TEXT}, only when the event carries the
                                tool's output in `result`. Without it no script runs: the output would be replaced by
                                the text alone
  Stop                          {"decision": "continue", "reason": TEXT}, for a script's block
  anything else                 {}

The events, as the shared scripts see them:

  SessionStart     SessionStart, source "startup"
  PreInvocation    UserPromptSubmit, on the first model call of a turn, with Antigravity's lastUserInput as the prompt;
                   the other model calls of the turn run nothing. A turn begins with the first call after a Stop that
                   ended the loop, or with the user's words changing
  PostToolUse      PostToolUse, with tool_name and tool_input from toolCall; a run_command call's CommandLine is also
                   its tool_input's `command`
  Stop             Stop, with continuationActive as stop_hook_active

Each event carries session_id (the conversation id), cwd, turn_id (an id for the current turn, kept by this script) and
in_panel (plan_agent.PANEL_ENV is "1" in the environment: a chat page that draws a reply's images started this agy).
A subagent's events (rootConversationId names another conversation) run nothing.

Antigravity's transcript has no documented format, so the scripts are given a turn record of the conversation's own as
transcript_path: TURNS_DIR/<conversation id>.jsonl in the data directory, with the user's words of each turn and each
tool call, in the shapes plan_agent.py describes, cut to its last KEEP_LINES lines at the start of each turn. Beside it,
<conversation id>.turn.json keeps the current turn: { turn, open, said }. Files of both kinds that nothing wrote for
SWEEP_DAYS go at a SessionStart.

The data directory is the first argument, else plan_agent.FALLBACK, the folder in Antigravity's home named for the
plugin.
"""
import json
import os
import re
import sys
import time
import uuid

# Set before hook_runner.py is imported: it points the cache at the data directory only once it is given one, and until
# then its own bytecode would go to a __pycache__ in Antigravity's copy of the plugin.
sys.dont_write_bytecode = not getattr(sys, "pycache_prefix", None)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import hook_runner  # noqa: E402
import plan_agent  # noqa: E402

HOST = "antigravity"
# The shared scripts' event for each of Antigravity's, and the seconds each script may take. Each event's sum stays
# within its handler's timeout in hooks.json, less MARGIN. tell-skill-search.py is not among them: agy loads skills by
# their descriptions itself, and the extension writes no skill list for an Antigravity conversation, so a search the
# note offered could find nothing.
EVENTS = {"SessionStart": "SessionStart", "PreInvocation": "UserPromptSubmit", "PostToolUse": "PostToolUse", "Stop": "Stop"}
TABLE = {
    "SessionStart": [("tell-time-zone.py", 5), ("tell-reply-images.py", 5)],
    "UserPromptSubmit": [("inject-work-plan.py", 10), ("tell-supervisor.py", 10), ("tell-time-zone.py", 5), ("tell-reply-images.py", 5),
                         ("tell-message-from.py", 5)],
    "PostToolUse": [("remind-work-plan.py", 15)],
    "Stop": [("nudge-work-plan.py", 30)],
}
TIMEOUTS = {"SessionStart": 20, "PreInvocation": 50, "PostToolUse": 20, "Stop": 40}
MARGIN = 2
# Left out while the plugin's config.json says `unloaded`: the note on a message from another conversation has no
# setting of its own, and the token mode's Interface features turns it off.
UNLOADED_SKIPS = ("tell-message-from.py",)
TURNS_DIR = "antigravity-turns"
KEEP_LINES = 400
SWEEP_DAYS = 30
# Tool arguments longer than this are left out of the turn record: the scripts read a call's name and its command.
ARG_CHARS = 2000


def now_text():
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def data_dir(argv):
    given = argv[1] if len(argv) > 1 else ""
    return given if given and os.path.isabs(given) else plan_agent.FALLBACK


def conversation_of(raw):
    """The conversation id, or "" when there is none of a conversation's shape, or the event is a subagent's."""
    conv = str(raw.get("conversationId") or "").strip()
    root = str(raw.get("rootConversationId") or "").strip()
    if not conv or (root and root != conv):
        return ""
    return conv if re.match(r"^%s$" % plan_agent.SESSION_ID, conv) else ""


def read_json(path):
    try:
        with open(path, encoding="utf-8") as fh:
            value = json.load(fh)
    except (OSError, ValueError):
        return None
    return value if isinstance(value, dict) else None


def write_atomic(path, text):
    tmp = "%s.%d.tmp" % (path, os.getpid())
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.replace(tmp, path)


def append(path, row):
    with open(path, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(row, ensure_ascii=False) + "\n")


def trim(path):
    try:
        with open(path, encoding="utf-8") as fh:
            lines = fh.readlines()
    except OSError:
        return
    if len(lines) > KEEP_LINES:
        write_atomic(path, "".join(lines[-KEEP_LINES:]))


def sweep(folder, keep):
    cutoff = time.time() - SWEEP_DAYS * 86400
    try:
        names = os.listdir(folder)
    except OSError:
        return
    for name in names:
        path = os.path.join(folder, name)
        if name.startswith(keep):
            continue
        try:
            if os.path.getmtime(path) < cutoff:
                os.unlink(path)
        except OSError:
            pass


def short_args(args):
    """The call's arguments without the long ones, and with a run_command call's CommandLine also as `command`."""
    out = {}
    for key, value in (args.items() if isinstance(args, dict) else ()):
        if isinstance(value, str) and len(value) > ARG_CHARS:
            continue
        out[key] = value
    if isinstance(out.get("CommandLine"), str) and "command" not in out:
        out["command"] = out["CommandLine"]
    return out


def payload_of(raw, event, conv, record, turn):
    workspaces = raw.get("workspacePaths") if isinstance(raw.get("workspacePaths"), list) else []
    payload = {
        "hook_event_name": event,
        "session_id": conv,
        "cwd": str(raw.get("cwd") or (workspaces[0] if workspaces else "") or ""),
        "transcript_path": record,
        plan_agent.TURN_FIELD: turn,
        "in_panel": os.environ.get(plan_agent.PANEL_ENV) == "1",
    }
    if event == "SessionStart":
        payload["source"] = "startup"
    elif event == "UserPromptSubmit":
        payload["prompt"] = str(raw.get("lastUserInput") or "")
    elif event == "PostToolUse":
        call = raw.get("toolCall") if isinstance(raw.get("toolCall"), dict) else {}
        payload["tool_name"] = str(call.get("name") or "")
        payload["tool_input"] = short_args(call.get("args"))
    elif event == "Stop":
        payload["stop_hook_active"] = raw.get("continuationActive") is True
    return payload


def scripts_for(event, data):
    scripts = TABLE.get(event, [])
    try:
        from plan_path import settings
        if settings(data)["unloaded"]:
            return [s for s in scripts if s[0] not in UNLOADED_SKIPS]
    except Exception:
        pass
    return scripts


def context_of(merged):
    specific = merged.get("hookSpecificOutput")
    text = specific.get("additionalContext") if isinstance(specific, dict) else ""
    return text.strip() if isinstance(text, str) else ""


def answer(raw, data):
    """Antigravity's answer to the event `raw`, as a dict ({} for no opinion)."""
    name = raw.get("hookEventName")
    event = EVENTS.get(name)
    conv = conversation_of(raw)
    if not event or not conv:
        return {}
    folder = os.path.join(data, TURNS_DIR)
    os.makedirs(folder, exist_ok=True)
    record = os.path.join(folder, conv + ".jsonl")
    state_file = os.path.join(folder, conv + ".turn.json")
    state = read_json(state_file) or {}
    said = str(raw.get("lastUserInput") or "")
    if name == "SessionStart":
        sweep(folder, conv)
    elif name == "PreInvocation":
        if state.get("open") and state.get("turn") and (not said or said == state.get("said")):
            return {}
        state = {"turn": uuid.uuid4().hex, "open": True, "said": said}
        write_atomic(state_file, json.dumps(state))
        trim(record)
        append(record, {"type": "user_message", "timestamp": now_text(), "text": said})
    elif name == "PostToolUse":
        call = raw.get("toolCall") if isinstance(raw.get("toolCall"), dict) else {}
        append(record, {"type": "tool_call", "timestamp": now_text(), "name": str(call.get("name") or ""),
                        "input": short_args(call.get("args"))})
        # Without the tool's output there is nowhere to put what the scripts say, and a reminder said once a turn would
        # be spent on nothing.
        if not isinstance(raw.get("result"), str):
            return {}
    payload = payload_of(raw, event, conv, record, str(state.get("turn") or ""))
    hook_runner.use_bytecode_cache(data)
    merged = hook_runner.run(json.dumps(payload).encode("utf-8"), event, scripts_for(event, data), HOST, [data],
                             budget=TIMEOUTS[name] - MARGIN)
    if name == "Stop":
        keep = merged.get("decision") == "block"
        if state.get("turn") and state.get("open") != keep:
            write_atomic(state_file, json.dumps(dict(state, open=keep)))
        reason = merged.get("reason")
        return {"decision": "continue", "reason": reason} if keep and isinstance(reason, str) and reason.strip() else {}
    text = context_of(merged)
    if not text:
        return {}
    if name == "PostToolUse":
        result = raw.get("result")
        return {"overwriteResult": "%s\n\n%s" % (result, text)} if isinstance(result, str) else {}
    return {"injectSteps": [{"systemMessage": {"systemMessage": text}}]}


def main(argv=None):
    argv = list(sys.argv if argv is None else argv)
    try:
        raw = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    except Exception:
        raw = None
    out = {}
    if isinstance(raw, dict):
        try:
            out = answer(raw, data_dir(argv))
        except Exception as e:
            # Antigravity drops a hook that fails or prints no JSON; this one says why on standard error and has no
            # opinion.
            sys.stderr.write("run-event.py: %s: %s\n" % (type(e).__name__, e))
            out = {}
    sys.stdout.write(json.dumps(out) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
