# Conversations in the background

By default, Agent Tower runs your conversations in its own background process, so you can close a tab or the VS Code window and leave a turn running. To turn this off, set `agentTower.chat.runInBackground` to `false` and reload the window.

![The Conversations sidebar with a conversation whose tab is closed while its turn still runs](../images/shots/background.png)

## Where the conversations run

With the setting on, OpenCode, Claude Code and Codex conversations run in Agent Tower's background process. Agent Tower starts the process when a window first needs it for a conversation or the **Conversations** list. It runs on the same machine as the window's extension host, which is the remote machine when you use Remote-SSH.

OpenCode starts inside it the first time a conversation or the list needs OpenCode. All windows on that machine share the same OpenCode process, even after you reload a window.

## Close the tab or the window

If you close a tab during a turn, the **Conversations** sidebar shows the conversation as working. When the turn ends, the sidebar marks the conversation as unread.

If you reload the window, quit VS Code or lose the Remote-SSH connection, the turn keeps running. Permission requests and questions stay open until you answer them. When VS Code restores the tab or you reopen the conversation from a list, you can see what happened while you were away and answer any waiting requests or questions.

## When a conversation closes on its own

The background process closes a conversation after 30 minutes if no window has shown it during that time. It keeps the conversation open if a turn is still running or the agent still has work in progress, such as a background command, a subagent or a scheduled prompt. Opening a closed conversation again loads it from the agent's own record.

The background process itself exits after 10 minutes with no window connected and no program running in it.

## Stop the background conversations

Run **Stop Background Conversations** to see how many conversations the background process has. The command names the conversations that are working, waiting for you or running background tasks. If you confirm, it stops all the conversations and the background process.

## After you install a new build

Reloading a window asks the background process to switch to the new build. The status bar shows when the switch is waiting and when your window is on the new build. Open conversations reconnect where you left them, and windows you haven't reloaded keep working.

The switch stops Codex, so it waits for running Codex turns to end, including turns waiting for you to answer a permission request or question. It also waits until no Codex background command or active goal remains. A Codex wake-up delays the switch only while a window shows that conversation.

Claude Code and OpenCode turns and their background work don't delay the switch. The new background process takes over OpenCode without restarting it.

The new background process reconnects to the same `claude` process if it has a turn, an unanswered permission request or question, a queued message, a background command, a monitor, a subagent or a scheduled prompt. That work continues, and the new build asks you again only about unanswered requests and questions. An idle `claude` process stops, and your next message starts one on the new build. Detached commands and `claude --bg` sessions you started from a conversation keep running.

### Restart the background process

To stop the background process at once, run **Restart Background Host**. It asks you to confirm only if restarting would stop a Codex turn or Codex background work, or if a conversation is busy and the running build is too old to hand it over. Confirming stops that activity.

The next background process starts as soon as a window needs it, using the newest build a window has loaded. A window showing a conversation reconnects within seconds. Apart from what you confirmed stopping, OpenCode and busy `claude` processes keep running: their turns continue, permission requests and questions stay open, and open chat tabs reconnect.

## If the process stops

If the background process stops unexpectedly, the next window that needs it starts another one, which takes over OpenCode. A running OpenCode turn continues. Its tab redraws the conversation and replays the turn from the start, including anything the background process missed. Waiting permission requests and questions reappear.

If you had a message queued behind the OpenCode turn, send it again. The queued message is lost when the background process stops.

A running Claude Code or Codex turn is stopped.

The background process writes its log to `~/.agent-tower/run/<machine name>/host.log`.

## With every window closed

If `agentTower.chat.runInBackground` is on and every conversation on the machine is one of Agent Tower's own [chat pages](chat.md), the background process carries out requests from [supervisors](supervisor.md), sends notices and passes messages between conversations. It does this even with every window closed. Otherwise, VS Code windows do this work.

If a conversation runs tools without asking, a message from another conversation waits in its message box until you decide whether to send it. If no window shows the receiving conversation, a window opens its tab first. When the background process carries the message, that window must have the receiving conversation's folder as its first folder. If no window can open the tab, the message is not delivered.

See [Supervisors in the background](supervisor.md#supervisors-in-the-background).

## With the setting off

After you turn off `agentTower.chat.runInBackground`, select **Reload Window** in the notification for the change to take effect. Conversations for all three agents then run in the VS Code window. Closing or reloading the window stops a running OpenCode or Codex turn.

For Claude Code, closing or reloading the window closes the input Agent Tower sends to `claude`. The `claude` process finishes its turn and exits. When you reopen the conversation, you can see the reply. If the turn is still running, the tab waits for `claude` to exit before continuing.

For all three agents, closing a conversation's chat tab, or closing the conversation in the **Agent Tower Chat** view, stops its running turn.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.runInBackground` | `true` | Runs OpenCode, Claude Code and Codex conversations in a background process, so that they go on when the window reloads or closes |

## Commands

In the **Command Palette**, each command title starts with `Agent Tower: `.

| Command | What it does |
| --- | --- |
| **Stop Background Conversations** | Asks, then stops the background process and its conversations |
| **Restart Background Host** | Restarts the background process now; OpenCode and busy `claude` processes keep running |

## Limits

The background process runs on Node.js. In a local window, it uses Node.js 20 or later from `PATH` if available. Otherwise, it uses VS Code's own program. In a remote window, it runs a copy of the Node.js program from VS Code's remote server.

On Windows, run **Stop Background Conversations** to stop the process before you update VS Code.

## See also

- [Chat pages](chat.md)
- [Supervisor panel](supervisor.md)
- [Uninstall](uninstall.md#before-you-uninstall)
