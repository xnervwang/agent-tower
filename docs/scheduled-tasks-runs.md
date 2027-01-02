# How scheduled tasks run

Agent Tower's [background process](background.md) sends each scheduled task's prompt to its conversation at the times you set. If the conversation is busy, a run can wait or be skipped.

## When a task runs

Each task starts a few seconds after its scheduled time so tasks set for the same minute don't all start at once. The delay varies between tasks, but each task has the same delay on every run, always under 45 seconds.

Up to three runs can be under way across all tasks that send a prompt, with only one per conversation. Waiting runs start in order of their scheduled times. If the background process was stopped when a run was due, see [Missed times](#missed-times). Tasks that run a command have a separate limit of three at once. A running command doesn't occupy a conversation. See [Busy and missed runs](scheduled-tasks-commands.md#busy-and-missed-runs).

Choosing **Run now** queues a run that's due now. It waits its turn but skips the task's usual delay of a few seconds. A repeating task gets an extra run without changing its next scheduled time. If the task runs only once, the **Run now** run is its only run, even if you've paused it.

The table applies to tasks that send a prompt. For the results of a command run, see [Results, warnings and pauses](scheduled-tasks-commands.md#results-warnings-and-pauses).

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
| A VS Code window shows the Claude Code conversation, and Claude Code does not trust its folder yet ([Folder trust](claude.md#folder-trust)) | The prompt is not sent, and nothing is put in the message box | **Failed**: the conversation did not take the message |
| The turn ends in an error | | **Failed**: the turn ended in an error |
| The run takes longer than its time limit, two hours unless a model set another | Agent Tower stops waiting for it; the turn itself goes on | **Timed out** |
| The background process stops after it sent the prompt | The prompt is not sent again | **Result unknown**: look at the conversation to see what happened |

The scheduler does not retry a skipped run.

## Missed times

A task misses its scheduled time if your machine is off or asleep, or if the background process is stopped. See [When each system runs tasks](scheduled-tasks-closed.md#when-each-system-runs-tasks).

When the background process runs again, it checks the latest missed time. With **Catch up on a missed time** on, the background process runs the task once if the latest missed time was more than 2 minutes ago and no more than 7 days ago. The run is marked **caught up** and covers any earlier missed times.

If the task doesn't catch up on a missed time, its list of runs shows **Not run** for that time. A one-time task then ends as **Missed: too late to catch up** because its prompt was not sent. If the task ran, its final state is **Ran once; finished**, whatever the result of the run. The same states apply when you choose **Run now**.

Turn off **Catch up on a missed time** if your prompt makes sense only at its scheduled time, such as a morning summary. Even with this option on, the background process ignores scheduled times that pass while you have the task paused or while either `agentTower.chat.scheduledTasks` or `agentTower.chat.runInBackground` is off.

## When a task pauses itself

If the scheduler detects any of the changes to a task's conversation or folder in the table below, it pauses the task before sending its prompt. An exit code other than 0 doesn't pause a task that runs a command, but some failures in a row do, such as three runs whose program was not found. See [Results, warnings and pauses](scheduled-tasks-commands.md#results-warnings-and-pauses).

Three matching results in a row pause the task: **Failed** with the same reason, **Timed out**, or **Skipped** because the conversation was waiting for your approval or answer. To see each failed run's reason, choose the arrow at the left of the task's row in the **Scheduled tasks** view. A switch between these results or a change in failure reason starts a new count at one. Other **Skipped** runs, **Not run** and **Result unknown** don't affect the count. A successful run, one that ends **Done**, resets it to zero.

The task shows `Paused:` with the reason in red.

| The row says `Paused:` and | What to check | What **Resume** does |
| --- | --- | --- |
| `the conversation is gone` | Whether the conversation was deleted, or is a temporary one counting down to its deletion | Runs the task again; it pauses again while the conversation is still gone |
| `its folder moved or changed` | Whether the folder is still at its path, and is the same folder, not a link to another | Records the folder as it is now |
| `its folder is not trusted` | Trust the folder in VS Code, in a window that opens it | Runs the task again once a window has recorded the folder as trusted |
| `the conversation now runs with wider permissions than when the task was made` | The conversation's permission mode, for example whether it was switched to bypass permissions | Takes the conversation's current mode as the task's mode from then on |
| `it failed three times in a row` and the failure's reason, `it timed out three times in a row`, or `it was skipped three times in a row because the conversation was waiting for you to approve or answer something` | The reasons of the latest runs, under the task's arrow | Runs the task again, starting the count from zero |

Resuming a one-time task restores its scheduled time unless the scheduler already sent the prompt, in which case it marks the task as finished. The task runs at the restored time if it's still ahead; otherwise, the rules for [Missed times](#missed-times) apply.

## The message the conversation gets

The first line of the message tells the agent where it came from, `[Scheduled task "<name>": sent by its schedule, not by the user, and not an answer to anything waiting for one.]`, and your prompt follows on the next line. Agent Tower removes quotes, brackets and line breaks from the task name and limits it to 80 characters.

On Codex, Antigravity and OpenCode chat pages, a scheduled task's message folds to one line showing the task label and the first words of your prompt. The label follows your VS Code display language: `Scheduled task "<name>"` in English, `定时任务“<name>”` in Simplified Chinese or `排程任務「<name>」` in Traditional Chinese. Hover over the line to see `Sent by the scheduled task "<name>", not by you`, or click it to read the whole message. Claude Code keeps the message in its own box on the chat page under the heading `Scheduled task "<name>"`.

Agent Tower does not count a turn started by a scheduled message as one of yours. When it ends, you hear no chime and get no notification for the reply (see [Which turns count as yours](notifications.md#which-turns-count-as-yours)). The **Conversations** list still uses the time you last wrote.

While one of your active tasks will wake the conversation, its lead supervisor gets no notice that the conversation has stopped with plan rows in progress. See [When a conversation stops](supervisor.md#when-a-conversation-stops).

## Where run records are kept

The background process keeps every task's run records in `~/.agent-tower/schedules/tasks/`. Each of a task's latest 200 runs has its own file in `<task id>.runs`. To find the task's 12-character ID, look for its name in the task definitions in `~/.agent-tower/schedules/tasks/`. The matching definition's file name is `<task id>.json`. A run still under way keeps its file until it ends, even if it falls outside the latest 200.

The background process moves runs that have ended and are older than the latest 200 into `<task id>.history`. Each run takes one line in the file for the month it ended, in UTC. For example, a run that ended in December 2026 goes in `2026-12.jsonl`. The history has no size limit. The [**Show All Runs** tab](scheduled-tasks-manage.md#see-all-of-a-tasks-runs) shows the latest 200 runs from their own files, followed by older runs from the monthly history files. Deleting a task deletes its run records and its history.

You can find the command log in `<task id>.runs` next to the run record. When the background process moves the run to history, it deletes the log. The history line records the command's exit code and duration, the environment it used and the end of its output as shown in the run list. See [Output and logs](scheduled-tasks-commands.md#output-and-logs).

For a task that sends a prompt, each history line includes a summary of the reply: up to 300 characters from its first paragraph. The line size depends on the length of that summary and whether the run started a conversation.

| Run | Approximate bytes per history line |
|---|---:|
| No reply | 250 |
| 150-character reply summary | 350 |
| 300-character reply summary (the longest kept) | 500 |
| 300-character reply summary and a conversation started by the run | 590 |
| Average over reply summaries of 0 to 300 characters | 375 |
| Command run with no output | 285 |
| Command run with a 150-character end of output | 475 |
| Command run with a 300-character end of output (the longest kept) | 625 |
| Command run with a 300-character end of output, in a window's environment | 660 |
| Skips in a row while the run before still ran, which share one line | 290 |
| Average over command runs with 0 to 300 characters of output | 455 |

A task that runs every 5 minutes has about 105k runs a year. Expect its history to grow by about 40 MB a year if it sends a prompt, or 48 MB if it runs a command, based on the average sizes in the table. A year of daily prompts adds about 140 KB.

Agent Tower 2.0.0 is an earlier version that has no run history and keeps only the latest 200 runs of each task. As its background process runs your tasks, it deletes each run that falls outside its task's latest 200. If you delete a task in 2.0.0, any `<task id>.history` folder a later version created for that task stays on disk.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [Manage scheduled tasks](scheduled-tasks-manage.md)
- [Run tasks while VS Code is closed](scheduled-tasks-closed.md)
