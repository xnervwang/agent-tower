# Changelog

## 2.34.0 - 2027-01-02

### New

- You can now ask your Claude Code, Codex, OpenCode or Antigravity supervisor to move the conversations it manages to another conversation with any of those agents. If you ask for a new supervisor, your current one starts a conversation with the agent you name. See [**Move conversations to another supervisor**](docs/supervisor.md#move-conversations-to-another-supervisor).

### Fixes

- When you bring an OpenCode conversation that isn't a supervisor to the front in the **Interface features** token mode, the **Supervisor** panel now shows a message in place of the list of conversations to tick: `"<title>" is an OpenCode conversation, which cannot be a supervisor. To have it managed, bring a conversation that can be a supervisor to the front and tick it there.` Previously, ticking a box made the OpenCode conversation a supervisor even though its plugin provided no tools for that role in this mode. See [**Make a conversation a supervisor**](docs/supervisor.md#make-a-conversation-a-supervisor).
- The **Mode** box in **New Scheduled Task** and **Edit** now suggests names from the agent's mode menu and accepts them in any letter case when each run starts a new conversation or wakes one with a command result; the task saves the matching value, which you can still enter directly. For Claude Code, Codex and Antigravity, the form blocks saving an unknown mode and lists the accepted names; for OpenCode, the box takes an agent name and still accepts any word because you can define your own agents in each folder. Previously, the form saved **Mode** as typed without checking it, so a menu name caused every run of the task to fail with `the new conversation does not offer the effort or mode the task names` in the run list. See [**Make one**](docs/scheduled-tasks-new-conversations.md#make-one).
- You can now turn scheduled tasks on or off immediately with `agentTower.chat.scheduledNewConversations` for tasks that start a new conversation each time or `agentTower.chat.scheduledCommands` for tasks that run a command. The **Scheduled tasks** view, task cards on chat pages and **Run now** follow those changes. Previously, newly enabled tasks stayed read-only until the background process next checked the settings (up to 30 seconds later), so **Run now** was greyed out along with **Pause** and **Edit**. See [**Settings**](docs/scheduled-tasks.md#settings).
- **When** now shows the time zone once when you review a model's request for a one-time scheduled task: `Once, Mon, Dec 21, 09:00 UTC`. Previously, the **Approve…** dialog and the approval card above the message box both showed `Once, Mon, Dec 21, 09:00 UTC (UTC)`. See [**Approve or reject a model's task**](docs/scheduled-tasks-models.md#approve-or-reject-a-models-task).
- If Traditional Chinese is your VS Code display language, Agent Tower now uses it for all text that has a Simplified Chinese translation; the rest stays in English. You'll see the change in the **Work plan** view and the bottom panel (**Conversations**, **Answer**, **Scheduled tasks**, and the **Resources** label), as well as in the status bar and the **Agent Tower: Install an Agent…** dialogs. Previously, that text was in English, and parts of chat pages used Simplified Chinese, as did the **Global Conversations** and **Conversation dependencies** tabs and the **Agent map**. See [**Languages**](docs/known-limits.md#languages).

## 2.33.0 - 2027-01-02

### New

- For agents other than Codex, you can now pick the starting model on **Chats** in the **Agent Tower Chat** sidebar. In the box below recent conversations, the model button sits just to the right of the bottom-left `+`; OpenCode and Claude Code also show the mode to the left of the send button. Each button shows the selection from the agent's new conversation page and opens a menu where you can change it before your first message. See [**The Chats list**](docs/chat.md#the-chats-list).

### Changes

- The **Work plan** view now shows a blue arrow leaving an open box for waiting rows handed to another conversation. Other waiting rows keep the grey clock. Previously, the view used the grey clock for handed-off rows, while the plan bar and its hover lists showed the arrow. See [**Rows and states**](docs/work-plan.md#rows-and-states).
- On chat pages, Agent Tower notices now show times in your time zone whether they're folded or open. They omit the date for today (`10:54`) and the year for other dates in the current year (`12/20 02:40`). Previously, notices showed the UTC text the agent still receives, such as `10:54 UTC`, alongside the page's local times. See [**Resume stopped turns**](docs/background.md#resume-stopped-turns).
- In the status bar, the token mode entry now starts with `Token mode:`, as in `Token mode: All`. The `Replies:` label now identifies the reply streaming entry (for example, `Replies: By paragraphs`). Previously, only the values appeared beside the icons, so you had to hover to see what each entry controlled. See [**Choose a token mode**](docs/token-costs.md#choose-a-token-mode).
- In the **Agent Tower Chat** sidebar, the header above a Codex conversation now has two buttons, **Chat actions** and **Settings**; clicking its title still opens **Recent chats**. From a Codex conversation in the sidebar, `Ctrl+N` (`Cmd+N` on macOS) now starts another Codex conversation in the same view. Previously, Codex's sign-in page hid both title bar buttons (**Session History** and **New Session**), and the conversation header also had **Recent chats** and **New chat**. See [**The header and reply menu**](docs/codex.md#the-header-and-reply-menu).
- When a fork's chat tab shortens a title, it now keeps ` (fork)` or a numbered ending such as ` (fork #2)` after the `…`. A title like `Renamed by the wi… (fork)` still fits within the 25-character limit. Previously, the tab cut the title after 24 characters and lost the ending that distinguished the fork from the original conversation. See [**A chat tab's icon**](docs/chat.md#a-chat-tabs-icon).
- Clicking the **Conversations** row for a chat open only in a terminal or another program still shows a notice, now with the instruction first in case the text is cut short: `Close "<title>" in <place> first, so that two programs do not write the same conversation.` A Codex conversation in a VS Code terminal now gets the same `a VS Code terminal` label as Claude Code in the notice and row details, where the device has its own line (for example, `device /dev/pts/0`). Previously, Codex showed a device name such as `terminal pts/0` for the location, and the notice read `"<title>" is open in <place>. Close it there first, so that two programs do not write the same conversation.` See [**Open a conversation**](docs/conversations.md#open-a-conversation).

### Fixes

- When a Codex command ends, output shown in full now stays in the same small box, scrolled to its last line, as on Codex's own page. Opening a failed command's card shows the final error. Previously, full output moved to a taller box that opened at the first line, so you had to scroll down to the error. See [**Command output and diffs**](docs/chat.md#command-output-and-diffs).
- On Claude Code chat pages, requests to write or edit files outside the conversation's folder now show the warning `Outside the <folder> folder.` Like Claude Code's panel, the card omits the warning if you can accept edits for the session without opening another folder. Previously, the card showed the folder without saying the file was outside it. See [**Requests to change a file**](docs/claude.md#requests-to-change-a-file).
- Agent Tower now puts the command or process status first in notices such as `No longer running: 2 commands this conversation left running detached.` and `Stopped: another process that was also running this conversation.` On the chat page, each folded notice shows as much of its first sentence as fits on one line. Previously, the sentence named the command or process first, so a narrow log could cut off the result with `…`. See [**When the work ends**](docs/claude.md#when-the-work-ends).
- Like Claude Code's panel, the `Account and usage` dialog now shows a small caret pointing down after **Show N more** and up after **Show less**. You'll see it under `What’s contributing to your limits usage?` Previously, the button showed only its text. See [**Account & usage**](docs/claude.md#account--usage).
- Attachment cards above the message box now wrap as in Claude Code's panel and scroll after two lines (three if space allows), both on Claude Code, OpenCode and Antigravity chat pages and on the new-conversation page in the sidebar's non-Codex empty view. Picture, file and editor-selection cards take a full line in a narrow box but otherwise start at about half a line and can grow to fit their names; long names show `…` in the middle and keep the extension, any number or version just before it (`shot-2.png`), and line numbers such as `#12-20`. Previously, the cards shrank to fit one sideways-scrolling line, each at most 260 pixels wide, and `…` replaced the extension even in short names. See [**Attaching files**](docs/chat.md#attaching-files).
- The manual and the descriptions of `agentTower.chat.turnFigures` and `agentTower.chat.cost` now say the figures in each reply row show how much the conversation has cost up to that point. The instructions for closing a Claude Code question card with **x** or Esc now describe the result: the question is canceled, the turn stops without a reply, and the row shows `Declined` with `Interrupted` underneath. Previously, the manual called the figure the cost of the turn and said the row showed `Dismissed` when you closed the card. See [**Questions**](docs/claude.md#questions).
- When no conversation needs you, `Conversations M` in the status bar shows how many conversations are running in this workspace. The entry and its hover now leave temporary conversations out of that count. Previously, both counts included a running temporary conversation if it was open in a chat tab. See [**The status bar count**](docs/notifications.md#the-status-bar-count).
- Chat tabs and the **Agent Tower Chat** sidebar now show an hourglass bar at the top of each temporary conversation. Until you choose **Keep**, the bar reads `Temporary conversation` and `Deleted <n> minutes after you close it`. Previously, only the hourglass at the start of the chat tab's title marked a temporary conversation, so it looked like any other in the sidebar. See [**Temporary conversations**](docs/temporary-conversations.md#temporary-conversations).
- After an Agent Tower update or a machine restart, the folded notice a supervisor gets about the conversations it leads now shows how many turns stopped and how many resumed: `... stopped the turns of 2 conversations you lead; Agent Tower resumed 1 and could not resume 1.` Previously, the folded line ended with `stopped the turns of conversations you lead.` See [**Resume stopped turns**](docs/background.md#resume-stopped-turns).
- Folded notices in Claude Code, Codex and OpenCode chats now show which detached command ended. For example: `No longer running: bash watch-build.sh`. Previously, the folded line showed only the notice's first sentence. See [**When the work ends**](docs/claude.md#when-the-work-ends).
- Agent Tower's warning about extensions it replaces now ends with `Uninstalling them deletes no conversation: the agents keep their conversations themselves.` (with `it` for one extension). Previously, the warning did not say whether uninstalling those extensions would delete any conversations. See [**If there is nothing to copy**](docs/migrate.md#if-there-is-nothing-to-copy).
- After an Agent Tower update, the status bar now says `Agent Tower: background process updated`. Previously, it said `Agent Tower: conversations moved to this version` even when the earlier process had no conversations to move. See [**After you update Agent Tower**](docs/background.md#after-you-update-agent-tower).
- When an earlier Agent Tower background process holds a conversation and stops answering, its chat tab now shows `Waiting for process <number> to answer…` in faint, pulsing text. Ending the process loses unsaved work, so **End the Earlier Background Process** is now a secondary button like **Try again**. Previously, the only message said the conversation could not be opened, and the main button below it ended the process. See [**If the background process stops answering**](docs/background.md#if-the-background-process-stops-answering).
- On Claude Code, OpenCode and Antigravity chat pages, the context ring under the message box now shows only a grey circle when context usage is 0% or still unknown. Previously, a short coloured arc appeared even then, which looked like a loading spinner. See [**Context and background work**](docs/chat.md#context-and-background-work).
- On a Claude Code chat page, the background pill under the message box now names `claude -p` workers and `claude --bg` sessions by their commands, as the **Agent map** sections and the Codex pill do. It shows counts such as `1 claude -p · 1 claude --bg`. Previously, the pill used `worker` and `bg`. See [**Context and background work**](docs/chat.md#context-and-background-work).
- OpenCode chat pages now match Claude Code, Codex and Antigravity pages: each answered question appears once, in its box. The title line says `Question`, with `Answered` and an arrow at the right. Previously, OpenCode repeated the question after `Question` on the title line and added a line such as `Answered: Config: Staging` below it. See [**Questions**](docs/opencode.md#questions).
- A note above the **Conversations** list now starts with the agent's own logo. Previously, a note about a missing agent used the grey icon from the **New** bar; it looked like a close button when it appeared alone before the text. See [**When Codex can't be found**](docs/conversations.md#when-codex-cant-be-found).
- Under the message box, screen readers now announce the information button as `About this conversation` and the note button as `Turn-end chime`. Previously, screen readers had only the ℹ and ♪ symbols to read. See [**The buttons under the message box**](docs/chat.md#the-buttons-under-the-message-box).
- When you return to the VS Code window with a chat tab already in front, the bell after the tab's title now goes away. Previously, if a reply arrived while the window was out of focus, the bell stayed until you switched to another tab and back or chose **Mark as Read**. See [**A chat tab's icon**](docs/chat.md#a-chat-tabs-icon).
- In the **Agent Tower Chat** output channel, **Show Logs** now displays `host <pid> at` followed by the local time the background process wrote each copied log line: `host 4242 at 10:31:05.042: listing Codex models failed`. If Codex or Antigravity is missing, only the first error about it in each window shows install instructions; later errors say `Codex is not installed (how to install it is in the first line of this log that says so)`. Previously, each of those errors repeated the full instructions, and each copied line showed the channel's copy time followed by the log's UTC timestamp (`2026-12-20T02:31:05.042Z [4242]`). See [**Commands**](docs/chat.md#commands).
- The `<Agent> is not installed.` dialog now puts button names in double quotes and shows the next step below the install command. Previously, the comma made the unquoted button name `Installed, Check Again` hard to read. See [**Let Agent Tower install it**](docs/install-agents.md#let-agent-tower-install-it).
- When VS Code reopens conversations in Claude Code's panel or Codex's page, Agent Tower now asks `Move this tab to Agent Tower?` or `Move these tabs to Agent Tower?`. Previously, the title was `Open these conversations in Agent Tower?` even for a single tab or a tab with no messages, where the prompt offers to open a new conversation. See [**Coming from the Claude Code and Codex extensions**](docs/migrate.md#coming-from-the-claude-code-and-codex-extensions).
- When Antigravity's `agy` is already signed in, **Agent Tower: Sign In to an Agent** now shows `Antigravity is signed in as <account>.` It names the channel only if you have more than one. Previously, the notification said `Antigravity is already signed in on the "<channel>" channel.` even for a single channel and never named the account. See [**Sign in**](docs/antigravity-setup.md#sign-in).
- In the bottom panel, **Answer** now says `When a conversation's work plan asks you a question, click it on the left to answer it here.` `no work plan` appears only in the hover text for a **Conversations** row, on the line below the conversation's state. Previously, **Answer** said `Click a question on the left to answer it here.` even when there was no question to click, and `no work plan` looked like a warning at the end of the row. See [**Answer a question**](docs/conversations-panel.md#answer-a-question).
- The **Welcome** page now shows the full **Get started with Agent Tower** introduction, and **Chat with the agent** lists Antigravity alongside the other three agents. **Start a conversation** now gets its tick when you click the Agent Tower button at the top right of the editor, open the chat sidebar or start an Antigravity conversation. Previously, the **Welcome** page cut off the longer introduction. See [**Start your first conversation**](docs/getting-started.md#start-your-first-conversation).
- In an Antigravity conversation, you can now type `/mcp` in the message box or choose **MCP servers** under **Customize** in the `/` menu. Both run **Show MCP Servers**. Previously, the conversation page gave you no way to run the command, which isn't in the **Command Palette**. See [**Commands**](docs/antigravity.md#commands).
- The **Conversations** sidebar now ignores F2 on highlighted rows whose agent can't rename the conversation, such as Antigravity rows, which already had no pencil button or **Rename** menu item. Previously, saving a new title entered with F2 showed the warning `"<title>" was not renamed` followed by the reason. See [**Rename a conversation**](docs/organize-conversations.md#rename-a-conversation).
- **Allow All Edits** now appears beside **Allow Once** and **Deny** in the title bar of a Codex request's diff. Previously, Codex diffs showed **Allow in This Project** even though the approval covered only the conversation; OpenCode and Antigravity diffs still use that label. See [**Answering in the diff**](docs/chat.md#answering-in-the-diff).
- On a Codex chat page, the list beside the **Agent map** now uses the **Subagents** heading from Codex's panel. In the dependency graph, the box a card opens uses the same label for its subagent count. Previously, both labels read **Sub-agents**. See [**Agent map**](docs/chat.md#agent-map).
- The manual now lists **Agent map** on a conversation's row in the **Global Conversations** tab and **Show agent map** on the conversation's card in the dependency graph as ways to open the map without the background pill under the message box. It explains that your agent sends messages to other conversations (there's no send menu or box) and describes how they look on the receiving conversation's page: the first letter of the sending conversation's title in a circle of its colour, with the title and the time above the text. Previously, the manual named only the pill as a way to open the map and didn't describe these messages. See [**Agent map**](docs/chat.md#agent-map).
- On a supervisor's page, a folded Agent Tower notice now keeps the colon after a conversation's title, as in `"Release notes": Agent Tower stopped its process pid 7096`. Previously, the folded notice dropped the colon along with the conversation ID. See [**Notices on the supervisor's page**](docs/supervisor.md#notices-on-the-supervisors-page).
- In the **Work plan** view, a discussing row now shows a yellow question mark when it has a question for you, just as waiting rows do. Click the row to open the question in the **Answer** view. Previously, the plan bar and the **Conversations** panel counted it as a question for you, but the row kept its speech bubbles and opened only its dialog, so you couldn't answer from **Work plan**. See [**Rows and states**](docs/work-plan.md#rows-and-states).
- When a conversation has no summary, its brief in the **Answer** view now shows `to do` for plan rows in that state, matching the **Work plan** view and the plan bar. Previously, the brief showed the plan file's `todo`. See [**What the brief shows**](docs/conversations-panel.md#what-the-brief-shows).
- If a scheduled task's conversations would run every tool without asking, you now confirm **Create** with **Create Anyway** or **Save** with **Save Anyway**. Previously, the button depended only on the task type: **Create Anyway** for tasks that send a prompt and **Save Anyway** for tasks that run a command. See [**A mode that runs every tool without asking**](docs/scheduled-tasks-new-conversations.md#a-mode-that-runs-every-tool-without-asking).
- A small gap now separates the title from the `#from subagent` tag on pending permission request cards. The gap matches the one on the request's row after you answer. Previously, the tag touched the title, so a card could read `Allow this bash command?#from subagent Look around`. See [**Permission requests**](docs/chat.md#permission-requests).
- **Test OpenCode Connection** now shows an information message: `OpenCode <version> is connected: N models, none of them on Amazon Bedrock.` The **Set Up Amazon Bedrock** button opens a dialog with credential options for OpenCode. Previously, the test showed the warning `OpenCode <version> lists N models, none on Amazon Bedrock.` with a **How to fix** button even though the connection worked. See [**Check the connection**](docs/opencode.md#check-the-connection).
- The plan bar above the chat message box now shows `Now:` before the current row's full number and title when you hover over its left-hand list icon. The label is in the same grey as `N rows not done` below it. Previously, the unlabeled first line looked like a second entry for the current row. See [**The hover lists**](docs/plan-bar.md#the-hover-lists).
- Three Agent Tower notices on a supervisor's chat page now use full sentences when folded to one line. The summaries read `"Nightly port" ended its last turn with an error at 10:54`, `"Nightly port" has run no turn since its background work ended`, and `"Nightly port" no longer asks the user the question you were told of`. Previously, two summaries put a separate clause after the name, as in `"Nightly port" its last turn ended with an error at 10:54 UTC`, and the third did not say which question it meant. See [**Notices on the supervisor's page**](docs/supervisor.md#notices-on-the-supervisors-page).
- On a Codex page, the line above the last reply in a turn now shows model names such as `gpt-5.6-sol` without the `codex/` prefix. When a running command's log row scrolls out of view, the same command name appears at the right end of the row labeled `Working` by default, as in `Shell running for 59s (since 11:06:47)`. Previously, the line above the reply included the agent prefix (`codex/gpt-5.5 medium`), and the working row called every command `exec_command`. See [**The header and reply menu**](docs/codex.md#the-header-and-reply-menu).
- On a Codex chat page, a button's tooltip now disappears as soon as you press a mouse button or a key and stays hidden while the button's menu is open. Previously, when you clicked **Settings** in a chat tab's header, its tooltip covered the menu's first row (for example, `Logged in with Amazon Bedrock`) until you moved the pointer off the button. See [**The header and reply menu**](docs/codex.md#the-header-and-reply-menu).
- On Codex, OpenCode and Antigravity pages, denying a request leaves a **Permission** line when the tool call has no row of its own. Like declined tool calls, the line now uses grey for its hollow ring and the `Denied` label at the end. Previously, the dot and `Denied` were red as if the call had failed, and the dot's right edge was cut off. See [**Permission requests**](docs/chat.md#permission-requests).
- After you reload the VS Code window, Agent Tower now automatically reopens the diff for a Claude Code conversation's first pending file change request, as Claude Code's panel does. With `agentTower.chat.runInBackground` on (the default), the conversation keeps running in Agent Tower's background process. Previously, the diff stayed closed and the manual told you in several places to select **View diff**, a button the card doesn't have. See [**Requests to change a file**](docs/claude.md#requests-to-change-a-file).
- On every agent's chat page, the list in the right-hand rail now shows only messages you typed. Previously, messages from other conversations, subagents and background sessions appeared in the Codex, OpenCode and Antigravity lists alongside scheduled prompts and messages a supervisor sent for you. See [**Moving between messages and conversations**](docs/chat.md#moving-between-messages-and-conversations).
- On OpenCode and Antigravity pages, single-file updates now show the file name only in the patch row. The box below hides a leading bare `@@` and shows a small gap where a bare `@@` separates parts of the change. Previously, the box started with a bold `Update <file>` line and showed each bare `@@` as a line of text. See [**Command output and diffs**](docs/chat.md#command-output-and-diffs).
- When you send several pictures in one message, their cards are now labeled `Image 1`, `Image 2` and so on, as in Claude Code's panel. The **Pasted text** card and **Show the text that was sent** now open pasted or attached text in an editor tab named `Attachment`. Previously, every picture card read `Image`, and the editor tab name ended with a code, such as `Attachment (7370wo)`. See [**Attaching files**](docs/chat.md#attaching-files).
- OpenCode todo lists now fade cancelled items and strike through only completed items, as in Claude Code's panel. Previously, cancelled items were struck through. See [**Settings**](docs/opencode.md#settings).
- On chat tabs and in the **Conversations** sidebar, the smaller status dot now covers less than half of the upper-right stroke of OpenCode's **O**. Previously, the dot hid enough of the **O** to make it look like Claude Code's **C**. See [**A chat tab's icon**](docs/chat.md#a-chat-tabs-icon).
- In a Codex `Working folder changed` or `Working folder missing` notice, a long folder path now wraps with the next line aligned to the path's left edge. You can click a path to copy it. Previously, the part of the path on the next line was centred. See [**What a Codex conversation shows**](docs/codex.md#what-a-codex-conversation-shows).
- With several requests waiting on a Claude Code page, only the card above the message box now shows the small orange figure. It sits on the card's top edge, as in Claude Code's panel. Previously, each waiting card had its own figure, and the figures stacked over the first card. See [**Permission requests and questions**](docs/claude.md#permission-requests-and-questions).
- Like task cards in the **Agent map** list, each row in **Scheduled tasks** now shows `next` before the task's next run time, as in `next Mon, Dec 21, 09:03 PST`. Previously, the row showed just the time, and only its hover text said `Next run`. See [**Schedule and state**](docs/scheduled-tasks-manage.md#schedule-and-state).
- A model's command task now shows the file path once in its **Scheduled tasks** row when its script or a file it uses changes: `Waiting for your approval: <file> changed`. Hover over the last run's status to see why it was skipped. Previously, the row repeated the file's full path in the reason after `Skipped`. See [**When the files or the task change**](docs/scheduled-tasks-models.md#when-the-files-or-the-task-change).
- The badge on the **Scheduled tasks** tab now includes automatically paused tasks with no unseen result, as folded folder headers already do. Hover over the badge to see a count such as `1 task the scheduler paused`. Previously, the badge counted only unseen run results and tasks waiting for your approval, so a folded folder could show a higher count than the whole view. See [**Read a task's runs**](docs/scheduled-tasks-manage.md#read-a-tasks-runs).
- **Scheduled tasks** now explains file problems that keep Agent Tower from writing the system entry that starts its background process: `because a folder is in the way at <path>`, no write permission, a full or read-only disk, or a file blocking a folder on the path. The red **Try Again** line below the top row shows the system error on hover for these problems and inline for other errors. Previously, the line always ended with the system error, such as `EISDIR: illegal operation on a directory, rename '<a>' -> '<b>'`. See [**The Run While Closed button**](docs/scheduled-tasks-closed.md#the-run-while-closed-button).
- When `agentTower.chat.scheduledNewConversations` is on, the empty **Scheduled tasks** view now also says a task can start a new conversation. The view adds `Tasks run also while no VS Code window is open.` only when **Run While Closed** is pressed and its system entry works. Previously, the text left out new conversations and always said tasks ran with no window open, even with **Run While Closed** off. See [**Use the Scheduled tasks view**](docs/scheduled-tasks-manage.md#use-the-scheduled-tasks-view).
- In **Scheduled tasks**, task names now keep their usual text colour. Only the number badge after the name marks unseen run results. Previously, the name was blue and looked like a link even though it wasn't one. See [**What a row shows**](docs/scheduled-tasks-manage.md#what-a-row-shows).
- A model's task schedule now reads the same in the **Approve…** dialog and on the card above the message box. **When** uses the task's time zone, as in `Weekdays at 09:03 (America/New_York)`, and **Expires** shows the end time in that zone or `Never`. Previously, **When** showed the stored form (such as `once, at 2027-01-01T10:07, in UTC`), **Ends** showed the end time in UTC or `never`, and the dialog included **Revision**. See [**Approve or reject a model's task**](docs/scheduled-tasks-models.md#approve-or-reject-a-models-task).
- The approval card above the message box now uses the **Approve…** dialog's labels for a model's scheduled task: **Prompt** or, if the task runs a command, **Message before the result**. When the task sends to another conversation, **Permission mode** uses that agent's name for the mode, such as `Bypass permissions` for Claude Code or `Full access` for Codex. Previously, the prompt had no label and **Permission mode** showed stored values, including `unasked` when OpenCode's permission prompts were off. See [**Over the message box**](docs/scheduled-tasks-manage.md#over-the-message-box).
- When a VS Code window reopens, the notification now names a task if you haven't seen its unsuccessful run or if its result didn't reach the task's conversation. If a count is for three or fewer tasks, the notification lists their names after the number, as in `While you were away, scheduled tasks ran 4 times and 1 did not succeed (#2 "Nightly build").` Previously, the notification named only tasks that paused themselves while no window was open. See [**When a window opens again**](docs/scheduled-tasks-closed.md#when-a-window-opens-again).
- In the tab opened by **Show All Runs**, the line under the task's name now quotes the conversation title, as elsewhere in Agent Tower: `Sends to "Nightly build watch".` For a command task, the line also quotes the title of the conversation the command's result wakes: `wakes "Build triage", when it fails`. Previously, the title had no quotes, as in `Sends to Nightly build watch.` See [**See all of a task's runs**](docs/scheduled-tasks-manage.md#see-all-of-a-tasks-runs).
- Messages folded to one line on a chat page now open in full, including those from scheduled tasks or other conversations. Previously, a long message opened in a box with its own scroll bar and a height limit of about 40% of the window. See [**The message the conversation gets**](docs/scheduled-tasks-runs.md#the-message-the-conversation-gets).
- In Claude Code, OpenCode and Antigravity conversations, the **Agent map** list now shows `Agents and tasks show here while they run.` only when there's nothing under the conversation's row. Previously, the list showed the message whenever it had no subagents or background tasks, sometimes above scheduled prompts, wake-ups, a goal or scheduled tasks. See [**Agent map**](docs/chat.md#agent-map).
- The **Agent map** list now leaves more space between the buttons under a scheduled task's card and the next task's card. Previously, the buttons sat nearly as close to the next card as to their own. See [**In the Agent map**](docs/scheduled-tasks-manage.md#in-the-agent-map).
- In the **Conversations** sidebar and the **Session History** list, an unread row that's pinned or open elsewhere now hides its bell when you hover over it or highlight it with the arrow keys, just as other rows do. Previously, the bell stayed visible beside the buttons. See [**Read a row**](docs/conversations.md#read-a-row).
- In the **Agent map**, two subagents with the same title now add 2 to the total beside **Subagents** even though they share a row. Hover over a state such as `working · ×2` to see `×2: 2 subagents with this title, in one row`. Previously, the heading counted rows, so it could show `1` while the background pill under the message box showed `2 agents`. See [**Agent map**](docs/chat.md#agent-map).
- **Undo** and **Redo** now change only the current text box on Agent Tower's pages. When you reopen a chat tab's find bar or edit a name again in the **Conversations** sidebar, **Undo** takes back only what you've typed this time. Previously, **Undo** in a newly opened box took back what you last typed in another box, such as the message box, and moved focus there. See [**Commands**](docs/chat.md#commands).
- The conversation or group name you're editing is now saved when you switch from **Conversations** to another sidebar view. Previously, switching views discarded what you'd typed. See [**Rename a conversation**](docs/organize-conversations.md#rename-a-conversation).

## 2.32.0 - 2027-01-02

### New

- To resume tasks still paused by the last **Pause All**, use **Resume All** in the top row of **Scheduled tasks**. It skips tasks paused by the scheduler or with **Pause** on their rows. **Resume All** remembers which tasks to resume after you reload the window or the background process restarts with a new version of Agent Tower. See [**Run, pause, edit and delete**](docs/scheduled-tasks-manage.md#run-pause-edit-and-delete).
- The **Choose Model for New Conversations** command now marks each agent's starting model in its list. Agent Tower uses its model setting for new conversations, the model you used last, Claude Code's `settings.json` or Codex's `config.toml` to find the starting model and marks its row with a second line such as `New Claude Code conversations start with this model · 200K context`. Without a model setting or a last-used model, Antigravity starts on its own default and OpenCode asks for a model with the first message, so neither has a marked row. See [**Commands**](docs/chat.md#commands).
- When more than one process has your conversation open, the tab now shows the count: `This conversation is open in 2 processes at once, and what is sent to it can reach any of them.` In the **Supervisor** panel, the hover text of **Stop the old process** now says that the conversation itself does not stop. See [**A conversation open somewhere else**](docs/chat.md#a-conversation-open-somewhere-else).
- To send just one queued message on an OpenCode page, hover over it and select **Send now**, which stops the agent's turn. The others follow it in the order you sent them, one per turn. See [**Messages sent while a turn runs**](docs/chat.md#messages-sent-while-a-turn-runs).
- On Claude Code and OpenCode pages, two stacked triangles pointing up now mark **Send all now** on the last of two or more queued messages. On Codex pages, the button appears in the same place and adds the whole queue to a running turn, in order, without interrupting it. If Codex is idle, the button works like **Resume**: Codex takes one message per turn from the front of the queue. See [**The message box**](docs/codex.md#the-message-box).
- In a Codex page's queue, each message's **...** menu now has **Move up** and **Move down**, as in the Codex extension. You can also drag a message up or down by the mark at the left of its line. See [**The message box**](docs/codex.md#the-message-box).
- Claude Code pages now have the **Edit** button of Claude Code's own panel. Selecting **Edit** on a queued message you typed moves it to the start of the message box. See [**Messages sent while a turn runs**](docs/chat.md#messages-sent-while-a-turn-runs).

### Changes

- The **Pause All** hover text now reads `Pause every active task. Resume All runs them again.` After you click the button, the message points to **Resume All** at the top of **Scheduled tasks**. Previously, both told you to resume each task on its own row. See [**Run, pause, edit and delete**](docs/scheduled-tasks-manage.md#run-pause-edit-and-delete).
- The **Run While Closed** button in **Scheduled tasks** now shows a check mark before its label when pressed. In a narrow view, a window icon with gears replaces the text. Previously, only the highlighted colours showed the button was pressed, and the narrow view used a clock much like the **Show All Runs** icon on each task's row. See [**The Run While Closed button**](docs/scheduled-tasks-closed.md#the-run-while-closed-button).
- The list of everything the conversation started no longer has its own title, just a **Close** button at the top right; it opens beside the **Agent map** drawing or tables when you click an item with no details of its own (the conversation's own card on a Codex page). The dialog that `/tasks` or `/workflows` opens over a Claude Code page keeps its `Agent map` title. Previously, the list had an `Agent map` title of its own under the map's `Agent map` bar. See [**Agent map**](docs/chat.md#agent-map).
- The background pill under the message box now counts Claude Code scheduled prompts, Codex and OpenCode wake-ups, and Agent Tower's scheduled tasks together, as in `2 scheduled`. The **Agent map** lists these items in the **Scheduled** table, and its legend calls the line from their cards to the conversation `scheduled`. Previously, these items appeared in the **Timers** table, with `timer` in the legend and `1 timer` or `2 timers` in the pill. See [**Agent map**](docs/chat.md#agent-map).
- **Show older steps** now appears in the link colour where Claude Code, OpenCode and Antigravity chat pages hide a long conversation's oldest steps; it follows the grey italic `Older steps are not shown` and a ` · ` separator. Only the link is active: clicking it or pressing Enter or Space while it has focus brings back about 200 rows of tool calls, thinking and other hidden steps. Previously, the whole `Older steps are not shown` line was what you clicked, and nothing showed that until you pointed at it. See [**A tab kept open for a long time**](docs/chat.md#a-tab-kept-open-for-a-long-time).
- The subagent filter under the chat message box now reads `Show: All`, `Show: Main`, or `Show:` followed by the selected subagent's title. Previously, when all rows were visible, the filter showed a subagent count such as `Agents · 2` and looked like the background pill beside it. See [**Thinking rows and the subagent filter**](docs/chat.md#thinking-rows-and-the-subagent-filter).
- The **Agent Tower Chat** sidebar's title bar now shows only the history and **+** buttons, as Claude Code's does. **Close the Sidebar's Conversation** is in the **Command Palette** at any width. Previously, it moved to a title bar button when the sidebar reached 400 pixels wide. See [**Open a conversation in the sidebar**](docs/chat.md#open-a-conversation-in-the-sidebar).
- The **Choose the Agents Shown** button in the **Conversations** sidebar's title bar now shows a robot head. Previously, it showed a funnel like the one on the status filter just below the **New** bar. See [**Show only some agents**](docs/conversations.md#show-only-some-agents).
- The **New Codex Conversation in a Tab** button in an editor's title bar now shows the Codex logo with a small plus at its lower right. Previously, it showed the plain logo that the Codex extension's **Open Codex Sidebar** button still uses in the same title bar. See [**Start a Codex conversation**](docs/codex.md#start-a-codex-conversation).
- When the hourglass beside the **New** bar is on, **New in tab** and **New in sidebar** now show a solid hourglass in place of their plus. The bar disables buttons for locations where the agent can't start a temporary conversation and leaves their plus in place. Previously, only their tooltips changed. See [**Start a temporary conversation**](docs/temporary-conversations.md#start-a-temporary-conversation).
- The plan bar on a chat page now starts with the list icon followed by `Work plan`. If space is still tight after the supervisor label disappears, the bar hides `Work plan` too. Previously, the bar's label, `Plan`, matched an agent mode instead of the **Work plan** view. See [**Read the bar**](docs/plan-bar.md#read-the-bar).
- The **Supervisor** panel now labels its archive button **Archive closed plan rows**. Previously, **Archive closed rows** sounded like it would archive the panel's conversation rows. See [**Archive closed rows**](docs/supervisor.md#archive-closed-rows).
- If Claude Code, OpenCode or Antigravity quits during a turn, the reply now ends with a grey italic line such as `The reply was cut off because <agent> stopped unexpectedly.` The line stays after the red box above the conversation closes. Previously, the box was the only sign. See [**When something goes wrong**](docs/chat.md#when-something-goes-wrong).
- In **Conversations** and **Session History**, rows open only in Agent Tower's background process now end in a window with two gears, and rows open in the official Claude Code or Codex panel of this VS Code window end in four squares. Previously, both had the terminal icon. See [**Read a row**](docs/conversations.md#read-a-row).
- While Agent Tower's background process still runs a turn or waits for your answer, the banner above the chat history now shows a window with two gears. The banner keeps the lock when only a background command or subagent runs and you can't send a message. Previously, the banner showed a lock in both cases. See [**Settings**](docs/background.md#settings).
- A narrow row in **Conversations** or **Session History** now keeps room for about six letters of its title while it hides whole badges and the icons at its end; only then can the title shrink further. The row hides the red process count when the title is at its shortest and the count still won't fit beside the time, but otherwise shows it in full. Previously, the title shrank to its shortest before any badge disappeared, and the red process count could be cut short. See [**Read a row**](docs/conversations.md#read-a-row).
- In **Recent sessions** on a new conversation's page, ` (fork)` stays at the end of a fork's title when the title is cut short. Previously, it was cut off with the rest. See [**A new conversation's page**](docs/chat.md#a-new-conversations-page).

### Fixes

- After **Stop Background Conversations**, the yellow box at the top of **Scheduled tasks** now has a **Restart Background Process** button. With `agentTower.chat.runInBackground` on, the button's command now starts the background process again just as opening a conversation does. Previously, the box told you to open a conversation to restart the process, and with no process running the command only answered `No background process runs. One starts when a conversation needs it.` See [**Stop the background conversations**](docs/background.md#stop-the-background-conversations).
- Agent Tower remembers the Antigravity model you used last and starts new Antigravity conversations on it when `agentTower.chat.antigravityNewConversationModel` is empty, but if `agy` no longer lists that model, a grey line on the new conversation's page now explains why the conversation starts on Antigravity's default model. If `agy` lists neither the model named in the setting nor a last-used model to fall back on, the grey line saying that the setting's model isn't listed now ends `this conversation starts on Antigravity's default model.` Previously, an empty setting and an unavailable last-used model meant the conversation started on the default without a message, while the grey line for an unlisted model in the setting ended `this conversation starts on the model you used last.` See [**Model and effort of new conversations**](docs/chat.md#model-and-effort-of-new-conversations).
- Notes above the message box on OpenCode pages now use VS Code's grey description text after you remove a rule in **Permissions**, use **Add server…** in **MCP servers**, or save a conversation to a file with `/export`. OpenCode pages also use grey when `/permissions` lists no rules or `/skills` lists no skills for the folder; Antigravity pages use it after `/export` copies or saves a conversation. Previously, these notes used the theme's warning colour, so a completed action looked like a problem. See [**Permission rules, MCP servers, skills and instructions**](docs/opencode.md#permission-rules-mcp-servers-skills-and-instructions).
- In OpenCode, `/skills` now shows any description in a built-in skill's front matter, and the `/mcp` title `MCP servers for <folder>` names the conversation's folder just as `Instructions for <folder>` does. In **Instructions** (`/instructions`), the `This folder` and `Every folder` entries now say `none yet, so it opens as a new file` when the corresponding file is missing. Previously, a missing file's entry read `This folder: none yet, a new file`, and the `/mcp` title was `MCP servers`. See [**Permission rules, MCP servers, skills and instructions**](docs/opencode.md#permission-rules-mcp-servers-skills-and-instructions).
- On Antigravity chat pages, a call that creates a file now says `write` on its row, matching its permission card (`Allow write to <file>?`). Previously, the row said `edit`. See [**Permission requests**](docs/chat.md#permission-requests).
- On OpenCode and Antigravity chat pages, a question you dismiss now shows a hollow ring and **Dismissed** in grey, like a declined question on a Claude Code page. Previously, the dot and **Dismissed** were red. See [**Replies and tool calls**](docs/chat.md#replies-and-tool-calls).
- In OpenCode, partial file reads now show line numbers on the right of the row, as Claude Code's `Read` does. Labels such as `lines 11-14` and `line 12` use the line numbers from OpenCode's result. Previously, you couldn't tell from the row which lines OpenCode had read. See [**Tool calls and thinking**](docs/chat.md#tool-calls-and-thinking).
- If a pending permission request won't fit in full on a short Codex page, the page now hides the **Work locally** row above the message box. The card's title stays below the header, and the row returns when you answer or fold the request or when there's room for both. Previously, the row stayed visible and pushed the card's title under the header. See [**The message box**](docs/codex.md#the-message-box).
- In the `/approve` list on a Codex page, hovering over a row now shows the whole command and why automatic review denied it. A screen reader reads the whole highlighted row as you move through the list with the arrow keys. Previously, you could see only one line each for the command and the reason, and a screen reader didn't read the highlighted row. See [**Automatic review**](docs/codex.md#automatic-review).
- On a Claude Code page, Shift+Tab in the message box now only moves focus to a waiting request or question. Previously, it also moved the permission mode one step, for example from **Manual** to **Accept edits**, so later edits went ahead without asking. See [**Permission requests and questions**](docs/claude.md#permission-requests-and-questions).
- On a Claude Code page, a subagent's tool call that you turn down no longer shows the note Claude Code writes to the model about it, in its row or under **Its steps**, as in Claude Code's panel. Previously, that note appeared in the call's box. See [**Subagent rows**](docs/claude.md#subagent-rows).
- Claude Code conversations now show a message from a channel as `Message from channel @<source>`, as Claude Code's panel does. Previously, such a message read `Event from outside the conversation: <source>: …`. See [**Choose how `claude` starts**](docs/claude.md#choose-how-claude-starts).
- The folder trust dialog of a Claude Code conversation now tells you to review trust above the message box. Previously, it sent you to the Claude Code panel. See [**Folder trust**](docs/claude.md#folder-trust).
- The description of `agentTower.chat.tabBarButton` now says that `off` also hides the list button, which runs **Show Global Conversations**. Previously, the description left that button out. See [**Settings**](docs/chat.md#settings).
- On an OpenCode page, **Send all now** stops the agent's turn and starts the next one with all the messages in queue order. Previously, it left all but the first message queued for separate turns. See [**Messages sent while a turn runs**](docs/chat.md#messages-sent-while-a-turn-runs).
- As in Claude Code's panel, selecting **Send all now** on a Claude Code or OpenCode page marks every queued message as sending until the agent answers. None show buttons on hover, and only the last shows `Sending…` in place of `Queued`. Previously, only the last message was marked as sending. See [**Messages sent while a turn runs**](docs/chat.md#messages-sent-while-a-turn-runs).

## 2.31.0 - 2027-01-02

### New

- The chat page's model menu now shows the model and effort you've set for the agent's new conversations, in a `New conversations:` row. Select the row to open those settings in VS Code's Settings editor. Its tooltip says a model or effort you pick on the page applies only to this conversation. See [**Model and effort of new conversations**](docs/chat.md#model-and-effort-of-new-conversations).

### Fixes

- Agent Tower text boxes, including the **Conversations** sidebar search box and the text box in the **Answer** view, now support the usual **Cut**, **Copy**, **Paste**, **Undo**, **Redo** and **Select All** shortcuts on macOS, Windows and Linux. **Select All** selects just the text in the current box, and pasting into a conversation or group name in the sidebar inserts plain text. Previously, all six shortcuts failed on macOS when you renamed a chat tab or a conversation or group in the sidebar; **Undo** and **Redo** did nothing in the sidebar search box while a chat tab was active, and that box and a chat page's find bar could lose a letter typed right after **Select All**. See [**Commands**](docs/chat.md#commands).
- Agent Tower text boxes now offer the usual VS Code right-click commands: **Undo**, **Redo**, **Cut**, **Copy**, **Paste** and **Select All**. You can use the menu while renaming a conversation, group or chat tab without ending the edit. Previously, **Conversations** sidebar boxes had no menu and right-clicking a chat tab title ended a rename without showing one; other boxes offered only **Cut**, **Copy** and **Paste**. See [**Commands**](docs/chat.md#commands).
- One **Undo** now removes all the letters you typed in a row in the **Conversations** sidebar search box or a chat page's find bar. **Undo** and **Redo** now work in the **MCP servers** and **Plugins** search boxes in **Codex Settings**; typed letters count as one step until a letter changes the list below and starts the next step. Previously, neither command worked in those settings boxes, and **Undo** removed one letter at a time in sidebar search and the find bar. See [**Find conversations and text**](docs/chat.md#find-conversations-and-text).
- The banner above a chat tab's history now explains why its conversation is still in Agent Tower's background process: it started there before you turned off `agentTower.chat.runInBackground` and reloaded the window. The banner shows the current status (running a turn, waiting for your answer or running background work) and says the tab opens the conversation once that ends. Previously, the banner for a running turn read `Running in the Agent Tower background process, from when agentTower.chat.runInBackground was on. This tab opens it here once it is done there.` See [**Settings**](docs/background.md#settings).
- On OpenCode pages, the **Restart now** notice says that Agent Tower waits for all OpenCode turns, background commands and subagents to finish before restarting it with the changed settings or environment. On Antigravity pages, only turns have to finish before `agy` restarts with the changed channels; both notices warn that **Restart now** stops the listed work in every conversation for that agent. Previously, the notices warned that an early restart stopped work across chats but didn't say which work Agent Tower was waiting for or which changes the restart would apply. See [**The Restart now notice**](docs/opencode.md#the-restart-now-notice).
- The **Scheduled tasks** banner now says that no task runs and `the list below is as it was last read` when the background process is stopped, including after **Stop Background Conversations**. A disabled button can now show `The background process is not running, so the task cannot be changed now` on hover. Previously, the banner above the visible list said `no task runs and the list cannot be read`, and the disabled buttons said `The background process does not answer, so the task cannot be changed now`. See [**Where scheduled tasks appear**](docs/scheduled-tasks.md#where-scheduled-tasks-appear).
- The **Delete...**, **Stop...** and **Make Temporary...** dialogs now name the agent for a conversation listed as `(untitled)` in **Conversations**, as in `an untitled Codex conversation`. The list uses that wording when it notifies you of an automatic archive or deletion; for a temporary conversation, so do the notices and the line above the list. Previously, each showed the conversation's ID. See [**Get notified when the list archives or deletes**](docs/archive-and-delete.md#get-notified-when-the-list-archives-or-deletes).
- The day's tips for **Stop...** and **Pin** now point to the **Conversations** sidebar, as does the **Delete...** tip for Antigravity conversations. **Stop...** appears only when you right-click a sidebar row; the **Pin** command in a VS Code editor tab's context menu is unrelated. Previously, the tips named each command without saying where to find it, as in `Right-click a running conversation, then Stop..., to end it.` See [**The day's tip**](docs/chat.md#the-days-tip).
- The line at the top of OpenCode's **Permissions** list (`/permissions`) now reads `Saved with Allow in this project. Pick one to remove it; you confirm first.` The manual now says the list title shows the project's folder. Previously, the manual called it the project's name, and the list implied immediate removal: `Allow in this project saved these. Pick one to remove it; OpenCode then asks again.` See [**Permission rules, MCP servers, skills and instructions**](docs/opencode.md#permission-rules-mcp-servers-skills-and-instructions).
- The manual now says that on Claude Code, Codex, OpenCode and Antigravity pages, the background pill opens the same **Agent map** and shows its tables if you left the conversation on **Table**. It adds Antigravity to the pages where `/tasks` and `/workflows` open no dialog, and explains that on Claude Code and Antigravity you can click a card with no details of its own (such as a scheduled task or scheduled prompt) to open a list beside the map. Previously, it didn't say what the pill opened on each page, mentioned the commands only for Codex and OpenCode, and described the list beside the map only for OpenCode. See [**Agent map**](docs/chat.md#agent-map).
- The title bar of a request's diff now starts with the buttons for answering a request to edit a file: **Allow Once**, **Allow in This Project** and **Deny** for OpenCode, Antigravity or Codex. Claude Code requests show **Accept Proposed Changes** and **Reject Proposed Changes** there, as in Claude Code's own extension. Previously, the answers followed Agent Tower's other buttons, so a full title bar could leave just the **Allow Once** check mark visible and move the other two answers into the **...** menu. See [**Answering in the diff**](docs/chat.md#answering-in-the-diff).
- Codex pages now ignore `chat.fontSize` and `chat.fontFamily`; the text still uses VS Code's workbench font, as on Codex's own page. Previously, increasing `chat.fontSize` enlarged the timestamps without changing the size of the surrounding text. See [**The header and reply menu**](docs/codex.md#the-header-and-reply-menu).
- In Codex and OpenCode conversations, the patch row now lists all affected files in patch order, including deletions. The folded line in Codex counts them individually and reads `Edited 3 files` for a turn whose only step is a three-file patch. Previously, the folded line counted the whole patch as one file and, like the row, named only the first. See [**What a folded line says**](docs/chat.md#what-a-folded-line-says).
- OpenCode and Antigravity pages now show **Open diff** when you point anywhere on an open edit or write call, including the change below the row, as on Claude Code pages and in Claude Code's own panel. Previously, the hover area covered only the row's title line. See [**Command output and diffs**](docs/chat.md#command-output-and-diffs).
- If any conversation being deleted has a scratch folder or registered files, folders or worktrees, the **Conversations** sidebar's **Delete...** list now has a checkbox row for each conversation, with its items underneath and a note if it's still running. Conversations left alone, such as pinned ones, come last in that list; when nothing is registered, the usual dialog puts them first and ends with `… and <N> more conversations` if space runs out. Previously, the usual dialog listed the conversations left alone last and often cut them off with `… and <N> more lines`; the checkbox list showed only registered items (sometimes just one folder for `Delete 3 conversations?`) without marking running conversations or those left alone. See [**What deleting a conversation removes**](docs/resources.md#what-deleting-a-conversation-removes).
- The **Find your conversations** walkthrough step now gives two ways to list the folder's conversations: type `/history` in a chat or click **Session History** in the **Agent Tower Chat** view's title bar. Previously, it pointed below the message box to a history button that no chat page shows. See [**Find conversations and text**](docs/chat.md#find-conversations-and-text).
- The manual now shows how to respond to the `MCP server “<server>” asks you to open a link` card in a Claude Code conversation and where to find the **Ultracode**, **Thinking** and **Switch models when a message is flagged** switches. Previously, it left the switches unnamed and gave MCP server links only a passing mention. See [**Ultracode, Thinking and flagged messages**](docs/claude.md#ultracode-thinking-and-flagged-messages).
- The manual now explains that pasting 5k characters or more in a Codex conversation attaches `Pasted text.txt` and shows a card with **Show in text field**. For the `MCP server “<server>” asks you to open a link` card, the manual explains how to continue after opening the link or decline the request. Previously, it described an older `Action required` card and said pasted text went straight into the message box. See [**Pasting long text**](docs/chat.md#pasting-long-text).
- The manual now lists `/effort` for Antigravity and OpenCode, and `/bookmarks`, `/mention`, `/help` and `/focus` for those two and Claude Code. It covers the `/` menu's Ctrl+Enter shortcut and default highlight on the first row for all three and explains that the `/help` dialog lists only commands under **Slash Commands** in that menu. Previously, it named only Claude Code and OpenCode when describing the commands and menu controls. See [**Slash commands**](docs/chat.md#slash-commands).
- When you review a command a model requested, the **Approve…** dialog in **Scheduled tasks** now lists file changes under `Changed since you approved it:` right after any warning; before `Its files:`, it shows the command and its folder, where the result goes and when the task runs, and the time limit and wake condition. Dialogs across the extension now keep headings with their text when they show only the start of a long message. Previously, a long dialog asking you to approve the task again stopped at `Its files:` after the command and scheduling details, so you had to open **Show Details** to see the files, changes and result information. See [**When the files or the task change**](docs/scheduled-tasks-models.md#when-the-files-or-the-task-change).
- A command request card in chat now shows the working folder as a single path, such as `in /w`. Previously, the card showed the folder name followed by its parent folder in grey, so `/w` appeared as `in w /`. See [**Permission requests**](docs/chat.md#permission-requests).
- A down arrow now follows **Work locally** on Codex pages, as it does in the Codex extension. At page widths of 348 pixels or less, the control above the message box hides its label but keeps the icon and arrow. Previously, the narrow layout had no arrow beside the icon, so the row looked like an empty text box. See [**The message box**](docs/codex.md#the-message-box).
- In the **Conversations** sidebar and the **Session History** list, hovering over a row now shows the conversation's full title first, if it has one. Previously, the details started with the agent and section, such as `Codex · Ungrouped`, and left out the title. See [**See the details of a row**](docs/conversations.md#see-the-details-of-a-row).
- At widths of about 390 pixels or less, the **Supervisor** panel now puts a row's question count and **Lead it from here** on the line below its state and gives `N processes` its own line above **Stop the old process**. The manual now says a title stays on one line and ends with `…` if it does not fit. Previously, the state or process count was cut to a few letters, and the manual described a two-line limit for titles. See [**Ticked rows**](docs/supervisor.md#ticked-rows).
- A Claude Code chat tab now shows the history even when the conversation is open in Claude Code's panel, a terminal running `claude` or another program; the banner above the history offers **Try again** with a message such as `Open in <where>. This tab opens it here once it is closed there.` Previously, the tab showed `This conversation could not be opened: This conversation is open in <where>. Close it there to continue it here.` in place of the history and waited for you to click **Try again**. See [**A conversation open somewhere else**](docs/chat.md#a-conversation-open-somewhere-else).
- **Choose Model for New Conversations** now groups models under `Claude Code`, `Codex` and `Antigravity`, and OpenCode's under `OpenCode · <provider>` or `OpenCode · free models (opencode.ai)`. The box reads `Model for new conversations; picking one also selects its agent on the New bar`. Previously, the list grouped models by provider, such as `Anthropic` or `openai`, without showing which agent each model belonged to. See [**Model and effort of new conversations**](docs/chat.md#model-and-effort-of-new-conversations).
- When no conversation needs you, hovering over `Conversations N` in the status bar now shows a message such as `Agent Tower: 2 conversations running in this workspace. Click to show its conversations.` Screen readers announce the same text. Previously, the tooltip described only what clicking would do: `Agent Tower: show the conversations of this workspace`. See [**See which conversations need you**](docs/notifications.md#see-which-conversations-need-you).
- When a turn ends after you click **Review changes** on an OpenCode page, the button's icon now reappears before the figures for lines added and removed in that conversation (`+N −M`). The figures stay pale, and you can click the button to count the changes again. Previously, the figures turned paler but stayed where the icon had been. See [**Changed files**](docs/opencode.md#changed-files).
- A supervisor's conversation and the conversations it manages now show just the supervisor label in the bar above the message box when the plan file is missing, unreadable or has no rows. Previously, conversations without a plan had no bar. See [**Read the bar**](docs/plan-bar.md#read-the-bar).
- The **Supervisor** panel now names the conversation whose list is open in the heading `<title> manages N conversations`; if it observes any conversations, the heading adds `: leads L, observes K`. An empty list shows `<title> manages no conversations`, with `Tick a conversation below to make "<title>" its supervisor.` underneath when **All, including new ones** and **New conversations** are off. Previously, `Managed by <title>: N` with `, K observed` could make the current conversation look like the one being managed, and the panel didn't explain the counts or what ticking a row did. See [**Read the panel**](docs/supervisor.md#read-the-panel).
- The **Supervisor** panel now greys out **Clear** when the list is empty and **Select all** when each listed conversation is already ticked or is a supervisor. Hover over a greyed-out button to see why it's unavailable. Previously, both buttons looked clickable in those cases, but clicking them changed nothing. See [**Select all and Clear**](docs/supervisor.md#select-all-and-clear).
- The **Supervisor** panel now shows `VS Code window, Claude Code only` in grey after each window name. Previously, a window name such as `ws` looked like another agent's name. See [**Groups of rows**](docs/supervisor.md#groups-of-rows).
- The purple sentences a supervisor adds to a message it passes on now have hover text. The text reads `Added by the supervisor itself, not your words` for `(the supervisor's arrangement)` and `Found by the supervisor itself, not your words` for `(what the supervisor found)`. Previously, the purple sentences had no hover text, and the manual didn't explain them. See [**Ask a supervisor to act**](docs/supervisor.md#ask-a-supervisor-to-act).
- An OpenCode supervisor's page now shows the target conversation's title before the message or action in each supervise tool row. Previously, only the conversation key followed the tool name. See [**Ask a supervisor to act**](docs/supervisor.md#ask-a-supervisor-to-act).
- The conversation's agent and title now appear beside the **Work plan** heading, as in `OpenCode · Docs pass`. Previously, only the agent's name appeared there. See [**Open the Work plan view**](docs/work-plan.md#open-the-work-plan-view).
- The Codex queue above the message box now puts `Sent by <supervisor>` before each message a supervisor relays for you. Previously, the queue entry started with the message's first line: `Sent by the supervisor "<title>" (<key>) for the user:`. See [**The message box**](docs/codex.md#the-message-box).
- Beside **Copy error** and **Try again** under a failed turn, the button for Agent Tower's log now reads **Show logs**, as in the manual and the Claude Code panel. The **Conversations** sidebar uses the same label when OpenCode is missing or too old, or when its conversations can't be listed. Previously, both buttons read **Show Logs**. See [**When something goes wrong**](docs/chat.md#when-something-goes-wrong).
- The Claude Code manual now explains why a permission card may offer only **Yes**, **No** and a box for instructions: there's no suggested rule or mode to keep. It shows how to edit a Bash or PowerShell command in the card's command box before approval and how the edit appears in the command row afterward. Previously, it left out those cases, called the **No** answer **Deny**, and quoted the second answer as `Allow npm test * in this project (just you)`. See [**Permission requests**](docs/claude.md#permission-requests).
- The Codex manual now explains that declining a command on its request card puts **Declined** at the right end of the command row; when Codex asks you to approve an MCP tool call, the tool row shows `Requested permission`, and opening it shows your answer. For conversations without a title, it says the `Untitled` header button appears only on hover or focus. Previously, it gave only the button label and didn't explain the permission rows. See [**What a Codex conversation shows**](docs/codex.md#what-a-codex-conversation-shows).
- The Claude Code manual now describes the header button's file count when no lines were added or removed (for example, `2 files` instead of `+N −M`) and its narrow layouts: icon only at page widths of 360 pixels or less, hidden until keyboard focus at 249 pixels or less. It also explains that a `Web search` row with no listed pages expands immediately to show the text returned to Claude. Previously, it didn't describe these header layouts, the file count or searches with no listed pages. See [**Changed files**](docs/claude.md#changed-files).
- The **Sandbox** dialog of a Claude Code conversation (`/sandbox`) now keeps each path or domain under **Restrictions** on one line when it fits. Previously, one could break across two lines at a hyphen. See [**Claude Code's dialogs, cards and commands**](docs/claude.md#claude-codes-dialogs-cards-and-commands).
- On a Claude Code page, the **Agent map** now shows when a one-time prompt will run, for example `once at 01/02 07:01`. Previously, it showed the prompt's cron expression. See [**Agent map**](docs/chat.md#agent-map).
- The `Schedule` row of a `CronCreate` call now has a schedule line beneath it, as in Claude Code's panel. The line shows when the job runs (such as `Fri, Jan 1 at 11:06 AM` or `Every day at 9:00 AM`), then `session-only` if only this session keeps the job, then the job's ID. Previously, the row showed the call's `cron`, `recurring` and `durable` fields and the reply, as it still does if the reply doesn't say when the job runs. See [**Other rows**](docs/claude.md#other-rows).
- The **Agent map** now shows when wake-ups and Claude Code's scheduled prompts will run next, such as `next 14:05` or `next 01/03 09:00`, on each timer's card and in the **Timers** table of **Table** view. A paused wake-up shows `paused until a turn starts` instead. Previously, you couldn't tell when a timer was due. See [**Agent map**](docs/chat.md#agent-map).
- On OpenCode pages, **Focus view** now keeps the latest todo list visible below the folded tool calls, as on Claude Code pages. Previously, the list was hidden under `1 tool call`. See [**Tool calls and thinking**](docs/chat.md#tool-calls-and-thinking).
- A model you pick on an OpenCode chat page goes to the top of **Recent models**, but new conversations start with it only if `agentTower.chat.openCodeNewConversationModel` is empty when you pick it. Previously, the manual and the setting description said the first row of **Recent models** was always the model you used last. See [**Start an OpenCode conversation**](docs/opencode.md#start-an-opencode-conversation).
- On the chat sidebar's home page, each row of **Chats** now starts with its agent's coloured letter icon, the one the session list uses, when the list includes another agent's conversation. On non-Codex home pages, the empty message box names the agent you'll start, as in `Ask OpenCode` or `Ask Claude`. Previously, rows had no agent icons and the box on every home page read `Do anything`. See [**The Chats list**](docs/chat.md#the-chats-list).

## 2.30.9 - 2027-01-01

### Fixes

- On a Claude Code page, the line above `Queued` messages now says `Another program added to this conversation.` The messages go to a new Claude Code process when the turn ends, or at once if you stop the turn with the **Switch now** button, which no longer wraps onto two lines. Previously, the line did not say which process would receive the messages or that switching would stop the turn. See [**Messages sent before the switch**](docs/claude.md#messages-sent-before-the-switch).
- On a Codex page, **Edit message** now shows the same warning as Codex's own panel: `Sending this edit will replace the reply and remove later messages from this chat.` The info button explains that editing does not undo file changes or the effects of commands that already ran. Previously, the box showed only **Cancel** and **Send**. See [**The header and reply menu**](docs/codex.md#the-header-and-reply-menu).
- On Claude Code and OpenCode pages, the new tooltip for **Rewind session to here** says the conversation rewinds to before your message without asking for confirmation. Rewinding puts your message back in the message box and leaves your files unchanged. Previously, the menu item had no tooltip and its name differed from **Rewind to here** by one word. See [**Fork and rewind**](docs/claude.md#fork-and-rewind).
- The manual now says that text after `/clear` is not sent and becomes the name of the conversation you leave. It defines the **Declined** and **Not applied** labels on a Claude Code call's row and describes the red box that appears at the top of a Claude Code, OpenCode or Antigravity page when the agent's program quits mid-turn. Previously, the manual did not cover these cases. See [**When something goes wrong**](docs/chat.md#when-something-goes-wrong).
- On OpenCode chat pages, a command that failed in the background now shows `Failed` at the right end of its row, as on Claude Code pages. Previously, a failed command showed only a red dot, while a stopped command showed `Stopped`. See [**Work left running**](docs/claude.md#work-left-running).
- On Codex and OpenCode chat pages, the background work pill under the message box now counts only running subagents, as the agent map and Claude Code pages do. When only finished subagents remain, the pill shows `Agents` on Codex pages and `Subagents` on OpenCode pages, with no number. Previously, the pill also counted finished subagents, so it could show `1 agent` while the agent map listed that agent under `1 ended`. See [**Context and background work**](docs/chat.md#context-and-background-work).
- When the model requests several scheduled tasks in chat, you now see one approval card at a time over the message box, with a count such as `2 more scheduled tasks wait for your approval after this one.` Only the prompt and details scroll between the question at the top and **Approve** and **Reject** at the bottom; answering the card brings up the next one. Previously, the cards scrolled as one stack, so a card's buttons could scroll out of view beside the next card's title. See [**Over the message box**](docs/scheduled-tasks-manage.md#over-the-message-box).
- In the **Scheduled tasks** view, a one-time task that has run now shows `Ran once; finished` in the colour of its result, red for a failed run. Previously, the text was green even after a failed run. See [**Schedule and state**](docs/scheduled-tasks-manage.md#schedule-and-state).
- The **Pause All** hover text and the message shown after you pause all tasks now tell you to choose **Resume** on each task's row to run it again. Previously, neither said how to resume the paused tasks. See [**Run, pause, edit and delete**](docs/scheduled-tasks-manage.md#run-pause-edit-and-delete).
- When a Claude Code conversation's `claude` process is stopped, scheduled prompt cards now show the delivery status in the `/tasks` dialog and on the **Agent map**. The card says `will not be delivered` for a durable prompt and `paused until a turn starts` for a session-only prompt. Previously, only a grey dot showed that the prompt would not be sent, and the **Agent map** card read just `scheduled prompt`. See [**Background work**](docs/claude.md#background-work).
- The **Run While Closed** hover text now ends with this message if the system entry for running scheduled tasks with VS Code closed cannot be written or is turned off: `Allowed, but not working now: tasks run only while VS Code is open, for the reason on the line under this row.` Previously, the hover text still said `On now.` while a red line under the row said the entry was not working. See [**The Run While Closed button**](docs/scheduled-tasks-closed.md#the-run-while-closed-button).
- As on Codex's own page, a Codex card that says `Codex answers this itself if you do not.` now triggers the question chime and changes the line under the conversation to `Waiting for your answer`. The tab icon gets a red dot, and the **Conversations** sidebar row and status bar mark the conversation as waiting for you until an answer from you or Codex changes the turn's status back to running. Previously, the line stayed at `Working…` and no chime played. See [**What a Codex conversation shows**](docs/codex.md#what-a-codex-conversation-shows).
- In **Session History** and Codex's **Recent chats**, only the pill at the end of a row now says what the conversation is waiting for. It shows Codex's wording or `Needs input` in place of the time. Previously, a red label repeated the waiting status beside a `Needs input` pill. See [**Open a conversation in the sidebar**](docs/chat.md#open-a-conversation-in-the-sidebar).
- After you close a temporary conversation, it now stays out of **Recent sessions** on a new conversation's page and **Agent Tower: Open Conversation**. Previously, it appeared in both lists during the wait for Agent Tower to delete it (10 minutes by default). See [**Temporary conversations**](docs/temporary-conversations.md).
- In Claude Code and OpenCode chats, **Send feedback and keep planning** now shows `Esc to send comments`, matching Claude Code's own panel. After you comment on a plan, you see this wording while the focus is in the box for what to do instead. Previously, the hint read `Esc to cancel` even when pressing Esc would send your comments. See [**Plan mode**](docs/claude.md#plan-mode).
- As you scroll a Claude Code, OpenCode or Antigravity chat, the first permission request stays above the message box, and all other cards follow in the conversation, including question cards that came before the request. Number keys, Enter and the arrow keys act on the focused card, or on the card above the box if none has focus; only that card shows a highlighted answer. Previously, all waiting cards stayed above the box with an answer highlighted; later cards could partly cover earlier ones, and number keys always answered the first permission request even when another card had focus. See [**Permission requests**](docs/chat.md#permission-requests).
- When the hourglass beside the **New** bar in the **Conversations** sidebar is on, the tooltip for **New in tab** now reads `Start a temporary conversation in a new editor tab`, and the tooltip for **New in sidebar** reads `Start a temporary conversation in the sidebar`. Screen readers read the same names. Previously, the buttons kept their usual names with the hourglass on. See [**Start a temporary conversation**](docs/temporary-conversations.md#start-a-temporary-conversation).
- On the Claude Code, OpenCode and Antigravity chat pages, **Show logs** now appears under a failed turn's error if the agent's program didn't start or isn't installed. The button opens Agent Tower's log, and Claude Code's panel has the same button when a session can't start. Previously, the row had no button to open the log. See [**When something goes wrong**](docs/chat.md#when-something-goes-wrong).
- When **Delete...** on an Antigravity conversation is refused because `agy` is older than 1.5.19 or its version can't be read, the notification now has **How to Update**, which opens the manual's section on updating Antigravity CLI. Previously, the notification asked you to update without a way to find out how. See [**Delete an Antigravity conversation**](docs/antigravity.md#delete-an-antigravity-conversation).
- The Claude Code manual now explains that the sign-in page covers the conversation when Claude Code finds you aren't signed in or ends a turn for that reason. After you choose **Cancel**, the turn shows Claude Code's own message. Previously, the manual described a `Sign in to Claude Code` card above the message box, but Agent Tower doesn't show that card. See [**Sign in and out**](docs/claude.md#sign-in-and-out).
- Claude Code and OpenCode no longer treat a held message as text you typed if it comes from another conversation or is an Agent Tower notice. The message waits at the end of the conversation until the turn ends; a stop or window reload doesn't put its text in your message box, and OpenCode pages offer no **Edit** for it. Previously, OpenCode offered **Edit**, and a stop or reload put the text in your message box while Agent Tower passed it on again; pressing Enter then sent it a second time as your own message. See [**Messages sent while a turn runs**](docs/chat.md#messages-sent-while-a-turn-runs).
- In the Codex queue, only messages you typed now have **Edit message**. Previously, an Agent Tower notice, a message from another conversation or a message a supervisor passed on for you also had **Edit message**, which put its words in your message box. See [**The message box**](docs/codex.md#the-message-box).
- During an Antigravity turn, the empty message box now reads `Add to the running turn…` because `agy` takes a message sent then into the turn. If you stop the turn, the box reads `Queue another message…` until the turn ends, and a message you send in that time waits for the next turn. Previously, the box read `Queue another message…` the whole time the turn was running. See [**Messages sent while a turn runs**](docs/antigravity.md#messages-sent-while-a-turn-runs).
- The manual now says that only the last waiting message has the `Queued` label on Claude Code and OpenCode pages. Claude Code has no **Edit** for queued messages, OpenCode offers it only for messages you typed, and Codex lists its queue above the message box. Previously, the manual said every queued message had the `Queued` label and could be edited, and that Codex showed queued messages with that label at the end of the conversation. See [**Messages sent while a turn runs**](docs/chat.md#messages-sent-while-a-turn-runs).
- With `agentTower.chat.pinPrompt` on, your pinned message now keeps its formatting in Claude Code, Codex, OpenCode, and Antigravity chats. As you scroll through the reply, the copy at the top shows backquoted text as code, slash command names in the command font, `@` file mentions as chips, and a supervisor's own sentences on a purple background. Previously, the pinned copy showed plain text with the backquotes visible. See [**Settings**](docs/chat.md#settings).
- On an OpenCode page, **Build** mode now has the same name as OpenCode's build agent. In **Build**, OpenCode still asks for permission when its rules require it. Previously, the mode was called **Bypass permissions**, the name of the Claude Code mode that runs tools without asking. See [**Plan mode**](docs/opencode.md#plan-mode).
- A Codex sub-agent now has the same name in the background agents panel, the `@` menu, the agent map and its approval cards. As in Codex's own panel, the name comes from the agent path if there is one; otherwise, it's the nickname. Previously, the background agents panel, menu and map showed the nickname, while approval cards used the name from the path or, if there was no path, the first line of the assigned task. See [**Agent map**](docs/chat.md#agent-map).
- When Codex marks a goal as blocked, the background pill and the **Conversations** list now show `goal stalled`. The agent map shows `stalled`, matching the wording in the goal bar and Codex's own panel. Previously, the pill and list showed `goal blocked`, and the map showed `blocked`. See [**Goals**](docs/codex.md#goals).
- In a Claude Code conversation's agent map dialog, the hover text for **Scheduled prompts** now says Claude Code set them itself, with its cron tool or `/loop`, and that the **Scheduled tasks** view does not list them. Previously, it did not say where they came from. See [**Agent map**](docs/chat.md#agent-map).
- The manual now calls the OpenCode mode **Build** and shows where to stop work in `/tasks`: **Stop agent** or **Stop** in a running item's details, and **Stop** on cards for work left running. It describes the Claude Code model pill as the model followed by the effort in a lighter colour, with `Auto` when no effort is set. Previously, the manual called the mode **Bypass permissions**, said each running item in the dialog had a **Stop** button and described a dot between the model and the effort. See [**Plan mode**](docs/opencode.md#plan-mode).

## 2.30.8 - 2027-01-01

### Fixes

- Agent Tower now asks a model for a short title after the first message in a new Codex conversation, as Codex's own extension does. This works with any Codex model provider; Agent Tower shows up to 60 characters from the start of the message while it waits and keeps any title set in the meantime. Previously, Agent Tower never asked for a title, so the start of the first message stayed as the title.
- Agent Tower now picks up OpenCode's title for a new conversation shortly after the first reply. If the title is missing when the reply ends, it checks again after about 3 seconds, then around the 8-second mark if needed. Previously, the title appeared only on the next Conversations list refresh, up to about 30 seconds later.
- On OpenCode chat pages, the effort slider in the model list now shows only the levels OpenCode offers for the model. Its label reads `Effort (Default)` when the conversation uses the model's default effort; clicking the label selects the next level or returns to Default after the highest level. Previously, Default appeared one step to the right of the highest level and looked like a level above it. See [**Start an OpenCode conversation**](docs/opencode.md#start-an-opencode-conversation).

## 2.30.7 - 2027-01-01

### Fixes

- When a running conversation isn't open anywhere, **Delete...** now offers **Stop and Delete** in one dialog; if stopping fails, the conversation stays listed and the error says why. OpenCode also shows **Stop...** on the conversation's row, even when its turn runs in OpenCode's own background service. Previously, Agent Tower blocked deletion with `It’s still running. Delete it once it stops.`, and the OpenCode row had no **Stop...**. See [**Delete a conversation**](docs/archive-and-delete.md#delete-a-conversation).
- A new OpenCode conversation now uses the first nonblank line of your first message as its temporary title, skipping lines that open code blocks. Until OpenCode supplies its title, the page header and Conversations list show that line cut to 32 characters with an ellipsis if needed. Previously, the page header and Conversations list showed the full temporary title, up to 80 characters from the first line.
- With `agentTower.sessions.hideBackground` on (the default), the Conversations list hides background runs, sub-agents and empty conversations. When Agent Tower's checks automatically archive or delete conversations, the notification still lists visible conversations by title and now counts hidden ones by agent and kind (for example, "4 Codex background runs"). Previously, the notification included titles from hidden conversations, so when a check archived several threads Codex had started to review approval requests, their shared title appeared several times. See [**Get notified when the list archives or deletes**](docs/archive-and-delete.md#get-notified-when-the-list-archives-or-deletes).

## 2.30.6 - 2027-01-01

### Fixes

- A Claude Code conversation now gets a notice asking the agent to continue if its only messages since the interruption are the two Claude Code writes on restart. Agent Tower posts the notice in the conversation by default (`agentTower.chat.resumeInterruptedTurns`) when one of its updates or a machine restart interrupts a turn or background work, unless the conversation has resumed on its own. Previously, Agent Tower mistook the note about a stopped background command and the `No response requested.` reply to the interrupted turn for progress, so it skipped the notice and the conversation stayed stopped until you typed a message. See [**Resume stopped turns**](docs/background.md#resume-stopped-turns).

## 2.30.5 - 2027-01-01

### Fixes

- Codex pages now drop the oldest whole turns once the log passes 700 rows. On Claude Code, OpenCode and Antigravity pages, notices, the agent's own rows and compactions now count toward the 600-row limit for messages and replies. Previously, Codex pages grew to about 1,000 rows before dropping turns, and the other pages hid steps too soon because progress on a subagent's call row counted as extra steps. See [**A tab kept open for a long time**](docs/chat.md#a-tab-kept-open-for-a-long-time).

## 2.30.4 - 2027-01-01

### Fixes

- On Codex conversation pages, screen readers now read Agent Tower's hover text as the control's description while the hover box is visible. This applies to buttons named only by their titles (including those in **Codex Settings**), buttons and outline rows in the rail beside the conversation, review comment rows and **ⓘ** icons on log rows that report rerouted requests. Controls such as the **Speed** row in the model list keep their own descriptions alongside the hover text. Redrawing the log or outline, switching sections in **Codex Settings** or showing more review comments closes the box if its control disappears or is hidden. Previously, screen readers did not connect hover boxes to their controls, and clicking **Auto-review stats**, for example, could leave `More actions` from a reply's **…** button on screen until you moved the pointer. See [**On the conversation page**](docs/codex.md#on-the-conversation-page).
- On Claude Code conversation pages, the prompt cache clock's hover text now disappears with the clock when you change the model, the effort or thinking. When the clock returns, the text appears only on hover. Previously, it stayed open and reappeared with the clock even if the pointer was elsewhere.

## 2.30.3 - 2027-01-01

### Changes

- With `agentTower.chat.resumeInterruptedTurns` on, Agent Tower now sends resume requests to the conversations your supervisor leads if an Agent Tower update or a machine restart interrupts them, then tells your supervisor which conversations continued and which to resume, with a reason for each failure. Previously, Agent Tower sent no notice to those conversations and left them for your supervisor to resume; if the same event also stopped the supervisor, the conversations stayed stopped until the supervisor was opened again and ran a turn. See [**Resume stopped turns**](docs/background.md#resume-stopped-turns).

## 2.30.2 - 2026-12-31

### Fixes

- On Claude Code and OpenCode chat pages, a permission request card now shows the correct number of lines left to scroll when a shell command is too long to fit. As soon as the card changes size, the count beside the down arrow includes the lines hidden by the row beneath the scroll box. Previously, Agent Tower counted with the row hidden, so the card could show `29 more lines` instead of 31 until the next layout. See [**Permission requests**](docs/chat.md#permission-requests).
- On a new conversation's page in Claude Code, OpenCode or Antigravity, **Recent sessions** now uses the system text colour for all its letter icons when forced colours are on, as in Windows high contrast. When the list includes another agent's conversation, each row starts with its agent's letter in a thin, rounded frame; the frame uses the same system text colour as the letter and other marks on chat pages. Previously, the icons kept their agents' colours and were hard to see against the forced white background. See [**A new conversation's page**](docs/chat.md#a-new-conversations-page).
- On Windows, the Agent Tower tab now automatically opens a Codex conversation held by an unidentified program when Codex releases it and removes the lock file or as soon as no program has the leftover file open. While the conversation is open elsewhere, for example on Codex's own page in another VS Code window, the tab shows `This is open in another app`, `Close it there to continue here.` and **Retry** in place of the message box. Previously, a forced stop in Task Manager or a crash left the lock file in place, so you had to click **Retry** to continue in the tab. See [**On the conversation page**](docs/codex.md#on-the-conversation-page).

## 2.30.1 - 2026-12-31

### Fixes

- On Windows, Agent Tower can now update Antigravity's work plan plugin even if `agy` is running when you open a VS Code window in a trusted workspace or change the token mode. If installation still fails, a warning shows the folder and the error. It appears once in that window, and Agent Tower retries automatically. Previously, an update from 2.28.0 to 2.29.3 with the old background process still running `agy` left Antigravity using the older plugin; Agent Tower logged `EBUSY: resource busy or locked, rename '<folder>' -> '<folder>.<number>.<hex>.old'` once in its output channel and did not retry. See [**When Agent Tower installs the plugin**](docs/antigravity-work-plan.md#when-agent-tower-installs-the-plugin).
- Scheduled tasks no longer pause because Agent Tower hasn't read the agent's full conversation list, whether the background process has just started (for example, after an update) or the list is unreadable. A prompt task still pauses with `Paused: the conversation is gone` if its conversation is missing from the full list. Commands run on schedule even then; if **Wake when** calls for delivery, Agent Tower drops the result and issues one VS Code warning (or a notice to the supervisor leading the conversation) ending with `The task keeps running; edit it to wake another conversation.` Without a full list, Agent Tower asks the agent to open the conversation and treats it as gone if the agent reports it missing. If the agent can't tell (for example, when Codex channels use more than one `CODEX_HOME`), a failed attempt counts as a failed delivery, and three in a row pause a command task with `Paused: its result could not be delivered three times in a row (...)`. Previously, tasks could pause with `Paused: the conversation is gone` for an existing conversation, causing command tasks to skip a run; a missing conversation stopped command runs until you chose **Resume**. See [**When the conversation cannot take the result**](docs/scheduled-tasks-commands.md#when-the-conversation-cannot-take-the-result).
- On Codex, OpenCode and Antigravity chat pages, the command box on a permission request card now shows direction-changing, zero width and control characters as codes, each in a thin box. The same codes, including `«U+202E»` for a right-to-left override, appear in other views of the command, in subagents' current and past shell calls and in Codex rows that start with **Command declined by auto-review:**. Previously, some characters were invisible, and a right-to-left override could make part of the command or the whole row read backwards. See [**Permission requests**](docs/chat.md#permission-requests).

## 2.30.0 - 2026-12-31

### New

- With `agy` 1.5.22 or later, `Account & usage` in the **Conversations** sidebar now shows the limits Antigravity reports for its model groups. Each bar gives the remaining quota and reset time; point to it to see which models share the limit. The block doesn't appear if you sign in with a Gemini API key. See [**Account and usage**](docs/antigravity.md#account-and-usage).

### Fixes

- In **Scheduled tasks**, a row's icon buttons, arrow and unseen-results count (such as 99+) now show hover text. Greyed-out buttons explain why they're unavailable, including when the scheduler paused a task, approval is pending or a one-time task has finished. Hover text also appears on Codex conversation pages, the sidebar's new-conversation page and session history's **Archive**/**Unarchive** buttons, and in the plan tab's find bar, **Conversations** search, **Supervisor**, **Codex Settings** and **Global Conversations** (group arrows say **Collapse** or **Expand**). Previously, some VS Code setups showed nothing on hover, greyed-out **Run now** or **Pause** said only "not for this task now", and archive buttons showed row details. See [**Run, pause, edit and delete**](docs/scheduled-tasks-manage.md#run-pause-edit-and-delete).
- Agent Tower can now delete Antigravity conversations with `agy` 1.6.1 and 1.6.7. It runs `agy conversations clean --yes <id>` when you choose **Delete...** in **Conversations** and when it deletes temporary or archived conversations on its own. Both versions read flags only before the conversation IDs. If `--yes` follows the ID, `agy` treats it as a second ID, prints `Error: conversation "--yes" not found` and exits with code 1 without deleting anything. Previously, Agent Tower ran `agy conversations clean <id> --yes`; on macOS and Windows, **Delete...** showed `Couldn’t delete “<title>”: Antigravity CLI could not delete it: it exited with code 1: Error: conversation "--yes" not found` and temporary and archived Antigravity conversations stayed on disk. See [**Delete an Antigravity conversation**](docs/antigravity.md#delete-an-antigravity-conversation).
- If `agy conversations clean` leaves an Antigravity conversation in place, Agent Tower now ends the deletion attempt at once. It skips `agy conversations list` for both **Delete...** and temporary conversation cleanup; **Delete...** shows `Couldn’t delete “<title>”: Antigravity CLI left it in place, as it leaves a conversation another Antigravity CLI or app process has open:` followed by the output from `agy` (`No conversations matched. Skipped 1 conversation(s) locked or marked active in summaries.` in version 1.6.7). In that version, a conversation open in Agent Tower's own `agy acp` process appears as `idle` during a turn and after its tab closes; `active` means another `agy` process has it open. Previously, Agent Tower 2.29.3 polled `agy conversations list --limit 0` with `agy` 1.6.7 about once a second for up to 15 seconds, then gave the wrong reason if the conversation was still `active`: `Antigravity CLI left it in place and still lists it as active 15 seconds after Agent Tower closed it`. See [**Delete an Antigravity conversation**](docs/antigravity.md#delete-an-antigravity-conversation).
- If an agent can't delete a temporary conversation, Agent Tower now reports the error once, as it does for **Delete...**. Whether the countdown ended or you chose **Delete Now**, you see `Couldn’t delete “<title>”:` followed by the agent's reason, and the line at the top of **Conversations** changes to `"<title>" couldn’t be deleted.` You must choose **Delete Now** to retry in that window; if another program has the conversation open, Agent Tower still retries later without showing a message. Previously, after a failed deletion, the line stayed at `"<title>" will be deleted in 1 minute.` while Agent Tower tried again after 5 seconds, then 10, then 20 and so on; the same error appeared each time only in its output channel. See [**At the top of the Conversations list**](docs/temporary-conversations.md#at-the-top-of-the-conversations-list).

## 2.29.3 - 2026-12-31

### Fixes

- With `agy` 1.6.7 or later, deleting an Antigravity conversation just after its tab closes now works: if `agy` skips the conversation because it is still marked `active`, Agent Tower waits up to 15 seconds for the mark to clear and tries once more. Previously, **Delete...** in **Conversations** or **Delete Now** on a temporary conversation's notification could leave the conversation in place, with the error shown for a conversation open in another process. See [**Delete an Antigravity conversation**](docs/antigravity.md#delete-an-antigravity-conversation).
- When `agy` 1.6.2 or later holds the work plan plugin until you review its hooks, Antigravity conversations now show a row above the plan saying so. Point to the row for the review steps, or choose **Open Antigravity CLI** in the warning each VS Code window shows once. Previously, nothing said why Antigravity conversations had no work plan and could not be supervisors. See [**Review the work plan plugin**](docs/antigravity-work-plan.md#review-the-work-plan-plugin).

## 2.29.2 - 2026-12-31

### Changes

- In long Claude Code and OpenCode conversations, **Rewind to before…** now has **Show older messages** at the end of its list, as the Claude Code panel does. Each click adds earlier messages you sent, and you can rewind to any of them. Previously, the list showed only the messages still on the page. See [**Slash commands**](docs/chat.md#slash-commands).
- When a chat exceeds its step limit, Claude Code, OpenCode and Antigravity chat pages now hide the oldest tool calls, thinking, permission requests, questions and subagents first but keep those turns' messages and replies on the page. To bring steps back, click the **Older steps are not shown** line that appears where they were hidden. For example, a conversation now opens with its latest 125 turns instead of 62 when each turn uses about 4 rows for messages and replies plus 5 or 6 for tool calls or thinking. Previously, the page counted all rows toward a limit of 600 and waited until the count reached 100 rows over that limit before moving whole turns behind **Show older messages**, oldest first. See [**A tab kept open for a long time**](docs/chat.md#a-tab-kept-open-for-a-long-time).

### Fixes

- **Export session** on OpenCode pages and `/export` on Codex and Antigravity pages now include every turn, even those behind **Show older messages** at the top of the log. Codex pages also copy the whole conversation with **Copy** > **Copy as Markdown** in the header and **...** > **Copy conversation as Markdown** under a reply. On Claude Code pages, **Export session** now takes its text and file name from Claude Code, as Claude Code's own panel does; the text starts at the last compaction. If the installed Claude Code cannot write the export, Agent Tower writes every turn in the same plain text format. Previously, these actions left out the earliest turns of long conversations because they used only the rows the page kept.

## 2.29.1 - 2026-12-31

### Changes

- When VS Code takes files you drag over a chat page, the notification now says `Start dragging, then hold Shift to drop files into <agent>`. In Finder, holding Shift before you press the mouse button makes it a Shift-click, which changes the selection, so only part of it is dragged. See [**Attaching files**](docs/chat.md#attaching-files).
- `agentTower.chat.resumeInterruptedTurns` is now on by default. When an Agent Tower update or a machine restart interrupts a conversation that no supervisor leads, the conversation gets a notice asking its agent to continue. To resume stopped conversations yourself, turn the setting off; see [**Resume stopped turns**](docs/background.md#resume-stopped-turns).

### Fixes

- On any chat page or in the message box under **Chats**, Agent Tower now attaches a smaller copy when you paste, drop or pick a PNG, JPG, GIF or WebP image over 5 MB. Previously, it left the image out with the note `<name> is larger than 5 MB and was not added.` See [**Attaching files**](docs/chat.md#attaching-files).

## 2.29.0 - 2026-12-30

### New

- With `agy` 1.5.19 or later, you can delete Antigravity conversations with **Delete...**, and Agent Tower deletes archived ones on its own. Temporary Antigravity conversations work too, including ones that scheduled tasks and supervisors start. On older versions of `agy`, Agent Tower doesn't delete conversations or start temporary ones, leaves **Make Temporary...** out of the row menu, and asks you to update; see [**Delete an Antigravity conversation**](docs/antigravity.md#delete-an-antigravity-conversation).
- The **Conversations** sidebar now shows a terminal icon at the end of the row when an idle conversation is open only in Agent Tower's background process. Hover over the row in **Recently closed** or in its group to see when the conversation stops and what starts it again.

### Fixes

- Closing an Antigravity tab now leaves the conversation listed as open in the **Conversations** sidebar while its turn continues in Agent Tower's background process. Previously, the sidebar moved it straight to **Recently closed**.
- In the **Conversations** sidebar and the **Session History** conversation list, the icons at the ends of rows now line up when space allows, whether or not a row has a pin or a bell. The time stays fully visible at any width, and a short pill with a question mark replaces `Needs input` on rows narrower than about 260 pixels.
- On a new Claude Code, OpenCode or Codex chat page, Up in the message box now also brings back the messages you typed in the last minute or so before you reloaded or closed the window.
- Turning off `agentTower.chat.userMessageEdge` now removes the left bar only from your own messages. A pinned message from another conversation keeps its bar in the sender's colour instead of a thin, invisible edge.

## 2.28.0 - 2026-12-30

### New

- When the **Conversations** list archives or deletes conversations during its regular check, only the project's focused VS Code window [shows one notification](docs/archive-and-delete.md#get-notified-when-the-list-archives-or-deletes) with the count and first few titles for each action. If the list archived any conversations, select **Show Archived** in the notification to open **Archived sessions**. The notification marks any deletions as permanent.

### Changes

- The first time you open or start an Antigravity conversation with each `agy` version below 1.5.20, Agent Tower shows a warning with a [**How to Update**](docs/antigravity-setup.md#update-antigravity-cli) button. Before 1.5.15, `agy` deletes all but your 500 most recent saved conversations each time it starts. With 1.5.15 through 1.5.19, the Antigravity app's conversations also appear in Agent Tower, but sending a message in one fails with `trajectory not found`.

### Fixes

- The focused VS Code window now notifies you when a scheduled task needs your approval; you can open the task from that notification even if its conversation is running in the background with no chat tab open. The badges on the **Agent Tower - Conversations** icon and the **Scheduled tasks** tab count tasks awaiting approval, and a supervisor's list shows how many of them each conversation asked for. Previously, only **Scheduled tasks** and the requesting conversation's chat card showed the task.
- On all chat pages, pinned messages from other conversations now show the sender's coloured initial, name and role next to the time, as in the log. The name links to the sender's conversation or, for a background session, to its row on the agent map; clicking elsewhere on the pinned message still scrolls back to the original. When a supervisor passes a message on for you, the pinned copy also shows a "Sent by" line that links the supervisor's name to their conversation.
- On OpenCode chat pages, Agent Tower normally waits 1.5 seconds after your last model or effort change to save it. If you reload or close the VS Code window sooner, Agent Tower saves your choice as the window closes and lists it first in **Recent models** the next time you open the model menu.
- On OpenCode chat pages, Agent Tower checks the new-conversation model setting when you choose a model and the new-conversation effort setting when you choose an effort level. If the setting is empty, your choice carries over to new OpenCode conversations; otherwise, it applies only to the current conversation. Filling in or clearing the setting during the 1.5-second save delay no longer changes whether your choice carries over.

## 2.27.0 - 2026-12-30

### New

- Turn on `agentTower.chat.resumeInterruptedTurns` to notify agents if an Agent Tower update or a machine restart interrupts their conversations. When the background process reopens a conversation that had a turn or background work in progress, it sends one notice asking the agent to check what finished and continue its task. The setting is off by default and works only when `agentTower.chat.runInBackground` is on. Supervisors still resume the conversations they lead.

### Fixes

- When the **Conversations** view doesn't list the current conversation, the **Work plan** view keeps showing the last plan it could read while the agent writes an update, instead of briefly showing "This work plan could not be read".

## 2.26.4 - 2026-12-30

### Changes

- The temporary conversation button in each editor's title bar now shows just an hourglass, like the one in the **Conversations** sidebar.

### Fixes

- Supervisors no longer see a notice or a mark in the **Supervisor** panel when two conversations touch files in the same working tree without changing them or when a command-line tool cleans up its temporary file in an untracked folder. Created and deleted files there appear under their own paths, except in folders over 1,000 files or 16 MB.

## 2.26.3 - 2026-12-30

### Fixes

- For Codex conversations, when a window running an older Agent Tower version replaces the plugin all VS Code windows share to run Agent Tower's work plan, a newer window waits before reinstalling its copy. If its plugin check outlasts the wait, the window reinstalls its copy as soon as the check finishes; it used to skip the reinstall and leave Codex on the older copy until a later check.

## 2.26.2 - 2026-12-30

### Fixes

- Long confirmations show about the first 18 lines, followed by a line saying how many more there are. Confirmations that fit still appear in full without **Show Details**. On macOS and Linux, VS Code's default system dialogs grow with the text and don't scroll, so their buttons could end up below the screen; Windows dialogs already scroll. Choose **Show Details** to open the full text in a read-only editor tab; the same dialog then reopens.
- In the scheduled-task **Approve** dialog, you can review the task's full prompt (or the command for a command task), its files and what changed. **Show Details** also works for **Delete** and **Stop** in the **Conversations** list, **Lead it from here**, **Stop Background Conversations**, **Restart Background Process**, **How to fix** after **Test Connection** and other confirmations. Two lists in it are now complete: archiving closed work plan rows across conversations names every conversation, and removing a Codex plugin marketplace names every plugin it uninstalls; they used to stop at 20 and 12.
- On chat pages, long text scrolls inside the page's own boxes so their buttons stay visible. This applies to **Unable to send message**, **Hook stats**, **Edit goal** and Codex's **Status**, as well as **Auto-review stats** and **Memories cited** on Codex replies. Save errors in **Export**, confirmations inside Claude Code dialogs and the description in the image view scroll the same way.

## 2.26.1 - 2026-12-29

### Fixes

- When Agent Tower moves conversations to a new background process after an update or restart, it returns a message you queued behind a running turn to its message box without resending it if the process starts more than two minutes later; previously, only the message's **Queued** row remained on the page. The **Restart Background Process** confirmation now says that a message queued behind an OpenCode turn is sent again.

## 2.26.0 - 2026-12-29

### New

- When an Agent Tower update or a machine restart stops conversations, the first line of the supervisor's next list is a one-time notice showing which of its conversations stopped and when. If the update or restart also stops a Claude Code supervisor, Agent Tower notifies that supervisor when its session starts again.
- Each editor's title bar has an hourglass button right after the Agent Tower button. It starts a temporary conversation where **Open** would start a new one, and is also in the Command Palette as **Agent Tower: Open Temporary Conversation**.

### Fixes

- On Claude Code and OpenCode pages, you can click **Show more**, **Remove from queue** or **Send now** on a queued message while the agent writes its reply. The queue keeps unchanged rows on each update, so the same button stays under the pointer.
- While a turn streams, a click on the agent map's cards and buttons, a running subagent's card in the map view, the background pill, the skills under an ended turn's reply, or a running command's count of more lines and **Open in editor** no longer gets lost when the next update draws them again.
- After an update installed while a turn was running, a message sent behind that turn no longer stays at the bottom of the conversation marked **Queued** once the new version has sent and answered it. The same goes for **Stop Background Conversations**, which now puts such a message back in its message box, and for **Restart Background Process**, which sends a message queued behind an OpenCode turn again once the background process is back.

## 2.25.0 - 2026-12-29

### New

- On OpenCode pages, a message's **Fork or rewind** menu now has **Rewind session to here**, which rewinds the conversation at once and leaves your files as they are. **Rewind to here** now offers **Conversation only** alongside **Code and conversation**; it lists the files it would put back and changes none of them until you confirm.

### Changes

- A supervisor may now suggest archiving conversations it leads whose work is done, giving a reason for each, and archives them once you agree in its conversation.
- A supervisor now learns from its list or a notice when conversations it leads stop because of an Agent Tower update, a window reload or a machine restart. On its first turn after the interruption, it resumes the ones that were working, without waiting for you to ask.

### Fixes

- Archiving a conversation now only moves it to **Archived sessions** in the **Conversations** list and starts its countdown to automatic deletion; messages from other conversations, its supervisor and scheduled tasks still reach it, and an archived supervisor keeps leading its conversations. Archiving a Codex conversation from its tab no longer asks for confirmation, stops a running turn or removes its wake-up.
- A long message waiting in the queue now folds with **Show more** and **Show less** as a sent one does, and stays open or folded as the queue changes, instead of being cut off after five lines.
- On Claude Code pages, a cut-off cell in a table that an MCP tool returns now shows **Show more**, and the **Slash commands** list shows a skill's whole description on hover; a locked skill's description is no longer cut.
- On Claude Code pages, a long worktree name above the message box wraps instead of being cut, and a subagent step's summary wraps over up to five or three lines, as in the official panel, with the whole text on hover. A queued message can be as long as a sent one, 20k characters instead of 4k.
- On Claude Code pages, the space for the word shown while the agent works fits the custom words from your settings, and a side question you asked shows in full.
- The subagent filter button shows its whole text on hover on every chat page. So does the model name in the context ring on Claude Code, OpenCode and Antigravity pages, and the first line of the context box on Codex pages.

## 2.24.0 - 2026-12-29

### New

- Managed conversations now tell their lead supervisor about the pull requests, code reviews, issues and tickets they open and how each one changes, and the supervisor tracks each one in its work plan until it is merged, closed or withdrawn.

### Changes

- On Claude Code pages, the `Skills:` line under a turn's last reply also lists a skill when you load it by starting your message with its slash command or when the agent opens its `SKILL.md` with `Read`.

### Fixes

- With `agentTower.chat.opencode.askPermissions` on, OpenCode 2.7.0 and later ask again before Code Mode calls OpenCode's own API. From 2.7.0 those calls skipped the shell rules, so OpenCode ran them without asking.

## 2.23.1 - 2026-12-29

### Fixes

- In the **Scheduled tasks** tab in VS Code's bottom panel on Windows and macOS, a task used to get its own group without `this window` when its conversation and VS Code used different capitalization for the same folder path. The task now appears in that folder's group, marked `this window` and listed first, and the new task form lists its conversation with the others from this window.
- Closing a temporary Claude Code conversation while it waits for your answer now stops its turn. Before, the **Conversations** list showed it waiting until it was deleted.
- When a conversation stops or removes its own `claude --bg` session, Agent Tower marks the session as ended as soon as `claude stop` or `claude rm` returns. Its lead no longer gets a notice that the background work ended and the conversation hasn't checked the result.

## 2.23.0 - 2026-12-29

### New

- In the **Scheduled tasks** tab of VS Code's bottom panel, select a header to [fold a folder's tasks](docs/scheduled-tasks-manage.md#fold-a-folders-tasks). A folded header shows the task count and, when the group has unseen results, tasks the scheduler paused or tasks waiting for your approval, a second count you can hover over for a breakdown. Groups stay folded when you reload the window.

### Changes

- Scheduled tasks that a model asks for no longer expire after 7 days: they have no end date unless one is set with `expires_in_days` ([What a model can ask for](docs/scheduled-tasks-models.md#what-a-model-can-ask-for)). That setting has no 30-day limit any more, and `0` removes an end date. Tasks that already have one keep it.

### Fixes

- On OpenCode and Antigravity pages, a notice above the message box now says when a running turn holds up the restart a settings change needs, with **Restart now** to stop the turn and apply the latest settings at once. Changing the settings back clears the notice.
- On OpenCode pages, a background command shows as finished once its process ends, even when no turn is running. With OpenCode 2, a turn or subagent that OpenCode has said nothing about for five minutes ends once OpenCode's own session record shows it idle.
- In the background process, OpenCode now uses your saved Amazon Bedrock API key even when a window connects to it before that window has read the key.
- When a conversation ends its own `claude --bg` session with `claude stop` or `claude rm`, neither it nor its lead is notified. You still hear about a session that fails, or that another conversation or the Agent map stops.

## 2.22.0 - 2026-12-28

### New

- In the **Scheduled tasks** view, a task can now [run a shell command](docs/scheduled-tasks-commands.md) instead of sending a prompt. The command runs with your permissions in a folder VS Code trusts. By default it also runs while VS Code is closed.
- A command task can [wake a conversation](docs/scheduled-tasks-commands.md#wake-a-conversation-with-the-result) with its result. Under **Wake when**, you choose whether that happens when the command fails, when it prints something, or after every run. The conversation gets your message, the command's result and the last 40 lines of output.
- Under **Wake**, a command task can [start a new conversation](docs/scheduled-tasks-commands.md#wake-a-new-conversation-each-time) for each result instead of waking an existing one. **Start a new temporary conversation** keeps those conversations out of the **Conversations** list.
- On Claude Code, Codex and OpenCode chat pages, a model can ask for a [scheduled prompt](docs/scheduled-tasks-models.md#where-a-models-task-can-send) that goes to another conversation on this machine or starts a new one on each run. The approval dialog names the destination under **Sends to**, and warns you if those new conversations would run every tool without asking.
- On Claude Code, Codex and OpenCode chat pages, a model can now ask to [schedule a command](docs/scheduled-tasks-models.md#a-command-the-model-asks-for) that wakes a conversation with its result. The command runs one script file directly, with plain arguments. You see the whole script before you approve the task, and if the script changes later, the task stops until you approve it again.

## 2.21.0 - 2026-12-28

### New

- The **Global Conversations** tab lists conversations open in any VS Code window on this machine, conversations run by Agent Tower's background process, and stopped conversations with an unread reply; each row shows the conversation's state and what it is waiting on or doing. To open the tab (one per window), run **Agent Tower: Show Global Conversations** or click the list icon in the title bar of the **Conversations** list or any editor. Choose **By project** to group conversations by working folder or **By supervisor** to see each supervisor above the conversations it leads, then double-click a row to open the conversation in its window.

### Changes

- Across VS Code windows on this machine, what you send from **Answer** appears in `Your answers` within seconds. For conversations with any agent, the view now reads the windows' shared record instead of the conversation's record, so it leaves out text you type directly in the conversation and anything a supervisor passes on for you.

### Fixes

- If a conversation is already in **Archived sessions**, Agent Tower says so when a supervisor asks to archive it, even if the conversation is busy. The old "it is working" refusal led the supervisor to think the conversation had left the list.
- If a row stops asking before any window picks up your answer, Agent Tower withdraws it. The **Answer** view used to report a clipboard copy; it now shows that no window sent or copied the answer.
- The **Answer** view can leave your answer in the input box on a conversation's Agent Tower chat page. When you send it from that box, the view clears its own box and lists the answer as sent in every VS Code window on this machine.

## 2.20.0 - 2026-12-28

### New

- On Claude Code, Codex and OpenCode pages, setting `agentTower.chat.transcriptWidth` to `full` makes the conversation as wide as the panel or tab. Claude Code's own panel uses the same value for `claudeCode.transcriptWidth`. The message box stays centred and at most 680px wide, as do the cards above it and any pending request.
- On Codex pages, when a gateway or other model provider reports this month's spend, the `/status` card replaces rate limits with a `Monthly spend:` line and `Resets ...` below it; the card shows `Rate limit: Unavailable` if it can't read the provider's spend. In both the card and **Account & usage**, the spend line has a bar and reads `$x of $y used`, or `$x used · No limit` if there's no cap. As in the Codex extension, warnings appear above the message box at 70% and 85% of the monthly limit, and a banner there offers **Dismiss** and **Check again** when you reach the limit. When you use a ChatGPT account for a conversation, Agent Tower sends no extra requests to check monthly spend.
- On Claude Code pages, `/plugin install <plugin>@<marketplace>` and `/plugin install <plugin> --marketplace <source>` open the **Plugins** dialog at that plugin's install step, where you choose who gets it. `/plugins` and `/marketplace` work the same way. The dialog uses Claude Code's wording for a marketplace you haven't added, an unreadable plugin list, or a plugin that's already installed or missing from that marketplace.
- With `agentTower.systemNotifications` on and no VS Code window in focus, Agent Tower also shows a notification from your operating system when any agent needs your input or finishes with a reply you haven't read. Notifications from Remote-SSH windows appear on your own computer.
- If a model's conversation created a scheduled task, the model can now delete it without a dialog or notification; as with **Delete** in **Scheduled tasks**, the task's runs and history go with it. The model's delete request used to pause the task and still does if you created the task and it sends its runs to the conversation; you see `Paused: its conversation asked to stop it` and get one notification. Ignoring the notification leaves the task paused, **Delete** removes it without another prompt, and **Keep** restores its previous state: running on its schedule or waiting for your approval.
- The Answer view lists the answers sent to a question, oldest first, with a timestamp and status for each answer: sent, left in the conversation's input box, or not sent and copied to the clipboard. It reads the conversation's record for answers sent from other windows or passed on by a supervisor.

### Changes

- In the **Agent Tower** side bar, the **Agent Files** section starts collapsed below **Work plan**. The separate **Agent Tower - Agent Files** entry is gone from the activity bar, but the view keeps its book icon and **Agent Files** title when you drag it out of the side bar. A view you had dragged elsewhere stays there until you run **View: Reset View Locations**; if you had dragged the old icon instead, the view is back under the **Agent Tower** icon. Turning off `agentTower.workPlanView` leaves that icon showing only **Agent Files**.
- On Claude Code pages in a git repository, the `+N −M` total and the **Changes** diff now include file changes from Bash commands when the permission mode is **auto** or **bypass permissions**. Those changes appear alongside edits from file tools, as in Claude Code's own panel. Editor saves and writes from another conversation do not count as changes made by a command running at the same time. The **Changes** button now uses Claude Code's description: "May miss some files, mainly those changed by shell commands, and may include changes made outside this session."
- On Claude Code pages, the prompt caching warning uses Claude Code's wording and has a **Don't show again** close button. It appears above the message box when an environment variable such as `DISABLE_PROMPT_CACHING` turns off prompt caching. In the 3 days before your claude.ai sign-in expires, you see `Your sign-in expires within N day(s) · Sign in again` and can close that warning for the rest of the day. **Sign in again** opens Agent Tower's sign-in page.
- On Codex pages, `/goal` without an objective turns on Persistent mode when an available model supports the Persistent level, as the Codex extension does; without such a model, `/goal` alone still enters goal mode. You can type `/goal` in full (it used to stay unsent in the message box) or choose **Goal** from the `/` or **+** menu, where the row reads `Now uses Persistent mode for long-running tasks`. In Persistent mode, Codex treats your next message as an ordinary task; setting an active goal in a new conversation started this way fails with `Use /goal to enable persistent mode, then send your task.`

### Fixes

- With `agentTower.chat.lockEditorGroups` on, a new chat tab opens alongside existing chats even when the group also holds files, images, diffs, or previews. Claude Code's panel uses this kind of group; Agent Tower used to open a new one beside it.

## 2.19.3 - 2026-12-28

### Changes

- On Codex pages, a long-running MCP tool call now shows its latest progress message, such as `Scanning 12 of 30 partitions`, beside its name. The message goes away when the result arrives or the turn ends.

## 2.19.2 - 2026-12-28

### Fixes

- Focus view on Claude Code pages now keeps the `Interrupted` line of a stopped turn whose last rows are folded. With the folded line open, the `Interrupted` line sits below **Collapse**.

## 2.19.1 - 2026-12-28

### Fixes

- In forced colours, such as Windows high contrast, row dots, timelines, subagent lines, the context ring, switches and masked icons on chat pages no longer disappear or fade. The same goes for a question's chosen option, its checked boxes, the **Submit answer** button and the model menu's check.
- In forced colours, each agent's logo is shown in its light or dark version, whichever fits the system colours.
- Agent Tower now shows "Hold Shift while dragging to drop files into <agent>" when VS Code takes files you drag onto a chat page without holding Shift, in an editor tab as well as in the side bar and on its home page.
- On the side bar's home page, a file or folder dragged from the Explorer now becomes an @ reference in the message box and goes with your first message. PDFs and text files from your computer or from **Attach file** are attached too, when the agent can read them.
- If some paths in a drop are not on this machine, the note now names them even when the rest were added. It also says how many files were left out when a drop has more than 20.
- Screen readers now announce "Attached <file name>" when a file dropped from outside VS Code is attached.
- Closing and reopening a Claude Code tab, or reloading the window, while a question or permission request waits for you no longer adds the wait to the turn's working time.
- If a Claude Code conversation runs without the conversation host and you close its tab while a question waits for you, the question is no longer declined for you. It comes back as a card when you reopen the conversation, and your answer is sent as a new message.
- Questions with option previews keep their header, and the picked option's preview sits beside the options, or below them when the page is narrow.
- Once a question with two options is answered, both options stay listed and **Show all options** no longer appears.
- Focus view now counts the questions in a call ("asked 2 questions").
- Turning Focus view on or off no longer scrolls the log away from its end.
- Ctrl+Alt+F now toggles Focus view in the secondary side bar when the chat view is in front of the Claude Code panel.
- On Claude Code pages, a folded run's dot now matches the panel's. It is red only when a call itself fails and pale yellow when auto mode blocks a call or you send a plan back. When the only calls that didn't go through were declined or stopped, it is a hollow grey ring. A command you stop while it runs counts as `1 tool call · 1 stopped`.
- **Go to Previous Prompt** and **Go to Next Prompt** (Ctrl+Alt+Up and Ctrl+Alt+Down) now work in the Agent Tower Chat view in the secondary side bar.
- On a chat page, the **Agent map** view's buttons now sit where the conversation's scroll buttons are, beside the scroll bar at the window's edge. Switching between the map and the conversation no longer moves them.
- Rows under **Recent sessions** on an empty conversation now start with the session list's letter icons. OpenCode rows used to show a white square.

## 2.19.0 - 2026-12-28

### New

- In the **Scheduled tasks** view, each task shows its full number (for example, `#3`) before its name, even when the view is narrow. The runs tab and edit form use the number in their titles (`Runs of #3 "Morning triage"` and `Edit #3 "Morning triage"`), and the **Delete**, **Resume**, **Approve** and **Reject** dialogs, their failure notices and the task's card in a chat page's **Agent map** show it too. A new task gets the lowest unused number on the machine, which can be a deleted task's number, and tasks from earlier versions are numbered in the order they were made. When a model lists its conversation's scheduled tasks, each line starts with the task's number, and you can ask it to change or stop a task by number.

### Changes

- When VS Code's panel shows tabs as icons, the **Scheduled tasks** tab now uses a calendar in the same style as Agent Tower's other icons instead of VS Code's built-in one.

### Fixes

- On a Codex request card, a placeholder too wide for its box, such as "Tell Codex what to do instead", now ends in an ellipsis instead of stopping mid-word.
- Hover text in the dependency graph and the **Agent map** now says "1 row waits", "1 subagent running" and "1 message" instead of the plural.
- The status bar messages shown while background conversations move to a new version of Agent Tower now fit in a narrow window instead of being cut off mid-word.
- In a narrow **Conversations** list, a setting name in a note now breaks only after one of its dots, as in `agentTower.chat.opencode.path`.
- An OpenCode conversation whose tab this window has closed, while the background process keeps it, is no longer shown as open in another window, and it now goes to **Recently closed**, where **Delete Now** deletes it.
- Reopening a Claude Code conversation no longer shows a message that no effort setting was saved for it.
- The **Slash commands** dialog no longer shows "Unsupported: get_skills_dialog".
- In the **Conversations** list, a row's hover now lists each process once.
- On a Codex page, a request that takes the message box's place now sits right above **Work locally** in a short conversation too, instead of under the last message with empty space below it.
- OpenCode pages no longer turn the message box and **Send** button red in **Bypass permissions**, which is their default for new conversations.
- With forced colours on, the message box's **+**, **/**, **Send** and **Stop** buttons and a reply's **Copy** icon are now drawn.
- When the **Agent map** is open, its shade now covers the scroll buttons at the right edge of the page too.
- On the plan bar, the supervisor's label is now readable in light themes, including High Contrast Light.
- On a blue status bar, as in the Dark+ and Light+ themes, "N conversations need you" now uses the bar's own text colour when its blue would be too faint to read, unless you set a colour in `agentTower.statusBar.attentionForeground`.
- In the **New Scheduled Task** form, an error such as "Give the task a name." after **Create** now changes as you edit the form to name what is still missing, and clears when nothing is. The form's two checkboxes line up with their labels.
- A scheduled task's approval card now shows its permission mode as the chat page's menu labels it, such as **Bypass permissions**, instead of the stored setting.

## 2.18.1 - 2026-12-27

### Changes

- In VS Code's activity bar, the **Agent Files** view's icon is now a row of books instead of the built-in library icon, the same size as Agent Tower's other icons.

### Fixes

- In the **New Scheduled Task** form, the conversation list omits temporary and sub-agent conversations as well as those archived in the session list, even when another VS Code window still lists them. Previously, the form could offer `<title> — Antigravity` for a conversation that was no longer there, so a task created for that conversation was paused on the first run.

## 2.18.0 - 2026-12-27

### New

- When Claude Code offers a fix, the **Account and usage** dialog shows a Fix button, labeled as in Claude Code (such as **Fix this**), under the current period's advice in **What's contributing to your limits usage?**. The button stays hidden while a permission request is pending, the conversation is read-only or another program has it open. Clicking the button closes the dialog and sends the fix to the conversation with any effort change applied, but the page shows Claude Code's warning if it can't send the whole fix. In **View details** for a conversation in the **Conversations** list, **Open session to fix** takes you from the same advice to that conversation's **Account and usage** dialog.

## 2.17.0 - 2026-12-27

### New

- On all chat pages, a "Skills: a · b" line appears under the turn's last reply, to the right of **Copy** and **Bookmark**, only if the agent reads a skill during that turn: each skill's first read adds its name as a link to its `SKILL.md`. On Codex pages, including **Focus** view, a command that reads `SKILL.md` uses the official Codex panel's labels: **Reading \<skill name\> skill** while it runs and **Read \<skill name\> skill** when it finishes. When `agy` reads a skill's `SKILL.md` on an Antigravity page, a **Skill** row shows the skill's name. On Claude Code pages, the **Account and usage** dialog shows the Claude Code panel's **What's contributing to your limits usage?** breakdown by skill, subagent, plugin and MCP server only for accounts that aren't signed in through a cloud provider.

### Changes

- `agentTower.chat.rememberModelPerConversation` and `agentTower.chat.rememberEffortPerConversation` are removed from your configuration.
- In a supervisor conversation, the supervisor checks what you're asking before passing a message on, and assigns work only when you ask it to. If your intent is unclear, the supervisor treats the message as discussion. For questions and discussion, it answers directly or shows a plan. When the supervisor passes either kind of message to another conversation, it sends the message as a question and asks that conversation to answer without changing anything.

### Fixes

- Each agent's existing conversations reopen with their last model and effort, even if you change either elsewhere or update the defaults. When Agent Tower has no record for a Claude Code conversation, it uses the model from its last reply. If it can't read that model, it uses the settings for new conversations and says so on the chat page.

## 2.16.0 - 2026-12-27

### New

- **Archive Closed Rows** moves closed rows to the plan's archive now instead of a day after they close. The command is in the **Work plan** view's title bar and in the plan bar's right-click menu on chat pages. In the **Supervisor** panel's heading, the command applies to every conversation the supervisor leads. The confirmation dialog shows how many rows will move and where.

## 2.15.1 - 2026-12-27

### Fixes

- After an Agent Tower update, a conversation page no longer comes up empty if its history arrives while the page is still opening.

## 2.15.0 - 2026-12-27

### New

- For Claude Code, Codex, OpenCode and Antigravity, new conversations start with the model and effort set for that agent, or the last-used values where the settings are empty. **Set as default for new conversations**, the last item in the model menu, saves both current values to the agent's settings.

### Changes

- In the **Conversations** sidebar, an archived conversation stays in **Archived sessions** when it receives a message or runs again. **Unarchive** moves it back to **Ungrouped**.
- On update, Agent Tower uses the value of `agentTower.chat.model` to set the default model for new conversations with the agent named in that value, then removes the old setting.

## 2.14.3 - 2026-12-26

### Changes

- On OpenCode pages, `agentTower.chat.opencode.askPermissions` is now off by default, as in OpenCode's own app. Your OpenCode permission rules govern file edits, commands, web fetches, and reads or writes outside the project. Without those rules, OpenCode runs these actions without asking and prompts only before reading `.env` files.
- On OpenCode pages, messages waiting behind a turn stay queued when you stop it with Esc or the stop button, as in OpenCode's own app. They go first, in order, when you send your next message.
- On a supervisor's request, a conversation's tab now opens in the VS Code window whose workspace holds the conversation's folder most closely.
- On Claude Code, OpenCode and Antigravity pages, the mode button under the message box is only as wide as its label, as in the Claude Code panel.
- Long Claude Code conversations open faster because Agent Tower no longer reads the transcript once for each `claude --bg` session started by another conversation.

### Fixes

- On OpenCode pages, the turn's error says when OpenCode loses its connection to its own server, without the **Model unavailable** label. Agent Tower restarts OpenCode once no turn is running.
- On OpenCode pages, each message is limited to 7 MB of text, files and images combined. The page refuses a file that would go over the limit and shows why; if the message is still too large, it stays in the message box.
- On OpenCode pages, keyboard focus stays in a file you open from `/instructions`, `/skills` or `/mcp` instead of sometimes going back to the conversation.
- When a supervisor asks for a conversation's tab and no VS Code window opens it, the answer to the supervisor now says that no tab opened and why.
- In a long Claude Code conversation, the **Agent map** keeps listing `claude --bg` sessions started long ago while they run, also after the conversation is opened again.
- Renewing the Amazon Bedrock API key now restarts OpenCode even when the new key is as long as the old one.

## 2.14.2 - 2026-12-26

### Fixes

- A conversation page reloads the full history from the agent if the background process cannot read the log, if no log was written, or if the history fails to load when the conversation opens.

## 2.14.1 - 2026-12-26

### Fixes

- The full history now appears when you open a conversation during the new background process's takeover after an update. Since Agent Tower 2.0.0, cleanup at the end of the takeover could delete the conversation's log and leave the page empty. That cleanup now keeps every log a background process is still writing.
- Agent Tower now accepts a supervisor's request to start a conversation in a new Git worktree, with or without a base. Claude Code and Antigravity supervisors use `steward-relay.js --open … --worktree <name>`; Codex and OpenCode supervisors use `supervise_open` with `worktree`. Agent Tower previously refused the request, saying the supervisor had not confirmed the call.
- After creating a scheduled task, a conversation no longer asks whether you approved it. Agent Tower's reply and instructions tell the conversation to check its task list, which now shows whether you approved each task.

## 2.14.0 - 2026-12-26

### New

- In the **Conversations** sidebar, right-click a running conversation's row and choose **Stop...** to open a dialog that lists what stops and what keeps running before you confirm. For Claude Code, stopping ends the turn, background commands, Monitors and background sub-agents, then the conversation's `claude` process; for Codex, OpenCode and Antigravity, it ends the turn and any background work the agent can stop on its own, while the program shared by other conversations keeps running. Work started outside the agent's program keeps running, including detached commands, `claude -p` workers and `claude --bg` sessions. If messages you sent during the turn are still waiting, the dialog lists them and lets you choose **Stop and Keep Messages** (the default) or **Stop and Discard Messages**.

### Fixes

- When Antigravity or OpenCode is not running, Agent Tower's background process logs a failure to list its conversations only once. Previously, the same log line could appear about every 20 seconds.

## 2.13.3 - 2026-12-26

### Fixes

- Each Codex supervisor receives one notice when Codex asks you to trust Agent Tower's hooks again, regardless of how many VS Code windows are open.

## 2.13.2 - 2026-12-26

### Fixes

- After an update, Agent Tower's old background process hands over the conversation and exits even when the current turn runs in a process started outside the conversation. Previously, if another tool kept that process running, the old background process never exited and blocked the handover. The new background process follows the still-running process. Agent Tower reports any messages still waiting for that turn as not delivered.
- Listing conversations for the first time after an Agent Tower update no longer stalls the VS Code window or delays message delivery for several seconds.
- When a supervisor's relayed message or a message from another conversation reaches a Claude Code conversation whose turn is running in another Claude Code process, the sender sees that delivery failed because the other process must release the conversation first. This matches the notice on the direct background route; messages sent through a VS Code window or a newer background process during an update used to be reported as delivered.

## 2.13.1 - 2026-12-26

### Changes

- When a supervisor sends a message to a conversation it leads, the background process restarts the conversation's program if it has stopped. No tab opens, and the conversation receives the message. For archived conversations, temporary conversations with closed tabs, and conversations open in another program, the supervisor's reply explains why the program stays stopped. The supervisor decides on its own whether to reopen a conversation it leads; for a conversation outside its list, you have to name it.

### Fixes

- On Windows, Agent Tower treats a folder's short name (such as `RUNNER~1`) and its long name as the same folder. A supervisor that asks for a tab finds the VS Code window for that folder, and the folder list for a new scheduled task shows it once.
- On a conversation page, a turn could still appear to be running if it ended while the VS Code window was disconnected from Agent Tower's unresponsive background process. The page now shows missed replies and the turn's current status when the window reconnects.
- Agent Tower's background process now rereads `~/.claude.json` only after the file changes. It used to read the whole file, which can be several megabytes, each time it checked whether Claude Code trusts a folder. Those reads no longer make the VS Code window sluggish or delay messages when several conversations write output at once.
- When Antigravity is not installed, Agent Tower's background process logs that only once.

## 2.13.0 - 2026-12-25

### New

- A supervisor can start a conversation in any folder on this machine with `steward-relay.js --open` or `supervise_open`. Agent Tower's background process runs it without a tab even when no VS Code window is open. If the supervisor requests a tab with `--tab` or `--show`, or with the tool's `tab` or `show` parameter, the conversation starts only if the requested folder is the first folder of a VS Code window.

### Changes

- When a temporary conversation opened by a supervisor has finished its last turn and has no open tab, the background process starts a grace period. It deletes the conversation once the grace period in `agentTower.temporaryConversations.deleteAfterMinutes` has passed (10 minutes by default). A new message or turn cancels the pending deletion. If the conversation already has no tab, `--close` starts the grace period immediately without asking you.
- A supervisor opens a temporary conversation for a one-off task without asking you. For an ordinary conversation, it asks whether you want to start it and whether you want a tab.
- A conversation cannot join a supervisor's list while 100 on the list are active. A conversation already on the list stays there when it becomes active again. This behavior is described in the tooltip on the active count in the **Supervisor** panel, the handbook and the supervisor skill.
- A running supervisor gets a notice when Agent Tower updates its skill, with the path of the skill file; a Claude Code supervisor uses its Read tool for it, because its Skill tool returns the copy it loaded before. After context compaction, Agent Tower reminds a Claude Code or Codex supervisor to reread the file if its loaded copy is older than the installed skill. If an OpenCode or Codex supervisor's plugin process is older than the installed version, Agent Tower warns the supervisor that its tools may lack parameters and its conversation process needs a restart.
- A Codex supervisor gets a notice directly from Agent Tower when Codex waits for you to trust Agent Tower's hooks again, for example after an upgrade. The notice says the supervisor's list will not arrive and its skill may have changed. It tells the supervisor to ask you to trust the hooks.
- When a lead's message starts a turn in a conversation it leads, the lead gets a `finished its turn` notice at the end. This applies to messages sent through Agent Tower or `SendMessage`, as well as relayed messages.
- The background process places a supervisor's suggested answer in the window showing the supervisor. If there is no such window, it uses the conversation's window when available and another window otherwise. The supervisor's reply says where the suggestion went.
- A supervisor cannot take or drop a conversation by title if more than one matches. The refusal lists the key and folder of each match. When its list is full, the supervisor asks you to untick a conversation in the **Supervisor** panel or wait until one is no longer active. On Windows, an Antigravity supervisor gets a notice each turn naming the Node program to use for its scripts.
- The supervisor skill for Claude Code, Codex, OpenCode and Antigravity now matches the scripts' short form for an unchanged list, lead and observer lines, notice to a new lead, and wait time for each request.
- The background process stops a conversation's program after 30 minutes with no window showing it and nothing pending. To deliver a message from another conversation, it starts the program again without opening a tab. Exceptions are archived conversations, temporary conversations whose tabs have closed, messages that Claude Code's `crossSessionInbound` setting refuses or holds, and Claude Code conversations open in another program such as a terminal. In those cases, the sender is told why the message cannot be delivered.

### Fixes

- In the conversation list, an OpenCode conversation held by the background process used to show as closed as soon as the list appeared. It now counts as open and stays out of **Recently closed**, as Claude Code and Codex conversations do.
- If the first message fails after a supervisor starts a conversation, the reply confirms that the conversation opened and gives its key. The supervisor uses the key to resume the conversation. If nothing accepts an `--open` request, the reply says so and tells the supervisor what would handle the request.
- A supervisor's list tells the supervisor when it gains or loses the lead of a conversation, even when the list omits that row. Under **New conversations**, Codex, OpenCode and Antigravity supervisors now get the plan summary and folder for each conversation, as Claude Code supervisors do. Both the list and the **Supervisor** panel count a Claude Code conversation whose process has exited as active for one hour after its last message.
- When you ask a supervisor to move or rename a conversation, its reply includes the time and your words from the message it acted on.
- A Codex conversation started without wake-up support omits `set_wakeup` from its tools and gives the reason if a caller tries to use it. Previously, the tool reported that it had set a wake-up that never arrived.
- OpenCode handoff and wait-for-you reports end with a closing line so the supervisor can tell where the text you typed begins. When a supervisor reads a Codex, OpenCode or Antigravity conversation with `--said`, the output includes messages received during the current turn so the supervisor does not send them again.
- `steward-relay.js --model <key> --effort <effort>` changes only the effort when a supervisor runs it with no model in Windows PowerShell. Previously, PowerShell 5.1 dropped the empty model argument and the script returned its usage.
- On Windows, deleting a conversation removes its Git worktrees and their local branches even when the temporary folder's path uses a short name such as `RUNNER~1`. Agent Tower previously missed these worktrees because Git lists them by their long names.

## 2.12.0 - 2026-12-25

### New

- On OpenCode pages, new conversations start with the model you last picked across those pages, whether you used the model menu, a **Recent models** row, the picker before the first message, or **Choose Model for New Conversations**. A new conversation uses the effort you last picked for that model, and switching back to a model restores its last effort. Previously, only the last two choices set the model for new conversations, and neither saved the effort.
- On Claude Code pages, picking an effort other than **Max** sets the default effort for new conversations that use that model. Agent Tower saves it in the same settings Claude Code's own panel uses. With `agentTower.chat.rememberEffortPerConversation` on (the default), each conversation reopens with its own effort.

### Changes

- On chat pages, picking a model updates `agentTower.chat.model` in its current scope (user or workspace) if the setting already names a model for the same agent. For Claude Code and Codex, **Choose Model for New Conversations** also sets `model` in Claude Code's `settings.json` or Codex's `config.toml`. For OpenCode, it saves the choice to the **Recent models** list.
- On Claude Code pages, hovering over the context ring shows `Click to see what fills the context. You can compact from there.`; only the first sentence appears when the conversation cannot be compacted. The ring's percentage and the first line of the hover both use the auto-compact point, as Claude Code's panel does. Until the context window is known, hovering over the empty ring shows the number of tokens in context.
- On OpenCode pages, a retry after a rate limit shows the provider's message, as it does in the terminal interface. **Server overloaded** appears only for a 529 response.

### Fixes

- On Claude Code pages, reopening a conversation could show 266% context usage because the page assumed a 200k window for a 1M-token model such as `global.anthropic.claude-opus-5-5[1m]`. The page now uses the window Claude Code reports, or 1M for a model marked `[1m]`, and shows no percentage while the window is unknown.
- On Claude Code pages, if context usage does not load within 40 seconds, the hover shows a timeout message in place of **Loading context usage…**. Hover again to retry. If Agent Tower's background process hands over to a newer one, any pending context usage request ends immediately.
- On OpenCode and Antigravity pages, account usage and spend limits appear as notices that offer **Switch model**. Previously, the page showed **Model unavailable** and offered **Try again**. These limits include Anthropic's monthly spend limit, OpenAI's quota, ChatGPT and OpenCode Go limits, free or workspace limits, and a model's spend limit. Claude Code pages use notices without **Try again** for Claude subscription limits such as `You've hit your limit`.
- On OpenCode pages, a sign-in failure shows the provider's message instead of just `provider authentication required`, and **Model not enabled** appears when you lack access to the model. **Switch model** replaces **Try again** for OpenAI's `The model does not exist` on OpenCode pages and for Bedrock's `on-demand throughput isn't supported` on both OpenCode and Claude Code pages.
- On Claude Code pages, Agent Tower takes over a conversation after an update when it can, even if the previous version's background process started `claude`. Otherwise, messages wait on the page below the process name, and **Switch now** stops that process. Supervisors and other conversations now get a report that the message was not sent; previously, Agent Tower reported that it had sent the message while it was waiting.
- On OpenCode pages, a new conversation keeps the model you picked even if the window reloads before you send the first message.
- On Codex pages, a new conversation uses the model in `config.toml` even after another window, Codex's own panel, or the `codex` command changes the model in that file.
- On Claude Code pages, messages no longer wait many minutes when a new background process takes over from one running the same version of Agent Tower. Each conversation moves immediately with its `claude` process still running. It can move mid-turn or with background work still running, without waiting for an answer to a pending permission request or question. The old process exits after the last conversation moves, and Agent Tower removes leftover folders from stopped background processes.

## 2.11.1 - 2026-12-25

### Changes

- The daily tip now also covers features added in 2.3.0 to 2.11.0, such as the **Scheduled** filter, the **Table** view of **Agent map** and the **Agent Files** view; there are 47 tips in all.

### Fixes

- The daily tip about **Agent map** says to open it from the background pill under the message box. It used to point to the button after **Focus**, which 2.9.2 removed.
- On OpenCode and Antigravity pages, Bedrock's rate-limit errors, such as `Too many tokens, please wait before trying again.`, were shown as **Conversation too long for this model**. They now show as **Throttled**.
- After an update with **Restart Extensions**, VS Code shows the views and menus of the earlier version until the window reloads. Agent Tower now says when a view is missing and offers **Reload Window**.

## 2.11.0 - 2026-12-25

### New

- In the activity bar, the library icon (a row of books) opens **Agent Tower - Agent Files**, where you can browse the skills, rules, agents, commands and prompts your agents read. When you open the view or select **Refresh**, it reads the folders listed in `docs/agent-files.md` and groups them under **User** for your home folder, **Workspace** for each workspace folder, and **Plugins** for installed plugins. **New Skill** makes a skill folder with a `SKILL.md`, and **New Rule** makes a rule file. Outside **Plugins**, you can use **Rename...** and **Delete**; opening an item under **Plugins** warns you that a plugin update overwrites it.

### Changes

- On its chat pages and in its background process, Agent Tower delivers messages from other conversations directly, even in Claude Code's **Bypass permissions** mode, in Codex's **Full access** mode or when OpenCode runs tools without asking. These messages skip the message box and still start with `Message from "<title>" (<key>), not from the user:`. The sender gets the message back with a reason only when the receiving Claude Code conversation has `crossSessionInbound` set to `"hold"` or is waiting for you to trust its folder.
- In Claude Code conversations, the **Mode** menu always lists **Bypass permissions** in red; the option used to appear only when `agentTower.chat.claude.allowDangerouslySkipPermissions` was on, but that setting is gone and any saved value has no effect. If the conversation has never used **Bypass permissions**, Shift+Tab skips it and choosing it from the menu shows the warning "Enter Bypass permissions?": the conversation will run every command without asking, including editing or deleting files, running scripts and accessing the internet, and will carry out requests from other conversations. Once the conversation has used **Bypass permissions**, both the menu and Shift+Tab switch to it without the warning, including when the conversation starts in that mode through `agentTower.chat.claude.initialPermissionMode` or Claude Code's `permissions.defaultMode`, reopens in that mode, or is copied from a conversation in that mode.

### Fixes

- When Agent Tower cannot write VS Code's `service-worker.js` to raise the request limit, its notice tells macOS users to turn on **Terminal** in **System Settings** > **Privacy & Security** > **App Management**, then run the command in **Terminal**. Without that permission, macOS returns `Operation not permitted` even with `sudo`. On Windows, the notice tells you to run the command in **PowerShell** opened with **Run as administrator**. In a local desktop window, **Change It in an Editor** now tells you to choose **Retry as Sudo** on macOS and Linux or **Retry as Admin** on Windows; on macOS, this works without App Management permission because VS Code writes the file itself. VS Code cannot use your password from a remote window to retry a save on your local computer, so the notice offers only **Copy the command** there. For read-only snap installations of VS Code, Agent Tower skips the notice and writes only a line to its output channel.
- The day's tip on a new conversation's page now fits in two lines in a 260px-wide sidebar: 12 tips (11 in English and one in Simplified Chinese) that took three lines are shorter.
- **Developer: Reload Webviews** no longer leaves a Codex conversation on `Opening… Drawing the conversation` when its first message was sent from a new conversation's page in a chat tab or the **Agent Tower Chat** sidebar view.

## 2.10.0 - 2026-12-25

### New

- When a Codex channel names no program, Agent Tower searches Codex's VS Code extension, then `PATH`, then the installers' folders for `codex`; on macOS and Windows, it now tries OpenAI's ChatGPT desktop app last. On macOS, Agent Tower checks `ChatGPT.app` before `Codex.app` (the app's earlier name) and checks `/Applications` before `~/Applications` for each. On Windows, each time Agent Tower starts Codex from the desktop app, it runs `codex.exe` from the most recently changed folder under `%LOCALAPPDATA%\OpenAI\Codex\bin` to pick up app updates. In **Agent Tower: Show Status**, the `Codex program` line now lists the installers' folders when Agent Tower cannot find `codex`; on macOS and Windows, it also lists the desktop app, as does the missing-Codex message, or says `in the ChatGPT desktop app` when Agent Tower finds `codex` there.

### Changes

- On Claude Code pages, Agent Tower remembers the first permission mode shown for each conversation. The page shows the saved mode as soon as you reopen the conversation, and Agent Tower starts Claude Code in that mode with `--permission-mode`, even if you have since changed `permissions.defaultMode`.

### Fixes

- When you reopen a Claude Code conversation, the buttons under the message box stay in place. Until Claude Code reports its effort, the model button shows the effort text it last displayed for that model.
- In an open OpenCode conversation, Agent Tower keeps only the newest 2000 tool calls. Each call retains its full input while it runs and drops inputs longer than 2000 characters when it finishes. Previously, every call and its full input stayed in memory until the conversation closed.

## 2.9.3 - 2026-12-24

### Changes

- On the plan bar above the message box, the bubble with the arrow-out-of-a-box icon counts work plan rows waiting for another conversation. The bubble now uses the solid doing bubble's blue for its outline, icon and count, with no fill.

## 2.9.2 - 2026-12-24

### Changes

- On Claude Code, Codex and OpenCode chat pages, the **Show the agent map** button after **Focus** is gone. The background pill under the message box opens the **Agent map**. Clicking it again or choosing **Back to conversation** returns you to the conversation. Esc does the same only when the message box does not have focus.

## 2.9.1 - 2026-12-24

### Changes

- On Claude Code, Codex and OpenCode chat pages, an open tab keeps roughly the last 600 conversation rows plus any rows you bring back with **Show older messages**; closing and reopening the tab or reloading the window resets the count. At 100 rows over the limit, the tab moves the oldest whole turns behind **Show older messages** at the top, until it is back within the limit; on Codex pages, scrolling near the top brings those turns back. The row you are reading stays in place: the page waits if you have scrolled up to a turn it would hide, and it keeps a turn visible while the turn or one of its subagents is running or while the turn waits for your answer. A bookmarked reply stays in **Bookmarks** when the page hides it, and both **Show in session** and **Remove bookmark** bring it back first.
- On Claude Code and OpenCode pages, the status line (`Working` by default) stays above queued messages while a turn runs. Each message you queue appears at the end of the queue, between the status line and the message box, as in the **Claude Code** panel.

### Fixes

- Closing a temporary conversation's tab just after sending its first message could delete the conversation, its running program and its reply if the conversation list had not yet picked up the message. When the list may be out of date, Agent Tower waits for it to refresh after you close the tab. A message in the list triggers a notification and a countdown to deletion (10 minutes by default) measured from when you closed the tab. Agent Tower deletes a conversation that has never had a message immediately without a notification.
- In the **Agent Tower Chat** view in the sidebar, switching conversations could leave `Opening…` on screen indefinitely if VS Code did not display the new page. If a page has not received its conversation 3 seconds after requesting it, Agent Tower rebuilds the page, up to twice.
- In the same view, the previous conversation's page stays on screen while the next page loads. The previous page saves its draft, including anything you type in the last 300 ms before switching, to its own conversation and sends messages only there. Pressing Enter leaves your text, pictures, files and selections in the message box until the conversation accepts the message. After 3 seconds without a response, you can press Enter again without sending the message twice.
- When conversations send each other messages, each agent accepts messages only for its own conversations. If the receiver key (such as `claude-code:<id>`, `codex:<id>` or `opencode:<id>`) names a different agent than the window lists for that conversation, Agent Tower refuses the message and tells the sender which key the window lists. Previously, Agent Tower's OpenCode side could apply OpenCode's settings and submit a message addressed to a Claude Code or Codex conversation with an `opencode:` key, even when the receiver skipped permission prompts or was set to hold incoming messages in its input box. The wrong key also started a separate count for the same pair of conversations, letting the sender bypass `agentTower.messages.maxPerTenMinutes`.

## 2.9.0 - 2026-12-24

### New

- In the **Supervisor** panel, a conversation's row shows two stacked sheets beside the eye icon, with a number showing how many other conversations active in the past hour have changes that overlap its own. The count includes all current overlaps, even those a supervisor notice has already reported. The dependency graph and the **Agent map** show the same mark as a badge at the bottom right of the conversation's card. Hover over the mark or badge to see each conversation, the files that overlap, and whether it works on another branch or in the same working tree, where edits and commits can pick up each other's changes.
- Claude Code and Antigravity supervisors can start a conversation in its own new Git worktree with `steward-relay.js --open <folder> --worktree <name> [--base <ref>]`; Codex and OpenCode supervisors can use the `worktree` and optional `base` parameters of `supervise_open`. In a VS Code window whose first folder can be any working tree of the repository of `<folder>`, Agent Tower starts the conversation in `.claude/worktrees/<name>`, which it creates in the repository's main work tree on a new branch `<name>` from the given ref or, by default, the folder's `HEAD`. If the repository does not already ignore `.claude/worktrees/`, Agent Tower adds `**/.claude/worktrees/` to `.git/info/exclude`, as Claude Code does for its own worktrees. Agent Tower registers the worktree as the conversation's own, so deleting the conversation offers to remove the worktree and its branch. If the conversation fails to start, Agent Tower removes the worktree.

### Fixes

- In Agent Tower's background process, a conversation that never reports what it is waiting for (for example, because its program never starts) now closes once no window has shown it for 30 minutes and none of its background commands or subagents are running. The same rule already applies to conversations that report an empty list; those that never reported a list used to stay open until the background process stopped.
- Agent Tower's background process keeps only the newest events from each conversation in memory, up to 1 MiB per conversation. The process reads older events from the conversation's journal on disk as needed.
- In Claude Code conversations, Agent Tower frees the conversation object once its tab is closed or the background process closes the conversation, provided its Claude Code program has also exited. Previously the object stayed in memory until the window or background process ended. Reopening the conversation rebuilds it from its transcript.
- On Codex pages, `/persistent` uses the new model as soon as you change models. Before the fix, `/persistent` followed the previous model until Agent Tower refreshed Persistent mode's model list, so it could show the list unnecessarily or skip it when needed.
- In the **Agent Tower Chat** view in the sidebar, your first message's row stays in place when you send it from the view's page for a new Codex conversation. Previously the row disappeared and reappeared as the new conversation took over the page.
- On Linux, when a process stops answering and Agent Tower's time limit for reading its details expires, lookups on the window's own thread now skip that process. This avoids a second read when looking up a Claude Code conversation's program or terminal, or Codex's background process.

## 2.8.1 - 2026-12-24

### Fixes

- After an Agent Tower update on a busy machine, a VS Code window running the new version could miss a note from a window still running the older version saying that it was behind, leaving the background process that runs conversations on the older version. The new window now sees the note regardless of when the older window writes it, and the background process switches to the new version.
- When the new background process takes over conversations still running in the older process after an update, it reads their histories from the older process. A very long history could break the connection between the two processes on each reconnect and leave the conversation without its earlier messages until the older process exited. After a reconnect, the new process reads one history at a time, and each conversation shows its full history.
- In an OpenCode conversation, if the background process and OpenCode both stopped unexpectedly while a turn waited for permission, the replacement background process could resend the user's message to a new OpenCode process, which asked for the same permission again. The window now receives confirmation that OpenCode accepted the message before anything else from that turn.

## 2.8.0 - 2026-12-24

### New

- Codex and OpenCode supervisors can now use their `supervise_*` tools to do what Claude Code and Antigravity supervisors already could: start a conversation, open a conversation with no open tab, close its tab, archive it, move it to another supervisor, or suggest an answer in the **Answer** view. Any supervisor can start a conversation with any of the four agents. It can name a starting model and optionally specify a thinking effort for that model. If the agent does not list the requested model or thinking effort where the conversation will start, Agent Tower refuses the request and shows what the agent offers.
- When two conversations in the same Git repository change the same files, the supervisor gets a notice listing those files. In a shared working tree, the notice lists files both conversations changed in the last hour. For separate worktrees, it lists files with edits from both branches that will meet at merge time. Later notices for the same two conversations list only newly shared files, and if the conversations have different supervisors, each gets a notice naming the other supervisor. The notice does not stop either conversation from editing.
- If a conversation ends a turn with an error, Agent Tower waits 2 minutes for another turn to start. If none starts and the conversation's work plan has a row in progress, the supervisor that leads it gets one notice for the failed turn. Errors include a model call that times out or is refused, expired credentials, or the agent's program exiting. If a message from the supervisor starts the failed turn, the supervisor's usual notice that the turn is done quotes the error instead, with no second notice.

### Changes

- On Claude Code pages, a running turn shows a separate line among its steps whenever Claude Code passes it a background command's completion, a monitor event, or a monitor's completion, as in the **Claude Code** panel. Each monitor event has its own line, with its text in a box below. The same lines appear when you reopen the conversation.

### Fixes

- In Claude Code conversations, forking and rewinding work with transcripts too large to read in one piece (larger than about 512 MiB) and use much less memory on long transcripts. Agent Tower writes the copied transcript under a temporary name and renames it when complete. A failed copy leaves nothing behind.
- When an OpenCode conversation runs in the background with no tab open, it receives a notice when a command it left running ends. Claude Code and Codex conversations already receive these notices.

## 2.7.0 - 2026-12-24

### New

- In the conversation deletion confirmation, if a registered worktree is on a local branch, you can select `branch <name>` below the worktree. The item is ticked by default if the default branch or its upstream already has the same content for every file the local branch changed since the two diverged. Squash merges and cherry-picks count. Otherwise, the item is unticked and shows why, for example `1 file differs from main`. The worktree is removed before the selected local branch is deleted. Remote branches are never deleted. When there is no confirmation list, as with a temporary conversation deleted when its countdown ends or the cleanup of old archived conversations, the local branch is deleted only if the item would be ticked by default.

### Changes

- In the **Conversations** sidebar, a coloured alarm clock appears before the conversation title when a scheduled task is set to send its prompt there. It replaces a small, thin outline in the text colour that was easy to miss among the row's other marks, matches the size of the agent's letter icon at the start of the row and looks the same in light and dark themes. **Session History** shows the same clock beside conversation titles.
- On Claude Code pages, the line joining a turn's tool calls and step dots matches the line in the **Claude Code** panel. When a reply comments on the next tool call in a single line, that part of the reply has its own step dot again. Between steps, the line continues through a notice that a background task has ended or through a message folded to one line, such as a subagent's report. The line uses a faint text colour, or the contrast border colour in a high contrast theme.
- In Focus view on a Claude Code page, a call counts as blocked whenever its row says **Blocked**, whether a hook, a settings rule, Don't ask mode or auto mode refuses it. A blocked, declined or stopped call puts the panel's warning dot on the folded line of its run of calls and on that run's **Collapse** row, unless another call in the run fails.

### Fixes

- In an open Claude Code conversation, Agent Tower now stops keeping each model call's token usage figures once the turn ends. Previously, it held those figures until the conversation closed.

## 2.6.0 - 2026-12-23

### New

- A supervisor conversation gets a notice when a conversation it leads works for 30 minutes in one turn without a change to its plan rows, their states or the status text in its brief. The notice gives the time work began on the turn and the time the plan last changed, and suggests reading the conversation's latest reply to see whether it is stuck. It repeats 1, 2 and 4 hours after the first one, and the fourth says it is the last. Notices stop when the plan changes, the conversation waits for you or the turn ends.

### Changes

- When a conversation marks a plan row done or dropped, its supervisor is told at the interval set by `agentTower.supervisors.noticeBatchMinutes`, together with whatever else changed in that time. Rows nested under another row are left out. Previously, closed rows waited for the next notice sent for another reason.
- Before a supervisor assigns work to a conversation it leads, it checks that the work fits the purpose described in that conversation's title and brief. Prior work on the same code is not enough. If the work does not fit, the supervisor suggests starting a new conversation and gives its folder and purpose.
- When you say you are leaving or going to sleep, the supervisor waits for work it can check with a background command. Instead of waking every few minutes, the supervisor conversation sets a 15- to 30-minute alarm to wake itself only when a plan row is waiting on a build or other work it cannot check.

### Fixes

- In the **Supervisor** panel, each conversation's title stays on one line, and a supervisor's gold icon stays beside its title. When space is tight, the panel shortens the state or latest notice first to keep the title wide enough to read. A title that still does not fit ends with an ellipsis and appears in full on hover. In a narrow panel, the **Lead it from here** button stays beside the state on the indented line under the title, and when a conversation has two processes running, their count and the **Stop the old process** button no longer run past the panel's edge.

## 2.5.1 - 2026-12-23

### Fixes

- In the **Scheduled tasks** view, the list updates whenever a task changes, and at least once a minute as the time since each task last ran and the time left to its next run change. When you click a button or link in the list, the list waits until you release the mouse button and handles the click before it redraws, and the keyboard focus stays on the same button or link of the same task.

## 2.5.0 - 2026-12-23

### New

- In a conversation's **Agent map**, items in both the **Graph** and **Table** views show their full title and details on hover, as do column headers. In the **Table** view, if a work plan row is waiting for your answer, hovering over one of its cells shows the conversation's question and when the wait began. Relative times and durations keep updating while the tooltip is open.
- In the dependency graph, hovering over any conversation card shows its full title, current state and latest message. The graph opens in its own editor tab from **Dependencies** in the **Agent map** and shows a conversation in the center with connected conversations around it. The **N more** box stands for the connected conversations the graph does not draw as cards and lists their titles on hover.

### Changes

- In a supervisor conversation, the supervisor checks that the plan and any changes you based your approval on still match what you saw before it acts on that approval or passes it to a conversation it leads. If anything it checks has changed, the supervisor tells you what changed and asks for approval again.

### Fixes

- In the **Supervisor** panel, the list of supervisor conversations and the conversations they lead waits until you release the mouse button to redraw. Previously, a redraw between mouse press and release could drop a checkbox or button click and move keyboard focus back to the page. A focused checkbox, menu or button now keeps focus when the list redraws.

## 2.4.1 - 2026-12-23

### Changes

- On chat pages, a circuit-board icon now marks the **Show the agent map** button just after **Focus**. **Graph** in the **Agent map** uses the same icon. **Dependencies** and the dependency graph's tab keep the hierarchy icon the chat-page button used before.

### Fixes

- In a conversation's **Agent map**, **Back to conversation**, the **Graph** and **Table** switch, and **Dependencies** stay halfway down the map's right edge when you change views. When you narrow the page, the buttons move into the map's top bar in both views.
- In the **Graph** view of a conversation's **Agent map**, lines connected to a card stay bright and the other lines dim only after the pointer rests on the card for a moment. Moving across cards and gaps no longer makes all the lines flicker. The lines return to full brightness when the pointer leaves the drawing.
- In the **Table** view of the **Agent map**, only cells and buttons that change are updated. Each work item's time since it started updates every second without replacing the row under the pointer or rebuilding the tables.
- In the dependency graph, new data triggers a redraw only for cards and lines that have changed. The drawing stays steady during updates, even where the pointer rests.
- In the **Conversations** sidebar, list updates no longer redraw unchanged rows or their buttons under the **New** bar. Their buttons keep the keyboard focus, and a click is no longer lost when the list changes partway through it.

## 2.4.0 - 2026-12-23

### New

- In a conversation's **Agent map**, a **Graph** and **Table** switch takes the place of **List** among the buttons halfway down the right edge. **Table** shows one table for each section of the map that has something in it. **Graph** brings back the drawing. Each conversation remembers the view you chose when you reopen its tab or reload the window.
- In the **Agent map** tables, each row shows the item's name, the details from its card's second line, its state and badges, and the count on its line in the drawing. **Under way** rows also show what each item waits on. **Subagents** and **Background tasks** show how long each item has run; **Subagents** also shows token counts, and **Background tasks** has a **PID** column and a **Started** column with the start time and, for tasks started on another day, the date. Tables wider than the view scroll sideways.
- At the right end of an **Agent map** table row, use **Open** for another conversation, **Stop agent** for a running subagent and **Stop** for running background work. When the conversation contains the call that started the item, **Show in conversation** closes the map and takes you to that call. In **Timers**, use **Remove** for a wake-up and **Pause** or **Resume** for a scheduled task; when **Pause** is greyed out, hover over it to see why the task can't be paused yet, for example if it needs your approval. **Show ended** adds ended items to their tables.

### Changes

- On Codex and OpenCode pages, the **Agent map** tables show what the conversation started. On OpenCode pages, click a scheduled task, a wake-up or a command left running detached to see the list beside the drawing or tables. In the Codex drawing, clicking the conversation's own card opens it.

### Fixes

- On all chat pages, **Focus view**, the subagent filter and the **Agent map** stay as you set them when you turn them on or off. Previously, your change could be undone a moment later.

## 2.3.2 - 2026-12-22

### Changes

- On Claude Code pages, completed narration between steps appears in reply type with a grey dot on the line joining the steps, like a tool call. Its text lines up with the tool call names. A running subagent's row appears at the end of the conversation if no folded line contains the call that started it.
- In the **Agent map**, a box for someone outside Agent Tower now reads "someone else" ("别人" in Chinese) instead of "someone" ("某个人"). Hovering over a box for a wait outside Agent Tower shows the number, title and note of each work plan row waiting on it.
- **Supervised by**, **Waiting on this**, **Messages**, **Manages** and **Waits on** in the **Agent map** list conversations without a cutoff. This also applies to running work and timers in **Started here** and to work plan rows doing work or waiting under the open conversation's card. The chips that counted hidden items are gone. A map larger than the page shrinks as needed to a minimum of 75% of its size. If it still extends beyond the page, you can scroll.

### Fixes

- On OpenCode pages, a file you select from the **instruction files** menu no longer reopens if you close its tab or all editors within a couple of seconds.

## 2.3.1 - 2026-12-22

### Changes

- In the **Conversation dependencies** tab, conversations appear in columns as in the **Agent map**, with this window's conversations in the middle. Moving outward, the left side shows their supervisors and then anyone waiting on them; the right side shows the conversations they manage and then the ones they wait on. A side with many cards uses two columns, with the second half a row lower so lines to its cards pass through gaps in the first column. Clicking **N more** below the right column shows the remaining conversations as cards in columns farther right.
- A supervisor line goes straight across the gap between two columns and crosses a waiting line once if avoiding it would take a long detour.

## 2.3.0 - 2026-12-22

### New

- In each editor's title bar, a hierarchy icon follows the **Agent Tower** and **Codex** buttons. It runs **Agent Tower: Show Conversation Dependencies**, which opens the dependency graph in an editor tab. The icon is hidden when `agentTower.chat.tabBarButton` is `off` or the workspace is untrusted.
- In a conversation's **Agent map**, **Back to conversation**, **List** and **Dependencies** form a vertical stack about halfway down the map's right edge. On pages narrower than 480px, the buttons move to the right end of the map's top bar. **Dependencies** opens the dependency graph with the conversation's card selected and centered. While the map is open, the **Agent map** button after **Focus** and the background pill under the message box look pressed.
- For Claude Code, Codex, OpenCode and Antigravity conversations, an alarm clock (⏰) marks a conversation that a scheduled task will send its prompt to. The clock comes before the title in the **Conversations** sidebar and starts the chat tab's title; in the bottom panel's **Conversations** view, it sits at the end of the row before the unread reply bell (🔔). Hovering over the clock shows `A scheduled task sends its prompt to this conversation`; the saved title does not include the clock. The clock updates as soon as you create, pause, resume or delete a task. Paused, expired and unapproved tasks do not count. Turning off either `agentTower.chat.scheduledTasks` or `agentTower.chat.runInBackground` hides all clocks.
- In the **Conversations** sidebar's filter menu, **Scheduled** follows **Pinned** and shows only conversations with the alarm clock.
- In the bottom panel's **Conversations** tab, select a conversation in the **Conversations** view to see what it registered in **Resources**. You can also choose one of its question or plan rows to see the same resources. Pressing Escape in the **Conversations** view clears the selection; with nothing selected, **Resources** lists the resources of the conversation in front. **Remove Now** and **Unregister** act on the conversation whose resources are shown.

### Changes

- In the **Conversations** sidebar, hovering over a conversation row shows a tooltip with one line for each count at the right of the row. Each line matches the tooltip for that count. The line for rows waiting on you says it also counts rows asked before you last wrote in the conversation. The status dot on a conversation's icon is 10px across, up from 8px.
- In the **Agent map**, when VS Code is in Chinese, the heading above the conversations a supervisor leads reads 监督 instead of 管着.

## 2.2.0 - 2026-12-22

### New

- **Try again** (**Retry** on Codex pages) now appears on a chat tab whose conversation didn't open, and after 10 seconds on one that is still opening. The tab also tries once more on its own when Agent Tower's background process comes back or another VS Code window lets go of the conversation. See [While a conversation opens](docs/chat.md#while-a-conversation-opens).
- There are 10 new daily tips, 34 in all, about features added since 2.0, such as the dependency graph, the **Agent map** and **Try again**.

### Changes

- **Sign In to an Agent** no longer opens a sign-in terminal for Antigravity when `agy` is already signed in on the channel. A notification with a **Sign In Again** button appears instead.

## 2.1.2 - 2026-12-22

### Fixes

- When Agent Tower can't find OpenCode, its log message now points to the **Download OpenCode** button above the **Conversations** list instead of a command the **Command Palette** no longer lists.

### Changes

- The extension no longer includes the Python versions of the work plan plugin's scripts, so the package has 154 fewer files and is about 0.8 MB smaller.

## 2.1.1 - 2026-12-22

### Fixes

- Long setting names in the notes above the **Conversations** list now move to the next line instead of being cut off in the middle of a word.
- After you reload the window with the side bar closed, the activity bar now shows how many conversations need you.
- In the **Conversations** list, the status or agent filter menu stays next to its button even if picking an item makes the scroll bar disappear.

### Changes

- VS Code's **Command Palette** now lists 33 Agent Tower commands, down from 94.
  - The **Command Palette** still lists commands for settings, model selection, agent installation, sign-in and logout, plus commands to start a conversation, open one or reopen the one you just closed. It also keeps **Show Status**, **Next Conversation** and **Previous Conversation**, which have no button, menu item or keybinding.
  - Most of the other 61 commands run from buttons, menu items, status bar entries or slash commands, and existing keybindings still work for all 61.
  - **Close the Sidebar's Conversation**, one of the 61, shows in the **Command Palette** only while the **Agent Tower Chat** view is narrower than 400 pixels, when its title bar has no close button.
  - [Commands](docs/settings.md#commands) lists where to find each command.

## 2.1.0 - 2026-12-22

### Fixes

- A scheduled task now shows the same title as the **Conversations** list as soon as you rename its conversation. You see the new title in the **Scheduled tasks** row, on the card above the message box when a task waits for your approval, in the approval dialog, in the edit form and in the new `Runs of "<task name>"` tab that **Show All Runs** opens.
  - Previously, the title updated the next time the **Scheduled tasks** view read the task list, up to 30 seconds later. A window without the conversation in its **Conversations** list kept showing the title from when you created the task.
  - Agent Tower stores the new title with the task so every window shows it. Because this isn't counted as a task edit, an edit form you already have open can still be saved.
- When Agent Tower's background process can't start or its connection drops, starting a new conversation no longer tells you the agent isn't installed. The **New** bar no longer greys out the agent or switches to OpenCode when `agentTower.chat.engine` is set to `auto`.
- On Windows, you can now start a new Claude Code conversation right after reloading the window without seeing `Claude Code is not installed.` or getting stuck.
- When Agent Tower's background process takes over Codex conversations after an update, turns now start in the order you requested them, whether the process takes a message back or it's still in Codex's queue.
- The handoff note now gives you a command that works in PowerShell when a supervisor leads an Antigravity conversation on Windows.
- On Windows, when the work plan tools are unavailable, the fallback command an Antigravity conversation uses now works in `cmd.exe`, Windows PowerShell and PowerShell 7.
- When Agent Tower can't reach its background process, the error now reads `The background process could not be reached: …` and gives the reason without showing a path on your machine. If the connection succeeds but the process doesn't reply, a new conversation no longer waits forever.
- On Windows, if you start VS Code from Git Bash, **Install Codex** no longer fails while unpacking Codex with `tar`.
- While a turn is running, replies now stay visible when you choose **Show older messages** or the page redraws its layout.
- On Codex pages, the time and `Thought` no longer run together when no model name follows the thought row.

### New

- You can see every run that Agent Tower keeps for a scheduled task in the `Runs of "<task name>"` editor tab. In **Scheduled tasks**, click **Show All Runs**, the clock button on the task's row.
  - Runs appear newest first, 50 per page. A new run appears at the top of the first page as soon as it starts. See [Manage scheduled tasks](docs/scheduled-tasks-manage.md#see-all-of-a-tasks-runs).
  - Agent Tower's background process now keeps every run. Once a run has ended and is no longer among the task's latest 200, the process moves it into a monthly file in `~/.agent-tower/schedules/tasks/<task id>.history/`. A task that runs every 5 minutes adds about 40 MB of history per year. Deleting the task deletes its history files. See [Where run records are kept](docs/scheduled-tasks-runs.md#where-run-records-are-kept).
  - If the Agent Tower 2.0.0 background process is running your tasks, it still deletes the runs that fall out of each task's latest 200.
- Agent Tower installs an agent that isn't on your machine. When it can't find Claude Code, Codex or the Antigravity CLI, its dialog's **Install <Agent>** runs the maker's install script in a VS Code terminal named `Install <Agent>`, where you can see what it does. For OpenCode, **Download OpenCode** downloads it from GitHub.
  - When the command ends, Agent Tower looks for the program again and goes on with what you started, such as the new conversation or the tab that couldn't open. Then Antigravity signs in, and OpenCode connects a model provider if it has none. If the command fails, the dialog shows its exit code and how to install the agent yourself. **How to Install** opens [Install the agents](docs/install-agents.md).
  - The same install starts from **Install** under a conversation's error, from a tab that can't open its conversation, from the note above the **Conversations** list and from **Agent Tower: Install an Agent…**, which lists the four agents and which are installed.
  - Agent Tower finds a `codex` that OpenAI's install script put in `~/.local/bin` or `%LOCALAPPDATA%\Programs\OpenAI\Codex\bin` without a restart of VS Code, and also looks in npm's global folder, `/opt/homebrew/bin` and `/usr/local/bin`.
- A scheduled task can now start a [temporary conversation](docs/scheduled-tasks-new-conversations.md#temporary-conversations) in the folder you choose and send it your prompt on each run. Claude Code, Codex and OpenCode support this choice; Antigravity can't start temporary conversations.
  - In the **New Scheduled Task** form, look under **Each time** at the end of the **Conversation** list. Choose **Start a new temporary conversation** beside **Start a new conversation**.
  - The conversation stays out of the **Conversations** list. Agent Tower deletes it after its turn ends, even if no VS Code window is open. `agentTower.temporaryConversations.deleteAfterMinutes` sets the delay (default: 10 minutes). Agent Tower keeps the conversation while its turn runs or waits for your approval or an answer.
  - In the **Scheduled tasks** tab, the run shows how long the conversation has left. After deletion, the run shows `The temporary conversation was deleted` and keeps its result and summary.
  - **Open Conversation** under the run opens the conversation in a tab. From then on, it works like a temporary conversation you started yourself. After you close it, choose **Keep** in the notice to make it an ordinary conversation.
- Each scheduled task's row in the **Scheduled tasks** tab and its card in the **Agent map** say how often it runs, such as `Every day at 09:00 · 0 9 * * *`. Hover over that text for the full schedule and its time zone.
  - A one-time task is deleted 3 days after it runs or is missed, with its run history. `agentTower.chat.scheduledTasksRemoveOneTimeAfterDays` sets the days, and `0` keeps one-time tasks until you delete them. Choosing **Run now** uses up a one-time task's scheduled run.
  - Use **Run While Closed** at the top of the tab to choose whether tasks run while VS Code is closed. The button replaces the line that showed whether tasks would run with VS Code closed.
- See which conversations wait on each other with **Agent Tower: Show Conversation Dependencies** or the button in the **Conversations** list's title bar. Each window has one graph tab. The conversations the window shows appear in the middle, surrounded by the conversations they connect to. **Show all** expands the **N more** box into cards for the remaining conversations.
  - Each dependency line shows how many work plan rows in one conversation are waiting on another; two red lines mean the conversations wait on each other.
  - **Supervisor links** shows or hides dashed lines between supervisors and the conversations they lead.
  - On a card, a yellow badge counts rows waiting on you, **?: n** counts rows waiting on an unnamed conversation, and the border shows whether the conversation is open in this window, in another window, in Agent Tower's background process, or not open.
  - Click a card to see the conversation's latest line, what it waits on and its sub-agents, or use **Open conversation** or **Show agent map**.
  - Drag cards to arrange them on an 8-pixel grid; a guide line appears when a card lines up with a nearby card, and a card dropped on another moves to the nearest free spot.
  - Cards you move keep their positions in the workspace after you close the tab or reload the window; **Reset layout** restores the automatic layout.
  - In the **Conversations** list, a yellow number shows how many work plan rows are waiting on you. For rows waiting on another conversation, **→n** gives the number in this conversation's plan; **←n** shows how many rows elsewhere are waiting on this conversation.
- On a chat page, open the conversation's **Agent map** from the background pill under the message box or the button after **Focus**. The map takes the place of the conversation, with the message box still below it. Return with **Back to conversation**, the same button, or Esc when you're outside the message box.
  - The map uses cards and lines across three columns, with conversations that supervise this one, wait on it or send it messages on the left.
  - The middle shows this conversation and its work plan rows that are in progress or waiting.
  - The right shows the sub-agents, background work and scheduled prompts this conversation started, the conversations it manages and what its rows wait on.
  - **List** at the top shows everything the conversation started, with **Stop** buttons; in a Claude Code conversation, `/tasks` and `/workflows` open the same list.
  - When you reopen a conversation tab or reload its window, the tab returns to whichever view you last used: the conversation or its map.
- Choose which agents appear when you start a conversation. `agentTower.sessions.newConversationAgents` has one check box per agent (`claude`, `codex`, `antigravity`, `opencode`), all on by default. Turning an agent off hides it from the **New** bar's agent menu in the **Conversations** sidebar, **New Conversation in This Group** in a group's menu, and the **Agent** list for a scheduled task that starts a new conversation.
  - If Agent Tower can't find an agent's program on your machine, it leaves that agent out of all three lists even if its box is checked. In 2.0.0, the **New** bar's menu showed it with a grey icon.
  - If you turn off the agent shown on the **New** bar or its program isn't installed, the bar switches to the first agent that's on and installed. The bar shows the original agent again once it's on and installed.
  - Agent Tower checks for installed agents when you return to the VS Code window, when VS Code's extensions change, and when you open any of the three lists. A newly installed agent can appear without a window reload. **Agent Tower: Install an Agent…** shows which agents are installed. See [Choose which agents are offered](docs/conversations.md#choose-which-agents-are-offered).

### Changes

- `agentTower.chat.scheduledNewConversations` is now on by default, so the **New Scheduled Task** form offers both **Start a new conversation** and **Start a new temporary conversation** under **Each time** without a settings change. Turning the setting off still stops tasks that use either choice from running.
- Each supervisor's list now holds up to 1000 conversations, and only active conversations count toward the limit of 100, whether you tick a row, the supervisor opens a conversation, or **New conversations** adds it. See [Conversation limits](docs/supervisor.md#conversation-limits).
  - A Claude Code, Codex, Antigravity or OpenCode conversation counts as active while it's open, at work, waiting for you, asking you a question in its plan or running background work it started. It also counts as active for an hour after joining the list or after its last activity.
  - When one more conversation joins a list of 1000, Agent Tower unticks the inactive conversation that has been idle longest to make room.
  - While some conversations on the list are inactive, the **Supervisor** heading shows `, <A> active` after the list count, and hovering over `<A> active` shows what counts as active.
  - At the start of each turn, the supervisor gets one line per active conversation on its list, up to 30 lines, and one sentence counting the others. That sentence names the command that prints the whole list, inactive conversations included: `steward-relay.js --list` for a Claude Code or Antigravity supervisor and `supervise_list` for a Codex or OpenCode one.
- In Claude Code, Codex, OpenCode and Antigravity conversations, the work plan plugin's hooks and scripts now run on the Node.js that comes with VS Code, so you no longer need to install Python 3 for them. Conversations already running when you update keep using their existing hooks, and Agent Tower removes the old Python files once those conversations have ended. The startup prompt to download Python and the **Download Python for Work Plans** and **Look for Python Again for Work Plans** commands are gone.

## 2.0.0 - 2026-12-20

### Fixes

- If Agent Tower's background process ends without handing over its conversations, its replacement takes over the Claude Code and Codex programs that are still running. Steps, replies and token counts the agents sent before the takeover appear once instead of twice, and a permission request you already answered is not asked again.
- If Agent Tower's background process stops responding for about 30 seconds, the next VS Code window that needs it starts another. The new process leaves conversations with the earlier process instead of reopening them with a second agent program. Each tab says its conversation is still open in the earlier process and shows the earlier process's process ID. The **End the Earlier Background Process** button below the message lets you end that process. After you confirm, the new process takes over the conversation. If the earlier process responds again, it hands over conversations one at a time and exits.
- As in Claude Code's own panel, **Jump to bottom** hides on all chat pages when the message box is less than 100px below the top of the log. A request shown over the message box counts as part of the box. In a short window the button no longer covers the last lines of the log or rises over the page's header, and the rail of buttons beside the scrollbar hides instead of covering the message box and its send button.
- On OpenCode pages, **Jump to bottom** stands 8px above a pending request or question; on Codex pages, above an approval or plan card.
- On all chat pages, a pending permission request or question (or, on Codex pages, an approval or plan card) stays just above the message box as the log scrolls. Queued messages, the status line of the running turn and new rows in the log appear above the request, as they do in Claude Code's own panel. Previously, the request's bottom edge covered the first queued message, and three queued messages on a narrow page could push the request under the page header.
- On all chat pages, two requests waiting for an answer no longer overlap. The later request used to cover the lower part of the earlier one on Claude Code pages, hiding the earlier request's **Expand** button if that request was folded.
- On Claude Code and OpenCode chat pages, a sentence's full stop stays with its word, and short file names such as `README.md` stay on one line. Even in reply paragraphs over 500 characters, words of 25 to 500 characters can wrap.
- A model can set a wake-up timer to continue its own conversation later without you. When the timer fires, it sends a prompt to that conversation. The prompt starts a turn, and no chat page pins that prompt over the top of the log.
- On narrow Codex pages, step rows no longer reserve space for an empty status, so more of the preceding text (such as **Update plan**) fits on the row. The line above each reply shows when it came. On the turn's last reply, it also shows how much of the context window is used, the cost and the model. The line wraps before a ` · ` separator. As in Codex's own panel, the **IDE context** label appears whenever it fits on the row below the message box, even in a box narrower than 325px, where it used to drop.
- On Codex pages, the rail's buttons beside the scrollbar have a border on every side and no longer look cut off.
- If another client changes the approval mode right after Codex accepts your choice, the Codex page shows the new mode.
- The **Conversations** sidebar reports that it can't read an agent's list only if three reads in a row fail and the rows it shows were read more than 3 minutes ago. Until then it keeps the rows it read last.
- In the **Conversations** sidebar, slow OpenCode reads no longer trigger the notice `OpenCode did not list its conversations in time`, which used to appear above the rows after 10 seconds. The **OpenCode** group displays any conversations previously listed for the same folders and refreshes the rows when the response arrives. Each row shows whether the conversation is running, waiting for an answer or open somewhere. Only titles and times can be one update behind.
- In a narrow **Conversations** sidebar, the agent's mark on a notice row stays beside the first line of its text.
- In the **Supervisor** panel, buttons now use VS Code's standard button border. Without it, buttons looked like plain text in two cases: secondary buttons in Dark Modern have no background color of their own, and high-contrast themes mark buttons only by their borders.
- On Windows, Agent Tower accepts messages to other conversations and a supervisor's requests when an agent sends them through PowerShell. It reads the command the same way PowerShell does and omits the line ending PowerShell adds to the message.
- On Windows, Agent Tower used to take about 10 seconds longer than on Linux or macOS to pick up each message between Claude Code, Codex or OpenCode conversations. If no VS Code window was open and the background process took a few seconds longer than usual to pick up a message, Agent Tower dropped it and told the sender it had not been sent. Agent Tower now picks up these messages as quickly as on Linux and macOS and still delivers them if the background process takes those extra seconds with no VS Code window open.
- The work plan tools `set_row` and `add_row` no longer offer an empty `waiting_on` value in OpenCode conversations or in Codex conversations that use a Gemini provider. Gemini models reject empty values.
- On Claude Code and Codex chat pages, you could see a connection error when opening a conversation or waiting for a reply if the background process had an incomplete copy of Agent Tower's files. Agent Tower now checks the copy against its file list and replaces it before startup if any files are missing.
- Uninstalling Agent Tower removes its work plan plugin from Claude Code and Codex when VS Code uses `--extensions-dir` or runs in portable mode. Previously, `claude plugin list` still showed `agent-work-plan@agent-tower` with the error `Marketplace agent-tower failed to load`.
- On Windows, a `CLAUDE.md` file you opened from Claude Code's **Memory** or **Instructions** could be replaced on disk by a new file. **Restart Claude** could overwrite the replacement with the editor's old text. It now leaves the replacement alone, as Claude Code's own panel does.
- If you opened the window's folder through a symbolic link or a Windows junction, a new Claude Code conversation showed a project name badge as if it belonged to another project. Agent Tower now recognizes the linked folder as the window's own: the badge is gone, **Review PR** appears after `/clear`, and the Up arrow recalls the same message history whether you open the folder through the link or by its real path.
- After a window reload, a restored chat tab you selected could open behind the other tabs and stay blank. It now opens in front.
- In a standard VS Code desktop installation on Windows, Agent Tower started a second copy of VS Code the first time in each session you tried to open a conversation already open in another window; the new copy opened an extra window on the same folder in front of the conversation. Later attempts brought the extra window to the front. Agent Tower now brings the conversation's window to the front without launching another copy when you select a row in the **Conversations** sidebar, open the conversation from **Find Conversation**, follow a link in a conversation, or choose **Show** on the notice that a supervisor opened the conversation's tab.
- Choosing **+** in the **Agent Tower Chat** view's title bar could open a conversation that ignored keystrokes until you clicked its page. The message box now has focus when the conversation opens.

### New

- Agent Tower now supports Google's Antigravity alongside Claude Code, Codex and OpenCode. Agent Tower runs Antigravity's command line program as `agy acp`, the program's Agent Client Protocol server. Antigravity conversations open on their own chat page, where a magenta icon with an **A** marks the agent. Sign in with a Google account or an API key; see [Antigravity](docs/antigravity.md).
  - Pick **Antigravity** on the **New** bar, or run **New Antigravity Conversation**. `agentTower.chat.engine` accepts `antigravity`. With `auto`, Agent Tower looks for the programs of Claude Code, Codex, Antigravity and OpenCode in that order.
  - With `agentTower.chat.antigravity.channels`, you can list ways to start `agy` and choose the program, arguments and environment variables (such as a Gemini API key) for each. Antigravity conversations use the first entry. On Windows, Agent Tower also finds `agy.exe` in `%LOCALAPPDATA%\agy\bin`, where Google's installer puts it.
  - Antigravity conversations keep a work plan, can supervise other conversations and can message them. Agent Tower installs its work plan plugin in Antigravity's plugins folder, and its token mode controls whether the plugin is on. **Interface features** turns it off. A plugin you turned off with `agy plugin disable` stays off when you change the token mode. Agent Tower removes the plugin when you uninstall Agent Tower.
  - `agentTower.chat.tellAntigravityYourTimeZone` applies only in the **Custom** token mode. When it's on, Agent Tower tells Antigravity's model your time zone if it differs from the time zone of the machine running `agy`. Turn it off to skip that note.
  - You can't rename, delete or rewind an Antigravity conversation, or make one temporary. If you ask an Antigravity supervisor for a temporary conversation, it doesn't start any conversation.
  - With an Antigravity conversation active, **Show MCP Servers** runs `agy mcp list` in the conversation's folder and shows its output. `agy mcp list` reports only the servers of `agy`'s global configuration. **Show MCP Servers** then lists MCP servers from enabled plugins reported by `agy plugin list --json` and from the workspace configuration at `.agents/mcp_config.json`. Skill search skips Antigravity conversations because `agy` loads its own skills.
- A scheduled task sends a prompt you write to one of your conversations once, hourly, daily, on weekdays, weekly or on a cron schedule. [Scheduled tasks](docs/scheduled-tasks.md) are on by default and appear in the bottom panel's **Scheduled tasks** tab.
  - Create a task with **New Task** in the **Scheduled tasks** tab or with **Agent Tower: New Scheduled Task**. **Agent Tower: Show Scheduled Tasks** opens the tab. **Agent Tower: Pause All Scheduled Tasks** pauses every task. `agentTower.chat.scheduledTasks` turns scheduled tasks off.
  - Agent Tower's background process runs the tasks. With **Run while VS Code is closed** and your permission, the system starts it when the machine starts on Linux and when you log in on macOS and Windows, so tasks run with no window open. On Linux and macOS it uses your login shell's environment. Tasks that send a prompt to an Antigravity conversation or start a new Antigravity conversation are the exception: they run only while a VS Code window is open.
  - The first time a task is set to run while VS Code is closed, Agent Tower asks before adding the system entry that starts its background process. If you answer **Only While VS Code Is Open**, tasks run only while a VS Code window is open.
  - A model can use scheduling tools to request a task that sends a prompt to its own conversation. The task waits until you choose **Approve**. `agentTower.chat.scheduleTools` turns these tools off in the **Custom** token mode.
  - A conversation's tasks are listed in its **Agent map**.
  - With `agentTower.chat.scheduledNewConversations` on, a task can start a new conversation each time it runs. Agent Tower keeps the conversations from each task's latest 20 runs and archives older ones.
- `agentTower.supervisors.noticeBatchMinutes` sets how long Agent Tower collects a supervisor's routine notices before sending them as one notice (0 to 60 minutes, default 10). `0` sends each change at once.
- The plan bar has a bubble with an arrow out of a box for the rows that wait for another conversation. Hover over it for a list that pairs each row with the conversation it needs. The clock bubble counts the other waiting rows.
- When Agent Tower can't find an agent's program, the **New** bar and its menu show that agent's letter in white on a grey square, and the icon's hover text says the agent is not installed.
  - Starting a conversation with that agent opens a dialog with the install command from the agent's makers. Choose **Copy Install Command** and run the command. You can also choose **Open Install Page** or, for OpenCode, **Download OpenCode**. After installation, choose **Installed, Check Again**. If Agent Tower finds the program, it starts the conversation.
- On a new conversation's page, the line under the agent's mark gives a daily tip about an Agent Tower feature and ends with a **Learn more** link to the handbook section on that feature. Each page shows the same tip that day. The tip follows VS Code's display language: English, Simplified Chinese or Traditional Chinese. `agentTower.chat.dailyTip` turns it off.

### Changes

- In letter icons, the rounded square fills the whole icon. Both the letter and the status dot are larger, and the dot sits on the square's top right corner. A supervisor's icon has a white letter with a gold outline and a gold frame around the square.
- The Marketplace icon's three blocks are larger, with less empty space around them. Agent Tower's mark, drawn from that icon, is larger too. It appears on Agent Tower's notices in chat pages and on a conversation's opening page when the agent isn't known yet.
- The **Agent Tower: Open** button on the editor title bar shows the Marketplace icon's figure scaled down, instead of a version redrawn on a pixel grid.
- An unread reply is marked with a bell: 🔔 after a chat tab's title and in the **Conversations** panel, and a bell icon in the **Conversations** sidebar, where it replaces the orange dot, and in the **Supervisor** panel and the **Agent map**, where it replaces the envelope.
- With `agentTower.chat.engine` set to `auto`, the **New** bar shows the first detected agent as soon as the window opens.
- The **Conversations** sidebar lists Claude Code conversations faster. Agent Tower watches the folder where Claude Code keeps its transcripts and rereads only changed transcripts. It keeps transcript data on disk so it doesn't have to reread every transcript when the background process or the VS Code window restarts.
- In each group of the **Conversations** sidebar, the conversations you have open in this window come first. Next come conversations open in another VS Code window, a terminal or another program, along with conversations their agents still run in the background. Conversations that aren't open anywhere come last.
- A turn started by a subagent's report counts as yours, just like a turn that begins when a background task ends. When the turn ends, you get the finished notification and the page chimes. If a subagent sends a message while it's still running, a turn started by that message still doesn't count as yours.
- **Show Status** shows the version and build id of the Agent Tower build that installed the work plan plugin for Claude Code, OpenCode and Codex. The **Agent Tower Chat** output channel names the same build.
- **Agent Tower: Restart Background Host** is now **Agent Tower: Restart Background Process**, and the docs, setting descriptions and messages all call it the background process. Keybindings bound to its command id, `agentTower.chat.restartBackgroundHost`, keep working.
- **Agent Tower: Sign In to Claude Code or Codex** is now **Agent Tower: Sign In to an Agent**, because it also signs in Antigravity. Keybindings bound to its command id, `agentTower.chat.signIn`, keep working.
- In 1.6.0, the earlier background process finished turns in progress and handed conversations over one at a time. Now, after you update Agent Tower and reload the window or restart VS Code, the new background process tells the earlier one to stop all conversations still running there.
  - This stops turns in progress and any commands or subagents left running in the background, and denies pending permission requests and questions in stopped turns.
  - The new process then reopens each conversation from its saved transcript, and its chat tab reloads with the whole conversation. Reopening a Codex conversation can take up to a minute.
  - Messages queued behind a stopped turn are sent once after the conversation reopens, and any message you send during the switch arrives exactly once. A Codex queue you paused before the update stays paused. To continue a stopped turn's work, send a new message.
- When you update from 1.6.0 to 2.0.0, a Codex conversation loses any messages that Agent Tower hasn't yet sent to Codex. Later updates carry them over.

## 1.6.0 - 2026-12-19

### Fixes

- On all chat pages, log rows no longer clip a button's hover fill or focus ring at their edge. A tip that overlaps a row is no longer cut off either.
- On Codex pages, the first button under a reply and the end of **Hook feedback** are no longer cut off. If automatic review declines a command, the page shows that command's whole shield icon.
- On all chat pages, a message from another conversation or a subagent that the log shows as one line is no longer pinned at the top of the log, where it covered your own message.
- On all chat pages, pressing `Up` in the message box right after Agent Tower saves your message history now brings back your latest messages. VS Code can briefly return the saved history without them, which happened most often on Windows.
- On Claude Code and OpenCode pages:
  - Long lists show their full item numbers.
  - The fill behind inline code stays visible when the code wraps.
- On Claude Code pages, a subagent's step dots are fully visible and line up with the subagent call's dot. They used to sit 4px to its left.
- On Codex pages, the **Dismiss** menu on a reply held for a safety check now shows its top border and corners. You can move through the menu with `Up`/`Down` or `Tab` and close it with `Esc`. The menu also closes when you click outside it or move focus away.
- On OpenCode pages, `/instructions`, `/skills` and `/mcp` open the selected file after the quick pick closes. Focus stays in the file's editor.
- Saving `AGENTS.md` in Codex settings now writes through a symbolic link and leaves the link in place. If the target file is missing, Agent Tower creates it.
- When two windows change skill settings concurrently in the same Codex home (`CODEX_HOME`), each applies its changes one skill at a time using the latest saved settings. Previously, one window could overwrite the other's settings and leave a skill permanently disabled.
- Agent Tower now accepts messages from external Claude Code conversations when the transcript contains the matching messaging tool call. These include terminal conversations and background sessions started in another folder. Agent Tower used to refuse their messages with `Claude Code found no record that this conversation asked to send this message`.
- If a Codex turn starts as one Agent Tower background process hands the conversation to another, the next process keeps the turn running and records that you started it. It used to mark the turn as started by the agent, or lose it. Messages queued in Codex by the earlier process stay listed under the same conversation.
- Changing Claude Code launch settings in one VS Code window no longer stops idle `claude` processes for conversations in another. Agent Tower checks each conversation against its own window's settings and leaves its process running if the configured program path is missing from disk.
- On Claude Code, Codex and OpenCode pages, once the log passes 200 rows, the page groups older rows into blocks of about 50 (at most 100). As you type in the message box, the page lays out and paints the blocks in view, skipping entire off-screen blocks it has already drawn. Rows stay ungrouped while a screen reader is on. **Find in session** still finds and reveals rows inside blocks, including calls folded in **Focus view** (see **New**).
- A Claude Code supervisor uses `steward-peek.py --said` to find when you asked it to rename a conversation, change a model or transfer conversations. The command now lists messages you typed into the supervisor conversation during a turn, whether in Claude Code's panel or in `claude` running in a terminal. Earlier versions missed those messages and could list a message from another conversation as yours.

### New

- Conversations can register files, folders and Git worktrees they create on this machine. When you delete a conversation, **Delete...** lists its registered items and scratch folder so you can choose which to remove.
  - In the **Conversations** panel, the **Resources** view has a row for each registered item, with **Remove Now** and **Unregister** buttons. The view is hidden while nothing is registered.
  - `agentTower.chat.resources` defaults to on and applies when `agentTower.tokenMode` is `Custom`. Resources are on under `All features` and off under `Essential features`.
- On Claude Code, Codex and OpenCode pages, `agentTower.chat.replyStreaming` controls when text appears during a reply:
  - `paragraphs` (default) matches the Claude Code panel. The first paragraph streams as the agent writes it, while each later paragraph appears after its closing blank line. Lists appear a few items at a time.
  - `lines` shows a line when it ends, or after a second if it is still being written.
  - With `asItArrives`, the page shows incoming text without waiting for a line or paragraph to end.
  - In `paragraphs` and `lines`, the rest of the text appears as soon as the agent stops writing it. It no longer waits for the next tool call's row.
- On Claude Code and OpenCode pages, **Focus view** folds all thoughts and tool calls between two replies into one row with one time line. The row shows the current step while the turn runs and uses the Claude Code panel's labels, including `N tool calls · N failed`, `Thinking…`, `Thought for Ns` and `N hidden steps`. Click the row to see the steps. Claude Code's narration, the model's words to you between steps, stays visible outside the fold.
- On a Codex page, the steps between replies share one line in **Focus view**, with the same wording as the Codex panel. Narration stays visible and splits the steps around it onto separate lines. While the model thinks, only the last thought's title is visible. A command on a line by itself includes its run time. Only the final reply of a turn has a time line above it.
- All chat pages use cards for Agent Tower notices, messages from other conversations and hand-offs. Cards appear both before and after delivery, including while the page or Codex has the item queued or the agent has it on hold. A notice's mark and title appear with a one-line description of what changed. Open the notice to follow the linked titles of the conversations it mentions. Each title appears with the conversation's letter and colour. Long notices show the first lines until you choose **Show all**. Cards for messages and hand-offs use the sending conversation's message style.
- Queued messages on all chat pages show the same pictures and chips as the sent message.
- On the sidebar home page, you can paste or drop pictures into your first message, add them with **+** or open **Sketch**, as on Codex's blank page. Files dragged from VS Code's **Explorer** are added the same way as files you pick. If the agent does not accept images, the conversation page shows the pictures from your first message and says they were not sent.
- On OpenCode pages:
  - **Rewind to before...** lets you rewind both the files and the conversation. With the conversation idle and the message box empty, press `Esc` twice within 800 ms to open **Rewind to before...**. You can also use `/rewind` under **Session** in the command menu. Searching for `/undo` or `/checkpoint` finds it too.
  - `/help` opens the **Slash commands** dialog.

### Changes

- Chat tabs, session list rows and the **New** bar's agent button and menu use letter icons, a letter in a square: `C` for Claude Code, `X` for Codex and `O` for OpenCode. Once the conversation has started, and whenever it is open in a tab, the square is filled with the agent's colour and the letter is white. Otherwise, as on the **New** bar, the square is outlined and the letter is in the agent's colour. A dot in a black ring at the top right is green while a turn or background work runs. When the conversation is waiting for you, the dot turns red in place of the old red square. The rows of the **Conversations** panel use the same icons, and the **Account & usage** blocks, the sidebar's notices and its other menus that list the agents show the outlined icon, as the **New** bar does.
- Supervisors no longer have a crown after their title. In their chat tabs, session list rows and **Supervisor** panel rows, the letter is gold (`#FFC83D`) edged in black instead of white or the agent's colour, and a gold frame surrounds the square.
- In the sidebar, a hollow stripe marks a conversation running in the background with no tab open. Its muted blue outline runs the full height of the row along the left edge.
- **Delete Group** now asks `Delete group "<name>"?` when the group holds conversations. Choose **Delete** to remove only the group and move its conversations to **Ungrouped**. An empty group is deleted at once.
- In the **Supervisor** panel, an unticked row's dot stays at full strength.
- When the **Supervisor** panel is 420px or narrower, a row's second line lines up with its title.
- The plan bar's supervisor label uses the lead supervisor's agent colour: orange for Claude Code, green for Codex and blue for OpenCode.
- On Claude Code, Codex and OpenCode pages, a reply's time line moves above the reply. **Copy** and **Bookmark** stay below the text.
- On Claude Code pages:
  - Pressing **Restart** in the **Plugins** dialog closes the dialog at once and stops a running turn the same way **Stop** does. You can also restart with messages in the queue; the restarted `claude` gets them in the order you sent them. **Restart** is still unavailable while background work runs.
  - **Report a problem** closes as soon as you send the report. If sending fails, a notification tells you and the dialog keeps your text for next time.
  - Disabled dialog buttons, the ring on a busy plugin and loading text in dialogs match the Claude Code panel's current look.
- Agent Tower skips the finished notification (`agentTower.notifications.finished`) in the following cases. The reply counts as unread even without the finished notification.
  - No VS Code window on this machine shows the conversation in a tab or in the **Agent Tower Chat** sidebar.
  - A supervisor manages the conversation.
  - The conversation is temporary.
  - A supervisor's message started the turn, and you typed nothing in it.
- Routine notices to a supervisor arrive in one batch at most every 10 minutes. Notices that a conversation needs your input or has a new plan question go straight to its supervisor, up to once a minute.
- Chat page notifications for the work plan Python download and the OpenCode download no longer start with `Agent Tower:`. The prefix is also gone from chat page notifications when the extensions Agent Tower replaces had different values for a setting or the page cannot find a supervisor. Notifications about the Codex context window, about an invalid message colour and about Codex work plans omit it too. Status bar lines keep it.
- When older and newer builds run on the same machine, windows from one build no longer overwrite the other build's copy of the work plan plugin. If another build keeps no record of the plugin, this build's Claude Code token mode stops switching it on and off, and a one-time notice names the windows running the other build.
- Agent Tower preserves session list records, **Recently closed** entries and `pairs.json` if they use a newer build's format. It used to read such a record as empty and overwrite it.
- If a window running an earlier build resends a message, it is delivered only once.
- A supervisor's records stay readable by builds back to 1.1.0.
- **Show Status**, the core's start line and the chat pages' activation line now show a build ID after the version.
- On Claude Code pages, some thinking blocks contain words the model writes to you between steps. Claude Code marks those words as narration. Narration streams into a thinking row. When the block ends, the narration replaces that row and uses the same text colour and size as a reply. As in the Claude Code panel, the reply's time line appears above the narration and `· summary` follows the narration in smaller grey text.
  - Narration has no `Thinking…` or `Thought for` label, **Copy response** button or bookmark button. You can't open or close it, even with `Ctrl+O`.
  - `/copy` skips narration. **Export session** writes it as one of the model's replies.
- At the right end of the status bar, a reply streaming item replaces the **Agent Tower** item. It shows a quotation mark icon followed by **By paragraphs**, **By lines** or **As it arrives** for the current value of `agentTower.chat.replyStreaming`. Click the item to run **Choose How Replies Stream**. All three values appear with their descriptions from the **Settings** editor. The value in use is marked **current**. Choosing a value saves it in your user settings. To bring the last-used chat tab to the front, click **Open** in the editor title bar.
- With resource registration off, new Claude Code and Codex conversations omit the `resources` skill. On Codex, those conversations also omit the `resources` tool. Registration is off under **Essential features** and **Interface features**, or when `agentTower.chat.resources` is off in **Custom** token mode.
  - Agent Tower adds a `[[skills.config]]` entry with `name = "agent-work-plan:resources"` and `enabled = false` to Codex's `config.toml`. The entry applies to every Codex session that uses that `CODEX_HOME`. Turning registration back on removes the entry.
  - To keep the skill off in every mode, add `agent-work-plan:resources` to `agentTower.chat.codex.disabledSkills`.

## 1.5.0 - 2026-12-19

### Fixes

- In Claude Code conversations, the **Agent map** lists the session-only scheduled prompts the next `claude` process takes up, including after a rewind. Agent Tower used to read only the last 8 MB of the transcript. It now follows the branch `claude` resumes from, reads it in full back to the last compaction and adds the prompts that compaction carried over. With Claude Code 2.1.351 or later, the map uses the list `claude` reports at startup.
- The **Agent map** clock no longer replaces a scheduled prompt card's hover text within a second. The card keeps text such as `Not delivered while no Claude Code process runs this conversation: its next process takes it up again.`
- On Claude Code pages:
  - Turns from Agent Tower and another program, such as Claude Code's panel, can split a transcript into two branches. When Agent Tower adds the other program's turn, it redraws the tab from the transcript so turns from the branch `claude` left behind disappear.
  - On a split transcript, **Fork Conversation** copies the branch `claude` resumes from instead of the branch with the newest record.
  - Starting a conversation with the chat sidebar's **+** or another sidebar entry resets the empty page's permission mode to the one set by `agentTower.chat.claude.initialPermissionMode`. If the setting is `last used`, the mode you picked on that page stays.
  - In the **Conversations** sidebar, **View details** in the Claude Code block of `Account & usage` opens the `Account and usage` dialog over the list instead of in a chat page.
- If your Codex cannot accept settings changes between turns, the page saves your model, effort, plan mode and approval mode along with your speed choice, which previously never reached Codex. It sends them with the next turn, even after Agent Tower's background process closes an idle conversation and you reopen it.
- Agent Tower reopens temporary OpenCode tabs that were open when VS Code closed but did not restore, as it does for Claude Code and Codex. The deletion countdown starts when you close the tab instead of about a minute after the window opens.
- If VS Code closes without saving its tabs, for example after a forced quit or shutdown, it can restore a closed conversation, even a deleted temporary one, as an empty `New conversation` tab in front. Agent Tower remembers the last 50 conversations it saw you close. When the window reopens, it closes any restored tabs for those conversations before reopening tabs VS Code left out. It ignores records of closed conversations that earlier versions of Agent Tower wrote and takes no action while `agentTower.chat.reopenDroppedTabs` is off.
- When a reply names a Claude Code or Codex conversation by its title in corner brackets, the title now links to the conversation even if only another project's VS Code window shows it.
- Chat pages keep their layout while opening and as replies arrive:
  - New Claude Code, OpenCode and Codex conversations in the chat sidebar reserve space for the header. It appears in place with the first message, avoiding a 28-pixel shift on Claude Code and OpenCode pages.
  - Reloading a webview or window, or reopening a conversation from a new tab's **Recent sessions**, could briefly show the message box before the buttons beneath it. The opening block now waits for the buttons, up to its time limit. This also prevents a frame or two without buttons when you send a message immediately on a new, empty page.
  - After a window reload, you now see the opening block once as the restored `New conversation` tab gives way to the titled conversation tab. Previously it appeared twice, with an empty editor in between.
  - When a Codex turn ends with a reply, the working line keeps its 24 pixels until the next row arrives, so a conversation scrolled to the end stays in place.
  - Streaming replies keep visible images and Mermaid diagrams in place without redrawing them for each new piece of text.
  - In long conversations, rows hidden on arrival and shown later off screen keep their own height. Scrolling to them no longer shifts the conversation by replacing a 40-pixel placeholder.
  - When VS Code is zoomed out, for example at zoom level -2, Claude Code and OpenCode pages no longer treat the mode name under the message box as cut off. Agent Tower's buttons, the context ring and the **/** button stay in their row instead of moving one by one onto the model's line and sometimes leaving `3 lines selected` on its own line.
  - When an image in a reply finishes loading, a conversation scrolled to the end stays at its end.
  - When a command's row grows just as it is first drawn, for example as a long command's output arrives, a conversation scrolled to the end no longer stops about 200 pixels above its end.
- On the Codex page, the card that lists a turn's edited files is no longer cut off at its right edge.
- Codex conversations from an older Codex keep their commands and file edits on Agent Tower's page after Codex's own panel opens them. A newer Codex rewrites the conversation's record when it resumes it, and Agent Tower used to skip every command and file edit in a rewritten turn.
- The chat sidebar's empty page no longer adds an empty `New conversation` row to the **Conversations** sidebar and to the supervisor's list of conversations. The conversation it prepares is listed once you send its first message.
- When a window lists conversations before Agent Tower's background process is ready, the list is read again as soon as the process answers, instead of up to a minute later, so Codex conversations no longer go missing from the **Conversations** sidebar in the meantime.

### New

- OpenCode conversations now support scheduled wake-ups and, on Linux, notices when detached commands end, as Claude Code and Codex conversations do.
  - With OpenCode 2, the model uses the work plan plugin's `set_wakeup` tool to set a prompt that repeats every 1 to 1440 minutes (5 by default). The **Agent map** shows when it's due. **Remove** or `clear_wakeup` cancels it. It expires seven days after the model sets it or when you delete the conversation.
  - When the conversation is idle, 10 seconds after a turn ends, Agent Tower sends the prompt marked `Scheduled wake-up` if a VS Code window shows the conversation in a chat tab or the chat sidebar. Otherwise, wake-ups pause; reopening the conversation sends one message for all missed intervals. Stopping a turn pauses wake-ups until another turn starts.
  - On Linux, Agent Tower sends a notice in a separate turn when a command left running with `nohup` or `setsid` ends while a window shows the conversation. Only commands named by the conversation's own shell commands qualify. Commands ending within 15 seconds of each other share a notice.
  - **Custom** token mode defaults `agentTower.chat.opencode.wakeUps` and `agentTower.chat.opencode.detachedEndNotices` to on. The latter has no effect on macOS or Windows. Outside **Custom**, both features are on in **All features** (the default) and off in **Interface features** and **Essential features**.
- With OpenCode 2.0.10 or later, **Review changes** appears after the conversation's first turn. It's the first button at the top right of the chat tab's header.
  - Click to open the multi-file diff `Changes: <title>`. For each file, it compares the current version with the one just before the conversation first changed it. It includes shell edits and covers only the conversation's folder. If the folder is outside a Git repository or OpenCode's `snapshot` setting is `false`, a notification explains why no changes can be shown.
  - The button starts as an icon. Each click runs OpenCode for about a second to count lines added and removed and shows `+N −M`. Counts update only on click. After a later turn ends, the counts fade and the tooltip says they predate the latest turn.
- On OpenCode pages, **Customize** in the `/` menu offers **Permissions**, **MCP servers** and **Instructions**, as on Claude Code pages. Each opens VS Code's quick pick for the conversation's folder, as does `/skills`.
  - **Permissions** (`/permissions`) lists project rules saved with **Allow in this project**. Click a rule's trash button and confirm to remove it; OpenCode then asks again, even in open conversations.
  - **MCP servers** (`/mcp`) lists configured servers with their command or URL and configuration file, without connection state. **Add server…** asks for a name, folder or global configuration, and command or URL, then runs `opencode mcp add`. With OpenCode 2.0.29 or later, **Show MCP Servers** in the Command Palette shows the same servers, with no status beside them.
  - `/skills` groups the folder's skills by source. Select one to open its `SKILL.md`.
  - **Instructions** (`/instructions`) lists `AGENTS.md` in the folder, its parent folders and the global location, or `CLAUDE.md` wherever OpenCode reads it instead. Missing files open unsaved.
  - **Permissions**, **MCP servers** and `/skills` require OpenCode 2.0.29 or later. Earlier OpenCode 2 versions show that requirement. On OpenCode 1, only **Instructions** is available; `/mcp` shows `opencode mcp list` output.
- On OpenCode pages:
  - `/export` without a file name and **Export session** under **Session** in the `/` menu now open the **Export session** dialog of Claude Code pages instead of a quick pick: **Copy to clipboard** or **Save to file**. `/export <file name>` saves `<file name>.md` in the conversation's folder after confirming any replacement. The Markdown follows OpenCode's export, with each tool call's input and output or error, plus the page's attachments, permission requests and errors.
  - A **Plan** turn ending in a reply shows `Implement this plan?` above the message box. Choose **Yes** to switch to **Build** and send `Please implement the plan.`, or **No** to dismiss the prompt. The prompt stays hidden if you stop the turn or it ends in an error.
  - Use `/bookmarks` to find your messages and bookmarked replies. In the message box, `/mention` puts `@` at the start; for effort levels, `/effort` takes you straight to that part of the model list. `/help` opens the `/` menu with page and OpenCode commands, using OpenCode's when names match.
  - **Recent models**, below **Connect a provider…** and **Reload the model list**, shows up to three model and effort combinations you picked across OpenCode conversations, newest first, with their providers. It hides while you type in the filter box.
  - **Open a New opencode Session in Terminal** (Command Palette), **Open new opencode session in Terminal** (`/` menu) and `/terminal` start a separate `opencode` session in a terminal named `opencode` beside the editor. From a page, it starts in the conversation's folder. It uses `agentTower.chat.opencode.path`, `agentTower.chat.opencode.environment` and the Bedrock settings, with `--standalone` for OpenCode 2.
- Press `Up` in an empty Claude Code or OpenCode message box to recall your messages from this conversation, newest first. Keep pressing `Up` to recall messages you sent in other conversations with the same agent, also newest first. A new conversation starts with that history. Claude Code uses the same folder; OpenCode covers all folders, then your OpenCode terminal UI prompts. Both skip slash commands the page lacks.
- In a new Codex conversation, `Up` recalls only messages you typed in Codex conversations, skipping those sent by wake-ups, supervisors or other conversations. Messages from another VS Code window appear within a minute or when it closes.
- On Codex request cards, **Tell Codex what to do instead** is the next numbered option below the answers, except on subagent requests and MCP server requests to open a link.
  - Type your message and press `Enter` or choose **Deny** to deny the request and send the message in the same turn, or a new turn if that turn has ended. **Deny and stop the turn** sends your message in a new turn. `Esc` returns focus to the card without answering.
- **Open new Codex session in Terminal** in the `/` menu and `/terminal` start a separate `codex` session in a terminal named `Codex` at the bottom of the window, using the conversation's folder and channel. **Open a New Codex Session in Terminal** in the Command Palette opens it beside the editor and asks which channel to use if there are several. Agent Tower passes `--no-daemon` if `codex` lists it in help.
- **Show Typing Delay** in the Command Palette reports the key count, median, 95th percentile and slowest time to appear for the latest 300 keys in the front chat tab's message box. It tells you if no chat page is open or timing is off.
  - `agentTower.chat.typingDelay` (on by default) times each key from key down to the end of the frame that shows it. The latest 300 times stay in memory only; with the setting off, the page times no keys.
  - For delays above `agentTower.chat.typingDelayLogAbove` (1 to 10000 ms, default `50`), the **Agent Tower Chat** log records the conversation, the conversation log's row count and the key kind, such as `letter`, `Shift+Enter` or `Backspace`. It omits the typed character.
- Set `agentTower.chat.commentCodeLens` to `claude`, `codex` (default) or `opencode` to choose the agent for the link above TODO comments. With `off`, Agent Tower reads no files for TODO comments.
  - **Implement with Claude Code**, **Implement with Codex** or **Implement with OpenCode** appears only when Agent Tower finds that agent's program. The link starts a conversation in the sidebar's **Agent Tower Chat** with the same request as the Codex extension's link.
  - Agent Tower copies the old `agentTower.chat.codex.commentCodeLens` value once in user and workspace settings: on becomes `codex`, off becomes `off`. The command previously named **Implement with Codex** is now **Implement TODO Comment**.

### Changes

- Claude Code pages and the matching block in the **Conversations** sidebar now follow the agent's own panel:
  - Picking a model saves it as `model` in Claude Code's user settings (`settings.json` in `~/.claude` or the folder named by `CLAUDE_CONFIG_DIR`), so new conversations start with it. **Default** removes the key. If Claude Code refuses or undoes your choice, Agent Tower restores the file unless it has changed since. With `agentTower.chat.rememberModelPerConversation` on (the default), conversations keep their own choices; with it off, they reopen with the model from user settings. A supervisor's choice affects only its target conversation.
  - The Claude Code block of `Account & usage` shows a bar for each 5-hour, weekly and Fable limit Claude Code reports. Bars turn amber at Claude Code's warning level and red at the limit. Amber and red bars stay visible when you fold `Account & usage`.
  - In `Account and usage`, the bars are named `5-hour limit`, `Weekly limit`, `Weekly Sonnet limit` and `Fable limit`, and each reset line shows how long until the reset. Warnings and limits show bold figures in warning and error colours, respectively. `Usage credits` shows credits spent against a monthly cap, `Unlimited`, or the amount spent.
  - Opened from a page with `/usage` or **Claude Code Account and Usage**, the dialog shows your account at once, with `Loading usage data…` and a spinning ring until the figures arrive. From **View details** in the sidebar, the dialog shows the block's 5-hour and weekly bars while loading.
  - Loading lines in **Status**, **Plugins**, **Hooks**, **Permission rules**, **Memory** and **MCP servers** show the spinning ring in Claude Code's orange. It also appears beside `Loading skills…` and `Loading context usage…` and on busy buttons and switches such as `Saving…`, `Installing…` and `Stopping…`. Dialogs keep their height on reload. **Memory** no longer shows `Saving…` after you change a switch. **Hooks** disables **Save hook** while saving.
  - The **Learn Claude Code** list appears as soon as Agent Tower knows how Claude Code signs in.
  - When a message waits because another program has the conversation open, the waiting line shows Claude Code's notice after two seconds, for example `This conversation is open in Claude Code's panel. Using it in two places at once can mix up its messages. These messages go once you close it there or choose Open here anyway.` **Open here anyway** starts Agent Tower's `claude` and sends the waiting messages.
- When a supervisor starts a conversation with `--open`, resumes it with `--resume` or sends it a message, no tab opens by default. The conversation handles the supervisor's message as if you had sent it, whether it runs in the background process or without a page in the window that lists it. When you open the conversation, `Sent by <supervisor>` appears beneath messages the supervisor passed on.
  - `--tab` opens the tab behind your current tab without taking focus. A notification in your current window names the conversation and its window. **Show** switches to it.
  - `--show` brings the tab and its window to the front.
  - `--resume` starts a stopped conversation in the background process. Opening its tab later continues that conversation without restarting its program.
- Once the background process runs this release, later updates move background conversations one by one. After an update, reloaded windows connect to the new background process, where new conversations start. The earlier process exits when its last conversation moves.
  - A conversation with no turn or background work running moves at once. Running turns, including those waiting for approval or an answer, finish in the earlier process along with queued messages. Tabs stay usable and redraw when their conversations move.
  - Conversations with background work still running after a turn move together once they're the only ones left. Their work continues through the move. An OpenCode conversation with a background command stays in the earlier process until the command ends.
  - The status bar shows `Agent Tower: background conversations move to this version one by one, each once its turn is over.` A Codex conversation can take up to about a minute to open if it moves while the earlier process still runs other Codex conversations.
  - If the earlier version cannot move conversations one at a time, it waits until no conversation is busy and then moves them all together.
- Chat tabs replace the agent's logo with Agent Tower's three blocks, all orange for Claude Code, green for Codex or blue for OpenCode. The icon has a thin grey edge and a status dot at the top right.
- The information button's box no longer has a token mode row. It still shows the session ID, process ID, folder, transcript locations and sizes, and the OpenCode version on OpenCode pages.
- The **Conversations** sidebar reads Codex goals only for visible rows. A moment after you scroll a row into view, its badge (such as `goal paused`) and **Pause Goal**, **Resume Goal** and **Clear Goal** commands appear.

## 1.4.1 - 2026-12-19

### Fixes

- On the Codex page, adding a line with `Shift+Enter` or removing one with `Backspace` is faster in long conversations. When the message box changes height, the page now updates one attribute to keep the scrollbar track above the bottom bar; it used to rewrite a whole style sheet, forcing the browser to restyle the page. In a 10,000-message conversation on a Linux test machine, `Shift+Enter` fell from about 220 ms to about 115 ms and `Backspace` from about 210 ms to about 100 ms. Typing a character is unchanged.
- On the **Sketch** canvas, an arrow key now moves a selected item one screen pixel, or ten screen pixels with `Shift`, at any scale. The distance an arrow key moved a selected item used to depend on the canvas's display scale, for example when you reopened it at a different size.
- An older Agent Tower window and a newer one on the same machine used to take turns reinstalling the work plan plugin in Codex's configuration about every five seconds; one of them could be a disconnected remote window that VS Code kept for its reconnection period. Builds with this fix leave a newer build's plugin in place.
  - If a build without the fix writes the plugin back, the newer window waits 1, 2, 4, 8, 16, then 30 minutes between tries.
  - In a 180-second test with a real 1.1.0 window and this build sharing one home folder, writes to Codex's `config.toml` fell from 69 to 3.
- On the Codex page, the message box used to take keyboard focus 100 ms after a request (such as a permission request) closed. The page now leaves focus where it was put. If nothing else has taken it, focus returns to the message box. Pressing `Esc` in a reply's **Auto-review stats** box now keeps focus on the button that opened it.

## 1.4.0 - 2026-12-19

### Fixes

- Adding a line with `Shift+Enter` or removing one with `Backspace` no longer makes the page lay out every message again when the message box changes height. In a 600-message conversation on a Linux test machine, time per key fell from about 120 ms (Codex), 170 ms (Claude Code) and 230 ms (OpenCode) to about 20 ms on all three.
- In long conversations, Claude Code, Codex and OpenCode pages no longer lay out or paint most rows outside the visible area. On a Linux test machine with a 10,000-message conversation fully drawn, time per typed character fell from about 120 ms to about 60 ms on Claude Code, from about 130 ms to about 70 ms on OpenCode and from about 80 ms to about 30 ms on Codex. On all three pages, adding a line with `Shift+Enter` or removing one with `Backspace` is about a third faster, and a long conversation takes about half as long to draw when you open it.
- In the active chat tab, **Undo** and **Redo** from VS Code's **Edit** menu or Command Palette now edit the message box instead of the tab's own undo history. VS Code handles both as usual when no chat page has focus.
- With `agentTower.chat.runInBackground` off, closing or reloading the window used to leave `claude` waiting indefinitely for approval, an answer or an MCP server's form. The turn now stops without running the tool call it was waiting on, and Agent Tower cancels any open form. With no turn running, `claude`, its background commands and its subagents stop within two seconds of the window closing.
- When Agent Tower's background process restarts or hands over to another process:
  - Answering a permission request or question while no process was reachable used to make the request reappear unanswered; Agent Tower now keeps your answer and delivers it once to the next process.
  - Messages already received in the conversation no longer appear as unsent or return to the message box. If you send a message just as handover begins, the next process receives it without cutting the turn short.
  - If the process is killed, open windows start a new one and reconnect without waiting for your next action.
- When a conversation is open in both Agent Tower and the agent's own extension:
  - An Agent Tower Codex tab shows turns from Codex's page as they happen, within about a second. It used to keep the history it opened with and could show a finished turn as still running.
  - On macOS and Windows, the tab opens the conversation when Codex releases it, without waiting for you to choose **Retry** on the banner above the log.
  - If Claude Code's panel and Agent Tower write to a conversation at the same time, Agent Tower shows only the branch that `claude` resumes from. The page used to mix in messages from the other branch.
- Agent Tower no longer refuses a Claude Code supervisor's request when its command runs `steward-relay.py` through `timeout` or `nice` with options. A refusal now says to run the script by its full path instead of through a variable.
- On Codex pages and the Codex home page in the chat sidebar, tooltips disappear with their buttons, including when `Backspace` hides the **Plan** pill or the log redraws the buttons under a reply.
- Clicking a plan's title brings its tab to the front instead of sometimes leaving it behind the conversation.
- A narrow chat sidebar could cut off the mode name and send button, for example at 240 pixels with OpenCode in **Ask before edits** and the subagent filter shown. The **/** button now moves into **More actions** (**…**) to make room.
- A Codex reply containing only `[[quiet]]` no longer marks the conversation unread if the **Conversations** list refreshes while the reply streams in.

### New

- In Claude Code, Codex and OpenCode conversations that accept images, **Sketch** opens a drawing canvas over the page. Choose **Sketch** (`Draw a sketch`) from the **+** or `@` menu, or type `/sketch`.
  - Choose **Pen**, **Shapes** or **Eraser**; stylus pressure sets the pen's width. **Shapes** draws lines, arrows, rectangles, ellipses, triangles, diamonds, stars and hearts. The canvas also has a width slider, **Undo**, **Redo**, 13 preset colours and the system colour picker. On pages at least 640 pixels wide, **Text** adds text and **Select** lets you move, resize, copy or delete items.
  - **Attach sketch** adds `Sketch.png` to your message. Click its thumbnail to edit it until you send the message. If you close the canvas with unattached changes, choose **Keep editing** or **Discard changes** at the `Discard changes?` prompt.
- Claude Code pages now show these notices from Claude Code's panel:
  - The usage band above the message box shows `You've used N% of your <limit>` with **View usage** and, if your plan allows, **Get more usage**. It shows `Usage limit reached · wrapping up` during a grace period and `Your 5-hour limit has reset`. Closing a 5-hour or weekly warning hides it across conversations until its window resets.
  - `Authenticating…` shows the output of `awsAuthRefresh` while the command runs. If it fails, the page shows `Sign-in command failed: <error>`.
  - When a model refuses a message and Claude Code answers with a fallback model, `Switched to <model>` offers **Why?**. Notices also show when Claude Code reverses your model choice, disables fast mode for lack of usage credits or changes its hybrid connection.

### Changes

- A supervisor gets one notice when the first turn after its message ends. Neither turns you start directly nor conversations merely named in its plan trigger notices. Background work is reported only after 5 minutes without a follow-up turn from the conversation. Closing a top-level plan row is reported whoever started the turn. Managed conversations return finished work to their lead in one message.
- On a supervisor's page, consecutive notice turns answered only with `-` or `[[quiet]]` fold into one line with Agent Tower's mark and `N updates`. Click the line to expand it in place.
- Once the background process runs this release, Codex turns keep running when that process restarts, crashes or updates. The tab shows the running turn from its start and restores open requests with their countdowns still running. **Agent Tower: Restart Background Host** no longer asks for confirmation because a Codex turn is running. An update waits only for a message queued behind an OpenCode turn.
- If **Agent Tower Chat** already shows a new Claude Code or Codex conversation with no messages yet, starting another for the same agent keeps that page open and focuses its message box. Choose **+** in the title bar, **New Conversation in the Sidebar** or **New in sidebar** on the **Conversations** view's **New** bar, or press `Ctrl+N` (`Cmd+N` on macOS) on a Claude Code page in the chat view. As in their own extensions, Codex keeps your draft and Claude Code clears it.
- `Alt+Enter` (`Option+Enter` on macOS) inserts a new line outside the message box too: in side questions, plan comments, message edits, dialog text boxes, the **Answer** view's box and the **Work plan** answer box.
- On Claude Code and OpenCode pages, `Ctrl+O` opens or closes thinking rows even when the message box has focus. New thinking rows open or stay closed according to your last `Ctrl+O`. A row you open or close yourself stays that way. Opening the last thinking row while the model works also opens the rows that follow.
- On macOS, `Ctrl+F` moves the caret forward one character and `Ctrl+P` moves it up one line in text boxes, except on Codex pages.
- On Claude Code pages:
  - **Focus view** shows each running subagent's current activity, tokens, tool calls and elapsed time, with `+N more agents` past four. The folded line includes subagents' calls and failures in its counts.
  - A failed background command shows `Failed` on its row, while a subagent's failed command shows its exit code, such as `Exit code 1`. A stopped, declined or interrupted subagent call has a grey ring instead of a red dot. A finished background subagent shows the run time Claude Code reports.
  - If another process added to the conversation and your message is held as `Queued`, choose **Remove from queue** to take it back.
  - Session-only scheduled prompts stay on the **Agent map** with a grey dot while no `claude` process runs the conversation.
- On Codex pages:
  - A question card or `Implement this plan?` replaces the message box and the row beneath it while an answer is pending. The box returns with your text, attachments and cursor position.
  - A new card takes focus even while you type in the message box, unless you're typing in another field such as **Find**. Number keys answer only when the card has focus. With no turn running, `Esc` focuses the message box.
  - `Implement this plan?` shows Codex's up and down arrows beside the selected answer. The model's question cards now offer **Dismiss**.
- On Claude Code and OpenCode pages 400 pixels wide or narrower, the rail for your message list stays visible while the list is open. The conversation, pinned message and **Find** bar narrow so the rail covers no text. Opening or closing the list keeps the message you're reading in place.

## 1.3.0 - 2026-12-19

### Fixes

- On macOS, press `Cmd+Shift+Esc` in an Agent Tower chat tab to start a conversation in a new tab. The shortcut no longer opens Claude Code's tab when its extension is installed.
- On a Claude Code page, `Enter` or `Left Arrow` followed by a single `Esc` no longer opens **Rewind**. The shortcut takes two `Esc` presses within 800 ms while the conversation is idle and the message box is empty.
- When another process, such as `claude` resumed in a terminal, has added to a Claude Code conversation, messages you send no longer wait forever. A line on the page explains the delay. Choose **Switch now** to stop the process Agent Tower started earlier and send your messages in a new one.
- In a chat tab's message box, **Undo** and **Redo** apply to your typing. VS Code used to send both commands to the tab's own undo history. **Undo** also removes a **Pasted text** card you just added. On macOS, `Cmd+A` selects the text in the box.
- On Codex and OpenCode pages, pressing `Shift+Tab` several times quickly leaves you in the last mode you picked. If you cycled back to a mode before the agent responded to an earlier press, the page used to skip your last selection and leave you one mode behind.
- Keyboard focus returns to the message box after you click the stop button on any chat page, or **Send**, **Queue** or **Steer** on a Codex page. Focus used to move to the page when the button disappeared, so your next keystrokes went nowhere.
- Previously, turning on the hourglass beside the **New** bar made only the bar and **New Session** in the **Conversations** title bar start temporary conversations. The following shortcuts and commands now start temporary conversations too: `Ctrl+N` (`Cmd+N` on macOS) on a chat page, **New Conversation** or any agent's new-conversation command in the Command Palette, **New Session** in the chat sidebar, and `/new`.
- Closing a temporary conversation's last tab now stops its turn, declines any request or question waiting for you and starts the deletion countdown. Previously, a turn could keep running in the background or wait indefinitely for an answer. During the countdown, a line at the top of the **Conversations** list offers **Keep**, **Delete Now** and **Open**. The conversation refuses messages from supervisors and other conversations until the countdown ends.

### New

- In the message box, `Alt+Enter` (`Option+Enter` on macOS) inserts a new line on every chat page. On Claude Code and OpenCode pages, `Ctrl+J` also inserts a new line when `agentTower.chat.ctrlJInsertsNewline` is on (the default). VS Code handles `Ctrl+J` when the setting is off or you're on a Codex page. On Windows and Linux, VS Code uses the shortcut to toggle the panel. In an open `@` or `/` list on a Claude Code or OpenCode page, `Ctrl+Enter` (`Cmd+Enter` on macOS) picks the highlighted row.
- While a conversation opens, its chat tab shows the agent's logo and name, `Opening…` and, for an existing conversation, its title. If the conversation is still opening after 3 seconds, the tab shows what it is waiting for.
- While a conversation of another project is open in this window's tabs or chat sidebar, the **Conversations** list includes it. A badge on its row shows its working folder. Select a conversation from another project to open it in that project's window and bring the window to the front. The window you selected it in shows `Opened in <project>`. If the project has no open window, a notification offers **Open Here** and **Open Its Folder in a New Window**.

### Changes

- When you start a conversation without specifying an agent, Agent Tower uses the one shown on the **New** bar in the **Conversations** sidebar. This applies to **New Conversation** and **New Session** in the chat sidebar. `agentTower.chat.model` no longer picks the agent. Setting `agentTower.chat.engine` to `claude`, `codex` or `opencode` switches the bar to that agent. **Choose Model for New Conversations** also selects the agent for the model you choose. With `auto`, the bar starts on the first agent whose program is installed, in this order: Claude Code, Codex, OpenCode.
- Claude Code chat tabs now have the same state dots as Codex and OpenCode tabs. A green dot means a turn is running, a green ring means only background work is running, and a red dot means the conversation is waiting for you. An envelope after the tab's title marks an unread reply. In the **Conversations** list, a conversation that needs you has a red dot with no red ring.
- Claude Code pages look closer to the Claude Code extension:
  - The model menu lists aliases last, folds the models Claude Code keeps out of its main list under **More models** and marks models your account cannot use as locked.
  - The row for a tool call you did not end shows the same status as the extension: **Stopped**, **Blocked**, **Not run**, **Interrupted**, **Tests failed** or **No matches found**.
  - A scheduled prompt appears in a box with a heading that names its trigger.
- On Codex pages:
  - While a turn runs, **Queue** takes the stop button's place if the message box contains text or files.
  - When you approve or decline a request on the page, its card disappears and keyboard focus returns to the message box at once.
  - If you decline an approval with `Esc`, pressing `Esc` again right away no longer stops the turn.

## 1.2.0 - 2026-12-19

### Fixes

- A double-click starts just one conversation, whether you use **New in tab** or **New in sidebar** on the **New** bar, **New Session** or **New Conversation in This Group**. A second conversation no longer opens in front of the first and leaves it empty.
- With `agentTower.chat.engine` set to `auto`, choosing a model for the first message of an OpenCode conversation no longer switches **New Conversation** to OpenCode. A model carried over from OpenCode Agent Plus no longer changes which agent **New Conversation** starts. New OpenCode conversations use the model you picked last.
- The **Conversations** list shows every Claude Code conversation in a folder. The previous limit of 200 most recently written conversations left out older pinned, grouped, archived and coloured conversations.
- With Codex 0.177 and later, Codex pages show questions the model asks without waiting for an answer. These questions no longer appear as `Couldn't show this part`. Answered questions remain visible when you reopen the conversation.

### New

- Run **Agent Tower: Move Conversations from Claude Code's Panel and Codex's Page** in the Command Palette to bring open conversations into Agent Tower chat tabs or see a notice if there's nothing to move. An empty Claude Code panel tab becomes a new conversation in the same editor group. On Windows, Agent Tower can now match Claude Code panel tabs to their conversations. After you uninstall Agent Plus, Claude Code Plus or Codex Plus, Agent Tower offers the move the next time it starts.
- In user settings, `agentTower.chat.transcriptWidth` sets the maximum width of messages and the message box on chat pages: `narrow` (768 pixels), `medium` (960 pixels) or `wide` (1280 pixels, the default).
- `agentTower.messages.maxPerTenMinutes` sets how many messages two conversations can send each other in any 10 minutes, counting both directions. The default is `30`; `0` means no limit. Writing in either conversation no longer resets the count. Once the pair reaches the limit, Agent Tower refuses the next message, tells the sending conversation how long to wait and notifies any supervisor leading one of the two conversations. The new setting replaces `agentTower.messages.maxInARow` and does not use its value.
- When a conversation needs you, the status bar entry (`1 conversation needs you`) shows its icon and text in the theme's chart blue. In a high contrast theme, it uses the status bar's text colour. To change the colour, set `agentTower.statusBar.attentionForeground` in `workbench.colorCustomizations`.
- With the Claude Code extension installed, `Ctrl+Esc` (`Cmd+Esc` on macOS, `Alt+Y` on Windows) takes you from an editor to the chat you last used, whether it was an Agent Tower chat or Claude Code's own panel. Pressing the shortcut in Claude Code's panel in the sidebar takes you back to the editor.

### Changes

- **Focus view** keeps every reply visible, including replies before the end of a turn. It folds each run of tool calls into one line with their output, thinking and subagents' work. Each conversation keeps its own **Focus view** and subagent filter. `agentTower.chat.focusView` sets how new conversations start. In the chat sidebar, `Ctrl+Alt+F` toggles **Focus view** for the conversation shown there.
- Each chat page uses its agent's colour from the extension icon: orange for Claude Code, green for Codex and blue for OpenCode. Your messages have a bar in the agent's colour and a light fill in the same colour. The message box's edge and, on Claude Code and OpenCode pages, the main buttons take that colour too.
- On Claude Code and OpenCode pages, every reply block now has **Copy** and **Bookmark**, including blocks before a turn's last reply. Bookmarks stay with the conversation when you close and reopen its tab. The chat sidebar and other windows show the same bookmarks. A conversation's tab header now shows only its title and **Bookmarks**; **Session history** and **New session** are no longer in the header.
- Claude Code pages look closer to the Claude Code extension:
  - A failed call to any tool shows **Failed**.
  - A **WebSearch** row links to each page it found.
  - If Claude Code suggests a permission with a question, you can choose **Yes, and don't ask again** under **Submit answer**.
- On Codex pages:
  - When Codex asks you to approve a request, the page hides the message box and the row beneath it until you respond. **Allow once** has keyboard focus, so `Enter` approves the request. The message box comes back with the text you typed.
  - When you send a message, a card above the message box asks whether to trust the work plan hooks. It offers **Trust them**, **Show the hooks** and **Not now**. The trust dialog no longer opens with the page.
  - **Show context usage** in **Codex Settings** now sets `agentTower.chat.codex.contextMeter`, which applies only to Codex pages. Unless you have set `agentTower.chat.contextMeter`, the context ring stays hidden on Codex pages until you turn on **Show context usage**.
- On OpenCode pages:
  - Request cards offer **Allow once**, **Allow in this project** and **Deny**. The diff for a file edit request has **Allow Once**, **Allow in This Project** and **Deny** in its title bar. Both replace **Yes**, **Yes, and Don't Ask Again** and **No** from 1.1.0.
  - The box that the information button under the message box opens has **Copy all**.
  - Thinking rows show how long the model thought, including when you reopen a conversation.

## 1.1.0 - 2026-12-18

### Fixes

- **Open in editor** on a Claude Code request card now opens the proposed change in the editor group that already shows the request's diff, instead of opening one more group with each click.
- The line that says the model was switched no longer shows a › arrow when its words fit. The stray arrow was seen in zoomed-out windows on macOS.
- On Codex pages, the row of buttons under the message box no longer jumps up and down while a turn runs commands.
- On Claude Code pages, the model button no longer switches between names such as "Opus 5.5 (1M)" and "Opus 5.5" with each turn.
- Answering a Claude Code request with **Accept Proposed Changes** or **Reject Proposed Changes** in its diff's title bar no longer brings the diff back as a tab without those buttons.
- When you change `agentTower.chat.claude.initialPermissionMode`, the new Claude Code conversation that Agent Tower keeps ready in the sidebar now starts in the new mode.
- On Claude Code and OpenCode pages, a file named in a reply, such as `README.md`, is now a link even when Agent Tower confirms the file only after the reply is drawn.
- When the message box is narrow, the row beneath it adjusts when a theme, font or other style changes the size of its pills or buttons. The selection count, such as `3 lines selected`, no longer gets cut off.
- Even when the chat sidebar loads slowly, it now shows the Codex start page instead of staying on the general start page.

### New

- On Claude Code and OpenCode pages, the right-click menu has **Mark Session as Unread**, **Rename Session Tab** and **Add Session Tab to Group**, the Claude Code extension's names for **Mark as Unread**, **Rename Conversation** and **Add to Group...**; the first two appear when the conversation is in an editor tab.
- The diff that an OpenCode file edit request opens has **Yes**, **Yes, and Don't Ask Again** and **No** in its title bar, the answers the request card now shows, in place of **Allow Once**, **Allow in This Project** and **Deny**. While that diff is in front, **Yes** and **No** are also in the Command Palette.

### Changes

- The README and the marketplace description now open by describing how you can run dozens of Claude Code, Codex and OpenCode conversations while one supervisor brings you only what needs your decision.
- The README and handbook now use fresh screenshots.
- When you change or withdraw a rule you set earlier, the supervisor now sends the update to every conversation that received the rule. The supervisor also starts each of its turns by passing on answers you've already given to questions its conversations are still waiting on.
- The Conversations sidebar now also copies which groups were folded and which conversations were unread in Claude Code's own panel, including for projects the sidebar had already listed.
- Claude Code pages look closer to the Claude Code extension:
  - The sign-in page shows the extension's welcome art.
  - An empty conversation has a small figure on the message box that waves and dozes off after a minute.
  - The empty page shows one of Claude Code's tips once you have sent a first message.
  - The auto mode line sits above the message box.
  - The send button takes the mode's colour in **Plan** and **Accept edits**.
  - The mode menu, the rows of background commands and subagents, the **Customize**, **MCP servers**, **Rewind** and **Slash commands** dialogs and the plan tab are drawn as in the extension.
- On Claude Code and OpenCode pages:
  - A diff that a command prints is coloured line by line, with the changed characters marked.
  - A PowerShell folder listing keeps its columns.
  - Git's line-ending warnings fold into one line.
  - A folded message of yours hides its blank lines.
  - The notice for an agent that quit unexpectedly looks like the Claude Code extension's error banner.
- Codex pages look closer to the Codex extension:
  - The pages use Codex's own icons, including on the goal bar.
  - Clicking the title in a tab's header renames the conversation.
  - When you choose **Full access**, the page asks for confirmation with the same `Turn on Full Access?` dialog that Codex shows.
  - A waiting question, approval or MCP server form takes the message box's place one at a time.
  - **Codex Settings** opens at **General**.
