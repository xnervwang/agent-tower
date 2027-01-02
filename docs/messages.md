# Messages between conversations

Your conversations on this machine can message each other whether they run Claude Code, Codex, Antigravity or OpenCode. Agent Tower adds a first line naming the sender, and the receiving conversation gets the message as input from the VS Code window that shows it.

Your agent can send a message on its own, for example to tell a waiting conversation that the work it waits for is done, or to ask another conversation for something. You can also ask it to tell another conversation that the tests now pass. Agent Tower has no menu item or input box for sending these messages yourself. The `messages` skill in Agent Tower's [work plan](work-plan.md) plugin tells the agent how to send them. When the agent asks which conversations it can message, it gets the list described in [Who can be messaged](#who-can-be-messaged). On the chat page, the list appears as output in the row of the tool call that asked for it; Agent Tower has no separate menu, panel or view for the list.

## How a message arrives

An idle conversation starts a new turn with the message. Codex and Antigravity add the message to a turn already in progress. OpenCode keeps it for the next turn.

Claude Code uses the message in the running turn only while it waits for a tool. If it arrives while the model is writing, Claude Code keeps the message until the turn ends, then starts the next turn with it.

Tool permissions don't change how a conversation receives a message. Claude Code in **Bypass permissions** mode, Codex in **Full access**, and OpenCode configured to run tools without asking all receive it the same way. The first line still reads `Message from "<title>" (<key>), not from the user:`. Agent Tower never puts a message from another conversation in the recipient's message box.

