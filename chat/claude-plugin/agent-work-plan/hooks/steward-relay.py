#!/usr/bin/env python3
# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: agent-tower shared/plugin/claude/steward-relay.py; sync-shared.js copies it, so edit it there.

"""A steward's requests for the conversations it manages.

    python3 steward-relay.py <session id> [<plugin data directory>] <<'EOF'
    <the message, worded for that conversation>
    EOF
    python3 steward-relay.py --rename <session id or key> [--said-at <time>] [<plugin data directory>] <<'EOF'
    <the new title>
    EOF
    python3 steward-relay.py --suggest-title <session id or key> [<plugin data directory>] <<'EOF'
    <the title to suggest>
    <why, on one or more lines>
    EOF
    python3 steward-relay.py --close [--confirmed] <session id or key> [<plugin data directory>]
    python3 steward-relay.py --open <folder> [--temp] [--tab | --show] [<plugin data directory>] <<'EOF'
    <the new conversation's first message>
    EOF
    python3 steward-relay.py --resume <session id or key> [--tab | --show] [<plugin data directory>] [<<'EOF'
    <a message for it, sent once it is open>
    EOF]
    python3 steward-relay.py --windows [<plugin data directory>]
    python3 steward-relay.py --list [<plugin data directory>]
    python3 steward-relay.py --handoff [<plugin data directory>] <<'EOF'
    <the user's words, where they should go, and why>
    EOF
    python3 steward-relay.py --take-lead <session id or key> --ask [<plugin data directory>]
    python3 steward-relay.py --take-lead <session id or key> [<plugin data directory>]
    python3 steward-relay.py --hand-over <session id or key> [<plugin data directory>] <<'EOF'
    <a short note for it: what you had asked of it, and who takes over>
    EOF
    python3 steward-relay.py --take <session id, key or exact title> [<plugin data directory>]
    python3 steward-relay.py --drop <session id, key or exact title> [<plugin data directory>]
    python3 steward-relay.py --all on|off [<plugin data directory>]
    python3 steward-relay.py --new on|off [<plugin data directory>]
    python3 steward-relay.py --archive <session id or key> [<session id or key> ...] [<plugin data directory>]
    python3 steward-relay.py --transfer <session id> <session id or key> [...] [--said-at <time>] [<plugin data directory>]
    python3 steward-relay.py --transfer <session id> --auto <session id or key> [<plugin data directory>] <<'EOF'
    <why it belongs to that supervisor, in a sentence or two>
    EOF
    python3 steward-relay.py --draft <session id or key> <row> [<plugin data directory>] <<'EOF'
    <the answer you suggest, worded as the user would send it>
    EOF
    python3 steward-relay.py --model <session id or key> <model or ''> [--effort <effort>] --said-at <time>
        [<plugin data directory>]

Run from the steward conversation: its session id comes from the variable its agent names in plan_agent.SELF_ENV,
CLAUDE_CODE_SESSION_ID in Claude Code, and its requests name it by its key (caller()), a Claude Code session id or
"<plan_agent.SOURCE_ID>:<session id>" for another agent's conversation, such as an Antigravity one's. A plugin data
directory named on the command line is the folder of Claude Code's plans only when a Claude Code conversation runs
this. Agent Tower delivers the
message to that conversation, so it arrives as the user's own message, approvals included, after a first line naming
this steward. Agent Tower first has the steward's own extension confirm that it ran this command, so give the message
in a here-document as above.

Of the stewards that manage a conversation, only its lead acts on it: sends it messages, renames, closes, resumes or
archives it. The others observe it. Each request carries the conversation's current lead term from stewards.json
(steward_table.py) and a sequence number that follows the requests for it already in the relay folder. It is written
as <id>.v4.json, which windows of older builds ignore. The window checks again right before it acts, and refuses a
request when this steward does not lead the conversation or the lead changed after the request was written; the script
prints the window's reason. When another steward already leads the conversation, the script refuses before it writes a
request.

--take-lead <key> --ask is for an observer the window refused: the window records the request and replies with a question for
the user. The script prints it and tells this steward to ask the user exactly that and end the turn. Only when the user's
next message clearly agrees, run --take-lead <key> without --ask. If the lead is open in a window, the window asks it
to hand the conversation over; otherwise this steward leads it at once. --hand-over <key> is run by the lead the user
agreed to replace, with a short note on standard input: the window sends it to the conversation after a first line of
its own, and the other steward leads the conversation from then on.

--rename gives the conversation a new title, once plan_common.check_title passes it: a rename is refused while the user's
title stands, within a day of the last rename by the conversation or a supervisor, for a title wider than
plan_common.TITLE_WIDTH, and for a date, a percentage or a word about progress in it. A rename the user asked for takes
--said-at with the time steward-peek.py --said <this steward's session id> prints for the user's message; it is held
only to the width, and the request carries "asked" and "saidAt" for the window to check that message as it does for
--transfer. When this steward renamed or suggested a title less than 30 minutes before, the script prints a reminder to
ask the user first, and still renames. A rename the user did not ask for is recorded as this steward's latest in its
titling record (plan_common.note_renamed).

--suggest-title renames nothing: it checks the title by its words alone and records it with the reason in this steward's
titling record (plan_common.note_suggestion), with the same 30-minute note. The same title for the same conversation is
recorded once. The script exits 0 when it recorded the suggestion.

--close closes its editor tab; the conversation is not deleted and can be
opened again from the session list. A conversation that is working, waiting for an answer or running background work is
closed only with --confirmed. --open starts a new conversation in the VS Code window whose first folder is <folder>,
sends it the message and prints its session id, or says that no window has the folder open. This steward leads the
conversation it opens. With --temp the new conversation is temporary: the session list does not show it, and once it is
closed Agent Tower deletes it from disk after a grace period. Use it for one-off work; an existing conversation cannot be
made temporary from here. The new conversation is one of this steward's own agent, so when that agent's conversations
cannot be temporary (plan_agent.TEMPORARY false, as for Antigravity, whose agy cannot delete one), the script refuses
--temp before it writes a request, and nothing is opened.
--windows prints the open windows and their folders.

--list prints this steward's whole list as steward.py --list gives it: a line for each conversation on it, the active
ones first and then the others, each of those marked inactive. The list at the start of each turn gives at most 30
active ones and counts the rest. It changes nothing and needs no message from the user.

--resume opens a conversation that no window shows, through Agent Tower, which picks the window (see below), and then
sends it the message, if one is given. One that is not running at all starts again that way, with no tab: in Agent
Tower's background process while the conversations run there, its program started once, and a tab the user opens
later takes up that same conversation. It is not done while a window shows the conversation; it says so. Only its lead
resumes a conversation; one with no lead any steward may resume, and then leads it. A
conversation opened with --open or --resume is ticked for this steward in the Supervisor panel; the printed answer
mentions the tick. Neither is done while this steward's list has 100 active conversations, the most it can have: a
conversation on it is active while it is open, at work, waiting for the user, asking the user a question in its plan or
running background work, for an hour after it was put on the list and for an hour after its last activity; the others
do not count toward that.

--open and --resume open no tab: the conversation runs in Agent Tower's background process, or with no page in the VS
Code window that opened it, takes the message as the user's, and is peeked and reported on as any conversation is; the
user sees it once they open it. With --tab it also gets a tab, opened in the background: behind the tab in front of its
editor group, the keyboard focus and the window in front left as they are, and Agent Tower tells the user in a
notification, in the window they are in, which conversation opened in which window, with a Show button that switches to
it. With --show the tab opens in front and its window comes to the front; give --show only when the user said they want
to look at that conversation now. The printed answer says which it was.

--handoff is run from a conversation a steward manages, not from the steward: it gives its lead something the
conversation thinks belongs elsewhere, and the lead gets it as a notice, not as the user's words. It is refused when no
steward leads the conversation or its lead is not open: no VS Code window shows it, and its agent does not go on in
Agent Tower's conversation host either. --to and --anyway are gone; the script says so.

--take and --drop tick or untick one conversation for this steward in the Supervisor panel, named by its session id, its
key, or its exact title (in a here-document instead, when it is awkward in a command line). --all turns "All, including
new ones" on or off, and --new "New conversations". The window that shows the steward makes the change only when the
latest message before this command in the steward conversation is one the user typed there; otherwise it prints why.

--archive <session id or key> [<session id or key> ...] [<plugin data directory>] asks the window showing the steward to
archive the named conversations in Agent Tower's session list; session ids and keys may be mixed. You can also give them
one per line in a here-document.
Give at most 50 per command; run it again for more. The window acts only when the user asked for the archive: the
latest message before the command must be one the user typed in the steward conversation, not a message from another
session, a notice or a handoff, and the command must not come from a subagent. It archives only conversations this
steward leads, and skips any that is working, waiting for the user or running background work, or that another process
runs while the window cannot see its state. Archiving requires an Agent Tower version with the archive interface and
affects only the session lists of projects open in VS Code windows on this machine. As with Archive on a row, the
conversation leaves its group and is unpinned. It can still be opened and run, and the user can unarchive it from the
list. The script prints one line per conversation: "Archived: ..." or "Not archived: ...: <reason>". It exits 0 only if
all were archived.

--transfer <target session id> <session id or key> [<session id or key> ...] [--said-at <time>] asks Agent Tower to move
up to 100 conversations at a time to the target Claude Code conversation. A here-document can
supply one session id or key per line. Agent Tower accepts the command only if this steward ran it itself, from the
shell tool of a Claude Code or an Antigravity conversation (src/supervisors/keys.js SCRIPT_SOURCES). A subagent cannot
run it for this steward. Agent Tower refuses a move to a Codex, OpenCode or Antigravity conversation. To move
conversations to a steward of one of those, the user unticks them in this steward's Supervisor panel and ticks them in
the target's Supervisor panel. Agent Tower moves the conversations on this
steward's list that this steward leads or that have no lead. It skips the target itself, any steward, conversations off
this steward's list and conversations being handed over to another steward. If another steward leads a conversation, the
script prints which one and skips the conversation. It skips a conversation while the target's list has 100 active
conversations. When the target's list holds 1000 conversations, the most it can hold, Agent Tower unticks the inactive
conversations idle longest on that list to make room and says which it unticked, and skips a conversation if none on
the target's list is inactive. Agent Tower unticks the moved conversations for this steward and ticks them for the
target in the Supervisor panel. The target becomes the lead for the moved conversations and is the only steward that
acts on them. Any other steward with a moved conversation on its list only observes that conversation. If the target was
not a steward, it becomes one and leaves all lists it was on. With "All, including new ones" on, the moved conversations
stay off this steward's list until the user turns the switch off and on again or this steward takes one back with
--take. "New conversations" does not add them back either. Agent Tower requires a request the user typed in this
steward's conversation no more than 30 minutes before the command. By default it uses the latest message the user typed
there. If the user typed another message in this steward's conversation after asking for the move, --said-at "<time>"
selects the request by the time steward-peek.py --said <this steward's session id> prints for it, such as
2026-01-15 09:30:00 UTC. Notices, handoffs, messages from other sessions and messages Agent Tower typed in from other
conversations do not count as messages the user typed. If Agent Tower typed the latest user message in this steward's
conversation from its Answer view, it refuses the move. The script prints the user's message that asked for the move,
then one "Moved: ..." or "Not moved: ...: <reason>" line per conversation. The final line says the target leads the
moved conversations and Agent Tower sent it one notice listing them. The script exits 0 only if all were moved. The
target's first message to each moved conversation starts with a line saying this steward handed it over at the user's
request.

--transfer <target session id> --auto <session id or key> moves one conversation on this steward's "byNew" list
(steward_table.py) to a Claude Code conversation that is already a steward, without the user's request. It reads the
reason from standard input and sends it with the request (`auto`, `text`); it takes no --said-at. The script refuses
before writing a request if the conversation is not on that list, the target is not a steward, no reason is given, more
than one conversation is given or --said-at is present. Agent Tower checks that the target is already a Claude Code
steward, this steward leads the conversation, the "New conversations" switch added it to this steward's list, and the
user has not ticked, unticked or moved it since. After the move, neither steward can use --auto on that conversation
again. The target's first message to the moved conversation starts with a line saying this steward moved it without the
user's request and giving this steward's reason.

--draft <session id or key> <row> [<plugin data directory>] reads a suggested answer from standard input and asks the
VS Code window that shows this steward to put it in Agent Tower's Answer view as a draft for the question on that row,
given by its number in the conversation's work plan, such as 3 or 2.1. It prints the window's reply and exits 0 only if
the window drafted the answer. If no window showing this steward takes the request, the script prints that none did.

--model <session id or key> <model or ''> [--effort <effort>] --said-at <time> asks for the conversation to use that
model, that effort or both from its next message; an empty model ('') changes only the effort. It is for a change the
user asked for, so --said-at is required: the time steward-peek.py --said <this steward's session id> prints for the
user's message, or that time in epoch milliseconds. supervising.request_model writes the request, first checking the
model and the effort against the choices in the conversation's model record when it has any; the window does the rest,
through Agent Tower for another agent's conversation.

A key "<source id>:<session id>" (steward_table.py) names another agent's conversation. An OpenCode session id, which
starts with ses_, also names one alone, and so does a Codex thread id or an Antigravity session id that this steward's
list holds only as that agent's conversation (steward_table.key_for); any other bare id is read as a Claude Code session
id. As with a Claude Code conversation, only the conversation's lead steward can send a plain message or run --rename,
--close, --resume or --archive. The VS Code window that shows the steward carries these requests out through Agent Tower; Agent Tower's
docs/protocol.md names the method for each. --take-lead, --hand-over and --suggest-title also accept the key. Agent Tower
sends a message as the user's in the window where the conversation is open, and refuses it while the conversation waits
for the user to approve a tool or answer a question. For --close, it closes the conversation's editor tab in the window
that shows it. --resume applies only when no VS Code window shows the conversation, and Agent Tower opens it in a window
whose session list includes it. A rename, close or resume request carries "source", the key's source id.

Agent Tower keeps the supervisors' table (steward_table.supervisors_dir(), with its relay folder and window entries), and the VS Code window that shows the steward carries out every request through
the conversations' sources, a Claude Code conversation's included. Each request this script writes then carries the
caller, "command" as `via` and the call (stamped()), and that window has the steward's own extension confirm the call
through Agent Tower's confirmRequest() instead of reading the steward's transcript.

A plain message, --rename, --take, --drop, --all, --new, --take-lead, --hand-over and --model go through the shared
functions in supervising.py, which the supervisor tools of Codex and OpenCode call too. They make the
checks above, write the request with the caller's key, "command" as `via` and the call as given, and wait for the
window's answer.
This script prints what supervising.describe() says of it.

Prints what happened and exits 0 when it was done, 1 otherwise.
"""

