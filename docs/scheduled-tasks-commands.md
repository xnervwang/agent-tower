# Tasks that run a command

A [scheduled task](scheduled-tasks.md) can run a command at the times you set instead of sending a prompt to a conversation. A command task does not wake a conversation. The command runs in a shell as you, with your permissions. Agent Tower does not check what the command does. It keeps each run's output in a log file and tells you when a run fails. Only [Agent Tower's background process](background.md) runs scheduled tasks, and `agentTower.chat.scheduledTasks` and `agentTower.chat.runInBackground` must both be on. Command tasks are on by default; you can [turn them off](#turn-command-tasks-off) with the user setting `agentTower.chat.scheduledCommands`.

## Make a command task

Choose **New Task** at the top of the **Scheduled tasks** view. Below **Name**, **Type** offers **Send a prompt** and **Run a command**. Choose **Run a command**.

The form shows **Type** only when `agentTower.chat.scheduledCommands` is on and the running background process comes from a build of Agent Tower that supports command tasks. When you edit a task, **Type** is greyed out. Point to it to see `A task keeps its type. Make a new task to change it.`

Set **Name**, **When**, **Time zone**, **Catch up on a missed time** and **Run while VS Code is closed** as you do for [a task that sends a prompt](scheduled-tasks.md#make-a-task). With **Run a command** selected, **Command**, **Folder**, **Time limit** and **Wake** take the place of **Conversation** and **Prompt**.

Enter your command under **Command** (required, up to 4,000 characters). If you leave it empty, the form says `Write the command it runs.` On Linux and macOS, you can enter several lines in the box. They run as one shell script. On Windows, the box takes a single line. A line break gives `On Windows, put several commands in a .cmd file.`

On Linux and macOS, the note under the command box says `Runs as you, with your permissions, in a shell (/bin/sh here; cmd.exe on Windows). Agent Tower does not check what it does.` On Windows, the text in parentheses is `(cmd.exe here; /bin/sh on Linux and macOS)`.

On all three systems, the next note says `While a VS Code window has its folder open, it gets that window's environment; otherwise it gets your login shell's environment (on Windows, your user and system environment). Variables you set only in a terminal, and the keys Agent Tower keeps for its channels, are not there.`

Under **Folder** (required), choose an existing folder for the command to run in. The form suggests this window's folders first, marked `(this window)`, then the folders VS Code trusts in other windows on this machine. You can also type the path to a folder inside any of them.

For a path outside the offered folders, the form says `Choose one of the folders offered, or a folder inside one: a command runs only in a folder VS Code trusts.` A missing folder gives `That folder does not exist.` If VS Code no longer trusts the folder when you save, you see `Not saved: its folder is not trusted` followed by details.

On Windows, a network path such as `\\server\share` gives `Choose a folder on a drive letter: cmd.exe cannot run in a network path.`

Set **Time limit** to a whole number of minutes from 1 to 1,440. The default is 30 minutes. A value outside the range gives `The time limit is a whole number of minutes from 1 to 1,440.` The note below the field says `Time while the machine sleeps does not count.` See [Time limit and stopping](#time-limit-and-stopping).

**Wake** offers only **Don't wake a conversation**.

**Run while VS Code is closed** is on by default. With it on, the command can run when no VS Code window is open. You can use the option with any agent because a command task does not need one. See [Run tasks while VS Code is closed](scheduled-tasks-closed.md).

On macOS, if that option is on and the task's folder is in Documents, Desktop, Downloads or iCloud Drive, a note under the checkbox says macOS may ask for permission. See [When each system runs tasks](scheduled-tasks-closed.md#when-each-system-runs-tasks).

Choose **Create**. The task's row in the **Scheduled tasks** view shows a terminal icon and the start of the command. See [Results, warnings and pauses](#results-warnings-and-pauses) for what the row shows after a run and [Manage scheduled tasks](scheduled-tasks-manage.md) for its buttons.

## Where the command runs

Agent Tower passes your command to the shell exactly as you type it. On Linux and macOS, it runs `/bin/sh -c` with your command. On Windows, it runs `cmd.exe /d /s /c "<your command>"` using `cmd.exe` from the Windows system folder, `%SystemRoot%\System32`. The `/d` switch skips the `AutoRun` commands set in the registry.

The command starts in the task's folder with empty standard input. On Windows, its console window is hidden.

If a VS Code window connected to the background process has the task's folder open (or a folder that contains it), the command gets the environment that window's extensions see. If several windows match, Agent Tower uses the one whose open folder is closest to the task's folder.

With no matching window on Linux or macOS, the command gets your login shell's environment. As it does for agents [with no window open](scheduled-tasks-closed.md#with-no-window-open), Agent Tower starts the shell named in your account settings as an interactive login shell and waits up to 15 seconds to read its environment.

The background process reads that environment once and keeps it for later runs. If the read fails, it tries again on the next run. After a successful read, changes to your shell startup files take effect for runs that use the login shell's environment when the background process restarts.

With no matching window on Windows, Agent Tower reads your user and system environment variables from the registry. It builds `Path` from the system entries followed by yours.

On any system, if Agent Tower cannot read the environment, the run fails with `Could not start`. See [Results, warnings and pauses](#results-warnings-and-pauses).

Agent Tower removes variables specific to VS Code's extension host and its own processes, including `ELECTRON_RUN_AS_NODE` and the extension host's variables that start with `VSCODE_`. It does not pass the keys it keeps for its channels. On Windows, each variable name appears once in the command's environment, regardless of case.

Agent Tower adds these variables to each run's environment:

| Variable | Value |
| --- | --- |
| `AGENT_TOWER_TASK_ID` | The task's 12-character ID |
| `AGENT_TOWER_TASK_NUMBER` | The task's number, such as `4` |
| `AGENT_TOWER_TASK_NAME` | The task's name |
| `AGENT_TOWER_RUN_ID` | The run's ID |
| `AGENT_TOWER_SLOT` | The scheduled time for this run as an ISO 8601 timestamp in UTC, such as `2026-12-28T09:00:00.000Z` |
| `AGENT_TOWER_CATCH_UP` | `1` if the run makes up for a missed time, otherwise `0` |
| `AGENT_TOWER_LOG` | The path to the run's log file |

Before each run, Agent Tower records a fingerprint of the files your command line names. This includes the program for each command and any existing file named by another word on the command line. If a program name has no folder, Agent Tower looks it up using `PATH` and, on Windows, `PATHEXT`. It resolves relative paths from the task's folder.

Agent Tower hashes files up to 16 MB with SHA-256. For larger files, it records the size and change time. If the fingerprint differs from the previous run's, the run's entry says `The files its command uses changed since the run before.` A change does not stop the run. The fingerprint does not cover files the command reaches in other ways, such as through a variable.

## Time limit and stopping

**Time limit** counts the time your command runs. Once a second, Agent Tower adds the time since the last count, up to 2 seconds per count. On Linux, macOS and Windows, time while your machine sleeps does not count. When the count reaches the limit, Agent Tower stops the command and records `Timed out` as the result.

A run ends when the shell running your command exits. Agent Tower then reads any remaining output for up to 5 more seconds.

Like `cron`, Agent Tower leaves background processes running when the shell exits. These include processes your command starts with `nohup` and `&` on Linux or macOS, or with `start` on Windows. Agent Tower checks the command's process group only on Linux and macOS; if it finds any processes still running after the shell exits, the run's entry says `Processes it started in the background were still running when it ended.`

On Linux and macOS, the shell running your command leads its own process group. To stop the command, Agent Tower sends `SIGTERM` to the group. If any process in the group is still running 10 seconds later, Agent Tower sends `SIGKILL` to the group.

On Windows, Agent Tower uses `taskkill /T /F` from the Windows system folder (`%SystemRoot%\System32`) to stop the shell and the processes still under it. A process whose parent has already exited is no longer under the shell and keeps running.

When you stop a run, its entry says `Stopped` followed by the reason.

| What you do | Reason |
| --- | --- |
| Choose **Stop** on the task's row in the **Scheduled tasks** view. The button appears while the command runs. | `you stopped it` |
| Choose **Delete** while the command runs. | `the task was deleted` |
| [Turn off `agentTower.chat.scheduledCommands`](#turn-command-tasks-off). | `command tasks were turned off` |
| Choose **Stop Background Conversations**. | `the background process was stopped` |
| Uninstall Agent Tower. It asks each running command to stop. | `Agent Tower was uninstalled` |

If you choose **Delete** while the command runs, the dialog says `Its command is running now; deleting the task stops it.` Agent Tower waits up to 20 seconds for the command to end before deleting the task.

With **Stop Background Conversations**, Agent Tower asks the running commands to stop. It waits up to 20 seconds for them to end before stopping the background process. In a window running an earlier build of Agent Tower, **Stop Background Conversations** stops the background process without stopping the commands.

A `Stopped` run does not count as a failure. You get no warning, and the run does not count toward [pausing the task](#results-warnings-and-pauses).

When you point to **Pause**, the note says that pausing lets a running command continue until it ends. The task does not run at its next scheduled times while paused.

## When the background process restarts

The background process keeps running while your command runs, even with no VS Code window open. Each run has its own keeper, a small process that starts the command, writes its output to the log and records how it ends.

If the background process stops without asking commands to stop, the keeper and your command continue running. This can happen if the background process crashes or a newer build of Agent Tower takes over.

The next background process finds any command still running, takes over its run and records the result when the command ends. If the command ended while no background process was running, the new background process records the result when it starts.

If the keeper exits without recording the end, for example because it was killed, the run's result is `Result unknown`. The reason is `the process that ran its command stopped before it recorded the end; processes it started may be left`.

If the keeper goes 3 minutes without reporting while the background process is watching it, the background process stops the keeper and records `Timed out`.

## Output and logs

Your command's standard output and standard error go to the same log file. The keeper writes each piece as it arrives, so the two streams can interleave. When a program writes depends on its own buffering.

Each run's log is `~/.agent-tower/schedules/tasks/<task id>.runs/<scheduled time>-<n>.log`. On Linux and macOS, Agent Tower creates the log file with permissions that let only your user account read it. On Windows, the log file inherits the permissions of `~\.agent-tower`. Your command gets the path in [`AGENT_TOWER_LOG`](#where-the-command-runs).

Choose **Open Log** on a run in the run list or in the **Show All Runs** tab to open its log in an editor tab. On the task's row, **Open Log** opens the log for the latest run that has one. If a run's log was deleted, its entry says `The log was deleted`.

A log keeps at most 10 MB of a run's output. If your command writes more, the log keeps the first 8 MB and about 2 MB from the end. A line between the two parts gives the number of bytes left out, for example `[Agent Tower: 1048576 bytes of output were left out here]`.

Agent Tower writes the output bytes to the log without decoding them or removing terminal control sequences. A key, token or password your command prints stays in the log.

The run list shows the last 5 lines of output in a fixed-width font, up to 300 characters in all. Agent Tower decodes the text for the list one line at a time. It uses little-endian UTF-16 if the output is in that encoding and UTF-8 otherwise. On Windows, if a line is not valid UTF-8, Agent Tower tries the console's code page and then the system's ANSI code page. If a program uses another encoding, the list may show the wrong characters.

Agent Tower removes terminal control sequences, such as colors and cursor moves, from the text in the run list. If a progress bar writes over a line, you see its last state. As with a reply, Agent Tower replaces anything that looks like a key, token or password with `[redacted]`.

A task keeps logs for its latest 200 runs, the ones whose [run records have files of their own](scheduled-tasks-runs.md#where-run-records-are-kept). When a run moves to the history, Agent Tower deletes its log. To keep each task's logs under 256 MB in total, Agent Tower deletes the oldest logs first, skipping the log of any run under way.

Deleting a task deletes its logs. When Agent Tower [automatically removes a one-time task](scheduled-tasks-manage.md#what-a-row-shows) some days after it runs, it also deletes that task's logs.

## Results, warnings and pauses

The **Scheduled tasks** view groups command tasks by the folder their commands run in. Each task's row shows a terminal icon and the first 60 characters of the command, followed by `→ wakes nobody`. Point to the command to see all of it and its folder.

While the command runs, its row has **Stop** and shows the elapsed time, for example `Running for 12 min`. After a run, the row shows the result, how long the command ran and how long ago it ended, as in `Exit 0 · 12 s · 3 min ago`.

| Result on the row and in the run list | Color in the run list | What it means |
| --- | --- | --- |
| `Exit 0` | Green | The command exited with code 0. |
| `Failed: exit code 2` | Red | The command exited with a non-zero code. For codes from 129 to 159 on Linux and macOS, you also see `it may mean it was ended by a signal`. |
| `Program not found: exit code 127` | Red | The shell found no program to run. The exit code is 126 or 127 on Linux and macOS, or 9009 on Windows. |
| `Ended by SIGSEGV` | Red | On Linux and macOS, a signal that Agent Tower did not send ended the shell. The result names the signal. |
| `Timed out` | Red | See [Time limit and stopping](#time-limit-and-stopping). |
| `Could not start` | Red | The reason says whether Agent Tower could not start the shell or could not read the command's environment. See [Where the command runs](#where-the-command-runs). |
| `Stopped` | Yellow | See [Time limit and stopping](#time-limit-and-stopping). |
| `Skipped` or `Skipped 120 times` | Yellow | See [Busy and missed runs](#busy-and-missed-runs). |
| `Result unknown` | Red | See [When the background process restarts](#when-the-background-process-restarts). |

In the run list on the task's row and in the **Show All Runs** tab, each entry shows how long the command ran, the end of its output and **Open Log**. See [Output and logs](#output-and-logs). An entry can also show these lines:

- `Processes it started in the background were still running when it ended.`
- `The files its command uses changed since the run before.`
- `Its log could not be written:` followed by the reason

When a run fails, times out or ends as `Result unknown`, an open VS Code window shows a warning such as `Scheduled task #4 "Nightly build" failed: exit code 2.` If the task's previous run also ended in one of those ways, you see the result on the row without another warning. A `Stopped` run gives no warning.

Skips count toward a warning when the previous run was still running or a run waited more than 30 minutes for its turn. You get one warning on the third skip in a row for that task, for example `Scheduled task #4 "Nightly build" has not run 3 times in a row: the run before it is still running.`

Only one window shows each warning. Choose **Show Runs** in the warning to open the **Scheduled tasks** view with the task's runs shown. If the run has a log, you can also choose **Open Log**.

If no window is open, the next window you open reports the runs in the notification described in [When a window opens again](scheduled-tasks-closed.md#when-a-window-opens-again). If a window already warned you about a failure, that run counts toward the total in the notification but not toward the number that did not succeed.

A script can return a non-zero exit code as its answer to a check. A non-zero exit result such as `Failed: exit code 2` does not pause the task, so the check can run again on schedule.

The task pauses if one of these failures happens three runs in a row:

| Result | The row says `Paused:` and |
| --- | --- |
| `Timed out` | `it timed out three times in a row` |
| `Program not found` | `it failed three times in a row (its command's program was not found)` |
| `Ended by` the same signal, for example `SIGSEGV` | `its command was ended by SIGSEGV three times in a row` (with that signal's name) |
| `Could not start` because the shell could not start | `it failed three times in a row (its command could not start)` |
| `Could not start` because Agent Tower could not read the environment on Linux or macOS | `it failed three times in a row (the login shell's environment could not be read)` |
| `Could not start` because Agent Tower could not read the environment on Windows | `it failed three times in a row (your user and system environment could not be read from the registry)` |

An exit code from the command, whether 0 or non-zero, resets the count. `Stopped` and `Result unknown` leave the count as it is. Choose **Resume** to let the task run again with the count at zero.

Like a task that sends a prompt, a command task pauses at once, before a run, if its folder moved or changed or VS Code no longer trusts it. See [When a task pauses itself](scheduled-tasks-runs.md#when-a-task-pauses-itself).

## Busy and missed runs

Up to three commands can run at once across all tasks. Runs that send prompts have a separate limit of three, and a command does not take a conversation's turn. If a command run waits more than 30 minutes for its turn, its result is `Skipped` with the reason `it waited over 30 minutes for its turn`.

If a task is due while its previous run is still running, Agent Tower skips that time without queuing another run. The reason is `the run before it was still running`.

Skips in a row share one entry with a count and a time range. For example, `Skipped 120 times` can have the line `From Sat, Dec 19, 06:01 PST to Sat, Dec 19, 08:00 PST.` If you schedule a task every minute, the skips during a long run take up one of its latest 200 run records.

[**Catch up on a missed time**](scheduled-tasks-runs.md#missed-times) and [**Run now**](scheduled-tasks-manage.md#run-pause-edit-and-delete) work as they do for other scheduled tasks. In a run that catches up, `AGENT_TOWER_CATCH_UP` is `1`. **Run now** is greyed out while the command runs.

A one-time command task finishes after its one run, whatever the result. Agent Tower [deletes the task](scheduled-tasks-manage.md#what-a-row-shows) and its logs some days later.

## Turn command tasks off

The user setting `agentTower.chat.scheduledCommands` is on by default. If you turn it off, the task form no longer offers **Type**. Agent Tower stops any scheduled commands already running, with the reason `command tasks were turned off`.

Command tasks stay in the **Scheduled tasks** view, where you can still delete them. They do not run on schedule, and you cannot run, edit, pause or resume them. Each row says `It runs a command, which runs only while agentTower.chat.scheduledCommands is on`.

Turn the setting back on to let the tasks run at their next scheduled times.

If the background process comes from an earlier build of Agent Tower, it lists command tasks without running or changing them. Their rows say `A newer Agent Tower made this task; update Agent Tower to change it`.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [Manage scheduled tasks](scheduled-tasks-manage.md)
- [How scheduled tasks run](scheduled-tasks-runs.md)
- [Run tasks while VS Code is closed](scheduled-tasks-closed.md)
- [Known limits](known-limits.md#scheduled-tasks)
- [Uninstall](uninstall.md)
