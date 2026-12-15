# Supervisor panel

You can use a supervisor conversation to read other conversations' work plans and latest replies, pass your words to them, and hear when one needs you. In the Supervisor panel, you choose which conversations it manages and see which ones it leads.

## Find the panel

Look for "Supervisor" in its own container in VS Code's bottom panel, beside "Problems", "Output" and "Terminal". The panel shows the conversation you have in front in Agent Tower's "Work plan" view. This can be a Claude Code, Codex or OpenCode conversation.

## Make a conversation a supervisor

The panel groups the other conversations on this machine by agent and lists those open in a VS Code window first, followed by the others, most recently active first. Each row shows how long ago its conversation was active (for example, "5m ago"), with "not open" before the time if no window shows it and an envelope after the title if it has an unread reply; if the conversation in front manages it and a window shows it, the row also says "working", "running background work", "waiting for you", "finished, not read yet" or "idle". A row whose conversation more than one process has open says "2 processes" in red after its title; hover over it to see each process's id, when it started and where it runs. Tick a row to have the conversation in front supervise that conversation. The first tick makes the conversation in front a supervisor.

A conversation can become a supervisor only if its agent's extension gives it the supervisor's tools. A Codex conversation has them only outside Restricted Mode, while the work plan is on and its plugin is installed in Codex. Otherwise, the panel says the conversation cannot be a supervisor. If other supervisors manage the conversation in front, the panel shows their names in place of the list. You can make it a supervisor once all of them have unticked it.

A supervisor cannot be on another supervisor's list of managed conversations. Its row says "a supervisor" and its checkbox is disabled.

## Choose which conversations to manage

Turn on "All, including new ones" to manage every conversation open in a window except supervisors, including conversations that open later. While it is on, the panel disables the checkboxes and the "Select all" and "Clear" buttons. A conversation that no window has shown for 10 minutes leaves the list while the switch is on, even if you ticked it before turning the switch on.

Turn on "New conversations" to add conversations that were missing from the list when you turned it on, as they open in a window. If you untick a conversation while the switch is on, it stays unticked. Turning the switch off keeps the conversations it added.

Use "Select all" to tick every listed conversation that is open in a window and is not a supervisor, or "Clear" to untick them all. A line under the switches shows how many conversations the supervisor manages and how many of those no window shows. If any are not shown, use "Untick those not open" to untick them.

The list holds up to 100 managed conversations. If you tick a row when the list is full, the new conversation replaces the one idle longest among those that meet three conditions: no window shows it, it is neither working nor waiting, and it has been on the list for more than an hour. If none qualifies, the panel says the list is full.

## See who leads a conversation

Each managed conversation has one lead supervisor, the only supervisor that acts on it. Its other supervisors observe it. A ticked row shows "Lead" or "Observer" for the supervisor in front. Hover over "Observer" to see the lead's name.

The number beside the eye at the end of a row counts the other supervisors that manage that conversation. Hover over the eye to see their names.

## Take the lead

Choose "Lead it from here" beside an "Observer" row and confirm with "Take Over". If the current lead is open in a window, it gets a request to hand over the conversation with a short note. If it sends no note within 10 minutes, the lead changes without one.

If no window shows the current lead when you confirm, the supervisor in front takes the lead at once. A lead that no window has shown for 10 minutes also gives each conversation it leads to another supervisor that manages it, if there is one.

## Ask a supervisor to act

