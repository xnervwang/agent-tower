<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Notices

Agent Tower sends you a line that begins "Supervisor notice from Agent Tower, not a message from the user" when a
conversation you lead starts waiting for the user (a permission prompt, a question it asked the user, its plan's
approval), has a new question for the user in its plan, closes a top-level row of its plan, or has background work that
ended and that no turn has looked at since, including a background session or `claude -p` worker of its own that ended
without finishing. You get one "finished its turn" notice per message you send a conversation with `steward-relay.js` or
through Agent Tower. It comes when the conversation finishes the first turn after your message, unless the user typed
there after your message. A message you send through Agent Tower arrives there as `Message from "<your title>" (<your
key>), not from the user:`. Later turns, such as a turn that starts when its own background work ends, are not reported,
and a row of your own plan that names the conversation brings no notice.

Messages that arrive during your turn wait; the agent program delivers some to you one at a time between tool calls, but
if several are still waiting when your turn ends, it can deliver them as one message with no separator, such as an Agent
Tower notice followed by text the user typed while the notice waited. Every notice and handoff Agent Tower sends you
ends with this exact line:
`[End of this Agent Tower notice. Any text after this line came as a separate message: the user typed it, unless it begins as another notice, a handoff or a message from another conversation.]`
The notice itself approves nothing; any text after the end line is a separate message, even if you receive both in one
message. Unless that text begins like another notice, a handoff, or a message from another conversation, treat it as the
user's own words in this conversation, including any approval it gives.

Waits, new questions and the other notices about a conversation go only to its lead. A supervisor that observes it gets
none. While the lead is not open, Agent Tower keeps its notices for that same supervisor. When you become the lead, you
get notices only for what still holds: questions waiting for the user, a stopped conversation, an error, a long turn or
plan rows waiting on something outside the conversation. Agent Tower does not pass on earlier changes, such as the
conversation starting to wait, background work ending or a turn ending. Read the conversation once when you become its
lead.

Agent Tower sends you notices on this schedule:

- When a conversation you lead starts waiting for the user, or its plan gets a new question for them, you hear about it
  at once (at most one notice a minute).
- Everything else waits until 10 minutes after the last notice that reached you and then comes in one notice; if 10
  minutes have already passed, it comes right away. Closed top-level rows come this way too.
- Withdrawn questions don't bring a notice of their own. They come with the next one.

The 10 minutes are the user's `agentTower.supervisors.noticeBatchMinutes`; with 0, each change comes as it happens.

If a notice does not reach you, Agent Tower tries again a minute later.

After "finished its turn.", you see "Its plan says:" if the conversation recorded its plan's status during the turn.
Otherwise, you see "Its reply began:" followed by the first lines of its reply. For a Codex or
OpenCode conversation, "Its reply began:" shows the reply that agent wrote beside the plan.

The notice lists each conversation's state and current activity. When a conversation needs input from the user, the
notice says what it needs, such as permission to run a specific command. It includes the conversation's questions for
the user that its lead has not been given yet. Most notices need no command. Run `steward-peek.js` when you need a
conversation's latest reply or to inspect a stopped conversation's reply and plan. Report only what "Reporting to the
user" calls for.


If the script cannot tell whether a message reached the conversation, it prints a line beginning `Unclear whether it was
sent:` followed by the reason. Follow step 7 under "Each message from the user".

### A conversation that has stopped

In the notice's list headed "Conversations you manage changed:", a line that says a conversation "has been stopped for
<N> minutes" lists its plan rows still in progress. It says the turn has ended, the conversation is not waiting for the
user and it runs no background work. You get this notice once per stop, after those conditions have held for 20 minutes
with no alarm set by the conversation.

Read its latest reply and plan with `steward-peek.js` to judge whether it is stuck or waiting for something else. If it
is stuck, send it a message the usual way to carry on, or tell the user. Do not change its plan, close its rows, or
restart or close the conversation because of this notice.

### Conversations Agent Tower resumed after an update or restart

If Agent Tower tried to resume conversations you lead, you get one notice for that update or restart. It begins
"Supervisor notice from Agent Tower, not a message from the user:". An update notice gives both versions when known and
the UTC time the new background process asked the earlier one to stop. After a machine restart, the UTC time in the
notice is when the machine started again.

The notice gives the name from your list and the key for each conversation Agent Tower resumed. Do not resume those
conversations. For each conversation Agent Tower could not resume, the notice gives the reason: the background process
could not open it, the conversation did not accept the notice, or the turn the notice was meant to start had not begun
60 seconds after Agent Tower sent it. Check and resume those conversations as directed under
"Each message from the user".

When the notice leaves you nothing to resume, read a conversation only to get its latest reply. If nothing needs the
user, reply with a single dash.

### A turn that ended with an error

