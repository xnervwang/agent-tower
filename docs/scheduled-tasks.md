# Scheduled tasks

Use a scheduled task to send a prompt you write to one of your existing Claude Code, Codex, Antigravity or OpenCode conversations. You can send it once, every hour, every day, on weekdays, every week or at times you set with a cron line. The prompt arrives as a message, and the agent answers it. Your account has one task list for all your projects on the machine, and each task remembers its conversation and folder. A task can also start a new conversation each time it runs: see [Tasks that start a new conversation](scheduled-tasks-new-conversations.md).

Choose **New Task** in the **Scheduled tasks** tab of VS Code's bottom panel (see [Where scheduled tasks appear](#where-scheduled-tasks-appear)). Pick the conversation, write your prompt and set **When** and the time zone. Check the times under **Next runs**, then choose **Create**. For details, see [Make a task](#make-a-task).

Agent Tower's background host runs your tasks (see [Conversations in the background](background.md)). If you turn on **Run while VS Code is closed** for a task and give permission, the host can run it with no VS Code window open (see [Run tasks while VS Code is closed](scheduled-tasks-closed.md)). An Antigravity conversation's tasks run only while VS Code is open. If the conversation is busy or cannot take the prompt, the run waits, is skipped or fails (see [When a task runs](scheduled-tasks-runs.md#when-a-task-runs)). If the host is not running at the scheduled time, that time is missed and can be caught up later (see [Missed times](scheduled-tasks-runs.md#missed-times)).

For more about working with your scheduled tasks, see the other chapters:

- [Manage scheduled tasks](scheduled-tasks-manage.md): the **Scheduled tasks** view, a task's runs, and the tasks on a conversation's chat page
- [How scheduled tasks run](scheduled-tasks-runs.md): busy conversations, missed times, tasks that pause themselves, and the message a conversation gets
- [Run tasks while VS Code is closed](scheduled-tasks-closed.md): the background host with no window open, the entry each system uses to start it, and turning it off
- [Tasks that start a new conversation](scheduled-tasks-new-conversations.md): a new conversation in a folder you choose on each run
- [Tasks a model asks for](scheduled-tasks-models.md): what a model can ask for, and approving or rejecting it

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

Choose **New Task** at the top of the **Scheduled tasks** view, or run **Agent Tower: New Scheduled Task**. The form opens in an editor tab titled **New Scheduled Task**. You can also open the form from a chat page with that conversation already selected. See [On the chat page](scheduled-tasks-manage.md#on-the-chat-page).

Enter a **Name** of up to 100 characters. The name is required and appears in the task list and in the first line of each scheduled message.

Under **Conversation**, choose where to send the prompt. The form starts with the conversation you have in front of you. It lists this machine's Claude Code, Codex, Antigravity and OpenCode conversations from the **Conversations** list and your other VS Code windows, grouped by folder. This window's folders come first and are marked "(this window)"; the list excludes archived and temporary conversations, subagents and background sessions. To have each run start a conversation of its own instead, choose **Start a new conversation** at the end of the list: see [Tasks that start a new conversation](scheduled-tasks-new-conversations.md).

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

- **Catch up on a missed time**: see [Missed times](scheduled-tasks-runs.md#missed-times).
- **Run while VS Code is closed**: see [Run tasks while VS Code is closed](scheduled-tasks-closed.md). If the conversation's agent cannot continue a conversation while no VS Code window is open, this option is off and greyed out, and the form says `<agent> cannot continue a conversation while no VS Code window is open, so this task runs only while VS Code is open.`

Tasks you create have no end date, and each run can take up to two hours before it times out. You can't change either limit in the form.

Choose **Create**. If a field is missing or invalid, the form tells you what to fix, for example `Give the task a name.` or, for a one-time task, `That time has passed.` When the task is created, the tab closes and the task appears in the **Scheduled tasks** view.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.scheduledTasks` | `true` | Shows the **Scheduled tasks** view and its commands, and lets tasks run: [Where scheduled tasks appear](#where-scheduled-tasks-appear) |
| `agentTower.chat.scheduledNewConversations` | `false` | Lets a task start a new conversation each time it runs: [Tasks that start a new conversation](scheduled-tasks-new-conversations.md) |
| `agentTower.chat.runInBackground` | `true` | Runs conversations in the background host, which alone runs the tasks: [Where scheduled tasks appear](#where-scheduled-tasks-appear) |
| `agentTower.chat.scheduleTools` | `true` | In the **Custom** token mode, gives models the tools that ask for a task: [Tasks a model asks for](scheduled-tasks-models.md) |

## Commands

| Command | What it does |
| --- | --- |
| **Agent Tower: New Scheduled Task** | Opens the form for a new task: [Make a task](#make-a-task) |
| **Agent Tower: Show Scheduled Tasks** | Opens the **Scheduled tasks** view: [Use the Scheduled tasks view](scheduled-tasks-manage.md#use-the-scheduled-tasks-view) |
| **Agent Tower: Pause All Scheduled Tasks** | Pauses every active task: [Run, pause, edit and delete](scheduled-tasks-manage.md#run-pause-edit-and-delete) |

## Limits

Some limits can keep a task from running or pause it. Others only delay what you learn: if you get no notice while VS Code is closed, that alone does not mean a run failed.

- If a run fails or a task pauses while VS Code is closed, you get the notice in the next window you open. See [When a window opens again](scheduled-tasks-closed.md#when-a-window-opens-again).
- With no window open, runs cannot use the keys and tokens in Agent Tower's channel settings or OpenCode's Amazon Bedrock API key: [With no window open](scheduled-tasks-closed.md#with-no-window-open).
- On macOS and Windows, tasks run only after you log in: [When each system runs tasks](scheduled-tasks-closed.md#when-each-system-runs-tasks).
- VS Code windows tell Agent Tower whether a folder is trusted when they start and when you grant trust. If you revoke trust while no window has the folder open, its tasks keep running until you open the folder in a window again.
- The background host reads your login shell's environment once, when it loads the agents with no window open. Changes to your shell's startup files reach your tasks only after the host restarts.
- Agent Tower checks the permission mode before it sends the prompt. If you switch to a wider mode during a run, the change applies starting with the next run.
- A task that starts a new conversation each time archives its older conversations only through a VS Code window that has their folder open: [Kept and archived conversations](scheduled-tasks-new-conversations.md#kept-and-archived-conversations).
- If several machines share your home folder, a task runs only on the machine where you created it. On the other machines, you can see the task but cannot change or delete it.

## See also

- [Conversations in the background](background.md)
- [Agent map](chat.md#agent-map)
- [Token costs](token-costs.md#what-each-feature-adds)
- [Supervisor panel](supervisor.md)
- [Known limits](known-limits.md#scheduled-tasks)
- [Uninstall](uninstall.md)
