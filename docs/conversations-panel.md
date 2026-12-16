# Conversations panel

In VS Code's bottom panel, the **Conversations** tab has two views side by side: **Conversations** lists your workspace's conversations, questions from their [work plans](work-plan.md), and the plan rows they're working on; **Answer** lets you answer a question or read where a conversation stands. To open the tab, run **Agent Tower: Show Conversations** or click the list icon in the **Work plan** view's title bar.

![The Conversations view with a conversation's questions, and the Answer view showing one of them](../images/shots/panel.png)

## The Conversations view

When conversations need you, the **Conversations** tab shows a badge with the same number as [the status bar count](notifications.md#the-status-bar-count). Hover over the badge to see `N conversations need you` or `1 conversation needs you`. The badge disappears when no conversation needs you.

### Which conversations it lists

You'll see conversations whose working folder is one of your workspace folders or is inside one. These include Agent Tower's Claude Code, Codex and OpenCode conversations and conversations that other extensions add.

The view lists all running conversations in those folders. It also lists stopped conversations if their plan file was written in the last 7 days and the plan still has [open rows](work-plan.md#rows-and-states): rows in the `discussing`, `todo`, `doing`, `waiting` or `parked` state.

The conversation in front comes first, even if it's stopped. This is the conversation you see in **Work plan**. Other stopped conversations appear in `N not running, with open rows`, which starts collapsed.

The other running conversations appear in state order: `at a permission prompt`, `needs you`, `working`, `replied, not read`, then `idle`. Within each state, the conversation with the most recent activity comes first. You'll see `needs you` when the plan has a question asked after your last message. An Agent Tower conversation shows `at a permission prompt` when it's waiting for you in its chat to approve a tool, answer a question, make a choice, review a plan or review a held message.

With nothing to list, the view says `No conversation of this workspace is running or has open rows.`

### What a row shows

Each conversation has its agent's logo and the same [activity dot](conversations.md#read-a-row) you see in the **Conversations** sidebar. A red dot means a dialog or plan question is waiting for you. A red ring marks a plan question asked while the agent is still running. A green dot means a turn is running, and a green ring means only background work is running. Otherwise, there's no dot.

After the title, the row shows `N questions` (or `1 question`), `N open`, `N in a state this version does not know`, then the conversation's state. A ` · ` separates the fields. The question count appears only when the plan has a question for you.

A conversation with a plan shows the open count even at `0 open`. The unknown-state count appears only above zero and covers rows in a state from a newer version of Agent Tower. No other count includes those rows.

A conversation without a plan shows `no work plan` after its state in place of the open count. An envelope at the end of the row means there's a reply you haven't read.

Hover over a conversation to see its title, agent, state, and what it's doing: `Running a turn`, `Turn over, only background work running`, `Waiting for you` or `Stopped`. The hover also shows `Has a reply you have not read` when there's an unread reply, and `Folder: <path>`.

### Questions and rows being worked on

Expand a conversation to see its plan questions followed by the rows it's working on. A running conversation starts expanded in the `needs you`, `at a permission prompt` or `working` state. Other conversations start collapsed.

Each question has a yellow question mark, the row number, the question, and its age, such as `asked 5m ago`. You'll see every `waiting` or `discussing` row that needs your answer, including questions asked before your last message. Click a question to open it in **Answer**. Ages are in minutes under an hour (`5m`), hours from one hour to under 48 hours (`3h`), and days from then on (`2d`).

While a turn runs, each row the conversation is working on has a blue triangle and shows `doing for <age>`, measured from when the row started. At other times, including at a permission prompt, you'll see a grey pause icon and `doing (conversation idle <age>)`, measured from the conversation's last activity. Click one of these rows to go to the conversation.

Click the conversation's own row to see [its brief](#see-where-a-conversation-stands) in **Answer** if its agent keeps briefs. For agents without briefs, clicking the row takes you to the conversation. The arrow at the end of the row always takes you to the conversation.

Going to a conversation brings the window showing it to the front. If no window shows it, the conversation opens in this window, just as it does with **Open** on a notification. See [Open the conversation from a notification](notifications.md#open-the-conversation-from-a-notification).

### When an agent can't list its conversations

An orange warning icon and `Could not list the running conversations` appear in the first row when an agent's list fails or hasn't arrived after 20 seconds. Hover over the warning to see one line per agent with its name and the reason, such as `Codex: it has not listed its conversations for 20 seconds; still waiting`.

## Answer a question

Click a question in **Conversations** to open it in **Answer**, type your answer and click **Send**. Before you choose a question, **Answer** says `Click a question on the left to answer it here.`

You can also click a row with a yellow question mark in **Work plan** to open its question in **Answer**. On a [plan bar](plan-bar.md#read-the-bar), click `to decide` to open that plan's first question.

![The Answer view with a question from a conversation's work plan and an answer typed in the box](../images/shots/answer.png)

### The answer box

Above the box, you'll see the conversation's title, `Row N: <row title> · asked <age> ago`, and the question. Expand `Row details` to read the row's note or description when it has one.

The empty box reads `Your answer. Ctrl+Enter sends it to the conversation.` Below it are **Go to the conversation** and **Send**. Press Ctrl+Enter to send your answer, or use Cmd+Enter on macOS.

**Send** is disabled while the box is empty or contains only spaces, while your answer is on its way, and once the row stops asking the question.

The conversation receives `My answer to row N ("<question>"):` with your answer on the next line. For a question containing Chinese, Japanese or Korean characters, the first line is in Chinese: `第 N 行的问题「<question>」，我的回答：`.

### Your draft

You can switch questions and come back to what you typed. While the window stays open, **Answer** keeps drafts for up to 200 questions.

The box clears once the conversation has your answer as a message, unless you've changed the text since sending it. An answer that only reaches the conversation's input box also stays in **Answer**.

Once the row stops asking the question, the box is disabled and you see `This row is no longer asking this. Look at the conversation to see what it needs now.`

### What the status line says

Times in the status line use your time zone and read like `14:05`. While your answer is on its way, you'll see `Sending...`.

For a stopped conversation, the status reads `Opening the conversation. The answer goes once the conversation can take messages...` while it opens. A failure without a reason reads `Not sent. Copied to the clipboard.`

| Status | What it means |
| --- | --- |
| `Sent at 14:05.` | The conversation has your answer as a message |
| `Put in the conversation's input box at 14:05, not sent. Press Enter there to send it.` | Your answer waits in the conversation's message box; send it from there |
| `Not sent: no VS Code window with this conversation open took it. Copied to the clipboard.` | No window took the answer within 15 seconds; your answer is on the clipboard |
| `Not sent: <reason>. Copied to the clipboard.` | It did not get there, for the reason given; your answer is on the clipboard |
| `Handed over at 14:05, and whether it arrived is not known. Look in the conversation before sending it again; the answer is kept here.` | A window took it, and no outcome came back. It may still arrive, so it is not copied, and it stays in the box |
| `Not sent: it could not be handed over. Copied to the clipboard.` | Agent Tower could not pass the answer on to any window; your answer is on the clipboard |

## Answer a conversation that is in another window or not running

Click **Send** to pass your answer to the VS Code window that has the conversation open in a tab or in its sidebar. That window has 15 seconds to take the answer. Answers go only to VS Code [windows on this machine](known-limits.md#windows-of-one-machine).

For a conversation that isn't running, **Send** opens it first, then sends your answer.

### Which window opens a stopped conversation

For a stopped conversation, you'll see `Not running. Send opens the conversation first, then sends the answer.` The window where you click **Send** opens the conversation itself if it already shows it. It also opens the conversation if its **Conversations** sidebar lists it and no other VS Code window shows it.

Otherwise, **Send** asks the other VS Code windows on this machine. A window showing the conversation opens it; if none shows it, a window whose **Conversations** sidebar lists it opens it.

The window that opens the conversation stays in the background. The conversation has up to 120 seconds to start taking messages, and your answer goes as soon as it can.

If the conversation can't be opened, your answer is copied to the clipboard and the status gives the reason. When no window can open it, you'll see `no VS Code window on this machine has its project open; open the folder it was started in, then send the answer again`.

A window that lists the conversation but doesn't respond gives the status `the VS Code window of "<window>" lists it but did not answer; it may run an older Agent Tower, so reload that window and send the answer again`. For a conversation that opens but isn't ready in time, you'll see `it opened but could not take messages within 120 seconds; send the answer again once it has loaded`.

## A supervisor's suggested answer

A Claude Code [supervisor conversation](supervisor.md#ask-a-supervisor-to-act) can fill the answer box with a suggestion for a Claude Code, Codex or OpenCode conversation it leads. When a suggestion arrives, **Answer** switches to that question. Above the box, you'll see `Suggested by supervisor "<title>".` until you edit the text.

A newer suggestion replaces a suggestion you haven't changed. It won't replace text you typed. If you clear a suggestion, later suggestions leave the box empty.

Nothing is sent until you click **Send**, which sends the text in the box as your own answer.

## See where a conversation stands

Click a conversation's row to see its brief in **Answer**. The view's title changes to **Brief**. At the top you'll see the conversation's title and **Go to the conversation**.

While a turn is running or the conversation is at a permission prompt, a blue line shows `Now: <state> · <rows>`. Each row reads `N. <title> (doing for <age>)`, with `; ` between rows.

Agent Tower conversations keep a brief with the work plan on and the [token mode](token-costs.md#choose-a-token-mode) set to **All features**, or to **Custom** with `agentTower.chat.conversationBrief` on. Writing the summary and status [costs tokens](token-costs.md).

![A conversation's brief in the Answer view, with its summary and where it stands](../images/shots/brief.png)

### What the brief shows

You'll see two parts: `Summary` and `Where it stands`. Each heading shows `written <age> ago` when the conversation wrote that part.

Under `Summary`, you can read the summary in the conversation's own words. Without a written summary, you'll see up to six top-level plan rows as `N. <title> (<state>)`, open rows first and newest first, with `and N more` for the rest. An empty plan shows `The work plan has no rows yet.` and a conversation without a plan shows `no work plan`.

Under `Where it stands`, the conversation gives its status in three lines: `Doing`, `Latest` and `Next`. Activity more than 5 minutes after the conversation wrote its status adds the message `May be out of date: the conversation has run since this was written.`

Without a written status, you'll see a `Doing` line for each row the conversation is working on, or `no row is doing`, followed by `Last active` and how long ago that was. Each part that Agent Tower builds from the plan is marked `Put together from the work plan, not written by the conversation.`

Each part the conversation writes has a width limit: Chinese, Japanese and Korean characters and other wide characters count as two columns each, and other characters count as one. Agent Tower refuses text over the limit without cutting it, so the agent has to shorten it.

| Part | Columns |
| --- | --- |
| `Summary` | 400 |
| `Doing` | 80 |
| `Latest` | 100 |
| `Next` | 60 |

If the conversation leaves the list, its last brief stays open with the message `This conversation is no longer in the list. This is how it stood when it last was.`

A [Codex](codex.md) conversation has no brief while another extension's copy of the work plan plugin keeps its plans.

## Restricted Mode

In an untrusted workspace, you can read questions in **Answer**, but you can't send answers. You'll see `Restricted Mode: this window does not send answers. Trust the workspace to send one.` The box and **Send** are disabled, and **Answer** refuses suggested answers.

Trust the workspace to use **Answer** without reloading the window. See [Restricted Mode](known-limits.md#restricted-mode).

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.conversationsView` | `true` | Shows the **Conversations** and **Answer** views. Off hides both, and the status bar entry then [shows only while a conversation needs you](notifications.md#see-which-conversations-need-you) |

## Limits

Both views use Simplified Chinese when VS Code's display language is Simplified Chinese (`zh-cn`, `zh-hans` or `zh-sg`), and English otherwise. You'll see plan state names such as `doing` and `todo`, and the titles and questions conversations write, as written.

A conversation added by another extension has a brief only if that extension supports briefs. Only a Claude Code supervisor can suggest answers; Codex and OpenCode supervisors can't. See [What depends on the agent's extension](known-limits.md#what-depends-on-the-agents-extension).

## See also

- [Work plan](work-plan.md)
- [Notifications and the status bar](notifications.md)
- [Conversations sidebar](conversations.md)
- [Settings and commands](settings.md)