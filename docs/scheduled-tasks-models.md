# Tasks a model asks for

In Claude Code, Codex and OpenCode, the model can request a [scheduled task](scheduled-tasks.md) for its own conversation.

## What a model can ask for

If you ask the model to check something again tomorrow morning, it can ask Agent Tower to schedule a prompt for the same conversation. The task waits for your approval before it can run.

With scheduled tasks on, the default token mode, **All features**, gives the model the scheduled-task tools. In **Custom** mode, the model has the tools when scheduled tasks and `agentTower.chat.scheduleTools` are both on. See [Token costs](token-costs.md#what-each-feature-adds). Claude Code uses the `schedules` skill. Codex and OpenCode use `schedule_create`, `schedule_list`, `schedule_update` and `schedule_delete`. An Antigravity conversation has none of these tools, so its model can't ask for a task.

In Claude Code and Codex, a conversation that started before you turned on the tools doesn't get them; start a new one. Only a conversation that Agent Tower's background process runs can ask for a task. Agent Tower checks that the request came from that conversation's own tool call and refuses requests from elsewhere, including `claude` in a terminal.

A task the model creates is held to these limits:

- It sends only to its own conversation.
- It runs at most once every 5 minutes.
- In each conversation, up to 5 of the model's tasks can be active, paused or waiting for your approval at one time. Rejecting a task cancels it. Ended and cancelled tasks don't count.
- By default, a task expires 7 days after the model requests it. Time spent waiting for your approval counts. The model can choose any number of days greater than 0 and up to 30. If it specifies a duration when it updates the task, that period starts at the time of the update.
- Each run times out after two hours unless the model sets a time limit from 1 minute to 24 hours.

The model can list, change or delete only the tasks that its conversation created or that send to it. It cannot start a run itself. What a delete does depends on who created the task: see [When the model deletes a task](#when-the-model-deletes-a-task).

When the model lists the tasks in its conversation, each line starts with the number you see in **Scheduled tasks** (such as `#3`), followed by the task's name and id. You can ask the model to change or delete a task by number. It looks up the task's id in the list and passes it to its tools.

You control the permission mode, the folder's trust and whether the task can run while VS Code is closed. For tasks a model creates, **Run while VS Code is closed** is on by default unless the agent needs an open VS Code window to continue the conversation.

## Approve or reject a model's task

Each task the model makes needs your approval, and so does each change it makes to a task's prompt or run times. The task cannot run while its row in the **Scheduled tasks** view says **Waiting for your approval**. Choose **Approve…** to review it or **Reject** to cancel it. You can also review the request on the chat page: see [Over the message box](scheduled-tasks-manage.md#over-the-message-box).

The **Approve…** dialog shows the destination conversation under **Sends to**, the run times and time zone under **When**, and the end date under **Ends**. **Asked for by** identifies the requester, **Revision** gives the version number, and **Prompt** shows the full prompt. Choose **Approve** in the dialog to approve that version only. If the task has changed since the view loaded the list, it stays unapproved and Agent Tower asks you to review it again.

**Reject** asks you to confirm: `It will not run. The conversation that asked for it is not told.` If you confirm, the task ends as **Cancelled**.

## When the model deletes a task

When the model deletes a task its conversation created, Agent Tower stops the task and deletes its run history, as [**Delete**](scheduled-tasks-manage.md#run-pause-edit-and-delete) does in **Scheduled tasks**. You see no dialog or notification. The model can ask to delete other tasks, including ones you created, only if they send to its conversation. Agent Tower pauses such a task if it's active or waiting for your approval. If it's already paused for another reason or has ended, nothing changes and you see no notification.

When Agent Tower pauses the task, its row says `Paused: its conversation asked to stop it`. You get one notification with the conversation title and the task number and name, such as `#3 "Morning triage"`. Only one VS Code window shows it. That window must be outside Restricted Mode and have `agentTower.chat.scheduledTasks` on. If no window is connected to Agent Tower's background process when the model asks, the notification appears once a window that can show it connects.

Choose **Delete** in the notification to remove the task and its run history without another prompt. The task's conversation stays as it is. **Keep** restores the task to its previous state: it runs on its schedule again or waits for your approval again. If you close the notification without choosing, the task stays paused. You can choose **Resume** or **Delete** on its row later. Agent Tower tells the model whether its request deleted the task or paused it for you to decide.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [Manage scheduled tasks](scheduled-tasks-manage.md)
- [Token costs](token-costs.md#what-each-feature-adds)