import json
import os
import re
import stat
import sys
import time
import uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from plan_path import SESSION_NAME, listed  # noqa: E402
from plan_common import epoch, note_suggestion, read_title, refused_write, title_fault, utc_minute, utf8_output  # noqa: E402
import plan_agent as A  # noqa: E402
import agent_states  # noqa: E402
import steward_table  # noqa: E402
import supervising  # noqa: E402
from supervising import (DROPPED, RELAY_DIR, SAID, TICKED, end, not_lead, old_build, plan_of, shows, soon_note,  # noqa: E402
                         title, write_request)

# Agent Tower stops taking a request after 60 seconds (src/supervisors/relay.js MAX_AGE_MS).
WAIT_SECONDS = 40
OPEN_WAIT_SECONDS = 50
# A resume waits for a tab to show the conversation (30 seconds), for a long one to load (up to 3 minutes) and then for
# it to take the message (20 seconds more). The script waits less, to stay inside a tool call's time; the window goes on.
RESUME_WAIT_SECONDS = 110
# Up to 5 seconds until a window's next pass takes the request, up to 6.5 more to find the steward's call, and about
# 40 for Agent Tower's deliver() to settle; its closeConversation() takes about 30.
OTHER_WAIT_SECONDS = 55
SUGGESTED = ('Not renamed: "%s" is kept as a suggestion for %s. Put it to the user once in your reply with the reason. If '
             "they agree, rename it with --rename %s --said-at <the time of their message>.")


