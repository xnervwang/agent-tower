# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: agent-tower shared/plugin/hooks/peeking.py; sync-shared.js copies it, so edit it there.

"""A supervisor's look at one conversation (Agent Tower's docs/protocol.md, "Shared functions"), for a supervisor of any
agent: steward-peek.py prints what peek() gives, and the supervise_peek tool of the Codex and OpenCode plugins
returns it.

peek(caller, key) gives the conversation's title and who set it, from the title record beside its plan
(plan_common.read_title), its state, the model it uses next, the brief it keeps in its plan (its summary and the three
parts of its status), its plan's open rows with the questions it has for the user, and the text it wrote after the
user's last message, without tool calls, tool output or thinking. With `said`, it
gives the user's latest messages in that conversation instead, oldest first, each with its time: what was typed into it,
also while a turn ran (queued_text()), and not messages from other sessions or notices, nor a message another
conversation sent through Agent Tower, whose first line says so (messaging.is_message). Only the words of a message
count, so one of images alone is not listed. A message a supervisor sent there is marked with the supervisor's name:
one sent for the user, whose first line Agent Tower writes (supervisor_line.py), and a lead's hand-over note or a new
lead's first message (LEAD_LINE). A supervisor checks a handoff against them. Nothing is written.

A Claude Code conversation's state comes from Claude Code's session records and the rest from its transcript. For
another agent's conversation, whose key is "<source id>:<session id>" (steward_table.py), the state comes from Agent
Tower's attention files (agent_states.py) and the plan from the path the Supervisor panel recorded in stewards.json. The
latest reply and the user's messages come from <session id>.reply.json, which its agent writes beside that plan at the
end of each turn: { format, at, lastUserAt, said: [{ text, at }], reply }, cut to the limits below already. It is read
there whether or not the plan has been written yet; only the recorded path counts, except for the conversation asking
about itself when its script names its agent's plans folder (peek()'s `own`).
"""

import glob
import json
import os
import re
import time

from plan_common import (OPEN_STATES, STEWARD_NOTICES, TITLE_EVERY, children, listed, model_choice, model_name, open_tail,
                         past_notices, read_model, read_title, utc_minute)
from messaging import is_message
from proc_alive import alive, claude_record_elsewhere
import agent_states
import steward_table

TAIL_BYTES = 4 * 1024 * 1024
MAX_REPLY_CHARS = 6000
MAX_SAID = 5
MAX_SAID_CHARS = 2000
# Text that reaches a conversation as a user message without the user typing it.
NOT_TYPED = ("<cross-session-message", "<task-notification") + STEWARD_NOTICES
STATE_WORDS = {"busy": "working", "shell": "running a command", "waiting": "waiting for the user", "idle": "idle"}
# A raw transcript line holding this has a tool result block: it is neither a message the user typed nor a reply.
# The quotes inside a JSON string are escaped, so the text can only be the line's own structure.
TOOL_RESULT = '"type":"tool_result"'
# How a hand-over note and a new lead's first message begin.
LEAD_LINE = re.compile(r'^From your (?:new )?lead supervisor "(.*)": ')
REPLY_SUFFIX = ".reply.json"
REPLY_FORMAT = 1
NOBODY_SAID = "No message from the user was found in that conversation."


def claude_dir():
    return os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(os.path.expanduser("~"), ".claude")


def records_of(sid):
    """Claude Code's session records for `sid` that name a process, as (pid, status, cwd, elsewhere), `elsewhere` true
    for a record another machine sharing this home folder wrote (its pidDomain), whose pid cannot be checked here."""
    out = []
    for path in glob.glob(os.path.join(claude_dir(), "sessions", "*.json")):
        try:
            with open(path, encoding="utf-8") as fh:
                rec = json.load(fh)
        except (OSError, ValueError):
            continue
        if isinstance(rec, dict) and str(rec.get("sessionId") or "").lower() == sid and isinstance(rec.get("pid"), int):
            out.append((rec["pid"], rec.get("status"), rec.get("cwd") if isinstance(rec.get("cwd"), str) else "",
                        claude_record_elsewhere(rec.get("pidDomain"))))
    return out


