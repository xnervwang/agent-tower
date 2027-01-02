# Uninstall

Uninstalling Agent Tower leaves your plans, your settings and several of its folders on the machine. When VS Code removes Agent Tower, it runs Agent Tower's uninstall script itself; you don't run the script. If an installed extension depends on Agent Tower, uninstall that one first; VS Code does not uninstall Agent Tower while that extension is installed.

## Before you uninstall

If you let Agent Tower raise [VS Code's request limit](request-limit.md), run **Agent Tower: Put Back VS Code's Request Limit** from the **Command Palette**. The uninstall script cannot restore the limit: in a remote window, the script runs on the remote machine where Agent Tower is installed, but the limit is in VS Code on your own computer.

If you changed `agentTower.chat.codex.skillsListBudget` or `agentTower.chat.codex.disabledSkills`, put them back to their defaults while a Codex conversation is open in Agent Tower, so that it takes their entries out of Codex's `config.toml`.

Run **Clear Amazon Bedrock API Key** if you stored a Bedrock API key with **Set Amazon Bedrock API Key**. Uninstalling removes both commands but leaves the key in VS Code's secret storage on your computer, where a reinstalled Agent Tower finds it again.

With `agentTower.chat.runInBackground` on (the default), your conversations run in a background process that uses its own copy of Agent Tower. It keeps running after you uninstall until you reload every window that had Agent Tower; then it stops, together with the OpenCode process it runs and anything your conversations were still doing. To stop it before you uninstall, run **Stop Background Conversations**, which stops any running scheduled commands first.

When you uninstall, Agent Tower asks each scheduled command still running to stop. The next time an Agent Tower background process runs, it marks the run of each of those commands `Stopped`, with `Agent Tower was uninstalled` as the reason. See [Time limit and stopping](scheduled-tasks-commands.md#time-limit-and-stopping).

## Uninstall it

The uninstall script removes the work plan plugins from Claude Code, Codex and Antigravity. It leaves OpenCode and `~/.agent-tower-chat/` alone.

1. Uninstall Agent Tower in the **Extensions** view, or run `code --uninstall-extension xnervwang.agent-tower`. With Remote-SSH, uninstall it from a window connected to the remote machine.
2. Reload each window that still runs Agent Tower; until then, it keeps the extension running and writing to its data folders.

If no other editor on the machine still has Agent Tower, the uninstall script also removes the system entry that starts the background process for [scheduled tasks](scheduled-tasks-closed.md#when-each-system-runs-tasks). It removes the two crontab lines on Linux, the LaunchAgent on macOS or the scheduled task on Windows, along with the launcher in `~/.agent-tower/bin/` that the entry runs.

If the uninstall script cannot remove the entry, the launcher checks, the next time the system runs it, whether any editor still has Agent Tower installed. If none does, the launcher removes the entry and itself. Your scheduled tasks and their run records stay in `~/.agent-tower/schedules/`. If a task runs a command, its logs stay there next to its run records.

### Uninstall with no VS Code window open

Running `code --uninstall-extension xnervwang.agent-tower` with no VS Code window open removes Agent Tower from the default profile's list of installed extensions on Linux, macOS and Windows, but leaves Agent Tower's folder in the extensions folder without running the uninstall script. VS Code deletes Agent Tower's folder and runs the uninstall script during the first or second startup after the command.

The background process and the launcher in `~/.agent-tower/bin/` check the default profile's list, which VS Code keeps in the extensions folder, and the lists of your other profiles in its user data folder. They can find the lists when VS Code, VS Code Insiders, Cursor or the VS Code Server uses its default extensions and user data folders. For VS Code, the default extensions folder is `~/.vscode/extensions`. If none of the lists names Agent Tower's folder, they treat Agent Tower as uninstalled.

Even if you leave VS Code closed, the background process stops running your scheduled tasks within about a minute, and the system entry and the launcher are removed within about a minute on Linux and macOS or 5 minutes on Windows.

#### With portable VS Code or other folders

If you use portable VS Code, or start VS Code with `--extensions-dir` or `--user-data-dir`, Agent Tower cannot find the lists and counts its folder as installed until you next start VS Code. The system entry stays and the background process keeps running your scheduled tasks.

Within a few seconds of startup, VS Code marks Agent Tower's folder for removal. The same time limits described above for stopping scheduled tasks and removing the system entry and launcher apply from that point, even if you close VS Code again.

## What stays on disk

| Where | What is in it |
| --- | --- |
| `~/.agent-work-plan/session-list/` | The Conversations sidebar's records for each project: groups, archive marks, pins, title colours, read marks, and which conversations are temporary |
| `~/.agent-work-plan/attention/`, `open/` | What VS Code windows tell each other; entries go after about ten minutes |
| `~/.agent-work-plan/answers/` | The answers on their way from one VS Code window to another; entries go after about an hour |
| `~/.agent-work-plan/answer-log/` | The answers you sent from **Answer**, one file each, with what became of them, and a file for each one you then sent from a conversation's input box, kept for up to 30 days (see [Your answers](conversations-panel.md#your-answers)) |
| `~/.agent-work-plan/messages/` | The requests a conversation's work plan plugin writes to message another conversation, kept for about ten minutes |
| `~/.agent-work-plan/asked/` | Small marker files, one for each VS Code build asked about the request limit |
| `~/.agent-work-plan/supervisors/` | The [supervisors](supervisor.md): who manages whom, their requests in flight and what each was told |
| `~/.agent-work-plan/python/` (Windows only) | Earlier versions of Agent Tower downloaded Python here for work plans. Once you've restarted VS Code after the update and all conversations started before the update have ended, nothing uses this folder and you can delete it. |
| `~/.agent-tower-chat/` (or the folder `AGENT_TOWER_CHAT_HOME` names) | The chat pages' files: the OpenCode work plan plugin and its plans, OpenCode's model list and conversation records, and the locks and window records that keep a conversation open in one window |
| `~/.gemini/plugins/data/agent-work-plan-agent-tower/` | The work plans of Antigravity conversations; removing the plugin leaves them |
| `~/.agent-tower-chat/scratch/` | Images and other files the model saved for each OpenCode conversation |
| `~/.agent-tower-chat/opencode/2.4.1/` | OpenCode 2.4.1, downloaded by Agent Tower or copied from an extension that Agent Tower replaces ([Install OpenCode](opencode.md#install-opencode)) |
| `~/.agent-tower/` | The background process: copies of its scripts and of Node.js, its log, and while it runs its socket and state. Stop it first with **Stop Background Conversations** |
| `~/.agent-tower/marketplace/` | Agent Tower's work plan plugins for Claude Code and Codex. The script normally deletes `claude/` in it when you uninstall the last copy of Agent Tower: [The work plan plugin in Claude Code](#the-work-plan-plugin-in-claude-code) |
| `~/.agent-tower/backup/plans-<time>/claude/` | The Claude Code work plan plugin's plans, backed up there before the plugin is removed from Claude Code |
| `~/.agent-tower/engines/claude/` | What Agent Tower keeps for Claude Code conversations on this machine: the conversations you started or sent a message to in Agent Tower, with each one's model and effort, the `claude --bg` sessions each one started and the figures under its replies |
| `~/.agent-tower/switchover.json` | Agent Tower's record of its copy from the extensions it replaces on this machine, with the time of the copy and your answer about uninstalling them: [Coming from another extension](migrate.md) |
| `~/.agent-tower-migration/<time>/` | The backup made before each copy of those extensions' data: the folders as they were, with `manifest.json` (each file's size and sha256), `gather.json` and `report.txt` |
| Claude Code's folder (`CLAUDE_CONFIG_DIR`, or `~/.claude`) | The work plan plugin's registration and plans, when the script leaves them: [The work plan plugin in Claude Code](#the-work-plan-plugin-in-claude-code). Also `scratch/<project>/<session id>/`, the images and files the model saved for each Claude Code conversation |
| Claude Code's transcripts | Agent Tower sets a later modification time on the transcripts the Conversations sidebar keeps, so that Claude Code's cleanup does not delete them. After you uninstall, Claude Code deletes them once they reach its cleanup age again |
| `$CODEX_HOME/plugins/data/agent-work-plan-agent-tower/` (`~/.codex` when `CODEX_HOME` is not set) | The Codex work plan plugin's plans, if another copy of Agent Tower is still installed or the plugin could not be removed from Codex. [Remove what is left](#remove-what-is-left) lists the Codex entries that stay with them |
| `$CODEX_HOME/agent-work-plan-plans-<time>/` | The Codex plans, one set of files per conversation named by its thread ID, with `WHAT-THIS-IS.txt`. The uninstall script copies them here before it removes the plugin from Codex. A reinstalled Agent Tower copies them back, unless its plans folder already has a plan for that conversation |
| `$CODEX_HOME/scratch/<folder>/<session id>/` | Images and other files the model saved for each Codex conversation |
| `~/.agent-tower/engines/codex/` | What Agent Tower keeps for Codex conversations in every window and VS Code profile on this machine: the approval mode and memory switches you last picked for new conversations, the conversations you haven't sent a message to yet, which conversations each window holds, which queued messages you paused by stopping a turn, and the context windows Codex reported |
| `~/.agent-tower/schedules/` | Your [scheduled tasks](scheduled-tasks.md): each task, its state and the records of its latest 200 runs, whether scheduled tasks are on, which folders each window found trusted in VS Code, and the requests models sent to list, make, change or stop their tasks |
| `~/.agent-tower/run/<machine name>/engines-config/` | The agent settings a window last gave the background process for each folder, without keys or tokens. The background process loads those saved settings when no window is open: [With no window open](scheduled-tasks-closed.md#with-no-window-open) |
| `~/.agent-tower/run/<machine name>/launcher.log` | What the launcher that starts the background process for scheduled tasks did |
| `$CODEX_HOME/config.toml` | `skills.max_context_tokens` and the `[[skills.config]]` entries that `agentTower.chat.codex.skillsListBudget` and `agentTower.chat.codex.disabledSkills` wrote. Put both settings back to their defaults before you uninstall, as [Before you uninstall](#before-you-uninstall) says |
| VS Code's `service-worker.js` | The raised request limit, until the next VS Code update or until you put it back |
| Your settings | [What stays in your settings and in VS Code](#what-stays-in-your-settings-and-in-vs-code) |

VS Code removes Agent Tower's own storage folder, which holds the conversation list icons and the records of interrupted turns and unsent messages, when it removes the extension.

Temporary and archived conversations stay in their agent's storage, since Agent Tower is no longer there to delete them.

### The work plan plugin in Claude Code

The `agent-work-plan@agent-tower` plugin stores the plans for your Claude Code conversations. The uninstall script uses the folder named by `CLAUDE_CONFIG_DIR` in VS Code's environment, or `~/.claude` if the variable is unset. In that folder, Claude Code registers the plugin in `plugins/installed_plugins.json`, `plugins/known_marketplaces.json`, and the `enabledPlugins` and `extraKnownMarketplaces` entries in `settings.json`. The plans are in `plugins/data/agent-work-plan-agent-tower/`.

If another editor on the machine still has Agent Tower, the script leaves the registration and plans in place. Claude Code continues to load the plugin from `~/.agent-tower/marketplace/claude/`. When you uninstall the last copy of Agent Tower, the script normally backs up the plans, unregisters the plugin and its marketplace in Claude Code, and deletes `~/.agent-tower/marketplace/claude/`. The plugin no longer appears in `claude plugin list`.

The registration and plans stay if the script cannot find `claude`, copy the plans, or write a Claude Code file it needs to change. It deletes `~/.agent-tower/marketplace/claude/`, so Claude Code no longer loads the plugin.

If the script runs `claude plugin uninstall` and `claude plugin marketplace remove` but the plugin or marketplace is still registered, the script keeps `~/.agent-tower/marketplace/claude/`.

If a Claude Code [channel](claude.md) uses a different `CLAUDE_CONFIG_DIR`, its registration and plans stay in that folder. The channel shares the marketplace folder and loses the plugin with it.

## What stays in OpenCode

Agent Tower's plugin, permission rules and environment apply only to the OpenCode processes it starts; it writes nothing to OpenCode's configuration files or plugin folders.

Your conversations stay in OpenCode's database with their titles, forks and rewinds from Agent Tower. You can continue the conversations in OpenCode's terminal interface or delete them there. Their plan and scratch files are in `~/.agent-tower-chat/` until you delete that folder.

If you used **Connect a Model Provider**, you are still signed in to that provider in OpenCode. Run `opencode auth logout` to sign out.

## What stays in your settings and in VS Code

Uninstalling leaves the `agentTower.*` entries in your `settings.json`. These controls save their values in your user settings.

| Control | Setting |
| --- | --- |
| **Choose Model for New Conversations** | `agentTower.chat.claudeNewConversationModel`, `agentTower.chat.codexNewConversationModel`, `agentTower.chat.antigravityNewConversationModel`, `agentTower.chat.openCodeNewConversationModel` |
| **Set as default for new conversations** in a chat page's model menu | the two settings of the page's agent, such as `agentTower.chat.codexNewConversationModel` and `agentTower.chat.codexNewConversationEffort` |
| **Toggle Focus View** | `agentTower.chat.focusView` |
| The note button in a chat page's toolbar | `agentTower.chat.chime` |
| **Switch to Custom** | `agentTower.tokenMode` |
| The **New ... Conversation** commands, **Open the Chat Sidebar** | `agentTower.chat.preferredLocation` |
| The request limit question's answers | `agentTower.webviewRequestLimit` |
| A Codex chat page's follow-up queue choice, and the General section of Codex Settings | `agentTower.chat.codex.followUpQueueMode` and other `agentTower.chat.codex.*` settings |

The `agentTower.chat.opencode.*` and `agentTower.chat.bedrock.*` settings and the channel settings for Claude Code and Codex apply to one machine. In a Remote-SSH window, you may find them in the remote machine's settings instead of your user settings.

In Agent Tower's state, VS Code also keeps your time zone, whether chimes play, and which conversations you set to edit automatically.

## What comes back on its own

If another VS Code installation uses the same home folder and has Agent Tower installed, it creates `~/.agent-tower-chat/` again. This can happen with VS Code Insiders or another client connected to the same remote machine.

After you remove the last installation, an OpenCode process that already loaded the plugin stops adding the plan and notes from its next message on.

If you delete `~/.agent-tower-chat/` while Agent Tower is still installed, it copies its plugin and scripts back the next time it starts. Your plans, images and downloaded copy of OpenCode are not restored.

## Remove what is left

On each machine, including remote machines, uninstall Agent Tower and [the extensions it replaces](migrate.md) before you delete `~/.agent-work-plan/`, `~/.agent-tower-chat/` and `~/.agent-tower/`. Deleting these folders removes your OpenCode conversations' plans and images, the backups of Claude Code plans in `~/.agent-tower/backup/`, and the downloaded copy of OpenCode. Claude Code and Codex keep the plans and images of their conversations in their own folders.

If you set `AGENT_TOWER_CHAT_HOME`, replace the `~/.agent-tower-chat` path in the command with the value of `AGENT_TOWER_CHAT_HOME`.

- Linux and macOS: `rm -rf ~/.agent-work-plan ~/.agent-tower-chat ~/.agent-tower`
- Windows (PowerShell): `Remove-Item -Recurse -Force ~\.agent-work-plan, ~\.agent-tower-chat, ~\.agent-tower`

To remove the Claude Code registration if it is still there, run both commands below. They also delete the plans folder, `plugins/data/agent-work-plan-agent-tower/`, so copy it somewhere else first if you want to keep the plans. For a registration in another Claude Code folder, run both with `CLAUDE_CONFIG_DIR` set to that folder.

```
claude plugin uninstall agent-work-plan@agent-tower
claude plugin marketplace remove agent-tower
```

If the uninstall script could not remove the work plan plugin from Codex, open your `CODEX_HOME` folder (`~/.codex` if `CODEX_HOME` is unset). Delete Codex's copy of the plugin in `plugins/cache/agent-tower/agent-work-plan/`. In `config.toml`, remove the `[marketplaces.agent-tower]` and `[plugins."agent-work-plan@agent-tower"]` tables and the `hooks.state` entries whose keys start with `agent-work-plan@agent-tower:`. If you no longer want the plans, also delete `plugins/data/agent-work-plan-agent-tower/` from the `CODEX_HOME` folder.

You can also remove the `agentTower.*` entries from your settings.

## See also

- [VS Code's request limit](request-limit.md)
- [Known limits](known-limits.md)
