# Tasks a model asks for

In Claude Code, Codex and OpenCode, the model can request a task for its own conversation. You decide whether the task can run.

## What a model can ask for

If you ask the model to check something again tomorrow morning, it can ask Agent Tower to schedule a prompt for the same conversation. The task waits for your approval before it can run.

The model has these tools by default. It has them while scheduled tasks are on and your token mode is **All features**, the default, or **Custom** with `agentTower.chat.scheduleTools` on. See [Token costs](token-costs.md#what-each-feature-adds). Claude Code uses the `schedules` skill. Codex and OpenCode use `schedule_create`, `schedule_list`, `schedule_update` and `schedule_delete`. An Antigravity conversation has none of these tools, so its model can't ask for a task.

In Claude Code and Codex, start a new conversation if you turned on the tools after your conversation started. Only a conversation that Agent Tower's background host runs can ask for a task. Agent Tower checks that the request came from that conversation's own tool call and refuses requests from elsewhere, including `claude` in a terminal.

A task the model creates sends only to its own conversation and can run at most once every 5 minutes. A conversation can have at most 5 tasks of its own that may still run. Each task must end: it expires after 7 days unless the model specifies another number of days, up to 30. The model can set a time limit of 1 minute to 24 hours for each run.

You control the permission mode, the folder's trust and whether the task can run while VS Code is closed. **Run while VS Code is closed** is on by default for tasks a model creates, unless the conversation's agent cannot continue a conversation while no VS Code window is open.

## Approve or reject a model's task

Each new task or change the model makes to a task's prompt or run times needs your approval. The task cannot run while its row says **Waiting for your approval**. Choose **Approve…** to review it or **Reject** to cancel it. You can also review the request above the message box: [On the chat page](scheduled-tasks-manage.md#on-the-chat-page).

The **Approve…** dialog shows the conversation the task sends to, its run times and time zone, when it ends, who asked for it, its version number and the full prompt. You approve only that version. If the task has changed since Agent Tower read the list, Agent Tower leaves it unapproved and asks you to review it again.

**Reject** asks you to confirm: `It will not run. The conversation that asked for it is not told.` If you confirm, the task ends as **Cancelled**.

The model can list, change or stop only tasks its conversation created or tasks that send to that conversation. It cannot start a run itself. If the model asks to delete a task, Agent Tower pauses it and shows `Paused: its conversation asked to stop it`. You can then resume or delete it.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [Manage scheduled tasks](scheduled-tasks-manage.md)
- [Token costs](token-costs.md#what-each-feature-adds)
