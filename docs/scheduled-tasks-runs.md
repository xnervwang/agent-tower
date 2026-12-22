# How scheduled tasks run

Agent Tower's [background process](background.md) sends each scheduled task's prompt to its conversation at set times. If the conversation is busy, a run can wait or be skipped.

## When a task runs

Each task starts a few seconds after its scheduled time so tasks set for the same minute don't all start at once. The delay varies between tasks, but each task has the same delay on every run, always under 45 seconds.

Up to three runs can be under way across all tasks, with only one per conversation. Of the runs waiting, the one with the earliest scheduled time goes first. If the background process was stopped at the scheduled time, see [Missed times](#missed-times). Choosing **Run now** schedules the run for that moment. When its turn comes, it starts without the task's usual delay of a few seconds. For a repeating task, this adds one run and leaves the next scheduled time unchanged. For a one-time task, even one you've paused, this is its one run. The scheduled time does not start another run while this one waits or runs, or after it ends.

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

A task misses its scheduled time if your machine is off or asleep, or if the background process is stopped. For details on when your system starts the background process on its own, see [When each system runs tasks](scheduled-tasks-closed.md#when-each-system-runs-tasks).

When the background process runs again, it checks the latest missed time. With **Catch up on a missed time** on, the background process runs the task once if the latest missed time was more than 2 minutes ago and no more than 7 days ago. The run is marked **caught up** and covers any earlier missed times.

A missed time that is not caught up is recorded as **Not run**. A one-time task then ends as **Missed: too late to catch up** because its prompt was not sent. A one-time task that has run ends as **Ran once; finished**, whether the run is done, failed, timed out or has an unknown result. The same states apply when you choose **Run now**.

Turn off **Catch up on a missed time** if your prompt makes sense only at its scheduled time, such as a morning summary. Even with this option on, the background process ignores scheduled times that pass while you have the task paused or while either `agentTower.chat.scheduledTasks` or `agentTower.chat.runInBackground` is off.

## When a task pauses itself

The scheduler pauses a task before sending its prompt if it detects one of the changes to the conversation or folder listed below.

Three matching results in a row pause the task: **Failed** with the same reason, **Timed out**, or **Skipped** because the conversation was waiting for your approval or answer. To see each failed run's reason, choose the arrow at the left of the task's row in the **Scheduled tasks** view. A switch between these results or a change in failure reason starts a new count at one. Other **Skipped** runs, **Not run** and **Result unknown** don't affect the count. A successful run, one that ends **Done**, resets it to zero.

The task shows `Paused:` with the reason in red.

| The row says `Paused:` and | What to check | What **Resume** does |
| --- | --- | --- |
| `the conversation is gone` | Whether the conversation was archived or deleted, or is a temporary one counting down to its deletion | Runs the task again; it pauses again while the conversation is still gone |
| `its folder moved or changed` | Whether the folder is still at its path, and is the same folder, not a link to another | Records the folder as it is now |
| `its folder is not trusted` | Trust the folder in VS Code, in a window that opens it | Runs the task again once a window has recorded the folder as trusted |
| `the conversation now runs with wider permissions than when the task was made` | The conversation's permission mode, for example whether it was switched to bypass permissions | Takes the conversation's current mode as the task's mode from then on |
| `it failed three times in a row` and the failure's reason, `it timed out three times in a row`, or `it was skipped three times in a row because the conversation was waiting for you to approve or answer something` | The reasons of the latest runs, under the task's arrow | Runs the task again, counting failures from zero |

Resuming a one-time task restores its scheduled time unless the scheduler already sent the prompt, in which case it marks the task as finished. The task runs at the restored time if it's still ahead; otherwise, the rules for [Missed times](#missed-times) apply.

## The message the conversation gets

The first line of the message tells the agent where it came from, `[Scheduled task "<name>": sent by its schedule, not by the user, and not an answer to anything waiting for one.]`, and your prompt follows on the next line. Agent Tower removes quotes, brackets and line breaks from the task name and limits it to 80 characters.

On a Codex, Antigravity or OpenCode chat page, the message folds to one line showing **Scheduled task** (**定时任务** if your VS Code display language is Chinese) and the first words of your prompt. Hover over the line to see `Sent by the scheduled task "<name>", not by you`, or click it to read the whole message. Claude Code keeps the message in its own box on the chat page under the heading `Scheduled task "<name>"`.

Agent Tower does not count a turn started by a scheduled message as one of yours. When it ends, you hear no chime and get no notification for the reply (see [Which turns count as yours](notifications.md#which-turns-count-as-yours)). The **Conversations** list still uses the time you last wrote.

While one of your active tasks will wake the conversation, its lead supervisor gets no notice that the conversation has stopped with plan rows in progress. See [When a conversation stops](supervisor.md#when-a-conversation-stops).

## Where run records are kept

The background process keeps every task's run records in `~/.agent-tower/schedules/tasks/`. Each of a task's latest 200 runs has its own file in `<task id>.runs`. To find the task's 12-character ID, look for its name in the task definitions in `~/.agent-tower/schedules/tasks/`. The matching definition's file name is `<task id>.json`. A run still under way keeps its file until it ends, even if it falls outside the latest 200.

The background process moves runs that have ended and are older than the latest 200 into `<task id>.history`. Each run takes one line in the file for the month it ended, in UTC. For example, a run that ended in December 2026 goes in `2026-12.jsonl`. The history has no size limit. The [**Show All Runs** tab](scheduled-tasks-manage.md#see-all-of-a-tasks-runs) shows the latest 200 runs from their own files, followed by older runs from the monthly history files. Deleting a task deletes its run records and its history.

At the average line size measured below, a task that runs every 5 minutes adds about 40 MB of history a year for about 105k runs. A daily task adds about 140 KB a year for 365 runs. The size of each line depends on whether the run started a conversation and how much of the reply the line keeps: up to 300 characters from the first paragraph.

| Run | Approximate bytes per history line |
|---|---:|
| No reply | 250 |
| 150-character reply summary | 350 |
| 300-character reply summary (the longest kept) | 500 |
| 300-character reply summary and a conversation started by the run | 590 |
| Average over reply summaries of 0 to 300 characters, as measured | 375 |

Agent Tower 2.0.0 is an earlier version that has no run history and keeps only the latest 200 runs of each task. While a 2.0.0 background process runs your tasks, it deletes runs as they fall outside the latest 200. If you delete a task in 2.0.0, any `<task id>.history` folder a later version created for that task stays on disk.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [Manage scheduled tasks](scheduled-tasks-manage.md)
- [Run tasks while VS Code is closed](scheduled-tasks-closed.md)
