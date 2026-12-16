# Temporary conversations

Use a temporary conversation in Claude Code, Codex or OpenCode for work you don't need to keep. By default, Agent Tower deletes it 10 minutes after you close it. A conversation that another extension adds to the **Conversations** list can be temporary only if that extension supports temporary conversations, and that extension deletes it.

While a temporary conversation is open, its chat tab's title starts with an hourglass (⏳). It stays out of every section of the **Conversations** list, including **Recently closed**, and doesn't count toward the list's counts, the badge on the **Conversations** sidebar icon or the status bar count. **Agent Tower: Find Conversation by Title or ID...** leaves it out, and **Agent Tower: Next Conversation** and **Agent Tower: Previous Conversation** skip it.

## Start a temporary conversation

Turn on the hourglass button to the right of the **New** bar at the top of the **Conversations** sidebar, then start a conversation from the bar. That conversation is temporary, and the hourglass turns off. You can also choose **New Session** in the sidebar's title bar while the hourglass is on to start a temporary conversation and turn the hourglass off.

The hourglass is filled with your theme's button colour while it's on. Point at it to see `Temporary conversation: off. Click to make the next conversation you start temporary. It stays out of this list and is deleted after it is closed` or `Temporary conversation: on. The next one you start is temporary. Click to turn off`.

With Codex or OpenCode, choose **New in tab** or **New in sidebar**. With Claude Code, choose **New in tab**. Pointing at the disabled **New in sidebar** button shows `Claude Code starts temporary conversations only in a tab`.

The **New** bar disables the hourglass when the agent it shows can't start temporary conversations. Pointing at the hourglass then shows `<Agent> cannot start temporary conversations`. While the hourglass is on, the bar disables **New in tab** or **New in sidebar** for any location where the agent can't start a temporary conversation.

### From the Command Palette

From the Command Palette, run **Agent Tower: New Temporary Conversation** to start a temporary conversation where the **New** bar last opened one. The command uses the agent shown in the bar if it supports temporary conversations, or another agent that does. For Claude Code, the command opens a tab even if the bar last opened a conversation in the sidebar.

If no agent in the window can start a temporary conversation, the command shows `None of the agents in this window can start temporary conversations.` In Restricted Mode, you can't start a temporary conversation: the **New** bar and hourglass are hidden, and Agent Tower's own agents don't run.

## Make an open conversation temporary

Choose **Make Temporary...** from the conversation's row menu in the **Conversations** sidebar. The menu offers this choice for an unarchived conversation that's open in this window if its agent supports temporary conversations. The choice isn't available in Restricted Mode.

The dialog asks `Make "<title>" temporary?` and says `It leaves the Conversations list and is deleted from disk <n> minutes after it is closed, unless you choose Keep in the notification.` The value of `<n>` comes from `agentTower.temporaryConversations.deleteAfterMinutes`. Choose **Make Temporary** to confirm. The conversation leaves the list at once and stays open.

## After you close it

The window that showed the conversation displays `Temporary conversation "<title>" was closed. It will be deleted in <n> minutes.` With the setting at 1, the notification says `1 minute`. You have two choices:

- **Keep**: Make the conversation an ordinary conversation again and return it to the list. A conversation you made temporary with **Make Temporary...** returns to its group with its pin and title colour. One you started as temporary returns to `Ungrouped`.
- **Delete Now**: Delete the conversation without waiting.

The wait starts once no VS Code window shows the conversation, no terminal or other program has it open, and nothing is running or waiting in it. Opening it again anywhere, or having it start running again, cancels the wait. A new wait starts once all three conditions hold again.

Agent Tower deletes the conversation when the time set in `agentTower.temporaryConversations.deleteAfterMinutes` has passed. For a temporary conversation from another extension, that extension handles deletion.

### What is deleted

Agent Tower deletes only what belongs to the conversation. Your repository files and worktrees stay in place. Agent Tower doesn't stop commands the conversation left running or delete Claude Code background sessions started with `claude --bg`.

For Claude Code, Agent Tower stops the Claude Code program the conversation ran in, then deletes the transcript and the folder beside it, which contains sub-agents' transcripts and saved tool output. It also deletes the conversation's file checkpoints, session environment, todo lists, debug log and work plan.

For Codex, Agent Tower deletes the sub-agents' threads first, then the conversation's own thread. It deletes the work plan files and the folder under `$CODEX_HOME/scratch` for each thread.

For OpenCode, Agent Tower deletes the conversation's session, which also deletes its sub-agents' sessions. It deletes the work plan and scratch folder for the conversation and for each sub-agent.

### If VS Code is closed

Agent Tower saves the deletion time on disk with the records for the project where the conversation became temporary. If that time passes while VS Code is closed, deletion happens the next time you open the same project in a trusted VS Code window. Changing the number of minutes affects only conversations you close afterward.

If VS Code closes with a temporary conversation still open and its tab doesn't return when you reopen the project, the wait starts about a minute after the window starts. You won't get a notification or a chance to choose **Keep**. In Restricted Mode, no conversation becomes temporary and no wait starts or ends.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.temporaryConversations.deleteAfterMinutes` | `10` | Minutes, 1 to 1440, to keep a closed temporary conversation before it is deleted, unless you choose **Keep** |

## See also

- [Conversations sidebar](conversations.md)
- [Settings and commands](settings.md)