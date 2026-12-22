# Manage scheduled tasks

You can see your [scheduled tasks](scheduled-tasks.md) and their latest runs in the **Scheduled tasks** view or in the [Agent map](chat.md#agent-map) on a conversation's chat page.

## Use the Scheduled tasks view

Use **Agent Tower: Show Scheduled Tasks** to open the **Scheduled tasks** view. It lists tasks from every project on this machine, grouped by the folder of each task's conversation. This window's folders come first.

### What a row shows

Each row shows the task's name, the count of unseen run results and the conversation title. Click the title to open the conversation.

Each row has a line that shows how often the task runs, with common cron schedules shown in words followed by the cron line as written in the task, for example `Every day at 09:00 · 0 9 * * *`. For a task that runs at an interval in minutes, you see only the interval, for example `Every 30 minutes`. You also see words for hourly runs at a given minute, daily runs at a given time, and runs at a given time on selected days of the week or month. Monday to Friday is `Weekdays`; Saturday and Sunday is `Weekends`. Other cron lines appear as written, without words. A one-time task shows its date and time, for example `Once · Dec 22, 14:17`.

Point at the line to see the whole schedule and its time zone, for example `Cron: 0 9 * * * · Time zone: America/Los_Angeles`. With VS Code's display language set to Simplified Chinese, the schedule words are Chinese, for example `每天 09:00 · 0 9 * * *`. The time left before a one-time task is deleted, the **关闭时也运行** button label and the text you see when you point at the button are also in Chinese; the view's other text stays English.

The schedule and next run time use the task's time zone. An example next run time is `Mon, Dec 21, 09:03 PST`. Point at the time to see the full time zone name. The row shows the task's state or the result of its last run. For a result, it gives the reason and how long ago the run ended.

| A row says | It means |
| --- | --- |
| Nothing | The task is active and runs at its times |
| **Not run yet** | The task has not run |
| **Paused** | You paused it |
| **Paused:** and a reason, in red | The scheduler paused it: [When a task pauses itself](scheduled-tasks-runs.md#when-a-task-pauses-itself) |
| **Paused: its conversation asked to stop it** | Its conversation's model asked to delete it: [Tasks a model asks for](scheduled-tasks-models.md) |
| **Waiting for your approval** | A model made or changed it: [Tasks a model asks for](scheduled-tasks-models.md) |
| **Ran once; finished** | A one-time task that has run, whether the run is done, failed, timed out or has an unknown result |
| **Expired** | Its end date has passed: [Tasks a model asks for](scheduled-tasks-models.md) |
| **Missed: too late to catch up** | A one-time task whose prompt was not sent: [Missed times](scheduled-tasks-runs.md#missed-times) |
| **Cancelled** | You rejected it |
| **Runs on** and a machine's name | It was made on another machine that shares your home folder |

Agent Tower's background process deletes a one-time task and its run history a set number of days after it runs or is missed, just as **Delete** does. The conversation the task sent its prompt to or started stays as it is. Set the number of days with `agentTower.chat.scheduledTasksRemoveOneTimeAfterDays`. The default is `3`; set it to `0` to keep one-time tasks until you delete them. Until deletion, the row shows the time left, for example `Removed automatically in 3 days`. With less than a day left, it counts hours, then minutes. Point at the countdown to see the deletion time and the setting.

Deletion happens while the background process runs, even with no VS Code window open. Nothing is deleted while `agentTower.chat.scheduledTasks` or `agentTower.chat.runInBackground` is off. Automatic deletion skips repeating tasks and one-time tasks that have yet to run, await your approval, are paused, have expired or were rejected.

Some rows are read-only. A task made by a newer version of Agent Tower can be changed only after you update. A task made on another machine that shares your home folder says `It runs on <machine>, which keeps its schedule`. The task runs only on that machine, and you cannot delete it from this one.

If this version of Agent Tower doesn't recognize the task's agent, the row says `Its agent is not one this version of Agent Tower knows; update Agent Tower to run or change it`. The task does not run, and no other agent runs it instead.

### Run, pause, edit and delete

Point at a row or move focus to it to see **Run now**, **Pause** or **Resume**, **Edit** and **Delete**. If a button is greyed out, point at it to see why.

**Run now** is available for active tasks and tasks you've paused. It's unavailable while the task awaits approval or has a run waiting or under way. For a repeating task, **Run now** adds one run and leaves the next scheduled time unchanged.

For a one-time task, including one you've paused, **Run now** uses the task's one run. Its scheduled time does not start a second run, even if the first is still waiting or under way. When the run ends, the task shows **Ran once; finished**, or **Missed: too late to catch up** if the prompt was not sent. The days before automatic deletion count from then.

Choose **Pause** to stop a task until you choose **Resume**. To pause every active task, choose **Pause All** at the top of the view or use **Agent Tower: Pause All Scheduled Tasks**. Neither asks first, and both tell you how many tasks were paused.

Choose **Edit** to open the form with the task's current values, then choose **Save** when you finish. If the task changed elsewhere while the form was open, the form tells you that nothing was saved. **Open It Again** reopens the task with its latest values. What you typed is not kept.

Choose **Delete** to open the `Delete the scheduled task "<name>"?` dialog. It says `It stops running. Its conversation stays as it is.` For a task that starts a new conversation each time, the dialog says that the conversations it started are archived: see [Kept and archived conversations](scheduled-tasks-new-conversations.md#kept-and-archived-conversations). For a task that starts a temporary conversation each time, the dialog says its temporary conversations are deleted instead: see [Delete the task](scheduled-tasks-new-conversations.md#delete-the-task).

### Read a task's runs

Choose the arrow at the left of a row to see the task's latest five runs. Opening the list marks those results as seen. Each entry shows when the run took place, its result and the reason. The **caught up** tag means the task ran once to make up for a missed time. Agent Tower keeps each task's latest 200 run records.

When a run has a reply, the entry shows its first paragraph, up to 300 characters. Agent Tower replaces anything that looks like a key, token or password with `[redacted]`.

In the run list, blue means **Running**, green means **Done**, and yellow means **Skipped** or **Not run** ([Missed times](scheduled-tasks-runs.md#missed-times)). Red marks **Failed**, **Timed out** or **Result unknown**.

The view's badge counts run results you have not seen. A bar in the theme's warning colour appears at the left of a row when the task has an unseen result that did not succeed, or paused itself.

## On the chat page

### In the Agent map

On any agent's chat page, open the [Agent map](chat.md#agent-map) to see the tasks that send prompts to that conversation. It has a **Scheduled tasks** section while scheduled tasks are on, or whenever the conversation has a task. Open the **Scheduled tasks** view to find tasks that ended after a single run, expired, missed their run or were rejected.

Each task card shows the task's name, state, next run, in the task's time zone, and last run result. Under the name, you see the same schedule line as in the **Scheduled tasks** view. Point at the card to see the whole schedule and the time zone. When your local time differs from the one shown, the card includes it under the label `your time`. The dot is orange when the task will run, red if the scheduler paused it and grey otherwise.

Each card has the same buttons as a row in the **Scheduled tasks** view. See [Run, pause, edit and delete](#run-pause-edit-and-delete). Point at a greyed-out button to see why it's unavailable. To add a task, choose **Schedule a task for this conversation** under the cards. The form opens with the conversation already selected.

The Agent map's pill counts these tasks along with the conversation's other timers, and its dot turns orange when any of them will run.

### Over the message box

When a model makes or changes a task that needs your approval, a card like a permission request appears above the message box. The card asks `Approve the scheduled task "<name>"?` and identifies the requester with a message such as `This conversation's agent made it. It runs only once you approve it.` It also shows the full prompt and the fields **When**, **Next runs**, **Sends to**, **Catch up**, **VS Code closed**, **Expires** and **Permission mode**. If your time zone differs from the task's, **Next runs** shows the scheduled times in both zones.

Choose **Approve** or **Reject** for the version shown on the card. See [Approve or reject a model's task](scheduled-tasks-models.md#approve-or-reject-a-models-task) for what each choice does. The card is separate from the conversation. While a conversation request needs your answer, the card is hidden. It returns after you answer. It disappears when the task no longer needs approval.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [How scheduled tasks run](scheduled-tasks-runs.md)
- [Tasks a model asks for](scheduled-tasks-models.md)
- [Agent map](chat.md#agent-map)
