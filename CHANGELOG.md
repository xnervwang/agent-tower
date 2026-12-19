# Changelog

## 1.4.1 - 2026-12-19

### Fixes

- On the Codex page, adding a line with `Shift+Enter` or removing one with `Backspace` was slow in long conversations: when the message box changed height, the page rewrote a whole style sheet to keep its scrollbar track above the bottom bar, making the browser restyle the page. The Codex page now changes one attribute instead. In a 10,000-message conversation on a Linux test machine, `Shift+Enter` fell from about 220 ms to about 115 ms and `Backspace` from about 210 ms to about 100 ms; typing a character is unchanged.
- On the **Sketch** canvas, drawing the canvas larger or smaller than its own units also scaled how far the arrow keys moved a selected item, for example when the canvas reopened at a different size. At any scale, an arrow key now moves the selected item one screen pixel, and `Shift` with an arrow key moves it ten screen pixels.
- When an older Agent Tower window was still running on the same machine, it and a newer window took turns reinstalling the work plan plugin into Codex's configuration about every five seconds; this could happen with a disconnected remote window that VS Code kept for its reconnection period. An older build no longer overwrites a plugin installed by a newer build, and a newer window that finds an older build has written the plugin back now waits 1, 2, 4, 8, 16, then 30 minutes between tries instead of rewriting it immediately. In a 180-second test with a real 1.1.0 window and this build sharing one home folder, writes to Codex's `config.toml` fell from 69 to 3.
- On the Codex page, keyboard focus returned to the message box 100 ms after a request, such as a permission request, went away, even if another control had taken focus in the meantime. Pressing `Esc` in a reply's **Auto-review stats** box could therefore leave focus in the message box instead of on the button that opened it. The page now leaves focus where it was put; the message box still gets focus when nothing else has taken it.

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