def state_of(sid, records=None):
    """`records` is records_of(sid) when the caller has read it. Another machine's record counts as running, in the
    state it gives."""
    found = [STATE_WORDS.get(status, "running") for pid, status, _, away in (records_of(sid) if records is None else records)
             if away or alive(pid)]
    if not found:
        return "not running"
    return next((w for w in found if w != "idle"), "idle")


def plan_lines(path):
    try:
        with open(path, encoding="utf-8") as fh:
            plan = json.load(fh)
    except (OSError, ValueError):
        return ["(no work plan)"]
    out = []

    def walk(nodes, prefix):
        for i, n in enumerate(listed(nodes), 1):
            if not isinstance(n, dict):
                continue
            num = "%s%d" % (prefix + "." if prefix else "", i)
            if n.get("state") in OPEN_STATES:
                line = "%s. [%s] %s" % (num, n.get("state"), n.get("title") or "")
                if n.get("waitingOn") == "user" and n.get("question"):
                    line += "\n     question for the user: " + str(n.get("question"))
                out.append(line)
            walk(children(n), num)

    walk(plan.get("nodes") if isinstance(plan, dict) else None, "")
    return out or ["(no open rows)"]


def title_line(plan, table, key, now_ms=None):
    """The title of conversation `key` and who set it, from the title record beside `plan`."""
    rec = read_title(plan) if plan else None
    if not rec or not rec["title"]:
        known = steward_table.title_of(table, key)
        return 'title: %swho set it is not recorded.' % ('"%s"; ' % known if known else "")
    at = " at %s" % utc_minute(rec["at"]) if rec["at"] else ""
    by = rec["by"]
    if by == "user":
        return 'title: "%s", set by the user%s; suggest a change instead of renaming it.' % (rec["title"], at)
    if by == "extension":
        return 'title: "%s", set automatically by its agent or extension%s.' % (rec["title"], at)
    steward = steward_table.steward_key(rec["steward"]) or rec["steward"]
    who = "the conversation itself" if by == "self" else "the supervisor %s" % steward_table.name_of(table, steward) \
        if steward else "a supervisor"
    now = now_ms if now_ms is not None else time.time() * 1000
    again = rec["at"] + TITLE_EVERY * 1000
    wait = "; not to be renamed again before %s unless the user asks" % utc_minute(again) if rec["at"] and now < again else ""
    return 'title: "%s", set by %s%s%s.' % (rec["title"], who, at, wait)


def model_lines(plan):
    rec = read_model(plan) if plan else None
    if not rec:
        return []
    name = model_name(rec["label"], rec["model"])
    line = "Model: " + name + (" (%s)" % rec["model"] if rec["model"] else "")
    out = [line + (", effort %s" % rec["effort"] if rec["effort"] else "")]
    if rec["choices"]:
        out.append("It can switch to: " + ", ".join(model_choice(c) for c in rec["choices"]))
    change = rec["change"]
    if change:
        was = change["from"]
        by = '"%s"' % change["byTitle"] if change["byTitle"] else change["by"] or "a supervisor"
        at = " at %s" % utc_minute(change["at"]) if change["at"] else ""
        out.append("Changed at a supervisor's request: by %s%s, from %s%s." % (
            by, at, was["model"] or "the agent's default model", " " + was["effort"] if was["effort"] else ""))
    return out


# The widths the work plan plugins keep a brief's parts within (Agent Tower's docs/protocol.md, "Plan files"), as
# characters: a plan written by hand is cut to them.
BRIEF_WIDTHS = (("summary", 400), ("doing", 80), ("progress", 100), ("next", 60))