WINDOWS_DIR = steward_table.WINDOWS_DIR
FLAGS = ("--rename", "--close", "--open", "--resume", "--handoff", "--take", "--drop", "--all", "--new", "--archive",
         "--take-lead", "--hand-over", "--transfer", "--draft", "--suggest-title", "--model")
ROW = re.compile(r"^[0-9]+(\.[0-9]+)*$")
# Agent Tower archives at most this many in one call.
ARCHIVE_MAX = 50
TRANSFER_MAX = 100
# How much of an --auto transfer's reason goes into the request.
MAX_REASON = 500
LIST = ("--take", "--drop", "--all", "--new")
SWITCHES = ("--all", "--new")
# Each takes the next argument.
VALUED = SWITCHES
MODIFIERS = ("--confirmed", "--windows", "--ask", "--temp", "--tab", "--show")
# Flags this script no longer takes, without their "--", each with the reason printed when one is passed.
GONE = {
    "anyway": "only a conversation's lead sends it messages",
    "to": "a hand-off always goes to the conversation's lead supervisor",
}
# Each action supervising.py carries out, with the kind of request function that runs it.
SHARED = {"": "relay", "--rename": "relay", "--take": "manage", "--drop": "manage", "--all": "manage", "--new": "manage",
          "--take-lead": "take-lead", "--hand-over": "hand-over"}
# Added to the window's refusal of a conversation named by a bare id read as a Claude Code session id, when the
# refusal says this steward does not manage it.
NOT_MANAGED = "not one this supervisor manages"
BARE_HINT = (" %s was read as a Claude Code session id; name a Codex conversation codex:<thread id>, an Antigravity one "
             "antigravity:<session id> and an OpenCode one opencode:<session id>.")
TEMPORARY = " It is a temporary conversation: the session list does not show it, and it is deleted from disk a while after it is closed."
NOT_TEMPORARY = " It could not be made temporary (%s)."
# For --open --temp from a steward whose agent's conversations cannot be temporary (plan_agent.TEMPORARY).
NO_TEMPORARY = ("Not done: %s conversations cannot be temporary, and the conversation you open would be one, so nothing "
                "was opened. Tell the user, and open it without --temp only if they want an ordinary conversation.")
# How the tab of a conversation --open or --resume opened came up (the answer's "shown").
SHOWN = {
    "none": " No tab was opened for it: it runs in the background, and the user sees it when they open it.",
    "background": " Its tab opened in the background, so the user's window and tab did not change; Agent Tower told the user"
                  " where it opened, with a Show button.",
    "front": " Its tab opened in front, and its window was brought to the front.",
}
LEADS = " You are its lead supervisor."
# For a conversation the window opened without ticking it.
NOT_TICKED = (" It was not ticked for you in the Supervisor panel (%s), so you do not manage it. Act on the reason in "
              "brackets, then run --take for this one; when your list has 100 active conversations, untick another "
              "with --drop first.")
NOT_TICKED_UNSAID = (" It was not ticked for you in the Supervisor panel, so you do not manage it; the window gave no "
                     "reason. If your list has 100 active conversations, untick another with --drop, then run --take for "
                     "this one.")
MADE_ROOM = (" To make room, the window unticked %s, the inactive conversation on your list that had been idle longest: "
             "your list held 1000 conversations, the most it can hold.")
