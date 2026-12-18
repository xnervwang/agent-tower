# Changelog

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
