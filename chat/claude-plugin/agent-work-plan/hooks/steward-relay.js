// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/steward-relay.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * A steward's requests for the conversations it manages.
 *
 * run-node is Agent Tower's Node launcher, <home>/.agent-tower/bin/run-node (run-node.cmd on Windows;
 * src/node-launcher.js), which runs this file with the Node.js VS Code ships:
 *
 *     run-node steward-relay.js <session id> [<plugin data directory>] <<'EOF'
 *     <the message, worded for that conversation>
 *     EOF
 *     run-node steward-relay.js --rename <session id or key> [--said-at <time>] [<plugin data directory>] <<'EOF'
 *     <the new title>
 *     EOF
 *     run-node steward-relay.js --suggest-title <session id or key> [<plugin data directory>] <<'EOF'
 *     <the title to suggest>
 *     <why, on one or more lines>
 *     EOF
 *     run-node steward-relay.js --close [--confirmed] <session id or key> [<plugin data directory>]
 *     run-node steward-relay.js --open <folder> [--agent <agent>] [--model <model> [--effort <effort>]]
 *         [--worktree <name> [--base <ref>]] [--temp] [--tab | --show] [<plugin data directory>] <<'EOF'
 *     <the new conversation's first message>
 *     EOF
 *     run-node steward-relay.js --resume <session id or key> [--tab | --show] [<plugin data directory>] [<<'EOF'
 *     <a message for it, sent once it is open>
 *     EOF]
 *     run-node steward-relay.js --windows [<plugin data directory>]
 *     run-node steward-relay.js --list [<plugin data directory>]
 *     run-node steward-relay.js --handoff [<plugin data directory>] <<'EOF'
 *     <the user's words, where they should go, and why>
 *     EOF
 *     run-node steward-relay.js --take-lead <session id or key> --ask [<plugin data directory>]
 *     run-node steward-relay.js --take-lead <session id or key> [<plugin data directory>]
 *     run-node steward-relay.js --hand-over <session id or key> [<plugin data directory>] <<'EOF'
 *     <a short note for it: what you had asked of it, and who takes over>
 *     EOF
 *     run-node steward-relay.js --take <session id, key or exact title> [<plugin data directory>]
 *     run-node steward-relay.js --drop <session id, key or exact title> [<plugin data directory>]
 *     run-node steward-relay.js --all on|off [<plugin data directory>]
 *     run-node steward-relay.js --new on|off [<plugin data directory>]
 *     run-node steward-relay.js --archive <session id or key> [<session id or key> ...] [<plugin data directory>]
 *     run-node steward-relay.js --transfer <session id> <session id or key> [...] [--said-at <time>] [<plugin data directory>]
 *     run-node steward-relay.js --transfer <session id> --auto <session id or key> [<plugin data directory>] <<'EOF'
 *     <why it belongs to that supervisor, in a sentence or two>
 *     EOF
 *     run-node steward-relay.js --draft <session id or key> <row> [<plugin data directory>] <<'EOF'
 *     <the answer you suggest, worded as the user would send it>
 *     EOF
 *     run-node steward-relay.js --model <session id or key> <model or ''> [--effort <effort>] --said-at <time>
 *         [<plugin data directory>]
 *     run-node steward-relay.js --model <session id or key> --effort <effort> --said-at <time> [<plugin data directory>]
 *
 * Run from the steward conversation: its session id comes from the variable its agent names in plan_agent.SELF_ENV,
 * CLAUDE_CODE_SESSION_ID in Claude Code, and its requests name it by its key (caller()), a Claude Code session id or
 * "<plan_agent.SOURCE_ID>:<session id>" for another agent's conversation, such as an Antigravity one's. A plugin data
 * directory named on the command line is the folder of Claude Code's plans only when a Claude Code conversation runs
 * this. Agent Tower delivers the
 * message to that conversation, so it arrives as the user's own message, approvals included, after a first line naming
 * this steward. Agent Tower first has the steward's own extension confirm that it ran this command, so give the message
 * in a here-document as above.
 *
 * Of the stewards that manage a conversation, only its lead acts on it: sends it messages, renames, closes, resumes or
 * archives it. The others observe it. Each request carries the conversation's current lead term from stewards.json
 * (steward_table.js) and a sequence number that follows the requests for it already in the relay folder. It is written
 * as <id>.v4.json, which windows of older builds ignore. The window checks again right before it acts, and refuses a
 * request when this steward does not lead the conversation or the lead changed after the request was written; the script
 * prints the window's reason. When another steward already leads the conversation, the script refuses before it writes a
 * request.
 *
 * --take-lead <key> --ask is for an observer the window refused: the window records the request and replies with a question for
 * the user. The script prints it and tells this steward to ask the user exactly that and end the turn. Only when the user's
 * next message clearly agrees, run --take-lead <key> without --ask. If the lead is open in a window, the window asks it
 * to hand the conversation over; otherwise this steward leads it at once. --hand-over <key> is run by the lead the user
 * agreed to replace, with a short note on standard input: the window sends it to the conversation after a first line of
 * its own, and the other steward leads the conversation from then on.
 *
 * --rename gives the conversation a new title, once plan_common.check_title passes it: a rename is refused while the user's
 * title stands, within a day of the last rename by the conversation or a supervisor, for a title wider than
 * plan_common.TITLE_WIDTH, and for a date, a percentage or a word about progress in it. A rename the user asked for takes
 * --said-at with the time steward-peek.js --said <this steward's session id> prints for the user's message; it is held
 * only to the width, and the request carries "asked" and "saidAt" for the window to check that message as it does for
 * --transfer. When this steward renamed or suggested a title less than 30 minutes before, the script prints a reminder to
 * ask the user first, and still renames. A rename the user did not ask for is recorded as this steward's latest in its
 * titling record (plan_common.note_renamed).
 *
 * --suggest-title renames nothing: it checks the title by its words alone and records it with the reason in this steward's
 * titling record (plan_common.note_suggestion), with the same 30-minute note. The same title for the same conversation is
 * recorded once. The script exits 0 when it recorded the suggestion.
 *
 * --close closes its editor tab; the conversation is not deleted and can be
 * opened again from the session list. A conversation that is working, waiting for an answer or running background work is
 * closed only with --confirmed. --open starts a new conversation in <folder>, sends it the message and prints its session
 * id; with --tab or --show its tab opens in the VS Code window whose workspace folders hold <folder> most closely, and
 * with no such window nothing is started and the script says so. This steward leads the
 * conversation it opens. With --temp the new conversation is temporary: the session list does not show it, and once it is
 * closed Agent Tower deletes it from disk after a grace period. Use it for one-off work; an existing conversation cannot be
 * made temporary from here. --agent names the agent of the new conversation, claude, codex, antigravity or opencode
 * (supervising.AGENTS); without it the conversation is one of this steward's own agent. --model and --effort name the
 * model and the thinking effort it starts with: Agent Tower checks them against what that agent lists, and refuses one it
 * does not list with the choices, which the script prints after "Not done:"; --effort needs --model. When the new
 * conversation's agent cannot have temporary conversations (supervising.NOT_TEMPORARY, or plan_agent.TEMPORARY false for
 * this steward's own, as for Antigravity, whose agy cannot delete one), the script refuses --temp before it writes a
 * request, and nothing is opened. --worktree <name> has Agent Tower make a git worktree for the new conversation first,
 * in the main work tree of <folder>'s repository at .claude/worktrees/<name>, on a new branch <name> from --base <ref>
 * or else <folder>'s HEAD, register it as the conversation's own resource, so that deleting the conversation offers to
 * remove it, and open the conversation in it; the window's first folder then need only be in that repository. The
 * script refuses a name that is not one folder and branch name, a --base without --worktree and a --base that cannot
 * name a commit, before it writes a request (supervising.worktree_fault); Agent Tower refuses a worktree or a branch
 * that exists, a folder in no repository and a start that is no commit, before it makes anything, and takes the
 * worktree back when the conversation does not start.
 * --windows prints the open windows and their folders.
 *
 * --list prints this steward's whole list as steward.js --list gives it: a line for each conversation on it, the active
 * ones first and then the others, each of those marked inactive. The list at the start of each turn gives at most 30
 * active ones and counts the rest. It changes nothing and needs no message from the user.
 *
 * --resume opens a conversation that no window shows, through Agent Tower, which picks the window (see below), and then
 * sends it the message, if one is given. One that is not running at all starts again that way, with no tab: in Agent
 * Tower's background process while the conversations run there, its program started once, and a tab the user opens
 * later takes up that same conversation. It is not done while a window shows the conversation; it says so. Only its lead
 * resumes a conversation; one with no lead any steward may resume, and then leads it. A
 * conversation opened with --open or --resume is ticked for this steward in the Supervisor panel; the printed answer
 * mentions the tick. Neither is done while this steward's list has 100 active conversations, the most it can have: a
 * conversation on it is active while it is open, at work, waiting for the user, asking the user a question in its plan or
 * running background work, for an hour after it was put on the list and for an hour after its last activity; the others
 * do not count toward that.
 *
 * --open and --resume open no tab: the conversation runs in Agent Tower's background process, or with no page in the VS
 * Code window that opened it, takes the message as the user's, and is peeked and reported on as any conversation is; the
 * user sees it once they open it. With --tab it also gets a tab, opened in the background: behind the tab in front of its
 * editor group, the keyboard focus and the window in front left as they are, and Agent Tower tells the user in a
 * notification, in the window they are in, which conversation opened in which window, with a Show button that switches to
 * it. With --show the tab opens in front and its window comes to the front; give --show only when the user said they want
 * to look at that conversation now. The printed answer says which it was.
 *
 * --handoff is run from a conversation a steward manages, not from the steward: it gives its lead something the
 * conversation thinks belongs elsewhere, and the lead gets it as a notice, not as the user's words. It is refused when no
 * steward leads the conversation or its lead is not open: no VS Code window shows it, and its agent does not go on in
 * Agent Tower's conversation host either. --to and --anyway are gone; the script says so.
 *
 * --take and --drop tick or untick one conversation for this steward in the Supervisor panel, named by its session id, its
 * key, or its exact title (in a here-document instead, when it is awkward in a command line). --all turns "All, including
 * new ones" on or off, and --new "New conversations". The window that shows the steward makes the change only when the
 * latest message before this command in the steward conversation is one the user typed there; otherwise it prints why.
 *
 * --archive <session id or key> [<session id or key> ...] [<plugin data directory>] asks the window showing the steward to
 * archive the named conversations in Agent Tower's session list; session ids and keys may be mixed. You can also give them
 * one per line in a here-document.
 * Give at most 50 per command; run it again for more. The window acts only when the user asked for the archive: the
 * latest message before the command must be one the user typed in the steward conversation, not a message from another
 * session, a notice or a handoff, and the command must not come from a subagent. It archives only conversations this
 * steward leads, and skips any that is working, waiting for the user or running background work, or that another process
 * runs while the window cannot see its state. Archiving requires an Agent Tower version with the archive interface and
 * affects only the session lists of projects open in VS Code windows on this machine. As with Archive on a row, the
 * conversation leaves its group and is unpinned. It can still be opened and run, and the user can unarchive it from the
 * list. The script prints one line per conversation: "Archived: ..." or "Not archived: ...: <reason>". It exits 0 only if
 * all were archived.
 *
 * --transfer <target session id> <session id or key> [<session id or key> ...] [--said-at <time>] asks Agent Tower to move
 * up to 100 conversations at a time to the target Claude Code conversation. A here-document can
 * supply one session id or key per line. Agent Tower accepts the command only if this steward ran it itself, from the
 * shell tool of a Claude Code or an Antigravity conversation (src/supervisors/keys.js SCRIPT_SOURCES). A subagent cannot
 * run it for this steward. Agent Tower refuses a move to a Codex, OpenCode or Antigravity conversation. To move
 * conversations to a steward of one of those, the user unticks them in this steward's Supervisor panel and ticks them in
 * the target's Supervisor panel. Agent Tower moves the conversations on this
 * steward's list that this steward leads or that have no lead. It skips the target itself, any steward, conversations off
 * this steward's list and conversations being handed over to another steward. If another steward leads a conversation, the
 * script prints which one and skips the conversation. It skips a conversation while the target's list has 100 active
 * conversations. When the target's list holds 1000 conversations, the most it can hold, Agent Tower unticks the inactive
 * conversations idle longest on that list to make room and says which it unticked, and skips a conversation if none on
 * the target's list is inactive. Agent Tower unticks the moved conversations for this steward and ticks them for the
 * target in the Supervisor panel. The target becomes the lead for the moved conversations and is the only steward that
 * acts on them. Any other steward with a moved conversation on its list only observes that conversation. If the target was
 * not a steward, it becomes one and leaves all lists it was on. With "All, including new ones" on, the moved conversations
 * stay off this steward's list until the user turns the switch off and on again or this steward takes one back with
 * --take. "New conversations" does not add them back either. Agent Tower requires a request the user typed in this
 * steward's conversation no more than 30 minutes before the command. By default it uses the latest message the user typed
 * there. If the user typed another message in this steward's conversation after asking for the move, --said-at "<time>"
 * selects the request by the time steward-peek.js --said <this steward's session id> prints for it, such as
 * 2026-01-15 09:30:00 UTC. Notices, handoffs, messages from other sessions and messages Agent Tower typed in from other
 * conversations do not count as messages the user typed. If Agent Tower typed the latest user message in this steward's
 * conversation from its Answer view, it refuses the move. The script prints the user's message that asked for the move,
 * then one "Moved: ..." or "Not moved: ...: <reason>" line per conversation. The final line says the target leads the
 * moved conversations and Agent Tower sent it one notice listing them. The script exits 0 only if all were moved. The
 * target's first message to each moved conversation starts with a line saying this steward handed it over at the user's
 * request.
 *
 * --transfer <target session id> --auto <session id or key> moves one conversation on this steward's "byNew" list
 * (steward_table.js) to a Claude Code conversation that is already a steward, without the user's request. It reads the
 * reason from standard input and sends it with the request (`auto`, `text`); it takes no --said-at. The script refuses
 * before writing a request if the conversation is not on that list, the target is not a steward, no reason is given, more
 * than one conversation is given or --said-at is present. Agent Tower checks that the target is already a Claude Code
 * steward, this steward leads the conversation, the "New conversations" switch added it to this steward's list, and the
 * user has not ticked, unticked or moved it since. After the move, neither steward can use --auto on that conversation
 * again. The target's first message to the moved conversation starts with a line saying this steward moved it without the
 * user's request and giving this steward's reason.
 *
 * --draft <session id or key> <row> [<plugin data directory>] reads a suggested answer from standard input and asks the
 * VS Code window that shows this steward to put it in Agent Tower's Answer view as a draft for the question on that row,
 * given by its number in the conversation's work plan, such as 3 or 2.1. It prints the window's reply and exits 0 only if
 * the window drafted the answer. If no window showing this steward takes the request, the script prints that none did;
 * where the conversation host carries it out and no window shows this steward, a window that shows that conversation, or
 * else another window, takes it, and the script says which.
 *
 * --model <session id or key> <model or ''> [--effort <effort>] --said-at <time> asks for the conversation to use that
 * model, that effort or both from its next message; an empty model ('') changes only the effort, and so does --effort
 * with no model, the form for Windows PowerShell 5.1, which drops an empty argument on its way to a program. It is for
 * a change the user asked for, so --said-at is required: the time steward-peek.js --said <this steward's session id>
 * prints for the user's message, or that time in epoch milliseconds. supervising.request_model writes the request,
 * first checking the model and the effort against the choices in the conversation's model record when it has any; the
 * window does the rest, through Agent Tower for another agent's conversation.
 *
 * A key "<source id>:<session id>" (steward_table.js) names another agent's conversation. An OpenCode session id, which
 * starts with ses_, also names one alone, and so does a Codex thread id or an Antigravity session id that this steward's
 * list holds only as that agent's conversation (steward_table.key_for); any other bare id is read as a Claude Code session
 * id. As with a Claude Code conversation, only the conversation's lead steward can send a plain message or run --rename,
 * --close, --resume or --archive. The VS Code window that shows the steward carries these requests out through Agent Tower; Agent Tower's
 * docs/protocol.md names the method for each. --take-lead, --hand-over and --suggest-title also accept the key. Agent Tower
 * sends a message as the user's in the window where the conversation is open, and refuses it while the conversation waits
 * for the user to approve a tool or answer a question. For --close, it closes the conversation's editor tab in the window
 * that shows it. --resume applies only when no VS Code window shows the conversation, and Agent Tower opens it in a window
 * whose session list includes it. A rename, close or resume request carries "source", the key's source id.
 *
 * Agent Tower keeps the supervisors' table (steward_table.supervisors_dir(), with its relay folder and window entries), and the VS Code window that shows the steward carries out every request through
 * the conversations' sources, a Claude Code conversation's included. Each request this script writes then carries the
 * caller, "command" as `via` and the call (stamped()), and that window has the steward's own extension confirm the call
 * through Agent Tower's confirmRequest() instead of reading the steward's transcript.
 *
 * A plain message, --rename, --take, --drop, --all, --new, --take-lead, --hand-over and --model go through the shared
 * functions in supervising.js, which the supervisor tools of Codex and OpenCode call too. They make the
 * checks above, write the request with the caller's key, "command" as `via` and the call as given, and wait for the
 * window's answer.
 * This script prints what supervising.describe() says of it.
 *
 * Prints what happened and exits 0 when it was done, 1 otherwise.
 */
