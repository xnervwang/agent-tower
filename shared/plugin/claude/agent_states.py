# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: agent-tower shared/plugin/claude/agent_states.py; sync-shared.js copies it, so edit it there.

"""What other agents' conversations are doing, as steward.py and steward-peek.py report it: the attention files every VS
Code window with Agent Tower writes in the shared folder (Agent Tower's docs/protocol.md, "Notifications"), read the same
way as in the extension's src/agent-states.js.

A window lists its sources' running conversations there, leaving out stopped ones whose reply has been read. A
conversation whose agent goes on in Agent Tower's conversation host with no window showing it, as after its tab closed,
is in no window's file: the host's state file says what it does (in_host(), hosted()), and read() takes it from there.
A conversation that neither lists is stopped, or no window has it open and its agent does not run in the host.
"""
import json
import os
import re
import socket
import time

from proc_alive import alive
import source_ids
import steward_table

ATTENTION_DIR = "attention"
FORMAT = 1
STALE_SECONDS = 60
MAX_ITEMS = 200
MAX_TOOL = 80
WINDOW = re.compile(r"^[0-9a-z]+-[0-9a-f]{8}\.json$")
RANK = {"waiting": 0, "working": 1, "background": 2, "stopped": 3}
OF_STATE = {"prompt": "waiting", "working": "working", "unread": "stopped", "idle": "stopped"}
KINDS = ("permission", "question", "plan", "choice", "planQuestion")


def shared_home():
    return os.environ.get("AGENT_WORK_PLAN_HOME") or os.path.join(os.path.expanduser("~"), ".agent-work-plan")


def reason_of(raw):
    """{"kind": ...}, with "tool" for a permission whose tool is known, or None."""
    if not isinstance(raw, dict) or raw.get("kind") not in KINDS:
        return None
    if raw["kind"] != "permission":
        return {"kind": raw["kind"]}
    tool = " ".join(raw["tool"].split())[:MAX_TOOL] if isinstance(raw.get("tool"), str) else ""
    return {"kind": "permission", "tool": tool} if tool else {"kind": "permission"}


def _detail(r):
    return 0 if not r else 1 if r["kind"] == "permission" and not r.get("tool") else 2


def _items(now=None, directory=None):
    """(key, item) for each of another agent's conversations listed in a live window's attention file."""
    now = time.time() * 1000 if now is None else now
    directory = directory or os.path.join(shared_home(), ATTENTION_DIR)
    try:
        names = os.listdir(directory)
    except OSError:
        return
    for name in names:
        if not WINDOW.match(name):
            continue
        try:
            with open(os.path.join(directory, name), encoding="utf-8") as fh:
                d = json.load(fh)
        except (OSError, ValueError):
            continue
        at = d.get("at") if isinstance(d, dict) else None
        if not isinstance(d, dict) or d.get("format") != FORMAT or not isinstance(d.get("items"), list) \
                or not isinstance(at, (int, float)) or isinstance(at, bool) or not now - at < STALE_SECONDS * 1000:
            continue
        for raw in d["items"][:MAX_ITEMS]:
            if not isinstance(raw, dict) or not isinstance(raw.get("sourceId"), str) or not isinstance(raw.get("sessionId"), str) \
                    or raw["sourceId"] == steward_table.CLAUDE:
                continue
            key = source_ids.canonical_key("%s:%s" % (raw["sourceId"], raw["sessionId"]))
            if steward_table.KEY.match(key):
                yield key, raw


def shown(key, now=None, directory=None):
    return any(k == key and raw.get("here") is True for k, raw in _items(now, directory))


def windows_of(now=None, directory=None):
    """key -> {"here", "lastActiveAt"} for each of another agent's conversations a live window's attention file lists:
    whether a window shows it, and the latest time of its last activity a window gives, 0 when none gives one. Unlike
    read(), it keeps a conversation that has stopped with its reply read."""
    out = {}
    for key, raw in _items(now, directory):
        at = raw.get("lastActiveAt")
        at = at if isinstance(at, (int, float)) and not isinstance(at, bool) and at > 0 else 0
        had = out.get(key)
        if had is None:
            out[key] = {"here": raw.get("here") is True, "lastActiveAt": at}
            continue
        had["here"] = had["here"] or raw.get("here") is True
        if at > had["lastActiveAt"]:
            had["lastActiveAt"] = at
    return out


def host_home():
    """The folder of Agent Tower's conversation host (its src/agent-host/dirs.js home())."""
    given = os.environ.get("AGENT_TOWER_HOST_HOME")
    return os.path.abspath(given) if given else os.path.join(os.path.expanduser("~"), ".agent-tower")


