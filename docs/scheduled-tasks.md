# Scheduled tasks

Use a scheduled task to send your prompt to a conversation at the times you set.

Agent Tower's background process runs your tasks (see [Conversations in the background](background.md)). Tasks for Antigravity conversations run only while VS Code is open.

## Where scheduled tasks appear

Scheduled tasks are on by default. Open the **Scheduled tasks** tab in VS Code's bottom panel. If your VS Code display language is Simplified Chinese, the tab is called **定时任务**. With `workbench.panel.showLabels` set to `false`, or with the tab dragged to the activity bar, the tab shows a calendar icon instead of its name. You can drag the view elsewhere, and VS Code keeps it where you put it. The Command Palette has three commands for scheduled tasks: **Agent Tower: New Scheduled Task**, **Agent Tower: Show Scheduled Tasks** and **Agent Tower: Pause All Scheduled Tasks**.

To disable scheduled tasks, set the user setting `agentTower.chat.scheduledTasks` to `false`. This hides the tab and all three commands, and no task runs until you turn the setting on again.

Only Agent Tower's background process runs tasks, so `agentTower.chat.runInBackground` must also be on. It's on by default. If tasks won't run or you can't read or change the list, check the message at the top of the **Scheduled tasks** view.

| What the top of the view says | What does not work | What to do |
| --- | --- | --- |
| `Scheduled tasks do not run.` Background running is off | No task runs | Choose **Open the Setting** and turn on `agentTower.chat.runInBackground` |
| The background conversations are stopped (**Stop Background Conversations**) | No task runs, and the list cannot be read | Open a conversation: the background process starts again |
| The background process is not running | No task runs, and the list cannot be read | Open a conversation, then choose **Try Again** |
| The background process runs an earlier build of Agent Tower, which has no scheduled tasks | No task runs | Choose **Restart Background Process** |
| This workspace is not trusted | The tasks are listed, but you cannot make, change or pause them from this window, and **Agent Tower: New Scheduled Task** and **Agent Tower: Pause All Scheduled Tasks** are not in the Command Palette | Trust the workspace |

## Make a task

