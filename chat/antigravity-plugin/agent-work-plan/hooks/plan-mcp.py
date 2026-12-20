#!/usr/bin/env python3
# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.

"""The work plan's row command as an MCP server for Antigravity, so a change of row is a tool call rather than a shell
command.

Antigravity starts it from the plugin's mcp_config.json and names it to the model as agent-work-plan_work_plan. It
speaks MCP over standard input and output, one JSON-RPC message per line, and offers two tools that take the same
arguments as the row command, and two more that write the conversation's brief as its summary and status commands do.
Every call is handed to plan-row.py's run(), so the rules for what a row or the brief may say live in one place.

Antigravity does not tell a server which conversation calls it, so each tool takes the plan file's path, which the
work plan block at the start of each turn gives. A path must be a plan file, named by a conversation id, in the data
directory of the Antigravity folder this copy is installed in (plan_agent.FALLBACK): the tools write only there.

Antigravity loads a server's tools on demand, through its call_mcp_tool tool; each tool here asks, in its _meta, to be
listed with the model's other tools from the start, as the injected block names them.
"""
import importlib.util
import json
import os
import sys
import types

sys.dont_write_bytecode = not getattr(sys, "pycache_prefix", None)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from plan_path import BRIEF_WIDTH, PLAN_NAME, STATES, STATUS_PARTS, WAITING_ON, WAITING_ON_NONE  # noqa: E402
import plan_agent  # noqa: E402


