# Notifications and the status bar

You can see how many conversations need you across all VS Code windows on this machine. The window you're working in shows an Agent Tower notification when a conversation starts waiting for you or stops with a reply you haven't read.

![The status bar entry and its hover, listing one conversation with a question in its plan](../images/shots/status.png)

## The status bar count

Look for the speech-bubble icon on the right of the status bar. The entry reads `1 conversation needs you` or `N conversations need you`. When none need you, it reads `Conversations M`, where `M` is the number of running conversations in this workspace.

A conversation needs you while it waits for you to approve a tool call, answer a question, make a choice, or review its plan. It also needs you when its chat page holds [a message from another conversation](messages.md#messages-held-for-you-to-review) in the message box for you to review and send.

In the [Conversations sidebar](conversations.md#read-a-row), a conversation that needs you has a red dot, or a red ring while its agent is still running. The status bar counts each conversation once, across all projects, including the conversation in front of you. An unread reply alone doesn't count, but you can get a notification for it. See [When a notification is shown](#when-a-notification-is-shown).

The badge on the panel's **Conversations** tab shows the same number as the status bar. The badge on the **Conversations** sidebar icon and the `Needs input` count in the sidebar's filter menu count only conversations in this window's [project](conversations.md#what-the-list-shows).

### Which conversations count

[Temporary conversations](temporary-conversations.md) don't count. With [`agentTower.sessions.hideBackground`](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations) on, the default, the count also excludes background runs, sub-agents and empty conversations.

When a conversation asks you a question in its work plan after your last message, the question counts right away, even while the turn is still running.

A plan question keeps counting after the turn ends and after the conversation stops. For a stopped conversation that no window or terminal has open, it counts only until 14 days after the conversation was last active.

For a conversation added by another extension, plan questions count only if that extension reports the time of your last message.

For a project that no VS Code window on this machine has open, the count includes only running conversations that a window reports as waiting for you.

## See which conversations need you

Hover over the status bar entry to see which conversations need you. Click it to focus the **Conversations** view in the panel. When no conversation needs you, the hover reads `Agent Tower: show the conversations of this workspace`.

The list starts with `N conversations need you:`. Under `Waiting for your answer to a question in their plan:`, each line reads `<title> · N questions`.

Under `Waiting for you to approve something or answer:`, the title is followed by what the conversation is waiting for in parentheses, such as `(approve Bash: npm test)`. If its plan also has questions for you, the line includes ` · N questions`.

Each group lists up to 10 conversations. A line such as `and 3 more` counts the rest of that group. For a conversation from another project, the line ends with ` · in <project>`, or ` · in another project` if the project's name isn't known.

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

With the **Conversations** panel views turned off (`agentTower.conversationsView`), the status bar entry appears only while a conversation needs you. Click it to open a list with the placeholder `Conversations waiting for you or with an unread reply`. Conversations that need you come first, followed by those that stopped with a reply you haven't read.

Beside each title, you see what the conversation is waiting for, such as `waiting for you to approve Bash: npm test` or `2 questions`. An unread reply shows `finished`. The same line shows the project if it's another project, and the agent; the folder appears below.

Pick a conversation to open it. You can open this list at any time with **Agent Tower: Show the Conversations That Need You**. If the list is empty, you see `No conversation needs you now.`

## When a notification is shown

You get a notification when a conversation starts waiting for you. You also get one when a conversation stops with a reply you haven't read and is still stopped 5 seconds later.

![A notification that a conversation is waiting for you, with its Open and Dismiss buttons](../images/shots/notification.png)

Notifications cover conversations in any project in any VS Code window on this machine. They include conversations whose agents keep running in Agent Tower's background process after you close the chat tab. Agents keep running with `agentTower.chat.runInBackground` on, the default. See [Conversations in the background](chat.md#conversations-in-the-background).

When a conversation asks you a plan question, you get one notification with the question's text at the end of that turn. It comes only if the question is less than an hour old by then. You don't get another notification for the same question, even if later turns leave it unanswered or a timer runs the conversation again after each turn.

When one turn leads straight into the next, as with a queued message, you get a notification when the last turn ends. A reply that shows up as unread after the conversation has already stopped doesn't trigger a notification unless there's a newer turn.

A window shows no notifications during its first 10 seconds. If a conversation is already waiting for you or has an unread reply when you open the window, that window won't notify you about it, except for a wait whose tab you then close (see [Which window shows a notification](#which-window-shows-a-notification)). Changes within 2 seconds of each other arrive together, with one notification per conversation.

### Which turns count as yours

For an unread reply, you get a notification only if the turn counts as yours. Turns started by timers, such as a scheduled prompt or a Codex wake-up, don't count as yours. Neither do turns started by a message from another conversation or an event from outside the conversation.

A sub-agent's report or a message it sends while running can also start a turn. That turn doesn't count as yours, so its reply counts as unread without a notification.

When a background task ends, Claude Code tells the agent. A turn started this way counts as yours because it continues work you asked for. You don't get a notification when background work ends more than 10 minutes after the reply.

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

You see notifications only in the VS Code window that has focus. That window skips the conversation in front of you and any conversation open in one of its tabs or in its **Agent Tower Chat** sidebar. A skipped conversation still counts in the status bar, and its chat tab icon shows what it's doing.

Close the tab while the conversation is waiting for you, and you'll get a notification a few seconds later if its agent keeps running in the background, because no tab shows the conversation anymore.

While no VS Code window has focus, Agent Tower keeps the notification. It appears once when a window gets focus, provided the conversation still needs you in the same way. Once one window shows it, the other windows don't show it again.

There's no system notification outside VS Code.

## Open the conversation from a notification

Select **Open** to bring the conversation and the VS Code window that shows it to the front. Select **Dismiss** to close the notification.

If you closed the tab and its agent is still running in Agent Tower's background process, **Open** reopens the tab in your current window without asking the other windows first. Otherwise, Agent Tower asks the other windows where the conversation is open and waits up to 5 seconds for a reply. The window that answers brings the conversation to the front.

When no window shows the conversation, Agent Tower opens its own Claude Code, Codex or OpenCode conversation in your current window. A conversation added by another extension opens in your current window only if that extension can open it there. Otherwise you see `"<title>" is not open in any VS Code window on this machine.`

## Turn notifications off

You can turn off all notifications or just one kind. The status bar count stays the same.

Turn off `agentTower.notifications.enabled` to stop all notifications. To stop notifications for conversations waiting for you, turn off `agentTower.notifications.waiting`. This includes plan questions and held messages from other conversations.

Turn off `agentTower.notifications.finished` to stop notifications for unread replies from conversations that have stopped. Agent Tower drops notifications while their setting is off. Turning it back on doesn't bring them back.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.notifications.enabled` | `true` | Shows notifications; off turns off both kinds below |
| `agentTower.notifications.waiting` | `true` | Notifications for conversations waiting for you |
| `agentTower.notifications.finished` | `true` | Notifications for conversations that stopped with a reply you have not read |
| `agentTower.conversationsView` | `true` | Also decides what a click on the status bar entry does (see [Conversations panel](conversations-panel.md#settings)) |

## Limits

Your VS Code windows share counts and notifications through the `~/.agent-work-plan` folder on the machine where the extension runs. A Remote-SSH window receives counts and notifications only from windows connected to the same machine. See [Known limits](known-limits.md#windows-of-one-machine).

When you select **Open**, Agent Tower brings another window to the front with VS Code's `code` command. It opens that window's saved workspace file or its first folder. It can't bring a window with no folder open or an untitled workspace to the front this way. See [Known limits](known-limits.md#bringing-another-window-to-the-front).

Notifications are always in English. When you set VS Code's display language to Simplified Chinese, the status bar entry and its hover are in Chinese. The hover for the panel's **Conversations** tab badge and the pick list's placeholder are also in Chinese.

Agent Tower learns your time zone from the [**Answer** view](conversations-panel.md#answer-a-question) or an Agent Tower chat page. Until then, notifications use the clock of the machine running the extension and show the zone's name after the time, as in `[14:05 UTC]`.

## See also

- [Conversations sidebar](conversations.md)
- [Conversations panel](conversations-panel.md)
- [Messages between conversations](messages.md)
- [Settings and commands](settings.md)