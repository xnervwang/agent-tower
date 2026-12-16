# Organize conversations

In the **Conversations** sidebar, you can use a row's buttons and right-click menu to pin, colour and group conversations from any agent. Your changes apply across the project's windows.

![A row's right-click menu in the Conversations sidebar](../images/shots/conversations-menu.png)

## Pin a conversation

Click the pin button on the row or choose `Pin` from its menu. The row buttons replace the time when you point at the row or highlight it with the keyboard. A purple pin marks a pinned row.

A pinned conversation is never archived or deleted automatically, and you can't delete it by hand while it's pinned. You can remove the pin with `Unpin` or by [archiving the conversation by hand](archive-and-delete.md).

Pinning a row doesn't move it in the list (see [how rows are ordered](conversations.md#how-rows-are-ordered)). Click the funnel button in the **Conversations** sidebar, under the New bar, to open the [filter menu](conversations.md#narrow-the-list). Ticking `Pinned` there leaves only pinned conversations in the list.

## Rename a conversation

You can rename conversations in Claude Code, Codex and OpenCode 2, including archived conversations. For conversations added by another extension, renaming is available only if that extension supports it. Click the rename button, choose `Rename` from the row menu or press F2 on a highlighted row.

The title becomes an editable field with all its text selected. Press Enter or click away to save, or press Escape to cancel. If you leave the title empty, the conversation keeps its old title.

If the conversation is running in another process, you can't rename it here. You see this message instead: `"<title>" runs in <place>, which would write its old title back. Rename it there.`

## Colour a title

Choose `Title Color` from the row menu. The current choice has a tick beside it. The options are **Default**, **Red**, **Blue**, **Green**, **Yellow**, **Purple**, **Orange**, **Pink** and **Cyan**. Your theme sets the exact shade of each.

## Mark a conversation read or unread

Choose `Mark as Unread` or `Mark as Read` from the row menu. Unread rows show an envelope.

If you mark the conversation in front as unread, it stays unread until you switch to another conversation or open the unread conversation from the list. This also applies in the open [Agent Tower Chat view](chat.md#open-a-conversation-in-the-sidebar), where hiding the view clears the unread mark. If the VS Code window loses focus and you return to it, the conversation counts as read again once it has been in front for 1.5 seconds.

## Select several conversations

Ctrl+click a row (Cmd+click on macOS) to add it to or remove it from your selection. Shift+click another row to select the range between the two rows. Press Escape to clear the selection.

Right-click any row in your selection to open the menu for all selected rows. With three conversations selected and one already pinned, you'll see `Pin 2 Conversations`. An item that applies to just one of them shows no number. To move the selection into a [group](#group-conversations) or **Ungrouped**, drag any row in the selection there.

## Use the keyboard

| Key | What it does |
| --- | --- |
| Up, Down | Moves the highlight through the rows |
| Enter | [Opens](conversations.md#open-a-conversation) the highlighted conversation |
| F2 | Renames it |
| Shift+F10, or the context menu key | Opens its menu |
| Escape | One at a time: closes a menu, empties the list's search box, closes it, clears the selection, clears the highlight |
| Up, Down, Right, Left, Enter, Space in a menu | Up and Down move; Right opens a submenu and Left closes it; Enter or Space picks. A submenu also opens when the pointer rests on its item |

## Group conversations

Groups are sections you create to hold conversations from any agent. Use any of these commands to add one:

- `New Group`, the folder button in the **Conversations** sidebar's title bar, or **Agent Tower: New Group** in the Command Palette
- `New Group` in a group header's menu
- `New Group from Conversation` in a row's menu

A group named `New group` appears after your other groups, with its name ready to edit. Press Enter or click away to keep the name you type, or press Escape to keep `New group`. A project can have up to 100 groups. Group names are limited to 100 characters.

Choose `Add to Group` from a row's menu and pick the group, or drag rows onto a group's header or one of its rows. To take conversations out, drag them onto **Ungrouped** or choose `Remove from Group`. You can't add archived conversations, and conversations in a group are exempt from [automatic archiving](archive-and-delete.md).

To start a conversation in a group, right-click its header, choose `New Conversation in This Group` and pick an agent.

The group header's menu also includes `Rename Group`, `Move Up` and `Move Down`. Use `Archive Conversations` in the group header's menu to archive the group's conversations shown in the list; while you search, the item reads `Archive Matching Conversations` and archives the group's conversations that match your search. Choosing `Delete Group` removes the group without confirmation and moves its conversations to **Ungrouped**.

## The row menu

Right-click a row to open its menu. In [Restricted Mode](conversations.md#restricted-mode), the menu offers only `Switch to Session`, `Resume Session`, `Open in Tab`, `Open in Sidebar`, `Mark as Unread` and `Mark as Read`.

| Item | When it is there |
| --- | --- |
| `Switch to Session` | One row is selected and its conversation is open in this or another VS Code window; it comes to the front there |
| `Resume Session` | One row is selected, its conversation is not open in a VS Code window, and its agent can open it from the list; it opens as a click on the row opens it |
| `Open in Tab`, `Open in Sidebar` | The conversation is not open in this window, and its agent can open it in a tab or in the sidebar, as the item says |
| `Open in Agent Tower Chat` | It is a Claude Code or Codex conversation that is not open in this window; it opens on its [chat page](chat.md) in a tab, as `Open in Tab` does |
| `Rename` | Its agent can rename conversations |
| `Title Color` | Always, except in Restricted Mode |
| `Pin`, `Unpin` | `Pin` when it is neither pinned nor archived; `Unpin` when it is pinned |
| `New Group from Conversation` | It is not archived |
| `Add to Group` | It is not archived, and there is a group to add it to |
| `Remove from Group` | It is in a group |
| `Mark as Unread`, `Mark as Read` | Whichever it is not |
| `Copy Session ID` | Always, except in Restricted Mode. With several rows selected it copies each one's ID, one per line |
| `Fork Conversation`; on a Codex conversation with a goal, `Pause Goal`, `Resume Goal` or `Clear Goal` | The conversation can be forked, or its goal can be paused, resumed or cleared ([Codex conversations](codex.md)). A conversation another extension adds can have that extension's own items here |
| `Make Temporary...` | It is open in this window and not archived, and its agent supports [temporary conversations](temporary-conversations.md) |
| `Archive`, `Unarchive` | Whichever applies |
| `Delete...` | It is not pinned and its agent can delete conversations; one that is open or running is [not deleted yet](archive-and-delete.md#delete-a-conversation) |

## Show background runs, sub-agents and empty conversations

To include them in the list, turn off `agentTower.sessions.hideBackground`. These conversations appear indented beneath the conversation that started them when both are in the same section. The list shows up to three levels of indentation.

With `agentTower.sessions.hideBackground` on (the default), these conversations are hidden from all sections and **Find Conversation** results. They do not count toward the filter menu totals, section counts, the sidebar icon's badge or the status bar in any other window.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.sessions.hideBackground` | `true` | Hides background runs, sub-agents and empty conversations everywhere in the list and its counts |

## See also

- [Conversations sidebar](conversations.md)
- [Archive and delete conversations](archive-and-delete.md)
- [Settings and commands](settings.md)
