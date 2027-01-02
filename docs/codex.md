# Codex conversations

In VS Code, you can use Agent Tower's chat page for Claude Code, Codex, Antigravity and OpenCode conversations. See [Chat pages](chat.md) for the features all four share. Codex conversations need only the `codex` program, which you can install with or without the Codex extension. Agent Tower starts Codex as a server with `codex app-server` and runs your conversations through it. The server uses Codex's own configuration file (`config.toml`) and `AGENTS.md`.

![A Codex conversation in an editor tab: the last reply shows a bar chart of October spending by category. Below the chart, Agent Tower's plan bar lists the conversation's work plan. Work locally is also visible, and the message box displays the model and approval mode.](../images/shots/codex-conversation.png)

Open an existing Codex conversation from the [Conversations sidebar](conversations.md). To start a new one, click the button with the current agent's logo (tooltip: `Choose the agent of a new conversation`) on the **New** bar at the top of the **Conversations** sidebar, pick **Codex**, then click **New in tab**. You can also use one of the [other ways to start](#start-a-codex-conversation). If you've used the Codex extension, see [what changes](#coming-from-the-codex-extension).

## The Codex program

Agent Tower runs a `codex` program on the machine where Agent Tower is installed (in a Remote-SSH window, the remote machine). If it finds none, it offers to install one (see [Install Codex](install-agents.md#codex)). A channel is one way of starting Codex (see [Channels](#channels)). When your channel does not name a program, Agent Tower runs the first `codex` it finds in this order:

1. The `codex` in the Codex extension that VS Code reports for this window.
2. The `codex` in the newest Codex extension installed in your home folder for VS Code, VS Code Server, VS Code Insiders or Cursor. Agent Tower checks the `extensions` folders under `.vscode`, `.vscode-server`, `.vscode-insiders`, `.vscode-server-insiders`, `.cursor` and `.cursor-server`.
3. The first `codex` on `PATH`.
4. Where Codex's installers put it: the folder in `CODEX_INSTALL_DIR`, else `~/.local/bin` (on Windows, else `%LOCALAPPDATA%\Programs\OpenAI\Codex\bin`), npm's global folder (the `prefix` you set for npm, `~/.npm-global/bin`, or `%APPDATA%\npm` on Windows), `/opt/homebrew/bin` and `/usr/local/bin`. After OpenAI's install script puts `codex` in one of these folders, Agent Tower finds it without a restart of VS Code.
5. On macOS and Windows, the `codex` in OpenAI's ChatGPT desktop app. On macOS, that is `Contents/Resources/codex-cli/bin/codex` in `ChatGPT.app`, then in `Codex.app` (the app's earlier name), each in `/Applications` and then `~/Applications`. On Windows, the app runs a copy of `codex.exe` that it keeps in a folder under `%LOCALAPPDATA%\OpenAI\Codex\bin`, and Agent Tower starts the copy in the folder changed most recently, so it picks up the new copy after the app updates.

With the Codex extension installed, this search gives you the same `codex` that the Codex extension's own page runs, unless you set that extension's `chatgpt.cliExecutable`. To run a different program, set `program` in your channel. Agent Tower does not read the Codex extension's `chatgpt.cliExecutable` setting.

The install offer appears in the conversation as **Install Codex**, alongside a message that says Codex is not installed. It runs OpenAI's install script in a VS Code terminal; see [Let Agent Tower install it](install-agents.md#let-agent-tower-install-it). You can also install the Codex extension, install the ChatGPT desktop app on macOS or Windows, or set `program` in a channel of `agentTower.chat.codex.channels` to the path of the `codex` program.

If the program your channel names does not exist, is a folder, is not executable or, given as a bare name, is not on `PATH`, the conversation names the program, explains what is wrong and tells you which setting to change.

On Windows, npm installs Codex as `codex.cmd`, a script that Windows starts only through a shell. Agent Tower looks in each folder on `PATH` for `codex.exe` first, then `codex.cmd`. When it finds a `codex.cmd`, it starts the `codex.exe` that the script runs. If it cannot find that `codex.exe`, it skips the script and records this in its log.

If you set `program` to a `codex.cmd` on Windows, Agent Tower starts it the same way. When the script runs no `codex.exe` Agent Tower can find, the conversation says the program `is a script that starts no codex.exe here. Give the path of codex.exe itself.`

### Channels

You can add a channel to run another `codex` program or to run the same program with different arguments or environment variables, for example to use another Codex profile.

![With two channels set, the conversation's channel, Codex, under the message box.](../images/shots/codex-channels.png)

`agentTower.chat.codex.channels` lists your channels. By default, it has one channel named `Codex`. This is a machine setting. In a Remote-SSH window, set it in the remote machine's settings. For each channel, set `name` and, if you want to start a specific executable, specify it in `program`. If you leave `program` empty, Agent Tower finds one as described in [The Codex program](#the-codex-program). Use `args` for arguments that go before Agent Tower's own arguments and `env` for environment variables to pass to the program.

New conversations use the first channel in the list. If you have more than one channel, the message box shows which channel the conversation uses. You can switch channels under the message box between turns. The switch is available once the conversation's background terminal commands and subagents have finished and no approvals are pending.

When you change how a channel starts Codex (its `program`, `args` or `env`), each conversation on it moves to a Codex started with the new settings only when it has nothing left running there: a turn, a command in a background terminal, a subagent, or an approval waiting for you. Until then it stays where it is, so that work is not cut off.

To sign a channel in to its own account, run **Sign In to an Agent** and pick that channel ([Sign in](#sign-in)). Once you have several channels, you can check the `Channel` row in the Codex block of Account & usage in the Conversations sidebar ([Usage & billing](#usage--billing)) or pick which channel's settings you see in the [Codex Settings](#codex-settings) tab, and **Log Out of Codex** first asks which channel you want to log out of; its confirmation ends with `on the channel <name>` ([Check the account and log out](#check-the-account-and-log-out)).

This entry adds a channel named `Work` that starts its own program with the arguments `--profile work`:

```json
{ "name": "Work", "program": "/path/to/codex", "args": ["--profile", "work"] }
```

## Sign in

To open a new Codex conversation in the **Agent Tower Chat** view in the sidebar, pick **Codex** on the **New** bar in the **Conversations** sidebar and click **New in sidebar**. You can also press Ctrl+N (Cmd+N on macOS) in the message box of a Codex chat tab (see [Start a Codex conversation](#start-a-codex-conversation)).

If Codex has no credentials and its model provider requires an OpenAI sign-in, you see Codex's sign-in page in place of the new conversation. While that page is open in the sidebar, the title bar has no **Session History** or **New Session** button. If you open a new Codex conversation in an editor tab, the same sign-in page appears while the conversation has no messages, as it does in the Codex extension's own tab. Once you sign in, the tab shows the new conversation.

![The sign-in page in the Agent Tower Chat sidebar: Sign in with ChatGPT, Use API Key and Use device code.](../images/shots/codex-signin.png)

The page asks `How do you want to sign in?`:

- Choose **Sign in with ChatGPT** (`Use your ChatGPT plan and its rate limits`) to open the sign-in page in your browser. Codex waits for the answer on the machine where it runs. While the sidebar says `Signing in…`, you can select **Back** to cancel. Once Codex has the sign-in address, the sidebar says `Continue in browser` and shows the address so you can copy it.
- Choose **Use API Key** (`Pay for API usage with an OpenAI API key`), paste your key and select **Continue** to give it to Codex. The box already contains your key if `OPENAI_API_KEY` is set in your environment. **Get API Key** opens OpenAI's API keys page.
- Choose **Use device code** (`Sign in with ChatGPT by entering a code in the browser, for remote and headless machines`), use the copy button to copy your code, then paste it at the address shown.

After you sign in, the page shows a few notes, including `Codex can make mistakes`. Select **Continue** to open the new conversation's page. If sign-in fails, the reason appears above `How do you want to sign in?`.

To sign in from a terminal, run **Sign In to an Agent** from the Command Palette. Choose Codex, then choose a channel if you have more than one. The command runs `codex login` in a terminal with the channel's program, arguments and environment. You can also select **Sign in** for Codex under Account & usage in the Conversations sidebar to run the same command without choosing an agent.

Codex keeps your account in `auth.json` in `CODEX_HOME`, Codex's home folder. Agent Tower never sees the sign-in tokens.

### Check the account and log out

Open **Settings** in the conversation's header to see how Codex is signed in. With ChatGPT, you see your email and either your workspace or `Personal account`. Click your email to copy your user ID. With an API key or Amazon Bedrock, you see `Logged in with API key` or `Logged in with Amazon Bedrock` in grey. If you need to sign in to OpenAI to use Codex, choose **Sign in with ChatGPT**.

To sign Codex out, choose **Log out** from the **Settings** menu. This item is unavailable with Vertex AI or a model provider set in `config.toml` that needs no OpenAI sign-in. You can also choose **Log out** in Codex's block of Account & usage ([Usage & billing](#usage--billing)) or run **Log Out of Codex**. If you have more than one channel, **Log Out of Codex** first asks which channel to sign out of.

Whichever way you log out, you see `Log out?` with the message `You’ll need to sign in again to keep using Codex`.

### What depends on how Codex is signed in

| What | Where | Appears with |
| --- | --- | --- |
| Rate limits and when they reset | `/status`, and Codex's block of Account & usage in the Conversations sidebar | A ChatGPT sign-in |
| Monthly spend, and the warnings at 70% and 85% of its limit | `/status`, over the message box, and Codex's block of Account & usage in the Conversations sidebar | A model provider that reports its own usage, such as a gateway |
| **Upgrade for higher limits**, which opens ChatGPT's pricing page in your browser | The **Settings** menu in the conversation's header | A ChatGPT sign-in on the free or Go plan |
| [Usage & billing](#usage--billing) | Codex Settings | A ChatGPT sign-in, or a model provider that reports its own usage |
| [Speeds](#speed) | The **Speed** row of the model list, `/fast`, `/ultrafast` and **Cycle Codex Speed** | A ChatGPT or Amazon Bedrock sign-in |
| [The banner of a retiring model](#when-a-model-is-hidden-missing-or-retiring) | Over the message box | A ChatGPT sign-in |

## Start a Codex conversation

[Chat pages](chat.md#start-a-conversation) covers the ways you can start a conversation with any agent.

Opening a new conversation page in the sidebar does not start a Codex thread, so no MCP servers run for it yet. Your first message starts the conversation with the model, effort, [approval mode](#permissions-and-approvals) and [plan mode](#plan-mode) you choose on the page.

Once Agent Tower finds the Codex program, the `agentTower.chat.tabBarButton` setting controls the button with Codex's logo in an editor's title bar. With the default value (`tab`), the logo has a small plus at its lower right; click the button to start a Codex conversation in a chat tab. The button is hidden in this mode if the **New** bar already shows Codex. With `sidebar`, click the button to show the current Codex conversation in the sidebar or open a new conversation page there if none is open.

To open a new Codex conversation page in the sidebar from a Codex chat tab, press Ctrl+N (Cmd+N on macOS) in the message box. If Codex needs you to sign in, the sidebar shows its sign-in page instead ([Sign in](#sign-in)).

The default value for `agentTower.chat.commentCodeLens` is `codex`. With that value, select **Implement with Codex** above a TODO comment to start a Codex conversation in the sidebar's **Agent Tower Chat** view. See [Start a conversation](chat.md#start-a-conversation) for when the link appears and what it asks Codex to do.

If you see Codex in the **New** bar of the **Conversations** sidebar, selecting **New Conversation** starts a Codex conversation. See [Start a conversation](chat.md#start-a-conversation).

### The first message of a new conversation

Your first message waits for Codex to return [your administrator's requirements and Codex's permission profiles](#permissions-and-approvals) for the conversation's folder. The Codex extension waits for them too. While you wait, a spinner replaces the arrow on the send button. Hover over the button to see `Loading…`. If you send a message during the wait, it stays in the message box. When Codex returns the requirements and profiles, Agent Tower sends the message automatically and starts the conversation in an approval mode they allow. If you've already exchanged messages in the conversation, Agent Tower sends your next message at once.

Agent Tower opens a new conversation page only after Codex returns `config.toml` for the conversation's folder. If the file hasn't arrived within 60 seconds, the page stays closed. Opening it could show you a model the file doesn't name ([Choose a model and effort](#choose-a-model-and-effort)). When you start the conversation in a tab, an error notification ending with `Try again.` appears. In the sidebar, the Agent Tower Chat view shows its home page.

## On the conversation page

A Codex conversation uses the chat page all four agents share. Agent Tower adds Codex's own controls to it.

![The same Codex conversation in the Agent Tower Chat sidebar, with Codex's header row above the log.](../images/shots/codex-sidebar.png)

![A banner in place of a Codex conversation's message box: This is open in another app, Close it there to continue here, with a Retry button.](../images/shots/codex-open-elsewhere.png)

Codex lets one program at a time continue a conversation. If the conversation is open on Codex's own page, in `codex` in a terminal or in another program such as `codex exec`, a notice in place of the message box says `This is open in another app` and `Close it there to continue here.` You can still read the history. To continue on the chat page, close the conversation in the other program, then click **Retry**.

### The header and reply menu

In a chat tab, you see the shared header described in [Chat pages](chat.md#finding-your-way-in-a-conversation), with **Chat actions** and **Settings** before **Bookmarks**. Click the title button to rename the conversation: a box with the whole title selected takes its place. Until the conversation has a title, the `Untitled` button is visible only when you point at it or it has keyboard focus. Press Enter or click outside the box to save the new title, or press Esc to keep the old one. To open another Codex conversation, use the **Conversations** sidebar, which also shows the ones running a turn.

In the Agent Tower Chat view in the sidebar, the Codex header sits above the log and has four buttons: **Chat actions**, **Recent chats**, **Settings** and **New chat**. Click the title to open **Recent chats**, or choose **New chat** to start another Codex conversation. The view's title bar keeps its history button and **+** too, which list and start conversations of every agent, as on the other agents' pages in the view. When you go back to a conversation there, its log opens where you left it, or at the latest message if you were reading the end. **Recent chats** leaves out the Codex conversations that Agent Tower has [archived](archive-and-delete.md), but its search also finds them and marks them **Archived**. The **Recent chats** icon spins while any Codex conversation is running a turn. The sidebar header appears with the first message in a new conversation. If the title doesn't fit, you'll see `…` at the end.

![The Settings menu in a Codex conversation's header: the signed-in email, Personal account, Codex settings, Keyboard shortcuts and Log out.](../images/shots/codex-header-menus.png)

![The More actions menu under a Codex reply, with Branch in new chat and Auto-review stats.](../images/shots/codex-reply-more.png)

Use **Chat actions** to rename or archive the conversation, or its **Copy** submenu to copy a deeplink, the whole conversation as Markdown, or its working directory. Open **Settings** in the header to [check the account and log out](#check-the-account-and-log-out).

On a sub-agent's page, click the back arrow, the sub-agent's dot or its name in the header to open the conversation that started it.

The line above a reply shows its time and how long after your message it came; on the last reply in a turn, it also shows the turn's context share, cost and model. A 3px gap separates the line from the text. The text stays in place as the figures arrive.

In **Focus view**, only the last reply in each turn shows this line. While the turn is in progress, the line appears above the latest reply in the log. Thinking rows and steps you open do not show it.

**Copy** and **Bookmark** stay visible below the last reply. Under an earlier reply, they appear only while your pointer is over that reply. To continue from that point in a new tab, open **More** and choose **Branch in new chat**. The new conversation includes everything up to that reply.

When your pointer is over one of your messages, a row of buttons appears under it: **Copy message**, **Edit message** on your latest message, and **Fork from here** and **Rewind to here** when no turn is running. In a narrow page, such as a narrow sidebar, **Fork from here** and **Rewind to here** show only their icons. Hover over an icon to see its name. While you edit a message, its row of buttons is hidden. The edit box shows `Sending this edit will replace the reply and remove later messages from this chat.` below your text, with an info button followed by **Cancel** and **Send**. Select the info button to see a note explaining that editing doesn't undo file changes or the effects of commands that already ran. The row comes back when you send or cancel the edit.

Open **More** to see which Codex memories the reply cited, or choose **Auto-review stats** for the actions Codex's [automatic review](#automatic-review) approved or denied in that turn. If the turn ran hooks, **Hook stats** in the same menu lists them.

### The message box

Under the message box, use the approval mode menu (its hover says `Change permissions`) to set [what Codex may do before it asks you](#permissions-and-approvals), or the model button to [choose a model and effort](#choose-a-model-and-effort).

![The Work locally menu above the message box. Local is checked. Hovering over Local shows "Work on csv-import", where csv-import is the checked-out branch.](../images/shots/codex-work-locally.png)

The empty message box shows the same placeholder text as Codex's own page. A new conversation starts with `Do anything` in the sidebar or `Ask Codex anything. @ to use plugins or mention files` in a tab. The placeholder changes to `Ask for follow-up changes` after the first message and stays that way whether a turn is running or not.

When `agentTower.chat.codex.followUpQueueMode` is set to `queue` (the default), a message you send during a turn waits in Codex's queue. As in the Codex extension, the queue is a list above the message box, one line per message, with the message's buttons at the right of its line. **Delete queued message** removes the message from the queue and leaves the message box as it is. As in the Codex extension, **Edit message** removes the message from the queue and adds its words and images after anything already in the message box. The edited message goes to Codex only when you send it again. Agent Tower notices, messages from other conversations and messages a [supervisor](supervisor.md) passed on for you have no **Edit message**, since only words you typed go back into the message box. Each of these lines shows the sender just before the words: the notice's name, the other conversation's title, or `Sent by <supervisor>`. **Submit without interrupting the model** sends the queued message into the turn in progress. The others stay queued in the same order. When two or more messages are queued, the last line also has **Send all now**, marked with two triangles pointing up, one above the other. Select it to send all queued messages into the current turn in the order shown. If no turn is running, Codex takes the queued messages in order, one per turn. To move a queued message, use its **...** menu or drag it up or down by the mark at the left of its line, as you can in the Codex extension. The menu lists **Move up** and **Move down** before **Turn off queueing**, but shows a move only when there's another message in that direction. The line fades while you drag it.

Before a new Codex conversation has a message of its own, pressing Up in its empty message box brings back the messages you sent in any Codex conversation, the latest first, as Codex's own new chat page does. Sending a message again brings it to the top of the list. The list leaves out messages sent by a [wake-up](#wake-ups), a [supervisor](supervisor.md) or another conversation. A message sent in another VS Code window shows up within a minute, or as soon as that window closes. Once the new conversation has messages, Up brings back its own.

The plan switch appears under the message box while [plan mode](#plan-mode) is on. If you have more than one [channel](#channels), you can see the conversation's channel in the message box and switch channels between turns.

**IDE context** sends the names of your open editor tabs with your message. In the Agent Tower Chat view in the sidebar, it also sends the file and the lines you selected. Click **IDE context** to turn it off; the button appears only while it is on. Type `/ide` to turn it on again, or control what you send with the [Chat pages](chat.md#settings) settings `agentTower.chat.attachOpenFile` and `agentTower.chat.attachSelection`. The switch is the same in every VS Code window: after you turn it off in one window, another window shows it off as soon as you switch to that window.

To see where Codex runs, open the menu in the **Work locally** row above the message box. The menu heading is **Work in** before the conversation starts and **Continue in** after it starts; the only item is **Local**. Hover over **Local** to see which branch is checked out. The **Work locally** row is hidden when you set [`agentTower.chat.codex.conversationDetailMode` to `STEPS_PROSE`](#how-much-of-each-turn-the-log-shows). It is also hidden before the conversation starts if the folder is outside any git repository. The **Work locally** row steps aside while a [permission request](#permissions-and-approvals) waits on a page too short to show both. It comes back when you answer or fold the request, or when the page has room.

The [background pill](chat.md#context-and-background-work) sits after **IDE context**, at the end of the controls on the left, so nothing else in the row moves when it appears or disappears, as it does each time the turn starts or ends a command. In a narrow message box, where the model has a line of its own above the buttons, the pill goes at the end of the model's line, or on a line of its own above it when the model's line is full. The buttons stay at the bottom of the box either way.

As the row under the message box runs out of room, three controls switch to icons to keep the row on one line. **IDE context** drops its label first, then **Plan**, then the approval mode menu. This keeps the message box at the same height as the page narrows or the background pill appears. While the message box is in [goal mode](#goals), **Goal** appears next to **Plan** and loses its label when **Plan** does. It stays there until you send the goal or clear it with its x. Only if the row still does not fit with all three labels hidden do five controls move to the start of the next line, in this order: the [information, **Focus** and note buttons](chat.md#finding-your-way-in-a-conversation), the [context ring](#the-context-ring) and the background pill. The ring keeps its place when the pill appears or disappears. In a narrow message box, the information, **Focus** and note buttons go into the **More actions** (**…**) menu when the line of buttons has no room for them. Even if there is room for labels, the approval mode menu, **Plan** and **Goal** show only their icons when the row is 440 pixels wide or less. **IDE context** shows only its icon at 325 pixels or less.

### Find a command

To find a command, type `/` in the message box followed by letters from the command. The menu that opens matches those letters the same way Codex does. Your letters must appear in order in a command's title or Codex ID, but after the first letter you can skip to the start of a later word, as in `/pm` for **Plan mode** and `/ic` for **IDE context**. Capitalization makes no difference. Typing `/mo` finds **Code review** by its ID, `review-mode`, and typing `/tier` finds speeds such as **Ultrafast** by the `service-tier:` prefix in their IDs.

The menu skips command descriptions and takes your spelling as typed, so `/cmpact` shows `No commands` rather than **Compact**. The section with the best match comes first ([which commands are in which section](#what-a-codex-conversation-shows)); within each section, a match at the start of a title or ID ranks above one further in, with ties in title order. With only `/` in the box, the **Codex** section lists its commands by title. The first row is always highlighted, so you can press Enter to take it.

### The context ring

Hover over the context ring under the message box to see how much of the model's context window your conversation uses. A bar spans the window and marks the point where Codex compacts the conversation. You can see the conversation's token count and how many tokens the [work plan](#the-work-plan-in-codex) has added since the last compaction. The hover also shows where the window size comes from: `agentTower.chat.codex.contextWindow` (see [Context window](#context-window)), `model_context_window` in a `config.toml` file, or Codex's default.

![The box over the context ring: the model, tokens in context out of the window, where Codex compacts, this conversation's token counts and the work plan's share of the context.](../images/shots/codex-context-ring.png)

Click the ring to compact the conversation. During a turn, clicking it only shows `Compact is disabled while a chat is in progress`. On Codex pages the ring is off by default, as in a new setup of the Codex extension. You can turn the ring on in [Codex Settings](#codex-settings) with **Show context usage** (`agentTower.chat.codex.contextMeter`). If you have set `agentTower.chat.contextMeter`, the setting shared by all agents' pages ([Chat pages](chat.md#settings)), Codex pages follow it until you set **Show context usage**.

### How much of each turn the log shows

Use `agentTower.chat.codex.conversationDetailMode` to choose how much of each turn you see in the log, as you can with Codex's own setting of the same name. When you change the setting, Agent Tower redraws open conversations.

With `STEPS_COMMANDS` (the default), each command's name tells you what ran. You can open its card and the diff for each changed file. The turn's change card lists the files it changed (see [Undo a turn's changes](#undo-a-turns-changes)). `STEPS_EXECUTION` shows the same detail.

For a shorter everyday log, choose `STEPS_PROSE`. Commands keep their names but have no card to open, and changed files show by name, with no diff. Those rows are plain lines: the Tab key passes over them, as in Codex's own panel. Long code lines in replies wrap. A command's approval request is headed `Ask permission`.

### Long conversations

While a tab opens a Codex conversation, you see a centered Codex logo until the messages and the message box are ready to display together. The page opens with only the latest five turns in view. It loads five more each time you scroll back to the top until you can see the first turn. If the turns on screen do not fill the log, the page loads more without you having to scroll.

You see no indication at the top of the log while earlier turns load. The turn you are reading stays in place. If those turns fail to load, you see no error. Scroll up again to retry.

### What a Codex conversation shows

The log of a Codex conversation has some rows and notices that only Codex reports; the rest are in [Chat pages](chat.md).

| What you see | What it is |
| --- | --- |
| A row named after what Codex did, such as `Code review`, `Auto-review approved` or `Codex switched from … to …` | Something of Codex's own. Click the row to read Codex's text and details. A row that changes, such as a review that starts and then ends, stays one row |
| `Codex asks` | The questions in a reply. The row starts open; answer a question in your next message |
| A question card with Codex's options, and `Codex answers this itself if you do not.` | Choose an option or write your own answer. While the card waits for your answer, it replaces the message box and the row of buttons under it, just as on Codex's own page. The line under the conversation reads `Waiting for your answer` in place of the working row, and the tab icon shows the red dot. Once you answer, the box returns with your text, attachments and cursor where you left them. The card takes the focus when it arrives, even while you are typing in the message box, so you can press Enter to use the first option. If you're typing in another field, such as the Find bar, the focus stays there. As on Codex's own page, if you do not answer within 90 seconds, the card says `Codex went on without your answer`. The card counts down the seconds left (`Codex answers this itself in <n>s if you do not.`) only when Codex sends the time limit. When you reopen the conversation, the card shows the answer you gave. |
| `Codex’s plan` and the plan's title | The plan Codex proposes in [plan mode](#plan-mode) |
| `Thinking…` with the summary under it | You see the model's brief account of its reasoning as it comes in. The row stays open while the model thinks and folds to `Thought for <n>s` once it is done; click it to open it again. If you open or fold it yourself while the model thinks, it stays as you left it. In a conversation narrower than about 600 pixels, the row shows its time without the model, as the line under a reply does |
| `Raw reasoning` | The model's own reasoning, when it gives one besides the summary under `Thinking`. Folded until you click it |
| `Warning`, in the warning colour | A warning Codex gives about this conversation, shown once |
| A hook's words on the right, with **Hook feedback** under them | What a hook told Codex to carry on with. Click the words to read the whole text; **Hook feedback** opens the hooks in [Codex Settings](#codex-settings) |
| `A hook blocked the prompt: <reason>` under your message | A `UserPromptSubmit` hook stopped the message before Codex sent it to the model |
| A warning-coloured banner above the message box | What the hooks of the last turn warned about. It goes when you dismiss it or when the next turn starts. Its pulse button opens **Hook stats** |
| **Hook stats** | A turn's hook runs: how many ran, were blocked or failed, and each run with its event, where the hook is set up and what it said. Open it from that banner, or from **More** under the turn's reply |
| An image under an `imageGeneration` row | The image Codex generated. When Codex could not make it, the row says why |
| `Viewed an image` or `Viewed <n> images` above a strip of images | The images Codex looked at since your last message. Click the row to fold or unfold them |
| `Working folder changed`, `Working folder missing` | The folder the conversation worked in is gone. Codex either goes on in this window's folder or, when the window has no folder, waits for you to open one. Click a folder to copy it |
| `Agent Tower notice: …`, `Codex Plus notice: …` | Agent Tower uses these messages to notify Codex. One such notice can report that a command the conversation left running has finished. Also a notice left in a conversation by Codex Plus, the extension Agent Tower replaced. Each is a small grey line in the middle of the log; click it to read the notice as it came. When a conversation led by a [supervisor](supervisor.md) changes, the notice has the same format on every chat page: one line with Agent Tower's icon and name |
| `Scheduled wake-up` on a message | The message came from the conversation's [wake-up](#wake-ups), not from you |
| `<N> denied actions` after `Worked for`, `Turn ended by Auto-review`, `Want fewer approval prompts?` | [Automatic review](#automatic-review) |
| **Declined** at the right end of a command's row and a hollow ring for the row's dot | You declined the command on its request card. The row still shows the command, with no output |
| `Requested permission` on an MCP tool's row | Open the row to see Codex's request for permission to make the call and your answer (`Accepted` or `Declined`). The result is `Cancelled` if the turn ended while Codex was waiting for a response or if your reply stopped the turn |
| A todo list with a line under it | Codex's plan update; the line is its explanation |
| `Diff too large to preview`, `Contents deleted` or `No changes` under a file change's row | Why the change shows no lines: Codex sent no diff, deleted the file, or left it as it was |
| A button with the sub-agent's dot at the right of its row | Opens the sub-agent's own conversation in a tab of its own |
| A sub-agent row such as `Wait for sub-agents` or `Close a sub-agent` | Codex managing its sub-agents without a message for them. The sub-agents it acted on have rows and reports of their own |
| `The change could not be written:` and the files, under a file change's row | Codex tried the change and it failed. Codex gives no reason |
| Each of Codex's messages in a turn as its own paragraph, with its commands and file changes between them | When you open a conversation written by an older version of Codex, you see the same layout, even though Codex returns its messages without the commands and file changes. Agent Tower reads the commands and file changes from the conversation's file and shows each command card. These turns have no change card, so you can't use **Undo** or **View changes** for their file changes |
| A command's output with no colours | The colour and cursor codes the command printed are left out, also while it runs, so they do not show as boxes between the words |
| A command whose row still has its running dot after the turn | A command Codex left running in a background terminal; its row gets the output when the command ends. Any other command still running when you stop the turn shows as stopped, and the background pill does not count it. The stop button and Esc end only a turn: to stop a command left running, use **Stop** on its card under **Background processes** in the [Agent map](chat.md#agent-map), or **Stop all background terminals** there |
| A status after a dot on an MCP tool's row, such as `· Scanning 12 of 30 partitions` | The latest status the MCP server reports while Codex waits for a long-running call, with Codex 0.180.0 or later. Each new status replaces the last one, and the status goes away when the result arrives or the turn ends. A reopened conversation does not show it, because Codex does not keep it |
| `MCP server “<server>” asks you to open a link` | The card shows the address of the page the MCP server asks you to open, with the host name in bold, followed by the server's message. A warning appears if the host name could be mistaken for another site's. Each click on **Open in browser** opens the page without answering the request. The button works only for https pages. Choose **I’m done, continue** to tell Codex you've finished, or **Decline**. Once you answer, the card goes away and leaves no row in the log |
| `<server> requests information` | An MCP server's form replaces the message box until you answer it. Once you answer, the row says `<server> requested information`; click it to see the request and your answer. Codex's `Update settings for better results?` card also replaces the message box. The page shows one request at a time: a question from Codex first, then an approval, then the newest form |
| A suggestion card | A connector or plugin Codex suggests, with why. **Connect** opens the page where you connect or install it, and **Enable** the one where you turn it on; **Continue** tells Codex you did, **Not now** that you did not |
| `Reconnect MCP server "<name>"` | An MCP server's sign-in has expired, while `mcp_startup_authentication` is on in `config.toml`: [Codex Settings](#codex-settings) |
| Banners over the message box | [Safety stops](#safety-stops), [The Windows sandbox](#the-windows-sandbox), [a retiring model](#when-a-model-is-hidden-missing-or-retiring) |
| `You’re approaching the <provider> spending limit`, `<provider> spending limit reached` | A banner over the message box once the conversation's model provider reports 70% and again 85% of its monthly limit spent, and once it reports the limit reached, with when the limit resets. **Dismiss** hides the warning in every Codex conversation on that provider until the next threshold or the next month; **Check again** reads the spend again |
| `/status` | As on Codex's own page, you see a **Status** card above the message box. You can see the conversation's ID and how much context you have left. The card uses the last call's input and output token counts to calculate the remaining context. If you use a [ChatGPT sign-in](#what-depends-on-how-codex-is-signed-in), the card also shows your account's rate limits and when they reset. If the conversation's model provider reports its own usage, such as a gateway, the card shows `Monthly spend` in their place: how much of the monthly limit is left, how much you've spent of it and when it resets, or how much you've spent and `No limit`. If the conversation runs on another model provider that reports no usage, the card shows `Rate limit: Unavailable` instead of your account's limits. **Close** or Esc puts it away |
| `/feedback` | Codex's **Share feedback** dialog: a kind, the details and whether to include Codex's diagnostic logs. It asks once more before it sends ([What is different from the Codex extension](#what-is-different-from-the-codex-extension)) |
| A grey line such as `Copied to clipboard (<n> characters, <n> lines)` | What [`/copy`](chat.md#typing-a-message) copied, or why it copied nothing |
| `/settings`, `/mcp` | Open [Codex Settings](#codex-settings), and list Codex's MCP servers in an output channel |
| The `/` menu | Commands that do what an action of Claude Code's panel does are under that panel's sections, by its names: **Export session** under Session (**New session** and **Resume session** once you type), **Instructions** under Customize, **Status** and **View help docs** under Support. Codex's other commands are under **Codex**, as Codex names them; **Branch chat**, **MCP** and **Reasoning** open their own lists. What you type after `/` is matched as Codex matches it: [Find a command](#find-a-command) |

## Permissions and approvals

Use the approval mode menu under the message box to choose how much Codex can do before it asks you. Press Shift+Tab in the message box to move to the next mode. The mode you choose last is the one new Codex conversations start in, in every VS Code window. A conversation in **Ask for approval** or **Approve for me** keeps its own mode when you choose the other of those two in another conversation. Choosing **Full access** there switches this conversation to **Full access** too.

![The approval mode menu: Ask for approval, Approve for me (checked) and Full access, each with its description.](../images/shots/codex-permissions.png)

| Mode | What it does, in Codex's words |
| --- | --- |
| Ask for approval | Always ask to edit external files and use the internet |
| Approve for me | Only ask for actions detected as potentially unsafe |
| Full access | Unrestricted access to the internet and any file on your computer |

Choosing **Full access** in the approval mode menu, or reaching it with Shift+Tab, opens a dialog titled `Turn on Full Access?` that lists what Codex can do in that mode. The mode changes only when you choose **Confirm**.

When a subagent needs approval, you see Codex's own wording with the subagent's name, such as `Do you want Test runner to run this command?`.

If the approval settings in `config.toml` match none of the three modes, the menu adds `Custom (config.toml)` with the description `Uses permissions defined in config.toml`. You can also choose any permission profile defined in a `[permissions.<id>]` table in `config.toml`. The menu shows each profile's id and description, or `Uses the permissions defined by this profile` if the profile has no description. To edit the file, click **Open config.toml** in the [Codex Settings](#codex-settings) tab.

An administrator can limit your choice with requirements set in `requirements.toml` or a device policy. Agent Tower reads the requirements and `config.toml` that apply to the conversation's folder.

The menu omits **Ask for approval** when requirements rule it out and greys out **Full access** with `Disabled by requirements.toml` when requirements rule out that mode. It greys out **Approve for me** with `Requires default sandboxed permissions in this workspace` when requirements rule it out or `config.toml` sets `features.guardian_approval = false`.

If requirements say the conversation's model must use automatic review, where Codex reviews actions itself, Agent Tower switches the conversation to **Approve for me**. It is the only mode you can choose.

When Codex asks your permission, the request can offer more than three answers, in Codex's order. For a file edit, they are **Allow once**, **Allow all edits**, which lets this and later edits of the conversation go without asking, **Deny** and **Deny and stop the turn**; the title bar of its diff has **Allow Once**, **Allow All Edits** and **Deny** ([Answering in the diff](chat.md#answering-in-the-diff)). Press a key from 1 to 9 to choose the corresponding answer. When the request arrives, focus moves to the first answer, **Allow once**, so you can press Enter to allow it. This happens even while you are typing in the message box. While the request waits, the page hides the message box and the row of buttons under it. Codex's own page moves focus and hides these controls the same way. When you answer the request or fold it to its title, the message box comes back with your text, attachments and cursor where you left them. If the keyboard is in another field, such as the Find bar, the focus stays there. After you answer a request and none is left waiting, the focus returns to the message box.

### Automatic review

In **Approve for me**, Codex's automatic review answers approval requests for you. Codex asks you only about actions it detects as potentially unsafe.

![After a turn of approved commands, the card Want fewer approval prompts? in place of the message box, with Keep manual approvals and Approve for me.](../images/shots/codex-approve-nudge.png)

If automatic review denies any actions in a turn, the turn's `Worked for <time>` line shows `<N> denied actions`. Hover over the line to see `View the actions and why they were denied.` To see which actions automatic review approved or denied in a turn and why, open **Auto-review stats** from the reply's **More** menu. If it denied any actions, the `Auto-review stats (<N> rejected)` button before **More** opens the same list.

To allow one retry, type `/approve` and choose an action from the ten latest denials in this conversation, listed under `Select an auto-review denial to approve one retry. The retry will still go through auto-review.` Each row shows the action on one line and the reason on the next; hover over it to see both in full. Choosing an action does not run it.

If automatic review denies too many requests in one turn, Codex ends the turn. The log shows `Turn ended by Auto-review` and `This turn reached the limit for denied requests. Add more context or ask Codex to continue without the blocked action.`

In **Ask for approval**, the chat page asks `Want fewer approval prompts?` after your third manual approval in a conversation. After you answer it, the count starts again, and the question comes back after three more. As in Codex's own panel, only the approvals you give while the conversation uses Codex's default workspace sandbox count. Approvals don't count while the conversation runs read-only, such as while [the Windows sandbox](#the-windows-sandbox) is not set up, or uses Codex's granular approval policy. Choose **Approve for me** to switch that conversation to automatic review, or **Keep manual approvals** to stop the question for good in every conversation, which also removes the card from the other conversations that show it. Until you choose, the card takes the message box's place. If the conversation moves to another `codex app-server` before you choose, the card goes away and the count starts again. When the card appears, the focus moves to **Approve for me**, so Enter chooses it. As with a permission request, a field you are typing in keeps the focus. The [rail](chat.md#moving-between-messages-and-conversations) on the right edge of the page sits above the card, just as it does above a waiting permission request. If the window is too short for the rail to fit above the card, the rail is hidden.

### The Windows sandbox

On Windows, Codex sets up a sandbox before a conversation can create files, edit code or take actions. When Codex reports that the sandbox has never been set up or needs an update, a banner over the message box says `Finish Windows setup to continue` and `Finish setup before creating files, editing code, or taking actions`. Click **Continue** to run Codex's setup.

| The banner says | What it means | What you can do |
| --- | --- | --- |
| `Finishing Windows setup`, with a spinner | Setup is running. Agent Tower waits up to 20 minutes for it | Wait |
| `Windows setup is complete` | Setup worked | Nothing: the banner goes after 5 seconds, or when you click its × |
| `Windows setup didn’t finish` and the reason, such as `Approval was canceled`, `Failed to start setup` or `Setup timed out` | Setup failed | **Retry setup** |
| `Couldn’t check Windows setup` | Agent Tower could not read whether the sandbox is ready | **Try again** |

**Continue** starts setup that asks Windows for an administrator's approval, unless your administrator requires setup to run without administrator access. If setup with administrator access fails, click **Continue without administrator access** to try again without it.

While Codex reports that the sandbox needs its first setup or an update, Agent Tower uses Codex's read-only mode for each Codex conversation on this computer, regardless of the mode you chose. Codex's chat page does the same. Read-only mode uses a read-only sandbox, approvals on request and no network. The approval mode button shows `Ask for approval`, the name Codex's page uses for read-only mode. You can send messages as usual, and turns Agent Tower starts on its own, such as notices, also run read-only.

If you choose a mode from the menu, the button keeps showing `Ask for approval` until the sandbox is ready. After setup succeeds, a conversation that ran read-only switches to the mode you last chose in any conversation. If you haven't chosen one, it stays read-only until you choose a mode from the menu.

Your administrator's requirements determine whether the conversation can run in read-only mode. Agent Tower holds your message until it finishes checking those requirements.

In the cases below, Agent Tower holds back your messages and turns it starts on its own, such as notices, as Codex's page does. If you try to send a message, your text stays in the message box and a dialog opens with `Unable to send message` followed by the reason.

| When | The dialog says |
| --- | --- |
| Requirements rule out read-only mode, or require automatic review for the conversation's model; the conversation keeps its own mode | `Set up Agent sandbox to continue`, or `Update Agent sandbox to continue` when the sandbox needs an update |
| Setup is running, in any mode | `Set up Agent sandbox to continue` |
| The banner says `Couldn’t check Windows setup` and the conversation doesn't run read-only | `Couldn't check Agent sandbox status` |

When setup succeeds, it writes the kind of sandbox to `windows.sandbox` in `config.toml`. Codex reads `config.toml` again without restarting, so other conversations on the same `codex app-server` keep going.

If your version of Codex is too old to report its sandbox, you see no banner and Agent Tower holds no messages back.

## Safety stops

When Codex stops a turn, holds back a reply or ends the conversation for a safety reason, the page shows a banner over the message box or a row in the log, as the Codex extension's page does.

![A request Codex stopped for safety: safer suggestions under the message, and the banner This content can't be shown above the message box.](../images/shots/codex-safety.png)

| What you see | When | What you can do |
| --- | --- | --- |
| `This content can't be shown`, over the message box | Codex stopped the turn for a cybersecurity or a biology request. For cybersecurity, the banner says that for authorized security work you can apply for Daybreak to get broader access | **Give feedback** opens `/feedback`, **Learn more** opens an OpenAI help page, and × puts the banner away for that turn |
| `Chat ended as a precaution`, in place of the message box | Codex could not confirm the agent was interpreting your instructions correctly, and ended the conversation | **Start new chat** |
| A banner with **Continue with GPT-5.6 Terra** | Codex reported that the account's conversations were flagged for cybersecurity risk again and again. It shows at most once a day across all conversations, and stays across your next messages until you dismiss it or a later stop takes its place | **Continue with GPT-5.6 Terra** switches the conversation to that model, while Codex's model list has it; × dismisses the banner |
| `Giving this request a little extra thought`, in the log | Codex holds the reply back for a safety check | **Retry** with a faster model, which may be less capable of handling complex requests; **Dismiss**; **Learn more** |
| `I can’t help with this request. Preparing alternative suggestions…`, then `Here are a few ways I can help.` and a list | Codex refused the request for a safety reason. A sentence before the list says what the request touched and what Codex can give an overview of instead | Choose a suggestion to start a new chat with your earlier context |

## Plans, goals and wake-ups

In plan mode, Codex proposes a plan before it starts work. You can set a goal for Codex to keep working towards on its own, or use a wake-up to have Agent Tower send a message to the conversation on a timer.

On a Codex page, "plan" can mean three things. The `Codex’s plan` row shows the plan Codex proposes in [Plan mode](#plan-mode). In the log, you see Codex's plan update as a todo list with a line under it. Codex uses that list to keep track of its own steps while it works (see [What a Codex conversation shows](#what-a-codex-conversation-shows)). The [plan bar](plan-bar.md) above the message box shows Agent Tower's work plan, its own list of tasks for the conversation (see [The work plan in Codex](#the-work-plan-in-codex)).

### Plan mode

Choose **Turn plan mode on** or **Turn plan mode off** in the `/` menu.

![A proposed plan in plan mode: the row Codex's plan with its title, Implement this plan? above the message box, and the plan open in a tab beside the conversation.](../images/shots/codex-plan.png)

You can find the proposed plan in the turn, in a row labelled `Codex’s plan` with the plan's title. Click the title to read the plan in its own tab.

As on Codex's own page, `Implement this plan?` replaces the message box. When you answer or dismiss the question, the message box returns with the text you had typed in it. The question has two answers: press 1 to have Codex implement the plan, or type what you want instead in the box of the second answer. Pressing 1 also closes the plan's tab.

### Goals

To give a conversation a goal, type `/goal <objective>` in the conversation. You can then follow and manage the goal from the goal bar above the message box.

Send `/goal` alone, choose it from the `/` menu, or choose **Goal** from the **+** menu under the message box to enter goal mode. The box asks you to describe your goal, and your next message sets it. While Codex offers a model with `Persistent`, Codex's effort for long-running tasks, all three choices work like `/persistent` instead (see [Choose a model and effort](#choose-a-model-and-effort)). You still enter goal mode on the sidebar's new conversation page or on a model with Cyber or Daybreak in its name that does not offer `Persistent`.

While Codex offers a model with `Persistent`, a new conversation starts with Codex's goal tools off, as Codex does, unless you start it with a goal or on such a Cyber or Daybreak model. In a conversation started that way, `/goal <objective>` sets no goal and says `Use /goal to enable persistent mode, then send your task.`

![The Edit goal box open over a Codex conversation, with the goal bar, Pursuing goal and the time spent, below it.](../images/shots/codex-goal.png)

The goal bar shows the objective, its status and the time spent on it. For a goal with a token budget, a bar that says `Pursuing goal` or `Goal limited` shows how much of the budget Codex has used instead of the time spent.

From the bar, you can pause a goal marked `Pursuing goal`, and resume one marked `Paused goal`, `Goal stalled` or `Goal usage limited`. A goal marked `Goal limited` has spent its token budget, and you cannot resume it.

You can also edit the objective or clear the goal from the bar. When you edit, the current objective is already filled in. When Codex achieves the goal, the bar disappears and `Goal achieved in <time>` appears under the reply until you set another goal.

To manage a conversation's goal, right-click its row in the **Conversations** sidebar and choose **Pause Goal**, **Resume Goal** or **Clear Goal**. Agent Tower reads goals only for the rows you can see, so a row shows its goal and these commands a moment after it scrolls into view. The conversation's [Agent map](chat.md#agent-map) also lists the goal, where you can use **Pause**, **Resume** or **Clear**.

### Wake-ups

The model sets a wake-up with the work plan's `set_wakeup` tool by giving it a prompt and an interval in minutes. Each time the wake-up is due, Agent Tower sends the prompt as a message marked `Scheduled wake-up` once the conversation is idle and open in a VS Code window, in a tab or in the sidebar.

Agent Tower sends a Codex wake-up only when the token mode is All features or when the mode is Custom and `agentTower.chat.codex.wakeUps` is on. Otherwise, the work plan leaves `set_wakeup` out of the tools it offers Codex. If Codex calls `set_wakeup`, the call is refused with a reason, so Codex asks you to turn on wake-ups instead of waiting for one.

![A message sent by a wake-up, shown as a one-line Scheduled wake-up row, with Codex's reply and a 1 scheduled pill in the message box.](../images/shots/codex-wakeup.png)

![The Agent map of a Codex conversation, listing its wake-up with the next time it runs and its goal with Pause and Clear.](../images/shots/codex-agent-map.png)

When you close every tab and window that shows the conversation, its wake-ups pause until a window shows it again. This applies even while Agent Tower's [background process](background.md) keeps the conversation running. When you stop a turn, the wake-up pauses until another turn starts in that conversation.

Run **Agent Tower: Show Status** to see each wake-up and whether a window shows its conversation. A wake-up expires seven days after the model sets it. Agent Tower stores it in `$CODEX_HOME/plugins/data/agent-work-plan-agent-tower/` as `<thread>.wakeup`, where `<thread>` is the conversation's ID.

To cancel a wake-up, click **Remove** on the wake-up in the conversation's [Agent map](chat.md#agent-map).

In the `Custom` [token mode](token-costs.md#choose-a-token-mode), you can turn wake-ups on or off with `agentTower.chat.codex.wakeUps`. Agent Tower reads this setting only in that mode.

## Code review

In a git repository or a project folder, type `/review` and choose **Review uncommitted changes**, or select one of your branches under **Review against a base branch**. Or type `/review <branch>`. Codex compares changes from the merge base of `HEAD` and the branch you choose.

![The /review menu: Review uncommitted changes, and the branch main under Review against a base branch.](../images/shots/codex-review.png)

Leave `agentTower.chat.codex.reviewDelivery` at its default, `inline`, to have Codex review your changes in the current conversation. If a turn is running there, the review starts in a new conversation. With `detached`, `/review` always starts a new conversation in its own tab, and the conversation you typed it in shows nothing about the review. A review in a new conversation uses the model and effort from the conversation where you typed `/review`. To read the findings, look for the `Code review` row in the log of the conversation where the review runs.

## Skills, plugins and AGENTS.md

To use a skill in a message, type `$` in the message box and pick one of the skills Codex has enabled. Each skill shows its source: `Built-in`, `From a plugin`, `Project` or `Local file`. Your pick goes into the message as `$<name>`. When Codex reads a skill's `SKILL.md`, its row says so by the skill, as in `Read Release Notes skill` ([Which skills a turn used](chat.md#which-skills-a-turn-used)).

![The $ list of skills, each with its description and where it comes from: the project, a local file or the Work plan plugin.](../images/shots/codex-skills.png)

**Plugins** in the `+` menu under the message box lists the plugins Codex loads; select one to insert `@<name>` into your message.

In a git repository or a project folder, you can use `/init` to ask Codex to write an `AGENTS.md` for that folder. Codex leaves an existing `AGENTS.md` alone.

Use `agentTower.chat.codex.skillsListBudget` to set how many tokens Codex can spend on its skill list each turn, up to 10,000. Agent Tower writes the limit to `config.toml` as `skills.max_context_tokens`. It applies to every Codex session that uses that `CODEX_HOME`, including sessions in a terminal and on Codex's own page. Codex uses its own setting at the default budget of `0`, and returning to that default clears only the value Agent Tower wrote.

To keep Codex from listing or running a skill, add its name to `agentTower.chat.codex.disabledSkills`. For a plugin's skill, use `Plugin-name:skill-name`. Agent Tower writes a `[[skills.config]]` entry with `enabled = false` to `config.toml` for each name. Taking a name off the list deletes only the entry Agent Tower wrote.

## Undo a turn's changes

When a turn ends, its change card lists the files it changed. **View changes** opens the turn's files in VS Code's multi-file diff, and hovering over a file's row on the card shows just that file's diff.

![A turn's change card, Edited 5 files with its line counts, Undo and View changes, and the changed files.](../images/shots/codex-undo.png)

To take back all of the turn's file changes at once, select **Undo** just before **View changes**. Agent Tower does not ask for confirmation. `Changes reverted` appears at the top of the page. To restore the changes, select **Reapply** in place of **Undo**. You see `Changes reapplied`.

**Undo** is greyed out when the folder is not in a git repository, a changed file is outside the repository, or the changes are too large; hover over it to see which, for example `Undo requires a Git repository`.

A dialog lists any files Agent Tower cannot revert; other failures show `Failed to revert changes`.

With `agentTower.chat.codex.conversationDetailMode` set to `STEPS_PROSE`, turns have no change card, so **Undo** is unavailable. See [How much of each turn the log shows](#how-much-of-each-turn-the-log-shows).

## Models, effort and speed

### Choose a model and effort

Click the model button under the message box or press Ctrl+Shift+M to open the `Model` list. Use Up and Down to move through the list, Enter to pick a model, or Esc to close the list. The list uses Codex's names, `5.5` for GPT-5.5. Experimental models are under **Experiments**. When Codex offers a recommended model and effort, choose `Default` at the top to return to both.

![The model popup: the models, an Experiments group, the effort slider set to Ultra and the Speed row.](../images/shots/codex-model-list.png)

Under the list, `Effort (<level>)` shows your current effort alongside one clickable step for each effort Codex offers for the model. If the model offers `Persistent`, Codex's effort for long-running tasks, click the round button after the steps to select it. Click it again to return to your previous effort.

When you choose `Ultra` or `Persistent` for a model other than `Default`, `Consumes usage limits faster` appears under the efforts for 2 seconds. When Codex offers a model with `Persistent`, you can switch to that effort with `/persistent` or with `/goal` alone if the `/goal` row in the `/` menu says `Now uses Persistent mode for long-running tasks`. If your model supports `Persistent`, the switch is immediate; otherwise, open the `/persistent` or `/goal` row in the `/` menu, marked `›`, and choose a model that does. Then send your task as an ordinary message without setting a goal.

The model and effort you choose on a Codex chat page stay with that conversation. When `agentTower.chat.codexNewConversationModel` is empty, choosing a different model also saves it as `model` in `config.toml`, as the Codex extension does. If `agentTower.chat.codexNewConversationEffort` is empty, choosing a different model also saves its effort in `config.toml`, and choosing just an effort on a new conversation's page saves that effort. With a fixed model, only the effort can be saved there. With a fixed effort, your effort choice applies only to that conversation. If you've set `profile` in `config.toml`, your choices are saved in the profile it names. The `Persistent` effort is not saved.

Set `agentTower.chat.codexNewConversationModel` to a Codex model ID such as `gpt-5.5` to start new conversations with that model. When the setting is empty, a new conversation uses `model` from `config.toml`, or Codex's default model if the file names none. If you sign in with ChatGPT and use Codex's built-in `openai` provider, Agent Tower checks the model from `config.toml` against Codex's model list. If the model is missing, Agent Tower uses Codex's default model and that model's default effort.

Set `agentTower.chat.codexNewConversationEffort` to a level the Codex model list gives your model, such as `low`, `medium` or `high`. When the setting is empty, Agent Tower uses the effort you last chose for that model, or `model_reasoning_effort` from `config.toml` if you haven't chosen one. You can set the model from the Command Palette with **Choose Model for New Conversations** without changing `config.toml`. See [Model and effort of new conversations](chat.md#model-and-effort-of-new-conversations).

If you use an API key or set your own provider in `config.toml` (such as Amazon Bedrock, a gateway, or a model on your machine), the model from `config.toml` stays. When you use a model outside Codex's list, it runs at the effort set by `model_reasoning_effort` in `config.toml`. Without that setting, it uses the usual effort of Codex's default model, or `Medium` if Codex has no default model. The model button shows the effort after the model name, and Agent Tower sends that effort with each turn.

### Speed

If you sign in with ChatGPT or Amazon Bedrock, you can choose from the speeds Codex offers for your model in the **Speed** row of the model list. You can also type `/fast` or `/ultrafast` to pick a speed.

The conversation you pick a speed in uses it from its next turn, and Agent Tower saves it to `config.toml` for the conversations you start after it, as Codex's own page does. Other open conversations keep their own speed until you open them again. To return to `Standard`, pick the same speed again.

### Context window

Use `agentTower.chat.codex.contextWindow` to override Codex's default context window for each model you list. Enter a value such as `1.05M` or `512K`, or enter the number of tokens. For OpenAI's GPT-5.5 to GPT-6.2 models, enter the window size OpenAI publishes. Agent Tower subtracts up to 128K tokens for output before it passes the value to Codex.

Agent Tower sends the value with the request to start or open a conversation and leaves `config.toml` unchanged.

### When a model is hidden, missing or retiring

| What you see | What it means | What you can do |
| --- | --- | --- |
| The model's own name and effort on the model button, such as `5.6 Sol High`, for a model the list leaves out | Codex marks the conversation's model as hidden | Nothing. To change the model, pick another one from the list |
| The model's own name and effort, such as `openai.gpt-oss-120b-1:0 Light`; a long name is cut short and shown in full on hover | Codex has no record of this model. You may see this if you set up its provider in `config.toml` | Nothing. To change the model, pick another one from the list |
| ``Model metadata for `<model>` not found. Defaulting to fallback metadata; this can degrade performance and cause issues.`` in an orange note over the conversation, once for each model | Codex uses fallback settings when its catalog has no entry for the conversation's model | Nothing |
| A shimmering bar on the model button | Codex is listing its models | Wait |
| `Retry loading models` | Codex could not list its models | Click it to ask again |
| `<model> is retiring`, `<model> retires on <date>` or `<model> was retired`, in a banner over the message box | The conversation's model is retiring, or has retired. The banner shows only with a ChatGPT sign-in | **Switch now** moves the conversation to the model Codex names in its place |

## Codex Settings

To change Codex's configuration in an editor tab, type `/settings` in a Codex conversation or choose **Codex settings** from the header's **Settings** menu. Both open the tab at **General**. Changes you make to Codex's configuration are written to `config.toml` or `AGENTS.md` and apply on Codex's own page and in the terminal.

![The General section of the Codex Settings tab: app language, review delivery, speed and the message box options.](../images/shots/codex-settings.png)

![The Hooks section of Codex Settings, listing the work plan plugin's hooks with a switch for each.](../images/shots/codex-hooks.png)

Only one Codex Settings tab can be open, and it shows one channel's settings, starting with the channel of the conversation you opened it from. If you have more than one channel, you can choose another in the tab.

| Section | What you do there |
| --- | --- |
| **General** | Adjust the Agent Tower settings that match those in Codex's **General** section: `Review delivery` (`agentTower.chat.codex.reviewDelivery`), `Show context usage` (`agentTower.chat.codex.contextMeter`), `Send message` (`agentTower.chat.codex.composerEnterBehavior`) and `Follow-up behavior` (`agentTower.chat.codex.followUpQueueMode`). These are in VS Code's Settings too ([Settings](#settings), [Chat pages](chat.md#settings)). `Show context usage` applies only to Codex pages. Until you set it, the ring follows `agentTower.chat.contextMeter`, and is off if you haven't set that either. Your **Speed** choice here is saved in Codex's configuration. **App language** has one choice, `Auto detect` |
| **Configuration** | Read `config.toml` and the warnings Codex gives about it, each in a box of its own; **Open config.toml** opens the file in the editor. The command **Open Codex config.toml** does the same, and creates the file empty when it does not exist |
| **Personalization** | Edit Codex's instructions, the text of `AGENTS.md`, and save them with **Save** or Ctrl+S. If `AGENTS.md` is a symbolic link, **Save** writes the file it points to and keeps the link. When this Codex has the memories feature, also turn memories on or off (**Enable Codex memories**, **Allow memories from tool-assisted chats**) or delete them (**Delete Codex memories**, which asks first) |
| [**Usage & billing**](#usage--billing) | See your plan's limits and spend a usage reset, with a ChatGPT sign-in or a model provider that reports its own usage |
| **MCP servers** | Turn each server from `config.toml` or from a plugin on or off, edit it with **Settings**, sign in to a server that waits for its sign-in with **Authenticate**, or add one with **Add server** |
| **Hooks** | See the hooks of each source, `config.toml`, the project and each plugin, by opening its line, and turn each hook on or off. A hook that is new, or changed since you trusted it, stays off until you click **Trust**, which asks first because a hook runs outside the sandbox. **Reload hooks** reads them again |
| **Plugins** | Turn each installed plugin on or off, or **Uninstall** it; the skills are listed here too. The **Marketplace** tab lists the marketplaces, and **Browse directory** opens ChatGPT's plugin directory in your browser. While Codex's plugins feature is off, a **Skills** section takes its place |

When an MCP server's sign-in expires and `mcp_startup_authentication` is on in `config.toml`, the conversation shows `Reconnect MCP server "<name>"`. Choose **Reconnect** to sign in to the server again in your browser.

### Usage & billing

With a ChatGPT sign-in or a model provider that reports its own usage, you can open **Usage & billing** in Codex Settings to see how much of each plan limit you have left and when it resets. On the same page, you can check any spending your model provider reports or select **View plans** under **Your plan**.

![Usage & billing in Codex Settings for a ChatGPT sign-in: the 5-hour and weekly limits, the plan, and a usage limit reset.](../images/shots/codex-usage.png)

![The Codex block of Account & usage in the Conversations sidebar: email, plan, tokens, and the 5-hour and weekly limits.](../images/shots/codex-account-usage.png)

**Usage & billing** shows how many usage resets you have. To spend one, select **Use reset** and confirm on the page.

For a shorter view, open [Account & usage](conversations.md#account--usage) in the Conversations sidebar. The Codex block shows your sign-in and how many tokens you've used today and in total. A ChatGPT sign-in adds a bar for each limit window and the time it resets.

Select **Log out** to end a ChatGPT or API key session.

## The work plan in Codex

The [work plan](work-plan.md) in Codex requires the `agent-work-plan@agent-tower` plugin. Agent Tower installs it in `CODEX_HOME`. Agent Tower trusts the plugin's hooks only after you agree: see [Trust the work plan hooks](#trust-the-work-plan-hooks).

If the plugin is missing or its hooks are not trusted, click the warning row above the plan in the Work plan view to install the missing plugin or trust its hooks. Before trusting the hooks, Agent Tower shows them to you. If Codex lists none of the plugin's hooks, for example because Codex's plugins feature is off (`features.plugins = false` in `config.toml`), Agent Tower says there is nothing to trust.

Run **Stop Loading the Work Plan Plugin in Codex** to disable the plugin without uninstalling it. Picking another [token mode](token-costs.md#choose-a-token-mode) afterwards doesn't load it again; **Install the Work Plan Plugin into Codex** does.

Codex can load the work plan plugin from another extension's marketplace. Agent Tower installs and loads its own copy, `agent-work-plan@agent-tower`, even when Codex loads another copy. While both copies are loaded, each Codex conversation runs the hooks from both copies, and you see the row `Another work plan plugin is loaded in Codex` in the Work plan view. To stop loading Agent Tower's copy, run **Agent Tower: Stop Loading the Work Plan Plugin in Codex**. To load it again, run **Agent Tower: Install the Work Plan Plugin into Codex**. Agent Tower removes the entry that Codex Plus registered in Codex's `config.toml` even if Codex Plus is still installed. It also removes the entry for a copy left by an extension that is no longer installed.

The last release of Codex Plus removes its copy's entry from `config.toml` but leaves the files in `$CODEX_HOME/plugins/cache/codex-plus/` (`$CODEX_HOME/plugins/cache/codex-extras/` under its earlier name). If a Codex program started a conversation before the entry was removed, that conversation still runs the copy's hooks from that folder.

In a trusted workspace, Agent Tower checks the folder each time a window opens, Codex's `config.toml` changes, or an extension is installed or uninstalled; when it checks, it deletes the folder if `config.toml` names nothing from Codex Plus's marketplace and all Codex programs you have running started after the earlier of two times: the time of the first check that found the entry gone and the last change time of `config.toml` at that check. Those programs include Codex's own panel in VS Code, Codex conversations in Agent Tower, and `codex` in a terminal. While a window is open in a trusted workspace, Agent Tower also checks the folder every ten minutes; if an earlier Codex program is still running or Agent Tower cannot tell when the running programs started, it leaves the folder until a later check finds that all running Codex programs started after the earlier of those two times. The folder also stays while `config.toml` names that marketplace again, for example after you reinstall a full release of Codex Plus.

Codex conversations keep their plans in `$CODEX_HOME/plugins/data/agent-work-plan-agent-tower/`. On its first start, Agent Tower copies into that folder the work plans that the extensions it replaces kept. See [Coming from another extension](migrate.md#what-agent-tower-copies).

### Windows of different Agent Tower builds

All VS Code windows where you run Agent Tower on this machine share one copy of the work plan plugin in the same Codex home. When the shared copy differs from the one a window carries, the window normally installs its own copy. Agent Tower records which build installed the plugin next to that copy. Agent Tower treats the build VS Code installed later as newer. If VS Code has no install time for either or both builds, Agent Tower uses the higher version instead. An older build leaves a newer build's copy in place. If you run **Install the Work Plan Plugin into Codex** from the older build, it only asks Codex to load that copy. If Codex has no copy of the newer build's plugin in the older build's Codex home, the older build installs the shared copy there as it is. This happens, for example, when that Codex home is set in a channel of its own, or when the plugin has since been removed from Codex.

If the builds have the same version and their install times can't be compared, the other build's copy stays in place as long as the window that installed it is open. This can happen when you run a build from source with `--extensionDevelopmentPath` alongside an installed build. In that case, you can still run the command to install the current window's copy.

Agent Tower 1.4.0 and earlier do not record which build installed the plugin. A window running one of those builds puts its copy back within seconds of another window replacing it. The first time this happens in a newer window, you see a warning that names the older versions installed on your machine. It asks you to reload or close the window running the older build to stop it from putting its copy back. The newer window leaves the older copy in place for 1 minute before installing its own again. If the older window puts its copy back soon after each retry, the newer window waits 2 minutes before the next retry, then 4, 8, 16 and 30 minutes, and 30 minutes between retries after that. Once its own copy stays in place for 30 minutes, the wait resets to 1 minute.

Codex runs the hooks only after you trust them. It keeps one trusted hash per hook, so it asks again when another build's copy replaces the one you trusted. Only a window running the build whose copy is in Codex asks you to trust the hooks. In that window, the card appears above the message box when you next send a message to a Codex conversation. You can also use the row above the plan.

Until you trust the work plan plugin's hooks again, Codex skips them. A Codex supervisor gets neither its list of conversations at the start of a turn nor the note that the supervisor skill changed. While the hooks are waiting for trust, Agent Tower sends each Codex supervisor one notice explaining this, and the supervisor asks you to trust the hooks. You can do this from Review hooks by a Codex conversation's message box or from Codex's Settings > Hooks.

A newer window may leave an older build's copy in place. If it does, it asks you to trust its hooks only after it installs its own copy again. In windows running other builds, the row says the hooks are waiting for trust. Clicking the row there only tells you which window will ask. Codex Settings > Hooks also lets you trust the hooks.

### Trust the work plan hooks

Codex runs a hook only after you trust it, and asks again whenever the plugin's files change, as after an update. Until you trust them, Codex skips the work plan hooks and your conversation works as usual.

Agent Tower asks nothing when a window opens, when it installs or updates the plugin, or when you open a Codex conversation. It asks when you send a message to a Codex conversation, which is the first time Codex would run the hooks. Your message is sent at once. Above the message box of every Codex page in the window, a card asks `Trust work plan hooks?` and says how many hooks need your trust.

- **Trust them** approves the hooks the card counts. The card disappears from every Codex page in the window. Codex starts running those hooks with your next message.
- **Show the hooks** opens `Work plan hooks`, which lists each hook's command. The card stays.
- **Not now** puts the card away. The window doesn't ask about the same hooks again until you reload it. To trust them later, use **Review hooks** among the message box tools or the warning row above the plan.

While an approval, a question or a plan is waiting on a Codex page, the page hides the card that asks you to [choose a token mode](token-costs.md#choose-a-token-mode) and the `Trust work plan hooks?` card. Once no request is waiting, each card returns to its place, still unanswered.

On a narrow page, such as one in the side bar, you see only the first card to appear until you answer it. Pick a mode on the token mode card, or choose **Not now** or **Trust them** on the `Trust work plan hooks?` card. Then you see the other card. On a wider page you can see both at once.

### When a message waits for the plugin

Each time you open a window, it checks the plugin in Codex: it installs or updates the plugin if needed, then lists its hooks. If you send a message to a Codex conversation during the check, it waits until the check finishes or 15 seconds pass, whichever comes first. A spinner appears above the message box beside `Waiting for the work plan plugin to be set up in Codex`.

After you trust the hooks, your next message waits up to 10 seconds while Codex reads its configuration again.

**Review hooks** appears with a yellow dot among the message box tools. You see it as long as a hook in the conversation's folder needs approval, even if the hook comes from outside the work plan plugin. Hover over **Review hooks** to see how many need approval, such as `Review hooks · 3 need approval`. Click it to see the hooks and choose **Allow selected**, **Allow all** or **Not now**. Esc closes the dialog.

## On Windows

- [The Windows sandbox](#the-windows-sandbox).
- Agent Tower runs the `codex.exe` that npm's `codex.cmd` starts: [The Codex program](#the-codex-program).
- Agent Tower does not look for commands that left Codex: [Limits](#limits).

## Coming from the Codex extension

Agent Tower uses the same `CODEX_HOME` as Codex's own page and the terminal. In all three, you have the same Codex conversations, `config.toml`, `AGENTS.md`, skills and plugins.

If you sent a message from Codex's own page, the chat page shows it the same way: your words, with a card for each file or selection you attached. You won't see the editor context Codex's page sent with your message, such as your active file and open tabs.

Agent Tower copies Codex's archive, sections and pins once per project, the first time the Conversations sidebar lists that project. See [What the conversation list brings over](#what-the-conversation-list-brings-over).

If VS Code reopens conversations in Codex's own page, you choose whether to move them to the chat page. See [Conversations open in Codex's page](#conversations-open-in-codexs-page). The prompt, `Open these conversations in Agent Tower?`, is described in [Coming from the Claude Code and Codex extensions](migrate.md#coming-from-the-claude-code-and-codex-extensions).

See [Coming from another extension](migrate.md) for what Agent Tower copies from the old extensions on its first start and how to uninstall them.

### What is different from the Codex extension

Type `/feedback` to open Codex's **Share feedback** dialog. After you choose **Submit**, a VS Code dialog asks `Send this feedback to OpenAI?` Agent Tower sends the report only when you choose **Send to OpenAI**.

When you use a model outside Codex's list, the model button shows its name and effort, for example `openai.gpt-oss-120b-1:0 Light`. Codex's own page shows `Custom` for that model. If the button cuts a long name short, hover over it to see the full name.

Attach a file by dropping it onto a Codex page or pasting it into the message box. You can drop files of any type from Finder, File Explorer, your desktop or a web browser. To attach a file from VS Code's **Explorer**, start dragging it, then hold Shift and drop it onto the page. Each attachment appears as a square in the box, like a file you add with **+** > **Files and folders**. If a dropped path isn't on the machine where the extension runs, Agent Tower skips it and lists it in the page's notices. For an attachment from your computer or clipboard, Agent Tower keeps a copy in the conversation's own folder under `CODEX_HOME` and gives Codex the stored file's path. Drag a file from the **Explorer** to pass its original path without making a copy. Adding a file that's already in the box doesn't create a second copy, even if you use **+**. The Codex extension attaches only images when you drop files from your computer and ignores other file types without a message. A file dragged there from the **Explorer** does nothing when dropped on the conversation, and dropping it on the message box inserts only a `file:///…` link as text.

Agent Tower has no dictation and no choice of interface language. Codex sessions do not appear in VS Code's Chat view.

**Local** is the only option under **Work locally**. Conversations do not run in the cloud.

### Conversations open in Codex's page

Agent Tower offers to move the conversations VS Code reopened in Codex's page to Agent Tower's chat page. For one Codex conversation, the prompt reads: `"<title>" is open in Codex's page, where Agent Tower cannot continue it. Move it to Agent Tower's chat page?` If a turn is running, the prompt adds: `Moving it stops the turn it is running.`

Choose **Move to Agent Tower** to close those tabs and open the same conversations on the chat page. Codex releases each conversation about a minute after its tab closes. The chat page then opens it in the same editor group.

See [Coming from the Claude Code and Codex extensions](migrate.md#coming-from-the-claude-code-and-codex-extensions) for when Agent Tower asks and how to move open conversations from the Command Palette.

### What the conversation list brings over

Your archived, grouped and pinned conversations come over, but the import keeps any changes you've made to those settings or to title colours in Agent Tower's list.

The first time the Conversations sidebar lists a project, it imports that project's list from Codex. It keeps your archived conversations and the time each was archived. Codex's sections become groups in the same order. Conversations in Codex's `Pinned` section or with its pin mark stay pinned.

## Settings

These are Agent Tower's settings for Codex conversations; the ones all four agents share are in [Chat pages](chat.md#settings).

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.codex.channels` | `[{"name": "Codex"}]` | The ways to start Codex: [Channels](#channels) |
| `agentTower.chat.codex.contextWindow` | `{}` | A context window for each model you list, which Codex uses instead of its default: [Context window](#context-window) |
| `agentTower.chat.codex.skillsListBudget` | `0` | How many tokens Codex may spend on its list of skills each turn, up to 10,000, written into config.toml: [Skills, plugins and AGENTS.md](#skills-plugins-and-agentsmd) |
| `agentTower.chat.codex.disabledSkills` | `[]` | Skills Codex leaves out of its list and does not run, written into config.toml: [Skills, plugins and AGENTS.md](#skills-plugins-and-agentsmd) |
| `agentTower.chat.codex.contextMeter` | `false` | Turns the context ring on or off on Codex pages. You can change this setting with **Show context usage** in [Codex Settings](#codex-settings). If you leave this option unset, `agentTower.chat.contextMeter` controls the ring on Codex pages. With neither option set, the ring is off. |
| `agentTower.chat.codex.followUpQueueMode` | `queue` | What a message you send while a turn runs does: it waits in Codex's queue until the turn ends (`queue`), or joins the turn (`steer`; `interrupt` is read as `steer`, as Codex's own page reads it). Ctrl+Enter (Cmd+Enter on macOS), or Ctrl+Shift+Enter while Ctrl+Enter sends, steers that message when you queue, or queues it when you steer. A message still queued when the window reloads is sent when the conversation opens again, as Codex's own page sends it, unless you stopped the turn before the window reloaded. In that case, the queue stays paused until you choose **Resume** |
| `agentTower.chat.codex.composerEnterBehavior` | `enter` | What Enter does in the message box: `enter`, Enter sends and Shift+Enter starts a new line; `cmdIfMultiline`, Enter sends a message of one line, and once it has more lines Ctrl+Enter (Cmd+Enter on macOS) sends; `cmdAlways`, Ctrl+Enter sends. Until you set it, Codex conversations follow `agentTower.chat.useCtrlEnterToSend` |
| `agentTower.chat.codex.conversationDetailMode` | `STEPS_COMMANDS` | How much of each turn the log shows: [How much of each turn the log shows](#how-much-of-each-turn-the-log-shows) |
| `agentTower.chat.codex.reviewDelivery` | `inline` | Where `/review` runs: [Code review](#code-review) |
| `agentTower.chat.codex.wakeUps` | `true` | Sends a conversation's wake-ups, in the Custom token mode only: [Wake-ups](#wake-ups) |
| `agentTower.chat.codex.detachedEndNotices` | `true` | Tells a conversation, in a turn of its own, when a command it left running with `nohup` or `setsid` is no longer running, or when a `claude --bg` session it started finishes, fails, stops, dies or waits for an answer, while the conversation is running, in a tab or in the [background process](background.md) with no tab; what happened while it wasn't running is not told. The conversation gets no notice about a `claude --bg` session it stopped or removed with `claude stop <id>` or `claude rm <id>`. Agent Tower still sends a notice if a session fails on its own. Linux only, and in the Custom token mode only: [Token costs](token-costs.md#what-each-feature-adds) |
| `agentTower.chat.tellCodexYourTimeZone` | `true` | Tells Codex your time zone where no chat page sends it (in `codex exec`, the terminal client and sub-agents) and it differs from the zone of the machine running Codex. In the Custom token mode only: [Token costs](token-costs.md#what-each-feature-adds) |

## Commands

In the Command Palette, each title starts with `Agent Tower: `. [Commands](settings.md#commands) lists which commands are in the Command Palette and where else you can use each one. Commands all four agents share are in [Chat pages](chat.md#commands).

| Command | What it does |
| --- | --- |
| **New Codex Conversation in a Tab**, **New Chat in ChatGPT Sidebar**, **Open Codex**, **Open Codex Sidebar** (also **Agent Tower: Open Codex Sidebar**, the button with Codex's logo in an editor's title bar while `agentTower.chat.tabBarButton` is `sidebar`) | Start a Codex conversation in a tab or in the sidebar, or show the sidebar's Codex conversation: [Start a Codex conversation](#start-a-codex-conversation). **New Chat in ChatGPT Sidebar** and **Open Codex Sidebar** keep the names of Codex's own commands; here the sidebar is the **Agent Tower Chat** view |
| **Implement with Codex** (the link above a TODO comment, while `agentTower.chat.commentCodeLens` is `codex`) | Starts a Codex conversation in the sidebar that implements the comment and removes it (see [Start a conversation](chat.md#start-a-conversation)) |
| **Add File to Codex Chat** (a file tab's right-click menu, while the chat page you used last is a Codex conversation's) | Adds the whole file to that chat page's message box, as Codex's own command of that name does; the page shows it as a card |
| **Add to Codex Chat** (the editor's right-click menu, while the chat page you used last is a Codex conversation's) | Adds the lines you selected, or the line the cursor is on, to that chat page's message box, as Codex's own command of that name does; the page shows them as a card |
| **Set Goal...**, **Pause Goal**, **Resume Goal**, **Clear Goal** | Give a conversation a goal, or pause, resume or remove it: [Goals](#goals) |
| **Install the Work Plan Plugin into Codex**, **Stop Loading the Work Plan Plugin in Codex**, **Trust the Work Plan Hooks in Codex** | Install Agent Tower's work plan plugin into Codex, have Codex stop loading it, or trust its hooks: [The work plan in Codex](#the-work-plan-in-codex) |
| **Sign In to an Agent** | Runs `codex login` in a terminal: [Sign in](#sign-in) |
| **Log Out of Codex** | Signs Codex out of its account after asking `Log out?`: [Check the account and log out](#check-the-account-and-log-out) |
| **Codex Settings**, **Open Codex config.toml** | Open the Codex Settings tab, or Codex's `config.toml` in the editor: [Codex Settings](#codex-settings) |
| **Cycle Codex Speed** | Switches Codex to its next speed, with a ChatGPT or Amazon Bedrock sign-in: [Speed](#speed) |
| **Open Codex Command Menu** | Opens VS Code's **Show All Commands**, as Codex's command of that name does. Shown while a Codex program is found |
| **Open a New Codex Session in Terminal** (also **Open new Codex session in Terminal** in a conversation's `/` menu, and `/terminal`) | Starts a new `codex` session in a terminal named `Codex`. From a conversation it opens at the bottom of the window, in the conversation's folder and with its channel. The terminal session is separate from the conversation. If the help for `codex` lists `--no-daemon`, Agent Tower adds that option to the command so the session neither uses nor starts Codex's shared background server. The terminal closes when `codex` exits with code 0 |
| **Show MCP Servers** (also `/mcp`) | When the chat tab in front is a Codex conversation, shows Codex's MCP servers and the state of each server. Lists servers from `config.toml` first, then servers from plugins. Both lists are sorted by name |

## Limits

- **Sign in with GitHub Copilot** works only in the Codex extension's own panel. The Codex extension reaches Copilot through a VS Code API that VS Code lets only that extension use, so Agent Tower's [sign-in page](#sign-in) doesn't offer it and Codex conversations in Agent Tower can't use your Copilot plan.
- On macOS and Windows, Agent Tower does not look for commands that left Codex (`nohup`, `setsid`, `codex exec`); you cannot see or stop them on the chat page, and no notification appears in the conversation when they end. **Agent Tower: Show Status** reports `Commands that left Codex: not looked for on this system (it has no /proc)`; see [Only on Linux](known-limits.md#only-on-linux).
- [Wake-ups](#wake-ups) go only to conversations you have open in a VS Code window.
- You cannot continue a conversation with `codex` in a terminal while Agent Tower has it open.

## See also

- [Chat pages](chat.md)
- [Conversations sidebar](conversations.md)
- [Work plan](work-plan.md)
- [Token costs](token-costs.md)
- [Known limits](known-limits.md)
- [Settings and commands](settings.md)