DONE = {
    "--close": "Closed: the conversation's tab was closed; it is not deleted and can be opened again from the session list.",
    "--open": "Opened: a new conversation was started and its first message sent.",
}
DRAFTED_HERE = ("Drafted: it is now the draft of that question in Agent Tower's Answer view, in the VS Code window that "
                "shows you. Nothing was sent; the user may change it and send it as their own answer. Tell the user in one "
                "line that it is there.")
DRAFT_NOT = {
    "kept": "Not drafted: the user has written their own answer to it there, and that stays.",
    "notAsked": "Not drafted: %s.",
}
HANDED = ("Handed off to your lead supervisor %s, marked as not from the user. Tell the user so in one sentence and leave "
          "the rest to the supervisor.")
NOT_HANDED = " Say in your reply where it seems to belong, so the user decides."
# --list for a conversation with nothing on its list.
NOTHING_LISTED = ("No conversation is on your list now. The user ticks conversations for you in Agent Tower's Supervisor "
                  "panel, or asks you in this conversation to take one with --take.")


windows = steward_table.open_windows
SCRIPT = "steward-relay.py"


def caller():
    """The key of the conversation running this command (steward_table.py): the session id its agent names in
    plan_agent.SELF_ENV, a Claude Code one in lower case and another agent's as "<plan_agent.SOURCE_ID>:<session id>";
    "" when it names none."""
    sid = os.environ.get(A.SELF_ENV, "") if A.SELF_ENV else ""
    if not SESSION_NAME.match(sid):
        return ""
    return sid.lower() if A.SOURCE_ID == steward_table.CLAUDE else steward_table.managed_id("%s:%s" % (A.SOURCE_ID, sid))


def not_run(supervisor=True):
    """What is printed when caller() names no conversation: one run from the supervisor conversation, or with
    `supervisor` false, from a conversation of this agent."""
    if not A.SELF_ENV:
        return "Not done: %s does not say which conversation runs a command; use its supervisor tools instead." % A.AGENT
    where = "the supervisor conversation" if supervisor else "%s %s conversation" % ("an" if A.AGENT[:1] in "AEIOU" else "a", A.AGENT)
    return "Not done: %s is not set, so this was not run from %s." % (A.SELF_ENV, where)


def folders(given):
    """(the folder of Claude Code's plans, the folder of the supervisors' table, its relay folder and window entries).
    `given` is the plugin data directory named on the command line, "" when none was. It is the folder of Claude Code's
    plans only when a Claude Code conversation runs this; for another agent's, that folder is found as when none is
    named, as the other agents' supervisor tools find it."""
    plans = given if given and A.SOURCE_ID == steward_table.CLAUDE else steward_table.claude_plans()
    return plans, steward_table.supervisors_dir(plans)


def stamped(request, me, text, **fields):
    """`request` with the caller, "command" as `via` and the call it came from, as supervising.py writes them: while
    Agent Tower keeps the supervisors' table, it asks the caller's own extension, through confirmRequest() with the
    request's action as the kind, whether the conversation ran this command (Agent Tower's docs/protocol.md, "Supervisor
    request kinds"). `fields` are the ones that kind has, each always given."""
    call = {"tool": SCRIPT, "text": text}
    call.update(fields)
    request.update({"caller": me, "via": "command", "call": call})
    return request


def window_lines(found):
    """The open windows and their folders, one line each, as --windows prints them."""
    return ["%s: %s" % (w.get("name") or "(untitled)", ", ".join(w.get("folders") or []) or "(no folder)") for w in found] \
        or ["No open VS Code window with Agent Tower was found."]


stewards_table = steward_table.read


def handoff_check(data, me, table):
    """(why the hand-off cannot be made, or "", the lead it goes to). `table` is the supervisors' table, already
    read."""
    if not steward_table.stewards_of(table, me):
        return "Not done: no supervisor manages this conversation." + NOT_HANDED, ""
    lead = steward_table.lead_of(table, me)
    if not lead:
        return "Not done: the supervisors of this conversation only observe it now." + NOT_HANDED, ""
    if not any(shows(w, lead) for w in windows(data)) and not agent_states.in_host(lead):
        return "Not done: its lead supervisor is not open in a VS Code window." + NOT_HANDED, lead
    return "", lead


def made_room(r):
    m = r.get("madeRoom") if isinstance(r.get("madeRoom"), dict) else {}
    key = m.get("key") if isinstance(m.get("key"), str) else ""
    if not key:
        return ""
    title = m.get("title") if isinstance(m.get("title"), str) else ""
    return MADE_ROOM % ('"%s" (%s)' % (title, key) if title else key)


def ticked_said(r):
    if r.get("ticked") is True:
        return TICKED + made_room(r) + LEADS
    if r.get("ticked") is False:
        why = r.get("tickedReason")
        return NOT_TICKED % why.rstrip(".") if isinstance(why, str) and why.strip() else NOT_TICKED_UNSAID
    return ""


def input_given():
    """Whether standard input may hold a here-document. A terminal cannot, and neither can a socket: when one command
    on a line has a here-document, the others read the agent's own input, a socket that never ends."""
    try:
        return not sys.stdin.isatty() and not stat.S_ISSOCK(os.fstat(sys.stdin.fileno()).st_mode)
    except (OSError, ValueError):
        return False


def resume_said(r, text):
    """What a resume's answer says, and whether it was all done. It names no window or tab, because Agent Tower and the
    conversation's source choose them."""
    outcome, reason = r.get("outcome", ""), r.get("reason") or r.get("outcome", "")
    place = "with no tab" if r.get("shown") == "none" else "in a VS Code window"
    ticked = ticked_said(r)
    shown = SHOWN.get(r.get("shown"), "") if r.get("shown") != "none" else " It runs in the background, and the user sees it when they open it."
    if outcome == "submitted":
        return ("Opened: the conversation was opened %s%s%s%s" % (place, (
            ", and the message was sent as the user's message." if text else "."), shown, ticked)), True
    if r.get("opened") is True:
        if outcome == "uncertain":
            return "Opened %s, but it is unclear whether the message was sent: %s.%s" % (place, reason, ticked), False
        return "Opened %s, but the message was not sent: %s.%s" % (place, reason, ticked), False
    if outcome == "uncertain":
        return "Unclear whether it was opened: %s" % reason, False
    return "Not done: %s" % reason, False


def written(directory, request):
    """supervising.write_request(). A write refused where this agent says why that happens (refused_write) is printed
    with that, and (None, None) returned; any other error is raised as before."""
    try:
        return write_request(directory, request)
    except OSError as e:
        why = refused_write(e)
        if not why:
            raise
        print("Not done: the request could not be written (%s).%s" % (e, why))
        return None, None


