# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: agent-tower shared/plugin/claude/steward_table.py; sync-shared.js copies it, so edit it there.

"""The stewards table: stewards.json in Agent Tower's supervisors folder, read with the same rules the extension uses
(settle in src/stewards.js, leadOf in src/steward-leads.js), so that a table written by an older build reads the same
here. These hooks only read it; every write is a VS Code window's, under the table's lock.

Several stewards can manage the same conversation, but a steward is never on a list. An entry's "ticked" is the part
of its list ticked by hand rather than added by "all"; it is written only for a steward with "all" on. "title" is the
steward's own title, and "newSince", "newSkip" and "newBefore" belong to its "New conversations" switch. "since" gives
when the steward started managing each conversation, and "allSince" when "All, including new ones" was turned on.
"allSkip" lists the conversations a steward with "all" on does not manage, because the user moved them to another
steward (steward-relay.py --transfer); it is written only with "all" on. "byNew" lists the conversations its "New
conversations" switch added and that the user has not ticked, unticked or moved since. The steward may move only these
to another steward without the user's request (steward-relay.py --transfer --auto).

Of the stewards that manage a conversation, one is its lead, the only one that may act on it; the others observe it.
Version 4 keeps the leads beside the stewards: "leads" maps a key to { lead, term, at, why, was, pending, tell }, where
"term" goes up by one at every change of lead, "pending" is a hand-over under way and "tell" a note the conversation
has not been shown yet. "tickets" holds the take-over questions a steward asked: "<steward> <key>" -> { at, term }. A
table without "leads", as version 3 writes it, has no lead for any conversation until a window assigns them.

A conversation is a key: a Claude Code session id in lower case, or "<source id>:<session id>" for another agent's
conversation, whose session id keeps its case (src/steward-keys.js, the same pattern). Version 5 lets a steward be
another agent's conversation too: a key of "stewards", the lead, "was", "pending.to" and "tell.from" of a lead entry,
and the steward of a ticket may each be either form. A version 4 table, which names only Claude Code stewards, reads as
it always did. "paths" gives the plan file of each other agent's conversation, as the panel recorded it when the
conversation was ticked; these hooks cannot ask Agent Tower where it is. A table Agent Tower writes has a path for each
Claude Code conversation too (plan_path()).

A Windows file name cannot hold a colon, so a file kept for a conversation or a steward is named by file_name(key): a
bare id as it is, and any other key with its colon made "__". A source id has no underscore, so the first "__" is
where the two parts meet; no key is ever read back from a file name.

These modules are copied into every agent's plugin (the scripts of every agent call the supervisor functions too), so
a Claude Code session id is matched here by a pattern of its own rather than by the agent's plan_agent.py, and the
table is read from the same folder (claude_data_dir(), supervisors_dir()) wherever the caller runs: Agent Tower's
supervisors folder.
"""
import json
import os
import re
import time

import claude_data
from plan_path import LOCK_SUFFIX, listed
from proc_alive import alive, here
import source_ids
import supervisor_line

STEWARDS_FILE = "stewards.json"
WINDOWS_DIR = "windows"
# Agent Tower rewrites a window's entry while the window is open (shared/host/window-entries.js).
WINDOW_STALE_SECONDS = 120
MAX_MANAGED = 1000
MAX_NAME = 200
CLAUDE = "claude-code"
# Who takes a supervisor's request, in the words of an answer that says nothing took it: `%s` is the conversation whose
# window takes it when the windows carry requests out.
CARRIED_BY = ("Agent Tower's background process carries out such requests only while "
              "agentTower.chat.runInBackground is on and every conversation on this machine belongs to Agent Tower's own "
              "chat pages; otherwise a VS Code window that shows %s carries them out, so it has to be open in a VS Code window")
KEY = re.compile(r"^([a-z0-9][a-z0-9-]{0,63}):([A-Za-z0-9][A-Za-z0-9_-]{0,199})$")
# OpenCode's conversations carry either of its two ids, "opencode" or the earlier "opencode-plus" (source_ids.py).
OTHER_SOURCES = source_ids.OPENCODE_IDS + ("codex", "antigravity")
# Antigravity is not here though builds that wrote version 5 tables did not know it: they keep its keys when they write
# the table, so "all" in a version 5 table covers its conversations.
NEW_IN_5 = ("codex",)
LABELS = dict({k: "OpenCode" for k in source_ids.OPENCODE_IDS}, codex="Codex", antigravity="Antigravity",
              **{CLAUDE: "Claude Code"})
