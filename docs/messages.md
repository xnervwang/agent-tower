# Messages between conversations

One of your conversations can send a message to another conversation on this machine, even if they use different agents. Agent Tower adds a first line that names the sender and types the message into the receiving conversation through the VS Code window that shows it. If the tab is closed and the agent is still running in Agent Tower's background process, a window opens the conversation without a tab and sends the message, or the background process sends it directly.

## How a message arrives

If the receiving conversation is idle, the message starts a new turn unless Agent Tower [holds it for you](#messages-held-for-you-to-review). While a turn runs, Codex takes the message into the running turn. Claude Code takes it into the same turn if the turn is waiting for a tool or a permission. If the model is writing, Claude Code takes the message after the turn ends. OpenCode takes the message after the turn ends.

![A conversation's page with a message from another conversation, its first line naming the sender](../images/shots/messages.png)
 The first line is `Message from "<title>" (<key>), not from the user:`, and the message text starts on the next line. `<key>` is the sender's `<agent id>:<session id>`. The agent ID is `claude-code`, `codex` or `opencode`, and the session ID identifies the sending conversation.

Only the complete first line marks a message from another conversation. You can start your own message with `Message from` without marking it as one.

Except in the **Interface features** [token mode](token-costs.md#choose-a-token-mode), the work plan plugin that Agent Tower installs into the receiving agent adds a note for that agent. The note says the message comes from another conversation, and that the agent must not treat it as your request or approval or use it in place of words you wrote yourself. The agent is told to reply only if the message needs an answer. You get no notification when the agent finishes its reply because you did not start that turn. The reply still counts as unread.

## Who can be messaged

A conversation can list the other conversations that are running or shown in a VS Code window on this machine, up to 100 of them. The list puts conversations shown in a window first and uses recent activity to order conversations within each group.

The receiving conversation must be running in a VS Code window or in Agent Tower's background process. With `agentTower.chat.runInBackground` on (the default), the conversation keeps running in the background process after its tab closes. Claude Code, Codex and OpenCode conversations can all send and receive messages. A conversation added by another extension can send and receive messages only if that extension supports them (see [Known limits](known-limits.md#what-depends-on-the-agents-extension)). A conversation does not take a message while it waits for you to approve a tool or answer a question. It also does not take a message if its work plan asked you a question after your last message and you have not answered it. Agent Tower tells the sender why.

## A conversation can only send as itself

Before the message goes out, Agent Tower checks the sending conversation's events since the conversation opened in this window or in the background process. It looks for the command or tool call that sent the same text to the same recipient. For a conversation added by another extension, Agent Tower asks that extension to confirm. If the extension does not confirm within 10 seconds, Agent Tower refuses the message.

## Messages held for you to review

Agent Tower leaves the message in the conversation's message box for you to read and send when the conversation runs tools without permission prompts or when Claude Code's `crossSessionInbound` is `"hold"`. It also leaves the message in the box if Claude Code does not yet trust the conversation's folder.

The conversation then waits for you, and the notification reads `"<title>" has a message from another conversation for you to review.` The sender is told that the message waits in the input box until you decide whether to send it.

For Claude Code, Agent Tower reads `crossSessionInbound`, Claude Code's setting for `SendMessage`. `"hold"` always holds messages, even with tool prompts. `"refuse"` rejects all cross-conversation messages and tells senders why nothing was sent. `"accept"` sends messages even without prompts. If none applies, the rule above applies. When no VS Code window shows the receiving Claude Code conversation and Agent Tower's background process delivers the message, Agent Tower does not apply `"refuse"` or `"hold"`.

Agent Tower reads every settings file: the managed drop-in files in `managed-settings.d` and `managed-settings.json`, the project's `.claude/settings.local.json` and `.claude/settings.json`, and the user's `settings.json` in Claude Code's configuration folder. A value Claude Code does not recognise counts as `"hold"`, or as `"refuse"` in managed settings. A `"refuse"` in any file wins. Otherwise, a `"hold"` in any file wins. Otherwise, an `"accept"` counts only from managed or user settings.

## Limit messages in a row

Two conversations can send each other up to 5 messages in a row by default. You can set the limit with `agentTower.messages.maxInARow`. Agent Tower refuses the next message after the pair reaches the limit, and the count starts again when you write in either conversation.

Messages in both directions count, including one left in the receiving conversation's input box. A message Agent Tower could not deliver does not count; one sent with Claude Code's `SendMessage` counts when it is sent.

When Agent Tower refuses a message, its answer gives the limit and the setting's name. The work plan plugin tells the sending agent to stop messaging that conversation once the pair reaches the limit. If the agent cannot continue until the other conversation gets the message, it includes the message text in its reply so you or a supervisor looking after the conversation can pass it on.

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
