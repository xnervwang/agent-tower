#!/usr/bin/env python3
# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: agent-tower shared/plugin/hooks/resources.py; sync-shared.js copies it, so edit it there.

"""Register what this conversation made on this machine, so that Agent Tower can offer to remove it along with the
conversation.

  resources.py PLAN add PATH [--kind file|dir|worktree] [--note TEXT]
  resources.py PLAN drop PATH
  resources.py PLAN list
  resources.py PLAN share KEY [PATH ...] [--move]

PLAN is this conversation's plan file, as the injected block gives it; it need not exist. Its name gives the session id,
and plan_agent.SOURCE_ID the source id. The registration is one file per conversation, in Agent Tower's own folder
rather than beside the plan, because each agent deletes what sits beside a plan when it deletes the conversation, and
because a resource held by two conversations is found by reading one folder:

  <AGENT_TOWER_CHAT_HOME, else ~/.agent-tower-chat>/resources/<source id>/<session id>.json
  {"format": 1, "resources": [{"path", "kind", "added", "machine", "stat": {"dev", "ino"}, "note"?, "repo"?, "from"?}]}

`path` is absolute, its folder resolved with realpath and its last part left as it is, so that a symbolic link is
registered as the link. `stat` is the lstat of that moment: Agent Tower does not offer to remove a path whose dev and ino
no longer match. They are written as decimal text: Agent Tower reads JSON in JavaScript, where an integer above 2^53, as
NTFS gives a file whose record was reused many times, loses its low digits, and the file renamed over a registered one
could then pass for it. An entry written before has them as numbers; a write turns those that a JavaScript number holds
exactly into text and leaves larger ones as they are, because Agent Tower may have rewritten them as its rounded
numbers. `repo` is a worktree's main work tree. `from` is the key of the conversation a resource was shared or
handed over from. `machine` is the host name of the machine that made it: a home folder can be shared by several
machines, and Agent Tower removes only what its own machine made. A newer `format` than FORMAT is read only, and a format
that changes the meaning of a field goes into a file of another name.

`add` refuses (exit status 2, nothing written) a path that does not exist, a file system root, the home folder, the
temporary folder itself, the working folder or one above it, a git repository's main work tree, this conversation's
scratch folder or one above it, and Agent Tower's own folders of plans and registrations. A worktree is registered only
with `--kind worktree`, and only a linked worktree of a repository. `drop` changes only this conversation's file and
touches nothing on disk. `share` copies resources into another conversation's file, KEY written as a plan's `awaits`
key (a Claude Code session id, codex:<id>, opencode:<id>); with `--move` they leave this file too.

Every write holds plan_common.plan_lock on the registration file, the rule the plans use; Agent Tower takes the same lock
when it changes a registration. Other refusals (the lock, a file that cannot be read or is newer, the feature switched
off) exit with status 1.
"""
import argparse
import json
import os
import socket
import stat
import subprocess
import sys
import tempfile

# Set before the import below: see inject-work-plan.py.
sys.dont_write_bytecode = not getattr(sys, "pycache_prefix", None)
# The script's folder on the import path: see inject-work-plan.py.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import plan_agent as A  # noqa: E402
from plan_common import (CLAUDE_SOURCE, PLAN_NAME, canonical_source, conversation_key, key_parts, now_stamp,  # noqa: E402
                         own_key, plan_lock, settings, write_atomic)

FORMAT = 1
KINDS = ("file", "dir", "worktree")
MAX_NOTE = 300
GIT_SECONDS = 10


class Refused(Exception):
    def __init__(self, text, status=1):
        Exception.__init__(self, text)
        self.status = status


def path_refused(text):
    return Refused(text, 2)


def chat_home():
    """Agent Tower's folder for its own conversations and records (chat/src/paths.js root())."""
    return os.environ.get("AGENT_TOWER_CHAT_HOME") or os.path.join(os.path.expanduser("~"), ".agent-tower-chat")


def registry_dir():
    return os.path.join(chat_home(), "resources")


def file_for(source, session):
    """The registration file of one conversation. A Claude Code id is kept in lower case, as its key is."""
    source = canonical_source(source)
    if source == CLAUDE_SOURCE:
        session = session.lower()
    return os.path.join(registry_dir(), source, session + ".json")


def own_file(plan):
    session = os.path.splitext(os.path.basename(plan))[0]
    return file_for(A.SOURCE_ID, session)


def normal(given):
    """`given` as an absolute path whose folder is resolved and whose last part is not."""
    p = os.path.abspath(os.path.expanduser(given))
    head, tail = os.path.split(p)
    if not tail:
        return p
    return os.path.join(os.path.realpath(head), tail)


