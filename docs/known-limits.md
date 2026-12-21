# Known limits

## VS Code windows on one machine

Your VS Code windows use files in `~/.agent-work-plan` to keep each other up to date on each conversation's state, notifications, and the status bar count. The folder is in your home folder on the machine where Agent Tower runs.

When you send an answer from the [Answer view](conversations-panel.md#answer-a-question), your window passes it on through this folder. Windows also use the folder to deliver messages between conversations and to ask another window to open a conversation. VS Code and VS Code Insiders share the folder when both run on the same machine.

In a Remote-SSH window, Agent Tower uses `~/.agent-work-plan` on the remote machine, so the window shares it only with windows connected to that machine.

## Bringing another window to the front

If a conversation is open in another window, you can bring that window to the front by choosing **Open** on a notification, clicking the conversation's row in the **Conversations** sidebar, or choosing **Go to the conversation**. Agent Tower uses VS Code's `code` command with the window's folder or saved workspace.

Agent Tower can bring a Remote-SSH window to the front, but not a window with no folder, an untitled workspace or a virtual workspace (one whose files are not on disk). In those windows, Agent Tower still brings the conversation's tab forward.

## Remote-SSH

If a Remote-SSH window reloads before it reconnects, Agent Tower reopens any chat tabs you closed while the connection was down. To stop this, turn off `agentTower.chat.reopenDroppedTabs`. Turning it off also stops Agent Tower from reopening chat tabs that VS Code did not restore.

## Restricted Mode

You can still view existing conversations in an untrusted workspace. In the [**Conversations** sidebar](conversations.md#restricted-mode), you can open, search, and filter conversations and mark them read or unread. Rows in the **Work plan** view have no [pen](work-plan.md#write-about-a-row-in-its-conversation), and you cannot send answers from the [**Answer** view](conversations-panel.md#restricted-mode).

Agent Tower does not send or accept answers or messages. It leaves VS Code's [request limit](request-limit.md) unchanged and does not archive or delete conversations on its own. Its [chat pages](chat.md) start only after you trust the workspace.

VS Code can disable another extension in an untrusted window. If that happens, the extension's conversations disappear from Agent Tower's views. Trusting the workspace makes them visible again.

## Languages

Most of Agent Tower is in English; the following parts are also available in Chinese.

| Part | Languages |
| --- | --- |
| The Conversations panel and its Answer view, the status bar count, the waiting words on plan rows (`waiting for ...`), and the pen's text and title | Simplified Chinese when VS Code's display language is Simplified Chinese |
| The [plan bar](plan-bar.md)'s supervisor label, `to decide`, its waiting words and its count of rows handed to other conversations | Simplified or Traditional Chinese, set by `agentTower.chat.supervisorBadgeLanguage`, which follows VS Code's display language at `auto` |
| The supervisors line in a row's details in the Conversations sidebar | Simplified or Traditional Chinese, following VS Code's display language |

## What depends on the agent's extension

Agent Tower's own Claude Code, Codex, and OpenCode conversations support all the features below. You can't rename or delete an [Antigravity](antigravity.md#limits) conversation. If another extension lists a conversation in Agent Tower through the [protocol](protocol.md), you get only the features that extension provides.

- In the **Conversations** sidebar: **New in sidebar** to start a conversation in the **Agent Tower Chat** view, [temporary conversations](temporary-conversations.md), renaming and deleting conversations, account and usage information, and the agent's own menu items.
- In the **Work plan** view and the **Conversations** panel: the pen on a plan row, the [brief](conversations-panel.md#see-where-a-conversation-stands), and a supervisor's suggested answers.
- Messages between conversations.

## Terminal

Agent Tower opens conversations only in an editor tab or in the **Agent Tower Chat** view. The Claude Code extension can run `claude` in VS Code's integrated terminal with `claudeCode.useTerminal`.

Run `claude` yourself in a terminal, or choose **Open Claude Code in Terminal** ([Claude Code](claude.md)). Conversations from a terminal appear in the **Conversations** sidebar.

## Only on Linux

Agent Tower finds processes that a conversation left running by reading `/proc`, which is available only on Linux. On macOS and Windows:

- The Agent map does not list those detached commands, and the background pill does not count them; you can stop them from a terminal. The Agent map lists a `claude -p` worker of a Claude Code conversation only if the worker's command shows its session ID.
- A Codex conversation is not told when one of its detached commands ends.

Agent Tower lists work the agent itself keeps running in the background on every system. See [macOS and Windows](chat.md#macos-and-windows).

## Marks drawn as text

- VS Code draws the marks in chat tab titles and in the Conversations panel as plain text: the bell (🔔) and hourglass (⏳). They need an emoji font. macOS and Windows have one, and so does Ubuntu Desktop. If VS Code runs on Linux without one, as on a server image, these marks show as boxes until you install an emoji font such as the `fonts-noto-color-emoji` package.
- The Supervisor panel, the Agent map and the Conversations sidebar draw these marks without a font.

## VS Code versions

Agent Tower requires VS Code 1.96 or later. VS Code has the [request limit](request-limit.md) in its files from version 1.130.

## Scheduled tasks

When your scheduled tasks can run depends on your operating system, and some limits apply when you close a VS Code window.

- On Linux, scheduled tasks can run as soon as your machine starts, even if no one is logged in. See [When each system runs tasks](scheduled-tasks-closed.md#when-each-system-runs-tasks).
- On macOS, tasks can run once you log in, with VS Code open or closed; if you missed several scheduled runs before login, only the latest runs. Running tasks before login requires an administrator to install a system service, and Agent Tower does not install one. See [When each system runs tasks](scheduled-tasks-closed.md#when-each-system-runs-tasks).
- On Windows, the same limits apply: tasks can run once you sign in, with VS Code open or closed, and only the latest missed run catches up. Running tasks before sign-in requires an administrator to install a system service, and Agent Tower does not install one. See [When each system runs tasks](scheduled-tasks-closed.md#when-each-system-runs-tasks).
- On macOS, a task whose folder is in your Documents, Desktop or Downloads folder or in iCloud Drive can run while VS Code is closed only after you allow access: when it runs, macOS can ask whether the background host's program, such as node, may access that folder, and if no one chooses **Allow**, the run fails. See [When each system runs tasks](scheduled-tasks-closed.md#when-each-system-runs-tasks).
- If a run fails or a task pauses itself while no VS Code window is open, you'll see the notification in the next window you open. See [When a window opens again](scheduled-tasks-closed.md#when-a-window-opens-again).
- If you revoke trust for a folder while no VS Code window has it open, its tasks keep running until you open the folder in a window again. See [Limits](scheduled-tasks.md#limits).
- When no VS Code window is open, runs use the settings saved by a window and your login shell's environment. They don't receive the keys and tokens from your Agent Tower channel settings. See [With no window open](scheduled-tasks-closed.md#with-no-window-open).
- If you uninstall Agent Tower with `code --uninstall-extension` while VS Code is closed, the system entry that starts the background host stays and your scheduled tasks keep running. About a minute after you next open VS Code, the entry is removed and the background host stops running your scheduled tasks, even if you close VS Code again. See [Uninstall](uninstall.md#uninstall-it).

## Limits in other chapters

- The bell in the Conversations panel is hidden while `explorer.decorations.badges` is off: [Conversations panel](conversations-panel.md#limits).
- A remote window changes the request limit only when VS Code is installed in one of the standard folders: [Remote windows](request-limit.md#remote-windows).
- Over Remote-SSH, OpenCode and its provider credentials are on the remote machine: [OpenCode](opencode.md#limits).
- In a remote window, the times in a row's details use the remote machine's time zone: [Conversations sidebar](conversations.md#limits).
- Agent Tower shows no plan for a plan file over 8 MB: [Work plan](work-plan.md#limits).
- The items a conversation registered stay on disk if the conversation is deleted outside Agent Tower, and the delete confirmation lists no scratch folder for another extension's conversation: [Resources](resources.md#limits).
- Notifications appear only in a focused VS Code window, and there are no system notifications: [Notifications and the status bar](notifications.md#which-window-shows-a-notification).
- OpenCode 1 conversations lack the work plan, messages, supervising and several other features: [OpenCode](opencode.md#opencode-versions).
- A conversation Agent Tower reads back from OpenCode shows fewer details: [OpenCode](opencode.md#reopening-an-opencode-conversation).
- An OpenCode rewind left waiting for your confirmation when the window closes stays pending in OpenCode: [OpenCode](opencode.md#opencode-versions).
- A supervisor's tools need Python 3.7 or later: [Supervisor panel](supervisor.md#limits).
- With every VS Code window closed, a conversation cannot rename itself: [Supervisor panel](supervisor.md#limits).
- Signing in to Codex with GitHub Copilot works only in the Codex extension's own panel: [Codex](codex.md#limits).
- Antigravity conversations cannot be renamed, deleted or rewound, and the list shows only the conversations Antigravity CLI keeps: [Antigravity](antigravity.md#limits).
- Claude Code's and Codex's own limits: [Claude Code](claude.md), [Codex](codex.md).