def read_input():
    # Read as bytes: on Windows the console code page would otherwise decode the message, and fail on Chinese.
    raw = sys.stdin.buffer.read()
    try:
        return raw.decode("utf-8").strip()
    except UnicodeDecodeError:
        return raw.decode("utf-8", "replace").strip()


USAGE = ("usage: steward-relay.py [--rename | --close [--confirmed] | --open [--temp] [--tab | --show] | --resume [--tab | --show]]"
         " <session id, key or folder> [<plugin data directory>] < text\n"
         "       steward-relay.py --rename <session id or key> [--said-at <time>] [<plugin data directory>] < title\n"
         "       steward-relay.py --suggest-title <session id or key> [<plugin data directory>] < title and reason\n"
         "       steward-relay.py --list [<plugin data directory>]\n"
         "       steward-relay.py --handoff [<plugin data directory>] < text\n"
         "       steward-relay.py --take-lead <session id or key> [--ask] [<plugin data directory>]\n"
         "       steward-relay.py --hand-over <session id or key> [<plugin data directory>] < note\n"
         "       steward-relay.py --take | --drop <session id, key or title> [<plugin data directory>]\n"
         "       steward-relay.py --all | --new on|off [<plugin data directory>]\n"
         "       steward-relay.py --archive <session id or key> [<session id or key> ...] [<plugin data directory>]\n"
         "       steward-relay.py --transfer <session id> <session id or key> [...] [--said-at <time>] [<plugin data directory>]\n"
         "       steward-relay.py --transfer <session id> --auto <session id or key> [<plugin data directory>] < reason\n"
         "       steward-relay.py --model <session id or key> <model or ''> [--effort <effort>] --said-at <time> [<plugin data directory>]")


def gone(args):
    """The usage error for a flag this script no longer takes, or ""."""
    flag = next((a[2:] for a in args if a.startswith("--") and a[2:] in GONE), "")
    return "usage error: --%s is gone: %s.\n%s" % (flag, GONE[flag], USAGE) if flag else ""


def named_key(given, sup):
    """steward_table.key_for(given) over this steward's list in the table in `sup`: (key, why)."""
    return steward_table.key_for(stewards_table(sup), caller(), given)


def hinted(line, given, key):
    """`line`, with BARE_HINT after it when it refuses `key`, read from the bare id `given` as a Claude Code session id,
    as a conversation this steward does not manage."""
    bare = isinstance(given, str) and ":" not in given and key and not steward_table.is_other(key)
    return line + BARE_HINT % given if bare and NOT_MANAGED in line else line


def archive(args):
    """--archive, as the paragraph about it at the top of this file says."""
    rest = [a for a in args if a != "--archive"]
    if any(a in FLAGS + MODIFIERS + VALUED for a in rest):
        print(USAGE)
        return 2
    data, sup = folders(rest.pop() if rest and os.path.isabs(rest[-1]) else "")
    names = rest or (read_input().split() if not sys.stdin.isatty() else [])
    ids = []
    for n in names:
        sid, why = named_key(n, sup)
        if why:
            print("Not done: %s." % why)
            return 1
        if not sid:
            print("Not done: %s is neither a Claude Code session id nor a key." % n)
            return 1
        if steward_table.is_other(sid) and not steward_table.allowed(sid):
            print("Not done: a supervisor cannot act on conversations of %s." % steward_table.label_of(sid))
            return 1
        if sid not in ids:
            ids.append(sid)
    if not ids:
        print("Not done: no conversation was named.")
        return 1
    if len(ids) > ARCHIVE_MAX:
        print("Not done: %d conversations were named; give at most %d at a time." % (len(ids), ARCHIVE_MAX))
        return 1
    me = caller()
    if not me:
        print(not_run())
        return 1
    table = stewards_table(sup)
    refused = [(sid, not_lead(table, me, sid)) for sid in ids]
    for sid, why in refused:
        if why:
            t = steward_table.title_of(table, sid)
            print("Not archived: %s: %s" % ('"%s" (%s)' % (t, sid) if t else sid, why))
    ids = [sid for sid, why in refused if not why]
    if not ids:
        return 1
    directory = os.path.join(sup, RELAY_DIR)
    rid = str(uuid.uuid4())
    request_file, result = written(directory, stamped({
        "id": rid, "action": "archive", "to": ids[0], "ids": ids, "text": "", "steward": me,
        "term": steward_table.term_of(table, ids[0]), "terms": {sid: steward_table.term_of(table, sid) for sid in ids},
        "at": int(time.time() * 1000)}, me, "", ids=" ".join(ids)))
    if request_file is None:
        return 1
    deadline = time.time() + WAIT_SECONDS
    while time.time() < deadline:
        if os.path.exists(result):
            try:
                with open(result, encoding="utf-8") as fh:
                    r = json.load(fh)
            except (OSError, ValueError):
                time.sleep(0.2)
                continue
            try:
                os.remove(result)
            except OSError:
                pass
            each = [e for e in listed(r.get("results")) if isinstance(e, dict)]
            if not each:
                print("Not done: %s." % (r.get("reason") or r.get("outcome") or "no answer"))
                return 1
            for e in each:
                sid = str(e.get("sessionId") or "")
                who = '"%s" (%s)' % (e.get("title"), sid) if e.get("title") else sid
                if e.get("outcome") == "archived":
                    print("Archived: %s." % who)
                else:
                    print("Not archived: %s: %s" % (who, end(e.get("reason") or e.get("outcome") or "no reason given")))
            return 0 if all(e.get("outcome") == "archived" for e in each) and len(each) == len(refused) else 1
        time.sleep(0.25)
    try:
        os.remove(request_file)
        print("Not done: nothing took the request. %s." % (steward_table.CARRIED_BY % "this supervisor") + old_build(sup, me))
    except OSError:
        print("Unclear whether it was done: a window took the request but gave no answer in time.")
    return 1


def said_at(text):
    """Parses a time as steward-peek.py --said prints it ("2026-01-15 09:30:00 UTC"), or an ISO time read as UTC when it
    has no zone, into milliseconds since the epoch; None when it does not parse."""
    t = str(text or "").strip()
    seconds = epoch(t[:-4] if t.endswith(" UTC") else t)
    return None if seconds is None else int(seconds * 1000)