def real(p):
    return os.path.normcase(os.path.realpath(p))


def within(child, parent):
    """Whether `child` is `parent` or below it, both already resolved."""
    if child == parent:
        return True
    return child.startswith(parent.rstrip(os.sep) + os.sep)


def git(args, cwd):
    """The output lines of a git command, or None when it fails or is not installed."""
    try:
        out = subprocess.run(["git", "-C", cwd] + list(args), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                             timeout=GIT_SECONDS, check=False)
    except (OSError, subprocess.SubprocessError):
        return None
    if out.returncode != 0:
        return None
    return out.stdout.decode("utf-8", "replace").splitlines()


def worktree_of(path):
    """(main work tree, linked) for a folder at the top of a git work tree, or None for any other folder."""
    got = git(["rev-parse", "--show-toplevel", "--git-dir", "--git-common-dir"], path)
    if not got or len(got) < 3:
        return None
    top, own_dir, common = got[0], got[1], got[2]
    if real(top) != real(path):
        return None
    own_dir = own_dir if os.path.isabs(own_dir) else os.path.join(path, own_dir)
    common = common if os.path.isabs(common) else os.path.join(path, common)
    if real(own_dir) == real(common):
        return (path, False)
    listed = git(["worktree", "list", "--porcelain"], path) or []
    trees = [line[len("worktree "):] for line in listed if line.startswith("worktree ")]
    if not trees or not any(real(t) == real(path) for t in trees[1:]):
        return None
    return (trees[0], True)


def scratch_parts(plan):
    """(the scratch root, how many folders below it a conversation's scratch folder is, the session id)."""
    session = os.path.splitext(os.path.basename(plan))[0]
    try:
        mine = A.scratch_dir({"session_id": session, "cwd": os.getcwd()})
    except Exception:
        mine = None
    if not mine:
        return None
    root, depth = mine, 0
    while os.path.basename(root) != "scratch":
        parent = os.path.dirname(root)
        if parent == root:
            return None
        root, depth = parent, depth + 1
    return (real(root), depth, session)


def refuse_place(path, plan, kind):
    """Raise when `path` is one that removing with the conversation would take far more than the conversation made."""
    p = real(path)
    if os.path.dirname(p) == p:
        raise path_refused("Not registered: %s is the root of a file system." % path)
    if p == real(os.path.expanduser("~")):
        raise path_refused("Not registered: %s is the home folder." % path)
    if p in (real(tempfile.gettempdir()), real("/tmp")):
        raise path_refused("Not registered: %s is the temporary folder itself; register what you made in it." % path)
    try:
        here = real(os.getcwd())
    except OSError:
        here = ""
    if here and within(here, p):
        raise path_refused("Not registered: %s is the working folder or a folder above it." % path)
    for mine in (os.path.dirname(os.path.abspath(plan)), os.path.dirname(own_file(plan)), registry_dir()):
        if within(real(mine), p):
            raise path_refused("Not registered: %s holds Agent Tower's records of this conversation." % path)
    scratch = scratch_parts(plan)
    if scratch:
        root, depth, session = scratch
        if within(root, p):
            raise path_refused("Not registered: %s holds every conversation's scratch folder." % path)
        if within(p, root):
            parts = os.path.relpath(p, root).split(os.sep)
            if len(parts) < depth or (len(parts) == depth and parts[-1].lower() == session.lower()):
                raise path_refused("Not registered: %s is this conversation's scratch folder or a folder above it; "
                                   "Agent Tower offers to remove the scratch folder anyway." % path)


def check_kind(path, kind):
    """The kind to register `path` as, and the main work tree for a worktree; raises when the kind does not fit."""
    st = os.lstat(path)
    is_dir = stat.S_ISDIR(st.st_mode)
    tree = worktree_of(path) if is_dir and os.path.exists(os.path.join(path, ".git")) else None
    if kind == "worktree":
        if not is_dir:
            raise path_refused("Not registered: %s is not a folder, so it is not a worktree." % path)
        if tree is None:
            raise path_refused("Not registered: %s is not the top folder of a git worktree." % path)
        if not tree[1]:
            raise path_refused("Not registered: %s is a repository's main work tree, not a worktree added to it." % path)
        return "worktree", tree[0]
    if tree is not None:
        if tree[1]:
            raise path_refused("Not registered: %s is a git worktree; register it with --kind worktree, so that it is "
                               "removed with git worktree remove." % path)
        raise path_refused("Not registered: %s is a repository's main work tree." % path)
    if kind == "dir" and not is_dir:
        raise path_refused("Not registered: %s is not a folder; leave out --kind or give --kind file." % path)
    if kind == "file" and is_dir:
        raise path_refused("Not registered: %s is a folder; leave out --kind or give --kind dir." % path)
    return (kind or ("dir" if is_dir else "file")), None


