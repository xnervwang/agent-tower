# Archive and delete conversations

Archiving moves a conversation to **Archived** in the **Conversations** sidebar, where you can still open it. The **Conversations** list automatically archives conversations that go a set number of days without a message, and later deletes them. You can also delete a conversation yourself, whether it is archived or not.

## Archive or restore a conversation

Click the `Archive` button on the conversation's row or choose `Archive` from the row menu. You can archive any conversation, even if it's open or running. It leaves its group and loses its pin.

In **Archived**, the most recently archived conversations appear first. Opening a conversation leaves it in **Archived**. In a trusted workspace, sending it a message from an Agent Tower tab or another program moves it to **Ungrouped**. To move it to **Ungrouped** without sending a message, choose `Unarchive`.

To archive or restore conversations together, [select several conversations](organize-conversations.md#select-several-conversations).

## What the list archives and deletes on its own

By default, the list archives a conversation after 14 days without a message and deletes it 90 days later. The table and the paragraphs after it say which conversations it leaves alone.

| A conversation that is | Archived on its own | Deleted on its own, once archived | Deleted by hand |
| --- | --- | --- | --- |
| Pinned | No | No | No |
| Open in any window, terminal or program | No | No | Not until it is closed |
| Running, or waiting for you | No | No | Not until it stops |
| In a group | No | Archiving takes it out of its group | Yes |
| Unread, or with a question for you | No | Yes | Yes |
| None of these | After `agentTower.sessions.archiveAfterDays` days without a message | After `agentTower.sessions.deleteAfterDays` days once archived | Yes |

When more than one row applies, a No in any of them wins. Agent Tower can delete its Claude Code, Codex and OpenCode conversations. If another extension adds a conversation to the list but can't delete it, the list neither deletes it on its own nor offers `Delete...`.

`agentTower.sessions.archiveAfterDays` sets how many days a conversation can go without a message before the list archives it: 14 by default, or 0 to turn automatic archiving off. When you use `Unarchive` or send a message to an archived conversation, the count restarts from the later of two times: when the conversation left the archive or when it last had a message.

With `agentTower.sessions.deleteArchived` on (the default), the list deletes an eligible archived conversation `agentTower.sessions.deleteAfterDays` days after archiving or after its last message if that message came later. The interval defaults to 90 days.

If you used Codex Plus, `codexPlus.deleteArchivedAfterDays` (or the older `codexExtras.deleteArchivedAfterDays`) applied only to Codex conversations and set how many days after archiving to delete them (30 by default, 0 for never). At startup, Agent Tower reads the Codex Plus value from your user settings. Once it has copied a value, it does not copy that setting again. It skips any Agent Tower setting you've already set. A value of 0 turns off `agentTower.sessions.deleteArchived`. For values over 90, Agent Tower sets `agentTower.sessions.deleteAfterDays` to the Codex Plus value, up to 3650, the maximum of `agentTower.sessions.deleteAfterDays`. If the Codex Plus setting is unset or between 1 and 90 inclusive, Agent Tower copies nothing. Both Agent Tower settings apply to archived conversations across all agents, so a shorter interval would delete the other agents' conversations sooner.

In a trusted workspace, the list checks each project on a schedule, at most once an hour and in one window at a time. It also checks half a second after you change `agentTower.sessions.archiveAfterDays`, `agentTower.sessions.deleteArchived` or `agentTower.sessions.deleteAfterDays`. Neither check touches [temporary conversations](temporary-conversations.md).

You don't receive a notification. The **Agent Tower** channel of the **Output** panel lists what the checks archive and delete, for example: `session list: archived 3 conversations inactive for 14 days or more`.

### See when a conversation is deleted

Rows in **Archived** end with the time left, such as `23d left`, and their [details](conversations.md#see-the-details-of-a-row) give the deletion date. If `agentTower.sessions.deleteArchived` is off or the conversation is pinned, the row shows the time since its last message and the details say why. The row also shows the time since the last message if the conversation is open in any window, terminal or program, is running, or is waiting for you. In that case, the details give the due date and say that the conversation won't be deleted while it's open or running.

### Claude Code's own cleanup of old conversations

Claude Code deletes a conversation's transcript after `cleanupPeriodDays` days without a write (30 by default). Agent Tower uses the shortest `cleanupPeriodDays` value it finds in Claude Code's user, project, local and managed settings. Agent Tower saves the Claude Code conversations the list keeps (see the next paragraph) from this cleanup by moving their transcripts' modification times later. The transcript contents stay the same.

The list keeps a conversation if it isn't archived, it's pinned, `agentTower.sessions.deleteArchived` is off, or its deletion date hasn't arrived. This excludes temporary conversations and runs of `claude -p` (print mode) or `claude --bg` (background sessions), except for runs you start from an Agent Tower chat page. Agent Tower sets the modification time so `agentTower.sessions.claudeCleanupMarginDays` days remain before cleanup (14 by default, capped at half of `cleanupPeriodDays`); with the defaults, that's about 15 days in the past, since setting it to now would make `claude --continue` pick an old conversation as the folder's latest by modification time.

Agent Tower checks a minute after the window starts, a few seconds after the list's deletion dates change, and every half hour. You need to run a VS Code window with Agent Tower on the machine that holds the transcripts at least once within that margin. When a check gives files a later modification time, you see a line in the **Agent Tower Chat** channel of the **Output** panel, for example: `Claude Code conversations kept from its transcript cleanup: 3 file(s) given a later modification time, 0 error(s)`.

## Delete a conversation

Use `Delete...` for a single conversation or a selection of several. The row menu offers it for any unpinned conversation, even one that is archived, open or running.

When you delete one conversation, you see `Delete “<title>”?` with up to 60 characters of its title. For a Claude Code conversation, it says `This removes it from this computer. You can’t undo this. Files that Claude changed stay as they are.` The line below the message names the agent and what it removes, for example `Codex: the rollout (91.9 KB)`.

With several conversations selected, the dialog title is `Delete <N> conversations?`. The message starts with `This removes them from this computer.` A later sentence names the agents involved, for example `Files that Claude and Codex changed stay as they are.` Each conversation has its own line listing its title, the agent and the items that agent will delete. Any pinned conversation in the selection stays in the list, and the dialog shows `Left alone: “<title>”: it is pinned`.

The dialog `Can’t delete “<title>” yet` appears instead if any selected conversation is still running or is open in this or another VS Code window, a terminal, Claude Desktop or another program. The dialog gives the reason. You might see `A chat has it open. Close that chat, or start a new session there.`, `It’s open in a terminal. Close it there first.` or `It’s still running. Delete it once it stops.` The only button is `OK`. Nothing is deleted.

Each conversation leaves the list when its agent reports that deletion is complete.

After you confirm, the agent can still refuse or fail to delete a conversation, for example if another program has opened it in the meantime. If one conversation isn't deleted, you see an error notification with the reason: `Couldn’t delete “<title>”: <reason>`; if two or more aren't deleted, you see one error notification: `Couldn’t delete <N> conversations. The Agent Tower output channel lists them with the reasons.` In either case, the **Agent Tower** channel of the **Output** panel lists each conversation that wasn't deleted on its own line, with its title and the reason.

A minute after a window starts, Agent Tower also deletes the [work plans](work-plan.md) that Codex conversations deleted elsewhere left behind, once such a plan has not changed for a week.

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
