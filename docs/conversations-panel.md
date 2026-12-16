# Conversations panel

The **Conversations** tab in VS Code's bottom panel has two views side by side. In **Conversations**, you see your workspace's running conversations, the questions their [work plans](work-plan.md) ask you and the plan rows they're working on. **Answer** is where you answer a question or see where a conversation stands.

![The Conversations view with a conversation's questions, and the Answer view showing one of them](../images/shots/panel.png)

## The Conversations view

The tab's badge counts conversations that need you. It matches [the status bar count](notifications.md#the-status-bar-count).

### Which conversations it lists

The view lists conversations whose working folders are inside a workspace folder. These include Agent Tower's Claude Code, Codex and OpenCode conversations and any that other extensions add. Running conversations stay in the list. A stopped conversation appears in the collapsed `N not running, with open rows` group only if its plan file was written in the last 7 days and the plan still has [open rows](work-plan.md#rows-and-states). An empty view says `No conversation of this workspace is running or has open rows.`

The conversation in front, the one the **Work plan** view shows, comes first even if it's stopped. The other running conversations appear in this order: `at a permission prompt`, `needs you`, `working`, `replied, not read`, then `idle`. Within each state, the conversation with the most recent activity comes first.

### What a row shows

Each conversation has the same [activity dot](conversations.md#read-a-row) you see in the **Conversations** sidebar. It sits on the agent's logo. The dot appears on its own in Restricted Mode or when the agent provides no logo. After the title, you see `N questions`, `N open` and `N in a state this version does not know`, followed by the conversation's state. The third count is for plan rows with a state from a newer version of Agent Tower. A conversation without a plan shows `no work plan` at the end instead of `N open`. An envelope at the end of the row means you have an unread reply.

Hover over a conversation to see its agent, its folder and what it's doing: `Running a turn`, `Turn over, only background work running`, `Waiting for you` or `Stopped`.

### Questions and rows being worked on

A conversation starts expanded when it needs you, is at a permission prompt or is working. Each question shows its age, for example `asked 5m ago`. While the conversation is running a turn and isn't at a permission prompt, each row it's working on shows a blue triangle and `doing for <age>`. Otherwise, the row shows a grey pause icon and `doing (conversation idle <age>)`. The idle time starts at the conversation's last activity. Click that row to go to the conversation.

Click a conversation's title to see [its brief](#see-where-a-conversation-stands) in **Answer** if the conversation keeps one. The arrow at the end of the row takes you to the conversation whether it keeps a brief or not. The title does the same when there's no brief.

### When an agent can't list its conversations

The view's first row says `Could not list the running conversations`. Hover over the row for one line per agent that could not list its conversations. Each line gives the agent's name and reason, for example `Codex: it has not listed its conversations for 20 seconds; still waiting`.

## Answer a question

Click a question in **Conversations** to open it in **Answer**, type your answer and click **Send**.

![The Answer view with a question from a conversation's work plan and an answer typed in the box](../images/shots/answer.png)

You can also click a row with an amber question mark in the **Work plan** view. Click `to decide` on a [plan bar](plan-bar.md) to open that plan's first question.

### The answer box

Above the answer box, you see the conversation's title, `Row N: <row title> · asked <age> ago` and the question. Expand `Row details` to read the row's note and description. **Go to the conversation** is next to **Send**, below the box.

You can send with Ctrl+Enter (Cmd+Enter on macOS). **Send** is disabled while the box is empty, while your answer is being delivered or after the row stops asking the question.

The conversation receives `My answer to row N ("<question>"):` with your answer on the next line. If the question contains Chinese, Japanese or Korean characters, the line before your answer is in Chinese.

### Your draft

While the window is open, **Answer** keeps what you type for each question, up to 200 questions. The box empties once your answer is sent, unless you've changed its text since you sent it.

If the row stops asking, you see `This row is no longer asking this. Look at the conversation to see what it needs now.`

### What the status line says

Times in the status line of the **Answer** view are in your time zone.

| Status | What it means |
| --- | --- |
| `Sent at 14:05.` | The conversation has your answer as a message |
| `Put in the conversation's input box at 14:05, not sent. Press Enter there to send it.` | Your answer waits in the conversation's message box |
| `Not sent: <reason>. Copied to the clipboard.` | It did not get there; the reason says why, and your answer is on the clipboard |
| `Handed over at 14:05, and whether it arrived is not known. Look in the conversation before sending it again; the answer is kept here.` | The window that shows the conversation took it but did not report what happened. It may still arrive, so it is not copied, and it stays in the **Answer** box |

## Answer a conversation that is in another window or not running

**Send** finds the VS Code window on this machine that shows the conversation, in a tab or in a sidebar. If the conversation isn't running, **Send** opens it first. Your answer waits up to 15 seconds for the window that shows the conversation to accept it.

### Which window opens a stopped conversation

For a stopped conversation, the status says `Not running. Send opens the conversation first, then sends the answer.` The window where you click **Send** opens the conversation when it already shows it, or when its **Conversations** sidebar lists the conversation and no other window shows it.

Otherwise, **Send** asks the other VS Code windows on this machine. A window that shows the conversation opens it; failing that, one of the windows whose **Conversations** sidebar lists it does. That window stays in the background.

The opened conversation has up to 120 seconds to start accepting messages, and your answer goes through as soon as it does.

If the conversation can't open, the status gives the reason, for example `no VS Code window on this machine has its project open; open the folder it was started in, then send the answer again`. Your answer is copied to the clipboard.

You can send answers only to [windows on this machine](known-limits.md).

## A supervisor's suggested answer

A [supervisor conversation](supervisor.md) can fill the box with a suggested answer. You decide whether to send it.

Until you change the suggestion, `Suggested by supervisor "<title>".` appears above the box. A newer suggestion can replace one you haven't touched. It won't replace text you type or fill a box you empty.

Click **Send** to send the text in the box as your own answer.

## See where a conversation stands

Click a conversation to read its brief in the **Answer** view, if the conversation keeps one. The view's title becomes **Brief**.

At the top, you see the conversation's title and **Go to the conversation**. While a turn is running or the conversation is at a permission prompt, a blue `Now:` line gives that state and the rows it's working on, each with `doing for <age>`.

### What the brief shows

When the conversation writes a summary or status, `written <age> ago` tells you how old that part is. Under `Summary`, you see the conversation's own words. If it hasn't written a summary, you see up to six top-level plan rows with their states.

In `Where it stands`, the conversation describes its progress in three lines: `Doing`, `Latest` and `Next`. If the conversation is active more than 5 minutes after it writes the status, you also see `May be out of date: the conversation has run since this was written.` Without a status from the conversation, this part lists the rows it's working on and when it was last active.

Each part has a width limit, counted in columns. A Chinese, Japanese or Korean character takes two columns; any other character takes one.

| Part | Columns |
| --- | --- |
| `Summary` | 400 |
| `Doing` | 80 |
| `Latest` | 100 |
| `Next` | 60 |

The agent has to shorten any text over its limit before it's accepted.

Text drawn from the plan is marked `Put together from the work plan, not written by the conversation.` If the conversation leaves the list, its last brief stays visible with `This conversation is no longer in the list. This is how it stood when it last was.`

The conversation brief is on in the **All features** [token mode](token-costs.md#choose-a-token-mode), and in **Custom** while `agentTower.chat.conversationBrief` is on. Writing the summary and status [uses tokens](token-costs.md).

![A conversation's brief in the Answer view, with its summary and where it stands](../images/shots/brief.png)

## Restricted Mode

In an untrusted workspace, you can read questions in **Answer**, but the view sends nothing. It shows `Restricted Mode: this window does not send answers. Trust the workspace to send one.`

The answer box and **Send** are disabled, and the view refuses suggested answers. Once you trust the workspace, you can use the view without reloading the window.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.conversationsView` | `true` | Shows the Conversations and Answer views. Off hides both, and the status bar entry then [shows only while a conversation needs you](notifications.md#see-which-conversations-need-you) |

## Limits

- The envelope in the Conversations view is drawn like a file decoration badge, so it is hidden while `explorer.decorations.badges` is off.
- The two views are in Simplified Chinese if that is VS Code's display language, and in English otherwise.
- Briefs are available in **All features** and in **Custom** when `agentTower.chat.conversationBrief` is on. Conversations added by other extensions have briefs only if those extensions support them.
- A Claude Code [supervisor](supervisor.md) can suggest answers to questions from conversations run by any agent.

## See also

- [Work plan](work-plan.md)
- [Notifications and the status bar](notifications.md)
- [Conversations sidebar](conversations.md)
- [Settings and commands](settings.md)
