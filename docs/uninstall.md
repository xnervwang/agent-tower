# Uninstall

Before you can uninstall Agent Plus, you must remove the extensions that depend on it.

## Before you uninstall

If you let Agent Plus raise [VS Code's request limit](request-limit.md), put it back.

Run [**Agent Plus: Put Back VS Code's Request Limit**](request-limit.md#put-the-limit-back) from the **Command Palette**. The command stays there after you uninstall the extensions that use Agent Plus.

Agent Plus's uninstall script cannot do this. In a remote window, the script runs on the remote machine where the extension is installed, but the limit is in VS Code on your own computer. By the time VS Code turns off an extension, the extension has already lost its connection to the window.

## Uninstall it

Uninstall Claude Code Plus, Codex Plus and OpenCode Agent Plus first.

Then uninstall Agent Plus in the **Extensions** view.

## What stays on disk

| Where | What is in it |
| --- | --- |
| `~/.agent-work-plan/session-list/` | The Conversations sidebar's records for each project: groups, archive marks, pins, title colours, read marks, and which conversations are temporary |
| `~/.agent-work-plan/attention/`, `open/`, `answers/`, `messages/` | What VS Code windows tell each other; most of it is removed as windows close or after a few minutes |
| `~/.agent-work-plan/asked/` | Small marker files, one for each VS Code build asked about the request limit |
| `~/.agent-plus-chat/` | The chat pages' files: the OpenCode work plan plugin and its plans, OpenCode's model list and conversation records, and the locks and window records that keep a conversation open in one window |
| `~/.agent-plus/` | The machine's switch record, `switch.json`, which says which parts of the Plus extensions' work Agent Plus has taken over; and the background conversation process: copies of its scripts and of Node, its log, and while it runs its socket and state. Stop the process first with **Stop Background Conversations** |
| `~/.agent-work-plan/supervisors/` | Once Agent Plus keeps the [supervisors](supervisor.md): who manages whom, their requests in flight and what each supervisor was told |
| `~/.agent-plus/migrate/supervisors/` | The copy of Claude Code Plus's supervisors that Agent Plus keeps until it takes them over |
| `~/.agent-plus/backup/plans-<time>/codex/` | The plans of Agent Plus's work plan plugin for Codex, copied there when the plugin is removed from Codex as the last copy of Agent Plus on the machine is uninstalled |
| VS Code's `service-worker.js` | The raised request limit, until the next VS Code update or until you put it back |
| Your settings | The `agentPlus.*` entries in your settings.json |

VS Code removes Agent Plus's own storage folder, which holds the icons for the conversation lists, with the extension.

Work plans and the work plan plugin files belong to the extensions that use Agent Plus. See those extensions' handbooks for removal instructions.

When you uninstall Agent Plus, any remaining temporary conversations and any archived conversations waiting for deletion stay in their agent's storage. Nothing deletes them after that.

## Remove what is left

On each machine, including remote machines, uninstall Agent Plus, Claude Code Plus, Codex Plus and OpenCode Agent Plus before you delete `~/.agent-work-plan/`, `~/.agent-plus-chat/` and `~/.agent-plus/`. On Linux and macOS, run `rm -rf ~/.agent-work-plan ~/.agent-plus-chat ~/.agent-plus`; on Windows, run `Remove-Item -Recurse -Force ~\.agent-work-plan, ~\.agent-plus-chat, ~\.agent-plus` in PowerShell.

You can also remove the `agentPlus.*` entries from your settings.

## See also

- [VS Code's request limit](request-limit.md)
- [Known limits](known-limits.md)
