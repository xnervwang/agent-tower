# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: agent-tower shared/plugin/hooks/scheduling.py; sync-shared.js copies it, so edit it there.

"""A model's requests about Agent Tower's scheduled tasks: make one that sends a prompt to this conversation at the times
it names (create), list this conversation's (list), change one (update) or stop one (delete). The Codex plugin's
schedule_* tools, the OpenCode plugin's and Claude Code's schedule-task.py call request() with the tool's parameters as
the model gave them; Agent Tower's conversation host carries the request out (its src/agent-host/schedule-requests.js),
once it has found that very call in the conversation the request names, so a request in another conversation's name
is refused there. Nothing here writes a task.

A request is one file in the host's folder, <AGENT_TOWER_HOST_HOME, else ~/.agent-tower>/schedules/requests/:

  <id>.json          {"format": 1, "id", "op", "caller", "via", "call", "at", "zone"}
  <id>.result.json   the host's answer, which request() reads and removes

`caller` is the conversation's key in the host, <engine>:<session id> (caller_key()); `via` "tool" or "command";
`call` the parameters, unchanged, which the host compares with the call it finds; `zone` the reader's time zone as the
extension wrote it for the plugin, for a create that names none. The host takes a request by renaming it; one not taken
within `wait` seconds is withdrawn ("untaken"), and one taken but not answered within `claimed_wait` is "unclear".

What a task may be is the host's to decide: it sends its prompt to this conversation only, waits for the user's
approval in Agent Tower before it ever runs, runs at most every five minutes, ends after seven days unless
expires_in_days says otherwise, and a conversation has at most five that may still run. describe() puts the answer in
the words the model is given.

The tools are offered only while the plugin's config.json says scheduleTools is true (on(), from Agent Tower's token
mode and its scheduled-tasks switch); request() refuses while it is not.
"""
import json
import os
import time
import uuid

FORMAT = 1
OPS = ("create", "list", "update", "delete")
SETTING = "scheduleTools"
WAIT = 20.0
CLAIMED_WAIT = 20.0
POLL = 0.2
# The engines of the source ids the plugins name their conversations with (plan_agent.SOURCE_ID).
ENGINES = {"claude-code": "claude", "codex": "codex", "opencode": "opencode", "opencode-plus": "opencode",
           "antigravity": "antigravity"}
OFF = ("Not done: the scheduled-task tools are off. Agent Tower offers them with scheduled tasks on and its token mode "
       "at All features, or at Custom with agentTower.chat.scheduleTools on.")
UNTAKEN = ("Not done: Agent Tower's background process did not take the request within %d seconds. Scheduled tasks run in "
           "the background process, which runs while agentTower.chat.runInBackground is on.")
UNCLEAR = "Unclear whether it was done: the background process took the request but gave no answer within %d seconds."
APPROVAL = ("It does not run until the user approves it in Agent Tower's Scheduled tasks view, where they may also reject "
            "it; say so in your reply.")


def base_dir(env=None):
    env = os.environ if env is None else env
    given = env.get("AGENT_TOWER_HOST_HOME") or ""
    return os.path.abspath(given) if given else os.path.join(os.path.expanduser("~"), ".agent-tower")


def requests_dir(env=None):
    return os.path.join(base_dir(env), "schedules", "requests")


def caller_key(source_id, session):
    """The host's key for conversation `session` of `source_id`, or "" when either is not one."""
    engine = ENGINES.get(source_id or "")
    session = session if isinstance(session, str) else ""
    if not engine or not session or len(session) > 200 or any(c.isspace() or c == ":" for c in session):
        return ""
    return "%s:%s" % (engine, session.lower() if engine == "claude" else session)


def on(settings):
    """Whether the tools are offered, from plan_common.settings() of the plugin's data directory."""
    return isinstance(settings, dict) and settings.get(SETTING) is True


def _private_dir(path):
    """Makes `path`, its parent and the host's folder above them 0700 if they are not there; False when one is a link
    or not a folder."""
    for p in (os.path.dirname(os.path.dirname(path)), os.path.dirname(path), path):
        try:
            os.mkdir(p, 0o700)
        except FileExistsError:
            pass
        except OSError:
            return False
        if os.path.islink(p) or not os.path.isdir(p):
            return False
    return True


def _write(path, text):
    tmp = "%s.%d.%d.tmp" % (path, os.getpid(), int.from_bytes(os.urandom(4), "big"))
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(text)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.remove(tmp)
        except OSError:
            pass
        raise


def _answer(path):
    try:
        with open(path, encoding="utf-8") as fh:
            got = json.load(fh)
    except (OSError, ValueError):
        return None
    try:
        os.remove(path)
    except OSError:
        pass
    return got if isinstance(got, dict) else {"outcome": "", "reason": "the answer was not an object"}


