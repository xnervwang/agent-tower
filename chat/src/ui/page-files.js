// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files a chat page loads (chat-panel.js html()), in the order it loads them. This is the one list that names them:
 * a file the page needs goes in here, at its place in the order, and nowhere else.
 *
 * Run from the repository, the page loads each file on its own. The package holds them made into one style sheet and
 * one script (build/pack-stage.js), and the page loads those two in their place. VS Code's webview service worker serves
 * only so many file requests of a window's webviews at once, and a page closed while it is still loading leaves each of
 * its requests holding one of those places until the worker gives up on it, 30 seconds later; so the fewer files a page
 * asks for, the less a closed page holds up the pages after it.
 *
 * Each entry is [folder, file] or [folder, file, attribute]. `folder` is a key of FOLDERS. A library's file (any folder
 * but media and rows) is left out while the library is not installed. `attribute` names a data-* attribute that html()
 * puts on the file's tag, read by the file from document.currentScript as it starts: 'library' is the address of
 * mermaid, which media/mermaid-view.js loads once a reply has a Mermaid block, and 'sketch' the addresses of the Sketch
 * editor's files (SKETCH), which media/sketch.js loads the first time Sketch opens. In the package those attributes are
 * on the bundle's tag, which is then the current script.
 */
const fs = require('fs');
const path = require('path');

/* Each folder, relative to chat/. */
const FOLDERS = Object.freeze({
  media: ['media'],
  /* The session list's row, which the history list draws its rows with. */
  rows: ['..', 'src', 'page'],
  codicons: ['..', 'node_modules', '@vscode', 'codicons', 'dist'],
  'markdown-it': ['..', 'node_modules', 'markdown-it', 'dist', 'browser'],
  highlight: ['..', 'node_modules', '@highlightjs', 'cdn-assets'],
  /* Mermaid's browser build: not one of the page's files, but where it is loaded from when a reply needs it. */
  mermaid: ['..', 'node_modules', '@mermaid-js', 'tiny', 'dist'],
  /* polygon-clipping's browser build, which the Sketch editor erases with (SKETCH). */
  'polygon-clipping': ['..', 'node_modules', 'polygon-clipping', 'dist'],
  /* What build/pack-stage.js makes; only in the package. */
  bundle: ['bundle'],
  /* The pictures a page shows by their address: the welcome art on a Claude Code page's sign-in page (chat-panel.js
     WELCOME_ART). */
  images: ['images'],
});
const OWN = new Set(['media', 'rows']);

