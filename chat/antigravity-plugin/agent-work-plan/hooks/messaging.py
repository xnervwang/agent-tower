# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: agent-tower shared/plugin/hooks/messaging.py; sync-shared.js copies it, so edit it there.

"""Messages between conversations through Agent Tower, as its docs/protocol.md describes them: the first line Agent Tower
puts before a message, the requests a conversation writes, and the messages each pair has sent in the last ten minutes.

The first line is

    Message from "<title>" (<source id>:<session id>), not from the user:

and only the whole line counts. Agent Tower's src/message-line.js keeps the same rules, and the tests check the two
against one set of examples. Both count code points and avoid regular expression classes for white space, whose members
differ between JavaScript and Python.

request_message() writes <shared folder>/messages/<key>.json and waits for <key>.result.json, which the VS Code window
or Agent Tower's conversation host that takes the request writes. message.py runs it for an agent whose commands name the conversation in their
environment; an agent's own tool can call it the same way.
"""
import json
import os
import re
import time

import plan_agent as A
from plan_common import LOCK_SUFFIX, SESSION_NAME, refused_write, write_atomic

PREFIX = 'Message from "'
MIDDLE = '" ('
SUFFIX = "), not from the user:"
MAX_TITLE = 200
MAX_ID = 200
# The longest text a message can carry: deliver() takes 20000 characters, and the first line goes before the text.
MAX_TEXT = 19000
SOURCE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
# The marks of Agent Tower's src/title-marks.js, each with an optional variation selector.
MARKS = re.compile(u"(?:\U0001F451|\U0001F6CE|\U0001F514|\U0001F4E9|\u2709|\u23F3)[\uFE0E\uFE0F]?")


def _breaks(c):
    """A control character, or one of the line and paragraph separators."""
    n = ord(c)
    return n < 0x20 or n == 0x7F or n == 0x85 or n == 0x2028 or n == 0x2029


def _usable_session(sid):
    return (isinstance(sid, str) and 0 < len(sid) <= MAX_ID and not any(_breaks(c) for c in sid)
            and sid[0] != " " and sid[-1] != " ")


def _plain(s):
    """Keeps a line break or a " in the text from ending the first line or its quoted title."""
    return "".join(" " if _breaks(c) else "'" if c == '"' else c for c in s)


def clean_title(title, session_id=""):
    s = _plain(MARKS.sub(" ", title if isinstance(title, str) else ""))
    s = re.sub(" {2,}", " ", s).strip(" ")
    s = s[:MAX_TITLE].strip(" ")
    return s or _plain(session_id if isinstance(session_id, str) else "")[:MAX_TITLE].strip(" ")


def first_line(title, source_id, session_id):
    """The first line for a message from that conversation, or "" when either id does not fit in it."""
    if not isinstance(source_id, str) or not SOURCE.match(source_id) or not _usable_session(session_id):
        return ""
    return "%s%s%s%s:%s%s" % (PREFIX, clean_title(title, session_id), MIDDLE, source_id, session_id, SUFFIX)


def compose(title, source_id, session_id, text):
    line = first_line(title, source_id, session_id)
    return "%s\n%s" % (line, text or "") if line else ""


def parse_line(line):
    if not isinstance(line, str):
        return None
    s = line[:-1] if line.endswith("\r") else line
    if not s.startswith(PREFIX) or not s.endswith(SUFFIX) or len(s) < len(PREFIX) + len(SUFFIX):
        return None
    inner = s[len(PREFIX):len(s) - len(SUFFIX)]
    cut = inner.find(MIDDLE)
    if cut < 0:
        return None
    title, rest = inner[:cut], inner[cut + len(MIDDLE):]
    colon = rest.find(":")
    if colon < 0:
        return None
    source_id, session_id = rest[:colon], rest[colon + 1:]
    if len(title) > MAX_TITLE or any(_breaks(c) or c == '"' for c in title):
        return None
    if not SOURCE.match(source_id) or not _usable_session(session_id):
        return None
    return {"title": title, "sourceId": source_id, "sessionId": session_id, "key": "%s:%s" % (source_id, session_id)}


def message_from(text):
    if not isinstance(text, str):
        return None
    end = text.find("\n")
    got = parse_line(text if end < 0 else text[:end])
    if got:
        got["body"] = "" if end < 0 else text[end + 1:]
    return got


def is_message(text):
    return message_from(text) is not None


def messages_in(text):
    if not isinstance(text, str):
        return []
    return [m for m in (parse_line(l) for l in text.split("\n")) if m]


