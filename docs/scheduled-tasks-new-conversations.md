# Tasks that start a new conversation

Such a task starts a new conversation on each run, in the folder you choose, and sends it your prompt. You can set the agent, model, effort and mode for those conversations. Use this option when the work doesn't need the history from earlier runs. A model can't ask for this kind of task (see [Tasks a model asks for](scheduled-tasks-models.md)).

Turn on the user setting `agentTower.chat.scheduledNewConversations` (default: `false`). It works only while `agentTower.chat.scheduledTasks` is also on. With `agentTower.chat.scheduledNewConversations` off, these tasks stay in the **Scheduled tasks** view, marked `It starts a new conversation each time, which runs only while agentTower.chat.scheduledNewConversations is on`. You can still delete them.

You make one in the same **New Scheduled Task** form as any other task: see [Make a task](scheduled-tasks.md#make-a-task).

## Make one

In the **New Scheduled Task** form, open the **Conversation** list. Choose **Start a new conversation** under **Each time** at the end of the list. These fields replace the conversation choice:

- **Folder**: Choose the folder the new conversation will work in. This window's folders come first, marked `(this window)`, followed by folders VS Code trusts in other windows on this machine.
- **Agent**: Choose Claude Code, Codex, Antigravity or OpenCode. The list leaves out the agents you turn off in `agentTower.sessions.newConversationAgents` and those whose program Agent Tower can't find on this machine, except the agent of the task you are editing (see [Choose which agents are offered](conversations.md#choose-which-agents-are-offered)).
- **Model**, **Effort** and **Mode**: An empty box says `The agent's default` and uses that default in the new conversation. For **Mode**, use the value shown in the box's suggestions, such as `acceptEdits` for Claude Code or `ask` for Codex; menu labels such as **Edit automatically** aren't valid values.

**Model** suggests models for the selected agent. The suggestions for **Effort** and **Mode** come from a conversation with that agent, if the background process has one open. You can type any value in these three boxes. An unsupported **Effort** or **Mode** value causes the run to fail with `the new conversation does not offer the effort or mode the task names`.

Set the rest of the form as described in [Make a task](scheduled-tasks.md#make-a-task). **Run while VS Code is closed** is on by default for Claude Code, Codex and OpenCode because the background process can start a conversation with any of them when no VS Code window is open. For Antigravity, the option is off and greyed out, and the form says `Antigravity cannot start a conversation while no VS Code window is open, so this task runs only while VS Code is open.`

You can save the task only if VS Code trusts the folder you chose. Otherwise, the form shows `Not saved: its folder is not trusted` followed by the folder.

## A mode that runs every tool without asking

In the **Mode** box, look for `(runs every tool without asking)` after suggestions that skip approval for all tools. These include Claude Code's **Bypass permissions** (`bypassPermissions`), Codex's **Full access** (`full-access`), any OpenCode mode while `agentTower.chat.opencode.askPermissions` is off, and any Antigravity mode while the first [channel](antigravity-setup.md#choose-how-agy-starts) of `agentTower.chat.antigravity.channels` passes `--dangerously-skip-permissions` in its `args`.

If you choose **Create** or **Save** with such a mode, Agent Tower opens a dialog titled `"<name>" runs its conversations without asking`. It says: `Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files and reaches the network as it sees fit, as soon as the task runs. Make the task only if that is what you want.`

Choose **Create Anyway** to save the task. If you close the dialog, nothing is saved and the form says `Not saved: the new conversations would run every tool without asking, which you did not confirm.`

Before sending the prompt on each run, Agent Tower checks the mode the new conversation started in. It withholds the prompt and pauses the task if the mode skips approval for all tools without your confirmation for this task. It also pauses without sending the prompt if the mode permits more tool actions without approval than the mode it found on earlier runs.

In both cases, the task shows `the conversation now runs with wider permissions than when the task was made` (see [When a task pauses itself](scheduled-tasks-runs.md#when-a-task-pauses-itself)). This can happen if you leave **Mode** at the agent's default and that default changes. **Resume** opens `Resume "<name>"?` with the same warning; confirming with **Resume** there lets the task run with those permissions from then on.

## What each run does

On each run, the background process starts a new conversation in the selected folder with the agent, model, effort and mode set for the task. It sends the task's prompt below the first line described in [The message the conversation gets](scheduled-tasks-runs.md#the-message-the-conversation-gets).

No tab opens for the new conversation. You can find it in the **Conversations** list in a window that has the task's folder open. When the turn ends, Agent Tower names the conversation after the task and the run's date, in the task's time zone, for example `Morning triage 2026-12-21`.

In the **Scheduled tasks** view, the task's row shows `New conversation in <folder> — <agent>` where other tasks show a conversation name. Use the arrow beside the task to see its runs. Under any run that started a conversation, select **Open Conversation** to view it in a tab.

Agent Tower skips a run if the conversation from the task's previous run is still in a turn, is waiting for you to approve or answer something, or has work running in the background. The result is **Skipped**: `the conversation its last run started was still running`.

If no VS Code window is open, the background process must have loaded the agents before the task can run. See [With no window open](scheduled-tasks-closed.md#with-no-window-open).

## Kept and archived conversations

Agent Tower keeps the conversations started by the task's latest 20 runs. Once that limit is reached, each new run archives the oldest conversation. You can still find it under **Archived** in the **Conversations** list.

When you delete the task, the dialog says: `It stops running. The conversations it started are archived, each once it is no longer running; archived conversations can be found under Archived in the Conversations list.`

To archive a conversation, Agent Tower needs a VS Code window with its folder open. The conversation must also appear in that window's **Conversations** list. Without such a window, Agent Tower tries again every minute.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [Manage scheduled tasks](scheduled-tasks-manage.md)
- [How scheduled tasks run](scheduled-tasks-runs.md)
