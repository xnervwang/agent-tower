# Messages between conversations

Your conversations on this machine can message each other whether they run Claude Code, Codex, Antigravity or OpenCode. Agent Tower adds a first line naming the sender, and the receiving conversation gets the message as input from the VS Code window that shows it.

## How a message arrives

An idle conversation starts a new turn with the message unless it's [held for you](#messages-held-for-you-to-review). Codex adds the message to a turn already in progress. OpenCode keeps it for the next turn.

Claude Code uses the message in the running turn only while it waits for a tool. If it arrives while the model is writing, Claude Code keeps the message until the turn ends, then starts the next turn with it.

![A conversation's page with a message from another conversation, its first line naming the sender](../images/shots/messages.png)

The first line reads `Message from "<title>" (<key>), not from the user:`. The message text starts on the next line. The sender's `<key>` is `<source id>:<session id>`, where the source id is `claude-code`, `codex`, `antigravity` or `opencode`.

Only the whole first line marks a message as coming from another conversation. A message you type that starts with `Message from` is still yours.

When a message starts a turn, Agent Tower's [work plan](work-plan.md) plugin adds a note saying it came from another conversation and naming the sender. The note tells the agent that the message can't stand in for your request or approval, including when a rule requires your own words to release, push a tag, merge or rename the conversation. The note also says `If the message needs an answer, reply as the messages skill directs.`

In the **Interface features** [token mode](token-costs.md#choose-a-token-mode), the plugin doesn't add the note. You don't get a notification when the agent finishes a turn started by a message from another conversation. The reply still counts as unread.

## Who can be messaged

Your conversation can list up to 100 other conversations on this machine that are running or shown in a VS Code window. Conversations shown in a window are listed before the others, and each group starts with the most recently active. Each entry shows the conversation's title, agent and key, and whether it's open in a window. It also says how to send it a message or why it can't receive one.

To receive a message, a conversation must be running in a VS Code window or in Agent Tower's background process. With `agentTower.chat.runInBackground` on (the default), you can close a conversation's tab and it keeps running in the background and receiving messages. If the conversation isn't open in a window or running in the background, Agent Tower doesn't open it or keep the message for later.

Claude Code, Codex, Antigravity and OpenCode conversations in Agent Tower's own chat pages can send and receive messages. The list tells the sending agent to send through Agent Tower to every conversation running in its chat pages or background process. This also applies when both conversations use Claude Code, which has its own `SendMessage` tool. A Claude Code conversation running in a terminal or as a Claude Code background session (`claude --bg`) loads Agent Tower's work plan plugin and can send messages when it uses the same Claude Code configuration folder as the chat pages. Such a conversation can't receive messages. The environment variable `CLAUDE_CONFIG_DIR` names the configuration folder, `~/.claude` if it isn't set. A conversation added by another extension through Agent Tower's protocol can take part only if that extension supports messaging. See [Known limits](known-limits.md#what-depends-on-the-agents-extension).

### When a conversation can't receive a message

A conversation can't receive a message while it waits for you to approve a tool or a plan, or to answer a question or a dialog. The sender gets the reason.

If a Claude Code or Codex conversation's work plan has asked you a question since your last message there, you need to write in it again before it can receive another conversation's message. OpenCode works the same way when the background process carries the message.

You need to send the first message in a new Codex conversation yourself. Until then, the sender sees `it has had no message yet, and Codex keeps no thread of it until its user sends the first one`.

A message reaches a conversation only through that conversation's own agent, so the key has to be the one the list gives. If this window lists the conversation under a different agent than the key names, the sender sees `"<title>" is <agent>'s conversation: send to <key>, the key the list gives`.

## A conversation can only send as itself

Before sending a message, Agent Tower checks the sender's own events for a call that sends this text to this recipient. If the sender runs in a VS Code window or the background process, only events seen there since the conversation opened count. For terminal and `claude --bg` sessions, Agent Tower checks the Claude Code transcript for the work plan plugin's `message.js send` command with the same text and recipient. The command has up to 5 minutes from the time of the call in the transcript to run and ask Agent Tower to send the message. This gives you time to approve the command at its permission prompt. Each matching command or call lets one message through. A call from one of the sender's subagents doesn't count.

If it finds no such call within 10 seconds, Agent Tower refuses the message with `<agent> found no record that this conversation asked to send this message`.

## Messages held for you to review

You'll see the message waiting in the receiving conversation's message box if that conversation runs tools without permission prompts. It also waits there while Agent Tower doesn't yet know whether the conversation prompts before running tools. For a Claude Code conversation, Agent Tower applies Claude Code's `crossSessionInbound` setting before it checks for permission prompts. Until Claude Code trusts the conversation's folder, any message it accepts waits in the box, even with `"accept"`. `"refuse"` still turns messages away.

If the conversation has no tab in that window, Agent Tower opens one. A Codex tab comes to the front without taking focus. If you've already got text in the message box, Agent Tower doesn't deliver the message and tells the sender `its message box already has text in it`.

You get the notification `"<title>" has a message from another conversation for you to review.` See [What the notification says](notifications.md#what-the-notification-says). The sender sees `Not sent yet: the message is in the input box of "<title>" (<key>), and its user decides whether to send it.`

For a conversation that runs tools without permission prompts and has no tab in any VS Code window, Agent Tower opens a tab so you can review a message delivered by its background process. The tab opens in a window whose first folder is the conversation's folder. If no window can open the tab, Agent Tower doesn't deliver the message.

### Claude Code's own setting for incoming messages

Agent Tower reads `crossSessionInbound` only for Claude Code conversations. You can set it to one of three values:

- `"hold"`: Leave each message in the box for review, even when tools ask for permission.
- `"refuse"`: Turn away each message and tell the sender `its user set Claude Code's "crossSessionInbound" to "refuse", so it takes no messages from other conversations`.
- `"accept"`: Send messages straight into the conversation, even when tools run without prompts.

With no value set, the rule at the start of [Messages held for you to review](#messages-held-for-you-to-review) applies. Agent Tower reads the managed drop-in files in `managed-settings.d`, `managed-settings.json`, the project's `.claude/settings.local.json` and `.claude/settings.json`, and `settings.json` in Claude Code's configuration folder.

An unrecognized value counts as `"hold"`, or as `"refuse"` in managed settings. `"refuse"` in any file takes precedence, then `"hold"` in any file, and `"accept"` counts only in managed or user settings.

A Claude Code conversation running only in the background can receive messages directly if it asks before running tools. For that delivery, the background process skips `crossSessionInbound`.

## Limit messages between two conversations

`agentTower.messages.maxPerTenMinutes` sets how many messages two conversations can send each other in any 10 minutes. The default is 30, and `0` sets no limit. Both directions count toward the same limit.

The count includes messages left in the receiving conversation's message box and messages whose delivery is unclear, but not messages Agent Tower couldn't deliver. If a Claude Code conversation calls its `SendMessage` tool anyway to message another session, the call counts toward the same limit as soon as the agent makes it.

When two conversations reach the message limit for the last 10 minutes, Agent Tower refuses the next message between them, including a `SendMessage` call. The sender sees `this conversation and "<title>" have sent each other <n> messages in the last 10 minutes, the most the agentTower.messages.maxPerTenMinutes setting allows (now <max>). They can message each other again in about <m> minutes`. With less than a minute left, the message ends `in <s> seconds`. The wait ends when the earliest of those messages is 10 minutes old.

After a refusal, the work plan plugin tells the sending agent to stop messaging that conversation and not to retry or reword the message. If the agent can't continue until the other conversation has the message, it puts the text in its reply so you or a [supervisor](supervisor.md) looking after the conversation can pass it on. A supervisor that leads either conversation gets a notice, at most one about the pair in 10 minutes. See [When two conversations message each other too often](supervisor.md#when-two-conversations-message-each-other-too-often).

All VS Code windows on this machine and Agent Tower's background process share the limit. Each window writes its value when it starts taking messages and whenever you change the setting. The last window to write sets the limit for all of them.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.messages.maxPerTenMinutes` | `30` | How many messages two conversations can send each other in any 10 minutes, 0 to 1000, before the next is refused; `0` sets no limit |

## Limits

You can send messages only to conversations on this machine, through its VS Code windows or Agent Tower's background process. See [Known limits](known-limits.md#vs-code-windows-on-one-machine).

Your message can contain up to 19000 characters, excluding the first line Agent Tower adds. A longer message is refused with `the message is <n> characters long; at most 19000 fit`.

In Restricted Mode, a window doesn't take requests to list conversations or send messages. A request waits up to 15 seconds to be picked up, or up to 45 seconds while a VS Code window or Agent Tower's background process is running. If nothing takes the request in that time, Agent Tower withdraws it.

## See also

- [Notifications and the status bar](notifications.md)
- [Token costs](token-costs.md)
- [Settings and commands](settings.md)