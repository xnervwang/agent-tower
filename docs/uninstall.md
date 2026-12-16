# Uninstall

Before you can uninstall Agent Tower, you must remove the extensions that depend on it.

## Before you uninstall

If you let Agent Tower raise [VS Code's request limit](request-limit.md), put it back.

Run [**Agent Tower: Put Back VS Code's Request Limit**](request-limit.md#put-the-limit-back) from the **Command Palette**. The command stays there after you uninstall the extensions that use Agent Tower.

Agent Tower's uninstall script cannot do this. In a remote window, the script runs on the remote machine where the extension is installed, but the limit is in VS Code on your own computer. By the time VS Code turns off an extension, the extension has already lost its connection to the window.

If you stored a Bedrock API key with **Set Amazon Bedrock API Key**, run **Clear Amazon Bedrock API Key** before you uninstall. Uninstalling removes the command but leaves the key in VS Code's secret storage on your computer. If you reinstall Agent Tower, it uses the key again.

With `agentTower.chat.runInBackground` on (the default), your conversations run in Agent Tower's background process. The process runs from its own copy of Agent Tower and keeps running after you uninstall. Run **Stop Background Conversations** before you uninstall to stop both the background process and the OpenCode process it runs. Otherwise, the background process exits only after 10 minutes with no window connected and nothing running in it.

## Uninstall it

Uninstall Agent Tower in the **Extensions** view, or run `code --uninstall-extension xnervwang.agent-tower`. If you use Remote-SSH, uninstall it from a window connected to the remote machine, where Agent Tower is installed.

Then reload each window that still runs Agent Tower. Until you reload it, that window keeps the extension running and writing to its data folders.

The uninstall script only removes the work plan plugins from Claude Code and Codex. It leaves OpenCode and `~/.agent-tower-chat/` alone.

## What stays on disk

| Where | What is in it |
| --- | --- |
| `~/.agent-work-plan/session-list/` | The Conversations sidebar's records for each project: groups, archive marks, pins, title colours, read marks, and which conversations are temporary |
| `~/.agent-work-plan/attention/`, `open/`, `answers/`, `messages/` | What VS Code windows tell each other; most of it is removed as windows close or after a few minutes |
| `~/.agent-work-plan/asked/` | Small marker files, one for each VS Code build asked about the request limit |
| `~/.agent-tower-chat/` (or the folder `AGENT_TOWER_CHAT_HOME` names) | The chat pages' files: the OpenCode work plan plugin and its plans, OpenCode's model list and conversation records, and the locks and window records that keep a conversation open in one window |
| `~/.agent-tower-chat/scratch/` | Images and other files the model saved for each OpenCode conversation |
| `~/.agent-tower-chat/opencode/2.4.1/` | The OpenCode you downloaded with **Download OpenCode 2.4.1**, or the copy Agent Tower made of the one OpenCode Agent Plus downloaded ([Install OpenCode](chat.md#install-opencode)) |
| `~/.agent-tower/` | The background conversation process: copies of its scripts and of Node, its log, and while it runs its socket and state. Stop the process first with **Stop Background Conversations** |
| `scratch/<project>/<session id>/` in Claude Code's folder, and `$CODEX_HOME/scratch/<folder>/<session id>/` (`~/.codex` when `CODEX_HOME` is unset) | Images and other files the model saved for each Claude Code and Codex conversation |
| `$CODEX_HOME/plugins/data/agent-work-plan-agent-tower/` | The plans of Agent Tower's work plan plugin for Codex. When removing the plugin from Codex fails, its entries in `config.toml` and Codex's copy of the plugin stay as well; see [Remove what is left](#remove-what-is-left) |
| `$CODEX_HOME/config.toml` | `skills.max_context_tokens` and the `[[skills.config]]` entries that `agentTower.chat.codex.skillsListBudget` and `agentTower.chat.codex.disabledSkills` wrote. Put both settings back to their defaults before you uninstall, and Agent Tower takes them out |
| `~/.agent-tower/marketplace/` | Agent Tower's work plan plugins for Claude Code and Codex. The script normally deletes `~/.agent-tower/marketplace/claude/` when you uninstall Agent Tower and no other editor on the machine still has it; see [The work plan plugin in Claude Code](#the-work-plan-plugin-in-claude-code). |
| `~/.agent-work-plan/supervisors/` | Once Agent Tower keeps the [supervisors](supervisor.md): who manages whom, their requests in flight and what each supervisor was told |
| `~/.agent-tower/migrate/supervisors/` | The copy of Claude Code Plus's supervisors that Agent Tower keeps until it takes them over |
| `~/.agent-tower/switchover.json` | What Agent Tower copied from the extensions it replaces on this machine, when, and your answer to its question about uninstalling them; see [Moving from Claude Code Plus, Codex Plus and OpenCode Agent Plus](getting-started.md#moving-from-claude-code-plus-codex-plus-and-opencode-agent-plus) |
| `~/.agent-tower-migration/<time>/` | The backup Agent Tower made before each copy of those extensions' data: the folders as they were, with `manifest.json` (each file's size and sha256), `gather.json` and `report.txt` |
| `$CODEX_HOME/agent-work-plan-plans-<time>/` | The plans of Agent Tower's work plan plugin for Codex, each conversation's files named by its thread id, with `WHAT-THIS-IS.txt` beside them, copied there when the plugin is removed from Codex as the last copy of Agent Tower on the machine is uninstalled. If you install Agent Tower again, it copies each conversation's files back into the plugin's plans folder, unless that folder already has a plan for the conversation |
| `~/.agent-tower/backup/plans-<time>/claude/` | The plans of Agent Tower's work plan plugin for Claude Code, copied there when the plugin is removed from Claude Code as the last copy of Agent Tower on the machine is uninstalled |
| Claude Code's folder (the one the `CLAUDE_CONFIG_DIR` environment variable names, or `~/.claude` if it is unset) | This folder can retain the registration for Agent Tower's work plan plugin and the conversation plans; see [The work plan plugin in Claude Code](#the-work-plan-plugin-in-claude-code). |
| VS Code's `service-worker.js` | The raised request limit, until the next VS Code update or until you put it back |
| Claude Code's transcripts | Agent Tower moves the modification time of the transcripts its Conversations sidebar keeps later, so that Claude Code's own cleanup does not delete them. After you uninstall, Claude Code deletes them once they reach its cleanup age again |
| `~/.agent-work-plan/python/` (Windows only) | The Python downloaded for work plans |
| Your settings | The `agentTower.*` entries in your settings.json; see [What stays in your settings and in VS Code](#what-stays-in-your-settings-and-in-vs-code) |

VS Code removes Agent Tower's own storage folder, which holds the icons for the conversation lists, with the extension.

When you uninstall Agent Tower, any remaining temporary conversations and any archived conversations waiting for deletion stay in their agent's storage. Nothing deletes them after that.

### The work plan plugin in Claude Code

The `agent-work-plan@agent-tower` plugin stores the plans for your Claude Code conversations.

The script uses the `CLAUDE_CONFIG_DIR` that VS Code runs with, or `~/.claude` if it is not set. In that folder, Claude Code registers the plugin in `plugins/installed_plugins.json`, `plugins/known_marketplaces.json` and the `enabledPlugins` and `extraKnownMarketplaces` entries in `settings.json`. The plugin's plans are in `plugins/data/agent-work-plan-agent-tower/`.

If another editor on the machine still has Agent Tower, the script leaves the registration and plans in place, and Claude Code continues to load the plugin from `~/.agent-tower/marketplace/claude/`. When you uninstall the last copy of Agent Tower, the script normally backs up the plans, unregisters the plugin and its marketplace in Claude Code, and deletes `~/.agent-tower/marketplace/claude/`. After that, `claude plugin list` no longer shows the plugin.

If the script cannot find `claude` or copy the plans, it leaves the registration and plans in place but deletes `~/.agent-tower/marketplace/claude/`. The same happens if the script cannot write a Claude Code file it needs to update during removal. `claude plugin list` then shows `agent-work-plan@agent-tower` as "failed to load". If the `claude plugin uninstall` or `claude plugin marketplace remove` that the script runs leaves the plugin registered, the script keeps `~/.agent-tower/marketplace/claude/`, so Claude Code can still load the plugin from there.

If a Claude Code [channel](chat.md#choose-how-each-program-starts) uses a different `CLAUDE_CONFIG_DIR`, that folder retains its plugin registration and plans. That channel uses the same marketplace folder, so deleting it stops Claude Code from loading the plugin. You can remove a remaining registration with the commands in [Remove what is left](#remove-what-is-left).

## What stays in OpenCode

Agent Tower does not write to OpenCode's configuration files or plugin folders. Its plugin, permission rules and environment apply only to the OpenCode processes it starts.

Your conversations stay in OpenCode's database, including the titles you set and the forks and rewinds you made in Agent Tower. You can continue those conversations in OpenCode's terminal interface. To remove them, delete them in OpenCode. Their plan and scratch files stay in `~/.agent-tower-chat/` until you delete that folder.

If you used **Connect a Model Provider**, you stay signed in to that provider in OpenCode. Run `opencode auth logout` to sign out.

## What stays in your settings and in VS Code

Uninstalling Agent Tower leaves the `agentTower.*` entries in your `settings.json`. These controls save values in your user settings:

| Control | Setting |
| --- | --- |
| **Choose Model for New Conversations** | `agentTower.chat.model` |
| **Toggle Focus View** | `agentTower.chat.focusView` |
| The note button in a chat page's toolbar | `agentTower.chat.chime` |
| **Switch to Custom** | `agentTower.tokenMode` |

The `agentTower.chat.opencode.*` settings, the `agentTower.chat.bedrock.*` settings and the channel settings for Claude Code and Codex have machine scope. In a Remote-SSH window, you may find them in the remote machine's settings instead of your user settings.

VS Code also remembers your time zone, whether chimes play and which conversations you set to Edit automatically.

## What comes back on its own

If another VS Code installation uses the same home folder and has Agent Tower installed, it recreates `~/.agent-tower-chat/`. This can be VS Code Insiders or another client connected to the same remote machine. A window you have not reloaded also keeps running the old installation and writing to its data folders.

After you remove the last installation, an OpenCode process that already loaded the plugin stops adding the plan and notes starting with its next message.

If you delete `~/.agent-tower-chat/` while Agent Tower is still installed, Agent Tower copies its plugin and scripts back the next time it starts. Your plans, images and downloaded copy of OpenCode do not come back.

## Remove what is left

On each machine, including remote machines, uninstall Agent Tower, Claude Code Plus, Codex Plus and OpenCode Agent Plus before you delete `~/.agent-work-plan/`, `~/.agent-tower-chat/` and `~/.agent-tower/`. On Linux and macOS, run `rm -rf ~/.agent-work-plan ~/.agent-tower-chat ~/.agent-tower`; on Windows, run `Remove-Item -Recurse -Force ~\.agent-work-plan, ~\.agent-tower-chat, ~\.agent-tower` in PowerShell. If you set `AGENT_TOWER_CHAT_HOME`, delete the folder it names instead of `~/.agent-tower-chat`. Deleting these folders removes your work plans, the images the model saved and the downloaded OpenCode.

To remove a registration that stayed, run the commands below. They delete the plans folder. Copy it somewhere else first if you want to keep the plans. If the registration is in a different Claude Code folder, set `CLAUDE_CONFIG_DIR` to that folder for both commands.

```
claude plugin uninstall agent-work-plan@agent-tower
claude plugin marketplace remove agent-tower
```

If the uninstall script could not remove the work plan plugin from Codex, open your `CODEX_HOME` folder (`~/.codex` if `CODEX_HOME` is unset). Delete Codex's copy of the plugin in `plugins/cache/agent-tower/agent-work-plan/`. In `config.toml`, remove the `[marketplaces.agent-tower]` and `[plugins."agent-work-plan@agent-tower"]` tables and the `hooks.state` entries whose keys start with `agent-work-plan@agent-tower:`. If you no longer want the plans, also delete `plugins/data/agent-work-plan-agent-tower/` from your Codex folder.

You can also remove the `agentTower.*` entries from your settings.

## See also

- [VS Code's request limit](request-limit.md)
- [Known limits](known-limits.md)
