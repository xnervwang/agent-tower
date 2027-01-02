# Tasks that start a new conversation

If your work doesn't need the history of earlier runs, set your scheduled task to start a new conversation each time. You can also set a [task that runs a command](scheduled-tasks-commands.md#wake-a-new-conversation-each-time) to start a new conversation each time it sends the command's result.

When you make the task, you choose an ordinary or [temporary](#temporary-conversations) conversation and set the agent, model, effort and mode. The model can specify the folder and agent when it asks for a task that starts either kind of conversation. You must approve the request before the task can run. Each new conversation the task starts uses the agent's own default model, effort and permission mode. See [Tasks a model asks for](scheduled-tasks-models.md).

Choose a temporary conversation if you only read the result in the **Scheduled tasks** view. The conversation stays out of the **Conversations** list. Unless you open it, Agent Tower deletes it a few minutes after its turn ends. See [Temporary conversations](#temporary-conversations).

The user setting `agentTower.chat.scheduledNewConversations` turns these tasks on or off and defaults to `true`. It works only while `agentTower.chat.scheduledTasks`, the setting for all scheduled tasks, is also on. If you turn off `agentTower.chat.scheduledNewConversations`, the tasks don't run, but you can still delete them. They stay in the **Scheduled tasks** view, marked `It starts a new conversation each time, which runs only while agentTower.chat.scheduledNewConversations is on`.

## Make one

In the **New Scheduled Task** form, open the **Conversation** list. Under **Each time** at the end of the list, choose **Start a new conversation** or **Start a new temporary conversation**. Either choice adds these fields to the form:

- **Folder**: Choose the folder the new conversation will work in. This window's folders come first, marked `(this window)`, followed by folders VS Code trusts in other windows on this machine.
- **Agent**: Choose Claude Code, Codex, Antigravity or OpenCode. The list leaves out agents you turn off in `agentTower.sessions.newConversationAgents` and agents whose program Agent Tower can't find on this machine. If you edit a task, its agent stays in the list. See [Choose which agents are offered](conversations.md#choose-which-agents-are-offered).

  With Antigravity selected, you can choose **Start a new temporary conversation** and save the task. Agent Tower checks the version of `agy` on the machine that runs the task. If the version is older than 1.5.19 or Agent Tower can't read it, the run fails without starting a conversation. In the task's list of runs, the entry of such a run with 1.5.18 reads `its agent cannot start temporary conversations (Antigravity CLI 1.5.18 cannot delete conversations; update it to 1.5.19 or later)`.
- **Model**, **Effort** and **Mode**: Leave a box empty to use the agent's default in the new conversation. The empty box shows `The agent's default`. For **Mode**, type a name from the agent's mode menu, such as `Accept edits` for Claude Code or `Full access` for Codex, or choose one of the box's suggestions.

**Model** suggests models for the selected agent. The suggestions for **Effort** and **Mode** come from a conversation with that agent, if the background process has one open. You can type any value in **Model** and **Effort**, and in **Mode** for OpenCode. For Claude Code, Codex and Antigravity, the form checks your **Mode** entry when you choose **Create** or **Save**; if the entry doesn't match a mode value or name, the form rejects it and lists the names shown in the agent's mode menu. An unsupported **Effort** or **Mode** value causes the run to fail with `the new conversation does not offer the effort or mode the task names`.

Set the rest of the form as described in [Make a task](scheduled-tasks.md#make-a-task). The background process can start conversations with Claude Code, Codex and OpenCode on its own, so **Run while VS Code is closed** is on by default for those agents. For Antigravity, the option is off and greyed out, and the form says `Antigravity cannot start a conversation while no VS Code window is open, so this task runs only while VS Code is open.`

You can save the task only if VS Code trusts the folder you chose. Otherwise, the form shows `Not saved: its folder is not trusted` followed by the folder.

## A mode that runs every tool without asking

In the **Mode** box, look for `(runs every tool without asking)` after suggestions that skip approval for all tools. These include Claude Code's **Bypass permissions** (`bypassPermissions`), Codex's **Full access** (`full-access`), any OpenCode mode while `agentTower.chat.opencode.askPermissions` is off, and any Antigravity mode while the first [channel](antigravity-setup.md#choose-how-agy-starts) of `agentTower.chat.antigravity.channels` passes `--dangerously-skip-permissions` in its `args`.

If you choose **Create** or **Save** with such a mode, Agent Tower opens a dialog titled `"<name>" runs its conversations without asking`. It says: `Its new conversations run every tool without asking: with nobody watching, the agent runs commands, edits files and reaches the network as it sees fit, as soon as the task runs. Make the task only if that is what you want.`

To save the task, choose **Create Anyway** for a new task or **Save Anyway** for changes to an existing one. If you close the dialog, nothing is saved and the form says `Not saved: the new conversations would run every tool without asking, which you did not confirm.`

Before sending the prompt on each run, Agent Tower checks the mode the new conversation started in. It withholds the prompt and pauses the task if the mode skips approval for all tools without your confirmation for this task. It also pauses without sending the prompt if the mode permits more tool actions without approval than the mode it found on earlier runs.

In both cases, the task shows `the conversation now runs with wider permissions than when the task was made` (see [When a task pauses itself](scheduled-tasks-runs.md#when-a-task-pauses-itself)). If you leave **Mode** empty, this happens when the agent's default mode changes to a wider one. Choose **Resume** to open the `Resume "<name>"?` dialog and see the warning again. Choose **Resume** in the dialog to let the task run with the wider permissions from then on.

## What each run does

Each time the task runs, the background process starts a new conversation in the folder you chose. The message it sends has an opening line, then the task's prompt; see [The message the conversation gets](scheduled-tasks-runs.md#the-message-the-conversation-gets).

No tab opens for the new conversation. You can find it in the **Conversations** list in a window that has the task's folder open. When the turn ends, Agent Tower names the conversation after the task and the run's date, in the task's time zone, for example `Morning triage 2026-12-21`.

In the **Scheduled tasks** view, the task's row shows `New conversation in <folder> — <agent>` where other tasks show a conversation name. Use the arrow beside the task to see its runs. Under any run that started a conversation, select **Open Conversation** to view it in a tab.

Agent Tower skips a run if the conversation from the task's previous run is still in a turn, is waiting for you to approve or answer something, or has work running in the background. The result is **Skipped**: `the conversation its last run started was still running`.

If no VS Code window is open, the background process must have loaded the agents before the task can run. See [With no window open](scheduled-tasks-closed.md#with-no-window-open).

## Kept and archived conversations

For ordinary conversations, Agent Tower keeps those from the task's latest 20 runs. Once that limit is reached, each new run archives the oldest conversation. You can still find it under **Archived** in the **Conversations** list.

When you delete the task, the dialog says: `It stops running. Each conversation it started is archived once nothing is running in it. You can find them under Archived in the Conversations list.`

To archive a conversation, Agent Tower needs a VS Code window with its folder open. The conversation must also appear in that window's **Conversations** list. Without such a window, Agent Tower tries again every minute.

## Temporary conversations

Choose **Start a new temporary conversation** with Claude Code, Codex, OpenCode or Antigravity; Antigravity needs `agy` 1.5.19 or later on the machine where the task runs. Each run starts a conversation as described in [What each run does](#what-each-run-does), but the conversation is temporary from the start. In the **Scheduled tasks** view, the task's row says `New temporary conversation in <folder> — <agent>`.

The conversation stays out of the **Conversations** list and its counts in every VS Code window on this machine. Its name includes the task name and the run's date. If you open it, its chat tab's title starts with an hourglass (⏳).

### When it is deleted

The countdown starts when the run's turn ends. It lasts `agentTower.temporaryConversations.deleteAfterMinutes` minutes (default `10`), the same setting as for temporary conversations you start yourself. Background commands and sub-agents left running after the turn don't delay deletion. Deleting the conversation stops them.

While the turn is running, even if it's waiting for your approval or answer, Agent Tower leaves it running without starting the countdown or deleting anything. You need to open the conversation before anyone can respond. If the run sent nothing, for example because the conversation didn't offer the task's mode, Agent Tower deletes the conversation at once.

No notification or line at the top of the **Conversations** list appears when the countdown starts. To check the time left, expand the task's arrow in the **Scheduled tasks** view. Beside **Open Conversation**, the run shows `Temporary conversation: deleted in <n> minutes`.

Agent Tower's background process deletes the conversation even if no VS Code window is open. It keeps running until it has deleted the conversations that are due. The next time the process starts, it deletes any conversation that came due while it was stopped, for example while the machine was off.

For the items Agent Tower removes, see [What is deleted](temporary-conversations.md#what-is-deleted). After deletion, the run keeps its result and summary in the **Scheduled tasks** view and on the task's **Show All Runs** tab. It shows `The temporary conversation was deleted` in place of **Open Conversation**.

### If you open it

Select **Open Conversation** under the run to open the conversation in a tab. Opening it cancels any countdown. From then on, it works like a temporary conversation you started yourself. See [Temporary conversations](temporary-conversations.md).

When you close its last tab, Agent Tower stops any turn still running, including one waiting for your permission or answer. The countdown starts. The notification `Temporary conversation "<title>" was closed. It will be deleted in <n> minutes.` offers **Keep**, **Delete Now** and **Open**, as described in [After you close it](temporary-conversations.md#after-you-close-it).

Choose **Keep** to make it an ordinary conversation. It appears in the **Conversations** list under `Ungrouped`, and the task no longer manages it.

### The next run

Agent Tower skips a run if the conversation from the task's previous run is still in its turn or is waiting for your approval or answer. The run's result is **Skipped**: `the conversation its last run started was still running`. Once that conversation's countdown starts, the next run can start even if work from the turn is still running in the background.

Opening the previous run's conversation can delay the next run. Until its countdown starts, the conversation holds back the next run if it's in a turn, waiting for you or running work in the background. If you choose **Keep**, the next run can start regardless of what that conversation is doing.

### Delete the task

When you delete the task, the dialog says: `It stops running. Its temporary conversations are deleted now, except one still in its turn, which is deleted when that turn ends. One you opened from a run is deleted after you close it, like any other temporary conversation, unless you keep it.`

The rule in [Kept and archived conversations](#kept-and-archived-conversations) that keeps conversations from the latest 20 runs and archives older ones doesn't apply to these tasks.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [Manage scheduled tasks](scheduled-tasks-manage.md)
- [How scheduled tasks run](scheduled-tasks-runs.md)
- [Temporary conversations](temporary-conversations.md)