MESSAGES_DIR = "messages"
PAIRS_FILE = "pairs.json"
FORMAT = 1
KEY = re.compile(r"^[0-9a-z]{12,40}$")
# The window that takes a request checks with the sender's extension that this conversation made it (up to about 10
# seconds), then hands the message over, which settles within about 40 seconds.
MESSAGE_WAIT = 15.0
MESSAGE_CLAIMED_WAIT = 50.0
# How long a request may wait to be taken while an Agent Tower window or its conversation host runs: one that is busy
# for a while, as on a machine that stalls, still takes it. The whole wait stays within MESSAGE_WAIT +
# MESSAGE_CLAIMED_WAIT. Agent Tower's src/messages.js LATE_MS, after which a window drops a request, is longer.
MESSAGE_LIVE_WAIT = 45.0
MESSAGE_POLL = 0.2
# Agent Tower's src/attention.js: a window rewrites attention/<window>.json at least every 20 seconds, and a file older
# than STALE_MS is a window that has gone.
ATTENTION_DIR = "attention"
ATTENTION_STALE = 60.0
# Agent Tower's src/agent-host/owner.js: the folder of the records the conversation host of each machine keeps while it
# takes the requests, one <machine>.json for each machine sharing this home folder (proc_alive.machine_name()).
HOST_DIR = "host-modules"


def shared_home():
    return os.environ.get("AGENT_WORK_PLAN_HOME") or os.path.join(os.path.expanduser("~"), ".agent-work-plan")


def messages_dir(home=None):
    return os.path.join(home or shared_home(), MESSAGES_DIR)


def _read_json(path):
    try:
        with open(path, encoding="utf-8") as fh:
            got = json.load(fh)
    except (OSError, ValueError):
        return None
    return got if isinstance(got, dict) else None


def host_record(home=None):
    """The file of this machine's conversation host record, or None when this machine cannot be named here."""
    try:
        from proc_alive import machine_name
    except ImportError:
        return None
    return os.path.join(home or shared_home(), HOST_DIR, machine_name() + ".json")


def taker_runs(home=None, now=None):
    """Whether something that takes requests runs here: an Agent Tower window, whose attention file was rewritten in
    the last ATTENTION_STALE seconds, or Agent Tower's conversation host, whose record (this machine's, host_record())
    names a live process. A host record with the pid domain of another machine sharing this home folder (its "domain")
    names a process that cannot be checked here, and that host is not one that runs here."""
    base = home or shared_home()
    now_ms = (time.time() if now is None else now) * 1000
    folder = os.path.join(base, ATTENTION_DIR)
    try:
        names = os.listdir(folder)
    except OSError:
        names = []
    for name in names:
        got = _read_json(os.path.join(folder, name)) if name.endswith(".json") else None
        at = got.get("at") if got else None
        if isinstance(at, (int, float)) and not isinstance(at, bool) and now_ms - at < ATTENTION_STALE * 1000:
            return True
    record = host_record(base)
    host = _read_json(record) if record else None
    pid = host.get("pid") if host and host.get("by") == "host" else None
    if not isinstance(pid, int) or isinstance(pid, bool) or pid <= 0:
        return False
    try:
        from proc_alive import alive, here
    except ImportError:
        return False
    return here(host.get("domain")) and alive(pid)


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
    got = got if isinstance(got, dict) else {}
    got["outcome"] = str(got.get("outcome") or "failed")
    got["reason"] = str(got.get("reason") or "")
    return got


