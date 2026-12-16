# Supervisor panel

In the **Supervisor** panel, you can choose which conversations a Claude Code, Codex or OpenCode conversation manages and see which supervisor leads each one. A supervisor can look after conversations from all three agents: it reads their work plans and latest replies, passes your words on to them, and hears from Agent Tower when one needs you.

## Find the panel

Open **Supervisor** in VS Code's bottom panel, beside tabs such as **Problems**, **Output** and **Terminal**. It has its own tab with one view, also named **Supervisor**. The view appears only in a trusted workspace. In Restricted Mode, Agent Tower doesn't start its supervisors in that window, and the view stays hidden.

The panel shows the list for the conversation in front, the one you see in Agent Tower's **Work plan** view. To see another conversation's list, choose it in the **Supervisor** box at the top of the panel.

With no conversation in front and none picked, you'll see `Open a conversation. The conversations ticked here are the ones it manages.`

### Look at another conversation's list

The box appears when there's a conversation to pick besides the one in front. Its first choice is **The conversation in front**. It offers up to 50 conversations, listing supervisors first, open or not, followed by open conversations that can be supervisors. In each part, the most recently active conversation comes first.

A conversation that another supervisor manages can't be a supervisor, so it doesn't appear among the choices. Each conversation's title is followed by its agent in parentheses, such as `Docs pass (Codex)`. Hover over the box to see `The conversation whose list this is`.

Pick another conversation to see its title in the heading and its list in the panel. The boxes you tick now change that conversation's list. The conversation in front appears as a row, and you can tick it while it's open.

Your choice stays in place when you switch tabs. Choose **The conversation in front** to follow the front tab again. The panel also returns to the conversation in front if the box no longer offers the one you picked.

## Read the panel

![The Supervisor panel with the conversations a supervisor manages ticked, grouped by window and agent](../images/shots/supervisor.png)

The heading reads `Managed by <title>`, with the title of the conversation whose list you're viewing, or `this new conversation` if it doesn't have a title yet. A long title ends with `…` just before the count when there's no room for it on the line. Hover over it to see the full title.

A crown follows the title when the conversation manages at least one other conversation. You'll also see the crown when **All, including new ones** or **New conversations** is on, even with an empty list.

