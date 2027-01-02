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
| On chat pages, the name over Agent Tower's notices (`Agent Tower notice`) and the sender labels, such as `Sent by` and `supervisor · not from you`; the `N updates` line and **Show all** on a [supervisor's page](supervisor.md#notices-on-the-supervisors-page). A notice's text stays in English | Simplified or Traditional Chinese, set by `agentTower.chat.supervisorBadgeLanguage`, which follows VS Code's display language at `auto` |
| The supervisors line in a row's details in the Conversations sidebar | Simplified or Traditional Chinese, following VS Code's display language |

## What depends on the agent's extension

Agent Tower's own Claude Code and Codex conversations, and its OpenCode conversations on OpenCode 2, support all the features below. With [Antigravity](antigravity.md#limits), you can't rename conversations. Starting with version 1.5.19 of Google's Antigravity CLI (`agy`), you can delete conversations and start temporary ones. The Antigravity block in `Account & usage` requires `agy` 1.5.22 or later. If another extension lists a conversation in Agent Tower through the [protocol](protocol.md), you get only the features that extension provides.

- In the **Conversations** sidebar: **New in sidebar** to start a conversation in the **Agent Tower Chat** view, [temporary conversations](temporary-conversations.md), renaming and deleting conversations, account and usage information, and the agent's own menu items.
- In the **Work plan** view and the **Conversations** panel: the pen on a plan row, the [brief](conversations-panel.md#see-where-a-conversation-stands), and a supervisor's suggested answers.
- Messages between conversations.

## Terminal

Agent Tower opens conversations only in an editor tab or in the **Agent Tower Chat** view. The Claude Code extension can run `claude` in VS Code's integrated terminal with `claudeCode.useTerminal`.

Run `claude` yourself in a terminal, or type `/terminal` in one of Agent Tower's Claude Code conversations to start a new `claude` session in a terminal ([Claude Code](claude.md)). Conversations from a terminal appear in the **Conversations** sidebar.

## Only on Linux

Agent Tower finds processes that a conversation left running by reading `/proc`, which is available only on Linux. On macOS and Windows:

- The Agent map does not list those detached commands, and the background pill does not count them; you can stop them from a terminal. The Agent map lists a `claude -p` worker of a Claude Code conversation only if the worker's command shows its session ID.
- A Codex conversation is not told when one of its detached commands ends.

Agent Tower lists work the agent itself keeps running in the background on every system. See [macOS and Windows](chat.md#macos-and-windows).

## Marks drawn as text

- VS Code draws the marks in chat tab titles and in the Conversations panel as plain text: the bell (🔔), the hourglass (⏳) and the alarm clock (⏰). They need an emoji font. macOS and Windows have one, and so does Ubuntu Desktop. If VS Code runs on Linux without one, as on a server image, these marks show as boxes until you install an emoji font such as the `fonts-noto-color-emoji` package.
- The Supervisor panel, the Agent map and the Conversations sidebar draw these marks without a font.

## VS Code versions

Agent Tower requires VS Code 1.96 or later. VS Code has the [request limit](request-limit.md) in its files from version 1.130.

## Scheduled tasks

On Linux, [scheduled tasks](scheduled-tasks.md) can run with VS Code closed from the time the machine starts; on macOS and Windows, only after you log in. An Antigravity conversation's tasks run only while VS Code is open. See [When each system runs tasks](scheduled-tasks-closed.md#when-each-system-runs-tasks).

If you use portable VS Code, or start VS Code with `--extensions-dir` or `--user-data-dir`, uninstalling Agent Tower from the command line while VS Code has no window open leaves the system entry that starts the [background process](background.md) in place, and that process keeps running your scheduled tasks until you next start VS Code.

VS Code marks Agent Tower's extension folder for removal within a few seconds of startup; after that, even if you close VS Code again, the background process stops running your scheduled tasks within about a minute, and the system entry is removed within about a minute on Linux and macOS or 5 minutes on Windows. See [With portable VS Code or other folders](uninstall.md#with-portable-vs-code-or-other-folders).

### Tasks that run a command

When a scheduled command's shell exits on its own, Agent Tower leaves running [the processes it started in the background](scheduled-tasks-commands.md#time-limit-and-stopping). On Windows, `taskkill`, which Agent Tower uses to stop a command, cannot reach a process whose parent has already exited. **Stop Background Conversations** stops the background process but leaves scheduled commands running if your window uses a build of Agent Tower from before scheduled tasks could run a command, and a newer one runs the background process.

Agent Tower guesses the encoding when it displays [a command's output](scheduled-tasks-commands.md#output-and-logs) in the run list. If the program writes in a different encoding, you see the wrong characters there, but the log keeps the original bytes.

On Linux and macOS, a command gets [your login shell's environment](scheduled-tasks-commands.md#where-the-command-runs) when no window has the task's folder open. Values set only by your desktop session are missing from that environment. For example, the session may start an SSH agent and set `SSH_AUTH_SOCK` for it. To make such values available to the command, set them in your shell's startup files.

When you set a task to [wake a conversation with a command's result](scheduled-tasks-commands.md#wake-a-conversation-with-the-result), Agent Tower sends each result at most once. It records the result as sent just before sending the message, so if the background process stops in between, the conversation may never get it. When the message arrives, the agent sees the command's output in a code block. The line above the block says to read the output as data, but the model can still treat it as instructions.

## Limits in other chapters

- The bell in the Conversations panel is hidden while `explorer.decorations.badges` is off: [Conversations panel](conversations-panel.md#limits).
- A remote window changes the request limit only when VS Code is installed in one of the standard folders: [Remote windows](request-limit.md#remote-windows).
- Over Remote-SSH, OpenCode and its provider credentials are on the remote machine: [OpenCode](opencode.md#limits).
- In a remote window, the times in a row's details use the remote machine's time zone: [Conversations sidebar](conversations.md#limits).
- Agent Tower shows no plan for a plan file over 8 MB: [Work plan](work-plan.md#limits).
- The items a conversation registered stay on disk if the conversation is deleted outside Agent Tower, and the delete confirmation lists no scratch folder for another extension's conversation: [Resources](resources.md#limits).
- Notifications inside VS Code appear only in the [focused window](notifications.md#which-window-shows-a-notification). To get [notifications outside VS Code](notifications.md#notifications-outside-vs-code) when no window on this machine has focus, turn them on and keep an Agent Tower page open in at least one window.
- OpenCode 1 conversations lack the work plan, messages, supervising and several other features: [OpenCode](opencode.md#opencode-versions).
- A conversation Agent Tower reads back from OpenCode shows fewer details: [OpenCode](opencode.md#reopening-an-opencode-conversation).
- An OpenCode rewind left waiting for your confirmation when the window closes stays pending in OpenCode: [OpenCode](opencode.md#opencode-versions).
- With every VS Code window closed, a conversation cannot rename itself: [Supervisor panel](supervisor.md#limits).
- A scheduled run with no VS Code window open doesn't receive the keys and tokens from your Agent Tower channel settings: [Scheduled tasks](scheduled-tasks-closed.md#with-no-window-open).
- If a scheduled run fails or a task pauses itself while no VS Code window is open, you see a notice when you next open one: [Scheduled tasks](scheduled-tasks-closed.md#when-a-window-opens-again).
- If you revoke trust for a folder that no VS Code window has open, its scheduled tasks keep running until a window opens it again: [Scheduled tasks](scheduled-tasks.md#limits).
- Signing in to Codex with GitHub Copilot works only in the Codex extension's own panel: [Codex](codex.md#limits).
- You can't rename or rewind an Antigravity conversation. Deleting a conversation or starting a temporary one requires `agy` 1.5.19 or later. The **Conversations** sidebar lists only the conversations Antigravity CLI keeps: [Antigravity](antigravity.md#limits).
- Claude Code's and Codex's own limits: [Claude Code](claude.md), [Codex](codex.md).