# The other agents whose session ids have a Claude Code session id's shape, so that one given bare may name theirs.
SAME_SHAPE = ("codex", "antigravity")
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
# A Claude Code session id as Claude Code's plan_agent.SESSION_ID matches it.
CLAUDE_ID = re.compile(r"^[0-9A-Fa-f][0-9A-Fa-f-]{7,}$")
# OpenCode's own session ids start with "ses_", so one given alone names an OpenCode conversation.
OPENCODE_SESSION = re.compile(r"^ses_[A-Za-z0-9]{8,195}$")
WHY = ("first", "opened", "new", "migrated", "takeover", "panel", "dead", "dropped", "archived", "none", "handover")
TELL_KINDS = ("handover", "intro", "farewell")
MAX_TELL = 4000
TICKET_SECONDS = 30 * 60


def claude_data_dir():
    """The folder of stewards.json and the relay folder: Agent Tower's supervisors folder (claude_data.supervisors())."""
    return claude_data.supervisors()


def supervisors_dir(data=None):
    """claude_data.supervisors(data): the folder of the table, given `data`, the plugin data folder a Claude Code
    script was given."""
    return claude_data.supervisors(data)


def claude_plans(data=None):
    """claude_data.claude_plans(data): the folder of Claude Code's plans."""
    return claude_data.claude_plans(data)


def plan_path(table, key, plans):
    """The plan file of conversation `key`: where the table recorded it, else for a Claude Code conversation its plan in
    `plans`, the folder of Claude Code's plans; "" for another agent's conversation the table has no path for. Agent
    Tower records the path of every conversation it puts on a list."""
    k = managed_id(key)
    if not k:
        return ""
    found = next((t["paths"][k] for t in (table or {}).values() if t.get("paths", {}).get(k)), "")
    if found or is_other(k):
        return found
    return os.path.join(plans, k + ".json")


def parse(key):
    """(source id, session id) of a key, or None."""
    if not isinstance(key, str):
        return None
    if CLAUDE_ID.match(key):
        return CLAUDE, key.lower()
    if OPENCODE_SESSION.match(key):
        return source_ids.canonical_source(source_ids.OPENCODE), key
    m = KEY.match(key)
    return (source_ids.canonical_source(m.group(1)), m.group(2)) if m else None


def is_other(key):
    p = parse(key)
    return bool(p) and p[0] != CLAUDE


def allowed(key):
    p = parse(key)
    return bool(p) and p[0] in OTHER_SOURCES


# The other agents whose supervisors ask with steward-relay.py from a shell tool, as Claude Code's do, and have no
# supervise_* tools (src/supervisors/keys.js SCRIPT_SOURCES).
SCRIPT_SOURCES = ("antigravity",)


def uses_tools(key):
    """Whether supervisor `key` asks with the supervise_* tools: another agent's, other than those of SCRIPT_SOURCES
    (src/supervisors/keys.js usesTools)."""
    p = parse(key)
    return bool(p) and p[0] != CLAUDE and p[0] not in SCRIPT_SOURCES


def managed_id(x):
    p = parse(x)
    if not p:
        return ""
    if p[0] == CLAUDE:
        return p[1].lower() if CLAUDE_ID.match(p[1]) else ""
    return "%s:%s" % p


def key_for(table, steward, given):
    """(key, why) for the conversation a supervisor named with `given`: managed_id(given), except that a bare id of a
    Claude Code session id's shape that the table knows for `steward` only as a conversation of one agent of SAME_SHAPE
    (codex:<id> or antigravity:<id> on its list, or among the titles or plan paths kept for it) gives that key, since
    Codex's thread ids and Antigravity's session ids have the same shape. When the table knows the id more than one way,
    `key` is "" and `why` says how to name each of the other agents' ones; otherwise `why` is ""."""
    key = managed_id(given)
    if not key or is_other(key) or ":" in given:
        return key, ""
    t = (table or {}).get(_k(steward)) or {}
    def known(k):
        return k in t.get("manages", []) or k in (t.get("names") or {}) or k in (t.get("paths") or {})
    others = [k for k in ("%s:%s" % (source, key) for source in SAME_SHAPE) if known(k)]
    if not others:
        return key, ""
    ways = (["a Claude Code conversation"] if known(key) else []) + others
    if len(ways) == 1:
        return others[0], ""
    said = "both as %s and as %s" % tuple(ways) if len(ways) == 2 else "as %s and as %s" % (", as ".join(ways[:-1]), ways[-1])
    return "", "%s is on your list %s; name %s" % (given, said, " and ".join("the %s one %s" % (label_of(k), k) for k in others))


def file_name(key):
    k = managed_id(key)
    return k.replace(":", "__") if k else ""


