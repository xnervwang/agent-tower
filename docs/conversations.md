# Conversations sidebar

The **Conversations** sidebar lists this workspace's Claude Code, Codex, Antigravity and OpenCode conversations together. You can start a conversation there too.

![The Conversations sidebar with four conversations, two of them with a status dot](../images/shots/conversations.png)

## Open the sidebar

Click **Agent Tower - Conversations** in the activity bar to open the sidebar. Look for a box over two boxes, just above the **Agent Tower** icon by default. The view inside the sidebar is also called **Agent Tower - Conversations**. The **Agent Tower** icon holds the **Work plan** view.

### The badge on the icon

The number on the **Agent Tower - Conversations** icon tells you how many conversations in this [project](#what-the-list-shows) are waiting for you. These conversations have a red dot in the list, but a row keeps its green dot if its [work plan](work-plan.md) has a question for you and a turn is still running. Hover over the icon to see the count in words, such as `3 conversations need you`. The number also includes the scheduled tasks on this machine [waiting for your approval](scheduled-tasks-models.md#approve-or-reject-a-models-task). If the hover text reads `2 conversations need you; 1 scheduled task waits for your approval`, the icon shows 3.

The badge includes conversations from agents you've hidden with the agent filter. [Temporary conversations](temporary-conversations.md) don't count. With `agentTower.sessions.hideBackground` on, background runs, sub-agents and empty conversations don't count either.

The [status bar count](notifications.md#the-status-bar-count) covers every project on this machine.

## What the list shows

You see Claude Code, Codex, Antigravity and OpenCode conversations whose working folder is inside one of the workspace folders in this window or in another worktree of the same Git repository. For Claude Code, a conversation started in a folder below a workspace folder is not listed, except in the worktrees Claude Code makes under `.claude/worktrees`. An extension that adds its own conversations decides which ones to include.

A Claude Code, Codex, Antigravity or OpenCode conversation from another project is listed too while its page is open in a tab or in the **Agent Tower Chat** view in this window. Its row shows the name of the conversation's working folder as a project label after the title, and you see `Project: <name>` when you hover over the row.

The list keeps groups, archive marks, pins, title colours and read marks for each project. These work the same way for conversations from any agent. The saved workspace file identifies the project; without one, the project is the first workspace folder. VS Code windows on this machine that have the same project open share these records. Changes you make in one window show up in the others at once.

[Temporary conversations](temporary-conversations.md) stay out of the list, but one you closed has [a line at the top](temporary-conversations.md#at-the-top-of-the-conversations-list) until it is deleted. By default, the list also hides [background runs, sub-agents and empty conversations](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations). If a conversation has no title, the list shows `(untitled)`. A conversation you've started and not yet sent a message in is listed as `New conversation` while a tab or the sidebar in this window shows it. A new Codex conversation appears once you send its first message.

An empty list shows `No conversations yet`.

### When an agent doesn't list its conversations

If an agent takes longer than 10 seconds to send its list of conversations, you still see the rows from that agent's last list in the sidebar. The new list replaces those rows when it arrives. You see `<Agent> did not list its conversations in time` above the list only if the agent has been late three times in a row and Agent Tower last read the displayed rows from that agent at least three minutes ago. When Agent Tower can't find an agent's program or can't read its conversations, a note above the list has up to three buttons.

### When Codex can't be found

For a missing Codex program, the note reads `Codex was not found. Install it with the button here, or install OpenAI's Codex extension, or set the program to start in agentTower.chat.codex.channels.` **Install Codex** offers to install it (see [Let Agent Tower install it](install-agents.md#let-agent-tower-install-it)), and **Open Settings** opens `agentTower.chat.codex.channels`.

Agent Tower treats Codex as missing if it can't find the program on `PATH`, in OpenAI's Codex extension or where Codex's installers put it, and no [channel](codex.md#channels) in `agentTower.chat.codex.channels` names a program. You see the note only if one of these is true:

- You've started or opened a Codex conversation in this window.
- `agentTower.chat.engine` is `codex`.
- `agentTower.chat.codexNewConversationModel` names a model.
- Codex has saved conversations on this machine.

Agent Tower checks for the program each time it reads the list. The note goes away once it finds Codex. For setup, see [Codex conversations](codex.md).

### When the Antigravity CLI can't be found

If Agent Tower can't find the Antigravity CLI, the note reads `The Antigravity CLI (agy) was not found. Install it with the button here, or set the program to start in agentTower.chat.antigravity.channels.` The note has two buttons: **Install Antigravity CLI** and **Open Settings**. You see it only if you've started or opened an Antigravity conversation in this window, or `agentTower.chat.engine` is `antigravity`.

### When OpenCode can't be found or can't be read

If Agent Tower can't find OpenCode, the note appears only after you start or open an OpenCode conversation in this VS Code window. It reads `OpenCode was not found. Download it with the button here, or set the path of the one you have in agentTower.chat.opencode.path.` You can select **Download OpenCode** or **Show Logs**.

If there's no published OpenCode download for your machine, the note starts with `OpenCode was not found. Install it with the button here` instead, and **Install OpenCode** shows how to install it (see [Install OpenCode](install-agents.md#opencode)).

With an OpenCode version older than 1.19.6, you see `OpenCode <version> is too old: Agent Tower needs 1.19.6 or later. Update it with npm install -g opencode-ai@latest.` This note appears even if you haven't used OpenCode in this window.

The version note has a **Show logs** button. If `agentTower.chat.opencode.path` is empty and a download is available for your machine, you'll also see `Or download it with the button here.` and a **Download OpenCode** button.

For any other error reading OpenCode's conversations, you see `Couldn't list OpenCode's conversations: <error>` with a **Show logs** button.

## Start a conversation

At the top of the sidebar, the New bar shows the icon of the agent you'll use for new conversations, with a small arrow beside it. It is the agent's [letter icon](chat.md#a-chat-tabs-icon), drawn as an outline: an orange C for Claude Code, a green X for Codex, a magenta A for Antigravity or a blue O for OpenCode.

If Agent Tower can't find the agent's program on your machine, the bar moves to an agent whose program it finds (see [Choose which agents are offered](#choose-which-agents-are-offered)). If Agent Tower finds no agent programs, the agent's letter appears in white on a grey square, both on the bar and in the menu that opens when you click it.

Choose where to start the conversation with the split button next to the icon:

- **New in tab**: Open a conversation in a new editor tab.
- **New in sidebar**: Open a conversation in the **Agent Tower Chat** view.

A double click on either button starts only one conversation. A click while the conversation you asked for is still starting does nothing.

Click the hourglass to the right of the New bar to make your next conversation [temporary](temporary-conversations.md). By default, Agent Tower deletes it 10 minutes after you close it (`agentTower.temporaryConversations.deleteAfterMinutes`).

![The New bar at the top of the Conversations sidebar, with the agent's icon, New in tab, New in sidebar and the hourglass](../images/shots/new-conversation.png)

Hover over the icon to see its tooltip:

- `New conversations start in <Agent>. Click to choose another agent`
- `New conversations start in <Agent>, which is not installed. Click to choose another agent`, while the icon is grey

Click the icon to choose from the agents that can start conversations, except those you turn off in `agentTower.sessions.newConversationAgents` and those whose program Agent Tower can't find (see [Choose which agents are offered](#choose-which-agents-are-offered)). Each appears with its icon, filled rather than outlined, in this order: Claude Code, Codex, Antigravity, OpenCode. The agents under **New Conversation in This Group** in a group's menu have the same filled icons. A tick marks the current agent.

Your choice applies in every VS Code window, including windows already open, and stays selected after a reload. Until you choose, the **New** bar uses `agentTower.chat.engine`. If you set it to `claude`, `codex`, `antigravity` or `opencode`, the bar shows that agent; setting it back to `auto` leaves the current selection unchanged. When you use **New Conversation** or otherwise start a conversation without naming an agent, you use the agent shown on the **New** bar. See [Start a conversation](chat.md#start-a-conversation) in the Chat pages chapter.

At first, **New in tab** uses your theme's primary button colour. Once you use the split button, the half you used last has the primary colour and the other has the secondary colour. In a narrow sidebar, the half with the secondary colour shows only its icon. Like the other buttons on the **New** bar, it shows its name when you hover over it.

A half is disabled if the agent can't start a conversation there. The tooltips of **New in tab** and **New in sidebar** read `Start a conversation in a new editor tab` and `Start a conversation in the sidebar`. When the [hourglass](temporary-conversations.md#start-a-temporary-conversation) beside the bar is on, they read `Start a temporary conversation in a new editor tab` and `Start a temporary conversation in the sidebar`.

If a conversation doesn't start, you'll see `No new conversation: <reason>`.

### Other ways to start one

You can also click **New Session**, the plus button after the search and filter icons in the sidebar's title bar. It uses the agent shown in the New bar and opens the conversation in the location marked by the primary button colour. If that half is disabled, **New Session** uses the other half.

With the hourglass on, **New Session** starts a temporary conversation and turns the hourglass off. You won't find this command in the **Command Palette**.

To start a conversation inside a group, select **New Conversation in This Group** from the [group's menu](organize-conversations.md#group-conversations), then choose an agent from the list.

To create a group first, click **New Group**, the button after **New Session** in the title bar. See [Group conversations](organize-conversations.md#group-conversations).

### Choose which agents are offered

In VS Code's **Settings** editor, `agentTower.sessions.newConversationAgents` has one check box per agent: `claude` (Claude Code), `codex` (Codex), `antigravity` (Antigravity) and `opencode` (OpenCode). All four are on by default. When you turn an agent off, it disappears from these lists:

- The agent menu on the **New** bar.
- The agent list for **New Conversation in This Group** in a group's menu.
- The **Agent** list for a [scheduled task that starts a new conversation](scheduled-tasks-new-conversations.md).

If you turn off the agent shown on the **New** bar, the bar switches to the first agent still on. It checks the agent you picked in its menu first, then the agent selected by `agentTower.chat.engine`, then Claude Code, Codex, Antigravity and OpenCode in that order. The bar remembers your pick and shows it again when you turn it back on.

Agent Tower leaves an agent out of all three lists if it can't find the agent's program on your machine, even if its check box is on. For example, Antigravity stays off the lists while `agy` is missing. In **Settings**, the check box stays as you set it. You can still turn it on or off, and your choice takes effect when you install the agent.

If the agent shown on the **New** bar isn't installed, the bar switches to the first installed agent that's on, in the same order as when you turn an agent off. The bar shows the original agent again once you install it.

Agent Tower checks for programs when you return to the VS Code window, when you open the agent menu on the **New** bar or open a group's menu, and before a scheduled task's form opens. If you install an agent whose check box is on, it appears without a window reload, even in a menu that's already open when Agent Tower finds it.

If no installed agent is on, the three lists offer only the agent shown on the **New** bar. The bar:

- Keeps its current agent if it's installed.
- Otherwise switches to the first installed agent, in the same order.
- If no agent is installed, keeps its current agent with a grey icon, and shows the install command in a dialog when you try to start a conversation with it.

When you edit a scheduled task whose agent is turned off or not installed, the **Agent** list still shows that agent and you can save the task with it. The setting doesn't change how existing scheduled tasks run or affect conversations you already have. If you turn an agent off, you can still type `/new` in one of its conversations to start another conversation with that agent.

## Sections of the list

You'll find each conversation in one section: its group, **Ungrouped** or **Archived sessions**. From top to bottom, the list shows **Account & usage**, **Recently closed**, your groups in the order you set, **Ungrouped** and **Archived sessions**. A conversation in this window's list has a second row in **Recently closed** if you closed it in any VS Code window on this machine, unless a window still shows it or its agent still runs it in the background.

Section names appear in capital letters, such as `UNGROUPED`. Each name follows an icon: a person for **Account & usage**, a clock for **Recently closed**, a folder for each of your groups, a list for **Ungrouped** and an archive box for **Archived sessions**. The count in each header tells you how many rows in that section match your filter, your search and the agents you've chosen to show.

Click a section header to fold or unfold it. **Account & usage**, **Recently closed** and **Archived sessions** start folded. The list remembers which sections you've folded after a reload.

An empty group shows `Drag conversations here` when you unfold it. **Recently closed** and **Archived sessions** are hidden when empty. An empty **Ungrouped** section appears only when you have no groups and no filter or search is on.

Once you narrow the list with a filter or search, you see only sections with matching rows.

## Read a row

| Part | What it tells you |
| --- | --- |
| Stripe at the start | Where it is open. Solid blue: in a tab or the sidebar of this window. Blue outline: somewhere else: another VS Code window, a terminal or another program. No stripe: no tab or window shows it. A conversation its agent still runs in the background has no stripe either, but it counts as open and stays out of `Recently closed`; clicking it opens it in this window again |
| Agent icon | The agent the conversation runs in. For Claude Code, Codex, Antigravity and OpenCode it is the agent's [letter icon](chat.md#a-chat-tabs-icon). The icon is filled while the conversation's own program runs, including when a tab or window shows the conversation and when the agent runs it in the background. Once nothing runs the conversation, the icon is an outline even if the tab is still open. A conversation that supervises others (see [Supervisor panel](supervisor.md)) has a gold crown in place of the letter. An agent from another extension shows its own logo |
| Dot on the icon | Red: it waits for you: a dialog, a message from another conversation held for you to review, or a question in its plan asked after your last message. Green: a turn is running, even if it has a plan question for you, or only background work is running. Another extension's logo shows a green ring for background work alone. No dot: none of these |
| Alarm clock, before the title | A [scheduled task](scheduled-tasks-manage.md#conversations-with-an-alarm-clock) will send its prompt to the conversation or can wake it with a command's result. Point at the clock to see `A scheduled task sends its prompt to this conversation` if any task sends its prompt there, or `A scheduled task's command can wake this conversation` if only command tasks can wake it |
| Title | Bold, on a tinted row, for the conversation in front; in the title colour you picked |
| Badges | Up to two labels from its agent, followed by the worktree name. If the conversation belongs to another project, the project name comes last |
| `· 3 processes`, in red | More than one process has it open. Its chat tab says so at its top (see [A conversation open somewhere else](chat.md#a-conversation-open-somewhere-else)) |
| Icon for where else it is open | The icon shows where the conversation is open: a window for another VS Code window, a terminal for a terminal or another program, and four squares for the official Claude Code or Codex panel in this window. In a window where `agentTower.chat.runInBackground` is off, a window with two gears means only Agent Tower's background process still has the conversation. With the setting on, this icon appears in `Recently closed` and in the conversation's own section when only the background process keeps the conversation open and nothing is running or waiting in it. Rows open somewhere else are dimmed, but both rows of such a conversation are not, and they have no stripe; [their details](#see-the-details-of-a-row) say when the background process lets the conversation go (see [Conversations in the background](background.md#close-the-tab-or-the-window)) |
| Pin, in purple | You pinned it |
| Bell, just before the time | It has a reply you have not read |
| Time | How long ago its last message came: `now`, `5m`, `2h`, `3d`, `2mo`, `1y`. In `Recently closed`, how long ago it closed: `closed 5m`. In `Archived sessions`, the time left before the list deletes it, such as `23d left`, or `5h left` in its last day; at `7d left` or less, the time is in the theme's warning colour. [Archive and delete conversations](archive-and-delete.md#see-when-a-conversation-is-deleted) says which archived rows show the time since their last message instead. The row of the conversation in front keeps its time; any other row that waits for you shows `Needs input` in place of the time, or a short pill with a question mark if the row is narrower than about 260 pixels |

Pins and bells have separate columns in the **Conversations** sidebar and the [**Session History**](chat.md#open-a-conversation-in-the-sidebar) list. Where one row has a pin or bell, rows without it leave a gap so the icons that show where else a conversation is open also line up. If the gaps would crowd out another item, the row drops them all and its icons sit closer to the time. On a row showing `Needs input`, the icons sit farther left because `Needs input` is wider than the time. As a row narrows, it keeps room for about six letters of the title. Whole badges and the [counts of waiting rows](#see-who-waits-on-whom) disappear from right to left. The icons at the end of the row follow, starting with the one farthest from the time. With the icons gone, the row shortens the title as needed to show the time and the full red process count. It hides the count only if even the shortest title leaves too little room for both. If a row that would show `Needs input` is narrower than about 260 pixels, a short pill with a question mark replaces `Needs input`; the pill is as wide as the time, so the icons stay in line.

Conversation titles highlight the text that matches your search.

A conversation counts as read after it stays in front for 1.5 seconds with its VS Code window focused. A conversation shown in the **Agent Tower Chat** view also counts as read after 1.5 seconds in the focused window, regardless of which editor tab is active.

A dimmed row means the conversation is open somewhere else. Its title, time and icon are faded. On a Claude Code, Codex, Antigravity or OpenCode row the dot is part of the icon and fades with it; on another agent's row the dot stays at full brightness. When you hover over a conversation that's open only in a terminal or another program, the pointer changes to a slashed circle. A conversation open in the official Claude Code or Codex panel in this window keeps the usual pointer, since clicking it brings that panel's tab to the front.

Hover over a row or highlight it with the arrow keys to show its buttons. They replace the time or `Needs input`, the icon for where else it is open and the bell at the end of the row.

- **Pin** or **Unpin**: You can't pin an archived conversation.
- **Rename**: Works for Claude Code and Codex conversations, and for OpenCode conversations with OpenCode 2.
- **Archive** or **Unarchive**: Move the conversation into or out of **Archived sessions**.

![A row under the pointer in the Conversations sidebar, with its buttons at the end and its details box below](../images/shots/conversations-hover.png)

## How rows are ordered

In each group and in **Ungrouped**, conversations you have open in this window come first, whether they're in a tab or in the sidebar. Next come conversations open somewhere else but not in this window: in another VS Code window, a terminal or another program. If no tab or window shows a conversation but its agent still runs it in the background, it counts as open somewhere else. Conversations that aren't open anywhere come last, starting with the one with the most recent message.

The first two sets of rows each put the newest 15-minute slot first. A conversation's last message determines its slot. Slots start at :00, :15, :30 and :45 on your machine's clock.

Within a slot, a row's position depends on when you opened the conversation here or when it became open only somewhere else, and on when its messages arrive.

| What happens | Where the row goes |
| --- | --- |
| A new message in the same 15-minute slot | It stays where it is |
| A new message in a newer slot | First in that slot |
| A conversation starts | First in the current slot |
| You open or reopen a conversation in this window | Among the rows open here, after the rows already in its slot |
| You close its tab here while it's still open somewhere else, or while its agent still runs it in the background | Among the rows open somewhere else, after the rows already in its slot |
| While it isn't open here, it opens in another window, a terminal or another program, or its agent starts running it in the background | Among the rows open somewhere else, after the rows already in its slot |
| Another window or program closes it while it's still open here or somewhere else | It stays where it is |
| It closes everywhere, or its agent leaves it idle after its tab closed | Among the rows not open anywhere, by its last message |
| You pin it, or a turn starts or stops while a tab, window or terminal shows it, with no new message | It stays where it is |
| You reload the window, or open a new one | Each slot is sorted by last message |

Rows stay in place while your pointer is over the list or one of the list's menus is open. The same goes while you have a row highlighted with the arrow keys and the sidebar has focus. New rows still appear. If a conversation changes between open here, open somewhere else and closed, its row moves at once to its new place.

In **Archived sessions**, the most recently archived conversation comes first. When you show background runs and sub-agents, each appears indented directly below the conversation that started it.

## See the details of a row

Rest your pointer on a row for 600 ms to see its details.

| Line | When it is there |
| --- | --- |
| The conversation's full title | When it has one, even if the row cuts it short |
| `Codex · Ungrouped` | Always: the agent and the section |
| `Session ID: <id>` | Always |
| `Started <date and time>`, `Last active <date and time>` | When its agent reports them; the time is written like `2026-03-01 09:12` |
| `Deleted on <date> (in <time>): <days> days after it was archived or last active, whichever is later` | In `Archived sessions`, `<days>` being the `agentTower.sessions.deleteAfterDays` setting; the date is written like `2026-03-01`. If the list doesn't delete a conversation when it's due, the line gives the reason instead, such as `Not deleted automatically: it is pinned` |
| `A dialog waits for you`, `Asked you a question and stopped`, `Asked you a question and is still working`, `A turn is running`, `Background work is running` | When the row has a dot |
| `Supervisors: <title> (lead); observing: <title>` | When other conversations [supervise](supervisor.md#see-who-leads-a-conversation) it, lead first: `no lead` when it has only observers, and `not open` after a supervisor that is not open: no VS Code window shows it, and its agent does not go on in Agent Tower's background process |
| `Open in this window`, `Open in this window, in the sidebar`, `Open in the VS Code window "<name>"`, `Open in <place>`, `Runs in <place>`, `Running in the background, no tab open` | Where it is open, and where a turn runs. `<place>` names the program that has it, such as `another VS Code window in <folder>` for the Claude Code or Codex panel of another window, or `terminal pts/3`; indented lines under it name that program's process, such as `pid <pid>, running for <time>`, and its folder |
| `Open in the Agent Tower background process, no tab open`, then `Stops once no window has shown it for 30 minutes with nothing to do; a message from another conversation or a scheduled task starts it again` | When the conversation is open only in Agent Tower's background process and nothing is running or waiting for your reply. For Claude Code, the second line says 5 minutes because that's how long its idle `claude` process keeps running after the last window stops showing the conversation |
| `Worktree: <name>` | When it runs in a worktree |
| `Project: <name>` | When it belongs to another project and its page is open in this window |
| `Open in 2 processes at once` | When more than one process has it open. When its agent names the processes, `<agent> runs this conversation in 2 processes at once, and what is sent to it can reach any of them:` instead, then a line for each: `pid <pid>, started <date and time>, in <place>`, the place being the window that shows it when Agent Tower runs it |
| Its agent's badges and extra lines | When its agent adds them |

The details box appears below the row, or above it if there isn't room below.

Hover over a button for 400 ms and its name appears in a box like the row's details box. You can see names this way for the agent icon, both halves of the split button and the hourglass in the New bar. The filter-menu button below the bar and each row's buttons show their names the same way.

## Open a conversation

Click a row or press Enter on a highlighted row to open its conversation. Agent Tower doesn't open a second copy of a conversation that's already open.

Ctrl+click (Cmd+click on macOS) and Shift+click select rows instead of opening them. See [Select several conversations](organize-conversations.md#select-several-conversations).

| Where it is now | What opening the row does |
| --- | --- |
| Open in this window | Brings it to the front, in its tab or in the sidebar |
| Open in another VS Code window on this machine | That window shows it and comes to the front, except in the cases in [Known limits](known-limits.md#bringing-another-window-to-the-front). If that window does not answer within 5 seconds: `"<title>" is open in <place>, which did not answer. Close it there, or reload that window, to open it here.` |
| Open only in a terminal or another program | If the official Claude Code or Codex extension has the conversation open in this window, its tab comes to the front with an offer to move the conversation to Agent Tower ([Claude Code conversations](claude.md), [Codex conversations](codex.md)). Otherwise nothing opens, and a notification says `Close "<title>" in <place> first, so that two programs do not write the same conversation.` `<place>` names where it is open, such as `a VS Code terminal` or `terminal pts/3` |
| Open only in Agent Tower's background process, in a window where `agentTower.chat.runInBackground` is off | The background process lets go of it, and it opens in this window. If that process can't let go yet, because a turn runs there, the conversation waits there for your answer, or work it started runs on there in the background, the tab shows the conversation's history with the reason and opens it once the process lets go. While a turn runs there, that tab answers its requests, stops it, queues a message for after it and, for a Claude Code conversation, moves a running command to the background |
| Not open | It opens in this window. A Claude Code, Antigravity or OpenCode conversation on Agent Tower's chat pages opens where `agentTower.chat.preferredLocation` says, an editor tab by default. Any other conversation opens where you had it when you last closed it here, otherwise where its agent opens conversations first |

If a conversation belongs to another worktree of the same Git repository, you can open it using its row, [**Find Conversation by Title or ID...**](#jump-to-a-conversation-by-title-or-id), or [**Next Conversation** or **Previous Conversation**](#move-to-the-next-or-previous-conversation). If that worktree's window is open and lists the conversation, it opens there and your status bar shows `Opened in <project>`. Otherwise it opens in your current window.

If the row's agent can't open it, you'll see `<Agent> cannot open conversations from this list.` When opening fails, the message is `"<title>" could not be opened: <reason>`.

To choose where a conversation opens, right-click its row and select **Open in Tab** or **Open in Sidebar**. Each option appears when the conversation isn't open in this window and its agent can open it in that location. Unless it's already open here, a Claude Code or Codex conversation also has an **Open in Agent Tower Chat** option. This opens the conversation's [chat page](chat.md) in an editor tab in this window.

An [archived conversation](archive-and-delete.md) stays in **Archived sessions** when you open it or send it a message, from an Agent Tower tab or another program. Only **Unarchive** moves it to **Ungrouped**.

Right-click a single row for a conversation that's open in this or another VS Code window. The menu starts with **Switch to Session**, which brings the conversation to the front in that window. **Resume Session** is the first menu item for a conversation its agent can open, provided it isn't already open in a VS Code window. The conversation may still be open in a terminal or another program. Both menu items do the same thing as clicking the row.

## Narrow the list

You can narrow the list with the filter menu, the search box and the agent filter. To open the filter menu, click the funnel at the right end of the row just below the **New** bar. The funnel is hidden when the list has no conversations.

Point at the funnel to see `Filter by status`, or `Filter by status, <n> selected` while choices are ticked.

| Choice | Keeps |
| --- | --- |
| `Active` | Conversations in `Needs input` or `Working`, conversations with a reply you haven't read, and the conversation in front |
| `Needs input` (under `Status`) | Conversations with a red dot, or conversations with a running turn and a plan question for you |
| `Working` (under `Status`) | Conversations with a turn or background work in progress that aren't waiting for you: a green dot or green ring |
| `Completed` (under `Status`) | Conversations in neither of the other two statuses |
| `Open` (under `Tabs`) | Conversations open in this window |
| `Closed` (under `Tabs`) | Conversations not open in this window |
| `Pinned` | Conversations with a purple pin |
| `Scheduled` | Conversations with an [alarm clock](scheduled-tasks-manage.md#conversations-with-an-alarm-clock) before the title: a scheduled task will send its prompt to them |

Tick as many choices as you need. With **Scheduled** ticked, the list changes as soon as a scheduled task is made, paused, resumed or deleted. The menu stays open until you click outside it or press Escape. Ticking a choice hides archived conversations. The funnel button stays filled and looks pressed as long as a choice is ticked. Each choice has a checkbox and a count. A nonzero count has a red dot before it for **Needs input** and a green dot for **Working**.

Under `Status`, a conversation can match any of the choices you tick. The same applies under `Tabs`. You can filter by `Status` or `Tabs` alone. If you use both, a conversation must match a selected status and a selected tab choice to appear. Tick **Pinned** to require a pin as well, and **Scheduled** to require the alarm clock. **Active** adds its conversations whatever else you've ticked.

The counts include all conversations that aren't archived for the agents you show. A conversation that appears in two sections counts once. Searching doesn't change the counts.

When the filter menu hides every remaining conversation, you see `No conversations match the filter` and a **Clear filter** button. With only **Active** ticked and no search, the message is `No active conversations`.

Click **Clear filter** to untick all choices and keep your search. Your filter choices stay in place when the view is redrawn and when you reload the window.

### Search the list

To search, click the search icon in the view's title bar or start typing while the list has focus. The box shows `Search conversations…`. Search matches the title or Git branch, ignoring case. Type four or more characters without spaces to match part of a session ID as well.

Press Down in the search box to move to the rows. Press Enter in the box to open the highlighted row. With no row highlighted, Enter opens the first match outside `Recently closed`.

Click the × button (**Clear search**) or press Escape to empty the box. Press Escape again to close it. Redrawing the view keeps your search. Reloading the window clears it.

![A search for "import" in the Conversations sidebar, with two matching conversations](../images/shots/conversations-search.png)

### Show only some agents

To choose which agents' conversations you see, click the robot head in the view's title bar. Clear an agent's checkbox to hide its rows. The agents you hide stay hidden after a reload. The menu lists Claude Code, Codex, Antigravity and OpenCode in that order.

When the search or agent filter leaves no rows, you see `No conversations match`.

## Jump to a conversation by title or ID

Run **Agent Tower: Find Conversation by Title or ID...** from the view's **...** menu. Picking a conversation opens it the same way clicking its row does. The box says `Search titles, or four or more characters of a conversation id`.

You can search across the list regardless of your choices in the filter menu, search box and agent filter. The command leaves out temporary conversations and the background conversations the list hides. It uses the same search rules as the search box and highlights the part you typed in each matching session ID.

You see up to 200 conversations, with open conversations first, then the newest. Each item shows the title and agent's name, with ` · archived` after the name if it's archived. The session ID appears below.

![Find Conversation by Title or ID with "import" typed and two matches](../images/shots/conversations-find.png)

### Move to the next or previous conversation

From the Command Palette, run **Agent Tower: Next Conversation** or **Agent Tower: Previous Conversation**. The commands follow your groups in sidebar order, then `Ungrouped`. They skip `Recently closed` and `Archived sessions` and wrap from the last conversation to the first.

Both commands include conversations in folded sections and ignore any filter or search. They skip a conversation with no messages yet, unless it's the one in front. If none of them is in front, **Next Conversation** opens the first and **Previous Conversation** the last.

Bring the chat sidebar forward or click into it to put its conversation in front, even while a chat tab is the active editor tab. To put a chat tab's conversation back in front, bring the tab forward, click the tab or click inside its page.

## See who waits on whom

You can open the dependency graph in an editor tab with **Agent Tower: Show Conversation Dependencies**, the hierarchy icon in the title bars of the Conversations list and every editor. Each window has one graph tab, and the command brings it to the front. **Dependencies** at the right of a conversation's [Agent map](chat.md#agent-map) opens the graph too, with that conversation's card selected in the middle of the view.

![The Conversation dependencies tab in columns: this window's two conversations in the middle, the two that wait on them on the left, one of them their supervisor, and on the right the conversations they wait on and a box counting 4 more, with yellow badges for plan rows waiting on you and two red lines between two conversations that wait on each other](../images/shots/conversations-dependencies.png)

- The graph is laid out in columns, like the [Agent map](chat.md#agent-map). In the middle: the conversations this window shows. On their left: their supervisors, then the conversations waiting on them. On their right: the conversations they manage, then the ones they wait on. A side with many cards takes two columns, the second half a row lower, and a line to a card in the second column runs between two cards of the first. The `N more` box under the right column counts the other conversations on this machine that have work plan rows in progress or waiting, or that another conversation waits on. Click the box to show them as cards, in columns further right.
- A line: an arrow from a conversation with plan rows in state `waiting` to the conversation they wait on. Number on the arrow: how many rows wait. Red: two conversations wait on each other. Thin and dashed: a supervisor and a conversation it manages.
- A yellow badge: rows that wait on you (`waits on you n`). `?: n`: rows that wait on a conversation they do not name.
- Two stacked sheets and a number at a card's bottom right: the number counts other conversations whose changes overlap this conversation's changes. Only conversations active in the past hour count (see [When two conversations' changes can collide](supervisor.md#when-two-conversations-changes-can-collide)). Point at the badge to see each conversation and the files where its changes overlap. For each conversation, you can also see whether it shares this conversation's working tree or works on another branch.
- Card borders: solid, this window; grey, another window; dashed, Agent Tower's background process; dotted, not open.
- Click a card to see the first line of the conversation's latest reply, what the conversation waits on and its sub-agents, along with **Open conversation** and **Show agent map** (see [Agent map](chat.md#agent-map)). Double-click the card to open the conversation.
- Select **Fit** to bring the whole graph into view in the tab. **Show all** draws the conversations of the `N more` box as cards. When **Dependencies** on an Agent map opens the graph for a conversation in that box, **Show all** turns on by itself. **Supervisor links** shows or hides the supervisors' lines. Drag the background to move the whole graph, and scroll to zoom.
- Drag a card to move it. It snaps to an 8-pixel grid and, near another card's edge or middle, lines up with it while a guide line shows. A card dropped on another card moves to the nearest free spot.
- Cards you moved keep their places in this workspace, even after you close the tab or reload the window. When the graph refreshes, cards already in it stay where they are and new cards take free spots. **Reset layout** puts every card back in the automatic layout.
- A row of the list shows the same counts: yellow, rows waiting on you; `→n`, rows waiting on other conversations; `←n`, rows of other conversations waiting on it.

The dependency graph counts only work plan rows in state `doing` or `waiting`. A waiting line comes from a `waiting` row; a supervisor's line comes from the Supervisor panel. You see no waiting lines from a conversation without a work plan. In the **Interface features** [token mode](token-costs.md#choose-a-token-mode), no conversation keeps a work plan. When the graph has no cards to draw, the tab reads `No conversation in this window has rows under way.`

## See every conversation on this machine

Use **Agent Tower: Show Global Conversations** to see what conversations across your VS Code windows are doing now. The flat list icon runs the same command from the **Conversations** list's title bar and from every editor's title bar, where it follows the dependency graph's hierarchy icon. Each window has one **Global Conversations** tab, and the command brings it to the front.

The tab includes conversations open in any VS Code window on this machine, conversations Agent Tower's background process runs, and stopped conversations with a reply you haven't read. In the header, you see counts such as `2 windows · 9 conversations · 2 need you` and can switch between **By project** and **By supervisor**. The tab remembers your view when you close and reopen it.

Choose **All**, **Needs you**, **Working** or **Hide idle** to filter both views. **Needs you** shows conversations waiting for you to approve a tool call or answer a question, in their chat or in their work plan. **Hide idle** leaves out `idle` and `not running` conversations. **By project** groups conversations by working folder, with this window's folder first. If a conversation comes from a window with several folders or runs only in the background process, you see it under its working folder. In **By supervisor**, each [supervisor](supervisor.md) appears in the first row of a group, followed by the conversations it leads. Conversations without a supervisor come last under `No lead supervisor`.

Each row shows a state from the [**Conversations** view](conversations-panel.md#which-conversations-it-lists) in the bottom panel (`at a permission prompt`, `needs you`, `working`, `replied, not read` or `idle`) or `not running`. Conversations that need you come first in each group. The agent icon beside each title matches the one on the conversation's tab. It's filled while the conversation's program runs and appears as a frame when it doesn't. In **By project**, each row also shows where the conversation is open: `this window`, `window <name>` (the other window's project name), or `no window`.

At a permission prompt, `Approve:` shows the tool and what the call is about. When a conversation is waiting for an answer, `Asks:` shows its question. Other rows show the status the conversation wrote in its work plan's brief. If it hasn't written one, you see `No status written` and its plan rows in state `doing`. When a conversation runs again more than 5 minutes after writing its status, the status appears in grey followed by `written <age> ago, ran since`.

If a conversation has a supervisor, click `Supervisor: <name>` to open the supervisor's conversation. On the supervisor's own row, `Supervisor · Leads N` shows how many conversations it leads. In **By supervisor**, click any row's project tag to switch to **By project** and scroll to that project's group.

Click a row to select it. Use the arrow keys to move the selection. Double-click a row or press Enter on the selected row to open the conversation in its window and bring that window to the front. On each row, **Agent map** opens the conversation in its [map view](chat.md#agent-map), and **Dependencies** opens the [dependency graph](#see-who-waits-on-whom) with that conversation's card selected.

The tab uses your VS Code display language, English or Chinese. You see each conversation's title and status as written. A narrow tab hides the column that shows where each conversation is open. Below about 520 pixels wide, it also hides the row buttons and tags.

## Reopen a closed conversation

Look in `Recently closed` for conversations you closed in this window, either in a tab or in the sidebar. Press Ctrl+Shift+T (Cmd+Shift+T on macOS) to reopen your most recently closed conversation if the last editor tab you closed in this window was a conversation tab. Otherwise, the shortcut runs VS Code's **Reopen Closed Editor**. To use **Reopen Closed Editor** everywhere, turn off `agentTower.chat.reopenClosedSessionShortcut`. It's on by default.

`Recently closed` shows up to 10 conversations by default. Set `agentTower.sessions.recentlyClosed` to change the number, or set it to 0 to hide the section. The most recently closed conversation comes first, and each row shows `closed <age>`.

Agent Tower records a conversation as closed when its chat tab closes. To close the conversation the **Agent Tower Chat** view shows, run **Close the Sidebar's Conversation** from the Command Palette. Agent Tower also records it as closed if you open another conversation in its place or remove the view from the side bar. If you hide the side bar, its conversation stays open in this window. Its row keeps the same solid blue stripe you see for a conversation whose tab is behind another tab.

`Recently closed` includes conversations in this window's list that you closed in any VS Code window on this machine. For example, if you close a conversation in a window on one Git worktree, it also appears in `Recently closed` in a window on another worktree of the same repository (see [What the list shows](#what-the-list-shows)).

This section leaves out a conversation while it's open in this window, while another VS Code window on this machine shows it, or while its agent still runs it in the background.

### The 50 most recently closed

Agent Tower keeps a history of the 50 conversations in this window's list that you closed most recently. Every VS Code window on this machine reads the same history from `~/.agent-work-plan/session-list/closed.json`. The history survives reloading or closing a window. Temporary conversations don't appear in that history.

Run **Agent Tower: Reopen Closed Conversation** from the view's **...** menu or the Command Palette. Of those 50 conversations, the command reopens the one you closed most recently in a window of this [project](#what-the-list-shows). The project is the saved workspace file or the first workspace folder. If you closed none of those conversations in a window of this project, the command reopens the one you closed most recently in any window. It opens where you had it, in a tab or the sidebar. If there's no conversation to reopen, VS Code's **Reopen Closed Editor** runs instead.

## Organize, archive and delete conversations

To pin, rename, colour or group conversations, or mark them read or unread, see [Organize conversations](organize-conversations.md).

By default, the list archives a conversation after 14 days without a message. When that happens, you get a notification with a **Show Archived** button that opens the **Archived sessions** section; the list also notifies you when it deletes conversations from that section on its own. [Archive and delete conversations](archive-and-delete.md) explains which conversations the list skips when archiving and how to archive or delete one yourself.

## Account & usage

You see one block in `Account & usage` for each agent that reports account and usage information, in the order Claude Code, Codex, Antigravity, OpenCode. The section is hidden when no agent reports it.

![The Account & usage section of the Conversations sidebar, with the account details of Claude Code, Codex, Antigravity and OpenCode](../images/shots/account-usage.png)

Each block starts with the agent's outlined letter icon from the **New** bar, followed by the agent's name and up to three links. If Agent Tower can't find that agent's program, the letter is white on a grey square. Next come labels and their values, then up to four usage bars, each with its percentage. Bars turn orange at 80%. Claude Code's bars instead turn amber at the warning level Claude Code reports and red at the limit. Codex's `Monthly spend` bar turns amber at 70% of the limit and red once the model provider reports it reached. Antigravity's bars show the percentage of the limit remaining, using amber for the last 20% and red when none remains. Once they turn amber or red, they stay visible under the folded section header.

A bar shows the time until its reset as a duration, such as `resets 45m` or `resets 2h 15m`. For a reset a day or more away, you see a date and time, such as `resets 03/14 09:00`. A reset time that has passed says `resets now`.

At the end of each agent's block, `This conversation` shows details for the last conversation from that agent that you had in front in this window.

## Restricted Mode

Until you trust the workspace, you can see and open conversations that other extensions add, but you can't change them. The list doesn't show Agent Tower's Claude Code, Codex, Antigravity or OpenCode conversations because their chat pages start only in a trusted workspace.

You can still use the filter menu, search box, agent filter and **Agent Tower: Find Conversation by Title or ID...**. **Mark as Unread** and **Mark as Read** take effect only in this window. Once you trust the workspace, Agent Tower saves your read and unread marks in the list's records.

You won't see the **New** bar, the hourglass or the row buttons. **New Session** and **New Group** are still visible in the view's title bar, greyed out, and clicking them does nothing. Dragging and renaming conversations don't work either. The list doesn't archive or delete conversations automatically.

The row menu offers only **Switch to Session**, **Resume Session**, **Open in Tab**, **Open in Sidebar**, **Mark as Unread** and **Mark as Read**.

Above the list, you see `Restricted Mode: the list shows conversations and changes nothing. Some agents start only in a trusted workspace.` and a **Manage Workspace Trust** button.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.sessions.recentlyClosed` | `10` | How many recently closed conversations [Recently closed](#reopen-a-closed-conversation) lists, 0 to 50; 0 hides the section |
| `agentTower.sessions.hideBackground` | `true` | Hides [background runs, sub-agents and empty conversations](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations) |
| `agentTower.chat.reopenClosedSessionShortcut` | `true` | Ctrl+Shift+T (Cmd+Shift+T on macOS) [reopens the conversation closed last](#reopen-a-closed-conversation) when the last editor tab you closed in the window was a conversation tab |

You'll find the archive and deletion settings in [Archive and delete conversations](archive-and-delete.md#settings) and the temporary conversation setting in [Temporary conversations](temporary-conversations.md#settings).

## Limits

The list appears in English regardless of your VS Code display language. If you use Simplified or Traditional Chinese, only the supervisors line in a row's details appears in that language.

`Started`, `Last active` and the dates in `Archived sessions` use the time zone of the machine the extension runs on. In a remote window, that's the remote machine's time zone.

You can start Claude Code, Codex, Antigravity and OpenCode conversations in a tab or in the sidebar. A temporary Claude Code conversation starts only in a tab. Claude Code, Codex and OpenCode let you delete and rename conversations, though renaming in OpenCode requires OpenCode 2.

When another extension adds conversations through the [protocol](protocol.md), it decides which actions it offers, whether it shows account and usage information and which of its own items it adds to the row menu.

The list keeps its records in `~/.agent-work-plan/session-list/` on the machine the extension runs on. Windows connected to another machine keep their own records.

## See also

- [Organize conversations](organize-conversations.md)
- [Archive and delete conversations](archive-and-delete.md)
- [Temporary conversations](temporary-conversations.md)
- [Conversations panel](conversations-panel.md)
- [Notifications and the status bar](notifications.md)
- [Settings and commands](settings.md)