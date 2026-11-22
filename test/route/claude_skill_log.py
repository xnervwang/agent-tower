#!/usr/bin/env python3
# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.

"""skill_route.py's query log and its search after tool calls, beside Claude Code's plan_agent.py, case by case.

    python3 test/route/claude_skill_log.py <claude hooks folder> <codex hooks folder> <scratch folder>

The query log keeps, for each past turn in which the model loaded a skill with the Skill tool, the message that opened
the turn, as more words for that skill. It is filled once from the transcripts under the Claude Code folder's projects/
and then at the end of each turn. The search after a tool call looks again with the call's own input and the latest
text the model wrote. Every case builds its own home folder, Claude Code folder and plugin data folder under the scratch
folder, with the AWS and Claude Code variables taken out of the environment. test/parts/90-shared-skill-route.js runs
it; each line it prints is one case.
"""
import json
import os
import subprocess
import sys
import time

CLAUDE_HOOKS, CODEX_HOOKS, SCRATCH = sys.argv[1], sys.argv[2], sys.argv[3]
for k in list(os.environ):
    if k.startswith("AWS_") or k.startswith("CLAUDE_") or k in ("CODEX_HOME", "HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY"):
        del os.environ[k]
sys.dont_write_bytecode = True
sys.path.insert(0, CLAUDE_HOOKS)
import skill_route as route  # noqa: E402

failures = []
count = [0]


def check(cond, what):
    count[0] += 1
    print(("ok    " if cond else "FAIL  ") + what)
    if not cond:
        failures.append(what)


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)


def skill(claude, folder, desc):
    write(os.path.join(claude, "skills", folder, "SKILL.md"),
          "---\nname: %s\ndescription: %s\n---\n\n# %s\n" % (folder, desc, folder))


n = [0]
SKILLS = {
    "alpha": "Rotate the frobnicator keys every week.",
    "bravo": "Publish the quarterly ledger report to finance.",
    "charlie": "Tune the gizmo cache eviction policy.",
    "delta": "Compact the zeppelin hangar telemetry archives. Use when the zeppelin archive grows past its quota.",
    "echo": "Polish the brass doorknobs of the lighthouse.",
}


def world(extra=None):
    """A home folder, a Claude Code folder with personal skills, a repository to work in and the plugin's data folder."""
    n[0] += 1
    root = os.path.join(SCRATCH, "log%d" % n[0])
    home = os.path.join(root, "home")
    claude = os.path.join(home, ".claude")
    cwd = os.path.join(home, "work", "repo")
    os.makedirs(os.path.join(cwd, ".git"))
    os.environ["HOME"] = os.environ["USERPROFILE"] = home
    os.environ["CLAUDE_CONFIG_DIR"] = claude
    managed = os.path.join(root, "managed")
    route.managed_root = lambda: managed
    for folder, desc in dict(SKILLS, **(extra or {})).items():
        skill(claude, folder, desc)
    write(os.path.join(claude, "settings.json"), "{}")
    data = os.path.join(root, "data", "agent-work-plan-claude-code-extras")
    os.makedirs(data)
    return {"root": root, "home": home, "claude": claude, "cwd": cwd, "data": data, "managed": managed}


SESSION = "0d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6"