const crypto = require('crypto');
const fs = require('fs');
const tty = require('tty');

const { match, os_path, oserror, sleep, run_cli, is_object: is_dict, strip,
  repr_str: str_repr, float_repr } = require('./pycompat');
const { SESSION_NAME, listed } = require('./plan_path');
const { epoch, note_suggestion, read_title, refused_write, title_fault, utc_minute, utf8_output } = require('./plan_common');
const A = require('./plan_agent');
const agent_states = require('./agent_states');
const steward_table = require('./steward_table');
const supervising = require('./supervising');
const { DROPPED, RELAY_DIR, SAID, TICKED, end, not_lead, old_build, plan_of, shows, soon_note, title, write_request } = supervising;

/* The module's own names, the waits below among them: the code reads a wait from here each time it waits, so a caller
   (a check) can shorten it by setting it on the module. */
const mod = module.exports;

/* Agent Tower stops taking a request after 60 seconds (src/supervisors/relay.js MAX_AGE_MS). */
const WAIT_SECONDS = 40;
const OPEN_WAIT_SECONDS = 50;
/* An open in a new worktree waits for git to check the worktree out as well. */
const OPEN_WORKTREE_WAIT_SECONDS = 110;
/* A resume waits for a tab to show the conversation (30 seconds), for a long one to load (up to 3 minutes) and then for
   it to take the message (20 seconds more). The script waits less, to stay inside a tool call's time; the window goes on. */
