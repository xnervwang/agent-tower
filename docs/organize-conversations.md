# Organize conversations

In the **Conversations** sidebar, use the buttons at the end of a row or its right-click menu to pin, rename, colour, group, archive or delete a conversation from any agent. Your pins, groups, title colours, archived state and read marks appear in all VS Code windows on this machine that have the same project open. The project is the window's saved workspace file, or its first folder if it has no saved workspace file.

The first time you use the list for a project, it imports archived conversations from Codex and OpenCode. It also imports your Codex pins and uses your Codex sections as groups.

![A row's right-click menu in the Conversations sidebar](../images/shots/conversations-menu.png)

## Pin a conversation

Click the pin button at the end of a row or choose **Pin** from its menu. Pinning keeps the list from archiving or deleting the conversation on its own. The row stays in place; see [how rows are ordered](conversations.md#how-rows-are-ordered).

A pinned row always shows a purple pin at its end. Point to the pin to see `Pinned: kept from being archived or deleted on its own`.

The row's buttons appear only while you point to the row or highlight it with the arrow keys. The pin button appears only on rows that aren't pinned or archived. On a pinned row, you'll see a purple **Unpin** button instead.

To remove the pin, click **Unpin** on the row or choose **Unpin** from its menu. You can't delete a pinned conversation by hand: **Delete...** is missing from its menu until you unpin it. Archiving the conversation by hand also removes its pin.

To show only pinned conversations that aren't archived, click **Filter by status** (the funnel button on its own row under the **New** bar) and tick **Pinned**. See [filter menu](conversations.md#narrow-the-list).

## Rename a conversation

Click the pencil button on the row, choose **Rename** from its menu or press F2 with the row highlighted. The title opens for editing with all its text selected. Type a title and press Enter or click elsewhere to save it, or press Escape to cancel.

Leaving the title empty or unchanged keeps the current title. You can rename archived conversations too.

The list supports renaming for all of Agent Tower's Claude Code and Codex conversations, and for OpenCode conversations with OpenCode 2. With OpenCode 1, there's no pencil button or **Rename** menu item. You can rename a conversation added by another extension only if that extension supports renaming.

A conversation that's running or waiting for you in a terminal or another program can't be renamed from the list. You'll see `"<title>" runs in <place>, which would write its old title back. Rename it there.`

In Restricted Mode, you can't rename from the list. The row has no buttons, its menu has no **Rename** and F2 does nothing.

## Colour a title

Choose **Title Color** from the row's menu and pick **Red**, **Blue**, **Green**, **Yellow**, **Purple**, **Orange**, **Pink** or **Cyan**. Your theme sets the exact shade. Choose **Default** to remove the colour.

## Mark a conversation read or unread

Choose **Mark as Unread** from a read row's menu or **Mark as Read** from an unread row's menu. An envelope at the end of a row means you've marked it unread or it has a reply you haven't seen. Point to the envelope to see `Has a reply you have not read`.

A conversation counts as read after it's been in front for 1.5 seconds while your VS Code window has focus. The same timing applies to a conversation showing in the [Agent Tower Chat view](chat.md#open-a-conversation-in-the-sidebar) beside the one in front.

You can also mark a conversation unread from its chat tab. Choose **Mark as Unread** from the tab's or chat page's right-click menu, or run **Agent Tower: Mark as Unread** in the Command Palette.

Marking the conversation in front as unread keeps it unread until you switch to another conversation, leave the VS Code window or open the conversation from the list. It counts as read the next time it's been in front for 1.5 seconds with the window focused.

A conversation you mark unread in the Agent Tower Chat view beside the one in front stays unread until the view stops showing it, the window loses focus or you open it from the list. It counts as read once it's been showing there again for 1.5 seconds with the window focused.

## Select several conversations

Ctrl+click a row (Cmd+click on macOS) to add it to the selection or take it out. To select a range, Shift+click a row. This selects that row, the last row you clicked and all visible rows between them.

Right-click any selected row to open the menu for the selection. The row you right-click determines which items you see: a pinned row offers **Unpin** and has no **Pin**.

An item shows a count only if it applies to more than one selected row. For example, with three rows selected and one already pinned, right-clicking an unpinned row shows **Pin 2 Conversations**.

Drag any selected row onto a group or onto **Ungrouped** to move the selection there. Selected archived rows stay where they are.

Press Escape to clear the selection. A plain click clears it and opens the conversation you clicked.

## Use the keyboard

With the list focused, type a character to open the search box with that character already entered.

In the search box, press Down to highlight the first visible row. Enter opens the highlighted row, or the first visible row if none is highlighted. Press Escape to clear the box and Escape again to close it.

You can also open a submenu by resting the pointer on its item for about a quarter of a second.

| Key | What it does |
| --- | --- |
| Up, Down | Moves the highlight through the rows shown |
| Enter | [Opens](conversations.md#open-a-conversation) the highlighted conversation |
| F2 | Renames the highlighted conversation |
| Shift+F10, or the context menu key | Opens the highlighted row's menu |
| Escape | One at a time: empties the list's search box, closes it, clears the selection, clears the highlight |
| Up, Down in a menu | Move through the items, wrapping at the ends |
| Right, Left in a menu | Right opens the submenu of the item; Left closes the submenu |
| Enter, Space in a menu | Picks the item |
| Escape in a menu | Closes the submenu, then the menu |

## Group conversations

You can make your own sections, called groups, and put conversations from any agent in them. Click **New Group** (the folder button) in the **Conversations** sidebar's title bar. You can also choose **New Group** from a group header's menu or run **Agent Tower: New Group** in the Command Palette in a trusted workspace.

The new group appears after your other groups with its name, `New group`, ready to edit. Type a name and press Enter or click elsewhere to keep it. Press Escape or leave the name empty to keep `New group`.

You can have up to 100 groups per project. Once you have 100, **New Group** does nothing.

### Put conversations in a group

An empty group shows `Drag conversations here`. Drag rows onto the group's header or one of its rows, or choose **Add to Group** from a row's menu and pick the group. To create a group from a row, choose **New Group from Conversation** from its menu; with several rows selected, it adds all the selected conversations that aren't archived.

A conversation can belong to only one group, so adding it to another moves it there. **Add to Group** lists all groups except one that already holds the whole selection. The item doesn't appear when there's no group to list.

To take conversations out of their group, drag them onto **Ungrouped** or choose **Remove from Group**. Archiving a conversation also removes it from its group, and archived conversations can't go into a group. The list skips grouped conversations during [automatic archiving](archive-and-delete.md).

### The group header's menu

To start a conversation in a group, right-click its header, choose **New Conversation in This Group** and pick an agent. The conversation opens in a tab or the sidebar, depending on which half of the **New** bar you last used. It joins the group once it appears in the list.

Use **Rename Group** in the header's menu to change the name. **Move Up** and **Move Down** change the group's position. The first group has no **Move Up**, and the last has no **Move Down**.

Choose **Archive Conversations** from the header's menu to archive the conversations currently visible in that group without confirmation. During a search, the item reads **Archive Matching Conversations** and archives the group's conversations that match your search. **Delete Group** removes the group without confirmation and moves its conversations to **Ungrouped**.

### Add a conversation from its chat page

From a chat page, right-click and choose **Add to Group...**, or run **Agent Tower: Add to Group...** in the Command Palette. The picker, titled `Add "<title>" to Group`, lists all groups except the conversation's current group, followed by `New Group...`. Picking `New Group...` prompts you for a name, starting with `New group`.

Trying to add an archived conversation from its chat page shows `An archived conversation cannot go into a group. Unarchive it first.` Groups can change only in a trusted workspace. In Restricted Mode, the chat page shows `Groups change only in a trusted workspace.`

## The row menu

Right-click a row to open its menu. **Switch to Session** and **Resume Session** each do what clicking the row does. In [Restricted Mode](conversations.md#restricted-mode), the only menu items available are those two commands, **Open in Tab**, **Open in Sidebar**, **Mark as Unread** and **Mark as Read**.

For a conversation open in another VS Code window, **Open in Tab** and **Open in Sidebar** bring the conversation to the front in that window instead of opening it here. **Open in Agent Tower Chat** opens a Claude Code or Codex conversation on its [chat page](chat.md) in an editor tab.

| Item | When it is there |
| --- | --- |
| **Switch to Session** | One row is selected, and its conversation is open in this window or another VS Code window. The conversation comes to the front there |
| **Resume Session** | One row is selected, its conversation isn't open in a VS Code window, and its agent can open conversations from the list. It opens as a click on the row opens it |
| **Open in Tab**, **Open in Sidebar** | The conversation isn't open in this window, and its agent can open it in a tab or in the sidebar, as the item says |
| **Open in Agent Tower Chat** | It is a Claude Code or Codex conversation that isn't open in this window. It opens on its [chat page](chat.md) in a tab |
| **Rename** | Its agent can rename conversations |
| **Title Color** | Always, except in Restricted Mode |
| **Pin**, **Unpin** | **Pin** when it is neither pinned nor archived; **Unpin** when it is pinned |
| **New Group from Conversation** | It isn't archived |
| **Add to Group** | It isn't archived, and there is a group to add it to |
| **Remove from Group** | It is in a group |
| **Mark as Unread**, **Mark as Read** | Whichever it isn't |
| **Copy Session ID** | Always, except in Restricted Mode. With several rows selected, it copies each one's ID, one per line |
| **Fork Conversation**; on a Codex conversation with a goal, **Pause Goal**, **Resume Goal** or **Clear Goal** | The conversation can be forked, or its goal can be paused, resumed or cleared ([Codex conversations](codex.md)). A conversation another extension adds can have that extension's own items here |
| **Make Temporary...** | It is open in this window and not archived, and its agent supports [temporary conversations](temporary-conversations.md) |
| **Archive**, **Unarchive** | **Archive** when it isn't archived; **Unarchive** when it is |
| **Delete...** | It isn't pinned and its agent can delete conversations; one that is open or running is [not deleted yet](archive-and-delete.md#delete-a-conversation) |

## Show background runs, sub-agents and empty conversations

Turn off `agentTower.sessions.hideBackground` to show background runs, sub-agents and empty conversations in the list. When one is in the same section as the conversation that started it, it appears indented under that conversation. Indentation goes up to three levels deep.

With `agentTower.sessions.hideBackground` on (the default), these conversations don't appear in any section or in the results of **Agent Tower: Find Conversation by Title or ID...**. They don't count toward the filter menu counts, section counts or the badge on the sidebar's icon. They're also excluded from the status bar count in all windows.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.sessions.hideBackground` | `true` | Hides background runs, sub-agents and empty conversations everywhere in the list and its counts |

## See also

- [Conversations sidebar](conversations.md)
- [Archive and delete conversations](archive-and-delete.md)
- [Settings and commands](settings.md)