def transfer(args):
    """--transfer, as the paragraph about it at the top of this file says."""
    rest, at, i, auto = [], 0, 0, False
    while i < len(args):
        a = args[i]
        if a == "--auto":
            auto = True
            i += 1
            continue
        if a == "--said-at":
            if i + 1 >= len(args) or at:
                print(USAGE)
                return 2
            at = said_at(args[i + 1])
            if at is None:
                print('Not done: --said-at takes a time as steward-peek.py --said prints it, such as "2026-01-15 09:30:00 UTC".')
                return 2
            i += 2
            continue
        if a != "--transfer":
            rest.append(a)
        i += 1
    if any(a in FLAGS + MODIFIERS + VALUED for a in rest) or not rest:
        print(USAGE)
        return 2
    data, sup = folders(rest.pop() if len(rest) > 1 and os.path.isabs(rest[-1]) else "")
    target = steward_table.managed_id(rest[0])
    if not target or steward_table.is_other(target):
        print("Not done: %s is not a Claude Code session id; only a Claude Code conversation can be a supervisor." % rest[0])
        return 1
    if auto and (at or len(rest) != 2):
        print("Not done: --auto takes exactly one conversation and no --said-at.")
        return 2
    reason = (read_input() if not sys.stdin.isatty() else "") if auto else ""
    if auto and not reason:
        print("Not done: --auto needs a reason, in a here-document.")
        return 1
    names = rest[1:] or (read_input().split() if not sys.stdin.isatty() else [])
    me = caller()
    if not me:
        print(not_run())
        return 1
    if target == me:
        print("Not done: the target is this supervisor itself.")
        return 1
    keys = []
    for n in names:
        key, why = named_key(n, sup)
        if why:
            print("Not done: %s." % why)
            return 1
        if not key:
            print("Not done: %s is neither a Claude Code session id nor a key." % n)
            return 1
        if key not in keys:
            keys.append(key)
    named = list(keys)
    if not keys:
        print("Not done: no conversation was named.")
        return 1
    if len(keys) > TRANSFER_MAX:
        print("Not done: %d conversations were named; give at most %d at a time." % (len(keys), TRANSFER_MAX))
        return 1
    table = stewards_table(sup)
    if auto and target not in table:
        print("Not done: %s is not a supervisor." % target)
        return 1
    joined = steward_table.by_new(table, me) if auto else []
    refused = []
    for key in keys:
        lead = steward_table.lead_of(table, key)
        why = "it is the target" if key == target else "it is a supervisor" if key in table \
            else "it is not on your list" if not steward_table.manages(table, me, key) \
            else "it is led by %s; you observe it" % steward_table.name_of(table, lead) if lead and lead != me \
            else ("it did not join your list through New conversations, or the user ticked, unticked or moved it since; "
                  "move it only at the user's request") if auto and key not in joined else ""
        refused.append((key, why))
    for key, why in refused:
        if why:
            t = steward_table.title_of(table, key)
            print("Not moved: %s: %s." % ('"%s" (%s)' % (t, key) if t else key, why))
    keys = [key for key, why in refused if not why]
    if not keys:
        return 1
    directory = os.path.join(sup, RELAY_DIR)
    text = reason[:MAX_REASON] if auto else ""
    request_file, result = written(directory, stamped({
        "id": str(uuid.uuid4()), "action": "transfer", "to": target, "ids": keys, "named": named, "text": text, "steward": me,
        "saidAt": at, "terms": {key: steward_table.term_of(table, key) for key in keys}, "at": int(time.time() * 1000),
        **({"auto": True} if auto else {})}, me, text, to=target, ids=" ".join(named), auto=auto))
    if request_file is None:
        return 1
    deadline = time.time() + WAIT_SECONDS
    while time.time() < deadline:
        if os.path.exists(result):
            try:
                with open(result, encoding="utf-8") as fh:
                    r = json.load(fh)
            except (OSError, ValueError):
                time.sleep(0.2)
                continue
            try:
                os.remove(result)
            except OSError:
                pass
            said = r.get("said") if isinstance(r.get("said"), dict) else {}
            if said.get("text"):
                print('The user\'s message that asked for it: %s UTC, "%s"' % (
                    time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime((said.get("at") or 0) / 1000)), said["text"]))
            each = [e for e in listed(r.get("results")) if isinstance(e, dict)]
            if not each:
                print("Not done: %s" % end(r.get("reason") or r.get("outcome") or "no answer"))
                return 1
            for e in each:
                key = str(e.get("key") or "")
                who = '"%s" (%s)' % (e.get("title"), key) if e.get("title") else key
                if e.get("outcome") == "moved":
                    print("Moved: %s." % who)
                else:
                    print("Not moved: %s: %s" % (who, end(e.get("reason") or e.get("outcome") or "no reason given")))
            if isinstance(r.get("targetLine"), str) and r["targetLine"]:
                print(r["targetLine"])
            return 0 if all(e.get("outcome") == "moved" for e in each) and len(each) == len(refused) else 1
        time.sleep(0.25)
    try:
        os.remove(request_file)
        print("Not done: nothing took the request. %s." % (steward_table.CARRIED_BY % "this supervisor") + old_build(sup, me))
    except OSError:
        print("Unclear whether it was done: a window took the request but gave no answer in time.")
    return 1


def model(args):
    """--model, as the paragraph about it at the top of this file says."""
    rest, given, i = [], {}, 0
    while i < len(args):
        a = args[i]
        if a in ("--effort", "--said-at"):
            if i + 1 >= len(args) or a in given:
                print(USAGE)
                return 2
            given[a] = args[i + 1]
            i += 2
            continue
        if a != "--model":
            rest.append(a)
        i += 1
    # A model id is never an absolute path, so one last is the plugin data directory.
    data, sup = folders(rest.pop() if len(rest) > 1 and os.path.isabs(rest[-1]) else "")
    if any(a in FLAGS + MODIFIERS + VALUED for a in rest) or len(rest) != 2:
        print(USAGE)
        return 2
    at = None
    if "--said-at" in given:
        raw = given["--said-at"].strip()
        at = int(raw) if raw.isdigit() else said_at(raw)
        if not at:
            print('Not done: --said-at takes a time as steward-peek.py --said prints it, such as "2026-01-15 09:30:00 UTC", '
                  "or that time in epoch milliseconds.")
            return 2
    me = caller()
    if not me:
        print(not_run())
        return 1
    key, why = named_key(rest[0], sup)
    if why:
        print("Not done: %s." % why)
        return 1
    key = key or rest[0]
    other = steward_table.is_other(steward_table.managed_id(key))
    wait = OTHER_WAIT_SECONDS if other else WAIT_SECONDS
    got = supervising.request_model(me, key, rest[1], given.get("--effort", ""), via="command", data=data,
                                    wait=wait, claimed_wait=wait, said_at=at)
    print(hinted(supervising.describe(got, "model"), rest[0], key))
    return 0 if supervising.succeeded(got, "model") else 1


