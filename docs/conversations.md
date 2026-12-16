# Conversations sidebar

The **Conversations** sidebar shows this workspace's Claude Code, Codex and OpenCode conversations in one list. You can also start a conversation here.

![The Conversations sidebar with Claude Code, Codex and OpenCode conversations in their sections, each with its status dot](../images/shots/conversations.png)

## Open the sidebar

Click `Agent Tower - Conversations` in the activity bar. Its icon is a box over two boxes, above the Agent Tower icon for the **Work plan** view. The icon's badge counts the conversations in this [project](#what-the-list-shows) that are waiting for you, those with a red dot or red ring, including conversations from agents you hide in the list.

Hover over the icon to see the count as text, for example `3 conversations need you`. The [status bar count](notifications.md#the-status-bar-count) covers every project on this machine.

## What the list shows

Agent Tower lists Claude Code, Codex and OpenCode conversations whose working folder is inside one of this window's workspace folders or in another worktree of the same Git repository. Other extensions decide which of their conversations to add to the list. The list keeps its own records per project and shares them across VS Code windows on this machine.

The project is identified by the saved workspace file or, if there isn't one, by the first workspace folder. Groups, archive marks, pins, title colours and read marks apply across agents. If you change one of these in one window, every other window for the same project updates at once.

An empty list shows `No conversations yet`. If an agent takes too long to respond, its previous rows stay in the list with `<Agent> did not list its conversations in time` above them. When Agent Tower can't find an agent's program or list its conversations, it shows a note above the list with up to three buttons. A missing Codex program prompts a note only if you've used Codex to open or start a conversation in this window, chosen it for new conversations, or kept any of its conversations on this machine. It reads `Codex was not found. Install OpenAI's Codex extension, or codex with npm install -g @openai/codex, or set the program to start in agentTower.chat.codex.channels.` and has **Show Codex Extension** and **Open Settings** buttons. To set up Codex, see [Codex conversations](codex.md).

If Agent Tower can't find OpenCode, you see a note only after you start or open an OpenCode conversation in the current VS Code window. The note reads `OpenCode was not found. Install OpenCode 2 with npm install -g @opencode/cli and reload the window, or download it with the button here.` Its buttons are **Download OpenCode** and **Show Logs**. If no download is published for your machine, the note ends with `or set the path of the one you have in agentTower.chat.opencode.path.` and shows only **Show Logs**.

The note for OpenCode versions older than 1.19.6 explains that you need to update OpenCode and how to do it. You'll see it even if you haven't used OpenCode in this window. It has a **Show Logs** button, plus **Download OpenCode** when `agentTower.chat.opencode.path` is empty and a download is published for your machine.

[Temporary conversations](temporary-conversations.md) stay out of the list. By default, the list also hides [background runs, sub-agents and empty conversations](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations).

## Start a conversation

At the top of the sidebar, the New bar starts with the logo of the agent you'll use for new conversations. A small arrow sits beside the logo. Choose where the conversation opens with the two halves of the split button next to the logo, `New in tab` and `New in sidebar`. `New in sidebar` opens the conversation in the **Agent Tower Chat** view. Click the hourglass next to the split button to make your next conversation [temporary](temporary-conversations.md). By default, Agent Tower deletes it 10 minutes after you close it (`agentTower.temporaryConversations.deleteAfterMinutes`).

![The New bar at the top of the Conversations sidebar, with the agent's logo, New in tab, New in sidebar and the hourglass](../images/shots/new-conversation.png)

To switch agents, click the logo. The menu lists the agents that can start conversations, with a tick beside the current agent. Your choice carries across windows and reloads. Until you pick one, the bar uses the first agent that can start a conversation in this order: Claude Code, Codex, OpenCode.

The half you used last has your theme's primary button colour. The other half has the secondary button colour. Before you use either half, `New in tab` has the primary colour. If the agent can't open a conversation in one of the two places, that half is disabled. When the sidebar is narrow, the half with the secondary colour shows only its icon.

In the **Conversations** sidebar's title bar, click `New Session` (the plus button after the search and filter icons) to start a conversation with the agent shown by the New bar's logo. `New Session` uses the half with the primary button colour to open the conversation in a tab or in the sidebar unless that half is disabled, in which case it uses the other half. If the hourglass is on, the conversation is temporary and the hourglass turns off. `New Session` is not in the Command Palette.

If the conversation doesn't start, you see `No new conversation: <reason>`. To start one in a group, use `New Conversation in This Group` in the [group's menu](organize-conversations.md#group-conversations).

## Sections of the list

Each conversation belongs in exactly one section: its group, `Ungrouped` or `Archived`. From top to bottom, the sections are `Account & usage`, `Recently closed`, your groups in the order you set, `Ungrouped` and `Archived`. `Recently closed` repeats conversations you closed in this window, which also appear in their own sections.

Each header shows how many rows match your [current filter](#narrow-the-list). Click the header to fold or unfold the section. `Account & usage`, `Recently closed` and `Archived` start folded. Your choice carries across reloads.

`Recently closed` and `Archived` are hidden when empty. An empty group shows `Drag conversations here`. While a filter or search is on, groups with no matching rows are hidden. An empty `Ungrouped` section appears only when you have no groups and no filter is on.

## Read a row

| Part | What it tells you |
| --- | --- |
| Stripe at the start | Solid blue: open in this window. Blue outline: open somewhere else, in another VS Code window, a terminal or another program. Muted blue, between the solid blue and grey: no tab shows it, but its agent still runs it in the background; it stays among the open conversations and out of `Recently closed`, and clicking it opens its tab here again. Grey: closed in this window lately, one of the last 50 closed here; its tooltip adds "still running" while the conversation runs |
| Agent logo | The agent the conversation runs in |
| Dot on the logo | Red: it waits for you: a dialog, a message from another conversation held for you to review, or a question in its plan asked after your last message. Red ring: such a question while it is still working. Green: a turn is running. Green ring: only background work runs. No dot: stopped, with nothing asked |
| Title | Bold, on a tinted row, for the conversation in front; in the title colour you picked |
| Crown | It supervises other conversations (see [Supervisors](#supervisors)) |
| Badges | Labels from its agent, and the name of its worktree |
| `· 3 processes`, in red | More than one process has it open |
| Window or terminal icon | It is open in another VS Code window, or in a terminal or another program |
| Pin | You pinned it |
| Envelope | It has a reply you have not read |
| Time | How long ago its last message came: `now`, `5m`, `2h`, `3d`, `2mo`, `1y`; in Recently closed, how long ago it closed: `closed 5m`. In Archived, the time left before the list deletes it, such as `23d left`, or `5h left` in its last day. At `7d left` or less, the time is in the theme's warning colour. [Archive and delete conversations](archive-and-delete.md#see-when-a-conversation-is-deleted) says which archived rows show the time since their last message instead |

A conversation counts as read only after it stays in front for 1.5 seconds while its VS Code window has focus. While the Agent Tower Chat view is open, the conversation it shows counts as read the same way, whichever editor tab is in front. A dimmed row means the conversation is open somewhere else. For conversations open only in a terminal or another program, the pointer over the row is a circle with a slash through it. When you point at a row or highlight it with the arrow keys, buttons replace the time and icons at the end of the row: **Pin** or **Unpin**, **Rename** if the agent supports it, and **Archive** or **Unarchive**.

![A row under the pointer in the Conversations sidebar, with its buttons at the end and its details box below](../images/shots/conversations-hover.png)

## How rows are ordered

Within each group and `Ungrouped`, conversations open anywhere come first, ordered by the 15-minute slot of their last message. Slots start at :00, :15, :30 and :45 on this machine's clock, with the newest slot first. If an agent still runs a conversation with no tab or window showing it, its row comes with the other open rows and has a muted blue stripe halfway between the solid blue of a row open in this window and the grey of a row recently closed here. Conversations that aren't open anywhere follow, from the most recent last message to the oldest. These include rows with a grey stripe.

A row's position within its slot depends on when you open the conversation and when a message arrives.

| What happens | Where the row goes |
| --- | --- |
| A new message in the same 15-minute slot | It stays where it is |
| A new message in a newer slot | First in that slot |
| A conversation starts | First in the current slot |
| You open or reopen a conversation | Last in its slot |
| A conversation closes | Among the rows not open anywhere, by its last message |
| You pin it, or a turn starts | It stays where it is |
| You reload the window, or open a new one | Each slot is sorted by last activity |

Rows stay in place while your pointer is over the list, a menu is open or you have a row highlighted with the arrow keys. New rows still appear. The list applies the new order afterwards.

## See the details of a row

A row's details appear after your pointer rests on it for 600 ms.

| Line | When it is there |
| --- | --- |
| `Codex · Ungrouped` | Always: the agent and the section |
| `Session ID: <id>` | Always |
| `Started <date and time>`, `Last active <date and time>` | When its agent reports them |
| `Deleted on <date> (in <time>): <days> days after it was archived or last active, whichever is later` | In Archived, where `<days>` is the `agentTower.sessions.deleteAfterDays` setting. For a conversation the list doesn't delete when it's due, the reason instead, such as `Not deleted automatically: it is pinned` |
| `A dialog waits for you`, `Asked you a question and stopped`, `Asked you a question and is still working`, `A turn is running`, `Background work is running` | When the row has a dot |
| `Supervisors: <title> (lead); observing: <title>` | When other conversations [supervise](supervisor.md#see-who-leads-a-conversation) it, lead first: `no lead` when it has only observers, and `not open` after a supervisor that is not open: no VS Code window shows it, and its agent does not go on in Agent Tower's background process |
| `Open in this window`, `Open in this window, in the sidebar`, `Open in the VS Code window "<name>"`, `Running in the background, no tab open`, `Runs in <place>` | Where it is open, and where a turn runs |
| `Worktree: <name>`, `Open in 2 processes at once` | When they apply. When its agent names the processes, `Claude Code runs this conversation in 2 processes at once, and what is sent to it can reach any of them:` instead, then a line for each: `pid <pid>, started <date and time>, in <place>`, the place being the window that shows it when Agent Tower runs it |
| Its agent's badges and extra lines | When its agent adds them |

The details box appears below the row or, if there isn't room, above it. Buttons in the New bar, the filter-menu button below it and the buttons on each row show their names in a similar box after you hover for 400 ms.

## Open a conversation

Click a row or press Enter on a highlighted row to open its conversation. If it's already open, Agent Tower doesn't open a second copy.

| Where it is now | What opening the row does |
| --- | --- |
| Open in this window | Brings it to the front, in its tab or in the sidebar |
| Open in another VS Code window on this machine | That window shows it and comes to the front, except in the cases in [Known limits](known-limits.md#bringing-another-window-to-the-front). If that window does not answer within 5 seconds: `"<title>" is open in <place>, which did not answer. Close it there, or reload that window, to open it here.` |
| Open only in a terminal or another program | If the official Claude Code or Codex extension has the conversation open in this window, its tab comes to the front with an offer to move the conversation to Agent Tower ([Claude Code conversations](claude.md), [Codex conversations](codex.md)). Otherwise nothing opens. A notification asks you to close the conversation there first so that two programs do not write to the same conversation |
| Not open | It opens in this window, where you last had it, else where its agent opens conversations first: for the conversations of Agent Tower's chat pages, where `agentTower.chat.preferredLocation` says, a tab by default |

To choose where to open a conversation, use `Open in Tab` or `Open in Sidebar` in the row's right-click menu. For a Claude Code or Codex conversation that isn't open in this window, the menu also has `Open in Agent Tower Chat`, which has the same effect as `Open in Tab`: the conversation's [chat page](chat.md) comes up in an editor tab. Opening an [archived conversation](archive-and-delete.md) leaves it in `Archived`. In a trusted workspace, sending it a message from an Agent Tower tab or another program moves it to **Ungrouped**.

When you select one row and its conversation is open in this or another VS Code window, the right-click menu starts with `Switch to Session`, which brings the conversation to the front in that window. You'll see `Resume Session` first if no VS Code window has the conversation open and its agent can open it. A terminal or another program may still have it open. Choosing `Resume Session` does the same thing as clicking the row.

## Narrow the list

You can narrow the list with the filter menu, the search box and the agent filter. To open the filter menu, click the funnel button at the right end of its own row under the New bar. The button is hidden when the list has no conversations.

`Status` and `Tabs` are headings. Each choice has a checkbox and a count:

- `Active` includes conversations in `Needs input` or `Working` and conversations with a reply you haven't read. It also keeps the conversation in front.
- `Status`
  - `Needs input`: conversations with a red dot or red ring.
  - `Working`: conversations with a turn or background work in progress that aren't waiting for you. They have a green dot or green ring.
  - `Completed`: conversations in neither of the other two statuses.
- `Tabs`
  - `Open`: conversations open in this window.
  - `Closed`: conversations not open in this window.
- `Pinned`: conversations with a purple pin.

You can tick any number of choices. The menu stays open while you tick them. Click outside it or press `Escape` to close it. While any choice is ticked, the funnel is filled, the button looks pressed and archived conversations are hidden.

If you tick any `Status` choices, a conversation must match one of them. If you also tick a choice under `Tabs`, it must match one of your `Tabs` choices too. You can use `Tabs` on its own. Ticking `Pinned` requires a pin. Ticking `Active` adds its conversations whatever else you've ticked.

The counts include all conversations that aren't archived from the agents you've chosen to show. A conversation that appears in two sections counts once. Searching doesn't change the counts.

If your choices hide all the conversations left by the search and the agent filter, you see `No conversations match the filter` with a `Clear filter` button. If only `Active` is ticked and there's no search, the message is `No active conversations` instead. Click `Clear filter` to untick all choices and keep your search.

Your filter choices survive the view redrawing and a reload of the window.

To search, click the search icon in the view's title bar, run **Agent Tower: Search Conversations** or start typing while the list has focus. Search matches the title or Git branch. Four or more characters with no spaces also match part of the session ID. Press `Enter` to open the first match. Press `Escape` to clear the box and `Escape` again to close it. Your search survives the view redrawing, but not a reload.

Click the funnel icon in the view's title bar or run **Agent Tower: Choose the Agents Shown**. The menu lists each agent with a checkbox. Clear it to hide that agent's rows. If no rows match your filters, you see `No conversations match`.

![A search for "budget" in the Conversations sidebar, with one matching conversation](../images/shots/conversations-search.png)

## Jump to a conversation by title or ID

Run **Agent Tower: Find Conversation by Title or ID...** and pick a conversation to open it the way clicking its row does. The command is in the view's `...` menu and the **Command Palette**.

You can choose from up to 200 conversations, with open conversations first, followed by the newest. The command's list marks archived conversations and leaves out temporary and hidden background conversations.

This command uses the same search rules as the search box. If you enter part of a session ID, the list highlights that text in each matching ID.

In the Command Palette, **Agent Tower: Next Conversation** and **Agent Tower: Previous Conversation** open the conversation after or before the one in front, following the Conversations sidebar's group order and then **Ungrouped**, wrapping between the last and first conversations and skipping **Recently closed** and **Archived**. If none of those conversations is in front, **Agent Tower: Next Conversation** opens the first and **Agent Tower: Previous Conversation** opens the last. Bringing the chat sidebar forward or clicking into it puts its conversation in front even if a chat tab is still the active editor tab; bringing a chat tab forward, clicking the tab, or clicking into its page puts that tab's conversation in front again.

Both commands skip a conversation that has no message yet, such as the new conversation shown in the empty chat sidebar, unless it is the one in front.

![Find Conversation by Title or ID with "budget" typed](../images/shots/conversations-find.png)

## Reopen a closed conversation

`Recently closed` lists conversations you close in this window. If the last thing you closed in this window was a conversation, Ctrl+Shift+T (Cmd+Shift+T on macOS) reopens it. Otherwise the shortcut runs VS Code's **Reopen Closed Editor**, which you can use everywhere with the same shortcut by turning off `agentTower.chat.reopenClosedSessionShortcut` (on by default).

`agentTower.sessions.recentlyClosed` sets how many conversations appear here. The default is 10; set it to 0 to hide the section. The section lists only conversations that aren't open in this window. The most recently closed conversation comes first, and each row shows `closed <age>`. In their own sections, a grey stripe marks the last 50 conversations you closed. Reloading the window keeps the history behind both `Recently closed` and the grey stripes. Temporary conversations don't appear in it.

Run **Agent Tower: Reopen Closed Conversation** from the view's `...` menu or the **Command Palette** to open the most recently closed conversation that isn't open here. It opens where you last had it. If there's none to reopen, the command runs VS Code's **Reopen Closed Editor**.

## Organize, archive and delete conversations

See [Organize conversations](organize-conversations.md) for how to pin, rename, colour or group conversations and mark them as read or unread.

By default, the list archives a conversation after 14 days without a message. [Archive and delete conversations](archive-and-delete.md) explains which conversations it leaves alone, how to archive one by hand and how to delete one, archived or not.

## Account & usage

`Account & usage` shows one block for each agent that reports account and usage information. If no agent reports any, the section is hidden.

![The Account & usage section of the Conversations sidebar, with an agent's account details and usage bars](../images/shots/account-usage.png)

Each block starts with the agent's logo and name and up to three links. Labels and their values come next, followed by usage bars that show percentages. A bar turns orange at 80%. Its reset time appears as a duration, such as `resets 2h 15m`, or as a date if the reset is more than a day away.

`This conversation` shows details for the conversation you most recently had in front in this window with that agent.

## Supervisors

Rest your pointer on a supervised conversation to see its supervisors in the row's details box.

The crown appears whichever agent the [supervisor](supervisor.md) runs in.

## Restricted Mode

Until you trust the workspace, the Conversations list shows none of Agent Tower's Claude Code, Codex or OpenCode conversations because their chat pages can't run there yet. You can view and open conversations that other extensions add, but you can't change them. The filter menu, search, the agent filter and **Agent Tower: Find Conversation by Title or ID...** all work in Restricted Mode. `Mark as Unread` and `Mark as Read` take effect only in this window. When the workspace becomes trusted, Agent Tower saves the marks to the list's records.

You don't see the New bar, the hourglass or the row buttons. You also see the `New Session` and `New Group` buttons disabled in the view's title bar. You can't drag or rename conversations. The row menu offers only `Switch to Session`, `Resume Session`, `Open in Tab`, `Open in Sidebar`, `Mark as Unread` and `Mark as Read`. No conversations are archived or deleted automatically.

Above the list you see `Restricted Mode: the list shows conversations and changes nothing. Some agents start only in a trusted workspace.` The notice includes a **Manage Workspace Trust** button.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.sessions.recentlyClosed` | `10` | How many conversations closed in this window [Recently closed](#reopen-a-closed-conversation) lists, 0 to 50; 0 hides the section |
| `agentTower.sessions.hideBackground` | `true` | Hides [background runs, sub-agents and empty conversations](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations) |
| `agentTower.chat.reopenClosedSessionShortcut` | `true` | Ctrl+Shift+T (Cmd+Shift+T on macOS) [reopens the conversation closed last](#reopen-a-closed-conversation) while the last thing closed in the window was a conversation |

The settings for archiving and deleting are in [Archive and delete conversations](archive-and-delete.md#settings), and the one for temporary conversations in [Temporary conversations](temporary-conversations.md#settings).

## Limits

- The list is in English in every display language, except the supervisors line of a row's details, which follows VS Code's display language in Simplified or Traditional Chinese.
- The `Started` and `Last active` times in a row's details are in the time zone of the machine the extension runs on; in a remote window, the remote machine's.
- Claude Code, Codex and OpenCode conversations start in a tab or in the sidebar, except that a temporary Claude Code conversation starts only in a tab. All three support deleting and renaming conversations, though renaming in OpenCode requires OpenCode 2. When another extension adds a conversation through the [protocol](protocol.md), it decides which actions it offers and whether to show account and usage information. It also chooses which of its own items to add to the row menu.
- The list's records are kept in `~/.agent-work-plan/session-list/` on the machine the extension runs on, so windows connected to another machine keep their own.

## See also

- [Organize conversations](organize-conversations.md)
- [Archive and delete conversations](archive-and-delete.md)
- [Temporary conversations](temporary-conversations.md)
- [Conversations panel](conversations-panel.md)
- [Notifications and the status bar](notifications.md)
- [Settings and commands](settings.md)
