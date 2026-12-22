# Tasks that start a new conversation

Use a task that starts a new conversation when the work doesn't need the history of earlier runs. On each run, the task starts a conversation in the folder you choose and sends it your prompt. When you make the task, you choose an ordinary or temporary conversation and set the agent, model, effort and mode. A model can't ask for either kind of task (see [Tasks a model asks for](scheduled-tasks-models.md)).

Choose a temporary conversation if you only read the result in the **Scheduled tasks** view. It stays out of the **Conversations** list. Unless you open it, Agent Tower deletes it a few minutes after its turn ends. See [Temporary conversations](#temporary-conversations).

The user setting `agentTower.chat.scheduledNewConversations` turns these tasks on or off and defaults to `true`. It works only while `agentTower.chat.scheduledTasks` is also on. If you turn off `agentTower.chat.scheduledNewConversations`, the tasks don't run, but you can still delete them. They stay in the **Scheduled tasks** view, marked `It starts a new conversation each time, which runs only while agentTower.chat.scheduledNewConversations is on`.

You make one in the same **New Scheduled Task** form as any other task: see [Make a task](scheduled-tasks.md#make-a-task).

## Make one

In the **New Scheduled Task** form, open the **Conversation** list. Under **Each time** at the end of the list, choose **Start a new conversation** or **Start a new temporary conversation**. Either choice replaces the conversation choice with the same fields:

- **Folder**: Choose the folder the new conversation will work in. This window's folders come first, marked `(this window)`, followed by folders VS Code trusts in other windows on this machine.
- **Agent**: Choose Claude Code, Codex, Antigravity or OpenCode. The list leaves out agents you turn off in `agentTower.sessions.newConversationAgents` and agents whose program Agent Tower can't find on this machine. If you edit a task, its agent stays in the list. See [Choose which agents are offered](conversations.md#choose-which-agents-are-offered).

  If you select **Start a new temporary conversation** with Antigravity as the agent, the form shows `Antigravity cannot start temporary conversations.` under **Agent**. If you choose **Create** or **Save**, the form shows `Antigravity cannot start temporary conversations. Choose another agent, or Start a new conversation.` and saves nothing.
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

Only tasks that start ordinary conversations keep or archive them; Agent Tower deletes temporary conversations instead (see [Temporary conversations](#temporary-conversations)). Agent Tower keeps the conversations started by the task's latest 20 runs. Once that limit is reached, each new run archives the oldest conversation. You can still find it under **Archived** in the **Conversations** list.

When you delete the task, the dialog says: `It stops running. The conversations it started are archived, each once it is no longer running; archived conversations can be found under Archived in the Conversations list.`

To archive a conversation, Agent Tower needs a VS Code window with its folder open. The conversation must also appear in that window's **Conversations** list. Without such a window, Agent Tower tries again every minute.

## Temporary conversations

Choose **Start a new temporary conversation** with Claude Code, Codex or OpenCode. Each run starts a conversation as described in [What each run does](#what-each-run-does), but the conversation is temporary from the start. In the **Scheduled tasks** view, the task's row says `New temporary conversation in <folder> — <agent>`.

The conversation stays out of the **Conversations** list and its counts in every VS Code window on this machine. Its name includes the task name and the run's date. If you open it, its chat tab's title starts with an hourglass (⏳).

### When it is deleted

The countdown starts when the run's turn ends. It lasts `agentTower.temporaryConversations.deleteAfterMinutes` minutes (default `10`), the same setting as for temporary conversations you start yourself. Background commands and sub-agents left running after the turn don't delay deletion. Deleting the conversation stops them.

While the turn is running or waiting for your approval or answer, the countdown doesn't start. Agent Tower leaves the turn running and doesn't delete anything. You need to open the conversation before anyone can respond. If the run sent nothing, for example because the conversation didn't offer the task's mode, Agent Tower deletes the conversation at once.

No notification or line at the top of the **Conversations** list appears when the countdown starts. To check the time left, expand the task's arrow in the **Scheduled tasks** view. Beside **Open Conversation**, the run shows `Temporary conversation: deleted in <n> minutes`, where `<n>` is the number of minutes left.

Agent Tower's background process deletes the conversation even if no VS Code window is open. It keeps running until it has deleted the conversations that are due. If the process isn't running when a conversation is due, for example because the machine was off, it deletes the conversation when it runs again.

For the items Agent Tower removes, see [What is deleted](temporary-conversations.md#what-is-deleted). After deletion, the run keeps its result and summary in the **Scheduled tasks** view and on the task's **Show All Runs** tab. It shows `The temporary conversation was deleted` in place of **Open Conversation**.

### If you open it

Select **Open Conversation** under the run to open the conversation in a tab. Opening it cancels its countdown. From then on, it works like a temporary conversation you started yourself. See [Temporary conversations](temporary-conversations.md).

When you close its last tab, Agent Tower stops any turn still running, including one waiting for your permission or answer. The countdown starts again. The notification `Temporary conversation "<title>" was closed. It will be deleted in <n> minutes.` offers **Keep**, **Delete Now** and **Open**, as described in [After you close it](temporary-conversations.md#after-you-close-it).

Choose **Keep** to make it an ordinary conversation. It returns to the **Conversations** list under `Ungrouped`, and the task no longer manages it.

### The next run

Agent Tower skips a run if the conversation from the task's previous run is still in its turn or is waiting for your approval or answer. The run's result is **Skipped**: `the conversation its last run started was still running`. Once that conversation's countdown starts, the next run can start even if work from the turn is still running in the background.

If you opened the previous run's conversation, it holds back the next run while its countdown hasn't started and it's in a turn, waiting for you or running work in the background. A conversation you kept doesn't hold back the next run.

### Delete the task

When you delete the task, the dialog says: `It stops running. Its temporary conversations are deleted: those counting down at once, one still in its turn once that turn ends. One you opened from a run is deleted as any temporary conversation, once you close it, unless you keep it.`

The rule in [Kept and archived conversations](#kept-and-archived-conversations) that keeps conversations from the latest 20 runs and archives older ones doesn't apply to these tasks. Agent Tower archives none of their conversations.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [Manage scheduled tasks](scheduled-tasks-manage.md)
- [How scheduled tasks run](scheduled-tasks-runs.md)
- [Temporary conversations](temporary-conversations.md)
