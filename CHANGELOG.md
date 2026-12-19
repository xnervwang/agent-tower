# Changelog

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