const RESUME_WAIT_SECONDS = 110;
/* Up to 5 seconds until a window's next pass takes the request, up to 6.5 more to find the steward's call, and about
   40 for Agent Tower's deliver() to settle; its closeConversation() takes about 30. */
const OTHER_WAIT_SECONDS = 55;
const SUGGESTED = 'Not renamed: "%s" is kept as a suggestion for %s. Put it to the user once in your reply with the reason. If '
  + 'they agree, rename it with --rename %s --said-at <the time of their message>.';

const WINDOWS_DIR = steward_table.WINDOWS_DIR;
const FLAGS = ['--rename', '--close', '--open', '--resume', '--handoff', '--take', '--drop', '--all', '--new', '--archive',
  '--take-lead', '--hand-over', '--transfer', '--draft', '--suggest-title', '--model'];
const ROW = /^[0-9]+(\.[0-9]+)*$/;
/* Agent Tower archives at most this many in one call. */
const ARCHIVE_MAX = 50;
const TRANSFER_MAX = 100;
/* How much of an --auto transfer's reason goes into the request. */
const MAX_REASON = 500;
const LIST = ['--take', '--drop', '--all', '--new'];
const SWITCHES = ['--all', '--new'];
/* Each takes the next argument. */
const VALUED = SWITCHES;
const MODIFIERS = ['--confirmed', '--windows', '--ask', '--temp', '--tab', '--show'];
/* What --open takes with a value: the new conversation's agent, model and effort, and its new worktree and the commit
   that starts from. */
const OPEN_CHOICE = ['--agent', '--model', '--effort', '--worktree', '--base'];
/* Flags this script no longer takes, without their "--", each with the reason printed when one is passed. */
const GONE = {
  anyway: 'only a conversation\'s lead sends it messages',
  to: 'a hand-off always goes to the conversation\'s lead supervisor',
};
/* Each action supervising.js carries out, with the kind of request function that runs it. */
const SHARED = { '': 'relay', '--rename': 'relay', '--take': 'manage', '--drop': 'manage', '--all': 'manage', '--new': 'manage',
  '--take-lead': 'take-lead', '--hand-over': 'hand-over' };
/* Added to the window's refusal of a conversation named by a bare id read as a Claude Code session id, when the
   refusal says this steward does not manage it. */
const NOT_MANAGED = 'not one this supervisor manages';
const BARE_HINT = ' %s was read as a Claude Code session id; name a Codex conversation codex:<thread id>, an Antigravity one '
  + 'antigravity:<session id> and an OpenCode one opencode:<session id>.';
const TEMPORARY = ' It is a temporary conversation: the session list does not show it, and it is deleted from disk a while after it is closed.';
const NOT_TEMPORARY = ' It could not be made temporary (%s).';
/* For --open --temp from a steward whose agent's conversations cannot be temporary (plan_agent.TEMPORARY). */
const NO_TEMPORARY = 'Not done: %s conversations cannot be temporary, and the conversation you open would be one, so nothing '
  + 'was opened. Tell the user, and open it without --temp only if they want an ordinary conversation.';
/* How the tab of a conversation --open or --resume opened came up (the answer's "shown"). */
const SHOWN = {
  none: ' No tab was opened for it: it runs in the background, and the user sees it when they open it.',
  background: ' Its tab opened in the background, so the user\'s window and tab did not change; Agent Tower told the user'
    + ' where it opened, with a Show button.',
  front: ' Its tab opened in front, and its window was brought to the front.',
};
/* For a conversation --open or --resume was asked to show in a tab that no window opened (the answer's "shownWhy"). */
const NOT_SHOWN = ' No tab was opened for it, though one was asked for: %s. It runs in the background, and the user sees it when they open it.';
/* How its tab came up, as the answer says. */
function shown_said(r, otherwise = '') {
  if (get(r, 'shown') === 'none' && truthy(get(r, 'shownWhy'))) return fmt(NOT_SHOWN, get(r, 'shownWhy'));
  return get(r, 'shown') !== 'none' ? lookup(SHOWN, get(r, 'shown'), '') : otherwise;
}
const LEADS = ' You are its lead supervisor.';
/* For a conversation the window opened without ticking it. Room on a full list is the user's to make: --drop is carried
   out only at the user's request. */
const NOT_TICKED = ' It was not ticked for you in the Supervisor panel (%s), so you do not manage it. Act on the reason in '
  + 'brackets, then run --take for this one; when your list has 100 active conversations, first ask the user to untick '
  + 'one in the Supervisor panel, or wait until one is no longer active.';
const NOT_TICKED_UNSAID = ' It was not ticked for you in the Supervisor panel, so you do not manage it; the window gave no '
  + 'reason. If your list has 100 active conversations, ask the user to untick one in the Supervisor panel, or wait until '
  + 'one is no longer active; then run --take for this one.';
const MADE_ROOM = ' To make room, the window unticked %s, the inactive conversation on your list that had been idle longest: '
  + 'your list held 1000 conversations, the most it can hold.';
const DONE = {
  '--close': 'Closed: the conversation\'s tab was closed; it is not deleted and can be opened again from the session list.',
  '--open': 'Opened: a new conversation was started and its first message sent.',
};
const DRAFTED_HERE = 'Drafted: it is now the draft of that question in Agent Tower\'s Answer view, in the VS Code window that '
  + 'shows you. Nothing was sent; the user may change it and send it as their own answer. Tell the user in one '
  + 'line that it is there.';
/* Where the conversation host put it in another window's Answer view, as its answer says (`where`). */
const DRAFTED_IN = {
  conversation: 'Drafted: it is now the draft of that question in Agent Tower\'s Answer view, in the VS Code window that '
    + 'shows that conversation, since no VS Code window shows you. Nothing was sent; the user may change it and send it '
    + 'as their own answer. Tell the user in one line that it is there, in the window that shows that conversation.',
  other: 'Drafted: it is now the draft of that question in Agent Tower\'s Answer view, in a VS Code window that shows '
    + 'neither you nor that conversation, since no window that shows either took it. Nothing was sent; the user may '
    + 'change it and send it as their own answer. Tell the user in one line that it is in the Answer view of another '
    + 'VS Code window.',
};
const DRAFT_NOT = {
  kept: 'Not drafted: the user has written their own answer to it there, and that stays.',
  notAsked: 'Not drafted: %s.',
};
const HANDED = 'Handed off to your lead supervisor %s, marked as not from the user. Tell the user so in one sentence and leave '
  + 'the rest to the supervisor.';
const NOT_HANDED = ' Say in your reply where it seems to belong, so the user decides.';
/* --list for a conversation with nothing on its list. */
const NOTHING_LISTED = 'No conversation is on your list now. The user ticks conversations for you in Agent Tower\'s Supervisor '
  + 'panel, or asks you in this conversation to take one with --take.';

const windows = steward_table.open_windows;
/* The name a request's call gives this script: Agent Tower's window confirms a request only when its call names one of
   the relay's scripts (src/supervisors/relay.js SCRIPT_TOOLS), steward-relay.js among them. */
const SCRIPT = 'steward-relay.js';

/*
 * What the code below needs of Python's semantics: str.split(), str.strip() and str.splitlines() with Python's
 * whitespace and line breaks, truthiness, dict.get() on what a window wrote, and str() and repr() of a JSON value, so that
 * a value is printed and tested as Python printed and tested it.
 */
const WS = '\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const WS_RUN = new RegExp(`[${WS}]+`);
const LINE_BREAK = /\r\n|[\n\r\x0b\x0c\x1c\x1d\x1e\x85\u2028\u2029]/g;
/* s.split(). Kept rather than pycompat's str_split: given a list (a title read from a file can be one), that one
   splits its items where this throws, as Python did. */
