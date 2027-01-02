# Chat pages

You can start and reopen conversations with Claude Code, Codex, Antigravity and OpenCode on the same Agent Tower chat page.

Claude Code uses `claude`, which loads its settings, instructions files, hooks, skills and plugins as it does in Claude Code's panel. Codex runs through `codex app-server`, which uses Codex's own `config.toml` and `AGENTS.md`. Google's Antigravity runs through `agy acp`, its CLI's built-in Agent Client Protocol (ACP) server for editors. You can choose any model `agy` offers for the Google account or Gemini API key you sign in with. OpenCode runs as `opencode acp` with models from the providers you connect to OpenCode.

For where Agent Tower finds each program and how to sign in, see [Claude Code](claude.md), [Codex](codex.md), [Antigravity](antigravity-setup.md) and [OpenCode](opencode.md).

Some commands, menu items and headings keep the names Claude Code's panel gives them, such as **New Session**, **Session History**, **Recent sessions** and **Mark Session as Unread**: a session there is what this handbook calls a conversation.

![An OpenCode conversation in an editor tab; just above the message box, Agent Tower's plan bar shows its work plan](../images/shots/chat-tab.png)

## Start a conversation

**New Conversation** in the Command Palette opens a tab with the agent shown on the **New** bar at the top of the **Conversations** sidebar. To pick another agent, click the button with the agent's logo (tooltip: `Choose the agent of a new conversation`). Your choice applies in all VS Code windows, including those already open, and stays selected after a reload. Click **New in tab** to start a conversation in an editor tab or **New in sidebar** to start one in the **Agent Tower Chat** view.

Until you pick an agent, the bar uses `agentTower.chat.engine`. The default, `auto`, uses the first agent whose program Agent Tower finds on your machine: Claude Code, then Codex, then Antigravity, then OpenCode. OpenCode is the fallback when Agent Tower finds none of the four programs. Setting `agentTower.chat.engine` to `claude`, `codex`, `antigravity` or `opencode` switches the bar to that agent. Switching back to `auto` keeps the current selection. The bar skips an agent you turn off in `agentTower.sessions.newConversationAgents`, and one whose program Agent Tower can't find; see [Choose which agents are offered](conversations.md#choose-which-agents-are-offered).

On the **New** bar, an agent's letter in white on a grey square means Agent Tower couldn't find that agent's program on your machine. If you try to start a conversation with that agent, a dialog says `<Agent> is not installed.` and shows the install command. **Install <Agent>** (for OpenCode, **Download OpenCode**) runs the command in a VS Code terminal named `Install <Agent>`.

If you install it yourself, click **Installed, Check Again**. Agent Tower checks for the program again and starts the new conversation if it finds it. **How to Install** opens the agent's section of [Install the agents](install-agents.md#let-agent-tower-install-it). If the program is installed but still not found, see [If Agent Tower still can't find it](install-agents.md#if-agent-tower-still-cant-find-it).

Other ways to start a conversation use the same agent:

- **+** (**New Session**) in the **Conversations** title bar, **Open in New Window** and **Open in Primary Editor**
- **New Conversation in the Sidebar** and **+** in the **Agent Tower Chat** title bar, which open the conversation in that view. **+** on the view's page for a new Claude Code or Codex conversation keeps that page and puts the cursor in its message box. Each page behaves like its agent's own extension: Claude Code clears the message box, and Codex keeps what you typed
- The new-conversation page in the empty **Agent Tower Chat** view
- With no chat tab open, **Open** in the editor title bar, **Insert @-Mention Reference** and **Add to Conversation**

**New Conversation with the Agent Shown** uses the agent of the conversation in front, or else the agent on the bar.

Each agent's new conversations start with the model and effort of its own two settings, or the ones you used last: see [Model and effort of new conversations](#model-and-effort-of-new-conversations).

![The New bar at the top of the Conversations sidebar](../images/shots/new-conversation.png)

With `agentTower.chat.commentCodeLens` at its default value of `codex`, you see **Implement with Codex**. Set it to `claude` for **Implement with Claude Code** or `opencode` for **Implement with OpenCode**. The link appears only in a trusted workspace, and only if the selected agent is installed on your machine.

In a file on disk, you see the link above each TODO comment, regardless of the file's language or length. A `//`, `#`, or `--` line comment or a `/* */` block comment qualifies if its text starts with `TODO`, including `TODO:` and `TODO-`, in any letter case. Text inside quoted strings does not count. With `off`, no link appears and Agent Tower does not read files to look for TODO comments.

Select the link to start a new conversation with that agent in **Agent Tower Chat** in the sidebar. The agent works in the workspace folder that contains the file, and the first message names the file and the line containing the comment. It asks the agent to implement the code the comment describes, replace the comment with the implementation, and remove the comment when done.

This is the same request the Codex extension sends from its own **Implement with Codex** link. If no workspace folder contains the file, no conversation starts. Agent Tower's output channel reports that it found no project root for the file.

### Model and effort of new conversations

Each agent has separate model and effort settings for new conversations. Both are empty by default. Leave the model setting empty to start with the model you used last. Leave the effort setting empty to start with the effort you used last with that model. This matches the behavior of each agent's own extension. Set either value to use it for every new conversation with that agent. Neither setting selects an agent on the **New** bar.

Use the model ID the agent lists, without the agent prefix you see in Agent Tower's model list. For effort, use a level the model offers.

For Claude Code, set `agentTower.chat.claudeNewConversationModel` to an alias such as `sonnet` or `opus`, or to a full model ID. Set `agentTower.chat.claudeNewConversationEffort` to `low`, `medium`, `high`, `xhigh` or `max` if the model offers that level. Claude Code keeps your last model and the effort you used last with each model in its user settings.

For Codex, set `agentTower.chat.codexNewConversationModel` to a model ID such as `gpt-5.5`. Set `agentTower.chat.codexNewConversationEffort` to a level in the Codex model list for that model, such as `low`, `medium` or `high`. Codex keeps your last model in `config.toml`. Agent Tower remembers the effort you used last with each model. If you haven't chosen an effort for a model, it starts at `model_reasoning_effort` from `config.toml`.

For Antigravity, set `agentTower.chat.antigravityNewConversationModel` to an ID that `agy` lists. Set `agentTower.chat.antigravityNewConversationEffort` to a level the model menu shows for that model. Agent Tower remembers your last Antigravity model and the effort you used last with each model, so you can leave both settings empty to start with those choices even if the model differs from `agy`'s default. If `agy` no longer lists the model you used last, a new conversation starts on `agy`'s default model, and a grey line on the chat page says so.

For OpenCode, set `agentTower.chat.openCodeNewConversationModel` to `provider/model`, such as `amazon-bedrock/<model>`. Set `agentTower.chat.openCodeNewConversationEffort` to a level the model menu shows for that model. A model you pick on an OpenCode chat page goes to the top of **Recent models**. That choice carries over to new conversations only if the model setting is empty at the time. Agent Tower remembers the effort you used last with each model.

A model or effort you pick on the agent's chat page counts as your last choice whether you use a tab or the sidebar, in any window. If you fix the model or effort in settings, a change you make to that value on a chat page applies only to that conversation. It doesn't replace your last choice or update the corresponding value in Claude Code's `settings.json` or Codex's `config.toml`. If the agent doesn't list your fixed model on this machine, a new conversation starts as if the model setting were empty. If the conversation's model doesn't offer your fixed effort, it starts as if the effort setting were empty. A grey line on the chat page tells you when either happens.

These settings apply when you start a conversation from the **New** bar, the **Conversations** list, **+** in the Agent Tower Chat view or a **New ...** command. They also apply when a [supervisor](supervisor.md) runs `steward-relay --open`, whether `agentTower.chat.runInBackground` is on or off, and when a scheduled task starts a new conversation each run. A model or effort that a supervisor or scheduled task names applies only to that conversation and doesn't count as your last choice. A supervisor can also change a conversation's model without changing your settings. An existing conversation keeps its own model and effort: [Model and effort of existing conversations](#model-and-effort-of-existing-conversations).

To use the current conversation's model and effort for new conversations with the same agent, choose **Set as default for new conversations**, the last row in the chat page's model menu. Agent Tower writes each value to your workspace settings if they already set it, or to your user settings otherwise. If the model has no effort, Agent Tower clears the effort setting. A grey line on the page shows what new conversations with that agent start with.

If you've set a model or effort for this agent's new conversations, the model menu shows a `New conversations:` row just above **Set as default for new conversations**. It shows those values, with `Set in Settings` on the right. The tooltip names the setting for each value and says that model and effort choices on the page apply only to this conversation. Choose the row to open those settings in VS Code's Settings editor.

To set just the model, run **Choose Model for New Conversations** from the Command Palette. It lists models under each agent's name in this order: Claude Code, Codex, Antigravity and OpenCode. The command writes your choice to that agent's model setting at the settings level that already sets it, or to your user settings if none does. It leaves Claude Code's `settings.json` and Codex's `config.toml` unchanged. If the **New** bar shows another agent, the command selects the agent you chose.

When Agent Tower first starts after the update, it moves `agentTower.chat.model` to the model setting for the agent it named. For `claude/<model>`, `codex/<model>` and `antigravity/<model>`, it saves `<model>` in the Claude Code, Codex or Antigravity setting. For any other `provider/model`, it saves the whole value in the OpenCode setting. The value stays in the same user or workspace settings. Agent Tower then removes `agentTower.chat.model`. If the old value names no agent's model, Agent Tower removes it without setting a model.

## Open a conversation

Run **Open Conversation** to list conversations from all four agents in the window's first folder (the top folder in the **Explorer**) and its subfolders, most recently active first. If you have no folder open, the list includes all conversations. Pick one to open it in a chat tab.

You can also open a Claude Code or Codex conversation from the **Conversations** sidebar. If the conversation isn't open in this window, right-click its row and choose **Open in Agent Tower Chat**.

### Model and effort of existing conversations

An existing conversation uses its last model and effort when you reopen it from the Conversations list, a tab or a notification. It keeps them when you reload the window and when Agent Tower's background process restarts or hands conversations over to a new extension version. The same choices apply when a supervisor resumes the conversation or sends it a message, when a scheduled task sends it a prompt, and on the next turn after a background job reports back. If a supervisor or scheduled task sets a model or effort, the conversation keeps that choice.

Changing the model or effort in one conversation leaves other existing conversations alone. The settings `agentTower.chat.<agent>NewConversationModel` and `agentTower.chat.<agent>NewConversationEffort` do not change existing conversations either. Claude Code does not restore them on resume, so Agent Tower keeps one record per Claude Code conversation on this machine. All windows and the background process read the same record and use its choices when starting the conversation's `claude` program. Codex restores the model and effort from the conversation's rollout file when Agent Tower opens it. OpenCode keeps them in the session, and Antigravity's `agy` keeps them per conversation.

If Agent Tower has no record of a Claude Code conversation, such as one you ran only in a terminal or in Claude Code's own panel, it uses the model from the last reply in the transcript. If there is no reply yet, it uses `agentTower.chat.claudeNewConversationModel`; if there is no saved effort, it uses `agentTower.chat.claudeNewConversationEffort`. An empty setting means Claude Code's own default applies, just as it does for a new conversation. A grey line on the chat page explains the fallback, for example: `No effort was kept for this conversation, so it opens at Claude Code's default effort for its model.` If an Agent Tower release before 2.19.0 left a conversation without a saved effort, you see the line when you first reopen it after the update. Running it in Agent Tower saves the effort Claude Code uses, so the line does not appear again. The conversation keeps the model and effort it opens with.

### Where a new chat tab opens

With `agentTower.chat.lockEditorGroups` on (the default), Agent Tower chooses a group for your new chat tab in this order:

1. A group with only chat tabs (active group first).
2. A group with chat tabs alongside other tabs, such as files, images, diffs, or previews (active group first).
3. Your window's only group, if it's empty.
4. A new group beside the active one.

Unless the chosen group also holds other kinds of tabs, Agent Tower locks it so files you open go to other groups. With the setting off, it opens your tab alongside existing chat tabs or in the first group if there are none, without creating or locking a group.

Turn on `agentTower.chat.openSessionsInActiveGroup` to open conversations in your active editor group when you pick them from the **Conversations** sidebar or the list of conversations shown by **Session History**. The history button in the **Agent Tower Chat** view's title bar opens the same list. If a group already has chat tabs, the conversation opens there instead. This setting is off by default. If the conversation already has a chat tab, that tab comes to the front regardless of either setting.

### A chat tab's icon

A chat tab's icon is a large white letter on a rounded square that fills the icon. Claude Code has a **C** on orange, Codex an **X** on green, Antigravity an **A** on magenta and OpenCode an **O** on blue. The orange, green and blue match the three blocks on Agent Tower's Marketplace icon. The icon looks the same whether or not you have the official Claude Code and Codex extensions installed. The rows of the **Conversations** sidebar show the same icons.

The square is filled while the conversation's own program runs, whether or not a tab shows it, and an outline once it has stopped. A chat tab can stay open after its program stops. When a Claude Code conversation has been idle for a while, its program exits and the tab's icon changes to an outline. Your next message starts the program again, and the square fills in.

In the **Conversations** sidebar, a row shows an outline with the letter in the agent's colour when the conversation's program isn't running. A tab that VS Code has restored but hasn't shown yet uses the same outline without a status dot, even if its conversation is running or waiting for you. When you bring up the tab, it gets its icon and dot. A Codex tab shows the outline if its conversation couldn't be resumed. The stripe at the start of a row in the sidebar (see [Read a row](conversations.md#read-a-row)), not the icon, says whether a tab is open.

In a light theme, Codex's green outline is a little thicker so that it stays visible. The **New** bar shows the outlined icon.

For all four agents, a dot on the top right corner of the square shows the conversation's status. A black ring surrounds the dot without shifting the square or the letter.

- Green dot: A turn is running, or the only work still running is background work the conversation started. Hover over the conversation's row in the **Conversations** sidebar to see which.
- Red dot: The conversation is waiting for you, for example to grant permission or answer a question. When no turn is running, the dot is also red if the conversation's work plan contains a question asked after your last message.
- No dot: None of these.

A [supervisor](supervisor.md)'s tab shows a gold crown in place of the letter. The square's fill or outline and the status dots work as they do on other chat tabs. An unread reply leaves the icon unchanged. A bell appears after the tab's title. It goes away when you select the tab in its editor group or return to the VS Code window with that tab already in front.

If a title is longer than 25 characters, the tab shows its first 24 characters followed by `…`, as Claude Code's panel does. For a fork, the tab keeps the title's ending (` (fork)`, ` (fork #2)` and so on) after the ellipsis, as in `Renamed by the wi… (fork)`.

As long as at least one scheduled task will send its prompt to a conversation, you see an alarm clock (⏰) before its title in the **Conversations** sidebar. The clock also appears at the start of the chat tab's title and at the end of the conversation's row in the **Conversations** view of the bottom panel. An hourglass (⏳) at the start of a chat tab's title marks a [temporary conversation](temporary-conversations.md). The clock follows it, as in `⏳ ⏰ Fix the parser`, and the bell (🔔) for an unread reply stays after the title. See [Conversations with an alarm clock](scheduled-tasks-manage.md#conversations-with-an-alarm-clock).

### While a conversation opens

As soon as the chat tab opens, you see the agent logo in the middle of the page. It stays there until your conversation appears. The buttons are under the message box. The agent's name and the conversation title appear below the logo, as in **Claude Code · Fix the parser**, with **Opening…** on the next line. A new conversation shows only the agent's name above **Opening…**.

The placeholder uses your VS Code theme colors in light, dark and high contrast themes. The logo slowly fades in and out; with reduced motion turned on in your operating system or VS Code, it stays still.

Claude Code, Codex, Antigravity and OpenCode show the same placeholder. It appears when you start a conversation, pick one from a list or follow a link, and when VS Code restores a tab after you reload the window; the **Agent Tower Chat** view in the sidebar shows it too.

After 3 seconds, a line below **Opening…** tells you what the tab is waiting for, such as **Waiting for its history** or **Waiting for the model list**. At the same time, the **Agent Tower Chat** output channel (open it with **Show Logs**) logs the reason for the wait along with the conversation name. It repeats this every 30 seconds until the conversation opens, then reports how long opening took. If the conversation still hasn't opened after 10 seconds, **Try again** appears below that line. Clicking it has the same effect as choosing the conversation again from a list.

### A conversation open somewhere else

A chat tab can't run a Claude Code or Codex conversation while it's open in the agent's own panel, a terminal running the agent, `codex exec` or another VS Code window. You can read the conversation history below a banner in the tab.

For Claude Code, the banner tells you where the conversation is open, for example: `Open in another VS Code window. This tab opens it here once it is closed there.` For Codex, the banner says `This is open in another app` and `Close it there to continue here.` To retry, click **Try again** in the banner (**Retry** for Codex) or pick the conversation again from a list or with **Open Conversation**.

When more than one process has the tab's conversation open, you see a line at the top of the tab, such as `This conversation is open in 2 processes at once, and what is sent to it can reach any of them.` For Claude Code, this can happen if you resume the tab's conversation with `claude --resume` in a terminal or choose [**Open here anyway**](claude.md#when-the-conversation-is-open-elsewhere) while `claude` still has it open in a terminal. The line has no button. Until only one process has the conversation open, the line stays visible and the conversation's row in the **Conversations** sidebar shows a red process count such as `· 2 processes`. In the [Supervisor panel](supervisor.md#find-the-panel), you can use [**Stop the old process**](supervisor.md#stop-the-old-process) to end one of those processes without ending the conversation.

### Chat tabs after you reopen a window

When you reopen a window, VS Code restores its chat tabs only if Agent Tower was running there at the last tab save. VS Code saves tabs about once a minute and when it quits. Over Remote-SSH, a save while the connection is down drops the chat tabs.

Agent Tower keeps its own list of each window's chat tabs in VS Code's workspace storage, except in windows with no folder open.

About a second after the window opens, Agent Tower reopens up to 20 listed tabs that VS Code didn't restore. Each tab opens in its previous editor group without taking focus, and the status bar shows how many reopened. The tab that was in front of its group is in front again. The others open behind it, as VS Code restores tabs, and load only when you click them, so a reply you haven't read keeps the bell on its tab and stays unread in the **Conversations** sidebar.

If VS Code is forced to quit or your computer shuts down before the next save, VS Code brings back any chat tab you closed since the last save. Agent Tower closes it again when the window reopens. Closing a temporary conversation's tab before you send a message deletes the conversation. If VS Code brings back the empty tab, Agent Tower closes it too.

Agent Tower skips the conversation shown in the **Agent Tower Chat** view and conversations open in another window. It reopens the tab of a [temporary conversation](temporary-conversations.md#if-vs-code-is-closed) like any other; the countdown starts only when you close that tab. It reopens no tabs in Restricted Mode. Turn off `agentTower.chat.reopenDroppedTabs` to leave the chat tabs as VS Code restores them.

### Links to a conversation

You can open an Agent Tower conversation from any program that passes `vscode://` addresses to VS Code. Use `vscode://xnervwang.agent-tower/open?session=<session id>&source=<source id>`, where `session` is the conversation's session ID and `source` is `claude-code`, `codex`, `antigravity` or `opencode`. If you omit `source`, the link opens a Claude Code conversation. A link with a malformed session ID or an unknown source does nothing. When you follow a conversation link, Agent Tower brings the window showing it to the front or looks for its project's window, as described in [Open the conversation from a notification](notifications.md#open-the-conversation-from-a-notification).

Older replies can contain links in the form that the extensions Agent Tower replaces wrote; these also open from a chat page ([Old conversation links](migrate.md#old-conversation-links)).

## Open a conversation in the sidebar

You can open a conversation from any of the four agents in the **Agent Tower Chat** view. The view shows one conversation at a time on the same chat page as a chat tab, with the conversation's title at the top. In VS Code 1.106 and later, the view is in the secondary side bar; in earlier versions, and in Cursor, it has its own activity bar container named **Agent Tower Chat**.

![An OpenCode conversation in the Agent Tower Chat view in the sidebar, beside a chat tab](../images/shots/chat-sidebar.png)

- Click **New in sidebar** to start a conversation in the **Agent Tower Chat** view with the agent shown on the **New** bar. You can also use the **New Conversation in the Sidebar** command or the **+** button in the **Agent Tower Chat** title bar. To open an existing conversation, right-click its row in the **Conversations** sidebar and choose **Open in Sidebar**. This option appears when the conversation isn't open in this window.
- To switch conversations, click the history button in the view's title bar, then pick a conversation. While the list is open, click **Hide Session History** to close it.

A conversation has only one page in a window. Opening the conversation again brings its existing tab or sidebar page to the front, whether you run **Open Conversation**, follow a link in a reply, or open it another way. If another VS Code window has the conversation open, the view says so and a notification offers **Take over here**, as for a chat tab. If you choose it, the conversation opens here. The other window closes its tab or clears its **Agent Tower Chat** view.

Opening a different conversation in the view closes the previous one. As in Claude Code's sidebar, the title bar shows only the history and **+** buttons. To remove a conversation from the view, run **Close the Sidebar's Conversation** from the Command Palette. The conversation stays in the **Conversations** sidebar. In either case, a turn in progress continues if `agentTower.chat.runInBackground` is on (the default).

The view remembers its conversation for the workspace and shows it again after a reload. Hiding the view or switching the side bar to another view leaves the conversation running.

### A new conversation in the empty view

When the view is empty and **New Conversation** would start Claude Code or Codex, you see that agent's page for a new conversation. Like a new chat tab, it lists the folder's three latest conversations under **Recent sessions** and has a full message box. Pick a recent conversation to open it in the sidebar, or type `/rename` to name a new conversation before your first message.

Opening the new conversation page doesn't start a program. If Claude Code already trusts the folder, `claude` starts when you type. Otherwise, it starts when you send your first message and asks whether you trust the folder.

For Codex, no thread starts and no MCP servers run until you send your first message, which starts the conversation with the model, effort, approval mode and plan mode you picked.

Until you send a message from the page, **Close the Sidebar's Conversation** does nothing. If you open another conversation or reload without sending, the page appears with your selections the next time the view is empty. Agent Tower replaces the unused page if you pick a different agent on the **New** bar or if changing `agentTower.chat.engine`, or the model or effort setting of that agent's new conversations, makes **New Conversation** start a different agent, model or effort.

### The Chats list

When **New Conversation** would start Antigravity or OpenCode, or when Codex can't start, the empty view shows **Chats**. If Codex asks you to sign in, you see its sign-in page first. On **Chats**, [the day's tip](#the-days-tip) appears just above the message box.

With Codex, **Chats** lists only Codex conversations. Conversations that are running, waiting for you or have an unread reply appear first, followed by the most recently started ones, at least three in all. Each row shows how long ago the conversation started unless a turning ring marks it as running or waiting, or a dot marks an unread reply.

When **New Conversation** starts Antigravity or OpenCode, **Chats** shows the three most recently active conversations across all agents, each with how long ago it was active. If they include another agent's conversation, each row starts with the agent's coloured letter icon from the session list. With Codex, Antigravity or OpenCode, click **View all** to open the whole list. On the **Chats** page for an agent other than Codex, the message box shows the model just after the `+` at the bottom left. For OpenCode, and for Claude Code when its new conversation page can't start, it also shows the mode just before the send button. The box starts with the same selections as that agent's new conversation page. It looks first for the model set for that agent's new conversations, then for the model used last; if it finds neither, it shows `Default`, the agent's own default model. OpenCode's box starts on `Build`, and its mode menu also lists `Plan`. When `agentTower.chat.opencode.askPermissions` is on, `Ask before edits` and `Edit automatically` replace `Build` in the menu, and the box starts on `Ask before edits`. Click the model or mode to open its menu and pick another. Send a message in the box under **Chats** to start a conversation in the view with the model and mode shown. For OpenCode, the empty box says `Ask OpenCode`, and for Antigravity `Ask Antigravity`.

#### Pictures, files and sketches under Chats

In the message box under **Chats**, you can attach pictures and other files to your first message. As on a chat page, you can send up to 8 PNG, JPG, GIF or WebP pictures per message. Agent Tower attaches pictures of 5 MB or less as they are and uses a smaller copy for larger pictures when it can (see [Attaching files](#attaching-files)). For other files, you can attach up to 8 per message. Each file can be as large as 32 MB, and the total can't exceed 64 MB.

You can paste a picture into the box or select **+**. In **Chats** for any agent but Codex, the button is at the bottom left of the box. Choose **Attach file** (`From your computer`) to open VS Code's file dialog, or select **Sketch** (`Draw a sketch`).

Start dragging the files, then hold Shift to drop them anywhere on the view. Without Shift, VS Code keeps the drag. If you drag files from your computer over **Chats** without Shift and VS Code takes them, you see the same [notification as on a chat page](#attaching-files). It names the agent you get when you select **New Conversation**.

As on a chat page, the box shows `@` references for files you drop from VS Code's **Explorer** or an editor tab. A folder appears as `@<folder>/`. The files go with your first message if their references are still in the box when you send it. On Codex's **Chats**, files you drop from the **Explorer** are added as they are with **Files and folders**.

When you drop files from your computer, the box shows a preview of each picture and a chip with the file name for each PDF or text file. In **Chats** for any agent but Codex, files you choose with **Attach file** appear the same way. On Codex's **Chats**, you also get a chip for any other file type you drop. These attachments go with your first message.

If you drop an empty file or one over the size limits, a banner above the box names it. If the box doesn't accept the file type, the banner lists the file name and the types you can use. You see the same message in the banner if you choose the file with **Attach file**. The banner also shows any path that isn't on the machine where the extension runs. If the conversation you start doesn't accept one of the file types in the box, the conversation page lists the files left out of your message.

On Codex's **Chats**, choose **Files and folders** from **+** to attach files. Images appear as pictures, as on a Codex chat page. To draw, choose **Sketch** below **Plan mode** in the **Add** group of **+**, or type `@` or `/` and choose **Sketch** (in the `/` menu, `draw` and `drawing` also find it). Setting a goal hides **Sketch**.

Each picture has a named thumbnail in the message box with an **x** to remove it; click a sketch's thumbnail to [reopen the drawing](#edit-an-attached-sketch), but other thumbnails have no viewer before the conversation starts. A [notice](#files-left-out) names each file left out and explains why. It appears at the top of the message box, except on Codex's **Chats**, where it appears at the top of the view. Use its **x** to dismiss it. If you switch conversations or VS Code reloads before you send, you lose the pictures, as a chat page's draft keeps only its text.


## On the chat page

### Typing a message

Type a message in the message box and press Enter to send it; if `agentTower.chat.useCtrlEnterToSend` is on, press Ctrl+Enter (Cmd+Enter on macOS) to send it and Enter to start a new line.

Press Up or Down in an empty message box to recall messages you sent in this conversation. If you edit one and send it, it appears as a new message.

In Claude Code and OpenCode, once you reach the oldest message in this conversation, pressing Up recalls messages from other conversations in the same program, newest first, as it does in the program's terminal UI. In a new conversation, Up starts with that history. Claude Code recalls messages you sent in the same folder. OpenCode recalls messages you sent in any folder and includes prompts you typed in its own terminal UI.

Press Shift+Tab in the message box to move to the next permission mode in Claude Code or OpenCode, to the next mode in Antigravity, or to the next approval mode in Codex.

#### New lines

You can always start a new line with Shift+Enter or Alt+Enter (Option+Enter on macOS). In Claude Code and OpenCode conversations, Ctrl+J starts a new line when `agentTower.chat.ctrlJInsertsNewline` is on.

You can also press Alt+Enter (Option+Enter on macOS) for a new line in the page's other text boxes, for example when you type a side question, comment on a plan, edit your message or type in a dialog. On macOS, Ctrl+F and Ctrl+P in a text box move the caret forward a character and up a line, except in Codex conversations, which leave them to VS Code as Codex's own panel does.

#### Slash commands

Type `/` to list commands. Enter takes the row you moved to with the arrow keys, or else the first row if it is highlighted; Tab puts that command in the message box. In Claude Code, OpenCode and Antigravity, you can press Ctrl+Enter (Cmd+Enter on macOS) to select the same command as Enter.

In Claude Code, OpenCode and Antigravity, the first row is highlighted by default only while the text you type matches the start of its name or of any word in it. With no row highlighted, Enter sends what you typed; with only `/` in the box, it does nothing.

![The menu that opens when you type / in the message box](../images/shots/chat-slash-menu.png)

Use these commands from the message box. If OpenCode or Antigravity has a command with the same name, its `/` menu lists that command instead:

| Command | What it does |
| --- | --- |
| `/instructions` | Opens the folder's `AGENTS.md`, creating an empty one if there is none. In OpenCode, lists the [instruction files OpenCode reads](opencode.md#permission-rules-mcp-servers-skills-and-instructions) and opens the one you choose. In Claude Code, opens the **Memory** dialog at its `CLAUDE.md` files |
| `/extension-settings` | Opens Agent Tower's settings |
| `/docs` | Opens this handbook |
| `/copy`, `/copy 2` | Copies the latest reply, or the one before it |
| `/export <file name>` | In Codex, saves the conversation as Markdown, asking before it replaces a file; without a name, offers **Copy to clipboard** and **Save to file**. In OpenCode, saves it as Markdown in the conversation's folder, asking before it replaces a file; without a name, opens **Export session** (also under **Session** in the `/` menu), with **Copy to clipboard** and **Save to file**; saving asks where. The Markdown uses the same format as OpenCode's own session export. It includes the input and the output or error for each tool call, plus the attachments, permission requests and errors, for every turn of the conversation, including turns the page no longer shows. In Claude Code, opens the conversation as text in a new editor, as Claude Code's own panel does |
| `/bookmarks` | In Claude Code, OpenCode and Antigravity, opens the list of your messages and bookmarked replies |
| `/rewind` | In Claude Code and OpenCode, opens **Rewind to before…**: your messages, newest first, each with how long ago you sent it. Pick one with the arrow keys and Enter, or click it, and the conversation rewinds to before that message. When the log starts with **Show older messages**, the list ends with the same button; each click adds earlier messages you sent without changing the log. In OpenCode, this is the same as **Rewind to here** on the message. When no turn runs, pressing Esc twice in the empty message box also opens the list. In OpenCode, the list is also **Rewind** under **Session** in the `/` menu, where typing `/undo` or `/checkpoint` finds it |
| `/mention` | In Claude Code, OpenCode and Antigravity, starts an `@` at the beginning of the message box to add a file from the project |
| `/effort` | In OpenCode and Antigravity, opens the model list at its effort levels; the level you pick applies from the next turn. In Claude Code, see [Model and effort](claude.md#model-and-effort) |
| `/help` | In Claude Code, OpenCode and Antigravity, opens the Slash commands dialog. It lists only the entries in the `/` menu's **Slash Commands** section; `/new` and `/docs` appear under other headings. Skills appear here only in Claude Code conversations |
| `/focus`, `/focus on`, `/focus off` | In Claude Code, OpenCode and Antigravity, switches [Focus view](#tool-calls-and-thinking) in this conversation, or sets it, even when `agentTower.chat.focusViewButton` hides its button |

Type `@` to list files and folders. Select a folder or drop it on the page to insert `@<folder>/`. The list omits files that Git ignores while `agentTower.chat.respectGitIgnore` is on.

#### Pasting long text

In Claude Code and OpenCode, pasting more than 50k characters adds a **Pasted text** chip to the message box. A smaller paste that takes the box above 50k characters also becomes a chip if it contains more than 800 characters or more than two line breaks. Click the chip, or focus it and press Enter or Space, to read the text in a read-only editor tab named `Attachment`. Select the chip's **x** to remove it. Right after the paste, Ctrl+Z (Cmd+Z on macOS) removes the chip too, as long as you haven't typed or attached anything since.

Each chip counts toward the limit of 8 PDF and text files per message. If the text in the box, the chips and the new paste together exceed 150 KB, the paste isn't added. A banner at the top of the message box shows how many KB over the limit the message would be. Models with a context window under 200k tokens have a lower limit.

In a Codex conversation, pasting works as it does in Codex's own panel. If your paste has fewer than 5k characters, it goes into the message box; otherwise, Agent Tower writes it to `Pasted text.txt` and attaches the file to your message. A card at the top of the box shows up to 80 characters from the start of your paste, using one space for each run of whitespace. The card says `Adding pasted text…` while Agent Tower writes the file. If the write fails, a note appears on the page and the text goes into the box instead.

Click the card to open the file in an editor. Selecting **Show in text field** removes the card and inserts the text at your cursor in the message box. If your paste is over 25k characters, the card says `Pasted text` instead, and you can't put the text back in the box. To remove the paste from your message, hover over the card or move keyboard focus into it, then select the **x** that appears.

#### Messages sent while a turn runs

If you send a message during a Claude Code or OpenCode turn, it waits at the end of the conversation. As in Claude Code's panel, only the last waiting message has the `Queued` label. When the agent takes it up, it stays in place as an ordinary message. Hover over a queued message to select **Remove from queue**. On an OpenCode page, a message you typed also has **Edit**, which puts its text back in the message box. The queued text follows anything you already typed there. Hover over a queued message you typed on a Claude Code page to see **Edit** just after **Remove from queue**. On the page and in Claude Code's own panel, **Edit** removes the message from the queue and puts its text at the start of the message box. You see just the message if the box is empty or already contains that exact text; any other text you already typed follows on the next line. If a card asking for permission or an answer is open in place of the message box when you select **Edit**, the message still moves to the box and you see `Moved to the message box. Answer first, then edit it.` The message goes to Claude only when you send it again. Neither the Claude Code page nor the OpenCode page shows **Edit** on messages a [supervisor](supervisor.md) passed on for you, messages from other conversations or Agent Tower notices.

On an OpenCode page, select **Send now** on any queued message to stop the agent's current turn and send only that message. The others stay queued and follow it in the order you sent them, one message per turn. The **Send now** button appears on a Claude Code page only when exactly one message is queued. Claude Code sends everything it has queued when you ask it to send one message now, so only the last queued message has a send button, as in Claude Code's panel. When two or more messages are queued on either page, the last one has **Send all now**, marked with two triangles pointing up, one above the other. Select it to stop the current turn and send all the queued messages in order, as one turn. Until the agent acknowledges **Send all now**, `Sending…` replaces `Queued` on the last message; the other queued messages have no label, and hovering over any queued message shows no buttons. When you stop an OpenCode turn, its queued messages stay queued, as in OpenCode's own app, and wait for your next message: when you send it, they go first, in order. After a stop, you can still use **Send now** or **Send all now** without waiting for your next message. On a Codex page, the queue has different buttons with labels from the Codex panel; see [The message box](codex.md#the-message-box).

In an Antigravity conversation, `agy` receives your message at once and adds it to the running turn. Your message doesn't get the `Queued` label, and you won't see the queue controls. While the turn runs, the empty message box reads `Add to the running turn…`. Once you stop it, the box reads `Queue another message…` instead, and a message you send then starts the next turn. See [Messages sent while a turn runs](antigravity.md#messages-sent-while-a-turn-runs).


### Attaching files

In Claude Code, Antigravity and OpenCode, select **+** under the message box, then **Attach file** to open a file dialog. To reference a project file, select **Mention file**, which starts an `@` in the box.

With any agent, you can also drop files on the page or paste them into the message box. PNG, JPG, GIF and WebP files go with your message as images. You can attach up to 8 images per message. Click an image's thumbnail in the message box to open it over the page, as you would an image in the conversation. Claude Code and OpenCode also accept text files and PDFs. Codex accepts files of any type, as its **+** does (see [Codex conversations](codex.md#what-is-different-from-the-codex-extension)). For attachments other than images, the limit is 8 files per message, 32 MB per file and 64 MB total. OpenCode takes at most 7 MB of files and images in a message together, as a larger message breaks its connection to its own server. If the message has no room left for an image, the page leaves it out, as it does with other files that don't fit. The page says why, and a message that is still over 7 MB with its words stays in the box.

The page attaches images of 5 MB or less as they are and shrinks larger ones until they fit. If a larger image's longest side is over 2000 pixels, a Claude Code or OpenCode page first reduces it to 2000 pixels, as those agents' own programs do. A Codex or Antigravity page starts with the image's original size in pixels. If the image is still too large, the page saves it as a JPEG, trying lower quality first and then smaller dimensions until it fits. When the page shrinks an animated GIF, only its first frame goes with your message. For OpenCode, a shrunk image also has to fit in what is left of that 7 MB and in OpenCode's limit of 3.75 MB for one image. If the page can't read an image, it leaves it out and shows `<name> could not be read as an image.` in the banner over the box (on a Codex page, in Codex's notice). For an image that won't fit even at 200 pixels on its longest side, the page says `<name> could not be made smaller than 5 MB and was not added.` **Attach file** reads image files up to 64 MB and leaves out larger ones with the note `<name> is larger than 64 MB and was not added.` On a Codex page, **Files and folders** passes an image over 64 MB to Codex as a file instead.

The page recognizes text files the same way Claude Code's panel does: by a text file type, an extension used for code, configuration, logs or diffs, a name such as `README` or `LICENSE`, or content that starts as text. Each attached PDF or text file appears as a chip with its name in the message box. In Codex, files you drop or paste get the same square as files you add with **+**. Once you send the message, it shows a card for each attached file. You can still see the cards when you reopen the conversation.

To open a sent image over the page, click its card on your message or focus the card and press Enter. In Claude Code and OpenCode, click the card of an editor selection you sent to open the file at the selection's first line. To see what the agent received, click the card's eye button, **Show the text that was sent**. The text opens in an editor named `Attachment`.

#### Dragging files onto the page

Start dragging the files, then hold Shift to drop them onto a chat page in an editor tab or the side bar's **Agent Tower Chat** view. In Finder, holding Shift before you press the mouse button makes it a Shift-click, which changes the selection, so only part of it is dragged. Without Shift, VS Code keeps the drag. Over an editor tab, its drop overlay says `Hold Shift to drop into editor`. If you drop the file on that overlay, VS Code opens it in an editor.

You can drag files onto the page from Finder, File Explorer, the desktop or a web browser. If you aren't holding Shift and VS Code takes the drag, Agent Tower shows a VS Code notification at most once every five seconds. In a Claude Code conversation it says `Start dragging, then hold Shift to drop files into Claude Code`. For Codex, OpenCode or Antigravity, it uses that agent's name. A drag from VS Code's **Explorer** doesn't reach the page without Shift, so you don't get the notification.

As in Claude Code's panel, the message box shows `@` references for files and folders you drop from VS Code's **Explorer** or an editor tab. A folder from the **Explorer** appears as `@<folder>/` in Agent Tower's Claude Code, OpenCode and Antigravity conversations. Claude Code's **Add to Conversation** uses the same form, but its panel omits the slash for dropped folders (`@<folder>`). `@` references and files you add with **+** both appear as squares on a Codex page. You can add up to 20 files and folders per drop with any agent. If you include more, a note tells you how many were left out.

Agent Tower skips a dropped path if it's unreadable or isn't on the machine where the extension runs. If none of the paths you drop are on that machine, Agent Tower adds nothing; the note shows a single missing path in full or, for several missing paths, gives the total, lists up to three and ends with `and K more` if there are more than three. In a Remote-SSH window, dragging the editor tab of a file on your own computer gives you this note: `This path is not on this machine, so it was not added: <path>.` You see the same note if you drag the tab of a deleted file. Claude Code's panel puts the missing path into the message box even though the agent can't read it. If only some of the paths you drop are on the machine, Agent Tower adds the ones it can read, and the note lists up to three skipped paths with a count of any others. You see the note above the message box in Claude Code, OpenCode and Antigravity conversations, or in the page's notices in Codex.

After files you drop from your computer are attached, your screen reader says `Attached` and their names, the same announcement Claude Code's panel makes.

#### Files left out

The page skips empty files and unsupported file types without inserting an `@` reference. In Claude Code and OpenCode, a banner at the top of the message box names each file left out and says why: the file is empty, its type is unsupported, or it exceeds the message's attachment limit. For an unsupported type, the banner lists the supported types. In Codex, the same notice appears in the notifications at the top of the page.

The banner stays until you select its **x**, add files again or send the message. If several notices are waiting, you see one at a time, starting with the notice for your latest action. Select **N of M** (for example, **1 of 2**) before the **x** to see the next notice.

### Draw a sketch

You can draw on a canvas that opens over the chat page and attach your sketch to your message as an image on Claude Code, Codex, Antigravity and OpenCode pages.

#### Open the editor

The **+**, `@` and `/` menus offer **Sketch** only in conversations that accept images. The menus hide **Sketch** while a permission request or question waits for your answer, or while [Goal mode](codex.md#goals) is active on a Codex page. You can also draw a sketch from the message box under [**Chats**](#pictures-files-and-sketches-under-chats).

Select **+**, then **Sketch** ("Draw a sketch"). Look below **Attach file** and **Mention file** on Claude Code, Antigravity and OpenCode pages. A Codex page has it in the **Add** group, below **Goal** and **Plan mode**.

Type `@` in the message box. On Claude Code, Antigravity and OpenCode pages, **Sketch** appears first, above the files, and stays listed if you type the start of `sketch`, `draw` or `drawing`. On a Codex page, you can find **Sketch** by typing any part of those words in the `@` menu, which has the same rows as **+**. Choosing **Sketch** on any of these pages removes the `@` and the text you typed after it.

Type `/` in the message box to open the menu. Choose `/sketch`, or type `draw` or `drawing` to find it.

When you open the editor on a page at least 640 pixels wide, it appears in a square box in the middle of the page. On narrower pages it opens in a bottom drawer that takes up 70% of the page's height. In a sidebar chat, the editor usually opens in the drawer.

#### Draw

In the square box, the toolbar at the top of the canvas has **Select**, **Pen**, **Text**, **Shapes** and **Eraser**. The drawer's toolbar has the same tools without **Select** and **Text**.

Choose **Pen** and drag on the canvas. Stylus pressure controls the line width. If you draw with a mouse or your finger, the line gets thinner as you move faster.

To cancel a line or shape while you're drawing it, press Esc (see [Close without attaching](#close-without-attaching)) or Ctrl+Z (Cmd+Z on macOS; see [Undo and redo](#undo-and-redo)).

While the editor is open, Alt+Enter, Ctrl+J and Ctrl+Enter (Cmd+Enter on macOS) do not add a line to the message box or send your message.

#### Shapes

Open **Shapes** and choose **Line**, **Arrow**, **Rectangle**, **Ellipse**, **Triangle**, **Diamond**, **Star** or **Heart**. Drag on the canvas from corner to opposite corner, or from end to end for a line or arrow. Shapes have outlines with rounded corners and no fill.

Hold Shift as you drag to keep a shape's width and height equal or to constrain a line or arrow to a multiple of 45 degrees.

When you finish drawing in the square box, the editor switches to **Select** with the new shape selected. The drawer keeps **Shapes** active.

#### Add text

The **Text** tool is available only in the square box (see [Draw](#draw)). Choose **Text**, click the canvas where you want the words to appear, and type in the text box that opens there. The words use VS Code's interface font and wrap to fit the box. Press Enter to start a new line.

While you type, Ctrl+Z (Cmd+Z on macOS) undoes changes in the text box without changing the drawing.

Press Esc or Ctrl+Enter (Cmd+Enter on macOS) to put the words on the canvas. You can also finish by clicking elsewhere on the canvas, choosing another tool or [choosing a colour](#width-and-colour). The editor then switches to **Select**, and your words are the current selection. For what happens if you press Esc again, see [Close without attaching](#close-without-attaching).

With the **Text** tool, you can click existing text on the canvas to select it. Press Enter to edit it. Double-clicking the words opens the text box with all its text selected.

#### Select and edit objects

You can use **Select** only in the square box (see [Draw](#draw)). Choose **Select**, then click a line, a shape or some words. All the words typed in one text box are one object. A dashed blue box marks the selection. The small squares at the corners and the middle of each side are called handles. A **Line** or **Arrow** shape has a handle at each end. Press Esc to deselect the object.

You can drag the selected object anywhere inside the canvas. As you drag words, blue guide lines show where their edges or centres line up with those of other words. Guides also mark even spacing, and the words snap into place. Hold Alt while you drag to move them freely.

Press an arrow key to move the selected object 1 pixel, or 10 pixels if you hold Shift. If you hold an arrow key down, [Undo](#undo-and-redo) takes back the whole move in one step.

Drag a corner handle to resize the object while keeping its proportions. Drag a side handle to stretch just that side; dragging it past the opposite side flips the shape. For words, drag a corner handle to change the text size, or a side handle to change the width of the box so the words wrap to fit.

Press Delete or Backspace to remove the selected object. To copy and paste it, use Ctrl+C then Ctrl+V (Cmd+C then Cmd+V on macOS). The copy appears selected, slightly offset from the original.

#### Erase

Choose **Eraser** and drag over the parts of a line or shape you want to remove. Erasing through the middle of a line leaves two pieces you can select separately in the square box.

Touching any letter with **Eraser** removes all the words typed in the same text box.

To resize a partly erased line or shape, select it with **Select** and drag its handles. The [slider](#width-and-colour) no longer changes its line width.

#### Width and colour

Use the slider on the left to set the width of the tool you're using. For **Text**, it sets the text size.

| Tool | Range (pixels) | Initial value (pixels) |
|---|---:|---:|
| **Pen** and shapes | 2 to 48 | 12 |
| **Text** | 8 to 128 | 24 |
| **Eraser** | 4 to 96 | 32 |

When the slider has focus, use the arrow keys to change the value by 1 pixel or Page Up and Page Down to change it by 10 pixels. Home sets the minimum and End sets the maximum.

When you select an object, the slider shows its line width or text size and lets you adjust it. If you select a partly erased line or shape, the slider is dimmed. Its tooltip says "Width cannot be changed after partial erasing. Use the selection handles to resize."

A new drawing starts in black in a light theme or white in a dark theme. To choose a colour for what you draw next, click the ring at the bottom to open your system's colour picker, or choose one of the 13 preset colours that follow it.

To recolour an object, select it and choose a colour. If you choose a colour while typing, the editor puts the words on the canvas in that colour. Choosing a colour switches you to **Pen** if you're using **Eraser**, or using **Select** with nothing selected.

#### Undo and redo

Use **Undo** or **Redo** at the top right (the drawer has only **Undo**) to step back or forward one change at a time. Each line or shape you draw, text you add, move or resize, colour change and eraser stroke is one change.

Press Ctrl+Z (Cmd+Z on macOS) to undo, or add Shift to redo. Ctrl+Y redoes too, and all of these shortcuts work in the drawer.

If you use the undo shortcut while drawing a line or shape or dragging an object, it cancels only that action. In a text box, it undoes your typing. See [Add text](#add-text).

With **Select** active, **Undo** also restores your selection and the drawing colour and width to what they were before the change, and **Redo** to what they were after it.

#### Attach the sketch

Once you have a drawing on the canvas, select **Attach sketch**, the round check-mark button at the bottom right. The editor closes and adds `Sketch.png` to your message. The image flies into its thumbnail in the message box unless your system is set to reduce motion. Click the **x** on the thumbnail to remove it.

The PNG is cropped to your drawing with a 36-pixel margin in the canvas colour: `#212121` in a dark theme or white in a light theme. The image is at most 2048 pixels on a side, with a limit of 4 million pixels in total.

Like a pasted image, the sketch goes to the agent when you send your message. It counts as one of the 8 images you can send per message.

If there's no room for another image, selecting **Attach sketch** keeps the editor open with your drawing on the canvas. The editor shows "A message can have at most 8 images." To remove an image from your message, you have to [close the editor](#close-without-attaching), which discards what you haven't attached.

If a permission request arrives or the conversation stops accepting images while you draw, you can't add new lines or use **Attach sketch**. To answer the request, you must close the editor and lose any unattached changes.

#### Edit an attached sketch

Click the sketch's thumbnail in the message box to reopen the editor, or press Enter or Space when the thumbnail has focus. Your drawing and colour stay as you left them, and the canvas keeps its original size. Your last tool stays active unless you reopen the sketch in the drawer after using **Select** or **Text**. The drawer has neither tool, so you start with **Pen** instead.

Select **Attach sketch** again to replace the picture in place. This uses no extra image slot, so you can still attach your changes when your message already has 8 images.

If you haven't changed anything, **Attach sketch** closes the editor without replacing the picture. See [Close without attaching](#close-without-attaching) for what happens to your changes when you close a reopened sketch.

If the page can't accept a sketch, clicking the sketch's thumbnail opens the image over the page. This happens, for example, while a permission request is pending or when a Codex page is in goal mode.

Once you send the message, you can no longer edit the sketch.

#### Close without attaching

Select the **x** at the top left, press Esc, click outside the editor or drag the drawer down by its top edge.

Each time you press Esc, the editor takes the first action that applies:

1. Closes the **Shapes** menu if it's open.
2. Puts the words you're typing on the canvas.
3. Cancels the line or shape you're drawing.
4. Switches from **Text** to **Select** if the canvas has focus.
5. Clears the object selection if the canvas has focus.
6. Closes the editor.

If you close the editor with a new drawing on the canvas or with a stroke still in progress, the **Discard changes?** dialog says "Your changes won't be saved". Choose **Keep editing** or **Discard changes**.

If you reopen a sketch from its thumbnail and make no changes, you can close it at once without a prompt. After an edit, closing the sketch opens the **Discard changes?** dialog. Choose **Discard changes** to return to the version in the thumbnail.

### Finding your way in a conversation

A chat tab shows the conversation title in bold on the left of its header and **Bookmarks** on the right. To open another conversation, use the **Conversations** sidebar; to start one, use the **Conversations** sidebar or the buttons in the editor's title bar.

In the sidebar, a Claude Code, Antigravity or OpenCode page shows the same title and **Bookmarks** at the top, once the conversation has a title; **Session History** and **New Session** (**+**) are in the view's title bar. A Codex page in the sidebar has its own header above the log, with **Chat actions** and **Settings**; see [Codex](codex.md#the-header-and-reply-menu).

In a Codex chat tab, the header has **Chat actions** and **Settings** before **Bookmarks**. See [Codex](codex.md).

#### The buttons under the message box

Under the message box, **+**, **/**, the [context ring](#context-and-background-work), the [background pill](#context-and-background-work) while the conversation has started work and the model are on the left, and the information button (`ℹ`), [**Focus**](#tool-calls-and-thinking) button, note button (`♪`, faded and struck through while chimes are off), mode and send button are on the right. The ring shows how full the context window is. On a Claude Code page, a clock appears after the ring once the prompt cache has gone cold, as in Claude Code's panel. Point at the clock to see the reason, for example `This session has been idle for 2h 5m.` or `This session was compacted, so your next message can be slower.` Use the note button to turn on or off the sound that plays when a turn finishes or stops to wait for you. In Codex, the approval mode takes the place of the permission mode.

When the message box is narrow, the model moves first, to a line above the buttons. The context ring stays with the buttons while they fit on their line. If there's room beside the model, the ring moves up as needed to keep the send button on the lower line and the mode's full name visible. Claude Code's own panel moves the model and the ring under the same conditions. In Claude Code and OpenCode, the information, **Focus** and note buttons then follow one at a time. The **More actions** (**…**) menu lists buttons by name when they don't fit on either line. If the mode's name would still be cut short, the **/** button goes into that menu too.

#### A new conversation's page

A new conversation shows the agent's mark and name above **Recent sessions**. The list shows the folder's three latest conversations with their titles and how long ago they took place, or `Needs input` for a conversation waiting for you. It leaves out [temporary conversations](temporary-conversations.md). If the list includes another agent's conversation, each row starts with the agent's coloured letter icon from the session list. A Codex page shows the agent's logo in that place. Click a row to replace the new conversation with the one you selected. It opens in the same tab, or in the sidebar if you started there. The list replaces the usual suggestion for what to ask. If [the day's tip](#the-days-tip) is on, you see it above the list even before you send a message. If the folder has no conversations, the line below the agent's mark and name changes from the suggestion to the tip once you've sent a message from an Agent Tower chat page.

If the conversation uses another worktree of the folder's repository, **In worktree** and the worktree's name appear at the top of the page. Select **Open** to open the worktree's folder in a new window.

#### The day's tip

When you start a conversation in a chat tab or the **Agent Tower Chat** sidebar view, you see a line under the agent's mark and name.

At first, this line shows the page's usual prompt. For Claude Code, the prompt is "What to do first? Ask about this codebase or we can start writing code." After you send a message from any Agent Tower chat page on this computer, a tip replaces the prompt and points out a feature you might have missed. If the folder has conversations in **Recent sessions**, you see the tip even before you send a message.

**Learn more** at the end of the tip opens that feature's section of the English handbook in your browser, for the version of Agent Tower you have installed. If your VS Code display language is Simplified or Traditional Chinese, you see the tip in that language, otherwise in English. Keys in a tip appear as keycaps, with Cmd on macOS where other systems show Ctrl.

Wherever you open an Agent Tower chat page in VS Code, you see the same tip for the day. Agent Tower uses your computer's date to move to the next tip each day, even in a Remote-SSH window. It follows a fixed order, skips tips for features you've turned off and starts over after the last tip.

With the [token mode](token-costs.md#choose-a-token-mode) set to **Interface features**, you won't see tips about the work plan, supervisors or messages between conversations. Tips about [scheduled tasks](scheduled-tasks.md) appear only when both `agentTower.chat.scheduledTasks` and `agentTower.chat.runInBackground` are on. One of those tips describes how a scheduled task starts a temporary conversation on each run. You see that tip only when `agentTower.chat.scheduledNewConversations` is also on. Turning off Antigravity in `agentTower.sessions.newConversationAgents` hides the tip about starting an Antigravity conversation. While [**Learn Claude Code**](claude.md#before-your-first-message) is visible, its checklist replaces both the tip and **Recent sessions**. You can turn the tip off with `agentTower.chat.dailyTip` (see [Settings](#settings)).

#### Bookmarks

Select **Bookmarks** to open or close its panel beside the conversation. If the tab is 500 pixels wide or less, the panel opens below the conversation. To close it, you can also select its **x** or press Esc.

Select the bookmark button under a reply to add it to **Bookmarks**. Each entry shows the reply's first line and how long ago it was written, such as `2m ago`. Select an entry to read the reply below the list, then select **Show in session** to scroll to it or **Remove bookmark**. A conversation has the same bookmarks in each of its tabs, in the sidebar and in every window, and keeps them when you close its tab and open it again later.

Drag the panel's left edge to resize it. The width you choose stays in place after a reload, and you can double-click the edge to restore the default.

#### A tab kept open for a long time

On Claude Code, OpenCode and Antigravity chat pages, your messages and the agent's replies count toward a 600-row limit. The page also counts errors and other notices, each turn's cost line and rows the agent adds on its own, such as a compaction. Claude Code's own panel handles long conversations the same way. Steps have a separate limit. It starts at 600 and drops by one for each message or reply row on the page, but never below 300. Steps include tool calls, thinking, permission requests, questions, choice dialogs and subagents. If the step count is over its limit when the conversation opens, a turn ends or you send a message, the page hides steps in order, beginning with the earliest turn shown. It stops 100 rows below the step limit and leaves those turns' messages and replies in place. The **Older steps are not shown** line appears only at the first place where steps are hidden, just above the next visible row. Click **Show older steps** at the end of the line, or focus it and press `Enter` or `Space`, to bring back about 200 rows of steps, earliest first. The line moves down to the next hidden steps or disappears when none are left.

When you open a saved conversation with more than 600 message and reply rows, the page shows up to 500 of those rows. You see as many of the most recent whole turns as fit. Earlier turns are behind **Show older messages** at the top. Rows you bring back with Show older messages or **Show older steps** raise the message and reply limit and the step limit by that many rows. If the message and reply count goes over its limit while the tab is open, the page moves the oldest whole turns behind Show older messages until the count is 100 rows below the limit. Each turn comes back with all its steps, including any that were hidden. A Codex page counts all rows together and never hides steps separately, as Codex's own panel does. Once the log exceeds 700 rows, the oldest whole turns drop off the top, leaving at most 600 rows. Those turns come back when you scroll near the top.

In any of these chats, the row you are reading stays in place on the screen. The page hides no step at or after that row, and it waits to move a group of whole turns if you are reading one of them. The last 100 rows stay on the page, and nothing is hidden while a turn is running. If a turn is waiting for your answer or has a subagent still running, that turn and every turn after it stay on the page. If you close and reopen the tab or reload the window, the counts start over and anything you brought back is hidden again. A bookmarked reply stays in **Bookmarks** after its turn moves behind **Show older messages**. Both **Show in session** and **Remove bookmark** bring the reply back first; Show in session then scrolls to it. If none of your messages are left above, pressing `,` for your previous message (see [Moving between messages and conversations](#moving-between-messages-and-conversations)) brings back earlier turns.

#### Moving between messages and conversations

The handle on the rail at the right edge of the page lists your messages. On every agent's page the list leaves out messages you didn't type: those a [supervisor](supervisor.md) sends for you, messages from other conversations, subagents and background sessions, and scheduled prompts. On a Codex page in the sidebar, the list also includes your bookmarked replies because the page has no **Bookmarks** panel. When no text field has focus, press `,` for your previous message or `.` for your next message. Navigation stops at your last message, and the keys do nothing when `agentTower.chat.conversationNavigation` is off.

The rail sits beside the scrollbar. While a permission request, question or plan waits for your answer, the rail moves above its card. If the window is too short for the rail to fit there, it disappears. It returns when you answer the request or the window has room again.

On a Claude Code, Antigravity or OpenCode page 400 pixels wide or narrower, the conversation uses the full width, as in Claude Code's panel, so the rail covers the right edge of the text. It appears only while you scroll with the mouse wheel or the keyboard, while the pointer is over the scrollbar or the rail, and while one of its buttons has focus. While the list of your messages is open, the rail stays visible and the conversation narrows to make room for it, so it covers no text.

#### Find conversations and text

`/history` shows your conversations above the message box, and in the sidebar the history button in the view's title bar shows them at the top of the page. The list marks conversations that are running or waiting for you. Archived conversations come last, under **Archived sessions**: click it to show or hide them.

The search field finds a conversation by its title, its agent's name or, for a conversation you renamed or that its agent titled, your first message. When you type in it, it also searches archived conversations and shows the ones that match. Hover over an archived conversation and click **Unarchive** to restore it.

`/new` starts a conversation; using it again before that conversation's tab opens doesn't start a second one.

To find words in the conversation, press Ctrl+F (Cmd+F on macOS) in the chat tab. A match in the folded part of a long message opens the message. Your search covers only the part of the conversation on the page. If nothing matches and earlier turns are behind **Show older messages**, the find bar says `Older messages are not searched`. You'll see `Older steps are not searched` instead if only steps are hidden.

![The find bar at the top of a chat tab](../images/shots/chat-find.png)

### Replies and tool calls

#### Tool calls and thinking

With **Focus view** off on a Claude Code, Antigravity or OpenCode page, you see a separate row for each tool call and each thinking step in a turn. Click a tool call's row to open it and see its IN and OUT boxes. For a command, IN shows the command and OUT shows its output. See [Tool calls](claude.md#tool-calls) for what appears in the row for each kind of Claude Code call. Click a thinking row to read the reasoning (see [Thinking rows and the subagent filter](#thinking-rows-and-the-subagent-filter)). On a Codex page, commands, file changes and messages look the same as in Codex's own panel. Use `agentTower.chat.codex.conversationDetailMode` to choose how much of each turn appears in the log (see [How much of each turn the log shows](codex.md#how-much-of-each-turn-the-log-shows)).

In **Focus view**, you see your messages, replies and requests that need your input. On a Claude Code, Antigravity or OpenCode page, tool calls and thinking between visible rows fold into one line. A Claude Code page keeps the model's narration visible, as the Claude Code panel does. The steps before and after the narration fold into separate lines.

While the turn runs, the line shows the panel's wording for the current step, such as `Running a command…` or `Thinking…`, and the call count so far: `Thinking… 2 tool calls`. When you get a reply, a summary such as `Read 2 files, ran a command · 1 failed` replaces the count (`9 tool calls`). A line with only thinking in it reads `Thought for 12s`.

The time, delay, context share and model for those steps appear on one line above the folded text. Click a line to see its steps, including thinking; click it again or select **Collapse** under the steps to fold them.

On a Codex page, **Focus view** keeps each message Codex writes between tool calls visible and folds the steps on either side into separate lines, as in the Codex panel. Thinking rows among tool calls fold into the line; one with no tool call nearby stays hidden.

#### What a folded line says

On a Codex page, while a call runs, the line says `Reading <file>` (`Reading <skill> skill` for a skill's `SKILL.md`), `Searching for <query>`, `Listing files`, `Editing files`, `Searching the web`, or the MCP call's own words. For commands, it says `Running command` or gives the number of commands so far, such as `Running 3 commands`. While Codex thinks between calls, the line shows the latest thinking title or `Working` if there is no title. When a call needs approval, the line says `Waiting for permission…`.

A single finished step shows its own details, such as `Read src/refunds.js`, `Read Release Notes skill` or `Edited csv.js`. For a single finished command, the line shows how long it ran, as in `Ran npm test in 3s` or `Ran npm test in 1m 15s`. For a run under a second, the line says `Ran npm test`. If the only step is a command still running in the background after the turn, the line says `Started background terminal with <command>`.

For several steps, the line lists tool calls, edits, reads, file searches, file listings, commands and web searches, in that order, as in `Edited 2 files, read 2 files, ran 3 commands, searched the web`. The line counts each file once for reads and once for edits, even if Codex reads or edits it twice. If none of the steps has a matching description, the line says `Worked`. No call or failure count follows the summary.

While a command is running, select **Run in background** under the line to move the command to the background. The button appears for commands that support this. If the move fails, you'll see the reason above the button.

#### Thinking rows and the subagent filter

On a Claude Code, Antigravity or OpenCode page, a thinking row shows `Thinking…`, then how long the model thought, such as `Thought for 12s`. Click the row to read the reasoning. Press Ctrl+O (also on macOS), in the message box too, to open all thinking rows, or to close them if they're all open. New thinking rows follow your last Ctrl+O choice. If you change a row yourself, it keeps that state until you press Ctrl+O again. If you open the last thinking row while the model is still working, the thinking rows after it open too.

Use the subagent filter under the message box to show all rows, just the main agent's rows (**Main**), or one subagent's rows. The filter reads `Show: All`, `Show: Main`, or `Show:` followed by the subagent's title.

#### Which skills a turn used

The row of the call that loads a skill names it:

| Page | How the agent loads a skill | The row |
| --- | --- | --- |
| Claude Code | A call of its `Skill` tool | `Skill` and the skill's name |
| Codex | A command that reads the skill's `SKILL.md` | `Read` and the skill's name in Codex's words, such as `Read Release Notes skill` |
| OpenCode | A call of its `skill` tool | `skill` and the skill's name |
| Antigravity | A read of the skill's `SKILL.md` in a folder Antigravity loads skills from | `Skill` and the skill's name; click the name to open the file |

Under the turn's last reply, after **Copy** and **Bookmark**, `Skills:` lists the skills read during the turn, including any that a Claude Code subagent read. You see each skill once, in the order the skills were first read; a turn that read none has no such line. On a Claude Code page, if you start your message with a skill's slash command such as `/release-notes`, the line links the skill's name to the `SKILL.md` Claude Code loaded for it. The line shows no skill name for commands Claude Code runs itself, such as `/compact`, or for commands from a `commands` folder. It also names a skill when the agent uses its `Read` tool on that skill's `SKILL.md` in a `skills` folder, such as `.claude/skills/release-notes/SKILL.md`. Reading any other file doesn't count, even if it's in the same skill folder. Click a name to open that skill's `SKILL.md`. If the agent didn't say which file it read, the name appears without a link.

#### Command output and diffs

A long command output shows some of its lines and a count of the others, such as `395 more lines`. Select the count, or **Show more** under a box with a line cut short, to see more of it, and **Show less** to fold it again.

If a tool call's **IN** or **OUT** box cuts off text, contains a line wider than the box or folds long command output, click the box to read the full text in a read-only editor tab. The tab is named as in Claude Code's panel, after the tool and the part: `Bash output`, `Bash input`, `Web fetch output`, `Agent prompt` for a subagent's prompt, or `Command` for a folded command.

On a Codex, Antigravity or OpenCode page, the tab uses the tool's own name, as in `bash output`. If a tab with that name is already open, the new tab's name gets a number, for example `Bash output (2)`. Clicking a command or its output in Codex opens no editor tab, just as in its own panel. To read a long output in an editor tab, select **Open in editor** beneath it.

On Claude Code, OpenCode and Antigravity pages, point at an open edit or write row. Select the **Open diff** icon that appears at the right end of the row to see the change in VS Code's diff editor. The diff opens in the same group as a [request's diff](#where-a-requests-diff-opens) would.

#### When something goes wrong


If a turn ends in an error, you can select **Copy error**, **Try again** or **Show logs** under the turn. **Try again** resends the turn's message once the conversation is idle. In Claude Code, OpenCode and Antigravity, the bookmark button next to the copy button adds the error to **Bookmarks**, as it does for a reply. Click a web address in the error text to open it.

On the OpenCode and Antigravity pages, an error starts with its kind, such as `Throttled`, `Conversation too long for this model` or `Model not enabled`, followed by the provider's message. On the Claude Code and Codex pages, you see only the error message, just as in those agents' own panels.

A red dot marks the row for a failed turn. **Try again** appears only when resending your message may work, such as when the server is busy or didn't answer. If the agent's program didn't start or isn't installed, choose **Show logs** on the Claude Code, OpenCode or Antigravity page to open Agent Tower's log in the Output panel. Claude Code's panel has the same button when a session can't start. On those pages and in that panel, **Try again**, [**Switch model**](#model-sign-in-and-account-errors) or **Show logs** appears under a failed turn only while it is last in the conversation. After that, only **Copy error** and the bookmark button remain, both hidden unless the row is under the pointer, has focus or is bookmarked.

If the agent's program quits during a turn on a Claude Code, OpenCode or Antigravity page, a red box appears at the top of the page. It sits over the conversation, as it does in Claude Code's own panel. The first line names the agent: `<agent> stopped unexpectedly.` On an OpenCode page, it reads `OpenCode stopped unexpectedly.` The next line says `Send a message to continue this session.`

**Details** shows the signal or exit code if known, as in `Details · SIGKILL`. Select **Details** to see the program's exit message, such as `OpenCode exited (SIGKILL)`. You can select **Show logs** from the box on all three pages. On a Claude Code page, **Troubleshooting** opens Claude Code's page on diagnosing problems.

Agent Tower adds a line in grey italics after the last row of the turn. You'll see `The reply was cut off because <agent> stopped unexpectedly.` or `<agent> stopped unexpectedly before it replied.` If the program writes its own error message and exits with code 1, both versions include the exit code: `The reply was cut off because the <agent> process exited with code 1.` and `The <agent> process exited with code 1 before it replied.` Any partial reply stays in place without an error row or the **Copy error** and **Try again** controls. The grey line stays after you close the box by sending your next message or selecting ×.

If the program writes its own error message and exits with code 1, the box says `Error: <agent> process exited with code 1.` The program's message appears below it. The box omits the prompt to continue and **Details**.

#### Model, sign-in and account errors

If the provider can't serve the model you requested, **Switch model** appears under the error on the Claude Code, OpenCode and Antigravity pages. The model might not exist, or your account might not have access to it. On Amazon Bedrock, this can also happen if Bedrock serves the model only through an inference profile and refuses the plain model ID. Select **Switch model** to open this conversation's model list.

If you reach a quota, a spend limit or your plan's usage limit, the dot for the stopped turn uses your theme's warning color, and the error's first words aren't red, as in Claude Code's panel. You won't see **Try again** under an account limit error. In OpenCode and Antigravity conversations, **Switch model** is available there. The Codex page shows Codex's own message for its usage limit.

If the provider rejects your sign-in, the OpenCode page shows the provider's error message in place of `provider authentication required` if OpenCode recorded the message for that conversation. For example, the provider may say that the security token included in your request has expired. If the provider says your account can't use the model, the error starts with `Model not enabled`.

#### Retries and parts that can't be shown

While OpenCode retries your request, a line under the turn's working row (the row that says `Working` by default) shows when the next attempt will start and gives its attempt number. After a rate limit, the line also shows the provider's message, as in `Retrying in 3s · attempt 1 · Too many tokens, please wait before trying again.` The turn's working row shows `Server error` for server errors unless the server reports an overload, in which case the row shows `Server overloaded`.

If the page can't show part of a turn, that part displays `Something went wrong` and `Couldn't show this part.` with the error. The rest of the turn appears as usual. If a conversation opens but its earlier messages can't be read, the top of the page shows `Couldn't load this session's earlier messages.` and a **Retry** button.

#### Context and background work

When Claude Code starts a turn on its own, the first line tells you what triggered it. It can be a background task that finished, a subagent that returned its report, a scheduled prompt or a message from another conversation. A prompt Claude Code scheduled with its own tools shows in a box headed `Scheduled task started`, or `Loop woke up` for a `/loop` wake-up, with the prompt under it; one from an Agent Tower [scheduled task](scheduled-tasks-runs.md#the-message-the-conversation-gets) is headed `Scheduled task "<name>"` instead. If Agent Tower can't find the prompt's text, only the heading shows.

Hover over the context ring under the message box or move focus to it to see how full the context window is and how much is left before the agent automatically compacts the conversation. The box that opens at the ring closes as soon as focus moves on, and it does not open over an approval, question or plan that is waiting for your answer. You see only the ring's grey track until the context window starts to fill. Even at its shortest, the coloured arc covers a small part of the circle.

In Claude Code and OpenCode, click the ring or focus it and press Enter to open **Context usage**. Claude Code shows usage by category, followed by the instruction files and custom agents it read; OpenCode shows the total. To compact the conversation, select **Compact** in **Context usage**. In Codex, click the ring instead.

The background pill under the message box counts the subagents and background work the conversation started that are still running. Commands the current turn is running count too. On a Claude Code page, the pill uses the Agent map's section names: `claude -p` for workers and `claude --bg` for sessions. With one of each, you see `1 claude -p · 1 claude --bg`. The pill adds `(1 waiting)` after the `claude --bg` count while one of those sessions waits for an answer. `1 claude --bg done` means the session has ended and nothing else is running. The `scheduled` count includes prompts set for later in this conversation and Agent Tower scheduled tasks that send theirs here.

The pill's dot is red while the conversation waits for you and green while anything it started is still running. In a Claude Code conversation, the dot is also red when a subagent failed after your last message and no subagent is still running; the pill then reads `1 agent failed`, with no request waiting for you. If all that's left is a pending Codex [wake-up](codex.md#wake-ups) or a Claude Code scheduled prompt that's due to be sent, the dot is orange. A grey dot means only a paused wake-up, a Codex [goal](codex.md#goals) or ended work remains. For ended subagents alone, the pill reads `Agents` on Claude Code and Codex pages and `Subagents` on OpenCode and Antigravity pages.

#### Agent map

The map shows how one conversation connects to others and what work it started. You can see its active and waiting work plan rows and who each waiting row is waiting for. To open **Agent map** in place of the conversation, click the background pill under the message box. On Claude Code, Codex, OpenCode and Antigravity pages, the pill opens the same map. The message box stays below the map, so you can still write to the conversation. The pill looks pressed while the map is open.

The background pill sits under the message box, between the context ring and the model. It has a dot and a short label such as `2 terminals` or `1 agent failed`. You see it when the conversation has started a subagent, a background command or a timer, whether the work is running or finished. If the conversation hasn't started any of these, there's no pill. You can still open the map by clicking **Agent map** on the conversation's row in the [Global Conversations](conversations.md#see-every-conversation-on-this-machine) tab or **Show agent map** on its card in the [dependency graph](conversations.md#see-who-waits-on-whom).

![Agent map in place of a Claude Code conversation, above the message box. In the left column, you can see which conversation supervises the open conversation and which one is waiting on it. The middle column shows the conversation and its work plan rows. For each work plan row in the waiting state, the right column shows who the row is waiting for: another conversation, you, or a question mark if the row names no one. At the view's right, halfway down, the buttons that go back to the conversation and open the dependency graph.](../images/shots/chat-agent-map-view.png)

Left of the scroll bar, where the conversation keeps its scroll buttons, you'll see **Back to conversation** (a back arrow), a switch with **Graph** (the drawing) above **Table** in one frame, and **Dependencies**, stacked in that order; the cell for the view you're using looks pressed. If the page is narrower than 480 pixels and has no scroll buttons, the map's buttons move to the right end of the top bar. To return, click **Back to conversation** or click the background pill a second time. Esc also closes the map when the message box does not have focus. Each conversation remembers whether its map is open, even after you close its tab or reload the window.

The map draws small cards connected by lines in three columns:

- Left: **Supervised by** shows the conversations that supervise this one. **Waiting on this** shows conversations with work plan rows waiting on this one. A supervisor sends messages on your behalf to conversations it manages. If a supervisor sent this conversation such a message in the last hour, **Messages** shows that supervisor. If this conversation sent such messages as a supervisor in the last hour, **Messages** shows the conversations that received them. **Messages** also shows conversations that sent this conversation a message or received one from it in the last 10 minutes. Each conversation gets one card. If it sent or received more than one message, its line shows the count.
- Middle: The conversation's own card sits above its work plan rows that are doing work or waiting.
- Right: **Started here** shows the conversation's subagents, background work, scheduled prompts, wake-ups and scheduled tasks. **Manages** shows conversations it supervises. **Waits on** shows who each waiting row is waiting for: another conversation, you, or `?` if the row doesn't say which conversation it waits for.

The map omits empty columns. If the page is too narrow for three columns, the left column's sections appear on the right. A conversation appears only once, in the first section where it belongs. Every section shows all of its conversations, all the work plan rows that are doing work or waiting appear under the conversation's card, and **Started here** shows all running work and everything scheduled. A map larger than the page is drawn smaller, down to three quarters of its size, and scrolls past that. Work that has ended is folded into one card. Click **Show ended** at the top to see that work.

If a conversation changes files that other conversations also change, its card shows a badge at the bottom right: two stacked sheets and the number of those conversations. The [dependency graph](conversations.md#see-who-waits-on-whom) shows the same badge. Point at the badge to see which conversations and files.

Click another conversation's card to open that conversation. Click a subagent or a piece of background work to see its details beside the drawing. Click a work plan row to highlight its lines. At the top of the map, a line shows how many requests in this conversation are waiting for your answer. Click **Answer** to open the conversation at the first request.

If Agent Tower cannot show how this conversation connects to others in this window through supervision, waiting rows, or messages, the map shows `Links to other conversations are not available in this window.` and draws only what this conversation started.

Click **Dependencies** to open the [dependency graph](conversations.md#see-who-waits-on-whom) with this conversation's card selected in the middle of it.

Click **Table** to show tables in place of the drawing. Only sections with items have tables. They appear in this order:

- **Supervised by**
- **Waiting on this**
- **Messages**
- **Under way** (work plan rows under the conversation's card)
- **Started here** (separate tables for **Subagents**, **Background tasks**, and **Scheduled**, in that order)
- **Manages**
- **Waits on**

Each card in the drawing except the conversation's own, and each work plan row, has a row in a table. The row shows the item's name and the details from the second line of its card: what the item is and where it is. The row also shows the item's state, its badges, and the count on its connecting line.

**Under way** also shows what each row waits on. Subagent and background task rows show how long the item has run. Subagent rows also show the token count. Subagents with the same title share a row in **Subagents**. The row's state ends with the number of subagents in it, for example `×2`. Each subagent counts toward the total next to the **Subagents** heading and the total in the background pill under the message box. In **Background tasks**, **PID** shows the task's process ID and **Started** shows its start time (for example, 14:05), with the date before the time if it started on another day. A column appears only if at least one row has a value for it.

To go to another conversation, click **Open** at the right end of its row. To stop running work, use **Stop agent** for a subagent or **Stop** for background work. If you can't stop the work from here, the button is greyed out. Hover over it to see why.

In **Scheduled**, use **Remove** to delete a wake-up. For scheduled tasks, use **Pause** or **Resume**. If you can't pause a task yet (for example, if it needs your approval), **Pause** is greyed out. Hover over it to see why.

If the call that started an item is in the conversation, click **Show in conversation** to close the map and go to that call.

Clicking a row, or pressing Enter or Space on it, works like clicking its card. **Show ended** adds ended items to their tables. To return to the drawing, click **Graph**. When you reopen the map, even after closing the tab or reloading the window, it shows the last view you used in that conversation: the drawing, or the tables if you chose **Table**.

In a Claude Code conversation, type `/tasks` or `/workflows` in the message box to open a dialog over the page. It lists the conversation itself and everything it started. Click the row for a running subagent or background task, then choose **Stop agent** or **Stop** in its details. Cards for work left running have **Stop** on the card itself. Either command opens the dialog even when nothing is running in the background. In that case, the conversation's own row is the only row. If scheduled tasks are on, you can also choose **Schedule a task for this conversation** in the **Scheduled tasks** section. See [scheduled tasks in the Agent map](scheduled-tasks-manage.md#in-the-agent-map).

In Codex, OpenCode and Antigravity conversations, `/tasks` and `/workflows` do not open a dialog. Choose **Table** in the map instead. In Claude Code, OpenCode and Antigravity, clicking a card or table row for an item with no details of its own opens, beside the drawing or tables, a list of everything the conversation started. This applies to a scheduled task, a scheduled prompt, a [wake-up](opencode.md#wake-ups), or a command left running detached. Clicking a subagent or a background command shows its details. To open the same list beside the Codex drawing, click the conversation's own card.

In Claude Code, OpenCode and Antigravity conversations, the list shows these items in order:

- A line below the dialog title shows the subagent count, such as `2 agents`, or reads `Agents and tasks show here while they run.` when the conversation's own row is the only entry in the list.
- The conversation's own row shows its title (`This session` if it has no title yet), the label `Main agent`, the model, and the number of tokens in context (`0 tokens in context` before the first reply).
- Subagent rows follow the conversation's row without a section heading. In Claude Code, a working subagent's row shows the last step Claude Code reported for it, such as `Reading src/a.js` or `Bash · Run the tests`.
- In Claude Code, background tasks come next under a line that shows their count, such as `1 background task`; other kinds of work left running after the turn have their own sections.

Click the conversation's row to replace the list with its details: whether the main agent is working or idle, its model, its context use, and the number of subagents in each state. Click a subagent's row to replace the list with that subagent's details. From either view, press Esc or click the back button to return to the list.

In Claude Code, if a working subagent has a request waiting, you see that status in its details. Otherwise, the details show `Now` with the call the subagent is running or `Last` with its most recent call. If neither appears, you see the step Claude Code last reported. When you view the subagent's tool calls, each call involving a file shows the file name without its folder.

In Codex conversations, the list shows the conversation's own card, a **Subagents** section, and sections for work left running. Click a subagent to open it in a chat tab. A bell marks a subagent with a reply you haven't read.

On macOS and Windows, the map omits detached commands that the conversation started. See [macOS and Windows](#macos-and-windows).

In the list, each card for work left running starts with a dot followed by the item's title. The dot is green while the item runs. A line below the title shows the item's kind, process ID, and start time. A running item's card also has a **Stop** button. If the page can't stop the item, the button is greyed out and tells you why.

| Agent | Besides a turn's subagents, the map lists | More |
| --- | --- | --- |
| Claude Code | Background commands and Monitors, subagents still running after the turn, `claude -p` workers, `claude --bg` sessions, scheduled prompts, and detached commands | [Background work](claude.md#background-work) |
| Codex | Background terminals, commands it detached, `codex exec` runs, `claude -p` workers, `claude --bg` sessions, its wake-up and its goal | [Wake-ups](codex.md#wake-ups), [Goals](codex.md#goals) |
| OpenCode | Commands OpenCode moved to the background, detached commands, `opencode run`s, and its wake-up | [OpenCode](opencode.md), [Wake-ups](opencode.md#wake-ups) |
| Antigravity | Work still running after a turn, such as commands detached from Antigravity's process. `agy` itself reports no such work. If Antigravity didn't name the process running an item, the **Stop** button on its card is greyed out, and hovering over it shows `Antigravity did not say which process runs it.` | [Antigravity](antigravity.md) |

#### Selections, links, images and the page menu

On Claude Code and OpenCode pages, selecting text in a reply shows a bar beside the selection. Select **Quote** to put the text in the message box with `> ` before each line. With any agent, **Quote Reply Text** in the selection's right-click menu does the same. In Claude Code, the bar also has **Side question**; see [Side questions and suggestions](claude.md#side-questions-and-suggestions).

Right-click a web link in a reply and select **Open in Integrated Browser** to open it in VS Code. In versions without an integrated browser, the link opens in **Simple Browser**. Right-click a file link for **Reveal in Explorer View**, or select **Copy Link** for either kind of link.

Right-click elsewhere on the page and select **Add to Group...** (on a Claude Code, Antigravity or OpenCode page, **Add Session Tab to Group**) to put the conversation in a group in the **Conversations** sidebar. Choose an existing group or select **New group…** and name it. On such a page in an editor tab, the menu also has **Mark Session as Unread**, and on a Claude Code or OpenCode page **Rename Session Tab**.

Click an image displayed smaller than its real size to open it over the page, as large as the panel allows. In Claude Code and OpenCode, the image opens in a box headed by its name, which matches the card's label for images you paste or send: `Image` for one image or `Image 1`, `Image 2` and so on for several in one message. Select **Open in editor** to view the image in an editor tab beside the conversation. To close the box, select **Close preview**, press Esc or click outside it.

The Codex preview shows **Download image**, zoom buttons and the alt text. If the reply has several images, use **Previous image** and **Next image**. Press Esc or click anywhere except a button to close the preview.

### Permission requests

A shell command's permission request and its tool call row show the agent's description of the command. Open the row's details to see the command itself.

On a Codex, OpenCode or Antigravity request card, a `«U+XXXX»` code in a thin box marks a command character that changes text direction, has zero width or is a control character. The same codes appear in the shell call row above the card, in its tooltip and in the expanded row's command box. After a denial, they also appear on the **Permission** line. Claude Code request cards match the official extension: they show codes only for characters that change text direction, and a command containing one is read-only. Zero width and control characters appear as they are, each in a thin box, and do not prevent editing. Tabs, line breaks and joiners in emoji sequences keep their usual form, as do characters used within words in some scripts, such as a zero width non-joiner in Arabic.

An OpenCode request card offers **Allow once**, **Allow in this project** and **Deny**. Choosing **Allow in this project** has the same effect as OpenCode's **Always allow**. OpenCode stops asking about similar requests. With OpenCode 2.0.29 or later, [**Permissions**](opencode.md#permission-rules-mcp-servers-skills-and-instructions) lists those rules and removes them. If you type in **Tell OpenCode what to do instead**, the request is denied and your words go to OpenCode as your next message.

On a Codex request card, the **Tell Codex what to do instead** box appears below the numbered answer buttons. The box takes the next number in the sequence. For a command request, the last answer is **Deny and stop the turn**. Press the box's number to move focus into it, or press Esc in the box to return focus to the card without answering the request.

If you type in the box and press Enter, the request is denied as with **Deny**. What you typed appears in the conversation as a message from you to Codex. Choosing **Deny** or **Deny and stop the turn** also sends what you typed.

With **Deny**, Codex continues the turn and uses your words in it. Your words start a new turn if the current turn ends before Codex can use them or if you choose **Deny and stop the turn**. The box does not appear on a subagent's request or on an MCP server's request to open a link.

#### Where a request's diff opens

In Claude Code, Antigravity and OpenCode, a request's diff opens in its existing tab if it has one. Otherwise, the diff opens where Claude Code's own panel would open: outside the conversation's group, the first choice is a group showing the file, followed by the group of the text editor you last used, then the leftmost group with an editor in front, and finally the leftmost group with a web page or nothing in front.

If no group matches, the diff opens in a group with a terminal in front, or in a new group beside the conversation if there is none. In Codex, a request's diff opens beside the conversation.

A Claude Code request's diff has the same title as one from Claude Code's own panel, for example `pyproject.toml · Claude Code`. If several requests are waiting, only the first diff opens automatically; the next opens when you answer the first request. If the conversation's tab isn't in front, the diff for the next waiting request opens behind the front tab of its group and doesn't take focus. When you switch back to the conversation, the diff comes to the front of its group.

#### Answering in the diff

On a Codex, OpenCode or Antigravity page, select **View diff** on a request's card to open its diff or bring it to the front; Claude Code's cards have no **View diff** because the diff opens by itself, as in Claude Code's own panel. In a Claude Code diff, the title bar has **Accept Proposed Changes** and **Reject Proposed Changes**. To review changes individually, use **Accept this change** or **Reject this change** on a change's bar, or **Accept Change at Cursor** or **Reject Change at Cursor** in the editor's context menu. If you reject some changes and then allow the request, only the remaining changes apply.

For a file edit in OpenCode or Antigravity, the diff's title bar has **Allow Once**, **Allow in This Project** and **Deny**. In Codex, the middle button is **Allow All Edits** (see [Permissions and approvals](codex.md#permissions-and-approvals)). You can give the same answers from the request card.

When a conversation's history appears, a request opens its diff only if it's the first request still waiting for your answer in a Claude Code conversation, as in Claude Code's own panel; after you reload the window, a request can still be waiting only if conversations run in the background (`agentTower.chat.runInBackground`, on by default). You see this history when you open the conversation in a chat tab or the **Agent Tower Chat** view. If the conversation is open elsewhere, you see it below the banner. On a Codex, OpenCode or Antigravity page, select **View diff** on an answered request to see its change without the response buttons.

## Images in replies

You can view local PNG, JPEG, GIF, WebP and SVG images in a reply when the agent uses an absolute path or a `file://` URL. Replies can also show images from `data:` URLs. The chat page can't resolve a relative path because it doesn't know which folder the path starts in. The limit per image is 8 MB.

When you use Remote-SSH, the chat page reads the file on the remote machine where the agent wrote it. If the page can't read an image, it shows the reason and the path instead.

The chat page doesn't load images from `http` or `https` addresses. You see a link with the image's alt text, or its address if it has no alt text. Hover over the link to see `Web images are not loaded here. Click to open in the browser.`

The [work plan](work-plan.md) plugin tells the agent where to save images it wants to show you. Each conversation has its own folder:

- Claude Code: `~/.claude/scratch/<project folder>/<session id>/`, where `<project folder>` is the folder under `~/.claude/projects/` that holds the conversation's transcript.
- Codex: `$CODEX_HOME/scratch/<folder>/<session id>/`, where `<folder>` is the conversation's folder with each character other than a letter or digit replaced by `-`.
- OpenCode: `~/.agent-tower-chat/scratch/<session id>/`

The plugin gives this instruction once per conversation, and again after a compaction, only to conversations shown on a chat page.

`agentTower.chat.replyImages` is on by default. With it off, each reply image shows as its alt text and path, and the plugin stops telling the agent where to save images. Images you send yourself still appear.

## Settings

These settings apply to the chat pages of all four agents; for settings specific to one agent, see [Claude Code](claude.md), [Codex](codex.md), [Antigravity](antigravity.md#settings) and [OpenCode](opencode.md#settings). Settings you changed in the extensions Agent Tower replaces carry over as described in [Your settings](migrate.md#your-settings).

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.engine` | `auto` | Sets the agent on the **New** bar until you pick one from its menu. The values are `auto`, `claude`, `codex`, `antigravity` and `opencode`. See [Start a conversation](#start-a-conversation) |
| `agentTower.chat.claudeNewConversationModel` | empty | The model new Claude Code conversations start with; empty for the one you used last: [Model and effort of new conversations](#model-and-effort-of-new-conversations) |
| `agentTower.chat.claudeNewConversationEffort` | empty | The effort new Claude Code conversations start with; empty for the one you used last with the model: [Model and effort of new conversations](#model-and-effort-of-new-conversations) |
| `agentTower.chat.codexNewConversationModel` | empty | The model new Codex conversations start with; empty for the one you used last: [Model and effort of new conversations](#model-and-effort-of-new-conversations) |
| `agentTower.chat.codexNewConversationEffort` | empty | The effort new Codex conversations start with; empty for the one you used last with the model: [Model and effort of new conversations](#model-and-effort-of-new-conversations) |
| `agentTower.chat.antigravityNewConversationModel` | empty | The model new Antigravity conversations start with; empty for the one you used last: [Model and effort of new conversations](#model-and-effort-of-new-conversations) |
| `agentTower.chat.antigravityNewConversationEffort` | empty | The effort new Antigravity conversations start with; empty for the one you used last with the model: [Model and effort of new conversations](#model-and-effort-of-new-conversations) |
| `agentTower.chat.openCodeNewConversationModel` | empty | The model new OpenCode conversations start with; empty for the one you used last: [Model and effort of new conversations](#model-and-effort-of-new-conversations) |
| `agentTower.chat.openCodeNewConversationEffort` | empty | The effort new OpenCode conversations start with; empty for the one you used last with the model: [Model and effort of new conversations](#model-and-effort-of-new-conversations) |
| `agentTower.chat.autosave` | `true` | Saves edited files before a message is sent or a request is allowed, so the agent works with the text you see. A message waits at most 10 seconds for the save |
| `agentTower.chat.attachOpenFile` | `true` | Sends a reference to the file open in the editor with your messages. In a Codex conversation this is its IDE context: off, neither the file nor your open tabs are sent |
| `agentTower.chat.attachSelection` | `true` | Sends your editor selection with each message. When this setting is off, you can add your selection by clicking the pill that shows it under the message box or by pressing Alt+K. In a Codex conversation the selection is part of the IDE context |
| `agentTower.chat.useCtrlEnterToSend` | `false` | Sends with Ctrl+Enter (Cmd+Enter on macOS) and makes Enter start a new line |
| `agentTower.chat.ctrlJInsertsNewline` | `true` | Ctrl+J starts a new line in the message box of a Claude Code, Antigravity or OpenCode conversation. Off, Ctrl+J goes to VS Code, which toggles the panel on Windows and Linux |
| `agentTower.chat.contextUsageThreshold` | `0` | Shows the context ring once more than this percentage of the context window is in use; `0` shows it from the first reply |
| `agentTower.chat.escapeStops` | `true` | Esc stops the agent while it works; with the setting off, only the Stop button does. Esc still closes menus and declines a waiting request or question |
| `agentTower.chat.dailyTip` | `true` | Turns the day's tip on or off, including on pages you already have open. When you turn it off, Claude Code shows its own tips at random after your first message, and the other pages show their usual prompts. See [The day's tip](#the-days-tip) |
| `agentTower.chat.respectGitIgnore` | `true` | Leaves the files git ignores out of the `@` list. Files git tracks are listed either way |
| `agentTower.chat.replyStreaming` | `paragraphs` | Controls when text appears as a reply streams. With `paragraphs`, the first paragraph appears as it streams, just as in the Claude Code panel. Each later paragraph appears when the blank line that follows it arrives. Lists appear a few items at a time. With `lines`, a line shows once it ends, or after a second if it is still being written. Both modes show any remaining text as soon as the reply stops. The `asItArrives` mode shows each piece of the reply as it arrives. If you change the setting while a reply is streaming, the change takes effect when the next piece arrives. The Claude Code, Codex and OpenCode chat pages share this setting. At the right end of the status bar, you see a quotation mark icon followed by `Replies:` and **By paragraphs**, **By lines** or **As it arrives**; click the label to choose how replies stream |
| `agentTower.chat.showFixActions` | `true` | Shows **Fix with Agent Tower** among the quick fixes on an error or a warning, and on a failed test |
| `agentTower.chat.foldedMessageLines` | `8` | How many lines of your messages, and of those a [supervisor](supervisor.md) sends for you, show before the rest folds behind **Show more**. A folded message hides its blank lines until it is opened |
| `agentTower.chat.pinPrompt` | `true` | Keeps your message pinned at the top while you scroll through its reply. In Claude Code and OpenCode, a reply or tool call you jump to, such as a bookmarked reply, appears below the pinned message. As in Claude Code, the message stays unpinned if there isn't room to show it and much of its reply. This can happen in a short window or above a tall message box |
| `agentTower.chat.transcriptWidth` | `wide` | How wide messages and the message box can get: up to 768 pixels with `narrow`, 960 with `medium`, 1280 with `wide`. With `full`, messages fill the panel or tab and the message box is up to 680 pixels wide, centred |
| `agentTower.chat.focusView` | `false` | Focus view for a new conversation: your messages and every reply, with one line in place of each run of tool calls. Each conversation keeps its own; the **Focus** button and Ctrl+Alt+F switch the one in front |
| `agentTower.chat.userMessageColor` | empty | The text colour of your own messages, as a CSS colour such as `#4fc1ff` or a theme colour such as `var(--vscode-textLink-foreground)`. Empty keeps the theme's colour |
| `agentTower.chat.preferredLocation` | `panel` | Where **Open** shows the chat: `panel`, a chat tab in the editor area (the value Claude Code's `claudeCode.preferredLocation` uses for an editor tab, not the bottom panel), or `sidebar`, the [chat sidebar](#open-a-conversation-in-the-sidebar). The **New ... Conversation** commands set it to `panel`; **Open the Chat Sidebar** sets it to `sidebar` |
| `agentTower.chat.tabBarButton` | `tab` | What the Agent Tower button in an editor's title bar opens: `tab`, **Open**; `sidebar`, the chat sidebar; `off`, no button. **Open Codex** follows it too, and `off` also leaves out the hourglass button, the dependency graph's button beside it and the **Show Global Conversations** button after that |
| `agentTower.chat.openOnStartup` | `false` | Shows the chat sidebar once the window has started |
| `agentTower.chat.timestamps` | `true` | Shows the time above each of your messages and with each block of a reply: under a reply's words, on the line of its copy and bookmark buttons. In Claude Code and OpenCode, rows for completed operations such as tool calls show their start and end times, as in `08:41:47→08:42:48`. A question the agent asks you shows both times after you answer or dismiss it. Other reply rows show how many seconds after your message they appeared |
| `agentTower.chat.turnFigures` | `true` | Shows a turn's duration, context share, cost and model beside the time on its last reply; on Claude Code, Antigravity and OpenCode pages, each reply block and thinking row also shows its own figures, without the duration. In a conversation narrower than about 600 pixels, the line under a reply keeps only the time, duration and context share; hover over the figures to see the cost and model |
| `agentTower.chat.replyDuration` | `true` | Shows how long a turn took, first in its figures |
| `agentTower.chat.contextShare` | `true` | Shows how much of the context window the turn used, such as `ctx 5%`, or the tokens it used, such as `ctx 12.3k`, when the agent doesn't report the window's size |
| `agentTower.chat.cost` | `true` | Shows the conversation's total cost up to that row (for example, `cost $0.19`) only when the agent reports it |
| `agentTower.chat.modelName` | `true` | Shows the model and effort in the figures |
| `agentTower.chat.subAgentTags` | `true` | Shows beside a row the name of the subagent it came from |
| `agentTower.chat.focusViewButton` | `true` | Shows the **Focus** button in the message box's toolbar; Ctrl+Alt+F works either way |
| `agentTower.chat.viewFilter` | `true` | Shows the subagent filter in the message box's toolbar; off shows every row |
| `agentTower.chat.conversationNavigation` | `true` | Shows the rail on the right edge that moves between your messages, and its list of them. Without it, `,` and `.` do not move between messages either |
| `agentTower.chat.userMessageEdge` | `true` | Marks your own messages with a bar down their leading edge and a light fill in the page's colour: orange on a Claude Code page, green on a Codex page, blue on an OpenCode page, magenta on an Antigravity page |
| `agentTower.chat.infoButton` | `true` | Shows the information button in the message box's toolbar, with the session ID, the process ID, the folder, and where the transcript is. In an OpenCode conversation it also shows the version of OpenCode running it, and **Copy all** copies every row at once |
| `agentTower.chat.lowContextOutline` | `true` | Outlines the context ring once little of the context window is left |
| `agentTower.chat.contextMeter` | `true` | Shows the context ring in the message box's toolbar, with its details on hover |
| `agentTower.chat.detachedCommands` | `true` | Lists the commands a conversation left running detached in its Agent map and counts them on the background pill |
| `agentTower.chat.lockEditorGroups` | `true` | Opens a new chat tab in a group of chat tabs and locks that group unless it holds other tabs too: [Where a new chat tab opens](#where-a-new-chat-tab-opens) |
| `agentTower.chat.openSessionsInActiveGroup` | `false` | Opens a conversation you pick in a list in the editor group you are in: [Open a conversation](#open-a-conversation) |
| `agentTower.chat.scrollToBottomOnSend` | `true` | Scrolls the page to its end when you send a message; otherwise the page stays where you are reading |
| `agentTower.chat.typingDelay` | `true` | Times each key you type into the message box, from the key going down to the end of the frame that shows it, for **Show Typing Delay** and the log. The page keeps the latest 300 times in memory and writes none of them to disk. Off, no key is timed |
| `agentTower.chat.typingDelayLogAbove` | `50` | If a key takes longer than this many milliseconds to show, the **Agent Tower Chat** log records the conversation, the number of rows in the page's log, how long the key took to show and the kind of key (such as `letter`, `Shift+Enter` or `Backspace`). It never records what you typed |
| `agentTower.chat.spinnerVerbs` | `{"mode": "append", "verbs": []}` | The words that start the line shown while a turn runs (`Working` by default), one per turn. `append` adds yours to the built-in ones, `replace` shows only yours. With none listed, a Claude Code conversation uses `spinnerVerbs` from Claude Code's settings |
| `agentTower.chat.chime` | `true` | Plays a short sound when a turn finishes or stops for you. The note button in the toolbar switches it |
| `agentTower.chat.chimeButton` | `true` | Shows the note button in the message box's toolbar |
| `agentTower.chat.reopenDroppedTabs` | `true` | Reopens the chat tabs VS Code did not restore when the window opened again, and closes any tab you had closed that VS Code brought back, as [Open a conversation](#open-a-conversation) describes |
| `agentTower.chat.enableNewConversationShortcut` | `false` | Makes Ctrl+N (Cmd+N on macOS) in a chat tab or the Agent Tower Chat view start a conversation with the agent shown there, except in a Codex conversation. Off, the key is VS Code's New File there too |
| `agentTower.chat.reopenClosedSessionShortcut` | `true` | Makes Ctrl+Shift+T (Cmd+Shift+T on macOS) reopen the conversation you closed last, if nothing else was closed after it. Off, the key is VS Code's Reopen Closed Editor |
| `agentTower.chat.commentCodeLens` | `codex` | Which agent's **Implement with ...** link appears above TODO comments (`claude`, `codex` or `opencode`), or `off` for none; see [Start a conversation](#start-a-conversation). This setting replaces `agentTower.chat.codex.commentCodeLens`. Agent Tower copies the old value once in your user and workspace settings. On becomes `codex` and off becomes `off` |
| `agentTower.chat.planBar` | `true` | Shows the [plan bar](plan-bar.md) above the message box |
| `agentTower.chat.conversationLinks` | `true` | Turns another conversation's title or session ID in a reply into a link that opens it |
| `agentTower.chat.replyImages` | `true` | Draws the images a reply gives by an absolute path, a `file://` address or a `data:` URL: [Images in replies](#images-in-replies) |
| `agentTower.chat.supervisorBadgeLanguage` | `auto` | Language of the sender labels, such as `Sent by` and `supervisor · not from you`, the name over Agent Tower's notices (`Agent Tower notice`), the `N updates` line and **Show all** on a [supervisor's page](supervisor.md#notices-on-the-supervisors-page), and of the notice shown when a supervisor changes a conversation's model: `auto` (VS Code's display language), `chinese` or `english` |
| `agentTower.chat.workPlan` | `true` | Keeps a [work plan](work-plan.md) in each Claude Code, Codex and Antigravity conversation and each OpenCode 2 conversation. Used only in the Custom [token mode](token-costs.md) |
| `agentTower.chat.workPlanOfferMinTurns` | `3` | How many messages you must have sent before a conversation without a work plan is offered one |
| `agentTower.chat.workPlanOfferMinToolCalls` | `25` | How many tool calls one turn must make before that offer |
| `agentTower.chat.workPlanQuietWhenReplyMatches` | empty | A regular expression (Python syntax). Agent Tower doesn't support a few constructs, including conditional groups and flags that apply to only part of the pattern. A pattern that uses an unsupported construct matches nothing. When the latest reply matches it, the work plan skips its reminders around compaction and its notes on the [time zone](token-costs.md#what-each-feature-adds) and reply images |
| `agentTower.chat.conversationBrief` | `true` | Has the model keep a [brief](conversations-panel.md#see-where-a-conversation-stands) of each Claude Code, Codex, Antigravity and OpenCode conversation in its plan. Used only in the Custom token mode |

## Commands

In the **Command Palette**, look for titles starting with `Agent Tower: `, such as **Agent Tower: New Conversation**. [Commands](settings.md#commands) lists which commands are in the **Command Palette** and where else you can use each one. You can use each command in the table in conversations with at least two of the four agents. Commands that only one agent has are in [Claude Code](claude.md), [Codex](codex.md), [Antigravity](antigravity.md#commands) and [OpenCode](opencode.md#commands). [Conversations in the background](background.md#commands) has **Stop Background Conversations** and **Restart Background Process**.

| Command | What it does |
| --- | --- |
| **New Conversation** | Starts a conversation; [Start a conversation](#start-a-conversation) says which agent |
| **Open** (the Agent Tower button in an editor's title bar, three panels joined by lines as on Agent Tower's Marketplace icon) | With `agentTower.chat.preferredLocation` set to `sidebar`, shows the [chat sidebar](#open-a-conversation-in-the-sidebar). Otherwise brings the chat tab you used last to the front. If you have no chat tab open, a conversation starts in a tab with the agent shown on the **New** bar, even if the Agent Tower Chat view shows an unused new-conversation page |
| **Open Temporary Conversation** (also the hourglass after the Agent Tower button in an editor's title bar, hidden in Restricted Mode or while `agentTower.chat.tabBarButton` is `off`) | Starts a new [temporary conversation](temporary-conversations.md#from-the-editor-title-bar) where **Open** would start one, except that Claude Code always opens in a tab. It uses the agent shown on the **New** bar if it can start temporary conversations, or another agent that can, preferring one that's installed |
| **New Claude Code Conversation**, **New Codex Conversation in a Tab**, **New Antigravity Conversation**, **New OpenCode Conversation** | Starts a conversation with that agent. Once Codex's program is found, the button with Codex's logo and a plus in an editor's title bar runs **New Codex Conversation in a Tab**, while `agentTower.chat.tabBarButton` is `tab` and **New Conversation** does not already start Codex |
| **New Conversation with the Agent Shown** (Ctrl+N, Cmd+N on macOS, in a chat tab or the Agent Tower Chat view other than a Codex one, while `agentTower.chat.enableNewConversationShortcut` is on; Ctrl+Shift+Esc, Cmd+Shift+Esc on macOS, Shift+Alt+Y on Windows) | Starts a conversation with the agent of the conversation in front. With a chat tab in front, Ctrl+N opens a new tab, also while the keyboard is in the Explorer or the bottom panel, as in Claude Code's panel; from the Agent Tower Chat view, it starts the conversation in the view. Ctrl+Shift+Esc always opens a new tab; with Claude Code's own extension installed too, the key stays Agent Tower's in a chat tab, and elsewhere is left to Claude Code's panel when you used that panel more recently. With no chat tab in front it starts the agent **New Conversation** would |
| **Open in New Window** | Starts a conversation as **New Conversation** does, in a tab moved into a VS Code window of its own |
| **Open in Primary Editor** | Starts a conversation as **New Conversation** does, in the editor group of chat tabs or else the active one, without adding or locking a group |
| **New Conversation in the Sidebar** (also `+` in the Agent Tower Chat view's title bar) | Starts a conversation in the [chat sidebar](#open-a-conversation-in-the-sidebar) with the agent **New Conversation** would start. On the view's own page for a new Claude Code or Codex conversation, `+` keeps that page instead |
| **Open the Chat Sidebar** (also the Agent Tower button in an editor's title bar while `agentTower.chat.tabBarButton` is `sidebar`, drawn as the Work plan view's icon) | Shows the chat sidebar with its conversation, and sets `agentTower.chat.preferredLocation` to `sidebar` |
| **Close the Sidebar's Conversation** | Closes the conversation the sidebar shows |
| **Session History** (also the history button in the Agent Tower Chat view's title bar) | Shows the Agent Tower Chat view with the list of your conversations open; the one you pick opens there |
| **Hide Session History** (the history button while the list is open) | Closes that list |
| **Open Conversation** | Lists the folder's conversations and opens the one you pick: [Open a conversation](#open-a-conversation) |
| **Rename Conversation** | Renames the conversation of the active chat tab. An [Antigravity](antigravity.md#limits) conversation's tab and page have no rename item in their menus |
| **Fork Conversation** | Starts a copy of the conversation of the active chat tab |
| **Add to Group...** | Puts the conversation in a group of the Conversations sidebar, one you pick or a new one you name |
| **Copy Link** | Copies the link the page's right-click menu was opened on |
| **Open in Integrated Browser** | Opens that web link in VS Code's integrated browser, or in its Simple Browser in a version without one |
| **Reveal in Explorer View** | Shows the file that link names in the Explorer |
| **Quote Reply Text** | Puts the words selected in a reply into the message box, each line after `> ` |
| **Undo**, **Redo**, **Select All** | In the right-click menu of a text box on Agent Tower's pages, with **Cut**, **Copy** and **Paste**, as in VS Code's own text boxes: undo or redo your typing in that box, or select all of its text |
| **Archive Conversation** | Archives the conversation of the active chat tab; the tab stays open. A Codex conversation that is running a turn or has a wake-up asks first, then stops the turn and removes the wake-up |
| **Choose Model for New Conversations** | Lists the models of every agent, Claude Code's first, then Codex's, Antigravity's and OpenCode's, marks each agent's current starting model (if known) with `New <agent> conversations start with this model` on the second line of its row, and sets the model of new conversations of the agent whose model you pick (`agentTower.chat.claudeNewConversationModel` and the like). If you pick another agent's model, the command selects that agent on the **New** bar. It leaves Claude Code's `settings.json` and Codex's `config.toml` alone: [Model and effort of new conversations](#model-and-effort-of-new-conversations) |
| **Choose How Replies Stream** (also the item at the right end of the status bar) | Lists the three values for `agentTower.chat.replyStreaming` with their descriptions from the Settings editor. The one you use is marked **current**. Picking another value saves it in your user settings, and the status bar label changes to match |
| **Show MCP Servers** | Shows the MCP servers of the conversation in front. For Claude Code and Codex, it lists the servers and their state. For Antigravity, it shows the output of `agy mcp list` ([Antigravity](antigravity.md#commands)). With OpenCode 2.0.29 or later, it lists the servers in OpenCode's configuration, without their state; with OpenCode 1, it shows the output of `opencode mcp list`. `/mcp` runs **Show MCP Servers** in a Codex or Antigravity conversation, and in an OpenCode conversation on OpenCode 1; in Claude Code, `/mcp` opens Claude Code's MCP servers dialog |
| **Show Logs** | Opens the **Agent Tower Chat** output channel with what the background process and the agents' programs logged, their error output included |
| **Show Typing Delay** | For the chat tab in front, shows how long your latest keys in the message box took to appear: the median, the 95th percentile and the slowest of the last 300, and how many keys that is. If no chat page is open, or `agentTower.chat.typingDelay` is off, it says so |
| **Toggle Focus View** | Turns Focus view on or off in the conversation in front; other conversations keep theirs |
| **Focus the Message Box** (Ctrl+Esc, Cmd+Esc on macOS, Alt+Y on Windows), **Back to the Editor** | Move between the editor and the message box of the chat you used last: a chat tab, or the conversation in the Agent Tower Chat view once you click into it, for any agent. Lines you add from the editor go to that chat too. If you have no chat tab open and the Agent Tower Chat view shows an unused new-conversation page, the lines start a conversation in a tab instead. From an editor, the lines you selected go along as an `@` reference; with no chat tab open, a conversation starts. When you used Claude Code's own panel more recently, in a tab, the side bar or the bottom panel, the key is left to Claude Code's panel, so it goes back there |
| **Go to Next Prompt**, **Go to Previous Prompt** (Ctrl+Alt+Down and Ctrl+Alt+Up, Cmd+Alt on macOS, in a chat tab or the Agent Tower Chat view) | Go to your next or previous message. After your last message, **Go to Next Prompt** scrolls to the end |
| **Focus Last Message** | Puts the keyboard focus on the last message of the chat tab in front, for a screen reader to read |
| **Insert @-Mention Reference** (Alt+K), **Add to Conversation** | Insert a reference to the file in the editor, with the lines you selected, in the message box of the chat tab you used last. If you have no chat tab open, a conversation starts in a tab with the agent shown on the **New** bar, even if the Agent Tower Chat view shows an unused new-conversation page. **Add to Conversation** is also in the right-click menus of the Explorer and the Source Control view, for the files you right-click |
| **Fix with Agent Tower** | Puts "Fix this problem in" and the file's lines in the message box of the chat tab you used last, with the problem in a card above the box. On a failed test, puts "Fix this test failure in" and the test's lines, with the failure in the card |
| **Agent Tower: Add Cell to Chat** | In a notebook cell's title bar: puts a reference to the notebook in the message box, and the cell's source and output in a card above it; for a cell that failed, asks to fix it |
| **Resolve Merge Conflicts** | In the title bar of a file with merge conflicts, and on the Merge Changes group of the Source Control view. Close an open merge editor first; the command then puts "Resolve the merge conflicts in" and the files in the message box of the chat tab you used last, without sending |
| **Allow Once**, **Allow in This Project**, **Deny** | Answer an OpenCode, Antigravity or Codex request to edit a file, from the title bar of its diff. A Codex request's diff has **Allow All Edits** in place of **Allow in This Project** |

## Limits

### macOS and Windows

Agent Tower reads `/proc` to find processes a conversation left running. macOS and Windows don't have `/proc`, so the [Agent map](#agent-map) leaves out these processes:

- Commands detached with `nohup` or `setsid`
- `codex exec` runs from a Codex conversation
- `claude -p` workers and `claude --bg` sessions
- `opencode run` sessions from an OpenCode conversation

The background pill doesn't count the processes the **Agent map** leaves out, you can stop them from a terminal, and a Codex conversation is not told when one of them ends.

On every system, Agent Tower lists work the agent itself keeps running in the background and lets you stop it. This includes Claude Code's background tasks and commands Codex still runs after a turn.

On macOS and Windows, you can see a `claude -p` worker started by a Claude Code conversation in the **Agent map** when the command gives the worker's session ID in `--session-id` or `--resume`, or returns it as `session_id` in its JSON output. Otherwise, the **Agent map** leaves the worker out. On Windows, select **Stop** on the worker's card to end the worker and the processes it started.

On Windows, OpenCode and Claude Code don't get the time zone note described in [Token costs](token-costs.md#what-each-feature-adds), so the agent goes by the clock of the machine it runs on. If your time zone matters, tell the agent in a message.

## See also

- [Conversations in the background](background.md)
- [Claude Code](claude.md), [Codex](codex.md) and [OpenCode](opencode.md)
- [Conversations sidebar](conversations.md)
- [Settings and commands](settings.md)
- [Known limits](known-limits.md#restricted-mode)
