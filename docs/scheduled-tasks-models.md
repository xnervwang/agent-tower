# Tasks a model asks for

In Claude Code, Codex and OpenCode, the model can ask for a [scheduled task](scheduled-tasks.md) that sends a prompt to its own conversation, another conversation or a new conversation each time, or for [a task that runs a command](#a-command-the-model-asks-for).

## What a model can ask for

If you ask the model to check something again tomorrow morning, it can ask Agent Tower to schedule a prompt for the same conversation. The task waits for your approval before it can run.

With scheduled tasks on, the default token mode, **All features**, gives the model the scheduled-task tools. In **Custom** mode, the model has the tools when scheduled tasks and `agentTower.chat.scheduleTools` are both on. See [Token costs](token-costs.md#what-each-feature-adds). Claude Code uses the `schedules` skill. Codex and OpenCode use `schedule_create`, `schedule_list`, `schedule_update` and `schedule_delete`. An Antigravity conversation has none of these tools, so its model can't ask for a task.

In Claude Code and Codex, a conversation that started before you turned on the tools doesn't get them; start a new one. Only a conversation that Agent Tower's background process runs can ask for a task. Agent Tower checks that the request came from that conversation's own tool call and refuses requests from elsewhere, including `claude` in a terminal.

A task the model creates is held to these limits:

- It runs at most once every 5 minutes.
- In each conversation, up to 5 of the model's tasks can be active, paused or waiting for your approval at one time. Rejecting a task cancels it. Ended and cancelled tasks don't count.
- By default, a task expires 7 days after the model requests it. Time spent waiting for your approval counts. The model can choose any number of days greater than 0 and up to 30. If it specifies a duration when it updates the task, that period starts at the time of the update.
- Each run times out after two hours unless the model sets a time limit from 1 minute to 24 hours.

The model can list, change or delete only tasks its conversation created or tasks that send their runs to that conversation. It cannot start a run itself. [When the model deletes a task](#when-the-model-deletes-a-task), the result depends on who created it.

When the model lists the tasks in its conversation, each line starts with the number you see in **Scheduled tasks** (such as `#3`), followed by the task's name and id. You can ask the model to change or delete a task by number. It looks up the task's id in the list and passes it to its tools.

You control the permission mode, the folder's trust and whether the task can run while VS Code is closed. For tasks a model creates, **Run while VS Code is closed** is on by default unless the agent needs an open VS Code window to continue the conversation.

## Where a model's task can send

By default, the task sends to the conversation that asked. The limit of 5 tasks active, paused or waiting for your approval applies to that conversation, wherever its tasks send. The model's task list says who made each task and where it sends: `sends to this conversation`, `sends to "<title>" (<key>)` or `sends to a new conversation in <folder> each time (<agent>)`. Changing the destination makes a new revision that waits for your approval and records the new destination's permission mode and folder trust.

To send to another conversation, the model sets `to` to its `<source id>:<session id>` key from the `messages` skill's list in Claude Code or from `list_conversations` in Codex and OpenCode. Agent Tower's background process must list that conversation on this machine. It refuses archived conversations, temporary conversations waiting to be deleted, and conversations whose folder a VS Code window has marked as untrusted. The task keeps the destination's folder, title and permission mode as they were when the model asked. Agent Tower checks each run as it would for a task you made for that conversation. For example, the task pauses if the permission mode later allows more without asking.

To start a new conversation on each run, the model sets `new_in` to the absolute path of an existing folder. `agentTower.chat.scheduledNewConversations` must be on, and a VS Code window on this machine must have trusted the folder or a folder above it. Each run uses the agent of the conversation that asked unless the model names another. Agent Tower must know the agent and its program must be installed on this machine. The model can ask for [temporary conversations](scheduled-tasks-new-conversations.md#temporary-conversations) except with Antigravity, which can't delete its conversations.

The model can't set the model, effort or permission mode for new conversations. They use the agent's own defaults, as when you leave those fields blank in the form. If the agent's new conversations in that folder would [run every tool without asking](scheduled-tasks-new-conversations.md#a-mode-that-runs-every-tool-without-asking), Agent Tower accepts the request and the task waits for your approval. OpenCode runs every tool without asking when `agentTower.chat.opencode.askPermissions` is off (the default). Claude Code does so if Agent Tower starts new Claude Code conversations in **Bypass permissions**, or if Agent Tower leaves the starting mode unset and `permissions.defaultMode` in Claude Code's settings for that folder is `bypassPermissions`. Of the three Codex modes, only **Full access** runs every tool without asking. New Codex conversations start in the mode you last chose in [the approval mode menu](codex.md#permissions-and-approvals) of any Codex conversation. If you've never chosen a mode there, they start in **Ask for approval** unless the `config.toml` that applies to the folder has its own approval settings. Those settings run every tool without asking when `sandbox_mode` is `danger-full-access` and `approval_policy` is unset or `never`. When you make a task yourself with such a mode, the **Scheduled tasks** form asks you to confirm. Once you approve a model's request for such a task, each run starts a new conversation. The first run records the new conversation's starting permission mode and sends the prompt. Later runs send the prompt unless the new conversation would allow more without asking than that first mode allowed. In that case the task pauses without sending the prompt.

For other tasks that start new conversations, the limit for a run with the same agent is what the requesting conversation's permission mode allowed without asking when the model asked. If the new conversation would allow more, the task pauses without sending the prompt. With a different agent, it pauses without sending the prompt if the new conversation would run every tool without asking.

## A command the model asks for

To ask for a [command task](scheduled-tasks-commands.md), the model gives `command` on `create` or `update` in Claude Code's `schedules` skill, or passes it to `schedule_create` or `schedule_update` in Codex and OpenCode. If you [turn command tasks off](scheduled-tasks-commands.md#turn-command-tasks-off) with `agentTower.chat.scheduledCommands`, Agent Tower refuses the request with `command-off`.

The command starts with the path to one script file. The path must be absolute or start with `./` or `../`, relative to the folder the command runs in. On Windows it can also start with `.\`, `..\` or a drive letter. Plain arguments can follow the path. Each argument can be in single or double quotes.

Agent Tower refuses a bare program name such as `python3`, `make` or `npm`, and a `NAME=value` assignment before the script path. The command cannot contain invisible characters or any of ``$ ` ~ * ? [ | & ; < > ( ) { }``. On Linux and macOS it also cannot contain `\`; on Windows it cannot contain `%`, `!` or `^`. If the command doesn't have the required form, the model sees `command-shape: a model's command task runs one script file with plain arguments; put the work in a script file and name it first`.

The script must be a UTF-8 text file of at most 256 KB. On Linux and macOS, its first line must be `#!/absolute/path` with at most one argument, or `#!/usr/bin/env <name>`. On Windows, the file must end in `.ps1`, `.cmd` or `.bat`. Agent Tower refuses other scripts with `command-script: …`.

### Where and how the command runs

| Parameter | Accepted values | Default |
|---|---|---|
| `cwd` | The folder of the conversation that asked, or a folder inside it. VS Code must trust the folder the command runs in. | The conversation's folder |
| `timeout_minutes` | 1 to 1,440 minutes per run | 30 minutes |
| `wake_when` | `failure`, `output` or `always`, as in [**Wake when** in the command task form](scheduled-tasks-commands.md#wake-a-conversation-with-the-result) | `failure` |

The result wakes a conversation under the [same destination rules as a model's prompt task](#where-a-models-task-can-send), including the rules for `to`, `new_in`, `agent` and `temporary`. You can make a command task that wakes nobody. The model can't ask for that option because it wouldn't learn the result. Command tasks follow the [same rules for frequency and expiry as prompt tasks](#what-a-model-can-ask-for) and count toward the same 5 tasks per conversation.

When a run wakes a conversation, Agent Tower sends `prompt` followed by the exit code, how long the command ran, the path to its log and the end of its output. The model should treat what the command prints as data.

Agent Tower starts the program directly with the script path followed by the arguments as given. It doesn't pass the command line to a shell. On Linux and macOS it starts the program named on the script's first line. For `#!/usr/bin/env <name>`, it looks for `<name>` on your login shell's `PATH`, or on the `PATH` of the VS Code window that has the folder open if it can't read your login shell's environment. The approval shows which `PATH` it used. On Windows, Agent Tower runs `.ps1` scripts with the system's PowerShell using `-NoProfile -ExecutionPolicy Bypass -File`. It runs `.cmd` and `.bat` scripts with the system's `cmd.exe`.

When you approve the task, Agent Tower records the real paths of the program and the script. Each run uses those paths, with or without a VS Code window open.

### Review and approve the command

The **Approve…** dialog in **Scheduled tasks** and the [card over the message box](scheduled-tasks-manage.md#over-the-message-box) show the command along with the [usual task details](#approve-or-reject-a-models-task). If the conversation the command wakes runs every tool without asking, Agent Tower accepts the request and shows a warning before the details.

| Conversation the result wakes | Warning |
|---|---|
| An existing conversation | `The conversation it wakes runs every tool without asking: what the command prints goes to its agent, and can steer what the agent does with nobody watching. Approve it only if you trust that output.` |
| A new conversation each time | `Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files and reaches the network as it sees fit, and what the command prints goes to it and can steer what it does. Approve it only if that is what you want.` |

You see each part of the command as given, with the program first, and that it runs without a shell. The dialog and card show the folder, the time limit and when the result wakes the conversation. With `failure`, a successful run wakes nobody. With `output`, a run that prints nothing wakes nobody. You see those runs only in **Scheduled tasks**.

For the script, the program and each argument that is a file, you see the real path, size, change time and first 12 characters of the file's SHA-256 hash. For a system file you cannot change, you see only its path. The dialog and card show these notes:

`You approve this script and its program as they are now. Agent Tower does not notice other files the script runs, imports or reads, nor a change made during a run and undone before it ends.`

`While a VS Code window has its folder open, it gets that window's environment; otherwise it gets your login shell's. The environment and your shell's startup files are no part of what you approve. It runs as you and can do anything you can.`

The card shows the full script. In the dialog, choose **Show Script** to open the script read-only, as Agent Tower read it to calculate the hashes. An invisible character appears as its `\u` escape, with a note.

Choose **Approve** to approve the command and its files as the window showed them, including the script's contents. On the card, **Approve** stays disabled until the window has read the command and its files. If a file changed while you reviewed it, the dialog shows the files again and says `its files changed while you looked at them; here they are again.`

An older Agent Tower window that shows no command cannot approve the task. Its notice says the task was not approved and gives the reason `window-old: this window shows no command; update Agent Tower in it to approve a task that runs one`.

### When the files or the task change

Before each run, Agent Tower reads the files again. If a file has changed, is missing or is new since you approved the task, nothing runs. The run says `Skipped` with the reason `its script or a file it uses changed since you approved it`. The task's row says `Waiting for your approval: <file> changed`. The same revision waits for you to approve its files again.

After each run, Agent Tower reads the files once more. If it finds that a file changed during the run, it keeps the result without waking a conversation. The run says `No wake: its script changed while it ran`, and the same revision waits for your approval again.

In either case, the dialog and card ask you to approve the task again. For example, both titles say `Approve the scheduled task #4 "Nightly build watch" again? Its script changed.` Both show what changed since you approved the files. In the dialog, choose **Show Changes** to see the changes.

If the model changes the command line or its folder, Agent Tower finds the program and files again. The new revision waits for your approval.

If you change the task's name, times or wake condition, approved files stay approved. If the files are waiting for your approval again, your edit doesn't approve them. The form says under the command: `A model wrote this command, and it runs only with the files you approved. If you change the command or its folder, it becomes yours and runs in a shell, held to no approved files.`

Approval keeps a command the model requests through its tools from running before you've seen it. It stops a run if the approved script or program has changed. Agent Tower's task files and their approvals are your own files in your home folder. An agent that runs commands as you can change those files or add a crontab line directly. Agent Tower can't guarantee that only approved code runs.

## Approve or reject a model's task

Each task the model makes needs your approval, and so does each change it makes to a task's prompt or run times. The task cannot run while its row in the **Scheduled tasks** view says **Waiting for your approval**. Choose **Approve…** to review it or **Reject** to cancel it. You can also review the request on the chat page: see [Over the message box](scheduled-tasks-manage.md#over-the-message-box).

If the task's new conversations would run every tool without asking, **Approve…** opens a warning dialog. The warning appears on its own before the task details: `Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files and reaches the network as it sees fit, as soon as the task runs. Approve it only if that is what you want.` For other tasks, **Approve…** opens an information dialog. Both dialogs show the destination under **Sends to**. For another conversation, you see the title and agent, such as `"Release notes" (Codex)`. For new conversations, you see the folder and agent, such as `A new conversation in /work/project each time (Claude Code)` or `A new temporary conversation in /work/project each time (Claude Code)`. Only tasks that start new conversations show **Runs with** (for example, `Claude Code's own default model, effort and permission mode`) and **Allowed without asking**. In the warning dialog, **Allowed without asking** says `Every tool`. In an information dialog it can say `No more than acceptEdits allows; a run whose new conversation would allow more pauses the task`. **Asked for by** names the conversation that asked, such as `the model of "Supervisor" (Claude Code)`, and adds `, the conversation it sends to` if the task sends there. **When** gives the run times and time zone, **Ends** the end date, **Revision** the version number and **Prompt** the full prompt. Choose **Approve** to approve only the version shown. If the task has changed since the view loaded the list, it stays unapproved and Agent Tower asks you to review it again. Each time the model changes the prompt, run times or destination, the new revision needs your approval. You see the warning again if its new conversations would run every tool without asking.

**Reject** asks you to confirm: `It will not run. The conversation that asked for it is not told.` If you confirm, the task ends as **Cancelled**.

## When the model deletes a task

If the model's conversation created a task and the model deletes it, Agent Tower stops the task and deletes its run history, as [**Delete**](scheduled-tasks-manage.md#run-pause-edit-and-delete) does in **Scheduled tasks**. If that task is running a command, Agent Tower stops the command before it deletes the task. You see no dialog or notification. The model can ask to delete other tasks, including ones you created, only if they send their runs to its conversation. Agent Tower pauses such a task if it's active or waiting for your approval. If it's already paused for another reason or has ended, Agent Tower leaves it unchanged without notifying you.

When Agent Tower pauses the task, its row says `Paused: its conversation asked to stop it`. You get one notification with the conversation title plus the task number and name, such as `#3 "Morning triage"`. It's visible in only one VS Code window, which must be outside Restricted Mode and have `agentTower.chat.scheduledTasks` on. If no window is connected to Agent Tower's background process when the model asks, the notification appears once an eligible window connects.

Choose **Delete** in the notification to remove the task and its run history without another prompt. The task's conversation stays as it is. **Keep** restores the task to its previous state: it runs on its schedule or waits for your approval. If you dismiss the notification, the task stays paused. You can choose **Resume** or **Delete** on its row later. Agent Tower tells the model the result of its request.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [Manage scheduled tasks](scheduled-tasks-manage.md)
- [Token costs](token-costs.md#what-each-feature-adds)