def _host_name():
    """This machine's name as the host's folder is named (dirs.js hostName())."""
    first = (socket.gethostname() or "localhost").split(".")[0]
    return re.sub(r"[^A-Za-z0-9_-]", "_", first)[:64] or "localhost"


HOST_SOURCE = {"claude": steward_table.CLAUDE, "codex": "codex", "opencode": "opencode", "antigravity": "antigravity"}


def hosted(home=None):
    """key -> {"activity", "waitingFor"} for each conversation the running conversation host has open, read from its
    instance's state.json (src/agent-host/state.js): the newest instance whose process runs. Claude Code's keys are the
    bare session id, as steward_table names them."""
    folder = os.path.join(home or host_home(), "run", _host_name(), "instances")
    try:
        names = os.listdir(folder)
    except OSError:
        return {}
    states = []
    for name in names:
        try:
            with open(os.path.join(folder, name, "state.json"), encoding="utf-8") as fh:
                d = json.load(fh)
        except (OSError, ValueError):
            continue
        if isinstance(d, dict) and isinstance(d.get("pid"), int) and not isinstance(d.get("pid"), bool) and d["pid"] > 0:
            states.append(d)
    states.sort(key=lambda d: d.get("startedAt") if isinstance(d.get("startedAt"), (int, float)) else 0, reverse=True)
    live = next((d for d in states if alive(d["pid"])), None)
    convs = live.get("conversations") if live else None
    out = {}
    for c in (convs.values() if isinstance(convs, dict) else []):
        if not isinstance(c, dict) or not isinstance(c.get("id"), str) or c.get("engine") not in HOST_SOURCE:
            continue
        source = HOST_SOURCE[c["engine"]]
        key = c["id"].lower() if source == steward_table.CLAUDE else source_ids.canonical_key("%s:%s" % (source, c["id"]))
        if not steward_table.parse(key):
            continue
        activity = c.get("state") if c.get("state") in RANK else "stopped"
        out[key] = {"activity": activity, "waitingFor": reason_of(c.get("waitingFor")) if activity == "waiting" else None}
    return out


def in_host(key, home=None):
    """Whether the conversation host has conversation `key` open: its agent goes on whether or not a window shows it."""
    k = steward_table.managed_id(key)
    return bool(k) and k in hosted(home)


def open_now(key, now=None, directory=None, home=None):
    """Whether conversation `key` is open: a window shows it, or its agent goes on in the conversation host."""
    return shown(key, now, directory) or in_host(key, home)


def read(now=None, directory=None, home=None):
    """key -> {"activity", "unseen", "waitingFor"}: from the windows' attention files, and for a conversation that no
    window lists, from the conversation host's state file while it is at work or waiting there."""
    out = {}
    for key, raw in _items(now, directory):
        activity = raw.get("activity") if raw.get("activity") in RANK else OF_STATE.get(raw.get("state"), "")
        unseen = raw["unseen"] if isinstance(raw.get("unseen"), bool) else raw.get("state") == "unread"
        if not activity or (activity == "stopped" and not unseen):
            continue
        it = {"activity": activity, "unseen": unseen, "waitingFor": reason_of(raw.get("waitingFor")) if activity == "waiting" else None}
        had = out.get(key)
        if not had:
            out[key] = it
            continue
        win = it if RANK[activity] < RANK[had["activity"]] else had
        out[key] = {"activity": win["activity"], "unseen": had["unseen"] or unseen,
                    "waitingFor": (it["waitingFor"] if _detail(it["waitingFor"]) > _detail(had["waitingFor"]) else had["waitingFor"])
                    if win["activity"] == "waiting" else None}
    for key, h in hosted(home).items():
        if key in out or not steward_table.is_other(key) or h["activity"] == "stopped":
            continue
        out[key] = {"activity": h["activity"], "unseen": False, "waitingFor": h["waitingFor"]}
    return out


def words(st):
    if not st:
        return "idle, or not open in any window"
    if st["activity"] == "waiting":
        w = st.get("waitingFor") or {}
        if w.get("kind") == "permission":
            return "waiting for the user to approve %s in its window" % (w.get("tool") or "a tool")
        if w.get("kind") == "question":
            return "waiting for the user to answer a question in its window"
        return "waiting for the user in its window"
    if st["activity"] == "working":
        return "working"
    if st["activity"] == "background":
        return "running background work"
    return "idle, reply not read by the user" if st.get("unseen") else "idle"
