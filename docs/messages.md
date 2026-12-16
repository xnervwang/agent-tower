# Messages between conversations

One of your conversations can send a message to another conversation on this machine, even if they use different agents. Agent Tower adds a first line that names the sender and types the message into the receiving conversation through the VS Code window that shows it. If the tab is closed and the agent is still running in Agent Tower's background process, a window opens the conversation without a tab and sends the message, or the background process sends it directly.

## How a message arrives

If the receiving conversation is idle, the message starts a new turn unless Agent Tower [holds it for you](#messages-held-for-you-to-review). If a turn is already running, Codex adds the message to it. Claude Code does the same while the turn waits for a tool or permission. If the model is writing, Claude Code waits until the turn ends to take the message. OpenCode waits for the turn to end in all cases.

![A conversation's page with a message from another conversation, its first line naming the sender](../images/shots/messages.png)

The first line is `Message from "<title>" (<key>), not from the user:`, and the message text starts on the next line. `<key>` is the sender's `<agent id>:<session id>`. The agent ID is `claude-code`, `codex` or `opencode`, and the session ID identifies the sending conversation.

Only the complete first line marks a message from another conversation. You can start your own message with `Message from` without marking it as one.

Agent Tower installs the [work plan](work-plan.md) plugin in the receiving agent. The plugin gives that agent a note except in the **Interface features** [token mode](token-costs.md#choose-a-token-mode). The note identifies the message as coming from another conversation. It tells the agent not to treat the message as your request or approval, or as words you wrote yourself. It asks the agent to reply only if the message needs an answer. You get no notification when the agent finishes its reply because you did not start that turn. The reply still counts as unread.

## Who can be messaged

A conversation can list the other conversations that are running or shown in a VS Code window on this machine, up to 100 of them. The list puts conversations shown in a window first and uses recent activity to order conversations within each group.

The receiving conversation must be running in a VS Code window or in Agent Tower's background process. With `agentTower.chat.runInBackground` on (the default), you can close the tab and the conversation stays active in the background. Claude Code, Codex and OpenCode conversations can send and receive messages. A conversation added by another extension can do so only if that extension supports it (see [Known limits](known-limits.md#what-depends-on-the-agents-extension)). A conversation cannot receive a message while it waits for you to approve a tool or answer a question. An unanswered work plan question also blocks delivery if the work plan asked it after your last message. Agent Tower tells the sender why.

## A conversation can only send as itself

Before sending the message, Agent Tower checks the events the sender has reported since it opened in its VS Code window or in the background process. It looks for the command or tool call that sent the same text to the same recipient. If another extension added the sending conversation, Agent Tower asks that extension for confirmation instead. If no confirmation comes within 10 seconds, Agent Tower refuses the message.

## Messages held for you to review

If the receiving conversation runs tools without permission prompts or Claude Code's `crossSessionInbound` is `"hold"` (see below), Agent Tower leaves the message in the message box for you to read and send. The same happens if Claude Code does not yet trust the conversation's folder.

The conversation then waits for you, and the notification reads `"<title>" has a message from another conversation for you to review.` Agent Tower tells the sender that the message is in the receiving conversation's message box and that you decide whether to send it.

Agent Tower reads `crossSessionInbound`, Claude Code's setting for its `SendMessage` tool. `"hold"` always holds messages, even with tool prompts. `"refuse"` rejects all cross-conversation messages and tells senders why nothing was sent. `"accept"` sends messages even without prompts. If none of these is set, Agent Tower holds the message when the conversation runs tools without permission prompts or Claude Code does not trust its folder. When no VS Code window shows the receiving Claude Code conversation, delivery through Agent Tower's background process bypasses both `"refuse"` and `"hold"`.

Agent Tower reads every settings file: the managed drop-in files in `managed-settings.d` and `managed-settings.json`, the project's `.claude/settings.local.json` and `.claude/settings.json`, and the user's `settings.json` in Claude Code's configuration folder. A value Claude Code does not recognise counts as `"hold"`, or as `"refuse"` in managed settings. A `"refuse"` in any file wins. Otherwise, a `"hold"` in any file wins. Otherwise, an `"accept"` counts only from managed or user settings.

## Limit messages in a row

Two conversations can send each other up to 5 messages in a row by default. You can set the limit with `agentTower.messages.maxInARow`. Agent Tower refuses the next message after the pair reaches the limit, and the count starts again when you write in either conversation.

Messages in both directions count, including one left in the receiving conversation's message box. A message Agent Tower could not deliver does not count; one sent with Claude Code's `SendMessage` counts when it is sent.

When Agent Tower refuses a message for this reason, its answer gives the limit and the setting's name. The work plan plugin tells the sending agent to stop messaging that conversation once the pair reaches the limit. If the sending agent cannot continue until the other conversation receives the message, the agent includes the text in its reply. You or a [supervisor](supervisor.md) looking after the sending conversation can pass it on.

The limit applies across all VS Code windows on this machine. The window that last wrote the setting decides the limit for all of them.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.messages.maxInARow` | `5` | How many messages two conversations can send each other in a row, 1 to 100, before the next is refused |

## Limits

- Messages reach conversations on this machine only, through its VS Code windows or Agent Tower's background process (see [Known limits](known-limits.md#windows-of-one-machine)).
- A message's text can be at most 19000 characters long, not counting the first line Agent Tower adds.
- In Restricted Mode, a window does not take requests to list conversations or send messages.

## See also

- [Notifications and the status bar](notifications.md)
- [Token costs](token-costs.md)
- [Settings and commands](settings.md)