The count `: N` after the title includes all conversations on the list. If some aren't open, `, M not open` follows the count. Hover over it to see `<M> of the <N> conversations on this list are not open and not listed below. They still count toward the list's limit of 100.`

You may also see `, K observed`. This counts conversations on the list that this supervisor doesn't lead.

### Groups of rows

Only open conversations appear as rows. A conversation is open while a VS Code window shows it or while its agent continues in Agent Tower's background process without a page open. With no other conversation open, you'll see `No other conversation is open in a VS Code window or running in the background.`

Claude Code conversations shown in VS Code windows on this machine are grouped by window. The window showing the panel's conversation comes first. After the window groups, **Claude Code** contains Claude Code conversations that no window shows, followed by **Codex** and **OpenCode**, which each contain all open conversations for that agent, whichever window shows them.

Within each group, ticked rows come first. Unticked rows appear fainter. Both sets show the most recently active conversations first.

Use the box beside a group name to tick or untick every conversation in that group that isn't a supervisor. Hover over it to see `Every conversation in <group> that is not a supervisor`. A count such as `1/2` means one of the group's two rows is ticked.

The group box shows a dash when only some rows are ticked. When every row is a supervisor, the box is greyed out and its hover reads `Every conversation here is a supervisor`.

### What a row shows

A dot before each title shows what the conversation is doing. Hover over the dot to see its status: a filled green dot means `working`, a green ring means `turn ended; background work still running`, and a red dot means `waiting for you`.

Click a title to open the conversation. Hover over the title to see `Go to the conversation`. An envelope after the title matches the one in the **Conversations** sidebar: you have an unread reply or you've marked the conversation with **Mark as Unread**. Hover over the envelope to see `Reply not read yet`.

When more than one process has a conversation open, `N processes` appears in red after its title. Hover over it to see each process's ID, when it started and where it runs.

At the right of the row, you'll see how long it's been since the conversation was active: `just now`, then minutes such as `5m ago`, hours such as `3h ago` up to 48 hours, and then days such as `2d ago`.

### Ticked rows

A ticked row shows the titles of up to two [plan rows](work-plan.md#rows-and-states) in progress, joined with ` · `. With no plan row in progress, it shows `working`, `running background work`, `waiting for you`, `finished, not read yet` or `idle`. The count `N questions for you` tells you how many questions the plan asks you.

On each ticked row, **Lead** or **Observer** shows the current supervisor's role for that conversation. An eye after the time means other supervisors also manage the conversation. The number beside the eye counts those other supervisors.

Hover over or focus the eye to see `Also managed by N other supervisors` and their names. The lead appears first, marked `lead`, with the others under `also observing`. Click a name in that list, or the name of a supervisor above the list, to open its conversation.

## Make a conversation a supervisor

Tick a row to have the conversation named in the heading manage the conversation on that row. The first tick makes it a supervisor. Hover over a row's box to see `Managed by this conversation`.

A supervisor's own row reads `a supervisor` after its title. Its box is greyed out, and its hover reads `This conversation is a supervisor, and a supervisor is not managed by another`.

You can make an OpenCode conversation a supervisor in any [token mode](token-costs.md#choose-a-token-mode). In **Interface features**, its plugin adds nothing, so an OpenCode supervisor has no supervisor tools. For Claude Code or Codex, choose a token mode other than **Interface features**.

For Codex, you also need a trusted workspace with the work plan on. Codex must have loaded Agent Tower's own copy of the work plan plugin, with no warning row above the plan and no other copy of the plugin keeping its plans. See [Codex conversations](codex.md).

### When the conversation in front can't be one

When the conversation in front can't be a supervisor, you'll see a message such as `"Plain Codex" is a Codex conversation, which cannot be a supervisor. To have it managed, bring a conversation that can be a supervisor to the front and tick it there.`

For a conversation in front that other supervisors manage, a line names them: `Led by <lead>; observed by <names>`, or `No supervisor leads it now`. Its list stays visible with all controls greyed out under this message: `This conversation is managed by <names>, so it cannot be a supervisor and the boxes here are greyed out. To make it one, untick it in the Supervisor panel of that supervisor, or ask a supervisor, in its own conversation, to move conversations to it.`

When several supervisors manage the conversation, the message says `each of them` in place of `that supervisor`. Hover over a greyed-out control to see `Another supervisor manages this conversation, so it cannot be a supervisor until it leaves that supervisor's list`.

## Choose which conversations to manage

Turn on **All, including new ones** to tick the listed conversations and any you open later, except supervisors. Hover over the switch to see `Ticks every conversation listed and every one opened later. Supervisors are never ticked.` While it's on, the row boxes, group boxes, **Select all** and **Clear** are greyed out.

With **All, including new ones** on, a conversation leaves the list after 10 minutes during which no window shows it and its agent isn't running in Agent Tower's background process. This includes conversations you ticked before turning on the switch.

Turn on **New conversations** to keep your current ticks and add conversations that start from now on, except supervisors. Its hover reads `Ticks every conversation that starts from now on, except supervisors. Conversations open now keep their ticks.` The agent's start time determines whether a conversation is new, so opening an older conversation doesn't add it.

You can untick a row while **New conversations** is on, and it stays unticked. Turning the switch off keeps the conversations it added.

### Select all and Clear

Use **Select all** to tick every listed conversation that isn't a supervisor. If the list fills up, **Select all** ticks as many as fit and shows `<N> not ticked: <reason>.`

Use **Clear** to untick every conversation on the list. With both switches off, the conversation stops being a supervisor when you clear its list or untick its last row.

For ticked conversations that aren't open, you'll see `<N> ticked conversations are not open, so they are not listed below.` Choose **Untick them** to remove those conversations from the list, or **Untick it** for one conversation.

### When the list is full

A list holds up to 100 conversations. When you tick a row on a full list, the panel makes room by unticking the least recently active conversation among those that aren't in use.