def request(op, caller, call, via="tool", zone="", wait=WAIT, claimed_wait=CLAIMED_WAIT, env=None):
    """Writes the request and waits for the host's answer: a dict with "outcome" ("submitted", "changed", "listed",
    "stopped" or "refused" from the host; "untaken", "unclear" or "failed" from here) and "reason"."""
    if op not in OPS:
        return {"outcome": "refused", "reason": "there is no %r; use create, list, update or delete" % (op,)}
    if not caller:
        return {"outcome": "refused", "reason": "this was not run from a conversation Agent Tower knows"}
    if not isinstance(call, dict):
        return {"outcome": "refused", "reason": "the parameters are not an object"}
    folder = requests_dir(env)
    if not _private_dir(folder):
        return {"outcome": "failed", "reason": "%s cannot be used" % folder}
    rid = str(uuid.uuid4())
    req = {"format": FORMAT, "id": rid, "op": op, "caller": caller, "via": via, "call": call,
           "at": int(time.time() * 1000), "zone": zone or ""}
    path = os.path.join(folder, rid + ".json")
    result = os.path.join(folder, rid + ".result.json")
    try:
        _write(path, json.dumps(req, ensure_ascii=False))
    except OSError as e:
        return {"outcome": "failed", "reason": "the request could not be written (%s)" % (e.strerror or e)}
    end = time.time() + wait
    taken = None
    while True:
        got = _answer(result)
        if got is not None:
            return got
        now = time.time()
        if taken is None and not os.path.exists(path):
            taken = now
        if taken is not None and now >= taken + claimed_wait:
            return {"outcome": "unclear", "reason": UNCLEAR % claimed_wait}
        if taken is None and now >= end:
            try:
                os.remove(path)
                return {"outcome": "untaken", "reason": UNTAKEN % wait}
            except OSError:
                taken = now
                continue
        time.sleep(POLL)


def _task_line(t):
    bits = ["%s (id %s, revision %s)" % (t.get("name") or "(no name)", t.get("id"), t.get("revision"))]
    state = t.get("status") or "active"
    if t.get("approval") != "approved":
        state = "waiting for the user's approval" if state == "pending" or t.get("approval") == "pending" else "%s, %s" % (state, t.get("approval"))
    elif state == "paused" and t.get("pausedReason"):
        state = "paused: %s" % t.get("pausedReason")
    bits.append(state)
    bits.append("%s in %s" % (t.get("schedule") or "", t.get("tz") or "UTC"))
    if t.get("next"):
        bits.append("next %s" % t["next"])
    if t.get("expiresAt"):
        bits.append("ends %s" % t["expiresAt"])
    if t.get("lastRun"):
        bits.append("last run %s at %s" % (t["lastRun"].get("outcome"), t["lastRun"].get("at")))
    bits.append("made by %s" % (t.get("madeBy") or "the user"))
    return "- " + "; ".join(bits) + "\n  prompt: " + " ".join(str(t.get("prompt") or "").split())


def describe(result, op):
    """`result` of request() in the words the model is given."""
    r = result if isinstance(result, dict) else {}
    outcome, reason = str(r.get("outcome") or ""), str(r.get("reason") or "")
    if outcome == "submitted" and op == "create":
        return 'Submitted: the task "%s" (id %s). %s' % (r.get("name") or "", r.get("id") or "", APPROVAL)
    if outcome == "submitted":
        return 'Submitted: the change to "%s" (id %s) is revision %s. %s' % (r.get("name") or "", r.get("id") or "", r.get("revision"), APPROVAL)
    if outcome == "changed":
        return 'Changed: "%s" (id %s). Its schedule and prompt are as they were, so it needs no new approval.' % (r.get("name") or "", r.get("id") or "")
    if outcome == "stopped":
        return ("Stopped: the task (id %s) is paused and runs no more; it stays in the Scheduled tasks view, where the user "
                "can resume or delete it." % (r.get("id") or ""))
    if outcome == "listed":
        tasks = [t for t in r.get("tasks") or [] if isinstance(t, dict)]
        if not tasks:
            return "No scheduled task was made by this conversation or sends to it."
        return "\n".join(["Scheduled tasks made by this conversation or sending to it:"] + [_task_line(t) for t in tasks])
    if outcome == "unclear":
        return reason
    return "Not done: %s" % (reason.rstrip(".") + "." if reason else outcome or "no answer")


def succeeded(result):
    return isinstance(result, dict) and result.get("outcome") in ("submitted", "changed", "listed", "stopped")
