# Uninstall

Uninstalling Agent Tower leaves your plans, your settings and several of its folders on the machine. VS Code does not uninstall an extension that another one depends on, so if another installed extension depends on Agent Tower, uninstall that one first.

## Before you uninstall

If you let Agent Tower raise [VS Code's request limit](request-limit.md), run **Agent Tower: Put Back VS Code's Request Limit** from the **Command Palette** before you uninstall. See [Put the limit back](request-limit.md#put-the-limit-back). The uninstall script cannot restore the limit: in a remote window, the script runs on the remote machine where Agent Tower is installed, but the limit is in VS Code on your own computer.

If you changed `agentTower.chat.codex.skillsListBudget` or `agentTower.chat.codex.disabledSkills`, put them back to their defaults while a Codex conversation is open in Agent Tower, so that it takes their entries out of Codex's `config.toml`.

If you stored a Bedrock API key with **Set Amazon Bedrock API Key**, run **Clear Amazon Bedrock API Key** before you uninstall. Uninstalling removes the command but leaves the key in VS Code's secret storage on your computer. If you reinstall Agent Tower, it uses the key again.

With `agentTower.chat.runInBackground` on (the default), your conversations run in a background process that uses its own copy of Agent Tower and keeps running after you uninstall. Run **Stop Background Conversations** before you uninstall to stop both the background process and the OpenCode process it runs. Otherwise, the background process exits only after 10 minutes with no window connected and nothing running in it.

## Uninstall it

The uninstall script only removes the work plan plugins from Claude Code and Codex. It leaves OpenCode and `~/.agent-tower-chat/` alone.

1. Uninstall Agent Tower in the **Extensions** view, or run `code --uninstall-extension xnervwang.agent-tower`. With Remote-SSH, uninstall it from a window connected to the remote machine where Agent Tower is installed.
2. Reload each window that still runs Agent Tower. Until you reload it, the window keeps the extension running and writing to its data folders.

## What stays on disk

| Where | What is in it |
| --- | --- |
| `~/.agent-work-plan/session-list/` | The Conversations sidebar's records for each project: groups, archive marks, pins, title colours, read marks, and which conversations are temporary |
| `~/.agent-work-plan/attention/`, `open/`, `answers/` | What VS Code windows tell each other; entries go after about ten minutes |
| `~/.agent-work-plan/messages/` | The requests a conversation's work plan plugin writes to message another conversation; entries go after about ten minutes |
| `~/.agent-work-plan/asked/` | Small marker files, one for each VS Code build asked about the request limit |
| `~/.agent-work-plan/supervisors/` | The [supervisors](supervisor.md): who manages whom, their requests in flight and what each was told |
| `~/.agent-work-plan/python/` (Windows only) | The Python downloaded for work plans |
| `~/.agent-tower-chat/` (or the folder `AGENT_TOWER_CHAT_HOME` names) | The chat pages' files: the OpenCode work plan plugin and its plans, OpenCode's model list and conversation records, and the locks and window records that keep a conversation open in one window |
| `~/.agent-tower-chat/scratch/` | Images and other files the model saved for each OpenCode conversation |
| `~/.agent-tower-chat/opencode/2.4.1/` | OpenCode 2.4.1, downloaded by Agent Tower or copied from OpenCode Agent Plus ([Install OpenCode](opencode.md#install-opencode)) |
| `~/.agent-tower/` | The background process: copies of its scripts and of Node.js, its log, and while it runs its socket and state. Stop it first with **Stop Background Conversations** |
| `~/.agent-tower/marketplace/` | Agent Tower's work plan plugins for Claude Code and Codex. The script normally deletes `claude/` in it when you uninstall the last copy of Agent Tower: [The work plan plugin in Claude Code](#the-work-plan-plugin-in-claude-code) |
| `~/.agent-tower/backup/plans-<time>/claude/` | The Claude Code work plan plugin's plans, backed up there before the plugin is removed from Claude Code |
| `~/.agent-tower/switchover.json` | What Agent Tower copied from the extensions it replaces on this machine, when, and your answer about uninstalling them: [Coming from another extension](migrate.md) |
| `~/.agent-tower-migration/<time>/` | The backup made before each copy of those extensions' data: the folders as they were, with `manifest.json` (each file's size and sha256), `gather.json` and `report.txt` |
| Claude Code's folder (`CLAUDE_CONFIG_DIR`, or `~/.claude`) | The work plan plugin's registration and plans, when the script leaves them: [The work plan plugin in Claude Code](#the-work-plan-plugin-in-claude-code). Also `scratch/<project>/<session id>/`, the images and files the model saved for each Claude Code conversation |
| Claude Code's transcripts | Agent Tower sets a later modification time on the transcripts the Conversations sidebar keeps, so that Claude Code's cleanup does not delete them. After you uninstall, Claude Code deletes them once they reach its cleanup age again |
| `$CODEX_HOME/plugins/data/agent-work-plan-agent-tower/` (`~/.codex` when `CODEX_HOME` is not set) | The Codex work plan plugin's plans, when the plugin stays in Codex (another copy of Agent Tower is installed, or the removal failed); then its `config.toml` entries and Codex's copy of the plugin stay as well: [Remove what is left](#remove-what-is-left) |
| `$CODEX_HOME/agent-work-plan-plans-<time>/` | The Codex plans, each conversation's files named by its thread ID, with `WHAT-THIS-IS.txt`, copied there before the plugin is removed from Codex as the last copy of Agent Tower is uninstalled. A reinstalled Agent Tower copies each conversation's files back, unless its plans folder already has a plan for it |
| `$CODEX_HOME/scratch/<folder>/<session id>/` | Images and other files the model saved for each Codex conversation |
| `$CODEX_HOME/config.toml` | `skills.max_context_tokens` and the `[[skills.config]]` entries that `agentTower.chat.codex.skillsListBudget` and `agentTower.chat.codex.disabledSkills` wrote: [Before you uninstall](#before-you-uninstall) says how to take them out |
| VS Code's `service-worker.js` | The raised request limit, until the next VS Code update or until you put it back |
| Your settings | The `agentTower.*` entries in your `settings.json`: [What stays in your settings and in VS Code](#what-stays-in-your-settings-and-in-vs-code) |

VS Code removes Agent Tower's own storage folder with the extension. That folder holds the conversation list icons and Agent Tower's records of interrupted turns and unsent messages.

Temporary and archived conversations that are waiting for deletion stay in their agent's storage. Agent Tower no longer deletes them after you uninstall.

### The work plan plugin in Claude Code

The `agent-work-plan@agent-tower` plugin stores the plans for your Claude Code conversations. The uninstall script uses the folder named by `CLAUDE_CONFIG_DIR` in VS Code's environment, or `~/.claude` if the variable is unset. In that folder, Claude Code registers the plugin in `plugins/installed_plugins.json`, `plugins/known_marketplaces.json`, and the `enabledPlugins` and `extraKnownMarketplaces` entries in `settings.json`. The plans are in `plugins/data/agent-work-plan-agent-tower/`.

If another editor on the machine still has Agent Tower, the script leaves the registration and plans in place. Claude Code continues to load the plugin from `~/.agent-tower/marketplace/claude/`. When you uninstall the last copy of Agent Tower, the script normally backs up the plans, unregisters the plugin and its marketplace in Claude Code, and deletes `~/.agent-tower/marketplace/claude/`. The plugin no longer appears in `claude plugin list`.

If the script cannot find `claude`, copy the plans, or write a Claude Code file it needs to change, it leaves the registration and plans in place. It deletes `~/.agent-tower/marketplace/claude/`, so Claude Code no longer loads the plugin.

If the script runs `claude plugin uninstall` and `claude plugin marketplace remove` but the plugin or marketplace is still registered, the script keeps `~/.agent-tower/marketplace/claude/`. Claude Code can still load the plugin from that folder.

If a Claude Code [channel](claude.md) uses a different `CLAUDE_CONFIG_DIR`, its registration and plans stay in that folder. The channel uses the same marketplace folder, so deleting the marketplace folder stops Claude Code from loading the plugin for that channel. To remove a registration that is left, see [Remove what is left](#remove-what-is-left).

## What stays in OpenCode

Agent Tower writes nothing to OpenCode's configuration files or plugin folders. Its plugin, permission rules and environment apply only to the OpenCode processes it starts.

Your conversations stay in OpenCode's database with the titles you set and the forks and rewinds you made in Agent Tower. You can continue the conversations in OpenCode's terminal interface or delete them in OpenCode. Their plan and scratch files stay in `~/.agent-tower-chat/` until you delete that folder.

If you used **Connect a Model Provider**, you stay signed in to that provider in OpenCode. Run `opencode auth logout` to sign out.

## What stays in your settings and in VS Code

Uninstalling leaves the `agentTower.*` entries in your `settings.json`. These controls save their values in your user settings.

| Control | Setting |
| --- | --- |
| **Choose Model for New Conversations** | `agentTower.chat.model` |
| **Toggle Focus View** | `agentTower.chat.focusView` |
| The note button in a chat page's toolbar | `agentTower.chat.chime` |
| **Switch to Custom** | `agentTower.tokenMode` |
| The **New ... Conversation** commands, **Open the Chat Sidebar** | `agentTower.chat.preferredLocation` |
| The request limit question's answers | `agentTower.webviewRequestLimit` |
| A Codex chat page's follow-up queue choice, and the General section of Codex Settings | `agentTower.chat.codex.followUpQueueMode` and other `agentTower.chat.codex.*` settings |

The `agentTower.chat.opencode.*` and `agentTower.chat.bedrock.*` settings and the channel settings for Claude Code and Codex are machine settings. In a Remote-SSH window, you may find them in the remote machine's settings instead of your user settings.

VS Code also keeps your time zone, whether chimes play, and which conversations you set to edit automatically. It stores these choices in Agent Tower's state.

## What comes back on its own

If another VS Code installation uses the same home folder and has Agent Tower installed, it creates `~/.agent-tower-chat/` again. This can happen with VS Code Insiders or another client connected to the same remote machine.

After you remove the last installation, an OpenCode process that already loaded the plugin stops adding the plan and notes starting with its next message.

If you delete `~/.agent-tower-chat/` while Agent Tower is still installed, Agent Tower copies its plugin and scripts back the next time it starts. Your plans, images and downloaded copy of OpenCode do not come back.

## Remove what is left

On each machine, including remote machines, uninstall Agent Tower, Agent Plus, Claude Code Plus, Codex Plus and OpenCode Agent Plus before you delete `~/.agent-work-plan/`, `~/.agent-tower-chat/` and `~/.agent-tower/`. Deleting these folders removes your OpenCode conversations' plans and images, the backups of Claude Code plans in `~/.agent-tower/backup/`, and the downloaded copy of OpenCode. The plans and images for Claude Code and Codex conversations stay in those agents' own folders.

Use the command for your operating system. If you set `AGENT_TOWER_CHAT_HOME`, replace the `~/.agent-tower-chat` path in the command with the folder the variable names.

- Linux and macOS: `rm -rf ~/.agent-work-plan ~/.agent-tower-chat ~/.agent-tower`
- Windows (PowerShell): `Remove-Item -Recurse -Force ~\.agent-work-plan, ~\.agent-tower-chat, ~\.agent-tower`

To remove a Claude Code registration that stays after uninstall, run both commands below. They also delete the plans folder, `plugins/data/agent-work-plan-agent-tower/`, so copy it somewhere else first if you want to keep the plans. If the registration is in another Claude Code folder, set `CLAUDE_CONFIG_DIR` to that folder for both commands.

```
claude plugin uninstall agent-work-plan@agent-tower
claude plugin marketplace remove agent-tower
```

If the uninstall script could not remove the work plan plugin from Codex, open your `CODEX_HOME` folder (`~/.codex` if `CODEX_HOME` is unset). Delete Codex's copy of the plugin in `plugins/cache/agent-tower/agent-work-plan/`. In `config.toml`, remove the `[marketplaces.agent-tower]` and `[plugins."agent-work-plan@agent-tower"]` tables and the `hooks.state` entries whose keys start with `agent-work-plan@agent-tower:`. If you no longer want the plans, also delete `plugins/data/agent-work-plan-agent-tower/` from the `CODEX_HOME` folder.

You can also remove the `agentTower.*` entries from your settings.

## See also

- [VS Code's request limit](request-limit.md)
- [Known limits](known-limits.md)