def request_message(kind, session_id, to="", text="", home=None, via="command", wait=MESSAGE_WAIT,
                    claimed_wait=MESSAGE_CLAIMED_WAIT, live_wait=MESSAGE_LIVE_WAIT):
    """Asks Agent Tower to send `text` from conversation `session_id` to conversation `to` ("<source id>:<session id>"),
    with `kind` "send", or to list the conversations it can reach, with `kind` "list".

    Returns a dict with "outcome" and "reason". For "send", a window answers with one of "submitted", "drafted",
    "notReceived" and "uncertain" as deliver() gives them, "native" when the two conversations share a channel of their
    own (with "channel" and "instruction", the way to send there), or "refused" (the request was not taken further, as
    when the pair has reached its limit); for "list", "listed" with "conversations". Before any request is written, a
    request that cannot be made is "refused". It is "untaken" when neither a window nor Agent Tower's conversation host
    took the request within `wait` seconds, or within `live_wait` while one of them runs (taker_runs()), which withdraws
    it, and "unclear" when one took it and gave no answer within `claimed_wait` seconds of taking it; all in all it
    waits at most `wait` + `claimed_wait` seconds. "failed" means the request could not be written.
    """
    def refused(why):
        return {"outcome": "refused", "reason": why}
    if kind not in ("send", "list"):
        return refused("%r is not a kind of request" % (kind,))
    if not isinstance(session_id, str) or not SESSION_NAME.match(session_id):
        return refused("%r is not a %s conversation id" % (session_id, A.AGENT))
    asking = {"format": FORMAT, "kind": kind, "from": {"sourceId": A.SOURCE_ID, "sessionId": session_id}, "via": via}
    # The machine this runs on is the sender's: Agent Tower's src/messages.js leaves a request to the windows and the
    # conversation host of that machine for a while, on a home folder several machines share.
    try:
        from proc_alive import pid_domain
        asking["domain"] = pid_domain()
    except ImportError:
        pass
    if kind == "send":
        target = to.strip() if isinstance(to, str) else ""
        if ":" not in target:
            return refused("give the conversation to send to as <source id>:<session id>, the key the list gives")
        body = text if isinstance(text, str) else ""
        if not body.strip():
            return refused("the message is empty")
        if len(body) > MAX_TEXT:
            return refused("the message is %d characters long; at most %d fit" % (len(body), MAX_TEXT))
        asking.update({"to": target, "text": body})
    folder = messages_dir(home)
    key = "%x%s" % (int(time.time() * 1000), os.urandom(6).hex())
    asking.update({"key": key, "at": int(time.time() * 1000)})
    request = os.path.join(folder, key + ".json")
    answer = os.path.join(folder, key + ".result.json")
    try:
        os.makedirs(folder, mode=0o700, exist_ok=True)
        write_atomic(request, json.dumps(asking, ensure_ascii=False))
    except OSError as e:
        return {"outcome": "failed", "reason": "the request could not be written (%s)" % e, "why": refused_write(e)}
    start = time.time()
    limit = start + wait + claimed_wait
    taken_at = None
    # Whether a window or the conversation host runs, read once the first wait is over.
    runs = None
    while True:
        got = _answer(answer)
        if got:
            return got
        now = time.time()
        if taken_at is None and not os.path.exists(request):
            taken_at = now
        if taken_at is not None:
            until = min(taken_at + claimed_wait, max(limit, taken_at))
            if now >= until:
                return {"outcome": "unclear", "reason": "a VS Code window took the request but gave no answer within %d "
                                                        "seconds" % int(round(until - taken_at))}
        elif now >= start + wait:
            if runs is None:
                runs = taker_runs(home, now)
            if runs and now < start + min(max(live_wait, wait), wait + claimed_wait):
                time.sleep(MESSAGE_POLL)
                continue
            withdrawn = os.path.join(folder, key + ".withdrawn")
            try:
                os.rename(request, withdrawn)
            except OSError:
                taken_at = now
                continue
            try:
                os.remove(withdrawn)
            except OSError:
                pass
            waited = min(max(live_wait, wait), wait + claimed_wait) if runs else wait
            return {"outcome": "untaken", "reason": "neither a VS Code window nor Agent Tower's conversation host took the "
                                                    "request within %d seconds" % int(round(waited))}
        time.sleep(MESSAGE_POLL)


"""<shared folder>/messages/pairs.json, written whole under the lock <pairs.json>.lock (a directory, as plan_lock makes
one), by Agent Tower for its own channel and by steward-send-guard.py for Claude Code's SendMessage:

  {"format": 2, "max": N, "pairs": [{"a": KEY, "b": KEY, "sent": [TIME], "notice": {"at", "n", "until", "from", "titles"}}]}

`max` is the agentTower.messages.maxPerTenMinutes setting, which a window writes when it starts taking requests and when
the setting changes; 0 is no limit. A pair is the two keys in either order; `sent` holds the times of the pair's
messages in the last ten minutes, and `notice` is the record of its first refusal in that time, which Agent Tower's
supervisors read to tell the lead of either conversation (src/supervisors/notices.js). Times are epoch milliseconds. A
file of another format reads as empty.
"""
PAIRS_FORMAT = 2
DEFAULT_MAX = 30
MAX_LIMIT = 1000
WINDOW = 10 * 60 * 1000
PAIRS_LOCK_STALE = 10.0
PAIRS_LOCK_WAIT = 2.0
MAX_PAIRS = 1000
MAX_TITLE = 200