You can ask any supervisor to pass on a message, rename a conversation, take or hand over the lead, change a conversation's model or change its own list. Only a Claude Code supervisor can open a new conversation, resume a conversation that is not open, close a conversation's tab, archive conversations, record a suggested title for a conversation or suggest a draft answer in the Answer view. The VS Code window that shows the supervisor carries out the request unless the background process carries it out instead, as described in [Supervisors in the background](#supervisors-in-the-background). It first asks the supervisor's own agent extension to confirm that the request came from the supervisor conversation itself.

For a change to the supervisor's own list, a model change, an archive or a rename you asked for, you must have typed in the supervisor conversation in the 30 minutes before the request. The latest message there must also be one you typed yourself. Agent Tower refuses the request if the latest message is an answer from the Answer view that Agent Tower typed into the conversation within the last day. When the supervisor passes on your message, the receiving conversation gets it as a message from you, with a first line naming the supervisor.

Agent Tower does not archive a conversation that is working, waiting for you or running background work. It tells the supervisor why it left each one out and archives the others.

For a Claude Code conversation, Agent Tower refuses a model change while `agentTower.chat.rememberModelPerConversation` is off and an effort change while `agentTower.chat.rememberEffortPerConversation` is off. With the corresponding setting off, a model or effort you pick for one conversation becomes Claude Code's default for every conversation. If a window shows the conversation, its model picker shows the new model and effort as soon as a supervisor changes them.

## Supervisors in the background

`agentTower.chat.runInBackground` is on by default. With the setting on, Agent Tower's background process runs OpenCode, Claude Code and Codex conversations from Agent Tower's own chat pages. If the setting is on and every conversation on this machine belongs to one of Agent Tower's own chat pages, the background process handles supervisors' requests, sends notices and passes messages. Even with all windows closed, a supervisor woken by a timer can pass messages to conversations it leads. It gets notices whether or not a window shows it.

A VS Code window asks the background process to take over. It checks when its conversation list changes and every 30 seconds. It asks for control back if you turn the setting off or a conversation from another extension appears. Only one side handles requests at a time. If the background process stops, windows take over. Windows keep the Supervisor panel and pass your ticks and switches to the background process.

When the background process carries out requests, a supervisor can start a conversation only in a folder that a connected VS Code window has as its first folder. Otherwise, Agent Tower refuses the request and tells the supervisor to ask you to open that folder first. That window shows the new conversation and marks it as temporary only if the supervisor asked for a temporary conversation. A connected window also closes tabs. Plan row drafts and archives require a connected window.

If a supervisor sends a message to a conversation whose tab you closed, Agent Tower first reopens it in a window whose first folder is the conversation's folder. A request to resume the conversation opens it the same way. If a window already shows the conversation, Agent Tower refuses the resume request and names the window because a plain message reaches the conversation there. If the recipient awaits approval or an answer, the message is not delivered and the supervisor is told why.

## See when a conversation needs attention

Your supervisor receives notices only while it is open in a VS Code window unless the background process runs it, in which case it receives notices whether or not a window shows it. Each notice says it is not a message from you. The supervisor gets at most one notice per minute, with the changes from that interval. It receives a notice when:

- A conversation it leads starts waiting for you. The notice says what it needs, such as approval to run a tool.
- A work plan in a conversation it leads has a question for you that the supervisor has not heard about, or drops a question it has heard about. A question given to one supervisor is not given to another.
- A turn the supervisor started with a message ends, or a turn ends in a conversation the supervisor's own work plan is waiting on.
- A conversation with only background work left stops without a later turn.
- A conversation it leads has been stopped for 20 minutes with plan rows in progress and no question for you.

## Limits

To move conversations from one supervisor to another, you must untick them in one supervisor's panel and tick them in the other's, because Agent Tower cannot move them at a supervisor's request. Only a Claude Code supervisor can open a new conversation, resume a conversation that no window shows, close a conversation's tab, archive conversations, record a suggested title for a conversation or put a suggested answer in the Answer view. A Codex or OpenCode supervisor gets its tools from the work plan plugin, which needs Python 3.7 or later on the machine where the agent runs.

When VS Code windows carry out requests, a supervisor can open a new conversation only in the VS Code window that shows the supervisor, and only if that window's first folder is the folder requested. In that case Agent Tower carries out requests only while the supervisor is open in a VS Code window; for requests that the background process carries out, see [Supervisors in the background](#supervisors-in-the-background).

A supervisor sees what each conversation it manages is doing, such as working, waiting for you or running background work, even when all VS Code windows are closed. If a conversation asks to rename itself, its name stays the same and it receives a notice that no VS Code window handled its request. A supervisor can still rename a conversation. Open a VS Code window to let a conversation retry its rename request.

## See also

- [Work plan](work-plan.md)
- [Messages between conversations](messages.md)
- [The protocol](protocol.md#who-keeps-the-supervisors)