def brief_lines(path):
    """The brief in the plan at `path`: a "brief:" line, then each of its summary and the parts of its status that is
    written, on a line of its own; none when the plan has no brief."""
    try:
        with open(path, encoding="utf-8") as fh:
            plan = json.load(fh)
    except (OSError, ValueError):
        return []
    brief = plan.get("brief") if isinstance(plan, dict) else None
    if not isinstance(brief, dict):
        return []
    status = brief.get("status") if isinstance(brief.get("status"), dict) else {}
    out = []
    for name, width in BRIEF_WIDTHS:
        text = brief.get(name) if name == "summary" else status.get(name)
        if isinstance(text, str) and text.strip():
            out.append("  %s: %s" % (name, " ".join(text.split())[:width]))
    return ["brief:"] + out if out else []


def project_folder(cwd):
    """The folder under projects/ where Claude Code keeps the conversations started in `cwd`: every character but an
    ASCII letter or digit turned into a hyphen. "" past 200 characters, where Claude Code adds a hash of its own
    (steward-relay.py filed_under)."""
    name = re.sub(r"[^a-zA-Z0-9]", "-", cwd) if isinstance(cwd, str) else ""
    return name if 0 < len(name) <= 200 else ""


def transcript(sid, cwds=()):
    """The newest transcript of `sid`, looked for first in the project folders of `cwds` (the folders its session
    records name), then in every project folder."""
    found = []
    for cwd in cwds:
        name = project_folder(cwd)
        path = os.path.join(claude_dir(), "projects", name, sid + ".jsonl") if name else ""
        try:
            found.append((os.path.getmtime(path), path))
        except OSError:
            pass
    if found:
        return max(found)[1]
    hits = glob.glob(os.path.join(claude_dir(), "projects", "*", sid + ".jsonl"))
    return max(hits, key=os.path.getmtime) if hits else ""


def is_prompt(row):
    """A message the user typed, as opposed to a tool result or something the client added."""
    if row.get("type") != "user" or row.get("isMeta") or row.get("isSidechain"):
        return False
    content = (row.get("message") or {}).get("content")
    if isinstance(content, str):
        return bool(content.strip())
    return any(isinstance(b, dict) and b.get("type") == "text" for b in listed(content)) and \
        not any(isinstance(b, dict) and b.get("type") == "tool_result" for b in listed(content))


def content_text(content):
    """The words of a message's content: the string, or the text blocks of a list joined by line breaks."""
    if isinstance(content, str):
        return content.strip()
    return "\n".join(str(b.get("text") or "") for b in listed(content) if isinstance(b, dict) and b.get("type") == "text").strip()


def queued_typed(att):
    """Whether queued_command attachment `att` keeps a message the user typed while a turn ran. Claude Code keeps such a
    message where the model read it, with its content blocks as the prompt. One taken from the program's own input has
    rowSource "local"; one sent from Claude Code's panel, or by a Claude Code that writes no rowSource, has none and is of
    no origin or of kind human. Any other rowSource ("recorded": a task's notice the program wrote itself), a commandMode
    other than prompt, another session's message (of kind peer) and text added for the model only (isMeta) are not the
    user's. src/engines/claude/history.js sentWhileRunning() reads it the same way."""
    if att.get("rowSource") not in (None, "local") or att.get("commandMode") not in (None, "prompt") or att.get("isMeta"):
        return False
    origin = att.get("origin")
    return origin is None or isinstance(origin, dict) and origin.get("kind") == "human"


def queued_text(row):
    """The words of the message the user typed while a turn ran that `row` keeps (queued_typed()), "" for any other
    row."""
    att = row.get("attachment")
    if row.get("isSidechain") or not isinstance(att, dict) or att.get("type") != "queued_command":
        return ""
    return content_text(att.get("prompt")) if queued_typed(att) else ""