def kept_path(directory, key, suffix):
    """The path of the file kept for `key`: in `directory`, named by file_name() and `suffix`. A file named with the
    other of OpenCode's ids (source_ids.file_names()), written before OpenCode moved to the id in use or by
    an older build, is renamed to the path above on the first lookup, unless a file is already there. If the rename
    fails, the file's present path is given."""
    name = file_name(key)
    path = os.path.join(directory, name + suffix)
    for other in source_ids.file_names(name)[1:]:
        was = os.path.join(directory, other + suffix)
        if not os.path.exists(path) and os.path.exists(was):
            try:
                os.replace(was, path)
            except OSError:
                return path if os.path.exists(path) else was
    return path


def label_of(key):
    p = parse(key)
    return LABELS.get(p[0], p[0]) if p else ""


def plan_file_ok(key, path):
    p = parse(key)
    return bool(p) and isinstance(path, str) and os.path.isabs(path) and os.path.basename(path) == p[1] + ".json"


def _ids(value, not_):
    out = []
    for x in listed(value):
        x = managed_id(x)
        if x and x != not_ and x not in out:
            out.append(x)
    return out[:MAX_MANAGED]


def keyed(d, norm=None):
    """`d` with each key replaced by `norm(key)` (managed_id by default); keys it maps to nothing are dropped."""
    norm = norm or managed_id
    out = {}
    for k, v in (d.items() if isinstance(d, dict) else []):
        n = norm(k)
        if n and (n not in out or k == n):
            out[n] = v
    return out


