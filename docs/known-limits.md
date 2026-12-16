# Known limits

These limits apply across Agent Tower features; for limits specific to one feature, use the chapter links at the end.

## Windows of one machine

Your VS Code windows keep each other up to date on each conversation's state, notifications and the status bar count through files in `~/.agent-work-plan`, in your home folder on the machine where Agent Tower runs. The windows also pass along answers you send from the [Answer view](conversations-panel.md#answer-a-question), deliver messages between conversations and request that another window open a conversation. VS Code Stable and VS Code Insiders share that folder when both run on the same machine.

In a Remote-SSH window, Agent Tower uses the remote machine's folder, so the window shares updates only with windows connected to that machine.

## Bringing another window to the front

When a conversation is open in another window, you can bring that window to the front by choosing **Open** on a notification, clicking its row in the **Conversations** sidebar or choosing **Go to the conversation**. Agent Tower uses VS Code's `code` command with the window's folder or saved workspace.

Agent Tower cannot bring a window to the front if it has no folder, has an untitled workspace or uses a remote folder. The command also cannot reach a VS Code instance you start with its own `--user-data-dir`. In each case, the conversation still appears in that window.

## Remote-SSH

If a Remote-SSH window reloads before reconnecting, Agent Tower reopens any chat tab you closed during the disconnection. Close it again after the window reconnects. Turning off `agentTower.chat.reopenDroppedTabs` prevents this, but Agent Tower also skips reopening any chat tabs that VS Code did not restore.

OpenCode runs on the remote machine, so keep its configuration, AWS profiles and provider credentials there. **Set Amazon Bedrock API Key** stores the key in VS Code's secret storage on your computer, and OpenCode gets it from Agent Tower.

## Restricted Mode

In an untrusted workspace, Agent Tower reads and displays information. In the [**Conversations** sidebar](conversations.md#restricted-mode), you can open, search and filter conversations and mark them read or unread. Rows in the **Work plan** view have no pen. You cannot send answers from the [**Answer** view](conversations-panel.md#restricted-mode).

Agent Tower does not send or accept answers or messages, archive or delete conversations automatically, or change VS Code's [request limit](request-limit.md). Agent Tower starts its [chat pages](chat.md) only once you trust the workspace.

If VS Code disables the agent's extension in an untrusted window, Agent Tower shows its views without that agent's conversations until you trust the workspace.

## Languages

| Part | Languages |
| --- | --- |
| The Conversations panel and its Answer view, the status bar entry, the waiting words of plan rows (`waiting for ...`), and the pen's text and title | English, or Simplified Chinese when VS Code's display language is Simplified Chinese |
| The [plan bar](plan-bar.md)'s supervisor label, `to decide` and waiting words | English, Simplified Chinese or Traditional Chinese, as the extension that draws the bar asks |
| The supervisors line in a row's details in the Conversations sidebar | English, Simplified Chinese or Traditional Chinese, following VS Code's display language |
| Everything else: the Conversations sidebar, the notifications, the dialogs, the other command titles | English |

## What depends on the agent's extension

- In the Conversations sidebar: opening a new conversation in VS Code's sidebar with **New in sidebar**, temporary conversations, renaming and deleting conversations, account and usage information, and the agent's own menu items
- In the work plan and the Conversations panel: the pen on a plan row, the brief, and a supervisor's suggested answers
- Messages between conversations

## Terminal

You can view conversations in Agent Tower only in editor chat tabs or in the **Agent Tower Chat** view in the sidebar. Claude Code's own VS Code extension lets you run Claude Code in VS Code's integrated terminal with `claudeCode.useTerminal`; Agent Tower has no terminal mode or setting for it. To use Claude Code in a terminal, run `claude` yourself; those conversations appear in Agent Tower's **Conversations** sidebar.

## Only on Linux

Agent Tower finds the processes a conversation left running by reading `/proc`, which only Linux has. On macOS and Windows:

- The Agent map does not list commands a conversation left running detached, and the background pill does not count them. It lists a `claude -p` worker a Claude Code conversation started only when the Bash command that started it shows the worker's session ID. Stop the others from a terminal.
- A Codex conversation is not told when one of its detached commands ends.

Work the agent itself keeps running in the background is listed on every system: [Chat pages](chat.md#macos-and-windows).

## VS Code versions

You need VS Code 1.96 or later to use Agent Tower. The [request limit](request-limit.md) is in VS Code's files in version 1.130 and later.

## OpenCode next to OpenCode Agent Plus

Agent Tower intentionally handles OpenCode restarts and version selection differently from OpenCode Agent Plus.

If you change a setting that OpenCode starts with, Agent Tower waits until no OpenCode conversation is running a turn before it restarts OpenCode. Examples include `agentTower.chat.opencode.path`, `agentTower.chat.opencode.environment`, `agentTower.chat.todoList`, `agentTower.chat.bedrock.profile`, `agentTower.chat.bedrock.region`, and the stored Bedrock API key. This lets running turns finish. Messages you send while it waits go to the running OpenCode. OpenCode Agent Plus restarts OpenCode at once, so a running turn ends with an error.

If `agentTower.chat.opencode.path` is empty, Agent Tower skips copies older than 1.19.6 on `PATH` or in an installer's folder and keeps looking, including for a copy installed with **Download OpenCode 2.4.1**. It uses an old copy only if it finds nothing else. OpenCode Agent Plus uses the first copy it finds and reports it if it is too old, so an old copy on `PATH` can block the conversation list and keep you from starting conversations even when a working copy is installed. If you set `agentTower.chat.opencode.path`, both extensions use the copy you specify, even if it is too old.

## Limits in other chapters

- The envelope in the Conversations panel is hidden while `explorer.decorations.badges` is off: [Conversations panel](conversations-panel.md#limits).
- A remote window changes the request limit only in a VS Code installed in one of the standard folders: [Remote windows](request-limit.md#remote-windows).
- In a remote window, the times in a row's details use the remote machine's time zone: [Conversations sidebar](conversations.md#limits).
- Agent Tower shows no plan for a plan file over 8 MB: [Work plan](work-plan.md#limits).
- Notifications appear only in a focused VS Code window, and there are no system notifications: [Notifications and the status bar](notifications.md#which-window-shows-a-notification).
- OpenCode 1 lacks several features, and a conversation that Agent Tower reads back from OpenCode shows fewer details: [Chat pages](chat.md#limits).
- With every VS Code window closed, supervisors cannot tell what Codex and OpenCode conversations are doing: [Supervisor panel](supervisor.md#limits).
- A Codex or OpenCode supervisor's tools need Python 3.7 or later: [Supervisor panel](supervisor.md#limits).
- With every VS Code window closed, a conversation cannot rename itself: [Supervisor panel](supervisor.md#limits).