const STYLES = Object.freeze([
  /* VS Code's icon font, before the page's own style. */
  ['codicons', 'codicon.css'],
  /* Each agent's colours, the one sheet that writes them, before every sheet that takes them from its variables. */
  ['media', 'palette.css'],
  ['media', 'chat.css'],
  /* The rest of chat.css, cut at its section heads into sheets that follow it in its order, so that each rule keeps
     its place: the conversation, what the log shows beside its rows, the bottom of the page, the blocks a row or a
     reply holds, the message box, and the page's looks. */
  ['media', 'chat-log.css'],
  ['media', 'chat-media.css'],
  ['media', 'chat-composer.css'],
  ['media', 'chat-blocks.css'],
  ['media', 'chat-box.css'],
  ['media', 'chat-look.css'],
  /* The panel look's own rules from chat.css (a Claude Code page, an OpenCode page, the plan's tab), right after it and
     the sheets cut from it, where they keep their place before every other sheet. */
  ['media', 'claude-chat.css'],
  /* An OpenCode page's own rules from chat.css, right after chat.css, the sheets cut from it and the panel look's,
     where they keep their place before every other sheet and after the panel look's. */
  ['media', 'opencode-chat.css'],
  /* An Antigravity page's own rules, its magenta where an OpenCode page has its blue, right after opencode-chat.css,
     each where its OpenCode rule is: no rule of either reaches the other's page. */
  ['media', 'antigravity-chat.css'],
  /* A Codex page's own rules from chat.css, after it and the sheets cut from it, where they keep their place before
     every other sheet. */
  ['media', 'codex-chat.css'],
  /* A Codex page's green, the tokens chat.css's rules for a Codex page point the theme's colours at, right after
     chat.css and the sheets cut from it: on a Codex page in a light or a high contrast theme they replace the accent
     chat.css gives the page. The sidebar's home page embeds it whole (chat/src/host/chat-sidebar.js HOME_STYLES). */
  ['media', 'codex-accent.css'],
  ['rows', 'session-row.css'],
  ['media', 'history-list.css'],
  ['media', 'claude-find.css'],
  ['media', 'codex-timeline.css'],
  /* Codex's Share feedback dialog, and its Full access dialog in the same box, right before codex-composer.css, whose
     Chat memories box is built over the dialog's box with rules that come after the dialog's. The sidebar's home page
     embeds it whole (chat/src/host/chat-sidebar.js HOME_STYLES). */
  ['media', 'codex-feedback-dialog.css'],
  ['media', 'codex-composer.css'],
  ['media', 'codex-mcp-reauth.css'],
  ['media', 'codex-ask.css'],
  ['media', 'codex-messages.css'],
  ['media', 'codex-chrome.css'],
  /* Codex's model popup, right after codex-chrome.css, which it was part of; the sidebar's home page embeds it whole
     (chat/src/host/chat-sidebar.js HOME_STYLES), and a conversation's page has the speed control's rules from it. */
  ['media', 'codex-model-popup.css'],
  ['media', 'claude-extras.css'],
  /* The sign-in command's box, the usage warning and the fallback model's band of a Claude Code page
     (media/claude-banners.js). */
  ['media', 'claude-banners.css'],
  ['media', 'claude-permission-mode.css'],
  ['media', 'claude-tool-notes.css'],
  /* A file's call row on a Claude Code or OpenCode page, after chat.css, whose rules for the row's parts it replaces. */
  ['media', 'tool-file-row.css'],
  /* The column and the call rows of a Claude Code or OpenCode page, after chat.css and tool-file-row.css. */
  ['media', 'claude-row-look.css'],
  /* Open diff on an edit's or a write's row, after claude-row-look.css, whose placing of it it adds to. */
  ['media', 'claude-open-diff.css'],
  /* A Claude Code call's box edge, its command's program names and odd characters, its folder's odd characters and a
     Monitor's fields, after claude-row-look.css, whose rules for a call's box it adds to. */
  ['media', 'claude-call-parts.css'],
  /* A started Monitor's line, its words and its Show output, after claude-call-parts.css, which gives the line its font. */
  ['media', 'claude-monitor-started.css'],
  /* The tooltip the page draws itself for anything with a title (claude-page-tip.js). */
  ['media', 'claude-page-tip.css'],
  /* A command's output line by line on a Claude Code or OpenCode page, after chat.css, whose rule for the box's text
     wraps every line. */
  ['media', 'claude-out-lines.css'],
  /* The row of a fold over the middle of a long output on a Claude Code page, after chat.css, whose rules for the count
     and Open in editor under the box it sets again in the row. */
  ['media', 'claude-out-fold.css'],
  /* A long output folded between its first and last lines on a Claude Code or OpenCode page, after
     claude-out-lines.css, whose rules for its lines it adds to. */
  ['media', 'claude-out-tail.css'],
  /* What a failed command printed line by line on a Claude Code or OpenCode page, its errors in claude-error-ink.css's
     ink, after chat.css, whose rules for the box's text and height it replaces. */
  ['media', 'claude-failed-out.css'],
  /* Show less under a command's whole output on any agent's page, after chat.css, claude-out-fold.css and
     claude-out-tail.css, whose rules for the box's button it overrides. */
  ['media', 'claude-out-less.css'],
  /* How a call ended and the arrow that folds its change, after claude-row-look.css, whose pill it keeps and whose
     arrows of such a row it replaces. */
  ['media', 'claude-ended-fold.css'],
  /* How the lines of a running command's box fade as it scrolls, after claude-row-look.css, which draws the box. */
  ['media', 'claude-live-box.css'],
  ['media', 'claude-cloud.css'],
  ['media', 'claude-chrome.css'],
  ['media', 'claude-export.css'],
  ['media', 'claude-review-offer.css'],
  ['media', 'signin-page.css'],
  ['media', 'claude-signin.css'],
  /* Codex's sign-in page, over the page of a new conversation in a tab (media/codex-signin.js). */
  ['media', 'codex-signin.css'],
  ['media', 'send-blocked.css'],
  ['media', 'resume-failed.css'],
  ['media', 'mermaid-view.css'],
  ['media', 'agent-map-detail.css'],
  ['media', 'context-usage.css'],
  /* The colours of the context's categories on a Claude Code or OpenCode page, after chat.css and context-usage.css,
     whose colours for them it replaces. */
  ['media', 'claude-context-hues.css'],
  ['media', 'claude-card-diff.css'],
  /* The colours of a change's marks and of a call's counts on a Claude Code or OpenCode page, after chat.css and
     claude-card-diff.css, whose rules for them it replaces. */
  ['media', 'claude-diff-colors.css'],
  /* The words before a call's counts, after claude-diff-colors.css, whose size for the counts it gives them too. */
  ['media', 'claude-count-lead.css'],
  /* A whole file's lines, after the rules of a change's lines that it replaces (chat.css, claude-card-diff.css). */
  ['media', 'claude-whole-file.css'],
  /* An edit's or a write's count of unchanged lines left out, in its row and on its request card, after chat.css, whose
     rules for it it replaces. */
  ['media', 'claude-row-context.css'],
  /* The count of a write's lines at its row's right before its result, after chat.css, whose colour for a running row's
     words it replaces. */
  ['media', 'claude-write-lines.css'],
  /* A call's row's file named as a link on a Claude Code or OpenCode page pointed at and in a high contrast theme,
     after chat.css, whose rules for that link it replaces. */
  ['media', 'claude-file-name-link.css'],
  /* A Claude Code Read's range after its file's name, after tool-file-row.css, whose rules for the row's words it adds
     to. */
  ['media', 'claude-read-lines.css'],
  /* The cell's id in a Claude Code NotebookEdit's link, after tool-file-row.css, whose colour for the link it sets
     again for the id. */
  ['media', 'claude-notebook-row.css'],
  /* A Claude Code Read's row that opens nothing, after chat.css, whose pointer for a call's head it replaces, and
     claude-file-name-link.css, whose link it adds the keyboard's ring to. */
  ['media', 'claude-read-row.css'],
  /* The fill of a request card's command lines and boxes in a dark theme, which no other sheet sets. */
  ['media', 'claude-card-fill.css'],
  /* An edit's or a write's row's change folded to its first lines, after chat.css, whose rules for its lines it
     replaces. */
  ['media', 'claude-diff-fold.css'],
  /* A row's long lines cut and the rows a line wraps onto indented, after chat.css, claude-whole-file.css and
     claude-diff-fold.css, whose rules for its lines it adds to. */
  ['media', 'claude-line-cut.css'],
  /* The edge round a row's change drawn by its box rather than the row's body, after chat.css, whose edge of the body
     it moves, and claude-line-cut.css, whose focus ring of the box it puts right inside that edge. */
  ['media', 'claude-diff-box-edge.css'],
  /* What a selection of a change's lines takes and copies, and those lines laid out for a screen reader, after
     claude-line-cut.css, whose rules for the lines they add to. */
  ['media', 'claude-diff-copy.css'],
  ['media', 'claude-diff-spoken.css'],
  /* A request card's long lines cut, after claude-line-cut.css, whose words for a call's row it gives the card. */
  ['media', 'claude-card-cut.css'],
  /* A row's removed lines folded to a row of their own, after claude-diff-fold.css, whose rules for its button it adds
     to. */
  ['media', 'claude-removed-fold.css'],
  /* The icon of the button at the right of a write's row that opens its whole text, after claude-row-look.css, whose
     button it is. */
  ['media', 'claude-write-open.css'],
  /* The Claude Code panel's own icons as masks, for the sheets after it that draw them. */
  ['media', 'claude-panel-icons.css'],
  /* The Claude Code panel's new look for the cards, menus and dialogs, after the sheets whose rules it replaces. */
  ['media', 'claude-look.css'],
  /* A long command on a request card, scrolling in its box with a row under it; after claude-look.css, whose rules for
     the card and the box it adds to. */
  ['media', 'claude-command-cap.css'],
  /* A command on a request card in lines, words and steps (command-lines.js), after the sheets whose rules for its box
     it adds to. */
  ['media', 'command-lines.css'],
  /* The odd characters of a command on a request card and the card's words on them (command-lines.js), after
     command-lines.css, whose box they are in. */
  ['media', 'command-odd.css'],
  /* A file's change and the other boxes on a request card held in their boxes; after claude-look.css and
     claude-command-cap.css, whose rules for the card and the boxes it adds to. */
  ['media', 'claude-box-cap.css'],
  /* A Claude Code command the user can change on its card (claude-command-edit.js), after command-lines.css and
     claude-command-cap.css, whose rules for a changed box and the row under it it replaces. */
  ['media', 'claude-command-edit.css'],
  /* The effort slider of a Claude Code or OpenCode page, after chat.css and claude-look.css, whose rules for the
     levels it replaces. */
  ['media', 'effort-slider.css'],
  /* What opened the menu of places marked while it is open, after claude-look.css, whose arrow it lights. */
  ['media', 'claude-place-menu.css'],
  /* A place's tip beside the menu of places, in claude-look.css's inks. */
  ['media', 'claude-place-tip.css'],
  /* The answer and the fold button of a request card under the pointer, after claude-look.css and
     claude-place-menu.css, whose rules for them it follows. */
  ['media', 'claude-ask-hover.css'],
  /* The model button under the message box of a Claude Code or OpenCode page, after chat.css, whose rules for it it
     replaces, and claude-look.css, whose inks it uses. */
  ['media', 'claude-model-pill.css'],
  /* The lit row of the model menu of a Claude Code or OpenCode page and the model button while it names it, after
     chat.css, claude-look.css, effort-slider.css and claude-model-pill.css, whose rules for them it adds to. */
  ['media', 'model-menu-focus.css'],
  /* A Claude Code page's model and mode buttons before its program has said what it runs, after chat.css, claude-look.css
     and claude-model-pill.css, whose rules for the buttons it replaces. */
  ['media', 'claude-start-pills.css'],
  /* The message box's text row and row of buttons on a Claude Code or OpenCode page, after chat.css, whose spacing of
     them it replaces. */
  ['media', 'claude-composer-rows.css'],
  /* A prompt suggestion's words and its Tab key in the empty message box of a Claude Code or OpenCode page, after
     chat.css, whose placeholder over the box it draws them in, and claude-look.css, whose control edge it uses. */
  ['media', 'claude-suggestion-key.css'],
  /* The panel's error ink, from claude-look.css's lift, for a problem's severity over chat.css's colour. */
  ['media', 'claude-error-ink.css'],
  /* The box of a program that quit on a Claude Code page, after chat.css and claude-row-look.css, whose rules for the
     box it adds to, and claude-look.css, whose inks it takes. */
  ['media', 'claude-exit-look.css'],
  /* A failed edit's or write's row on a Claude Code or OpenCode page, after chat.css, claude-tool-notes.css and
     claude-error-ink.css, whose rules for the row's boxes it adds to and whose error ink it takes. */
  ['media', 'claude-edit-failure.css'],
  /* The ends of the command menu's rows and its scroll bar on a Claude Code or OpenCode page, after chat.css, whose
     rules for a row's ends it replaces. */
  ['media', 'claude-command-rows.css'],
  /* The line about a folder Claude Code does not trust, docked on top of the message box, after the rules it replaces. */
  ['media', 'claude-trust-line.css'],
  /* The ask for a token mode over the message box of every chat page, after chat.css, whose button rules it replaces. */
  ['media', 'token-ask.css'],
  /* The scheduled tasks of the conversation: their cards in the agent map, after chat.css, whose map cards they are, and
     the card over the message box for one that waits for approval, before dock-yield.css, which hides that card while a
     request waits. */
  ['media', 'scheduled-tasks.css'],
  /* The cards over the message box that ask about a setting stepping aside for a request, after token-ask.css and
     codex-composer.css, which draw two of them. */
  ['media', 'dock-yield.css'],
  /* The context ring, the editor's pill and the squeezed row under the message box of a Claude Code or OpenCode page,
     after chat.css, whose rules for them it replaces, and claude-look.css, whose inks it uses. */
  ['media', 'claude-composer-footer.css'],
  /* The marks of that row and of the notice line over the message box drawn in the panel's lines, the box's raised
     ground in a light theme and the focus ring of the row's buttons, after chat.css, claude-permission-mode.css and
     claude-composer-footer.css, whose rules for them it replaces. */
  ['media', 'claude-footer-marks.css'],
  /* A Claude Code page's auto mode line docked on top of the message box, outside it, after claude-permission-mode.css and
     claude-footer-marks.css, whose rules for the line inside the box it replaces. */
  ['media', 'claude-mode-line-dock.css'],
  /* A call's row held while its own permission request waits with its card open, after chat.css, whose pointer for a
     call's head it replaces. */
  ['media', 'claude-row-waits.css'],
  /* The rows of the list of files and its scroll bar on a Claude Code or OpenCode page, after chat.css, whose rules for
     the rows it replaces, and claude-look.css, whose inks it uses. */
  ['media', 'claude-file-rows.css'],
  /* The details group of an open request's card on a Claude Code or OpenCode page, after chat.css, whose rule for a
     folded card's parts it gives way to. */
  ['media', 'claude-card-groups.css'],
  /* The dot before a folded card's title on a Claude Code or OpenCode page, after chat.css and claude-look.css, whose
     rules for the folded title it adds to. */
  ['media', 'claude-folded-dot.css'],
  /* A Claude Code question's card folded to its headers, after chat.css and claude-look.css, whose spacing of the card
     and its row of headers and whose ink for one question's header it replaces there. */
  ['media', 'claude-folded-ask.css'],
  /* A Claude Code page's request card 6px over the message box, after chat.css, whose rules for the card's place, the
     bar's fade and the button to the latest message it replaces; and that button 8px over an OpenCode or a Codex page's
     request held in the log. */
  ['media', 'claude-card-gap.css'],
  /* A Claude Code question's card over the message box: its room, its questions scrolling in their own box and the row
     under them, after chat.css, claude-look.css and claude-folded-ask.css, whose height and spacing of the card and its
     questions it replaces there. */
  ['media', 'claude-ask-room.css'],
  /* The second answer ("Yes, and don't ask again") under a Claude Code question card's main button, after chat.css and
     claude-look.css, whose rules for the card's answers this file overrides. */
  ['media', 'claude-ask-always.css'],
  /* A Claude Code or OpenCode page's menus under the pointer, in a high contrast theme above all, after chat.css,
     claude-look.css and claude-extras.css, whose rules for the rows it replaces. */
  ['media', 'claude-menu-hover.css'],
  /* The model menu's and the mode menu's inks, lines and frame on a Claude Code or OpenCode page, after chat.css,
     claude-look.css and claude-menu-hover.css, whose rules for them it replaces. */
  ['media', 'claude-menu-inks.css'],
  /* A Claude Code page's More models row and its locked models, after claude-look.css and claude-menu-inks.css, which
     style the rows it adds to, and claude-panel-icons.css, which has the chevron it draws. */
  ['media', 'claude-model-more.css'],
  /* The command menu's rows' corners, its sections and its foot on a Claude Code or OpenCode page, after chat.css, whose
     rules for them it replaces, and claude-command-rows.css, whose --inset and --row-end it uses. */
  ['media', 'claude-command-sections.css'],
  /* The colours of a Claude Code or OpenCode page's scroll bar thumbs, from claude-look.css's inks. */
  ['media', 'claude-scrollbar-colors.css'],
  /* A Claude Code page's log and list of files where the system's scroll bars float, after claude-scrollbar-colors.css
     and claude-file-rows.css, whose bars it turns off and narrows there. */
  ['media', 'claude-standing-bars.css'],
  /* A Claude Code page's empty page scrolling as the panel's column, after chat.css, whose rules for it and the parts
     in it it replaces there. */
  ['media', 'claude-start-scroll.css'],
  /* The line across the log where the model switched between turns, in chat.css's inks; the date line keeps chat.css's
     rules. */
  ['media', 'switch-line.css'],
  /* The row that ends a stopped turn on a Claude Code page, after chat.css, whose rules for its type and dot it
     replaces. */
  ['media', 'claude-interrupted.css'],
  /* The row of Copy and Bookmark under a Claude Code reply and the room it keeps, after chat.css, whose rules for the
     row, its buttons, the reply's room and your message's it replaces there. */
  ['media', 'claude-reply-room.css'],
  /* A Claude Code reply's image corner, its Copy and Bookmark and its time line, after chat.css and
     claude-reply-room.css, whose rules for these parts it replaces there. */
  ['media', 'claude-reply-tail.css'],
  /* The title of a request card whose folder line names the file too, held to four lines, after claude-look.css, whose
     display of the title it replaces. */
  ['media', 'claude-file-named.css'],
  /* The second answer's rules one by one or counted, after claude-look.css, whose names in bold it shows or hides. */
  ['media', 'claude-grant-names.css'],
  /* The box of a request's input on a Claude Code card, after chat.css and claude-box-cap.css, whose detail box it
     replaces the look of, and command-lines.css and command-odd.css, whose arrow and warning colours it uses. */
  ['media', 'claude-input-box.css'],
  /* The two lines of a skill's request card over the box of its arguments, after claude-input-box.css. */
  ['media', 'claude-search-card.css'],
  /* A character a card's folder line writes by its code, boxed, in command-odd.css's colour. */
  ['media', 'claude-folder-odd.css'],
  /* The dialog of a change a Claude Code call proposes, in claude-look.css's inks and chat.css's floating edge. */
  ['media', 'claude-diff-preview.css'],
  /* A Claude Code row's folder written whole from the root and the words at the row's right, after tool-file-row.css,
     claude-row-look.css, claude-ended-fold.css and claude-edit-failure.css, whose rules for these parts it replaces. */
  ['media', 'claude-whole-folder.css'],
  /* The message box out of the page while a Claude Code request is opened in its place, after chat.css and
     claude-row-look.css, whose rules for the bar under the log it replaces there. */
  ['media', 'claude-card-states.css'],
  /* The wordmark and the rows of Recent sessions on a Claude Code or OpenCode page's empty page, after chat.css, whose
     rules for them it replaces. */
  ['media', 'claude-empty-page.css'],
  /* The day's Agent Tower tip in the line under the wordmark, on every agent's page, after chat-log.css and
     claude-empty-page.css, whose rules for the line it keeps. */
  ['media', 'tower-tips.css'],
  /* The figure on the top edge of an open request card, after chat.css, whose rule for the card's place in the log it
     adds to. */
  ['media', 'claude-perch.css'],
  /* Every call's box with a shell call's edge and 6px under its row, and an MCP call's box as the panel draws it, after
     chat.css, claude-row-look.css and claude-diff-box-edge.css, whose rules for the box it adds to. */
  ['media', 'claude-call-box.css'],
  /* The room under an open call's box before the next row or a reply's words on a Claude Code or OpenCode page, after
     chat.css, whose room under the box it replaces. */
  ['media', 'claude-box-foot.css'],
  /* The list of the files a Grep or a Glob found under its row, after chat.css, claude-row-look.css and
     claude-call-box.css, whose rules for the call's box it replaces there. */
  ['media', 'claude-search-count.css'],
  /* A WebSearch's row: its box without the OUT label, the sites of its pages and its site limits under its head and the
     rows of its page list, after claude-search-count.css, whose list it adds rows to. */
  ['media', 'claude-web-search.css'],
  /* A failed command's exit code, edge and output, the underline of the words that open something and a row's file link
     on a Claude Code or OpenCode page, after chat.css, claude-row-look.css and claude-edit-failure.css, whose rules for
     them it replaces and whose error inks it takes. */
  ['media', 'claude-call-marks.css'],
  /* The words of a failed command and of an MCP call as one run, the dot after an MCP call's name and what it works on
     after its tool's words, after tool-file-row.css, claude-row-look.css, claude-call-box.css and
     claude-call-marks.css, whose rules for these rows' words it replaces. */
  ['media', 'claude-call-heads.css'],
  /* A call auto mode refused: its dot, Blocked and "Auto mode:" (chat.js fill). After chat.css and
     claude-call-heads.css, because for these calls it replaces their rules for a failed call's dot and output. */
  ['media', 'claude-call-says.css'],
  /* The style of the sentence claude-refusal-words.js writes into a refused call's box. */
  ['media', 'claude-refusal-words.css'],
  /* The line a git command's warnings about line endings fold into over its output, after chat.css and
     claude-call-marks.css, whose .out-more and .out-open it takes. */
  ['media', 'claude-out-hints.css'],
  /* A unified diff's lines in their colours, after chat.css and claude-out-lines.css, whose rules for the box's lines
     it adds to. */
  ['media', 'claude-out-diff.css'],
  /* A folder's listing as PowerShell prints it in its columns, after chat.css and claude-out-lines.css, whose rules for
     the box's lines it adds to. */
  ['media', 'claude-out-table.css'],
  /* Your message's box, its fold, its code, its button and its pinned copy on a Claude Code or OpenCode page, after
     chat.css and claude-row-look.css, whose rules for them it replaces there. */
  ['media', 'claude-own-message.css'],
  /* The lists and fenced code of a message you typed (chat.js userWords), after claude-own-message.css, whose message
     fill and ink they use. */
  ['media', 'claude-user-marks.css'],
  /* A Claude Code or OpenCode reply's words, headings, lists, code, links and tables in the Claude Code panel's new
     look, after chat.css, whose rules for them it replaces, and claude-look.css, whose inks it uses. */
  ['media', 'claude-reply-prose.css'],
  /* The / and @ lists' corners and shadow and the / list's inks and lit row on a Claude Code or OpenCode page, after
     chat.css, claude-look.css, claude-command-sections.css and claude-menu-hover.css, whose rules for them it replaces. */
  ['media', 'claude-menu-look.css'],
  /* The Filter commands… field of the menu the / button opens on a Claude Code or OpenCode page, its list and the
     button pressed, after chat.css, claude-command-rows.css, claude-command-sections.css and
     claude-composer-footer.css, whose rules for them it replaces. */
  ['media', 'claude-command-filter.css'],
  /* A Claude Code page in plan mode and around a plan: the stop button's colour, a plan row's title and a failed turn's
     error words, after the sheets whose rules for these parts it replaces. */
  ['media', 'claude-plan-states.css'],
  /* The mode button under the message box of a Claude Code or OpenCode page, and the send and stop buttons while
     permissions are bypassed, after chat.css, claude-composer-footer.css and claude-plan-states.css, whose rules for
     them it replaces. */
  ['media', 'claude-mode-pill.css'],
  /* A Claude Code page's send button in Accept edits and Plan, after chat.css, whose rules for the button it replaces. */
  ['media', 'claude-send-modes.css'],
  /* The name of a slash command you sent in the command font (chat.js userWords). */
  ['media', 'claude-sent-command.css'],
  /* The header of a Claude Code conversation in a tab, after chat.css and claude-row-look.css, whose rules for the
     header it replaces there. */
  ['media', 'claude-page-head.css'],
  /* An OpenCode page's Review changes in that header, after claude-page-head.css, whose button it draws. */
  ['media', 'opencode-changes.css'],
  /* The time line of a Claude Code reply's row and of a call's, after chat.css, whose rules for those lines it
     replaces there. */
  ['media', 'claude-time-line.css'],
  /* The "plan" of a Claude Code row of Claude's plan file, after chat.css, whose link's underline it replaces at rest. */
  ['media', 'claude-plan-link.css'],
  /* The ring of a call's file name that is a link of its own on a Claude Code or OpenCode page, after chat.css. */
  ['media', 'claude-name-link.css'],
  /* Your pinned message, a reply's table in a light theme and the focus ring in a reply on a Claude Code or OpenCode
     page, after chat.css and claude-row-look.css, whose rules for them it replaces. */
  ['media', 'claude-reply-ring.css'],
  /* Where your pinned message stands on a Claude Code or OpenCode page, after chat.css, whose place for it it replaces. */
  ['media', 'claude-pin-place.css'],
  /* A Claude Code conversation's compaction line and plan bar under the pointer, a slash command's name in a message,
     and the agent map's running marks, after chat.css, agent-map-detail.css and claude-look.css, whose rules for them it
     replaces. */
  ['media', 'claude-map-states.css'],
  /* A subagent's report in its details and the button over it that shows it as written, after chat.css and
     claude-reply-prose.css, whose rules for a formatted report's blocks it keeps, and claude-look.css, whose inks it
     uses. */
  ['media', 'claude-report-view.css'],
  /* A long shell command of one line folded in its box and the row under it, after chat.css, claude-row-look.css and
     claude-call-marks.css, whose rules for the command's height, scroll bar and wrapped rows it replaces or keeps. */
  ['media', 'claude-command-fold.css'],
  /* The agent map's pill squeezed, this conversation's row and a subagent's details of a Claude Code or OpenCode
     conversation as the panel's new look draws them, after agent-map-detail.css, chat.css and claude-map-states.css,
     whose rules for them it replaces. */
  ['media', 'claude-map-look.css'],
  /* A quote in a reply on a Claude Code or OpenCode page, after chat.css, whose rules for a quote it replaces there,
     and claude-look.css, whose inks it uses. */
  ['media', 'claude-quote.css'],
  /* The working line while the agent retries a model call (retry-note.js), after chat.css, whose rules for the line it
     adds to, and claude-look.css, whose inks it uses. */
  ['media', 'retry-note.css'],
  /* The header of a Claude Code or OpenCode conversation in the sidebar, after claude-page-head.css, whose header it
     changes there. */
  ['media', 'claude-side-head.css'],
  /* A background command's row, a subagent's call row and a background task's end on a Claude Code page, after
     chat.css, claude-row-look.css and claude-look.css, whose rules for them it replaces and whose inks it uses. */
  ['media', 'claude-running-rows.css'],
  /* Focus view's rows of the subagents that run on a Claude Code page (claude-focus-agents.js), after chat.css, whose
     rules for a row of the log and for Focus view's rows they add to, and claude-look.css, whose inks they use. */
  ['media', 'claude-focus-agents.css'],
  /* Focus view's fold rows with their one time line (focus-folds.js), after chat.css, whose rules for a row's time line
     and for Focus view's rows they add to. */
  ['media', 'focus-folds.css'],
  /* The steps a subagent takes, drawn under the row of the call that started it on a Claude Code page, after
     claude-running-rows.css, whose row it adds to, and claude-look.css, whose inks it uses. */
  ['media', 'claude-agent-steps.css'],
  /* The box of a call that moved the session into a worktree or out of it on a Claude Code page, after chat.css, whose
     rules for a call's box it replaces there. */
  ['media', 'claude-tool-names.css'],
  /* The colours of selected words and of links on a Claude Code or OpenCode page, after claude-look.css, whose inks
     they use. */
  ['media', 'claude-page-inks.css'],
  /* A note in a Claude Code or OpenCode conversation (a command's answer that the program gives as a note, and the line
     under a /clear), after chat.css, whose rules for a command's line it replaces for these. */
  ['media', 'claude-command-note.css'],
  /* The height in the view of the / and @ lists and the model menu, the @ list's rows by its bar, Status's columns and
     a dialog's add button and link on a Claude Code or OpenCode page, after chat.css, claude-extras.css,
     claude-look.css and claude-file-rows.css, whose rules for them it replaces. */
  ['media', 'claude-popup-fit.css'],
  /* "Esc to stop" at the end of a Claude Code page's working line while the message box has text (chat.js
     paintStopHint), after chat.css, whose rules for the line it adds to, and claude-look.css, whose inks it uses. */
  ['media', 'claude-stop-hint.css'],
  /* A reply's link mark, code in a line, code block words, table scroll bar and fade, first paragraph, and the hover
     and narrow widths of its Copy and Bookmark on a Claude Code or OpenCode page, after chat.css,
     claude-reply-prose.css, claude-reply-room.css and claude-reply-tail.css, whose rules for these parts it replaces
     there. */
  ['media', 'claude-reply-body.css'],
  /* An MCP server's form on a Claude Code page, its words and its Send and Decline side by side, after claude-look.css
     and claude-extras.css, whose rules for a request card's note and answers it replaces on that card. */
  ['media', 'claude-mcp-form-card.css'],
  /* Rows of the log placed as the Claude Code panel places them (a background command, the working line while it
     retries or compacts, a failed reply, a hook's block, a declined call's words, an Artifact call's link, the worktree
     bar), after chat.css and retry-note.css, whose rules for those rows it changes. */
  ['media', 'claude-log-gaps.css'],
  /* A request card on a low view narrowed as the panel narrows its card there (claude-command-cap.js paintUnder), last,
     after the sheets whose rules for the card and its blocks it replaces. */
  ['media', 'claude-view-under.css'],
  /* A Claude Code Agent call's prompt box and caret, the subagent filter's button while no subagent runs and its focus
     ring, and the second line of a row in the agent map, after chat.css, claude-row-look.css, claude-footer-marks.css and
     agent-map-detail.css, whose rules for them it replaces. */
  ['media', 'claude-sub-rows.css'],
  /* The mark of Sketch's rows, and an attached sketch's picture flying into its card (media/sketch.js). */
  ['media', 'sketch.css'],
  /* The agent map as a view in the conversation's place, and the details of its items beside it, after the sheets of
     the map's dialog, whose place and frame it replaces while the view shows. */
  ['media', 'graph-cards.css'],
  ['media', 'agent-map-view.css'],
  /* The marks drawn by a fill alone, each in a system colour with the system's colours forced, after every sheet whose
     rules for them it overrides. */
  ['media', 'forced-marks.css'],
  /* Last: it shows the page, which its HTML keeps hidden until every style sheet before it has applied. */
  ['media', 'page-shown.css'],
].map(Object.freeze));

