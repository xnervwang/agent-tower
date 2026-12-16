# Conversations in the background

Agent Tower runs your conversations in its own background process, so a turn keeps running after you close its tab or the VS Code window. This is the default; set `agentTower.chat.runInBackground` to `false` to turn it off.

![The Conversations sidebar with a conversation whose tab is closed while its turn still runs](../images/shots/background.png)

## Where the conversations run

`agentTower.chat.runInBackground` is on by default and runs OpenCode, Claude Code and Codex conversations in Agent Tower's own background process instead of in the VS Code window. Agent Tower starts this background process on the window's extension host machine (the remote machine over Remote-SSH) when the window first needs it, for a conversation or for the Conversations list, and starts OpenCode in it the first time a conversation or the list needs OpenCode. Your windows share one OpenCode process per machine, including after a reload.

## Close the tab or the window

If you reload the window, quit VS Code, or lose the Remote-SSH connection, a turn continues and permission requests and questions stay open until answered. A restored tab or a conversation you reopen from a list shows what happened while you were away. You can answer pending requests there. Closing a tab leaves its turn running too: the Conversations sidebar shows it working until it ends, then marks it unread.

## When a conversation closes on its own

After 30 minutes without a window showing it, a conversation closes if it has no running turn, open request, background command, running subagent, scheduled prompt, wake-up or active goal. It reopens from the agent's own record. The process exits after 10 minutes with no window connected and no program running.

## Stop the background conversations

[**Stop Background Conversations**](#commands) shows the conversation count and names those working, waiting for you, or running background tasks. Confirm to stop the conversations and the process. The background process writes its log to `~/.agent-tower/run/<machine name>/host.log`.

## After you install a new build

After you install a new Agent Tower build, reloading a window asks the background process to switch to it. Because the switch stops Codex, it waits for a Codex turn to finish, even if the turn is waiting for you to answer a permission request or question. It also waits for a Codex background command, subagent, wake-up, or active goal. Claude Code and OpenCode turns and background work do not delay the switch.

The new background process takes over OpenCode without restarting it. It reconnects to the same `claude` process if it has a turn, unanswered permission request or question, queued message, background command, monitor, subagent, or scheduled prompt. That work continues. The new build asks you again only about unanswered requests and questions. An idle `claude` process stops; your next message starts one on the new build. If you switch back to an older build, it stops the `claude` processes it would otherwise reconnect to. Detached commands and `claude --bg` sessions started from a conversation keep running.

The status bar shows when the switch is waiting and when your window is on the new build. Open conversations reconnect where they left off. Windows you haven't reloaded keep working.

**Restart Background Host** restarts the process at once with the newest installed build. OpenCode and busy `claude` processes keep running as they do during a switch. Their turns continue, permission requests and questions stay open, and open chat tabs reconnect. The command asks you to confirm only if the restart would stop a Codex turn or Codex background work, or if a conversation is busy and the running build is too old to hand it over. Confirming stops that activity.

## If the process stops

If the process stops unexpectedly, the next window that needs it starts another. It takes over OpenCode. A running turn continues. Its tab redraws the conversation, replaying the turn from its start, including activity the process missed. Pending permission requests and questions reopen. You lose any message queued behind the turn. Send it again.

## With every window closed

If `agentTower.chat.runInBackground` is on and every conversation on this machine belongs to one of Agent Tower's own [chat pages](chat.md), the background process handles [supervisors](supervisor.md)' requests, sends notices and passes messages even with all windows closed. Otherwise VS Code windows do this.

If another conversation sends a message to one that runs tools without asking, the message waits in the receiving conversation's message box for you to decide whether to send it. If no VS Code window shows the receiving conversation, a window opens its tab first. When the background process carries the message, that window must have the conversation's folder as its first folder. If no window can open the tab, the message is not delivered. See [Supervisor panel](supervisor.md#supervisors-in-the-background).

## With the setting off

If you turn `agentTower.chat.runInBackground` off, select **Reload Window** in the notification to apply the change. The three agents' conversations then run in the VS Code window, and closing or reloading the window stops a running OpenCode or Codex turn.

For Claude Code, closing or reloading the window closes the input that Agent Tower sends to `claude`, so `claude` finishes its turn and exits; when you reopen the conversation, the reply is there, or if the turn is still in progress, the tab waits for `claude` to exit before continuing the conversation. For all three agents, if you close a conversation's chat tab or close the conversation in the sidebar view, you stop its running turn.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.runInBackground` | `true` | Runs OpenCode, Claude Code and Codex conversations in a background process, so that they go on when the window reloads or closes |

## Commands

In the Command Palette, you see `Agent Tower: ` before each command title.

| Command | What it does |
| --- | --- |
| **Stop Background Conversations** | Stops the conversations running in the background, after asking |
| **Restart Background Host** | Restarts the background process with the newest Agent Tower installed, while OpenCode keeps running |

## Limits

Without Node.js 20 or later on `PATH`, the process uses VS Code's executable. On Windows, stop it with **Stop Background Conversations** before updating VS Code.

## See also

- [Chat pages](chat.md)
- [Supervisor panel](supervisor.md#supervisors-in-the-background)
- [Uninstall](uninstall.md#before-you-uninstall)
