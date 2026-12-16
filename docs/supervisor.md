# Supervisor panel

You can use a supervisor conversation to read other conversations' work plans and latest replies, pass your words to them, and hear when one needs you. In the Supervisor panel, you choose which conversations the supervisor manages and see which ones it [leads](#see-who-leads-a-conversation).

## Find the panel

Look for "Supervisor" in its own container in VS Code's bottom panel, beside "Problems", "Output" and "Terminal". The panel shows the conversation you have in front in Agent Tower's "Work plan" view or the conversation you choose in the "Supervisor" box. This can be a Claude Code, Codex or OpenCode conversation.

The "Supervisor" box appears at the top of the panel when you can choose a conversation other than the one in front. Its first choice is "The conversation in front". The box offers up to 50 conversations. It lists supervisors first, then open conversations that [can be supervisors](#make-a-conversation-a-supervisor), with the most recently active first in each group. It leaves out conversations that another supervisor manages. Each entry shows the conversation's title followed by its agent in parentheses, for example "Docs pass (Codex)". Hover over the box to see "The conversation whose list this is".

When you choose another conversation, the heading names it, the panel shows its list, and ticking a row changes that list. The conversation in front appears as a row you can tick. Your choice stays when you bring another tab to the front. Choose "The conversation in front" to follow the front tab again. If the box no longer offers your chosen conversation, the panel shows the conversation in front.

## Read the panel

![The Supervisor panel with the conversations a supervisor manages ticked, grouped by window and agent](../images/shots/supervisor.png)

The heading reads "Managed by <title of the conversation the panel shows>". A crown appears after the title when the conversation manages at least one other conversation. Turning on "All, including new ones" or "New conversations" ([Choose which conversations to manage](#choose-which-conversations-to-manage)) also shows the crown, even with an empty list. ": N" shows how many conversations are on its list. If some are not open, ", M not open" shows how many. Hover over that count to see why those conversations are not listed below but still count toward the list's limit of 100 conversations. ", K observed" counts conversations on the list that another supervisor leads.

The panel lists only open conversations. A conversation is open while a VS Code window shows it or its agent continues in Agent Tower's background process without a chat page.

The panel groups Claude Code conversations by the VS Code window that shows them. The window showing the panel's conversation comes first. Each group uses the window's name without the "[SSH: ...]" part. A window without a folder gets the group name "Window with no folder". After the window groups, "Claude Code" lists Claude Code conversations that no window shows. "Codex" and "OpenCode" also come after the window groups. These two groups hold all of their agent's conversations, whichever window shows them. Each group lists ticked rows first, then unticked rows. Both sets are sorted by activity, most recent first.

Use a group heading's checkbox to tick or untick every conversation in the group that is not a supervisor. The count beside it shows ticked rows out of all rows, for example "1/2". A mixed checkbox means only some rows are ticked; a disabled checkbox means every row in the group is a supervisor.

Each title wraps to fit, with the envelope and time beside it. If the **Conversations** sidebar shows an envelope for a conversation, the panel shows it after the title. You see it if you have not read a reply or you marked the conversation unread with "Mark as Unread". If more than one process has the conversation open, "N processes" appears in red after the title. Hover over it to see each process's id, when it started and where it runs. The time since the conversation was active appears at the right of the row, for example "5m ago". An eye beside the time means other supervisors manage the conversation.

A ticked row shows the [plan rows](work-plan.md#rows-and-states) in progress. If none are in progress, it shows "working", "running background work", "waiting for you", "finished, not read yet" or "idle". "N questions for you" counts questions the plan asks you. "Lead" or "Observer" shows the role of the supervisor the panel shows.

The number beside the eye counts the other supervisors that manage the conversation. Hover over or focus the eye to see their names, lead first. Click a name there, a supervisor's name in the heading area or a row's title to open that conversation.

## Make a conversation a supervisor

Tick a row to have the conversation the panel shows manage the conversation in that row. The first tick makes the conversation the panel shows a supervisor. A supervisor's row reads "a supervisor" after its title. Hover over "a supervisor" to see "This conversation is a supervisor, and a supervisor is not managed by another". Its checkbox is disabled because another supervisor cannot manage it.

An OpenCode conversation can be a supervisor in any token mode. For Claude Code and Codex, you must use a [token mode](token-costs.md#choose-a-token-mode) other than **Interface features**. A Codex conversation also needs a trusted workspace and the work plan turned on, and Codex must have loaded Agent Tower's own copy of the work plan plugin. No warning row may appear above its plan, and no other copy of the plugin may be storing that plan. See [Codex conversations](codex.md). When the conversation in front cannot be a supervisor, the panel says so, for example: "Plain Codex" is a Codex conversation, which cannot be a supervisor. To have it managed, bring a conversation that can be a supervisor to the front and tick it there. For an untitled conversation, the message uses "The tab in front" in place of the quoted title. The panel says a conversation "can neither be a supervisor nor be managed" if its agent is not Claude Code, Codex or OpenCode.

If other supervisors manage the conversation in front, the panel names its lead and observers. The list stays visible with every control greyed out. To make the conversation a supervisor, untick it in each supervisor's Supervisor panel. You can also ask a supervisor in its own conversation to move conversations to it.

If this window runs an earlier build of Agent Tower than the one that wrote the supervisors' list, the checkboxes are greyed out because changes here would not be saved. The panel offers "Reload Window".

## Choose which conversations to manage

Turn on "All, including new ones" to tick every listed conversation and every conversation opened later. The switch skips supervisors. Turning it on disables the checkboxes and the "Select all" and "Clear" buttons. With this switch on, a conversation leaves the list after 10 minutes with no window showing it and no agent running for it in Agent Tower's background process. This also applies to conversations you ticked before turning it on.

"New conversations" keeps the current ticks and adds conversations as they start, except supervisors. A row you untick stays unticked while the switch is on. When you turn it off, the conversations it added stay on the list.

Use "Select all" to tick every listed conversation that is not a supervisor. If the list fills up, "Select all" ticks as many rows as fit. The panel says how many rows were left unticked and why. Use "Clear" to untick them all. With both switches off, the conversation shown in the panel stops being a supervisor when you empty its list, either with "Clear" or by unticking the last row. If some ticked conversations are not open, you'll see a line saying how many are missing from the panel's rows. "Untick it" or "Untick them" removes them from the list.

The list holds up to 100 conversations. If you tick a row when the list is full, it replaces the conversation active longest ago among those not in use. A conversation is in use if it is open, is at work, is waiting for you, asks you a question in its plan, runs background work it started or was added in the last hour. If all are in use, nothing is ticked. A line under the heading says "This list is full at 100 conversations, all of them in use; untick one first."

## See who leads a conversation

Each managed conversation has one lead supervisor, the only supervisor that acts on it. Its other supervisors observe it. A ticked row shows "Lead" or "Observer" for the supervisor the panel shows. Hover over "Observer" to see the lead's name.

The number beside the eye at the end of a row counts the other supervisors that manage that conversation. Hover over the eye to see their names.

## Take the lead

Choose "Lead it from here" on a ticked "Observer" row. The panel asks "Have "<supervisor>" lead "<conversation>"?" It names the current lead, which becomes an observer. Confirm with "Take over".

If the current lead is open, it gets a request to hand over the conversation with a short note. The lead changes when it sends the note or after 10 minutes without one. "Lead it from here" is greyed out during the handover.

If the current lead is not open when you confirm, the supervisor in front takes the lead at once. A lead that has not been open for 10 minutes gives each conversation it leads to another supervisor that manages it, if there is one. A lead you archive gives each conversation it leads to another supervisor that manages it at once, even if the archived lead is still open. The new lead's first message to each conversation says the previous lead was archived. A lead is open while a window shows it or its agent continues in the background process.

## Move conversations to another supervisor

Only a Claude Code supervisor can move conversations. To move them to another Claude Code conversation, type your request in the supervisor's conversation. It carries out your request only if you typed it in the last 30 minutes.

One request moves up to 100 conversations: those the supervisor leads and those on its list that no supervisor leads. The receiving conversation becomes a supervisor if it is not one already. It leads the conversations it receives and gets one notice listing them.

Agent Tower gives a reason for each conversation it leaves out:

- It is a supervisor.
- It is not on the asking supervisor's list.
- Another supervisor leads it.
- It is being handed over to a third supervisor.
- The receiving supervisor's list is full and no conversation can make room under the panel's rule.

Without your request, a supervisor can move just one conversation added by "New conversations" to a conversation that is already a supervisor. The supervisor gives its reason for the move.

## Stop the old process

When more than one process has a conversation open, anything sent to it can reach any of them. For a Claude Code conversation, the row shows "Stop the old process". Hover over it to see the process's id, when it started and where it runs. Choose it to stop the process in an extension host whose window is gone, or otherwise the process that started first. The conversation itself stays.

Without asking you, Agent Tower stops an idle process in an extension host whose window is gone if another process of the same conversation has a window.

After either kind of stop, the conversation's lead gets a notice naming the process and saying why it stopped. If the agent reports commands, monitors or subagents running in that process, the conversation gets a message listing them. The message says the work stopped with the old process so the conversation can restart what it still needs.

## Ask a supervisor to act

You can ask any supervisor to pass on a message, rename a conversation, take or hand over the lead, or change a conversation's model. You can also ask the supervisor to edit its own list. Only a Claude Code supervisor can open a new conversation, resume one that is not open, close a tab, archive conversations, record suggested titles, move conversations to another supervisor or suggest a draft answer in the [Answer view](conversations-panel.md#answer-a-question). The VS Code window showing the supervisor handles the request unless Agent Tower's background process takes it, as described in [Supervisors in the background](#supervisors-in-the-background). Agent Tower first checks the supervisor conversation's own events to confirm that the supervisor made the request. If another extension added the supervisor to the list, Agent Tower asks that extension to confirm the request instead.

You must have typed in the supervisor conversation in the 30 minutes before a request to change its own list, move a conversation, change a model, archive a conversation or carry out a rename you asked for. The latest message there must also be one you typed yourself. Agent Tower refuses the request if, within the last day, it entered the latest message in the supervisor conversation on someone else's behalf. This includes an answer from the Answer view, a message passed on from another conversation or from a supervisor, or a handoff. When the supervisor passes on your message, the receiving conversation gets it as a message from you, with a first line naming the supervisor.

Agent Tower does not archive a conversation that is working, waiting for you or running background work. It tells the supervisor why it left each one out and archives the others.

For a Claude Code conversation, Agent Tower refuses a model change while `agentTower.chat.rememberModelPerConversation` is off and an effort change while `agentTower.chat.rememberEffortPerConversation` is off. With the corresponding setting off, a model or effort you pick for one conversation becomes Claude Code's default for every conversation. If a window shows the conversation, its model picker shows the new model and effort as soon as a supervisor changes them.

## Supervisors in the background

`agentTower.chat.runInBackground` is on by default. With the setting on, Agent Tower's background process runs OpenCode, Claude Code and Codex conversations from Agent Tower's own chat pages. If the setting is on and every conversation on this machine belongs to one of Agent Tower's own chat pages, the background process handles supervisors' requests, sends notices and passes messages. Even with all windows closed, a supervisor woken by a timer can pass messages to conversations it leads. It gets notices whether or not a window shows it.

A VS Code window asks the background process to take over. The window checks when its conversation list changes and every 30 seconds. It asks for control back if you turn the setting off or a conversation from another extension appears. Only one side handles requests at a time. If the background process stops, windows take over. Windows keep the Supervisor panel and pass your ticks and switches to the background process.

When the background process carries out requests, a supervisor can start a conversation only in a folder that a connected VS Code window has as its first folder. Otherwise, Agent Tower refuses the request and tells the supervisor to ask you to open that folder first. That window shows the new conversation and marks it as temporary only if the supervisor asked for a temporary conversation. A connected window also closes tabs. Plan row drafts and archives require a connected window.

If a supervisor sends a message to a conversation whose tab you closed, Agent Tower first reopens it in a window whose first folder is the conversation's folder. A request to resume the conversation opens it the same way. If a window already shows the conversation, Agent Tower refuses the resume request and names the window because a plain message reaches the conversation there. If the recipient awaits approval or an answer, the message is not delivered and the supervisor is told why.

## See when a conversation needs attention

Your supervisor receives notices only while it is open in a VS Code window unless the background process runs it, in which case it receives notices whether or not a window shows it. Each notice says it is not a message from you. The supervisor gets at most one notice per minute, with the changes from that interval. It receives a notice when:

- A conversation it leads starts waiting for you. The notice says what it waits for. For Claude Code, it gives the command, file or question in up to 200 characters.
- A work plan in a conversation it leads has a question for you that the supervisor has not heard about, or drops a question it has heard about. A question given to one supervisor is not given to another. A supervisor that only observes a conversation does not get its questions. When it gets a notice about that conversation for another reason, the notice names the lead and says which of the conversation's questions for you, and what the conversation waits for you on, were already given to that lead.
- A turn ends that the supervisor started with a message, or that ran in a conversation the supervisor's own work plan is waiting on.
- The conversation's background work ends after such a turn, with no further turn in that conversation.
- A conversation it leads has been stopped for 20 minutes with plan rows in progress and no question for you. The supervisor gets no notice if the conversation has a scheduled prompt or alarm of its own that will wake it.
- In a conversation the supervisor leads, a turn started by neither you nor a supervisor closes top-level plan rows. The conversation's own background work or a subagent can start such a turn. Each row is reported once.
- Agent Tower detects that a Claude Code background session (`claude --bg`) or `claude -p` worker ended without finishing, and a conversation the supervisor leads had started it.
- For 30 minutes, a conversation it leads has been idle with a plan row waiting on something outside it, such as a build or another person. The supervisor gets this notice only when the conversation has nothing of its own to wake it: no background work, scheduled prompt or alarm. Three more notices follow at 1, 2 and 4 hours after the first. The notice suggests that the conversation start one background command that exits when the wait is over. When no chat page shows the conversation, Agent Tower knows about its background work only if the agent's program reports it.
- Agent Tower stops a process of a conversation it leads. See [Stop the old process](#stop-the-old-process).

## Limits

Every supervisor gets its tools from the work plan plugin, which needs Python 3.7 or later on the machine where the agent runs.

When VS Code windows handle requests, a supervisor can open a new conversation only in its own window. The request must name that window's first folder. Windows carry out the supervisor's requests only while it is open in one of them. For requests handled in the background, see [Supervisors in the background](#supervisors-in-the-background).

Closing the last VS Code window does not stop a supervisor from seeing whether each conversation it manages is working, waiting for you or running background work. If a conversation asks to rename itself while all VS Code windows are closed, the rename tool reports that the title did not change. Only a VS Code window showing that kind of conversation can change its title. With no window open, you can ask a supervisor to rename the conversation. Once you have the conversation open in a VS Code window, it can retry its own rename request.

To act as a supervisor, an OpenCode conversation needs OpenCode 2 and Python on the machine where OpenCode runs. Without them, you can still make it a supervisor in the panel, but it gets no supervisor tools.

## See also

- [Work plan](work-plan.md)
- [Messages between conversations](messages.md)
- [The protocol](protocol.md#who-keeps-the-supervisors)