const split = (s) => s.split(WS_RUN).filter(Boolean);
/* " ".join(s.split()). */
const words = (s) => split(s).join(' ');
function splitlines(s) {
  const out = [];
  let last = 0;
  LINE_BREAK.lastIndex = 0;
  for (let m = LINE_BREAK.exec(s); m; m = LINE_BREAK.exec(s)) {
    out.push(s.slice(last, m.index));
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
const own = (d, key) => Object.prototype.hasOwnProperty.call(d, key);

/* bool(v). Unlike pycompat's truthy, any object but a list counts by its own keys (a PyFloat is true, an empty Set
   false) and a bigint is true. */
function truthy(v) {
  if (v === null || v === undefined || v === false) return false;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}
/* a or b or ...: the first value that is true, else the last. */
function or(...values) {
  for (const v of values) if (truthy(v)) return v;
  return values[values.length - 1];
}

function type_name(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (typeof v === 'string') return 'str';
  return Array.isArray(v) ? 'list' : 'dict';
}
function python_error(name, message) {
  const e = new Error(message);
  e.name = name;
  return e;
}
/* d.get(key, default) for `d` read from JSON, which raises unless `d` is an object. */
function get(d, key, dflt = null) {
  if (!is_dict(d)) throw python_error('AttributeError', `'${type_name(d)}' object has no attribute 'get'`);
  return own(d, key) ? d[key] : dflt;
}
/* CONSTANT.get(key, default) for one of the tables above, whose keys are strings. */
function lookup(d, key, dflt) {
  if (Array.isArray(key) || is_dict(key)) throw python_error('TypeError', `unhashable type: '${type_name(key)}'`);
  return typeof key === 'string' && own(d, key) ? d[key] : dflt;
}
/* The items `for x in v` gives. */
function iterate(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return [...v];
  if (is_dict(v)) return Object.keys(v);
  throw python_error('TypeError', `'${type_name(v)}' object is not iterable`);
}
/* sep.join(v), which takes only strings. */
function join(sep, v) {
  const items = iterate(v);
  items.forEach((x, i) => {
    if (typeof x !== 'string') throw python_error('TypeError', `sequence item ${i}: expected str instance, ${type_name(x)} found`);
  });
  return items.join(sep);
}

/* str() of a number: an int as String() writes it, anything else (nan, inf and -inf among them) as pycompat's
   float_repr writes it. */
const number_str = (n) => (Number.isInteger(n) ? String(n) : float_repr(n));
/* repr(v), and str(v) below. Unlike pycompat's py_repr and py_str, a whole number from 1e21 up is written as String()
   writes it, and a PyFloat or any object but a list is a dict of its own keys. */
const repr = (v) => (typeof v === 'string' ? str_repr(v) : str(v));
function str(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return number_str(v);
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return `[${v.map(repr).join(', ')}]`;
  if (typeof v === 'object') return `{${Object.keys(v).map((k) => `${str_repr(k)}: ${repr(v[k])}`).join(', ')}}`;
  return String(v);
}
/* template % (args): %s, %d and %%. */
function fmt(template, ...args) {
  let i = 0;
  return template.replace(/%([sd%])/g, (_, c) => {
    if (c === '%') return '%';
    const v = args[i];
    i += 1;
    return c === 'd' ? String(Math.trunc(Number(v))) : str(v);
  });
}

const OS_ERRORS = ['OSError', 'PermissionError', 'FileNotFoundError', 'FileExistsError', 'IsADirectoryError', 'NotADirectoryError',
  'BlockingIOError', 'InterruptedError', 'TimeoutError'];
/* Whether `e` is what Python raises as an OSError: an error of a file system call, or one a module raised as that. */
const is_os_error = (e) => !!e && ((typeof e.code === 'string' && typeof e.syscall === 'string') || OS_ERRORS.includes(e.name));
/* str() of OSError `e` as Python gave it on this system (pycompat's oserror()): "[Errno <n>] <why>: '<path>'", or
   Windows' "[WinError <n>] ...", and " -> '<other path>'" for a rename; any other error by its message. */
function os_error_text(e) {
  const got = oserror(e);
  return String(got && got.message !== undefined ? got.message : got);
}

/* os.path.isabs(). Unlike pycompat's os_path.isabs, a value that is not a str is not absolute rather than an error. */
const isabs = (p) => typeof p === 'string' && os_path.isabs(p);
/* os.path.join(directory, name). */
const join_path = os_path.join;
/* time.time(). */
const now = () => Date.now() / 1000;
/* "key in table" for the supervisors' table, steward key -> entry. */
const in_table = (table, key) => own(table, key);

/* The io main() was given: where print() writes and where the environment and standard input are read. */
let IO = null;
function print(text) {
  const t = `${text}\n`;
  if (IO) IO.out(t);
  else process.stdout.write(t);
}
const environ = () => (IO ? IO.env : process.env);
const stdin_isatty = () => tty.isatty(0);

/**
 * The key of the conversation running this command (steward_table.js): the session id its agent names in
 * plan_agent.SELF_ENV, a Claude Code one in lower case and another agent's as "<plan_agent.SOURCE_ID>:<session id>";
 * "" when it names none.
 */
function caller() {
  const given = A.SELF_ENV ? environ()[A.SELF_ENV] : undefined;
  const sid = given === undefined ? '' : given;
  if (!match(SESSION_NAME, sid)) return '';
  return A.SOURCE_ID === steward_table.CLAUDE ? sid.toLowerCase() : steward_table.managed_id(`${A.SOURCE_ID}:${sid}`);
}

/**
 * What is printed when caller() names no conversation: one run from the supervisor conversation, or with
 * `supervisor` false, from a conversation of this agent.
 */
function not_run(opts = {}) {
  /* Called as not_run({ supervisor }) or, as Python allows, with `supervisor` alone. */
  const supervisor = opts !== null && typeof opts === 'object' ? (opts.supervisor === undefined ? true : opts.supervisor) : opts;
  if (!A.SELF_ENV) return fmt('Not done: %s does not say which conversation runs a command; use its supervisor tools instead.', A.AGENT);
  const where = truthy(supervisor) ? 'the supervisor conversation'
    : fmt('%s %s conversation', 'AEIOU'.includes(A.AGENT.slice(0, 1)) ? 'an' : 'a', A.AGENT);
  return fmt('Not done: %s is not set, so this was not run from %s.', A.SELF_ENV, where);
}

/**
 * [the folder of Claude Code's plans, the folder of the supervisors' table, its relay folder and window entries].
 * `given` is the plugin data directory named on the command line, "" when none was. It is the folder of Claude Code's
 * plans only when a Claude Code conversation runs this; for another agent's, that folder is found as when none is
 * named, as the other agents' supervisor tools find it.
 */
function folders(given) {
  const plans = truthy(given) && A.SOURCE_ID === steward_table.CLAUDE ? given : steward_table.claude_plans();
  return [plans, steward_table.supervisors_dir(plans)];
}

/**
 * `request` with the caller, "command" as `via` and the call it came from, as supervising.js writes them: while
 * Agent Tower keeps the supervisors' table, it asks the caller's own extension, through confirmRequest() with the
 * request's action as the kind, whether the conversation ran this command (Agent Tower's docs/protocol.md, "Supervisor
 * request kinds"). `fields` are the ones that kind has, each always given.
 */
function stamped(request, me, text, fields = {}) {
  const call = { tool: SCRIPT, text };
  Object.assign(call, fields);
  Object.assign(request, { caller: me, via: 'command', call });
  return request;
}

/* The open windows and their folders, one line each, as --windows prints them. */
function window_lines(found) {
  const lines = iterate(found).map((w) => fmt('%s: %s', or(get(w, 'name'), '(untitled)'), or(join(', ', or(get(w, 'folders'), [])), '(no folder)')));
  return lines.length ? lines : ['No open VS Code window with Agent Tower was found.'];
}

const stewards_table = steward_table.read;

/* [why the hand-off cannot be made, or "", the lead it goes to]. `table` is the supervisors' table, already read. */
function handoff_check(data, me, table) {
  if (!truthy(steward_table.stewards_of(table, me))) return [`Not done: no supervisor manages this conversation.${NOT_HANDED}`, ''];
  const lead = steward_table.lead_of(table, me);
  if (!truthy(lead)) return [`Not done: the supervisors of this conversation only observe it now.${NOT_HANDED}`, ''];
  if (!iterate(windows(data)).some((w) => truthy(shows(w, lead))) && !truthy(agent_states.in_host(lead))) {
    return [`Not done: its lead supervisor is not open in a VS Code window.${NOT_HANDED}`, lead];
  }
  return ['', lead];
}

function made_room(r) {
  const m = is_dict(get(r, 'madeRoom')) ? get(r, 'madeRoom') : {};
  const key = typeof get(m, 'key') === 'string' ? m.key : '';
  if (!key) return '';
  const named = typeof get(m, 'title') === 'string' ? m.title : '';
  return fmt(MADE_ROOM, named ? fmt('"%s" (%s)', named, key) : key);
}

function ticked_said(r) {
  if (get(r, 'ticked') === true) return TICKED + made_room(r) + LEADS;
  if (get(r, 'ticked') === false) {
    const why = get(r, 'tickedReason');
    return typeof why === 'string' && strip(why) ? fmt(NOT_TICKED, why.replace(/\.+$/, '')) : NOT_TICKED_UNSAID;
  }
  return '';
}

/**
 * Whether standard input may hold a here-document. A terminal cannot, and neither can a socket: when one command
 * on a line has a here-document, the others read the agent's own input, a socket that never ends.
 */
function input_given() {
  try {
    return !stdin_isatty() && !fs.fstatSync(0).isSocket();
  } catch (_) {
    return false;
  }
}

/**
 * What a resume's answer says, and whether it was all done. It names no window or tab, because Agent Tower and the
 * conversation's source choose them.
 */
function resume_said(r, text) {
  const outcome = get(r, 'outcome', '');
  const reason = or(get(r, 'reason'), get(r, 'outcome', ''));
  const place = get(r, 'shown') === 'none' ? 'with no tab' : 'in a VS Code window';
  const ticked = ticked_said(r);
  const shown = shown_said(r, ' It runs in the background, and the user sees it when they open it.');
  if (outcome === 'submitted') {
    return [fmt('Opened: the conversation was opened %s%s%s%s', place,
      truthy(text) ? ', and the message was sent as the user\'s message.' : '.', shown, ticked), true];
  }
  if (get(r, 'opened') === true) {
    if (outcome === 'uncertain') return [fmt('Opened %s, but it is unclear whether the message was sent: %s.%s', place, reason, ticked), false];
    return [fmt('Opened %s, but the message was not sent: %s.%s', place, reason, ticked), false];
  }
  if (outcome === 'uncertain') return [fmt('Unclear whether it was opened: %s', reason), false];
  return [fmt('Not done: %s', reason), false];
}

/**
 * supervising.write_request(). A write refused where this agent says why that happens (refused_write) is printed
 * with that, and [null, null] returned; any other error is raised as before.
 */
function written(directory, request) {
  try {
    return write_request(directory, request);
  } catch (e) {
    const why = is_os_error(e) ? refused_write(e) : '';
    if (!why) throw e;
    print(fmt('Not done: the request could not be written (%s).%s', os_error_text(e), why));
    return [null, null];
  }
}

/* What an opened conversation started with, when the command named its agent or model: " It is a Codex conversation,
   started with <model>, effort <effort>.", from the window's answer, else from the command. */
function started_with(r, chosen) {
  if (!own(chosen, 'agent') && !own(chosen, 'model')) return '';
  const said = (k) => (typeof get(r, k) === 'string' && r[k] ? r[k] : own(chosen, k) ? chosen[k] : '');
  const name = lookup(supervising.AGENTS, said('agent'), '');
  const model = said('model');
  return fmt(' It is %s conversation%s.', name ? fmt('%s %s', 'AEIOU'.includes(name.slice(0, 1)) ? 'an' : 'a', name) : 'a new',
    model ? fmt(', started with %s%s', model, said('effort') ? fmt(', effort %s', said('effort')) : '') : '');
}

/* Standard input, read whole as UTF-8, with Python's whitespace stripped from its ends. */
function read_input() {
  let raw = '';
  if (IO) raw = IO.stdin();
  else {
    try { raw = fs.readFileSync(0, 'utf8'); } catch (_) { raw = ''; }
  }
  return strip(String(raw));
}

const USAGE = 'usage: steward-relay.js [--rename | --close [--confirmed] | --open [--temp] [--tab | --show] | --resume [--tab | --show]]'
  + ' <session id, key or folder> [<plugin data directory>] < text\n'
  + '       steward-relay.js --rename <session id or key> [--said-at <time>] [<plugin data directory>] < title\n'
  + '       steward-relay.js --suggest-title <session id or key> [<plugin data directory>] < title and reason\n'
  + '       steward-relay.js --list [<plugin data directory>]\n'
  + '       steward-relay.js --handoff [<plugin data directory>] < text\n'
  + '       steward-relay.js --take-lead <session id or key> [--ask] [<plugin data directory>]\n'
  + '       steward-relay.js --hand-over <session id or key> [<plugin data directory>] < note\n'
  + '       steward-relay.js --take | --drop <session id, key or title> [<plugin data directory>]\n'
  + '       steward-relay.js --all | --new on|off [<plugin data directory>]\n'
  + '       steward-relay.js --archive <session id or key> [<session id or key> ...] [<plugin data directory>]\n'
  + '       steward-relay.js --transfer <session id> <session id or key> [...] [--said-at <time>] [<plugin data directory>]\n'
  + '       steward-relay.js --transfer <session id> --auto <session id or key> [<plugin data directory>] < reason\n'
  + '       steward-relay.js --model <session id or key> <model or \'\'> [--effort <effort>] --said-at <time> [<plugin data directory>]';

/* The usage error for a flag this script no longer takes, or "". */
function gone(args) {
  const found = args.find((a) => a.startsWith('--') && own(GONE, a.slice(2)));
  const flag = found === undefined ? '' : found.slice(2);
  return flag ? fmt('usage error: --%s is gone: %s.\n%s', flag, GONE[flag], USAGE) : '';
}

/* steward_table.key_for(given) over this steward's list in the table in `sup`: [key, why]. */
function named_key(given, sup) {
  return steward_table.key_for(stewards_table(sup), caller(), given);
}

/**
 * `line`, with BARE_HINT after it when it refuses `key`, read from the bare id `given` as a Claude Code session id,
 * as a conversation this steward does not manage.
 */
function hinted(line, given, key) {
  const bare = typeof given === 'string' && !given.includes(':') && truthy(key) && !steward_table.is_other(key);
  return bare && line.includes(NOT_MANAGED) ? line + fmt(BARE_HINT, given) : line;
}

/* The window's answer at `result`, removed once read; undefined until a whole answer is there. */
function answer(result) {
  if (!fs.existsSync(result)) return undefined;
  let r;
  try {
    r = JSON.parse(fs.readFileSync(result, 'utf8'));
  } catch (_) {
    return null;
  }
  try { fs.unlinkSync(result); } catch (_) { /* taken already */ }
  return { r };
}

/* --archive, as the paragraph about it at the top of this file says. */
function archive(args) {
  const rest = args.filter((a) => a !== '--archive');
  if (rest.some((a) => [...FLAGS, ...MODIFIERS, ...VALUED].includes(a))) {
    print(USAGE);
    return 2;
  }
  const [, sup] = folders(rest.length && isabs(rest[rest.length - 1]) ? rest.pop() : '');
  const names = rest.length ? rest : (!stdin_isatty() ? split(read_input()) : []);
  let ids = [];
  for (const n of names) {
    const [sid, why] = named_key(n, sup);
    if (why) {
      print(fmt('Not done: %s.', why));
      return 1;
    }
    if (!sid) {
      print(fmt('Not done: %s is neither a Claude Code session id nor a key.', n));
      return 1;
    }
    if (steward_table.is_other(sid) && !steward_table.allowed(sid)) {
      print(fmt('Not done: a supervisor cannot act on conversations of %s.', steward_table.label_of(sid)));
      return 1;
    }
    if (!ids.includes(sid)) ids.push(sid);
  }
  if (!ids.length) {
    print('Not done: no conversation was named.');
    return 1;
  }
  if (ids.length > ARCHIVE_MAX) {
    print(fmt('Not done: %d conversations were named; give at most %d at a time.', ids.length, ARCHIVE_MAX));
    return 1;
  }
  const me = caller();
  if (!me) {
    print(not_run());
    return 1;
  }
  const table = stewards_table(sup);
  const refused = ids.map((sid) => [sid, not_lead(table, me, sid)]);
  for (const [sid, why] of refused) {
    if (truthy(why)) {
      const t = steward_table.title_of(table, sid);
      print(fmt('Not archived: %s: %s', t ? fmt('"%s" (%s)', t, sid) : sid, why));
    }
  }
  ids = refused.filter(([, why]) => !truthy(why)).map(([sid]) => sid);
  if (!ids.length) return 1;
  const directory = join_path(sup, RELAY_DIR);
  const rid = crypto.randomUUID();
  const terms = {};
  for (const sid of ids) terms[sid] = steward_table.term_of(table, sid);
  const [request_file, result] = written(directory, stamped({
    id: rid, action: 'archive', to: ids[0], ids, text: '', steward: me,
    term: steward_table.term_of(table, ids[0]), terms, at: Date.now() }, me, '', { ids: ids.join(' ') }));
  if (request_file === null) return 1;
  const deadline = now() + mod.WAIT_SECONDS;
  while (now() < deadline) {
    const got = answer(result);
    if (got === null) {
      sleep(0.2);
      continue;
    }
    if (got !== undefined) {
      const { r } = got;
      const each = listed(get(r, 'results')).filter(is_dict);
      if (!each.length) {
        print(fmt('Not done: %s.', or(get(r, 'reason'), get(r, 'outcome'), 'no answer')));
        return 1;
      }
      for (const e of each) {
        const sid = str(or(get(e, 'sessionId'), ''));
        const who = truthy(get(e, 'title')) ? fmt('"%s" (%s)', get(e, 'title'), sid) : sid;
        /* An archived one comes with a reason when there was nothing to do, as for one archived already. */
        if (get(e, 'outcome') === 'archived') print(truthy(get(e, 'reason')) ? fmt('Archived: %s: %s', who, end(get(e, 'reason'))) : fmt('Archived: %s.', who));
        else print(fmt('Not archived: %s: %s', who, end(or(get(e, 'reason'), get(e, 'outcome'), 'no reason given'))));
      }
      return each.every((e) => get(e, 'outcome') === 'archived') && each.length === refused.length ? 0 : 1;
    }
    sleep(0.25);
  }
  try {
    fs.unlinkSync(request_file);
  } catch (_) {
    print('Unclear whether it was done: a window took the request but gave no answer in time.');
    return 1;
  }
  print(fmt('Not done: nothing took the request. %s.', fmt(steward_table.CARRIED_BY, 'this supervisor')) + old_build(sup, me));
  return 1;
}

/**
 * Parses a time as steward-peek.js --said prints it ("2026-01-15 09:30:00 UTC"), or an ISO time read as UTC when it
 * has no zone, into milliseconds since the epoch; null when it does not parse.
 */
function said_at(text) {
  const t = strip(str(or(text, '')));
  const seconds = epoch(t.endsWith(' UTC') ? t.slice(0, -4) : t);
  return seconds === null || seconds === undefined ? null : Math.trunc(seconds * 1000);
}

/* time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(ms / 1000)). */
function utc_second(ms) {
  if (typeof ms !== 'number' && typeof ms !== 'boolean') throw python_error('TypeError', `unsupported operand type(s) for /: '${type_name(ms)}' and 'int'`);
  const d = new Date(Math.floor(Number(ms) / 1000) * 1000);
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
}

/* --transfer, as the paragraph about it at the top of this file says. */
function transfer(args) {
  const rest = [];
  let at = 0;
  let auto = false;
  for (let i = 0; i < args.length;) {
    const a = args[i];
    if (a === '--auto') {
      auto = true;
      i += 1;
      continue;
    }
    if (a === '--said-at') {
      if (i + 1 >= args.length || truthy(at)) {
        print(USAGE);
        return 2;
      }
      at = said_at(args[i + 1]);
      if (at === null) {
        print('Not done: --said-at takes a time as steward-peek.js --said prints it, such as "2026-01-15 09:30:00 UTC".');
        return 2;
      }
      i += 2;
      continue;
    }
    if (a !== '--transfer') rest.push(a);
    i += 1;
  }
  if (rest.some((a) => [...FLAGS, ...MODIFIERS, ...VALUED].includes(a)) || !rest.length) {
    print(USAGE);
    return 2;
  }
  const [, sup] = folders(rest.length > 1 && isabs(rest[rest.length - 1]) ? rest.pop() : '');
  const target = steward_table.managed_id(rest[0]);
  if (!target || steward_table.is_other(target)) {
    print(fmt('Not done: %s is not a Claude Code session id; only a Claude Code conversation can be a supervisor.', rest[0]));
    return 1;
  }
  if (auto && (truthy(at) || rest.length !== 2)) {
    print('Not done: --auto takes exactly one conversation and no --said-at.');
    return 2;
  }
  const reason = auto ? (!stdin_isatty() ? read_input() : '') : '';
  if (auto && !reason) {
    print('Not done: --auto needs a reason, in a here-document.');
    return 1;
  }
  const names = rest.length > 1 ? rest.slice(1) : (!stdin_isatty() ? split(read_input()) : []);
  const me = caller();
  if (!me) {
    print(not_run());
    return 1;
  }
  if (target === me) {
    print('Not done: the target is this supervisor itself.');
    return 1;
  }
  let keys = [];
  for (const n of names) {
    const [key, why] = named_key(n, sup);
    if (why) {
      print(fmt('Not done: %s.', why));
      return 1;
    }
    if (!key) {
      print(fmt('Not done: %s is neither a Claude Code session id nor a key.', n));
      return 1;
    }
    if (!keys.includes(key)) keys.push(key);
  }
  const named = [...keys];
  if (!keys.length) {
    print('Not done: no conversation was named.');
    return 1;
  }
  if (keys.length > TRANSFER_MAX) {
    print(fmt('Not done: %d conversations were named; give at most %d at a time.', keys.length, TRANSFER_MAX));
    return 1;
  }
  const table = stewards_table(sup);
  if (auto && !in_table(table, target)) {
    print(fmt('Not done: %s is not a supervisor.', target));
    return 1;
  }
  const joined = auto ? steward_table.by_new(table, me) : [];
  const refused = keys.map((key) => {
    const lead = steward_table.lead_of(table, key);
    let why = '';
    if (key === target) why = 'it is the target';
    else if (in_table(table, key)) why = 'it is a supervisor';
    else if (!steward_table.manages(table, me, key)) why = 'it is not on your list';
    else if (truthy(lead) && lead !== me) why = fmt('it is led by %s; you observe it', steward_table.name_of(table, lead));
    else if (auto && !joined.includes(key)) {
      why = 'it did not join your list through New conversations, or the user ticked, unticked or moved it since; '
        + 'move it only at the user\'s request';
    }
    return [key, why];
  });
  for (const [key, why] of refused) {
    if (why) {
      const t = steward_table.title_of(table, key);
      print(fmt('Not moved: %s: %s.', t ? fmt('"%s" (%s)', t, key) : key, why));
    }
  }
  keys = refused.filter(([, why]) => !why).map(([key]) => key);
  if (!keys.length) return 1;
  const directory = join_path(sup, RELAY_DIR);
  const text = auto ? [...reason].slice(0, MAX_REASON).join('') : '';
  const terms = {};
  for (const key of keys) terms[key] = steward_table.term_of(table, key);
  const [request_file, result] = written(directory, stamped({
    id: crypto.randomUUID(), action: 'transfer', to: target, ids: keys, named, text, steward: me,
    saidAt: at, terms, at: Date.now(), ...(auto ? { auto: true } : {}) }, me, text, { to: target, ids: named.join(' '), auto }));
  if (request_file === null) return 1;
  const deadline = now() + mod.WAIT_SECONDS;
  while (now() < deadline) {
    const got = answer(result);
    if (got === null) {
      sleep(0.2);
      continue;
    }
    if (got !== undefined) {
      const { r } = got;
      const said = is_dict(get(r, 'said')) ? get(r, 'said') : {};
      if (truthy(get(said, 'text'))) {
        print(fmt('The user\'s message that asked for it: %s UTC, "%s"', utc_second(or(get(said, 'at'), 0)), said.text));
      }
      const each = listed(get(r, 'results')).filter(is_dict);
      if (!each.length) {
        print(fmt('Not done: %s', end(or(get(r, 'reason'), get(r, 'outcome'), 'no answer'))));
        return 1;
      }
      for (const e of each) {
        const key = str(or(get(e, 'key'), ''));
        const who = truthy(get(e, 'title')) ? fmt('"%s" (%s)', get(e, 'title'), key) : key;
        if (get(e, 'outcome') === 'moved') print(fmt('Moved: %s.', who));
        else print(fmt('Not moved: %s: %s', who, end(or(get(e, 'reason'), get(e, 'outcome'), 'no reason given'))));
      }
      if (typeof get(r, 'targetLine') === 'string' && r.targetLine) print(r.targetLine);
      return each.every((e) => get(e, 'outcome') === 'moved') && each.length === refused.length ? 0 : 1;
    }
    sleep(0.25);
  }
  try {
    fs.unlinkSync(request_file);
  } catch (_) {
    print('Unclear whether it was done: a window took the request but gave no answer in time.');
    return 1;
  }
  print(fmt('Not done: nothing took the request. %s.', fmt(steward_table.CARRIED_BY, 'this supervisor')) + old_build(sup, me));
  return 1;
}

/* --model, as the paragraph about it at the top of this file says. */
function model(args) {
  const rest = [];
  const given = {};
  for (let i = 0; i < args.length;) {
    const a = args[i];
    if (a === '--effort' || a === '--said-at') {
      if (i + 1 >= args.length || own(given, a)) {
        print(USAGE);
        return 2;
      }
      given[a] = args[i + 1];
      i += 2;
      continue;
    }
    if (a !== '--model') rest.push(a);
    i += 1;
  }
  /* A model id is never an absolute path, so one last is the plugin data directory. */
  const [data, sup] = folders(rest.length > 1 && isabs(rest[rest.length - 1]) ? rest.pop() : '');
  /* With no model, --effort changes the effort only, as an empty model does: Windows PowerShell 5.1 drops an empty
     argument on its way to a program, so '' cannot say that there. */
  if (rest.length === 1 && own(given, '--effort')) rest.push('');
  if (rest.some((a) => [...FLAGS, ...MODIFIERS, ...VALUED].includes(a)) || rest.length !== 2) {
    print(USAGE);
    return 2;
  }
  let at = null;
  if (own(given, '--said-at')) {
    const raw = strip(given['--said-at']);
    at = /^[0-9]+$/.test(raw) ? Number(raw) : said_at(raw);
    if (!truthy(at)) {
      print('Not done: --said-at takes a time as steward-peek.js --said prints it, such as "2026-01-15 09:30:00 UTC", '
        + 'or that time in epoch milliseconds.');
      return 2;
    }
  }
  const me = caller();
  if (!me) {
    print(not_run());
    return 1;
  }
  let [key, why] = named_key(rest[0], sup);
  if (why) {
    print(fmt('Not done: %s.', why));
    return 1;
  }
  key = key || rest[0];
  const other = steward_table.is_other(steward_table.managed_id(key));
  const wait = other ? mod.OTHER_WAIT_SECONDS : mod.WAIT_SECONDS;
  const got = supervising.request_model(me, key, rest[1], own(given, '--effort') ? given['--effort'] : '',
    { via: 'command', data, wait, claimed_wait: wait, said_at: at });
  print(hinted(supervising.describe(got, 'model'), rest[0], key));
  return supervising.succeeded(got, 'model') ? 0 : 1;
}

/* --suggest-title, as the paragraph about it at the top of this file says. */
function suggest_title(args) {
  const rest = args.filter((a) => a !== '--suggest-title');
  if (rest.some((a) => [...FLAGS, ...MODIFIERS, ...VALUED].includes(a) || a === '--said-at') || !(rest.length >= 1 && rest.length <= 2)
      || (rest.length === 2 && !isabs(rest[1]))) {
    print(USAGE);
    return 2;
  }
  const [data, sup] = folders(rest.length === 2 ? rest[1] : '');
  const [key, why] = named_key(rest[0], sup);
  if (why) {
    print(fmt('Not done: %s.', why));
    return 1;
  }
  if (!key) {
    print(fmt('Not done: %s is neither a Claude Code session id nor a key.', rest[0]));
    return 1;
  }
  if (steward_table.is_other(key) && !steward_table.allowed(key)) {
    print(fmt('Not done: a supervisor cannot act on conversations of %s.', steward_table.label_of(key)));
    return 1;
  }
  const me = caller();
  if (!me) {
    print(not_run());
    return 1;
  }
  const table = stewards_table(sup);
  if (!steward_table.manages(table, me, key)) {
    print(fmt('Not done: %s is not on your list.', title(table, key) !== key ? fmt('"%s" (%s)', title(table, key), key) : key));
    return 1;
  }
  const refused = not_lead(table, me, key);
  if (refused) {
    print(`Not done: ${refused}`);
    return 1;
  }
  const lines = !stdin_isatty() ? splitlines(read_input()) : [];
  let wanted = lines.length ? strip(lines[0]) : '';
  const reason = strip(lines.slice(1).join('\n'));
  if (!wanted) {
    print('Not done: nothing on standard input.');
    return 1;
  }
  if (!reason) {
    print('Not done: give the reason on the lines after the title.');
    return 1;
  }
  const fault = title_fault(wanted);
  if (fault) {
    print(fmt('Not done: %s.', fault));
    return 1;
  }
  const plan = plan_of(data, table, key);
  const was = or(plan ? get(or(read_title(plan), {}), 'title') : '', steward_table.title_of(table, key));
  wanted = words(wanted);
  if (words(was) === wanted) {
    print(fmt('Not noted: "%s" is the title already.', wanted));
    return 1;
  }
  /* Where a rename through supervising.js keeps this steward's titling record too. */
  const mine = supervising.titling_plan({ plans: data }, sup, me);
  const soon = soon_note(mine);
  let earlier;
  try {
    earlier = note_suggestion(mine, key, was, wanted, reason);
  } catch (e) {
    if (!is_os_error(e)) throw e;
    print(fmt('Not done: your titling record could not be written (%s).%s', os_error_text(e), refused_write(e)));
    return 1;
  }
  if (truthy(earlier)) {
    print(fmt('Not noted: "%s" was already suggested at %s; do not bring it up again.',
      wanted, truthy(earlier.at) ? utc_minute(earlier.at) : 'an unrecorded time'));
    return 1;
  }
  if (soon) print(soon);
  print(fmt(SUGGESTED, wanted, was ? fmt('"%s"', was) : key, key));
  return 0;
}

/* main()'s work: `argv` is the command line's words after the script. */
/* --list: the whole list of the steward running this, as steward.js --list gives it. */
function whole_list(args) {
  const rest = args.filter((a) => a !== '--list');
  if (rest.length > 1 || rest.some((a) => !isabs(a))) {
    print(USAGE);
    return 2;
  }
  const me = caller();
  if (!me) {
    print(not_run());
    return 1;
  }
  const [data, sup] = folders(rest.length ? rest[0] : '');
  if (!in_table(stewards_table(sup), me)) {
    print(NOTHING_LISTED);
    return 0;
  }
  const steward = require('./steward');
  const mine = A.SOURCE_ID === steward_table.CLAUDE ? data : steward.own_dir(rest);
  print(steward.turn_text(me, sup, mine, { record: false }) || NOTHING_LISTED);
  return 0;
}

function run(argv) {
  utf8_output();
  let args = [...argv];
  const said = gone(args);
  if (said) {
    print(said);
    return 2;
  }
  if (args.includes('--list')) return whole_list(args);
  if (args.includes('--archive')) return archive(args);
  if (args.includes('--transfer')) return transfer(args);
  if (args.includes('--suggest-title')) return suggest_title(args);
  /* --open's --agent, --model, --effort, --worktree and --base, each with a value and at most once; --model there is not
     a request of its own. --agent, --worktree and --base go with --open alone. */
  const choice = {};
  if (args.includes('--open')) {
    const kept = [];
    for (let i = 0; i < args.length; i += 1) {
      const a = args[i];
      if (OPEN_CHOICE.includes(a)) {
        if (i + 1 >= args.length || own(choice, a)) {
          print(USAGE);
          return 2;
        }
        choice[a] = args[i + 1];
        i += 1;
        continue;
      }
      kept.push(a);
    }
    args = kept;
  } else if (['--agent', '--worktree', '--base'].some((a) => args.includes(a))) {
    print(USAGE);
    return 2;
  }
  const chosen = {};
  for (const a of OPEN_CHOICE) if (truthy(choice[a])) chosen[a.slice(2)] = choice[a];
  if (args.includes('--model')) return model(args);
  let said_at_ms = 0;
  if (args.includes('--said-at')) {
    const i = args.indexOf('--said-at');
    if (!args.includes('--rename') || i + 1 >= args.length || args.filter((a) => a === '--said-at').length > 1) {
      print(USAGE);
      return 2;
    }
    said_at_ms = said_at(args[i + 1]);
    if (said_at_ms === null) {
      print('Not done: --said-at takes a time as steward-peek.js --said prints it, such as "2026-01-15 09:30:00 UTC".');
      return 2;
    }
    args = [...args.slice(0, i), ...args.slice(i + 2)];
  }
  const action = args.find((a) => FLAGS.includes(a)) || '';
  const confirmed = args.includes('--confirmed');
  const listing = args.includes('--windows');
  const asking = args.includes('--ask');
  const temporary = args.includes('--temp');
  const tabbing = args.includes('--tab');
  const showing = args.includes('--show');
  const valued = {};
  let rest = [];
  let bad = false;
  for (let i = 0; i < args.length;) {
    const a = args[i];
    if (VALUED.includes(a)) {
      if (i + 1 >= args.length || own(valued, a)) bad = true;
      else valued[a] = args[i + 1];
      i += 2;
      continue;
    }
    if (!FLAGS.includes(a) && !MODIFIERS.includes(a)) rest.push(a);
    i += 1;
  }
  if (listing) {
    for (const line of window_lines(windows(folders(rest.length ? rest[0] : '')[1]))) print(line);
    return 0;
  }
  const handing = action === '--handoff';
  const switching = SWITCHES.includes(action);
  const naming = action === '--take' || action === '--drop';
  const taking = action === '--take-lead';
  const drafting = action === '--draft';
  const row = drafting && rest.length > 1 ? rest.splice(1, 1)[0] : '';
  /* A here-document names the conversation only when no argument does. */
  const unnamed = naming && rest.every((a) => isabs(a));
  const named = unnamed && input_given() ? words(read_input()) : '';
  /* For these the first argument, if any, is the plugin data directory. */
  if (handing || switching || unnamed) rest = ['', ...rest];
  let target = named || (rest.length ? rest[0] : '');
  const opening = action === '--open';
  /* ROW.match(row): Python's $ also matches before a line break that ends the text. */
  const row_ok = match(ROW, row.endsWith('\n') ? row.slice(0, -1) : row) !== null;
  if (bad || (opening && !isabs(target))
      || (!opening && !handing && !switching && !naming && !steward_table.managed_id(target))
      || (confirmed && action !== '--close') || (asking && !taking) || (temporary && !opening)
      || ((tabbing || showing) && action !== '--open' && action !== '--resume') || (tabbing && showing)
      || args.filter((a) => FLAGS.includes(a)).length > 1
      || rest.length > 2 || (switching && !['on', 'off'].includes(valued[action])) || (drafting && !row_ok)) {
    print(USAGE);
    return 2;
  }
  if (opening) {
    for (const what of ['agent', 'model', 'effort']) {
      const why = supervising._model_text(own(chosen, what) ? chosen[what] : '', what);
      if (why) {
        print(fmt('Not done: %s', why));
        return 1;
      }
    }
    if (own(chosen, 'agent') && !own(supervising.AGENTS, chosen.agent)) {
      print(fmt('Not done: there is no agent "%s"; name one of %s.', chosen.agent, Object.keys(supervising.AGENTS).join(', ')));
      return 1;
    }
    if (own(chosen, 'effort') && !own(chosen, 'model')) {
      print('Not done: --effort needs --model: the efforts depend on the model.');
      return 1;
    }
    if (own(chosen, 'base') && !own(chosen, 'worktree')) {
      print('Not done: --base needs --worktree: it names the commit the new worktree starts from.');
      return 1;
    }
    const tree_why = supervising.worktree_fault(own(chosen, 'worktree') ? chosen.worktree : '', own(chosen, 'base') ? chosen.base : '');
    if (tree_why) {
      print(fmt('Not done: %s', tree_why));
      return 1;
    }
  }
  if (temporary && own(chosen, 'agent') && supervising.NOT_TEMPORARY.includes(chosen.agent)) {
    print(fmt(NO_TEMPORARY, supervising.AGENTS[chosen.agent]));
    return 1;
  }
  if (temporary && !own(chosen, 'agent') && !truthy('TEMPORARY' in A ? A.TEMPORARY : true)) {
    print(fmt(NO_TEMPORARY, A.AGENT));
    return 1;
  }
  let other = !opening && !handing && !switching && !naming && steward_table.is_other(steward_table.managed_id(target));
  if (other && !steward_table.allowed(target)) {
    print(fmt('Not done: a supervisor cannot send to conversations of %s.', steward_table.label_of(target)));
    return 1;
  }
  const me = caller();
  if (!me) {
    print(not_run({ supervisor: action !== '--handoff' }));
    return 1;
  }
  const resuming = action === '--resume';
  let text = '';
  /* A resume's message is optional. Without a here-document or a pipe, the read would wait forever. */
  if (!['--close', '--take-lead', ...LIST].includes(action) && input_given()) text = read_input();
  if (!text && !['--close', '--resume', '--take-lead', ...LIST].includes(action)) {
    print('Not done: nothing on standard input.');
    return 1;
  }
  if (naming && !target) {
    print('Not done: no conversation was named.');
    return 1;
  }
  const [data, sup] = folders(rest.length > 1 ? rest[1] : '');
  const given = target;
  if (!(opening || handing || switching || naming)) {
    const [key, why] = named_key(given, sup);
    target = key;
    if (why) {
      print(fmt('Not done: %s.', why));
      return 1;
    }
    other = steward_table.is_other(target);
  }
  if (own(SHARED, action)) return shared(action, me, switching ? valued[action] : target, text, data, said_at_ms, asking, other, given);
  target = opening ? target : handing ? '' : steward_table.managed_id(target);
  const table = stewards_table(sup);
  if (!opening && !handing) {
    const refused = not_lead(table, me, target);
    if (refused) {
      print(fmt('Not done: %s', refused));
      return 1;
    }
  }
  if (handing) {
    const [why, lead] = handoff_check(sup, me, table);
    target = lead;
    if (why) {
      print(why);
      return 1;
    }
  }
  const rid = crypto.randomUUID();
  const request = { id: rid, action: action.slice(2), to: target, text, at: Date.now() };
  request[handing ? 'from' : 'steward'] = me;
  if (!opening) request.term = steward_table.term_of(table, handing ? me : target);
  if (drafting) request.row = row;
  /* Agent Tower closes and opens a conversation of any agent through its source, and finds the window for it. */
  if (action === '--close' || action === '--resume') request.source = steward_table.parse(target)[0];
  if (confirmed) request.confirmed = true;
  if (temporary) request.temp = true;
  /* The call names --tab and --show only when given, as the command's own words have them, and so --agent, --model and
     --effort, each only with a value. */
  const shown = Object.assign(tabbing ? { tab: true } : {}, showing ? { show: true } : {});
  Object.assign(request, shown);
  if (opening) Object.assign(request, chosen);
  stamped(request, me, text, {
    '--close': { to: target, confirmed }, '--open': Object.assign({ folder: target, temp: temporary }, chosen, shown),
    '--resume': Object.assign({ to: target }, shown), '--handoff': {}, '--draft': { to: target, row },
  }[action]);
  const directory = join_path(sup, RELAY_DIR);
  const [request_file, result] = written(directory, request);
  if (request_file === null) return 1;
  /* An open also waits for the new tab to send its first message, and a resume for the panel to show the conversation. */
  const deadline = now() + (resuming ? mod.RESUME_WAIT_SECONDS : opening ? (own(chosen, 'worktree') ? mod.OPEN_WORKTREE_WAIT_SECONDS : mod.OPEN_WAIT_SECONDS)
    : mod.OTHER_WAIT_SECONDS);
  while (now() < deadline) {
    const got = answer(result);
    if (got === null) {
      sleep(0.2);
      continue;
    }
    if (got !== undefined) {
      const { r } = got;
      const outcome = get(r, 'outcome', '');
      const reason = or(get(r, 'reason'), '');
      if (resuming) {
        const [line, done] = resume_said(r, text);
        print(line);
        return done ? 0 : 1;
      }
      if (handing) {
        const sid = or(get(r, 'steward'), target);
        if (outcome === 'submitted') {
          print(fmt(HANDED, truthy(get(r, 'stewardTitle')) ? fmt('"%s" (%s)', get(r, 'stewardTitle'), sid) : or(sid, '(unknown)')));
          return 0;
        }
        print(fmt('Not done: %s%s', end(or(reason, outcome)), NOT_HANDED));
        return 1;
      }
      if (drafting) {
        if (outcome === 'drafted') {
          print(lookup(DRAFTED_IN, get(r, 'where'), DRAFTED_HERE));
          return 0;
        }
        const said = lookup(DRAFT_NOT, outcome, 'Not drafted: %s.');
        print(said.includes('%s') ? fmt(said, end(or(reason, outcome)).replace(/\.+$/, '')) : said);
        return 1;
      }
      /* With a reason, the conversation had no tab, and the reason says what closing it did. */
      if (outcome === 'submitted' && action === '--close' && truthy(reason)) {
        print(fmt('Closed: %s', end(reason)));
        return 0;
      }
      if (outcome === 'submitted') {
        const made = !temporary ? '' : get(r, 'temporary') === true ? TEMPORARY
          : fmt(NOT_TEMPORARY, or(get(r, 'temporaryReason'), 'the window did not say why'));
        print(lookup(DONE, action, SAID.submitted) + (opening ? started_with(r, chosen) + supervising.in_worktree(r) + shown_said(r, lookup(SHOWN, get(r, 'shown'), '')) : '')
          + (opening ? ticked_said(r) : get(r, 'ticked') === true ? TICKED : '') + made);
        const dropped = iterate(or(get(r, 'dropped'), [])).filter((d) => typeof d === 'string');
        if (dropped.length) print(fmt(DROPPED, dropped.map((d) => fmt('"%s"', d)).join(', ')));
        if (opening) {
          const sid = or(get(r, 'sessionId'), '');
          /* Another agent's new conversation is named by its key. */
          const key = typeof get(r, 'key') === 'string' ? r.key : '';
          print(key ? fmt('Its key: %s', key) : truthy(sid) ? fmt('Session id: %s', sid) : 'Its session id was not known yet; it is in the Supervisor panel.');
        }
        return 0;
      }
      /* Started, its first message not sent: it is there, under its session id, for a --resume rather than another
         --open. */
      const sid = opening ? or(get(r, 'sessionId'), '') : '';
      if (opening && get(r, 'opened') === true && typeof sid === 'string' && sid) {
        const key = typeof get(r, 'key') === 'string' ? r.key : '';
        print(fmt('Opened a new conversation %s, but %s: %s.%s', get(r, 'shown') === 'none' ? 'with no tab' : 'in a VS Code window',
          outcome === 'uncertain' ? 'it is unclear whether the message was sent' : 'the message was not sent', end(or(reason, outcome)).replace(/\.+$/, ''), ticked_said(r)));
        print(key ? fmt('Its key: %s', key) : fmt('Session id: %s', sid));
        return 1;
      }
      print(hinted(fmt('%s: %s', outcome !== 'uncertain' ? 'Not done' : SAID.uncertain, or(reason, outcome)), given, target));
      return 1;
    }
    sleep(0.25);
  }
  try {
    fs.unlinkSync(request_file);
  } catch (_) {
    if (resuming) {
      print(fmt('Still opening: the VS Code window showing this supervisor conversation took the request, and Agent Tower is '
        + 'opening the conversation; a long one can take a few minutes to load, and %s. Check later with '
        + 'steward-peek.js %s whether it is open.', text ? 'the message is sent once it has' : 'nothing more is needed', target));
    } else {
      print('Unclear whether it was done: a window took the request but gave no answer in time.');
    }
    return 1;
  }
  /* The window that shows this steward takes its requests, an --open's too, whatever folder it names. */
  if (opening || other || drafting) {
    print(fmt('Not done: nothing took the request. %s.', fmt(steward_table.CARRIED_BY, 'this supervisor')) + old_build(sup, me));
  } else if (handing) {
    print(fmt('Not done: nothing took the request. %s.', fmt(steward_table.CARRIED_BY, 'the conversation handing it off')) + NOT_HANDED);
  } else {
    print(fmt('Not done: nothing took the request. %s.', fmt(steward_table.CARRIED_BY, 'this supervisor')));
  }
  return 1;
}

/* Runs the command line `argv` (its words after the script) with `io`, the exit status returned. */
function main(argv, io) {
  const was = IO;
  IO = io || null;
  try {
    return run(argv);
  } finally {
    IO = was;
  }
}

/**
 * Runs `action` through supervising.js; `given` is the conversation's key, or on or off, or the conversation as the
 * command named it for --take and --drop. `named` is the conversation as the command named it.
 */
function shared(action, me, given, text, data, said_at_ms, asking, other, named = '') {
  const kind = SHARED[action];
  /* The command waits the same time for a window to take the request and, once one has, for its answer. */
  const wait = truthy(other) && action !== '--take-lead' ? mod.OTHER_WAIT_SECONDS : mod.WAIT_SECONDS;
  const how = { via: 'command', data, wait, claimed_wait: wait };
  let got;
  if (kind === 'relay') {
    got = supervising.request_relay(me, given, text, { action: action ? 'rename' : 'send', said_at: said_at_ms || null, ...how });
  } else if (kind === 'manage') {
    const sw = SWITCHES.includes(action);
    got = supervising.request_manage(me, action.slice(2), { key: sw ? '' : given, value: sw ? given : '', ...how });
  } else if (kind === 'take-lead') {
    got = supervising.request_take_lead(me, given, { ask: asking, ...how });
  } else {
    got = supervising.request_hand_over(me, given, text, { ...how });
  }
  print(hinted(supervising.describe(got, kind), named, kind !== 'manage' ? steward_table.managed_id(given) : ''));
  return supervising.succeeded(got, kind) ? 0 : 1;
}

Object.assign(module.exports, {
  WAIT_SECONDS, OPEN_WAIT_SECONDS, OPEN_WORKTREE_WAIT_SECONDS, RESUME_WAIT_SECONDS, OTHER_WAIT_SECONDS, SUGGESTED, WINDOWS_DIR, FLAGS, ROW, ARCHIVE_MAX,
  TRANSFER_MAX, MAX_REASON, LIST, SWITCHES, VALUED, MODIFIERS, OPEN_CHOICE, started_with, GONE, SHARED, NOT_MANAGED, BARE_HINT, TEMPORARY, NOT_TEMPORARY,
  NO_TEMPORARY, SHOWN, NOT_SHOWN, LEADS, NOT_TICKED, NOT_TICKED_UNSAID, MADE_ROOM, DONE, DRAFTED_HERE, DRAFT_NOT, HANDED, NOT_HANDED, NOTHING_LISTED,
  windows, SCRIPT, caller, not_run, folders, stamped, window_lines, stewards_table, handoff_check, made_room, ticked_said,
  input_given, resume_said, written, read_input, USAGE, gone, named_key, hinted, archive, said_at, transfer, model,
  suggest_title, whole_list, main, shared,
});

if (require.main === module) run_cli(main);
