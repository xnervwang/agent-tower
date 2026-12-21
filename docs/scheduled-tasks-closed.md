# Run tasks while VS Code is closed

Your scheduled tasks can run with no VS Code window open. Agent Tower's [background host](background.md) keeps running, and your system can start it again if it stops.

**Run while VS Code is closed** is on by default for each task, unless the conversation's agent cannot continue a conversation while no VS Code window is open: then the option stays off, and the host does not keep running for the task.

While an active, approved task has this option on, the background host keeps running after you close the last VS Code window. It would otherwise stop after 10 minutes idle. If you turn the option off for a task, it runs only while the host is already running, as it is when a VS Code window is open.

## Allow the background host to start by itself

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

## With no window open

If no VS Code window connects within 30 seconds after the background host starts, the host loads the agents itself. It uses the settings from the last window that set up the host. Each time a window sets up the host, Agent Tower saves those settings under `~/.agent-tower/run/<machine name>/engines-config/`.

On Linux and macOS, Agent Tower reads the environment from the login shell named in your account settings, regardless of the value of `$SHELL`. It starts that shell once as an interactive login shell and waits up to 15 seconds. Your startup files run as they do when you open a terminal. If Agent Tower cannot read the environment, runs fail with `the login shell's environment could not be read`. On Windows, the host uses its own environment.

Agent Tower saves only channel environment variables that select a provider, region, endpoint, model, proxy, certificate bundle or configuration folder. Examples include `CLAUDE_CODE_USE_BEDROCK`, `AWS_PROFILE`, `AWS_REGION`, `ANTHROPIC_BASE_URL`, `HTTPS_PROXY`, `NODE_EXTRA_CA_CERTS`, `CLAUDE_CONFIG_DIR` and `CODEX_HOME`.

Agent Tower excludes any variable whose name contains `KEY`, `TOKEN`, `SECRET`, `PASSWORD`, `CREDENTIAL` or `AUTH`. It also excludes OpenCode's environment, which holds the key you stored with **Set Amazon Bedrock API Key**.

If an agent needs an excluded value and cannot find it in the environment, its runs fail with `with no VS Code window, the agent lacks part of its settings`. The error names the missing setting. Put the value in your login shell's startup files or keep a window open. The first window that connects gives the host its own settings, which replace the saved settings.

## When a window opens again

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

If a scheduled time passes before the host starts, such as while the machine is off or waiting at the login screen, the rules in [Missed times](scheduled-tasks-runs.md#missed-times) apply. At most, the latest missed time runs once.

The launcher records what it does in `~/.agent-tower/run/<machine name>/launcher.log`. If it cannot start the host because it finds no Agent Tower build to start, the build is gone, or Node.js is missing, you see the reason in the next window you open.

### Turn it off

Choose **Only While VS Code Is Open** when asked or **Only While Open** at the top of the **Scheduled tasks** view, or turn off **Run while VS Code is closed** for each task. Agent Tower removes the entry as soon as you pause or delete the last task that needs it, turn off that task's option, or turn off `agentTower.chat.scheduledTasks`. On Linux, Agent Tower changes only its own two lines in your crontab.

You can also turn off the entry in **System Settings > General > Login Items & Extensions** on macOS (**Login Items** on earlier releases), where it is listed as **sh**, or disable the task in **Task Scheduler** on Windows. The line at the top of the **Scheduled tasks** view turns red and says that tasks run only while VS Code is open because the entry is off. Agent Tower leaves it off.

Uninstalling the last copy of Agent Tower removes the entry (see [Uninstall](uninstall.md)). If the launcher finds no copy of Agent Tower installed in any editor on the machine, it removes both its entry and itself.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [How scheduled tasks run](scheduled-tasks-runs.md)
- [Conversations in the background](background.md)
- [Known limits](known-limits.md#scheduled-tasks)
- [Uninstall](uninstall.md)
