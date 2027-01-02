# Scheduled tasks

Use a scheduled task to send your prompt to a conversation at the times you set. [Tasks that run a command](scheduled-tasks-commands.md) are another option for work in a folder you trust. You can choose one existing conversation and set the task to [wake it with the result](scheduled-tasks-commands.md#wake-a-conversation-with-the-result) when the command fails, when it prints something or every time it runs.

Agent Tower's background process runs your tasks (see [Conversations in the background](background.md)). Tasks that send a prompt to an Antigravity conversation run only while VS Code is open; a command task that wakes one still runs its command, and the result waits for a window.

## More about scheduled tasks

- [Manage scheduled tasks](scheduled-tasks-manage.md): the **Scheduled tasks** view, a task's runs, and the tasks on a conversation's chat page
- [How scheduled tasks run](scheduled-tasks-runs.md): busy conversations, missed times, tasks that pause themselves, and the message each run sends
- [Run tasks while VS Code is closed](scheduled-tasks-closed.md): how the background process runs with no window open and how each system starts it (two crontab lines on Linux, a LaunchAgent on macOS, or a scheduled task on Windows)
- [Tasks that start a new conversation](scheduled-tasks-new-conversations.md): a new conversation on each run, ordinary or temporary, in the folder you choose for the task
- [Tasks a model asks for](scheduled-tasks-models.md): tools a model can use to request a task for its own conversation, another conversation or a new conversation each time, including one that runs a script, limits on those tasks, and how to approve or reject a request
- [Tasks that run a command](scheduled-tasks-commands.md): a command run in a folder you trust, with its output kept in a log, a time limit, **Stop**, and a warning when it fails

## Where scheduled tasks appear

Scheduled tasks are on by default. Open the **Scheduled tasks** tab in VS Code's bottom panel. If your VS Code display language is Simplified Chinese, the tab is called **定时任务**. With `workbench.panel.showLabels` set to `false`, or with the tab dragged to the activity bar, the tab shows a calendar icon instead of its name. You can drag the view elsewhere, and VS Code keeps it where you put it.

To disable scheduled tasks, set the user setting `agentTower.chat.scheduledTasks` to `false`. This hides the tab, and no task runs until you turn the setting on again.

Only Agent Tower's background process runs tasks, so `agentTower.chat.runInBackground` must also be on. It's on by default. If tasks won't run or you can't read or change the list, check the message at the top of the **Scheduled tasks** view.

| What the top of the view says | What does not work | What to do |
| --- | --- | --- |
| `Scheduled tasks do not run.` Background running is off | No task runs | Choose **Open the Setting** and turn on `agentTower.chat.runInBackground` |
| `Scheduled tasks do not run.` Another window turned them off | No task runs | In that window, turn on `agentTower.chat.scheduledTasks` or `agentTower.chat.runInBackground`, whichever is off, or reload this window |
| `Scheduled tasks do not run.` The background process takes Agent Tower for uninstalled | No task runs | Nothing: the background process runs the tasks again once it hears from this window |
| The background conversations are stopped (**Stop Background Conversations**) | No task runs. You can't change a task, and the list shows the tasks as they were last read, or none if it was never read | Choose **Restart Background Process**, or open a conversation |
| The background process is not running | No task runs. You can't change a task, and the list shows the tasks as they were last read, or none if it was never read | Open a conversation, then choose **Try Again** |
| The background process runs an earlier build of Agent Tower, which has no scheduled tasks | No task runs | Choose **Restart Background Process** |
| This workspace is not trusted | The tasks are listed, but you cannot make, change or pause them from this window | Trust the workspace |

## Make a task

Choose **New Task** at the top of the **Scheduled tasks** view. The form opens in an editor tab titled **New Scheduled Task**. You can also open the form from a chat page with that conversation already selected. See [On the chat page](scheduled-tasks-manage.md#on-the-chat-page).

### Name the task and write the prompt

Enter a **Name**, required and up to 100 characters. It appears in the task list and in the first line of each scheduled message. When you save a new task, Agent Tower gives it a number, which the list shows before the name: see [Task numbers](scheduled-tasks-manage.md#task-numbers).

Under **Conversation**, choose where to send the prompt. The form starts with the conversation you have in front of you. You can choose a Claude Code, Codex, Antigravity or OpenCode conversation on this machine, from the **Conversations** list or from your other VS Code windows. The form groups them by folder. This window's folders come first and are marked "(this window)"; the form leaves out temporary conversations, [sub-agents and background runs](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations).

Each run sends the text you enter under **Prompt** (required, up to 20,000 characters). Describe the work and its location in enough detail for the agent to follow the prompt on its own. Include what you want it to report.

### Set the schedule

Choose a schedule under **When**. A new task starts with **Weekdays** at 09:00 in the task's time zone.

| **When** | What you set | The schedule it makes |
| --- | --- | --- |
| **Every hour** | The minute | `15 * * * *` for minute 15 |
| **Every day** | The time | `0 9 * * *` for 09:00 |
| **Weekdays** | The time, Monday to Friday | `0 9 * * 1-5` |
| **Every week** | The day and the time | `30 17 * * 5` for Friday at 17:30 |
| **Once** | The date and the time | One run, then the task is finished; it is deleted 3 days later: [Automatic deletion of one-time tasks](scheduled-tasks-manage.md#automatic-deletion-of-one-time-tasks) |
| **Custom (cron)** | A cron line | Any five-field line, such as `0 8,13 * * *` |
| **Every N minutes** | The number of minutes | Available only when you edit a task that already uses this schedule. A model can request this schedule. See [Tasks a model asks for](scheduled-tasks-models.md). For a new task, you can set an interval with **Custom (cron)**, for example `*/30 * * * *` for every 30 minutes. |

For **Custom (cron)**, enter five fields in order: minute, hour, day of the month, month and day of the week. The fields accept lists, ranges, steps and month and day names. Use `0` or `7` for Sunday. As in Vixie cron, if neither day field starts with `*`, the task runs on a day that matches either field. You can also enter `@hourly`, `@daily`, `@weekly`, `@monthly` or `@yearly` in place of the five fields.

Set **Time zone** to an IANA time zone name such as `America/Los_Angeles`. The form starts with your time zone if Agent Tower knows it, or `UTC` otherwise. The schedule follows the zone you choose regardless of the machine's time zone. When the clocks go forward, a task scheduled for a skipped time runs at the moment the clocks change. A time that repeats when the clocks go back triggers only one run, at its first occurrence.

Check **Next runs** below the fields. It shows the next three run times in the task's time zone and updates whenever you change a field. If those times differ in your time zone, the form also shows them under **In your time zone**.

### Choose the run options and create the task

Both run options are on by default. You can change either one:

- **Catch up on a missed time**: see [Missed times](scheduled-tasks-runs.md#missed-times).
- **Run while VS Code is closed** lets the task run when no VS Code window is open (see [Run tasks while VS Code is closed](scheduled-tasks-closed.md)). For agents that need an open window, the option is off and greyed out. The form says `<agent> cannot continue a conversation while no VS Code window is open, so this task runs only while VS Code is open.`

Tasks created in the form have no end date. Each run times out after two hours (see [When a task runs](scheduled-tasks-runs.md#when-a-task-runs)).

Choose **Create**. The form flags missing or invalid values. A blank name gives `Give the task a name.` A one-time task set for a time in the past gives `That time has passed.` When the task is created, the tab closes and the task appears in the **Scheduled tasks** view.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.scheduledTasks` | `true` | Shows the **Scheduled tasks** view and its commands, and lets tasks run: [Where scheduled tasks appear](#where-scheduled-tasks-appear) |
| `agentTower.chat.scheduledTasksRemoveOneTimeAfterDays` | `3` | Deletes a one-time task and its run history this many days after it ran or was missed; `0` keeps them: [Automatic deletion of one-time tasks](scheduled-tasks-manage.md#automatic-deletion-of-one-time-tasks) |
| `agentTower.chat.scheduledNewConversations` | `true` | Lets a task start a new conversation, ordinary or temporary, each time it runs: [Tasks that start a new conversation](scheduled-tasks-new-conversations.md) |
| `agentTower.chat.scheduledCommands` | `true` | Lets a task run a command instead of sending a prompt: [Tasks that run a command](scheduled-tasks-commands.md) |
| `agentTower.chat.runInBackground` | `true` | Runs conversations in the background process, which alone runs the tasks: [Where scheduled tasks appear](#where-scheduled-tasks-appear) |
| `agentTower.chat.scheduleTools` | `true` | In the **Custom** [token mode](token-costs.md#choose-a-token-mode), gives models the tools to ask for a task: [Tasks a model asks for](scheduled-tasks-models.md) |

## Commands

These commands aren't in the **Command Palette**. [Commands](settings.md#commands) lists where else you can use each one.

| Command | What it does |
| --- | --- |
| **Agent Tower: New Scheduled Task** | Opens the form for a new task: [Make a task](#make-a-task) |
| **Agent Tower: Show Scheduled Tasks** | Opens the **Scheduled tasks** view: [Use the Scheduled tasks view](scheduled-tasks-manage.md#use-the-scheduled-tasks-view) |
| **Agent Tower: Pause All Scheduled Tasks** | Pauses every active task: [Run, pause, edit and delete](scheduled-tasks-manage.md#run-pause-edit-and-delete) |

## Limits

- If a run fails or a task pauses while VS Code is closed, the next window you open tells you. See [When a window opens again](scheduled-tasks-closed.md#when-a-window-opens-again).
- [With no window open](scheduled-tasks-closed.md#with-no-window-open), runs cannot use keys or tokens from Agent Tower's channel settings or OpenCode's Amazon Bedrock API key.
- On macOS and Windows, tasks run only after you log in. See [When each system runs tasks](scheduled-tasks-closed.md#when-each-system-runs-tasks).
- VS Code windows tell Agent Tower whether a folder is trusted when they start and when you grant trust. If you revoke trust while no window has the folder open, its tasks keep running until you open the folder in a window again.
- The background process reads your login shell's environment once, when it loads the agents with no window open. Changes to your shell's startup files reach your tasks only after the background process restarts.
- Agent Tower checks the permission mode before it sends the prompt. A wider mode chosen during a run applies from the next run.
- If a task starts a new conversation each time, its older conversations are archived only while a VS Code window has their folder open. See [Kept and archived conversations](scheduled-tasks-new-conversations.md#kept-and-archived-conversations).
- If several machines share your home folder, a task runs only on the machine where you created it. On the other machines, you can see the task but cannot change or delete it.
- Up to three commands of [tasks that run a command](scheduled-tasks-commands.md) run at once, apart from the three runs that send prompts. Each one stops at its time limit, 30 minutes unless you set another.
- When a command's shell exits on its own, Agent Tower leaves running the processes it started in the background. Stopping a run ends them too, except on Windows for a process whose parent has already exited. See [Time limit and stopping](scheduled-tasks-commands.md#time-limit-and-stopping).
- A command's log keeps the bytes it wrote, keys and passwords included; the run list and the message that wakes a conversation replace what looks like one with `[redacted]`. See [Output and logs](scheduled-tasks-commands.md#output-and-logs).

## See also

- [Conversations in the background](background.md)
- [Agent map](chat.md#agent-map)
- [Token costs](token-costs.md#what-each-feature-adds)
- [Supervisor panel](supervisor.md)
- [Known limits](known-limits.md#scheduled-tasks)
- [Uninstall](uninstall.md)
