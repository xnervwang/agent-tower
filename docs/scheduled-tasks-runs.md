# How scheduled tasks run

Agent Tower's background host sends your prompt to your conversation at set times. A run can wait or be skipped while the conversation is busy, a time is missed while the background host isn't running, and the scheduler can pause a task.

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

A task misses its scheduled time if your machine is off or asleep, or if the background host is stopped. For details on when your system starts the host on its own, see [When each system runs tasks](scheduled-tasks-closed.md#when-each-system-runs-tasks).

When the host runs again, it checks the latest missed time. If that time is more than 2 minutes late but no more than 7 days old, and **Catch up on a missed time** is on, the host runs the task once. The run is marked **caught up** and covers any earlier missed times. The task does not run separately for those times.

If the host cannot catch up a missed time, it records the time as **Not run**. A one-time task then ends as **Missed: too late to catch up**.

Turn off **Catch up on a missed time** if your prompt makes sense only at its scheduled time, such as a morning summary. Even with catch-up on, the host does not catch up times that pass while you have the task paused or while either `agentTower.chat.scheduledTasks` or `agentTower.chat.runInBackground` is off.

## When a task pauses itself

The scheduler pauses a task before sending its prompt if it detects one of the changes to the conversation or folder listed below. It also pauses a task after three failures of the same kind in a row. A run that ends **Done** resets the count.

The task shows `Paused:` with the reason in red. The notification you see when a window opens names the task (see [When a window opens again](scheduled-tasks-closed.md#when-a-window-opens-again)). Check what the reason names, then choose **Resume**.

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

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [Manage scheduled tasks](scheduled-tasks-manage.md)
- [Run tasks while VS Code is closed](scheduled-tasks-closed.md)