![A conversation's page with a message from another conversation, its first line naming the sender](../images/shots/messages.png)

The first line reads `Message from "<title>" (<key>), not from the user:`. The message text starts on the next line. The sender's `<key>` is `<source id>:<session id>`, where the source id is `claude-code`, `codex`, `antigravity` or `opencode`.

On the chat page, a message from another conversation looks like a member's message in a group chat. Before the message, a circle coloured for the sender shows the first letter of the sender's title. Above the text, you see the title and the time the message arrived. Click the title to open the sender's conversation. The page leaves out the first line, `Message from "<title>" (<key>), not from the user:`, but your agent still gets it. When one Claude Code session messages another with its own `SendMessage` tool rather than through Agent Tower, the message looks the same. The title is the name Claude Code gives the sending session, with `@` before it. Point to the title to see `Sent from another Claude Code session with SendMessage`.

Only the whole first line marks a message as coming from another conversation. A message you type that starts with `Message from` is still yours.

When a message starts a turn, Agent Tower's [work plan](work-plan.md) plugin adds a note saying it came from another conversation and naming the sender. The note tells the agent that the message can't stand in for your request or approval, including when a rule requires your own words to release, push a tag, merge or rename the conversation. The note also says `If the message needs an answer, reply as the messages skill directs.`

In the **Interface features** [token mode](token-costs.md#choose-a-token-mode), the plugin doesn't add the note. You don't get a notification when the agent finishes a turn started by a message from another conversation. The reply still counts as unread.

## Who can be messaged

Your conversation can list up to 100 other conversations on this machine that are running or shown in a VS Code window. Conversations shown in a window are listed before the others, and each group starts with the most recently active. Each entry shows the conversation's title, agent and key, and whether it's open in a window. It also says how to send it a message or why it can't receive one.

A conversation can receive messages in a VS Code window or in Agent Tower's background process, which can restart a conversation to deliver a message. With `agentTower.chat.runInBackground` on (the default), you can close a conversation's tab and it keeps running in the background and receiving messages. Agent Tower's background process stops a conversation's program after 30 minutes, or 5 minutes for Claude Code, with no window showing the conversation and no pending turn, background command, subagent, monitor or scheduled prompt. When one conversation sends a message to another, the background process handles the request if it is running. If the conversation is not running, the process starts it again in the background without opening a tab, then delivers your message. It skips the restart and does not deliver your message if it is a temporary conversation whose tab has closed. The same applies if Claude Code's `crossSessionInbound` is set to refuse or hold messages from other conversations, or if another program, such as a terminal, has the Claude Code conversation open. The reply tells the sending conversation why the message was not delivered. When the background process is not running, a VS Code window handles your request. If the conversation is not running, the window does not start it or send your message.

Claude Code, Codex, Antigravity and OpenCode conversations in Agent Tower's own chat pages can send and receive messages. The list tells the sending agent to send through Agent Tower to every conversation running in its chat pages or background process. This also applies when both conversations use Claude Code, which has its own `SendMessage` tool. A Claude Code conversation running in a terminal or as a Claude Code background session (`claude --bg`) loads Agent Tower's work plan plugin and can send messages when it uses the same Claude Code configuration folder as the chat pages. Such a conversation can't receive messages. The environment variable `CLAUDE_CONFIG_DIR` names the configuration folder, `~/.claude` if it isn't set. A conversation added by another extension through Agent Tower's protocol can take part only if that extension supports messaging. See [Known limits](known-limits.md#what-depends-on-the-agents-extension).

### When a conversation can't receive a message

A conversation can't receive a message while it waits for you to approve a tool or a plan, or to answer a question or a dialog. The sender gets the reason.

If a Claude Code or Codex conversation's work plan has asked you a question since your last message there, you need to write in it again before it can receive another conversation's message. OpenCode works the same way when the background process carries the message.

You need to send the first message in a new Codex conversation yourself. Until then, the sender sees `it has had no message yet, and Codex keeps no thread of it until its user sends the first one`.

A Claude Code conversation doesn't take messages from other conversations while its [`crossSessionInbound` setting](#claude-codes-own-setting-for-incoming-messages) is `"hold"`, but a supervisor's messages still reach it. The sender sees `its user set Claude Code's "crossSessionInbound" to "hold", so it takes no messages from other conversations; its user, or a supervisor that leads it, can pass this one on`. While Claude Code waits for you to [trust its folder](claude.md#folder-trust), nothing reaches the conversation until you answer in its chat page, even if the sender is a supervisor. If the message box is empty, Agent Tower puts an answer you write in the **Answer** view there for you to send. The sender sees `Claude Code does not trust its folder yet, so no session starts until the user answers in its chat page`.

In both cases, Agent Tower doesn't deliver the message or put it in the conversation's message box, so what you've typed there stays as it was. An undelivered message doesn't count toward the [limit](#limit-messages-between-two-conversations) of messages between two conversations. Agent Tower's work plan plugin tells the sending agent not to resend or reword the message. It asks the agent to say in its reply or work plan that the other conversation didn't get the message and why.

A message reaches a conversation only through that conversation's own agent, so the key has to be the one the list gives. If this window lists the conversation under a different agent than the key names, the sender sees `"<title>" is <agent>'s conversation: send to <key>, the key the list gives`.

## A conversation can only send as itself

Before sending a message, Agent Tower checks the sender's own events for a call that sends this text to this recipient. If the sender runs in a VS Code window or the background process, only events seen there since the conversation opened count. For terminal and `claude --bg` sessions, Agent Tower checks the Claude Code transcript for the work plan plugin's `message.js send` command with the same text and recipient. The command has up to 5 minutes from the time of the call in the transcript to run and ask Agent Tower to send the message. This gives you time to approve the command at its permission prompt. Each matching command or call lets one message through. A call from one of the sender's subagents doesn't count.

If it finds no such call within 10 seconds, Agent Tower refuses the message with `<agent> found no record that this conversation asked to send this message`.

## Claude Code's own setting for incoming messages

Agent Tower reads `crossSessionInbound` only for Claude Code conversations. You can set it to one of three values:

- `"hold"`: Turn away each message and tell the sender why. See [When a conversation can't receive a message](#when-a-conversation-cant-receive-a-message). When one Claude Code session sends another a message with `SendMessage`, the receiving session holds it on the **Held message from another session** card ([Claude Code](claude.md#claude-codes-dialogs-cards-and-commands)) for you to deliver or drop. Agent Tower can't put its messages on that card.
- `"refuse"`: Turn away each message and tell the sender `its user set Claude Code's "crossSessionInbound" to "refuse", so it takes no messages from other conversations`.
- `"accept"`: Send messages straight into the conversation.

With no value set, messages go straight into the conversation, as with `"accept"`. Agent Tower reads the managed drop-in files in `managed-settings.d`, `managed-settings.json`, the project's `.claude/settings.local.json` and `.claude/settings.json`, and `settings.json` in Claude Code's configuration folder.

An unrecognized value counts as `"hold"`, or as `"refuse"` in managed settings. `"refuse"` in any file takes precedence, then `"hold"` in any file, and `"accept"` counts only in managed or user settings.

Agent Tower's background process applies the same setting to a Claude Code conversation it runs with no window showing it.

## Limit messages between two conversations

`agentTower.messages.maxPerTenMinutes` sets how many messages two conversations can send each other in any 10 minutes. The default is 30, and `0` sets no limit. Both directions count toward the same limit.

The count includes messages whose delivery is unclear, but not messages Agent Tower couldn't deliver. If a Claude Code conversation calls its `SendMessage` tool anyway to message another session, the call counts toward the same limit as soon as the agent makes it.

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