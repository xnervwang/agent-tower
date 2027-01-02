# Claude Code conversations

Agent Tower starts Anthropic's `claude` program and displays your conversation on its own chat page. Whether you view the chat page in an editor tab or in the sidebar's Agent Tower Chat view, you answer Claude Code's permission requests and questions there. With Claude Code installed, you can start a conversation from the New bar in the Conversations sidebar.

In Agent Tower, `claude` uses the same settings and files as it does when you work in Claude Code's panel in VS Code. See [Coming from the Claude Code extension](#coming-from-the-claude-code-extension).

[Chat pages](chat.md) covers the features you can use with all agents: starting and opening conversations, the message box, the `/` list, `@`, attachments, **Find in session** and images in replies. For the other two agents, see the chapters on [Codex conversations](codex.md) and [OpenCode conversations](opencode.md).

![A Claude Code conversation on Agent Tower's chat page, with a reply holding a table, the plan bar and the message box](../images/shots/claude-chat-page.png)

## The `claude` program

Agent Tower first looks in the Claude Code extension for the `claude` program its panel runs. Without that extension, Agent Tower uses the first `claude` it finds on `PATH`. If it finds none there, it checks the locations where Claude Code's installers put the program. You can name another program in a channel, one of the ways to start `claude` you list in `agentTower.chat.claude.channels`; see [Choose how claude starts](#choose-how-claude-starts).

If Agent Tower cannot find `claude`, starting a Claude Code conversation opens a dialog that offers to install it. **Install Claude Code** runs Anthropic's install script in a VS Code terminal. To install it yourself, see [Install Claude Code](install-agents.md#claude-code).

### Version check

Run **Agent Tower: Show Status**. Its Claude Code line tells you where Agent Tower found the program and compares your version with Claude Code 2.1.346, the release used to check Agent Tower's support for Claude Code.

If you have a newer version, the line says Agent Tower's support for that version has not been checked yet. If your version is older, it asks you to update Claude Code because parts of the chat page may not work with it.

If an older `claude` exits before it answers, the error says your version is older than 2.1.346 and may not recognize the options the chat page uses to start it. It asks you to update with `claude update` or the method you used to install it. To use a newer `claude`, set `program` for your channel in `agentTower.chat.claude.channels` to its path.

### Environment and lifetime

`agentTower.chat.claude.usePythonEnvironment` is on by default. When enabled, this setting makes Agent Tower start `claude` in the virtual or Conda environment selected by the Python extension, if it has selected one for the conversation's folder. Like Claude Code's panel, Agent Tower sets `VIRTUAL_ENV` and puts the environment's `bin` folder (`Scripts` on Windows) first on `PATH`.

Agent Tower does not start the Python extension to get the selected environment. It uses the selection once the extension starts on its own, for example when you open a Python file. Your choice of a different environment or a change to this setting takes effect when you start or reopen a conversation.

Agent Tower sets `CLAUDE_CODE_SESSION_NAME` to the conversation's title.

When no window has shown a conversation for five minutes and its `claude` process has nothing to do, Agent Tower stops the process. Your next message starts `claude` again on the same session.

## Start a Claude Code conversation

On the **New** bar at the top of the **Conversations** sidebar, click the button with the current agent's logo (tooltip: `Choose the agent of a new conversation`), pick **Claude Code**, then click **New in tab**. From a Claude Code conversation, you can also use `/new` to start another in a new chat tab. If the page asks how you want to sign in, or Claude Code refuses your first turn because you haven't signed in, see [Sign in](#sign-in).

To use Claude Code with **New Conversation**, pick Claude Code on the **New** bar in the **Conversations** sidebar or set `agentTower.chat.engine` to `claude`. If you leave the setting at `auto` (the default) and haven't picked an agent, Agent Tower checks for the `claude` command first. See [Start a conversation](chat.md#start-a-conversation).

The model and effort new Claude Code conversations start with are `agentTower.chat.claudeNewConversationModel` and `agentTower.chat.claudeNewConversationEffort`: [Model and effort of new conversations](chat.md#model-and-effort-of-new-conversations). Picking a Claude Code model with **Choose Model for New Conversations** also selects Claude Code on the **New** bar.

To open an existing conversation in a chat tab, right-click its Claude Code row in the Conversations sidebar and choose **Open in Agent Tower Chat**.

If you have the conversation open in Agent Tower in another VS Code window, the chat tab offers to take it over. When the conversation is open in Claude Code's panel or a terminal running `claude`, the tab shows its history below the banner `Open in <where>. This tab opens it here once it is closed there.` To retry, click **Try again** in the banner, select the conversation again from a list or use **Open Conversation**.

### When another program adds turns to an open conversation

If Claude Code's panel, a terminal running `claude`, or another program adds turns, you see them in your open chat tab. Agent Tower's running `claude` process doesn't know about them. It stops as soon as its own turn ends if no permission request, question or dialog needs an answer from you. Your next message starts a new `claude` process that reads the whole conversation.

If Agent Tower and another program run a turn of the same conversation at the same time, the transcript splits into two branches and Claude Code follows only one. Agent Tower redraws your tab from the transcript when it adds the other program's turn to your tab. Any turn you could see on the branch Claude Code left behind disappears from the tab. Claude Code's panel reloads the whole page from the transcript when it adds turns from another process.

Scheduled prompts and background work don't delay the switch to a new `claude` process. The new process runs the session's scheduled prompts; a `/loop` wake-up ends with the old process. Background commands, monitors and subagents inside the old process stop with it. A conversation line names them, and Claude Code records that they stopped so the new process knows. `claude --bg` sessions and detached commands run outside the old process and keep running.

#### Messages sent before the switch

Messages you send before the switch wait at the end of the conversation, marked `Queued`. During a turn, the line above the queued messages reads `Another program added to this conversation. These messages go to a new Claude Code process once the current turn ends. Switch now stops the current turn and sends them at once.` Select **Switch now** to end the turn and shut down the old process without waiting.

When your conversation runs in [Agent Tower's background process](background.md) (the default), closing the tab or reloading the window preserves both the queued messages and the line above them. When you reopen the conversation, Agent Tower sends each message that didn't reach its background process exactly once.

#### When the conversation is open elsewhere

If you have the conversation open elsewhere in Claude Code, the line tells you where to close it: `This conversation is open in Claude Code's panel. These messages go once you close it there.` Agent Tower checks every few seconds. Your messages stay `Queued` until it detects that you've closed the conversation there, or until you choose **Open here anyway**.

After your message has waited two seconds, the line shows the notice from Claude Code's panel. The **Open here anyway** button appears underneath. If you have the conversation open in the panel, the notice reads `This conversation is open in Claude Code's panel. Using it in two places at once can mix up its messages. These messages go once you close it there or choose Open here anyway.`

Select **Open here anyway** to start Agent Tower's `claude` process and send your queued messages while the conversation is still open elsewhere. Later messages start the process without waiting. This continues until Agent Tower next detects that no other process has the conversation open.

To keep a queued message from being sent, hover over it and select **Remove from queue**.

#### When an earlier background process leaves Claude Code running

If your Claude Code conversation runs in Agent Tower's background process, replacing that process (for example, during an update) can leave a `claude` process running with the conversation open. If the current background process can't send it messages or read its replies, the old `claude` process stays open after its turn, waiting for input that never comes. You can follow each turn in the tab as `claude` writes it to the transcript, and the tab shows the conversation as working during the turn and idle afterward. On Windows, Agent Tower can't distinguish this process from one that exits when its turn ends, so the tab shows the conversation as working until the process exits.

A message you send waits at the end of the conversation, marked `Queued`. The line above it reads `This conversation goes on in Claude Code process <pid>, which an earlier Agent Tower background process left running. No window here can reach that process, so these messages go once it is stopped.` Here, `<pid>` is the process ID. A [supervisor](supervisor.md) or another conversation that tries to send a message gets a notice that the message wasn't sent. The notice identifies the process that has the conversation open and says you can stop it. Select **Switch now** on the line above your queued messages to stop the old `claude` process, or select **Stop** in the tab while the conversation shows as working. Background commands, monitors and subagents in the old process stop with it. After it exits, the current background process starts a new `claude` process and sends it your queued messages as a new turn.

### Before your first message

You may see **Learn Claude Code**, a checklist of five things to try. As in the panel, the checklist appears only when Claude Code uses its saved claude.ai account to sign in and analytics are on. Either the `DISABLE_TELEMETRY` or the `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` environment variable turns analytics off. The checklist does not appear with Amazon Bedrock, Google Vertex AI, Microsoft Foundry or an API key.

Choose **Show me** for prompts to start with. The checklist replaces the list of recent conversations. To return to that list, choose **Hide onboarding** or turn on `agentTower.chat.hideOnboarding`. To explore the chat pages, open **Get started with Agent Tower** under **Walkthroughs** on VS Code's **Welcome** page.

If the branch checked out in the conversation's folder has an open GitHub pull request, the empty page of a new conversation can show `Review PR #<number>`. Click the line to put `/code-review <number>` in the message box without sending it. Use the close button to dismiss the line.

Agent Tower runs the GitHub CLI command `gh pr view` in the conversation's folder only if you trust the workspace and that folder is inside one of the workspace folders. Agent Tower and Claude Code's panel both keep the result for that folder and branch for ten minutes. To see the line, you need `gh` installed and signed in.

![A new Claude Code conversation's page with recent sessions and the message box](../images/shots/claude-new-page.png)

### Folder trust

Before starting `claude`, Agent Tower checks folder trust as Claude Code's panel does. If the folder is untrusted, VS Code shows `Trust this folder in Claude Code?` The box explains what Claude Code can read. Choose **Trust folder** to start the conversation and save trust in Claude Code's `.claude.json`. In a Git repository, the repository root is the folder recorded as trusted.

If you choose **Don’t trust** or close the box, no session starts and your message reappears where you typed it. Above the message box, you see `This folder isn’t trusted, so Claude Code doesn’t start a session here.` and a **Review trust** button. The window asks about that folder again only if you click **Review trust** or reload the window. For your home folder, Claude Code does not save your choice unless `.claude.json` already lists it as trusted, so each new window asks again. Claude Code doesn't start while the folder is untrusted, so the model and mode buttons under the message box read `Model` and `Mode` in a faded colour. Hover over `Mode` to see `The mode shows when Claude Code is ready`. Once you trust the folder and Claude Code starts, the buttons show the current model and mode. The buttons work the same way in Claude Code's panel.

#### Messages and later starts

If a message from a [supervisor](supervisor.md) or another conversation comes to a conversation whose folder you haven't trusted in this window, Agent Tower doesn't deliver it or put it in the message box. The sender sees `Claude Code does not trust its folder yet, so no session starts until the user answers in its chat page`. Once you choose **Trust folder**, the conversation takes messages again, and you or a supervisor that leads it can pass the message on. An answer you send from the **Answer** view in the meantime is yours, so it waits in the message box if the box is empty, and you press Enter to send it once you've trusted the folder.

If no chat page is open in any window, the message reaches the conversation and `claude` uses only your user settings. It skips `.claude/settings.json`, `.claude/settings.local.json` and `.mcp.json`.

Agent Tower checks trust again when you reopen a conversation from a list or continue after [Agent Tower's background process](#the-background-process) restarts. It also checks when a supervisor resumes the conversation or a message from another conversation opens it. If Claude Code saved trust, `claude` starts without asking and uses the folder's settings, including allow rules in `.claude/settings.local.json`. When you trust a folder in a window, that trust covers every conversation in the folder until you reload the window.

## What a Claude Code conversation shows

Along with the usual chat features, you see the same rows, cards and dialogs as in Claude Code's panel.

### Tool calls

Each call in a turn has its own row. A `Bash` row shows the description the agent gave the command. Without a description, the row shows Claude Code's label for the command, such as `List src` or `Run tests`, or just `Bash`. It starts open, with the command and its output.

You'll find the file name in a `Read` row. For tools outside Claude Code's built-in set, the row shows the tool's name. If the call has a short field such as a description, you see that too. Once the call ends, the row opens on the other fields and the result.

To view a change in VS Code's diff editor, hover over the open `Edit` or `Write` row and click the **Open diff** icon that appears at the right end. If a `Write` creates a file, click **Open in editor** in the same spot to see the new text in its own tab. In the diff, you see the whole file if it still contains the edit. If the file no longer contains the edit or the `Write` is very large, you see only the changed parts (see [Limits](#limits)). If a `Write` replaced a file, the left side shows the file as it was before the write.

#### Subagent rows

For an `Agent` call, look in the row for the subagent's name. While a background subagent works, the right end of the row shows the step Claude Code last reported, such as `Reading a.js`; a subagent the turn waits for shows nothing there until it ends.

While the turn waits for the subagent, you see its messages and calls under that row. Each call appears open as it would in its own row, showing the command and its output or the tool's fields and result. If a search finds nothing, `No matches found` appears at the right. You don't see messages or calls under a background subagent's row. When you reopen the conversation, those details are absent from all subagent rows.

One Claude Code reply can start several of these subagents; while the turn waits for them, you see their messages and calls in arrival order under the last of that reply's subagent rows.

When a command the subagent runs fails, you see its exit code, such as `Exit code 1`, on the right of the command's row. The output below omits that line. If you stop the command, you see `Stopped` on the right, and the box below shows only the command.

#### When a subagent finishes

When the turn finishes waiting for a subagent, the right end of its row is empty unless the call fails (`Failed`) or you stop it (`Stopped`). Click the row to open it. You see only the prompt the subagent was given, after the label `Prompt`. What it returned appears there only if the call fails.

When a background subagent finishes, you see the run time Claude Code reports at the right of its row. The run time also appears when you reopen the conversation. Only then do you see a line saying the subagent finished.

#### Other rows

A `ReportFindings` call appears as a **Code review** row. It lists the most severe findings first, with a link to the file and line for each finding.

After the conversation changes a file, a row can show **Diagnostics · Editor problems**. Click **Found N new problems** to see what VS Code reported.

For a `WebFetch` call, the `Web fetch` row links to the address.

For a `WebSearch` call, the `Web search` row ends with a count of the pages the search found, such as `6 results`. Click the count to see a list of page titles, each linked to its page. The row lists no pages if a plugin rewrote the result or the search ran a query other than the one in the call. In either case, the row opens automatically when the search ends, and the box shows exactly what Claude received, including any reminder Claude Code added at the end to cite the sources. If the result ends with `Web search error: <code>`, the row marks the search as failed.

Rows use the same names as in Claude Code's panel, such as `Send message` or `Create task`. The rows for the following calls show more detail:

| Call | Row | What the row shows | Starts open on |
| --- | --- | --- | --- |
| `TodoWrite` | `Update todos` | How many items are done, such as `1 of 2 done` | Doesn't start open |
| `ScheduleWakeup` | `Schedule wakeup` | Its reason and when it wakes, such as `10m · until 09:13` | The call's fields and its result, if the result doesn't say when it wakes |
| `CronCreate` | `Schedule` | Its prompt | One line shows when the job runs, for example `Fri, Jan 1 at 11:06 AM` or `Every day at 9:00 AM`. The job's ID comes last, with `session-only` before it if only this session keeps the job. If the result gives no run time, the row shows the call's fields and its result. |
| `TaskStop` | `Stop task` | The task and the stopped command's description; the command it stopped says **Stopped** | The result, listed one field per line |
| `EnterWorktree` | `Enter worktree` | The worktree's name | Its result. When Claude Code returns it as one text, the row leaves off its closing note that the session now works in the worktree; click the result to open all of it in an editor |
| `ExitWorktree` | `Exit worktree` | What it does with the worktree, such as `keep` | Its result |

When you type a command such as `/cost` in a message, its output appears under the message in a box, with the columns lined up. After you pick a model with `/model`, a line across the log shows the model's name after `Switched to`.

### Replies

A table in a reply sits in a box with rounded corners. If the columns don't all fit, you can scroll sideways inside it.

Mermaid blocks appear as diagrams except for the types listed in [Limits](#limits). Click **Show source** to see the diagram's code; the button then changes to **Show diagram**. Click **Open diagram in editor** to view it in a tab named for its diagram type.

#### Thinking rows

A thinking row shows `Thinking…` while the model reasons, then the elapsed time, for example `Thought for 12s`. When you reopen the conversation from its saved transcript, the row reads `Thought`. Click the row to read the reasoning.

Press Ctrl+O (also on macOS), in the message box too, to open all thinking rows, or to close them if they are all open. New thinking rows follow the state you set with Ctrl+O. If you open or close a row yourself, it stays that way until you press Ctrl+O again. Opening the last thinking row while the model is still working also opens any thinking rows that follow.

In some thinking blocks, the model writes to you between steps. Claude Code marks these blocks as narration. You see the text in a thinking row until the full block arrives. As in the Claude Code panel, the text then replaces the row. It has the same color and size as a reply and the same timestamp line above it. The text ends with `· summary` in smaller grey type. Like a tool call's row, it has a grey dot on the line that joins the turn's steps, and its text lines up with the calls' names.

Narration has no `Thinking…` or `Thought for` label and no **Copy response** or bookmark buttons. You can't open or close it, even with Ctrl+O. `/copy` skips narration (see [Copy and export](#copy-and-export)). When you use **Export session**, narration appears as one of the model's replies.

#### Older turns and the subagent filter

When you open a saved conversation with a transcript of up to 5 MiB, you see all turns, including those before compaction. A line across the log marks each compaction. If a larger transcript has been compacted, the log starts at the last compaction, with **Show older messages** at the top. If the conversation has more than 600 message and reply rows, the log opens with the most recent turns. It includes as many whole turns as will fit in 500 message and reply rows. Use **Show older messages** to see earlier turns. If the page hides the oldest tool calls or thinking in the visible turns, **Older steps are not shown** appears in their place, followed by **Show older steps**. Click **Show older steps** to show the hidden steps. See [A tab kept open for a long time](chat.md#a-tab-kept-open-for-a-long-time).

Each click of **Show older messages** goes back no further than the previous compaction. While you wait, the button shows **Loading older messages…**. The row you were reading stays on screen and moves to about halfway down the log, with some of the newly loaded turns visible above it. If the page can't read the older turns, the button stays and a message beneath it says `Couldn’t load older messages. Try again.`

Use the subagent filter under the message box to see all rows, only the main agent's (**Main**), or one subagent's. If the page cannot read back a finished subagent's transcript, you see `No messages loaded for this agent. Sub-agents keep their own transcript files, which the panel does not replay when a session is restored.`

![A Claude Code reply with a table](../images/shots/claude-reply-table.png)

### Copy and export

Click **Copy response** under a reply to copy its text. A tick appears on the button for two seconds. On each reply block, you'll find the copy and bookmark buttons at the right end of the timestamp line or, if the conversation is very narrow, on their own row below it. They stay visible under the last reply once its turn ends. Hover over any other block to see them there.

Type `/copy` to copy the latest reply or `/copy 2` for the one before it. As in Claude Code, `/copy N` counts each text block in a reply separately.

When you choose **Export session** from the `/` menu, the export dialog opens. It shows the conversation as plain text and its length in characters. Choose **Copy to clipboard** or **Save to file**.

### Changed files

In the header of your Claude Code conversation, `+N −M` counts the lines added and removed in the files it changed, compared with what each file contained before the conversation first changed it. When the changed files have no lines added or removed, it shows the number of files instead, such as `2 files`. On pages 360 pixels wide or narrower, the `+N −M` button shows only its icon; at 249 pixels or narrower, it stays hidden until you focus it with Tab. The count includes files changed by `Edit`, `Write`, `MultiEdit` and `NotebookEdit`. Like Claude Code's panel, Agent Tower also counts changes from Bash commands run inside a git repository in **Auto** or **Bypass permissions** mode.

On each `Edit` or `Write` row and on the card that asks you to allow the call, `+N −M` counts the lines that call added and removed. The header compares each file with its contents before the conversation first changed it, so adding up the row counts can give you a different total. When there are too many lines to compare one by one, the count starts with `Up to` (for example, `Up to +700 −700`); the numbers are upper limits because some unchanged lines may count as both removed and added. Claude Code's own panel shows the count the same way, and both views hide the removed lines when `Write` overwrites a file whose name suggests it holds secrets, such as `.env`. If that leaves nothing of the change to show, the row displays the full text written, numbers its lines from 1, and puts that text's line count first, as in `3 lines · +1 −2`.

Within that repository, Agent Tower counts new files the command creates as well as changes to tracked files, including deletions. It skips files ignored by the repository's `.gitignore` and files outside the repository. A rename counts as deleting the old name and creating the new one. A file changed only by commands doesn't count if it isn't text or if its earlier or current version is over 4 MB.

While a command runs, Agent Tower excludes a file from that command's changes if you save, create, delete or rename it in the editor. Agent Tower checks a background command once at the end of the turn that ran it; changes the command makes after that don't count.

Click `+N −M` to open `Changes: <title>`, the multi-file diff named for your conversation. If a command made the first change to a file, the earlier side of the diff shows the contents from when that command started, including any uncommitted changes. When you [fork](#fork-and-rewind) the conversation, the copy's diff uses the same earlier versions.

If any file in the diff changes again, click **Show Latest Changes** in the diff's title bar to reopen it with the current file versions.

![The changes of a Claude Code conversation in a multi-file diff](../images/shots/claude-session-changes.png)

### Fork and rewind

Hover over one of your messages and click **Fork or rewind**. The menu lists these actions in order:

| Action | What it does | While a turn runs |
| --- | --- | --- |
| **Fork session from here** | Starts a copy of the conversation as it was before this message | Offered |
| **Rewind code to here** | Puts back the files that Claude Code's checkpoints say changed after this message | Offered |
| **Fork session and rewind code** | Starts that copy and puts back those files | Offered |
| **Rewind session to here** | Takes the conversation back to before this message without asking; the message goes back into the message box and the files stay as they are | Waits for the turn, and for the work it left running in the background, to end |

**Rewind code to here** is offered only if Claude Code has a checkpoint for the message and at least one file differs from it.

Scheduled prompts don't have the **Fork or rewind** button.

Each reply also has **Fork from here**, which starts a copy of the conversation with everything up to that reply. To fork the active chat tab's conversation, right-click the tab or the chat page and choose **Fork Conversation**. You can also choose **Fork Conversation** from the **...** menu in the editor title bar.

### Side questions and suggestions

Type `/btw <question>` to open the `Side question` box above the message box. To ask about words in a reply, select them and choose **Side question** on the small bar beside the selection or **Ask Side Question About Reply Text** from the right-click menu.

Claude answers in the box without interrupting a running turn. If you ask again before it answers, the new question replaces the pending one. Your next question includes the answers already in the box unless you remove them with the clear button.

After a reply, the empty message box can show what Claude Code expects you to type next. Press Tab to insert the suggestion. With a provider that supports suggestions, Claude Code generates them only while the tab is visible and `agentTower.chat.promptSuggestions` is on. This adds a little to your usage.

### Claude Code's dialogs, cards and commands

| What you see | What it is |
| --- | --- |
| `/status` | Claude Code's Status dialog, read from `claude`: its version, session, provider, model, MCP servers and settings errors |
| `/sandbox`, **Sandbox** in the `/` menu | Claude Code's Sandbox dialog: the sandbox's mode, fallback, excluded commands and restrictions. Pick the mode, allow or refuse the unsandboxed fallback, and exclude a command |
| `/skills` | Claude Code's Skills dialog: each skill's source, size and state. Set a skill to On, Name only, User only or Off |
| `/plugin` | Claude Code's Plugins dialog: the installed, built-in and available plugins and the marketplaces. Install a plugin for you, for everyone in this project or for you in this project only, turn it on or off, or uninstall it; add, refresh or remove a marketplace |
| `/plugin install <plugin>@<marketplace>`, `/plugin install <plugin> --marketplace <source>` | Opens the Plugins dialog at that plugin's install step, where you choose whom to install it for. If the source isn't one of your marketplaces yet, the dialog asks you to trust it and adds it first. If the plugin can't be installed from there, a box says why, for example that the marketplace isn't added. `/plugin install <plugin>` searches for the plugin. `/plugins` and `/marketplace` work the same way |
| Agent Tower's work plan plugin in `/plugin` | It can be turned off but not uninstalled, and its marketplace cannot be removed, as either would delete your [work plans](work-plan.md) |
| **Reload plugins** | Shows when the running session cannot load the changed plugins, and offers to try again or to restart Claude |
| A locked setting, or a change Claude Code refuses, in these dialogs | The dialog says why |
| **Update** and **Configure options** in a plugin's **⋯** menu | Updates the plugin, or edits the options it asks for. Turning off a plugin your team turned on asks whether to turn it off for you or for everyone |
| `/hooks` | Claude Code's Hooks dialog: each event's hooks and where each comes from. Add, edit or remove one in your user, project or local settings; one from a plugin, managed settings or the session can only be read |
| `/permissions` | Claude Code's Permission rules dialog: the Allow, Ask and Deny rules by the settings file each comes from, and the folders Claude can work in. Add or remove a rule there |
| `/memory` | Claude Code's Memory dialog: turns auto-memory on or off and lists what Claude remembers about this project; a memory can be read, edited or deleted |
| `/instructions` | The Memory dialog's **Instructions** page, which opens a `CLAUDE.md` file in the editor; **Restart Claude** in the note that follows saves the file and restarts Claude, so the session reads what you wrote |
| `/tags` | Claude Code's Tags dialog, where you can pick spend tags for this session if they're available |
| `/output-style`, **Output styles** in the `/` menu | Claude Code's Output styles menu above the message box. Pick a style, or choose **Build a custom style** to save a new one for this project or for you |
| `/usage`, **View details** in Account & usage | Claude Code's Account and usage dialog: how you are signed in and, as Claude Code reports them, your plan's limits and usage credits or this session's cost, time, changed lines and usage by model, and what contributed to your limits usage. See [Sign in](#sign-in) and [Account & usage](#account--usage) |
| `/feedback`, `/bug` | Claude Code's Report a problem box, when Claude Code offers it. With a sign-in whose reports stay on this computer, such as Amazon Bedrock, it saves the report there and **Show folder** shows it. Where your organization turns feedback off, both stay in the menu and say so when you choose them |
| `/help` | Claude Code's Slash commands dialog |
| `/clear`, **Clear session** in the `/` menu | Starts a new session in this page's place, in the same folder and channel; the conversation you leave stays in the conversation list. While Claude is working or waiting for your answer, it asks first (`Start a new session?`). Text you type after `/clear` isn't sent: it becomes the name of the conversation you leave, as in Claude Code's panel, and the new page says `The text after /clear wasn’t sent. It’s now the name of the earlier session in Session history.` |
| `/terminal`, **Open Claude in Terminal** in the `/` menu | Starts a new `claude` in a terminal at the bottom of the window, in the conversation's folder and with its channel. It is a session of its own, not this conversation. It runs in your shell: the terminal closes when `claude` exits with code 0, and otherwise stays open at the shell |
| `/model`, `/effort` | The model list: [Model and effort](#model-and-effort) |
| `/context` | The Context usage dialog: [Context usage](#context-usage) |
| `/mcp`, **MCP servers** in the `/` menu | Claude Code's MCP servers dialog: [MCP servers](#mcp-servers) |
| `/plan` | Plan mode: [Plan mode](#plan-mode) |
| `/tasks`, `/workflows` | A dialog over the page that lists the conversation and everything it started: [Background work](#background-work) |
| The sign-in page over the conversation | Claude Code found no sign-in, or ended a turn for want of one: [The sign-in page](#the-sign-in-page) |
| `Authenticating…` over the message box | Claude Code runs the `awsAuthRefresh` command from its settings to sign in to AWS. The box shows what the command prints while it runs; if the command fails, `Sign-in command failed: <error>` stays until Claude replies again. While it runs, Agent Tower stops counting the time `claude` has to start, for up to 10 minutes |
| `Your sign-in expires within N days` on top of the message box | Your claude.ai sign-in expires within 3 days. Agent Tower reads the expiry from `claude auth status` when a conversation's page first opens in the window and again after you sign in or change accounts, and takes Claude Code's own report after a reply if it is later. The days are rounded up, so the last day reads `within 1 day`. **Sign in again** opens the [sign-in page](#the-sign-in-page). Select × to hide the warning for the rest of the day. It doesn't show when the prompt to sign in is turned off (`agentTower.chat.claude.disableLoginPrompt`) |
| `Prompt caching is off…` on top of the message box | A variable turns prompt caching off, for every model (`DISABLE_PROMPT_CACHING`) or for some model families (such as `DISABLE_PROMPT_CACHING_OPUS`), so requests can be slower and cost more. Each time `claude` starts, Agent Tower checks the variables it gets: VS Code's environment, the channel's `env`, `claudeCode.environmentVariables` and the `env` of your user, project and local settings. The warning names the variables that are set and shows above the other banners. When `claude` restarts without them, it goes. Select × (**Don't show again**) to hide it on this computer for good. The warning for every model and the one for some models are hidden separately |
| `You've used N% of your <limit>` on top of the message box | You're near or at a usage limit on your claude.ai plan. The banner shows when that usage window resets. **View usage** opens the Account and usage dialog, whose bars follow what Claude Code reports while it stays open. If your plan lets you buy more usage, **Get more usage** opens claude.ai after any credit offer Claude Code shows you. If your organization's admin sets your usage, you can ask them for more from the banner and see the status of your request there. During a short grace period at the limit it says `Usage limit reached · wrapping up`, with **Learn more**. Select × to hide the warning until the usage window, its state or its reset time changes. If you dismiss a 5-hour or weekly limit warning, it stays hidden in your other conversations until that window resets. Once a limit you hit resets while the conversation is quiet, the banner says `Your 5-hour limit has reset`. If a Fable limit warning arrives while you're using Fable and you then pick another model, the banner holds the warning back while that model is picked |
| `Switched to <model>` on top of the message box | The model refused a message and Claude Code answered on a fallback model, which the conversation uses from then on. Claude Code withdraws the model's refused answer and leaves its own warning in the turn. Select **Why?** for an explanation of the switch. The banner disappears when you send your next message, pick a model or select × |
| A notification from Claude Code | Claude Code reverted your choice in the model list to the previous model, turned off fast mode and saved `fastMode: false` in your user settings when you ran out of usage credits, or its hybrid connection changed |
| **Held message from another session** over the message box | A message from another session that Claude Code holds for your review. **Deliver** sends it and **Deny** drops it; the two **Always deliver** answers stop holding such messages, in this session or on this computer |
| **Session paused**, or an MCP server's form | Cards Claude Code asks you to answer in the conversation: switch models or edit your message and try again, or fill in what an MCP server asks for |
| `MCP server “<server>” asks you to open a link` | The card shows the address of the page the MCP server asks you to open, with the host name in bold, followed by the server's message. A warning appears if the host name could be mistaken for another site's. Each click on **Open in browser** opens the page without answering the request. Choose **I’m done, continue** to tell Claude Code you've finished, or **Decline**. Once you answer, the card goes away and leaves no row in the log. Claude Code shows no card for links to Claude's own sites or for links that don't use HTTP or HTTPS. Instead, the conversation shows `The MCP server “<server>” asked you to open a link that may be unsafe, so its request was canceled.` |
| **Blocked** and `Auto mode: <reason>` on a call's row, and a card with **Continue** and **Stop** | Auto mode refused a call, or asks whether to go on: [Permission modes](#permission-modes) |
| **Blocked** or **Not run** on a call's row, with `Deny rule:`, `Hook:`, `Don’t ask mode:`, `Safety check:` or `Claude Code:` in its box | A rule in your settings, a hook, Don't ask mode, Claude Code's safety check for deletes or Claude Code itself refused the call without asking. Click the line with an arrow to see Claude Code's own words |
| **Declined** or **Not applied** on a call's row | **Declined**: you said no to the call. **Not applied**: Claude Code didn't record why a change didn't run, as in a conversation saved by an older version of Claude Code. The change on such a row is drawn without red and green, as on any row whose call didn't end normally; a declined change wasn't written to the file |
| **Interrupted** or **Stopped** on a refused call's row | **Interrupted**: Claude Code has no record of an answer from you on this page and does not say whether the call ran. You may see this in a conversation saved by an older version of Claude Code. **Stopped**: Claude Code cancelled the call because another call of the same reply failed |

## Permission requests and questions

Claude Code shows permission requests and questions on cards just above the message box. You can also answer a request to change a file from its diff.

### Permission requests

For a shell command, both the card and the row in the conversation show the agent's description. Open the details to see the command itself.

When Claude Code suggests a rule, you see it in the second answer, which might read `Yes, allow npm test * for this project (just you)`. The underlined text in that answer shows where the rule is kept. Hover over it to see the name of its settings file, or click it to choose **This session**, **This project (just you)**, **This project (shared)** or **All projects**. The current choice is checked. Press Esc to close the menu without answering.

The card leaves out the usual second answer if Claude Code doesn't suggest a rule or [permission mode](#permission-modes), as can happen with a long chain of commands. As in Claude Code's own panel, **Yes** stays at 1 and the other choices move up one place: **No** from 3 to 2 and the box for instructions, with the placeholder `Tell Claude what to do instead`, from 4 to 3. To remove a rule saved with the second answer or add a new rule, open Claude Code's Permission rules dialog with `/permissions`.

To change a Bash or PowerShell command before you allow it, click in the command box and type. The second answer stays if its rule still covers the edited command. Otherwise it disappears, and **No** and the box for instructions move up one number. When you choose **Yes** or the second answer, Claude Code runs what's in the command box at that moment. If a command contains characters that change the direction of the surrounding text, the box is read-only and shows each of them as its code, for example `«U+202E»`. The line below the box reads `This command has hidden characters, so it can’t be edited here. To change it, tell Claude what to do instead.` To review a command you edited, open its row in the conversation after it runs. As in Claude Code's panel, `Claude’s request, before it was changed` appears above the box. The output from the edited command you allowed appears below the box containing Claude's original command.

With the message box empty, press Enter to choose the highlighted answer. The highlight starts on **Yes**. You can still type in the message box while the card is open. Any message you send waits until the current turn ends. To decline the request with instructions, type what Claude Code should do instead in the box under **No**, then press Enter or select **No**. With the focus on one of the card's answers, Esc declines the request. Clicking the card's text leaves the focus in the message box. From there, Esc stops a running turn while `agentTower.chat.escapeStops` is on (the default), and otherwise declines the request.

If Claude Code asks for permission while you have text or an attached file in the message box, the card appears above the box, folded to its title. The card arrives open instead if you've answered a request since you last changed what's in the box. Claude Code's own panel folds cards the same way. A blue dot before the title marks a folded card. While the card is folded, Enter in the message box sends your message and the number keys type digits there. Neither answers the request. To open the card, select the arrow at its top right. From the message box, you can also press Shift+Tab to focus the arrow, then press Enter. Once opened, the card takes the place of the message box until you answer the request or Claude Code withdraws it. The box then returns with your text and attachments.

A background subagent can send you a permission request after its starting turn ends, even several turns later. When you stop a turn with a pending permission request, its card closes as soon as Claude Code withdraws the request. A request Claude Code still needs, such as a background subagent's, stays open.

If a call can move to the background, **Run in background** appears at the right end of a command card's header, or as a button under a subagent card's header. See [Background work](#background-work).

### Requests to change a file

A write request asks `Allow write to <file>?` with the file name in bold. Below the prompt, you see the folder and what the write does, such as `Overwrites the file. +N −N`. If the file is outside the conversation's folder, a line under the folder shows a warning sign followed by `Outside the <folder> folder.`, as in Claude Code's panel. `<folder>` is the name at the end of the conversation's folder path. The card leaves this line out when the request offers to accept edits for the session without opening another folder. Unchanged lines between two changes fold to `N unchanged lines`.

For an edit, you see `Make this edit to <file>?`, the folder and a diff that shows only added and removed lines, without line numbers.

If the request's diff has no tab yet, it opens in the editor group that Claude Code's own panel would use (see [Where a request's diff opens](chat.md#where-a-requests-diff-opens)). The tab is named for the file and Claude Code, such as `pyproject.toml · Claude Code`. If several requests are waiting, only the first diff opens automatically, and the next one opens after you answer the previous request. Diffs open this way only while the conversation's page is visible. If you can see the page but another tab is active, the diff opens behind the front tab in its editor group without taking focus. When you bring the conversation to the front, the diff becomes the active tab. Select **View diff** on a card to open that request's diff or bring it to the front.

Opening a conversation's history in a tab leaves the diffs of its requests closed. On a request you have already answered, **View diff** shows the change without the answer buttons.

If you fold a waiting request's card, you can still open its change: click the change under the call's row, or press Enter on it, and it opens in a dialog over the page, as in Claude Code's panel. Press Esc, choose **Close** or click outside the dialog to close it.

In the diff's title bar, **Accept Proposed Changes** and **Reject Proposed Changes** do the same as **Yes** and **No** on the card, respectively. On each change's bar, select the check (**Accept this change**) or the discard icon (**Reject this change**). You can also use **Accept Change at Cursor** or **Reject Change at Cursor** in the editor's context menu.

### Accept or reject one change at a time

When you reject a change, the diff shows the file's original lines again. The card says, for example, `You rejected 1 of 2 changes in the diff tab. Choosing Yes applies the rest.` Select **Show Claude’s version** to see the change Claude asked for.

In the diff, each change you accept has a green border down its left side and a green check in the line number gutter.

### Questions

When Claude uses Claude Code's `AskUserQuestion` tool, you see a row of headers across the card with one question at a time below them. The ring before each header changes to a tick when you answer that question.

Pick an answer and the card moves to the next question after 0.3 seconds. Select **Other** to open a box where you can type your answer.

Use Left and Right to move between questions. **Next question** takes you to one you haven't answered yet. The card shows your progress, for example `1 of 2 answered`. When you're ready to send your answers, select **Submit answers** at the end of the card.

Some questions let you preview each option, for example to see how a page would look in different layouts. The question's header stays at the top of the card, and picking an option shows its preview. Until you do, the card shows the preview for the first option that has one. Look above the preview box for the option's name. The text inside uses the editor's font. When the chat page is at least 576 pixels wide, the preview starts level with the question and fills the right 60% of the card. On a narrower page, such as the sidebar, you see the preview below the options. Your submitted answers appear in the conversation row, without the preview.

When Claude Code includes a suggested permission with its questions, the card shows **Yes, and don't ask again** below **Submit answers**. If the suggestion names a rule, the button shows what you would allow and where Claude Code would save the permission, for example `Yes, allow AskUserQuestion for this project (just you)`. Selecting **Yes, and don't ask again** sends the answers you've picked so far and keeps the suggested permission.

After you submit, the conversation row takes its name from the questions, showing `2 questions` if you had two. It holds the form with your answers ticked. If you leave two or more options unpicked, counting every question on the card, the row hides them until you select **Show all options**. If you leave only one unpicked, the row lists it with your answer and doesn't show that button. To close the card, click its **x** (the tooltip says `Cancel`) or press Esc while the card has keyboard focus. Closing the card cancels the question. You see `Declined` at the right of the row and `Interrupted` on a line under it, as in Claude Code's panel. The turn stops and Claude does not reply. If a subagent asked the question, closing its card does not stop the turn, so there's no `Interrupted` line. Reloading doesn't change the row.

With `agentTower.chat.runInBackground` off, your conversations run in the VS Code window. If you close the tab while an `AskUserQuestion` call waits for your answer, Agent Tower stops Claude Code without answering the question. Reopen the conversation to find the unanswered question's card over the message box again. Agent Tower sends the answers you submit there to Claude as the first message of a new turn. The message uses the Claude Code panel's wording. For one question, it reads `Answering your earlier question "<question>": <answer>`. A message answering several questions starts with `Answering your earlier questions:` and lists each question with its answer on a separate line: `- "<question>": <answer>`.

## Permission modes

Click the mode pill under the message box to open the **Mode** menu. You see the options for this conversation, with a check beside the current one. The descriptions match those in Claude Code's panel. When you can't select a mode, its description tells you why, for example when auto mode is off in Claude Code's settings or the selected model doesn't support it. The menu includes **Auto** only if Claude Code lists at least one model that supports auto mode. As in Claude Code's panel, **Don’t ask** appears only while the conversation is in that mode, and it comes first in the list. Press Shift+Tab in the message box to move to the next mode.

| Mode | Its line in the menu |
| --- | --- |
| Manual | Asks before edits and most commands |
| Accept edits | Edits and deletes project files without asking |
| Plan | Explores and presents a plan before editing |
| Auto | Runs what it judges lower-risk, blocks the rest, rarely asks |
| Don’t ask | Denies actions that need approval |
| Bypass permissions | Runs even dangerous commands without asking |

To choose the permission mode for new Claude Code conversations, set `agentTower.chat.claude.initialPermissionMode` to `manual`, `acceptEdits`, `plan` or `bypassPermissions`. You can also use `default` for `manual`. If you leave the setting empty (the default), a new conversation starts in the mode you last picked, except for **Plan** and **Bypass permissions**. When Shift+Tab passes **Accept edits** or **Auto** on the way to **Plan** or **Bypass permissions**, the mode you had before those presses stays the one used last. Without a previous choice, Claude Code uses its own default, usually **Auto**.

Each conversation saves the permission mode it first shows you and updates it whenever you change modes in the **Mode** menu or with Shift+Tab, or when Claude Code changes modes, such as when you accept a plan. If you close the tab, reload the window, or the conversation's `claude` process stops, you see the last saved mode as soon as you reopen the conversation. Agent Tower starts Claude Code in that mode with `--permission-mode`, even if you've since changed `agentTower.chat.claude.initialPermissionMode` or Claude Code's `permissions.defaultMode`. Those settings choose the mode for new conversations.

**Bypass permissions** appears in red in the **Mode** menu. If this conversation has never used it, Shift+Tab skips it. Selecting it opens the "Enter Bypass permissions?" warning. The warning says that without asking, this conversation will run every command and carry out requests from other conversations. Commands can edit or delete files, run scripts and access the internet. You can switch back anytime from the same menu. Select **Enter** to switch to **Bypass permissions**. Selecting **Cancel** or closing the warning keeps the current mode. On later switches to **Bypass permissions** in this conversation, the menu and Shift+Tab skip the warning. The following conversations start in the mode without a prompt, and starting in it counts as having used it:

- A new conversation if `agentTower.chat.claude.initialPermissionMode` or Claude Code's `permissions.defaultMode` is `bypassPermissions`.
- A conversation that was in that mode, when you open it again.
- A copy of a conversation that was in that mode.

![The Mode menu of a Claude Code conversation](../images/shots/claude-mode-menu.png)

### Auto mode

When a new conversation uses auto mode because no other mode was set, you see `Auto mode is now the default` at the top of the message box. The line reads `Auto mode is on` if you choose auto mode or a setting specifies it. Both messages include the mode's description. Click **Learn more** for more detail and a link to Claude Code's documentation on permission modes. If you close the line, it stays closed on this computer.

In auto mode, Claude Code's classifier decides which calls run. If it refuses a call, the call's row says **Blocked** and `Auto mode: <reason>`. A card may ask whether to go on. Choose **Continue**, or **Stop** to end the turn.

Claude Code may ask **Make auto mode your default permission mode?** above the message box. Choose **Yes** to switch the conversation to auto mode and make it the default in your user settings. The question doesn't appear again after either answer.

If Claude Code starts in auto mode in place of **Bypass permissions**, you can still select **Bypass permissions**. Claude Code then asks **Switch to bypass permissions?** After you answer or close the question, a line appears in the conversation. It says `Switched to <mode>` if the mode changes or `Stayed in <mode>` if it doesn't. Closing the question or pressing Esc keeps the current mode. If the switch is refused, the line continues with ` · couldn't switch to <mode>`. Claude Code's panel shows the same lines.

## Plan mode

In plan mode, Claude explores and presents a plan before editing. Type `/plan` to turn it on. Agent Tower sends any text you type after the command to Claude. On its own, the command shows the plan.

When Claude asks you to approve a plan, it opens in its own tab beside the conversation without taking focus. The tab title uses the plan's first line if it's a level-one heading, or `Claude’s Plan` otherwise. The tab shows up to 30 characters of the title.

While the request is open, the tab shows `Ready for review`. Select text in the plan to add a comment. The request card lists your comments. Approving the plan closes the tab; any other answer leaves it open with commenting turned off. The next plan request in the same conversation reuses the tab.

In the conversation, a single row shows the plan's name. Select the row to reopen the tab or bring it to the front.

Press Ctrl+F (Cmd+F on macOS) in the plan tab to open **Find in plan**. To open a link, hold Ctrl (Cmd on macOS) and click it. A plain click selects text for a comment.

## Model and effort

The model pill under the message box shows the model name followed by the effort level in a lighter colour, as in `Opus 5.5 (1M) High`. If no effort level is set, it shows `Auto` instead, and Claude Code uses its own default. Click it to open the `Model` list, where a check marks the model in use. In the bottom row, click an effort level or click `Effort (<level>)` to move to the next level.

Type `/model` to open the same list, or `/effort` for the list with the effort options underneath. If you type more words after either command, Agent Tower sends the whole command to Claude Code.

Use Up and Down to move between models. When you highlight the model in use, Left and Right change its effort. Press Tab to focus the effort slider. Left and Right move the slider one level at a time; Home takes you to the first level and End to the last.

![The model list of a Claude Code conversation with the effort under it](../images/shots/claude-model-menu.png)

### Ultracode, Thinking and flagged messages

When Claude Code offers `Ultracode` for your current model, it appears below the effort row as the last item in the `Model` list. The row shows just the name and switch, as it does in Claude Code's own panel. Its description shows when you hover over it: `Run dynamic workflows on every task (this session only)`.

The `Model` section of the `/` menu has the same switch, with `Run workflows` beside `Ultracode`. Type `/ultracode` to find the menu row. Clicking either row turns Ultracode on or off for this conversation. In a model pill such as `Default Medium · Ultracode`, the `· Ultracode` ending means the switch is on.

Agent Tower keeps your Ultracode choice with the conversation and reapplies it whenever that conversation's `claude` program restarts. It doesn't write the choice to a settings file.

The `/` menu lists the `Thinking` switch under `Model`; type `/thinking` to find it. Hovering over its row shows Claude Code's description: `Toggle extended thinking mode`. The menu hides the row when your current model reports that you can't turn thinking off. Neither Agent Tower nor Claude Code includes `Thinking` in its `Model` list.

Use `Thinking` to turn extended thinking off or back on for this conversation. New Claude Code conversations start with your last `Thinking` setting, even if you chose it in a conversation in another VS Code window.

Typing `/switch-models` brings up the `Switch models when a message is flagged` row in the same section of the `/` menu. The row shows only the name and a switch until you hover over it to read Claude Code's description: `When safeguards flag a message, automatically switch to a different model to keep chatting. When off, your session will pause instead.`

Agent Tower saves your choice as `switchModelsOnFlag` in Claude Code's user `settings.json`. The file is in your conversation channel's Claude Code folder (`~/.claude` or the folder named by `CLAUDE_CONFIG_DIR`). All conversations that use that folder share the setting, and the running `claude` program picks up the change right away.

### Remembered model and effort

Type `/model` by itself to open the model list in a Claude Code conversation. When `agentTower.chat.claudeNewConversationModel` is empty, picking a model from the list saves it as `model` in `settings.json` in the conversation channel's Claude Code folder (`~/.claude` or the folder named by `CLAUDE_CONFIG_DIR`). New Claude Code conversations start with that model. Choosing **Default** removes `model` from the file. If Claude Code refuses your choice, Agent Tower restores the file to its previous state. When `agentTower.chat.claudeNewConversationEffort` is empty, the same file keeps the effort you used last with each model. Claude Code's own panel saves your choices the same way.

To start new Claude Code conversations with a fixed model, set `agentTower.chat.claudeNewConversationModel` to an alias such as `sonnet` or `opus`, or to a full model ID. To fix the effort, set `agentTower.chat.claudeNewConversationEffort` to a level the model offers: `low`, `medium`, `high`, `xhigh` or `max`. While either setting is fixed, changing that value on a chat page affects only that conversation and doesn't update Claude Code's user settings. See [Model and effort of new conversations](chat.md#model-and-effort-of-new-conversations).

#### Per conversation

Each Claude Code conversation reopens with the model and effort you last picked in it, regardless of later choices in other conversations or values in Claude Code's user settings. If you pick Default, the conversation keeps Claude Code's own default model even if another conversation later saves a model in those settings. If Agent Tower has no record of the conversation, see [Model and effort of existing conversations](chat.md#model-and-effort-of-existing-conversations).

The conversation keeps the effort you pick, Max included. When you pick an effort other than Max on a Claude Code chat page, its `claude` program also saves the effort in Claude Code's user settings as the default for new conversations on the model you're using, just as Claude Code's own panel does. If the running program does not save it, Agent Tower writes `effortLevel` to Claude Code's user `settings.json`. If no program is running, the conversation's next `claude` program saves the effort when it starts.

If `claude` gets `CLAUDE_CODE_EFFORT_LEVEL` from the environment, the channel's environment or `env` in a Claude Code settings file, it uses that effort for every turn. The model list shows only that level, with a label such as `Low (CLAUDE_CODE_EFFORT_LEVEL)`. The page doesn't send or save your effort selection. Hover over the model pill or the effort to see which variable sets the level. Remove the variable to choose an effort level on the page.

## Context usage

Hover over or focus the context ring under the message box to see how much of the context window is in use and how much room is left before Claude Code compacts the conversation on its own.

Click the ring, press Enter while it has focus, or type `/context` to open the **Context usage** dialog. It shows the model, the number of tokens in use, and a usage bar. The breakdown by category is an estimate (see [Limits](#limits)). The last category is the buffer Claude Code keeps for compacting.

Below the categories, you see the instruction files and custom agents Claude Code read. The dialog tells you when Claude Code is counting tokens and shows the reason if counting fails. If loading takes longer than 40 seconds, you see a failure message in both the dialog and the hover box. Hover over the ring again or reopen the dialog to retry. To have Claude Code compact the conversation now, click **Compact**. Press Esc to close the dialog.

The ring shows the tokens in use as a percentage of the token count at which Claude Code automatically compacts the conversation. If Claude Code omits the threshold or gives a window size below it, the ring uses the reported window size. The first line of the hover box shows the percentage remaining before you reach the compaction threshold or, if the ring uses the reported window size, the end of that window. The dialog heading and the line of the hover box that names the model show your token count out of the reported window size and as a percentage of that size. Until Claude Code reports a window size for the model, the ring stays empty and the first line of the hover box shows only the number of tokens in use. Screen readers announce the percentage in use as part of the ring's name. When you switch to a model with a different window size, the ring and dialog use the new size immediately, before you send a message. For example, if you switch to the `[1m]` version of your current model, they use its one-million-token window.

Three settings apply to the ring on every chat page:

- `agentTower.chat.contextMeter` shows the ring.
- `agentTower.chat.contextUsageThreshold` hides the ring until usage exceeds the percentage you set.
- `agentTower.chat.lowContextOutline` adds an outline to the ring when little room is left.

## MCP servers

Type `/mcp` or choose **MCP servers** in the `/` menu to open Claude Code's MCP servers dialog. This starts `claude` if it is not running. The dialog lists each server and its state under its scope: `Project`, `Local`, `User`, `claude.ai` or `Plugin`. If more than one claude.ai connector has never connected, expand **Show unused** to see them.

Click a server to see its scope or source, its address, any error and its tools. From there you can choose **Reconnect**, **Disable**, **Enable** or **Remove**. For **Remove**, Agent Tower runs `claude mcp remove` in the conversation's folder. It uses the program, arguments and environment from that conversation's channel. Servers that come with a plugin have no **Remove** button.

If a remote server has a **Sign in** button, choose it to open the server's sign-in page in your browser. The dialog offers **Check connection** while it waits for you to finish in the browser. In a remote window, your browser may not reach the server's sign-in address. The dialog gives you a box where you can paste the address your browser ends on. Choose **Sign out** to clear your saved credentials for the server.

Choose **Add server** and enter a command or the server's URL. You can share the server through the project's `.mcp.json` or add it just for you, either across all projects or in this project alone. Agent Tower runs `claude mcp add`. If you add or remove a server during a session, the change takes effect the next time the session starts.

![Claude Code's MCP servers dialog](../images/shots/claude-mcp-dialog.png)

### MCP calls and the editor's diagnostics

When Claude Code calls an MCP tool, the row shows the server name, `MCP ·` and the tool name split into words. For example, `getDiagnostics` on `claude-vscode` appears as `Claude-vscode MCP · get diagnostics`. After the name, you see the target of the call, such as a file. When the call ends, the row opens to show the result. If it's JSON, you see one field per line. Choose **Request** on the right of a finished call's row to see the input Claude Code sent to the tool. As in Claude Code's panel, a call to the editor's own server, `claude-vscode`, has no **Request**.

Claude Code can use the editor's `getDiagnostics` tool to read the problems VS Code shows for your files. The model sees the tool as `mcp__claude-vscode__getDiagnostics`, the same name it has in Claude Code's panel. As with other MCP tools, Claude Code asks for permission first in Manual mode: `Allow MCP tool getDiagnostics from claude-vscode?`. The editor's own server, `claude-vscode`, does not appear in the MCP servers dialog.

The VS Code window showing the conversation's chat page answers the call. If 8 seconds pass without a window showing the conversation, `getDiagnostics` tells the model to open the chat page in a VS Code window for the conversation's folder.

The result says `No problems reported` or lists one row per problem with its line and column, severity, message, source and code.

## Background work

Click the [background pill](chat.md#the-buttons-under-the-message-box) under the message box to open the [Agent map](chat.md#agent-map) in place of the conversation. To open a dialog over the page, type `/tasks` or `/workflows` in the message box. The dialog lists the conversation and everything it started, with background work grouped by kind: **Background tasks**, **Detached commands** (Linux only), **Scheduled prompts**, `claude -p` sessions and `claude --bg` sessions. If nothing is running in the background, either command opens the dialog with only the conversation's own row.

A durable scheduled prompt is not delivered while the conversation's `claude` process is stopped and no other running Claude Code session holds the project's scheduled-task lock. In the `/tasks` dialog, you see a grey dot on the card and `will not be delivered` at the end of its second line. On the **Agent map**, the card has no dot and shows the line `scheduled prompt · will not be delivered`. When the conversation's process stops, you still see session-only scheduled prompts in both places. In the `/tasks` dialog, each card has a grey dot and its second line ends with `paused until a turn starts`. On the **Agent map**, each card has no dot and shows the line `scheduled prompt · paused until a turn starts`. You also see them that way if you open the conversation with no process running it. No prompt is sent until the conversation's next `claude` process takes them up again. When you rewind the conversation, the map lists the session-only prompts it had at the point you chose. The next process takes up those prompts. A `/loop` wake-up ends with the process.

### Run in background

For supported commands and subagents, **Run in background** appears while the call runs: at the right end of a command card's header, or as a button under a subagent card's header. Click it. In [Focus view](#focus-view), the button is under the turn's folded line. If the call does not move, a line tells you why:

- `Couldn’t move this to the background. Try again.` The button stays available.
- `Couldn’t move this to the background. It may have just finished or already be running in the background.`
- `Moving to the background is turned off for this session.`

### Work left running

When a call leaves a command running in the background, the call's dot is a coloured hollow ring and its row shows `Running` until the command ends. You see this, for example, when a `Bash` call uses `run_in_background`. Once the command ends, its row shows `Failed` with a red dot for a failure or `Stopped` with a grey ring for a cancellation. You see a separate line saying how it ended only when you reopen the conversation. If the conversation you reopen doesn't record how the command ended, its dot is grey and the row shows no word.

A `claude --bg` session stays in the map after it ends. Click the session's card to see its task and the `claude attach` and `claude logs` commands. If the session is waiting, the card shows what it is waiting for, and after it ends, its result. When a background subagent returns its report, you can still click its card in the map to read it.

If `claude --bg` or `claude -p` stops because Claude Code has not trusted the folder, click **Trust Folder** in the notification. This saves your choice in `.claude.json`, the same file Claude Code uses when you answer its folder trust prompt. The file is in the Claude Code configuration folder for the conversation's channel (`CLAUDE_CONFIG_DIR`). If the folder you trust is in a Git repository, your choice is recorded under the repository root. Agent Tower sends Claude a message in your conversation saying it can start the command again.

With `agentTower.chat.detachedCommands` on, the map lists running commands that your conversation has detached. It also lists `claude --bg` sessions and `claude -p` workers started by the conversation if `agentTower.chat.backgroundSessions` is on. Both settings are on by default. The background pill counts the commands, sessions and workers you see in the map.

### When the work ends

Detached commands and `claude --bg` sessions run as separate processes. They keep running when the conversation's `claude` process stops, including when Agent Tower stops an idle process as described in [The claude program](#the-claude-program).

Your conversation receives background-work notices in the All features [token mode](token-costs.md). Interface and Essential token modes skip these notices. In Custom token mode, you can turn off `agentTower.chat.claude.detachedEndNotices`; the setting is on by default.

Agent Tower notifies the conversation in a separate turn when either of these stops: a command the conversation detached with `nohup` or `setsid`, or a `claude -p` worker it started. If your conversation starts a `claude --bg` session, Agent Tower sends a notice when the session ends or waits for an answer. The conversation gets no notice if it stops or removes the session with `claude stop <id>` or `claude rm <id>` in its own shell tool before the notice goes out, even if the session has already finished. Agent Tower still sends a notice if the session fails on its own or is stopped from the [Agent map](chat.md#agent-map) or by another conversation. In all three cases, the conversation receives a notice while it's running: open in a tab, or in [Agent Tower's background process](background.md) with no tab, as after you close its tab or when a [supervisor](supervisor.md#tabs-a-supervisor-opens) opens it without one. A change that happens while the conversation isn't running gets no notice, even after you open it. Each change gets one notice, even if you have the conversation open in several windows. Opening a conversation never starts a turn. The [Agent map](chat.md#agent-map) still shows sessions that ended and commands that stopped before you opened the conversation. Agent Tower finds detached commands only on Linux. For the cost of a notice, see [Token costs](token-costs.md).

### The background process

With `agentTower.chat.runInBackground` on (the default), your Claude Code conversation runs in [Agent Tower's background process](background.md). When a new Agent Tower build takes over that process, it reconnects to the same `claude` process if a turn is in progress, a request or question needs an answer, or a message is queued. The new build can also reconnect to the same `claude` process if it has a background command, monitor, subagent or scheduled prompt. An idle `claude` process stops, and your next message starts one on the new build.

If you turn off `agentTower.chat.runInBackground`, Agent Tower closes the input to `claude` when you close or reload the window. The `claude` process finishes its turn and exits. If the turn left a command or subagent running in the background, `claude` waits for that work to end and replies to its result before it exits. When you reopen the conversation, you see the reply. If the turn is still running, the tab waits for `claude` to exit before the conversation continues.

With the setting off, when you close or reload the window, a turn waiting for your approval or an answer to a question stops without running the pending tool call. An open form from an MCP server is cancelled when the waiting turn stops. With no turn running, `claude` and any background command or subagent still running stop within two seconds.

## Focus view

**Focus view** keeps your messages, every reply and the notices sent into the conversation visible. It folds the steps between two visible rows into one line, including tool calls and thinking. If the model writes to you between steps, its narration stays visible as in the Claude Code panel. The steps that follow start a new folded line. Requests that need your input stay visible. You get the same Focus view on every agent's chat page.

Your Focus view choice for each conversation survives a window reload and applies in any tab or in the sidebar. `agentTower.chat.focusView` sets the default for new conversations and is off by default. If you've already set Focus view for a conversation, it keeps your choice. To toggle Focus view in the conversation in front, click **Focus** under the message box, press Ctrl+Alt+F in a chat tab or the Agent Tower Chat view, or type `/focus`. Use `/focus on` or `/focus off` to set it explicitly. You can hide the button with `agentTower.chat.focusViewButton`; the shortcut and `/focus` still work.

In Focus view, you still see the output of commands you type, such as the figures from `/cost` or your model choice after `/model`. If a hook blocks a message, the line beneath that message stays visible. The conversation's latest todo list appears below the folded line for its run. As in the Claude Code panel, you see the full tool call card if the call and the model's words share a transcript message. Claude Code writes each part of a reply as a separate message, so other calls fold. Files Claude sends you, charts it draws and findings it reports stay visible. The folded line also counts calls that auto mode blocked and background commands that a call stopped. A command you stop while it's running shows up only in the counts on the folded line: `1 tool call · 1 stopped`. In `Tried to run a command · 1 declined · 1 stopped`, only the command you declined counts as tried.

#### The folded line

The folded line uses the same wording as Claude Code's panel. It describes the running call (for example, `Running a command…`) and shows `Thinking…` between calls. Until the next reply, the line shows how many calls the run has made so far, as in `Thinking… 2 tool calls` or `9 tool calls`. Afterward, you see a summary such as `Read 2 files, ran a command`, along with the number of calls that failed. The line counts each question in a call (`asked 2 questions`) and shows `1 failed` without red text for a plan you send back with **No, keep planning**. The dot at the start of the line is red only if a call itself fails, such as when a command returns an error or Claude can't read a file. With no such failure, you see a pale yellow warning dot if auto mode blocks a call or you send a plan back; a hollow gray ring means you declined or stopped the only calls that didn't go through. A line with only thinking in it reads `Thought for 12s`. Steps without calls or thinking can appear on a line such as `2 hidden steps`. The line appears only when you can open at least one step, for example a rewind of the code. You see the time, delay, context share and model once, on a separate line above the folded line's text. Both the total call count and the failed call count include calls made by subagents that the run started. If a command still runs in the background, the line says `Started a command`. Click a line to see that run's rows, including thinking; click it again or select **Collapse** under the steps to fold them again.

To move a running command to the background, click **Run in background** under the folded line. See [Background work](#background-work).

While subagents run, each has a row under its run's line that shows what it is doing and how long it has run. Token and tool-call counts appear in that row once Claude Code starts reporting them. If more than four share a line, the rest are counted in one row, such as `+2 more agents`. If the call that started a subagent isn't in any folded line, its row appears at the end of the conversation instead.

![Focus view on a Claude Code conversation, with each run of calls folded into one line](../images/shots/claude-focus-view.png)

## Choose how `claude` starts

In `agentTower.chat.claude.channels`, you list one channel for each way you want Agent Tower to start Claude Code. The setting has machine scope, so in a Remote-SSH window the list belongs in the remote machine's settings.

- `name`: The name you see on the chat page. This field is required.
- `program`: The program to start. Leave it out to use the `claude` that Agent Tower finds.
- `args`: Arguments to pass before Agent Tower's own arguments.
- `env`: Environment variables to pass to the program.

New conversations use the first channel in your list. The default has one entry with `name` set to `Claude Code` and no other fields.

If you configure more than one channel, you see the current one in the message box and can pick another there between turns. Agent Tower restarts the program and resumes the same conversation. Before you can switch, each of these conditions must end on its own or you must stop it: a command or subagent is running in the background, a message is queued for Claude Code, or a question is waiting for your answer. After the first message, you can switch only to a channel that uses the same Claude Code configuration folder (`CLAUDE_CONFIG_DIR`).

When you change how a channel starts Claude Code (its `program`, `args` or `env`, `claudeCode.environmentVariables`, or the [process wrapper](#environment-variables-and-the-process-wrapper)), the conversation's running `claude` finishes its turn, waits for answers to open questions and handles messages you sent during the turn. It also waits for background commands and subagents to finish. If `claude` starts a turn on its own when background work ends, it completes that turn. Then `claude` stops, and your next message starts it with the new settings. Changing `program` to another path to the same program does not trigger a restart, for example if one path goes through `/home/you` and the other goes through the folder it links to. The same wait applies when you trust a conversation's folder and Claude Code restarts to read the folder's settings.

Even after a window reload, reordering your list or adding or removing other channels does not move a conversation off its channel once the conversation has sent its first message or you have picked a channel for it. If you remove the conversation's channel, the conversation continues on the first channel that uses the removed channel's Claude Code configuration folder (`CLAUDE_CONFIG_DIR`) or moves to the first channel in your list if none uses that folder. When the program starts again on your next message, the chat page shows `Couldn’t load this session’s saved history, so it can’t be continued.` if none of the channels in your list has the conversation's history in its configuration folder.

![The message box of a Claude Code conversation that has two channels](../images/shots/claude-channel-picker.png)

### Amazon Bedrock, Google Vertex AI and Microsoft Foundry

To run Claude Code on Amazon Bedrock, configure a channel like this:

```json
{ "name": "Bedrock", "env": { "CLAUDE_CODE_USE_BEDROCK": "1", "AWS_PROFILE": "my-profile", "AWS_REGION": "us-east-1" } }
```

In the channel's `env`, set `CLAUDE_CODE_USE_VERTEX` for Google Vertex AI or `CLAUDE_CODE_USE_FOUNDRY` for Microsoft Foundry. Include the other variables that [Claude Code's documentation](https://code.claude.com/docs/en/vs-code#use-third-party-providers) lists for your provider.

You can set Claude Code's Bedrock variables in the channel's `env` or in `claudeCode.environmentVariables`. The settings `agentTower.chat.bedrock.profile` and `agentTower.chat.bedrock.region` and the command **Set Amazon Bedrock API Key** apply only to [OpenCode conversations](opencode.md).

### Environment variables and the process wrapper

Each channel also gets the variables you set in the Claude Code extension's `claudeCode.environmentVariables`. If a channel's `env` sets the same variable, the channel's value wins.

As in the panel, Agent Tower reads `claudeCode.environmentVariables` only from your user settings. In a remote window, these are the remote machine's user settings. Agent Tower ignores this setting in a workspace's `.vscode/settings.json`. In a remote window without the Claude Code extension, VS Code supplies your local machine's value, so Agent Tower skips the setting. Set the variables in the channel's `env` in the remote machine's user settings.

Set `agentTower.chat.claude.processWrapper` to the program you use to start Claude Code in a container or handle sign-in. If you leave out `program`, Agent Tower starts the wrapper. Its first argument is the path to the `claude` that Agent Tower would start without the wrapper. When `agentTower.chat.claude.processWrapper` is empty, Agent Tower uses the Claude Code extension's `claudeCode.claudeProcessWrapper`, except in a remote window without that extension. You can set `agentTower.chat.claude.processWrapper` only in user or remote settings.

### Restricted Mode

Chat pages start only after you trust the workspace. Agent Tower ignores workspace values for these settings:

- `agentTower.chat.claude.channels`
- `agentTower.chat.claude.initialPermissionMode`
- `agentTower.chat.claude.processWrapper`

Uninstalling Agent Tower leaves the work plan plugin registered in the Claude Code configuration folder of any channel that sets its own `CLAUDE_CONFIG_DIR`. See [Uninstall](uninstall.md).

## Sign in

Once your conversation's `claude` process starts, Agent Tower uses the sign-in method the program reports. Before that, Agent Tower checks the same sources as `claude`, in this order:

| Order | Sign-in in Account & usage | Set by |
| --- | --- | --- |
| 1 | Amazon Bedrock, Google Vertex AI or Microsoft Foundry | `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX` or `CLAUDE_CODE_USE_FOUNDRY` |
| 2 | API key | `ANTHROPIC_API_KEY`, an `apiKeyHelper` in the settings, or the key Claude Code saved from a Console sign-in |
| 3 | Auth token | `ANTHROPIC_AUTH_TOKEN` |
| 4 | No Sign-in row | A claude.ai account: `CLAUDE_CODE_OAUTH_TOKEN`, or the account Claude Code saved |
| 5 | Set by the process wrapper | None of the above, and the channel starts a program of its own |
| 6 | Not signed in | None of the above |

Agent Tower reads the variables from VS Code's environment, the channel's `env` and the `env` in Claude Code's settings files, including managed settings. It does not check whether a key or account still works.

### The sign-in page

If Agent Tower can't detect how Claude Code signs in, you see its sign-in page. When the page asks `How do you want to sign in?`, choose **Claude.ai subscription**, **Anthropic Console** or **Bedrock, Foundry, or Vertex**. To see the conversation without signing in, choose **Cancel**. If you have more than one channel, **Cancel** also lets you pick another channel in the message box.

If you choose **Claude.ai subscription** or **Anthropic Console**, Agent Tower runs `claude auth login` in a VS Code terminal, adding `--console` for a Console account. You can choose **Back** while the page shows `Signing in…`. With the terminal open, it says `Complete the sign-in in the terminal.` Closing the terminal prompts Agent Tower to check again. You return to your conversation if you're signed in, or to the sign-in choices if you aren't.

**Bedrock, Foundry, or Vertex** opens Claude Code's setup guide for those providers. To set one up in a channel, see [Choose how claude starts](#choose-how-claude-starts).

If Claude Code refuses a turn because you aren't signed in, the sign-in page returns with `The last request was refused. Select Cancel to see why. If your sign-in expired, sign in again.` Choose **Troubleshooting** to open the troubleshooting section of Claude Code's VS Code documentation. After you choose **Cancel**, the turn shows Claude Code's own message, such as `Not logged in · Please run /login`. The sign-in page comes back the next time this happens.

If your managed settings use `forceLoginMethod` to require one way to sign in, the page shows only that option and marks it as pre-selected. Agent Tower reads the managed settings files on your machine and the MDM policy: a configuration profile on macOS or the registry on Windows.

![Claude Code's sign-in page in a new conversation](../images/shots/claude-signin-page.png)

### Sign in and out

To sign in from the Command Palette, choose **Sign In to an Agent**. If you have more than one agent or channel, the command asks which one to use. For Claude Code, it then runs `claude auth login` in a terminal with the chosen channel's program, arguments and environment. Claude Code saves the account in its usual location without exposing its tokens to Agent Tower.

You see the [sign-in page](#the-sign-in-page) over the conversation if Claude Code can't find a sign-in or a missing sign-in causes a turn to end. If Claude Code signs in another way, such as through a cloud provider, you can set `agentTower.chat.claude.disableLoginPrompt` to hide the page. If you leave it unset, Agent Tower uses the Claude Code extension's `claudeCode.disableLoginPrompt` setting.

Choose **Log Out of Claude Code** to run `claude auth logout`, or choose **Log out** in the Claude Code block of the Conversations sidebar's `Account & usage` section. With multiple channels, you get a prompt to choose which one to log out of before the command runs. When another sign-in method remains available to Claude Code, the notification names it instead of showing only `Signed out of Claude`. For example, you might see `Signed out of Claude, but CLAUDE_CODE_USE_BEDROCK is still set in <where>, so Claude Code keeps using Amazon Bedrock.`

### Account & usage

In the Conversations sidebar, the `Account & usage` section has a Claude Code block. The `Sign-in` row shows how Claude Code signs in. Hover over the row to see where Agent Tower got that information. For the current conversation, the block shows the estimated cost, API time, elapsed time and lines added and removed. With a claude.ai account, you see neither the `Sign-in` row nor the cost: Claude Code reports no cost for a subscription, and the bars below show your plan's usage instead.

Once Claude Code reports your plan's usage, the block shows a bar for each 5-hour, weekly or Fable limit in the report. A Fable limit is Claude Code's limit on your use of Claude's Fable models. Any bar near its limit stays visible while `Account & usage` is folded.

Choose **View details** in the block to open Claude Code's `Account and usage` dialog over the Conversations list. Until Claude Code reports the figures, it shows the block's 5-hour and weekly bars with `Loading usage data…` under them. Type `/usage` to open the same dialog on the conversation's page. You see your account right away, with `Loading usage data…` in place of the bars until the figures arrive from Claude Code.

Unless Claude Code signs in through a cloud provider, the dialog also lists `What’s contributing to your limits usage?` for the last **Day** or **Week**: advice such as `Compact before you step away`, and each skill, subagent, plugin and MCP server with its share of your usage. Select **Show N more** to see all of them.

When Claude Code offers a fix for a period's advice, a button under the advice, such as **Fix this**, closes the dialog and sends the fix's messages to the conversation, and a warning says so if the fix wasn't fully sent. In the dialog over the Conversations list, the button reads **Open session to fix** and opens the conversation's own dialog instead.

If Agent Tower finds no sign-in, you see **Sign in** in the block. With a claude.ai account or a Console sign-in, the block shows **Log out**.

### Switch account and sign out

If you use an Anthropic account or sign in through a process wrapper, open the conversation's `/` menu. In the `Account` section, look below **Account and usage** for **Switch account** and **Sign out**. Once you type after the slash, `/login` and `/logout` are listed beside them too. To open the sign-in page over your conversation, choose **Switch account**, select `/login` from the menu or type `/login` in full. To return, press Esc or choose **Cancel**.

On Amazon Bedrock, the menu omits **Switch account** and **Sign out**. If you type `/logout` in full, you see `/logout isn't available in this environment.` under the message box for 8 seconds.

## Coming from the Claude Code extension

[Moving to Agent Tower](migrate.md) explains what Agent Tower copies and where it stores the backup. It also covers how to keep the old extensions and use old conversation links.

The first time Agent Tower lists a project's conversations, it copies archived conversations, groups, folded groups and unread marks from Claude Code's panel. See [What comes over from other conversation lists](organize-conversations.md#what-comes-over-from-other-conversation-lists).

### From the Claude Code extension

By default, Agent Tower runs the same `claude` program as Claude Code's panel. In both places, the program loads the same settings, instruction files, hooks, skills, plugins and MCP servers. It also writes to the same transcripts.

You can open your workspace's Claude Code conversations from the Conversations sidebar, including ones you start in Claude Code's panel or with `claude` in a terminal. A conversation can run in only one place at a time (see [Start a Claude Code conversation](#start-a-claude-code-conversation)).

#### Settings and keys

Agent Tower reads four settings from the Claude Code extension, but you can override each one with the matching Agent Tower setting:

| Claude Code extension setting | In Agent Tower |
| --- | --- |
| `claudeCode.environmentVariables` | Added to every Claude Code channel's environment; a variable in the channel's `env` wins |
| `claudeCode.claudeProcessWrapper` | Used while `agentTower.chat.claude.processWrapper` is empty |
| `claudeCode.disableLoginPrompt` | Used while `agentTower.chat.claude.disableLoginPrompt` is not set |
| `claudeCode.archiveInactiveSessions` | Used while `agentTower.sessions.archiveAfterDays` is not set; Never is 0 |

These keyboard shortcuts from Claude Code's panel also work in Agent Tower.

- Press Ctrl+Esc (Cmd+Esc on macOS, Alt+Y on Windows) to move between the editor and the message box.
- Press Ctrl+Shift+Esc (Cmd+Shift+Esc on macOS, Shift+Alt+Y on Windows) to start a conversation from anywhere.
- Press Alt+K to put an `@` reference to the editor's selection in the message box.
- Press Ctrl+N (Cmd+N on macOS) to run VS Code's **New File**, as in Claude Code's panel, unless you turn on `agentTower.chat.enableNewConversationShortcut`.

Use `agentTower.chat.preferredLocation` to choose between a chat tab and the chat sidebar. The setting for Claude Code's panel is `claudeCode.preferredLocation`.

In the Command Palette, look under the Agent Tower category for commands such as **Agent Tower: Reopen Closed Conversation**. [Commands](settings.md#commands) lists which commands are in the Command Palette and where else you can use each one.

#### Not in Agent Tower

Agent Tower lacks several features of Claude Code's panel that depend on claude.ai services or on requests between the Claude Code extension and `claude`. Claude Code does not publish those requests.

| In Claude Code's panel | Use instead |
| --- | --- |
| Terminal mode (`claudeCode.useTerminal`) | Run `claude` in a terminal yourself; those conversations appear in the Conversations sidebar |
| The Local and Cloud tabs of the Sessions view, and sessions brought over from the cloud | claude.ai/code, or `claude --teleport` in a terminal |
| Remote Control, with `/remote-control` and **Enable Remote Control for all sessions** in the `/` menu | `claude remote-control` in a terminal |
| Design-system sign-in for Claude Design (`/design-login`) | `claude design-login` in a terminal |
| Voice calls | Not available |
| The switch between the panel's old and new look, **Turn off new look** in the `/` menu | One look, the new one |
| **Sign in to your organization** and Cloud gateway sign-in | **Sign In to an Agent** |
| `claudeCode.continueAfterReload` | With `agentTower.chat.runInBackground` on (the default), conversations run in Agent Tower's background process and go on across a reload: [Background work](#background-work) |
| Suggested tasks on a new session's page | Not available |
| The list of open browser tabs under **Browse the web** | `@browser` connects Claude in Chrome, and Claude opens or uses the tabs itself |
| "Was this block right?", "How is Claude doing this session?" and the survey after choosing Bypass permissions | `/feedback` |

#### Works differently

| In Claude Code's panel | In Agent Tower |
| --- | --- |
| Claude.ai subscription sign-in in the panel, with a code to paste | `claude auth login` in a VS Code terminal |
| Open Claude in Terminal runs the `claude` on `PATH` | It runs the conversation channel's program, arguments and environment |
| **Remove** in the MCP servers dialog edits the configuration file | It runs `claude mcp remove` with the channel's program |
| Clear session replaces the session without asking | It asks first while Claude is working or waiting for an answer |
| A request card takes the keyboard focus | The focus stays in the message box; Enter with the box empty presses the highlighted answer |
| After a reload, the first waiting edit request opens its diff again | Click **View diff** on its card |
| A request in a conversation you are not looking at opens its diff after a notice | Only a conversation whose tab is visible opens a diff by itself |
| Mind maps, architecture diagrams and formulas in diagram labels are drawn | They show their source instead |
| `.claude/settings.json` is checked against the Claude Code extension's own schema | It is checked against SchemaStore's schema, which can lag behind a new Claude Code |
| The Context usage dialog has Claude Code count each category | The categories are Claude Code's estimate from the last reply |
| The `/` menu lists `/status` and `/export` under Slash commands, besides **Status** and **Export session** | Only **Status** and **Export session** are listed; typing `/status` or `/export` still opens them |
| `/logout` where it is not available adds a line to the conversation | The line shows under the message box for 8 seconds |
| **Review PR #<number>** comes from the Claude Code extension | Agent Tower asks `gh pr view` in the conversation's folder |
| Whether Claude is told a long paste was pasted depends on a switch on Anthropic's side | Agent Tower always tells Claude Code it was pasted |
| A path dropped from the **Explorer** or an editor tab goes into the message box even when it isn't on the machine where the extension runs | The page leaves that path out and its note names it: [Dragging files onto the page](chat.md#dragging-files-onto-the-page) |
| A folder dropped from the **Explorer** goes in as `@<folder>` | It goes in as `@<folder>/`, the form **Add to Conversation** uses for a folder |

## Settings

These settings apply only to Claude Code conversations. For the full list, see [Settings and commands](settings.md).

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.claude.channels` | `[{"name": "Claude Code"}]` | The ways to start Claude Code: [Choose how claude starts](#choose-how-claude-starts) |
| `agentTower.chat.claude.processWrapper` | empty | A program that starts Claude Code instead. Agent Tower passes it the path of the `claude` it would have started as the first argument. Empty, the Claude Code extension's `claudeCode.claudeProcessWrapper` is used, except in a remote window without that extension. User or remote settings only |
| `agentTower.chat.claude.initialPermissionMode` | empty (last used) | The permission mode new conversations start in: [Permission modes](#permission-modes) |
| `agentTower.chat.claude.disableLoginPrompt` | `false` | Never shows the card that asks you to sign in. Not set, the Claude Code extension's `claudeCode.disableLoginPrompt` is used |
| `agentTower.chat.claude.usePythonEnvironment` | `true` | Starts `claude` in the virtual or Conda environment the Python extension selected for the folder: [The claude program](#the-claude-program) |
| `agentTower.chat.claude.detachedEndNotices` | `true` | Tells a conversation when work it left running ends or waits for an answer. Used in the Custom token mode; the All features mode sends the notices: [Background work](#background-work) |
| `agentTower.chat.hideOnboarding` | `false` | Hides Learn Claude Code on a new conversation's page |
| `agentTower.chat.promptSuggestions` | `true` | Shows the message Claude Code expects you to send next in the empty message box |
| `agentTower.chat.backgroundSessions` | `true` | Lists the `claude --bg` sessions and `claude -p` workers a conversation started in its Agent map, and counts them on the background pill |
| `agentTower.chat.tellClaudeYourTimeZone` | `true` | Tells Claude Code your time zone when it differs from that of the machine it runs on. Used in the Custom token mode; the Essential and All features modes send the note: [Token costs](token-costs.md) |
| `agentTower.sessions.claudeCleanupMarginDays` | `14` | Days before Claude Code's own cleanup at which Agent Tower gives the transcripts of the conversations the Conversations sidebar keeps a later modification time, so the cleanup leaves them: [Archive and delete conversations](archive-and-delete.md#claude-codes-own-cleanup-of-old-conversations) |

## Commands

In the Command Palette, each title starts with `Agent Tower: `. [Commands](settings.md#commands) lists which commands are in the Command Palette and where else you can use each one.

| Command | What it does |
| --- | --- |
| **New Claude Code Conversation** | Starts a Claude Code conversation in a chat tab |
| **Sign In to an Agent** | Runs `claude auth login` in a terminal, for the channel you pick: [Sign in](#sign-in) |
| **Log Out of Claude Code** | Runs `claude auth logout`, for the channel you pick, with a claude.ai account or a Console sign-in: [Sign in](#sign-in) |
| **Claude Code Account and Usage** | Opens Claude Code's Account and usage dialog for the conversation in front |
| **Open Claude Code in Terminal** | What **Open Claude in Terminal** in the `/` menu and `/terminal` run: starts a new `claude` in a terminal at the bottom of the window, in the conversation's folder and with its channel |
| **Install the Work Plan Plugin into Claude Code** | Installs Agent Tower's work plan plugin into Claude Code, or has Claude Code load it again |
| **Stop Loading the Work Plan Plugin in Claude Code** | Has Claude Code stop loading that plugin, after asking; the work plans stay |
| **Accept Proposed Changes**, **Reject Proposed Changes** | In the diff a Claude Code request opens for a file, allow or deny the request, as Yes and No on its card do: [Requests to change a file](#requests-to-change-a-file) |
| **Accept Change at Cursor**, **Reject Change at Cursor** | In that diff's context menu, keep the change at the cursor or put the file's lines back in its place |
| **Accept this change**, **Reject this change** | The check and the discard icon on the bar under each change in that diff |
| **Review Session Changes** | Opens the changes of the Claude Code conversation in the active chat tab, as its `+N −M` does: [Changed files](#changed-files) |
| **Show Latest Changes** | In the title bar of a conversation's changes, opens them again as they are now |
| **Ask Side Question About Reply Text** | Opens the Side question box with the words selected in a reply quoted in it: [Side questions and suggestions](#side-questions-and-suggestions) |
| **Toggle Focus View** | Turns Focus view on or off: [Focus view](#focus-view) |

## Limits

### On macOS and Windows

- The Agent map omits detached commands and lists a `claude -p` worker only if the Bash command that started it shows its session ID (`--session-id` or `--resume` in the command, or `session_id` in its JSON output). Stop unlisted commands and workers from a terminal. On Windows, **Stop** on a worker's card ends the worker and the processes it started. [Background work](#background-work)
- On Windows, Claude Code does not receive the time-zone note described in [Token costs](token-costs.md#what-each-feature-adds). If your time zone matters, tell the agent in a message.

### What is partial or estimated

- Agent Tower cannot draw mind maps, architecture diagrams or diagrams with formulas in their labels. In the reply, you see the message `This diagram couldn’t be drawn. Showing its source.`
- The category counts in the Context usage dialog come from Claude Code's estimate based on the last reply. They can differ from Claude Code's full count by a few hundred tokens.
- When a Write changes a large number of lines, **Open diff** shows only the changed parts. The diff title includes `, changed parts`.
- When a background command stops with the `claude` process, Claude Code does not report how the command ended, so its row keeps the green dot of a command that succeeded. When you reopen the conversation, the row has a grey dot instead, as in Claude Code's panel.
- Text you pasted and sent with an earlier version of Agent Tower appears as a document card named `Pasted text`. You cannot open the full text.

### What is not recovered

With `agentTower.chat.runInBackground` off, Agent Tower does not rerun an interrupted step if the `claude` process is stopped, crashes or ends because your machine shuts down mid-turn. It has no equivalent of the Claude Code extension's `claudeCode.continueAfterReload` setting. [Conversations in the background](background.md)

### Other limits

- VS Code uses SchemaStore's schema for Claude Code settings to suggest and check values in `.claude/settings.json` and `.claude/settings.local.json`. If the schema lags behind a Claude Code release, VS Code may omit a new setting from suggestions or flag a value that `claude` accepts.
- Agent Tower has no terminal mode. [Known limits](known-limits.md)
- In a remote window, Agent Tower cannot read the lists in Claude Code's panel, so the archived conversations, groups, folded groups and unread marks in them are not copied. See [What comes over from other conversation lists](organize-conversations.md#what-comes-over-from-other-conversation-lists).

## See also

See [Chat pages](chat.md) for features shared by all chat pages and [Moving to Agent Tower](migrate.md) for help moving from the extensions Agent Tower replaces.

- [Conversations in the background](background.md)
- [Settings and commands](settings.md)
- [Known limits](known-limits.md)