const SCRIPTS = Object.freeze([
  /* The ground of a page whose theme has its editor or side bar background on the other side of its kind, first, so
     that the scripts after it start on the body it gives the page. */
  ['media', 'page-ground.js'],
  /* Draws a part of the page again in place, keeping the nodes a press may be on (window.KeepDrawn), before chat.js,
     which draws the agent map, the pill and the Skills line with it. */
  ['media', 'keep-drawn.js'],
  /* Whether the system's scroll bars take room on a Claude Code page (the body's data-standing-bars), before chat.js,
     which measures the log's bar. */
  ['media', 'claude-standing-bars.js'],
  /* Whether a Claude Code page's empty page holds more than it shows (its data-overflows). */
  ['media', 'claude-start-scroll.js'],
  ['media', 'codex-agents.js'],
  ['media', 'codex-ask.js'],
  ['media', 'codex-hooks.js'],
  ['media', 'codex-mcp-reauth.js'],
  ['media', 'codex-undo.js'],
  ['media', 'codex-composer.js'],
  ['media', 'codex-messages.js'],
  ['media', 'codex-cmds.js'],
  ['media', 'codex-dots.js'],
  ['media', 'codex-chrome.js'],
  ['media', 'page-extras.js'],
  ['media', 'goal-bar.js'],
  /* Where a message you typed has a list and fenced code (claude-user-marks.css), before chat.js, which draws them. */
  ['media', 'claude-user-marks.js'],
  /* The rail kept off an open request on every agent's page, before codex-timeline.js and chat.js, which use it. */
  ['media', 'rail-over.js'],
  /* The rail of a narrow Claude Code or OpenCode page drawn while it is in use, before chat.js, which makes it. */
  ['media', 'rail-peek.js'],
  /* Clears the cards docked at the message box when a reset sends the page its whole view again; before chat.js, which
     calls it. */
  ['media', 'reset-dock.js'],
  ['media', 'codex-timeline.js'],
  /* The marks drawn in lines, before the files that take them as they start: claude-extras.js, claude-slash-dialog.js,
     claude-chrome.js, claude-export.js and context-usage.js. */
  ['media', 'claude-signs.js'],
  /* The list of your messages that /rewind opens (window.RewindList), after claude-signs.js, whose cross its dialog
     draws, and before claude-extras.js, so that it can take the list as it starts. */
  ['media', 'rewind-list.js'],
  ['media', 'claude-extras.js'],
  /* What a Claude Code page shows over its message box of the sign-in command, the usage windows and a fallback model,
     after claude-extras.js, whose resetText it reads. */
  ['media', 'claude-banners.js'],
  /* The banner of an OpenCode or Antigravity page while its program waits to start again with new settings
     (window.EngineRestart), before chat.js, which creates it. */
  ['media', 'engine-restart.js'],
  ['media', 'claude-permission-mode.js'],
  /* The room kept for plan mode's words on a Claude Code page (claude-mode-pill.css --cl-plan-room). */
  ['media', 'claude-mode-hold.js'],
  ['media', 'claude-edit-failure.js'],
  /* The words a Claude Code page's rows end in where the panel words them by what the program says of the call (Not
     applied, Failed, a command's exit code), before chat.js, which reads it as window.ClaudeEndWords. */
  ['media', 'claude-end-words.js'],
  /* The sentence a Claude Code page writes in the box of a call turned down by the settings, a hook, a mode or auto
     mode; before chat.js, which reads it as window.ClaudeRefusalWords. */
  ['media', 'claude-refusal-words.js'],
  ['media', 'claude-shell-failure.js'],
  ['media', 'claude-tool-notes.js'],
  ['media', 'tool-file-row.js'],
  /* Splits out what an MCP call works on and sizes the room a row's first line keeps (claude-call-heads.css), before
     chat.js, which wires it to its rows as window.ClaudeCallHeads. */
  ['media', 'claude-call-heads.js'],
  /* The text of the rows for wake-ups, scheduled jobs and todo lists, and MCP results in JSON shown as fields. Before
     chat.js, which reads it as window.ClaudeCallSays. */
  ['media', 'claude-call-says.js'],
  /* A git command's warnings about line endings folded into one line and git status's advice left out of a folded
     output (claude-out-hints.css), before chat.js, which reads it as window.ClaudeOutHints. */
  ['media', 'claude-out-hints.js'],
  /* A unified diff's lines marked by kind and its lines about the file folded (claude-out-diff.css), before chat.js,
     which reads it as window.ClaudeOutDiff. */
  ['media', 'claude-out-diff.js'],
  /* Splits a folder's listing that PowerShell prints into its columns (claude-out-table.css), before chat.js, which
     reads it as window.ClaudeOutTable. */
  ['media', 'claude-out-table.js'],
  ['media', 'claude-search-row.js'],
  ['media', 'claude-cloud.js'],
  ['media', 'claude-slash-dialog.js'],
  ['media', 'claude-chrome.js'],
  ['media', 'claude-export.js'],
  /* An OpenCode page's Export session, after claude-signs.js, whose marks its dialog draws (window.SessionExport). */
  ['media', 'session-export.js'],
  ['media', 'claude-review-offer.js'],
  ['media', 'signin-page.js'],
  ['media', 'claude-signin.js'],
  ['media', 'codex-signin.js'],
  ['media', 'send-blocked.js'],
  ['media', 'side-question.js'],
  ['media', 'token-ask.js'],
  /* The notifications of the operating system the core has a page put up (window.SystemNotices), which the
     Conversations list loads too, before chat.js, which starts it. */
  ['media', 'system-notices.js'],
  /* The scheduled tasks of the conversation in the agent map and over the message box, after token-ask.js, whose parts
     joined to the box it reads, and before chat.js, which makes it (window.ScheduledTasks). */
  ['media', 'scheduled-tasks.js'],
  /* Those cards stepping aside for a request, after rail-over.js, whose requests it counts, and before chat.js, which
     makes it. */
  ['media', 'dock-yield.js'],
  ['media', 'claude-find.js'],
  ['media', 'effort-slider.js'],
  ['media', 'model-menu-focus.js'],
  ['media', 'bookmarks-panel.js'],
  ['media', 'learn.js'],
  /* How long ago each row of an empty page's Recent sessions was, kept current; chat.js reads it as
     window.RecentAges. */
  ['media', 'recent-ages.js'],
  /* Which rows an OpenCode page's Recent models shows, which chat.js reads as window.RecentModels. */
  ['media', 'recent-models.js'],
  ['media', 'subagent-unread.js'],
  ['media', 'resume-failed.js'],
  ['media', 'early-send.js'],
  ['media', 'agent-map-detail.js'],
  /* A subagent's report in its details, formatted or as written, which chat.js reads as window.ClaudeReportView. */
  ['media', 'claude-report-view.js'],
  ['media', 'notice-queue.js'],
  /* The working line's words and note while the agent retries a model call (window.ChatRetryNote), before chat.js,
     which paints the line with it. */
  ['media', 'retry-note.js'],
  ['media', 'view-state.js'],
  ['media', 'focus-view.js'],
  /* Focus view's folds of a turn's thinking with its calls (window.FocusFolds), after focus-view.js, whose words it
     uses, and before chat.js. */
  ['media', 'focus-folds.js'],
  /* The one-line summary that a message not in the user's own words folds to (window.LineMsg), before chat.js. */
  ['media', 'line-msg.js'],
  /* What Up goes through on a Claude Code or OpenCode page after the conversation's own messages, which chat.js reads as
     window.PromptRecall. */
  ['media', 'prompt-recall.js'],
  ['media', 'slash-match.js'],
  ['media', 'claude-request-card.js'],
  ['media', 'claude-name-breaks.js'],
  ['media', 'claude-rule-name.js'],
  ['media', 'claude-code-kinds.js'],
  ['media', 'claude-card-diff.js'],
  ['media', 'claude-model-name.js'],
  /* How a Claude Code page's model menu orders, folds and locks its rows, which chat.js reads as window.ClaudeModelMore. */
  ['media', 'claude-model-more.js'],
  /* What the model and mode buttons say before the program has said, which chat.js reads as window.ClaudeStartPills. */
  ['media', 'claude-start-pills.js'],
  /* Which mode a Claude Code page keeps as Shift+Tab goes round faster than the program answers (window.ClaudeModePicks),
     before chat.js. */
  ['media', 'claude-mode-picks.js'],
  ['media', 'claude-row-sides.js'],
  ['media', 'claude-whole-file.js'],
  ['media', 'claude-write-open.js'],
  ['media', 'claude-page-tip.js'],
  ['media', 'claude-read-lines.js'],
  ['media', 'claude-read-row.js'],
  /* The height of a row's time line where anchor-scope is not supported, which chat.css places the row's dot by
     there; it watches the log as chat.js fills it. */
  ['media', 'claude-dot-meta.js'],
  /* A Claude Code Agent call's row opened to its prompt alone, before chat.js, which paints a row with it. */
  ['media', 'claude-agent-prompt.js'],
  ['media', 'claude-status-room.js'],
  ['media', 'claude-diff-columns.js'],
  ['media', 'claude-row-context.js'],
  /* After claude-card-diff.js, whose partners it uses; before claude-diff-fold.js, which cuts with it. */
  ['media', 'claude-line-cut.js'],
  ['media', 'claude-diff-fold.js'],
  /* What a selection of a change's lines takes and copies, which chat.js follows the page with. */
  ['media', 'claude-diff-copy.js'],
  /* A change's lines laid out for a screen reader, which chat.js lays them out with. */
  ['media', 'claude-diff-spoken.js'],
  /* Raising a request card over the log on a low view; before claude-command-cap.js, which uses it for its cards. */
  ['media', 'claude-card-rise.js'],
  ['media', 'claude-command-cap.js'],
  ['media', 'command-odd.js'],
  ['media', 'command-lines.js'],
  /* A Claude Code shell call's command with its odd characters and programs marked, after command-odd.js, whose
     oddRanges() it uses. */
  ['media', 'claude-shell-words.js'],
  /* A Claude Code Monitor's row, which chat.js reads as window.ClaudeMonitorRow. */
  ['media', 'claude-monitor-row.js'],
  /* The line of a Claude Code Monitor that started, with its links, which chat.js reads as window.ClaudeMonitorStarted. */
  ['media', 'claude-monitor-started.js'],
  /* The line of a Claude Code Bash or PowerShell call that runs on in the background, which claude-monitor-started.js
     paints; chat.js reads it as window.ClaudeBgStarted. */
  ['media', 'claude-bg-started.js'],
  /* What a Claude Code Grep or Glob found, at its row's right, which chat.js reads as window.ClaudeSearchCount. */
  ['media', 'claude-search-count.js'],
  /* A Claude Code WebSearch's row besides its result count, which chat.js reads as window.ClaudeWebSearch. */
  ['media', 'claude-web-search.js'],
  /* A Claude Code NotebookEdit's row's name and link, which chat.js reads as window.ClaudeNotebookRow. */
  ['media', 'claude-notebook-row.js'],
  ['media', 'claude-diff-name.js'],
  ['media', 'claude-row-waits.js'],
  ['media', 'claude-count-lead.js'],
  ['media', 'claude-card-groups.js'],
  /* After claude-command-cap.js, whose measures it uses. */
  ['media', 'claude-box-cap.js'],
  /* After claude-command-cap.js, whose view it uses. */
  ['media', 'claude-perch.js'],
  /* After claude-command-cap.js, whose view of a card it uses; chat.js reads it as window.ClaudeAskRoom. */
  ['media', 'claude-ask-room.js'],
  /* The second answer ("Yes, and don't ask again") of a Claude Code question's card, which chat.js reads as
     window.ClaudeAskAlways. */
  ['media', 'claude-ask-always.js'],
  ['media', 'claude-pointer-leads.js'],
  /* Tab through the row under the message box in the order it is seen; it listens on the page for itself. */
  ['media', 'claude-footer-tab.js'],
  /* The program's version at the foot of the command menu, which chat.js reads as window.ClaudeVersionRow. */
  ['media', 'claude-version-row.js'],
  /* The tip under the wordmark on a Claude Code page with an empty conversation, which chat.js reads as
     window.ClaudeEmptyTips. */
  ['media', 'claude-empty-tips.js'],
  /* The day's Agent Tower tip under the wordmark on every agent's empty page, which chat.js reads as window.TowerTips. */
  ['media', 'tower-tips.js'],
  /* The Filter commands… field of the menu the / button opens, which chat.js reads as window.ClaudeCommandFilter. */
  ['media', 'claude-command-filter.js'],
  ['media', 'claude-file-name-link.js'],
  /* A command's output line by line, which chat.js draws its box with. */
  ['media', 'claude-out-lines.js'],
  /* After claude-out-lines.js, whose shapes of a line it uses. */
  ['media', 'claude-out-tail.js'],
  /* What a failed command printed, line by line, which chat.js draws its box with. */
  ['media', 'claude-failed-out.js'],
  /* Show less under a command's whole output on any agent's page; chat.js folds the box again with it. */
  ['media', 'claude-out-less.js'],
  /* Whether a shell call's command takes one row of its box, which chat.js marks the box's command with. */
  ['media', 'claude-shell-box.js'],
  /* A long shell command of one line folded in its box, which chat.js reads as window.ClaudeCommandFold. */
  ['media', 'claude-command-fold.js'],
  /* What a Claude Code command running in the foreground has printed so far, under its card, which chat.js asks for
     as it draws the card. */
  ['media', 'claude-live-box.js'],
  ['media', 'claude-command-edit.js'],
  /* After claude-command-edit.js, whose «U+XXXX» it uses. */
  ['media', 'claude-grant-shown.js'],
  /* What the second answer says of more than two rules and what a screen reader hears after it, which chat.js reads as
     window.ClaudeGrantWords. */
  ['media', 'claude-grant-words.js'],
  /* After claude-grant-words.js, whose way of writing out a character it uses; which chat.js reads as
     window.ClaudeInputBox. */
  ['media', 'claude-input-box.js'],
  /* The cards of a Grep, Glob, Search or Skill request, after claude-name-breaks.js and claude-grant-words.js, whose
     breaks and whose way of writing out a character it uses; which chat.js reads as window.ClaudeSearchCard. */
  ['media', 'claude-search-card.js'],
  /* The dialog of a change a Claude Code call proposes, which chat.js reads as window.ClaudeDiffPreview. */
  ['media', 'claude-diff-preview.js'],
  ['media', 'claude-thumb-colors.js'],
  ['media', 'claude-ended-fold.js'],
  /* What a declined, stopped or interrupted call's box shows of its result, which chat.js reads as
     window.ClaudeEndedWords. */
  ['media', 'claude-ended-words.js'],
  /* The new text a click on an Edit's file selects, which chat.js reads as window.ClaudeEditSearch. */
  ['media', 'claude-edit-search.js'],
  /* The states of the Claude Code request that waits first, which chat.js gives its cards. */
  ['media', 'claude-card-states.js'],
  /* Marks the bar under the log while a request card waits there, for claude-card-gap.css; it starts itself on a Claude
     Code, an OpenCode and a Codex page. */
  ['media', 'claude-card-gap.js'],
  /* The title button of a Claude Code conversation's header, which chat.js reads as window.ClaudePageHead. */
  ['media', 'claude-page-head.js'],
  /* The "plan" of a row of Claude's plan file as a link of its own, which chat.js reads as window.ClaudePlanLink. */
  ['media', 'claude-plan-link.js'],
  /* Where a long word in a reply may break, which chat.js renderMarkdown puts in. */
  ['media', 'claude-word-breaks.js'],
  /* A call's file name as a link of its own in the tab order, which chat.js reads as window.ClaudeNameLink. */
  ['media', 'claude-name-link.js'],
  /* The agent map's states on a Claude Code page (its own dot, the running marks, a finished agent's dot) and its new
     look on a Claude Code or OpenCode page, which chat.js reads as window.ClaudeMapStates and window.ClaudeMapLook;
     before the libraries, which keep highlight.js next to kit.js. */
  ['media', 'claude-map-states.js'],
  ['media', 'claude-map-look.js'],
  /* How a Claude Code page names a subagent's call in the agent map's details, which chat.js reads as
     window.ClaudeCallHead. */
  ['media', 'claude-call-head.js'],
  /* The words shown for a running subagent's progress in its agent map row, its call's row and its details, which
     chat.js reads as window.ClaudeSubagentProgress. */
  ['media', 'claude-subagent-progress.js'],
  /* A background command's row and a subagent's call row, which chat.js reads as window.ClaudeRunningRows. */
  ['media', 'claude-running-rows.js'],
  /* Focus view's rows of the subagents that run, which chat.js reads as window.ClaudeFocusAgents. */
  ['media', 'claude-focus-agents.js'],
  /* A subagent's steps under its call's row, which chat.js reads as window.ClaudeAgentSteps, and the names the Claude
     Code panel gives calls it draws in a plain tool row, which chat.js reads as window.ClaudeToolNames. */
  ['media', 'claude-agent-steps.js'],
  ['media', 'claude-tool-names.js'],
  /* The output of a command the program ran itself (such as /model), drawn as a note with its time and Copy, which
     chat.js reads as window.ClaudeCommandNote; after page-extras.js, whose stamp and split it uses. */
  ['media', 'claude-command-note.js'],
  ['media', 'mermaid-view.js', 'library'],
  /* The agent map as a view in the conversation's place: its picture as Mermaid code (window.ChatMapGraph), and the
     view that draws it with graph-cards.js and takes clicks on its cards (window.ChatMapView), which chat.js makes. */
  ['media', 'agent-map-graph.js'],
  /* The same sections as tables, which the view shows in the picture's place (window.ChatMapTables). */
  ['media', 'agent-map-tables.js'],
  /* The cards and lines of the agent map view and of the dependency graph tab (window.GraphCards). */
  ['media', 'graph-cards.js'],
  ['media', 'agent-map-view.js'],
  ['markdown-it', 'markdown-it.umd.min.js'],
  /* Undo and Redo from VS Code's Edit menu and the Command Palette, which chat.js attaches as window.EditHistory; it uses
     no other page script, so it stays out of the run from kit.js to chat.js. */
  ['media', 'edit-history.js'],
  ['highlight', 'highlight.min.js'],
  /* Sketch's rows in the "+", "@" and "/" menus and the loading of its editor (SKETCH), which chat.js makes; it uses no
     other page script, so it stands before kit.js, which the files from kit.js up to chat.js follow in one
     unbroken run. */
  ['media', 'sketch.js', 'sketch'],
  /* What an OpenCode page's "Implement this plan?" question is about, which chat.js reads as window.OpenCodePlan; it
     uses no other page script, so it stands before kit.js too. */
  ['media', 'opencode-plan.js'],
  /* An OpenCode page's Review changes, which chat.js makes as window.OpenCodeChanges; it uses no other page script, so
     it stands before kit.js too. */
  ['media', 'opencode-changes.js'],
  ['media', 'enter-keys.js'],
  /* The editing keys and the right-click menu of the page's boxes (media/edit-keys.js), which chat.js and composer.js
     read as window.EditKeys; it uses no other page script. */
  ['media', 'edit-keys.js'],
  /* The timing of the keys typed into the message box (agentTower.chat.typingDelay), which chat.js makes as
     window.KeyTimes; it uses no other page script. */
  ['media', 'key-times.js'],
  ['media', 'kit.js'],
  ['media', 'composer.js'],
  ['media', 'context-ring.js'],
  ['media', 'context-usage.js'],
  ['media', 'plan-bar.js'],
  ['media', 'agent-own.js'],
  ['media', 'codex-turn.js'],
  /* What chat.js does on a page in Codex's look that no other page does (window.CodexChat): its pure functions, and the
     hooks chat.js makes from it on such a page. Before chat.js, which makes them. */
  ['media', 'codex-chat.js'],
  ['media', 'asks.js'],
  /* What chat.js does on an OpenCode page that no other page does (window.OpenCodeChat): the hooks and the modules
     chat.js makes from it on such a page. Before chat.js, which makes them. */
  ['media', 'opencode-chat.js'],
  ['media', 'plan-notes.js'],
  /* What chat.js does on a page of the panel look (a Claude Code or an OpenCode page) and on a Claude Code page alone,
     which chat.js makes as window.ClaudeChat and the logic module of chat.js reads claudeImageFile from: right before
     chat.js. */
  ['media', 'claude-chat.js'],
  ['media', 'chat.js'],
  ['rows', 'session-row.js'],
  ['media', 'history-list.js'],
  ['media', 'composer-fit.js'],
  ['media', 'pick-room.js'],
  ['media', 'working-room.js'],
].map(Object.freeze));