def suggest_title(args):
    """--suggest-title, as the paragraph about it at the top of this file says."""
    rest = [a for a in args if a != "--suggest-title"]
    if any(a in FLAGS + MODIFIERS + VALUED or a == "--said-at" for a in rest) or not 1 <= len(rest) <= 2 \
            or (len(rest) == 2 and not os.path.isabs(rest[1])):
        print(USAGE)
        return 2
    data, sup = folders(rest[1] if len(rest) == 2 else "")
    key, why = named_key(rest[0], sup)
    if why:
        print("Not done: %s." % why)
        return 1
    if not key:
        print("Not done: %s is neither a Claude Code session id nor a key." % rest[0])
        return 1
    if steward_table.is_other(key) and not steward_table.allowed(key):
        print("Not done: a supervisor cannot act on conversations of %s." % steward_table.label_of(key))
        return 1
    me = caller()
    if not me:
        print(not_run())
        return 1
    table = stewards_table(sup)
    if not steward_table.manages(table, me, key):
        print('Not done: %s is not on your list.' % ('"%s" (%s)' % (title(table, key), key) if title(table, key) != key else key))
        return 1
    refused = not_lead(table, me, key)
    if refused:
        print("Not done: " + refused)
        return 1
    lines = read_input().splitlines() if not sys.stdin.isatty() else []
    new = lines[0].strip() if lines else ""
    why = "\n".join(lines[1:]).strip()
    if not new:
        print("Not done: nothing on standard input.")
        return 1
    if not why:
        print("Not done: give the reason on the lines after the title.")
        return 1
    fault = title_fault(new)
    if fault:
        print("Not done: %s." % fault)
        return 1
    plan = plan_of(data, table, key)
    was = ((read_title(plan) or {}).get("title") if plan else "") or steward_table.title_of(table, key)
    new = " ".join(new.split())
    if " ".join(was.split()) == new:
        print('Not noted: "%s" is the title already.' % new)
        return 1
    # Where a rename through supervising.py keeps this steward's titling record too.
    mine = supervising.titling_plan({"plans": data}, sup, me)
    soon = soon_note(mine)
    try:
        earlier = note_suggestion(mine, key, was, new, why)
    except OSError as e:
        print("Not done: your titling record could not be written (%s).%s" % (e, refused_write(e)))
        return 1
    if earlier:
        print('Not noted: "%s" was already suggested at %s; do not bring it up again.'
              % (new, utc_minute(earlier["at"]) if earlier["at"] else "an unrecorded time"))
        return 1
    if soon:
        print(soon)
    print(SUGGESTED % (new, '"%s"' % was if was else key, key))
    return 0


def whole_list(args):
    """--list: the whole list of the steward running this, as steward.py --list gives it."""
    rest = [a for a in args if a != "--list"]
    if len(rest) > 1 or any(not os.path.isabs(a) for a in rest):
        print(USAGE)
        return 2
    me = caller()
    if not me:
        print(not_run())
        return 1
    data, sup = folders(rest[0] if rest else "")
    if me not in stewards_table(sup):
        print(NOTHING_LISTED)
        return 0
    import steward
    own = data if A.SOURCE_ID == steward_table.CLAUDE else steward.own_dir(rest)
    print(steward.turn_text(me, sup, own, record=False) or NOTHING_LISTED)
    return 0


