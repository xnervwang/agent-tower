# Notifications and the status bar

You can see how many conversations need you across all VS Code windows on this machine. In the window you're working in, Agent Tower notifies you when an agent pauses for your input or finishes a turn with a reply you haven't read. Turn on [notifications outside VS Code](#notifications-outside-vs-code) to see them while you work in another app.

![The status bar entry and its hover, listing three conversations that need you](../images/shots/status.png)

## The status bar count

Look for the speech-bubble icon on the right of the status bar. The entry reads `1 conversation needs you` or `N conversations need you`. Both the icon and the text use your theme's chart blue. On a status bar where that blue is hard to read, such as the blue bar of Dark+ and Light+ or the bar while you debug, the entry keeps the status bar's own text colour instead. To pick the colour yourself, set `agentTower.statusBar.attentionForeground` in `workbench.colorCustomizations`, for example `"agentTower.statusBar.attentionForeground": "#ffffff"`. When no conversations need you, the entry uses the status bar's own colours and reads `Conversations M`, where `M` is the number of running conversations in this workspace.

A conversation needs you while it waits for you to approve a tool call, answer a question, make a choice, or review its plan. It also needs you while Claude Code holds [a message from another session](claude.md#claude-codes-dialogs-cards-and-commands) for you to review. The [Conversations panel](conversations-panel.md#which-conversations-it-lists) shows `at a permission prompt` if the conversation is waiting for you in its chat, or `needs you` if it has a question for you only in its [work plan](work-plan.md).

In the [Conversations sidebar](conversations.md#read-a-row), a conversation that needs you has a red dot. If its plan has a question for you, the dot stays green while a turn is still running. The status bar counts each conversation once, across all projects, including the conversation in front of you. An unread reply alone doesn't count, but you can get a notification for it. See [When a notification is shown](#when-a-notification-is-shown).

The badge on the panel's **Conversations** tab shows the same number as the status bar. The **Conversations** sidebar icon's badge and the `Needs input` count in the sidebar's filter menu count only conversations in this window's [project](conversations.md#what-the-list-shows). Each scheduled task on this machine [waiting for your approval](scheduled-tasks-models.md#approve-or-reject-a-models-task) adds one to the icon's badge.

### Which conversations count

[Temporary conversations](temporary-conversations.md) don't count. With [`agentTower.sessions.hideBackground`](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations) on, the default, the count also excludes background runs, sub-agents and empty conversations.

When a conversation asks you a question in its work plan after your last message, the question counts right away, even while the turn is still running.

A plan question stays in the count after the turn ends and after the conversation stops. For a stopped conversation that no window or terminal has open, it counts only until 14 days after the conversation was last active.

Plan questions in a conversation added by another extension count only if that extension reports the time of your last message.

For a project that no VS Code window on this machine has open, the count includes only running conversations that a window reports as waiting for you.

## See which conversations need you

Hover over the status bar entry to see the list. Click it to focus the **Conversations** view in the panel. When no conversation needs you, the hover reads, for example, `Agent Tower: 2 conversations running in this workspace. Click to show its conversations.`

The list starts with `N conversations need you:`. Each line in the `Waiting for your answer to a question in their plan:` group reads `<title> · N questions`.

In the `Waiting for you to approve something or answer:` group, the title is followed by what the conversation is waiting for in parentheses, such as `(approve Bash: npm test)`. If its plan also has questions for you, the line includes ` · N questions`.

Each group lists up to 10 conversations, then a line such as `and 3 more` for the rest. For a conversation from another project, the line ends with ` · in <project>`, or ` · in another project` if the project's name isn't known.

| The conversation waits for | In parentheses after its title |
| --- | --- |
| Approval of a named tool | `approve Bash` |
| Approval of a named tool, with a description of the call | `approve Bash: npm test` |
| Approval, with no tool named | `approval` |
| An answer to a question | `a question` |
| A plan to review | `a plan to review` |
| A choice | `a choice` |
| An answer to a question in its plan | `a question in its plan` |
| A held message from another conversation | `a message to review` |

### With the Conversations panel views turned off

When `agentTower.conversationsView` is off, the status bar entry appears only while a conversation needs you. Click it to open a list with the placeholder `Conversations waiting for you or with an unread reply`. Conversations that need you come first, followed by finished conversations whose reply you haven't read.

Beside each title is the reason, such as `waiting for you to approve Bash: npm test` or `2 questions`. An unread reply shows `finished`. The same line shows the agent, and the project if it's another one; the folder appears below it.

Pick a conversation to open it. If the list is empty, you see `No conversation needs you now.`

## When a notification is shown

You get a notification when a conversation starts waiting for you. You also get one when a conversation stops with a reply you haven't read and stays stopped for 5 seconds.

![A notification that a conversation is waiting for you, with its Open and Dismiss buttons](../images/shots/notification.png)

Notifications cover conversations in any project in any VS Code window on this machine. If you close a conversation's chat tab and its agent keeps running in Agent Tower's background process, you still get a notification when the conversation starts waiting for you. Agents keep running with `agentTower.chat.runInBackground` on, the default. See [Conversations in the background](background.md).

When a conversation asks you a plan question, you get one notification with the question's text at the end of that turn. It comes only if the question is less than an hour old by then. You don't get another notification for the same question, even if later turns leave it unanswered or a timer runs the conversation again after each turn.

When one turn leads straight into the next, as with a queued message, you get a notification when the last turn ends. A reply that shows up as unread after the conversation has already stopped doesn't trigger a notification unless there's a newer turn.

A window shows no notifications during its first 10 seconds. If a conversation is already waiting for you or has an unread reply when you open the window, that window won't notify you about it, unless the conversation is waiting for you and you then close its tab (see [Which window shows a notification](#which-window-shows-a-notification)). Changes within 2 seconds of each other arrive together, with one notification per conversation.

### Which turns count as yours

For an unread reply, you get a notification only if the turn counts as yours. Turns started by timers, such as a scheduled prompt or a Codex wake-up, don't count as yours. Neither do turns started by a message from another conversation or an event from outside the conversation.

In Claude Code conversations, a message a sub-agent sends while running can also start a turn. That turn doesn't count as yours either.

When a background task ends or a sub-agent hands back its report, Claude Code tells the agent. A turn started this way counts as yours because it continues work you asked for. You don't get a notification when background work ends more than 10 minutes after the reply.

### When you get no notification for a reply

Agent Tower skips the `"<title>" finished.` notification in these cases:

- No VS Code window on this machine shows the conversation in a tab or in the **Agent Tower Chat** sidebar.
- A [supervisor](supervisor.md) manages it.
- It's a [temporary conversation](temporary-conversations.md).
- A supervisor sent the message that started the turn, and you didn't write anything before the turn ended.

The reply still counts as unread, and its row in the [Conversations sidebar](conversations.md#read-a-row) keeps the unread bell.

### What the notification says

Each notification starts with the time in your time zone, such as `[14:05]`. A time on another day includes the date, as in `[Nov 25 20:05]`. Next comes the agent's name, then the message, such as `Codex: "<title>" finished.`

| The conversation | The notification says |
| --- | --- |
| Waits for you to approve a tool, such as Bash | `"<title>" is waiting for you to approve Bash.` |
| Waits for you to approve a tool call, described by its command, file, address or pattern | `"<title>" is waiting for you to approve Bash: npm test.` |
| Waits for your approval, with no tool named | `"<title>" is waiting for your approval.` |
| Asks you a question | `"<title>" has a question for you.` |
| Has a plan for you to review | `"<title>" has a plan for you to review.` |
| Waits for you to choose | `"<title>" is waiting for you to choose.` |
| Asks you a question in its plan | `"<title>" has a question for you in its plan: <the question, up to 120 characters>` |
| Holds a message from another conversation for you | `"<title>" has a message from another conversation for you to review.` |
| Waits for you without saying why | `"<title>" is waiting for you.` |
| Stopped with a reply you have not read | `"<title>" finished.` |

The notification shows up to 120 characters of a plan question or the description of a tool call that needs approval. Shortened text ends in `…`.

## Which window shows a notification

You see notifications only in the VS Code window that has focus. It doesn't notify you about the conversation in front of you or any conversation open in one of its tabs or in its **Agent Tower Chat** sidebar. Such a conversation still counts in the status bar, and its [chat tab icon](chat.md#a-chat-tabs-icon) shows what it's doing.

Close the tab while the conversation is waiting for you, and you'll get a notification a few seconds later if its agent keeps running in the background.

While no VS Code window has focus, Agent Tower keeps the notification. It appears once, in the first window to get focus, as long as the conversation is still waiting for you or its reply is unread.

To get a notification while you're in another app, turn on [notifications outside VS Code](#notifications-outside-vs-code).

## Notifications outside VS Code

Turn on `agentTower.systemNotifications` to get notifications from your operating system while you work in another app. The setting is off by default and covers Claude Code, Codex, OpenCode and Antigravity conversations in Agent Tower; VS Code saves it only in **User** settings on the computer you're using. The Claude Code extension uses `claudeCode.systemNotifications` for notifications from its own panel.

When no VS Code window connected to this machine has focus, your operating system shows each notification Agent Tower [keeps for VS Code](#which-window-shows-a-notification). You get system notifications even for conversations open in a tab or in the **Agent Tower Chat** sidebar of any of those windows.

The [settings for waiting conversations and unread replies](#turn-notifications-off) also control system notifications. A window shows no system notifications during its [first 10 seconds](#when-a-notification-is-shown) or when one of the [exceptions for unread replies](#when-you-get-no-notification-for-a-reply) applies.

A window can show a system notification only while it has an Agent Tower page open: a chat tab for any agent, the **Agent Tower Chat** sidebar, or the **Agent Tower - Conversations** list. The list must be in view to count. If several windows qualify, only one shows the notification for a conversation.

### What the system notification says

The notification uses the conversation's title if there is one, or the agent's name otherwise. Agent Tower cuts long titles at a word boundary. The 60-character limit includes the final `…`.

The one-line message uses the same wording as the Claude Code extension's system notifications. For Codex, OpenCode and Antigravity, you see the matching name in place of `<agent>`.

| The conversation | Claude Code | Codex, OpenCode or Antigravity |
| --- | --- | --- |
| Starts waiting for you | `Claude needs your answer.` | `<agent> needs your answer.` |
| Stops with a reply you haven't read | `Claude is ready for your next message.` | `<agent> is ready for your next message.` |
| Stops after its latest turn ended with an error | `Claude Code stopped unexpectedly.` | `<agent> stopped unexpectedly.` |

### When you return to VS Code

Whether you click the system notification or choose [**Open** on a VS Code notification](#open-the-conversation-from-a-notification), the conversation opens and its VS Code window comes to the front.

Agent Tower takes the system notification down when any VS Code window connected to this machine gets focus. Agent Tower also clears it when the conversation no longer needs you, when you read the reply, or when you turn off `agentTower.systemNotifications`.

Even if no window had an Agent Tower page open for a system notification, the window you return to shows the notifications it kept. It skips conversations already open there. For each other conversation that still needs your input or has an unread reply, you see one notification.

### Get notifications from a Remote-SSH window

Agent Tower runs on the remote machine, but the system notification appears on your own computer, where you have VS Code open. Only [windows connected to the same machine](#limits) share notifications. While you work in a local VS Code window, none of the remote windows has focus, so a remote conversation can still notify you.

### Check notifications on your computer

VS Code on Linux, Windows and macOS gives its pages the permission they need to show system notifications. You don't get a separate prompt from Agent Tower.

On macOS, you get a permission prompt the first time VS Code tries to show a notification. macOS remembers your answer. If you denied the request, turn on notifications for VS Code in **System Settings** > **Notifications**. Notifications don't appear while a Focus mode such as **Do Not Disturb** is on.

On Windows, check that notifications from VS Code are on in **Settings** > **System** > **Notifications**. Notifications don't appear while **Do not disturb** is on. Windows shows notifications for VS Code installations with a Start menu shortcut, which the installer adds.

On Linux, your desktop session needs a notification service to show system notifications.

## Open the conversation from a notification

Select **Open** to bring the conversation, and its VS Code window, to the front.

When your window doesn't show the conversation, these all work the same way:

- **Open** on a notification
- A conversation link on a chat page or in a [plan bar](plan-bar.md)
- A row or its arrow in the **Conversations** view
- A conversation you pick from the status bar entry
- A [supervisor's](supervisor.md) badge or label

If another VS Code window on this machine shows the conversation, that window shows the conversation and comes to the front.

Otherwise, the conversation opens in its project's window, the one whose **Conversations** sidebar lists it. If several windows list the conversation, Agent Tower picks the one with the deepest workspace folder that contains the conversation's working folder. For example, a worktree's own window takes precedence over the window of its parent repository. If your current window matches as closely as another, the conversation opens here.

If another window is the project's window, it opens the conversation and comes to the front. The status bar of the window you were in shows `Opened in <project>` for 5 seconds, with the other window's project name, and you get no notification. If that window doesn't take the request within 5 seconds or takes it and can't open the conversation, you see `"<title>" did not open in the VS Code window for <project>.` with **Open Here**.

If your current window is the project's window, the conversation opens here. If you closed its tab and its agent still runs in Agent Tower's background process, the tab reopens right away.

### If no window of the project is open

Nothing opens until you choose a button. You see `"<title>" belongs to <project>, which has no VS Code window open.`, where `<project>` is the name of the conversation's working folder. This applies to Claude Code, Codex, Antigravity and OpenCode whether or not the agent still runs in the background process.

**Open Here** opens the conversation in your current window, even for a Claude Code or Codex conversation this window has never listed. If it can't open here, you see `"<title>" could not be opened in this window.`

**Open Its Folder in a New Window** is available only if the working folder exists. Select it to open a new VS Code window on that folder. For a Claude Code conversation under `.claude/worktrees/<name>`, that folder is the worktree itself. If the new window lists the conversation in its **Conversations** sidebar within 3 minutes of your click, it opens the conversation and comes to the front.

If Agent Tower can't identify the working folder, you see `"<title>" is not open in any VS Code window on this machine, and Agent Tower cannot identify its project.` with **Open Here** only.

### Supervisor badges and Restricted Mode

There's one exception when you select a supervisor's badge or label. If the supervisor belongs to your current project but no window shows it and its agent doesn't run in Agent Tower's background process, the supervisor won't open. You see `"<title>" is not open in any VS Code window on this machine.`

In Restricted Mode, if you use any method in [Open the conversation from a notification](#open-the-conversation-from-a-notification), the conversation opens in your current window when its agent can open conversations there. Otherwise, you see `"<title>" is not open in any VS Code window on this machine.`

## When the list archives or deletes conversations

When the **Conversations** list archives or deletes conversations [on its own](archive-and-delete.md#what-the-list-archives-and-deletes-on-its-own), you get one notification in the project's focused VS Code window. The notification includes a **Show Archived** button if any conversations were archived. Turning off `agentTower.notifications.enabled` stops these notifications (see [Turn notifications off](#turn-notifications-off)). [Archive and delete conversations](archive-and-delete.md#get-notified-when-the-list-archives-or-deletes) lists the exact messages for archiving or deleting one conversation or several, and for conversations whose agent refuses the deletion.

## Turn notifications off

You can turn off all notifications or just one kind. The status bar count stays the same.

Turn off `agentTower.notifications.enabled` to stop all notifications. The `agentTower.notifications.waiting` setting controls whether you're notified when a conversation starts waiting for you. This includes plan questions and held messages from other conversations.

The `agentTower.notifications.finished` setting controls whether you're notified when a conversation stops with a reply you haven't read. Agent Tower drops notifications while their setting is off. Turning it back on doesn't bring them back.

All three settings also control [notifications outside VS Code](#notifications-outside-vs-code). To stop only those, turn off `agentTower.systemNotifications`.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.notifications.enabled` | `true` | Shows notifications; off turns off both kinds below and notifications about conversations the list archives or deletes on its own |
| `agentTower.notifications.waiting` | `true` | Notifications for conversations waiting for you |
| `agentTower.notifications.finished` | `true` | Notifications for conversations that stopped with a reply you have not read |
| `agentTower.systemNotifications` | `false` | Shows [notifications outside VS Code](#notifications-outside-vs-code) when no VS Code window on this machine has focus |
| `agentTower.conversationsView` | `true` | Also decides what a click on the status bar entry does (see [Conversations panel](conversations-panel.md#settings)) |

## Limits

Your VS Code windows share counts and notifications through the `~/.agent-work-plan` folder on the machine where the extension runs. In a Remote-SSH window, the extension runs on the remote machine, so the window shares them only with other windows connected there. See [Known limits](known-limits.md#vs-code-windows-on-one-machine).

To bring another window to the front, Agent Tower runs VS Code's `code` command with that window's folder or saved workspace. It passes the window's user data folder with `--user-data-dir`, using the folder you gave at startup if you started VS Code with your own. Agent Tower runs the remote `code` command without that option in a Remote-SSH window. It cannot bring a window with no folder open or an untitled workspace to the front. See [Known limits](known-limits.md#bringing-another-window-to-the-front).

Notifications are always in English. When you set VS Code's display language to Simplified or Traditional Chinese, the status bar entry and the pick list's placeholder appear in Chinese. You also see Chinese text when you hover over the entry or the badge on the panel's **Conversations** tab.

Agent Tower learns your time zone from the [**Answer** view](conversations-panel.md#answer-a-question) or an Agent Tower chat page. Until then, notifications use the clock of the machine running the extension and show the zone's name after the time, as in `[14:05 UTC]`.

## See also

- [Conversations sidebar](conversations.md)
- [Conversations panel](conversations-panel.md)
- [Messages between conversations](messages.md)
- [Settings and commands](settings.md)