def load(f):
    """(the registration, whether it may be written). Raises when the file cannot be read."""
    try:
        with open(f, encoding="utf-8") as fh:
            data = json.load(fh)
    except FileNotFoundError:
        return {"format": FORMAT, "resources": []}, True
    except (OSError, ValueError) as e:
        raise Refused("%s could not be read (%s); nothing was changed." % (f, getattr(e, "strerror", None) or e))
    if not isinstance(data, dict) or not isinstance(data.get("resources"), list) \
            or not isinstance(data.get("format"), int) or isinstance(data.get("format"), bool):
        raise Refused("%s is not a registration of resources; nothing was changed." % f)
    return data, data["format"] <= FORMAT


def writable(f):
    data, ok = load(f)
    if not ok:
        raise Refused("%s was written by a newer Agent Tower (format %s), so this one only reads it; nothing was "
                      "changed." % (f, data.get("format")))
    return data


# The largest integer every value up to which a JavaScript number holds exactly.
EXACT_IN_JS = 2 ** 53 - 1


def id_text(v):
    """A stat's dev or ino as it is written: text, or a number of an earlier entry left as it is when JavaScript would
    have changed its digits."""
    if isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= EXACT_IN_JS:
        return str(v)
    return v


def save(f, data):
    entries = data.get("resources") or []
    if not entries:
        try:
            os.remove(f)
        except FileNotFoundError:
            pass
        return
    for r in entries:
        if isinstance(r, dict) and isinstance(r.get("stat"), dict):
            r["stat"] = dict(r["stat"], **{k: id_text(v) for k, v in r["stat"].items() if k in ("dev", "ino")})
    os.makedirs(os.path.dirname(f), exist_ok=True)
    write_atomic(f, json.dumps(data, ensure_ascii=False, indent=2) + "\n")


class held(object):
    """plan_lock on each of `files`, taken in sorted order so that two shares the other way round cannot deadlock."""

    def __init__(self, files):
        self.files = sorted(set(files))
        self.stack = []

    def __enter__(self):
        for f in self.files:
            try:
                os.makedirs(os.path.dirname(f), exist_ok=True)
            except OSError as e:
                self.__exit__(None, None, None)
                raise Refused("Could not create %s (%s); nothing was changed." % (os.path.dirname(f), e.strerror or e))
            missed = []
            lock = plan_lock(f, missed.append)
            taken = lock.__enter__()
            self.stack.append(lock)
            if not taken:
                self.__exit__(None, None, None)
                raise Refused("Nothing was changed, because the lock could not be taken: %s. Run the same command "
                              "again." % (missed[0] if missed else f))
        return self

    def __exit__(self, *exc):
        while self.stack:
            self.stack.pop().__exit__(None, None, None)
        return False


def switched_off(plan):
    return not settings(os.path.dirname(os.path.abspath(plan))).get("resources", True)


OFF = ("Registering resources is switched off for this editor (by the agentTower.tokenMode token mode, or by "
       "agentTower.chat.resources when that mode is Custom), so nothing was registered.")


def find(entries, path):
    for i, r in enumerate(entries):
        if isinstance(r, dict) and r.get("path") == path:
            return i
    return -1


def add(args):
    if switched_off(args.plan):
        raise Refused(OFF)
    path = normal(args.path)
    if not os.path.lexists(path):
        raise path_refused("Not registered: %s does not exist; register a path once it is made." % path)
    refuse_place(path, args.plan, args.kind)
    kind, repo = check_kind(path, args.kind)
    st = os.lstat(path)
    entry = {"path": path, "kind": kind, "added": now_stamp()}
    note = " ".join((args.note or "").split())
    if note:
        entry["note"] = note[:MAX_NOTE]
    if repo:
        entry["repo"] = repo
    entry["machine"] = socket.gethostname()
    entry["stat"] = {"dev": str(st.st_dev), "ino": str(st.st_ino)}
    f = own_file(args.plan)
    with held([f]):
        data = writable(f)
        i = find(data["resources"], path)
        if i >= 0:
            data["resources"][i] = entry
            said = "registered %s (%s) again" % (path, kind)
        else:
            data["resources"].append(entry)
            said = "registered %s (%s)" % (path, kind)
        save(f, data)
    return said


