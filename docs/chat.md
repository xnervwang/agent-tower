# Chat pages

You can use three agents on the Agent Tower chat page, each in a separate program:

- **OpenCode**, through its server, with the models of its connected providers.
- **Claude Code**, through the `claude` program, which loads its own settings, instructions files, hooks, skills and plugins as it does in Claude Code's panel.
- **Codex**, through `codex app-server`, with Codex's own configuration.

For sign-in instructions and the location of the agent's program, see [Claude Code](claude.md), [Codex](codex.md) or [OpenCode](opencode.md).

![An OpenCode conversation in an editor tab, with its message box, its model and the plan bar with the conversation's work plan above the message box](../images/shots/chat-tab.png)

## Start a conversation

Start one with **New OpenCode Conversation**, **New Claude Code Conversation** or **New Codex Conversation in a Tab** in the Command Palette. If `agentTower.chat.model` names a Claude Code model (`claude/<model>`) or a Codex model (`codex/<model>`), **New Conversation** starts a conversation with that model's agent. If it names an OpenCode model in provider/model form, such as `amazon-bedrock/<model>`, **New Conversation** starts OpenCode when `agentTower.chat.engine` is `auto`. In all other cases, **New Conversation** uses `agentTower.chat.engine`. Its default, `auto`, is the first of Claude Code, Codex and OpenCode whose program is found on this machine, the order the Conversations sidebar's New bar uses, and OpenCode when none is.

![The New bar at the top of the Conversations sidebar, with the agent's logo and the New in tab and New in sidebar buttons](../images/shots/new-conversation.png)

## Open a conversation

**Open Conversation** lists the conversations of the window's first folder (the top one in the Explorer) from all agents, most recently active first, and opens the one you pick in a chat tab.

In the Conversations sidebar, right-click any Claude Code or Codex row and choose `Open in Agent Tower Chat` to open the conversation in a chat tab.

With `agentTower.chat.lockEditorGroups` on by default, Agent Tower looks first for an editor group with only chat tabs, then for an empty group; if it finds neither, it creates a group beside your active group. It opens the new chat tab in that group and locks the group so files you open go to other groups. If you turn the setting off, Agent Tower opens the new tab in a group that already has chat tabs, or in the first group if none has chat tabs, without creating or locking a group.

Turn on `agentTower.chat.openSessionsInActiveGroup` (off by default) to open a conversation you select in the Conversations sidebar or the history list in your active editor group. If the conversation already has a chat tab, Agent Tower brings that tab to the front regardless of either setting.

Your chat tab cannot run a Claude Code or Codex conversation while another process has it open. The conversation may be open in the agent's own panel, a terminal running the agent, `codex exec`, or another VS Code window. The tab tells you where, though for Codex it says only "another app". See [Claude Code](claude.md) and [Codex](codex.md) for what else the tab shows while you wait. To retry the conversation in its tab, select it again from a list or use **Open Conversation**.

When you reopen a window, VS Code restores its chat tabs only if Agent Tower was running in that window when VS Code last saved its tabs. VS Code saves the tabs about once a minute and when it quits; over Remote-SSH, a save while the connection is down drops the chat tabs. Agent Tower keeps its own list of each window's chat tabs in VS Code's workspace storage, but a window with no folder open has no workspace storage and keeps no list. About a second after the window opens, Agent Tower reopens up to 20 listed tabs that VS Code did not restore, each in its previous editor group without moving focus; it skips [temporary conversations](temporary-conversations.md), conversations shown in the Agent Tower Chat view in the sidebar, and conversations open in another window.

### Links to a conversation

You can open a conversation in Agent Tower with a link of the form `vscode://xnervwang.agent-tower/open?session=<session id>&source=<source id>`. It does what the "Agent Tower: Go to a Conversation" command does.

Use the conversation's session ID for `session`. Use the agent's source ID for `source`: `claude-code`, `codex` or `opencode`. If you omit `source`, the link opens a Claude Code conversation.

You can use the link anywhere VS Code is asked to open a `vscode://` address. If a reply on a chat page contains a link to a conversation, you can click it to open that conversation directly.

If the session ID or source ID is invalid, the link does nothing.

## Open a conversation in the sidebar

The Agent Tower Chat view shows one OpenCode, Claude Code or Codex conversation at a time, using the same chat page as a chat tab. In VS Code 1.106 and later, you'll find the view in the secondary side bar; in earlier versions, and in Cursor, it has its own activity bar container named Agent Tower Chat. The view's title bar shows the conversation's title after the view's name.

- To start a conversation from the [Conversations sidebar](conversations.md), click `New in sidebar` on the New bar.
- To open an existing conversation, right-click its row in the Conversations sidebar and select `Open in Sidebar`.
- To switch to another conversation, click the history button in the Agent Tower Chat title bar or run **Session History**, and pick it from the list. While the list is open, the button is **Hide Session History** and closes it.
- Run **New Conversation in the Sidebar** or click the `+` button in the Agent Tower Chat title bar. Both start a conversation with the same agent as **New Conversation** (see [Start a conversation](#start-a-conversation)).

Opening a different conversation in the view closes the previous one just as closing its chat tab would. With `agentTower.chat.runInBackground` on (the default), a turn it was running goes on. A conversation has only one page per window: if it's already open in a tab, that tab comes to the front; if it's open in the sidebar, opening it again brings it to the front there, including when you use **Open Conversation** or follow a link in a reply. If another VS Code window has the conversation open, the view offers to take it over, just as a chat tab does.

To close the conversation, click the close button in the view's title bar or run **Close the Sidebar's Conversation**; the conversation leaves the view and stays in the Conversations sidebar, and with `agentTower.chat.runInBackground` on, a turn it was running goes on.

When **New Conversation** starts Claude Code or Codex, the empty view shows the chat page for a new conversation with that agent. You see the same list of recent conversations and full message box as in a new chat tab. If you pick a recent conversation from a chat page in the sidebar, it opens in the sidebar. Opening the page does not start the new conversation's `claude` process. If Claude Code already trusts the folder, the process starts when you type in the message box. Otherwise, it starts when you send your first message, and Claude Code asks whether you trust the folder, as it does for any first message in an untrusted folder. A Codex page starts no Codex thread, so no MCP servers run for it. Your first message starts the Codex conversation with the model, effort, approval mode and plan mode you picked on the page. That conversation takes over the page, which does not load again. To name it before your first message, type `/rename` in the message box; the conversation your first message starts takes that name.

Until you send the first message, the view's title bar has no close button and **Close the Sidebar's Conversation** does nothing. Once you send that message, the conversation is open in the view like any other. If you leave without sending a message, for example by opening another conversation in the view or reloading the window, you see a new conversation's page again the next time the view is empty. For Claude Code it is the same conversation. For Codex it is a new page with the model, effort, plan mode and name you picked and the text you left in the message box. If you change `agentTower.chat.engine` or `agentTower.chat.model` so that **New Conversation** starts a different agent or model, the empty view replaces the unused conversation. You see a new conversation for your chosen model if **New Conversation** still starts Claude Code or Codex, or the **Chats** list if it now starts OpenCode.

If Codex asks you to sign in, the empty view shows Codex's sign-in page, and the new conversation's page once you have signed in. If Codex can't start, the empty view shows the **Chats** list instead. With Codex, **Chats** lists only Codex conversations. It lists all conversations that are running, waiting for you or have an unread reply first, then the most recently active ones for a total of at least three. Each shows its start time unless a turning ring marks it as running or waiting for you, or a dot marks an unread reply. **View all** appears with the total Codex count only if there are more Codex conversations than listed. When **New Conversation** starts OpenCode, **Chats** lists the three most recently active conversations across all agents and shows how long ago each was active. Click **View all** to open the whole list. For both Codex and OpenCode, sending a message in the box under **Chats** starts a conversation in the view.

The view remembers its conversation for the workspace and reopens it when you show the view after a reload. Hiding the view or switching the side bar to another view leaves its conversation running; showing it again shows the conversation.

![A Claude Code conversation in the Agent Tower Chat view in the sidebar, beside an open file](../images/shots/chat-sidebar.png)

## On the chat page

### Typing a message

- Up and Down in an empty message box bring back the messages you sent in the conversation. Change one and it goes as a new message.
- Shift+Tab in the message box moves the permission mode on to the next one.
- In the `/` list, Enter takes the highlighted row: the one you moved to with the arrow keys, or else the first. In a Claude Code or OpenCode conversation the first row is highlighted only while its name, from one of its words on, starts with what you typed, and Enter puts a command of Claude Code's or OpenCode's own in the box, or sends it if you typed its name in full. With no row highlighted, Enter sends what you typed, and does nothing if you typed nothing after the `/`. Tab puts the highlighted command in the box.
- `@` lists files and folders. A folder goes in as `@<folder>/`, whether you pick it there or drop it on the page. Files git ignores are left out while `agentTower.chat.respectGitIgnore` is on.
- In a Claude Code or OpenCode conversation, a paste over 50,000 characters becomes a **Pasted text** chip in the message box. A paste that would bring the text in the box above 50,000 characters also becomes a chip if it has over 800 characters or more than two line breaks. Click the chip, or press Enter or Space while it has focus, to read the text in a read-only editor tab named **Attachment**. Click the **x** on the chip to remove it. In a Codex conversation, every paste goes into the message box, as in Codex's own panel.
- When you send the message, the agent receives the paste as an attached text file named **Pasted text**. It counts toward the limit of 8 PDF and text files per message. If the text in the box, the pastes already attached and the new paste together exceed 150 KB, nothing is added. The banner at the top of the message box shows how many KB over the limit the message would be. This size limit is lower for models with a context window under 200k tokens.
- A message you send while a Claude Code or OpenCode turn runs waits at the end of the conversation, marked Queued, and becomes an ordinary message in the same place once the turn takes it up. Hover over it for **Remove from queue**, **Edit**, which puts its words back in the message box, and on the last one **Send now** (**Send all now** for more than one), which has the agent stop what it is doing and start on it. When you stop an OpenCode turn, the messages waiting behind it are not sent. A message that is not sent goes back in the message box if the box is empty; otherwise press Up in the empty box to bring it back.
- `/instructions` opens the folder's `AGENTS.md`, made empty if there is none; in a Claude Code conversation it opens the Memory dialog at its `CLAUDE.md` files. `/extension-settings` opens Agent Tower's settings (a Codex conversation has no `/extension-settings`, `/rename` or `/archive`, as Codex's own page has none), and `/docs` this help. `/copy` copies the latest reply, `/copy 2` the one before it; in a Claude Code conversation each reply text counts by itself, as in Claude Code. `/export` saves the conversation as Markdown to the file you name after it, and asks before it replaces one; without a name it offers **Copy to clipboard** and **Save to file**.
- Use `/focus` to toggle Focus view, or `/focus on` and `/focus off` to set it. These commands work whether or not `agentTower.chat.focusViewButton` shows the button under the message box.

![The menu that opens when you type / in the message box](../images/shots/chat-slash-menu.png)

### Attaching files

- In a Claude Code or OpenCode conversation, the `+` under the message box offers **Attach file**, which opens a file dialog, and **Mention file**, which starts an `@` in the box. A PNG, JPG, GIF or WebP you pick goes with the message as an image; Claude Code and OpenCode also attach PDF and text files, and Codex attaches text files but not PDFs. **Attach file** skips empty files and files of unsupported types without creating an `@` reference. To reference a file in your project, use **Mention file**.
- Files you drop on the page from your computer or paste into the message box follow the same attachment rules as files you pick with **Attach file**. In a Claude Code or OpenCode conversation, a banner at the top of the message box names each file left out and says why: the file is empty, its type is unsupported, or the message exceeds its attachment limit. For an unsupported type, the banner lists the supported file types. The banner stays until you close it with the x button, add files again, or send the message. When you add files again, the banner names only the files left out that time. It disappears if all the new files attach. In a Codex conversation, the same note appears in the notifications at the top of the page.
- In a Claude Code or OpenCode conversation, if several notices are up over the message box, you see only one at a time. A notice about what you just did, such as a notice about files left out, comes first. Click **N of M** (for example, **1 of 2**) before the x button to see the next notice, or the first one again if you are on the last.
- The page recognizes text files the same way Claude Code's panel does: by a text file type, an extension used for code, configuration, logs, diffs or similar files, a name such as `README` or `LICENSE`, or a file that starts with text. You can attach up to 8 PDF and text files combined per message, up to 32 MB each and 64 MB total; the page skips empty files. Each attached PDF or text file appears as a chip with its name in the message box and as a card with its name on the sent message, even after you reopen the conversation. If the model does not accept PDF input, OpenCode tells it that it cannot read the PDF, and the model says so in its reply.

### Finding your way in a conversation

- In a chat tab, you see the conversation title in bold on the left of the header and three buttons on the right: **Bookmarks**, the history button, and **New conversation**. Use **Bookmarks** in the header to open or close the **Bookmarks** panel on the right side of the tab beside the conversation (below it when the tab is 500 pixels wide or less); you can also close it with the **x** button or Esc. The panel lists only replies you bookmark with the bookmark button under a reply; each row shows the reply's first line and how long ago it was written (for example, **2m ago**), and the empty panel shows a line explaining how to bookmark a reply. Click a row to see the reply under the list with **Show in session**, which scrolls the conversation to the reply, and **Remove bookmark**. Drag the panel's left edge to make it wider or narrower, or double-click the edge to restore the default width; the tab keeps the width you set even after you reload the window. Use the handle on the rail at the page's right edge to open the list of your messages (in the sidebar, which has no header and so no **Bookmarks** panel, the list also has the replies you bookmarked), or use **New conversation** or `/new` to start a conversation. Use the history button to see your conversations just below the header, or `/history` to see the same list above the message box, with conversations that are running or waiting for you marked; in the sidebar, there's no header and the history button is below the message box. A Codex conversation's header has Codex's **More** and **Settings** menus before **Bookmarks**; its history button turns while a Codex conversation is in progress, and a subagent's header has a back button before its name. In the sidebar a Codex conversation keeps Codex's own header.
- A new conversation's page shows its agent's mark with the agent's name beside it. Under it, **Recent sessions** lists the three latest conversations of the folder, each with its title and how long ago. If the list includes another agent's conversation, every row starts with its agent's mark. With no conversations in the folder, a line about what to ask takes the list's place. Under the message box, `+`, `/`, the context ring and the model are on the left; the information, Focus view and note buttons, the mode and the send button are on the right. In a Codex conversation the approval mode stands where the mode is, and **IDE context** where the other conversations show the lines you selected.
- `,` and `.` go to your previous and next message while no text field has the focus. They stop at your last message, and they do nothing while `agentTower.chat.conversationNavigation` is off.
- Ctrl+F (Cmd+F on macOS) in a chat tab finds words in the conversation.
- A conversation that works in another worktree of the window folder's repository has **In worktree** and the worktree's name at the top of its page, with **Open**, which opens that folder in a new window.

![The bar that finds words in the conversation, open at the top of a chat tab](../images/shots/chat-find.png)

### Replies and tool calls

- In Focus view, a turn whose tool calls are hidden shows one line in their place, worded as in the Claude Code panel: what the running call does (such as "Running a command…"), "Thinking…" while the model thinks between calls, and afterwards what the calls did (such as "Read 2 files, ran a command", or "Started a command" while that command still runs in the background), with how many failed. Click the line to show the turn's rows. While a command that can move to the background runs, **Run in background** under the line moves it; if it cannot, the reason appears beside the button.
- If a conversation opens but its messages can't be read, a bar above it says `Couldn't load messages`. Select **Retry** to read them again.
- If the page can't draw a part of a turn, that part shows `Something went wrong` and `Couldn't show this part.` with the error in its place. The rest of the turn is drawn as usual, and the part is drawn again when it changes.
- A turn the agent began on its own starts with a line that names what began it: the background task that ended, the subagent that handed back its report, a scheduled prompt, or a message from another conversation.
- On a Claude Code or OpenCode page, each thinking row reads "Thinking…" while the model thinks, then shows how long it took, for example "Thought for 12s"; if you reopen the conversation from its record, the row reads "Thought". Click a row to read the reasoning. When focus is outside a text field, press Ctrl+O (also on macOS) to open all thinking rows, or to close them if they're all open.
- If a tool call's **IN** or **OUT** box cuts off text at the bottom, contains a line wider than the box, or folds long command output, click the box to open the full text in a read-only editor tab. The editor wraps lines when you open a single line or a command.
- If a turn ends in an error, you see **Copy error**, **Try again** and **Show Logs** under the error. Use **Try again** to resend the turn's message when the conversation is idle.
- The subagent filter under the message box shows all rows, only the main agent's (**Main**), or one subagent's.
- An edit's or a write's row has **Open diff**, which opens that change in VS Code's diff: the whole file where the file still holds the edit, else only the changed parts.
- Hover over or focus the context ring under the message box to see how much of the context window is in use and how much is left before the agent compacts on its own. Click the ring, or press Enter while it has the focus, to open the **Context usage** dialog. In a Claude Code conversation it lists what fills the window by category, then the instruction files and custom agents the agent read; in an OpenCode conversation it shows the total. Its **Compact** button compacts the conversation when the agent has a compact command. In a Codex conversation a click on the ring compacts the conversation instead.
- Select words in a reply to see a small bar beside them. Click **Quote** to put the selection in the message box with `> ` before each line. In a Claude Code conversation, the bar also has **Side question**.
- Right-click a web link in a reply and choose **Open in Integrated Browser** to open it in VS Code's integrated browser (or its Simple Browser if your version has no integrated browser). For a file link, choose **Reveal in Explorer View** to show the file in the Explorer, or use **Copy Link** on either kind of link to copy it. To quote words from a reply, select them, right-click the selection, and choose **Quote Reply Text** to put them in the message box with `> ` before each line. Right-click elsewhere on the page and choose **Add to Group...** to add an unarchived conversation to a group in the Conversations sidebar: pick an existing group or choose **New Group...** and type a name.
- Click any image shown in a reply, even one already at full size, to open it over the chat page as large as the panel allows, with its alt text underneath. Use **Download image** to save it to a file you choose, or use **Zoom out image** and **Zoom in image** to change the zoom percentage shown between them. The zoom goes from 25% to 500%, and the size that fits the image to the panel is one of its steps; each button is disabled once the zoom reaches its end. Press 0 to fit the image to the panel again.
- If the reply has several images, use **Previous image** and **Next image** or the Left and Right arrow keys to move between them; press Esc or click anywhere except on a button to close the view.

### Permission requests

- A shell command's permission request and its row show the description the agent gave the command. The command itself is in the row's details.
- A Claude Code request to edit a file opens its diff beside the conversation, named after the file and Claude Code (`pyproject.toml · Claude Code`), as Claude Code's own diff is. When several are waiting, only the first opens its diff by itself, and the next opens once the first is answered; a conversation whose tab is not in front opens none by itself. **View diff** opens a request's diff, or brings it to the front where it is, and its title bar has **Accept Proposed Changes** and **Reject Proposed Changes**, Claude Code's two answers. An OpenCode or Codex request's diff keeps **Allow Once**, **Allow in This Project** and **Deny**. Each change in a Claude Code request's diff has a bar with a check (**Accept this change**) and a discard icon (**Reject this change**); **Accept Change at Cursor** and **Reject Change at Cursor** are in the editor's context menu. A rejected change shows the file's lines again, and allowing the request then makes only the changes left. A tab that opens on a conversation's history opens no diff for the requests in it; **View diff** on one answered already shows its change without the answers.

## Images in replies

You can see a local PNG, JPEG, GIF, WebP or SVG image in a reply if it uses an absolute path or a `file://` URL. A relative path doesn't identify which folder the reply means, so the page can't resolve it. The limit per image is 8 MB in OpenCode and Claude Code conversations and 32 MB in Codex conversations.

Over Remote-SSH, Agent Tower reads the file on the remote machine where the agent wrote it. If it can't read the file, you see the reason and the path in place of the image, or a grey block in a Codex conversation.

The page doesn't load images from `http` or `https` addresses. You see a link with the image's alt text, or its address if it has no alt text. Hover over the link to see "Web images are not loaded here. Click to open in the browser." Click it to open the address in your browser.

Agent Tower's [work plan](work-plan.md) plugin tells the agent to save images it wants to show you in the conversation's own folder:

- OpenCode: `~/.agent-tower-chat/scratch/<session id>/`
- Claude Code: `~/.claude/scratch/<project folder>/<session id>/`, where `<project folder>` is the folder under `~/.claude/projects/` that holds the conversation's transcript
- Codex: `$CODEX_HOME/scratch/<folder>/<session id>/`, where `<folder>` is the conversation's folder with each character other than a letter or digit replaced by `-`

The plugin sends the note once per conversation and again after context compaction. `agentTower.chat.replyImages` is on by default. If you turn it off, you see each reply image's alt text and path instead of the image, and the plugin stops telling the agent where to save images. Images you send yourself still appear.

## Conversations in the background

With `agentTower.chat.runInBackground` on (the default), a turn keeps running when you close its tab or reload or close the VS Code window. See [Conversations in the background](background.md).

## Settings

These settings apply to chat pages for all three agents. Each agent has its own settings too: see [Claude Code](claude.md), [Codex](codex.md) or [OpenCode](opencode.md#settings). Agent Tower carries over settings you set in Claude Code Plus, Codex Plus or OpenCode Agent Plus, as described in [Your settings](migrate.md#your-settings).

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.engine` | `auto` | The agent of new conversations, `auto`, `opencode`, `claude` or `codex`, when `agentTower.chat.model` names no Claude Code or Codex model; at `auto` an OpenCode model there picks OpenCode. `auto` is the first of Claude Code, Codex and OpenCode whose program is found |
| `agentTower.chat.model` | empty | The model of new conversations, as `provider/model`: `claude/<model>` for Claude Code, such as `claude/sonnet`, `codex/<model>` for Codex, and any other for OpenCode. A conversation you start with a different agent from the model's uses that agent's default model. Empty, a new OpenCode conversation asks you for a model at its first message, and Claude Code and Codex use their own default |
| `agentTower.chat.autosave` | `true` | Saves edited files before a message is sent or you allow a permission request, so that the agent works with the text you see |
| `agentTower.chat.attachOpenFile` | `true` | Sends a reference to the file open in the editor with your messages. In a Codex conversation it is the IDE context: off, neither the file nor your open tabs go; the lines you select still do, named by their file |
| `agentTower.chat.attachSelection` | `true` | Sends your editor selection with each message. Off, add it with Alt+K. With this and `agentTower.chat.attachOpenFile` both off, no pill shows under the message box. A Codex page has no pill: the selection goes in its IDE context, with both settings off nothing does and the IDE context button shows off, and Alt+K or the editor's **Add to Codex Chat** adds a selection. In a Codex chat tab the IDE context names only your open tabs, as Codex's own tab does; in the sidebar it has the file and the selection too |
| `agentTower.chat.useCtrlEnterToSend` | `false` | Sends with Ctrl+Enter (Cmd+Enter on macOS), and Enter starts a new line |
| `agentTower.chat.contextUsageThreshold` | `0` | The context meter shows once more than this percentage of the context window is in use; `0` shows it from the first reply |
| `agentTower.chat.escapeStops` | `true` | Esc stops the turn while the agent works. Off, only the Stop button stops it. Either way, Esc closes menus and boxes, and declines a permission request or question waiting for an answer |
| `agentTower.chat.respectGitIgnore` | `true` | Leaves the files git ignores out of the @ list. Files git tracks are listed either way |
| `agentTower.chat.showFixActions` | `true` | Shows **Fix with Agent Tower** among the quick fixes on an error or a warning |
| `agentTower.chat.foldedMessageLines` | `8` | How many lines of your messages, and of those a [supervisor](supervisor.md) sends for you, show before the rest folds behind **Show more** |
| `agentTower.chat.pinPrompt` | `true` | Keeps your message pinned at the top while you scroll through its reply |
| `agentTower.chat.focusView` | `false` | Shows only your messages, the last reply of each turn and one line for each turn's hidden tool calls. The **Focus** button under the message box and Ctrl+Alt+F turn it on and off |
| `agentTower.chat.userMessageColor` | empty | Colours the words of your own messages: a CSS colour such as `#4fc1ff`, or a theme colour such as `var(--vscode-textLink-foreground)`. Empty keeps the theme's text colour |
| `agentTower.chat.preferredLocation` | `panel` | Where **Open** shows the chat, and where a conversation you click in the [Conversations sidebar](conversations.md#open-a-conversation) opens when you have not had it open before: `panel`, a chat tab; `sidebar`, the [chat sidebar](#open-a-conversation-in-the-sidebar). **New Conversation**, **New OpenCode Conversation**, **New Claude Code Conversation**, **New Codex Conversation in a Tab** and Ctrl+Shift+Esc (Cmd+Shift+Esc on macOS, Shift+Alt+Y on Windows) set it to `panel` in your User settings; **Open the Chat Sidebar** sets it to `sidebar`, as Claude Code's Open in New Tab and Open in Side Bar set `claudeCode.preferredLocation` |
| `agentTower.chat.tabBarButton` | `tab` | What the button with the OpenCode mark in an editor's title bar opens: `tab`, **Open**, which goes where `agentTower.chat.preferredLocation` says; `sidebar`, the chat sidebar with the conversation it holds; `off`, neither that button nor the one with Codex's mark. With `tab`, the Codex button is left out while the first one starts Codex as well; with `sidebar`, the Codex button is **Open Codex Sidebar**. **Open Codex** follows it too |
| `agentTower.chat.openOnStartup` | `false` | Shows the chat sidebar once the window has started |
| `agentTower.chat.timestamps` | `true` | Shows the time above each of your messages and each block of a reply |
| `agentTower.chat.turnFigures` | `true` | Shows a turn's figures beside the time on its last reply: duration, context share, cost and model. Each tool call's row shows the context share, cost and model at that call, and each other row of reply text shows the model |
| `agentTower.chat.replyDuration` | `true` | Shows how long a turn took, at the front of its figures |
| `agentTower.chat.contextShare` | `true` | Shows the share of the context window among a turn's figures, such as `ctx 5%` |
| `agentTower.chat.cost` | `true` | Shows the cost among a turn's figures, such as `cost $0.19` |
| `agentTower.chat.modelName` | `true` | Shows the model and effort among a turn's figures |
| `agentTower.chat.subAgentTags` | `true` | Shows the name of the subagent a row came from beside the row |
| `agentTower.chat.focusViewButton` | `true` | Shows the **Focus** button in the message box's toolbar; Ctrl+Alt+F works either way |
| `agentTower.chat.viewFilter` | `true` | Shows the subagent filter in the message box's toolbar; off shows every row |
| `agentTower.chat.conversationNavigation` | `true` | Shows the rail on the right edge that moves between your messages, and its list of them. Off, `,` and `.` don't move between your messages either |
| `agentTower.chat.userMessageEdge` | `true` | Marks your own messages with a bar down their leading edge and a light blue fill |
| `agentTower.chat.infoButton` | `true` | Shows the information button in the message box's toolbar on chat pages and in the empty view if new conversations start with Codex. If the information button and the note button (`agentTower.chat.chimeButton`) don't fit in the empty view's toolbar row, they move to a second line inside the message box |
| `agentTower.chat.lowContextOutline` | `true` | Outlines the context meter once little of the context window is left |
| `agentTower.chat.contextMeter` | `true` | Shows the context meter in the message box's toolbar, with its details on hover |
| `agentTower.chat.detachedCommands` | `true` | Lists the commands a conversation left running detached in its agent map and counts them on the background pill |
| `agentTower.chat.lockEditorGroups` | `true` | Opens a new chat tab in an editor group of its own and locks that group: [Open a conversation](#open-a-conversation) |
| `agentTower.chat.openSessionsInActiveGroup` | `false` | Opens a conversation you pick in a list in the editor group you are in: [Open a conversation](#open-a-conversation) |
| `agentTower.chat.scrollToBottomOnSend` | `true` | Scrolls the chat page to its end when you send a message. Off, the page stays where you are reading |
| `agentTower.chat.spinnerVerbs` | `{"mode": "append", "verbs": []}` | The words the working line starts with, one for each turn. `append` adds yours to the built-in "Working" (in a Claude Code conversation, to Claude Code's own words), `replace` shows only yours. With none listed, a Claude Code conversation uses `spinnerVerbs` from Claude Code's user settings |
| `agentTower.chat.chime` | `true` | Plays a short sound when a turn finishes or stops for you. A turn that a scheduled prompt or another conversation's message started, or whose reply after its last tool call is only a quiet reply (a dash or `[[quiet]]`, which the page hides), finishes without one. The note button in the toolbar sets it |
| `agentTower.chat.chimeButton` | `true` | Shows the note button in the same places as the information button. The two note buttons turn the same chimes on and off by changing `agentTower.chat.chime` |
| `agentTower.chat.reopenDroppedTabs` | `true` | Reopens the chat tabs VS Code did not restore when the window opened again, as [Open a conversation](#open-a-conversation) describes, and says in the status bar how many. Off, they stay closed |
| `agentTower.chat.enableNewConversationShortcut` | `false` | Ctrl+N (Cmd+N on macOS) in a chat tab or the Agent Tower Chat view starts a conversation with the agent shown there, but for Codex's. Off, the default as on Claude Code's panel, the key is VS Code's New File there too |
| `agentTower.chat.reopenClosedSessionShortcut` | `true` | Ctrl+Shift+T (Cmd+Shift+T on macOS) reopens the conversation closed last. Off, the key is VS Code's Reopen Closed Editor |
| `agentTower.chat.planBar` | `true` | Shows the [plan bar](plan-bar.md) above the message box |
| `agentTower.chat.conversationLinks` | `true` | Turns another conversation's title or session ID in a reply into a link that opens it |
| `agentTower.chat.replyImages` | `true` | Draws the images a reply gives by an absolute path, a `file://` address or a `data:` URL, and tells the agent how to give one. Off, an image shows as its text and path |
| `agentTower.chat.supervisorBadgeLanguage` | `auto` | The language of the words that say who a message came from (`Relayed by` under a message a supervisor passed on for you, and what a sender is beside its name), and of the notice shown when a supervisor changes a conversation's model: VS Code's display language, `chinese` or `english` |
| `agentTower.chat.workPlan` | `true` | Keeps a [work plan](work-plan.md) in each Claude Code and Codex conversation and each OpenCode 2 conversation. Applies only in the Custom [token mode](token-costs.md) |
| `agentTower.chat.workPlanOfferMinTurns` | `3` | How many messages you must have sent before a conversation without a work plan is offered one |
| `agentTower.chat.workPlanOfferMinToolCalls` | `25` | How many tool calls one turn must make before that offer |
| `agentTower.chat.workPlanQuietWhenReplyMatches` | empty | A regular expression (Python syntax): when the latest reply matches it, the work plan's reminders around a compaction stay silent |
| `agentTower.chat.conversationBrief` | `true` | Has the model of a Claude Code, Codex or OpenCode conversation keep its [brief](conversations-panel.md#see-where-a-conversation-stands). Applies only in the Custom token mode |

## Commands

At least two agents support each chat page command in the table. Some commands, including **Show MCP Servers** and **Allow Once**, are available only in OpenCode and Codex conversations. For commands specific to one agent, see [Claude Code](claude.md), [Codex](codex.md) or [OpenCode](opencode.md#commands). In the Command Palette, you see `Agent Tower: ` before each command title, as in **Agent Tower: New OpenCode Conversation**. For **Stop Background Conversations** and **Restart Background Host**, see [Conversations in the background](background.md#commands).

| Command | What it does |
| --- | --- |
| **New Conversation** | Starts a conversation with the agent [Start a conversation](#start-a-conversation) describes |
| **Open** (the button with the OpenCode mark in an editor's title bar, and **Agent Tower** at the right of the status bar) | Shows the [sidebar](#open-a-conversation-in-the-sidebar) while `agentTower.chat.preferredLocation` is `sidebar`. Otherwise, on a chat tab's own title bar, brings back a chat tab whose conversation has had no message yet, or starts a conversation as **New Conversation** does; anywhere else, brings the chat tab you used last to the front, or starts a conversation as **New Conversation** does when no chat tab is open |
| **New OpenCode Conversation**, **New Claude Code Conversation**, **New Codex Conversation in a Tab** (also the button with the Codex mark in an editor's title bar, once Codex's program has been found) | Starts a conversation with that agent |
| **New Conversation with the Agent Shown** (Ctrl+N, Cmd+N on macOS, in a chat tab or the Agent Tower Chat view, but for Codex's, while `agentTower.chat.enableNewConversationShortcut` is on; Ctrl+Shift+Esc, Cmd+Shift+Esc on macOS, Shift+Alt+Y on Windows, anywhere, the terminal included) | Starts a conversation with the agent of the one shown: in a new tab from a tab, in the view from the view. An empty view starts the agent **New Conversation** would |
| **Open in New Window** | Starts a conversation as **New Conversation** does, in a tab moved into a VS Code window of its own |
| **Open in Primary Editor** | Starts a conversation as **New Conversation** does, in the editor group of chat tabs or else the active one, without adding or locking a group |
| **New Conversation in the Sidebar** (also the plus button in the title bar of the Agent Tower Chat view) | Starts a conversation in the [sidebar](#open-a-conversation-in-the-sidebar) with the agent [Start a conversation](#start-a-conversation) describes |
| **Open the Chat Sidebar** (also the button with the OpenCode mark in an editor's title bar, with `agentTower.chat.tabBarButton` set to `sidebar`) | Shows the [sidebar](#open-a-conversation-in-the-sidebar) with the conversation it holds, and sets `agentTower.chat.preferredLocation` to `sidebar` |
| **Close the Sidebar's Conversation** (also the close button in the title bar of the Agent Tower Chat view) | Closes the conversation the sidebar shows |
| **Session History** (also the history button in the title bar of the Agent Tower Chat view) | Shows the Agent Tower Chat view with the list of your conversations open; the one you pick opens in the sidebar |
| **Hide Session History** (the history button while the list is open) | Closes the list of conversations in the Agent Tower Chat view |
| **Open Conversation** | [Open a conversation](#open-a-conversation) |
| **Rename Conversation** | Renames the conversation of the active chat tab |
| **Fork Conversation** | Starts a copy of the conversation of the active chat tab |
| **Add to Group...** | Puts the conversation into a group of the Conversations sidebar, one you pick or a new one you name |
| **Copy Link** | Copies the link the chat page's menu was opened on |
| **Open in Integrated Browser** | Opens that web link in VS Code's integrated browser, or its Simple Browser in a VS Code without one |
| **Reveal in Explorer View** | Shows the file that link names in the Explorer |
| **Quote Reply Text** | Puts the words selected in a reply into the message box as a quote, each line after `> ` |
| **Archive Conversation** | Archives the conversation of the active chat tab, as Archive on its row in the session list does; the tab stays open. A Codex conversation is archived once you confirm, and a turn it is running is stopped first |
| **Choose Model for New Conversations** | Sets `agentTower.chat.model` from the models of every agent |
| **Download Python for Work Plans** | On Windows, downloads Python from python.org for the work plans of OpenCode, Claude Code and Codex conversations; on Linux and macOS, where python.org has no such build, says to install Python 3 |
| **Look for Python Again for Work Plans** | Looks again for the Python that the work plans of OpenCode, Claude Code and Codex conversations run on, after you install one |
| **Show MCP Servers** | Shows the output of `opencode mcp list`, or, when the chat tab in front is a Codex conversation, Codex's MCP servers and their state |
| **Show Logs** | Opens the **Agent Tower Chat** output channel, with what the conversation host and the agents' programs logged since it was last shown, their error output among it |
| **Toggle Focus View** | Turns `agentTower.chat.focusView` on or off |
| **Focus the Message Box**, **Back to the Editor** | Moves between the editor and the message box of the chat tab you used last |
| **Go to Next Prompt**, **Go to Previous Prompt** (Ctrl+Alt+Down and Ctrl+Alt+Up, Cmd+Alt on macOS, in a chat tab or the Agent Tower Chat view) | Goes to your next or previous message in the conversation, as the arrows beside the conversation do. After your last message, Go to Next Prompt scrolls to the end of the conversation |
| **Focus Last Message** | Puts the keyboard's focus on the last message of the chat tab in front, for a screen reader to read it |
| **Insert @-Mention Reference**, **Add to Conversation** | Inserts a reference to the file in the editor, with the lines you selected (the whole file with nothing selected), in the message box of the chat tab you used last. **Add to Conversation** in the editor's right-click menu does the same, unless the chat page you used last is a Codex conversation's; in the right-click menus of the Explorer and the Source Control view it does the same for the files you right-click |
| **Fix with Agent Tower** | Puts "Fix this problem in" and the file's lines in the message box of the chat tab you used last, and the problem in a card above the box that you can remove before sending. On a failed test in the Test Results or the editor, puts "Fix this test failure in" and the test's lines in the box, and the failure with what was expected and given in a card. A conversation that takes no text files gets all of it in the message box |
| **Agent Tower: Add Cell to Chat** | In a notebook cell's title bar: puts a reference to the notebook in the message box, and the cell's source, where it is and what it printed in a card above the box that you can remove before sending; for a cell that failed, asks to fix it. A conversation that takes no text files gets the cell in the message box |
| **Resolve Merge Conflicts** | In the title bar of a file with merge conflicts, and on the Merge Changes group of the Source Control view: asks the agent to resolve the conflicts in those files. Finish or close an open merge editor first |
| **Allow Once**, **Allow in This Project**, **Deny** | In the diff an OpenCode or Codex permission request opens for a file edit, answers that request |

## Limits

### macOS and Windows

- On macOS and Windows, the Agent map omits commands a conversation left running detached with `nohup` or `setsid`. It lists a `claude -p` worker a Claude Code conversation started only when the Bash command that started it shows the worker's session ID, as `--session-id` or `--resume` in the command or as `session_id` in its JSON output. On Windows, **Stop** on the worker's card ends the worker and the processes it started. The background pill in the row under the message box does not count the processes the Agent map omits, you must stop them from a terminal, and a Codex conversation is not told when one of them ends. On macOS, Linux and Windows, Agent Tower lists work the agent itself keeps running in the background and lets you stop it, including Claude Code's background tasks and commands Codex still runs after a turn.
- On Windows, OpenCode and Claude Code do not receive the time zone note described in [Token costs](token-costs.md#what-each-feature-adds). The agent knows only the time on the machine it runs on. Tell the agent your time zone in a message if it matters.

## See also

- [Conversations in the background](background.md)
- [Claude Code](claude.md), [Codex](codex.md) and [OpenCode](opencode.md)
- [Conversations sidebar](conversations.md)
- [Settings and commands](settings.md)
- [Known limits](known-limits.md#restricted-mode)