/*
 * What chat.css and chat.js hold is cut into style sheets and scripts of their own, each listed in STYLES or SCRIPTS at
 * its place: the parts every page shares are named chat-<part>.css and chat-<part>.js, and one page's parts after the
 * page, claude-chat.css, codex-chat.css, opencode-chat.css and antigravity-chat.css (or <page>-chat-<part>.css), the
 * same for scripts. No other file of the page has such a name. chatParts('style') gives the entries of STYLES that hold
 * what chat.css held, in the order the page loads them, and chatParts('script') those of SCRIPTS for chat.js. The plan's
 * tab (src/host/plan-preview.js) loads the style sheets among them as a chat page does, and the checks read each kind as
 * one text (test/ui/page-text.js).
 */
const PARTS = Object.freeze({
  style: /^(?:chat|chat-[a-z0-9]+(?:-[a-z0-9]+)*|(?:claude|codex|opencode|antigravity)-chat(?:-[a-z0-9]+)*)\.css$/,
  script: /^(?:chat|chat-[a-z0-9]+(?:-[a-z0-9]+)*|(?:claude|codex|opencode|antigravity)-chat(?:-[a-z0-9]+)*)\.js$/,
});
function chatParts(kind) {
  if (!Object.prototype.hasOwnProperty.call(PARTS, kind)) throw new Error(`chatParts: no such kind ${kind}`);
  return (kind === 'style' ? STYLES : SCRIPTS).filter((e) => e[0] === 'media' && PARTS[kind].test(e[1]));
}

