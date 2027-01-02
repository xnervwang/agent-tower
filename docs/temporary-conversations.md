# Temporary conversations

Use a temporary conversation in Claude Code, Codex, OpenCode or Antigravity (with `agy` 1.5.19 or later) for work you don't need to keep. By default, Agent Tower deletes it 10 minutes after you close it.

While a temporary conversation is open, its chat tab's title starts with an hourglass (⏳). It stays out of every section of the **Conversations** list, including **Recently closed**. This applies in every VS Code window on this machine, even if you opened the same folder as a different project through a workspace file or in a multi-root workspace. A bar at the top of the chat page shows an hourglass, `Temporary conversation` and `Deleted <n> minutes after you close it`, where `<n>` is the value of `agentTower.temporaryConversations.deleteAfterMinutes`. You see the bar in a tab and in the **Agent Tower Chat** sidebar. The bar goes away once you keep the conversation.

If a [scheduled task](scheduled-tasks-manage.md#conversations-with-an-alarm-clock) will also send its prompt to a temporary conversation, an alarm clock follows the hourglass in its tab's title: `⏳ ⏰ Fix the parser`.

It doesn't count toward the totals in the list, on the **Conversations** sidebar icon's badge or in the status bar. From the time the conversation opens until Agent Tower deletes it, **Agent Tower: Find Conversation by Title or ID...**, **Agent Tower: Open Conversation** and **Recent sessions** on a new conversation's page leave it out. **Agent Tower: Next Conversation** and **Agent Tower: Previous Conversation** skip it.

## Start a temporary conversation

Turn on the hourglass button, an outlined hourglass in a small square to the right of the **New** bar at the top of the **Conversations** sidebar, then start a conversation. That conversation is temporary, and the hourglass turns off.

You can start it in any way this window starts a new conversation:

- **New in tab** or **New in sidebar** on the bar, or **New Session** (**+**) in the sidebar's title bar
- `Ctrl+N` (`Cmd+N` on macOS) on a chat page
- **New Conversation** in the Command Palette
- **New Session** (**+**) in the chat sidebar's title bar

A Claude Code conversation started this way opens in a tab, even if you started it from the chat sidebar.

When the hourglass is on, your theme's button colour fills it. It stays on even if you hide and show the **Conversations** sidebar. Point at it to see `Temporary conversation: off. Click to make the next conversation you start temporary. It stays out of this list and is deleted after it is closed` or `Temporary conversation: on. The next one you start is temporary. Click to turn off`. Turning it on replaces the plus with a solid hourglass on **New in tab** and **New in sidebar**, except where the agent can't start a temporary conversation. The tooltips then read `Start a temporary conversation in a new editor tab` for **New in tab** and `Start a temporary conversation in the sidebar` for **New in sidebar**.

Choose **New in tab** for Claude Code, Codex or OpenCode. Codex and OpenCode also let you choose **New in sidebar**. Pointing at the disabled **New in sidebar** button shows `Claude Code starts temporary conversations only in a tab`. With `agy` 1.5.19 or later, you can choose either button for Antigravity. If you use an older `agy`, the hourglass is disabled for Antigravity. Its tooltip tells you why, for example `Antigravity cannot start temporary conversations: Antigravity CLI 1.5.18 cannot delete conversations; update it to 1.5.19 or later`. Whenever the selected agent can't start temporary conversations, the **New** bar greys out the hourglass, and the tooltip shows `<Agent> cannot start temporary conversations`. While the hourglass is on, the bar disables **New in tab** or **New in sidebar** for any location where the agent can't start a temporary conversation.

In Restricted Mode, you can't start a temporary conversation: the **New** bar and hourglass are hidden, and Agent Tower's own agents don't run.

### From the editor title bar

Click the hourglass just to the right of the Agent Tower button in an editor's title bar, or run **Agent Tower: Open Temporary Conversation** from the Command Palette. Even from a chat tab, this starts a new temporary conversation without changing the hourglass on the **New** bar. It uses the agent shown on the **New** bar, or another agent that can start temporary conversations.

You get a new tab in the editor group **Open** uses for chat tabs. For agents other than Claude Code, the conversation opens in the **Agent Tower Chat** sidebar instead when `agentTower.chat.tabBarButton` or `agentTower.chat.preferredLocation` is `sidebar`.

### From the Command Palette

Run **Agent Tower: New Temporary Conversation** to start one where the **New** bar last opened a conversation. The command uses the agent shown in the bar if it supports temporary conversations, or another agent that does. For Claude Code, the command opens a tab even if the bar last opened a conversation in the sidebar. To open it where the Agent Tower button in an editor's title bar opens chats, run **Agent Tower: Open Temporary Conversation** from the Command Palette (see [From the editor title bar](#from-the-editor-title-bar)).

If **Agent Tower: New Temporary Conversation** can't find an agent to use, it shows `None of the agents in this window can start temporary conversations.`

## Make an open conversation temporary

Choose **Make Temporary...** from the conversation's row menu in the **Conversations** sidebar. Look for this choice on unarchived conversations you have open in this window. You'll see it only if the conversation's agent supports temporary conversations.

The dialog asks `Make "<title>" temporary?` and says `It leaves the Conversations list and is deleted from disk <n> minutes after it is closed, unless you choose Keep in the notification.` The value of `<n>` comes from `agentTower.temporaryConversations.deleteAfterMinutes`. Choose **Make Temporary** to confirm. The conversation leaves the list at once and stays open.

## After you close it

If you opened it in the chat sidebar (the **Agent Tower Chat** view) with Codex or OpenCode, showing another conversation there counts as closing it. Hiding the sidebar does not, and neither does moving the conversation's tab with **Move into New Window**. When no tab or sidebar in a window shows the conversation any more, Agent Tower stops any turn the conversation is running, including one that is waiting for your permission or your answer.

If you close the conversation before you send it a message, Agent Tower deletes it at once without a notification.

Otherwise, the countdown to its deletion starts and the notification appears as soon as you close the conversation. If the conversation is still open elsewhere, the countdown starts and the notification appears only after no other VS Code window shows it and no terminal or other program has it open. Background commands and sub-agents the conversation left running don't delay the countdown.

In the last VS Code window that showed the conversation, you'll see `Temporary conversation "<title>" was closed. It will be deleted in <n> minutes.` If the conversation left background commands or sub-agents running, the notification adds `Deleting it will also stop <m> running background commands or sub-agents.` You have three choices:

- **Keep**: Make it an ordinary conversation again and return it to the list. A conversation you made temporary with **Make Temporary...** returns to its group with its pin and title colour. One you started as temporary returns to `Ungrouped`. **Keep** doesn't start a turn or send the conversation a message, and background commands it left running keep going. To go on with it, open it from the list and send a message.
- **Delete Now**: Delete the conversation without waiting.
- **Open**: Reopening the conversation from the notification or anywhere else in VS Code or a terminal cancels the countdown. It's still temporary. Closing it again starts a new countdown.

While the countdown runs, the conversation refuses messages from a [supervisor](supervisor.md), a scheduled wake-up or another conversation. Agent Tower tells the sender that the conversation is closed and waiting to be deleted. Agent Tower immediately stops any turn the conversation starts on its own, including one triggered by a wake-up that Claude Code scheduled. Once you choose **Keep**, the conversation accepts messages again.

Agent Tower deletes the conversation once those `<n>` minutes have passed. For a temporary conversation from another extension, that extension deletes it when the wait ends.

### At the top of the Conversations list

While a temporary conversation's countdown runs, you see this line above the list's sections: `"<title>" will be deleted in <n> minutes.`, where `<n>` is the minutes left. The line appears in the windows of the project where the conversation became temporary. The line has the same three choices. It stays there after you reload the window and after the notification moves to the notification center. If you're in another project's window, switch back to a window of the project where the conversation became temporary to see the line, or check the notification center in the last window that showed the conversation.

If the agent cannot delete the conversation when the countdown ends or when you choose **Delete Now**, you see the error once: `Couldn’t delete “<title>”:` followed by the reason the agent gave. The line at the top of the list changes to `"<title>" couldn’t be deleted.` and keeps its three choices. Agent Tower makes one automatic retry, when it first lists the conversations after you reload the window; until then, choose **Delete Now** to try again or **Keep** to make it an ordinary conversation. The earlier notification that said the conversation was closed and will be deleted has the same three choices. If you choose **Open**, a new countdown starts the next time you close the conversation. If another program has the conversation open, Agent Tower tries again later on its own without showing a message.

If you choose any option on an old notification or list line for a conversation that has since been deleted, Agent Tower says so and makes no changes. Choosing **Keep** for a conversation you've already kept, or **Delete Now** while it's open again, also only shows a message.

The **Conversations** list shows `(untitled)` when a conversation has no title. In that case, these messages, the line above the list and the **Make Temporary...** dialog use the agent's name in place of `"<title>"`. For Codex, the notification starts with `An untitled temporary Codex conversation was closed.` and the line reads `An untitled Codex conversation will be deleted in <n> minutes.`

### What is deleted

Agent Tower deletes only items that belong to the conversation. For items it registered, it deletes only those ticked by default. Your other repository files and worktrees stay in place. Deleting it also stops the background commands and sub-agents the conversation left running. It doesn't delete Claude Code background sessions started with `claude --bg`.

For Claude Code, Agent Tower stops the `claude` program the conversation ran in, then deletes the transcript and the folder beside it, which contains sub-agents' transcripts and saved tool output. It also deletes the conversation's file checkpoints, session environment, todo lists, debug log, work plan and scratch folder.

For Codex, Agent Tower deletes the sub-agents' threads first, then the conversation's own thread. It deletes the work plan files and the folder under `$CODEX_HOME/scratch` for each thread.

For OpenCode, Agent Tower deletes the conversation's session, which also deletes its sub-agents' sessions. It deletes the work plan and scratch folder for the conversation and for each sub-agent.

You don't see a confirmation list. After the agent deletes the conversation, Agent Tower removes the items that would be ticked by default: the scratch folders, registered worktrees that git still lists, the local branch of each such worktree if it is merged into the default branch, and registered files and folders inside the temporary folder. Agent Tower removes an item only if it was created on this machine, has not changed, is held by no other conversation, and neither is nor contains a workspace folder. A folder goes to the system's trash, or to Agent Tower's own trash folder if the system has none. If neither trash can take it, Agent Tower deletes it outright. See [Resources](resources.md#deletions-with-no-list).

### If VS Code is closed

Agent Tower saves the deletion time on disk with the records for the project where the conversation became temporary. If that time passes while VS Code is closed, deletion happens the next time you open the same project in a trusted VS Code window. Changing the number of minutes affects only conversations you close afterward.

If VS Code closes with a temporary conversation still open, its tab comes back when you reopen the project. This is the same for Claude Code, Codex and OpenCode: if VS Code doesn't restore the tab, Agent Tower reopens it, as described in [Chat tabs after you reopen a window](chat.md#chat-tabs-after-you-reopen-a-window). The conversation is still open, so its countdown starts only when you close the tab. If its tab doesn't come back, for example because `agentTower.chat.reopenDroppedTabs` is off, the wait starts about a minute after the window starts. You won't get a notification, but you can choose **Keep** at the top of the **Conversations** list while the countdown runs. In Restricted Mode, you can't make a conversation temporary. The wait doesn't run either, so Agent Tower deletes nothing.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.temporaryConversations.deleteAfterMinutes` | `10` | Unless you choose **Keep**, Agent Tower deletes a closed temporary conversation after the delay you set here (1 to 1440 minutes). For a temporary conversation started by a [scheduled task](scheduled-tasks-new-conversations.md#temporary-conversations), the delay starts when the run's turn ends |

## See also

- [Conversations sidebar](conversations.md)
- [Temporary conversations that a scheduled task starts](scheduled-tasks-new-conversations.md#temporary-conversations)
- [Settings and commands](settings.md)
