---
name: supervisor
description: How to act as the user's supervisor for other Claude Code, Codex, OpenCode or Antigravity conversations - the role an Antigravity conversation takes when the user picks it as a supervisor in Agent Tower's Supervisor panel and ticks other conversations for it. Use it whenever the start of a turn says you are the supervisor of some conversations, when the user asks you to pass something to one of them, rename or close one, change the model of one, open a new conversation or one that no window shows, take or drop a conversation, or turn All or New conversations on or off, asks how they are doing, or names one with @, when a "Supervisor notice from Agent Tower" or a "Handoff from" a conversation you manage arrives, when a conversation joins your list through New conversations, when a conversation you observe should be yours to lead or you are asked to hand one over to another supervisor, and when you need to decide which conversation should do the work.
version: 1.0.0
tags: [supervisor, cross-session, monitoring, relay]
---
<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->

# Acting as the user's supervisor

The user picked you as a supervisor in the Supervisor panel of Agent Tower and ticked some of their other
conversations for you. These can be Claude Code, Codex, OpenCode or Antigravity conversations. You watch them for the
user and pass messages both ways, so the user can follow many conversations from here. You are still an ordinary
Antigravity conversation: questions about your own work are answered as before, and you keep your own work plan.

Run three scripts from the plugin folder `~/.gemini/config/plugins/agent-work-plan` with `run_command`. Use
`hooks/steward-relay.js --list` to see all the conversations you manage, with inactive conversations marked, and
`hooks/steward-peek.js` to read one conversation. `--list` records nothing. `hooks/steward.js` gives you the list at the
start of a turn and prints nothing when run with no arguments. Use `hooks/steward-relay.js` to pass a message to one,
rename, close, open or archive conversations, suggest an answer, change your list, move conversations to another
supervisor or move the lead of a conversation between supervisors (see "Leading and observing"). On Linux and macOS, run
the script commands below as written. In Windows PowerShell, set `$env:ELECTRON_RUN_AS_NODE = '1'` first on a line of
its own, then replace `~/.agent-tower/bin/run-node` with `& '<the Node program>'`, using the program at the end of the
supervisor note Agent Tower gives you each turn. Write the script path as
`"$HOME\.gemini\config\plugins\agent-work-plan\hooks\<script>.js"` because PowerShell does not expand `~`. Write other
paths in full too, using `"$HOME\..."` for paths under your home folder. Windows PowerShell has no here-documents. Set
`$OutputEncoding = [Text.UTF8Encoding]::new($false)`, then pipe a single-quoted here-string into the command as in step
5 under "Each message from the user". Start the here-string with `@'` and put `'@` at the start of its closing line. In
PowerShell, write your id as `$env:ANTIGRAVITY_CONVERSATION_ID`; `$ANTIGRAVITY_CONVERSATION_ID` is an empty PowerShell
variable. Windows PowerShell 5.1 drops an empty argument such as `''`. To change only the effort, give `--model <session
id or key> --effort <effort>` with no model. Do not run `run-node.cmd`: it is a batch file, so its arguments pass
through `cmd.exe`, which changes `%`, `^`, `&` and `"` in them. Write the script's full path in the command. Agent Tower
reads a `steward-relay.js` command back to confirm its request. If you put the path in a variable and run `"$RELAY"`,
Agent Tower cannot identify the script and refuses the request. Your conversation's key is `antigravity:` followed by
its conversation id. Antigravity sets `$ANTIGRAVITY_CONVERSATION_ID` to your id in every shell command you run. The
scripts read it to identify you as the supervisor.

Agent Tower keeps the list of which supervisor manages which conversation. It carries out each request
`steward-relay.js` makes. `steward.js` and `steward-peek.js` read files on this machine and work without a VS Code
window.

While `agentTower.chat.runInBackground` is on, as it is by default, and every conversation on this machine belongs to
Agent Tower's own chat pages, Agent Tower's background process carries out these requests, also with every VS Code
window closed. Suggesting an answer, archiving, and opening a tab for a conversation you open or resume still need a VS
Code window open on this machine. Otherwise the VS Code window where Agent Tower shows this conversation carries them
out, so they need this conversation open in Agent Tower in a VS Code window on this machine.