/* The two files the package makes of them, in FOLDERS.bundle. */
const BUNDLE = Object.freeze({ style: 'page.css', script: 'page.js' });

/*
 * The Sketch editor's files, which a page loads the first time Sketch opens (media/sketch.js) and never before, so they
 * are not among STYLES and SCRIPTS: the library it erases with, its style sheet and its scripts, each after those it
 * uses. This is the one list that names them. The package makes its own files into `bundle`'s two, in FOLDERS.bundle
 * (build/pack-stage.js); the library stays a file of its own.
 */
const SKETCH = Object.freeze({
  library: Object.freeze(['polygon-clipping', 'polygon-clipping.umd.min.js']),
  styles: Object.freeze([['media', 'sketch-editor.css']].map(Object.freeze)),
  scripts: Object.freeze([
    ['media', 'sketch-doc.js'],
    ['media', 'sketch-erase.js'],
    ['media', 'sketch-text.js'],
    ['media', 'sketch-editor.js'],
    ['media', 'sketch-view.js'],
    ['media', 'sketch-ui.js'],
  ].map(Object.freeze)),
  bundle: Object.freeze({ style: 'sketch.css', script: 'sketch.js' }),
});
/* The addresses media/sketch.js loads the editor from, in their order, one string with a space between them, for its
   tag's data-sketch: the library (left out while it is not installed), then the style sheet and the scripts, or the
   package's bundle of them. uri() and has() take the same form as in tags(). */
