# Archive and delete conversations

You can archive a conversation in Agent Tower to move it to the **Archived** section of the **Conversations** sidebar, where you can still open it; this doesn't archive it in the agent's own app. The list archives conversations after a set number of days without a message and deletes them later, but you can delete a conversation yourself whether it's archived or not.

## Archive or restore a conversation

Click **Archive** on a conversation's row or choose **Archive** from its menu. You can archive any conversation this way, even one that's open or running. It stays open and keeps running, but archiving takes it out of its group and removes its pin.

In **Archived**, the most recently archived conversations come first. Opening a conversation leaves it in **Archived**. In a trusted workspace, sending it a message from its [chat page](chat.md) or another program moves it to **Ungrouped**.

To move a conversation to **Ungrouped** without sending a message, click **Unarchive** on its row or choose **Unarchive** from its menu. To archive or restore more than one at a time, [select several conversations](organize-conversations.md#select-several-conversations) first.

From a chat tab, choose **Archive Conversation** from the tab's right-click menu or the **...** menu in the editor title bar. You can also run **Agent Tower: Archive Conversation** in the **Command Palette**. The tab stays open and shows `Archived "<title>". It stays open here, and the conversation list shows it under Archived.`

For a running Codex conversation, the tab asks `Stop and archive this chat?` first. Choose **Stop and archive** to continue. For a Codex conversation with a scheduled wake-up, the prompt is `Archive chat and remove scheduled task?` and the button is **Archive and remove**.

## What the list archives and deletes on its own

By default, the list archives a conversation after 14 days without a message and deletes it 90 days after archiving it. To change how long the list waits before archiving, set `agentTower.sessions.archiveAfterDays`. Set it to 0 to turn off automatic archiving.

When you unarchive a conversation, or the list unarchives it because you sent a message, the count starts again from the later of the time it was unarchived and its last message.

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

Agent Tower can delete its own Claude Code, Codex and OpenCode conversations. If another extension adds a conversation but can't delete it, the list neither deletes it on its own nor offers **Delete...** in its menu.

In a trusted workspace, the list checks the project at most once an hour, and only one window of the project checks at a time. It also checks half a second after you change `agentTower.sessions.archiveAfterDays`, `agentTower.sessions.deleteArchived` or `agentTower.sessions.deleteAfterDays`. Both checks skip [temporary conversations](temporary-conversations.md).

You don't get a notification when the list archives or deletes conversations on its own. The **Agent Tower** channel of the **Output** panel lists what it archived, for example `session list: archived 3 conversations inactive for 14 days or more`, and what it deleted, for example `session list: deleted 2 archived conversations: "<title>", "<title>"`.

If you used Codex Plus, Agent Tower reads `codexPlus.deleteArchivedAfterDays`, or the older `codexExtras.deleteArchivedAfterDays`, from your user settings at startup and leaves any Agent Tower setting you've already set there alone. A value of 0 turns off `agentTower.sessions.deleteArchived`; a value over 90 becomes `agentTower.sessions.deleteAfterDays`, up to its maximum of 3650. A missing value or a value from 1 to 90 changes nothing: Agent Tower doesn't copy a shorter period because its two settings cover archived conversations from every agent, while the Codex Plus setting covered only Codex.

### See when a conversation is deleted

At the end of a row in **Archived**, you'll see the time left until deletion, such as `23d left`. With 7 days or less left, the time appears in the theme's warning colour. On the last day, the row shows hours or minutes, such as `5h left` or `12m left`.

Open the row's [details](conversations.md#see-the-details-of-a-row) for the date, for example `Deleted on Jan 8 (in 23 days): 90 days after it was archived or last active, whichever is later`.

With `agentTower.sessions.deleteArchived` off, the row shows the time since the last message, and the details say `Not deleted automatically: agentTower.sessions.deleteArchived is off`. You'll also see the time since the last message for a pinned conversation in **Archived**, which can happen when the list takes in both marks from Codex's own app. Its details say `Not deleted automatically: it is pinned`.

An archived conversation that's open in any window, terminal or program, running, or waiting for you also shows the time since its last message. The details say `Not deleted while <reason>`, followed on the next line by `Due on <date> (<time left>): <rule>`. The reason is `it is open in this window`, `it is open in <place>` or `it is running`.

### Claude Code's own cleanup of old conversations

Agent Tower automatically protects the Claude Code conversations your list keeps from Claude Code's cleanup. Claude Code deletes a conversation's transcript and the folder beside it once the transcript has gone `cleanupPeriodDays` days without a change (30 by default). Before cleanup reaches a transcript the list keeps, Agent Tower gives it a later modification time without changing its contents.

The list keeps conversations that aren't archived, are pinned or haven't reached their deletion date. With `agentTower.sessions.deleteArchived` off, it also keeps every archived conversation.

Only conversations in an open window's list are kept. A conversation from a folder that no window has open isn't kept. Agent Tower also skips temporary conversations and runs of `claude -p` (print mode) and `claude --bg` (background sessions), except for print or background sessions you run from an Agent Tower chat page.

Agent Tower uses the smallest `cleanupPeriodDays` it finds in Claude Code's user and managed settings and in the project and local settings for two sets of folders: those open in the window and those where the kept conversations started.

#### When the modification time changes

You can set how far ahead of cleanup Agent Tower updates a transcript's modification time with `agentTower.sessions.claudeCleanupMarginDays`. The margin defaults to 14 days and can't exceed half of `cleanupPeriodDays`.

Agent Tower changes the modification time only when the file's age exceeds `cleanupPeriodDays` minus the margin. It then dates the file one day newer than that threshold. With the defaults, a kept transcript that has gone 16 days without a change gets a modification time of 15 days ago.

Run a VS Code window with Agent Tower on the machine that holds the transcripts at least once within that margin, or Claude Code's cleanup can reach them. Each window checks only in a trusted workspace, a minute after startup and then every half hour. It also checks a few seconds after the list's deletion dates change and within about 15 seconds after you change `agentTower.sessions.claudeCleanupMarginDays`.

When a check gives files a later modification time or fails to do so, the **Agent Tower Chat** channel of the **Output** panel shows a line such as `Claude Code conversations kept from its transcript cleanup: 3 file(s) given a later modification time, 0 error(s)`.

## Delete a conversation

Choose **Delete...** from a conversation's row menu, or from a selection's menu to delete several conversations. The menu offers **Delete...** for any unpinned conversation whose agent can delete it, even one that's archived, open or running.

For one conversation, the dialog asks `Delete “<title>”?` and cuts the title to 60 characters. The message reads `This removes it from this computer. You can’t undo this. Files that <agent> changed stay as they are.` For Claude Code, the message uses `Claude`; for other agents, it uses the agent's name, such as `Codex` or `OpenCode`.

Below the message, a line names the agent and what deletion removes, for example `Codex: the rollout (91.9 KB)`. Deleting a Codex conversation also deletes its sub-agent conversations, and the line includes them, as in `the rollout and 2 sub-agent conversations`.

For several conversations, the dialog asks `Delete <N> conversations?` and starts with `This removes them from this computer. You can’t undo this.` The next sentence names the agents, for example `Files that Claude and Codex changed stay as they are.` Each conversation has a line with its title, its agent in parentheses and what deletion removes, as in `“<title>” (Codex): the rollout (91.9 KB)`. A pinned conversation stays in the list and appears as `Left alone: “<title>”: it is pinned`. Choose **Delete** to confirm.

If any selected conversation is open in this or another VS Code window, a terminal, Claude Desktop or another program, or is still running or waiting for you, the dialog shows `Can’t delete “<title>” yet` instead. It names the first such conversation and deletes none of the selection. The reason depends on where the conversation is open or whether it's running:

- **This window**: `A chat has it open. Close that chat, or start a new session there.`
- **Terminal**: `It’s open in a terminal. Close it there first.`
- **Claude Desktop**: `It’s open in <place>. Archive it there first.`
- **Another VS Code window or program**: `It’s open in <place>. Close it there first.`
- **Running or waiting for you**: `It’s still running. Delete it once it stops.`

After you confirm, each conversation leaves the list once its agent reports it deleted. An agent can refuse or fail to delete a conversation. A conversation that became pinned, open or running while the dialog was open also stays in the list.

For one conversation that wasn't deleted, you'll see `Couldn’t delete “<title>”: <reason>`. For two or more, you'll see one error: `Couldn’t delete <N> conversations. The Agent Tower output channel lists them with the reasons.` In either case, the **Agent Tower** channel of the **Output** panel has a line for each one: `session list: couldn’t delete “<title>”: <reason>`.

A minute after a window starts, Agent Tower deletes [work plans](work-plan.md) left behind by Codex conversations deleted elsewhere, provided the plan hasn't changed for a week.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.sessions.archiveAfterDays` | `14` | Days without a message after which a conversation is archived on its own, 0 to 3650; 0 turns this off |
| `agentTower.sessions.deleteArchived` | `true` | Deletes archived conversations on their own after `agentTower.sessions.deleteAfterDays` |
| `agentTower.sessions.deleteAfterDays` | `90` | Days, 1 to 3650, from when a conversation was archived or from its last message, whichever is later, until it is deleted |
| `agentTower.sessions.claudeCleanupMarginDays` | `14` | Days before Claude Code's own cleanup at which the transcripts of the Claude Code conversations the list keeps get a later modification time; at most half of `cleanupPeriodDays` |

## See also

- [Conversations sidebar](conversations.md)
- [Organize conversations](organize-conversations.md)
- [Settings and commands](settings.md)