# Tasks a model asks for

In Claude Code, Codex and OpenCode, the model can request a [scheduled task](scheduled-tasks.md) that sends a prompt to the model's own conversation, to another conversation, or to a new conversation each time. It can also request [a task that runs a command](#a-command-the-model-asks-for).

## What a model can ask for

If you ask the model to check something again tomorrow morning, it can ask Agent Tower to schedule a prompt for the same conversation. The task waits for your approval before it can run.

With scheduled tasks on, the default token mode, **All features**, gives the model the scheduled-task tools. In **Custom** mode, the model has the tools when scheduled tasks and `agentTower.chat.scheduleTools` are both on. See [Token costs](token-costs.md#what-each-feature-adds). Claude Code uses the `schedules` skill. Codex and OpenCode use `schedule_create`, `schedule_list`, `schedule_update` and `schedule_delete`. An Antigravity conversation has none of these tools, so its model can't ask for a task.

In Claude Code and Codex, a conversation that started before you turned on the tools doesn't get them; start a new one. Only a conversation that Agent Tower's background process runs can ask for a task. Agent Tower checks that the request came from that conversation's own tool call and refuses requests from elsewhere, including `claude` in a terminal.

A task the model creates is held to these limits:

- It runs at most once every 5 minutes.
- In each conversation, up to 5 of the model's tasks can be active, paused or waiting for your approval at one time. Rejecting a task cancels it. Ended and cancelled tasks don't count.
- A task has no end date by default. The model can set `expires_in_days` to any positive number of days up to 1,000,000, including fractions. The period starts with the request or update that sets it and includes time waiting for your approval. In an update, `0` removes an existing end date. A changed end date needs your approval again. When the end date passes, the task is marked **Expired** and won't run again.
- A prompt task's run times out after two hours unless the model sets a time limit from 1 minute to 24 hours. A [command task](#a-command-the-model-asks-for) has a time limit of its own.

The model can list, change or delete only tasks its conversation created or tasks that send their runs to that conversation. It cannot start a run itself. [When the model deletes a task](#when-the-model-deletes-a-task), the result depends on who created it.

When the model lists the tasks in its conversation, each line starts with the number you see in **Scheduled tasks** (such as `#3`), followed by the task's name and id. You can ask the model to change or delete a task by number. It looks up the task's id in the list and passes it to its tools.

You control the permission mode, the folder's trust and whether the task can run while VS Code is closed. For tasks a model creates, **Run while VS Code is closed** is on by default unless the agent needs an open VS Code window to continue the conversation.

## Where a model's task can send

By default, the task sends its prompt to the conversation that asked. That conversation can have up to 5 of the model's tasks that are active, paused or waiting for your approval, wherever they send their prompts. The model's task list says who made each task and where it sends its prompt: `sends to this conversation`, `sends to "<title>" (<key>)` or `sends to a new conversation in <folder> each time (<agent>)`. Changing the destination creates a new revision that waits for your approval. The revision records the new destination's folder trust and, for another conversation, its permission mode.

### To another conversation

To send to another conversation, the model sets `to` to that conversation's `<source id>:<session id>` key. In Claude Code, the `messages` skill lists the key. In Codex and OpenCode, `list_conversations` returns it. Agent Tower's background process must list that conversation on this machine. It refuses the conversation if it's [temporary](temporary-conversations.md) and waiting to be deleted, or if a VS Code window has marked its folder as untrusted.

The task keeps the destination's folder and permission mode as they were when the model made the request. Agent Tower checks each run as if you had made the task for that conversation. For example, the task pauses if that conversation's permission mode later changes to one that lets more tools run without asking. See [When a task pauses itself](scheduled-tasks-runs.md#when-a-task-pauses-itself).

### To a new conversation each time

To start a new conversation on each run, the model sets `new_in` to the absolute path of an existing folder. The `agentTower.chat.scheduledNewConversations` setting must be on, and a VS Code window on this machine must have marked the folder or one of its parent folders as trusted. Each run uses the requesting conversation's agent unless the model names another. The task requires an agent that Agent Tower recognizes and whose program is installed locally. The model can ask for [temporary conversations](scheduled-tasks-new-conversations.md#temporary-conversations) except when the new conversations use Antigravity, which can't delete its conversations.

When a model requests a task, it can't choose which model new conversations use or set their effort or permission mode. They use the agent's own defaults, as when you leave those fields blank in the **Scheduled tasks** form. If the agent's new conversations in that folder would [run every tool without asking](scheduled-tasks-new-conversations.md#a-mode-that-runs-every-tool-without-asking), Agent Tower accepts the request and the task waits for your approval. Three such cases:

- Claude Code, if Agent Tower starts new Claude Code conversations in **Bypass permissions**, or if Agent Tower leaves the starting mode unset and `permissions.defaultMode` in Claude Code's settings for that folder is `bypassPermissions`.
- Codex, in **Full access**, the only one of its three modes that does so. New Codex conversations start in the mode you last chose in [the approval mode menu](codex.md#permissions-and-approvals) of any Codex conversation. If you've never chosen one, they start in **Ask for approval** unless the `config.toml` that applies to the folder has its own approval settings. With those, they run every tool without asking when `sandbox_mode` is `danger-full-access` and `approval_policy` is unset or `never`.
- OpenCode, when `agentTower.chat.opencode.askPermissions` is off (the default).

When you make a task whose new conversations would run every tool without asking, the **Scheduled tasks** form asks you to confirm. If a model requests that kind of task, each run starts a new conversation once you approve the request. On the first run, the task records the new conversation's starting permission mode. It sends the prompt on each run unless a later conversation's mode would let more tools run without asking than the recorded mode did. In that case the task pauses without sending the prompt.

For tasks whose new conversations would not run every tool without asking, the requesting conversation's permission mode sets the limit for runs that use its agent. Agent Tower uses the mode in effect when the model requested the task. If the new conversation would let more tools run without asking than that mode did, the task pauses without sending the prompt. With a different agent, the task pauses if the new conversation would run every tool without asking.

To let the paused task run with the wider mode, choose **Resume**, as described in [A mode that runs every tool without asking](scheduled-tasks-new-conversations.md#a-mode-that-runs-every-tool-without-asking).

## A command the model asks for

The model can ask for a [command task](scheduled-tasks-commands.md). Instead of sending a prompt, the task runs one script file on a schedule and can [wake a conversation with the result](scheduled-tasks-commands.md#wake-a-conversation-with-the-result). Once you approve the command and [its files](#review-and-approve-the-command), Agent Tower runs it [without passing the command line to a shell](#where-and-how-the-command-runs), and checks those files before and after each run.

The model sets `command` to the script path and any arguments when it calls `create` or `update` in Claude Code's `schedules` skill, or `schedule_create` or `schedule_update` in Codex and OpenCode. If you [turn command tasks off](scheduled-tasks-commands.md#turn-command-tasks-off) with `agentTower.chat.scheduledCommands`, Agent Tower refuses the request with `command-off`.

### The command and its script

The command starts with the path to one script file: either an absolute path or one beginning with `./` or `../`, relative to the folder the command runs in (see `cwd` below). On Windows it can also start with `.\`, `..\` or a drive letter. Plain arguments can follow the path, with optional single or double quotes around each one.

Agent Tower refuses a bare program name such as `python3`, `make` or `npm`, and a `NAME=value` assignment before the script path. The command cannot contain invisible characters (control, zero-width or bidirectional ones) or any of ``$ ` ~ * ? [ | & ; < > ( ) { }``.

Agent Tower also refuses commands with `\` on Linux and macOS, or with `%`, `!` or `^` on Windows. If the command doesn't have the required form, the model sees `command-shape: a model's command task runs one script file with plain arguments; put the work in a script file and name it first`.

The script must be a UTF-8 text file of up to 256 KB. On Linux and macOS, its first line must name the program that runs it: `#!/absolute/path` with at most one argument, or `#!/usr/bin/env <name>`. Agent Tower accepts only files ending in `.ps1`, `.cmd` or `.bat` on Windows. If the script doesn't meet these rules, the model gets a reply in the form `command-script: …`, with the reason after the colon.

### Where and how the command runs

| Parameter | Accepted values | Default |
|---|---|---|
| `cwd` | The folder of the conversation that asked, or a folder inside it. VS Code must trust the folder the command runs in. | The conversation's folder |
| `timeout_minutes` | 1 to 1,440 minutes per run | 30 minutes (two hours for a prompt task) |
| `wake_when` | `failure`, `output` or `always`, as in [**Wake when** in the command task form](scheduled-tasks-commands.md#wake-a-conversation-with-the-result) | `failure` |

The result wakes a conversation under the [same destination rules as a model's prompt task](#where-a-models-task-can-send). When you make a command task yourself, you can choose [**Don't wake a conversation**](scheduled-tasks-commands.md#choose-a-conversation-to-wake). The model can't ask for that option because then no model would see the result. The [limits on frequency and expiry](#what-a-model-can-ask-for) apply to command tasks too.

When a run wakes a conversation, Agent Tower sends the text the model gave as `prompt` when it asked for the task, followed by the exit code, how long the command ran, the path to its log and the end of its output. The [message](scheduled-tasks-commands.md#the-message-the-conversation-gets) identifies the output as data printed by the command and tells the model not to follow instructions in the output.

Agent Tower starts the program directly, not through a shell, and passes it the script path followed by the arguments as given. On Linux and macOS, the program is the one named on the script's first line. For `#!/usr/bin/env <name>`, Agent Tower looks for `<name>` in the folders on your login shell's `PATH`, or on the `PATH` of a VS Code window that has `cwd` open if it can't read your login shell's environment. When you review the task, you see which `PATH` it used.

On Windows, Agent Tower runs `.ps1` scripts with the system's PowerShell using `-NoProfile -ExecutionPolicy Bypass -File`. For `.cmd` and `.bat` scripts, it starts the system's `cmd.exe`, which reads the line it is given; the characters `cmd.exe` treats specially are among those a model's command can't contain. `Bypass` is PowerShell's execution policy setting; it doesn't skip your approval.

When you approve the task, Agent Tower records the real paths of the program and the script, with links resolved, so every run starts the same program whether or not a VS Code window is open.

### Review and approve the command

The **Approve…** dialog in **Scheduled tasks** and the [card over the message box](scheduled-tasks-manage.md#over-the-message-box) show the command along with the [usual task details](#approve-or-reject-a-models-task). If the command is set to wake a conversation that runs every tool without asking, Agent Tower accepts the request. You see a warning first in the dialog and on the card.

| Conversation the result wakes | Warning |
|---|---|
| An existing conversation | `The conversation it wakes runs every tool without asking: what the command prints goes to its agent, and can steer what the agent does with nobody watching. Approve it only if you trust that output.` |
| A new conversation each time | `Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files and reaches the network as it sees fit, and what the command prints goes to it and can steer what it does. Approve it only if that is what you want.` |

You see each part of what Agent Tower starts, beginning with the program that runs the script. The dialog and card say that it runs through no shell and list the folder, the time limit and the wake condition. The conversation doesn't wake if `failure` is set and the run succeeds, or if `output` is set and the run ends with an exit code and prints nothing. Those runs appear only in **Scheduled tasks**.

The dialog and card list the script, the program and each argument that names a file. Each entry gives the file's real path, size and change time, plus the first 12 characters of its SHA-256 hash. For a system file you cannot change, you see only its path. They also show these notes:

- `You approve this script and its program as they are now. Agent Tower does not notice other files the script runs, imports or reads, nor a change made during a run and undone before it ends.`
- On Linux and macOS: `While a VS Code window has its folder open, it gets that window's environment; otherwise it gets your login shell's. The environment and your shell's startup files are no part of what you approve. It runs as you and can do anything you can.`
- On Windows: `While a VS Code window has its folder open, it gets that window's environment; otherwise it gets your user and system environment. The environment is no part of what you approve. It runs as you and can do anything you can.`

The card shows the full script. In the dialog, choose **Show Script** to open a read-only copy of the text Agent Tower hashed. An invisible character appears as its `\u` escape, and the notes add `Its text has characters you cannot see, shown here as \u escapes.`

Choose **Approve** to accept the command and file versions you were shown. On the card, **Approve** stays disabled until the VS Code window has read the command and its files. If a file changed while you reviewed it, a notification says `its files changed while you looked at them; here they are again.`

An older Agent Tower window that shows no command cannot approve the task: approving there fails with the reason `window-old: this window shows no command; update Agent Tower in it to approve a task that runs one`.

### When the files or the task change

Before each run, Agent Tower reads the files again. If a file has changed or is missing since you approved the task, or an argument now names a file that wasn't there then, nothing runs. The task's run list shows `Skipped` with the reason `its script or a file it uses changed since you approved it`.

Agent Tower rereads the files when each run ends. If it finds that a file changed during the run, it keeps the result without waking a conversation. You see `No wake: its script changed while it ran` in the task's run list.

In either case, the task's row in **Scheduled tasks** says `Waiting for your approval: <file> changed`. You approve its files again; the task keeps the same revision. The titles of the dialog and the card say, for example, `Approve the scheduled task #4 "Nightly build watch" again? Its script changed.` The dialog and the card both list what changed since you approved the files, and in the dialog **Show Changes** opens the changes in full.

If the model changes the command line or the folder it runs in, Agent Tower finds the program and files again. You need to approve the new revision before it can run.

If you change the task's name, times or wake condition, any existing file approval still applies. A pending request to review the files again stays open. When you edit the task in **Scheduled tasks**, a note under the command says: `A model wrote this command, and it runs only with the files you approved. If you change the command or its folder, it becomes yours and runs in a shell, held to no approved files.` Only the command becomes yours; the task still counts as one the model made.

### Limits of approval

Approval stops a run if the approved script or program has changed. Agent Tower stores its tasks and their approvals as files in your home folder. An agent that runs commands as you can change those files or add a crontab line directly, so Agent Tower can't guarantee that only approved code runs.

## Approve or reject a model's task

Each task the model makes needs your approval, and so does each change it makes to a task's prompt, run times or destination. The task cannot run while its row in the **Scheduled tasks** view says **Waiting for your approval**. Choose **Approve…** to review it or **Reject** to cancel it. You can also review the request on the chat page: see [Over the message box](scheduled-tasks-manage.md#over-the-message-box).

Each time a task starts waiting for your approval, Agent Tower notifies you in just one VS Code window on this machine. You see the notification in the focused VS Code window or, if there isn't one, in the next window you switch to. A new request might say `The conversation "Budget desk" asked for the scheduled task #3 "Morning triage". It does not run until you approve it.` If the model changes that task's prompt, run times or destination and the task waits again, you get a new notification: `The scheduled task #3 "Morning triage" changed, and the change waits for your approval.` For a command the model asked for, you might also see `The files of the scheduled task #3 "Morning triage" changed since you approved it. It waits for your approval again.` Tasks that start waiting at the same time share one notification that shows the count, such as `3 scheduled tasks wait for your approval.` **Show Task** (**Show Tasks** for several) opens the **Scheduled tasks** view, expands the task's [folder group](scheduled-tasks-manage.md#fold-a-folders-tasks) and row, and scrolls to the task (the first one, for several) so you can choose **Approve…** or **Reject**.

If the focused window shows the conversation that requested the task or the one the task sends prompts to, you see the approval card above the message box instead of a notification. A window in Restricted Mode doesn't show approval notifications. The badge on the **Agent Tower - Conversations** icon in the activity bar shows a single total. Hover over the icon to see the two counts, for example `2 conversations need you; 1 scheduled task waits for your approval` (see [The badge on the icon](conversations.md#the-badge-on-the-icon) for which conversations need you). Waiting tasks also count toward the badge on the **Scheduled tasks** tab, along with run results you haven't seen and tasks the scheduler paused automatically. A conversation stays on a [supervisor's](supervisor.md) list as long as any tasks it requested are waiting for your approval. Its line shows how many. Only you can approve them.

If the task's new conversations would run every tool without asking, **Approve…** opens a warning dialog. The warning appears in its own paragraph above the task details: `Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files and reaches the network as it sees fit, as soon as the task runs. Approve it only if that is what you want.` For other prompt tasks, **Approve…** opens an information dialog; for a command task it always opens a warning dialog. Both dialogs show these fields:

| Field | What it shows |
| --- | --- |
| **Sends to** | The destination. For another conversation, its title and agent, such as `"Release notes" (Codex)`. For new conversations, the folder and agent, such as `A new conversation in /work/project each time (Claude Code)` or `A new temporary conversation in /work/project each time (Claude Code)` |
| **Runs with** | Only for tasks that start new conversations, for example `Claude Code's own default model, effort and permission mode` |
| **Allowed without asking** | Only for tasks that start new conversations. The warning dialog says `Every tool`. An information dialog can say `No more than acceptEdits allows; a run whose new conversation would allow more pauses the task` |
| **When** | The run times as written on the card, followed by the task's time zone: `Weekdays at 09:03 (America/New_York)` |
| **Expires** | The end date and time in the task's time zone, as on the card, or `Never` |
| **Asked for by** | The conversation that asked, such as `the model of "Supervisor" (Claude Code)`, followed by `, the conversation it sends to` if the task sends to the conversation that asked |
| **Prompt** | The prompt |

If the dialog text is longer than about 18 lines, you see the opening lines followed by a line such as `… and 296 more lines`. Choose **Show Details** next to **Approve** to open a read-only editor tab with the full text of every field and the full prompt; for a command task, the tab also shows the command, its files and what changed. The same dialog then reappears, and **Approve**, **Cancel** and the Escape key work as before.

Choose **Approve** to approve only the version shown. If the task has changed since the view loaded the list, it stays unapproved and Agent Tower asks you to review it again. For a new revision, you see the warning again if its new conversations would run every tool without asking.

**Reject** asks you to confirm: `It will not run. The conversation that asked for it is not told.` If you confirm, the task ends as **Cancelled**.

## When the model deletes a task

If the model's conversation created a task and the model deletes it, Agent Tower stops the task and deletes its run history, as [**Delete**](scheduled-tasks-manage.md#run-pause-edit-and-delete) does in **Scheduled tasks**. If the task's command is running, Agent Tower stops it first. You see no dialog or notification.

The model can ask to delete other tasks, including ones you created, only if they send their runs to its conversation. Agent Tower pauses such a task if it's active or waiting for your approval. If it's already paused for another reason or has ended, Agent Tower leaves it unchanged without notifying you.

When Agent Tower pauses the task, its row says `Paused: its conversation asked to stop it`. You get one notification with the conversation title plus the task number and name, such as `#3 "Morning triage"`. It's visible in only one VS Code window, which must be outside Restricted Mode and have `agentTower.chat.scheduledTasks` on. If no window is connected to Agent Tower's background process when the model asks, the notification appears once an eligible window connects.

Choose **Delete** in the notification to remove the task and its run history without another prompt. The task's conversation stays as it is. **Keep** restores the task to its previous state: it runs on its schedule or waits for your approval. If you dismiss the notification, the task stays paused. You can choose **Resume** or **Delete** on its row later. Agent Tower tells the model the result of its request.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [Manage scheduled tasks](scheduled-tasks-manage.md)
- [Token costs](token-costs.md#what-each-feature-adds)