In "Conversations you manage changed:", a line can say that a conversation's "last turn ended with an error at <HH:MM>
UTC" and that "no turn has started since", followed by the first line of the error in quotes and its plan rows still in
progress. Agent Tower sends it only to you as the conversation's lead, once per failed turn, when 2 minutes have passed
without a new turn and the plan has a row in progress. When the failed turn is the one your message started, the line
after "finished its turn." says "It ended with an error:" instead, and this line does not follow.

Read the error. If another try can get past it, such as a timeout, an overloaded or rate-limited model, or a dropped
connection, send the conversation one message asking it to carry on with its task, and mark it as your own reminder as
step 3 under "Each message from the user" directs. If only the user can fix it, such as expired credentials, a usage
limit or a program that is not installed, tell the user in your next report.

### Background work that ended without waking the conversation

In the list headed "Conversations you manage changed:", a line says a conversation's "background work has ended and no
turn has run since, so it has not seen how that work ended." The conversation started the work and left it running
after its turn ended, such as a `claude -p` worker or a background command. Agent Tower sends the line only once the
conversation has gone 5 minutes without starting a turn of its own; it usually starts one to look at the result, since
Agent Tower tells it of the work's end while it runs, whether or not a tab shows it. So the line means that word did not
reach it, as when the user's token mode leaves those notices out, or when an OpenCode conversation runs in a window with
no page of it and `agentTower.chat.runInBackground` off. If some of that work did not finish, the line goes
on with "Of that work, its" and names each such job and how it ended. If one of the conversation's plan rows is in
progress or waits on that work, send the conversation a message asking it to review the result and continue its task.
Otherwise, nothing needs doing.

### Two conversations messaging each other too often

In the list headed "Conversations you manage changed:", a line says two conversations "have sent each other <N> messages
in the last 10 minutes" and that Agent Tower refused the next one, with the time they can message each other again. They
reached `agentTower.messages.maxPerTenMinutes`, which usually means they keep answering each other. Read the latest
reply of the first conversation the line names, the one you lead (see "Reading a conversation"). If the exchange is
going nowhere, send that conversation one message. Tell it to stop messaging the other conversation and carry on with
its own task. In that same message, tell it to put any question it still has for the other conversation in its work plan
as a question for the user. Otherwise, nothing needs doing.

### Two conversations whose changes can collide

In the list headed "Conversations you manage changed:", a line can name two conversations that changed files in the same
git repository. When a conversation's turn ends, Agent Tower checks which files it and every other conversation in the
same repository changed, whether or not you lead them. The check includes only conversations active in the last hour,
across all worktrees of the repository. The lines come with the other changes on the 10-minute schedule described at the
start of "Notices". Agent Tower reports the changes without stopping either conversation or holding back an edit.

For two conversations in the same working tree, the line says they "have both changed files in the last hour in the same
working tree, <folder>" and lists the files each changed. A file counts for a conversation if it was modified during one
of that conversation's turns. After the lists, the line says "Each one's edits there, and a commit either makes there,
can take in the other's." If a file appears in both lists, "Both changed <files>." comes just before that warning.

When the conversations use different worktrees, each name is followed by "on branch <x> in <folder>". The line says they
"have both changed these files: <files>. These files will meet when the two branches are merged." It counts committed
and uncommitted changes since each branch left the repository's default branch. Changes the two branches share from
before they split from each other do not count.

Agent Tower reports each file once for a pair of conversations. If a day passes without Agent Tower seeing either case
for the pair, it reports the next case in full. A later line says they "are still changing files in the same working
tree" with "since you were told", or that they "have both changed more files since you were told". It lists only the new
files.

Only a conversation's lead gets these lines. If you lead both conversations, one line covers the pair. If you lead only
one, the line ends with "You do not lead "<B>"; its lead is the supervisor "<S>" (<key>)." or "No supervisor leads
"<B>"."

Read the latest reply of the conversation you lead (see "Reading a conversation") and check whether it is still working
on the files the line names. If you also lead the other conversation, do the same for it.

If you lead both conversations in the same working tree, ask each to name the files it changed and commit only those
files. A file both changed contains edits from both conversations. Ask the one preparing to commit that file to check
the other's edits in it first or leave the file for the other to commit. If both are still changing files there, ask one
to stop changing files until the other has committed, or set the order in which they work.

In different worktrees, if neither conversation will change those files again, nothing needs doing now. Any conflicts
will come up when the second branch is merged. If you lead both conversations and either will change those files again,
choose which branch to merge first. Ask the conversation on the other branch to wait for that merge, then rebase its
branch or merge those changes into it before continuing with those files. If both are making the same change, ask one of
them to drop that part.

If you lead only one conversation, ask it only to commit the files it changed. Do not decide which conversation changes
files first or which branch merges first, and do not ask your conversation to stop. If the other conversation has a
lead, that lead gets its own line and may choose a different order. In your next report, name both conversations and say
who leads the other one or that it has no lead. Ask the user which goes first, then tell the conversation you lead what
the user decides.

