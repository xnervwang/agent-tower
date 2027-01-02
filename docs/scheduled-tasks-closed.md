# Run tasks while VS Code is closed

Agent Tower's [background process](background.md) can keep running after you close the last VS Code window and run your scheduled tasks. Your system can start it again if it stops.

**Run while VS Code is closed** is on by default for each task. If a task sends a prompt and its agent needs a VS Code window to continue the conversation, as Antigravity does, the option is off and greyed out in the **Scheduled tasks** form. The task does not keep the background process running. [Tasks that run a command](scheduled-tasks-commands.md) do not need an agent, so you can enable the option for them.

As long as a task with this option on is active and approved, the background process keeps running after you close the last VS Code window. It would otherwise stop after 10 minutes idle. If you turn the option off for a task, that task runs only when the background process is up for another reason, such as an open VS Code window.

## Allow the background process to start by itself

The first time you have an active task set to run while VS Code is closed, Agent Tower asks to add an entry that lets your system start the background process. See [When each system runs tasks](#when-each-system-runs-tasks) for the entry your system uses.

On Linux, the question reads: `Scheduled tasks can run while VS Code is closed. For that, Agent Tower adds two lines to your crontab that start its background process when the machine starts and every minute; they go once no task needs them or Agent Tower is uninstalled. Without them, tasks run only while VS Code is open.`

The question names the LaunchAgent on macOS or the scheduled task on Windows. It explains that once you log in to macOS or sign in to Windows, tasks can run with or without VS Code open.

Choose **Allow** to add the entry, or **Only While VS Code Is Open** to leave it out. Either way, Agent Tower saves your task, remembers your answer and does not ask again. If you dismiss the question, Agent Tower saves your task without recording an answer and won't ask again in that window.

### The Run While Closed button

The top row of the **Scheduled tasks** view has **New Task**, **Pause All**, **Resume All** and **Run While Closed** (if you use VS Code in Chinese, only the last label changes: **关闭时也运行** in Simplified Chinese or **關閉時也執行** in Traditional Chinese). In a narrow view, the row can wrap onto a second line.

**Run While Closed** is for the whole machine, while each task's **Run while VS Code is closed** option is for that task alone. **Run While Closed** is pressed when you allow your system to start Agent Tower's background process. If you dismiss the question, the button is not pressed. Turn the button on to add the entry, as **Allow** does, or off to remove it, as **Only While VS Code Is Open** does. The pressed button has highlighted colours and a check mark before its label.

Point at **Run While Closed** to see whether it is on and how your system starts the background process, as listed in [When each system runs tasks](#when-each-system-runs-tasks). In a narrow view, a window-with-gears icon replaces the button's label, with the check mark before the icon while the button is pressed. Point at the icon to see the same hover text.

A red line with **Try Again** appears under the top row only when a task needs the entry and the entry is not working. While you see that line, **Run While Closed** stays pressed to show your choice, and its hover text ends with `Allowed, but not working now: tasks run only while VS Code is open, for the reason on the line under this row.`

| What happened | The line says | To change it |
| --- | --- | --- |
| Agent Tower could not add the entry | `Tasks run only while VS Code is open: the entry that starts the background process could not be written`, followed by the reason. The line says `because a folder is in the way at <path>` or reports a file blocking a folder on the path, lack of permission to write the file, a read-only disk or a full disk. For these problems, point at the line to see the system's error message; for other problems, the line shows it directly. | Address the problem, then choose **Try Again** |
| You turned the entry off in **Login Items** on macOS or in **Task Scheduler** on Windows | `Tasks run only while VS Code is open:`, followed by which entry is off | Agent Tower leaves it off. Turn it back on there, then choose **Try Again** |

## With no window open

If no VS Code window connects within 30 seconds after the background process starts, it loads the agents itself. Each time a window sets up the background process, Agent Tower saves that window's settings under `~/.agent-tower/run/<machine name>/engines-config/`. With no window connected, the background process uses the most recent copy.

On Linux and macOS, Agent Tower reads the environment from the login shell named in your account settings, regardless of the value of `$SHELL`. It starts that shell once as an interactive login shell and waits up to 15 seconds. Your startup files run as they do when you open a terminal. If Agent Tower cannot read the environment, runs fail with `the login shell's environment could not be read`. On Windows, the background process uses its own environment.

### Saved environment variables

Agent Tower saves only channel environment variables that select a provider, region, endpoint, model, proxy, certificate bundle or configuration folder. Examples include `CLAUDE_CODE_USE_BEDROCK`, `AWS_PROFILE`, `AWS_REGION`, `ANTHROPIC_BASE_URL`, `HTTPS_PROXY`, `NODE_EXTRA_CA_CERTS`, `CLAUDE_CONFIG_DIR` and `CODEX_HOME`.

It excludes any variable whose name contains `KEY`, `TOKEN`, `SECRET`, `PASSWORD`, `CREDENTIAL` or `AUTH`. It also excludes OpenCode's environment, which holds the key you stored with **Set Amazon Bedrock API Key**.

For a task that sends a prompt, a run fails when the agent needs an excluded value that the environment does not supply. The error, `with no VS Code window, the agent lacks part of its settings`, names the missing setting. On Linux and macOS, you can put the value in your login shell's startup files; it reaches your tasks once the background process restarts. Or keep a window open. The first window that connects gives the background process its own settings, which replace the saved settings.

A task that runs a command does not use these saved settings. If no window has the task's folder open, the command gets its environment from your login shell on Linux and macOS. On Windows, it gets the user and system environment variables stored in the registry instead. See [Where the command runs](scheduled-tasks-commands.md#where-the-command-runs).

## When a window opens again

Agent Tower uses the next window you open to notify you of unsuccessful runs you haven't seen and tasks that paused themselves. For example: `While you were away, scheduled tasks ran 4 times and 1 did not succeed (#2 "Nightly build"). #3 "Morning triage" paused itself.` After a count of unsuccessful runs or of undelivered results for conversations woken by command tasks, the notification lists each task once in parentheses only if the count covers three or fewer tasks. The notification names a single task that paused itself and gives only a count if two or more did. **Show Scheduled Tasks** in the notification opens the view.

Once you get a notification about a result or pause, Agent Tower doesn't report it again. If the launcher (see [What the launcher does](#what-the-launcher-does)) could not start the background process while VS Code was closed, the same notification tells you what went wrong.

## When each system runs tasks

On Linux, tasks can run from the moment the machine starts, before anyone logs in. On macOS and Windows, they can run once you log in. Running tasks before login on macOS or Windows requires a system service that an administrator installs. Agent Tower does not install one.

| System | The entry | It runs the launcher |
| --- | --- | --- |
| Linux | Two lines in your crontab, ending in `# agent-tower autostart <id>` | When the machine starts, and every minute |
| macOS | The LaunchAgent `~/Library/LaunchAgents/io.github.xnervwang.agent-tower.autostart.<id>.plist` | When you log in, and every minute |
| Windows | The scheduled task `AgentTower-autostart-<id>` of your user, in the root folder of Task Scheduler | When you sign in, and every 5 minutes |

Agent Tower derives the 16 hexadecimal characters in `<id>` from its data folder path (`~/.agent-tower`), so you get a different `<id>` and separate autostart entries for another data folder on the same machine, such as a test folder.

On macOS, the system asks before a program uses the files in your Documents, Desktop or Downloads folder or in iCloud Drive. If a task's folder is in one of these locations and the task runs with VS Code closed, macOS may ask for permission to access the folder. The request names the program that runs the background process, such as node. Choose **Allow**.

If you choose **Don't Allow**, or leave the request unanswered until the agent's start times out, the run fails with `macOS may be waiting for you to allow access to its folder, or access to it was not allowed`. For tasks with folders in these locations, the form explains the permission request under **Run while VS Code is closed**. To change your answer later, go to **System Settings > Privacy & Security**.

### What the launcher does

On Linux and macOS, the entry starts Agent Tower's launcher at `~/.agent-tower/bin/start-host`. On Windows, it starts `~\.agent-tower\bin\start-host.ps1` with Windows PowerShell. Before creating the Windows scheduled task, Agent Tower tries the launcher once. If a policy blocks PowerShell from running the launcher, Agent Tower does not create the task and shows why in the red line under the top row of the **Scheduled tasks** view.

The launcher does nothing while the background process is running. If the background process stops, the launcher starts it again within a minute on Linux and macOS or within 5 minutes on Windows. After you choose **Agent Tower: Stop Background Conversations**, the launcher won't restart the background process until a window uses it again.

If a task's scheduled time passes before the background process starts, such as while the machine is off or waiting at the login screen, the rules in [Missed times](scheduled-tasks-runs.md#missed-times) apply.

The launcher records what it does in `~/.agent-tower/run/<machine name>/launcher.log`. The launcher cannot start the background process if it finds no Agent Tower build, the build it would use is gone, or Node.js is missing. The next window you open shows the reason.

### Turn it off

When Agent Tower asks, choose **Only While VS Code Is Open**. You can also remove the entry by switching off **Run While Closed** at the top of the **Scheduled tasks** view. To turn it off task by task, disable **Run while VS Code is closed**. Agent Tower removes the entry as soon as you pause or delete the last task that needs it or disable **Run while VS Code is closed** for that task. Turning off the setting `agentTower.chat.scheduledTasks` also removes the entry immediately. On Linux, Agent Tower changes only its own two lines in your crontab.

You can also turn off the entry in **System Settings > General > Login Items & Extensions** on macOS (**Login Items** on earlier releases), where it is listed as **sh**, or disable the task in **Task Scheduler** on Windows. Agent Tower leaves the entry disabled. If a task needs the entry, the red line in the **Scheduled tasks** view tells you which entry is off. Turn it back on where you turned it off, then choose **Try Again**.

Uninstalling the last copy of Agent Tower removes the entry (see [Uninstall](uninstall.md)).

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [How scheduled tasks run](scheduled-tasks-runs.md)
- [Conversations in the background](background.md)
- [Known limits](known-limits.md#scheduled-tasks)
- [Uninstall](uninstall.md)