def latest_reply(path):
    """The text of what the conversation said after the user's last message, oldest part first. A message the user typed
    while a turn ran counts from where the model read it, as chat/src/host/reply-file.js counts it for another agent's
    conversation: what the conversation said before that is not part of the reply."""
    tail = open_tail(path)
    if tail is None:
        return ""
    texts = []
    for line in tail.lines(TAIL_BYTES):
        if TOOL_RESULT in line:
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if not isinstance(row, dict):
            continue
        if is_prompt(row) or queued_text(row):
            break
        if row.get("type") == "assistant" and not row.get("isSidechain"):
            for b in reversed(listed((row.get("message") or {}).get("content"))):
                if isinstance(b, dict) and b.get("type") == "text" and str(b.get("text") or "").strip():
                    texts.append(str(b["text"]).strip())
    reply = "\n\n".join(reversed(texts))
    return reply if len(reply) <= MAX_REPLY_CHARS else "..." + reply[-MAX_REPLY_CHARS:]


def prompt_text(row):
    """What the user typed, on a row that is_prompt() accepts or that keeps a message typed while a turn ran
    (queued_text())."""
    if row.get("type") == "attachment":
        return queued_text(row)
    return content_text((row.get("message") or {}).get("content")) if is_prompt(row) else ""


def said_of(row):
    """The id and the time of the message `row` keeps. A queued_command attachment gives the message's own id
    (source_uuid), which a user record of the same message has as its uuid, and the time the message came; a user record
    gives its uuid and its time."""
    att = row.get("attachment") if isinstance(row.get("attachment"), dict) else {}
    ident = att.get("source_uuid") or row.get("uuid")
    at = str(att.get("timestamp") or row.get("timestamp") or "")[:19].replace("T", " ")
    return ident if isinstance(ident, str) else "", at


def user_said(path, limit=MAX_SAID):
    """The user's latest `limit` messages in a transcript, oldest first, as (time, text). A message Claude Code kept
    twice, as two attachments or as one and a user record (said_of()), is listed once, where it came first; so is the
    same text twice running."""
    tail = open_tail(path)
    if tail is None:
        return []
    out, kept = [], {}
    for line in tail.lines(TAIL_BYTES):
        if TOOL_RESULT in line:
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if not isinstance(row, dict) or row.get("isSidechain"):
            continue
        text = past_notices(prompt_text(row))
        if not text or text.startswith(NOT_TYPED) or is_message(text):
            continue
        ident, at = said_of(row)
        if ident in kept:
            out.remove(kept[ident])
        elif out and out[-1][1] == text:
            continue
        out.append((at, text))
        if ident:
            kept[ident] = out[-1]
        if len(out) >= limit:
            break
    return list(reversed(out))


def recorded_plan(directory, key, table=None):
    for entry in (steward_table.read(directory) if table is None else table).values():
        if entry["paths"].get(key):
            return entry["paths"][key]
    return ""


def reply_file(plan):
    try:
        with open(os.path.splitext(plan)[0] + REPLY_SUFFIX, encoding="utf-8") as fh:
            d = json.load(fh)
    except (OSError, ValueError):
        return 0, None
    if not isinstance(d, dict) or not isinstance(d.get("format"), int) or isinstance(d.get("format"), bool):
        return 0, None
    return d["format"], d


def utc(ms):
    if not isinstance(ms, (int, float)) or isinstance(ms, bool) or ms <= 0:
        return ""
    try:
        return time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(ms / 1000))
    except (OverflowError, ValueError, OSError):
        return ""


def sent_by(text):
    """How the user's messages name the supervisor that sent `text`, or "" for a message the user typed."""
    sender = steward_table.sender_of(text)
    if sender:
        return '"%s" (%s)' % (sender[1], sender[0]) if sender[1] else sender[0]
    m = LEAD_LINE.match(str(text or "").lstrip())
    return '"%s"' % m.group(1).split('"', 1)[0] if m else ""


