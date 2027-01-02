# Conversations in the background

By default, Agent Tower runs Claude Code, Codex, Antigravity and OpenCode conversations in its own background process, so you can close the conversation's tab or the VS Code window and leave a turn running. To run conversations in the window, set `agentTower.chat.runInBackground` to `false`.

![A closed conversation still working in the Conversations sidebar](../images/shots/background.png)

## Close the tab or the window

If you close a tab during a turn, you can still see the conversation marked as working in the **Conversations** sidebar. It appears as unread when the turn ends.

When the turn finishes, you may see a window icon with two gears at the end of the row in the **Conversations** sidebar. It means only Agent Tower's background process has the conversation open, and nothing is running or waiting for your answer. When you hover over the row, you'll see that the background process lets the conversation go after 30 minutes in this state, or after 5 minutes for Claude Code. A [message from another conversation](messages.md) or a [scheduled task](scheduled-tasks.md) starts the conversation again. See [Read a row](conversations.md#read-a-row).

Reloading the window, quitting VS Code or losing the Remote-SSH connection leaves the turn running. Its permission requests and questions wait for you. When you reopen the conversation or VS Code restores its tab, you can see what happened and answer them.

If you close a new conversation's tab before you send the first message, the background process stops it at once. You won't see it in the conversation lists or the [**Supervisor** panel](supervisor.md).

## Stop the background conversations

Run **Agent Tower: Stop Background Conversations** to see which conversations are busy. Confirm to stop all background conversations and the process. To stop one conversation with no tab open, right-click its row in the **Conversations** sidebar and choose **Stop...** ([Stop a conversation](organize-conversations.md#stop-a-conversation)). A message you queued behind a turn that this stops goes back to its chat tab's message box. On Windows, run the command before you update VS Code.

A Claude Code conversation's session-only scheduled prompts stay on its [Agent map](chat.md#agent-map) with a grey dot. The prompts are sent only while a `claude` process runs the conversation. The conversation's next `claude` process takes the prompts up again. A `/loop` wake-up ends with the process.

While the background conversations are stopped, the yellow box at the top of the **Scheduled tasks** view has a **Restart Background Process** button. If `agentTower.chat.runInBackground` is on, opening a conversation also starts the background process again.

## After you update Agent Tower

Reload the VS Code window or restart VS Code. Each window that still runs the earlier version says `Agent Tower <version> is installed. Reload the window once to start it; until then this window runs <earlier version>.` and offers **Reload Window**. Your VS Code windows connect to the new version's background process once it starts. Conversations you start from then on run in that process. If you reload the window without an update, turns keep running in the background process.

As soon as the new background process starts, it tells the earlier process to stop all its conversations. You don't need to click anything. Any turn in progress stops, and so does any command or subagent the conversation left running in the background. If a permission request or question in the stopped turn is still waiting for your answer, the earlier process responds with a denial. It then exits.

The new background process reopens each stopped conversation from its saved transcript, and its chat tab reloads with the full conversation. Codex keeps a conversation locked for about a minute after it closes, so reopening it can take up to a minute. The status bar says `Agent Tower: restarting background conversations`. Once the window that asked for the switch connects to the new version's background process, its status bar says `Agent Tower: background process updated`, whether or not the earlier process had conversations. If the earlier process is from an older release that cannot hand over at once, you see `Agent Tower: moving conversations once idle` while the switch waits for that process's conversations to finish their turns. You see `Agent Tower: moving once no conversation is busy` if the new window waits for every conversation to stop before it stops that older process. Each line stays in the status bar for 15 seconds.

Once the conversation reopens, the new background process sends any message you had queued behind the stopped turn. A Codex queue that you paused yourself before the update stays paused. If you send a message during the switch, Agent Tower delivers it to the conversation exactly once. To pick up a stopped turn yourself, send the conversation a message. If you don't, it gets a notice to continue, unless you've turned off `agentTower.chat.resumeInterruptedTurns` (see [Resume stopped turns](#resume-stopped-turns)).

### Slow opening and restart

If a conversation takes more than 3 seconds to open, you can see what the tab is waiting for below **Opening…**. The **Agent Tower Chat** log gives the same reason and names the conversation. If the conversation still hasn't opened after 10 seconds, you can select **Try again**. If your tab couldn't open the conversation while the background process was being replaced, it retries once on its own as soon as the new process answers. See [While a conversation opens](chat.md#while-a-conversation-opens).

To restart the background process at once, run **Agent Tower: Restart Background Process**. The command asks you to confirm first if the restart would stop work in progress, or if you queued a message behind an OpenCode turn, which the new process sends again. Open chat tabs reconnect within seconds, and Claude Code, Codex, Antigravity and OpenCode turns keep running.

If `agentTower.chat.runInBackground` is on and no background process is running, the command starts one just as opening a conversation does. It then shows either `Started the background process.` or `The background process did not start. Open a conversation to start it.`

## Resume stopped turns

When `agentTower.chat.resumeInterruptedTurns` is on, the background process sends a stopped conversation a notice asking its agent to continue after an Agent Tower update or a machine restart. It's on by default. To resume stopped conversations yourself, turn it off in your user settings. The value you set applies to all workspaces and takes effect only when `agentTower.chat.runInBackground` is on.

The chat page shows the message as a folded notice with Agent Tower's mark. It starts with "Agent Tower notice, not a message from the user:" and says what interrupted the work. The notice asks the agent to read the output of commands it left running and check which separate Claude Code sessions it started in the background with `claude --bg` are still active, then start waiting again for any results it still needs and continue its task.

After each update or restart, the background process sends one notice per conversation that had a turn, background command, or background subagent running when the previous background process stopped. It skips conversations that were waiting for your answer to a permission request or question, as well as those that were idle even if their [work plan](work-plan.md) had a row in progress.

Conversations listed under your supervisor in the **Supervisor** panel also get the notice. Each supervisor that leads one or more of those conversations then gets one notice for that update or restart listing which conversations Agent Tower resumed, which it could not resume and why. If the event cut off your supervisor's own turn, it gets its notice to continue once Agent Tower knows the result for each conversation it tried to resume under that supervisor: the turn for its notice has started, or Agent Tower could not resume it.

After an update, the new background process sends each notice once it has reopened the conversation. The notice gives the time when the new process asked the earlier process to stop, along with their version numbers if both are known. The agent reads that time in UTC; the chat page shows it in your own time, as it does every time in an Agent Tower notice.

When an update stops a turn after the agent has started answering, the conversation gets a notice if the new process cannot continue the turn. In a Codex conversation, the new process uses Codex's built-in resume feature to continue the turn. A conversation gets no notice if Codex has already resumed its turn or if work has continued with a message, whether you sent a new one or the new process delivered one you had queued behind the stopped turn.

The background process keeps a record on disk of conversations with active turns and those with commands or subagents running in the background. After the machine restarts, a VS Code window starts the background process as needed, or the system launches it for [scheduled tasks](#scheduled-tasks). The process then uses the record to send notices once the conversations reopen. The restart notice gives two times in UTC: when the background process stopped during shutdown and when the machine started again. If a power loss leaves the shutdown time unknown, the notice gives only the startup time.

A Windows shutdown with Fast Startup on, which saves the Windows kernel session for the next boot, does not count as a restart, so Agent Tower sends no notice. It also sends no notice if the background process crashes or is killed while the machine keeps running. Logging out without restarting, reloading the window without an update, and running **Agent Tower: Restart Background Process** or **Agent Tower: Stop Background Conversations** do not trigger a notice either.

## If the background process stops

If Agent Tower's background process crashes or is killed without handing over your conversations, the next VS Code window that needs it starts a replacement. It takes over the agent programs that are still running, and their turns continue. You can find the background process log at `~/.agent-tower/run/<machine name>/host.log`.

- In Claude Code, a turn in progress continues in the same `claude` process. The process also stays running if a permission request or question is waiting for you, messages are queued, or it has background work or a prompt it scheduled. Each step and reply appears once, and you can answer a waiting request or question on the page as usual. An idle `claude` process stops until your next message starts it again.
- In Codex, Antigravity and OpenCode, a running turn continues, and the tab displays its steps from the beginning. It shows each step once and brings back any pending permission requests and questions. If no turn is running in Codex, your conversation continues where you left off.
- If your message has not reached the agent when the background process stops, it is lost. Send it again. This includes a message you queued behind an OpenCode turn or one you sent after you stopped an Antigravity turn.

## If the background process stops answering

If the background process still runs but stops answering for about 30 seconds, the next window that needs it starts a new background process. This can happen if your machine is overloaded or the process is suspended. The new process skips conversations still open in the earlier one. In each affected tab, you see "This conversation could not be opened: it is still open in an earlier Agent Tower background process (process <number>), which has stopped answering."

If the earlier process answers again, it hands over its conversations to the new process one at a time. Idle conversations move at once, as do active Claude Code conversations if both processes run the same version of Agent Tower. In that case, a Claude Code conversation can move mid-turn or with background work still running, without waiting for an answer to a pending permission request or question. Its `claude` process moves with it and keeps running. A turn in progress continues in the new process, and each step appears once. A Codex, Antigravity or OpenCode conversation finishes its turn in the earlier process before it moves. A Claude Code conversation does the same if the two processes run different versions of Agent Tower. After the move, the tab automatically reopens the conversation. The earlier process exits once it hands over its last conversation.

Below the message, the tab shows `Waiting for process <number> to answer…` in fainter text that fades in and out. When you see that line, you do not need to click anything; the tab opens the conversation as soon as the earlier process hands it over. While the earlier process remains unresponsive, select **End the Earlier Background Process** below the message to see its process number and open conversations. That button has the same secondary style as **Try again**. Agent Tower ends the earlier process only after you confirm with **End Process**. On Windows, it also checks that the process's command line identifies it as Agent Tower's background process. If Agent Tower cannot tell, it leaves the process running and shows you its number so you can end it in Task Manager.

Once the earlier process ends, the new process takes over the earlier process's agent programs and conversations as described in [If the background process stops](#if-the-background-process-stops). Your conversation then reopens in its tab.

## Scheduled tasks

[Scheduled tasks](scheduled-tasks.md) run only in the background process, so none run while `agentTower.chat.runInBackground` is off. An active, approved task set to run with VS Code closed keeps the background process running, even when that process is idle. If you've allowed Agent Tower to add a system entry, the system restarts the background process when it isn't running. See [When each system runs tasks](scheduled-tasks-closed.md#when-each-system-runs-tasks).

**Agent Tower: Stop Background Conversations** also stops scheduled tasks. To resume scheduled tasks, open a conversation so the background process starts again.

## Settings

When you turn `agentTower.chat.runInBackground` on or off, select **Reload Window** in the notification to apply the change.

With the setting off, closing a chat tab stops its turn, whichever agent runs it. Codex, Antigravity and OpenCode turns also stop if you close or reload the VS Code window. A Claude Code turn finishes, and you see the reply when you reopen the conversation.

If the turn left a command or subagent running in the background, `claude` waits for that command or subagent to finish, replies to it, and then exits. If the turn is waiting for your approval or for an answer to a question, it stops instead and the tool call it was waiting on does not run; a pending MCP server form is cancelled and the turn stops. If no Claude Code turn is running but a background command or subagent is, `claude` stops within two seconds, and so does that work.

A chat tab can come back after you turn `agentTower.chat.runInBackground` off and reload the window. A conversation that started in Agent Tower's background process while the setting was on may still be open there. If it's idle, the background process closes it at once and the tab opens it as usual. The background process keeps the conversation open while a turn, background command or subagent runs, or while a turn waits for your answer to a permission request or question. Meanwhile, the tab shows the conversation history from the background process. A banner above the history says what the conversation is doing. A window with two gears at the left of the banner means you can use the tab's message box while a turn runs or waits for your answer. If only a background command or subagent is running, the banner shows a lock and you can't send messages from the tab. Select **Try again** in the banner to open the conversation right away. On a Codex page, the button reads **Retry**. The same banner comes back if the background process still has it open.

While a turn runs or waits for your answer, you can stop it with **Stop** in the tab's message box. The background process queues any message you send until the current turn ends. You can answer permission requests and questions from the tab. To move a running command to the background, select **Run in background**. If only a background command or subagent is running, you can't send a message from the tab's message box. When the background process releases the conversation, the tab opens it automatically and the banner disappears.

The background process serves every window on the machine. Each conversation uses the settings of the window where you started or opened it. If you set `agentTower.chat.promptSuggestions` for a workspace, only that workspace's conversations use the value.

## Commands

| Command | See |
| --- | --- |
| **Agent Tower: Stop Background Conversations** | [Stop the background conversations](#stop-the-background-conversations) |
| **Agent Tower: Restart Background Process** | [After you update Agent Tower](#after-you-update-agent-tower) |

## See also

- [Chat pages](chat.md)
- [Supervisor panel](supervisor.md)
- [Supervisors in the background](supervisor.md#supervisors-in-the-background)
- [Scheduled tasks](scheduled-tasks.md)
- [Uninstall](uninstall.md#before-you-uninstall)
