# Chat pages

You can use three agents on the Agent Tower chat page, each in a separate program:

- **OpenCode**, through its server, with the models of its connected providers.
- **Claude Code**, through the `claude` program, which loads its own settings, instructions files, hooks, skills and plugins as it does in Claude Code's panel.
- **Codex**, through `codex app-server`, with Codex's own configuration.

For Claude Code, Agent Tower first uses the `claude` program in Claude Code's VS Code extension, the same program Claude Code's panel runs. Without that extension, Agent Tower uses the first `claude` on `PATH`. If it finds none, it checks the locations where Claude Code's installers put the program. For Codex, Agent Tower uses the first `codex` on `PATH`. If it finds none, it uses the `codex` in Codex's VS Code extension. You can [choose another program for a channel](#choose-how-each-program-starts).

Agent Tower does not install Claude Code or Codex. If it cannot find `claude`, a new Claude Code conversation shows an error. You can install OpenCode yourself or download it through Agent Tower; see [Install OpenCode](#install-opencode).

## Install OpenCode

To install OpenCode 2 yourself, run `npm install -g @opencode/cli`. You can also download OpenCode 2.4.1 from GitHub with **Download OpenCode 2.4.1**. OpenCode 1 also works for chatting. To install it, run `curl -fsSL https://opencode.ai/install | bash` or `npm install -g opencode-ai`.

When `agentTower.chat.opencode.path` is empty, Agent Tower looks for `opencode` in this order:

1. Each folder on `PATH`.
2. `~/.opencode/bin`, `~/.local/bin`, `~/.bun/bin`, `~/.npm-global/bin`, `~/.volta/bin` and `~/.local/share/pnpm`.
3. On Windows, `%APPDATA%\npm` and `%LOCALAPPDATA%\opencode\bin`. On Linux and macOS, `/opt/homebrew/bin`, `/usr/local/bin` and `/usr/bin`.
4. The copy downloaded with **Download OpenCode 2.4.1**, in `~/.agent-tower-chat/opencode/2.4.1/`, or in `opencode/2.4.1/` in the folder `AGENT_TOWER_CHAT_HOME` names.
5. The copy OpenCode Agent Plus downloaded, in `~/.opencode-agent-plus/opencode/2.4.1/`, or in `opencode/2.4.1/` in the folder `OPENCODE_AGENT_PLUS_HOME` names.

Agent Tower skips a copy older than 1.19.6 and keeps looking. It uses that copy only if it finds nothing else ([why](known-limits.md#opencode-next-to-opencode-agent-plus)). A copy you install yourself takes precedence over the downloaded copies if it meets the version requirement.

If OpenCode is somewhere else, set `agentTower.chat.opencode.path` to its path in your User settings. In a Remote-SSH window, set it in the remote machine's settings. Agent Tower uses the copy you specify even if it is older than 1.19.6.

The first time you start or open an OpenCode conversation in a window, Agent Tower asks whether to download OpenCode 2.4.1 from GitHub if it cannot find OpenCode. The notification shows the download size and has a **Download OpenCode** button. Agent Tower asks only once in that window. You get no prompt if you never open an OpenCode conversation there, or if `agentTower.chat.opencode.path` points to a file that is not a program.

If Agent Tower finds a version older than 1.19.6, the Conversations sidebar shows this message above the list: `OpenCode <version> is too old: Agent Tower needs 1.19.6 or later. Update it with npm install -g opencode-ai@latest and reload the window.` If `agentTower.chat.opencode.path` is empty and a download is available for your machine, the message adds `Or download it with the button here.` and a **Download OpenCode** button.

### A copy downloaded with OpenCode Agent Plus

If you downloaded OpenCode with OpenCode Agent Plus, the extension Agent Tower replaces, Agent Tower looks in its folder only for version 2.4.1, the version **Download OpenCode 2.4.1** downloads. If Agent Tower finds no earlier match, it uses that copy without asking you to download it again.

The first time Agent Tower starts after you uninstall the old extensions, it makes [one last copy of their data](getting-started.md#after-the-old-extensions-are-gone), copying `~/.opencode-agent-plus/opencode/2.4.1/` to `~/.agent-tower-chat/opencode/2.4.1/` unless the destination folder already exists. Agent Tower leaves the original and the old extensions' folders in place, but from the next time it starts OpenCode, it runs the copy in its own folder because it checks that folder first.

## Start a conversation

Start one with **New OpenCode Conversation**, **New Claude Code Conversation** or **New Codex Conversation in a Tab** in the Command Palette. If `agentTower.chat.model` names a Claude Code model (`claude/<model>`) or a Codex model (`codex/<model>`), **New Conversation** starts a conversation with that model's agent. If it names an OpenCode model in provider/model form, such as `amazon-bedrock/<model>`, **New Conversation** starts OpenCode when `agentTower.chat.engine` is `auto`. In all other cases, **New Conversation** uses `agentTower.chat.engine`. Its default, `auto`, is the first of Claude Code, Codex and OpenCode whose program is found on this machine, the order the Conversations sidebar's New bar uses, and OpenCode when none is.

## Open a conversation

**Open Conversation** lists the conversations of the window's first folder (the top one in the Explorer) from all agents, most recently active first, and opens the one you pick in a chat tab.

In the Conversations sidebar, right-click any Claude Code or Codex row and choose `Open in Agent Tower Chat` to open the conversation in a chat tab. This also works for conversations from Claude Code Plus or Codex Plus.

With `agentTower.chat.lockEditorGroups` on by default, Agent Tower looks first for an editor group with only chat tabs, then for an empty group; if it finds neither, it creates a group beside your active group. It opens the new chat tab in that group and locks the group so files you open go to other groups. If you turn the setting off, Agent Tower opens the new tab in a group that already has chat tabs, or in the first group if none has chat tabs, without creating or locking a group.

Turn on `agentTower.chat.openSessionsInActiveGroup` (off by default) to open a conversation you select in the Conversations sidebar or the history list in your active editor group. If the conversation already has a chat tab, Agent Tower brings that tab to the front regardless of either setting.

Your chat tab cannot run a Claude Code or Codex conversation while another process has it open. The conversation may be open in the agent's own panel, a terminal running the agent, `codex exec`, or another VS Code window. For Claude Code, the tab says `This conversation is open in <where>. Close it there to continue it here.`

For Codex, you can read the conversation history. The message box is dimmed and does not accept input. Above the history, a banner says `Open in <where>. This tab opens it here once it is closed there.` The tab opens the conversation automatically when the other process closes it. If Agent Tower cannot tell which process has it open, the banner says only `Open in another Codex process.` In either case, you can click `Retry` in the banner to try again. For either agent, selecting the conversation again from a list or with **Open Conversation** retries it in its tab.

When you reopen a window, VS Code restores its chat tabs only if Agent Tower was running in that window when VS Code last saved its tabs. VS Code saves the tabs about once a minute and when it quits; over Remote-SSH, a save while the connection is down drops the chat tabs. Agent Tower keeps its own list of each window's chat tabs in VS Code's workspace storage, but a window with no folder open has no workspace storage and keeps no list. About a second after the window opens, Agent Tower reopens up to 20 listed tabs that VS Code did not restore, each in its previous editor group without moving focus; it skips temporary conversations, conversations shown in the Agent Tower Chat view in the sidebar, and conversations open in another window.

### Links to a conversation

You can open a conversation in Agent Tower with a link of the form `vscode://xnervwang.agent-tower/open?session=<session id>&source=<source id>`. It does what the "Agent Tower: Go to a Conversation" command does.

Use the conversation's session ID for `session`. Use the agent's source ID for `source`: `claude-code`, `codex` or `opencode`. If you omit `source`, the link opens a Claude Code conversation.

Agent Tower also accepts `xnervwang.claude-code-plus` in place of `xnervwang.agent-tower`. Links that a Claude Code supervisor writes for that extension also open in Agent Tower.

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

## On the chat page

- A Claude Code permission request has a box under **Deny** where you can tell Claude Code what to do instead. Press Enter in the box, or select **Deny**, to deny the request with what you typed.
- A shell command's permission request and its row show the description the agent gave the command. The command itself is in the row's details.
- When Claude Code suggests a rule for a permission request, the second answer names it, for example `Allow npm test * in this project (just you)`.
- In Focus view, a turn whose tool calls are hidden shows one line in their place, worded as in the Claude Code panel: what the running call does (such as "Running a command…"), "Thinking…" while the model thinks between calls, and afterwards what the calls did (such as "Read 2 files, ran a command", or "Started a command" while that command still runs in the background), with how many failed. Click the line to show the turn's rows. While a command that can move to the background runs, **Run in background** under the line moves it; if it cannot, the reason appears beside the button.
- `,` and `.` go to your previous and next message while no text field has the focus. They stop at your last message, and they do nothing while `agentTower.chat.conversationNavigation` is off.
- If a conversation opens but its messages can't be read, a bar above it says `Couldn't load messages`. Select **Retry** to read them again.
- If the page can't draw a part of a turn, that part shows `Something went wrong` and `Couldn't show this part.` with the error in its place. The rest of the turn is drawn as usual, and the part is drawn again when it changes.
- Up and Down in an empty message box bring back the messages you sent in the conversation. Change one and it goes as a new message.
- Shift+Tab in the message box moves the permission mode on to the next one.
- Ctrl+F (Cmd+F on macOS) in a chat tab finds words in the conversation.
- In the `/` list, Enter takes the highlighted row: the one you moved to with the arrow keys, or else the first. In a Claude Code or OpenCode conversation the first row is highlighted only while its name, from one of its words on, starts with what you typed, and Enter puts a command of Claude Code's or OpenCode's own in the box, or sends it if you typed its name in full. With no row highlighted, Enter sends what you typed, and does nothing if you typed nothing after the `/`. Tab puts the highlighted command in the box.
- `@` lists files and folders. A folder goes in as `@<folder>/`, whether you pick it there or drop it on the page. Files git ignores are left out while `agentTower.chat.respectGitIgnore` is on.
- In a Claude Code conversation, a path that Claude Code would read as a different mention is not added, and the page names it. Such a path has `#` or a double quote in it, a space before an `@`, a space at either end, starts with `~` or ends with ` (agent)`.
- In a Claude Code or OpenCode conversation, the `+` under the message box offers **Attach file**, which opens a file dialog, and **Mention file**, which starts an `@` in the box. A PNG, JPG, GIF or WebP you pick goes with the message as an image; Claude Code and OpenCode also attach PDF and text files, and Codex attaches text files but not PDFs. **Attach file** skips empty files and files of unsupported types without creating an `@` reference. To reference a file in your project, use **Mention file**.
- Files you drop on the page from your computer or paste into the message box follow the same attachment rules as files you pick with **Attach file**. In a Claude Code or OpenCode conversation, a banner at the top of the message box names each file left out and says why: the file is empty, its type is unsupported, or the message exceeds its attachment limit. For an unsupported type, the banner lists the supported file types. The banner stays until you close it with the x button, add files again, or send the message. When you add files again, the banner names only the files left out that time. It disappears if all the new files attach. In a Codex conversation, the same note appears in the notifications at the top of the page.
- In a Claude Code or OpenCode conversation, a paste over 50,000 characters becomes a **Pasted text** chip in the message box. A paste that would bring the text in the box above 50,000 characters also becomes a chip if it has over 800 characters or more than two line breaks. Click the chip, or press Enter or Space while it has focus, to read the text in a read-only editor tab named **Attachment**. Click the **x** on the chip to remove it. In a Codex conversation, every paste goes into the message box, as in Codex's own panel.
- When you send the message, the agent receives the paste as an attached text file named **Pasted text**. It counts toward the limit of 8 PDF and text files per message. If the text in the box, the pastes already attached and the new paste together exceed 150 KB, nothing is added. The banner at the top of the message box shows how many KB over the limit the message would be. This size limit is lower for models with a context window under 200k tokens.
- In a Claude Code or OpenCode conversation, if several notices are up over the message box, you see only one at a time. A notice about what you just did, such as a notice about files left out, comes first. Click **N of M** (for example, **1 of 2**) before the x button to see the next notice, or the first one again if you are on the last.
- The page recognizes text files the same way Claude Code's panel does: by a text file type, an extension used for code, configuration, logs, diffs or similar files, a name such as `README` or `LICENSE`, or a file that starts with text. You can attach up to 8 PDF and text files combined per message, up to 32 MB each and 64 MB total; the page skips empty files. Each attached PDF or text file appears as a chip with its name in the message box and as a card with its name on the sent message, even after you reopen the conversation. If the model does not accept PDF input, OpenCode tells it that it cannot read the PDF, and the model says so in its reply.
- A Claude Code request to edit a file opens its diff beside the conversation, named after the file and Claude Code (`pyproject.toml · Claude Code`), as Claude Code's own diff is. When several are waiting, only the first opens its diff by itself, and the next opens once the first is answered; a conversation whose tab is not in front opens none by itself. **View diff** opens a request's diff, or brings it to the front where it is, and its title bar has **Accept Proposed Changes** and **Reject Proposed Changes**, Claude Code's two answers. An OpenCode or Codex request's diff keeps **Allow Once**, **Allow in This Project** and **Deny**. Each change in a Claude Code request's diff has a bar with a check (**Accept this change**) and a discard icon (**Reject this change**); **Accept Change at Cursor** and **Reject Change at Cursor** are in the editor's context menu. A rejected change shows the file's lines again, and allowing the request then makes only the changes left. A tab that opens on a conversation's history opens no diff for the requests in it; **View diff** on one answered already shows its change without the answers.
- A message you send while a Claude Code or OpenCode turn runs waits at the end of the conversation, marked Queued, and becomes an ordinary message in the same place once the turn takes it up. Hover over it for **Remove from queue**, **Edit**, which puts its words back in the message box, and on the last one **Send now** (**Send all now** for more than one), which has the agent stop what it is doing and start on it. When you stop an OpenCode turn, the messages waiting behind it are not sent. A message that is not sent goes back in the message box if the box is empty; otherwise press Up in the empty box to bring it back.
- In a chat tab, you see the conversation title in bold on the left of the header and three buttons on the right: **Bookmarks**, the history button, and **New conversation**. Use **Bookmarks** in the header to open or close the **Bookmarks** panel on the right side of the tab beside the conversation (below it when the tab is 500 pixels wide or less); you can also close it with the **x** button or Esc. The panel lists only replies you bookmark with the bookmark button under a reply; each row shows the reply's first line and how long ago it was written (for example, **2m ago**), and the empty panel shows a line explaining how to bookmark a reply. Click a row to see the reply under the list with **Show in session**, which scrolls the conversation to the reply, and **Remove bookmark**. Drag the panel's left edge to make it wider or narrower, or double-click the edge to restore the default width; the tab keeps the width you set even after you reload the window. Use the handle on the rail at the page's right edge to open the list of your messages (in the sidebar, which has no header and so no **Bookmarks** panel, the list also has the replies you bookmarked), or use **New conversation** or `/new` to start a conversation. Use the history button to see your conversations just below the header, or `/history` to see the same list above the message box, with conversations that are running or waiting for you marked; in the sidebar, there's no header and the history button is below the message box. A Codex conversation's header has Codex's **More** and **Settings** menus before **Bookmarks**; its history button turns while a Codex conversation is in progress, and a subagent's header has a back button before its name. In the sidebar a Codex conversation keeps Codex's own header.
- A new conversation's page shows its agent's mark with the agent's name beside it. Under it, **Recent sessions** lists the three latest conversations of the folder, each with its title and how long ago. If the list includes another agent's conversation, every row starts with its agent's mark. With no conversations in the folder, a line about what to ask takes the list's place. Under the message box, `+`, `/`, the context ring and the model are on the left; the information, Focus view and note buttons, the mode and the send button are on the right. In a Codex conversation the approval mode stands where the mode is, and **IDE context** where the other conversations show the lines you selected.
- `/instructions` opens the folder's `AGENTS.md`, made empty if there is none; in a Claude Code conversation it opens the Memory dialog at its `CLAUDE.md` files. `/extension-settings` opens Agent Tower's settings (a Codex conversation has no `/extension-settings`, `/rename` or `/archive`, as Codex's own page has none), and `/docs` this help. `/copy` copies the latest reply, `/copy 2` the one before it; in a Claude Code conversation each reply text counts by itself, as in Claude Code. `/export` saves the conversation as Markdown to the file you name after it, and asks before it replaces one; without a name it offers **Copy to clipboard** and **Save to file**.
- Click any image shown in a reply, even one already at full size, to open it over the chat page as large as the panel allows, with its alt text underneath. Use **Download image** to save it to a file you choose, or use **Zoom out image** and **Zoom in image** to change the zoom percentage shown between them. The zoom goes from 25% to 500%, and the size that fits the image to the panel is one of its steps; each button is disabled once the zoom reaches its end. Press 0 to fit the image to the panel again.
- If the reply has several images, use **Previous image** and **Next image** or the Left and Right arrow keys to move between them; press Esc or click anywhere except on a button to close the view.
- A very long Claude Code transcript opens with its latest turns. As you scroll up near the top, the page reads the turns before them and shows **Loading older messages…** meanwhile. If they can't be read, **Show older messages** tries again.
- The subagent filter under the message box shows all rows, only the main agent's (**Main**), or one subagent's.
- An edit's or a write's row has **Open diff**, which opens that change in VS Code's diff: the whole file where the file still holds the edit, else only the changed parts.
- When Claude Code asks several questions at once, its card shows one at a time under a row of their headers. **Next question** goes to the next one you have not answered, and the card says how many are answered; Left and Right go between them.
- A conversation that works in another worktree of the window folder's repository has **In worktree** and the worktree's name at the top of its page, with **Open**, which opens that folder in a new window.
- A new Claude Code conversation's page has **Learn Claude Code**, a checklist of five things to try, each ticked once you do it. As in Claude Code's own panel, it shows only when Claude Code signs in with the claude.ai account it saved and analytics are left on (`DISABLE_TELEMETRY` and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` turn them off); with Amazon Bedrock, Google Vertex AI, Microsoft Foundry or an API key it does not show. **Show me** gives prompts to start with. While the checklist shows, it takes the place of the recent conversations and the line under the agent's name. `agentTower.chat.hideOnboarding` hides it, as **Hide onboarding** does. Once you hide it, the recent conversations come back, or the line when there are none. **Agent Tower: Open Walkthrough** opens the walkthrough of Agent Tower's chat pages.
- Hover over or focus the context ring under the message box to see how much of the context window is in use and how much is left before the agent compacts on its own. Click the ring, or press Enter while it has the focus, to open the **Context usage** dialog. In a Claude Code conversation it lists what fills the window by category, then the instruction files and custom agents the agent read; in an OpenCode conversation it shows the total. Its **Compact** button compacts the conversation when the agent has a compact command. In a Codex conversation a click on the ring compacts the conversation instead.
- A turn the agent began on its own starts with a line that names what began it: the background task that ended, the subagent that handed back its report, a scheduled prompt, or a message from another conversation.
- A Claude Code conversation's Agent map has a section for each kind of work it left: **Background tasks**, **Detached commands** (Linux only), **Scheduled prompts**, `claude -p` sessions and `claude --bg` sessions. A `claude --bg` session stays after it ends; click its card for what it waits for, its result, its task, and the `claude attach` and `claude logs` commands. A background subagent that handed back its report stays too; click its card to read the report.
- When `claude --bg` or `claude -p` stops because Claude Code hasn't trusted the folder, a notification offers **Trust Folder**. Trusting it records the answer in Claude Code's `.claude.json`, as answering Claude Code's own question does, and tells the conversation it can start the command again.
- Right-click a web link in a reply and choose **Open in Integrated Browser** to open it in VS Code's integrated browser (or its Simple Browser if your version has no integrated browser). For a file link, choose **Reveal in Explorer View** to show the file in the Explorer, or use **Copy Link** on either kind of link to copy it. To quote words from a reply, select them, right-click the selection, and choose **Quote Reply Text** to put them in the message box with `> ` before each line. Right-click elsewhere on the page and choose **Add to Group...** to add an unarchived conversation to a group in the Conversations sidebar: pick an existing group or choose **New Group...** and type a name.
- On a Claude Code or OpenCode page, each thinking row reads "Thinking…" while the model thinks, then shows how long it took, for example "Thought for 12s"; if you reopen the conversation from its record, the row reads "Thought". Click a row to read the reasoning. When focus is outside a text field, press Ctrl+O (also on macOS) to open all thinking rows, or to close them if they're all open.
- If a tool call's **IN** or **OUT** box cuts off text at the bottom, contains a line wider than the box, or folds long command output, click the box to open the full text in a read-only editor tab. The editor wraps lines when you open a single line or a command.
- If a turn ends in an error, you see **Copy error**, **Try again** and **Show Logs** under the error. Use **Try again** to resend the turn's message when the conversation is idle.
- In a Claude Code conversation, `/model` opens the model list and `/effort` opens the same list with the effort options underneath. If you add words after either command, the page sends it to Claude Code. Use `/context` to open the same **Context usage** dialog; it tells you while it's reading what fills the context window and shows the reason if it fails.
- Use `/focus` to toggle Focus view, or `/focus on` and `/focus off` to set it. These commands work whether or not `agentTower.chat.focusViewButton` shows the button under the message box.
- Select words in a reply to see a small bar beside them. Click **Quote** to put the selection in the message box with `> ` before each line. In a Claude Code conversation, the bar also has **Side question**.
- In a Claude Code conversation, use `/btw <question>`, click **Side question** on the selection bar, or choose **Ask Side Question About Reply Text** from the right-click menu to open the Side question box above the message box. Claude answers there beside the conversation without interrupting a running turn; you can ask one question at a time, and a new question replaces one that's waiting. Answers already in the box go with your next question unless you empty the box with its clear button.
- After Claude replies in a Claude Code conversation, the empty message box can show the message Claude Code expects you to send next. Press Tab to put the suggestion in the box. Claude Code makes suggestions only while the tab is visible and `agentTower.chat.promptSuggestions` is on.

## Images in replies

You can see a local PNG, JPEG, GIF, WebP or SVG image in a reply if it uses an absolute path or a `file://` URL. A relative path doesn't identify which folder the reply means, so the page can't resolve it. The limit per image is 8 MB in OpenCode and Claude Code conversations and 32 MB in Codex conversations.

Over Remote-SSH, Agent Tower reads the file on the remote machine where the agent wrote it. If it can't read the file, you see the reason and the path in place of the image, or a grey block in a Codex conversation.

The page doesn't load images from `http` or `https` addresses. You see a link with the image's alt text, or its address if it has no alt text. Hover over the link to see "Web images are not loaded here. Click to open in the browser." Click it to open the address in your browser.

The work plan plugin tells the agent to save images it wants to show you in the conversation's own folder:

- OpenCode: `~/.agent-tower-chat/scratch/<session id>/`
- Claude Code: `~/.claude/scratch/<project folder>/<session id>/`, where `<project folder>` is the folder under `~/.claude/projects/` that holds the conversation's transcript
- Codex: `$CODEX_HOME/scratch/<folder>/<session id>/`, where `<folder>` is the conversation's folder with each character other than a letter or digit replaced by `-`

The plugin sends the note once per conversation and again after context compaction. `agentTower.chat.replyImages` is on by default. If you turn it off, you see each reply image's alt text and path instead of the image, and the plugin stops telling the agent where to save images. Images you send yourself still appear.

## Conversations in the background

`agentTower.chat.runInBackground` is on by default and runs OpenCode, Claude Code and Codex conversations in Agent Tower's own background process instead of in the VS Code window. Agent Tower starts this background process on the window's extension host machine (the remote machine over Remote-SSH) when the window first needs it, for a conversation or for the Conversations list, and starts OpenCode in it the first time a conversation or the list needs OpenCode. Your windows share one OpenCode process per machine, including after a reload.

If you reload the window, quit VS Code, or lose the Remote-SSH connection, a turn continues and permission requests and questions stay open until answered. A restored tab or a conversation you reopen from a list shows what happened while you were away. You can answer pending requests there. Closing a tab leaves its turn running too: the Conversations sidebar shows it working until it ends, then marks it unread.

After 30 minutes without a window showing it, a conversation closes if it has no running turn, open request, background command, running subagent, scheduled prompt, wake-up or active goal. It reopens from the agent's own record. The process exits after 10 minutes with no window connected and no program running.

**Stop Background Conversations** shows the conversation count and names those working, waiting for you, or running background tasks. Confirm to stop the conversations and the process. The background process writes its log to `~/.agent-tower/run/<machine name>/host.log`.

After you install a new Agent Tower build, reloading a window asks the background process to switch to it. Because the switch stops Codex, it waits for a Codex turn to finish, even if the turn is waiting for you to answer a permission request or question. It also waits for a Codex background command, subagent, wake-up, or active goal. Claude Code and OpenCode turns and background work do not delay the switch. The new background process takes over OpenCode without restarting it. It reconnects to the same `claude` process if it has a turn, unanswered permission request or question, queued message, background command, monitor, subagent, or scheduled prompt. That work continues. The new build asks you again only about unanswered requests and questions. An idle `claude` process stops; your next message starts one on the new build. If you switch back to an older build, it stops the `claude` processes it would otherwise reconnect to. Detached commands and `claude --bg` sessions started from a conversation keep running. The status bar shows when the switch is waiting and when your window is on the new build. Open conversations reconnect where they left off. Windows you haven't reloaded keep working.

**Restart Background Host** restarts the process at once with the newest installed build. OpenCode and busy `claude` processes keep running as they do during a switch. Their turns continue, permission requests and questions stay open, and open chat tabs reconnect. The command asks you to confirm only if the restart would stop a Codex turn or Codex background work, or if a conversation is busy and the running build is too old to hand it over. Confirming stops that activity.

If the process stops unexpectedly, the next window that needs it starts another. It takes over OpenCode. A running turn continues. Its tab redraws the conversation, replaying the turn from its start, including activity the process missed. Pending permission requests and questions reopen. You lose any message queued behind the turn. Send it again.

Without Node.js 20 or later on `PATH`, the process uses VS Code's executable. On Windows, stop it with the command before updating VS Code.

### With the setting off

If you turn `agentTower.chat.runInBackground` off, select **Reload Window** in the notification to apply the change. The three agents' conversations then run in the VS Code window, and closing or reloading the window stops a running OpenCode or Codex turn.

For Claude Code, closing or reloading the window closes the input that Agent Tower sends to `claude`, so `claude` finishes its turn and exits; when you reopen the conversation, the reply is there, or if the turn is still in progress, the tab waits for `claude` to exit before continuing the conversation. For all three agents, if you close a conversation's chat tab or close the conversation in the sidebar view, you stop its running turn.

## What a Claude Code conversation shows

In the conversation's information box, the `Version` line under `Program` shows the program's version and compares it with Claude Code 2.1.346, the version used to check Agent Tower's Claude Code support. The line says whether the version matches or is newer and has not been checked yet. For an older version, it asks you to update Claude Code because parts of the chat page may not work with it. **Agent Tower: Show Status** writes the same line and shows where Agent Tower found the program.

If `claude` gets `CLAUDE_CODE_EFFORT_LEVEL` from the environment, the channel's environment, or `env` in a Claude Code settings file, every turn uses the effort that variable sets. The model list shows only that effort, with a label such as `Low (CLAUDE_CODE_EFFORT_LEVEL)`. The page does not send or save an effort you pick. Hover over the model button or the effort to see which variable sets it. Remove the variable to choose an effort on the page.

A Claude Code conversation can read the problems VS Code shows for your files through the `getDiagnostics` tool. The model sees it as `mcp__claude-vscode__getDiagnostics`, the same name it sees in Claude Code's panel. As with any MCP tool, Claude Code asks before a call in Manual mode: `Allow MCP tool getDiagnostics from claude-vscode?`. The VS Code window showing the conversation on its chat page answers the request. If no window shows the conversation within 8 seconds, the tool tells the model to open the conversation in a window that has the folder open. The call's row shows `Claude-vscode MCP · get diagnostics` and the requested file. It shows `No problems reported` or lists one row per problem with its line and column, severity, message, source and code, as in Claude Code's panel.

With `agentTower.chat.claude.usePythonEnvironment` on (the default), Agent Tower starts `claude` in the Python environment selected by the Python extension for the conversation's folder if it is a virtual or Conda environment. Agent Tower sets `VIRTUAL_ENV` and puts the environment's `bin` folder (`Scripts` on Windows) first on `PATH`, as in Claude Code's panel. Changes to the environment or the setting apply to conversations you start or reopen after the change. Agent Tower does not start the Python extension for this. It uses the selected environment once the extension starts on its own, for example when you open a Python file.

Agent Tower sets `CLAUDE_CODE_SESSION_NAME` to the conversation's title so Claude Code's record of the running session carries that name. Naming the session does not change the conversation's title. A new conversation takes the first line of its first message as its title before `claude` starts.

Before starting `claude`, Agent Tower checks folder trust as Claude Code's panel does. For an untrusted folder, VS Code shows Claude Code's `Trust this folder in Claude Code?` box. It says what Claude Code can read. Click **Trust folder** to start the conversation and save trust in Claude Code's `.claude.json`, for the repository root in a Git repository.

Click **Don’t trust** or close the box and no session starts. Above the message box, the page shows `This folder isn’t trusted, so Claude Code doesn’t start a session here.` with **Review trust**. Your message returns to the box. The window won't ask about that folder again until you click **Review trust** or reload the window. Unless Claude Code's `.claude.json` already trusts your home folder, Claude Code saves no answer for it and each new window asks again.

A supervisor or another conversation can open a conversation here with a message. The chat page asks about folder trust. While the page is open and the folder is untrusted in this window, the message waits in the message box and nothing starts. The sender learns it waits there because the folder is untrusted. As in Claude Code's panel, it stays there after you click **Trust folder**. Press Enter to send it. With no chat page open in any window, the message reaches the conversation. `claude` uses only your user settings, not `.claude/settings.json`, `.claude/settings.local.json` or `.mcp.json`. The page asks about trust when you open it.

Agent Tower checks trust when you reopen a conversation from the list, a supervisor resumes it, another conversation's message opens it, or you continue after the background conversation host restarts. If Claude Code saved trust, `claude` starts without asking and uses folder settings, including allow rules in `.claude/settings.local.json`. Trust in this window covers every conversation in the folder until reload. After a host restart, Agent Tower tells Claude Code again before `claude` starts.

A Claude Code conversation also shows what Claude Code's panel shows beside the chat:

| What you see | What it is |
| --- | --- |
| `+N −M` beside the message box's buttons | The lines the conversation's file tools (Edit, Write, MultiEdit, NotebookEdit) added and removed. Click it to open the changed files in a multi-file diff named `Changes: <title>`, each as it was before the conversation first changed it and as it is now. Changes made only by shell commands are left out. Once files change again, **Show Latest Changes** in the diff's title bar counts them again |
| A red clock beside the permission mode | The prompt cache has gone cold. Hover over it for how long the session has been idle and how many tokens the next message writes to the cache again. While the cache is warm, the model button's tooltip says how many minutes it has left |
| `/status`, `/sandbox`, `/skills`, `/plugin` | Claude Code's Status, Sandbox, Skills and Plugins dialogs, read from `claude`: its version, session, provider, model, MCP servers and settings errors; the sandbox's mode, fallback, excluded commands and restrictions; each skill's source, size and state; the installed, built-in and available plugins and the marketplaces. An available plugin shows how many times it was installed and links to its source; an installed one says why it could not be loaded, with a box of what you can do about it, what of it is not running, and the state of each of its MCP servers. Changes are made as in Claude Code's panel and written to Claude Code's own settings: install a plugin for you, for this project or locally, turn it on or off, or uninstall it (keeping or deleting its saved data); pick the sandbox's mode, allow or refuse the unsandboxed fallback, and exclude a command; set a skill to On, Name only, User only or Off; add a marketplace from a GitHub repository, a URL or a path, refresh one to get its latest list of plugins, or remove one after it names the installed plugins that go with it. A setting that is locked, or a change Claude Code refuses, says why. Agent Tower's work plan plugin can be turned off but not uninstalled, nor its marketplace removed, as either would delete your plans. When the running session cannot load the changed plugins, **Reload plugins** offers to try again or to restart Claude |
| `/hooks`, `/permissions`, `/memory` | Claude Code's Hooks, Permission rules and Memory dialogs, read from `claude` and changed as in Claude Code's panel. Hooks lists each event's hooks and where each comes from: add, edit or remove one in your user, project or local settings; a hook from a plugin, from managed settings or from the session can only be read. Permission rules lists the Allow, Ask and Deny rules by the settings file each comes from, and the folders Claude can work in: add a rule for this project (just you), all projects or this project (shared), or remove one. Memory turns auto-memory on or off and lists what Claude remembers about this project, where a memory can be read, edited or deleted. Its **Instructions** page, which `/instructions` also opens, opens a `CLAUDE.md` file in the editor; **Restart Claude** in the note that follows saves the file and restarts Claude, so the session reads what you wrote |
| `/tags`, `/output-style` | Claude Code's Tags and Output styles dialogs. Tags picks this session's spend tags, when Claude Code offers them. Output styles picks a style, or builds a custom one and saves it for this project or for you |
| **Update** and **Configure options** in a plugin's **⋯** menu | Updates the plugin, or edits the options it asks for. Turning off a plugin your team turned on asks whether to turn it off for you or for everyone |
| `/usage`, **View details** in Account & usage | Claude Code's Account and usage dialog for the conversation: how you are signed in and, as Claude Code reports them, your plan's limits or this session's cost, time, changed lines and usage by model |
| `/feedback`, `/bug` | Claude Code's Report a problem box, when Claude Code offers it. With a sign-in whose reports stay on this computer, such as Amazon Bedrock, it saves the report there and **Show folder** shows it |
| `/plan`, `/tasks`, `/workflows` | `/plan` turns plan mode on, then sends the words after it or shows the plan. `/tasks` and `/workflows` open the map of the session's background work; with nothing in the background, it shows this conversation alone |
| `/clear`, **Clear session** in the `/` menu | Starts a new session in this page's place, in the same folder and channel. The conversation you leave stays in the conversation list. While Claude is working or waiting for your answer, it asks first |
| `/mcp`, **MCP servers** in the `/` menu | Claude Code's MCP servers dialog, which starts `claude` when it is not running: the servers under a heading for each scope (Project, Local, User, claude.ai, Plugin), each with its state, and **Filter servers…** to find one. claude.ai connectors that never connected fold under **Show unused** when there is more than one. Click a server for its scope or where it comes from, its address, its error and its tools, and to **Reconnect**, **Disable**, **Enable** or **Remove** it (with `claude mcp remove`). A remote server that signs in has **Sign in**, which opens its sign-in page in your browser; the dialog waits for it, with **Check connection**, and in a remote window, where the browser may not reach the server's sign-in address, it offers a box to paste the address the browser ended on. **Sign out** forgets the sign-in. **Add server** adds a command, or a server's URL, for you in every project, for this project in `.mcp.json`, or for you in this project alone, with `claude mcp add`. The session that runs gets an added server, and drops a removed one, once it starts again |
| `/terminal`, **Open Claude in Terminal** in the `/` menu | Starts a new `claude` in a terminal at the bottom of the window, in the conversation's folder and with its channel. It is a session of its own, not this conversation |
| **Sign in to Claude Code** over the message box | Claude Code found no sign-in, or a turn ended for want of one. **Sign in** runs Claude Code's sign-in in a terminal |
| **Held message from another session** over the message box | A message from another session that Claude Code holds for your review. **Deliver** sends it to the conversation and **Deny** drops it. The two **Always deliver** answers stop holding such messages, in this session or in every session on this computer |
| **Session paused**, or an MCP server's form or link | Cards Claude Code asks you to answer in the conversation: switch models or edit your message and try again; fill in what an MCP server asks for, or open its link and continue |
| **Switch to bypass permissions?** | Asked when you choose Bypass permissions after Claude Code started in auto mode in its place |
| A **Code review** row | The findings of a ReportFindings call, most severe first, each with its file and line |
| **Diagnostics · Editor problems** on a row | The new problems VS Code reported after the conversation changed a file. Click **Found N new problems** to read them |
| **Make auto mode your default permission mode?** over the message box | Claude Code's offer, when it makes one. **Yes** switches the conversation to auto mode and makes auto mode the default in your user settings. After either answer the offer does not come back |
| A card with **Continue** and **Stop** | Auto mode runs on Claude Code's built-in classifier and asks whether to go on. **Stop** ends the turn |
| `Auto mode: …` on a call's row | The reason auto mode's classifier gave for refusing that call |

## What a Codex conversation shows

A Codex conversation also shows what Codex reports that has no counterpart in the other agents:

| What you see | What it is |
| --- | --- |
| A row named after what Codex did, such as `Code review`, `Pre tool use hook blocked`, `Auto-review approved` or `Codex switched from … to …` | Something of Codex's own. Click the row to read Codex's text and details. A row that changes, such as a review that starts and then ends, stays one row |
| `Codex’s plan` and the plan's title | The plan Codex proposes in plan mode, a row of the turn. Click its title to read the plan in a tab of its own. Under the message box, **Implement this plan?** asks whether to go ahead: press 1 to implement it, which also closes the plan's tab, or type what to do instead in its box |
| `Codex asks` | The questions in a reply. It starts open; answer a question in your next message |
| `Changed <n> files` with its counts | What the whole turn changed. Click it to see the diff, file by file |
| `Raw reasoning` | The model's own reasoning, when it gives one besides the summary under `Thinking`. Folded until you click it |
| `Warning`, in the warning colour | A warning Codex gives about this conversation, shown once |
| `Hook feedback: …` | What a hook told Codex to carry on with. Click it to read the whole text |
| A warning-coloured banner above the message box | What the hooks of the last turn warned about. It goes when you dismiss it or when the next turn starts. Its pulse button opens **Hook stats** |
| **Hook stats** | A turn's hook runs: how many ran, were blocked or failed, and each run with its event, where the hook is set up and what it said. Open it from the banner, or from **…** under the turn's reply |
| An image under an `imageGeneration` row | The image Codex generated. When Codex could not make it, the row says why |
| `Viewed an image` or `Viewed <n> images` above an open strip of side-by-side images | Click the row to fold or unfold the images Codex looked at since your last message; both actions use a short animation. While the turn runs and the row is open, each image fades in from its top-left corner once loaded, and the strip keeps the newest image in view until you scroll or click in it. When you reopen the conversation later, its images appear at once |
| `Working folder changed`, `Working folder missing` | The folder the conversation worked in is gone. Codex either goes on in this window's folder, or, when the window has no folder, waits for you to open one. Click a folder to copy it |
| `Agent Tower notice: …` | What Agent Tower told Codex, such as that a command the conversation left running has ended. A small grey line in the middle of the log; click it to read the notice as it came |
| `Scheduled wake-up` on a message | The message came from the wake-up the conversation set, not from you |
| A permission request with more answers than three | Codex's own answers, in its order. `Yes, and don't ask again for commands that start with …` adds a rule to Codex's settings. Keys 1 to 9 pick an answer |
| A todo list with a line under it | Codex's plan update; the line is its explanation |
| `Diff too large to preview`, `Contents deleted` or `No changes` under a file change's row | Why the change shows no lines: Codex sent no diff, deleted the file, or left it as it was |
| A button with the sub-agent's dot at the right of its row | Opens the sub-agent's own conversation in a tab of its own |
| A command whose row still has its running dot after the turn | A command Codex left running; its row gets the output when the command ends |
| The context ring | Hover over it for the window and where its size comes from (the `agentTower.chat.codex.contextWindow` setting, `model_context_window` in a config.toml, or Codex's default), where Codex compacts, this conversation's tokens, and how many times the work plan was added since the last compaction and how much of the context that takes; click it to compact the conversation, as Codex's own meter does. It is dimmed while a turn runs. Its outline shows from 15% of the window before the compaction point |
| The Agent map | Also lists the conversation's wake-up and goal, with Remove, Pause, Resume and Clear, and the `codex exec` runs it started. Under **Background processes** are the commands Codex still runs after their turn: on a card, **Stop all background terminals** stops every one of them, and **Stop** stops that one |
| No stop button with only background commands left | The stop button and Esc stop a turn. Commands Codex left running go on until you stop them in the Agent map |
| `/approve` | While automatic review has denied an action in this conversation: pick one to let Codex try it once more, still through automatic review. Nothing runs by itself |
| `Want fewer approval prompts?` | After your third approval by hand. **Approve for me** switches the conversation to that mode; **Keep manual approvals** hides the suggestion in every conversation |
| `Action required` | An MCP server asks you to open a page. **Open link** opens it in your browser, https pages only, and becomes **Continue**, which tells Codex you are done; **Not now** declines |
| The goal bar above the message box | The conversation's goal: `Pursuing goal`, `Paused goal`, `Goal stalled`, `Goal limited` or `Goal achieved`, its objective, and the time spent on it, or while a goal with a token budget runs, the tokens used of it. Its buttons clear, pause or resume the goal, and edit it, which asks for the objective with the current one filled in |
| `$` in the message box | A list of the skills Codex has on, each with where it comes from: Built-in, From a plugin, Project or Local file. A skill you pick is written as `$<name>` and goes with the message |
| **Plugins** in the **+** menu | The plugins Codex loads. Picking one writes `@<name>` and mentions the plugin in the message |
| `/status` | The conversation's ID, the context left and the account's rate limits with their reset times, as Codex's `/status` shows them. Rate limits are only there with a ChatGPT sign-in |
| `/feedback` | Codex's **Share feedback** dialog: a kind, the details and whether to include Codex's diagnostic logs. **Submit** asks once more, then sends the report and this conversation to OpenAI |
| `/settings`, `/mcp` | Open Codex Settings, and list Codex's MCP servers in an output channel |
| The `/` menu | Commands that do what an action of Claude Code's panel does are under that panel's sections, by its names: **Export session** under Session (**New session** and **Resume session** once you type), **Instructions** under Customize, **Status** and **View help docs** under Support. Codex's other commands are under **Codex**, as Codex names them; **Branch chat**, **MCP** and **Reasoning** still open their own lists |
| `/fast`, `/ultrafast`, **Speed** under the efforts in the model list | With a ChatGPT or Amazon Bedrock sign-in, the speeds Codex offers the model. With one fast speed the control is a switch; with several, it opens a menu of them. Picking one writes it to Codex's config.toml, and the open conversations use it from their next turn; picking it again goes back to standard speed |
| `/persistent` | Persistent mode, while Codex offers a model with the Persistent effort: the conversation moves to such a model, on that effort |
| The model button | Opens the model list, titled `Model` as in a Claude Code conversation: Codex's models by Codex's names (GPT-5.5 as `5.5`), and `Default` at the top while Codex offers its recommended set, which picking goes back to. Up and Down move through the list, Enter picks and Esc closes it. In the empty Agent Tower Chat view, when new conversations start with Codex, the button opens Codex's own model popup with its effort slider, where you can type the start of a model's label to move to it. If you choose the `Ultra` or `Persistent` effort for a model other than `Default`, `Consumes usage limits faster` shows under the efforts, or in the popup's header there, for 2 seconds. While Codex lists its models the button is a shimmering bar; if Codex could not list them, it says `Retry loading models` and a click asks again, in a conversation and in the empty Agent Tower Chat view |
| The efforts under the model list | `Effort (<level>)` and a step for each effort Codex offers the model, by Codex's names. Click a step, or the label for the next one. When the model offers the Persistent effort, the round button after the steps picks it; click it again to go back to the effort you had |
| **Experiments** in the model list | Codex's experimental models, after the others |
| A banner over the message box | The conversation's model is retiring. **Switch now** moves the conversation to the model Codex names in its place |
| `This content can’t be shown` over the message box | Codex stopped the turn for a cybersecurity request. **Give feedback** opens `/feedback`, **Learn more** OpenAI's page about it |
| `Chat ended as a precaution` in place of the message box | Codex ended the conversation as a precaution. **Start new chat** opens a new Codex conversation |
| A suggestion card | A connector or plugin Codex suggests, with why. Its button opens the page where you connect or install it; **Continue** tells Codex you did, **Not now** that you did not |
| **Usage & billing** in Codex Settings | With a ChatGPT sign-in, what each limit has left and when it resets, the plan with **View plans**, the credits, the usage resets with **Use reset**, and Codex's token counts. The charts and histories of ChatGPT's website are not here |

If `agentTower.chat.runInBackground` is on and every conversation on this machine belongs to one of Agent Tower's own chat pages, the background process handles supervisors' requests, sends notices and passes messages even with all windows closed. Otherwise VS Code windows do this. If another conversation sends a message to one that runs tools without asking, the message waits in the receiving conversation's message box for you to decide whether to send it. If no VS Code window shows the receiving conversation, a window opens its tab first. When the background process carries the message, that window must have the conversation's folder as its first folder. If no window can open the tab, the message is not delivered. See [Supervisor panel](supervisor.md#supervisors-in-the-background).

## Coming from OpenCode Agent Plus

In Agent Tower, your OpenCode and Claude Code conversations use the same chat page, with controls and rows where you see them in Claude Code's own panel. That's why your OpenCode conversation looks different from one in OpenCode Agent Plus. Some controls are in different places.

| In OpenCode Agent Plus | In Agent Tower |
| --- | --- |
| The selection chip under the message box shows the file and lines, such as `extension.js:12-20` | It shows `N lines selected`; hover over it for the file and lines |
| A sent message lists its attachments as `Image`, `Selection <file>:<lines>` or a file name | Each attachment is a card: an image with its thumbnail, a selection as `<file>#12-20` with the file's type, and a file you can click to open |
| The effort is a drop-down of its own beside the model | The model pill shows `<model> · <effort>`. Click it to open the model list, whose bottom row sets the effort: click a level, or click `Effort (<level>)` for the next one |
| The model list is as wide as the message box | The list is titled `Model` and lines up with the model pill; its filter works the same |
| The mode is a drop-down | The mode pill opens a menu titled `Mode`, with each mode's description and the current one checked. Shift+Tab in the message box moves to the next mode |
| A permission request names the file to edit | An edit request shows the whole change in the card. A path shows as the file's name with its folder in grey, without the conversation's folder |
| Each answered permission request leaves a line such as `Allowed once` | Answered requests leave no line: the tool's row shows what ran. A denied request keeps its line only when its call has no row of its own |
| An answered question shows the whole form | It shows only what you chose; **Show all options** and **Show only the answer** switch between the two |
| Hover over your message for **Rewind to here** and **Fork from here** | Hover over it for one **Fork or rewind** button, whose menu has **Fork session from here** and **Rewind to here**, while no turn runs. Each reply also has **Fork from here**, which forks the conversation with everything up to that reply |
| A rewind asks for confirmation in a VS Code dialog | It asks at the top of the chat page and quotes the message; a VS Code dialog asks only when the page cannot |
| Clicking a subagent's card in the Agent map scrolls to the call that started it | Clicking it opens the subagent's details. The card shows the subagent's latest step (`Working` before its first), how long it has run and its tokens, updated every second. The conversation's own card reads `Main agent · <model> · <tokens> tokens in context`. A background command's card still scrolls to its call |
| The copy of your current message pinned at the top folds to `agentTower.chat.foldedMessageLines` | It shows two lines; **Show more of the message** unfolds it to that height |
| A dot marks each line of a reply, with a line from the first dot to the last | Reply text has no dot, except a short one-line remark just before a tool call, which has a grey dot; a line joins only the tool calls, requests and remarks that follow one another |
| A date line sits above the first message of each day | There is none above the conversation's first message, only where the day changes |
| A finished edit row is folded, and unfolds into red and green lines in one column | It starts unfolded, and a change that deletes lines shows the two versions side by side |
| A compaction shows `Compacting the conversation…` | It shows `Compacting conversation` |
| A `Summary` row under the compaction line shows the summary | Click the compaction line itself |

## Choose how each program starts

`agentTower.chat.claude.channels` and `agentTower.chat.codex.channels` list the ways to start each program. Set `name` to the channel name and `program` to the program to start, or leave `program` empty to let Agent Tower find it. Use `args` for arguments that go before Agent Tower's own and `env` for environment variables. New conversations use the first channel in the list.

If you have more than one channel, the message box shows the conversation's channel and lets you pick another between turns. Switching channels restarts the program with the same conversation.

Once the conversation has messages, Claude Code refuses to switch to a channel that stores its conversations in a different folder (`CLAUDE_CONFIG_DIR`).

For example, this entry in `agentTower.chat.claude.channels` runs Claude Code on Amazon Bedrock:

```json
{ "name": "Bedrock", "env": { "CLAUDE_CODE_USE_BEDROCK": "1", "AWS_PROFILE": "my-profile", "AWS_REGION": "us-east-1" } }
```

Every Claude Code channel gets the variables set in the official Claude Code extension's `claudeCode.environmentVariables`, so the Bedrock variables you set there for the Claude Code panel work here too. As in that panel, only your user settings count (in a remote window, the remote machine's settings), not a workspace's `.vscode/settings.json`. In a remote window without the Claude Code extension the setting is not read, because VS Code would hand over your local machine's value; set the variables in a channel's `env` there. If a channel's `env` sets the same variable, the channel's value takes precedence.

## Sign in

**Sign In to Claude Code or Codex** asks you to choose an agent or channel wherever you have more than one choice. It runs the program's own sign-in (`claude auth login`, `codex login`) in a terminal with the channel's program, arguments and environment. The program stores your account in its usual location without sharing its tokens with Agent Tower.

## Connect OpenCode to a model provider

In a chat tab, open the model list under the message box and choose `Connect a provider…`, or run **Connect a Model Provider**. Agent Tower runs `opencode auth login` in a VS Code terminal, where you choose a provider and enter its credentials. In a Remote-SSH window, the terminal runs on the remote machine and OpenCode saves the credentials there.

When you close the terminal, OpenCode restarts and each chat tab reloads its model list. If any OpenCode turns are still running, you see `OpenCode will restart for the new provider when the OpenCode turns running in this window have ended.` A notification then tells you whether sign-in connected a provider, saved new credentials for a provider already connected, or saved nothing.

### Amazon Bedrock

OpenCode connects to Amazon Bedrock through the AWS credential chain. Bedrock models appear under the `amazon-bedrock` provider.

To configure Bedrock through Agent Tower, set your profile and Region in User settings, or in Remote settings in a Remote-SSH window. Agent Tower passes only the values you set.

| Setting or command | What OpenCode gets |
|---|---|
| `agentTower.chat.bedrock.profile` | `AWS_PROFILE` |
| `agentTower.chat.bedrock.region` | `AWS_REGION` |
| **Set Amazon Bedrock API Key** | `AWS_BEARER_TOKEN_BEDROCK` |

Agent Tower keeps the key in VS Code's secret storage on your computer. In a Remote-SSH window, Agent Tower reads the key from your computer and passes it to OpenCode on the remote machine. **Clear Amazon Bedrock API Key** removes the key. Changing the profile, Region or key restarts OpenCode once no OpenCode conversation is running a turn.

You can also configure Bedrock in `~/.config/opencode/opencode.json`. Add the example for your OpenCode version, replacing `<profile>` with your profile and `us-east-1` with your Region.

OpenCode 2:

```json
{
  "providers": {
    "amazon-bedrock": {
      "settings": {
        "profile": "<profile>",
        "region": "us-east-1"
      }
    }
  }
}
```

OpenCode 1:

```json
{
  "provider": {
    "amazon-bedrock": {
      "options": {
        "profile": "<profile>",
        "region": "us-east-1"
      }
    }
  }
}
```

You can also set variables in the environment VS Code starts with. Use `AWS_PROFILE` and `AWS_REGION` for your profile and Region, `AWS_BEARER_TOKEN_BEDROCK` for a Bedrock API key, or `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` for access keys.

OpenCode reads its environment only when it starts. If `agentTower.chat.runInBackground` is off, OpenCode runs in the VS Code window. Reload the window to restart OpenCode. With the setting on (the default), OpenCode runs in Agent Tower's background process, which all VS Code windows on the machine share. Reloading a window does not restart the background process.

Each time a window opens or reloads and connects to the background process, Agent Tower compares values in the window's environment with the values OpenCode started with. It checks variables whose names start with `AWS_` or end in `_API_KEY`, as well as `OPENCODE_CONFIG`, `OPENCODE_CONFIG_DIR` and `OPENCODE_CONFIG_CONTENT`. Values you set with `agentTower.chat.bedrock.profile`, `agentTower.chat.bedrock.region` or the Bedrock API key command override the corresponding environment variables.

If a value differs, for example because you started VS Code again with a different `AWS_PROFILE`, Agent Tower lets any running OpenCode turns finish and stops OpenCode when no turn is running. The next message in an OpenCode conversation starts OpenCode with that window's environment. Run **Stop Background Conversations** to stop the background process and all its conversations immediately, including OpenCode conversations. Reopen the conversation to start OpenCode with the new environment.

### Other providers

Run **Connect a Model Provider**, or run `opencode auth login` on the machine where OpenCode runs. Agent Tower's profile, Region and key settings apply only to Amazon Bedrock.

To add environment variables to the OpenCode process that Agent Tower starts, set `agentTower.chat.opencode.environment` in User or Remote settings, for example `{ "OPENAI_BASE_URL": "https://…" }`. You cannot set it in Workspace settings. The Bedrock profile, Region and stored key take precedence over `AWS_PROFILE`, `AWS_REGION` and `AWS_BEARER_TOKEN_BEDROCK` set there. Permission rules you set there in `OPENCODE_CONFIG_CONTENT` replace Agent Tower's permission rules.

### Check the connection

Run **Test OpenCode Connection** to count the models OpenCode lists. For example, you might see `OpenCode 2.4.1 is connected: 120 models, 40 of them on Amazon Bedrock.` Until you open a conversation, you see `OpenCode <version> is installed. Its models show up once you open a conversation.`

If OpenCode lists no Bedrock models, you see `OpenCode <version> lists N models, none on Amazon Bedrock.` If Bedrock refuses your credentials, you see `Amazon Bedrock refused the credentials: <error>`. Both messages have a **How to fix** button that lists the ways to set up Bedrock credentials.

## Settings

If you used Claude Code Plus, Agent Tower copies your changed user settings to their chat page equivalents when it next starts: for example, `claudeCodePlus.show.timestamps` becomes `agentTower.chat.timestamps`, and `claudeCodePlus.show.toc` becomes `agentTower.chat.conversationNavigation`. Each setting is copied only once and only if you haven't set its chat page equivalent yourself, so later resets stay in place. Claude Code Plus keeps its own values. The settings of the Codex extension Agent Tower replaces (`codexPlus.*`) are copied the same way, such as `codexPlus.skillsListBudget` to `agentTower.chat.codex.skillsListBudget`. After that, setting the budget back to 0 or removing a name from `agentTower.chat.codex.disabledSkills` also removes what that extension wrote to Codex's `config.toml`.

Agent Tower copies your changed OpenCode Agent Plus settings (`opencodeAgentPlus.*`) the same way, to settings of the same name under `agentTower.chat`: for example, `opencodeAgentPlus.bedrock.profile` becomes `agentTower.chat.bedrock.profile`. It skips `opencodeAgentPlus.loadRestoredTabs` because it has no matching setting, and copies `opencodeAgentPlus.model` only if it names an OpenCode model, skipping `claude/...` and `codex/...` values. With `agentTower.chat.engine` set to `auto` and an OpenCode model in `agentTower.chat.model`, New Conversation starts OpenCode.

In a Remote - SSH window, Agent Tower copies the OpenCode Agent Plus values for five machine settings (`opencode.path`, `opencode.askPermissions`, `opencode.environment`, `bedrock.profile` and `bedrock.region`) from VS Code's Remote settings to the matching `agentTower.chat` settings on that machine, once per machine; it copies values from your local user settings only in a local window. If more than one extension sets a shared chat setting such as the plan bar (`agentTower.chat.planBar`), Agent Tower uses the first value it finds in this order: Claude Code Plus, Codex Plus, OpenCode Agent Plus.

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.engine` | `auto` | The agent of new conversations, `auto`, `opencode`, `claude` or `codex`, when `agentTower.chat.model` names no Claude Code or Codex model; at `auto` an OpenCode model there picks OpenCode. `auto` is the first of Claude Code, Codex and OpenCode whose program is found |
| `agentTower.chat.model` | empty | The model of new conversations, as `provider/model`: `claude/<model>` for Claude Code, such as `claude/sonnet`, `codex/<model>` for Codex, and any other for OpenCode. A conversation you start with a different agent from the model's uses that agent's default model. Empty, a new OpenCode conversation asks you for a model at its first message, and Claude Code and Codex use their own default |
| `agentTower.chat.claude.channels` | `[{"name": "Claude Code"}]` | The ways to start Claude Code: [Choose how each program starts](#choose-how-each-program-starts) |
| `agentTower.chat.rememberModelPerConversation` | `true` | Keeps a model you pick in a Claude Code conversation for that conversation, used when it opens again. Off, the pick is saved as Claude Code's default model in its user settings instead |
| `agentTower.chat.rememberEffortPerConversation` | `true` | Keeps an effort you pick in a Claude Code conversation for that conversation, used when it opens again. Off, the pick is saved as Claude Code's default effort in its user settings instead, except Max, which Claude Code does not keep |
| `agentTower.chat.claude.initialPermissionMode` | empty (last used) | The permission mode new Claude Code conversations start in: `manual` (or `default`), `acceptEdits`, `plan` or `bypassPermissions`; empty, the mode you picked last, except Plan and Bypass permissions, and until you pick one, Claude Code's own default, usually Auto. Bypass permissions needs `agentTower.chat.claude.allowDangerouslySkipPermissions`, without which a conversation starts in `manual` |
| `agentTower.chat.claude.allowDangerouslySkipPermissions` | `false` | Lets Claude Code conversations use Bypass permissions, in which Claude runs even dangerous commands without asking. Off, the mode menu leaves it out. Use it only in a sandbox with no internet access |
| `agentTower.chat.claude.processWrapper` | empty | A program that starts Claude Code instead, such as one that runs it in a container: a channel that names no program starts it, with the claude program it would have started as its first argument. Empty, Claude Code's own `claudeCode.claudeProcessWrapper` is used, except in a remote window without Claude Code's extension. User or remote settings only |
| `agentTower.chat.claude.disableLoginPrompt` | `false` | Never shows the card that asks you to sign in to Claude Code, for when it signs in another way, such as through a cloud provider. Not set, Claude Code's own `claudeCode.disableLoginPrompt` is used |
| `agentTower.chat.claude.usePythonEnvironment` | `true` | Starts Claude Code conversations in the virtual or Conda environment the Python extension has selected for their folder, as Claude Code's own panel does. Applies to conversations that start or open again afterwards |
| `agentTower.chat.codex.channels` | `[{"name": "Codex"}]` | The ways to start Codex: [Choose how each program starts](#choose-how-each-program-starts) |
| `agentTower.chat.codex.contextWindow` | `{}` | A context window for each model listed, as `1.05M`, `512K` or a number, which Codex uses instead of its default. For OpenAI's GPT-5.5 to GPT-6.2 models the value is the published window, up to 1.05M, less up to 128K of output |
| `agentTower.chat.codex.skillsListBudget` | `0` | The tokens Codex may spend on its list of skills each turn, up to 10,000, written into Codex's `config.toml` as `skills.max_context_tokens`. 0 leaves Codex's own setting |
| `agentTower.chat.codex.disabledSkills` | `[]` | Skills Codex leaves out of its list and does not run, each written into Codex's `config.toml` as a `[[skills.config]]` entry, named as `Plugin-name:skill-name` for a plugin's skill |
| `agentTower.chat.codex.followUpQueueMode` | `queue` | Follow-up behavior: a message sent while a Codex turn runs waits in Codex's queue (`queue`) or joins the turn (`steer`, and `interrupt`, which Codex's own page reads as `steer`); Ctrl+Enter, or Ctrl+Shift+Enter while Ctrl+Enter sends, does the other one |
| `agentTower.chat.codex.composerEnterBehavior` | `enter` | What Enter does in a Codex conversation's message box: `enter`, Enter sends; `cmdIfMultiline`, Enter sends one line and Ctrl+Enter (Cmd+Enter on macOS) a message of several; `cmdAlways`, Ctrl+Enter sends. Until set, Codex conversations follow `agentTower.chat.useCtrlEnterToSend` |
| `agentTower.chat.codex.commentCodeLens` | `true` | Shows **Implement with Codex** above each TODO comment in a file while Codex's program is found; it starts a Codex conversation in the sidebar that implements the comment |
| `agentTower.chat.codex.conversationDetailMode` | `STEPS_COMMANDS` | How much turn detail a Codex conversation's log shows, as Codex's own setting of that name: `STEPS_COMMANDS` opens a command's card and a file change's diff; `STEPS_PROSE`, the everyday mode, opens neither, draws no turn's change card, breaks a reply's long code lines, leaves out Work locally over the message box, and heads a command's approval request Ask permission (its reason without the command under it, no rule for similar commands); `STEPS_EXECUTION` is drawn as `STEPS_COMMANDS`. Open conversations are drawn again when it changes |
| `agentTower.chat.codex.reviewDelivery` | `inline` | Where `/review` runs: in the current conversation when Codex can (`inline`) or in a review conversation of its own (`detached`) |
| `agentTower.chat.openCodeModels` | `auto` | Whether model lists include OpenCode's own free models, which run on opencode.ai: `auto` while no other provider is connected, `show` always, `hide` never, which also turns off OpenCode's own provider |
| `agentTower.chat.autosave` | `true` | Saves edited files before a message is sent or you allow a permission request, so that the agent works with the text you see |
| `agentTower.chat.attachOpenFile` | `true` | Sends a reference to the file open in the editor with your messages. In a Codex conversation it is the IDE context: off, neither the file nor your open tabs go; the lines you select still do, named by their file |
| `agentTower.chat.attachSelection` | `true` | Sends your editor selection with each message. Off, add it with Alt+K. With this and `agentTower.chat.attachOpenFile` both off, no pill shows under the message box. A Codex page has no pill: the selection goes in its IDE context, with both settings off nothing does and the IDE context button shows off, and Alt+K or the editor's **Add to Codex Chat** adds a selection. In a Codex chat tab the IDE context names only your open tabs, as Codex's own tab does; in the sidebar it has the file and the selection too |
| `agentTower.chat.useCtrlEnterToSend` | `false` | Sends with Ctrl+Enter (Cmd+Enter on macOS), and Enter starts a new line |
| `agentTower.chat.contextUsageThreshold` | `0` | The context meter shows once more than this percentage of the context window is in use; `0` shows it from the first reply |
| `agentTower.chat.escapeStops` | `true` | Esc stops the turn while the agent works. Off, only the Stop button stops it. Either way, Esc closes menus and boxes, and declines a permission request or question waiting for an answer |
| `agentTower.chat.hideOnboarding` | `false` | Hides Learn Claude Code, the checklist of things to try on a new Claude Code conversation's page |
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
| `agentTower.chat.backgroundSessions` | `true` | Lists the `claude --bg` sessions and `claude -p` workers a Claude Code conversation started in its agent map and counts them on the background pill |
| `agentTower.chat.lockEditorGroups` | `true` | Opens a new chat tab in an editor group of its own and locks that group: [Open a conversation](#open-a-conversation) |
| `agentTower.chat.openSessionsInActiveGroup` | `false` | Opens a conversation you pick in a list in the editor group you are in: [Open a conversation](#open-a-conversation) |
| `agentTower.chat.scrollToBottomOnSend` | `true` | Scrolls the chat page to its end when you send a message. Off, the page stays where you are reading |
| `agentTower.chat.spinnerVerbs` | `{"mode": "append", "verbs": []}` | The words the working line starts with, one for each turn. `append` adds yours to the built-in "Working" (in a Claude Code conversation, to Claude Code's own words), `replace` shows only yours. With none listed, a Claude Code conversation uses `spinnerVerbs` from Claude Code's user settings |
| `agentTower.chat.chime` | `true` | Plays a short sound when a turn finishes or stops for you. A turn that a scheduled prompt or another conversation's message started, or whose reply after its last tool call is only a quiet reply (a dash or `[[quiet]]`, which the page hides), finishes without one. The note button in the toolbar sets it |
| `agentTower.chat.chimeButton` | `true` | Shows the note button in the same places as the information button. The two note buttons turn the same chimes on and off by changing `agentTower.chat.chime` |
| `agentTower.chat.reopenDroppedTabs` | `true` | Reopens the chat tabs VS Code did not restore when the window opened again, as [Open a conversation](#open-a-conversation) describes, and says in the status bar how many. Off, they stay closed |
| `agentTower.chat.promptSuggestions` | `true` | In a Claude Code conversation, the message Claude Code expects you to send next shows in the empty message box after it replies; Tab takes it. Suggestions add a little to your usage, and Claude Code makes none with some providers |
| `agentTower.chat.enableNewConversationShortcut` | `false` | Ctrl+N (Cmd+N on macOS) in a chat tab or the Agent Tower Chat view starts a conversation with the agent shown there, but for Codex's. Off, the default as on Claude Code's panel, the key is VS Code's New File there too |
| `agentTower.chat.reopenClosedSessionShortcut` | `true` | Ctrl+Shift+T (Cmd+Shift+T on macOS) reopens the conversation closed last. Off, the key is VS Code's Reopen Closed Editor |
| `agentTower.chat.runInBackground` | `true` | Runs OpenCode, Claude Code and Codex conversations in a background process, so that they go on when the window reloads or closes: [Conversations in the background](#conversations-in-the-background) |
| `agentTower.chat.planBar` | `true` | Shows the [plan bar](plan-bar.md) above the message box |
| `agentTower.chat.conversationLinks` | `true` | Turns another conversation's title or session ID in a reply into a link that opens it |
| `agentTower.chat.replyImages` | `true` | Draws the images a reply gives by an absolute path, a `file://` address or a `data:` URL, and tells the agent how to give one. Off, an image shows as its text and path |
| `agentTower.chat.supervisorBadgeLanguage` | `auto` | The language of the words that say who a message came from (`Relayed by` under a message a supervisor passed on for you, and what a sender is beside its name), and of the notice shown when a supervisor changes a conversation's model: VS Code's display language, `chinese` or `english` |
| `agentTower.chat.opencode.path` | empty | The `opencode` program. Empty, Agent Tower looks on PATH and in the folders OpenCode's installers use |
| `agentTower.chat.opencode.askPermissions` | `true` | Asks before OpenCode edits files, runs commands, fetches web pages, or reads or writes files outside the project, in place of your OpenCode configuration's permission rules for those actions |
| `agentTower.chat.opencode.environment` | `{}` | Environment variables for OpenCode. A change restarts it once no conversation is running a turn |
| `agentTower.chat.bedrock.profile` | empty | The AWS profile OpenCode uses for Amazon Bedrock, as `AWS_PROFILE` |
| `agentTower.chat.bedrock.region` | empty | The AWS Region OpenCode uses for Amazon Bedrock, as `AWS_REGION` |
| `agentTower.chat.todoList` | `true` | Turns on OpenCode 2's todo list tool; the model's todo list then shows in the conversation. A change restarts OpenCode once no conversation is running a turn |
| `agentTower.chat.workPlan` | `true` | Keeps a [work plan](work-plan.md) in each Claude Code and Codex conversation and each OpenCode 2 conversation. Applies only in the Custom [token mode](token-costs.md) |
| `agentTower.chat.workPlanOfferMinTurns` | `3` | How many messages you must have sent before a conversation without a work plan is offered one |
| `agentTower.chat.workPlanOfferMinToolCalls` | `25` | How many tool calls one turn must make before that offer |
| `agentTower.chat.workPlanQuietWhenReplyMatches` | empty | A regular expression (Python syntax): when the latest reply matches it, the work plan's reminders around a compaction stay silent |
| `agentTower.chat.conversationBrief` | `true` | Has the model of a Claude Code, Codex or OpenCode conversation keep its [brief](conversations-panel.md#see-where-a-conversation-stands). Applies only in the Custom token mode |
| `agentTower.chat.tellOpenCodeYourTimeZone` | `true` | Tells OpenCode's model your time zone when it differs from that of the machine OpenCode runs on. Applies only in the Custom token mode |
| `agentTower.chat.tellClaudeYourTimeZone` | `true` | Tells Claude Code your time zone when it differs from that of the machine Claude Code runs on. Applies only in the Custom token mode |

When you edit Claude Code's own `.claude/settings.json` or `.claude/settings.local.json`, VS Code checks it against [SchemaStore's schema for Claude Code settings](https://www.schemastore.org/claude-code-settings.json) and suggests its keys.

## Commands

In the Command Palette, you see `Agent Tower: ` before each command title, as in **Agent Tower: New OpenCode Conversation**.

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
| **New Chat in ChatGPT Sidebar** (also Ctrl+N, Cmd+N on macOS, in the message box of a Codex chat tab) | Starts a Codex conversation in the sidebar; the tab stays as it is. In a Codex tab outside its message box, and in the sidebar showing a Codex conversation, Ctrl+N is VS Code's |
| **Open Codex** | Starts a Codex conversation where `agentTower.chat.tabBarButton` says: in the sidebar with `sidebar`, else in a tab |
| **Open Codex Sidebar** (the button with the Codex mark in an editor's title bar, with `agentTower.chat.tabBarButton` set to `sidebar`) | Shows the sidebar with its Codex conversation, or starts one there |
| **Add File to Codex Chat** (a file tab's right-click menu, while the chat page you used last is a Codex conversation's) | Adds the whole file to that chat page's message box, as Codex's own command of that name does; Codex's page shows it as a card |
| **Implement with Codex** (the link above a TODO comment) | Starts a Codex conversation in the sidebar and asks it to implement the comment and remove it |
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
| **Ask Side Question About Reply Text** | In a Claude Code conversation, opens the side question box above the message box with the words selected in a reply quoted in it |
| **Archive Conversation** | Archives the conversation of the active chat tab, as Archive on its row in the session list does; the tab stays open. A Codex conversation is archived once you confirm, and a turn it is running is stopped first |
| **Set Goal...** | Gives the Codex conversation in the active chat tab a goal to work toward on its own |
| **Pause Goal** | Pauses the goal of the Codex conversation in the active chat tab, or of the row it is chosen on |
| **Resume Goal** | Lets Codex work toward that goal again |
| **Clear Goal** | Removes that goal |
| **Install the Work Plan Plugin into Codex** | Installs Agent Tower's work plan plugin into Codex |
| **Stop Loading the Work Plan Plugin in Codex** | Has Codex stop loading that plugin, which stays installed |
| **Trust the Work Plan Hooks in Codex** | Trusts the plugin's hooks after showing which ones |
| **Install the Work Plan Plugin into Claude Code** | Installs Agent Tower's work plan plugin into Claude Code, or has Claude Code load it again |
| **Stop Loading the Work Plan Plugin in Claude Code** | Has Claude Code stop loading that plugin, after asking; the plans stay |
| **Choose Model for New Conversations** | Sets `agentTower.chat.model` from the models of every agent |
| **Connect a Model Provider** | Runs OpenCode's sign-in, `opencode auth login`, in a terminal |
| **Sign In to Claude Code or Codex** | [Sign in](#sign-in) |
| **Codex Settings** | Opens Codex's own settings in a tab: config.toml, Codex instructions (AGENTS.md) and memories, MCP servers, hooks, plugins and, with a ChatGPT sign-in, Usage & billing. A change is written to Codex's own configuration, so it also holds in Codex's panel and terminal |
| **Open Codex config.toml** | Opens Codex's config.toml in the editor, creating it empty when it does not exist |
| **Log Out of Codex** | Signs Codex out of its account after asking **Log out?** |
| **Cycle Codex Speed** | Switches Codex to its next speed: Standard, then each speed the model offers, such as Fast and Ultrafast, then Standard again. Only with a ChatGPT or Amazon Bedrock sign-in |
| **Test OpenCode Connection** | Reports how many models OpenCode lists, and how many of them are on Amazon Bedrock |
| **Download OpenCode 2.4.1** | Downloads OpenCode 2.4.1 from OpenCode's GitHub releases |
| **Set Amazon Bedrock API Key**, **Clear Amazon Bedrock API Key** | Stores a Bedrock API key for OpenCode in VS Code's secret storage, or removes it |
| **Download Python for Work Plans** | On Windows, downloads Python from python.org for the work plans of OpenCode, Claude Code and Codex conversations; on Linux and macOS, where python.org has no such build, says to install Python 3 |
| **Look for Python Again for Work Plans** | Looks again for the Python that the work plans of OpenCode, Claude Code and Codex conversations run on, after you install one |
| **Open Claude Code in Terminal** | Starts a new `claude` in a terminal beside the editor, with the channel you pick when there are several |
| **Show MCP Servers** | Shows the output of `opencode mcp list`, or, when the chat tab in front is a Codex conversation, Codex's MCP servers and their state |
| **Show Logs** | Opens the **Agent Tower Chat** output channel, with what the conversation host and the agents' programs logged since it was last shown, their error output among it |
| **Stop Background Conversations** | Stops the conversations running in the background, after asking: [Conversations in the background](#conversations-in-the-background) |
| **Restart Background Host** | Restarts the background process with the newest Agent Tower installed, while OpenCode keeps running: [Conversations in the background](#conversations-in-the-background) |
| **Toggle Focus View** | Turns `agentTower.chat.focusView` on or off |
| **Focus the Message Box**, **Back to the Editor** | Moves between the editor and the message box of the chat tab you used last |
| **Go to Next Prompt**, **Go to Previous Prompt** (Ctrl+Alt+Down and Ctrl+Alt+Up, Cmd+Alt on macOS, in a chat tab or the Agent Tower Chat view) | Goes to your next or previous message in the conversation, as the arrows beside the conversation do. After your last message, Go to Next Prompt scrolls to the end of the conversation |
| **Focus Last Message** | Puts the keyboard's focus on the last message of the chat tab in front, for a screen reader to read it |
| **Insert @-Mention Reference**, **Add to Conversation** | Inserts a reference to the file in the editor, with the lines you selected (the whole file with nothing selected), in the message box of the chat tab you used last. **Add to Conversation** in the editor's right-click menu does the same, unless the chat page you used last is a Codex conversation's; in the right-click menus of the Explorer and the Source Control view it does the same for the files you right-click |
| **Add to Codex Chat** (the editor's right-click menu, while the chat page you used last is a Codex conversation's) | Adds the lines you selected, or the line the cursor is on, to that chat page's message box, as Codex's own command of that name does; Codex's page shows them as a card |
| **Fix with Agent Tower** | Puts "Fix this problem in" and the file's lines in the message box of the chat tab you used last, and the problem in a card above the box that you can remove before sending. On a failed test in the Test Results or the editor, puts "Fix this test failure in" and the test's lines in the box, and the failure with what was expected and given in a card. A conversation that takes no text files gets all of it in the message box |
| **Agent Tower: Add Cell to Chat** | In a notebook cell's title bar: puts a reference to the notebook in the message box, and the cell's source, where it is and what it printed in a card above the box that you can remove before sending; for a cell that failed, asks to fix it. A conversation that takes no text files gets the cell in the message box |
| **Resolve Merge Conflicts** | In the title bar of a file with merge conflicts, and on the Merge Changes group of the Source Control view: asks the agent to resolve the conflicts in those files. Finish or close an open merge editor first |
| **Allow Once**, **Allow in This Project**, **Deny** | In the diff an OpenCode or Codex permission request opens for a file edit, answers that request |
| **Accept Proposed Changes**, **Reject Proposed Changes** | In the diff a Claude Code permission request opens for a file edit, allows or denies that request, as Yes and No on its card do |
| **Review Session Changes** | Opens the changes of the Claude Code conversation in the active chat tab, as its `+N −M` does |
| **Show Latest Changes** | In the title bar of a Claude Code conversation's changes, opens them again as they are now |
| **Accept Change at Cursor**, **Reject Change at Cursor** | In the diff of a Claude Code request to edit a file, keeps the change at the cursor or puts the file's lines back in its place |

## Limits

### OpenCode

- With OpenCode 2, you can stop one subagent from its details in the Agent map with **Stop agent**, and stopping the turn leaves its subagents running. With OpenCode 1, a subagent stops only with its turn.
- With OpenCode 1, a conversation has no work plan or plan bar, conversation brief, time-zone note, subagent progress, todo list, notices while OpenCode retries a request, messages to and from other conversations, supervising or skill search, and you cannot rename it, rewind it (take the conversation and the files it changed back to before one of your messages) or fork it from a message; Agent Tower tells you once that the work plan needs OpenCode 2.
- The work plan also needs Python 3.7 or later on the machine where OpenCode runs.
- Agent Tower can list OpenCode conversations starting with OpenCode 1.19.6. Starting with OpenCode 2.4.1, the model can ask you questions, which appear as forms. If your version is too old for a feature you need, update OpenCode.
- **Download OpenCode 2.4.1** downloads only that version and is available only for macOS, Linux and Windows on x64 or arm64.
- OpenCode marks its rewind interface as experimental, so rewinding a conversation may stop working after an OpenCode update. The confirmation says "Rewinding is experimental in OpenCode."
- If you close the window while a rewind waits for your confirmation, the rewind OpenCode has staged stays pending in OpenCode; Agent Tower does not clear it.
- On Windows, start OpenCode's terminal interface with the project folder's full path on the command line. Without the full path, a chat tab opens the conversation even while the terminal interface has it open.
- On Windows, conversations started by `opencode run` appear in the **Conversations** sidebar even when `agentTower.sessions.hideBackground` is on. On Linux and macOS, that setting hides them along with other [background runs](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations).
- With OpenCode 2, connecting Amazon Bedrock adds OpenCode's full Bedrock catalog to the model list, including models your account or Region cannot call. Choose one you have access to in your selected Region.

### Reopening an OpenCode conversation

Agent Tower reads a conversation back from OpenCode when you reopen it after using **Stop Background Conversations**. It also reads it back when you reopen it after the background process closed it because it was idle and no window had shown it for 30 minutes. With `agentTower.chat.runInBackground` off, this happens each time you reopen the conversation or reload the window (see [Conversations in the background](#conversations-in-the-background)). In these cases, the page shows fewer details:

- Each reply's figures omit effort.
- Permission requests you already answered no longer appear.
- Each subagent call shows its prompt and result but omits the subagent's status line and steps.
- A turn OpenCode started on its own appears as part of the preceding turn. There is no notice, and the two turns share one figures line.

If OpenCode's export of the conversation fails or takes longer than 5 seconds, every message shows the time you reopened the conversation, and reply figures omit context and cost. If the background process still has the conversation open, you can close and reopen its tab and still see all the details, including the separate turns.

### macOS and Windows

- On macOS and Windows, the Agent map omits commands a conversation left running detached with `nohup` or `setsid`. It lists a `claude -p` worker a Claude Code conversation started only when the Bash command that started it shows the worker's session ID, as `--session-id` or `--resume` in the command or as `session_id` in its JSON output. On Windows, **Stop** on the worker's card ends the worker and the processes it started. The background pill in the row under the message box does not count the processes the Agent map omits, you must stop them from a terminal, and a Codex conversation is not told when one of them ends. On macOS, Linux and Windows, Agent Tower lists work the agent itself keeps running in the background and lets you stop it, including Claude Code's background tasks and commands Codex still runs after a turn.
- On Windows, OpenCode and Claude Code do not receive the time zone note described in [Token costs](token-costs.md#what-each-feature-adds). The agent knows only the time on the machine it runs on. Tell the agent your time zone in a message if it matters.

## See also

- [Conversations sidebar](conversations.md)
- [Settings and commands](settings.md)
- [Known limits](known-limits.md#restricted-mode)
