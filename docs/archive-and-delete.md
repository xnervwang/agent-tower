# Archive and delete conversations

You can archive a conversation in Agent Tower to move it to the **Archived sessions** section of the **Conversations** sidebar, where you can still open it; this doesn't archive it in the agent's own app. Archiving also starts the conversation's countdown to deletion. Nothing else changes: messages and scheduled tasks still reach it, and an archived supervisor keeps leading its conversations. The chat pages' [history list](chat.md#moving-between-messages-and-conversations) has an **Archived sessions** section too. You can find archived conversations by searching the list. After a set number of days without a message, a conversation moves to **Archived sessions** automatically. You can also delete a conversation yourself, whether it's archived or not.

## Archive or restore a conversation

Click **Archive** on a conversation's row or choose **Archive** from its menu. You can archive any conversation this way, even one that's open or running. Archiving removes the conversation from its group and unpins it without stopping it or closing it.

From a chat tab, choose **Archive Conversation** from the tab's right-click menu or the **...** menu in the editor title bar. The tab shows `Archived "<title>". It stays open here, and the conversation list shows it under Archived.`

### Restore an archived conversation

In the sidebar's **Archived sessions**, the most recently archived conversations come first. An archived conversation stays there when you open it or send it a message, from its [chat page](chat.md) or another program.

To move an archived conversation to **Ungrouped**, click **Unarchive** on its row or in its menu. To archive or restore more than one at a time, [select several conversations](organize-conversations.md#select-several-conversations) first.

## What the list archives and deletes on its own

By default, the list archives a conversation after 14 days without a message and deletes it 90 days after archiving it. To change how long the list waits before archiving, set `agentTower.sessions.archiveAfterDays`. Set it to 0 to turn off automatic archiving. If you leave it unset, the list uses the Claude Code extension's `claudeCode.archiveInactiveSessions` from your user settings, where Never is 0.

When you unarchive a conversation, the wait before archiving starts over. The list counts from when the conversation was unarchived, or from its last message if that's more recent.

With `agentTower.sessions.deleteArchived` on (the default), the list counts the days until deletion from the time the conversation was archived or its last message, whichever is later. `agentTower.sessions.deleteAfterDays` sets the number of days and defaults to 90.

When more than one row applies to a conversation, a No in any of them wins.

| A conversation that is | Archived on its own | Deleted on its own, once archived | Deleted by hand |
| --- | --- | --- | --- |
| Pinned | No | No | No |
| Open in any window, terminal or program | No | No | Not until it is closed |
| Running, or waiting for you | No | No | Not until it stops |
| In a group | No | Archiving takes it out of its group | Yes |
| Unread, or with a question for you | No | Yes | Yes |
| None of these | After `agentTower.sessions.archiveAfterDays` days without a message | After `agentTower.sessions.deleteAfterDays` days once archived | Yes |

Agent Tower can delete its own Claude Code, Codex and OpenCode conversations. For [Antigravity](antigravity.md#delete-an-antigravity-conversation) conversations, Agent Tower needs the delete command in `agy` 1.5.19 or later. If Agent Tower can't delete an archived Antigravity conversation, you can point to its row to see the reason in place of a countdown, for example `Not deleted automatically: Antigravity CLI 1.5.18 cannot delete conversations; update it to 1.5.19 or later`. If another extension adds a conversation but can't delete it, the list never deletes it and doesn't offer **Delete...** in its menu.

In a trusted workspace, the list checks the project at most once an hour, and only one window of the project checks at a time. It also checks half a second after you change `agentTower.sessions.archiveAfterDays`, `agentTower.sessions.deleteArchived` or `agentTower.sessions.deleteAfterDays`. Both checks skip [temporary conversations](temporary-conversations.md).

When the conversation list deletes an archived conversation automatically, you don't see a list of items to confirm. After the agent deletes the conversation, Agent Tower removes the items that would be ticked by default: the conversation's scratch folder, registered worktrees that git still lists, the local branch of each such worktree if it is merged into the default branch, and registered files and folders inside the temporary folder. It removes an item only if it was created on this machine, has not changed and is held by no other conversation. It also leaves alone an item that is a workspace folder or has one inside it. Other registered items and your other repository files and worktrees stay in place. See [Resources](resources.md#deletions-with-no-list).

A minute after a window starts, Agent Tower deletes [work plans](work-plan.md) left behind by Codex conversations deleted elsewhere, provided the plan hasn't changed for a week.

Agent Tower may set `agentTower.sessions.deleteArchived` or `agentTower.sessions.deleteAfterDays` once from the setting an extension it replaces used for deleting archived conversations; [Settings from Codex Plus](migrate.md#settings-from-codex-plus) says when.

### Get notified when the list archives or deletes

When a check archives or deletes at least one conversation, you get one notification on this machine, in the project window that has focus. There's no notification when nothing is archived or deleted, even if an agent refuses a deletion.

If none of the project's windows has focus, the next one to become active shows the notification. If several notifications are waiting, that window shows one notification that totals each of these separately across the checks whose notifications are waiting: conversations archived, conversations deleted and deletions an agent refused. Within each action, it lists the titles from the earliest check first. A waiting notification expires 24 hours after its check. Agent Tower also drops it if the window that ran that check closes or reloads before the notification is shown.

When [`agentTower.sessions.hideBackground`](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations) is on (the default), the **Conversations** list hides background runs, sub-agents and empty conversations. Background runs include `claude --bg` sessions and runs started with `claude -p`, `codex exec` or `opencode run`. They also include threads Codex starts on its own to check a pending approval request, compact a conversation or run a code review. The checks archive and delete hidden conversations by the same rules as conversations the list shows. With the setting off, the list shows these conversations and the notification names them by title like any other conversation.

What the notification says depends on what the checks did. If it reports both archiving and deleting, archiving comes first. Each action lists at most three titles. If the **Conversations** list shows a conversation as `(untitled)`, the notification uses the agent's name in place of the conversation ID, as in `an untitled Codex conversation`. The sentence with the titles names and counts only conversations the list shows.

For hidden conversations, the notification gives counts by agent and kind, such as `2 OpenCode sub-agents` or `1 empty OpenCode conversation`. For each action, the counts appear in one sentence after any titles. If only hidden conversations were archived, there's no sentence about unarchiving them.

`<days>` is the value of `agentTower.sessions.archiveAfterDays` that the checks used; if they used different values, the notification leaves out `inactive for <days> days or more`:

| What the check did | The notification says, for example |
| --- | --- |
| Archived one conversation the list shows | `Archived “<title>”, inactive for <days> days or more. You can unarchive it in Archived sessions.` |
| Archived several conversations the list shows | `Archived <N> conversations inactive for <days> days or more: “<title>”, “<title>” and “<title>”. You can unarchive them in Archived sessions.` |
| Archived only hidden Codex background runs | `Archived 4 Codex background runs inactive for <days> days or more.` |
| Archived only hidden background runs and sub-agents | `Archived 1 Claude Code background run, 2 Codex background runs and 1 Codex sub-agent inactive for <days> days or more.` |
| Archived a conversation the list shows and several hidden ones | `Archived “<title>”, inactive for <days> days or more. You can unarchive it in Archived sessions. Also archived 4 Codex background runs.` |
| Deleted one archived conversation the list shows | `Deleted the archived conversation “<title>”. This can’t be undone.` |
| Deleted several archived conversations the list shows | `Deleted <N> archived conversations: “<title>” and “<title>”. This can’t be undone.` |
| Deleted only hidden conversations | `Deleted 2 archived Codex background runs. This can’t be undone.` |
| Deleted a conversation the list shows and several hidden ones | `Deleted the archived conversation “<title>”. Also deleted 2 archived Codex background runs. This can’t be undone.` |
| Archived more than three or deleted more than three conversations the list shows | The first three titles are followed by `and <M> more`, as in `“<title>”, “<title>”, “<title>” and 2 more`. |
| Also had one deletion refused for a hidden conversation | `Couldn’t delete 1 Codex background run: <reason>` |
| Also had one deletion refused for a conversation the list shows | `Couldn’t delete “<title>”: <reason>` |
| Also had several deletions refused | `Couldn’t delete <N> conversations. The Agent Tower output channel lists them with the reasons.` |

Titles are cut to 60 characters, as in the [**Delete** dialog](#delete-a-conversation). The refusal messages in the last two rows also appear when an agent refuses a deletion you request with **Delete...**.

If any conversations were archived, **Show Archived** is the only button. You get it even if all the archived conversations are hidden. When you choose it, the **Conversations** sidebar comes into view with **Archived sessions** expanded. The [filter menu](conversations.md#narrow-the-list) choices and the search are cleared, and the list scrolls to that section. Agents you hid with the [agent filter](conversations.md#show-only-some-agents) stay hidden. Turn off `agentTower.sessions.hideBackground` to see archived background runs, sub-agents and empty conversations in that section. To restore a conversation, choose **Unarchive** on its row. If no conversations were archived, the notification has no button.

Turning off `agentTower.notifications.enabled` drops these notifications too (see [Notifications](notifications.md#turn-notifications-off)). `agentTower.notifications.waiting` and `agentTower.notifications.finished`, which control the notifications for conversations that wait for you or stop with a reply you haven't read, don't affect the notifications about archiving and deleting. Even when `agentTower.systemNotifications` is on, you don't get operating system notifications for these checks.

The **Agent Tower** channel of the **Output** panel still logs each check with entries like `session list: archived 3 conversations inactive for 14 days or more` and `session list: deleted 2 archived conversations: "<title>", "<title>"`. The archive entry counts visible and hidden conversations together without listing titles. Entries for deleted conversations and for deletions an agent refused give the title of each one.

### See when a conversation is deleted

At the end of a row in the sidebar's **Archived sessions**, you'll see the time left until deletion, such as `23d left`. With 7 days or less left, the time appears in the theme's warning colour, and on the last day the row shows hours or minutes, such as `5h left` or `12m left`.

Open the row's [details](conversations.md#see-the-details-of-a-row) for the date, for example `Deleted on 2026-01-08 (in 23 days): 90 days after it was archived or last active, whichever is later`.

Some rows in **Archived sessions** show the time since the last message instead, and their details give the reason:

| The conversation | Its details say |
| --- | --- |
| Any archived one, while `agentTower.sessions.deleteArchived` is off | `Not deleted automatically: agentTower.sessions.deleteArchived is off` |
| Archived and pinned, which can happen when the list imports a conversation that Codex's own app had archived and pinned | `Not deleted automatically: it is pinned` |
| Open in any window, terminal or program, running, or waiting for you | `Not deleted while <reason>`, then on the next line `Due on <date> (<time left>): <rule>`. The reason is `it is open in this window`, `it is open in <place>` or `it is running` |

### Claude Code's own cleanup of old conversations

Agent Tower automatically stops Claude Code's cleanup from deleting the conversations your **Conversations** list keeps. Claude Code deletes a conversation's transcript and the folder beside it once the transcript has gone `cleanupPeriodDays` days without a change (30 by default). Before the cleanup would delete a transcript the list keeps, Agent Tower gives it a later modification time without changing its contents.

The list keeps conversations that aren't archived, are pinned or haven't reached their deletion date. With `agentTower.sessions.deleteArchived` off, it also keeps every archived conversation.

Only conversations in an open window's list are kept. Agent Tower also skips temporary conversations and runs of `claude -p` (print mode) and `claude --bg` (background sessions), except for print or background sessions you run from an Agent Tower chat page.

Agent Tower uses the smallest `cleanupPeriodDays` it finds in Claude Code's user and managed settings and in the project and local settings of the folders open in the window and of the folders where the kept conversations started.

#### When the modification time changes

You can set how far ahead of cleanup Agent Tower updates a transcript's modification time with `agentTower.sessions.claudeCleanupMarginDays`. The margin defaults to 14 days and can't exceed half of `cleanupPeriodDays`.

Agent Tower changes the modification time only when the file's age exceeds `cleanupPeriodDays` minus the margin. It then dates the file one day newer than that threshold. With the defaults, a kept transcript that has gone more than 16 days without a change gets a modification time of 15 days ago.

Run a VS Code window with Agent Tower on the machine that holds the transcripts at least once within that margin, or Claude Code's cleanup can reach them. Each window checks only in a trusted workspace, a minute after startup and then every half hour. It also checks a few seconds after the list's deletion dates change and within about 15 seconds after you change `agentTower.sessions.claudeCleanupMarginDays`.

When a check updates any file or runs into an error, the **Agent Tower Chat** channel of the **Output** panel shows a line such as `Claude Code conversations kept from its transcript cleanup: 3 file(s) given a later modification time, 0 error(s)`.

## Delete a conversation

Choose **Delete...** from a conversation's row menu, or from a selection's menu to delete several conversations. The menu offers **Delete...** for any unpinned conversation whose agent can delete it, including archived, open and running ones.

For one conversation, the dialog asks `Delete “<title>”?`, with the title cut to 60 characters. The message reads `This removes it from this computer. You can’t undo this. Files that <agent> changed stay as they are.` For Claude Code, the message uses `Claude`; for other agents, it uses the agent's name, such as `Codex` or `OpenCode`.

Below the message, a line names the agent and what deletion removes, for example `Codex: the rollout (91.9 KB)`. Deleting a Codex conversation also deletes its sub-agent conversations, and the line includes them, as in `the rollout and 2 sub-agent conversations`.

When you select several conversations, the `Delete <N> conversations?` dialog warns `This removes them from this computer. You can’t undo this.` The dialog names each agent in your selection, for example `Files that Claude and Codex changed stay as they are.` The dialog lists any conversations it will leave alone before the ones marked for deletion. You'll see a line like `“<title>” (Codex): the rollout (91.9 KB)` for each conversation being deleted. If the lines do not fit, the dialog shows the first ones followed by `… and <N> more conversations`. Choose **Show Details** to open the full text in a read-only editor. The same dialog then appears again. A pinned conversation stays in the list and appears as `Left alone: “<title>”: it is pinned`.

A conversation can register files, folders and git worktrees it made on this machine. If any conversation you select has a scratch folder or registered items, **Delete...** opens a list instead. The scratch folder holds the agent's files for that conversation, such as [images it shows you](chat.md#images-in-replies). Each conversation marked for deletion has its own row, even if it has no items. Its scratch folder and any registered items appear below it with separate checkboxes. Untick the items you want to keep. The conversation's own row stays ticked. Once the agent has deleted the conversation, Agent Tower removes the items you leave ticked, except any whose path no longer points to the same file or folder as when it was registered. See [Resources](resources.md#what-deleting-a-conversation-removes).

If any selected conversation is open somewhere, or is still running or waiting for you, the dialog shows `Can’t delete “<title>” yet` instead. It names the first such conversation and deletes none of the selection. The reason depends on where the conversation is open or whether it's running:

- **This window**: `A chat has it open. Close that chat, or start a new session there.`
- **Terminal**: `It’s open in a terminal. Close it there first.`
- **Claude Desktop**: `It’s open in <place>. Archive it there first.`
- **Another VS Code window or program**: `It’s open in <place>. Close it there first.`
- **Running, where its agent can't stop it from this window**: `It’s still running. Delete it once it stops.`
- **Running only work it started outside its agent's program**, such as a detached command, which **Stop...** leaves running: `Work it started outside <agent> is still running. Its Agent map stops that work.`

You can delete a running conversation if no window or program has a tab open for it and its agent can stop it from this window. Its turn can continue in Agent Tower's background process after you close its tab. The conversation also counts as running while it waits for you to answer a question or respond to a permission request, or while its own background work runs. Its row's right-click menu offers both **Stop...** and **Delete...**. When you choose **Delete...**, the dialog names the running conversations. For one conversation, it says `It’s still running. Stop and Delete stops it first, and discards any messages waiting to go in.` If two conversations in your selection are running, it says `Still running: “<title>” and “<title>”. Stop and Delete stops them first, and discards any messages waiting to go in.`

**Stop and Delete** replaces **Delete**. When you confirm, Agent Tower stops each running conversation as it would if you chose **Stop...** and then **Stop and Discard Messages**. It deletes each one once its row shows it has stopped. If its agent refuses or fails to stop it, the conversation stays in the list and you see `Couldn’t delete “<title>”: it did not stop: <reason>`. If the conversation is still running 15 seconds after its agent said it stopped, it stays in the list with the error `Couldn’t delete “<title>”: it was still running after it was stopped`. Agent Tower deletes the other conversations in your selection. If you choose **Cancel**, Agent Tower stops and deletes nothing.

In either `Delete …?` dialog, choose **Delete** to confirm. Each conversation leaves the list once its agent reports it deleted. An agent can refuse or fail to delete a conversation. A conversation that became pinned, open or running while the dialog was open also stays in the list.

For one conversation that wasn't deleted, you'll see `Couldn’t delete “<title>”: <reason>`. For two or more, a single error says `Couldn’t delete <N> conversations. The Agent Tower output channel lists them with the reasons.` In either case, the **Agent Tower** channel of the **Output** panel has a line for each one: `session list: couldn’t delete “<title>”: <reason>`.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.sessions.archiveAfterDays` | `14` | Days without a message after which a conversation is archived on its own, 0 to 3650; 0 turns this off. Not set, the Claude Code extension's `claudeCode.archiveInactiveSessions` is used |
| `agentTower.sessions.deleteArchived` | `true` | Deletes archived conversations automatically after `agentTower.sessions.deleteAfterDays` |
| `agentTower.sessions.deleteAfterDays` | `90` | Days, 1 to 3650, from when a conversation was archived or from its last message, whichever is later, until it is deleted |
| `agentTower.sessions.claudeCleanupMarginDays` | `14` | How many days ahead of Claude Code's own cleanup Agent Tower updates a kept transcript's modification time; at most half of `cleanupPeriodDays` |

## See also

- [Conversations sidebar](conversations.md)
- [Organize conversations](organize-conversations.md)
- [Settings and commands](settings.md)