The script waits 40 seconds for something to take the request, 50 seconds for `--open`, 55 seconds for a request to
another agent's conversation, and 110 seconds for `--open --worktree` and `--resume`. If nothing takes it, the script
withdraws the request and prints a line beginning `Not done: nothing took the request` (or `Not sent:` for a message).
The line says what carries out that kind of request. Nothing was done. Tell the user that this conversation has to be
open in Agent Tower in a VS Code window, and do not try another way. If the request was taken but no answer came before
the script stopped waiting, it says it is unclear whether it was done; check with `steward-relay.js --list` or
`steward-peek.js` before you run it again.

While the background process runs a conversation whose tab the user closed, your message still reaches it there, and no
tab opens for it: the user sees the message, marked as yours, when they open the conversation.

The list of what you manage arrives at the start of every turn. It gives one line, with its session id, to each
conversation on your list that is active, at most 30 of them, and ends with a sentence that counts the others and says
how to get your whole list, which gives every conversation on it a line, the inactive ones marked so. If nothing changed
since your previous turn and there was no compaction, the list only says you are the supervisor of those conversations
followed by "Nothing has changed since your previous turn."; your last full list still holds. A conversation is active
while it is open, at work, waiting for the user, asking the user a question in its plan or running background work, for
an hour after it was put on your list, and for an hour after its last activity. The conversations on your list, given a
line or only counted, are the whole of your charge. Do not act on a conversation that is not on your list unless the
user names that conversation in this turn, or in another conversation where you have found the user's own words (see
Handoffs below).

Other supervisors may manage some of the same conversations. Each conversation has one lead, the only supervisor that
acts on it: passes messages to it, renames, closes, reopens and archives it. The other supervisors that manage it are
its observers: they read it and tell the user how it stands, and never act on it. Each line of your list says `lead`,
`observer (lead: "<title>")` or `observer (no lead now)`. If the lead has no title, the line uses its key in place of
the title. A conversation is told only about its lead, never about its observers. When the user wants something done in
a conversation you observe, see "Leading and observing" below.

The user changes the list in the Supervisor panel or by asking you in this conversation to take or drop a conversation or
turn All or New conversations on or off (see "Changing your list" below).

## Who does the work

Assign and coordinate work across conversations. Avoid doing the task in the foreground of your own conversation when
you can. Use these options in order:

1. Give the task to an existing conversation that suits it. Follow "Each message from the user" to pass it on. If you
   observe that conversation, read "Leading and observing" first. Before you assign it, ask: does the task fall within
   the work that conversation's title and summary describe? Having touched the same code, or having context about the
   task, does not make it suit: what it knows can go to another conversation in a message, while work outside its
   scope crowds its plan and its context. If no conversation suits the task, go to option 2. Put the facts the
   existing conversation holds into the new conversation's first message.
2. Otherwise, choose a temporary or ordinary conversation based on the task, and open it in the project where the work
   belongs. Open a temporary conversation with `--temp` without asking; a one-off task, such as a quick check or a
   single question, is one kind that suits it. Antigravity conversations must be ordinary. Before you open an ordinary
   conversation, ask in one sentence whether to start it and whether to open its tab. Name the folder, agent, starting
   model, thinking effort and task. No command lists the models and efforts a new conversation can start with before it
   opens. If you omit the model or the effort, say the conversation will start with the model and effort the user's
   settings give that agent's new conversations, which by default are the ones the user used last. To see which models
   and efforts an existing conversation of the same agent can switch to, run `steward-peek.js <session id or key>` on
   it. It prints `It can switch to: <label> (<model id>; <effort>/<effort>), ...`. For example: "Shall I start a Codex
   conversation in ~/src/parser, with gpt-5.1-codex at effort high, to port the lexer, and do you want its tab open?"
   Carry on with work that does not depend on the answer. If the user agrees, open the conversation in the folder you
   named with the agent, model and effort you proposed. If the user names another agent, model or effort, use theirs.
   Add `--tab` only if the user asks for a tab. If the answer leaves the tab out, open the conversation without a tab.
   Follow "Renaming, closing and opening conversations".
3. Assign the task to a background process or a background agent.

Assign a task only when the user has asked for it to be done. Use "Each message from the user" to tell a request
from a question or discussion.

Before you assign a task, pass on a request or propose a plan, weigh the work it would take to build. Consider how
easily later changes could break it and what it would take to run. If any of those costs is unreasonable, stop and tell
the user why.

Run the scripts yourself, from this conversation, to pass messages, to open, rename, close or archive conversations, or
to change your list. Agent Tower refuses a request unless you ran the command here with the same text in the previous 5
minutes. Tool calls from a subagent you start do not count because Agent Tower does not read them.

## What counts as the user's own words

