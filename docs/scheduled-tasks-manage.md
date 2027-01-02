# Manage scheduled tasks

You can see your [scheduled tasks](scheduled-tasks.md) and their latest runs in the **Scheduled tasks** view or in the [Agent map](chat.md#agent-map) on a conversation's chat page.

## Use the Scheduled tasks view

Select the **Scheduled tasks** tab in VS Code's bottom panel. It lists tasks from every project on this machine, grouped by the folder of each task's conversation or the folder its command runs in. This window's folders come first.

### Fold a folder's tasks

Each group's header shows an arrow, the folder name (followed by `this window` if the folder is open here) and the task count at the right end. To hide the tasks or show them again, choose the header or press Enter or Space while it has focus. The arrow points right when the group is folded and down when it is open. The view does not mark runs in a folded group as seen, even if a task's runs were showing, so the view's badge keeps counting them.

A folded header shows a task count such as `3 tasks`. You see a second count only when something in the group is waiting for you. It follows the task count and uses the badge's colour. The second count includes each unseen run result, each task the scheduler paused automatically if it has no unseen result, and each task waiting for your approval unless it comes from another machine or a newer version of Agent Tower. Point at it for a breakdown like `3 to look at: 2 run results not seen yet, 1 task waiting for your approval`.

Every group starts open, and **No folder** folds like the others. Your choice for each folder applies only to this VS Code window and stays the same when you reload it. If a folder loses its last task, the next task there appears in an open group. Two buttons open the groups for the tasks they show: **Show Runs** on a task notification and **Show Scheduled Tasks** on the summary of what ran while you were away.

### What a row shows

Each row shows the task's number, its name and the count of unseen run results. If the task starts a new conversation each time, the row shows `New conversation in <folder> — <agent>`. If it sends its prompt to one conversation, you see that conversation's current title from the Conversations list. When you rename the conversation, the task's row shows the new title immediately. The task stores that title so you can see it even in a window whose Conversations list doesn't include the conversation. Click the title to open the conversation.

If the task runs a command, you see a terminal icon and the first 60 characters of the command. Point at the command to see all of it and the folder it runs in. After the command, `→ wakes nobody` means no conversation is set to receive the result. Otherwise, the arrow shows the existing conversation's title and when the command's result is sent there, as in `→ <the conversation's title>, when it fails`. The other conditions are `when it prints something` and `every time`. Click the title to open the conversation.

If the result [wakes a new conversation each time](scheduled-tasks-commands.md#wake-a-new-conversation-each-time), you see text such as `→ New conversation in <folder> — <agent>, when it fails`. For temporary conversations, the row uses `New temporary conversation in <folder> — <agent>`. The text is not a link, but each run that started a conversation has **Open Conversation**.

#### Task numbers

Each task shows its number (such as `#3`) before its name. When a narrow view cuts the name short, you still see the full number. The runs tab and edit form use it in their titles: `Runs of #3 "Morning triage"` and `Edit #3 "Morning triage"`. On chat pages, task cards in the **Agent map** show the number. The **Delete**, **Resume**, **Approve** and **Reject** dialogs show the number (`Delete the scheduled task #3 "Morning triage"?`). If one of those actions fails, its notice includes the number.

Agent Tower's background process gives a new task the lowest unused number. The list it checks includes tasks from every project on this machine and from other machines that share your home folder. A task keeps its number until it's deleted, even if you edit, pause or run it. After you delete `#2`, the next task fills the gap between `#1` and `#3`. Some days after a one-time task runs, Agent Tower automatically deletes it and frees its number.

Earlier versions keep the number when they change a task. They leave new tasks unnumbered. When the updated background process next reads the list, it numbers those tasks in the order they were made. It starts at 1 and leaves existing numbers in place. A task from another machine that shares your home folder shows no number until that machine runs a version that assigns one. If two machines create tasks at the same time and assign the same number, the task made first keeps it. A number appears in the other task's row only after its own machine assigns the lowest unused one.

#### Schedule and state

Each row has a line that shows how often the task runs.

| The task runs | The line shows, for example |
| --- | --- |
| Every day at a given time | `Every day at 09:00 · 0 9 * * *` |
| Every hour at a given minute | `Every hour at :15 · 15 * * * *` |
| Monday to Friday at a given time | `Weekdays at 09:00 · 0 9 * * 1-5` |
| Saturday and Sunday at a given time | `Weekends at 10:00 · 0 10 * * 0,6` |
| Selected days of the week at a given time | `Every Mon, Wed at 09:00 · 0 9 * * 1,3` |
| Selected days of the month at a given time | `Every month on the 1st and 15th at 09:00 · 0 9 1,15 * *` |
| At an interval in minutes | `Every 30 minutes`, without a cron line |
| Once | `Once · Dec 22, 14:17` |
| On any other cron schedule | Only the cron line, for example `0 9 1-7 * 1` |

Point at the line to see the whole schedule and its time zone, for example `Cron: 0 9 * * * · Time zone: America/Los_Angeles`. With VS Code's display language set to Simplified Chinese, the schedule words are Chinese, for example `每天 09:00 · 0 9 * * *`. The time left before a one-time task is deleted automatically is also in Chinese. The **关闭时也运行** (**Run While Closed**) button has a Chinese label, and you see Chinese text when you point at it. The rest of the view stays in English.

The schedule and next run time use the task's time zone. The next run time follows the word `next`, for example `next Mon, Dec 21, 09:03 PST`. Point at the time to see the full time zone name.

The row shows the task's state or the result of its last run. For a task that sends a prompt, you see the reason stated in the result and the time since the run ended. A message such as `Running for 12 min` shows the elapsed time for a command in progress. When the command finishes, you see its result, how long it ran and how long ago it ended, as in `Exit 0 · 12 s · 3 min ago`. See [Results, warnings and pauses](scheduled-tasks-commands.md#results-warnings-and-pauses).

| A row says | It means |
| --- | --- |
| Nothing | The task is active and runs at its times |
| **Not run yet** | The task has not run |
| **Paused** | You paused it |
| **Paused:** and a reason, in red | The scheduler paused it: [When a task pauses itself](scheduled-tasks-runs.md#when-a-task-pauses-itself) |
| **Paused: its conversation asked to stop it** | Its conversation's model asked to delete it but did not create it, so the task waits for you to delete or keep it: [When the model deletes a task](scheduled-tasks-models.md#when-the-model-deletes-a-task) |
| **Waiting for your approval** | A model made or changed it: [Tasks a model asks for](scheduled-tasks-models.md) |
| **Waiting for your approval:** and a file that changed | The script of a command a model asked for, or a file it uses, changed since you approved it: [When the files or the task change](scheduled-tasks-models.md#when-the-files-or-the-task-change) |
| **Ran once; finished** | A one-time task that has run, whether the run is done, failed, timed out or has an unknown result. It has the colour of that result, as in [the run list](#read-a-tasks-runs) |
| **Expired** | Its end date has passed: [Tasks a model asks for](scheduled-tasks-models.md) |
| **Missed: too late to catch up** | A one-time task whose prompt was not sent: [Missed times](scheduled-tasks-runs.md#missed-times) |
| **Cancelled** | You rejected it |
| **Runs on** and a machine's name | It was made on another machine that shares your home folder |

#### Automatic deletion of one-time tasks

Agent Tower's background process deletes a one-time task and its run history a set number of days after the task runs or is missed. It does this even when no VS Code window is open. For a command task whose result is still waiting to be sent, the days count from when Agent Tower sends the result or gives up on it. [**Delete**](#run-pause-edit-and-delete) archives any new, non-temporary conversation the task started. Automatic deletion leaves it unchanged. Neither affects an existing conversation the task sent its prompt to. Both delete any temporary conversation the task started. For timing, see [Delete the task](scheduled-tasks-new-conversations.md#delete-the-task). Set the number of days with `agentTower.chat.scheduledTasksRemoveOneTimeAfterDays`. The default is `3`; set it to `0` to keep one-time tasks until you delete them.

Until deletion, the row shows the time left, for example `Removed automatically in 3 days`. With less than a day left, it counts hours, then minutes. The countdown's hover text gives the deletion time and the setting.

Deletion happens while the background process runs, even with no VS Code window open. Nothing is deleted while `agentTower.chat.scheduledTasks` or `agentTower.chat.runInBackground` is off. Automatic deletion skips repeating tasks. It also skips one-time tasks in any of these states: not run yet, waiting for your approval, paused, expired or rejected.

#### Read-only rows

Some rows are read-only. You need to update Agent Tower before you can change a task made with a newer version. If a task was created on another machine that shares your home folder, its row shows `It runs on <machine>, which keeps its schedule`. You cannot delete that task from this machine. While `agentTower.chat.scheduledCommands` is off, command tasks have read-only rows marked `It runs a command, which runs only while agentTower.chat.scheduledCommands is on`. You can still delete a task that's read-only for this reason. See [Turn command tasks off](scheduled-tasks-commands.md#turn-command-tasks-off).

If this version of Agent Tower doesn't recognize the task's agent, the row says `Its agent is not one this version of Agent Tower knows; update Agent Tower to run or change it`. The task does not run, and no other agent runs it instead.

### Run, pause, edit and delete

Point at a row or move focus to it to see the buttons that apply: **Run now**, **Stop**, **Pause** or **Resume**, **Show All Runs** (the clock), **Open Log**, **Edit** and **Delete**. **Stop** and **Open Log** are for tasks that run a command. To end the current run, use **Stop**, which appears only while the command runs. Choose **Open Log** to read the log from the task's most recent run that has one. If none is available, the button is greyed out. Point at any button that's greyed out to see why.

**Run now** is available for active tasks and tasks you've paused. It's unavailable while the task awaits approval or has a run waiting or under way. What it does depends on the task:

- For a repeating task, **Run now** adds one run and leaves the next scheduled time unchanged.
- For a one-time task, including one you've paused, **Run now** uses up its only run. Its scheduled time does not start a second run, even if the first is still waiting or under way. When the run ends, the task shows **Ran once; finished**, or **Missed: too late to catch up** if the prompt was not sent. The wait before automatic deletion starts then.

**Pause** stops new runs of a task until you choose **Resume**. On a task that runs a command, point at **Pause** to see `Pause: a command already running goes on until it ends; Stop ends it`.

To pause every active task, choose **Pause All** at the top of the view. Agent Tower pauses the tasks without asking for confirmation, then shows you how many it paused. Point at **Pause All** to see `Pause every active task. Resume All runs them again.`

**Resume All** is the button just after **Pause All** at the top of the **Scheduled tasks** view. It resumes only the tasks still paused by the last **Pause All** and does not ask for confirmation. It leaves these tasks paused:

- Tasks you paused with **Pause** on their own rows.
- Tasks the scheduler paused (see [When a task pauses itself](scheduled-tasks-runs.md#when-a-task-pauses-itself)).
- Tasks the last **Pause All** found still paused from an earlier **Pause All**.

You can also resume a single task that **Pause All** paused. Point at the row or move focus to it, then choose **Resume** to let the task run again. If you then choose **Pause** on that row, **Resume All** leaves the task paused.

When **Pause All** pauses a task, Agent Tower records that in the task's saved state. You can still resume the same tasks with **Resume All** after you reload the window or after the background process restarts with a new version of Agent Tower.

Point at **Resume All** to see how many tasks it can resume. If none are left to resume, the button is greyed out and its hover text is `No task the last Pause All paused is still paused`. When you choose **Resume All**, a message shows how many tasks it resumed.

| Action | 1 task to pause or resume | 3 tasks to pause or resume |
| --- | --- | --- |
| Choose **Pause All** | `Paused 1 scheduled task. Resume All at the top of the Scheduled tasks view runs it again.` | `Paused 3 scheduled tasks. Resume All at the top of the Scheduled tasks view runs them again.` |
| Point at **Resume All** | Starts with `Resume the task the last Pause All paused.` | `Resume the 3 tasks the last Pause All paused. Tasks paused on their own rows, or by the scheduler, stay paused.` |
| Choose **Resume All** | `Resumed 1 scheduled task.` | `Resumed 3 scheduled tasks.` |

Choose **Edit** to open the form with the task's current values, then choose **Save** when you finish. If the task changed elsewhere while the form was open, the form tells you that nothing was saved. **Open It Again** reopens the task with its latest values. What you typed is not kept.

Choose **Delete** to open the `Delete the scheduled task #<number> "<name>"?` dialog. If the task sends its prompt to one conversation, the dialog says `It stops running. Its conversation stays as it is.` For a task that starts a new conversation each time, the dialog says that the conversations it started are archived: see [Kept and archived conversations](scheduled-tasks-new-conversations.md#kept-and-archived-conversations). If each run starts a temporary conversation, the dialog tells you those conversations are deleted. See [Delete the task](scheduled-tasks-new-conversations.md#delete-the-task).

For a task that runs a command, you see `It stops running. Its runs and their logs are deleted.` The dialog adds a warning for a run in progress: `Its command is running now; deleting the task stops it.` See [Time limit and stopping](scheduled-tasks-commands.md#time-limit-and-stopping).

### Read a task's runs

Choose the arrow at the left of a row to see the task's latest five runs. Opening the list marks those results as seen. Each entry shows when the run took place, its result and the reason. The **caught up** tag means the task ran once to make up for a missed time. See [Where run records are kept](scheduled-tasks-runs.md#where-run-records-are-kept).

When a run has a reply, the entry shows its first paragraph, up to 300 characters. The entry for a command run includes its duration and either **Open Log** or the message `The log was deleted`. In place of a reply, you see the last 5 lines of output (up to 300 characters) in a fixed-width font. Agent Tower replaces anything that looks like a key, token or password with `[redacted]` in the displayed reply or command output. See [Output and logs](scheduled-tasks-commands.md#output-and-logs).

In the run list, blue means **Running**, green means **Done**, and yellow means **Skipped**, **Not run** ([Missed times](scheduled-tasks-runs.md#missed-times)) or, for a command, `Stopped`. With **Wake when** set to **It prints something**, a command's non-zero exit code shows in green, for example `Exit 1`. Red marks **Failed**, **Timed out** or **Result unknown**.

The view's badge counts what a folded header's second count counts: run results you have not seen, tasks waiting for your approval and tasks the scheduler paused automatically. A bar in the theme's warning colour appears at the left of a row when the task has an unseen result that did not succeed, or paused itself.

### See all of a task's runs

Choose **Show All Runs** on a task's row to open `Runs of #<number> "<task name>"` in the editor area. The tab lists all of the task's runs, newest first, with 50 runs per page. If the task sends its prompt to one conversation, a line under the task's name gives the conversation's current title, for example `Sends to "Nightly build watch".` The line updates when you rename the conversation. If the task runs a command, that line shows the command instead, for example `Runs ./check.sh --since 1d.`

Each entry shows the same details as a run [under the row's arrow](#read-a-tasks-runs). Runs count as seen once a page shows them. If your task uses a new conversation for each run, choose **Open Conversation** to read it. If each run starts a new temporary conversation, the entry shows how much time is left before that conversation is deleted. After deletion, it shows `The temporary conversation was deleted`.

You can use **Show All Runs** in an untrusted workspace. It also works for read-only tasks. The tab reads the runs from the background process on this machine, so **Show All Runs** is greyed out while that process is unresponsive.

#### Move between pages

Above the list, **First**, **Previous**, **Next** and **Last** let you change pages. A line shows your place, for example `Page 1 of 41 · 2,034 runs`. The buttons also appear below the list when the page has more than 10 runs. **First** and **Previous** are greyed out on the first page, as are **Next** and **Last** on the last page.

Each new run appears at the top of the first page as soon as it starts, with the result added to the same entry when the run ends. If you're viewing another page, its entries stay in place. **Next** and **Previous** continue from the runs on your page. When you change pages, you may see `2,034 runs · 3 newer`. The 2,034 runs are the ones that existed when you last viewed the first page, and `3 newer` counts the runs that started since then. Choose **First** to see the newest runs again.

The tab keeps your page and scroll position while you look at another tab.

## Conversations with an alarm clock

As long as at least one scheduled task will send its prompt to a conversation or can wake it with a command's result, you see an alarm clock (⏰) before its title in the **Conversations** sidebar. The clock also appears at the start of the chat tab's title and at the end of the conversation's row in the **Conversations** view of the bottom panel. You see one clock even if several tasks send to the same conversation. This applies to Claude Code, Codex, Antigravity and OpenCode conversations.

Point at the clock in the sidebar. You see `A scheduled task sends its prompt to this conversation` unless the clock is for command tasks alone. In that case, the message reads `A scheduled task's command can wake this conversation`. To list only conversations with a clock, tick **Scheduled** in the sidebar's filter menu. See [Narrow the list](conversations.md#narrow-the-list).

### When the clock appears

You see a clock on an existing conversation only if a task is active and approved, has at least one run left and isn't past its end date. The task must send its prompt there or be able to wake the conversation with the result of its next command run. The clock can appear with any of the three wake conditions. You must have made the task yourself or approved its current version.

A task does not add a clock to its conversation in these cases:

- You or the scheduler paused it.
- A model made or changed it and it is waiting for your approval, or you rejected it.
- It is a one-time task that has run, was missed or expired.
- You chose **Run now** on a one-time task, so it has no runs left.
- The task was made on another machine that shares your home folder.
- The task starts a new conversation each time, so it has no conversation of its own.
- The task runs a command that wakes nobody.
- The task cannot run its command because `agentTower.chat.scheduledCommands` is off.

If either `agentTower.chat.scheduledTasks` or `agentTower.chat.runInBackground` is off, no tasks run and no conversations show a clock.

The clock updates as soon as you create, pause, resume, approve, reject or delete a task, or choose **Run now** on a one-time task. Changes you make in another window and changes a model makes take effect just as quickly. The clock also updates as soon as Agent Tower's background process automatically deletes a one-time task. You don't need to reopen the tab or the window.

### The clock and the title

An hourglass (⏳) at the start of a chat tab's title marks a [temporary conversation](temporary-conversations.md). The clock follows it, as in `⏳ ⏰ Fix the parser`. If you have an unread reply, its bell (🔔) stays after the title.

The clock is separate from the conversation's title, so you won't see it in the rename box. When you type a title or the agent gives the conversation one, Agent Tower removes ⏰, ⏳ and 🔔 wherever they appear before saving it.

In the **Conversations** view of the bottom panel, the clock comes before the bell (🔔) that marks an unread reply. As in the sidebar, point at the clock to see whether a task sends its prompt there or only a task's command can wake the conversation.

The sidebar draws the clock as an icon. The chat tab and the **Conversations** view use the ⏰ character, which needs an emoji font on Linux. See [Marks drawn as text](known-limits.md#marks-drawn-as-text).

## On the chat page

### In the Agent map

On any agent's chat page, the [Agent map](chat.md#agent-map) shows a card under **Started here** in the drawing for each scheduled task that sends prompts to the conversation. Each task also has a row in the **Timers** table, where you can choose **Pause** or **Resume**. Click a task's card or its row. A list opens beside the drawing and shows everything the conversation started. In a Claude Code conversation, type `/tasks` or `/workflows` to open the same list in a dialog over the page. In the list's **Scheduled tasks** section, each task has a card. You see this section when `agentTower.chat.scheduledTasks` is on. When the setting is off, you still see the section if the conversation has at least one task. Open the **Scheduled tasks** view to find tasks that ended after a single run, expired, missed their run or were rejected.

Each task card shows the task's number, name, state, next run time and last run result. Under the name, you see the same schedule line as in the **Scheduled tasks** view. Point at the card to see the whole schedule and the time zone. If your time zone differs from the task's, the card also shows the next run in your zone under `your time`. The card's dot is orange when the task will run, red if the scheduler paused it and grey otherwise.

Each card in the list and each task row in the **Scheduled tasks** view offer the same buttons: **Run now**, **Pause** or **Resume**, **Edit** and **Delete**. See [Run, pause, edit and delete](#run-pause-edit-and-delete). Point at a greyed-out button to see why it's unavailable. [**Show All Runs**](#see-all-of-a-tasks-runs) appears only in the **Scheduled tasks** view. To add a task, choose **Schedule a task for this conversation** under the cards. The form opens with the conversation already selected.

The Agent map's pill counts these tasks along with the conversation's other timers, and its dot turns orange when any of them will run.

### Over the message box

When a model makes or changes a task that needs your approval, you see a card on the requesting conversation's chat page. It looks like a permission request and sits above the message box. If the task sends its prompt to another existing conversation, the card also appears on that conversation's page. A task that sends its prompt there or to new conversations stays out of the requesting conversation's **Agent map**.

The card asks `Approve the scheduled task #<number> "<name>"?` and says who made the task, with a message such as `This conversation's agent made it. It runs only once you approve it.` If the task's new conversations would run every tool without asking, a separate box between that message and the task's prompt shows the same warning text as the **Approve…** dialog (see [Approve or reject a model's task](scheduled-tasks-models.md#approve-or-reject-a-models-task)). The box is tinted with the theme's warning colour.

The card shows the full prompt under **Prompt** and the fields **When**, **Next runs**, **Sends to**, **Catch up**, **VS Code closed** and **Expires**. For a task that runs a command, the words that go before its result are under **Message before the result**, and **Its result goes to** and **Wakes it** take the place of **Sends to**, as in the **Approve…** dialog. **Next runs** shows the times in both zones if yours differs from the task's. When you're viewing the destination conversation, its title appears under **Sends to**; otherwise the field uses the same wording as the **Approve…** dialog. You also see **Runs with** and **Allowed without asking** if the task starts new conversations. For other tasks, the card includes **Permission mode** only if Agent Tower recorded one, named as that conversation's agent names it, such as `Bypass permissions` or `Full access`. **Expires** shows the end date and time in the task's time zone, or `Never` if it has none.

Choose **Approve** or **Reject** for the version shown on the card. The card takes up at most 60% of the page's height. If the warning, prompt and fields do not fit, you can scroll through them. The question and the sentence identifying the task's creator stay at the top, and the buttons stay at the bottom. See [Approve or reject a model's task](scheduled-tasks-models.md#approve-or-reject-a-models-task) for what each choice does. The card is separate from the conversation. If the conversation has its own approval, question or plan waiting, the card stays hidden until you answer, then reappears. Once the task no longer needs approval, the card disappears. If several scheduled tasks need your approval, you see only the first card over the message box. Below the sentence about the creator, you see how many more tasks are waiting for your approval. After you choose **Approve** or **Reject**, the current card closes and you see the next one right away.

## See also

- [Scheduled tasks](scheduled-tasks.md)
- [How scheduled tasks run](scheduled-tasks-runs.md)
- [Tasks a model asks for](scheduled-tasks-models.md)
- [Agent map](chat.md#agent-map)
- [Narrow the list](conversations.md#narrow-the-list)