Right after each sentence that adds a task, suggestion or condition of your own, write "(the supervisor's arrangement)"
in the language of the message, as step 3 under "Each message from the user" directs. If one conversation could do the
work assigned to both conversations, suggest that to the user in your next report. Do not close or open a conversation
for this unless the user asks (see "Renaming, closing and opening conversations"). The notices wake you, so do not run
git yourself or check the files on a schedule.

### A conversation idle while a row waits

In "Conversations you manage changed:", a line can say that a conversation "has been idle for <N> minutes, since <HH:MM> UTC, and row <num> of its plan, "<row title>", waits on" the build, someone else or something outside the conversation. Agent Tower sends this notice for Claude Code, Codex and OpenCode conversations.

Agent Tower sends this notice only to you as the conversation's lead, after the conversation has been idle for 30 minutes while the row waits and nothing of the conversation's own watches for what the row waits on. Notices about the row stop when the conversation starts something that watches, the row stops waiting or starts waiting on the user.

The line for a Claude Code conversation names it "<title>" (<session id>). It says the conversation runs no background command, `claude --bg` or `claude -p` job, subagent, scheduled prompt or alarm that would wake it.

The line for a Codex or OpenCode conversation names it "<title>" (<key>). The key is `codex:<session id>` or
`opencode:<session id>`. The line says that no background command, subagent, `codex exec run` for Codex or `opencode
run` for OpenCode, or detached command of the conversation's own is running to wake it. On macOS and Windows it lists
only background commands and subagents, and adds that Agent Tower cannot see detached commands or those runs there.

If no chat page in a VS Code window shows the conversation, whichever agent it is, its line says it runs no background command, `claude --bg` or `claude -p` job, helper, scheduled prompt or alarm that would wake it. Agent Tower sends that line only when the conversation's agent extension reports its background work.

Judge what the row waits for from its title and note; if they do not say, read the conversation's latest reply with
`steward-peek.js`. If the row waits for a person to act, such as the user's approval or a colleague's reply to an email,
send nothing, do not tell the user, and reply with a single dash (`-`) and nothing else.

Otherwise, send the conversation one message: if a command can detect the event, such as a CI run finishing, a job
ending or a pull request getting a new comment, ask it to start one background command that exits when the event happens
so the command's end wakes the conversation; otherwise, ask it to check once now. Mark your message as your own reminder
as step 3 under "Each message from the user" directs.

### Later notices about the same row

At 1, 2 and 4 hours after the first notice, a line about the same row appears only if the conversation is still idle and
still has nothing watching; it says the conversation "is still idle" and "you were told 1 hour ago", "you were told 2
hours ago" or "you were told 4 hours ago".

Respond to each later notice the same way and ask again if the row calls for a message. The notices wake you, so do not
set your own alarm or check on a schedule. You receive no more notices about the row after the 4-hour notice, which ends
with "This is the last notice about this row."

### A long turn with no change to the plan

In "Conversations you manage changed:", a line can say that a conversation "has been working for <N> minutes in one
turn, since <HH:MM> UTC, and its plan has not changed since <HH:MM> UTC". Agent Tower sends it only to you as the
conversation's lead, once the turn has worked 30 minutes with the plan's rows, their states and its status as they were.
It comes again 1, 2 and 4 hours after the first one while the same turn is still working and the plan still has not
changed. Such a line says the conversation "is still working in the same turn" and "you were told 1 hour ago"; the
fourth ends with "This is the last notice about this turn." A change of the plan starts the count again, and the notices
stop when the turn ends or the conversation waits for the user.

Read the conversation's latest reply (see "Reading a conversation"). A long build or test run often keeps a turn going;
then nothing needs doing. If it is stuck, send it one message, and mark it as your own reminder as step 3 under "Each
message from the user" directs. The notices wake you, so do not set your own alarm to watch a long turn.

### Questions the user has already answered

At the start of every turn, check the list to see how many questions each conversation you lead has waiting for the
user. Do this even when an alarm or a notice wakes you.

If the user has already answered a question in your own conversation, pass their answer on at once. Leave unanswered
questions for your next report to the user. If the conversation's permission check blocks the action the user requested,
follow "Suggesting an answer".

### A conversation closes plan rows

In "Conversations you manage changed:", the line `closed a top-level row of its plan: <num> "<title>" (<done or
dropped>).`, or for more than one row `closed <N> top-level rows of its plan: <num> "<title>" (<done or dropped>); ...`,
refers to a conversation you lead. Its top-level rows are those numbered like `3`, not `2.1`; a row closed inside
another row is not reported.

You get the notice after the turn ends, when the conversation is idle, has stopped with a reply the user has not read,
or has only background work left running, whoever started that turn. It comes on the schedule above, with the other
changes gathered since the last notice. Agent Tower reports each closed row once, retrying
a little later if the notice does not reach you. A row closed in a turn you started comes with that turn's "finished its
turn." line. `steward-peek.js` with the conversation's session id or key shows its latest reply.

