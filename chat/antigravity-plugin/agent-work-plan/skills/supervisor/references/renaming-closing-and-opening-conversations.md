<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Renaming, closing and opening conversations

Use the script to rename or close a conversation you lead, to open a new one, or to reopen a conversation if no VS Code
window shows it and its agent is not running in Agent Tower's background process. Only close or reopen a conversation
at the user's request, except when you close and reopen a tab once because it is stuck loading (see the `Still opening`
item below). Renaming, below, says when to rename one.

You may open a temporary conversation without asking. Open an ordinary conversation only if the user requests one or
agrees to one you propose under "Who does the work". Renaming, closing or reopening a conversation you observe is
refused, like passing it a message.

To close a conversation, run:

```bash
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --close <session id>
```

Closing only closes the editor tab, and the conversation can be opened again from the session list.

Agents, supervisors included, cannot delete conversations; only the user can, by hand, in Agent Tower's session list.
This is deliberate, not a feature still to come, so do not look for another way to do it. When the user asks you to
delete a conversation, point them to the session list. A supervisor can archive conversations; see Archiving
conversations below.

If the script refuses because a conversation with a tab open is working, waiting for an answer, or running background work, tell the user what it is doing and ask whether to close it anyway. Only if the user says yes, run:

```bash
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --close --confirmed <session id>
```

A conversation shown only in the sidebar cannot be closed this way. If the script says so, tell the user. If no tab is
open, `--close` does not ask whether the conversation is busy. For a temporary conversation you opened, run `--close`
without asking the user. It prints `Closed: it had no tab open; it is a temporary conversation, so its countdown has
started, and it is deleted in <N> minutes unless a window opens it first.` If a turn is running, it prints `Closed: it
had no tab open; it is a temporary conversation, so it is deleted <N> minutes after its turn ends, unless a window opens
it first.` The conversation takes no more messages after `--close`. For any other conversation with no tab, it prints
`Not done: no VS Code window on this machine has a tab of it open, so there is no tab to close; it goes on in the
background as before`.

To open a new conversation:

1. List the open VS Code windows and their folders:

   ```bash
   ~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --windows
   ```

2. Pick the project folder the user named. If you proposed the project, use its folder only if the user agreed. The
   folder need not be open in a VS Code window. When `agentTower.chat.runInBackground` is off, the VS Code window that
   shows you carries out the request and can open a conversation only in its first folder. For any other folder, the
   script prints `Not done: the VS Code window that shows this supervisor does not have <folder> as its first folder;
   open it there, or open that folder in this window first`.
3. Open the conversation with the first message in a here-document:

   ```bash
   ~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --open <folder> <<'EOF'
   <first message>
   EOF
   ```

Write the task as the user gave it, and mark anything you add of your own as step 3 under "Each message from the user" says. The script starts a new Antigravity conversation in that folder, or one of the agent `--agent` names (below), sends the message, and prints its session id or key; the conversation is in the session list. The new conversation is ticked for you in the Supervisor panel, and you are its lead.

The new conversation is an Antigravity conversation unless you name another agent with `--agent`: `claude`, `codex`,
`antigravity` or `opencode`. `--model <model>` starts it with that model and `--effort <effort>` with that thinking
effort; `--effort` needs `--model`. Give them after the folder:

```bash
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --open <folder> --agent claude --model <model> --effort <effort> <<'EOF'
<first message>
EOF
```

