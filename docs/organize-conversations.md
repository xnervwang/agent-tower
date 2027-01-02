# Organize conversations

In the **Conversations** sidebar, use the buttons at the end of a row or its right-click menu to pin, rename, colour, group, archive or delete a conversation from any agent. The row's buttons appear only while you point to the row or highlight it with the arrow keys.

Your pins, groups, title colours, archived state and read marks appear in all VS Code windows on this machine that have the same project open. The project is the window's saved workspace file, or its first folder if it has none.

![A row's right-click menu in the Conversations sidebar](../images/shots/conversations-menu.png)

## Pin a conversation

Click the pin button at the end of a row or choose **Pin** from its menu. The list won't archive or delete a pinned conversation automatically. The row stays in place; see [how rows are ordered](conversations.md#how-rows-are-ordered).

A pinned row always shows a purple pin at its end. Point to the pin to see `Pinned: kept from being archived or deleted on its own`.

The pin button appears only on rows that aren't pinned or archived. When you point to a pinned row or highlight it with the arrow keys, a purple **Unpin** button takes the place of the pin button.

You can't delete a pinned conversation by hand: **Delete...** is missing from its menu until you unpin it. Archiving the conversation also removes its pin.

To show only pinned conversations that aren't archived, click **Filter by status** (the funnel under the **New** bar) and tick **Pinned**. See [filter menu](conversations.md#narrow-the-list).

## Rename a conversation

Click the pencil button on the row, choose **Rename** from its menu or press F2 with the row highlighted. The title opens for editing with all its text selected. Type a title and press Enter, click elsewhere or switch the sidebar to another view to save it, or press Escape to cancel.

Leaving the title empty keeps the current title. You can rename archived conversations too.

The list supports renaming for all of Agent Tower's Claude Code and Codex conversations, and for OpenCode conversations with OpenCode 2. For conversations added by another extension, that extension determines whether you can rename them. If the agent can't rename a conversation, as with [Antigravity](antigravity.md#limits) conversations, the row has no pencil button or **Rename** menu item, and pressing F2 on the row does nothing.

A conversation that's running or waiting for you in a terminal or another program can't be renamed from the list. You'll see `"<title>" runs in <place>, which would write its old title back. Rename it there.`

In Restricted Mode, you can't rename from the list. The row has no buttons, its menu has no **Rename** and F2 does nothing.

## Colour a title

Choose **Title Color** from the row's menu and pick **Red**, **Blue**, **Green**, **Yellow**, **Purple**, **Orange**, **Pink** or **Cyan**. Your theme sets the exact shade. Choose **Default** to remove the colour.

## Mark a conversation read or unread

Right-click a read conversation and choose **Mark as Unread**. For an unread conversation, the menu offers **Mark as Read** instead. A bell just before the time at the end of a row means you've marked it unread or it has a reply you haven't seen. Point to the bell to see `Has a reply you have not read`.

A conversation counts as read after it's been in front for 1.5 seconds while your VS Code window has focus. The same timing applies to a conversation showing in the [Agent Tower Chat view](chat.md#open-a-conversation-in-the-sidebar) beside the one in front.

You can also mark a conversation unread from its chat tab. Right-click the tab and choose **Mark as Unread**, or right-click the chat page inside the tab and choose **Mark Session as Unread** (**Mark as Unread** on a Codex page). With several tabs selected, only the tab you right-click is marked, because VS Code tells extensions only which tab was right-clicked.

Marking the conversation in front as unread keeps it unread until you switch to another conversation, leave the VS Code window or open the conversation from the list. With another conversation in front, you can mark the one in the **Agent Tower Chat** view unread. It stays unread until you open it from the list, the view stops showing it or the window loses focus.

## Select several conversations

Ctrl+click a row (Cmd+click on macOS) to add it to the selection or take it out. To select a range, Shift+click a row. This selects that row, the one you clicked last and every visible row in between.

Right-click any selected row to open the menu for the selection. That row decides which items you see: a pinned row offers **Unpin** instead of **Pin**.

An item acts on each selected row it applies to. Items for one conversation, such as **Rename** and **Copy Session ID**, aren't in the menu while several rows are selected.

Drag any selected row onto a group or onto **Ungrouped** to move the selection there. Selected archived rows stay where they are.

Press Escape to clear the selection. A plain click clears it and opens the conversation you clicked.

## Use the keyboard

With the list focused, type a character to open the search box with it already entered.

In the search box, press Down to highlight the first visible row. Enter opens the highlighted row, or the first one if none is highlighted. Press Escape to clear the box and Escape again to close it.

| Key | What it does |
| --- | --- |
| Up, Down | Moves the highlight through the rows shown |
| Enter | [Opens](conversations.md#open-a-conversation) the highlighted conversation |
| F2 | Renames the highlighted conversation, if its agent can rename it |
| Shift+F10, or the context menu key | Opens the highlighted row's menu |
| Escape | One at a time: empties the list's search box, closes it, clears the selection, clears the highlight |
| Up, Down in a menu | Move through the items, wrapping at the ends |
| Right, Left in a menu | Right opens the submenu of the item; Left closes the submenu |
| Enter, Space in a menu | Picks the item |
| Escape in a menu | Closes the submenu, then the menu |

## Group conversations

You can make your own sections, called groups, and put conversations from any agent in them. Click **New Group** (the folder button) in the **Conversations** sidebar's title bar. You can also choose **New Group** from [a group header's menu](#the-group-headers-menu).

The new group appears after your other groups with its name, `New group`, ready to edit. Type a name and press Enter, click elsewhere or switch the sidebar to another view to keep it. If you press Escape or leave the name empty, the group keeps the name `New group`.

**New Group** does nothing once your project reaches its limit of 100 groups.

### Put conversations in a group

An empty group shows `Drag conversations here`. Drag rows onto the group's header or one of its rows, or choose **Add to Group** from a row's menu and pick the group. Choose **New Group from Conversation** in a row's menu to create a group with that conversation in it. If you've selected several rows, the new group includes all selected conversations that aren't archived.

A conversation can belong to only one group, so adding it to another moves it there. **Add to Group** shows every group you can move at least one selected conversation into.

To take conversations out of their group, drag them onto **Ungrouped** or choose **Remove from Group**. Archiving a conversation also removes it from its group, and archived conversations can't go into a group. The list skips grouped conversations during [automatic archiving](archive-and-delete.md).

### The group header's menu

To start a conversation in a group, right-click its header, choose **New Conversation in This Group** and pick an agent. The list leaves out the agents you turn off in `agentTower.sessions.newConversationAgents` and those whose program Agent Tower can't find (see [Choose which agents are offered](conversations.md#choose-which-agents-are-offered)). The conversation opens in a tab or the sidebar, depending on which half of the **New** bar (**New in tab** or **New in sidebar**) you last used. It joins the group once it appears in the **Conversations** list.

Use **Rename Group** in the header's menu to change the name. **Move Up** and **Move Down** move the group up or down the list.

Choose **Archive Conversations** from the header's menu to archive the conversations currently visible in that group without confirmation. While you search, choose **Archive Matching Conversations** to archive only the search results in that group. **Delete Group** removes the group and moves its conversations to **Ungrouped**. If the group has conversations, you confirm first; an empty group is removed at once.

### Add a conversation from its chat page

From a chat page, right-click and choose **Add to Group...** (on a Claude Code, Antigravity or OpenCode page, **Add Session Tab to Group**). The picker, with the prompt `Add this conversation to a group`, lists all groups except the conversation's current group, followed by `New group…`. Picking `New group…` asks for a `New group name`, starting with `New group`.

If you try to add an archived conversation from its chat page, you'll see `This conversation is archived. Unarchive it to add it to a group.` In Restricted Mode, the chat page shows `Groups change only in a trusted workspace.`

## The row menu

Right-click a row to open its menu. **Switch to Session** and **Resume Session** work the same as clicking the row. In [Restricted Mode](conversations.md#restricted-mode), the menu offers only **Switch to Session**, **Resume Session**, **Open in Tab**, **Open in Sidebar**, **Mark as Unread** and **Mark as Read**.

Rest the pointer on an item with a submenu for about a quarter of a second to open it.

For a conversation open in another VS Code window, **Open in Tab** and **Open in Sidebar** bring the conversation to the front in that window instead of opening it here. **Open in Agent Tower Chat** opens a Claude Code or Codex conversation on its [chat page](chat.md) in an editor tab.

| Item | When it is there |
| --- | --- |
| **Switch to Session** | One row is selected, and its conversation is open in this window or another VS Code window. The conversation comes to the front there |
| **Resume Session** | One row is selected, its conversation isn't open in a VS Code window, and its agent can open conversations from the list |
| **Open in Tab**, **Open in Sidebar** | One row is selected, the conversation isn't open in this window, and its agent can open it in a tab or in the sidebar, as the item says |
| **Open in Agent Tower Chat** | One row is selected, and it is a Claude Code or Codex conversation that isn't open in this window. It opens on its [chat page](chat.md) in a tab |
| **Rename** | One row is selected, and its agent can rename conversations |
| **Title Color** | One row is selected, except in Restricted Mode |
| **Pin**, **Unpin** | **Pin** when it is neither pinned nor archived; **Unpin** when it is pinned |
| **New Group from Conversation** | It isn't archived. With several rows selected, it is **New Group from Conversations** |
| **Add to Group** | It isn't archived, and there is a group to add it to |
| **Remove from Group** | It is in a group |
| **Mark as Unread**, **Mark as Read** | Whichever it isn't |
| **Copy Session ID** | One row is selected, except in Restricted Mode |
| **Fork Conversation**; on a Codex conversation with a goal, **Pause Goal**, **Resume Goal** or **Clear Goal** | One row is selected, and the conversation can be forked, or its goal can be paused, resumed or cleared ([Codex conversations](codex.md)). A conversation another extension adds can have that extension's own items here |
| **Stop...** | One row is selected, and its agent can stop it from this window now: its turn, its program or its own background work runs. See [Stop a conversation](#stop-a-conversation) |
| **Make Temporary...** | It is open in this window and not archived, and its agent supports [temporary conversations](temporary-conversations.md) |
| **Archive**, **Unarchive** | **Archive** when it isn't archived; **Unarchive** when it is |
| **Delete...** | It isn't pinned and its agent can delete conversations; one that is open is [not deleted yet](archive-and-delete.md#delete-a-conversation), and one that runs with no tab open is stopped first |

## Stop a conversation

In the **Conversations** sidebar, right-click a row and choose **Stop...**. It appears only when you select one row and its agent can stop the conversation from this window. It never appears in Restricted Mode.

For Claude Code, the conversation must be open in this window with its `claude` process, turn or background work running. For Codex, OpenCode and Antigravity, the open conversation must have a turn running or waiting for you, or run its own background commands or sub-agents.

You can also choose **Stop...** with no tab open if Agent Tower's background process runs the conversation and its turn is running or waiting for you there, or its background work is running there.

Before anything stops, the `Stop "<title>"?` dialog lists work under `This stops:` and `These keep running:`.

| Agent | What happens when you confirm |
|---|---|
| Claude Code | The turn, background commands, Monitors and background sub-agents stop, then the `claude` process stops. The dialog shows its process ID. If the conversation follows a `claude` process an earlier Agent Tower background process left running, that process stops instead. |
| Codex | The turn, the background commands it and its sub-agents run, and its sub-agents' turns stop. Other Codex conversations share the app-server, so it keeps running. |
| OpenCode | The turn stops, as do commands it moved to the background (Linux only) and sub-agents OpenCode can stop individually. Other conversations share OpenCode's program, so it keeps running. **Stop...** also appears when OpenCode's own background service runs a turn for another of its clients, such as its web client, and no tab, terminal or window has the conversation open; the service then interrupts that turn, as that client's own stop does. |
| Antigravity | The turn stops. Other Antigravity conversations share `agy`, so it keeps running. |

Work started outside the agent's program keeps running: commands detached with `nohup` or `setsid`, `claude -p` workers and `claude --bg` sessions. Each has its own **Stop** on its card in the conversation's [Agent map](chat.md#agent-map).

If messages you sent during a turn are still waiting, the dialog lists the first 60 characters of each, up to ten messages. **Stop and Keep Messages**, which Enter chooses, keeps them:

- Claude Code sends them to a new `claude` process after the old one stops.
- Codex leaves them in its queue, as after **Stop** on its chat page.
- OpenCode runs them after its turn stops.

**Stop and Discard Messages** takes them back before anything stops.

With no waiting messages, choose **Stop** to confirm. **Cancel** stops nothing.

If anything fails to stop, you see `"<title>" did not stop entirely: <reason>`.

## Show background runs, sub-agents and empty conversations

To include these conversations in the list, turn off `agentTower.sessions.hideBackground`. Within the same section, each of these conversations appears indented below the conversation that started it. This goes up to three levels deep.

By default, these conversations don't appear in any section or in the results of **Agent Tower: Find Conversation by Title or ID...**. Hidden conversations don't count toward the totals in the filter menu, in each section, on the sidebar icon's badge or in the status bar of any window.

## What comes over from other conversation lists

The first time Agent Tower lists a project's conversations, it copies the following:

- Claude Code's own panel: archived conversations, groups, which groups were folded and which conversations the panel showed as unread.
- Codex: archived conversations, pins and sections. Sections become groups.
- OpenCode: archived conversations.

For the extensions Agent Tower replaces, see [Coming from another extension](migrate.md#what-the-old-conversation-lists-bring-over).

Anything you set or cleared in the list yourself stays as it is. Agent Tower skips the unread mark if the list has counted the conversation as read (for example, when you had it in front) or if you marked it read or unread in the list. If a group was folded in Claude Code, it stays that way in the Conversations sidebar until you click its header to unfold it. A group you have already folded or unfolded in the list keeps your choice.

Agent Tower writes nothing back to Claude Code, Codex, Antigravity, OpenCode or the extensions it replaces. Claude Code's panel keeps its lists in VS Code's global state (where VS Code keeps an extension's data for all workspaces). In a remote window, VS Code keeps that state on your local computer, so Agent Tower on the remote machine cannot find or copy those settings.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.sessions.hideBackground` | `true` | Hides background runs, sub-agents and empty conversations everywhere in the list and its counts |

## See also

- [Conversations sidebar](conversations.md)
- [Archive and delete conversations](archive-and-delete.md)
- [Settings and commands](settings.md)