Choose **New Task** at the top of the **Scheduled tasks** view, or run **Agent Tower: New Scheduled Task**. The form opens in an editor tab titled **New Scheduled Task**. You can also open the form from a chat page with that conversation already selected. See [On the chat page](#on-the-chat-page).

### Name the task and write the prompt

Enter a **Name**, required and up to 100 characters. It appears in the task list and in the first line of each scheduled message.

Under **Conversation**, choose where to send the prompt. The form starts with the conversation you have in front of you. You can choose a Claude Code, Codex, Antigravity or OpenCode conversation on this machine, from the **Conversations** list or from your other VS Code windows. The form groups them by folder. This window's folders come first and are marked "(this window)"; the form leaves out archived and temporary conversations, [sub-agents and background runs](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations).

Each run sends the text you enter under **Prompt** (required, up to 20,000 characters). Describe the work and its location in enough detail for the agent to follow the prompt on its own. Include what you want it to report.

### Set the schedule

Choose a schedule under **When**. A new task starts with **Weekdays** at 09:00 in the task's time zone.

| **When** | What you set | The schedule it makes |
| --- | --- | --- |
| **Every hour** | The minute | `15 * * * *` for minute 15 |
| **Every day** | The time | `0 9 * * *` for 09:00 |
| **Weekdays** | The time, Monday to Friday | `0 9 * * 1-5` |
| **Every week** | The day and the time | `30 17 * * 5` for Friday at 17:30 |
| **Once** | The date and the time | One run, then the task is finished |
| **Custom (cron)** | A cron line | Any five-field line, such as `0 8,13 * * *` |
| **Every N minutes** | The number of minutes | Shown only when you edit a task that runs every so many minutes, as a model can ask for: [Tasks a model asks for](#tasks-a-model-asks-for) |

For **Custom (cron)**, enter five fields in order: minute, hour, day of the month, month and day of the week. The fields accept lists, ranges, steps and month and day names. Use `0` or `7` for Sunday. As in Vixie cron, if neither day field starts with `*`, the task runs on a day that matches either field. You can also enter `@hourly`, `@daily`, `@weekly`, `@monthly` or `@yearly` in place of the five fields.

Set **Time zone** to an IANA time zone name such as `America/Los_Angeles`. The form starts with your time zone if Agent Tower knows it, or `UTC` otherwise. The schedule follows the zone you choose regardless of the machine's time zone. When the clocks go forward, a task scheduled for a skipped time runs at the moment the clocks change. A time that repeats when the clocks go back triggers only one run, at its first occurrence.

Check **Next runs** below the fields. It shows the next three run times in the task's time zone and updates whenever you change a field. If those times differ in your time zone, the form also shows them under **In your time zone**.

### Choose the run options and create the task

Both run options are on by default. You can change either one:

- **Catch up on a missed time**: see [Missed times](#missed-times).
- **Run while VS Code is closed**: see [Run tasks while VS Code is closed](#run-tasks-while-vs-code-is-closed). For agents that need an open window, the option is off and greyed out. The form says `<agent> cannot continue a conversation while no VS Code window is open, so this task runs only while VS Code is open.`

Tasks created in the form have no end date. Each run times out after two hours (see [When a task runs](#when-a-task-runs)).

Choose **Create**. The form flags missing or invalid values. A blank name gives `Give the task a name.` A one-time task set for a time in the past gives `That time has passed.` When the task is created, the tab closes and the task appears in the **Scheduled tasks** view.

## Tasks that start a new conversation

Such a task starts a new conversation on each run, in the folder you choose, and sends it your prompt. You can set the agent, model, effort and mode for those conversations. Use this option when the work doesn't need the history from earlier runs. A model can't ask for this kind of task (see [Tasks a model asks for](#tasks-a-model-asks-for)).

Turn on the user setting `agentTower.chat.scheduledNewConversations` (default: `false`). It works only while `agentTower.chat.scheduledTasks` is also on. With `agentTower.chat.scheduledNewConversations` off, these tasks stay in the **Scheduled tasks** view, marked `It starts a new conversation each time, which runs only while agentTower.chat.scheduledNewConversations is on`. You can still delete them.

### Make one

In the **New Scheduled Task** form, open the **Conversation** list. Choose **Start a new conversation** under **Each time** at the end of the list. These fields replace the conversation choice:

- **Folder**: Choose the folder the new conversation will work in. This window's folders come first, marked `(this window)`, followed by folders VS Code trusts in other windows on this machine.
- **Agent**: Choose Claude Code, Codex, Antigravity or OpenCode.
- **Model**, **Effort** and **Mode**: An empty box says `The agent's default` and uses that default in the new conversation. For **Mode**, use the value shown in the box's suggestions, such as `acceptEdits` for Claude Code or `ask` for Codex; menu labels such as **Edit automatically** aren't valid values.

**Model** suggests models for the selected agent. The suggestions for **Effort** and **Mode** come from a conversation with that agent, if the background process has one open. You can type any value in these three boxes. An unsupported **Effort** or **Mode** value causes the run to fail with `the new conversation does not offer the effort or mode the task names`.

Set the rest of the form as described in [Make a task](#make-a-task). **Run while VS Code is closed** is on by default for Claude Code, Codex and OpenCode because the background process can start a conversation with any of them when no VS Code window is open. For Antigravity, the option is off and greyed out, and the form says `Antigravity cannot start a conversation while no VS Code window is open, so this task runs only while VS Code is open.`

You can save the task only if VS Code trusts the folder you chose. Otherwise, the form shows `Not saved: its folder is not trusted` followed by the folder.

### A mode that runs every tool without asking

In the **Mode** box, look for `(runs every tool without asking)` after suggestions that skip approval for all tools. These include Claude Code's **Bypass permissions** (`bypassPermissions`), Codex's **Full access** (`full-access`), any OpenCode mode while `agentTower.chat.opencode.askPermissions` is off, and any Antigravity mode while the first [channel](antigravity.md#choose-how-agy-starts) of `agentTower.chat.antigravity.channels` passes `--dangerously-skip-permissions` in its `args`.

If you choose **Create** or **Save** with such a mode, Agent Tower opens a dialog titled `"<name>" runs its conversations without asking`. It says: `Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files and reaches the network as it sees fit, as soon as the task runs. Make the task only if that is what you want.`

Choose **Create Anyway** to save the task. If you close the dialog, nothing is saved and the form says `Not saved: the new conversations would run every tool without asking, which you did not confirm.`

Before sending the prompt on each run, Agent Tower checks the mode the new conversation started in. It withholds the prompt and pauses the task if the mode skips approval for all tools without your confirmation for this task. It also pauses without sending the prompt if the mode permits more tool actions without approval than the mode it found on earlier runs.

In both cases, the task shows `the conversation now runs with wider permissions than when the task was made` (see [When a task pauses itself](#when-a-task-pauses-itself)). This can happen if you leave **Mode** at the agent's default and that default changes. **Resume** opens `Resume "<name>"?` with the same warning; confirming with **Resume** there lets the task run with those permissions from then on.

### What each run does

On each run, the background process starts a new conversation in the selected folder with the agent, model, effort and mode set for the task. It sends the task's prompt below the first line described in [The message the conversation gets](#the-message-the-conversation-gets).

No tab opens for the new conversation. You can find it in the **Conversations** list in a window that has the task's folder open. When the turn ends, Agent Tower names the conversation after the task and the run's date, in the task's time zone, for example `Morning triage 2026-12-21`.

In the **Scheduled tasks** view, the task's row shows `New conversation in <folder> — <agent>` where other tasks show a conversation name. Use the arrow beside the task to see its runs. Under any run that started a conversation, select **Open Conversation** to view it in a tab.

Agent Tower skips a run if the conversation from the task's previous run is still in a turn, is waiting for you to approve or answer something, or has work running in the background. The result is **Skipped**: `the conversation its last run started was still running`.

If no VS Code window is open, the background process must have loaded the agents before the task can run. See [With no window open](#with-no-window-open).

### Kept and archived conversations

Agent Tower keeps the conversations started by the task's latest 20 runs. Once that limit is reached, each new run archives the oldest conversation. You can still find it under **Archived** in the **Conversations** list.

When you delete the task, the dialog says: `It stops running. The conversations it started are archived, each once it is no longer running; archived conversations can be found under Archived in the Conversations list.`

To archive a conversation, Agent Tower needs a VS Code window with its folder open. The conversation must also appear in that window's **Conversations** list. Without such a window, Agent Tower tries again every minute.

## Use the Scheduled tasks view

Use **Agent Tower: Show Scheduled Tasks** to open the **Scheduled tasks** view. It lists tasks from every project on this machine, grouped by the folder of each task's conversation. This window's folders come first.

### What a row shows

Each row shows the task's name, the count of unseen run results and the conversation title. Click the title to open the conversation.

The next run time is in the task's time zone, for example `Mon, Dec 21, 09:03 PST`. Point at the time to see the full time zone name. The row shows the task's state or the result of its last run. For a result, it gives the reason and how long ago the run ended.

| A row says | It means |
| --- | --- |
| Nothing | The task is active and runs at its times |
| **Not run yet** | The task has not run |
| **Paused** | You paused it |
| **Paused:** and a reason, in red | The scheduler paused it: [When a task pauses itself](#when-a-task-pauses-itself) |
| **Paused: its conversation asked to stop it** | Its conversation's model asked to delete it: [Tasks a model asks for](#tasks-a-model-asks-for) |
| **Waiting for your approval** | A model made or changed it: [Tasks a model asks for](#tasks-a-model-asks-for) |
| **Ran once; finished** | A one-time task that has run |
| **Expired** | Its end date has passed: [Tasks a model asks for](#tasks-a-model-asks-for) |
| **Missed: too late to catch up** | A one-time task whose time was missed: [Missed times](#missed-times) |
| **Cancelled** | You rejected it |
| **Runs on** and a machine's name | It was made on another machine that shares your home folder |

Some rows are read-only. A task made by a newer version of Agent Tower can be changed only after you update. A task made on another machine that shares your home folder says `It runs on <machine>, which keeps its schedule`. The task runs only on that machine, and you cannot delete it from this one.

If this version of Agent Tower doesn't recognize the task's agent, the row says `Its agent is not one this version of Agent Tower knows; update Agent Tower to run or change it`. The task does not run, and no other agent runs it instead.

### Run, pause, edit and delete

Point at a row or move focus to it to see **Run now**, **Pause** or **Resume**, **Edit** and **Delete**. If a button is greyed out, point at it to see why.

**Run now** is available for active tasks and tasks you've paused. It's unavailable while the task awaits approval or has a run waiting or under way.

Choose **Pause** to stop a task until you choose **Resume**. To pause every active task, choose **Pause All** at the top of the view or use **Agent Tower: Pause All Scheduled Tasks**. Neither asks first, and both tell you how many tasks were paused.

Choose **Edit** to open the form with the task's current values, then choose **Save** when you finish. If the task changed elsewhere while the form was open, the form tells you that nothing was saved. **Open It Again** reopens the task with its latest values. What you typed is not kept.

Choose **Delete** to open the `Delete the scheduled task "<name>"?` dialog. It says `It stops running. Its conversation stays as it is.` For a task that starts a new conversation each time, the dialog says that the conversations it started are archived: see [Kept and archived conversations](#kept-and-archived-conversations).

### Read a task's runs

Choose the arrow at the left of a row to see the task's latest five runs. Opening the list marks those results as seen. Each entry shows when the run took place, its result and the reason. The **caught up** tag means the task ran once to make up for a missed time. Agent Tower keeps each task's latest 200 run records.

When a run has a reply, the entry shows its first paragraph, up to 300 characters. Agent Tower replaces anything that looks like a key, token or password with `[redacted]`.

In the run list, blue means **Running**, green means **Done**, and yellow means **Skipped** or **Not run** ([Missed times](#missed-times)). Red marks **Failed**, **Timed out** or **Result unknown**.

The view's badge counts run results you have not seen. A bar in the theme's warning colour appears at the left of a row when the task has an unseen result that did not succeed, or paused itself.

## When a task runs

Each task starts a few seconds after its scheduled time so tasks set for the same minute don't all start at once. The delay varies between tasks, but each task has the same delay on every run, always under 45 seconds.

Up to three runs can be under way across all tasks, with only one per conversation. Of the runs waiting, the one with the earliest scheduled time goes first. If the background process was stopped at the scheduled time, see [Missed times](#missed-times). Runs you start with **Run now** follow the same rules as scheduled runs.

| At the run's time | What happens | The run's result |
| --- | --- | --- |
| No VS Code window is open, and the conversation's agent cannot continue a conversation without one | The prompt is not sent | **Skipped**: no VS Code window was open, and its agent cannot continue a conversation without one |
| The conversation is in the middle of a turn | The run waits for the turn to end, and 10 seconds more | Runs then |
| The conversation waits for you to approve a tool call or answer a question | The prompt is not sent | **Skipped**: the conversation was waiting for you to approve or answer something |
| Three runs are under way, or a run of another task for the same conversation is | The run waits its turn, and is skipped after 30 minutes | **Skipped**: it waited over 30 minutes for its turn |
| The task's previous run is still waiting or running | This time is not run | **Skipped**: the conversation was busy |
| The task starts a new conversation each time, and the conversation its previous run started is still running | No conversation is started | **Skipped**: the conversation its last run started was still running |
| The task's new conversation does not offer the effort or mode the task names | The new conversation is left without a message | **Failed**: the new conversation does not offer the effort or mode the task names |
| Another program has the conversation open, such as `claude` in a terminal or the Claude Code extension's own panel | The prompt is not sent | **Skipped**: the conversation is open in another program |
| A VS Code window shows the Claude Code conversation, and Claude Code does not trust its folder yet ([Folder trust](claude.md#folder-trust)) | The prompt waits in the message box for you to send | **Failed**: the message waits in the conversation's message box in VS Code |
| The turn ends in an error | | **Failed**: the turn ended in an error |
| The run takes longer than its time limit, two hours unless a model set another | Agent Tower stops waiting for it; the turn itself goes on | **Timed out** |
| The background process stops after it sent the prompt | The prompt is not sent again | **Result unknown**: look at the conversation to see what happened |

The scheduler does not retry a skipped run.

## Missed times

A task misses its scheduled time if your machine is off or asleep, or if the background process is stopped. For details on when your system starts the background process on its own, see [When each system runs tasks](#when-each-system-runs-tasks).

When the background process runs again, it checks the latest missed time. With **Catch up on a missed time** on, the background process runs the task once if the latest missed time was more than 2 minutes ago and no more than 7 days ago. The run is marked **caught up** and covers any earlier missed times.

A missed time that is not caught up is recorded as **Not run**. A one-time task then ends as **Missed: too late to catch up**.

Turn off **Catch up on a missed time** if your prompt makes sense only at its scheduled time, such as a morning summary. Even with this option on, the background process ignores scheduled times that pass while you have the task paused or while either `agentTower.chat.scheduledTasks` or `agentTower.chat.runInBackground` is off.

## When a task pauses itself

The scheduler pauses a task before sending its prompt if it detects one of the changes to the conversation or folder listed below. Three failures of the same kind in a row also pause it. A run that ends **Done** resets the count.

The task shows `Paused:` with the reason in red.

| The row says `Paused:` and | What to check | What **Resume** does |
| --- | --- | --- |
| `the conversation is gone` | Whether the conversation was archived or deleted, or is a temporary one counting down to its deletion | Runs the task again; it pauses again while the conversation is still gone |
| `its folder moved or changed` | Whether the folder is still at its path, and is the same folder, not a link to another | Records the folder as it is now |
| `its folder is not trusted` | Trust the folder in VS Code, in a window that opens it | Runs the task again once a window has recorded the folder as trusted |
| `the conversation now runs with wider permissions than when the task was made` | The conversation's permission mode, for example whether it was switched to bypass permissions | Takes the conversation's current mode as the task's mode from then on |
| `it failed three times in a row` and the kind of failure | The reasons of the latest runs, under the task's arrow | Runs the task again, counting failures from zero |

Resuming a one-time task restores its scheduled time unless the scheduler already sent the prompt, in which case it marks the task as finished. The task runs at the restored time if it's still ahead; otherwise, the rules for [Missed times](#missed-times) apply.

## The message the conversation gets

The first line of the message tells the agent where it came from, `[Scheduled task "<name>": sent by its schedule, not by the user, and not an answer to anything waiting for one.]`, and your prompt follows on the next line. Agent Tower removes quotes, brackets and line breaks from the task name and limits it to 80 characters.

On a Codex, Antigravity or OpenCode chat page, the message folds to one line showing **Scheduled task** (**定时任务** if your VS Code display language is Chinese) and the first words of your prompt. Hover over the line to see `Sent by the scheduled task "<name>", not by you`, or click it to read the whole message. Claude Code keeps the message in its own box on the chat page under the heading `Scheduled task "<name>"`.

Agent Tower does not count a turn started by a scheduled message as one of yours. When it ends, you hear no chime and get no notification for the reply (see [Which turns count as yours](notifications.md#which-turns-count-as-yours)). The **Conversations** list still uses the time you last wrote.

While one of your active tasks will wake the conversation, its lead supervisor gets no notice that the conversation has stopped with plan rows in progress. See [When a conversation stops](supervisor.md#when-a-conversation-stops).

## Tasks a model asks for

### What a model can ask for

If you ask the model to check something again tomorrow morning, it can ask Agent Tower to schedule a prompt for the same conversation. The task waits for your approval before it can run.

With scheduled tasks on, the default token mode, **All features**, gives the model the scheduled-task tools. In **Custom** mode, the model has the tools when scheduled tasks and `agentTower.chat.scheduleTools` are both on. See [Token costs](token-costs.md#what-each-feature-adds). Claude Code uses the `schedules` skill. Codex and OpenCode use `schedule_create`, `schedule_list`, `schedule_update` and `schedule_delete`. An Antigravity conversation has none of these tools, so its model can't ask for a task.

In Claude Code and Codex, a conversation that started before you turned on the tools doesn't get them; start a new one. Only a conversation that Agent Tower's background process runs can ask for a task. Agent Tower checks that the request came from that conversation's own tool call and refuses requests from elsewhere, including `claude` in a terminal.

A task the model creates is held to these limits:

- It sends only to its own conversation.
- It runs at most once every 5 minutes.
- Up to 5 of a conversation's own tasks can remain eligible for future runs. Tasks that ended, were cancelled or were stopped at the model's request do not count.
- It expires after 7 days unless the model specifies another number of days, up to 30.
- Each run times out after two hours unless the model sets a time limit from 1 minute to 24 hours.

The model can list, change or stop only the tasks that its conversation created or that send to it. It cannot start a run itself. If the model asks to delete a task, Agent Tower pauses it and shows `Paused: its conversation asked to stop it`. You can then resume or delete it.

You control the permission mode, the folder's trust and whether the task can run while VS Code is closed. For tasks a model creates, **Run while VS Code is closed** is on by default unless the agent needs an open VS Code window to continue the conversation.

### Approve or reject a model's task

You approve each task the model makes, and each change it makes to a task's prompt or run times. The task cannot run while its row says **Waiting for your approval**. Choose **Approve…** to review it or **Reject** to cancel it. To review the request on the chat page, see [Over the message box](#over-the-message-box).

The **Approve…** dialog shows the destination conversation under **Sends to**, the run times and time zone under **When**, and the end date under **Ends**. **Asked for by** identifies the requester, **Revision** gives the version number, and **Prompt** shows the full prompt. Choose **Approve** in the dialog to approve that version only. If the task has changed since the view loaded the list, it stays unapproved and Agent Tower asks you to review it again.

**Reject** asks you to confirm: `It will not run. The conversation that asked for it is not told.` If you confirm, the task ends as **Cancelled**.

## On the chat page

### In the Agent map

On any agent's chat page, open the [Agent map](chat.md#agent-map) to see the tasks that send prompts to that conversation. It has a **Scheduled tasks** section while scheduled tasks are on, or whenever the conversation has a task. Open the **Scheduled tasks** view to find tasks that ended after a single run, expired, missed their run or were rejected.

Each task card shows the task's name, state, next run, in the task's time zone, and last run result. When your local time differs from the one shown, the card includes it under the label `your time`. The dot is orange when the task will run, red if the scheduler paused it and grey otherwise.

Each card has the same buttons as a row in the **Scheduled tasks** view. See [Run, pause, edit and delete](#run-pause-edit-and-delete). Point at a greyed-out button to see why it's unavailable. To add a task, choose **Schedule a task for this conversation** under the cards. The form opens with the conversation already selected.

The Agent map's pill counts these tasks along with the conversation's other timers, and its dot turns orange when any of them will run.

### Over the message box

When a model makes or changes a task that needs your approval, a card like a permission request appears above the message box. The card asks `Approve the scheduled task "<name>"?` and identifies the requester with a message such as `This conversation's agent made it. It runs only once you approve it.` It also shows the full prompt and the fields **When**, **Next runs**, **Sends to**, **Catch up**, **VS Code closed**, **Expires** and **Permission mode**. If your time zone differs from the task's, **Next runs** shows the scheduled times in both zones.

Choose **Approve** or **Reject** for the version shown on the card. See [Approve or reject a model's task](#approve-or-reject-a-models-task) for what each choice does. The card is separate from the conversation. While a conversation request needs your answer, the card is hidden. It returns after you answer. It disappears when the task no longer needs approval.

## Run tasks while VS Code is closed

**Run while VS Code is closed** is on by default for each task. If the agent needs a VS Code window to continue the conversation, the option stays off and the background process does not keep running for that task.

As long as a task with this option on is active and approved, the background process keeps running after you close the last VS Code window. It would otherwise stop after 10 minutes idle. If you turn the option off for a task, that task runs only when the background process is up for another reason, such as an open VS Code window.

### Allow the background process to start by itself

The first time you have an active task set to run while VS Code is closed, Agent Tower asks to add an entry that lets your system start the background process. See [When each system runs tasks](#when-each-system-runs-tasks) for the entry your system uses.

On Linux, the question reads: `Scheduled tasks can run while VS Code is closed. For that, Agent Tower adds two lines to your crontab that start its background process when the machine starts and every minute; they go once no task needs them or Agent Tower is uninstalled. Without them, tasks run only while VS Code is open.`

The question names the LaunchAgent on macOS or the scheduled task on Windows. It explains that once you log in to macOS or sign in to Windows, tasks can run with or without VS Code open.

Choose **Allow** to add the entry, or **Only While VS Code Is Open** to leave it out. Either way, Agent Tower creates the task, remembers your answer and does not ask again. If you dismiss the question, Agent Tower creates the task without recording an answer. You can still choose **Allow** at the top of the view. Agent Tower won't ask again in that window.

The top of the **Scheduled tasks** view says whether tasks can run while VS Code is closed.

| Your answer, or what happened | The top of the view says | To change it |
| --- | --- | --- |
| You chose **Allow** and Agent Tower added the entry | On Linux, `Tasks run while VS Code is closed too: the system starts the background process at boot and every minute.` On macOS and Windows, that tasks can run once you have logged in or signed in, and how often the system starts the background process | Choose **Only While Open**: Agent Tower removes the entry |
| You chose **Only While VS Code Is Open** | `Tasks run only while VS Code is open, as you chose.` | Choose **Run While Closed** |
| You have not answered | `Tasks run only while VS Code is open until you allow Agent Tower to start its background process by itself.` | Choose **Allow** to add the entry |
| Agent Tower could not add the entry | `Tasks run only while VS Code is open: the entry that starts the background process could not be written`, followed by the reason | Address the problem, then choose **Try Again** |
| You turned the entry off in **Login Items** on macOS or in **Task Scheduler** on Windows | `Tasks run only while VS Code is open:`, followed by which entry is off | Agent Tower leaves it off. Turn it back on there, then choose **Try Again** |

### With no window open

If no VS Code window connects within 30 seconds after the background process starts, it loads the agents itself. Each time a window sets up the background process, Agent Tower saves that window's settings under `~/.agent-tower/run/<machine name>/engines-config/`. With no window connected, the background process uses the most recent copy.

On Linux and macOS, Agent Tower reads the environment from the login shell named in your account settings, regardless of the value of `$SHELL`. It starts that shell once as an interactive login shell and waits up to 15 seconds. Your startup files run as they do when you open a terminal. If Agent Tower cannot read the environment, runs fail with `the login shell's environment could not be read`. On Windows, the background process uses its own environment.

Agent Tower saves only channel environment variables that select a provider, region, endpoint, model, proxy, certificate bundle or configuration folder. Examples include `CLAUDE_CODE_USE_BEDROCK`, `AWS_PROFILE`, `AWS_REGION`, `ANTHROPIC_BASE_URL`, `HTTPS_PROXY`, `NODE_EXTRA_CA_CERTS`, `CLAUDE_CONFIG_DIR` and `CODEX_HOME`.

It excludes any variable whose name contains `KEY`, `TOKEN`, `SECRET`, `PASSWORD`, `CREDENTIAL` or `AUTH`. It also excludes OpenCode's environment, which holds the key you stored with **Set Amazon Bedrock API Key**.

A run fails when the agent needs an excluded value that the environment does not supply. The error, `with no VS Code window, the agent lacks part of its settings`, names the missing setting. On Linux and macOS, you can put the value in your login shell's startup files; it reaches your tasks once the background process restarts. Or keep a window open. The first window that connects gives the background process its own settings, which replace the saved settings.

### When a window opens again

Agent Tower uses the next window you open to notify you of unsuccessful runs you haven't seen and tasks that paused themselves. For example: `While you were away, scheduled tasks ran 4 times and 1 did not succeed. "Morning triage" paused itself.` **Show Scheduled Tasks** in the notification opens the view.

Once you get a notification about a result or pause, Agent Tower doesn't report it again. If the launcher (see [What the launcher does](#what-the-launcher-does)) could not start the background process while VS Code was closed, the same notification tells you what went wrong.

## When each system runs tasks

On Linux, tasks can run from the moment the machine starts, before anyone logs in. On macOS and Windows, they can run once you log in. Running tasks before login on macOS or Windows requires a system service that an administrator installs. Agent Tower does not install one.

| System | The entry | It runs the launcher |
| --- | --- | --- |
| Linux | Two lines in your crontab, ending in `# agent-tower autostart <id>` | When the machine starts, and every minute |
| macOS | The LaunchAgent `~/Library/LaunchAgents/io.github.xnervwang.agent-tower.autostart.<id>.plist` | When you log in, and every minute |
| Windows | The scheduled task `AgentTower-autostart-<id>` of your user, in the root folder of Task Scheduler | When you sign in, and every 5 minutes |

On macOS, the system asks before a program uses the files in your Documents, Desktop or Downloads folder or in iCloud Drive. If a task's folder is in one of these locations and the task runs with VS Code closed, macOS may ask for permission to access the folder. The request names the program that runs the background process, such as node. Choose **Allow**.

If you choose **Don't Allow**, or leave the request unanswered until the agent's start times out, the run fails with `macOS may be waiting for you to allow access to its folder, or access to it was not allowed`. For tasks with folders in these locations, the form explains the permission request under **Run while VS Code is closed**. To change your answer later, go to **System Settings > Privacy & Security**.

### What the launcher does

Each system's entry runs Agent Tower's launcher, `~/.agent-tower/bin/start-host`. On Windows, the entry runs `~\.agent-tower\bin\start-host.ps1` with Windows PowerShell. Agent Tower runs the launcher once before it creates the Windows scheduled task. If a policy blocks PowerShell from running the launcher, Agent Tower does not create the task and shows why in the **Scheduled tasks** view.

The launcher does nothing while the background process is running. If the background process stops, the launcher starts it again within a minute on Linux and macOS or within 5 minutes on Windows. After you choose **Agent Tower: Stop Background Conversations**, the launcher won't restart the background process until a window uses it again.

If a scheduled time passes before the background process starts, such as while the machine is off or waiting at the login screen, the rules in [Missed times](#missed-times) apply.

The launcher records what it does in `~/.agent-tower/run/<machine name>/launcher.log`. The launcher cannot start the background process if it finds no Agent Tower build, the build it would use is gone, or Node.js is missing. The next window you open shows the reason.

### Turn it off

When Agent Tower asks, choose **Only While VS Code Is Open**. You can also choose **Only While Open** at the top of the **Scheduled tasks** view. To turn it off task by task, disable **Run while VS Code is closed**. Agent Tower removes the entry as soon as you pause or delete the last task that needs it, turn off that task's option, or turn off `agentTower.chat.scheduledTasks`. On Linux, Agent Tower changes only its own two lines in your crontab.

You can also turn off the entry in **System Settings > General > Login Items & Extensions** on macOS (**Login Items** on earlier releases), where it is listed as **sh**, or disable the task in **Task Scheduler** on Windows. Agent Tower leaves the entry disabled. The line at the top of the **Scheduled tasks** view turns red and explains that tasks run only while VS Code is open.

Uninstalling the last copy of Agent Tower removes the entry (see [Uninstall](uninstall.md)).

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.scheduledTasks` | `true` | Shows the **Scheduled tasks** view and its commands, and lets tasks run: [Where scheduled tasks appear](#where-scheduled-tasks-appear) |
| `agentTower.chat.scheduledNewConversations` | `false` | Lets a task start a new conversation each time it runs: [Tasks that start a new conversation](#tasks-that-start-a-new-conversation) |
| `agentTower.chat.runInBackground` | `true` | Runs conversations in the background process, which alone runs the tasks: [Where scheduled tasks appear](#where-scheduled-tasks-appear) |
| `agentTower.chat.scheduleTools` | `true` | In the **Custom** token mode, gives models the tools that ask for a task: [Tasks a model asks for](#tasks-a-model-asks-for) |

## Commands

| Command | What it does |
| --- | --- |
| **Agent Tower: New Scheduled Task** | Opens the form for a new task: [Make a task](#make-a-task) |
| **Agent Tower: Show Scheduled Tasks** | Opens the **Scheduled tasks** view: [Use the Scheduled tasks view](#use-the-scheduled-tasks-view) |
| **Agent Tower: Pause All Scheduled Tasks** | Pauses every active task: [Run, pause, edit and delete](#run-pause-edit-and-delete) |

## Limits

- If a run fails or a task pauses while VS Code is closed, you get the notice in the next window you open. See [When a window opens again](#when-a-window-opens-again).
- [With no window open](#with-no-window-open), runs cannot use keys or tokens from Agent Tower's channel settings or OpenCode's Amazon Bedrock API key.
- On macOS and Windows, tasks run only after you log in: [When each system runs tasks](#when-each-system-runs-tasks).
- VS Code windows tell Agent Tower whether a folder is trusted when they start and when you grant trust. If you revoke trust while no window has the folder open, its tasks keep running until you open the folder in a window again.
- The background process reads your login shell's environment once, when it loads the agents with no window open. Changes to your shell's startup files reach your tasks only after the background process restarts.
- Agent Tower checks the permission mode before it sends the prompt. A wider mode chosen during a run applies from the next run.
- If a task starts a new conversation each time, a VS Code window must have the folder containing its older conversations open to archive them. See [Kept and archived conversations](#kept-and-archived-conversations).
- If several machines share your home folder, a task runs only on the machine where you created it. On the other machines, you can see the task but cannot change or delete it.

## See also

- [Conversations in the background](background.md)
- [Agent map](chat.md#agent-map)
- [Token costs](token-costs.md#what-each-feature-adds)
- [Supervisor panel](supervisor.md)
- [Known limits](known-limits.md#scheduled-tasks)
- [Uninstall](uninstall.md)
