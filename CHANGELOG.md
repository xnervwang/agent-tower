# Changelog

## 1.1.0 - 2026-12-18

### Fixes

- Open in editor on a Claude Code request card now opens the proposed change in the editor group that already shows the request's diff, instead of opening one more group with each click.
- In a zoomed-out window, where this was seen on macOS, the line saying the model was switched no longer shows a › arrow when its words fit.
- On Codex pages, the row of buttons under the message box no longer jumps up and down while a turn runs commands.
- On Claude Code pages, the model button no longer switches between names such as "Opus 5.5 (1M)" and "Opus 5.5" with each turn.
- Answering a Claude Code request with Accept Proposed Changes or Reject Proposed Changes in its diff's title bar no longer brings the diff back as a tab without those buttons.
- The new Claude Code conversation waiting in the sidebar now follows a change to `agentTower.chat.claude.initialPermissionMode` at once, instead of starting in the mode it was prepared with.
- On Claude Code and OpenCode pages, a file named in a reply, such as `README.md`, is now a link even when Agent Tower confirms the file only after the reply is drawn.
- In a narrow message box, the row under it is laid out again when a theme, a font or another style changes the size of its parts, so a selection's "3 lines selected" is no longer cut short.
- When the chat sidebar loads slowly, it no longer stays on the general start page instead of showing Codex's.

### New

- On Claude Code and OpenCode pages, the right-click menu has Mark Session as Unread, Rename Session Tab and Add Session Tab to Group, the Claude Code extension's names for Mark as Unread, Rename Conversation and Add to Group...; the first two appear when the conversation is in an editor tab.
- The diff that an OpenCode file edit request opens has Yes, Yes, and Don't Ask Again and No in its title bar, the same answers the request card now shows, in place of Allow Once, Allow in This Project and Deny; Yes and No are also in the Command Palette while that diff is in front.

### Changes

- The README and the marketplace description now open with running dozens of Claude Code, Codex and OpenCode conversations while one supervisor brings you only what needs your decision, and the README and handbook pictures are retaken.
- A supervisor now passes a rule you change or withdraw on to every conversation that received it, and at the start of each turn passes on answers you have already given to questions its conversations are waiting on.
- The Conversations sidebar now also copies which groups were folded and which conversations were unread in Claude Code's own panel, including for projects it had already listed.
- Claude Code pages look closer to the Claude Code extension: the sign-in page shows its welcome art, an empty conversation has a small figure on the message box that waves and dozes off after a minute, the empty page shows one of Claude Code's tips once you have sent a first message, the auto mode line sits above the message box, the send button takes the mode's colour in Plan and Accept edits, and the mode menu, the rows of background commands and subagents, the Customize, MCP servers, Rewind and Slash commands dialogs and the plan tab are drawn as in the extension.
- On Claude Code and OpenCode pages, a diff that a command prints is coloured line by line with the changed characters marked, a PowerShell folder listing keeps its columns, git's line-ending warnings fold into one line, a folded message of yours hides its blank lines, and the notice for an agent that quit unexpectedly looks like the extension's error banner.
- Codex pages look closer to the Codex extension: they use Codex's own icons, including on the goal bar; clicking the title in a tab's header renames the conversation; choosing Full access asks in the page with Codex's Turn on Full Access? dialog; a waiting question, approval or MCP server form takes the message box's place one at a time; and Codex Settings opens at General.
