# Archive and delete conversations

Archiving moves a conversation to **Archived** in the **Conversations** sidebar, where you can still open it. The **Conversations** list automatically archives conversations that go a set number of days without a message, and later deletes them. You can also delete an archived conversation yourself.

## Archive or restore a conversation

Click the `Archive` button on the conversation's row or choose `Archive` from the row menu. You can archive any conversation, even if it's open or running. It leaves its group and loses its pin.

In **Archived**, the most recently archived conversations appear first. Opening a conversation leaves it in **Archived**. In a trusted workspace, sending it a message from an Agent Tower tab or another program moves it to **Ungrouped**. To move it to **Ungrouped** without sending a message, choose `Unarchive`.

To archive or restore conversations together, [select several conversations](organize-conversations.md#select-several-conversations).

## What the list archives and deletes on its own

By default, the list archives a conversation after 14 days without a message and deletes it 90 days later. The table and the paragraphs after it say which conversations it leaves alone.

| A conversation that is | Archived on its own | Deleted on its own, once archived | Deleted by hand, once archived |
| --- | --- | --- | --- |
| Pinned | No | No | No |
| Open in any window, terminal or program | No | No | No |
| Running, or waiting for you | No | No | No |
| In a group | No | Archiving takes it out of its group | Archiving takes it out of its group |
| Unread, or with a question for you | No | Yes | Yes |
| None of these | After `agentTower.sessions.archiveAfterDays` days without a message | After `agentTower.sessions.deleteAfterDays` days | Yes |

When more than one row applies, a No in any of them wins. Both automatic and manual deletion require support from the agent's extension.

`agentTower.sessions.archiveAfterDays` sets how many days a conversation can go without a message before the list archives it: 14 by default, or 0 to turn automatic archiving off. After you unarchive a conversation or send a message that unarchives it, the list counts from the later of its last message and the time it was unarchived.

`agentTower.sessions.deleteArchived` is on by default. While it's on, the list deletes an eligible archived conversation after `agentTower.sessions.deleteAfterDays` days (90 by default). The count starts when the conversation is archived or at its last message, whichever is later.

In a trusted workspace, the list checks each project on a schedule, at most once an hour and in one window at a time. It also checks half a second after you change any of these three settings. Neither check touches [temporary conversations](temporary-conversations.md).

You don't receive a notification. The **Agent Tower** channel of the **Output** panel lists what the checks archive and delete, for example: `session list: archived 3 conversation(s) inactive for 14 days or more`.

### See when a conversation is deleted

Rows in **Archived** end with the time left, such as `23d left`, and their [details](conversations.md#see-the-details-of-a-row) give the deletion date. If `agentTower.sessions.deleteArchived` is off or the conversation is pinned, the row shows the time since its last message and the details say why. The row also shows the time since the last message if the conversation is open in any window, terminal or program, is running, or is waiting for you. In that case, the details give the due date and say that the conversation won't be deleted while it's open or running.

### Claude Code's own cleanup of old conversations

Claude Code deletes a conversation's transcript after `cleanupPeriodDays` days without a write (30 by default). Claude Code reads this setting from its user, project, local and managed settings; Agent Tower uses the shortest value it finds there. When Claude Code Plus isn't installed, Agent Tower supplies the window's Claude Code conversations and gives each transcript the list keeps a later modification time so it survives cleanup, without changing its contents.

The list keeps a conversation if it isn't archived, it's pinned, `agentTower.sessions.deleteArchived` is off, or its deletion date hasn't arrived. This excludes temporary conversations and runs of `claude -p` or `claude --bg`, except for runs you start from an Agent Tower chat page. Agent Tower sets the time so `agentTower.sessions.claudeCleanupMarginDays` days remain before cleanup (14 by default, capped at half of `cleanupPeriodDays`); with the defaults, that's about 15 days in the past, since setting it to now would make `claude --continue` pick an old conversation as the folder's latest by modification time.

Agent Tower checks a minute after the window starts, a few seconds after the list's deletion dates change, and every half hour. You need to run a VS Code window with Agent Tower on the machine that holds the transcripts at least once within that margin. When a check gives files a later modification time, you see a line in the **Agent Tower Chat** channel of the **Output** panel, for example: `Claude Code conversations kept from its transcript cleanup: 3 file(s) given a later modification time, 0 error(s)`.

## Delete an archived conversation

Choose `Delete...` from an archived conversation's row menu, or from the menu of a selection of archived conversations. If its agent's extension supports deletion, the menu offers `Delete...` only when the conversation is unpinned, closed everywhere, and neither running nor waiting for you.

The dialog asks `Delete "<title>" from disk?` and says `This cannot be undone.` It names each conversation and its agent and tells you what the agent removes. If the dialog skips any selected conversations, it lists them with a reason for each, such as `it is pinned`, `it is open in this window`, or `it is running`.

The list drops the deleted conversations as soon as you confirm.

A minute after a window starts, Agent Tower also deletes the work plans that Codex conversations deleted elsewhere left behind, once such a plan has not changed for a week.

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