function sketchFiles({ uri, has = () => true, withBundle = false }) {
  const [lib, file] = SKETCH.library;
  const library = has(lib, file) ? [uri(lib, file)] : [];
  if (withBundle) return [uri('bundle', SKETCH.bundle.style), ...library, uri('bundle', SKETCH.bundle.script)].join(' ');
  return [...library, ...SKETCH.styles.map((e) => uri(e[0], e[1])), ...SKETCH.scripts.map((e) => uri(e[0], e[1]))].join(' ');
}

/* Whether the package's bundle is in the chat folder `chatDir` (a path), as it is once the package is built. Once found
   it is taken to stay: a page built again while one of its files cannot be read still asks for the bundle, which its
   webview's folders were set for. */
const found = new Set();
function bundled(chatDir) {
  const dir = typeof chatDir === 'string' && chatDir ? path.join(chatDir, ...FOLDERS.bundle) : '';
  if (!dir) return false;
  if (!found.has(dir) && fs.existsSync(path.join(dir, BUNDLE.style)) && fs.existsSync(path.join(dir, BUNDLE.script))) found.add(dir);
  return found.has(dir);
}

/* The folders the page loads files from, for its webview's localResourceRoots: with the bundle, its own folder, the
   icon font's, which the style sheet names, and mermaid's; and in both, the pictures it shows by their address and the
   Sketch editor's library. */
