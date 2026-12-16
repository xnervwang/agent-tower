# Temporary conversations

Use a temporary conversation for work you don't need to keep. Agent Tower's Claude Code, Codex and OpenCode conversations can all be temporary. Agent Tower deletes them 10 minutes after you close them by default. See [After you close it](#after-you-close-it) for when the wait starts. If another extension adds a conversation to the list, you can make it temporary only if that extension supports temporary conversations. That extension deletes it.

A temporary conversation stays out of every section of the **Conversations** list, **Recently closed**, and **Find Conversation**, and the list's counts, the sidebar icon's badge and the status bar count all leave it out.

## Start a temporary conversation

Turn on the hourglass beside the New bar. The next conversation you start from the bar is temporary. The hourglass turns off when you start that conversation.

If the agent selected in the New bar cannot start temporary conversations, the hourglass is disabled and shows `<Agent> cannot start temporary conversations`. While the hourglass is on, `New in tab` is disabled if the agent cannot start a temporary conversation in a tab, and `New in sidebar` is disabled if it cannot start one in the sidebar.

Codex and OpenCode start temporary conversations in a tab or in the sidebar. With Claude Code selected and the hourglass on, `New in sidebar` is disabled. Hover over it to see `Claude Code starts temporary conversations only in a tab`. **Agent Tower: New Temporary Conversation** starts a Claude Code temporary conversation in a tab even when the New bar last opened a conversation in the sidebar.

From the **Command Palette**, run **Agent Tower: New Temporary Conversation** to start one where the New bar last opened a conversation. The command uses the bar's selected agent if it supports temporary conversations. Otherwise, it uses the first agent that supports them.

## Make an open conversation temporary

Choose `Make Temporary...` from the conversation's menu. If its agent supports temporary conversations, the menu offers it for a conversation that is open in this window and not archived.

The `Make "<title>" temporary?` dialog says the conversation leaves the list and is deleted `<n> minutes` after you close it, `<n>` being the setting below, unless you choose **Keep** in the notice you get when you close it. Select **Make Temporary** to confirm.

## After you close it

The wait starts when no VS Code window shows the conversation, no terminal or other program has it open, and nothing is running or waiting in it. Agent Tower cancels the wait if you reopen the conversation in a VS Code window, a terminal or another program, or if the conversation starts running before the time is up. The wait starts again when the conversation is closed again and nothing is running or waiting in it. When the number of minutes set in `agentTower.temporaryConversations.deleteAfterMinutes` has passed, Agent Tower deletes the conversation. If another extension added the conversation, that extension deletes it.

The window that showed the conversation displays `Temporary conversation "<title>" was closed. It will be deleted in 10 minutes.` (with the default of 10 minutes). Choose **Keep** to make it an ordinary conversation and return it to the list, or **Delete Now** to delete it without waiting.

Agent Tower deletes the conversation and the items that belong only to it. For Claude Code, this includes the transcript, the files Claude Code kept for the conversation and its work plan. For Codex, it includes the sub-agents' threads, the conversation's thread and its work plan. For OpenCode, it includes the conversation's sessions and sub-agents. Agent Tower leaves files in your repository and worktrees in place. It does not stop commands the conversation left running or delete `claude --bg` sessions. Agent Tower saves the deletion time on disk with the project's records. If deletion is due while VS Code is closed, the conversation is deleted the next time you open the same project in a trusted VS Code window.

If you change the number of minutes, the new wait applies to conversations you close after the change. If VS Code closes while a temporary conversation is still open and its tab does not return when you reopen the project, the wait starts about a minute after the window starts, with no notice and no chance to choose **Keep**.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.temporaryConversations.deleteAfterMinutes` | `10` | Minutes, 1 to 1440, to keep a closed temporary conversation before it is deleted, unless you choose **Keep** |

## See also

- [Conversations sidebar](conversations.md)
- [Settings and commands](settings.md)
