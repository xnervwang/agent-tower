# Notifications and the status bar

Agent Tower counts conversations that need you across all VS Code windows on this machine. The window you're working in shows a notification when a conversation needs you or stops with a reply you haven't read.

![The status bar entry and its hover, listing one conversation with a question in its plan](../images/shots/status.png)

## The status bar count

The status bar reads `N conversations need you` when at least one conversation is waiting for you. Otherwise, it reads `Conversations M`, where `M` is the number of running conversations in your workspace.

A conversation needs you when it asks for permission to run a tool, asks you to make a choice, or waits for your answer on a question form. It also needs you when it asks you to review its plan, when a message from another conversation waits in its message box for you to review, or when its plan asks a question after your last message. Look for a red dot or red ring in the **Conversations** sidebar.

`N` counts each waiting conversation once, whatever its project, including the conversation in front of you. An unread reply alone does not count toward `N`; you can get a notification for it instead (see [When a notification is shown](#when-a-notification-is-shown)).

The panel's **Conversations** tab has a badge with the same `N`. The badge on the **Conversations** sidebar icon and the sidebar's `Needs you` chip count only conversations in this window's project.

### Which conversations count

[Temporary conversations](temporary-conversations.md) don't count. When [`agentTower.sessions.hideBackground`](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations) is on, the count also excludes background runs, sub-agents and empty conversations.

A plan question still counts after the turn ends and after the conversation stops. If the stopped conversation isn't open in any window, it stops counting 14 days after it was last active. Agent Tower's Claude Code, Codex and OpenCode pages always report the time of your last message. For a conversation added by another extension, plan questions count only if that extension reports the time of your last message.

For projects that aren't open in any VS Code window on this machine, the count includes only running conversations that a window reports as waiting for you.

## See which conversations need you

Hover over the status bar entry for the list. Click the entry to focus the **Conversations** view in the panel.

The hover groups conversations under two headings: `Waiting for your answer to a question in their plan:` and `Waiting for you to approve something or answer:`. Each group lists up to 10 conversations, followed by a line counting the rest of that group, such as `and 3 more`. A conversation from another project has ` · in <project>` at the end of its line.

With `agentTower.conversationsView` off, the entry appears only when `N` is above zero. Clicking it opens a list of conversations to pick from. It includes those that need you and those that stopped with an unread reply.

Run **Agent Tower: Show the Conversations That Need You** to open that list at any time. If the list is empty, you see `No conversation needs you now.`

## When a notification is shown

You get a notification when a conversation starts waiting for you, or when it stops with an unread reply and is still stopped 5 seconds later. Notifications cover conversations running in any VS Code window on this machine, across all projects. They also cover conversations whose agents keep running in Agent Tower's background process after you close the chat tab. This happens when `agentTower.chat.runInBackground` is on, as it is by default.

A plan question triggers one notification with the question's wording. If later turns leave the same question unanswered, you don't get another notification for it, even if a timer runs the conversation again after each turn. You only get that notification if the question was asked less than an hour ago.

No notification comes when another turn starts as soon as one ends, as with a queued message, or when only the unread envelope appears on its row. You don't get one for a reply to a turn you didn't start, such as one started by a timer or by a message from another conversation. When Claude Code's notice that a background command finished starts a turn, the turn counts as yours because it carries on work you asked for. If a sub-agent's report or message starts a turn, its reply counts as unread but doesn't trigger a notification. Background work that ends more than 10 minutes after the reply doesn't trigger a notification either.

![A notification that a conversation is waiting for you, with its Open and Dismiss buttons](../images/shots/notification.png)

A window shows no notifications during its first 10 seconds. Changes within 2 seconds arrive together, with one notification per conversation.

### What the notification says

| The conversation | The notification says |
| --- | --- |
| Waits for you to approve a tool, such as Bash | `"<title>" is waiting for you to approve Bash.` |
| Waits for you to approve a tool, and its agent says what the call is about (its command or file) | `"<title>" is waiting for you to approve Bash: npm test.` The status bar's hover says `(approve Bash: npm test)` after the title |
| Waits for your approval, with no tool named | `"<title>" is waiting for your approval.` |
| Asks you a question | `"<title>" has a question for you.` |
| Has a plan for you to review | `"<title>" has a plan for you to review.` |
| Waits for you to choose | `"<title>" is waiting for you to choose.` |
| Asks you a question in its plan | `"<title>" has a question for you in its plan: <the question, up to 120 characters>` |
| Holds a message from another conversation for you | `"<title>" has a message from another conversation for you to review.` |
| Waits for you without saying why | `"<title>" is waiting for you.` |
| Stopped with a reply you have not read | `"<title>" finished.` |

Each notification starts with the time in your time zone, such as `[14:05]` (see [Limits](#limits) for the time before Agent Tower knows your time zone). For a notification from another day, the timestamp includes the date: `[Nov 25 20:05]`. The text after the timestamp starts with the agent's name, as in `Codex: "<title>" finished.`

## Which window shows a notification

Only the VS Code window you're working in shows notifications. It skips the conversation in front of you and any conversation open in one of its tabs or in its sidebar. If you close the tab while the conversation is waiting for you and its agent keeps running in the background, you get a notification about 5 seconds later because no tab shows the conversation anymore. A tab's dot shows the conversation's state, and the status bar counts conversations waiting for you.

If no VS Code window has focus when a notification arrives, you see it once when a window regains focus, provided the conversation still needs you. There is no system notification outside VS Code.

## Open the conversation from a notification

Click **Open** to bring the conversation and the window that shows it to the front. Click **Dismiss** to close the notification.

If you closed the tab and the agent is still running in Agent Tower's background process, the tab reopens in your current window without checking other windows first. If the conversation isn't open, Agent Tower opens its Claude Code, Codex and OpenCode conversations in your current window. If another extension added the conversation, it opens in your current window only if that extension can open it there. Otherwise you see `"<title>" is not open in any VS Code window on this machine.`

## Turn notifications off

You can turn off all notifications or just one kind. The status bar count stays the same.

- Turn off `agentTower.notifications.enabled` for all notifications.
- Turn off `agentTower.notifications.waiting` for conversations waiting for you, including plan questions and held messages from other conversations.
- Turn off `agentTower.notifications.finished` for unread replies from conversations that have stopped.

Agent Tower discards the notifications that come while they're turned off.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.notifications.enabled` | `true` | Shows notifications; off turns off both kinds below |
| `agentTower.notifications.waiting` | `true` | Notifications for conversations waiting for you |
| `agentTower.notifications.finished` | `true` | Notifications for conversations that stopped with a reply you have not read |
| `agentTower.conversationsView` | `true` | Also decides what a click on the status bar entry does (see [Conversations panel](conversations-panel.md#settings)) |

## Limits

- VS Code windows share these counts and notifications through `~/.agent-work-plan` on the machine the extension runs on, so a Remote-SSH window hears only from the windows on that machine (see [Known limits](known-limits.md#windows-of-one-machine)).
- **Open** brings the other window to the front with VS Code's `code` command, which needs that window to have a local folder or a saved workspace open, and does not reach a VS Code started with its own `--user-data-dir` (see [Known limits](known-limits.md#bringing-another-window-to-the-front)).
- The notifications are in English. When VS Code's display language is Simplified Chinese, the status bar entry's text, hover and badge are in Simplified Chinese.
- Until Agent Tower learns your time zone from the [**Answer** view](conversations-panel.md#answer-a-question) or an Agent Tower chat page, a notification shows the time on the machine the extension runs on, with the zone's name after it, such as `[14:05 UTC]`.

## See also

- [Conversations sidebar](conversations.md)
- [Conversations panel](conversations-panel.md)
- [Messages between conversations](messages.md)
- [Settings and commands](settings.md)