function roots(withBundle) {
  return withBundle ? ['bundle', 'codicons', 'mermaid', 'images', 'polygon-clipping']
    : ['media', 'markdown-it', 'codicons', 'highlight', 'rows', 'mermaid', 'images', 'polygon-clipping'];
}

/* The page's tags, one a line: { styles, scripts }. uri(folder, file) is a file's address for the page and has(folder,
   file) whether a library's file is installed; attrs holds each attribute's value, '' for none. */
function tags({ uri, has = () => true, attrs = {}, withBundle = false }) {
  const attr = (names) => names.map((n) => (attrs[n] ? ` data-${n}="${attrs[n]}"` : '')).join('');
  if (withBundle) {
    const names = SCRIPTS.filter((e) => e[2]).map((e) => e[2]);
    return {
      styles: `<link rel="stylesheet" href="${uri('bundle', BUNDLE.style)}">`,
      scripts: `<script src="${uri('bundle', BUNDLE.script)}"${attr(names)}></script>`,
    };
  }
  const shown = (e) => OWN.has(e[0]) || has(e[0], e[1]);
  return {
    styles: STYLES.filter(shown).map((e) => `<link rel="stylesheet" href="${uri(e[0], e[1])}">`).join('\n'),
    scripts: SCRIPTS.filter(shown).map((e) => `<script src="${uri(e[0], e[1])}"${attr(e[2] ? [e[2]] : [])}></script>`).join('\n'),
  };
}