def _pairs_path(home=None):
    return os.path.join(messages_dir(home), PAIRS_FILE)


def _time(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and v >= 0 else 0


def _notice(v):
    if not isinstance(v, dict) or not _time(v.get("at")) > 0:
        return None
    titles = v.get("titles") if isinstance(v.get("titles"), dict) else {}
    return {"at": _time(v.get("at")), "n": _time(v.get("n")), "until": _time(v.get("until")),
            "from": v.get("from") if isinstance(v.get("from"), str) else "",
            "titles": dict((k, t[:MAX_TITLE]) for k, t in titles.items() if isinstance(t, str))}


def read_pairs(home=None):
    """{"max", "pairs"} from the file, with "max" DEFAULT_MAX when the file gives no limit."""
    try:
        with open(_pairs_path(home), encoding="utf-8") as fh:
            d = json.load(fh)
    except (OSError, ValueError):
        d = {}
    d = d if isinstance(d, dict) and d.get("format") == PAIRS_FORMAT else {}
    limit = d.get("max")
    limit = limit if isinstance(limit, int) and not isinstance(limit, bool) and 0 <= limit <= MAX_LIMIT else DEFAULT_MAX
    pairs = []
    for p in d.get("pairs") if isinstance(d.get("pairs"), list) else []:
        if isinstance(p, dict) and isinstance(p.get("a"), str) and isinstance(p.get("b"), str):
            sent = sorted(t for t in (_time(x) for x in (p.get("sent") if isinstance(p.get("sent"), list) else [])) if t > 0)
            pairs.append({"a": p["a"], "b": p["b"], "sent": sent[-MAX_LIMIT:], "notice": _notice(p.get("notice"))})
    return {"max": limit, "pairs": pairs}


def _lock(home=None):
    """Takes the lock; True when held. A lock older than PAIRS_LOCK_STALE was left by a process that died."""
    lock = _pairs_path(home) + LOCK_SUFFIX
    end = time.time() + PAIRS_LOCK_WAIT
    while True:
        try:
            os.makedirs(os.path.dirname(lock), mode=0o700, exist_ok=True)
            os.mkdir(lock)
            return True
        except FileExistsError:
            try:
                if time.time() - os.stat(lock).st_mtime > PAIRS_LOCK_STALE:
                    os.rmdir(lock)
                    continue
            except OSError:
                pass
        except OSError:
            return False
        if time.time() >= end:
            return False
        time.sleep(0.02)


def _unlock(home=None):
    try:
        os.rmdir(_pairs_path(home) + LOCK_SUFFIX)
    except OSError:
        pass


def _current(pairs, now):
    """The pairs as of `now`, with the same pruning as Agent Tower's src/messages.js current()."""
    out = []
    for p in pairs:
        sent = [t for t in p["sent"] if now - t < WINDOW]
        notice = p["notice"] if p["notice"] and now - p["notice"]["at"] < WINDOW else None
        if sent or notice:
            out.append({"a": p["a"], "b": p["b"], "sent": sent, "notice": notice})

    def last(p):
        return max(p["sent"][-1] if p["sent"] else 0, p["notice"]["at"] if p["notice"] else 0)
    return sorted(out, key=last)[-MAX_PAIRS:]


def count_message(a, b, now_ms=None, home=None, titles=None):
    """Counts one message from the conversation keyed `a` to the one keyed `b`, unless the two have sent each other the
    limit in the last ten minutes. `titles` gives the two conversations' titles by key, for the refusal record.

    Returns (counted, n, limit, retry_at). For a refused message, `retry_at` is when the earliest message that keeps the
    pair at its limit turns ten minutes old; otherwise it is None."""
    now = int(time.time() * 1000) if now_ms is None else now_ms
    titles = titles if isinstance(titles, dict) else {}
    held = _lock(home)
    try:
        d = read_pairs(home)
        pairs = _current(d["pairs"], now)
        entry = next((p for p in pairs if {p["a"], p["b"]} == {a, b}), None)
        if entry is None:
            entry = {"a": a, "b": b, "sent": [], "notice": None}
            pairs.append(entry)
        n = len(entry["sent"])
        if d["max"] > 0 and n >= d["max"]:
            retry_at = entry["sent"][n - d["max"]] + WINDOW
            if not entry["notice"]:
                entry["notice"] = {"at": now, "n": n, "until": retry_at, "from": a,
                                   "titles": dict((k, str(titles.get(k) or "")[:MAX_TITLE]) for k in (a, b))}
                _write_pairs(home, d["max"], pairs)
            return False, n, d["max"], retry_at
        entry["sent"] = sorted(entry["sent"] + [now])[-MAX_LIMIT:]
        _write_pairs(home, d["max"], pairs)
        return True, len(entry["sent"]), d["max"], None
    finally:
        if held:
            _unlock(home)


def _write_pairs(home, limit, pairs):
    try:
        write_atomic(_pairs_path(home), json.dumps({"format": PAIRS_FORMAT, "max": limit, "pairs": pairs}))
    except OSError:
        pass


def wait_words(ms):
    """How long until `ms` from now, in the same words as Agent Tower's src/messages.js waitWords()."""
    s = max(1, -(-int(ms) // 1000))
    if s < 60:
        return "in %d second%s" % (s, "" if s == 1 else "s")
    m = -(-s // 60)
    return "in about %d minute%s" % (m, "" if m == 1 else "s")


def limit_reason(n, limit, other, wait_ms):
    return ("this conversation and \"%s\" have sent each other %d message%s in the last 10 minutes, the most the "
            "agentTower.messages.maxPerTenMinutes setting allows (now %d). They can message each other again %s"
            % (other, n, "" if n == 1 else "s", limit, wait_words(wait_ms)))


"""The text a conversation gets back for its request: message.py prints it, and an agent's own tool can return it."""


def _quote(s):
    return '"%s"' % s


def describe(result, how):
    outcome, reason = result.get("outcome"), result.get("reason") or ""
    title = result.get("title") or result.get("to") or "the conversation"
    key = result.get("to") or ""
    who = "%s (%s)" % (_quote(title), key) if key else _quote(title)
    count = result.get("count")
    limit = result.get("max")
    in_row = (" That is message %d of the %d the two conversations may send each other in 10 minutes." % (count, limit)
              if isinstance(count, int) and isinstance(limit, int) and count > 0 and limit > 0 else "")
    if outcome == "listed":
        return _listing(result, how)
    if outcome == "submitted":
        return "Sent: %s has the message.%s" % (who, in_row)
    if outcome == "drafted":
        return ("Not sent yet: the message is in the input box of %s, and its user decides whether to send it.%s"
                % (who, in_row))
    if outcome == "native":
        return "Not sent: %s is reached on %s, not through Agent Tower. %s" % (who, result.get("channel") or "its own channel",
                                                                             result.get("instruction") or "")
    if outcome == "uncertain":
        return ("Unclear whether %s got the message: %s. Do not send it again; check with the user if it matters."
                % (who, reason or "no outcome came back in time"))
    if outcome == "untaken":
        return ("Not sent: %s. A message needs a VS Code window running Agent Tower and the extension this conversation "
                "runs in (Agent Tower itself for a conversation in its chat page), or Agent Tower's conversation host "
                "running this conversation in the background." % reason)
    if outcome == "unclear":
        return "Unclear whether it was sent: %s. Do not send it again." % reason
    return "Not sent: %s.%s" % (reason or "the request failed", result.get("why") or "")


def _listing(result, how):
    found = [c for c in result.get("conversations") or [] if isinstance(c, dict) and c.get("key")]
    if not found:
        return "No other conversation on this machine can be messaged now."
    lines = ["Other conversations on this machine (%d):" % len(found)]
    for c in found:
        head = "- %s (%s), %s" % (_quote(c.get("title") or c["key"]), c["key"], c.get("agent") or "another agent")
        channel = c.get("channel") or ""
        if channel == "agent-tower":
            if c.get("open"):
                where = "open in a VS Code window"
            elif c.get("background"):
                where = "running in Agent Tower's background process, not open in a VS Code window"
            else:
                where = "not seen open in a VS Code window, so a message may not reach it"
            lines.append("%s, %s: send with %s" % (head, where, how % c["key"]))
        elif channel:
            lines.append("%s: %s" % (head, c.get("instruction") or "send on %s" % channel))
        else:
            lines.append("%s: cannot be messaged (%s)" % (head, c.get("reason") or "no way to reach it"))
    limit = result.get("max")
    if isinstance(limit, int) and limit > 0:
        # A blank line keeps the closing note out of the last item when a page renders the list as Markdown.
        lines.append("")
        lines.append("Two conversations may send each other at most %d messages in any 10 minutes." % limit)
    return "\n".join(lines)
