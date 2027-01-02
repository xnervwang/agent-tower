// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the chat page (media/chat.js) does on a page of the panel look, a Claude Code, OpenCode or Antigravity page
 * (data-look="panel"), that a Codex page does not, and what it does on a Claude Code page alone. Its pure functions are
 * for the tests (require) and for chat.js's logic module. create(S) is for the page: chat.js calls it once on such a
 * page with the names of its own that S gives, and it gives back `names`, the modules chat.js reads by those names
 * (null where the page has none), and the hooks chat.js asks for with hook(name) where it would otherwise branch on the
 * page: the panel look's on both of its pages, a Claude Code page's on that page alone. A Codex page makes none of it,
 * so hook() gives null there and chat.js keeps its shared way.
 *
 * create's body keeps the indent of the top of chat.js's page closure, so the lines moved here from there read as they
 * did there.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeChat = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The image file a Claude Code page takes the address `raw` of a reply's image for, as the Claude Code panel reads one:
     it ends in an image's extension and, decoded, is itself, with no colon, backslash or control character and not
     starting with two slashes; else ''. */
  function claudeImageFile(raw) {
    const s = String(raw || '');
    if (!/\.(?:png|jpe?g|gif|webp|bmp|ico|avif|svg)$/i.test(s) || /[?#%]/.test(s)) return '';
    if (/[:\\\x00-\x1f\x7f-\x9f\s]/.test(s) || s.startsWith('//')) return '';
    return s;
  }

  /* The part of chat.js a page of the panel look makes: `S` holds the names of chat.js's its modules and hooks use. */
  function create(S) {
  const { AGENT, LOOK, window, P, O, C, api, el, put, inFolder,
    CWDS, winCwds, CLAUDE_ALWAYS, nodes, turnLast, callFiguresInto, replyActions, ownRow, fill, childWaits, scheduleEnd } = S;
  /* Claude Code's request card as the Claude Code panel's new look draws a file's change, its place menu, and Enter
     answering it (claude-request-card.js). The host says what a review in the diff tab left of a change ('diffReview'),
     kept by request until the request is answered. */
  const RC = AGENT === 'Claude Code' && window.ClaudeRequestCard ? window.ClaudeRequestCard : null;
  /* A Claude Code command the user can change on its card before allowing it (claude-command-edit.js). */
  const CE = AGENT === 'Claude Code' && window.ClaudeCommandEdit ? window.ClaudeCommandEdit : null;
  /* The box of the fields of a Claude Code request's input, for a tool the Claude Code panel has no card of its own for
     (claude-input-box.js). */
  const IB = AGENT === 'Claude Code' && window.ClaudeInputBox ? window.ClaudeInputBox : null;
  /* The cards of a Claude Code Grep, Glob, Search or Skill request (claude-search-card.js). */
  const SC = AGENT === 'Claude Code' && window.ClaudeSearchCard ? window.ClaudeSearchCard : null;
  /* The dialog of a change a Claude Code call proposes while its request waits with its card folded
     (claude-diff-preview.js). */
  const DPV = AGENT === 'Claude Code' && window.ClaudeDiffPreview ? window.ClaudeDiffPreview : null;
  /* How a call's row marks and counts the lines of its change on a Claude Code or OpenCode page, as the Claude Code
     panel's new look and its request card do: a minus sign (U+2212) before a line removed and before the count of
     those removed (claude-request-card.js signOf, countParts). */
  const MARKS = LOOK === 'panel' && window.ClaudeRequestCard ? window.ClaudeRequestCard : null;
  /* Esc on a waiting request's card on a Claude Code or OpenCode page, as the Claude Code panel's new look takes it: on
     its answers it declines the request, and in the box for other words a Claude Code card has, the box's words go to
     the message box (claude-request-card.js escapeWords, cardEscape). */
  const CESC = LOOK === 'panel' && window.ClaudeRequestCard ? window.ClaudeRequestCard : null;
  /* The words a count has before its numbers there ("3 lines · ", "Up to "; claude-count-lead.js). */
  const CLEAD = LOOK === 'panel' && window.ClaudeCountLead ? window.ClaudeCountLead : null;
  /* A file's call row as the Claude Code panel's new look draws it on a Claude Code or OpenCode page: its name whole,
     its folder cut at its start (tool-file-row.js). */
  const FR = LOOK === 'panel' && window.ToolFileRow ? window.ToolFileRow : null;
  /* A failed command's words and an MCP call's words as one run, with what an MCP call works on in a part of its own,
     as the Claude Code panel's new look writes them on a Claude Code or OpenCode page (claude-call-heads.js). */
  const HD = LOOK === 'panel' && window.ClaudeCallHeads ? window.ClaudeCallHeads : null;
  /* What a wake-up's, a scheduled job's and a todo list's row says, and an MCP call's result in JSON listed field by
     field, as the Claude Code panel's new look draws them on a Claude Code page (claude-call-says.js). */
  const CSAY = AGENT === 'Claude Code' && window.ClaudeCallSays ? window.ClaudeCallSays : null;
  /* A long shell command of one line folded to its first rows in its box, with Show more and Open in editor under it, as
     the Claude Code panel's new look folds it, on a Claude Code or OpenCode page (claude-command-fold.js). */
  const CFD = LOOK === 'panel' && window.ClaudeCommandFold ? window.ClaudeCommandFold : null;
  /* A Monitor's row as the Claude Code panel's new look draws it on a Claude Code page (claude-monitor-row.js). */
  const MR = AGENT === 'Claude Code' && window.ClaudeMonitorRow ? window.ClaudeMonitorRow : null;
  /* What a Grep or a Glob found, at its row's right, a button that opens its whole result or folds the list of files it
     found under the row (claude-search-count.js). */
  const SCT = AGENT === 'Claude Code' && window.ClaudeSearchCount ? window.ClaudeSearchCount : null;
  /* A WebSearch's row as the panel draws it: no input box, what a search that lists no page gave the model, shown open
     from the start, and under the head the sites its pages are on and the sites it is limited to or kept off ("Only
     on", "Not on") (claude-web-search.js). */
  const WS = AGENT === 'Claude Code' && window.ClaudeWebSearch ? window.ClaudeWebSearch : null;
  /* A NotebookEdit's row named as the panel names it, its notebook and cell a link (claude-notebook-row.js). */
  const NBR = AGENT === 'Claude Code' && window.ClaudeNotebookRow ? window.ClaudeNotebookRow : null;
  /* A background command's row and a subagent's call row as the Claude Code panel's new look draws them, on a Claude
     Code page that uses that look (claude-running-rows.js). */
  const CLR = AGENT === 'Claude Code' && window.ClaudeRunningRows ? window.ClaudeRunningRows : null;
  /* A subagent's steps under the row of the call that started it while the turn that waits for it runs, as the Claude
     Code panel's new look draws a subagent's own messages (claude-agent-steps.js). */
  const CAS = AGENT === 'Claude Code' && window.ClaudeAgentSteps ? window.ClaudeAgentSteps : null;
  /* The names the Claude Code panel's new look gives calls it draws in a plain tool row ("Send message", "Create
     task"), and the row of a call that moves the session into a worktree or out of it (claude-tool-names.js). */
  const TN = AGENT === 'Claude Code' && window.ClaudeToolNames ? window.ClaudeToolNames : null;
  /* A write of a whole file as the Claude Code panel's new look draws a new file, on a Claude Code or OpenCode page:
     its lines numbered, no fill, no plus sign (claude-whole-file.js, drawChange). */
  const WF = LOOK === 'panel' && window.ClaudeWholeFile ? window.ClaudeWholeFile : null;
  /* Open in editor in place of Open diff on a write's row that shows its whole text (claude-write-open.js). */
  const WO = LOOK === 'panel' && window.ClaudeWriteOpen ? window.ClaudeWriteOpen : null;
  /* What a screen reader calls a change's lines on a Claude Code or OpenCode page (claude-diff-name.js). */
  const DN = LOOK === 'panel' && window.ClaudeDiffName ? window.ClaudeDiffName : null;
  /* What a screen reader calls an open request's card and its details on a Claude Code or OpenCode page
     (claude-card-groups.js). */
  const CG = LOOK === 'panel' && window.ClaudeCardGroups ? window.ClaudeCardGroups : null;
  /* The figure on the top edge of an open request card on a Claude Code page in the new look (claude-perch.js). */
  const PERCH = AGENT === 'Claude Code' && window.ClaudePerch ? window.ClaudePerch : null;
  /* The second answer ("Yes, and don't ask again") of a Claude Code question's card, under its main button
     (media/claude-ask-always.js). */
  const AAL = AGENT === 'Claude Code' && window.ClaudeAskAlways ? window.ClaudeAskAlways : null;
  /* How a call ended and the arrow after it as one button that folds the row's change, on a Claude Code or OpenCode page
     (claude-ended-fold.js). */
  const EFOLD = LOOK === 'panel' && window.ClaudeEndedFold ? window.ClaudeEndedFold : null;
  /* The columns of a change's numbers and signs on a Claude Code or OpenCode page, as the Claude Code panel's new look
     lays them out (claude-diff-columns.js, drawChange). */
  const DC = LOOK === 'panel' && window.ClaudeDiffColumns ? window.ClaudeDiffColumns : null;
  /* The unchanged lines an edit's or a write's row shows around its change on a Claude Code or OpenCode page, as the
     Claude Code panel's new look keeps them (claude-row-context.js). */
  const RX = LOOK === 'panel' && window.ClaudeRowContext ? window.ClaudeRowContext : null;
  /* A failed edit's or write's row on a Claude Code or OpenCode page, as the Claude Code panel's new look draws it: Failed
     at its right, its result's words above its change (claude-edit-failure.js). */
  const EF = LOOK === 'panel' && window.ClaudeEditFailure ? window.ClaudeEditFailure : null;
  /* The words a Claude Code page's rows end in where the Claude Code panel's new look words them by what the program
     says of the call: Not applied, Failed or none for a call declined where the program did not say why, a failed
     command's exit code only from its result's first line (claude-end-words.js). */
  const CEW = AGENT === 'Claude Code' && window.ClaudeEndWords ? window.ClaudeEndWords : null;
  /* On a Claude Code page, the sentence the panel writes in a call's box for why it was turned down, whether by the
     settings, a hook, a mode, auto mode or the program (claude-refusal-words.js). */
  const RW = AGENT === 'Claude Code' && window.ClaudeRefusalWords ? window.ClaudeRefusalWords : null;
  /* The working line's words and the note under it while the agent retries a model call, on a Claude Code or OpenCode
     page, as the Claude Code panel's new look writes them (retry-note.js). */
  const RN = LOOK === 'panel' && window.ChatRetryNote ? window.ChatRetryNote : null;
  /* Where an MCP tool's question and what the second answer allows may wrap, as the panel's new look breaks a name
     (claude-name-breaks.js). */
  const NB = AGENT === 'Claude Code' && window.ClaudeNameBreaks ? window.ClaudeNameBreaks : null;
  /* A search's row with its pattern a part of its own on a Claude Code or OpenCode page, as the Claude Code panel's new
     look draws a Grep or a Glob (claude-search-row.js). */
  const SR = LOOK === 'panel' && window.ClaudeSearchRow ? window.ClaudeSearchRow : null;
  /* A change's row that opens nothing while its own permission request waits with its card open, on a Claude Code or
     OpenCode page, as the Claude Code panel's new look holds it (claude-row-waits.js). */
  const HR = LOOK === 'panel' && window.ClaudeRowWaits ? window.ClaudeRowWaits : null;
  /* The new text a click on an Edit's file selects in it on a Claude Code or OpenCode page, as the panel opens that
     file (claude-edit-search.js). */
  const EQ = LOOK === 'panel' && window.ClaudeEditSearch ? window.ClaudeEditSearch : null;
  /* The lines a Claude Code Read reads, after its file's name and at its row's right, as the panel's new look writes
     them (claude-read-lines.js). */
  const RL = AGENT === 'Claude Code' && window.ClaudeReadLines ? window.ClaudeReadLines : null;
  /* How a Claude Code page names a call by the head of its row, as the panel does (claude-call-head.js): a subagent's
     calls in its details and in its steps under its Agent call's row, and the words of the main conversation's rows
     of a command with no description and of a tool Claude Code does not have. callHeadOf below gives it what it needs
     from the page: the names its rows give tools, the conversation's folder and the heads of the calls of MCP tools,
     notebooks and reads. */
  const CALLHEAD = AGENT === 'Claude Code' && TN && window.ClaudeCallHead ? window.ClaudeCallHead : null;
  /* On a Claude Code page, what a running subagent is doing, read from the program's progress messages as the Claude
     Code panel reads them (claude-subagent-progress.js), for its row on the agent map's list, the right end of its
     call's row, and its details' line where no call is named. */
  const SPROG = AGENT === 'Claude Code' && TN && window.ClaudeSubagentProgress ? window.ClaudeSubagentProgress : null;
  /* A Claude Code Read's row or an OpenCode read's, a line that opens nothing, as the panel's new look draws it (claude-read-row.js). */
  const RR = LOOK === 'panel' && window.ClaudeReadRow ? window.ClaudeReadRow : null;
  /* A Claude Code Agent call's row opens to its prompt alone (claude-agent-prompt.js). */
  const AP = AGENT === 'Claude Code' && window.ClaudeAgentPrompt ? window.ClaudeAgentPrompt : null;
  /* The room a Claude Code or OpenCode row's words keep at the end of a whole folder's first line (claude-status-room.js). */
  const SRM = LOOK === 'panel' && window.ClaudeStatusRoom ? window.ClaudeStatusRoom : null;
  /* The "plan" of a row of Claude's plan file, a link of its own with its tip on the keys (claude-plan-link.js). */
  const PL = AGENT === 'Claude Code' && window.ClaudePlanLink ? window.ClaudePlanLink : null;
  /* Any other call's file name, a link of its own that Tab reaches (claude-name-link.js). */
  const NL = LOOK === 'panel' && window.ClaudeNameLink ? window.ClaudeNameLink : null;
  /* The output of a command the program ran by itself, drawn as a note with its time and Copy
     (claude-command-note.js). */
  const CN = LOOK === 'panel' && window.ClaudeCommandNote ? window.ClaudeCommandNote : null;
  /* That card's lines in the colours of their code, with the characters a changed line changed marked
     (claude-card-diff.js), and so the lines of an edit's or a write's row on a Claude Code or OpenCode page
     (rowPainter) and a reply's code blocks there; the theme's colours are asked for once the first of them is drawn. */
  const CD = LOOK === 'panel' && window.ClaudeCardDiff ? window.ClaudeCardDiff : null;
  /* A Claude Code conversation's states as the Claude Code panel draws them (claude-map-states.js). */
  const MS = AGENT === 'Claude Code' ? window.ClaudeMapStates || null : null;
  /* A Claude Code or OpenCode conversation's pill, subagent rows and subagent details as the Claude Code panel's new
     look draws them (claude-map-look.js). */
  const ML = LOOK === 'panel' ? window.ClaudeMapLook || null : null;
  /* On a Claude Code or OpenCode page the keys stay where they are while the menu is open (media/model-menu-focus.js),
     as the Claude Code panel's model button keeps them: on the model button, a combobox named as the panel's that names
     the lit row of the list, or on an OpenCode page in the filter box; the menu is no dialog of its own. */
  const MF = LOOK === 'panel' && window.ModelMenuFocus ? window.ModelMenuFocus : null;
  /* A Claude Code page's pill names its Default, picked or run with no model picked, and a model named by its family
     alone by the model the program resolves it to, as the Claude Code panel's pill does (media/claude-model-name.js). */
  const MN = AGENT === 'Claude Code' && window.ClaudeModelName ? window.ClaudeModelName : null;
  const SP = AGENT === 'Claude Code' && window.ClaudeStartPills ? window.ClaudeStartPills : null;
  const MPK = AGENT === 'Claude Code' && window.ClaudeModePicks ? window.ClaudeModePicks : null;
  /* A Claude Code or OpenCode page's levels are one slider (media/effort-slider.js), as the Claude Code panel's; a Codex
     page keeps Codex's buttons. */
  const ES = LOOK === 'panel' && window.EffortSlider ? window.EffortSlider : null;
  const VR = LOOK === 'panel' && window.ClaudeVersionRow ? window.ClaudeVersionRow : null;
  /* The hooks for chat.js's items. A Claude Code page's reply or call row with `stamped` has its time and what follows
     it on the line in a box of their own, `stamp` (metaRow). */
  function stampedMeta(meta, time) {
    const stamp = el('span', 'stamp');
    stamp.appendChild(time);
    meta.appendChild(stamp);
    return { meta, time, stamp };
  }
  /* Whether a row's time `shown` is the span from its start to its end, which has no delay after it (stampIn). */
  function timeSpans(shown) {
    return !!shown;
  }
  /* Whether the message row `item` was drawn at another time before (`prev`), the time its turn's delays were measured
     from in `turnSent` (chat.js sentMoved). */
  function sentTimeMoved(prev, item, turnSent) {
    return !!prev && prev.kind === 'user' && item.turn != null && prev.turn === item.turn
      && !!prev.at && !!item.at && prev.at !== item.at && turnSent.get(item.turn) === prev.at;
  }
  /* A question's header that went to another question than `from` takes the focus on to that question's answer
     (`focusAnswer`), as the Claude Code panel's does. */
  function headerFocus(entry, from, focusAnswer) {
    if (entry.qPage !== from) focusAnswer(entry.qPage);
  }
  /* Whether a Claude Code question's card is headed by the questions' headers: in the new look (ccAskCard). */
  function askTabs(newLook) {
    return newLook;
  }
  /* Whether call `it`'s output is a PowerShell command's, drawn as a shell command's (showOutput). */
  function powerShellOut(it) {
    return it.name === 'PowerShell';
  }
  /* What a command that did not fail printed is drawn line by line, as the panel's new look draws it: the page's
     ClaudeOutLines for a shell call that did not fail (showOutput's OL). */
  function outLines(shell, it) {
    return shell && it.state !== 'error' ? window.ClaudeOutLines : null;
  }
  /* The warnings about line endings a git command printed, folded into one line over the rest (showOutput). */
  function outWarnings(entry, warned, it) {
    if (window.ClaudeOutHints) window.ClaudeOutHints.paintWarnings(entry, warned, () => api.postMessage({ type: 'openToolPart', itemId: it.id, part: 'output' }));
  }
  /* What a command that failed printed, drawn line by line with its errors in the error ink (showOutput's FO). */
  function failedOut(it, ended, shell, entry, result) {
    return it.state === 'error' && !ended && window.ClaudeFailedOut
      && window.ClaudeFailedOut.takes(it.name, shell && (entry.exitAtEnd || entry.exitKept), result) ? window.ClaudeFailedOut : null;
  }
  /* The height a Claude Code scheduled prompt's head takes above its words in the fold, 0 for any other message
     (firedRoom). */
  function firedHeadRoom(entry) {
    if (!entry.el.classList.contains('fired')) return 0;
    const cs = window.getComputedStyle(entry.meta);
    return entry.meta.getBoundingClientRect().height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
  }
  /* The hooks for chat.js's Run in background on a call's card. Whether the turn's last row is a call you stopped, one
     whose row already ends in Stopped or Interrupted, a request the call waited on standing for its call
     (stoppedCallEnds). */
  function stoppedLastCall(turn) {
    let last = turnLast.get(turn);
    if (last && last.item && last.item.kind === 'permission' && last.item.toolItem) last = nodes.get(last.item.toolItem);
    if (!last || !last.item || last.item.kind !== 'tool') return false;
    const o = P.outcomeOf(AGENT, last.item);
    return !!o && (o.label === 'Stopped' || o.label === 'Interrupted');
  }
  /* A Bookmark button's hover and its name for a screen reader, in the Claude Code panel's words, `on` once pressed
     (replyActions, paintMark). */
  function markTip(on) {
    return on ? 'Remove bookmark' : 'Bookmark response';
  }
  /* A reply's time line carries the model, and so does a narration's (fill). */
  function textFigures(entry, item) {
    if (item.kind === 'text' || entry.narration === true) callFiguresInto(entry, item);
  }
  /* Each block of a reply has Copy and Bookmark, as the Claude Code panel has them under each of its messages, not
     only the turn's last (fill). */
  function blockActions(entry, item) {
    if (item.kind === 'text') replyActions(entry);
  }
  /* Whether an edit or a write Claude Code runs with no request (accept edits, auto mode) counts its change, its row
     closed until clicked, before its result comes, as the Claude Code panel's row does then (fill's unasked). */
  function runsUnasked(item, card, freed) {
    return item.state === 'running' && !item.permissionItem && !card && !freed;
  }
  /* The row Claude Code's panel draws of its own for a call (fill's own). */
  function ownCallRow(item) {
    return ownRow(item);
  }
  /* The row an Antigravity page draws of its own for a call (fill's own): agy's read of a skill's SKILL.md is the skill's
     row, "Skill" and its name, as a Claude Code page heads a call of its Skill tool, since agy loads a skill by reading
     that file (O.agySkillRow); any other call keeps its own row. */
  function skillCallRow(item) {
    return O.agySkillRow(item);
  }
  /* Whether the call is one of an MCP tool's, whose box's text is a size larger than other calls' (fill). */
  function mcpCallRow(item) {
    return /^mcp__/.test(String(item.name || ''));
  }
  /* A ReportFindings call as the Claude Code panel's Report findings card (fill's review). */
  function findingsCard(item) {
    return P.codeReview(item, inFolder, CWDS.length > 0);
  }
  /* The number of questions the call's question asks, which name its row once there are several (fill). */
  function askedCount(asked) {
    return asked && asked.item ? (asked.item.fields || []).length : 0;
  }
  /* A file's path that is not tidy written as it is, from its start (FR.keepsWhole), and a character that turns the
     direction of the text around it as its escape, the folder's in a box (FR.paintFolder), as the panel writes them;
     the last argument holds the words fill has worked out for the row (fill). */
  function fileRowWords(entry, item, { named, said, where, parts, search, FL }) {
    if (!FR) return;
    const whole = !!item.file && FR.keepsWhole(item.name, item.file.path);
    const shown = whole ? (named ? named.summary : item.summary) || '' : said;
    const at = whole ? item.file.path : where;
    const kept = !whole ? parts : at && !search && shown.startsWith(at) ? { ...P.pathParts(at), rest: shown.slice(at.length) } : null;
    put(entry.summary, FR.escaped(kept ? kept.name + kept.rest : shown));
    if (entry.dirWords) FR.paintFolder(entry.dir, entry.dirWords, kept ? kept.dir : '', !!kept && (whole || FR.isWhole(item.file.path, at)), true);
    entry.dir.hidden = !(kept && kept.dir);
    /* A NotebookEdit's, a Grep's, a Glob's and a Monitor's words have no hover, as the panel's have none. */
    const tip = FL && FL.TIPLESS && FL.TIPLESS.has(item.name) ? '' : FR.escaped(item.summary || '');
    if (entry.summary.title !== tip) entry.summary.title = tip;
  }
  /* What an MCP call works on, written with its escapes as the row's other words are (fill). */
  function escapedWords(on) {
    return FR ? FR.escaped(on) : on;
  }
  /* Whether a command that ran on in the background until a TaskStop stopped it says Stopped (fill's bgStopped). */
  function backgroundStopped(item) {
    return P.isShell(item.name) && item.state === 'done' && item.backgroundOutcome === 'stopped';
  }
  /* Whether one that failed there says Failed in a failed call's pill, as the panel marks it (fill's bgFailed), on an
     OpenCode page as on a Claude Code page, beside the Stopped of one that was stopped. */
  function backgroundFailed(item) {
    return P.isShell(item.name) && item.state === 'done' && item.backgroundOutcome === 'failed';
  }
  /* Whether "No problems reported", Fetched, or No findings with nothing else to show is the whole of a done row that
     was not declined, as on the Claude Code panel (fill's oneLine). */
  function wholeRowLine(item, problems, own, review) {
    return (!!problems && problems.none)
      || (!!own && item.name === 'WebFetch' && item.fetched === true) || (!!review && !!review.view && !review.view.findings.length && !review.view.output);
  }
  /* The editor's problems and a card of findings open from the start, the problems' box without OUT, as the Claude Code
     panel's new look draws them (fill). */
  function problemsRow(entry, problems, review) {
    entry.el.classList.toggle('diag-row', !!problems);
    entry.el.classList.toggle('tool-card', (!!problems && problems.rows.length > 0) || (!!review && !!review.view));
  }
  /* A group named for its file, as the Claude Code panel's new look names a call's change (claude-diff-name.js; fill). */
  function nameRowChange(entry, change, item) {
    if (DN) DN.nameRow(entry.diffBox, change, item, { wf: WF, claude: AGENT === 'Claude Code' });
  }
  /* An artifact's link goes into the call's body over its output, after what the call did, as the panel's new look
     writes it: "Created: Open artifact ↗" (fill). */
  function artifactLineIn(entry) {
    entry.artifactLine = el('div', 'tool-artifact-line');
    entry.artifactWord = el('span', 'tool-artifact-word');
    const tail = el('span', 'tool-artifact-tail');
    tail.append(entry.artifactAct);
    entry.artifactLine.append(entry.artifactWord, ': ', tail);
    entry.outBox.before(entry.artifactLine);
  }
  /* The words you gave when you declined the call, a box of their own under its command (fill's yours). */
  function declinedReason(declined, feedback) {
    return declined && declined.label === 'Declined' && !feedback ? declined.reason : '';
  }
  /* Whether a shell call one row long is a refused one, which a hook, a rule or Don't ask mode refused, whose row says
     why (fill). */
  function shellRefused(item) {
    return window.ClaudeShellBox.refused(item);
  }
  /* A running command's box of its live output (claude-live-box.js; fill). */
  function paintLiveBox(entry, item, ccShell) {
    if (window.ClaudeLiveBox) window.ClaudeLiveBox.paint(entry, item, ccShell, (m) => api.postMessage(m), scheduleEnd);
  }
  /* A call's row has no hover on its head, as the panel's has none: what the head does shows by its arrow and is said
     by its aria-expanded (fill). */
  function headNoTip(entry) {
    entry.head.removeAttribute('title');
  }
  /* A subagent that goes on after the call that started it, in the Claude Code panel's words (fill). */
  function agentGoesOn(item) {
    return item.state !== 'running' ? C.backgroundAgentLine(item.child, childWaits(item.child.childId)) : '';
  }
  /* A failed call whose words are for the model folds them under the Claude Code panel's line (claude-tool-notes.js;
     fill). */
  function toolNotes(entry, item) {
    if (window.ClaudeToolNotes) window.ClaudeToolNotes.paint(entry, item, { refill: () => fill(entry, entry.item) });
  }
  /* The question of an open request to write or edit a file in the Claude Code panel's new look, set in `lines`: "Allow
     write to <file>?" or "Make this edit to <file>?", its file named once, from the request's kind and path; any other
     request keeps its words. It is the panel look's, for a page whose own part does not word a request (an Antigravity
     page's): a Claude Code page asks with its own askLines and an OpenCode page with its part's. It gives
     { searchAsk, mcpAsk } as those do, both null (fill). */
  function fileAskLines(lines, req) {
    if (/^(write|edit)$/.test(String(req.kind || '')) && req.path) {
      const name = P.pathParts(req.path).name;
      Object.assign(lines, { label: req.kind === 'write' ? 'Allow write to' : 'Make this edit to', tool: `${name}?`, file: name });
    }
    return { searchAsk: null, mcpAsk: null };
  }
  /* The question of an open request's card in the Claude Code panel's new look, set in `lines`; it gives what it found
     the request to be, { searchAsk, mcpAsk }, each null when it is not one (fill). */
  function askLines(lines, req, commands) {
    let searchAsk = null;
    let mcpAsk = null;
    const tool = String(req.tool || '');
    mcpAsk = O.mcpAsk(tool);
    if (/^(Bash|PowerShell)$/.test(tool) && req.command) Object.assign(lines, { label: `Allow this ${tool === 'Bash' ? 'bash' : 'PowerShell'} command?`, tool: '' });
    else if (/^(Edit|MultiEdit|Write|NotebookEdit)$/.test(tool) && req.path) {
      /* The file by the name the panel gives it (RC.nameOfFile): on Linux and macOS a backslash is part of it. */
      const name = RC ? RC.nameOfFile(req.path, CWDS.length ? winCwds.length > 0 : null) : P.pathParts(req.path).name;
      Object.assign(lines, { label: tool === 'Write' ? 'Allow write to' : 'Make this edit to', tool: `${name}?`, file: name });
    } else if (tool === 'Read' && req.kind === 'other' && req.path) {
      /* A Read is headed by the file it reads, its folder in full on the line under it (RC.readCard), with nothing of
         its input besides, as on the panel's card. */
      const name = RC ? RC.nameOfFile(req.path, CWDS.length ? winCwds.length > 0 : null) : P.pathParts(req.path).name;
      Object.assign(lines, { label: 'Allow reading from', tool: `${name}?`, file: name, what: '', detail: '' });
    }
    /* A Grep, Glob, Search or Skill call is headed by what it searches or the skill it runs, as on the panel's own
       cards for them, and shows the same input fields as those cards (SC.ask). */
    else if (SC && (searchAsk = SC.ask(req, { win: winCwds.length > 0, commands }))) {
      Object.assign(lines, { label: searchAsk.label, tool: searchAsk.place ? `${searchAsk.place}?` : '', file: searchAsk.place, what: '', detail: '' });
    }
    else if (mcpAsk) Object.assign(lines, { label: 'Allow MCP tool', tool: '', what: lines.what.toLowerCase() === mcpAsk.tool.toLowerCase() || lines.what === tool ? '' : lines.what });
    return { searchAsk, mcpAsk };
  }
  /* The words of its own the Claude Code panel heads a request with ("Allow fetching this URL?", "Run outside
     sandbox?"), and the boxes of what it is about (fill). */
  function cardQuestion(req, newLook) {
    return P.askedQuestion(req, newLook);
  }
  function cardBoxes(req, newLook) {
    return P.askedBoxes(req, newLook);
  }
  /* Whether a command to run outside the sandbox has a warning beside its question (fill). */
  function sandboxWarns(req) {
    return req.outsideSandbox === true;
  }
  /* The places the second answer may grant its rules in (fill). */
  function answerPlaces(req) {
    return P.grantPlaces(req);
  }
  /* The second answer's words where the request names nothing it grants (fill). */
  function alwaysWords() {
    return CLAUDE_ALWAYS;
  }
  /* The second answer has no tooltip in the new look, as the Claude Code panel's has none: there each shortened name in
     it has its own (fill). */
  function answerUntitled(entry) {
    entry.decide[1].title = '';
  }
  /* Whether an open card in the new look draws no View diff, as the Claude Code panel draws none: there the change
     opens by itself (fill). */
  function changeOpensItself(decided, newLook) {
    return !decided && newLook;
  }
  /* The box a group, Proposed change, and its lines one named for the file, as on the Claude Code panel's card
     (claude-diff-name.js; fill). */
  function nameCardChange(entry, shown, req, file) {
    if (DN) DN.nameCard(entry.cardDiff, shown, { wf: WF, isNew: AGENT === 'Claude Code' && req.hasDiff === true, notApplied: !!file && file.notApplied });
  }
  /* An answered request leaves nothing, as the Claude Code panel's card goes once it is answered (fill). */
  function answeredCardGoes(entry) {
    entry.el.hidden = true;
  }
  /* A box of fields is held in its box, the end of its last value under its row (IB.endOf; fill). */
  function fieldsBoxEnd(entry, inputs, ownInputs, req) {
    if (window.ClaudeBoxCap && window.ClaudeBoxCap.endOf) window.ClaudeBoxCap.endOf(entry.el, inputs || ownInputs ? IB.endOf(ownInputs || req.input) : undefined);
  }
  /* Whether a question cancelled, or left by a stopped turn, says Declined at its row's end in the new look (fill). */
  function askDeclined(newLook, decided, item) {
    return newLook && decided && item.decision !== 'answered';
  }
  /* The model a turn's figures name, as Claude Code's line names it (view-model figureModel; fill). */
  function figuresModel(item) {
    return item.model || item.modelId;
  }
  /* Whether a message is a scheduled prompt, which has no Fork or rewind, as the Claude Code panel draws none
     (msgMenuRows). */
  function firedPrompt(entry) {
    return !!entry.item && entry.item.wakeup === true;
  }
  /* The panel look's hooks, which both of its pages have, a Claude Code page's, which that page alone has, and an
     Antigravity page's. */
  const LOOK_HOOKS = {
    artifactLineIn,
    askLines: fileAskLines,
    backgroundFailed,
    backgroundStopped,
    blockActions,
    declinedReason,
    failedOut,
    fieldsBoxEnd,
    headerFocus,
    markTip,
    nameCardChange,
    nameRowChange,
    outLines,
    outWarnings,
    problemsRow,
    textFigures,
    timeSpans,
    wholeRowLine,
  };
  /* An Antigravity page's own hooks. */
  const ANTIGRAVITY_HOOKS = {
    ownCallRow: skillCallRow,
  };
  const CLAUDE_HOOKS = {
    agentGoesOn,
    alwaysWords,
    answerPlaces,
    answerUntitled,
    answeredCardGoes,
    askDeclined,
    askLines,
    askTabs,
    askedCount,
    cardBoxes,
    cardQuestion,
    changeOpensItself,
    escapedWords,
    figuresModel,
    fileRowWords,
    findingsCard,
    firedHeadRoom,
    firedPrompt,
    headNoTip,
    mcpCallRow,
    ownCallRow,
    paintLiveBox,
    powerShellOut,
    runsUnasked,
    sandboxWarns,
    sentTimeMoved,
    shellRefused,
    stampedMeta,
    stoppedLastCall,
    toolNotes,
  };
  return {
    names: {
      AAL,
      AP,
      CALLHEAD,
      CAS,
      CD,
      CE,
      CESC,
      CEW,
      CFD,
      CG,
      CLEAD,
      CLR,
      CN,
      CSAY,
      DC,
      DN,
      DPV,
      EF,
      EFOLD,
      EQ,
      ES,
      FR,
      HD,
      HR,
      IB,
      MARKS,
      MF,
      ML,
      MN,
      MPK,
      MR,
      MS,
      NB,
      NBR,
      NL,
      PERCH,
      PL,
      RC,
      RL,
      RN,
      RR,
      RW,
      RX,
      SC,
      SCT,
      SP,
      SPROG,
      SR,
      SRM,
      TN,
      VR,
      WF,
      WO,
      WS,
    },
    ...LOOK_HOOKS,
    ...(AGENT === 'Claude Code' ? CLAUDE_HOOKS : {}),
    ...(AGENT === 'Antigravity' ? ANTIGRAVITY_HOOKS : {}),
  };
  }

  return { claudeImageFile, create };
}));