A conversation is in use while it's open, at work, waiting for you, asking you a question in its plan or running background work it started. It also counts as in use for an hour after you add it to the list.

When all 100 conversations are in use, the row stays unticked and you'll see `Not ticked: <reason>.` A line under the heading reads `This list is full at 100 conversations, all of them in use; untick one first.` Hover over that line to see `In use: open, at work, waiting for you, asking you a question in its plan, running background work it started, or put on the list in the last hour.`

## See who leads a conversation

On a ticked row, **Lead** or **Observer** shows the role of the supervisor you're viewing. Each managed conversation has one lead. Only the lead acts on the conversation; the other supervisors that manage it observe it. The eye on the row names the other supervisors that manage the conversation, with the lead first.

A conversation without a lead gets the supervisor that opened it as its lead. Otherwise, the supervisor that started managing it first becomes its lead.

Hover over **Lead** to see `This supervisor leads it: only the lead acts on a conversation, and the other supervisors that manage it observe it`. Hover over **Observer** to see `Led by "<lead>"; this supervisor only observes it and does not act on it` or `No supervisor leads it now; this supervisor only observes it`.

## Take the lead

To give the lead to the supervisor you're viewing, choose **Lead it from here** on a ticked row marked **Observer**. Hover over the command to see `Makes this supervisor its lead once you confirm; "<lead>" then observes it`.

Agent Tower asks `Have "<supervisor>" lead "<conversation>"? It is led by "<lead>" now; that one becomes an observer.` If the conversation has no lead, the second sentence is `No supervisor leads it now.` Choose **Take over** to confirm.

An open lead gets a request to hand the conversation over with a short note. You'll see `"<lead>" hands "<title>" over first; the lead changes once its note is sent, or in 10 minutes.` During the handover, **Lead it from here** is greyed out until the old lead sends its note or 10 minutes pass without one. If the current lead isn't open when you confirm, the supervisor you're viewing becomes the lead at once.

A lead is open while a VS Code window shows it or its agent continues running in Agent Tower's background process. After 10 minutes without being open, the lead gives up each conversation it leads to another supervisor that manages it, if there is one. Archiving a lead makes it give up its conversations at once, even while it's open.

The new lead gets a notice that says which conversation it now leads and why. The notice asks it to message the conversation before continuing. Its first message starts with a line that explains the change, such as `From your new lead supervisor "<new>": "<old>" was archived.` or `… "<old>" is no longer open.`

## Move conversations to another supervisor

To move conversations, type your request in a Claude Code supervisor's own conversation and name a Claude Code conversation to receive them. Only a Claude Code supervisor can make the move, and the request must be one you typed there in the last 30 minutes. One request moves up to 100 conversations: those the supervisor leads and those on its list that have no lead.

The receiving conversation becomes a supervisor if it isn't one already, then leaves every list it was on. It leads the conversations it receives and gets one notice listing them. To make room on a full list, Agent Tower unticks the conversations that aren't in use and have been idle longest, and tells the receiving supervisor which ones it unticked.

Agent Tower gives a reason for each conversation it doesn't move:

- The conversation is itself a supervisor.
- It's the conversation receiving the others.
- It isn't on the asking supervisor's list.
- Another supervisor leads it.
- It's being handed over to another supervisor.
- The receiving list is full and none of its conversations can make room.

Without your request, a Claude Code supervisor can move exactly one conversation brought to it by **New conversations**. The receiving conversation must already be a supervisor, and the supervisor making the move must give its reason. A conversation no longer counts as brought by **New conversations** once you tick or untick it, choose its lead, or it moves to another supervisor.

## Stop the old process

On a Claude Code row showing `N processes`, you can choose **Stop the old process**. When several processes have the same conversation open, anything sent to the conversation can reach any of them. Only Claude Code lists those processes, so the count and command appear only on Claude Code rows.

Hover over **Stop the old process** to see `Stops pid <pid>, started <YYYY-MM-DD HH:MM>, in <where>`. The command stops the process in an extension host whose window is gone, or otherwise the process that started first. Only that process ends; the conversation stays.

If the stop fails, you'll see `The old process of "<title>" was not stopped: <reason>.`

