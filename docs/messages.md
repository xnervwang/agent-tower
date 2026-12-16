# Messages between conversations

Your conversations on this machine can message each other whether they run Claude Code, Codex or OpenCode. Agent Tower adds a first line naming the sender, and a VS Code window showing the receiving conversation types the message as input.

## How a message arrives

An idle conversation starts a new turn with the message unless it's [held for you](#messages-held-for-you-to-review). Codex adds the message to a turn already in progress, while OpenCode keeps it for the next turn.

Claude Code uses the message in the running turn only while it waits for a tool. While the model is writing, Claude Code keeps the message until the turn ends, then starts the next turn with it.

![A conversation's page with a message from another conversation, its first line naming the sender](../images/shots/messages.png)

The first line reads `Message from "<title>" (<key>), not from the user:`. The message text starts on the next line. The sender's `<key>` is `<source id>:<session id>`, where the source id is `claude-code`, `codex` or `opencode`.

Only the whole first line marks a message as coming from another conversation. A message you type that starts with `Message from` is still yours.

When a message starts a turn, Agent Tower's [work plan](work-plan.md) plugin adds a note saying it came from another conversation and naming the sender. The note tells the agent not to treat the message as your request or approval, or to use it where a rule needs your own words, such as releasing, pushing a tag, merging or renaming the conversation. It tells the agent to answer only if the message needs an answer.

In the **Interface features** [token mode](token-costs.md#choose-a-token-mode), the plugin doesn't add the note. You don't get a notification when the agent finishes a turn started by a message from another conversation, since you didn't start the turn. The reply still counts as unread.

## Who can be messaged

Your conversation can list up to 100 other conversations on this machine that are running or shown in a VS Code window. Conversations shown in a window come first, and each group lists the most recently active conversations first. Each entry gives the title, agent and key, says whether a window shows the conversation, and explains how to send to it or why it can't receive a message.

To receive a message, a conversation must be running in a VS Code window or in Agent Tower's background process. With `agentTower.chat.runInBackground` on (the default), you can close a conversation's tab and it keeps running in the background and receiving messages. For a conversation that no window shows and that isn't running in the background, Agent Tower neither opens it nor saves the message for later.

Claude Code, Codex and OpenCode conversations in Agent Tower's own chat pages can send and receive messages. For each conversation running in Agent Tower's chat pages or background process, the list tells the sending agent to use Agent Tower. This also applies when both conversations use Claude Code, which has its own `SendMessage` tool. A conversation added by another extension through Agent Tower's protocol can take part only if that extension supports messaging. See [Known limits](known-limits.md#what-depends-on-the-agents-extension).

### When a conversation can't receive a message

A conversation can't receive a message while it waits for you to approve a tool, answer a question, approve a plan or answer a dialog. The sender gets the reason.

If the work plan in a Claude Code or Codex conversation asked you a question after your last message there, you need to write in that conversation again before it can receive another conversation's message. This also applies to OpenCode when the background process carries the message.

You need to send the first message in a new Codex conversation yourself. Until then, the sender sees `it has had no message yet, and Codex keeps no thread of it until its user sends the first one`.

## A conversation can only send as itself

Before sending a message, Agent Tower checks the sender's own events for a call to send the same text to the same recipient. It checks the events that the window or background process running the conversation has seen since the conversation opened there. Only a call from the conversation itself counts; a call from its subagent doesn't.

If it finds no such call within 10 seconds, Agent Tower refuses the message with `<agent> found no record that this conversation asked to send this message`.

## Messages held for you to review

You'll see an unsent message in the receiving conversation's message box when that conversation runs tools without permission prompts, or while Agent Tower can't yet tell whether it does. For Claude Code, its own `crossSessionInbound` setting decides first. Until Claude Code trusts the conversation's folder, any message it accepts waits in the box, whatever the setting; `"refuse"` still turns messages away.

Agent Tower opens the conversation's tab if it has no tab in that window. A Codex tab comes to the front without taking focus. If you've already got text in the message box, Agent Tower doesn't deliver the message and tells the sender `its message box already has text in it`.

The conversation waits for you to review the message. Your notification reads `"<title>" has a message from another conversation for you to review.` See [What the notification says](notifications.md#what-the-notification-says). The sender sees `Not sent yet: the message is in the input box of "<title>" (<key>), and its user decides whether to send it.`

Agent Tower opens a tab for review when its background process carries a message to a conversation that runs tools without prompts and isn't open in any VS Code window. The tab opens in a window whose first folder is the conversation's folder, so the message can wait in the message box. If no window can open the tab, Agent Tower doesn't deliver the message.

### Claude Code's own setting for incoming messages

For Claude Code conversations only, Agent Tower reads `crossSessionInbound`, Claude Code's setting for messages from other sessions. You can set it to one of three values:

- `"hold"`: Leave each message in the box for review, even when tools ask for permission.
- `"refuse"`: Turn away each message and tell the sender `its user set Claude Code's "crossSessionInbound" to "refuse", so it takes no messages from other conversations`.
- `"accept"`: Send messages straight into the conversation, even when tools run without prompts.

With no value set, a message waits in the box when the conversation runs tools without prompts. Agent Tower reads the managed drop-in files in `managed-settings.d`, `managed-settings.json`, the project's `.claude/settings.local.json` and `.claude/settings.json`, and `settings.json` in Claude Code's configuration folder.

An unrecognized value counts as `"hold"`, or as `"refuse"` in managed settings. A `"refuse"` in any file wins, followed by a `"hold"` in any file. An `"accept"` counts only in managed or user settings.

When the background process delivers a message to a Claude Code conversation that no window shows and that asks before running tools, it sends the message straight in without reading `crossSessionInbound`. Neither `"refuse"` nor `"hold"` applies to that delivery.

## Limit messages in a row

You can set how many messages two conversations can send each other in a row with `agentTower.messages.maxInARow`. The default is 5. Both directions count toward the same limit, and the count starts again when you write in either conversation.

The count includes messages left in the receiving conversation's message box and messages whose delivery is unclear. It excludes messages Agent Tower couldn't deliver. If a Claude Code conversation calls Claude Code's own `SendMessage` tool anyway to message another Claude Code session, the call counts toward the same limit as soon as the agent makes it.

Once the pair reaches the limit, Agent Tower refuses the next message between them, including a `SendMessage` call. The sender sees `this conversation and "<title>" have sent each other <n> messages in a row since the user last wrote in either of them. The limit is the agentTower.messages.maxInARow setting, now <max>`.

At the limit, the work plan plugin tells the sending agent to stop messaging that conversation and not to retry or reword the message. If the agent can't continue until the other conversation has the message, it puts the text in its reply so you or a [supervisor](supervisor.md) looking after it can pass it on.

All VS Code windows on this machine and Agent Tower's background process share the limit. Each window writes its value when it starts taking messages and whenever you change the setting. The last window to write sets the limit for all of them.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.messages.maxInARow` | `5` | How many messages two conversations can send each other in a row, 1 to 100, before the next is refused |

## Limits

You can send messages only to conversations on this machine, through its VS Code windows or Agent Tower's background process. See [Known limits](known-limits.md#windows-of-one-machine).

Your message can contain up to 19000 characters, excluding the first line Agent Tower adds. Agent Tower refuses a longer message with `the message is <n> characters long; at most 19000 fit`.

In Restricted Mode, a window doesn't take requests to list conversations or send messages. If no window or background process takes a request within 15 seconds, Agent Tower withdraws it and sends nothing. While a window or the background process runs, the sender waits up to 45 seconds.

## See also

- [Notifications and the status bar](notifications.md)
- [Token costs](token-costs.md)
- [Settings and commands](settings.md)