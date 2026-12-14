# Supervisor panel

You can use a supervisor conversation to read other conversations' work plans and latest replies, pass your words to them, and hear when one needs you. In the Supervisor panel, you choose which conversations it manages and see which ones it leads.

## Find the panel

Look for "Supervisor" in its own container in VS Code's bottom panel, beside "Problems", "Output" and "Terminal". The panel shows the conversation you have in front in Agent Tower's "Work plan" view. This can be a Claude Code, Codex or OpenCode conversation.

## See which extension keeps your supervisors

A machine-wide switch record identifies the extension that keeps your supervisors. While Claude Code Plus keeps them, you use [Claude Code Plus's Supervisor panel](https://github.com/xnervwang/vscode-claude-code-plus/blob/main/docs/supervisor.md); the Agent Tower panel does not appear.

With `agentTower.takeOverFromPlusExtensions` on, Agent Tower takes over the supervisors once it has taken over Claude Code's work plan plugin from Claude Code Plus; with it off (the default), Agent Tower leaves them with Claude Code Plus. Where Claude Code Plus has no part in them, neither installed nor with its list on disk, there is nothing to take over and Agent Tower keeps the supervisors either way. It moves the list of who manages whom and the supervisor records from Claude Code Plus's plugin data folder into `~/.agent-work-plan/supervisors/`. If the move stops partway through, Agent Tower runs it again with the same result. Until the takeover, and while the setting is on, Agent Tower copies the list and records aside every 10 minutes because Claude Code deletes a plugin's data folder when you uninstall the plugin.

## Make a conversation a supervisor

The panel lists the other conversations on this machine, grouped by agent: those open in a VS Code window first, then the others, the most recent first, each marked "not open" with how long ago it was active. Tick a row to have the conversation in front supervise that conversation. The first tick makes the conversation in front a supervisor.

A conversation can become a supervisor only if its agent's extension gives it the supervisor's tools. Otherwise, the panel says the conversation cannot be a supervisor. If other supervisors manage the conversation in front, the panel shows their names in place of the list. You can make it a supervisor once all of them have unticked it.

A supervisor cannot be on another supervisor's list of managed conversations. Its row says "a supervisor" and its checkbox is disabled.

## Choose which conversations to manage

Turn on "All, including new ones" to manage every conversation open in a window except supervisors, including conversations that open later. While it is on, the panel disables the checkboxes and the "Select all" and "Clear" buttons.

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

You can ask a supervisor to pass on a message; rename, close, open or resume a conversation; take or hand over the lead; change a conversation's model; or change its own list. The VS Code window that shows the supervisor carries out the request unless the background process carries it out instead, as described in [Supervisors in the background](#supervisors-in-the-background). It first asks the supervisor's own agent extension to confirm that the request came from the supervisor conversation itself.

For a change to the supervisor's own list, a model change or a rename you asked for, you must have typed in the supervisor conversation in the 30 minutes before the request. When the supervisor passes on your message, the receiving conversation gets it as a message from you, with a first line naming the supervisor.

## Supervisors in the background

`agentTower.chat.runInBackground` is on by default. Only OpenCode conversations run in the background process. Claude Code and Codex run in the VS Code window. With the setting on and only OpenCode conversations on this machine, the background process handles supervisors' requests, sends notices and passes messages. Even with all windows closed, a supervisor woken by a timer can pass messages to conversations it leads. It gets notices whether or not a window shows it.

A VS Code window asks the background process to take over. It checks when its conversation list changes and every 30 seconds. It asks for control back if you turn the setting off or another agent's conversation appears. Only one side handles requests at a time. If the background process stops, windows take over. Windows keep the Supervisor panel and pass your ticks and switches to the background process.

A supervisor can start a conversation in the background process in any folder on this machine. A connected window closes tabs, shows resumed or new conversations whose folder is its first folder, and marks new conversations as temporary. Without one, plan row drafts and archives are not carried out. If the recipient awaits approval or an answer, the message is not delivered and the supervisor is told why.

## See when a conversation needs attention

Your supervisor receives notices only while it is open in a VS Code window unless the background process runs it, in which case it receives notices whether or not a window shows it. Each notice says it is not a message from you. The supervisor gets at most one notice per minute, with the changes from that interval. It receives a notice when:

- A conversation it leads starts waiting for you. The notice says what it needs, such as approval to run a tool.
- A work plan in a conversation it leads has a question for you that the supervisor has not heard about, or drops a question it has heard about. A question given to one supervisor is not given to another.
- A turn the supervisor started with a message ends, or a turn ends in a conversation the supervisor's own work plan is waiting on.
- A conversation with only background work left stops without a later turn.
- A conversation it leads has been stopped for 20 minutes with plan rows in progress and no question for you.

## Limits

To move conversations from one supervisor to another, you must untick them in one supervisor's panel and tick them in the other's, because Agent Tower cannot move them at a supervisor's request. While Agent Tower keeps the supervisors, a supervisor cannot suggest a draft answer or archive conversations.

When VS Code windows carry out requests, a supervisor can open a new conversation only in the VS Code window that shows the supervisor, and only if that window's first folder is the folder requested. In that case Agent Tower carries out requests only while the supervisor is open in a VS Code window; for requests that the background process carries out, see [Supervisors in the background](#supervisors-in-the-background).

## See also

- [Work plan](work-plan.md)
- [Messages between conversations](messages.md)
- [The protocol](protocol.md#who-keeps-the-supervisors)