def load_row_command():
    spec = importlib.util.spec_from_file_location("plan_row", os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                                                           "plan-row.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


ROW = load_row_command()
PROTOCOL = "2025-06-18"
PLAN_DIR = os.path.realpath(plan_agent.FALLBACK)
PLAN = {"type": "string", "description": "The plan file's absolute path, as the work plan block gives it at the start "
        "of the turn. Before the conversation has a plan, it is %s/$ANTIGRAVITY_CONVERSATION_ID.json." % PLAN_DIR}
COMMON = {
    "note": {"type": "string", "description": "Replace the row's note; an empty string removes it."},
    # No empty value in the enum: Gemini refuses the whole request for one.
    "waiting_on": {"type": "string", "enum": list(WAITING_ON) + [WAITING_ON_NONE],
                   "description": "Who a waiting row waits on; %s removes it, and its question with it." % WAITING_ON_NONE},
    "question": {"type": "string", "description": "With waiting_on user: the one question the user has to answer."},
    "awaits": {"type": "string", "description": "On a waiting row, the conversation or row it waits for. For a "
               "conversation (waiting_on session), give its key: a Claude Code session id, codex:<thread id>, "
               "opencode:<session id> or antigravity:<conversation id>. For a row of this plan (waiting_on other), give "
               "its number, such as 4 or 2.1. An empty string removes it."},
    "awaits_title": {"type": "string", "description": "With awaits set to a conversation's key: that conversation's "
                     "title, needed when no window lists it."},
}
# Each call changes or adds a row in this plugin's own plan file and nothing else, no tool deletes a row, and nothing
# leaves the machine.
ANNOTATIONS = {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": False, "openWorldHint": False}
LISTED = {"antigravity/alwaysLoad": True}
TOOLS = [
    {"name": "set_row", "description": "Put a row of this conversation's work plan in a state, or change its note, "
     "description, or who it waits on. The time is read from the clock.",
     "annotations": dict(ANNOTATIONS, title="Change a work plan row"), "_meta": LISTED,
     "inputSchema": {"type": "object", "required": ["plan", "row"], "additionalProperties": False, "properties": dict({
         "plan": PLAN,
         "row": {"type": "string", "description": "The number in front of the row, such as 3 or 2.1."},
         "state": {"type": "string", "enum": list(STATES), "description": "Leave it out to keep the row's state."},
         "detail": {"type": "string", "description": "Replace the row's description; an empty string removes it."},
     }, **COMMON)}},
    {"name": "add_row", "description": "Add a row to this conversation's work plan, at the end or under another row. "
     "Creates the plan file when the conversation has none.",
     "annotations": dict(ANNOTATIONS, title="Add a work plan row"), "_meta": LISTED,
     "inputSchema": {"type": "object", "required": ["plan", "state", "title"], "additionalProperties": False,
                     "properties": dict({
                         "plan": PLAN,
                         "state": {"type": "string", "enum": list(STATES)},
                         "title": {"type": "string"},
                         "under": {"type": "string", "description": "The row to add it under, such as 2."},
                     }, **COMMON)}},
    {"name": "set_summary", "description": "Write this conversation's summary, which Agent Tower shows when its row is "
     "clicked: what the conversation is for, the stage it has reached, and the decisions made that later work must not "
     "forget. Write it for someone coming back to it, in the conversation's language, with no names coined in it. At "
     "most %d wide, a CJK character counting 2 and any other 1; a longer one is refused. The time is read from the clock."
     % BRIEF_WIDTH["summary"],
     "annotations": dict(ANNOTATIONS, title="Write the conversation's summary", idempotentHint=True), "_meta": LISTED,
     "inputSchema": {"type": "object", "required": ["plan", "text"], "additionalProperties": False, "properties": {
         "plan": PLAN, "text": {"type": "string", "description": "The summary."}}}},
    {"name": "set_status", "description": "Write where this conversation stands now, in three parts, for someone who "
     "stepped away and has to pick up at once: what you are doing, the latest progress, and who it waits on or the next "
     "step. In the conversation's language; write none in a part with nothing to say. Widths count a CJK character as "
     "2 and any other as 1, and a part past its limit is refused. The time is read from the clock.",
     "annotations": dict(ANNOTATIONS, title="Write where the conversation stands", idempotentHint=True), "_meta": LISTED,
     "inputSchema": {"type": "object", "required": ["plan"] + list(STATUS_PARTS), "additionalProperties": False,
                     "properties": dict({"plan": PLAN}, **{part: {"type": "string", "description": "%s, at most %d wide." % (
                         says, BRIEF_WIDTH[part])} for part, says in zip(STATUS_PARTS, (
                             "What you are doing", "The latest progress", "Who it waits on, or the next step"))})}},
]


class Refused(Exception):
    pass


def plan_path(value):
    # Resolved, so neither a symbolic link nor a look-alike directory elsewhere passes for the plan directory.
    path = os.path.realpath(os.path.abspath(os.path.expanduser(str(value or ""))))
    if not PLAN_NAME.match(os.path.basename(path)) or os.path.dirname(path) != PLAN_DIR:
        raise Refused("%s is not a work plan file: a plan is <conversation id>.json in %s." % (path, PLAN_DIR))
    return path


def call(name, args):
    if not isinstance(args, dict):
        raise Refused("The arguments are not an object.")
    if name in ("set_summary", "set_status"):
        ns = types.SimpleNamespace(plan=plan_path(args.get("plan")), action=name[4:], text=args.get("text"),
                                   **{part: args.get(part) for part in STATUS_PARTS})
        try:
            return ROW.run(ns)
        except ROW.Refused as e:
            raise Refused(str(e))
    if name not in ("set_row", "add_row"):
        raise Refused("There is no tool named %r." % name)
    who = args.get("waiting_on")
    ns = types.SimpleNamespace(plan=plan_path(args.get("plan")), note=args.get("note"),
                               waiting_on="" if who == WAITING_ON_NONE else who, question=args.get("question"),
                               awaits=args.get("awaits"), awaits_title=args.get("awaits_title"))
    if name == "set_row":
        ns.action, ns.row, ns.state, ns.detail = "set", str(args.get("row") or ""), args.get("state"), args.get("detail")
        if ns.state is not None and ns.state not in STATES:
            raise Refused("state is one of %s, not %r." % (", ".join(STATES), ns.state))
    else:
        ns.action, ns.state, ns.title, ns.under = "add", args.get("state"), str(args.get("title") or ""), args.get("under")
        ns.detail = None
        if ns.state not in STATES:
            raise Refused("state is one of %s, not %r." % (", ".join(STATES), ns.state))
        if ns.under is not None:
            ns.under = str(ns.under)
    try:
        return ROW.run(ns)
    except ROW.Refused as e:
        raise Refused(str(e))


def respond(msg):
    method = msg.get("method")
    if method == "initialize":
        return {"protocolVersion": (msg.get("params") or {}).get("protocolVersion") or PROTOCOL,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "work_plan", "version": "1.0.0"},
                "instructions": "Changes rows of this conversation's work plan and writes its brief; the plan file's "
                                "path is in the work plan block at the start of each turn."}
    if method == "tools/list":
        return {"tools": TOOLS}
    if method == "tools/call":
        params = msg.get("params") or {}
        try:
            text, error = call(params.get("name"), params.get("arguments") or {}), False
        except Refused as e:
            text, error = str(e), True
        except Exception as e:  # a bug here must not take the server down with it
            text, error = "The work plan tool failed: %s" % e, True
        return {"content": [{"type": "text", "text": text}], "isError": error}
    if method == "ping":
        return {}
    raise KeyError(method)


def answer(msg):
    reply = {"jsonrpc": "2.0", "id": msg["id"]}
    try:
        reply["result"] = respond(msg)
    except KeyError:
        reply["error"] = {"code": -32601, "message": "Method not found: %s" % msg.get("method")}
    sys.stdout.write(json.dumps(reply, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main():
    for raw in sys.stdin.buffer:
        line = raw.decode("utf-8", "replace").strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        if isinstance(msg, dict) and "id" in msg:
            answer(msg)
    return 0


if __name__ == "__main__":
    sys.exit(main())