def drop(args):
    path = normal(args.path)
    f = own_file(args.plan)
    with held([f]):
        data = writable(f)
        i = find(data["resources"], path)
        if i < 0:
            i = find(data["resources"], os.path.abspath(args.path))
        if i < 0:
            raise Refused("%s is not registered by this conversation; nothing was changed." % path)
        gone = data["resources"].pop(i)
        save(f, data)
    return "dropped %s (%s); it was left on disk" % (gone.get("path"), gone.get("kind"))


def describe(r, me):
    text = "%s (%s)" % (r.get("path"), r.get("kind"))
    if r.get("note"):
        text += " - %s" % r["note"]
    if r.get("from"):
        text += ", from %s" % r["from"]
    if r.get("machine") and r["machine"] != me:
        text += ", made on %s" % r["machine"]
    elif isinstance(r.get("path"), str) and not os.path.lexists(r["path"]):
        text += ", no longer there"
    return text


def list_them(args):
    f = own_file(args.plan)
    data, ok = load(f)
    entries = [r for r in data["resources"] if isinstance(r, dict) and isinstance(r.get("path"), str)]
    if not entries:
        return "no resources registered by this conversation"
    me = socket.gethostname()
    lines = [describe(r, me) for r in entries]
    if not ok:
        lines.append("(written by a newer Agent Tower, format %s: read only)" % data.get("format"))
    return "\n".join(lines)


def share(args):
    if switched_off(args.plan):
        raise Refused(OFF)
    key = conversation_key(args.key)
    if not key:
        raise Refused("%r is not a conversation key: give a Claude Code session id, codex:<id> or opencode:<id>." % args.key)
    me = own_key(args.plan)
    if conversation_key(me) == key:
        raise Refused("%s is this conversation; give another conversation's key." % key)
    source, session = key_parts(key)
    theirs = file_for(source, session)
    mine = own_file(args.plan)
    with held([mine, theirs]):
        data = writable(mine)
        entries = [r for r in data["resources"] if isinstance(r, dict) and isinstance(r.get("path"), str)]
        if args.paths:
            picked = []
            for given in args.paths:
                p = normal(given)
                i = find(entries, p)
                if i < 0:
                    raise Refused("%s is not registered by this conversation; nothing was shared." % p)
                picked.append(entries[i])
        else:
            picked = entries
        if not picked:
            raise Refused("This conversation has no resources registered to share.")
        target = writable(theirs)
        for r in picked:
            copy = dict(r, **{"from": me})
            i = find(target["resources"], r["path"])
            if i >= 0:
                target["resources"][i] = copy
            else:
                target["resources"].append(copy)
        save(theirs, target)
        if args.move:
            paths = set(r["path"] for r in picked)
            data["resources"] = [r for r in data["resources"] if not (isinstance(r, dict) and r.get("path") in paths)]
            save(mine, data)
    n = len(picked)
    what = "%d resource%s" % (n, "" if n == 1 else "s")
    if args.move:
        return "moved %s to %s" % (what, key)
    return "shared %s with %s, kept here too" % (what, key)


def run(args):
    path = os.path.abspath(args.plan)
    if not PLAN_NAME.match(os.path.basename(path)):
        raise Refused("%s is not a work plan: a plan is named by its conversation's session id." % path)
    return {"add": add, "drop": drop, "list": list_them, "share": share}[args.action](args)


def main(argv=None):
    parser = argparse.ArgumentParser(prog="resources.py", description="Register files, folders and worktrees this "
                                     "conversation made on this machine, so that Agent Tower can offer to remove "
                                     "them with the conversation.")
    parser.add_argument("plan", help="this conversation's plan file, as given at the top of the injected block")
    actions = parser.add_subparsers(dest="action")
    actions.required = True
    a = actions.add_parser("add", help="register a path that exists now")
    a.add_argument("path")
    a.add_argument("--kind", choices=KINDS, help="file or dir, guessed when left out; a worktree must say worktree")
    a.add_argument("--note", help="a few words on what it is")
    d = actions.add_parser("drop", help="stop registering a path; it stays on disk")
    d.add_argument("path")
    actions.add_parser("list", help="the paths this conversation has registered")
    s = actions.add_parser("share", help="register paths for another conversation too")
    s.add_argument("key", help="the other conversation's key, as in a plan's awaits")
    s.add_argument("paths", nargs="*", help="the registered paths to share; all of them when none is given")
    s.add_argument("--move", action="store_true", help="hand them over: they leave this conversation's registration")
    args = parser.parse_args(argv)
    # Python on Windows encodes a pipe in the console's code page; paths need UTF-8.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    try:
        print(run(args))
    except Refused as e:
        print(str(e), file=sys.stderr)
        return e.status
    except OSError as e:
        print("Nothing was changed: %s" % (e.strerror or e), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