def _when(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf") else 0


def _positive(v):
    """`v` when it is a number above 0, else 0 (num in src/steward-leads.js)."""
    w = _when(v)
    return w if w > 0 else 0


def steward_key(v):
    """A steward's key as the table names it: a Claude Code session id (a UUID) in lower case, or another agent's
    "<source id>:<session id>" as it is; "" for anything else."""
    if not isinstance(v, str):
        return ""
    if UUID.match(v.lower()):
        return v.lower()
    m = KEY.match(v)
    if not m:
        return ""
    if m.group(1) == CLAUDE:
        return m.group(2).lower() if UUID.match(m.group(2).lower()) else ""
    return source_ids.canonical_key(v)



def entries_of(data):
    """The entries of a parsed file, with `ticked` None when it is not written."""
    found = data.get("stewards") if isinstance(data, dict) else None
    out = {}
    stewards = keyed(found, lambda key: key.lower() if isinstance(key, str) and CLAUDE_ID.match(key) else steward_key(key))
    for sid, v in stewards.items():
        if not isinstance(v, dict):
            continue
        manages = _ids(v.get("manages"), sid)
        given = keyed(v.get("names"))
        names = {m: given[m][:MAX_NAME] for m in manages if isinstance(given.get(m), str)}
        files = keyed(v.get("paths"))
        paths = {m: files[m] for m in manages if plan_file_ok(m, files.get(m))}
        since = v.get("newSince") if _when(v.get("newSince")) > 0 else 0
        began = keyed(v.get("since"))
        out[sid] = {"manages": manages, "ticked": _ids(v.get("ticked"), sid) if isinstance(v.get("ticked"), list) else None,
                    "names": names, "paths": paths,
                    "since": {m: _positive(began.get(m)) for m in manages if _positive(began.get(m))},
                    "allSince": _positive(v.get("allSince")), "at": _when(v.get("at")), "all": v.get("all") is True,
                    "allSkip": _ids(v.get("allSkip"), sid) if v.get("all") is True else [],
                    "title": v["title"][:MAX_NAME] if isinstance(v.get("title"), str) else "",
                    "newSince": since, "newSkip": _ids(v.get("newSkip"), sid) if since else [],
                    "newBefore": _ids(v.get("newBefore"), sid) if since else [],
                    "byNew": [m for m in _ids(v.get("byNew"), sid) if m in manages]}
    return out


def leads_of(data):
    """The "leads" of a parsed file, each entry checked by the rules of leadsOf in src/steward-leads.js."""
    found = data.get("leads") if isinstance(data, dict) else None
    out = {}
    for key, v in keyed(found).items():
        if not isinstance(v, dict):
            continue
        e = {"lead": steward_key(v.get("lead")), "term": int(_positive(v.get("term"))), "at": _positive(v.get("at")),
             "why": v.get("why") if v.get("why") in WHY else "first", "was": steward_key(v.get("was"))}
        p = v.get("pending")
        if isinstance(p, dict) and steward_key(p.get("to")):
            e["pending"] = {"to": steward_key(p["to"]), "at": _positive(p.get("at")),
                            "by": "panel" if p.get("by") == "panel" else "consent"}
        t = v.get("tell")
        if isinstance(t, dict) and t.get("kind") in TELL_KINDS and isinstance(t.get("text"), str):
            e["tell"] = {"kind": t["kind"], "from": steward_key(t.get("from")), "text": t["text"][:MAX_TELL],
                         "at": _positive(t.get("at"))}
        out[key] = e
    return out


def tickets_of(data):
    """"<steward> <key>" -> {at, term} for each take-over question in a parsed file."""
    found = data.get("tickets") if isinstance(data, dict) else None
    out = {}

    def norm(k):
        parts = str(k).split(" ")
        s, key = steward_key(parts[0]), managed_id(parts[1]) if len(parts) > 1 else ""
        return s + " " + key if s and key else ""
    for k, v in keyed(found, norm).items():
        if isinstance(v, dict):
            out[k] = {"at": _positive(v.get("at")), "term": int(_positive(v.get("term")))}
    return out


class Table(dict):
    """The settled stewards, steward id -> entry, and the file's leads, tickets and version."""

    def __init__(self, stewards=None, leads=None, tickets=None, version=0):
        dict.__init__(self, stewards or {})
        self.leads = leads or {}
        self.tickets = tickets or {}
        self.version = version


def _k(key):
    """`key` as the table holds it when it names an OpenCode conversation with either id; any other key as given, since
    callers pass keys from managed_id() or steward_key()."""
    return source_ids.canonical_key(key)


def by_new(table, sid):
    """Steward `sid`'s "byNew" list (see the top of this file)."""
    e = table.get(_k(sid)) if table else None
    return list(e.get("byNew") or []) if e else []


def is_steward(e):
    return bool(e) and (bool(e["manages"]) or e["all"] or e["newSince"] > 0)


def settle(entries):
    """Apply the rules to `entries`, oldest entry first. Each entry keeps the conversations it manages that are not
    stewards yet. An entry that keeps anything, or has a switch on, is a steward, so it is taken off every list it was
    on."""
    order = sorted(entries, key=lambda s: (entries[s]["at"], s))
    out = {}

    def drop(h, c):
        t = out[h]
        t["manages"] = [x for x in t["manages"] if x != c]
        t["ticked"] = [x for x in t["ticked"] if x != c]
        t["names"].pop(c, None)
        t["paths"].pop(c, None)
        t.get("since", {}).pop(c, None)
        t["byNew"] = [x for x in t.get("byNew", []) if x != c]
        if not is_steward(t):
            del out[h]

    for sid in order:
        e = entries[sid]
        mine = set((e["ticked"] or []) if e["all"] else e["manages"])
        kept = [c for c in e["manages"] if c != sid and c not in out]
        since = e.get("newSince") or 0
        t = {"manages": kept, "ticked": [c for c in kept if c in mine],
             "names": {c: e["names"][c] for c in kept if c in e["names"]},
             "paths": {c: e["paths"][c] for c in kept if c in e.get("paths", {})},
             "since": {c: e["since"][c] for c in kept if c in e.get("since", {})}, "allSince": e.get("allSince") or 0,
             "at": e["at"], "all": e["all"], "allSkip": [c for c in e.get("allSkip") or [] if c not in kept] if e["all"] else [],
             "title": e.get("title") or "", "newSince": since,
             "newSkip": list(e.get("newSkip") or []) if since else [], "newBefore": list(e.get("newBefore") or []) if since else [],
             "byNew": [c for c in e.get("byNew") or [] if c in kept]}
        if not is_steward(t):
            continue
        for h in list(out):
            if sid in out[h]["manages"]:
                drop(h, sid)
        out[sid] = t
    return out


# How long a read waits for a window that is writing stewards.json.
READ_WAIT_SECONDS = 0.2


def read_whole(path):
    """Parse `path` as JSON; None when it is missing or does not parse. On Windows a read can fail, or find no file at all, at the moment
    a window renames the new file over the old one, and the window holds the lock directory <path>.lock all through it
    (src/supervisors/lock.js in Agent Tower); so a read that fails is tried again while the lock is there, for up to
    READ_WAIT_SECONDS, and once more after it goes."""
    until = time.monotonic() + READ_WAIT_SECONDS
    free = 0
    while True:
        try:
            with open(path, encoding="utf-8") as fh:
                return json.load(fh)
        except (OSError, ValueError):
            pass
        if os.path.isdir(path + LOCK_SUFFIX):
            free = 0
            if time.monotonic() >= until:
                return None
            time.sleep(0.002)
        else:
            free += 1
            if free > 1:
                return None


def read(directory):
    """The settled table, a Table: steward id -> {manages, ticked, names, paths, since, at, all, ...}, with the leads and
    tickets beside it; empty when there is no readable file."""
    data = read_whole(os.path.join(directory, STEWARDS_FILE))
    if data is None:
        return Table()
    version = data.get("version") if isinstance(data, dict) else 0
    return Table(settle(entries_of(data)), leads_of(data), tickets_of(data),
                 version if isinstance(version, int) and not isinstance(version, bool) else 0)


def manages(table, steward, sid):
    """Whether `steward` manages `sid`: `sid` is on its list, or `steward` has "all" on and `sid` is neither a steward nor
    one it was moved away from."""
    steward, sid = _k(steward), _k(sid)
    t = table.get(steward)
    if not t:
        return False
    if sid in t["manages"]:
        return True
    # A table older than version 5 comes from a build that knew no Codex conversations, so its "all" leaves them out.
    p = parse(sid)
    if p and p[0] in NEW_IN_5 and getattr(table, "version", 5) < 5:
        return False
    return t["all"] and sid != steward and sid not in table and sid not in t.get("allSkip", [])


def stewards_of(table, sid):
    """The stewards that manage `sid`, in table order (stewardsOf in src/stewards.js)."""
    sid = _k(sid)
    if not isinstance(sid, str) or not sid or sid in table:
        return []
    if is_other(sid) and not allowed(sid):
        return []
    return [s for s in table if manages(table, s, sid)]


def open_windows(directory):
    """The open windows' entries, as Agent Tower writes them: name, folders and the conversations shown. An entry is
    open while it was rewritten in the last WINDOW_STALE_SECONDS and, when it is this machine's, its process runs: an
    entry with the pid domain of another machine sharing this home folder (its "domain") names a pid that cannot be
    checked here, so its time alone decides."""
    out = []
    folder = os.path.join(directory, WINDOWS_DIR)
    try:
        names = sorted(os.listdir(folder))
    except OSError:
        return out
    now = time.time() * 1000
    for name in names:
        if not name.endswith(".json"):
            continue
        try:
            with open(os.path.join(folder, name), encoding="utf-8") as fh:
                w = json.load(fh)
        except (OSError, ValueError):
            continue
        if not isinstance(w, dict) or not now - w.get("at", 0) < WINDOW_STALE_SECONDS * 1000 \
                or (here(w.get("domain")) and not alive(w.get("pid"))):
            continue
        out.append(w)
    return out


def shown(found, sid):
    """True when a window in `found` shows `sid`."""
    return any(str(sid).lower() in [str(s).lower() for s in listed(w.get("sessions"))] for w in found)


def on_list(table, steward, key):
    """Whether `key` is on the list of `steward`. A steward with "all" on has every conversation a window shows on its
    list, so unlike manages() this has no shortcut for it: src/steward-leads.js decides leads by the lists alone."""
    t = table.get(_k(steward))
    return bool(t) and _k(key) in t["manages"]


def lead_entry(table, key):
    """The table's entry for `key` under "leads", or None."""
    return getattr(table, "leads", {}).get(_k(key))


def lead_of(table, key):
    """The lead of `key`, or "": the steward its entry names, if that steward has `key` on its list and `key` is not a
    steward itself (leadOf in src/steward-leads.js). A window assigns a lead where this gives ""."""
    key = _k(key)
    e = lead_entry(table, key)
    if not e or not e["lead"] or key in table:
        return ""
    return e["lead"] if on_list(table, e["lead"], key) else ""


def role_of(table, steward, key):
    """"lead" or "observer" for a steward with `key` on its list, else ""."""
    if not on_list(table, steward, key):
        return ""
    return "lead" if lead_of(table, key) == _k(steward) else "observer"


def term_of(table, key):
    """The lead term of `key`: 0 while it has no entry under "leads"."""
    e = lead_entry(table, key)
    return e["term"] if e else 0


def title_of(table, key):
    """The title the table records for conversation `key`, from any steward's list, or ""."""
    key = _k(key)
    for t in table.values():
        if t["names"].get(key):
            return t["names"][key]
    return ""


def sender_of(text):
    """(steward key, title) named by the first line of `text`, the line Agent Tower puts on a steward's message
    (supervisor_line.py), or None."""
    got = supervisor_line.sender_of(text)
    return (got["key"], got["title"]) if got else None


def name_of(table, sid):
    """How the hooks name steward `sid`: its title in quotes and its session id."""
    sid = _k(sid)
    title = (table.get(sid) or {}).get("title") or ""
    return '"%s" (%s)' % (title, sid) if title and title != sid else sid
