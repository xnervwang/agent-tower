# Work plan

Each Claude Code, Codex, Antigravity or OpenCode conversation can keep a work plan. In the **Work plan** view, each task the agent takes on has a row that shows its state.

The agent's instructions say to start a plan only when there's work to record (one question and one answer don't need a plan). The plan file carries over from one turn to the next, even through compaction, when a summary replaces older turns.

![The Work plan view with rows in several states and questions waiting for an answer](../images/shots/work-plan.png)

## Open the Work plan view

Click the **Agent Tower** icon in the activity bar to open the **Work plan** view; it's a different icon from **Agent Tower - Conversations**, which lists your conversations. It shows the plan for the [conversation in front](conversations.md#move-to-the-next-or-previous-conversation). The view follows the Agent Tower chat page you last brought forward, in an editor tab or in the **Agent Tower Chat** sidebar. Beside the view title, you'll see the agent name followed by the conversation title when available, as in `OpenCode · Docs pass`.

Switching to a file or another tab that isn't a conversation leaves the same plan in view. You can also click a conversation's [plan bar](plan-bar.md#read-the-bar) to see its plan. Switching tabs again brings it back to the conversation in front.

For a new conversation or one with nothing recorded yet, the view says `No work plan for the conversation in front.`

Conversations keep a plan in the **Essential features** and **All features** token modes. OpenCode conversations keep a plan only on OpenCode 2. **Interface features** unloads the work plan plugin, so conversations have no plan. In **Custom**, use `agentTower.chat.workPlan` to turn the plan on or off. See [token mode](token-costs.md#choose-a-token-mode).

The badge on the **Agent Tower** icon counts the rows still to do or under discussion in the plan you're viewing. Hover over the badge to see `<N> still open in this conversation`. To hide the **Work plan** view, turn off `agentTower.workPlanView`; the icon then shows only the [**Agent Files**](agent-files.md) view.

## Rows and states

Each row shows its number and title. The shape and colour of its icon tell you the state.

| State | Icon | What it means |
| --- | --- | --- |
| discussing | Yellow speech bubbles | Being talked over, not agreed yet |
| to do | Purple circle | Agreed, not started |
| doing | Blue triangle | Under way |
| waiting | Grey clock | Held up: on you, a build or CI, someone else, another conversation or something else |
| parked | Faint grey pause | Set aside for now, with the reason in its note |
| done | Green check | Finished |
| dropped | Faint grey slashed circle | Decided against, with the reason in its description |

A waiting or discussing row with a question for you shows a yellow question mark in place of its clock or speech bubbles, and the [Conversations panel](conversations-panel.md) and the plan bar count it as a question for you. A waiting row handed to another conversation shows a blue arrow leaving an open box, the icon the plan bar gives these rows.

Done and dropped rows are closed; every other state, parked included, is open.

A waiting row shows the other conversation or plan row it waits for after its title. For a row waiting on you, a build or someone else, the hover tells you which.

### Row numbers and order

Top-level rows are numbered `1`, `2` and so on. The first row under row 2 is `2.1`. A row's number comes from its place in the plan file, so it keeps its number after it closes.

A nested row shows work that needs to be done before its parent task is complete. Nothing checks that order: a row can be done or dropped with an open row under it.

At each level, open rows appear before closed rows. Within each group, the row added last (the one furthest down in the file) appears first. A parent row starts expanded when it, or any row at any level beneath it, is open. A fully closed branch starts folded.

### Times on a row

Doing and waiting rows show how long they've been in that state, for example `for 10m`. After a conversation or row title, the time appears without `for`, as in `waiting for row 3 "Rewrite the parser" · 10m`.

You can see when each row opened and, for closed rows, the closing time too, as in `12/11 09:30 → 11:05` (month/day, 24-hour clock). The closing time includes a date only if the row closed on a different day. Dates outside the current year also include the year, as in `2025/12/11 09:30`.

Times are in your time zone (in a remote window, see [Limits](#limits)).

## Look at a row

Hover over a row to read its details. Click the row to open a dialog with the same details and its place in the plan.

The hover starts with the row's title in bold, followed by its state, the time in that state and its note, for example `doing for 10m` or `waiting on you for 1m — <note>`. A held-up row says `on you`, `on a build or CI`, `on someone else`, `on another conversation` or `on something else`. If a row is under discussion and needs your answer, its hover says `discussing, on you`. The hover then links to what the row waits for, and shows the question as `Question: <question>`, its times and its description.

Under the title, the dialog shows the same state and note as the hover, along with what the row waits for, its question and when it opened and closed.

The dialog names the rows above this one, for example `in: Release › Rewrite the parser`. It also counts the rows directly under it, as in `2 of its own to finish first`, including closed rows. The description comes last, or `No description was written for this one.` if there isn't one.

Clicking a row with a question for you opens the question in the **Answer** view, where you can [type and send your answer](conversations-panel.md#answer-a-question).

![The dialog of a parked row, with its state, why it is parked and when](../images/shots/work-plan-dialog.png)

## Rows that wait for something

A waiting row can name another conversation or another row in the same plan. Use the link in the row's hover or the button in its dialog to open the conversation or row it waits for.

For another conversation, the row shows `waiting for "<title>"`. You'll see the current title when this window lists the conversation in the [Conversations view](conversations-panel.md#which-conversations-it-lists). For a conversation this window doesn't list, you'll see the title recorded when the agent wrote the row, or the conversation's key if there's none. The key is the session ID alone for Claude Code, `codex:<thread id>` for Codex and `opencode:<session id>` for OpenCode.

The hover adds `It is doing: <title>` with up to three of that conversation's doing rows, separated by semicolons. If this window doesn't list it, the hover and dialog add `Not listed now; the title is the one the row recorded.`

For another row in the same plan, you'll see a number and title, for example `waiting for row 3 "<title>"`. Once row 3 closes, `(done)` or `(dropped)` appears after its title. If row 3 isn't in the plan, you'll see `waiting for row 3 (no such row)`.

The hover link and the **Open "<title>"** dialog button open a conversation just as its row in the **Conversations** view does. When a row waits for row 3, use the hover link to select that task in the **Work plan** view. In the waiting row's dialog, click **Open row 3** to select row 3 and open its dialog. A row can't wait for itself or for a row it sits under.

## Write about a row in its conversation

Click the pen at the end of a row to put `About row <N> (<title>): ` in the conversation's message box. Hover over the pen to see `Agent Tower: Write About This Row in Its Conversation`. The pen works on Agent Tower's Claude Code, Codex, Antigravity and OpenCode pages and appears only in a trusted workspace after the conversation in front has started.

Agent Tower brings the conversation's page to the front in this window, opening it in a tab first if needed. It adds the text after anything you've already typed, with a space between, and places the cursor at the end. Nothing is sent.

For example, for row 2.1 the pen might add `About row 2.1 (Rewrite the parser): `. The pen shortens long titles to 80 characters, including the ellipsis at the end.

If Agent Tower can't put the text in the box, a notification says `Agent Tower could not put it in the conversation's message box: <reason>. It is on the clipboard instead.`

## Open the plan file

Click **Agent Tower: Open the Work Plan File** to open the plan's JSON file in an editor. It's in the **Work plan** title bar, between **Agent Tower: Show Conversations** and **Agent Tower: Refresh**.

You can also right-click a row and choose **Agent Tower: Open the Work Plan File**. If there's no plan, you'll see `The conversation in front has no work plan.`

Click **Agent Tower: Refresh** to read every plan again, even if a rewrite left a file's size and modification time unchanged. This also refreshes the **Conversations** view. Click **Agent Tower: Show Conversations**, the list icon with indented lines at the left of the title bar, to open the [Conversations view](conversations-panel.md) in the panel.

### Where closed rows go

Once a row and all the rows under it have been closed for more than a day, they move to a file of the same name in a `closed` folder beside the plan file. The move happens the next time the agent changes the plan through the row command, or through its plan tools in Codex, Antigravity and OpenCode. Editing the file directly doesn't move any rows.

The plan file keeps a placeholder in the row's place with its state and up to the first 80 characters of its title, so row numbers stay the same. Changing a moved row or adding a row under it puts that row back in the plan first. The **Work plan** view reads both files, so moved rows still appear in their places.

### Archive closed rows

Click **Agent Tower: Archive Closed Rows**, the fourth button in the **Work plan** title bar (the archive box after **Agent Tower: Refresh**), to archive closed rows in the plan you're viewing without waiting a day. It moves each done or dropped row that has no open row under it, together with all rows under it. Open rows stay, but closed rows under them can move. Rows with no recorded closing time, for example after a file edit, can also move; the automatic move skips them. Both moves use the same [archive file and placeholders](#where-closed-rows-go).

The agent no longer reads the moved rows when it reads the plan file. The [plan bar](plan-bar.md#read-the-bar) excludes them from its count and has **Archive Closed Rows** on its right-click menu. To archive across plans, use the [Supervisor panel](supervisor.md#archive-closed-rows).

You can archive plans for Claude Code, Codex, Antigravity and OpenCode conversations. Archiving takes the same plan lock as the agent's row command, so neither change is lost if they happen together. Before any rows move, Agent Tower opens a modal dialog that asks, for example, `Archive 3 closed rows of "<title>"?` and explains that the rows move out of the plan file into `closed/<file name>`, the archive beside it, while the Work plan view still shows them in place with the same row numbers. Choose **Archive** to move the rows; if you choose **Cancel** or close the dialog, all plans stay as they are and no notification appears. A notification reports the result, for example `Moved 3 closed rows of "<title>" out of its plan into the archive beside it. The Work plan view still lists them.` If nothing can move, it says `"<title>" has no closed rows to archive: a closed row stays in the plan while a row under it is open.`

The title bar button is greyed out when no row can move, in Restricted Mode, or when another copy of the work plan plugin manages the conversation's plans. If you try to archive from the plan bar or Supervisor panel, the notification says why the plan was skipped.

## Edit the plan by hand

You can edit the plan file to correct a row the agent got wrong. The **Work plan** view reads the file again when it changes on disk and every 30 seconds.

Just before each change, the row command reads the file with any edits you've saved up to that point. It keeps those edits and holds a lock until it finishes writing. To change a title or move a row, the agent edits the file directly. The agent's instructions say to read the current contents first and use them to rewrite the whole file.

If the file isn't valid JSON, the view shows `This work plan could not be read`. The row command asks you to fix the file by hand and won't accept changes until the JSON is valid.

## When the plan looks wrong

You'll see a row with an orange warning icon above the plan or in its place. Hover over the row to read the full warning.

| What you see | Where | What it means | What to do |
| --- | --- | --- | --- |
| `The plugin that writes work plans is not installed`, `click to try again` | Codex | Installing the work plan plugin into Codex failed, so nothing writes a plan | Click the row to install it again |
| `Codex does not run the work plan hooks yet`, `click to trust them` | Codex | Codex runs a plugin's hooks only once you trust them | Click the row to trust them |
| `Work plans need OpenCode 2` | OpenCode | The OpenCode in use is older than 2 | Click the row to open `agentTower.chat.opencode.path`, the setting for which OpenCode to start |
| `The work plan plugin is not in place`, `reload the window to try again` | OpenCode | Copying the plugin for OpenCode failed | Click the row to reload the window |
| `Another work plan plugin is loaded in Codex`, `click to look again` | Codex | Codex loads another copy of the plugin. With both copies loaded, each Codex conversation runs hooks from both. With only the other copy loaded, the view shows that copy's plans without changing them | Stop one of the two copies. For Agent Tower's, run **Agent Tower: Stop Loading the Work Plan Plugin in Codex**; **Agent Tower: Install the Work Plan Plugin into Codex** loads it again |
| A notification that Agent Tower disabled a work plan plugin in Claude Code because no installed extension keeps it up to date | Claude Code | That copy came from an uninstalled extension or from one Agent Tower replaces. Agent Tower disabled it and loads its own in new Claude Code conversations | Nothing; **OK** closes the notification |
| `This plan is in a newer format` | All | A newer version of Agent Tower wrote the plan; rows are drawn as far as this version reads them | Update Agent Tower |
| `This work plan could not be read`, `click to open the file` | All | The file is not valid JSON | Click the row to open the file and fix it |
| A grey question mark and `"<state>": this version of Agent Tower does not know this state` on a row | All | A state from a newer version; the row is left out of every count | Update Agent Tower |
| The plan as it was a moment ago | All | The file was being written | Nothing: it is read again about 2 seconds after it was written |
| `No work plan for the conversation in front.` although the conversation has a plan file | All | The file is over 8 MB | See [Limits](#limits) |

With both copies loaded, each Codex conversation has two plans, and both plugins send the same reminders to the agent.

## Steer the plan

You can tell the agent what to do with a row in the conversation.

Refer to a row by its number, as in `close 3` or `put 2.1 back to todo`. To answer several rows in one message, put each answer on its own line, for example `2.1: not now` and then `3: go ahead`. Use the number on the row: numbers include closed rows, so the fifth open row may be row 44.

### How the agent keeps the plan

While the plan has open rows, the plugin reminds the agent of the plan at the start of each turn. When the open rows have changed since the plugin last showed them, the reminder lists them with their numbers. Otherwise, the reminder is a single line with the file's location.

In Claude Code, Codex and Antigravity, the plugin also gives the agent a skill with rules for keeping the plan. OpenCode gets only the shorter instructions that come with the plan each turn.

| When | The agent |
| --- | --- |
| You bring up a task | Adds a row in discussing |
| You agree to a discussed task | Moves it to to do |
| You ask for something to be done now | Adds it in doing straight away |
| You ask it to look into something | Adds a row in doing while it looks and marks it done once it has answered; anything worth doing that it turns up goes in as discussing |
| It starts work on a row | Moves the row to doing first |
| It is held up | Moves the row to waiting, saying on whom, with a question when it waits on you |
| It needs your decision on a discussing row before it can go on | Marks the row as waiting on you, with the question |
| It picks a waiting row up again | Moves it to doing |
| A turn ends with a row still in doing | Moves it to done or waiting, or leaves it in doing with a note on what is still running |
| It finishes a task, or you say it's finished | Marks the row done |
| A task turns out to need another one finished first | Adds that one under it |
| You decide against a task | Moves it to dropped, with the reason in its description |
| You say to leave something for later | Moves it to parked, with the reason in its note |

Work the agent proposes starts in discussing and stays there until you agree to it or decide against it. The agent puts a row in the to do, parked or dropped state only when you tell it to. Once you agree to a task, the agent moves its row to doing, waiting or done on its own as work progresses.

The agent's instructions say to keep finished work as done and work you decide against as dropped. The agent is told never to delete a row, and the row command has no delete option.

In the **All features** token mode, the agent also keeps a short summary and status in the plan as [the conversation's brief](conversations-panel.md#see-where-a-conversation-stands). In **Custom**, you can turn the summary and status on or off with `agentTower.chat.conversationBrief`.

The open rows and the plugin's instructions [add to the agent's context](token-costs.md).

## How the agent changes a row

When a row changes state, you'll see the current time recorded for that change by `plan-row.js`, the work plan plugin's row command. The agent's instructions say to use the command for every state change. In Codex, Antigravity and OpenCode, the agent uses the plugin's plan tools, which run the same command.

To move a row to waiting, the agent must say whom or what it waits on: you, a build, someone such as a reviewer, another conversation or something else. Only waiting and discussing rows can wait on someone, and a discussing row only on you, for a decision the agent needs before you agree to the task.

A row that waits on you must have one question of 200 characters or fewer. The question can have at most one question mark, either `?` or the full-width `？`. Each further question goes on its own row under the row it belongs to. Only a row that waits on you can have a question. A state change clears what the row waits on and its question, unless the agent supplies them again in the same change.

The row command rejects a change if the agent names a row number that isn't in your plan or gives a description longer than 12 lines or 900 characters. While your token mode or `agentTower.chat.workPlan` turns plans off, the command accepts no changes. In each case, the file stays as it was.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.workPlanView` | `true` | Shows the **Work plan** view: the plan of the conversation in front |
| `agentTower.chat.workPlan` | `true` | Keeps a work plan in each Claude Code and Codex conversation, and in each conversation on OpenCode 2. Used only in the **Custom** token mode |
| `agentTower.chat.workPlanOfferMinTurns` | `3` | Minimum messages you send in a conversation without a plan before the agent gets an offer to start one |
| `agentTower.chat.workPlanOfferMinToolCalls` | `25` | How many tool calls one turn must make before that offer |

You can set both offer settings to whole numbers of 1 or more. They apply to Claude Code, Codex, Antigravity and OpenCode conversations. The agent gets one offer per conversation, at the end of the first turn that meets both thresholds.

## Limits

When you use Simplified Chinese as VS Code's display language, waiting rows show text such as `在等「<title>」` and `在等第 3 行「<title>」`. A row reference can end with `（已完成）`, `（已放弃）` or `（没有这一行）`. The hover and dialog also use Simplified Chinese for `它在做：…` and `现在不在列表里；标题是这一行记下的。`. The dialog buttons are **打开第 N 行** and **打开「<title>」**.

The pen's tooltip reads `Agent Tower：在对话里写这一行`. Its notifications and the text it adds are also in Simplified Chinese, for example `关于第 2.1 行（Rewrite the parser）：`.

In all other display languages, including Traditional Chinese, those items appear in English. Regardless of your display language, state names, the rest of the hover and dialog, warning rows and the badge's tooltip stay in English.

If the plan file is over 8 MB, Agent Tower treats the conversation as having no plan. You won't see a notice about its size.

In a remote window, row times use the remote machine's time zone until the **Answer** view or an Agent Tower chat page reports yours.

## See also

- [Plan bar](plan-bar.md)
- [Conversations panel](conversations-panel.md)
- [Conversations sidebar](conversations.md)
- [Token costs](token-costs.md)
- [Settings and commands](settings.md)