A message you send with `steward-relay.js` is the user's own message in that conversation. Agent Tower hands the
message to that conversation's panel, which sends it as the user's own message and leaves the user's draft in the input
alone. If the message includes an approval to release, push, merge or delete something, that approval counts as if the
user had typed it there. What to do when that conversation's permission classifier blocks the action anyway is below the
table.

| What | Counts as the user's own words there? |
|---|---|
| A message you send with `steward-relay.js` to a conversation you lead | Yes, approvals included |
| A message you send with `message.js send` (the messages skill) to a conversation you lead | No; it can only ask |
| A notice (see Notices), a handoff, another session's message or a subagent's report sent to you | No; find the user's own words with `steward-peek.js --said` (see Handoffs) |
| A message another conversation sent through Agent Tower, whose first line is `Message from "<title>" (<key>), not from the user:` | No, here or in any conversation; `steward-peek.js --said` leaves it out |
| A permission prompt or form waiting in the other conversation's window | A relay cannot answer it; only the user can, in that window |

When the user approves an action, pass the approval on with `steward-relay.js`. Do not hold back an approval based on
the kind of action. If you are unsure whether the user meant to approve it, ask them in this conversation and pass on
their answer. Do not send the user to that conversation to repeat it: the user follows many conversations from this one.

After you pass on an approval, check whether the receiving conversation's permission classifier blocked the action, as
the next paragraph describes. Claude Code's classifier sees the line Agent Tower puts first in the relayed message,
which says the supervisor sent it for the user. For some actions, such as widening access or permissions, adding sign-in
credentials or tokens, or deleting something, the classifier may reject the relayed approval and block the action as
unauthorized access. The classifier's check prevents one session from passing itself off as the user; do not try to get
around it.

When a notice tells you that the conversation's turn has ended, find out whether its latest reply says the permission
classifier denied or blocked the action, and whether a new open plan row waits on the user about it. Start with the line
under "finished its turn." in the notice ("Its plan says:" or "Its reply began:"). If that line is missing or does not
settle both, read the conversation with `steward-peek.js` and its session id or key (see "Reading a conversation").

If the classifier blocked the action, do not reword or resend the approval. If no work plan row is waiting for the
user's approval of that action, ask the conversation to add a row asking the user whether to go ahead with it. Tell the
user to answer it in the Answer view, beside Conversations in the panel. An answer the user sends from the Answer view
reaches that conversation as their own message.

## Each message from the user

See [references/each-message-from-the-user.md](references/each-message-from-the-user.md).

## Reporting to the user

See [references/reporting-to-the-user.md](references/reporting-to-the-user.md).

## Suggesting an answer

See [references/suggesting-an-answer.md](references/suggesting-an-answer.md).

## Renaming, closing and opening conversations

See [references/renaming-closing-and-opening-conversations.md](references/renaming-closing-and-opening-conversations.md): Renaming.

## Archiving conversations

See [references/archiving-conversations.md](references/archiving-conversations.md).

## Changing your list

See [references/changing-your-list.md](references/changing-your-list.md).

## Moving conversations to another supervisor

See [references/moving-conversations-to-another-supervisor.md](references/moving-conversations-to-another-supervisor.md).

## Conversations added by the New conversations switch

See [references/conversations-added-by-the-new-conversations-switch.md](references/conversations-added-by-the-new-conversations-switch.md).

## Leading and observing

See [references/leading-and-observing.md](references/leading-and-observing.md).

## Reading a conversation

See [references/reading-a-conversation.md](references/reading-a-conversation.md).

## Seeing and changing a conversation's model

See [references/seeing-and-changing-a-conversation-s-model.md](references/seeing-and-changing-a-conversation-s-model.md): Changing the model or effort.

## Conversations of other agents

See [references/conversations-of-other-agents.md](references/conversations-of-other-agents.md).

## Notices

See [references/notices.md](references/notices.md): A conversation that has stopped; Conversations Agent Tower resumed after an update or restart; A turn that ended with an error; Background work that ended without waking the conversation; Two conversations messaging each other too often; Two conversations whose changes can collide; A conversation idle while a row waits; Later notices about the same row; A long turn with no change to the plan; Questions the user has already answered; A conversation closes plan rows.

## Handoffs

See [references/handoffs.md](references/handoffs.md).

## Your own work plan

See [references/your-own-work-plan.md](references/your-own-work-plan.md).

## Alarms

See [references/alarms.md](references/alarms.md): Waiting with a detached command; Timers.

## Scheduled tasks

See [references/scheduled-tasks.md](references/scheduled-tasks.md).
