# Tasks that start a new conversation

You can schedule a task to start a new conversation each time it runs. Each run sends your prompt to a new conversation in the folder you choose, with your choice of agent, model, effort and mode. Use this for work like a morning project check when you don't need the history from earlier runs. A model can only ask for a task that sends a prompt to its own conversation (see [Tasks a model asks for](scheduled-tasks-models.md)).

Turn on the user setting `agentTower.chat.scheduledNewConversations` (default: `false`). It works only while `agentTower.chat.scheduledTasks` is also on. While `agentTower.chat.scheduledNewConversations` is off, these tasks stay in the **Scheduled tasks** view, marked `It starts a new conversation each time, which runs only while agentTower.chat.scheduledNewConversations is on`. They do not run, but you can still delete them.

You make one in the same **New Scheduled Task** form as any other task: see [Make a task](scheduled-tasks.md#make-a-task).

## Make one

In the **New Scheduled Task** form, open the **Conversation** list. Choose **Start a new conversation** under **Each time** at the end of the list. The form replaces the conversation's fields with these fields for the new conversation:

- **Folder**: Choose the folder the new conversation will work in. This window's folders come first, marked `(this window)`, followed by folders VS Code trusts in other windows on this machine. Each window records whether its folders are trusted while scheduled tasks are on.
- **Agent**: Choose Claude Code, Codex, Antigravity or OpenCode.
- **Model**, **Effort** and **Mode**: Leave any of these boxes empty to use the agent's default for that field in a new conversation. Each empty box says `The agent's default`. For **Mode**, use the value shown in the box's suggestions, such as `acceptEdits` for Claude Code or `ask` for Codex; menu labels such as **Edit automatically** aren't valid values.

When you choose an agent, **Model** suggests that agent's models. If the background host has a conversation open with that agent, **Effort** and **Mode** suggest the values that conversation offers. You can type any value in these three boxes. If the new conversation doesn't offer the effort or mode you typed, the run fails with `the new conversation does not offer the effort or mode the task names`.

Set the name, prompt, **When**, time zone and two run options as described in [Make a task](scheduled-tasks.md#make-a-task). **Run while VS Code is closed** is on by default for Claude Code, Codex and OpenCode because the background host can start a conversation with any of them when no VS Code window is open. For Antigravity, the option is off and greyed out, and the form says `Antigravity cannot start a conversation while no VS Code window is open, so this task runs only while VS Code is open.`

You can save the task only if VS Code trusts the folder you chose. Otherwise, the form shows `Not saved: its folder is not trusted` followed by the folder.

## A mode that runs every tool without asking

In the **Mode** box, `(runs every tool without asking)` follows each suggestion that lets the agent run every tool without asking you first. These include Claude Code's **Bypass permissions** (`bypassPermissions`), Codex's **Full access** (`full-access`), any OpenCode mode while `agentTower.chat.opencode.askPermissions` is off, and any Antigravity mode while the first channel of `agentTower.chat.antigravity.channels` passes `--dangerously-skip-permissions` in its `args`.

If you choose **Create** or **Save** for a task whose new conversations would run this way, Agent Tower opens a dialog titled `"<name>" runs its conversations without asking`. It says: `Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files and reaches the network as it sees fit, as soon as the task runs. Make the task only if that is what you want.`

Choose **Create Anyway** to save the task. If you close the dialog, nothing is saved and the form says `Not saved: the new conversations would run every tool without asking, which you did not confirm.`

Before sending the prompt on each run, Agent Tower checks the mode the new conversation started in. If that mode runs every tool without asking and you didn't confirm this for the task, or if it allows more to run without asking than the mode Agent Tower found on earlier runs, Agent Tower withholds the prompt and pauses the task with `the conversation now runs with wider permissions than when the task was made` (see [When a task pauses itself](scheduled-tasks-runs.md#when-a-task-pauses-itself)). This can happen if you leave **Mode** at the agent's default and that default changes.

Choosing **Resume** opens `Resume "<name>"?` with the same warning; choose **Resume** in the dialog to let the task run with those permissions from then on.

## What each run does

At each run, the background host starts a new conversation in the task's folder using the task's agent, model, effort and mode. It sends the task's prompt below the first line described in [The message the conversation gets](scheduled-tasks-runs.md#the-message-the-conversation-gets). The turn this starts does not count as yours.

No tab opens for the new conversation. You can find it in the **Conversations** list in a window that has the task's folder open. When the turn ends, Agent Tower names the conversation after the task and the date of the run in the task's time zone, for example `Morning triage 2026-12-21`.

In the **Scheduled tasks** view, the task's row shows `New conversation in <folder> — <agent>` where other tasks show a conversation name. Expand the task's arrow and select **Open Conversation** under any run that started a conversation to open it in a tab.

Agent Tower skips a run if the conversation from the task's previous run is still in a turn, is waiting for you to approve or answer something, or has work running in the background. The result is **Skipped**: `the conversation its last run started was still running`.

If no VS Code window is open, the background host must have loaded the agents before the task can run. See [With no window open](scheduled-tasks-closed.md#with-no-window-open).

## Kept and archived conversations

Agent Tower keeps the conversations started by the task's latest 20 runs. When a new run would bring the count above 20, Agent Tower archives the oldest conversation. You can still find it under **Archived** in the **Conversations** list, just as if you had chosen **Archive** on its row.

When you delete the task, the dialog says: `It stops running. The conversations it started are archived, each once it is no longer running; archived conversations can be found in the session list.` If you confirm, Agent Tower archives every conversation the task started. If a conversation is in a turn, waiting for you, or running work in the background, Agent Tower waits until it stops before archiving it.

Agent Tower archives a conversation through a VS Code window that has the conversation's folder open and shows it in the **Conversations** list. If you have no such window open, the conversation waits to be archived. Agent Tower tries again every minute.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [Manage scheduled tasks](scheduled-tasks-manage.md)
- [How scheduled tasks run](scheduled-tasks-runs.md)