def said_lines(found):
    """(time, text) for each of the user's messages in `found`."""
    out = []
    for at, text in found:
        sender = sent_by(text)
        by = " (sent by the supervisor %s, not typed by the user there)" % sender if sender else ""
        out.append(("%s UTC" % at if at else "(no time)") + by + ":")
        out.append("  " + (text if len(text) <= MAX_SAID_CHARS else text[:MAX_SAID_CHARS] + "...").replace("\n", "\n  "))
    return out or [NOBODY_SAID]


def state_words(key):
    """What another agent's conversation is doing. A window lists a conversation it shows even once it has stopped with
    nothing unread, so such a one is idle rather than "idle, or not open in any window"."""
    st = agent_states.read().get(key)
    return agent_states.words(st) if st or not agent_states.shown(key) else "idle"


def other_lines(key, directory, said, own_plan=""):
    """`own_plan` is the plan of the conversation asking, used when `key` is that conversation and the table records no
    plan for it."""
    table = steward_table.read(directory)
    plan = recorded_plan(directory, key, table) or own_plan
    fmt, body = reply_file(plan) if plan else (0, None)
    if said:
        found = [(utc(x.get("at")), x["text"].strip()) for x in listed(body.get("said"))
                 if isinstance(x, dict) and isinstance(x.get("text"), str) and x["text"].strip() and not is_message(x["text"])] \
            if fmt == REPLY_FORMAT else []
        return said_lines(found)
    lines = ["source: " + steward_table.label_of(key), title_line(plan, table, key),
             "state: " + state_words(key)] + model_lines(plan) + (brief_lines(plan) if plan else []) + ["plan:"]
    lines += ["  " + line for line in (plan_lines(plan) if plan else [
        "(where its plan is was not recorded; the Supervisor panel records it when the conversation is ticked)"])]
    lines.append("latest reply:")
    if fmt > REPLY_FORMAT:
        lines.append("(written by a later version of %s, which this script does not read)" % steward_table.label_of(key))
    else:
        reply = body.get("reply") if fmt == REPLY_FORMAT else ""
        lines.append(reply.strip() if isinstance(reply, str) and reply.strip() else "(none found)")
    return lines


def peek(caller, key, said=False, data=None, own=None):
    """The text a supervisor gets about conversation `key` (another agent's key or a Claude Code session id). `data` is
    the plugin data directory a Claude Code script was given. The table is read from steward_table.supervisors_dir(data)
    and a Claude Code conversation's plan is where the table recorded it, else in steward_table.claude_plans(data).
    `caller` is the key of the conversation asking, "" when it is not known. `own` is the folder of its agent's plans,
    given by a script that another agent's conversation runs: when `key` is that conversation itself, which the table
    records no plan for because no supervisor manages a supervisor, its plan there is read instead. Nothing else
    shown depends on `caller`."""
    k = steward_table.managed_id(key) if isinstance(key, str) else ""
    if not k:
        return 'Not done: %s is neither a Claude Code session id nor a key "<source id>:<session id>".' % (
            key if isinstance(key, str) and key else repr(key))
    directory = steward_table.supervisors_dir(data)
    if steward_table.is_other(k):
        mine = own and isinstance(caller, str) and k == steward_table.managed_id(caller)
        return "\n".join(other_lines(k, directory, said, os.path.join(own, steward_table.parse(k)[1] + ".json") if mine else ""))
    records = records_of(k)
    path = transcript(k, [cwd for _, _, cwd, _ in records])
    if said:
        return "\n".join(said_lines(user_said(path) if path else []))
    table = steward_table.read(directory)
    plan = steward_table.plan_path(table, k, steward_table.claude_plans(data))
    lines = [title_line(plan, table, k), "state: " + state_of(k, records)] + model_lines(plan) + brief_lines(plan) + ["plan:"]
    lines += ["  " + line for line in plan_lines(plan)]
    lines += ["latest reply:", (latest_reply(path) if path else "") or "(none found)"]
    return "\n".join(lines)