/* A file's path relative to the extension's folder, with '/': chat/media/chat.js, node_modules/…, src/page/…. */
function inExtension(folder, file) {
  return path.posix.normalize(['chat', ...FOLDERS[folder], file].join('/'));
}

/* Where each file's text starts in the bundle's script `text`, the files joined as they are: [[line, file name]], lines
   counted from 1. Each file follows a comment line naming it ("page file: <path>"), and a file run in a function of its
   own a line more (build/pack-stage.js). */
const MARK = /^\/\*! page file: (\S+) \*\/$/;
function starts(text) {
  const lines = String(text).split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = MARK.exec(lines[i]);
    if (m) out.push([i + 2 + (/^try \{ \(function \(\) \{$/.test(lines[i + 1] || '') ? 1 : 0), m[1].split('/').pop()]);
  }
  return out;
}

/* A place in the bundle's script as a page's error names it, "page.js:<line>:<column>", as the place in the file it
   came from, "chat.js:<line>:<column>", by the bundle's `list` of starts; any other place as it is. */
const AT = new RegExp(`^${BUNDLE.script.replace(/\./g, '\\.')}:(\\d+):(\\d+)$`);
function placed(list, at) {
  const m = AT.exec(String(at || ''));
  if (!m) return at;
  const part = list.filter((s) => s[0] <= Number(m[1])).pop();
  return part ? `${part[1]}:${Number(m[1]) - part[0] + 1}:${m[2]}` : at;
}
const placeIn = (text, at) => placed(starts(text), at);

/*
 * A source map, read for finding places (build/pack-stage.js writes one beside each of the package's scripts):
 * { sources, lines, from, asIs }, `lines` each line's segments as written, `from` the source, line and column each line
 * starts counting from, since a segment's numbers count from the segment before, across lines, and `asIs` the sources
 * put in the script as they are (x_asIs), a line of which is the file's line, column for column.
 */
const B64_OF = new Map([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((c, i) => [c, i]));
function unvlq(text) {
  const out = [];
  let v = 0, shift = 0;
  for (const c of text) {
    const digit = B64_OF.get(c);
    if (digit === undefined) return [];
    v += (digit & 31) << shift;
    if (digit & 32) shift += 5;
    else { out.push(v & 1 ? -(v >>> 1) : v >>> 1); v = 0; shift = 0; }
  }
  return out;
}
function mapOf(text) {
  const map = JSON.parse(text);
  if (!map || map.version !== 3 || !Array.isArray(map.sources) || typeof map.mappings !== 'string') return null;
  const lines = map.mappings.split(';');
  const from = [];
  let source = 0, line = 0, column = 0;
  for (const l of lines) {
    from.push([source, line, column]);
    for (const seg of l.split(',')) {
      const f = seg ? unvlq(seg) : [];
      if (f.length >= 4) { source += f[1]; line += f[2]; column += f[3]; }
    }
  }
  return { sources: map.sources, lines, from, asIs: new Set(Array.isArray(map.x_asIs) ? map.x_asIs : []) };
}
/* Where the column `column` of the line `line` (both from 0) came from: [source, line, column], from the segment that
   starts there or the last one before it, or in a file put in as it is, the same column of its line. null where no
   segment names a place. */
function sourceOf(map, line, column) {
  if (!map || line < 0 || line >= map.lines.length) return null;
  let [source, l, c] = map.from[line];
  const segs = map.lines[line].split(',').filter(Boolean);
  let at = 0, found = null;
  for (const seg of segs) {
    const f = unvlq(seg);
    if (!f.length) return null;
    at += f[0];
    if (f.length >= 4) { source += f[1]; l += f[2]; c += f[3]; }
    if (at > column) break;
    found = f.length >= 4 ? [source, l, c, at] : null;
  }
  if (!found) return null;
  return [found[0], found[1], map.asIs.has(found[0]) ? found[2] + column - found[3] : found[2]];
}

/* The same for the bundle in the chat folder `chatDir`, read once: by the source map beside the script, the page's or
   the Sketch editor's, where there is one, and else by the page's script's file marks. */
const AT_BUNDLE = new RegExp(`^(${[BUNDLE.script, SKETCH.bundle.script].map((f) => f.replace(/\./g, '\\.')).join('|')}):(\\d+):(\\d+)$`);
const readOf = new Map();
function place(chatDir, at) {
  const m = AT_BUNDLE.exec(String(at || ''));
  if (!m || typeof chatDir !== 'string' || !chatDir) return at;
  const file = path.join(chatDir, ...FOLDERS.bundle, m[1]);
  if (!readOf.has(file)) {
    let map = null;
    try { map = mapOf(fs.readFileSync(`${file}.map`, 'utf8')); } catch (_) { map = null; }
    let list = [];
    if (!map && m[1] === BUNDLE.script) {
      try { list = starts(fs.readFileSync(file, 'utf8')); } catch (_) { list = []; }
    }
    readOf.set(file, { map, list });
  }
  const { map, list } = readOf.get(file);
  if (!map) return m[1] === BUNDLE.script ? placed(list, at) : at;
  const from = sourceOf(map, Number(m[2]) - 1, Number(m[3]) - 1);
  if (!from || typeof map.sources[from[0]] !== 'string') return at;
  return `${map.sources[from[0]].split('/').pop()}:${from[1] + 1}:${from[2] + 1}`;
}

module.exports = { FOLDERS, OWN, STYLES, SCRIPTS, PARTS, chatParts, BUNDLE, SKETCH, sketchFiles, bundled, roots, tags, inExtension, starts, placeIn,
  place };