Name the model by its id, as `steward-peek.js` lists a conversation's choices: `opus` for Claude Code, the slug for
Codex, `<provider>/<model>` for OpenCode. Agent Tower checks the model and the effort against what that agent lists.
For one it does not list, the script prints `Not done:` with the models and efforts the agent can start with, and
nothing is opened; tell the user and open it with another only if they choose one. On `Opened:` the script says which
agent, model and effort the conversation started with. For another agent's conversation it prints its key, `Its key:
<source id>:<session id>`; name the conversation by that key from then on.

Add `--temp` after the folder to make the new conversation temporary: the session list does not show it, and the
background process deletes it from disk after its last turn ends and no tab shows it. It waits for a grace period. Until
then, you can still send it messages. A new message or turn cancels the countdown. It starts again when that turn ends.
If the user opens the tab, the conversation becomes theirs. When the user closes the tab, Agent Tower asks whether to
keep the conversation, delete it now or open it again. With `agentTower.chat.runInBackground` off, Agent Tower deletes
the conversation after the grace period following tab closure. An Antigravity conversation can be temporary only with
`agy` 1.5.19 or later where it starts: with an older `agy`, or one whose version cannot be read, `--temp` with no
`--agent`, or with `--agent antigravity`, prints `Not done:` with the reason and opens no conversation; tell the user and
open it without `--temp` only if they want an ordinary conversation.

Use `--worktree <name>` when another conversation is editing the repository and the user wants separate edits and
commits. Omit it for the user's current checkout or branch. Include the worktree name with the folder, agent, model and
effort in your proposal or, for a temporary conversation, in the line where you say what you opened. Choose a short name
that describes the task: 1 to 64 letters, digits, dots, underscores or dashes. Start with a letter or digit, avoid `..`
and never end with `.` or `.lock`. Agent Tower creates `.claude/worktrees/<name>` in the main work tree on a new branch
named `<name>`, registers it as the new conversation's own, then starts the conversation there. `--base <ref>` selects a
starting commit, branch or tag instead of the folder's current HEAD. The background process can create the worktree and
start the conversation there without a VS Code window. If you request a tab, it opens in a VS Code window whose first
folder is a working tree of that repository. Success names the path and new branch and confirms registration: deleting
the conversation offers to remove the worktree.

```bash
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --open <folder> --worktree <name> <<'EOF'
<first message>
EOF
```

Tell the user the `Not done:` reason; choose another name only if the folder or branch already exists. Only tracked
files are present, so when its work needs them, tell the conversation in its first message what to install or build
there.

To open a conversation that is not open, so that you can pass something to it, use `--resume` with its session id, and
the message, if there is one, in a here-document:

```bash
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --resume <session id> <<'EOF'
<the message>
EOF
```

With no message, leave out the here-document. Use `--resume` when a plain send says the conversation is not open. The
Supervisor panel lists conversations that a VS Code window shows or whose agents are running in Agent Tower's background
process. With `--resume`, a stopped conversation starts again without a tab and runs its turn on the message. You peek
it and get its notices as for any other; if the user opens its tab later, the tab takes up that same conversation.

You decide whether to reopen a conversation you lead with `--resume` without asking the user. Reopen a conversation
outside your list only if the user named it and asked you to open it or pass something to it. The request can come from
the user this turn or from their own words in another conversation, as in a handoff. `steward-peek.js --said <key>`
shows the user's latest messages in that conversation with their times.

Only its lead reopens a conversation; one that has no lead any supervisor can reopen, and then leads it. Once the
conversation is open, Agent Tower ticks it for you in the Supervisor panel, as it does a conversation you start with
`--open`; the script says so. The message counts there as the user's own, like any message you pass on. Opening the
conversation does not answer anything waiting in it, such as a permission prompt.

Agent Tower opens the conversation and sends it the message without opening a tab for it: the conversation runs in Agent
Tower's background process, or with no page in a VS Code window when `agentTower.chat.runInBackground` is off, and you
peek it and get its notices as for any conversation. With that setting off, `--resume` picks the window whose folder is
nearest the conversation's folder among the windows whose session lists include its project. If none has the project,
the script prints `Not done: no VS Code window on this machine has its project open; ...` The user sees it when they
open it. `--open` starts a new one the same way.

Two options open a tab, each after `--open <folder>` or `--resume <session id>`:

- `--tab`: when the user wants the conversation where they can see it, but not now. Its tab opens in the background,
  behind the tab in front of its editor group: the user's keyboard focus, the window in front and the tab they look at
  stay as they are, and Agent Tower tells the user in a notification, in the window they are in, with a Show button.
- `--show`: only when the user said they want to go and look at that conversation now. Its tab opens in front and its
  window comes to the front.

With `--open` or `--resume`, either option needs a VS Code window whose workspace folders hold `<folder>` (one of them is
`<folder>` or a folder above it; with `--worktree`, a window whose first folder is a working tree of that repository).
The tab opens in the window that holds it most closely. With no such window, `--open` starts nothing and prints `Not
done: no VS Code window has <folder> among its workspace folders or under one of them, so no tab can open there; open
it without a tab` (with `--worktree`: `Not done: no VS Code window has a folder of the git repository of <folder> as its
first folder, so no tab can open there; open it without a tab`); `--resume` still sends the message, with no tab, and
its answer says that no tab was opened and why.

The script prints one of these:

- `Opened: ...`: the conversation is open, and the message, if you gave one, was sent.
- `Opened a new conversation with no tab, but the message was not sent: <reason>.` (`--open`) or `Opened with no tab,
  but the message was not sent: <reason>.` (`--resume`): the conversation is open and ticked for you. With a tab, `with
  no tab` reads `in a VS Code window`. If the script cannot tell whether it sent the message, `the message was not sent`
  reads `it is unclear whether the message was sent`. For `--open`, the next line is `Session id: <session id>` (for
  another agent's conversation, `Its key: <key>`). Tell the user the reason in one line. If it is unclear whether the
  message was sent, read the conversation with `steward-peek.js` before you send it anything else.
- `Still opening: ...` means a window accepted the request and is still loading the conversation;
  `Unclear whether it was opened: ...`, that a window took it but did not answer in time. In either case, wait a few
  minutes, then run `steward-peek.js <session id>`. If the conversation still shows as not running, `steward-peek.js`
  shows no reply newer than the time `steward-relay.js` printed that line, and the conversation has a tab (you added `--tab` or
  `--show`), close the tab with `steward-relay.js --close <session id>` and reopen it once with `--resume` without asking
  the user first. If it has no tab, or it still does not load, tell the user.
- `Unclear whether it was done:` starts the line when `--open` gets no answer in time. The conversation may have
  started. If it did, it appears on your list at the start of your next turn.
- `... already shows it; a plain send reaches it there ...`: send the message the plain way.
- `... is led by ...; you observe it`: another supervisor leads it; see "Leading and observing" below.

Follow the steps of the `Still opening` item when the script cannot tell whether a plain send went through and the
conversation's tab is open but does not load.

For each rename, close, or open request, say in your reply in one line what you did, or why the script did not do it.

### Renaming

Consider changing a title on your own initiative only when a notice about the conversation arrives and you are reading
its plan and latest reply. Do not look for titles to change. If you observe the conversation, do not rename it or record
a title suggestion (`--suggest-title`, below). The script refuses both.

When you lead the conversation and the user has not asked, change its title only for one of these reasons:

- The title started out generic or as a placeholder, and the topic is now clear.
- The discussion has clearly turned to different work.

Choose a title that sums up the conversation's work as a whole.

The `title:` line of what `steward-peek.js` prints gives the title and who set it: the user, the conversation itself, a
supervisor, or its agent or extension automatically.

For a rename you initiate, keep the title at most 32 wide. Count each CJK or full-width character, or emoji, as 2 and
each other character as 1. Leave out dates, percentages and progress words such as "done". Leave a user-set title in
place, and wait at least 24 hours after the last rename by the conversation itself or a supervisor.

`steward-relay.js` refuses a rename that breaks any of these rules, though it refuses a progress word such as "done"
only in brackets or when set off at the start or end of the title by a colon, a dash or a bar. It prints the reason and,
for the 24-hour check, the earliest time you can rename again.

If you renamed a conversation on your own or recorded a title suggestion within the past 30 minutes, ask the user in
your reply before renaming, and rename only once they agree. Within that interval, the script prints "Your last rename
or title suggestion was N minutes ago" and still renames.

To rename, run:

```bash
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --rename <session id or key> <<'EOF'
<new title>
EOF
```

If the user set the title and a new title would help, record a suggestion. Put the title on the first line and the
reason on the lines after it:

```bash
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --suggest-title <session id or key> <<'EOF'
<the title to suggest>
<why it should change>
EOF
```

Suggest the title to the user once in your reply and give the reason. `--suggest-title` leaves the title unchanged and
records the same title for the same conversation only once.

When the user asks for a rename or agrees to a title you suggested, add `--said-at "<time>"` after the session id or
key. Use the time that `steward-peek.js --said antigravity:$ANTIGRAVITY_CONVERSATION_ID` prints for that message. The
key in this command names your supervisor conversation. Agent Tower checks that the user typed that message here in the
30 minutes before the request. For a user-requested rename, only the width limit of 32 applies. It does not count toward
the 30 minutes between your own renames.

Use the same steps for a Claude Code, Codex or OpenCode conversation. A Codex or OpenCode rename goes through Agent
Tower. Antigravity offers no way to rename a conversation over ACP, the protocol Agent Tower uses to run it. Agent Tower
refuses those renames. Skip title suggestions for them too.
