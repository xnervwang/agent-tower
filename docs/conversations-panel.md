# Conversations panel

The **Conversations** tab in VS Code's bottom panel has two views, plus a third, **Resources**, while any conversation has something [registered](resources.md). The **Conversations** view lists the conversations in your workspace. For each conversation, it shows questions from its [work plan](work-plan.md) and the plan rows it's working on. In **Answer**, you can answer a question or see where a conversation stands. In **Resources**, you can see which files, folders and worktrees the conversation you select in **Conversations** has registered, or the conversation in front while none is selected. To open the tab, run **Agent Tower: Show Conversations** or click its list icon with indented lines in the **Work plan** view's title bar.

![The Conversations view with a conversation's questions, and the Answer view showing one of them](../images/shots/panel.png)

## The Conversations view

When conversations need you, the **Conversations** tab shows a badge with the same number as [the status bar count](notifications.md#the-status-bar-count). Hover over the badge to see `N conversations need you`.

### Which conversations it lists

You'll see conversations whose working folder is one of your workspace folders or is inside one. These include Agent Tower's Claude Code, Codex, Antigravity and OpenCode conversations and conversations that other extensions add.

The view lists all running conversations in those folders. It also lists stopped conversations if their plan file was written in the last 7 days and the plan still has [open rows](work-plan.md#rows-and-states): rows in the `discussing`, `to do`, `doing`, `waiting` or `parked` state.

The [conversation in front](conversations.md#move-to-the-next-or-previous-conversation) comes first, even if it's stopped. This is the conversation you see in **Work plan**. Other stopped conversations appear in `N not running, with open rows`, which starts collapsed.

The other running conversations appear in state order: `at a permission prompt`, `needs you`, `working`, `replied, not read`, then `idle`. Within each state, the conversation with the most recent activity comes first. You'll see `needs you` when the plan has a question asked after your last message. An Agent Tower conversation shows `at a permission prompt` when it's waiting for you in its chat to approve a tool, answer a question, make a choice, review a plan or review a held message. The status bar counts conversations in both states as [needing you](notifications.md#the-status-bar-count).

With nothing to list, the view says `No conversation of this workspace is running or has open rows.`

### What a row shows

Each conversation has its agent's [letter icon](chat.md#a-chat-tabs-icon) with the same [activity dot](conversations.md#read-a-row) you see in the **Conversations** sidebar. The icon's square is filled while the conversation is running and outlined once it has stopped. A [supervisor](supervisor.md) has a gold crown in place of the letter.

- Red dot: A dialog or plan question is waiting for you.
- Green dot: A turn is running, or only background work is. The dot stays green when a plan question comes in during a turn.

An agent from another extension shows its own logo with the same dots, and a green ring when only background work is running.

After the title, you'll see `N questions`, `N open`, `N in a state this version does not know`, and the conversation's state, separated by ` · `. The question count appears only when the plan has a question for you.

A conversation with a plan shows the open count even at `0 open`. The unknown-state count appears only above zero and covers rows in a state from a newer version of Agent Tower. No other count includes those rows.

If a conversation has no work plan, you see its state on the row but no open count. Only the hover text shows `no work plan`, on the line below the state. A bell at the end of the row means there's a reply you haven't read. An alarm clock (⏰) there, before the bell when both show, means a [scheduled task](scheduled-tasks-manage.md#conversations-with-an-alarm-clock) will send its prompt to the conversation or can wake it with a command's result.

Hover over a conversation to see its title, agent, state, and what it's doing: `Running a turn`, `Turn over, only background work running`, `Waiting for you` or `Stopped`. You'll also see `Folder: <path>` and, if there's an unread reply, `Has a reply you have not read`.

### Questions and rows being worked on

Expand a conversation to see its plan questions followed by the rows it's working on. A running conversation starts expanded in the `needs you`, `at a permission prompt` or `working` state. Other conversations start collapsed.

Each question has a yellow question mark, the row number, the question, and its age, such as `asked 5m ago`. You'll see every `waiting` or `discussing` row that needs your answer, including questions asked before your last message. Click a question to open it in **Answer**. For ages under an hour, you'll see minutes, as in `5m`. At one hour the display switches to hours (`3h`), and at 48 hours it switches to days (`2d`).

While a turn runs, each row the conversation is working on has a blue triangle and shows `doing for <age>`, measured from when the row started. At other times, including at a permission prompt, you'll see a grey pause icon and `doing (conversation idle <age>)`, measured from the conversation's last activity. Click one of these rows to go to the conversation.

Click the conversation's own row to see [its brief](#see-where-a-conversation-stands) in **Answer** if its agent keeps briefs. Otherwise, clicking the row goes straight to the conversation. For any agent, use the arrow at the end of the row to go to the conversation.

When you go to a conversation, Agent Tower brings the window showing it to the front or, if no window shows it, looks for the window of its project. See [Open the conversation from a notification](notifications.md#open-the-conversation-from-a-notification).

### When an agent can't list its conversations

An orange warning icon and `Could not list the running conversations` appear in the first row when an agent's list fails or hasn't arrived after 20 seconds. Hover over the warning to see one line per agent with its name and the reason, such as `Codex: it has not listed its conversations for 20 seconds; still waiting`.

## Answer a question

Before you choose a question, **Answer** says `When a conversation's work plan asks you a question, click it on the left to answer it here.` Click a question in **Conversations** to open it in **Answer**, type your answer and click **Send**.

You can also click a row with a yellow question mark in **Work plan** to open its question in **Answer**. On a [plan bar](plan-bar.md#read-the-bar), click `to decide` to open that plan's first question. Either way, the conversation's row in **Conversations** is selected too, if the list shows it.

![The Answer view with a question from a conversation's work plan and an answer typed in the box](../images/shots/answer.png)

### The answer box

Above the box, you'll see the conversation's title, `Row N: <row title> · asked <age> ago`, and the question. Expand `Row details` to read the row's note or description when it has one.

The empty box reads `Your answer. Ctrl+Enter sends it to the conversation.` Below it are **Go to the conversation** and **Send**. On macOS, press Cmd+Enter to send your answer. Press Alt+Enter (Option+Enter on macOS) to start a new line.

**Send** is disabled while the box is empty or contains only spaces, while your answer is on its way, and once the row stops asking the question.

The conversation receives `My answer to row N ("<question>"):` with your answer on the next line. For a question containing Chinese, Japanese or Korean characters, the first line is in Chinese: `第 N 行的问题「<question>」，我的回答：`.

### Your draft

You can switch questions and come back to what you typed. While the window stays open, **Answer** keeps drafts for up to 200 questions.

The box clears once the conversation has your answer as a message, unless you've changed the text since sending it. If your answer was only put in the conversation's input box, it stays in the **Answer** box too, until you send it from that input box on Agent Tower's chat page.

Once the row stops asking the question, the box is disabled and you see `This row is no longer asking this. Look at the conversation to see what it needs now.` on the [status line](#what-the-status-line-says). If the list is visible, it stays on screen with the same message above the `Your answers` heading; the message appears under the `Row N` line when no answers are listed.

If the row asks the same question again later, **Answer** treats it as a new one: the status line no longer says what happened to your last answer. As with a different question, the list starts empty and shows answers sent after the row asks again. An answer already on its way at that point stays in the list.

### What the status line says

Times in the status line use your time zone and read like `14:05`. While your answer is on its way, you'll see `Sending...`.

For a stopped conversation, the status reads `Opening the conversation. The answer goes once the conversation can take messages...`. If your answer isn't sent and there's no reason given, you'll see `Not sent. Copied to the clipboard.`

| Status | What it means |
| --- | --- |
| `Sent at 14:05.` | The conversation has your answer as a message |
| `Put in the conversation's input box at 14:05, not sent. Press Enter there to send it.` | Your answer waits in the conversation's message box; send it from there |
| `Sent from the conversation's input box at 14:07.` | You sent the answer from the conversation's input box at that time |
| `Changed in the conversation's input box and sent from there at 14:07.` | You changed the answer in the conversation's input box, then sent it from there at that time |
| `Not sent: no VS Code window with this conversation open took it. Copied to the clipboard.` | No window took the answer within 15 seconds; your answer is on the clipboard |
| `Not sent: <reason>. Copied to the clipboard.` | `<reason>` varies; for a stopped conversation that couldn't open, see the reasons below |
| `Not sent, and not copied to the clipboard: the row stopped asking this before any window took it.` | The row stopped asking the question before a window accepted your answer, so Agent Tower took the answer back. It stays in the box |
| `Handed over at 14:05, and whether it arrived is not known. Look in the conversation before sending it again; the answer is kept here.` | A window took it, and no outcome came back. It may still arrive, so it is not copied, and it stays in the box |
| `Not sent: it could not be handed over. Copied to the clipboard.` | Agent Tower could not pass the answer on to any window; your answer is on the clipboard |

### Your answers

When the question has at least one answer, you see `Your answers` between `Row details` and the answer box. The oldest answer is at the top and the newest at the bottom. After about six lines, you can scroll the list without moving the answer box. The list takes up at most 30% of the view's height, so fewer lines fit in a short panel before you need to scroll.

The line above each answer's text shows the time and what happened to the answer. Times are in your time zone, as on the status line.

| Line above the answer | What it means |
| --- | --- |
| `14:05 · Sent` | The conversation has the answer as a message. |
| `14:05 · In the conversation's input box, not sent` | The answer is waiting in the conversation's input box. Send it from there. |
| `14:05 · Sent from the conversation's input box` | The answer waited in the conversation's input box, and you sent it from there. |
| `14:05 · Sent from the conversation's input box, changed there` | You changed the answer in the conversation's input box, then sent it from there. |
| `14:05 · Not sent; copied to the clipboard` | Your answer didn't reach the conversation and is on your clipboard. You see this line in red for any [status line](#what-the-status-line-says) message that starts with `Not sent`. |
| `14:05 · Not sent` | The answer didn't reach the conversation and wasn't copied to the clipboard: the window sending it closed first, or the row asked something else before any window took it. |
| `14:05 · Handed over; whether it arrived is not known` | A window took the answer but didn't report whether it arrived. Look in the conversation. |
| `14:05 · Not known whether it was sent; the window sending it stopped` | The window sending the answer stopped without saying what became of it. |
| `14:05 · Sending...` or `14:05 · Opening the conversation...` | Your answer is on its way. |

The list for this question shows only answers you send from **Answer**. You can use any VS Code window on this machine. That window saves your answer when you send it and updates the entry each time its status changes. You see each update from another window within a few seconds: the answer appears here after you send it, and the line above it changes after that window gets the result. In [Restricted Mode](#restricted-mode), **Answer** doesn't read answers sent from other windows.

An answer from another window can show any status, and `Not sent; copied to the clipboard` means that window made the copy. With any agent, you can send an answer marked `In the conversation's input box, not sent` on the conversation's Agent Tower chat page. When you send it from the input box, the line above the answer reads `Sent from the conversation's input box` if you leave it unchanged or `Sent from the conversation's input box, changed there` if you edit it there but keep its first line, `My answer to row N ("<question>"):`. Every VS Code window on this machine shows the new status within a few seconds, even if you use **Answer** in one window and send the answer in another.

The status stays `In the conversation's input box, not sent` for answers with a changed or missing first line and for answers you send from another extension's page. You see that status again if the answer returns to the input box unsent. The list doesn't include what you type in the conversation's own input box, answers a [supervisor](supervisor.md) passes on for you, or messages from another conversation.

If you close or reload the sending window before it gets a result, the line changes to `Not sent`, or to `Handed over; whether it arrived is not known` if another window had already taken the answer. The sending window can also stop without closing (for example, if VS Code is killed). Other windows then update the line for a pending answer 10 minutes after you send it. If the window is still opening the conversation when it stops, the line reads `Not sent`; otherwise it reads `Not known whether it was sent; the window sending it stopped`.

When you open the question again after reloading the window or restarting VS Code, the list is still there. It works the same way for conversations with Claude Code, Codex, OpenCode or Antigravity and for any that another extension adds.

## Answer a conversation that is in another window or not running

Click **Send** to pass your answer to the VS Code window that has the conversation open in a tab or in its sidebar. That window has 15 seconds to accept it. Answers go only to VS Code [windows on this machine](known-limits.md#vs-code-windows-on-one-machine).

### Which window opens a stopped conversation

For a stopped conversation, you'll see `Not running. Send opens the conversation first, then sends the answer.` The window where you click **Send** opens the conversation itself if it already shows it. It also opens the conversation if its **Conversations** sidebar lists it and no other VS Code window shows it.

Otherwise, **Send** asks the other VS Code windows on this machine. A window that already shows the conversation opens it. If no window shows the conversation, it opens in one that lists it in the **Conversations** sidebar.

Another window that opens the conversation for you stays in the background. Agent Tower waits up to 120 seconds and sends your answer as soon as the conversation can take messages.

If the conversation can't be opened, your answer is copied to the clipboard and the status gives the reason. When no window can open it, you'll see `no VS Code window on this machine has its project open; open the folder it was started in, then send the answer again`.

If a window lists the conversation but doesn't respond, the status reads `the VS Code window of "<window>" lists it but did not answer; it may run an older Agent Tower, so reload that window and send the answer again`. For a conversation that opens but isn't ready in time, you'll see `it opened but could not take messages within 120 seconds; send the answer again once it has loaded`.

## A supervisor's suggested answer

You can use Claude Code, Codex, Antigravity or OpenCode for a [supervisor conversation](supervisor.md#ask-a-supervisor-to-act). The supervisor can suggest answers for conversations it leads in any of those agents. When a suggestion arrives, **Answer** switches to the question it answers and the suggestion fills the answer box. A supervisor's suggestion goes to a VS Code window that shows the supervisor. If no window shows the supervisor, Agent Tower's background process sends the suggestion to a window showing the conversation the question belongs to, or to another open window if none shows that conversation. The supervisor tells you which window has the suggestion. Above the box, you'll see `Suggested by supervisor "<title>".` until you edit the text.

A newer suggestion replaces one you haven't changed, but any text you type stays in the box. Once you clear a suggestion, later suggestions leave the box empty.

## See where a conversation stands

Click a conversation's row to see its brief in **Answer**. The view's title changes to **Brief**, and back to **Answer** when you click a question. At the top you'll see the conversation's title and **Go to the conversation**.

While a turn is running or the conversation is at a permission prompt, a blue line shows `Now: <state> · <rows>`. Each row reads `N. <title> (doing for <age>)`, with `; ` between rows.

Agent Tower conversations keep a brief only while the work plan is on. Set the [token mode](token-costs.md#choose-a-token-mode) to **All features**, or choose **Custom** and turn on `agentTower.chat.conversationBrief`. Writing the summary and status [costs tokens](token-costs.md).

You won't see a brief for a [Codex](codex.md) conversation while Codex loads only another extension's copy of the work plan plugin.

![A conversation's brief in the Answer view, with its summary and where it stands](../images/shots/brief.png)

### What the brief shows

You'll see two parts: `Summary` and `Where it stands`. For a part the conversation wrote, its heading shows `written <age> ago`.

Under `Summary`, the conversation describes its work in its own words. Without a written summary, you'll see up to six top-level plan rows as `N. <title> (<state>)`, open rows first and newest first, with `and N more` for the rest. An empty plan shows `The work plan has no rows yet.` and a conversation without a plan shows `no work plan`.

`Where it stands` gives the conversation's status in three lines: `Doing`, `Latest` and `Next`. Activity more than 5 minutes after the conversation wrote its status adds the message `May be out of date: the conversation has run since this was written.`

If the conversation hasn't written a status, each row it's working on gets a `Doing` line. If there are none, you'll see `no row is doing`. Next, `Last active` shows how long ago the conversation was active. Each part that Agent Tower builds from the plan is marked `Put together from the work plan, not written by the conversation.`

Each part the conversation writes has a width limit: Chinese, Japanese and Korean characters and other wide characters count as two columns each, and the rest as one. Agent Tower refuses text over the limit without cutting it, so the agent has to shorten it.

| Part | Columns |
| --- | --- |
| `Summary` | 400 |
| `Doing` | 80 |
| `Latest` | 100 |
| `Next` | 60 |

If the conversation leaves the list, its last brief stays open with the message `This conversation is no longer in the list. This is how it stood when it last was.`

## The Resources view

**Resources** shows the conversation you select in **Conversations**. While none is selected, it shows the conversation in front, the same one as **Work plan**. You can remove an item now or unregister it. **Resources** is hidden while nothing is registered. See [Resources](resources.md#the-resources-view).

## Restricted Mode

In an untrusted workspace, you can read questions in **Answer**, but you can't send answers. You'll see `Restricted Mode: this window does not send answers. Trust the workspace to send one.` The box shows no suggestions from a supervisor and is disabled along with **Send**. **Answer** doesn't read the answers other windows sent in this mode, so `Your answers` shows only answers sent from this window.

Once you trust the workspace, you can use **Answer** without reloading the window. See [Restricted Mode](known-limits.md#restricted-mode).

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.conversationsView` | `true` | Shows the **Conversations**, **Answer** and **Resources** views. Off hides all three, and the status bar entry then [shows only while a conversation needs you](notifications.md#see-which-conversations-need-you) |

## Limits

The **Conversations** and **Answer** views follow VS Code's display language when it's Simplified Chinese (`zh-cn`, `zh-hans` or `zh-sg`) or Traditional Chinese (`zh-tw`, `zh-hk`, `zh-mo` or `zh-hant`), and use English otherwise. Plan state names such as `doing` and `to do` stay the same across display languages. Each conversation's titles and questions appear as written. The **Resources** view is called **资源** in Simplified Chinese and **資源** in Traditional Chinese. Its items and messages stay in English. Hover over a button in the view to see its tooltip in Chinese.

A conversation added by another extension can have a brief and receive suggested answers from a supervisor. You get each feature only if that extension supports it. See [What depends on the agent's extension](known-limits.md#what-depends-on-the-agents-extension).

Agent Tower stores answers in your home folder on the machine where it runs. It keeps one file per answer in `~/.agent-work-plan/answer-log`. Each file contains the text of your answer and identifies the conversation, row and question. It also records when you sent the answer and what happened to it. When you send an answer from a conversation's input box, the conversation's chat page adds a small file there that names the answer and says when you sent it. On macOS and Linux, only your user account can read the folder. Nothing from these files is sent anywhere else. A Remote-SSH window keeps the files on the remote machine and shares the list only with [windows connected to that machine](known-limits.md#vs-code-windows-on-one-machine). For the 200 questions you answered most recently, Agent Tower keeps the latest 100 answers per question for up to 30 days. If a question is no longer asked in any row, Agent Tower removes its answers a day after you sent the last one.

## See also

- [Work plan](work-plan.md)
- [Notifications and the status bar](notifications.md)
- [Conversations sidebar](conversations.md)
- [Settings and commands](settings.md)