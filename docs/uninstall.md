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
| `~/.agent-tower/marketplace/` | The files of Agent Tower's work plan plugins that Claude Code and Codex install from |
| `~/.agent-work-plan/supervisors/` | Once Agent Tower keeps the [supervisors](supervisor.md): who manages whom, their requests in flight and what each supervisor was told |
| `~/.agent-tower/migrate/supervisors/` | The copy of Claude Code Plus's supervisors that Agent Tower keeps until it takes them over |
| `~/.agent-tower/backup/plans-<time>/codex/` | The plans of Agent Tower's work plan plugin for Codex, copied there when the plugin is removed from Codex as the last copy of Agent Tower on the machine is uninstalled |
| `~/.agent-tower/backup/plans-<time>/claude/` | The plans of Agent Tower's work plan plugin for Claude Code, copied there when the plugin is removed from Claude Code as the last copy of Agent Tower on the machine is uninstalled |
| VS Code's `service-worker.js` | The raised request limit, until the next VS Code update or until you put it back |
| Your settings | The `agentTower.*` entries in your settings.json |

VS Code removes Agent Tower's own storage folder, which holds the icons for the conversation lists, with the extension.

Uninstalling Agent Tower leaves its work plan plugin, `agent-work-plan@agent-tower`, in Claude Code. The plugin stores its plans in `~/.claude/plugins/data/agent-work-plan-agent-tower/`. If `CLAUDE_CONFIG_DIR` is set, the plans are in `plugins/data/agent-work-plan-agent-tower/` under the folder it names.

To keep the plans, copy the plugin's data folder first. To remove the plugin, run `claude plugin uninstall agent-work-plan@agent-tower`, then `claude plugin marketplace remove agent-tower`. The first command deletes the plugin's data folder and its plans. An extension that uses Agent Tower keeps its own work plans. See that extension's handbook to remove them.

When you uninstall Agent Tower, any remaining temporary conversations and any archived conversations waiting for deletion stay in their agent's storage. Nothing deletes them after that.

## Remove what is left

On each machine, including remote machines, uninstall Agent Tower, Claude Code Plus, Codex Plus and OpenCode Agent Plus before you delete `~/.agent-work-plan/`, `~/.agent-tower-chat/` and `~/.agent-tower/`. On Linux and macOS, run `rm -rf ~/.agent-work-plan ~/.agent-tower-chat ~/.agent-tower`; on Windows, run `Remove-Item -Recurse -Force ~\.agent-work-plan, ~\.agent-tower-chat, ~\.agent-tower` in PowerShell.

You can also remove the `agentTower.*` entries from your settings.

## See also

- [VS Code's request limit](request-limit.md)
- [Known limits](known-limits.md)
