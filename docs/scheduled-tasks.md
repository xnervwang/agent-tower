# Scheduled tasks

Use a scheduled task to send a prompt you write to one of your existing Claude Code, Codex, Antigravity or OpenCode conversations. You can send it once, every hour, every day, on weekdays, every week or at times you set with a cron line. The prompt arrives as a message, and the agent answers it. Your account has one task list for all your projects on the machine, and each task remembers its conversation and folder. A task can also start a new conversation each time it runs: see [Tasks that start a new conversation](#tasks-that-start-a-new-conversation).

Choose **New Task** in the **Scheduled tasks** tab of VS Code's bottom panel (see [Where scheduled tasks appear](#where-scheduled-tasks-appear)). Pick the conversation, write your prompt and set **When** and the time zone. Check the times under **Next runs**, then choose **Create**. For details, see [Make a task](#make-a-task).

Agent Tower's background host runs your tasks (see [Conversations in the background](background.md)). If you turn on **Run while VS Code is closed** for a task and give permission, the host can run it with no VS Code window open (see [Run tasks while VS Code is closed](#run-tasks-while-vs-code-is-closed)). An Antigravity conversation's tasks run only while VS Code is open. If the conversation is busy or cannot take the prompt, the run waits, is skipped or fails (see [When a task runs](#when-a-task-runs)). If the host is not running at the scheduled time, that time is missed and can be caught up later (see [Missed times](#missed-times)).

## Where scheduled tasks appear

Scheduled tasks are on by default. They have a tab of their own in VS Code's bottom panel, **Scheduled tasks**, named **定时任务** if your VS Code display language is Simplified Chinese. Its icon, a calendar, shows in place of the name when you set `workbench.panel.showLabels` to `false` or drag the tab to the activity bar. You can drag the view elsewhere, and VS Code keeps it where you put it. The Command Palette has three commands for scheduled tasks: **Agent Tower: New Scheduled Task**, **Agent Tower: Show Scheduled Tasks** and **Agent Tower: Pause All Scheduled Tasks**.

To turn scheduled tasks off, turn off the user setting `agentTower.chat.scheduledTasks` (default: `true`). This hides the tab and all three commands, and no task runs until you turn the setting on again.

Only Agent Tower's background host runs tasks, so `agentTower.chat.runInBackground` must also be on. It's on by default. If something prevents tasks from running or keeps you from changing them, check the message at the top of the **Scheduled tasks** view.

| What the top of the view says | What does not work | What to do |
| --- | --- | --- |
| `Scheduled tasks do not run.` Background running is off | No task runs | Choose **Open the Setting** and turn on `agentTower.chat.runInBackground` |
| The background conversations are stopped (**Stop Background Conversations**) | No task runs, and the list cannot be read | Open a conversation: the background host starts again |
| The background host is not running | No task runs, and the list cannot be read | Open a conversation, then choose **Try Again** |
| The background host runs an earlier build of Agent Tower, which has no scheduled tasks | No task runs | Choose **Restart Background Host** |
| This workspace is not trusted | The tasks are listed, but you cannot make, change or pause them from this window, and **Agent Tower: New Scheduled Task** and **Agent Tower: Pause All Scheduled Tasks** are not in the Command Palette | Trust the workspace |

## Make a task

Choose **New Task** at the top of the **Scheduled tasks** view, or run **Agent Tower: New Scheduled Task**. The form opens in an editor tab titled **New Scheduled Task**. You can also open the form from a chat page with that conversation already selected. See [On the chat page](#on-the-chat-page).

Enter a **Name** of up to 100 characters. The name is required and appears in the task list and in the first line of each scheduled message.

Under **Conversation**, choose where to send the prompt. The form starts with the conversation you have in front of you. It lists this machine's Claude Code, Codex, Antigravity and OpenCode conversations from the **Conversations** list and your other VS Code windows, grouped by folder. This window's folders come first and are marked "(this window)"; the list excludes archived and temporary conversations, subagents and background sessions. To have each run start a conversation of its own instead, choose **Start a new conversation** at the end of the list: see [Tasks that start a new conversation](#tasks-that-start-a-new-conversation).

Enter the **Prompt** to send on each run. This field is required and accepts up to 20,000 characters. Write the prompt so it makes sense on its own: say what to do, where to do it and what to report.

Choose a schedule under **When**. A new task starts with **Weekdays** at 09:00.

| **When** | What you set | The schedule it makes |
| --- | --- | --- |
| **Every hour** | The minute | `15 * * * *` for minute 15 |
| **Every day** | The time | `0 9 * * *` for 09:00 |
| **Weekdays** | The time, Monday to Friday | `0 9 * * 1-5` |
| **Every week** | The day and the time | `30 17 * * 5` for Friday at 17:30 |
| **Once** | The date and the time | One run, then the task is finished |
| **Custom (cron)** | A cron line | Any five-field line, such as `0 8,13 * * *` |
| **Every N minutes** | The number of minutes | Shown only when you edit a task that runs every so many minutes, as a model can ask for |

For **Custom (cron)**, enter five fields in order: minute, hour, day of the month, month and day of the week. You can use lists, ranges, steps and month and day names; both `0` and `7` mean Sunday. As in Vixie cron, if neither day field starts with `*`, the task runs on a day that matches either field. You can also enter `@hourly`, `@daily`, `@weekly`, `@monthly` or `@yearly` in place of the five fields.

Set **Time zone** to an IANA time zone name such as `America/Los_Angeles`. The form starts with your time zone if Agent Tower knows it, or `UTC` otherwise. The schedule follows the zone you choose regardless of the machine's time zone. If the clocks skip a scheduled time when they go forward, the task runs at the moment of the change; if the time occurs twice when they go back, it runs only the first time.

Check **Next runs** below the fields. It shows the next three run times in the task's time zone and updates whenever you change a field. If those times differ in your time zone, the form also shows them under **In your time zone**.

Both run options are on by default. You can change either one:

- **Catch up on a missed time**: see [Missed times](#missed-times).
- **Run while VS Code is closed**: see [Run tasks while VS Code is closed](#run-tasks-while-vs-code-is-closed). If the conversation's agent cannot continue a conversation while no VS Code window is open, this option is off and greyed out, and the form says `<agent> cannot continue a conversation while no VS Code window is open, so this task runs only while VS Code is open.`

Tasks you create have no end date, and each run can take up to two hours before it times out. You can't change either limit in the form.

Choose **Create**. If a field is missing or invalid, the form tells you what to fix, for example `Give the task a name.` or, for a one-time task, `That time has passed.` When the task is created, the tab closes and the task appears in the **Scheduled tasks** view.

## Tasks that start a new conversation

You can schedule a task to start a new conversation each time it runs. Each run sends your prompt to a new conversation in the folder you choose, with your choice of agent, model, effort and mode. Use this for work like a morning project check when you don't need the history from earlier runs. A model can only ask for a task that sends a prompt to its own conversation (see [Tasks a model asks for](#tasks-a-model-asks-for)).

Turn on the user setting `agentTower.chat.scheduledNewConversations` (default: `false`). It works only while `agentTower.chat.scheduledTasks` is also on. While `agentTower.chat.scheduledNewConversations` is off, these tasks stay in the **Scheduled tasks** view, marked `It starts a new conversation each time, which runs only while agentTower.chat.scheduledNewConversations is on`. They do not run, but you can still delete them.

### Make one

In the **New Scheduled Task** form, open the **Conversation** list. Choose **Start a new conversation** under **Each time** at the end of the list. The form replaces the conversation's fields with these fields for the new conversation:

- **Folder**: Choose the folder the new conversation will work in. This window's folders come first, marked `(this window)`, followed by folders VS Code trusts in other windows on this machine. Each window records whether its folders are trusted while scheduled tasks are on.
- **Agent**: Choose Claude Code, Codex, Antigravity or OpenCode.
- **Model**, **Effort** and **Mode**: Leave any of these boxes empty to use the agent's default for that field in a new conversation. Each empty box says `The agent's default`. For **Mode**, use the value shown in the box's suggestions, such as `acceptEdits` for Claude Code or `ask` for Codex; menu labels such as **Edit automatically** aren't valid values.

When you choose an agent, **Model** suggests that agent's models. If the background host has a conversation open with that agent, **Effort** and **Mode** suggest the values that conversation offers. You can type any value in these three boxes. If the new conversation doesn't offer the effort or mode you typed, the run fails with `the new conversation does not offer the effort or mode the task names`.

Set the name, prompt, **When**, time zone and two run options as described in [Make a task](#make-a-task). **Run while VS Code is closed** is on by default for Claude Code, Codex and OpenCode because the background host can start a conversation with any of them when no VS Code window is open. For Antigravity, the option is off and greyed out, and the form says `Antigravity cannot start a conversation while no VS Code window is open, so this task runs only while VS Code is open.`

You can save the task only if VS Code trusts the folder you chose. Otherwise, the form shows `Not saved: its folder is not trusted` followed by the folder.

### A mode that runs every tool without asking

In the **Mode** box, `(runs every tool without asking)` follows each suggestion that lets the agent run every tool without asking you first. These include Claude Code's **Bypass permissions** (`bypassPermissions`), Codex's **Full access** (`full-access`), any OpenCode mode while `agentTower.chat.opencode.askPermissions` is off, and any Antigravity mode while the first channel of `agentTower.chat.antigravity.channels` passes `--dangerously-skip-permissions` in its `args`.

If you choose **Create** or **Save** for a task whose new conversations would run this way, Agent Tower opens a dialog titled `"<name>" runs its conversations without asking`. It says: `Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files and reaches the network as it sees fit, as soon as the task runs. Make the task only if that is what you want.`

Choose **Create Anyway** to save the task. If you close the dialog, nothing is saved and the form says `Not saved: the new conversations would run every tool without asking, which you did not confirm.`

Before sending the prompt on each run, Agent Tower checks the mode the new conversation started in. If that mode runs every tool without asking and you didn't confirm this for the task, or if it allows more to run without asking than the mode Agent Tower found on earlier runs, Agent Tower withholds the prompt and pauses the task with `the conversation now runs with wider permissions than when the task was made` (see [When a task pauses itself](#when-a-task-pauses-itself)). This can happen if you leave **Mode** at the agent's default and that default changes.

Choosing **Resume** opens `Resume "<name>"?` with the same warning; choose **Resume** in the dialog to let the task run with those permissions from then on.

### What each run does

At each run, the background host starts a new conversation in the task's folder using the task's agent, model, effort and mode. It sends the task's prompt below the first line described in [The message the conversation gets](#the-message-the-conversation-gets). The turn this starts does not count as yours.

No tab opens for the new conversation. You can find it in the **Conversations** list in a window that has the task's folder open. When the turn ends, Agent Tower names the conversation after the task and the date of the run in the task's time zone, for example `Morning triage 2026-12-21`.

In the **Scheduled tasks** view, the task's row shows `New conversation in <folder> — <agent>` where other tasks show a conversation name. Expand the task's arrow and select **Open Conversation** under any run that started a conversation to open it in a tab.

Agent Tower skips a run if the conversation from the task's previous run is still in a turn, is waiting for you to approve or answer something, or has work running in the background. The result is **Skipped**: `the conversation its last run started was still running`.

If no VS Code window is open, the background host must have loaded the agents before the task can run. See [With no window open](#with-no-window-open).

### Kept and archived conversations

Agent Tower keeps the conversations started by the task's latest 20 runs. When a new run would bring the count above 20, Agent Tower archives the oldest conversation. You can still find it under **Archived** in the **Conversations** list, just as if you had chosen **Archive** on its row.

When you delete the task, the dialog says: `It stops running. The conversations it started are archived, each once it is no longer running; archived conversations can be found in the session list.` If you confirm, Agent Tower archives every conversation the task started. If a conversation is in a turn, waiting for you, or running work in the background, Agent Tower waits until it stops before archiving it.

Agent Tower archives a conversation through a VS Code window that has the conversation's folder open and shows it in the **Conversations** list. If you have no such window open, the conversation waits to be archived. Agent Tower tries again every minute.

## Use the Scheduled tasks view

Use **Agent Tower: Show Scheduled Tasks** to open the **Scheduled tasks** view. It lists tasks from every project on this machine, grouped by the folder of each task's conversation. This window's folders come first.

### What a row shows

Each row shows the task's name, the number of run results you have not seen and the conversation title. Click the title to open the conversation.

The next run time is in the task's time zone, for example `Mon, Dec 21, 09:03 PST`. Point at the time to see the full time zone name. The row shows the task's state or how its last run ended, with the reason and how long ago it ended. A task that has not run says **Not run yet**.

| A row says | It means |
| --- | --- |
| Nothing | The task is active and runs at its times |
| **Paused** | You paused it |
| **Paused:** and a reason, in red | The scheduler paused it: [When a task pauses itself](#when-a-task-pauses-itself) |
| **Paused: its conversation asked to stop it** | Its conversation's model deleted it: [Tasks a model asks for](#tasks-a-model-asks-for) |
| **Waiting for your approval** | A model made or changed it: [Tasks a model asks for](#tasks-a-model-asks-for) |
| **Ran once; finished** | A one-time task that has run |
| **Expired** | Its end date has passed |
| **Missed: too late to catch up** | A one-time task whose time was missed: [Missed times](#missed-times) |
| **Cancelled** | You rejected it |
| **Runs on** and a machine's name | It was made on another machine that shares your home folder |

Some rows are read-only. If a newer version of Agent Tower made the task, update Agent Tower to change it. If another machine that shares your home folder made the task, the row says `It runs on <machine>, which keeps its schedule`. The task runs only on that machine, and you cannot delete it from this one.

If the task sends to an agent this version of Agent Tower does not know, the row says `Its agent is not one this version of Agent Tower knows; update Agent Tower to run or change it`. The task does not run, and no other agent runs it instead.

### Run, pause, edit and delete

Point at a row or move focus to it to see **Run now**, **Pause** or **Resume**, **Edit** and **Delete**. If a button is greyed out, point at it to see why.

Choose **Run now** to send the prompt at once. You can use it for an active task or one you paused, unless a run of that task is already running or waiting. You cannot use it for a task waiting for your approval.

Choose **Pause** to stop a task until you choose **Resume**. To pause every active task, choose **Pause All** at the top of the view or use **Agent Tower: Pause All Scheduled Tasks**. Both pause the tasks without asking and tell you how many they paused.

Choose **Edit** to open the form with the task's current values, then choose **Save** when you finish. If the task changed elsewhere while the form was open, the form tells you that nothing was saved. Choose **Open It Again** to open the task with its latest values. What you typed is not kept.

Choose **Delete** to see the confirmation: `Delete the scheduled task "<name>"?` The dialog explains what happens if you confirm: `It stops running. Its conversation stays as it is.` For a task that starts a new conversation each time, the dialog says that the conversations it started are archived: see [Kept and archived conversations](#kept-and-archived-conversations).

### Read a task's runs

Choose the arrow at the left of a row to see the task's latest five runs. Opening the list marks those results as seen. Each entry shows when the run took place, its result and the reason. A **caught up** tag marks a run that caught up a missed time.

When a run has a reply, the entry shows its first paragraph, up to 300 characters. Agent Tower replaces anything that looks like a key, token or password with `[redacted]`.

**Running** is blue and **Done** is green. **Skipped** and **Not run** are yellow. **Failed**, **Timed out** and **Result unknown** are red.

The view's badge counts run results you have not seen. A bar in the theme's warning colour appears at the left of a row if the task has an unseen result that did not succeed or if the scheduler paused the task itself. Agent Tower keeps each task's latest 200 run records.

## When a task runs

Each task starts a few seconds after its scheduled time. The delay is fixed for each task and stays under 45 seconds. It varies between tasks so those set for the same minute don't all start at once.

Up to three runs can be under way across all tasks, with only one per conversation. Other runs wait in order of scheduled time, earliest first. If the background host was stopped at the scheduled time, see [Missed times](#missed-times). The following rules apply both to scheduled runs and to runs you start with **Run now**.

| At the run's time | What happens | The run's result |
| --- | --- | --- |
| No VS Code window is open, and the conversation's agent cannot continue a conversation without one | The prompt is not sent | **Skipped**: no VS Code window was open, and its agent cannot continue a conversation without one |
| The conversation is in the middle of a turn | The run waits for the turn to end, and 10 seconds more | Runs then |
| The conversation waits for you to approve a tool call or answer a question | The prompt is not sent | **Skipped**: the conversation was waiting for you to approve or answer something |
| Three runs are under way, or a run for the same conversation is | The run waits its turn, and is skipped after 30 minutes | **Skipped**: it waited over 30 minutes for its turn |
| The task's previous run is still waiting or running | This time is not run | **Skipped**: the conversation was busy |
| The task starts a new conversation each time, and the conversation its previous run started is still running | No conversation is started | **Skipped**: the conversation its last run started was still running |
| The task's new conversation does not offer the effort or mode the task names | The new conversation is left without a message | **Failed**: the new conversation does not offer the effort or mode the task names |
| Another program has the conversation open, such as `claude` in a terminal or the Claude Code extension's own panel | The prompt is not sent | **Skipped**: the conversation is open in another program |
| A VS Code window shows the Claude Code conversation, and Claude Code does not trust its folder yet ([Folder trust](claude.md#folder-trust)) | The prompt waits in the message box for you to send | **Failed**: the message waits in the conversation's message box in VS Code |
| The turn ends in an error | | **Failed**: the turn ended in an error |
| The run takes longer than two hours | Agent Tower stops waiting for it; the turn itself goes on | **Timed out** |
| The background host stops after it sent the prompt | The prompt is not sent again | **Result unknown**: look at the conversation to see what happened |

Skipped times are not run later.

## Missed times

A task misses its scheduled time if your machine is off or asleep, or if the background host is stopped. For details on when your system starts the host on its own, see [When each system runs tasks](#when-each-system-runs-tasks).

When the host runs again, it checks the latest missed time. If that time is more than 2 minutes late but no more than 7 days old, and **Catch up on a missed time** is on, the host runs the task once. The run is marked **caught up** and covers any earlier missed times. The task does not run separately for those times.

If the host cannot catch up a missed time, it records the time as **Not run**. A one-time task then ends as **Missed: too late to catch up**.

Turn off **Catch up on a missed time** if your prompt makes sense only at its scheduled time, such as a morning summary. Even with catch-up on, the host does not catch up times that pass while you have the task paused or while either `agentTower.chat.scheduledTasks` or `agentTower.chat.runInBackground` is off.

## When a task pauses itself

The scheduler pauses a task before sending its prompt if it detects one of the changes to the conversation or folder listed below. It also pauses a task after three failures of the same kind in a row. A run that ends **Done** resets the count.

The task shows `Paused:` with the reason in red. The notification you see when a window opens names the task (see [When a window opens again](#when-a-window-opens-again)). Check what the reason names, then choose **Resume**.

| The row says `Paused:` and | What to check | What **Resume** does |
| --- | --- | --- |
| `the conversation is gone` | Whether the conversation was archived or deleted, or is a temporary one counting down to its deletion | Runs the task again; it pauses again while the conversation is still gone |
| `its folder moved or changed` | Whether the folder is still at its path, and is the same folder, not a link to another | Records the folder as it is now |
| `its folder is not trusted` | Trust the folder in VS Code, in a window that opens it | Runs the task again once a window has recorded the folder as trusted |
| `the conversation now runs with wider permissions than when the task was made` | The conversation's permission mode, for example whether it was switched to bypass permissions | Takes the conversation's current mode as the task's mode from then on |
| `it failed three times in a row` and the kind of failure | The reasons of the latest runs, under the task's arrow | Runs the task again, counting failures from zero |

When you resume a one-time task, it gets its scheduled time back. If that time is still ahead, the task runs then. If the time has passed, the rules for [Missed times](#missed-times) apply. If the scheduler already sent the prompt, it marks the task as finished instead.

## The message the conversation gets

Your prompt starts on the second line of the message. The first line tells the agent where the message came from: `[Scheduled task "<name>": sent by its schedule, not by the user, and not an answer to anything waiting for one.]` Agent Tower removes quotes, brackets and line breaks from the task name and limits it to 80 characters.

On a Codex, Antigravity or OpenCode chat page, the message folds to one line showing **Scheduled task** and the first words of your prompt. If your VS Code display language is Chinese, the label is **定时任务**. Hover over the line to see `Sent by the scheduled task "<name>", not by you`, or click it to read the whole message. On a Claude Code chat page, the message stays in its box under the heading `Scheduled task "<name>"`.

The turn the message starts does not count as yours. When it ends, you hear no chime and get no notification for the reply (see [Which turns count as yours](notifications.md#which-turns-count-as-yours)). The **Conversations** list still uses the time you last wrote.

If one of your active tasks will wake the conversation, its lead supervisor does not get the notice that the conversation has been stopped for 20 minutes with plan rows in progress. See [When a conversation stops](supervisor.md#when-a-conversation-stops).

## Tasks a model asks for

### What a model can ask for

If you ask the model to check something again tomorrow morning, it can ask Agent Tower to schedule a prompt for the same conversation. The task waits for your approval before it can run.

The model has these tools by default. It has them while scheduled tasks are on and your token mode is **All features**, the default, or **Custom** with `agentTower.chat.scheduleTools` on. See [Token costs](token-costs.md#what-each-feature-adds). Claude Code uses the `schedules` skill. Codex and OpenCode use `schedule_create`, `schedule_list`, `schedule_update` and `schedule_delete`. An Antigravity conversation has none of these tools, so its model can't ask for a task.

In Claude Code and Codex, start a new conversation if you turned on the tools after your conversation started. Only a conversation that Agent Tower's background host runs can ask for a task. Agent Tower checks that the request came from that conversation's own tool call and refuses requests from elsewhere, including `claude` in a terminal.

A task the model creates sends only to its own conversation and can run at most once every 5 minutes. A conversation can have at most 5 tasks of its own that may still run. Each task must end: it expires after 7 days unless the model specifies another number of days, up to 30. The model can set a time limit of 1 minute to 24 hours for each run.

You control the permission mode, the folder's trust and whether the task can run while VS Code is closed. **Run while VS Code is closed** is on by default for tasks a model creates, unless the conversation's agent cannot continue a conversation while no VS Code window is open.

### Approve or reject a model's task

Each new task or change the model makes to a task's prompt or run times needs your approval. The task cannot run while its row says **Waiting for your approval**. Choose **Approve…** to review it or **Reject** to cancel it. You can also review the request above the message box: [On the chat page](#on-the-chat-page).

The **Approve…** dialog shows the conversation the task sends to, its run times and time zone, when it ends, who asked for it, its version number and the full prompt. You approve only that version. If the task has changed since Agent Tower read the list, Agent Tower leaves it unapproved and asks you to review it again.

**Reject** asks you to confirm: `It will not run. The conversation that asked for it is not told.` If you confirm, the task ends as **Cancelled**.

The model can list, change or stop only tasks its conversation created or tasks that send to that conversation. It cannot start a run itself. If the model asks to delete a task, Agent Tower pauses it and shows `Paused: its conversation asked to stop it`. You can then resume or delete it.

## On the chat page

### In the Agent map

On any agent's chat page, open the [Agent map](chat.md#agent-map) to see the tasks that send prompts to that conversation. The **Scheduled tasks** section appears when scheduled tasks are on or the conversation has a task to show. To find a task that ended because it ran once, expired, missed its run or was rejected, open the **Scheduled tasks** view.

Each task card shows the task's name, state, next run and last run result. The next run appears in the task's time zone. If the time reads differently in your time zone, the card also shows it with the label "your time". The dot is orange when the task will run, red if the scheduler paused it and grey otherwise.

Under each card, you can choose **Run now**, **Pause** or **Resume**, **Edit** and **Delete**, as described in [Run, pause, edit and delete](#run-pause-edit-and-delete). Point at a greyed-out button to see why it's unavailable. To add a task, choose **Schedule a task for this conversation** under the cards. The form opens with the conversation already selected.

The Agent map's pill counts these tasks along with the conversation's other timers. Its dot is orange when any of them will run.

### Over the message box

When a model makes or changes a task that needs your approval, a card above the message box looks like a permission request. It asks `Approve the scheduled task "<name>"?` and tells you who made or changed the task, for example: `This conversation's agent made it. It runs only once you approve it.` The card shows the full prompt and the fields **When**, **Next runs**, **Sends to**, **Catch up**, **VS Code closed**, **Expires** and **Permission mode**. **Next runs** also shows the times in your time zone when they differ.

Choose **Approve** or **Reject** for the version shown on the card. See [Tasks a model asks for](#tasks-a-model-asks-for) for what each choice does. The card is separate from the conversation and steps aside while the conversation waits for you to answer a request. It disappears when the task no longer needs approval.

## Run tasks while VS Code is closed

**Run while VS Code is closed** is on by default for each task, unless the conversation's agent cannot continue a conversation while no VS Code window is open: then the option stays off, and the host does not keep running for the task.

While an active, approved task has this option on, the background host keeps running after you close the last VS Code window. It would otherwise stop after 10 minutes idle. If you turn the option off for a task, it runs only while the host is already running, as it is when a VS Code window is open.

### Allow the background host to start by itself

The first time you have an active task set to run while VS Code is closed, Agent Tower asks whether it may add an entry that lets your system start the background host when it is not running. See [When each system runs tasks](#when-each-system-runs-tasks) for the entry your system uses.

On Linux, the question reads: `Scheduled tasks can run while VS Code is closed. For that, Agent Tower adds two lines to your crontab that start its background host when the machine starts and every minute; they go once no task needs them or Agent Tower is uninstalled. Without them, tasks run only while VS Code is open.`

On macOS, the question names a LaunchAgent and explains that tasks can run once you have logged in, with or without VS Code open. On Windows, it names a Windows scheduled task and explains that tasks can run once you have signed in, with or without VS Code open.

Choose **Allow** to add the entry, or **Only While VS Code Is Open** to leave it out. Agent Tower creates the task either way, remembers your answer and does not ask again. If you close the question without answering, the task is still created. Your choice stays open, but that window does not ask again.

At the top of the **Scheduled tasks** view, you can check whether tasks can run while VS Code is closed:

- If you chose **Allow** and Agent Tower added the entry, Linux shows `Tasks run while VS Code is closed too: the system starts the background host at boot and every minute.` On macOS and Windows, the message says tasks can run once you have logged in or signed in and tells you how often the system starts the host. Choose **Only While Open** to change your answer: Agent Tower removes the entry.
- If you chose **Only While VS Code Is Open**, you see `Tasks run only while VS Code is open, as you chose.` Choose **Run While Closed** to change your answer.
- If you have not answered, you see `Tasks run only while VS Code is open until you allow Agent Tower to start its background host by itself.` Choose **Allow** to add the entry.
- If Agent Tower could not add the entry, you see `Tasks run only while VS Code is open: the entry that starts the background host could not be written` followed by the reason. After you address the problem, choose **Try Again**.
- If you turned the entry off in **Login Items** on macOS or in **Task Scheduler** on Windows, you see `Tasks run only while VS Code is open:` followed by which entry is off. Agent Tower leaves it off. To run tasks while VS Code is closed again, turn it back on there and choose **Try Again**.

### With no window open

If no VS Code window connects within 30 seconds after the background host starts, the host loads the agents itself. It uses the settings from the last window that set up the host. Each time a window sets up the host, Agent Tower saves those settings under `~/.agent-tower/run/<machine name>/engines-config/`.

On Linux and macOS, Agent Tower reads the environment from the login shell named in your account settings, regardless of the value of `$SHELL`. It starts that shell once as an interactive login shell and waits up to 15 seconds. Your startup files run as they do when you open a terminal. If Agent Tower cannot read the environment, runs fail with `the login shell's environment could not be read`. On Windows, the host uses its own environment.

Agent Tower saves only channel environment variables that select a provider, region, endpoint, model, proxy, certificate bundle or configuration folder. Examples include `CLAUDE_CODE_USE_BEDROCK`, `AWS_PROFILE`, `AWS_REGION`, `ANTHROPIC_BASE_URL`, `HTTPS_PROXY`, `NODE_EXTRA_CA_CERTS`, `CLAUDE_CONFIG_DIR` and `CODEX_HOME`.

Agent Tower excludes any variable whose name contains `KEY`, `TOKEN`, `SECRET`, `PASSWORD`, `CREDENTIAL` or `AUTH`. It also excludes OpenCode's environment, which holds the key you stored with **Set Amazon Bedrock API Key**.

If an agent needs an excluded value and cannot find it in the environment, its runs fail with `with no VS Code window, the agent lacks part of its settings`. The error names the missing setting. Put the value in your login shell's startup files or keep a window open. The first window that connects gives the host its own settings, which replace the saved settings.

### When a window opens again

When you open a window, Agent Tower notifies you if it finds an unseen run result that did not succeed or a task that paused itself. For example: `While you were away, scheduled tasks ran 4 times and 1 did not succeed. "Morning triage" paused itself.` Choose **Show Scheduled Tasks** to open the view on those tasks.

Agent Tower reports each such result or pause once, in one window. If the launcher could not start the host while VS Code was closed, the same notification tells you what went wrong.

## When each system runs tasks

On Linux, tasks can run as soon as the machine starts, even before anyone logs in. On macOS, tasks can run after you log in; on Windows, after you sign in. From then on, they can run with VS Code closed. Running tasks before login on macOS or Windows requires a system service that an administrator installs. Agent Tower does not install one.

| System | Tasks run from | The entry | It starts the host |
| --- | --- | --- | --- |
| Linux | The time the machine starts, without anyone logging in | Two lines in your crontab, ending in `# agent-tower autostart <id>` | When the machine starts, and every minute |
| macOS | The time you log in | The LaunchAgent `~/Library/LaunchAgents/io.github.xnervwang.agent-tower.autostart.<id>.plist` | When you log in, and every minute |
| Windows | The time you sign in | The scheduled task `AgentTower-autostart-<id>` of your user, in the root folder of Task Scheduler | When you sign in, and every 5 minutes |

On macOS, the system asks before a program uses the files in your Documents, Desktop or Downloads folder or in iCloud Drive. When a task whose folder is in one of these places runs while VS Code is closed, macOS can ask whether the program the background host runs with, such as node, may access that folder. Choose **Allow**. If no one answers before the agent stops waiting for its program, or you choose **Don't Allow**, the run fails with `macOS may be waiting for you to allow access to its folder, or access to it was not allowed`. The form says so under **Run while VS Code is closed** for such a task. To change your answer later, go to **System Settings > Privacy & Security**.

### What the launcher does

Each system's entry runs Agent Tower's launcher, `~/.agent-tower/bin/start-host`. On Windows, Windows PowerShell runs `~\.agent-tower\bin\start-host.ps1`. Agent Tower runs the launcher once before it creates the Windows scheduled task. If a policy prevents PowerShell from running the launcher, Agent Tower leaves the task uncreated and shows the reason in the **Scheduled tasks** view.

The launcher does nothing while the background host is running. If the host stops, the launcher starts it again within a minute on Linux and macOS or within 5 minutes on Windows. If you choose **Agent Tower: Stop Background Conversations**, the launcher waits until a window uses the host again before it can restart it.

If a scheduled time passes before the host starts, such as while the machine is off or waiting at the login screen, the rules in [Missed times](#missed-times) apply. At most, the latest missed time runs once.

The launcher records what it does in `~/.agent-tower/run/<machine name>/launcher.log`. If it cannot start the host because it finds no Agent Tower build to start, the build is gone, or Node.js is missing, you see the reason in the next window you open.

### Turn it off

Choose **Only While VS Code Is Open** when asked or **Only While Open** at the top of the **Scheduled tasks** view, or turn off **Run while VS Code is closed** for each task. Agent Tower removes the entry as soon as you pause or delete the last task that needs it, turn off that task's option, or turn off `agentTower.chat.scheduledTasks`. On Linux, Agent Tower changes only its own two lines in your crontab.

You can also turn off the entry in **System Settings > General > Login Items & Extensions** on macOS (**Login Items** on earlier releases), where it is listed as **sh**, or disable the task in **Task Scheduler** on Windows. The line at the top of the **Scheduled tasks** view turns red and says that tasks run only while VS Code is open because the entry is off. Agent Tower leaves it off.

Uninstalling the last copy of Agent Tower removes the entry (see [Uninstall](uninstall.md)). If the launcher finds no copy of Agent Tower installed in any editor on the machine, it removes both its entry and itself.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.scheduledTasks` | `true` | Shows the **Scheduled tasks** view and its commands, and lets tasks run: [Where scheduled tasks appear](#where-scheduled-tasks-appear) |
| `agentTower.chat.scheduledNewConversations` | `false` | Lets a task start a new conversation each time it runs: [Tasks that start a new conversation](#tasks-that-start-a-new-conversation) |
| `agentTower.chat.runInBackground` | `true` | Runs conversations in the background host, which alone runs the tasks: [Where scheduled tasks appear](#where-scheduled-tasks-appear) |
| `agentTower.chat.scheduleTools` | `true` | In the **Custom** token mode, gives models the tools that ask for a task: [Tasks a model asks for](#tasks-a-model-asks-for) |

## Commands

| Command | What it does |
| --- | --- |
| **Agent Tower: New Scheduled Task** | Opens the form for a new task: [Make a task](#make-a-task) |
| **Agent Tower: Show Scheduled Tasks** | Opens the **Scheduled tasks** view: [Use the Scheduled tasks view](#use-the-scheduled-tasks-view) |
| **Agent Tower: Pause All Scheduled Tasks** | Pauses every active task: [Run, pause, edit and delete](#run-pause-edit-and-delete) |

## Limits

Some limits can keep a task from running or pause it. Others only delay what you learn: if you get no notice while VS Code is closed, that alone does not mean a run failed.

- If a run fails or a task pauses while VS Code is closed, you get the notice in the next window you open. See [When a window opens again](#when-a-window-opens-again).
- With no window open, runs cannot use the keys and tokens in Agent Tower's channel settings or OpenCode's Amazon Bedrock API key: [With no window open](#with-no-window-open).
- On macOS and Windows, tasks run only after you log in: [When each system runs tasks](#when-each-system-runs-tasks).
- VS Code windows tell Agent Tower whether a folder is trusted when they start and when you grant trust. If you revoke trust while no window has the folder open, its tasks keep running until you open the folder in a window again.
- The background host reads your login shell's environment once, when it loads the agents with no window open. Changes to your shell's startup files reach your tasks only after the host restarts.
- Agent Tower checks the permission mode before it sends the prompt. If you switch to a wider mode during a run, the change applies starting with the next run.
- A task that starts a new conversation each time archives its older conversations only through a VS Code window that has their folder open: [Kept and archived conversations](#kept-and-archived-conversations).
- If several machines share your home folder, a task runs only on the machine where you created it. On the other machines, you can see the task but cannot change or delete it.

## See also

- [Conversations in the background](background.md)
- [Agent map](chat.md#agent-map)
- [Token costs](token-costs.md#what-each-feature-adds)
- [Supervisor panel](supervisor.md)
- [Known limits](known-limits.md#scheduled-tasks)
- [Uninstall](uninstall.md)
