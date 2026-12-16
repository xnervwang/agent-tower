# Temporary conversations

Use a temporary conversation for work you don't need to keep. You can make any of Agent Tower's Claude Code, Codex and OpenCode conversations temporary. By default, Agent Tower deletes a temporary conversation 10 minutes after you close it. [After you close it](#after-you-close-it) explains when the wait starts. If another extension adds a conversation to the **Conversations** list, you can make it temporary only if the extension supports that option, in which case the extension deletes it.

A temporary conversation stays out of every section of the **Conversations** list, **Recently closed**, and **Find Conversation**, and the list's counts, the badge on the **Conversations** sidebar icon and the status bar count all leave it out.

## Start a temporary conversation

Turn on the hourglass beside the New bar at the top of the **Conversations** sidebar. The next conversation you start from the bar is temporary. The hourglass turns off when you start that conversation.

If the agent selected in the New bar cannot start temporary conversations, the hourglass is disabled and shows `<Agent> cannot start temporary conversations`. While the hourglass is on, `New in tab` is disabled if the agent cannot start a temporary conversation in a tab, and `New in sidebar` is disabled if it cannot start one in the sidebar.

Codex and OpenCode start temporary conversations in a tab or in the sidebar. To start a temporary conversation with Claude Code, choose `New in tab`. Hover over the disabled `New in sidebar` button to see `Claude Code starts temporary conversations only in a tab`.

From the **Command Palette**, run **Agent Tower: New Temporary Conversation** to start one where the New bar last opened a conversation. The command uses the bar's selected agent if it supports temporary conversations. Otherwise, it uses the first agent that supports them. For Claude Code, the command opens a tab regardless of where the New bar last opened a conversation.

## Make an open conversation temporary

Choose `Make Temporary...` from the conversation's row menu in the **Conversations** sidebar. If its agent supports temporary conversations, the menu offers it for a conversation that is open in this window and not archived.

The `Make "<title>" temporary?` dialog says the conversation leaves the list and is deleted `<n> minutes` after you close it, `<n>` being the setting below, unless you choose **Keep** in the notice you get when you close it. Select **Make Temporary** to confirm.

## After you close it

The wait starts when no VS Code window shows the conversation, no terminal or other program has it open, and nothing is running or waiting in it. If the conversation starts running or you reopen it anywhere before the time is up, Agent Tower cancels the wait. A fresh wait starts once all three are true again. When the number of minutes set in `agentTower.temporaryConversations.deleteAfterMinutes` has passed, Agent Tower deletes the conversation; a conversation from another extension is deleted by that extension.

In the window where the conversation was open, you see `Temporary conversation "<title>" was closed. It will be deleted in <n> minutes.` Choose **Keep** to make it an ordinary conversation and return it to the list, or **Delete Now** to delete it without waiting.

Agent Tower also deletes items that belong only to the conversation. For Claude Code, this includes the transcript, the files Claude Code kept for the conversation and its work plan. A Codex conversation's thread is deleted with its sub-agents' threads and its work plan, and an OpenCode conversation with its sessions and sub-agents. Agent Tower leaves files in your repository and worktrees in place. It does not stop commands the conversation left running or delete Claude Code background sessions started with `claude --bg`. The deletion time is kept on disk with the records of the project in which the conversation became temporary, so if it passes while VS Code is closed, the conversation is deleted the next time you open the same project in a trusted VS Code window.

If you change the number of minutes, the change applies only to conversations you close afterward. If VS Code closes while a temporary conversation is still open and its tab does not return when you reopen the project, the wait starts about a minute after the window starts, with no notice and no chance to choose **Keep**.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.temporaryConversations.deleteAfterMinutes` | `10` | Minutes, 1 to 1440, to keep a closed temporary conversation before it is deleted, unless you choose **Keep** |

## See also

- [Conversations sidebar](conversations.md)
- [Settings and commands](settings.md)