class Transcript:
    """Rows of a made-up Claude Code transcript, written as Claude Code writes them."""

    def __init__(self, path, session=SESSION):
        self.path, self.session, self.t = path, session, 0
        os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, "a").close()

    def row(self, obj):
        self.t += 1
        obj = dict({"sessionId": self.session, "timestamp": "2026-10-01T10:%02d:%02d.000Z" % (self.t // 60, self.t % 60),
                    "uuid": "u%d" % self.t}, **obj)
        with open(self.path, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(obj, ensure_ascii=False) + "\n")

    def user(self, text, prompt, **fields):
        self.row(dict({"type": "user", "promptId": prompt, "origin": {"kind": "human"}, "turnOrigin": "human",
                       "entrypoint": "claude-vscode", "message": {"role": "user", "content": text}}, **fields))

    def skill(self, name, tool_id):
        self.row({"type": "assistant", "message": {"role": "assistant", "content": [
            {"type": "tool_use", "id": tool_id, "name": "Skill", "input": {"skill": name}}]}})
        self.row({"type": "user", "message": {"role": "user", "content": [
            {"type": "tool_result", "tool_use_id": tool_id, "content": "Launching skill: " + name}]}})

    def text(self, words):
        self.row({"type": "assistant", "message": {"role": "assistant", "content": [{"type": "text", "text": words}]}})

    def call(self, tool, tool_input, tool_id):
        self.row({"type": "assistant", "message": {"role": "assistant", "content": [
            {"type": "tool_use", "id": tool_id, "name": tool, "input": tool_input}]}})

    def attach(self, text, event="UserPromptSubmit"):
        self.row({"type": "attachment", "attachment": {"type": "hook_additional_context", "content": [text],
                                                       "hookEvent": event}})


def log_rows(w):
    path = os.path.join(route.data_root(w["data"]), route.QUERY_LOG)
    if not os.path.exists(path):
        return []
    return [json.loads(x) for x in open(path, encoding="utf-8") if x.strip()]


def settle(w, given):
    """Build the index until it is current: a build can land in the same second as a file it read."""
    deadline = time.time() + 30
    while time.time() < deadline:
        route.build(w["data"], w["claude"], w["cwd"], given)
        if route.stale(route.load_index(w["data"], w["cwd"]), w["claude"], w["cwd"], given, w["data"],
                       route.claude_conf(w["claude"], w["cwd"])) == "":
            return route.load_index(w["data"], w["cwd"])
    return route.load_index(w["data"], w["cwd"])


def submit(w, given, prompt, transcript):
    return route.claude_submit({"hook_event_name": "UserPromptSubmit", "session_id": SESSION, "cwd": w["cwd"],
                                "transcript_path": transcript, "prompt": prompt}, w["data"], given, time.time())


HOOK = os.path.join(SCRATCH, "route-skills-log.py")


def hook(w, body, config=None, patch=()):
    write(HOOK, "\n".join([
        "import time", "T0 = time.time()", "import sys", "sys.dont_write_bytecode = True",
        "sys.path.insert(0, %r)" % CLAUDE_HOOKS, "import skill_route",
        "skill_route.managed_root = lambda: %r" % w["managed"]] + list(patch) + ["sys.exit(skill_route.run_hook(T0))",
                                                                                 ""]))
    if config is not None:
        write(os.path.join(w["data"], "config.json"), json.dumps(config))
    r = subprocess.run([sys.executable, "-B", HOOK, w["data"]], input=json.dumps(body).encode(), stdout=subprocess.PIPE,
                       stderr=subprocess.PIPE, env=dict(os.environ), timeout=120)
    return r.returncode, r.stdout.decode("utf-8", "replace"), r.stderr.decode("utf-8", "replace")


def poll(cond, seconds=60):
    deadline = time.time() + seconds
    while time.time() < deadline:
        if cond():
            return True
        time.sleep(0.05)
    return cond()


"""What a message is kept as."""
check(route.logged_text("  calibrate <system-reminder>noise words</system-reminder> the zebra stripes [Image #1] ")
      == "calibrate   the zebra stripes", "a message is kept without system reminders and image placeholders")
check(route.logged_text("x" * 900) == "x" * route.KEYWORD_CHARS, "a long message is cut where the keyword search stops")
check(route.logged_text("ok go") is None, "a message under six characters is not kept")

"""Which turns count: those the user opened, as the replay counted them."""
w = world()
proj = os.path.join(w["claude"], "projects", "-work-repo")
t = Transcript(os.path.join(proj, SESSION + ".jsonl"))
t.user("please calibrate the zebra stripes <ide_opened_file>/x/y.py</ide_opened_file>", "p1")
t.skill("alpha", "t1")
t.user("<task-notification>a task ended</task-notification>", "p2", origin={"kind": "task-notification"})
t.skill("bravo", "t2")
t.user("Another Claude session sent a message: do the ledger", "p3", origin={"kind": "peer"})
t.skill("bravo", "t3")
t.user("wake up and check the ledger", "p4", turnOrigin="scheduled", origin=None)
t.skill("bravo", "t4")
t.user("This session is being continued from a previous conversation that ran out of context.", "p5",
       isCompactSummary=True)
t.skill("bravo", "t5")
t.user("<command-message>bravo</command-message>\n<command-name>/bravo</command-name>", "p6")
t.skill("bravo", "t6")
t.user("ok", "p7")
t.skill("charlie", "t7")
t.user("measure the flux capacitor drift tonight", "p8")
t.text("Looking at it.")
t.skill("charlie", "t8")
t.user("Base directory for this skill: /x\n\n# charlie", "p8", isMeta=True)
t.skill("echo", "t8b")
t.user("Stop hook feedback:\nkeep going", "p8", isMeta=True)
t.skill("bravo", "t9")
rows = [json.loads(x) for x in open(t.path, encoding="utf-8")]
turns = [(x["cls"], [s for s, _, _ in x["loads"]]) for x in route.turns_of(rows)]
check([c for c, _ in turns] == ["human", "notification", "peer", "scheduled", "compact", "slash", "human", "human",
                                "stop-hook"],
      "each turn's opener is told apart: the user, a task notification, another session, a wake-up, a compaction, a "
      "slash command, a hook's feedback (%s)" % [c for c, _ in turns])
check(turns[7][1] == ["charlie", "echo"], "a row the client writes inside a turn does not start a new one")
sub = Transcript(os.path.join(proj, SESSION, "subagents", "agent-a1.jsonl"))
sub.user("calibrate the zebra stripes in the subagent", "s1")
sub.skill("bravo", "ts1")
bg = Transcript(os.path.join(w["claude"], "projects", "-work-other", "1a2b3c4d-0000-4000-8000-000000000002.jsonl"),
                "1a2b3c4d-0000-4000-8000-000000000002")
bg.user("publish the ledger for the other conversation", "b1", sessionKind="bg")
bg.skill("bravo", "tb1")
fork = Transcript(os.path.join(proj, "1a2b3c4d-0000-4000-8000-000000000003.jsonl"), SESSION)
fork.user("please calibrate the zebra stripes <ide_opened_file>/x/y.py</ide_opened_file>", "p1")
fork.skill("alpha", "t1")
got = route.import_entries(w["claude"])
check([(s, x) for _, _, s, x in got] == [("alpha", "please calibrate the zebra stripes"),
                                         ("charlie", "measure the flux capacitor drift tonight"),
                                         ("echo", "measure the flux capacitor drift tonight")],
      "the import keeps only turns the user opened in main conversations, once per tool call (%s)" %
      [(s, x) for _, _, s, x in got])

"""The import, once, in the background."""
given = route.settings(w["data"])
check(given.get("skillRouteLog") is True and given.get("skillRouteAfterTools") is True,
      "the query log and the search after tool calls are on by default")
code, out, err = hook(w, {"hook_event_name": "UserPromptSubmit", "session_id": SESSION, "cwd": w["cwd"],
                          "transcript_path": t.path, "prompt": "anything at all here"})
imported = os.path.join(route.data_root(w["data"]), route.QUERY_IMPORTED)
check(code == 0 and poll(lambda: os.path.exists(imported)), "the first turn starts the import, which finishes in the "
      "background (%s)" % (err.strip()[-200:] or "no error"))
check([(r.get("skill"), r.get("text")) for r in log_rows(w)] == [(s, x) for _, _, s, x in got]
      and all(sorted(r) == ["skill", "text"] for r in log_rows(w)),
      "the log holds each entry's skill and text and nothing else")
check(os.path.dirname(os.path.join(route.data_root(w["data"]), route.QUERY_LOG)) == route.data_root(w["data"]),
      "the log is kept in the plugin's data folder")
os.remove(os.path.join(route.data_root(w["data"]), route.QUERY_LOG))
check(not route.import_wanted(w["data"], given), "a log deleted after the import is not filled from the transcripts again")

"""At the end of a turn."""
t2 = Transcript(os.path.join(proj, "2b3c4d5e-0000-4000-8000-000000000004.jsonl"), "2b3c4d5e-0000-4000-8000-000000000004")
t2.user("an earlier question about nothing", "q0")
t2.user("calibrate the zebra stripes", "q1")
t2.text("On it.")
t2.skill("alpha", "u1")
t2.text("Done.")
stop = {"hook_event_name": "Stop", "session_id": "2b3c4d5e-0000-4000-8000-000000000004", "cwd": w["cwd"],
        "transcript_path": t2.path, "prompt_id": "q1"}
code, _, err = hook(w, stop)
check(code == 0 and [(r["skill"], r["text"]) for r in log_rows(w)] == [("alpha", "calibrate the zebra stripes")],
      "the Stop hook adds the message that opened the turn for each skill the turn loaded (%s)" % (err.strip()[-200:]
                                                                                                    or "no error"))
hook(w, stop)
check(len(log_rows(w)) == 1, "the same turn read twice is kept once")
t2.user("<task-notification>done</task-notification>", "q2", origin={"kind": "task-notification"})
t2.skill("bravo", "u2")
hook(w, dict(stop, prompt_id="q2"))
check(len(log_rows(w)) == 1, "a turn a task notification opened adds nothing")
code, _, _ = hook(w, dict(stop, prompt_id="q3"), {"skillRouteLog": False})
t2.user("publish the ledger to finance now", "q3")
t2.skill("bravo", "u3")
hook(w, dict(stop, prompt_id="q3"))
check(len(log_rows(w)) == 1, "with skillRouteLog off nothing is added")
write(os.path.join(w["data"], "config.json"), "{}")

"""The search with the log."""
given = route.settings(w["data"])
fresh = Transcript(os.path.join(w["root"], "talk.jsonl"))
index = settle(w, given)
check(index.get("keyword_log") is not None, "the index has the log as a field of each skill")
block = submit(w, given, "calibrate the zebra stripes once more", fresh.path) or ""
check("- alpha: Rotate the frobnicator keys every week." in block,
      "a message that shares no word with a skill's description but repeats an earlier message that loaded it finds it")
quiet = world()
qgiven = route.settings(quiet["data"])
settle(quiet, qgiven)
check("- alpha:" not in (submit(quiet, qgiven, "calibrate the zebra stripes once more", fresh.path) or ""),
      "without that log entry the same message does not find it")
off = dict(given, skillRouteLog=False)
route.build(w["data"], w["claude"], w["cwd"], off)
check(route.load_index(w["data"], w["cwd"]).get("keyword_log") is None, "with skillRouteLog off the index has no log")

"""How much the log keeps."""
many = [("alpha", "message %d about alpha" % i) for i in range(route.LOG_PER_SKILL + 7)]
kept = route.bounded(many)
check(kept == many[-route.LOG_PER_SKILL:], "a skill keeps its newest LOG_PER_SKILL messages")
spread = [("skill-%d" % (i % (route.LOG_TOTAL // 3 + 1)), "message number %d" % i) for i in range(route.LOG_TOTAL + 50)]
kept = route.bounded(spread)
check(len(kept) <= route.LOG_TOTAL and kept[-1] == spread[-1] and spread[0] not in kept,
      "the log keeps at most LOG_TOTAL entries, the oldest going first")
check(route.bounded([("a", "same words"), ("b", "other"), ("a", "same words")]) == [("b", "other"), ("a", "same words")],
      "an entry seen again moves to the newest place instead of being kept twice")

"""A skill that is gone, or renamed."""
g = world()
ggiven = route.settings(g["data"])
os.makedirs(route.data_root(g["data"]))
write(os.path.join(route.data_root(g["data"]), route.QUERY_LOG), "".join(
    json.dumps({"skill": s, "text": x}) + "\n" for s, x in [("vanished", "words for a skill that is gone"),
                                                             ("old-echo", "brass knobs shine bright"),
                                                             ("alpha", "calibrate the zebra stripes")]))
write(os.path.join(route.data_root(g["data"]), route.QUERY_IMPORTED), "1")
skill(g["claude"], "new-echo", "Polish the brass doorknobs of the lighthouse again.")
settle(g, ggiven)
check([r["skill"] for r in log_rows(g)] == ["alpha"],
      "entries for a skill no index has drop out, and a renamed skill's are not moved to its new name")

"""Only a few of the top five may come from the log alone."""
filler = {"pot-%d" % i: "Brew the teapot blend number %d." % i for i in range(8)}
logged = {"log-%d" % i: "Unrelated chore number %d for the shed." % i for i in range(8)}
s = world(dict(filler, **logged))
sgiven = route.settings(s["data"])
os.makedirs(route.data_root(s["data"]))
write(os.path.join(route.data_root(s["data"]), route.QUERY_LOG), "".join(
    json.dumps({"skill": k, "text": "teapot porcelain glaze kiln firing"}) + "\n" for k in sorted(logged)))
write(os.path.join(route.data_root(s["data"]), route.QUERY_IMPORTED), "1")
sindex = settle(s, sgiven)
top, _, _, _ = route.search(sindex, "teapot porcelain glaze kiln firing", 5, s["cwd"], time.time() + 5, s["data"], sgiven,
                            route.claude_conf(s["claude"], s["cwd"]))
names = [x["name"] for x in top]
check(len(names) == 5 and sum(1 for x in names if x.startswith("log-")) == route.LOG_SLOTS,
      "at most LOG_SLOTS of a turn's skills are ones only the log brought in (%s)" % names)
top, _, _, _ = route.search(sindex, "porcelain glaze kiln firing", 5, s["cwd"], time.time() + 5, s["data"], sgiven,
                            route.claude_conf(s["claude"], s["cwd"]))
check(len(top) == 5 and all(x["name"].startswith("log-") for x in top),
      "when the words match no description the log fills every place")
check(route.with_log([1, 2, 3, 4, 5], [9, 1, 8, 2, 7], 5, 1) == [9, 1, 2, 3, 4],
      "the slot rule keeps the description matches the log also ranks, then the rest, by rank")

"""The search after a tool call."""
r = world()
rgiven = route.settings(r["data"])
rindex = settle(r, rgiven)
rt = Transcript(os.path.join(r["root"], "turn.jsonl"))
rt.user("look into the storage", "r1")


def post(tool, tool_input, prompt="r1", **extra):
    return route.claude_research(dict({"hook_event_name": "PostToolUse", "session_id": SESSION, "cwd": r["cwd"],
                                       "transcript_path": rt.path, "prompt_id": prompt, "tool_name": tool,
                                       "tool_input": tool_input, "tool_use_id": "c%d" % rt.t}, **extra),
                                  r["data"], rgiven, time.time())


query = route.research_query("", route.call_text("Bash", {"command": "du -sh /srv/zeppelin/hangar/telemetry/archives"}))
score = route.keyword_scores(rindex, query, route.RESEARCH_INDEX).get(
    [x["name"] for x in rindex["skills"]].index("delta"), 0.0)
saved = route.RESEARCH_MIN_SCORE
route.RESEARCH_MIN_SCORE = score + 0.01
check(post("Bash", {"command": "du -sh /srv/zeppelin/hangar/telemetry/archives"}) is None,
      "a skill whose score is under the threshold is not given")
route.RESEARCH_MIN_SCORE = min(saved, score - 0.01)
first = post("Bash", {"command": "du -sh /srv/zeppelin/hangar/telemetry/archives"}) or ""
check(first.startswith(route.RESEARCH_MARK) and "- delta: Compact the zeppelin hangar telemetry archives." in first
      and "quota" not in first, "a tool call whose input names a skill's topic gives its name and its description's "
                                "first sentence (%r)" % first[:300])
rt.attach(first, "PostToolUse")
route.RESEARCH_MIN_SCORE = 1.0
check(post("Bash", {"command": "du -sh /srv/zeppelin/hangar/telemetry/archives again"}) is None,
      "a skill given earlier in the turn is not given again")
check(post("Bash", {"command": "du -sh /srv/zeppelin/hangar/telemetry"}, agent_id="a1") is None,
      "a subagent's tool call gets nothing")
roff = dict(rgiven, skillRouteAfterTools=False)
check(route.claude_research({"hook_event_name": "PostToolUse", "session_id": SESSION, "cwd": r["cwd"],
                             "transcript_path": rt.path, "prompt_id": "r1", "tool_name": "Bash",
                             "tool_input": {"command": "polish the brass doorknobs lighthouse"}}, r["data"], roff,
                            time.time()) is None, "with skillRouteAfterTools off nothing is given")
rt.text("Next I will polish the brass doorknobs of the lighthouse.")
latest = post("Read", {"file_path": "/srv/notes.txt"}) or ""
check("- echo: Polish the brass doorknobs of the lighthouse." in latest,
      "the search reads the latest text the model wrote as well as the call (%r)" % latest[:200])
rt.attach(latest, "PostToolUse")
ALL3 = "rotate frobnicator keys; publish quarterly ledger finance; tune gizmo cache eviction"
wide = post("Bash", {"command": ALL3})
check(wide is not None and len([x for x in wide.split("\n") if x.startswith("- ")]) <= route.RESEARCH_PER_SEARCH,
      "one search gives at most RESEARCH_PER_SEARCH skills")
rt.attach(wide or "", "PostToolUse")
saved_cap = route.RESEARCH_TURN_BYTES
route.RESEARCH_TURN_BYTES = 1
check(post("Bash", {"command": ALL3 + " again"}) is None, "past the turn's byte cap nothing more is given")
route.RESEARCH_TURN_BYTES = saved_cap
check(post("Bash", {"command": ALL3 + " again"}, prompt="r2") is not None, "the next turn has its own cap")
route.RESEARCH_MIN_SCORE = saved
rt.user("now compact the zeppelin hangar telemetry archives", "r3")
again = route.claude_submit({"hook_event_name": "UserPromptSubmit", "session_id": SESSION, "cwd": r["cwd"],
                             "transcript_path": rt.path, "prompt": "now compact the zeppelin hangar telemetry archives"},
                            r["data"], rgiven, time.time()) or ""
check("- delta: Compact the zeppelin hangar telemetry archives. Use when" in again,
      "a skill a search after a tool call gave only the first sentence of is given in full by the next message")
other = Transcript(os.path.join(r["root"], "other.jsonl"), "3c4d5e6f-0000-4000-8000-000000000005")
other.user("rotate things", "o1")
code, out, err = hook(r, {"hook_event_name": "PostToolUse", "session_id": "3c4d5e6f-0000-4000-8000-000000000005",
                          "cwd": r["cwd"], "transcript_path": other.path, "prompt_id": "o1", "tool_name": "Bash",
                          "tool_input": {"command": "rotate the frobnicator keys"}, "tool_use_id": "c99"},
                      patch=["skill_route.RESEARCH_MIN_SCORE = 1.0"])
try:
    shown = json.loads(out)["hookSpecificOutput"]
except ValueError:
    shown = {}
check(code == 0 and shown.get("hookEventName") == "PostToolUse" and "- alpha:" in shown.get("additionalContext", ""),
      "the hook prints the lines as PostToolUse's additionalContext (%s)" % (err.strip()[-200:] or "no error"))
route.RESEARCH_MIN_SCORE = saved
check(route.first_sentence("Make tea. Then drink it.") == "Make tea." and
      route.first_sentence(u"\u6ce1\u8336\u3002\u559d\u8336\u3002") == u"\u6ce1\u8336\u3002",
      "a description's first sentence ends at its first full stop")

"""Codex's side is unchanged."""
probe = subprocess.run([sys.executable, "-B", "-c", """
import json, os, sys, tempfile
sys.path.insert(0, sys.argv[1])
import skill_route as r
home = tempfile.mkdtemp(dir=sys.argv[2])
os.makedirs(os.path.join(home, "skills", "hammer"))
open(os.path.join(home, "skills", "hammer", "SKILL.md"), "w").write("---\\nname: hammer\\ndescription: Drive nails.\\n---\\n")
data = os.path.join(home, "plugins", "data", "agent-work-plan-codex-extras")
os.makedirs(os.path.join(data, "skill-route"))
open(os.path.join(data, "skill-route", r.QUERY_LOG), "w").write(json.dumps({"skill": "hammer", "text": "zebra stripes"}) + "\\n")
os.environ["CODEX_HOME"] = home
idx = r.build(data, home, "", {})
top = r.search(idx, "zebra stripes", 5, "", 9e9, data, {}, {})[0]
print(json.dumps([r.CLAUDE, "keyword_log" in idx, [s["name"] for s in top],
                  r.keyword_index(idx["skills"]) == idx["keyword"]]))
""", CODEX_HOOKS, SCRATCH], stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=dict(os.environ, HOME=w["home"]))
try:
    got = json.loads(probe.stdout)
except ValueError:
    got = [None, None, None, probe.stderr.decode()[-200:]]
check(got[:3] == [False, False, []] and got[3] is True,
      "beside Codex's plan_agent.py the index has no log and a logged message finds nothing (%s)" % got)

print("%d checks, %d failed" % (count[0], len(failures)))
sys.exit(1 if failures else 0)