Agent Tower can also stop a process without asking you. It does this when the conversation has been idle for two minutes in an extension host whose window is gone and another process of the same conversation has a window.

After either kind of stop, the lead gets a notice naming the process and saying why it stopped. If the process was running background work, the conversation gets a message listing that work. The message says the work stopped with the old process and asks the conversation to restart whatever it still needs.

## Ask a supervisor to act

You can ask any supervisor to pass a message to a conversation it leads, rename the conversation, or change its model or effort. You can also ask the supervisor to take over or hand over the lead, or change its own list.

Only a Claude Code supervisor can start a new conversation, open a conversation that no window shows, close a conversation's tab, or archive conversations. It can also record a title to suggest to you, move conversations to another supervisor, or suggest an answer in the [Answer view](conversations-panel.md#answer-a-question).

A message the supervisor passes on arrives as a message from you. It starts with `Sent by the supervisor "<title>" (<key>) for the user:`.

Only the lead can send a conversation messages, rename it, close or resume it, change its model, or suggest an answer for it. Agent Tower refuses these requests from an observer and tells it to ask you whether it should take over. To take over from another lead, the supervisor asks you in its own conversation and takes over only after you answer there within 30 minutes of the question.

### How Agent Tower checks a request

Before acting on a request, Agent Tower checks the supervisor conversation's own events for the call that made the request. It refuses the request unless it finds the call within the 5 minutes before the request.

To have a supervisor change its own list, move conversations, change a model, archive conversations, or rename a conversation as you asked, you must have typed in the supervisor's conversation within the 30 minutes before the request. The latest message typed there must be yours. Agent Tower refuses the request if it typed that message on someone else's behalf within the last day, for example an answer from the **Answer** view, a message passed on from another conversation or supervisor, or a handoff.

When you ask to archive conversations, Agent Tower skips any that are working, waiting for you, or running background work. It tells the supervisor why it skipped each one and archives the rest.

### Model and effort changes

For a Claude Code conversation, turn on `agentTower.chat.rememberModelPerConversation` to allow a supervisor to change its model, or `agentTower.chat.rememberEffortPerConversation` to allow an effort change. Agent Tower refuses the corresponding change while its setting is off. With that setting off, a choice for one conversation would be saved as Claude Code's default in its user settings and apply to every conversation.

When a supervisor changes the model of a conversation shown in a window, the model picker shows the new model and effort. The window says `Supervisor "<supervisor>" changed the model of "<conversation>" to <model>, effort <effort>, as you asked.` If no window shows the conversation, the change applies from its next message, and the next window to show the conversation tells you about the change.

## Supervisors in the background

