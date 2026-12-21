# Manage scheduled tasks

You can see your [scheduled tasks](scheduled-tasks.md) and their latest runs in the **Scheduled tasks** view or in the [Agent map](chat.md#agent-map) on a conversation's chat page.

## Use the Scheduled tasks view

Use **Agent Tower: Show Scheduled Tasks** to open the **Scheduled tasks** view. It lists tasks from every project on this machine, grouped by the folder of each task's conversation. This window's folders come first.

### What a row shows

Each row shows the task's name, the number of run results you have not seen and the conversation title. Click the title to open the conversation.

The next run time is in the task's time zone, for example `Mon, Dec 21, 09:03 PST`. Point at the time to see the full time zone name. The row shows the task's state or how its last run ended, with the reason and how long ago it ended. A task that has not run says **Not run yet**.

| A row says | It means |
| --- | --- |
| Nothing | The task is active and runs at its times |
| **Paused** | You paused it |
| **Paused:** and a reason, in red | The scheduler paused it: [When a task pauses itself](scheduled-tasks-runs.md#when-a-task-pauses-itself) |
| **Paused: its conversation asked to stop it** | Its conversation's model deleted it: [Tasks a model asks for](scheduled-tasks-models.md) |
| **Waiting for your approval** | A model made or changed it: [Tasks a model asks for](scheduled-tasks-models.md) |
| **Ran once; finished** | A one-time task that has run |
| **Expired** | Its end date has passed |
| **Missed: too late to catch up** | A one-time task whose time was missed: [Missed times](scheduled-tasks-runs.md#missed-times) |
| **Cancelled** | You rejected it |
| **Runs on** and a machine's name | It was made on another machine that shares your home folder |

Some rows are read-only. If a newer version of Agent Tower made the task, update Agent Tower to change it. If another machine that shares your home folder made the task, the row says `It runs on <machine>, which keeps its schedule`. The task runs only on that machine, and you cannot delete it from this one.

If the task sends to an agent this version of Agent Tower does not know, the row says `Its agent is not one this version of Agent Tower knows; update Agent Tower to run or change it`. The task does not run, and no other agent runs it instead.

### Run, pause, edit and delete

Point at a row or move focus to it to see **Run now**, **Pause** or **Resume**, **Edit** and **Delete**. If a button is greyed out, point at it to see why.

Choose **Run now** to send the prompt at once. You can use it for an active task or one you paused, unless a run of that task is already running or waiting. You cannot use it for a task waiting for your approval.

Choose **Pause** to stop a task until you choose **Resume**. To pause every active task, choose **Pause All** at the top of the view or use **Agent Tower: Pause All Scheduled Tasks**. Both pause the tasks without asking and tell you how many they paused.

Choose **Edit** to open the form with the task's current values, then choose **Save** when you finish. If the task changed elsewhere while the form was open, the form tells you that nothing was saved. Choose **Open It Again** to open the task with its latest values. What you typed is not kept.

Choose **Delete** to see the confirmation: `Delete the scheduled task "<name>"?` The dialog explains what happens if you confirm: `It stops running. Its conversation stays as it is.` For a task that starts a new conversation each time, the dialog says that the conversations it started are archived: see [Kept and archived conversations](scheduled-tasks-new-conversations.md#kept-and-archived-conversations).

### Read a task's runs

Choose the arrow at the left of a row to see the task's latest five runs. Opening the list marks those results as seen. Each entry shows when the run took place, its result and the reason. A **caught up** tag marks a run that caught up a missed time.

When a run has a reply, the entry shows its first paragraph, up to 300 characters. Agent Tower replaces anything that looks like a key, token or password with `[redacted]`.

**Running** is blue and **Done** is green. **Skipped** and **Not run** are yellow. **Failed**, **Timed out** and **Result unknown** are red.

The view's badge counts run results you have not seen. A bar in the theme's warning colour appears at the left of a row if the task has an unseen result that did not succeed or if the scheduler paused the task itself. Agent Tower keeps each task's latest 200 run records.

## On the chat page

### In the Agent map

On any agent's chat page, open the [Agent map](chat.md#agent-map) to see the tasks that send prompts to that conversation. The **Scheduled tasks** section appears when scheduled tasks are on or the conversation has a task to show. To find a task that ended because it ran once, expired, missed its run or was rejected, open the **Scheduled tasks** view.

Each task card shows the task's name, state, next run and last run result. The next run appears in the task's time zone. If the time reads differently in your time zone, the card also shows it with the label "your time". The dot is orange when the task will run, red if the scheduler paused it and grey otherwise.

Under each card, you can choose **Run now**, **Pause** or **Resume**, **Edit** and **Delete**, as described in [Run, pause, edit and delete](#run-pause-edit-and-delete). Point at a greyed-out button to see why it's unavailable. To add a task, choose **Schedule a task for this conversation** under the cards. The form opens with the conversation already selected.

The Agent map's pill counts these tasks along with the conversation's other timers. Its dot is orange when any of them will run.

### Over the message box

When a model makes or changes a task that needs your approval, a card above the message box looks like a permission request. It asks `Approve the scheduled task "<name>"?` and tells you who made or changed the task, for example: `This conversation's agent made it. It runs only once you approve it.` The card shows the full prompt and the fields **When**, **Next runs**, **Sends to**, **Catch up**, **VS Code closed**, **Expires** and **Permission mode**. **Next runs** also shows the times in your time zone when they differ.

Choose **Approve** or **Reject** for the version shown on the card. See [Tasks a model asks for](scheduled-tasks-models.md) for what each choice does. The card is separate from the conversation and steps aside while the conversation waits for you to answer a request. It disappears when the task no longer needs approval.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [How scheduled tasks run](scheduled-tasks-runs.md)
- [Tasks a model asks for](scheduled-tasks-models.md)
- [Agent map](chat.md#agent-map)
