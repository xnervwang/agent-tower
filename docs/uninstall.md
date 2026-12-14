# Uninstall

Before you can uninstall Agent Tower, you must remove the extensions that depend on it.

## Before you uninstall

If you let Agent Tower raise [VS Code's request limit](request-limit.md), put it back.

Run [**Agent Tower: Put Back VS Code's Request Limit**](request-limit.md#put-the-limit-back) from the **Command Palette**. The command stays there after you uninstall the extensions that use Agent Tower.

Agent Tower's uninstall script cannot do this. In a remote window, the script runs on the remote machine where the extension is installed, but the limit is in VS Code on your own computer. By the time VS Code turns off an extension, the extension has already lost its connection to the window.

## Uninstall it

Uninstall Agent Tower in the **Extensions** view.

## What stays on disk

| Where | What is in it |
| --- | --- |
| `~/.agent-work-plan/session-list/` | The Conversations sidebar's records for each project: groups, archive marks, pins, title colours, read marks, and which conversations are temporary |
| `~/.agent-work-plan/attention/`, `open/`, `answers/`, `messages/` | What VS Code windows tell each other; most of it is removed as windows close or after a few minutes |
| `~/.agent-work-plan/asked/` | Small marker files, one for each VS Code build asked about the request limit |
| `~/.agent-tower-chat/` | The chat pages' files: the OpenCode work plan plugin and its plans, OpenCode's model list and conversation records, and the locks and window records that keep a conversation open in one window |
| `~/.agent-tower/` | The background conversation process: copies of its scripts and of Node, its log, and while it runs its socket and state. Stop the process first with **Stop Background Conversations** |
| `~/.agent-tower/marketplace/` | Agent Tower's work plan plugins for Claude Code and Codex. The script normally deletes `~/.agent-tower/marketplace/claude/` when you uninstall Agent Tower and no other editor on the machine still has it; see [The work plan plugin in Claude Code](#the-work-plan-plugin-in-claude-code). |
| `~/.agent-work-plan/supervisors/` | Once Agent Tower keeps the [supervisors](supervisor.md): who manages whom, their requests in flight and what each supervisor was told |
| `~/.agent-tower/migrate/supervisors/` | The copy of Claude Code Plus's supervisors that Agent Tower keeps until it takes them over |
| `~/.agent-tower/backup/plans-<time>/codex/` | The plans of Agent Tower's work plan plugin for Codex, copied there when the plugin is removed from Codex as the last copy of Agent Tower on the machine is uninstalled |
| `~/.agent-tower/backup/plans-<time>/claude/` | The plans of Agent Tower's work plan plugin for Claude Code, copied there when the plugin is removed from Claude Code as the last copy of Agent Tower on the machine is uninstalled |
| Claude Code's folder (the one the `CLAUDE_CONFIG_DIR` environment variable names, or `~/.claude` if it is unset) | This folder can retain the registration for Agent Tower's work plan plugin and the conversation plans; see [The work plan plugin in Claude Code](#the-work-plan-plugin-in-claude-code). |
| VS Code's `service-worker.js` | The raised request limit, until the next VS Code update or until you put it back |
| Your settings | The `agentTower.*` entries in your settings.json |

VS Code removes Agent Tower's own storage folder, which holds the icons for the conversation lists, with the extension.

When you uninstall Agent Tower, any remaining temporary conversations and any archived conversations waiting for deletion stay in their agent's storage. Nothing deletes them after that.

### The work plan plugin in Claude Code

The `agent-work-plan@agent-tower` plugin stores the plans for your Claude Code conversations.

The script uses the `CLAUDE_CONFIG_DIR` that VS Code runs with, or `~/.claude` if it is not set. In that folder, Claude Code registers the plugin in `plugins/installed_plugins.json`, `plugins/known_marketplaces.json` and the `enabledPlugins` and `extraKnownMarketplaces` entries in `settings.json`. The plugin's plans are in `plugins/data/agent-work-plan-agent-tower/`.

If another editor on the machine still has Agent Tower, the script leaves the registration and plans in place, and Claude Code continues to load the plugin from `~/.agent-tower/marketplace/claude/`. When you uninstall the last copy of Agent Tower, the script normally backs up the plans, unregisters the plugin and its marketplace in Claude Code, and deletes `~/.agent-tower/marketplace/claude/`. After that, `claude plugin list` no longer shows the plugin.

If the script cannot find `claude` or copy the plans, it leaves the registration and plans in place but deletes `~/.agent-tower/marketplace/claude/`. The same happens if the script cannot write a Claude Code file it needs to update during removal. `claude plugin list` then shows `agent-work-plan@agent-tower` as "failed to load". If the `claude plugin uninstall` or `claude plugin marketplace remove` that the script runs leaves the plugin registered, the script keeps `~/.agent-tower/marketplace/claude/`, so Claude Code can still load the plugin from there.

If a Claude Code [channel](chat.md#choose-how-each-program-starts) uses a different `CLAUDE_CONFIG_DIR`, that folder retains its plugin registration and plans. That channel uses the same marketplace folder, so deleting it stops Claude Code from loading the plugin. You can remove a remaining registration with the commands in [Remove what is left](#remove-what-is-left).

## Remove what is left

On each machine, including remote machines, uninstall Agent Tower, Claude Code Plus, Codex Plus and OpenCode Agent Plus before you delete `~/.agent-work-plan/`, `~/.agent-tower-chat/` and `~/.agent-tower/`. On Linux and macOS, run `rm -rf ~/.agent-work-plan ~/.agent-tower-chat ~/.agent-tower`; on Windows, run `Remove-Item -Recurse -Force ~\.agent-work-plan, ~\.agent-tower-chat, ~\.agent-tower` in PowerShell.

To remove a registration that stayed, run the commands below. They delete the plans folder. Copy it somewhere else first if you want to keep the plans. If the registration is in a different Claude Code folder, set `CLAUDE_CONFIG_DIR` to that folder for both commands.

```
claude plugin uninstall agent-work-plan@agent-tower
claude plugin marketplace remove agent-tower
```

You can also remove the `agentTower.*` entries from your settings.

## See also

- [VS Code's request limit](request-limit.md)
- [Known limits](known-limits.md)