`agentTower.chat.runInBackground` is on by default. It runs the Claude Code, Codex and OpenCode conversations you open in Agent Tower's own chat pages in Agent Tower's background process. See [Conversations in the background](chat.md#conversations-in-the-background).

The background process handles supervisor requests, notices and messages between conversations while the setting is on and every conversation Agent Tower lists on this machine belongs to one of those chat pages. The background process and the VS Code windows never handle them at the same time.

Each VS Code window checks whether to ask the background process to take over every 30 seconds and one second after its conversation list changes. The window asks for control back when you turn the setting off or a conversation from another extension appears.

Once the background process takes over, it keeps handling requests, notices and messages after you close the last window. If the process stops, the windows take over again.

You can still use the **Supervisor** panel while the background process handles requests. The windows pass your ticks and switches to the process. It acts for every supervisor it runs, so a timer can wake a supervisor with all windows closed and the supervisor can still send messages to conversations it leads.

### What needs an open window

To start a conversation through a supervisor, you need an open VS Code window on this machine with the requested folder as its first folder. That window shows the new conversation and marks it temporary only if the supervisor asked for a temporary conversation. Without a matching window, the background process refuses the request and tells the supervisor to ask you to open the folder in VS Code first.

Closing a tab, putting a suggested answer on a plan row and archiving a conversation also need an open VS Code window. With all windows closed, the background process skips the request and tells the supervisor why.

A supervisor can send a message to a conversation after you close its tab. A window with the conversation's folder as its first folder reopens the tab before delivery. A request to resume a conversation opens it the same way.

If a window already shows the conversation, the reply to a resume request names that window and refuses the request because a plain message reaches the conversation there. While the conversation waits for your approval or answer, messages from the supervisor aren't delivered, and the supervisor is told why.

## See when a conversation needs attention

An open supervisor gets notices from whichever handles its requests: a window that shows it or the background process. Each notice begins `Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:`. A supervisor gets at most one notice a minute, with the changes since its last notice.

When a conversation starts waiting for you, only its lead gets a notice saying what it needs. For Claude Code, the notice quotes the tool and its command, file or address, or the question it asked, up to 200 characters. For Codex or OpenCode, the notice says only you can answer in the conversation's window and a supervisor's message won't reach it while it waits.

Only the lead gets a notice when the conversation's plan has a question for you that the lead hasn't heard about, or when the plan no longer asks a question the lead heard about. A question sent to one supervisor isn't sent to another while the first supervisor leads the conversation. An observer that gets a notice for another reason sees which questions and waits for your input the lead already knows about.

### When a turn ends

A supervisor gets a notice when a turn it started with a message ends. If you type in the conversation after that message, the turn no longer counts as the supervisor's. A supervisor whose own work plan waits on the conversation hears when any turn ends there, whether it leads or observes the conversation.

A notice that a turn ended gives the conversation's brief status or the first lines of its reply. When you start a turn by typing directly in the conversation, the lead hears about it only if its own plan waits on the conversation or the conversation has a current or past question for you. That notice quotes the first line you typed, up to 200 characters.

Background work can keep running after a turn. When that work ends, the supervisor whose message started the turn and any supervisor whose plan waits on the conversation get a notice, provided no new turn has started.

### When a conversation stops

The lead gets one notice per stop when a conversation has been stopped for 20 minutes with plan rows still in progress. The conversation must have no question for you and no scheduled prompt or alarm of its own that will wake it.

A turn started by background work or a subagent can close top-level plan rows. For turns neither you nor a supervisor started, the lead hears about each closed top-level row once. The lead also hears when a `claude --bg` session or `claude -p` worker the conversation started ends without finishing.

The lead also gets a notice when Agent Tower stops one of the conversation's processes. See [Stop the old process](#stop-the-old-process).

### When a row waits on something outside the conversation

A conversation's plan row can wait on a build, another person or something else outside the conversation. After 30 minutes idle, the lead gets a notice if the conversation has nothing of its own running or set to wake it. The notice repeats 1, 2 and 4 hours after the first notice, then stops.

The notice suggests starting one background command that exits when the wait is over, so its exit wakes the conversation. If no command can tell when the wait is over, the notice suggests checking now. For a row waiting on a person, it says to leave the row alone.

For a conversation no chat page shows, Agent Tower sends the idle notice only when the agent's program reports the conversation's background work.

## Limits

You need Python 3.7 or later on the machine where the agent runs. Agent Tower's work plan plugin supplies the tools for every supervisor and needs Python to run. An OpenCode supervisor also needs OpenCode 2. Without OpenCode 2 or Python, you can still make an OpenCode conversation a supervisor in the **Supervisor** panel, but it gets no supervisor tools.

When VS Code windows handle requests, each window acts only for the supervisors it shows. A supervisor that no window shows gets no notices, and nothing handles its requests. In this mode, a supervisor can start a conversation only in the window that shows the supervisor and only in that window's first folder.

With all VS Code windows closed, a supervisor's list still shows what a Claude Code conversation is doing while its `claude` process runs. For Codex and OpenCode, the list shows what a conversation is doing while Agent Tower's background process has it open. Other Codex and OpenCode conversations appear idle.

With all windows closed, a conversation can't rename itself. Its rename tool replies `Not renamed: <reason>. The title changes only through a VS Code window that shows <agent> conversations.`

A supervisor can still rename the conversation with all windows closed. Once a window shows the conversation, it can ask to rename itself again.

## See also

- [Work plan](work-plan.md)
- [Messages between conversations](messages.md)
- [The protocol](protocol.md#who-keeps-the-supervisors)