def main(argv):
    utf8_output()
    args = argv[1:]
    said = gone(args)
    if said:
        print(said)
        return 2
    if "--list" in args:
        return whole_list(args)
    if "--archive" in args:
        return archive(args)
    if "--transfer" in args:
        return transfer(args)
    if "--suggest-title" in args:
        return suggest_title(args)
    if "--model" in args:
        return model(args)
    said_at_ms = 0
    if "--said-at" in args:
        i = args.index("--said-at")
        if "--rename" not in args or i + 1 >= len(args) or args.count("--said-at") > 1:
            print(USAGE)
            return 2
        said_at_ms = said_at(args[i + 1])
        if said_at_ms is None:
            print('Not done: --said-at takes a time as steward-peek.py --said prints it, such as "2026-01-15 09:30:00 UTC".')
            return 2
        args = args[:i] + args[i + 2:]
    action = next((a for a in args if a in FLAGS), "")
    confirmed = "--confirmed" in args
    listing = "--windows" in args
    asking = "--ask" in args
    temporary = "--temp" in args
    tabbing = "--tab" in args
    showing = "--show" in args
    valued, rest, i, bad = {}, [], 0, False
    while i < len(args):
        a = args[i]
        if a in VALUED:
            if i + 1 >= len(args) or a in valued:
                bad = True
            else:
                valued[a] = args[i + 1]
            i += 2
            continue
        if a not in FLAGS + MODIFIERS:
            rest.append(a)
        i += 1
    if listing:
        for line in window_lines(windows(folders(rest[0] if rest else "")[1])):
            print(line)
        return 0
    handing = action == "--handoff"
    switching = action in SWITCHES
    naming = action in ("--take", "--drop")
    taking = action == "--take-lead"
    giving = action == "--hand-over"
    drafting = action == "--draft"
    row = rest.pop(1) if drafting and len(rest) > 1 else ""
    # A here-document names the conversation only when no argument does.
    unnamed = naming and all(os.path.isabs(a) for a in rest)
    named = " ".join(read_input().split()) if unnamed and input_given() else ""
    # For these the first argument, if any, is the plugin data directory.
    if handing or switching or unnamed:
        rest = [""] + rest
    target = named or (rest[0] if rest else "")
    opening = action == "--open"
    if bad or (opening and not os.path.isabs(target)) \
            or (not opening and not handing and not switching and not naming and not steward_table.managed_id(target)) \
            or (confirmed and action != "--close") or (asking and not taking) or (temporary and not opening) \
            or ((tabbing or showing) and action not in ("--open", "--resume")) or (tabbing and showing) \
            or len([a for a in args if a in FLAGS]) > 1 \
            or len(rest) > 2 or (switching and valued.get(action) not in ("on", "off")) or (drafting and not ROW.match(row)):
        print(USAGE)
        return 2
    if temporary and not getattr(A, "TEMPORARY", True):
        print(NO_TEMPORARY % A.AGENT)
        return 1
    other = not opening and not handing and not switching and not naming and steward_table.is_other(steward_table.managed_id(target))
    if other and not steward_table.allowed(target):
        print("Not done: a supervisor cannot send to conversations of %s." % steward_table.label_of(target))
        return 1
    me = caller()
    if not me:
        print(not_run(supervisor=action != "--handoff"))
        return 1
    resuming = action == "--resume"
    text = ""
    # A resume's message is optional. Without a here-document or a pipe, the read would wait forever.
    if action not in ("--close", "--take-lead") + LIST and input_given():
        text = read_input()
    if not text and action not in ("--close", "--resume", "--take-lead") + LIST:
        print("Not done: nothing on standard input.")
        return 1
    if naming and not target:
        print("Not done: no conversation was named.")
        return 1
    data, sup = folders(rest[1] if len(rest) > 1 else "")
    given = target
    if not (opening or handing or switching or naming):
        target, why = named_key(given, sup)
        if why:
            print("Not done: %s." % why)
            return 1
        other = steward_table.is_other(target)
    if action in SHARED:
        return shared(action, me, valued[action] if switching else target, text, data, said_at_ms, asking, other, given)
    target = target if opening else "" if handing else steward_table.managed_id(target)
    table = stewards_table(sup)
    if not opening and not handing:
        refused = not_lead(table, me, target)
        if refused:
            print("Not done: %s" % refused)
            return 1
    if handing:
        said, target = handoff_check(sup, me, table)
        if said:
            print(said)
            return 1
    rid = str(uuid.uuid4())
    request = {"id": rid, "action": action[2:], "to": target, "text": text, "at": int(time.time() * 1000)}
    request["from" if handing else "steward"] = me
    if not opening:
        request["term"] = steward_table.term_of(table, me if handing else target)
    if drafting:
        request["row"] = row
    # Agent Tower closes and opens a conversation of any agent through its source, and finds the window for it.
    if action in ("--close", "--resume"):
        request["source"] = steward_table.parse(target)[0]
    if confirmed:
        request["confirmed"] = True
    if temporary:
        request["temp"] = True
    # The call names --tab and --show only when given, as the command's own words have them.
    shown = dict({"tab": True} if tabbing else {}, **({"show": True} if showing else {}))
    request.update(shown)
    stamped(request, me, text, **{"--close": {"to": target, "confirmed": confirmed}, "--open": dict({"folder": target, "temp": temporary}, **shown),
                                  "--resume": dict({"to": target}, **shown), "--handoff": {}, "--draft": {"to": target, "row": row}}[action])
    directory = os.path.join(sup, RELAY_DIR)
    request_file, result = written(directory, request)
    if request_file is None:
        return 1
    # An open also waits for the new tab to send its first message, and a resume for the panel to show the conversation.
    deadline = time.time() + (RESUME_WAIT_SECONDS if resuming else OPEN_WAIT_SECONDS if opening else OTHER_WAIT_SECONDS)
    while time.time() < deadline:
        if os.path.exists(result):
            try:
                with open(result, encoding="utf-8") as fh:
                    r = json.load(fh)
            except (OSError, ValueError):
                time.sleep(0.2)
                continue
            try:
                os.remove(result)
            except OSError:
                pass
            outcome = r.get("outcome", "")
            reason = r.get("reason") or ""
            if resuming:
                line, done = resume_said(r, text)
                print(line)
                return 0 if done else 1
            if handing:
                sid = r.get("steward") or target
                if outcome == "submitted":
                    print(HANDED % ('"%s" (%s)' % (r.get("stewardTitle"), sid) if r.get("stewardTitle") else sid or "(unknown)"))
                    return 0
                print("Not done: %s%s" % (end(reason or outcome), NOT_HANDED))
                return 1
            if drafting:
                if outcome == "drafted":
                    print(DRAFTED_HERE)
                    return 0
                said = DRAFT_NOT.get(outcome, "Not drafted: %s.")
                print(said % end(reason or outcome).rstrip(".") if "%s" in said else said)
                return 1
            if outcome == "submitted":
                made = "" if not temporary else TEMPORARY if r.get("temporary") is True \
                    else NOT_TEMPORARY % (r.get("temporaryReason") or "the window did not say why")
                print(DONE.get(action, SAID["submitted"]) + (SHOWN.get(r.get("shown"), "") if opening else "")
                      + (ticked_said(r) if opening else TICKED if r.get("ticked") is True else "") + made)
                dropped = [d for d in r.get("dropped") or [] if isinstance(d, str)]
                if dropped:
                    print(DROPPED % ", ".join('"%s"' % d for d in dropped))
                if opening:
                    sid = r.get("sessionId") or ""
                    print("Session id: %s" % sid if sid else "Its session id was not known yet; it is in the Supervisor panel.")
                return 0
            print(hinted("%s: %s" % ("Not done" if outcome != "uncertain" else SAID["uncertain"], reason or outcome), given, target))
            return 1
        time.sleep(0.25)
    try:
        os.remove(request_file)
        if opening:
            print("Not done: no VS Code window whose first folder is that folder took the request. Run --windows to see the "
                  "open ones.")
        elif other or drafting:
            print("Not done: nothing took the request. %s." % (steward_table.CARRIED_BY % "this supervisor") + old_build(sup, me))
        elif handing:
            print("Not done: nothing took the request. %s." % (steward_table.CARRIED_BY % "the conversation handing it off") + NOT_HANDED)
        else:
            print("Not done: nothing took the request. %s." % (steward_table.CARRIED_BY % "this supervisor"))
    except OSError:
        if resuming:
            print("Still opening: the VS Code window showing this supervisor conversation took the request, and Agent Tower is "
                  "opening the conversation; a long one can take a few minutes to load, and %s. Check later with "
                  "steward-peek.py %s whether it is open." % ("the message is sent once it has" if text else "nothing more is needed", target))
        else:
            print("Unclear whether it was done: a window took the request but gave no answer in time.")
    return 1


def shared(action, me, given, text, data, said_at_ms, asking, other, named=""):
    """Runs `action` through supervising.py; `given` is the conversation's key, or on or off, or the conversation as the
    command named it for --take and --drop. `named` is the conversation as the command named it."""
    kind = SHARED[action]
    # The command waits the same time for a window to take the request and, once one has, for its answer.
    wait = OTHER_WAIT_SECONDS if other and action != "--take-lead" else WAIT_SECONDS
    how = {"via": "command", "data": data, "wait": wait, "claimed_wait": wait}
    if kind == "relay":
        got = supervising.request_relay(me, given, text, action="rename" if action else "send", said_at=said_at_ms or None, **how)
    elif kind == "manage":
        switch = action in SWITCHES
        got = supervising.request_manage(me, action[2:], key="" if switch else given, value=given if switch else "", **how)
    elif kind == "take-lead":
        got = supervising.request_take_lead(me, given, ask=asking, **how)
    else:
        got = supervising.request_hand_over(me, given, text, **how)
    print(hinted(supervising.describe(got, kind), named, steward_table.managed_id(given) if kind != "manage" else ""))
    return 0 if supervising.succeeded(got, kind) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
