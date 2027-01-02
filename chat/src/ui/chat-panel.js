// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * One conversation's chat page in a WebviewPanel that the caller already has (a custom editor's resolveCustomEditor
 * or a serializer gives it). This class sets the panel's options and HTML, builds the view model (src/ui/view-model.js)
 * from the conversation's events, and answers the page's messages. The caller creates, titles and restores the panel.
 *
 * VS Code keeps a hidden tab's page (retainContextWhenHidden, in src/host/trust-gate.js). Each time the page loads it
 * asks for the whole view ('ready'); after that, only the items that changed are posted, at most once per frame while
 * the tab is shown and once every HIDDEN_FLUSH_MS while it is behind another tab, so that what happened meanwhile is
 * already on the page when the tab is brought to the front.
 *
 * From the conversation, options() (mode, effort), commands() and attachments() go to the page as 'options',
 * 'commands' and 'caps', and again on each `options` or `commands` event. A conversation with compact() (Codex's) has
 * `compact` on in 'caps'; the page's context ring then sends 'compact', and an agent's refusal comes back as 'note'.
 *
 * Without one of these constructor options, the page leaves out its feature:
 *   findFiles  workspace files for @
 *   addFiles   (paths, { more, max }) => { refs, note }: the @ references for files dropped from the Explorer or an
 *              editor tab ('dropFiles' { paths }; at most MAX_FILES, `more` the others), put in the box as compose does;
 *              `note` names those left out and why
 *   selection  the editor's selection, to send with a message
 *   planBar    Agent Tower's summary of the conversation's work plan (src/host/plan-bar.js), drawn above the input box
 *              by Agent Tower's fragment (media/plan-bar.js); a null summary hides the bar
 *   worktreeOf (cwd) => { name, dir } | null (or a Promise of it): the other working tree of the window folder's
 *              repository the conversation's folder `cwd` is in, which the page names in a bar at its top
 *   pageCommands  () => [{ name, description, icon, aliases? }]: slash commands the host runs for this tab, listed in the page's
 *              slash menu above the agent's own ('commands' { page }); picking one sends 'pageCommand' { name } to
 *              runPageCommand(name). One with `args: true` takes the words typed after it, sent as 'pageCommand'
 *              { name, text } to runPageCommand(name, text). One with `unlisted: true` is left out of the menu and
 *              runs only typed in full
 *   rewind     back to before a user message: (target, how) with `how` { mode: 'code' } for Rewind code to here,
 *              { mode: 'conversation' } for Rewind session to here, and
 *              { mode: 'code', turnId, undo: true } for the Undo on a turn's change card (`target` the user message the
 *              turn answered). What a rewind can take back comes later, with setRewindModes(modes)
 *              (src/engines/contract.js rewindModes): the page offers Rewind code to here, Fork session and rewind code
 *              and the Undo once it has 'code', and the forkFrom callback then takes `code: true`
 *   info       the conversation's ids and paths, for the info box
 *   promptHistory  () => Promise of the texts Up goes through after the conversation's own messages, oldest first
 *              (src/host/prompt-recall.js), which the page asks for ('promptHistory' { seq }) the first time it needs
 *              them and is sent as 'promptHistory' { seq, texts }
 *   sound      whether the page chimes; the caller keeps the setting
 *   loadImage  reads a local image a reply shows and sends it back as a data: URL, so the page's resource roots never
 *              widen (VS Code reloads a page whose options change)
 *   replyImages  () => boolean, agentTower.chat.replyImages: whether the page draws a reply's images (caps.replyImages,
 *              with loadImage); off, it shows each as its text and path. postCaps() sends it again when it changes
 *   links      the conversations a reply may name (src/host/conversation-links.js), which the page turns into links
 *              ('conversations' { rev, list, self }); a click opens one
 *   beforeSend runs before a message is sent to the conversation, for example to save edited files; if it fails, the
 *              message is still sent
 *   marks      each conversation's bookmarks as this machine keeps them (src/host/bookmark-store.js): get(id) gives
 *              them named by their replies' messages (src/ui/kept-marks.js), null before any were kept, and set(id,
 *              marks, panel) keeps them and gives them to that conversation's other pages (postKeptMarks). Without it a
 *              page keeps its bookmarks in its own saved state alone
 *   view       the Focus view and pinned-prompt settings ('view' { focus, pin, toggle, sub }): focus(id) is whether
 *              conversation `id` shows Focus view, which the page's Focus button turns for that conversation alone through
 *              setFocus(on, id, panel) ('setFocusView'); its optional sub(id) is the line its subagent filter shows,
 *              which the page's filter sets through setSub(view, id, panel) ('setSubView'). Its optional userColor() gives agentTower.chat.userMessageColor, the
 *              colour of your own messages, which goes to the page as 'userColor' { color } after ownColor() has
 *              checked it, '' for none; its optional width() gives agentTower.chat.transcriptWidth in pixels, which goes
 *              to the page as 'width' { px }
 *
 * The page asks which paths in a reply are files ('checkPaths' { paths }, at most MAX_PATHS at a time) and
 * links those ('paths' { results: [{ path, ok }] }). A relative path counts only inside a workspace folder or the
 * conversation's folder, an absolute one anywhere; answers are kept for a while in FILE_CACHE, which the paths listed in
 * `fresh` skip. 'openFile' { path, line } opens one beside the chat, at that line, after checking it again; an Edit's
 * row on a Claude Code page adds `searchText`, the call's new text, which is selected there (claude-edit-search.js).
 *   visibleModels  (list, current) => src/host/models.js visibleModels
 *   connectProvider   opens OpenCode's sign-in for a model provider; the model list offers it (reloadModels() lists
 *              the models again afterwards)
 *   modelPicked(id), effortPicked(value)   told of each model and effort the user picks on the page, once set
 *   setNewDefault()   the model menu's Set as default for new conversations ('setNewDefault'), which it offers
 *              (caps.newDefault) when given
 *   newFixed()   what the settings of the agent's new conversations fix (chat/src/host/new-settings.js fixedOf),
 *              which the model menu says in a row over Set as default for new conversations (caps.newFixed);
 *              newSettingsChanged() sends it again
 *   openNewFixed()   opens those settings, the page's 'openNewFixed' from that row
 *   composer   () => { ctrlEnter, ctrlJ, attachFile, attachSelection, replyStreaming }, the settings of the message box,
 *              and how a reply being written is drawn: 'paragraphs' (by default), 'lines' or 'asItArrives';
 *              settingsChanged() sends them again
 *   permissionMode   { get(), set(on), onDidChange(fn), bypassed() }: whether this conversation's edits are allowed
 *              without asking (src/host/auto-edit.js), which the mode pill sets, and whether OpenCode runs without
 *              this extension's permission rules, so that the pill offers Bypass permissions instead
 *   forkFrom   copies the history before a user message into a new conversation and opens it (OpenCode 2); from a
 *              reply's Fork from here ('forkFrom' { itemId, branch: true }) the target carries `branch: true`, and from
 *              Fork session and rewind code ('forkFrom' { itemId, code: true }) `code: true`
 *   detached   () => [{ pid, command, startedAt }], or { detached: that, runs: [{ pid, command, startedAt, sessionId,
 *              title }], codexExec: [{ pid, command, startedAt }] }, or a promise of either: the conversation's
 *              detached commands, `opencode run`s (src/host/detached.js) and `codex exec`s, looked for when a turn
 *              starts or ends and when the agent map opens, and every DETACHED_RECHECK_MS while any of them runs
 *   recheck    optional false when the host calls lookForDetached itself while any of them runs; the panel then
 *              sets no timer of its own
 *   onDetached (count) => void: the number of detached commands and runs found the last time
 *   snapshot   () => the conversation's state in src/host/session-manager.js. Its background commands and subagents,
 *              with what `detached` found, make the agent map (src/host/agent-map.js), which the page gets as
 *              'agentMap' each time it changes, or as the `agentMap` of the 'update' that comes with the change;
 *              'taskOutput' { key } from the page gets the end of the output of a background command the map names a
 *              file for (agent-map.js taskOutputOf())
 *   stop       (entry) => { ok, said } or a promise of it: stops an entry of the agent map whose `stop` is 'signal'
 *              (src/host/agent-stop.js) or 'engine' when the page sends 'stopWork' { key }, and the page gets 'stopWork'
 *              { key, ok } back; without it no entry can be stopped. An entry is 'engine' for a Codex conversation
 *              (mapExtras.engine) and, for one whose conversation has stopBackground(), its commands and subagents
 *   signals    optional boolean: whether `stop` can stop processes by signal on this system; without it, whether `stop`
 *              is given
 *   mapExtras  { engine, goal(), wakeups(), subagents(), act(entry, action), onDidChange(fn) }: what the conversation's
 *              engine adds to its agent map (src/host/codex-map.js for Codex). `engine` true makes `stop` get the work the
 *              engine stops itself; goal(), wakeups() and subagents() give the goal, wake-ups and subagents the map
 *              shows; act() does a goal's 'pause', 'resume' or 'clear', or a wake-up's 'remove', when the page sends
 *              'mapAction' { key, action }, and the page gets 'mapAction' { key, action, ok } back, an error's message
 *              going to the user; onDidChange(fn) calls fn('work') when the work that left the agent changed, which is
 *              looked for again, and fn() when the goal, a wake-up or a subagent did
 *   schedules  { schedules(), act(entry, action), onDidChange(fn) }: Agent Tower's scheduled tasks that send their prompt
 *              to the conversation (src/host/scheduled-page.js mapPart), which the agent map lists (`schedules`, every
 *              agent's alike). act() does a button of a task's card when the page sends 'mapAction' { key, action } for
 *              one the card has and can use now, and the page gets 'mapAction' { key, action, ok } back; onDidChange(fn)
 *              calls fn() when the tasks may differ, and the map is sent again
 *   depGraph   { of(sourceId, sessionId), onDidChange(fn), takeMapWanted(sourceId, sessionId), onDidWantMap(fn) }:
 *              core.depGraph, what links the conversation to other conversations (its supervisors, those it supervises,
 *              relays, messages, plan rows waiting on it or on others), which the page's agent map view draws
 *              (postLinks, 'agentLinks' { links, off }); takeMapWanted() says once that the dependency graph asked for
 *              the conversation to open on its agent map, and onDidWantMap(fn) calls fn(sourceId, sessionId) when it asks
 *              that of a conversation already open, which the page is then told ('mapView' { on: true })
 *   readRange  (path, startLine, endLine) => text or null: lines of a file named with @<path>#L.. in a message
 *   foldLines  () => the agentTower.chat.foldedMessageLines setting, how many lines of a long message of the user's or a
 *              supervisor's the page shows before it folds the rest; postFold() sends it to the page as 'fold' { lines }
 *              when the page loads and when the setting changes
 *   supervisor { badge(): { mode, ui }, open(sessionId, title, conversationId, sourceId), of(conversationId), onDidChange(fn) }:
 *              badge() gives the language setting of the badge on a supervisor's message (auto, chinese or english)
 *              and VS Code's display language, sent to the page as 'supervisorBadge' by postSupervisorBadge() when it
 *              loads and when the setting changes; open() opens the supervisor's conversation for 'openSupervisor'
 *              { sessionId, title } and resolves to 'nowhere' when nothing lists it; of() gives the keys of the
 *              conversation's supervisors, sent as 'supervisors' { keys } when the page loads and on onDidChange
 *   engineRestart  { stateOf(engine), now(engine) } (src/host/engine-restart.js): the banner on top of the message box
 *              while the conversation's agent waits to start its program again with new settings, sent to the page as
 *              'engineRestart' { pending, text, action } by postEngineRestart() when it loads and when the state
 *              changes; the banner's button ('engineRestartNow') calls now()
 *   readOnly   { text, retry }: the page shows a history only, of a conversation another program has open. It draws
 *              `text` in a banner above the log, with a Retry button when `retry` is set ('readOnly' { text, retry,
 *              busy }), and its message box sends nothing. setReadOnly({ text, retry, busy }) changes the banner;
 *              `busy` says the conversation is being opened again, and Retry waits meanwhile. With `live` the message
 *              box stays in use under the banner: its messages, Stop and Run in background go to the conversation, as
 *              for one whose turn runs on in the Agent Tower background process (src/host/held-page.js). A page of an open
 *              conversation is held the same way while a program outside this window writes it (hold(info, retry),
 *              src/opencode/outside.js), and release() takes the banner down ('readOnly' { clear: true })
 *   retry      called when the banner's Retry is pressed ('retry')
 *   ideContext { on(), set(on), onDidChange(fn), text(cwd) }: the IDE context toggle for a conversation whose agent takes
 *              it (attachments().ideContext, Codex's): on() and set() keep the one setting every page shares, text(cwd)
 *              writes the editor's state as the agent is told it, sent with each message as `extra.ideContext` while
 *              the toggle is on ('ideContext' { shown, on } out, 'setIdeContext' { on } back)
 *   branch     (turnId) => Promise: Codex's Branch in new chat under a reply ('branch' { itemId }), a new conversation
 *              with everything through that reply's turn, opened in a tab of its own; for a conversation with
 *              forkThrough()
 *   answerMarks { sent(sessionId, sourceOk, text), unsent(mark) }: the record of the answers sent from Agent Tower's
 *              Answer view (src/answer-log.js). sent() hears each message the box sends, with whether a source id
 *              names this conversation, and gives null, or a promise of what it wrote when the message is an answer
 *              the Answer view left in this box (markSent); unsent() takes that back for a message that comes back
 *              to the box unsent
 *
 * For a conversation with implementPlan() (Codex's plan mode), 'implementPlan' asks it to carry out the plan it
 * proposed, as Implement this plan? in Codex's panel; 'savePlan' { text } saves a proposed plan as PLAN.md where the
 * user picks, beside the conversation's folder to start with.
 *
 * A long transcript's replay begins with an earlierHistory event (view-model's `earlier`); the page then asks for the
 * older messages ('loadEarlier') as the reader nears the top, when the conversation has history(). The panel keeps
 * the events its view was built from while that is so (this.events), reads the turns before the earliest one with
 * history({ before }), and builds the view again from those followed by the events it had (src/host/history.js
 * withEarlier): every item keeps the place its id gives it, and the page gets the view whole, its reset carrying
 * `shift`, how many items came in above the ones it had. A failure goes to the page as 'earlier' { ok: false, error }, and none read as 'earlier'
 * { ok: false, none: true }. onEarlier(older, before), optional, gets the turns read, so that the host can keep them
 * for a tab opened again.
 *
 * A replay of a conversation other than Codex's whose prompts and replies make more than turnPages.SHOWN_ROWS rows is
 * drawn from its latest turns, as Claude Code's panel keeps the latest rows of a conversation it reads whole: the panel
 * holds the turns before them (this.olderHeld, { events, before }) and begins the view with an earlierHistory event of
 * its own, whose `before` is how many events it holds. Show older messages takes about turnPages.OLDER_ROWS rows of
 * them at a time, and, once they are all shown, the turns before the replay's own earlierHistory event from history().
 * The steps of the turns drawn (their calls and thoughts) have a line of their own, as on that panel: past it, the
 * earliest of them are left out of the view, their turns' messages and replies staying, and the first place they were
 * says "Older steps are not shown" (leftSteps, src/host/step-prune.js). They come back with their turns once those
 * are put back behind Show older messages and brought in again.
 *
 * A tab kept open lets its earliest turns and steps go the same way as Claude Code's panel does (trimView), at the end
 * of a turn and as a message is sent, the lines raised by the rows the reader brought back (fetchedRows); a Codex
 * page, as Codex's own, lets whole turns go alone, once its view makes more than turnPages.OVER_ROWS rows over
 * turnPages.SHOWN_ROWS and those rows. The turns go at the end of those held (this.olderHeld) and come back as those
 * do; the page gets the view whole, its reset carrying `drop`, how many items left its top, and `moves` when rows went
 * or came in further down. The page tells the row it reads ('reading' { id }, '' at the log's end): no turn goes
 * while that row is among them, and no step from there on.
 *
 * The page's list of Rewind to before… reads your messages before the view's as Claude Code's panel's does
 * ('rewindOlder', olderPrompts()): the same pages Show older messages would bring in, with the view left as it is, and
 * a message read that way is rewound to as one in the view is ('rewind', olderUser()).
 *
 * delivered(text) is called for a message that reaches the conversation without the page, such as one Agent Tower
 * delivers for a supervisor: while a turn runs, the page shows it queued, like a message sent from the box.
 *
 * compose({ refs, draft, keepLines }) puts @ references or a draft into the message box, after any text already there,
 * and focuses it; before the page has loaded, it waits. prefill(text, ms) does the same when Agent Tower asks, and
 * resolves with the page's answer ('prefill' { id, text } out, 'prefilled' { id, ok, noBox? } back). draftMessage(text, ms)
 * puts the user's own answer from the Answer view in an empty box without taking the focus, while the page waits for
 * its folder to be trusted ('draftMessage' { id, text } out, 'messageDrafted' { id, ok, busy? } back). Nothing another
 * conversation sends is put in the box.
 *
 * The page times each key typed into its message box while agentTower.chat.typingDelay is on (media/key-times.js; the
 * settings go with the box's others, 'composer'). A key slower than agentTower.chat.typingDelayLogAbove comes back as
 * 'slowKey' { kind, ms, rows }, a line of the log (src/host/typing-delay.js slowLine). keyTimes(ms) resolves with the
 * figures of the latest keys ('keyTimes' { id } out and back, typingDelay.answerOf), or null when the page does not
 * answer within `ms`.
 *
 * The plan bar's fragment brings its own style element, so the page's policy lets inline styles in. A diff opened from
 * an OpenCode, Antigravity or Codex permission card gets Allow Once, Allow in This Project (on a Codex card's, Allow All
 * Edits) and Deny in its editor's title bar, the words of the card (see answerFromDiff), and a Claude Code request's
 * Accept Proposed Changes and Reject Proposed
 * Changes instead, as Claude Code's own diff; its right side's path is listed under the context key
 * agentTower.chat.openDiffs while the request is open, and a Claude Code request's under agentTower.chat.proposedDiffs
 * too. The diff of a Claude Code request to edit or write a file is reviewed one change at a time (diff-review.js,
 * change-bars.js, decideChange), its right side then listed under agentTower.chat.reviewDiffs too. For an agent that
 * takes them (caps.denyMessage), the card's Deny carries the words typed in its box: respond(requestId, 'deny',
 * { message }) is called with them, and without the third argument for a denial with none; a Codex card's decline and
 * cancel carry them as well (CODEX_DENIALS). An OpenCode or Antigravity request is denied without them, its answer
 * having no room for them, and the words then go as the user's next message, which OpenCode holds behind the turn the
 * denial ends and Antigravity takes into that turn (DENY_NEXT_MESSAGE_ENGINES).
 *
 * The page's inline script, allowed by its nonce, reports any of the page's scripts or style sheets that did not arrive
 * ('scriptNotDelivered' { file, waited }); the panel then builds the page again, twice at most (src/ui/page-rebuild.js),
 * and holds what it would post until the new page is 'ready'. It builds the page again too, twice at most, when the
 * page asked for its view and did not say it took it ('viewTaken'), as a page the editor never shows does not.
 * `log(line)`, optional, gets a line for each of those builds.
 *
 * Every message of the page carries the id of the panel that built it (`pageId`, the page's data-page-id), and the panel
 * takes only those with its own (ownsMessage): in the sidebar one webview holds each conversation in turn, and VS Code
 * keeps the page of the one shown before on the screen until the next one's page has loaded, so that what that page
 * sends meanwhile, its draft or a message typed on it, would otherwise reach the next conversation.
 */
const path = require('path');
const fs = require('fs');
/* The most commands kept for an agent's slash menu before its program lists them. */
const KNOWN_COMMANDS = 300;
/* The type a folder named in a message goes with (FileRef.mimeType), as OpenCode lists a folder link of it. */
const FOLDER_TYPE = 'application/x-directory';
const crypto = require('crypto');
/* A modal message that keeps what fits on the screen of a long text, such as the composer's (src/long-dialog.js). */
const longDialog = require('../../../src/long-dialog');
const vm = require('./view-model');
const engineRegistry = require('../../../src/engines/registry');
const pageRebuild = require('./page-rebuild');
const earlyKeys = require('./early-keys');
const chatFonts = require('./chat-fonts');
/* The files the page loads, in their order (page-files.js). */
const pageFiles = require('./page-files');
const { pageUri } = require('../../../src/page-mark');
const openingSplash = require('./opening-splash');
const claudePageHead = require('./claude-page-head');
const { historyFor, withEarlier, leftOut, earlierOf } = require('../host/history');
const turnPages = require('../host/turn-pages');
const stepPrune = require('../host/step-prune');
const { groupOf } = require('../host/models');
const agentMap = require('../host/agent-map');
/* The page's own logic that needs no DOM (media/composer.js), for what the host decides as the page does. */
const pageLogic = require('../../media/composer.js');
const { pickedDocument } = require('../host/picked-files');
const monitorStarted = require('../../media/claude-monitor-started.js');
/* The round × on the buttons of a row on a Codex page (media/codex-chrome.js swapMark). */
const { CLEAR_MARK: CODEX_CLEAR_MARK } = require('../../media/codex-home.js');
const { placeholderOf: codexPlaceholder } = require('../../media/codex-chrome.js');
const keyTiming = require('../../media/key-times.js');
const typingDelay = require('../host/typing-delay');
const { PlanPreview, FROM_PAGE: PLAN_TAB_SAYS } = require('../host/plan-preview');
/* The most comments one plan request keeps, and the longest words of one, as a denial takes them. */
const MAX_PLAN_NOTES = 50;
const MAX_NOTE_WORDS = 2000;
/* The plan Implement this plan? answers, kept to as much of it as a Codex page's plan tab shows (src/host/codex-timeline.js
   PLAN_MAX), so that the tab showing it is found. */
const MAX_IMPLEMENTED_PLAN = 200000;
const { PERMISSION_DECISIONS } = require('../contracts');
const { ROW_NUMBER } = require('../host/plan-bar');
const noticeTime = require('../../../src/notice-time');
/* Undo, Redo and Select All in the right-click menu of the page's boxes (chat/media/edit-keys.js). */
const editMenu = require('../../../src/edit-menu');
/* What a click on a supervisor's name says when Agent Tower knows of no such conversation: on the words under a message
   it passed on, and on the plan bar's supervisor label. */
const SUPERVISOR_UNKNOWN = "The supervisor's conversation that sent this message is not among the conversations Agent Tower knows of.";
const PLAN_BAR_SUPERVISOR_UNKNOWN = "This conversation's supervisor is not among the conversations Agent Tower knows of.";
const { createReview, changeAt } = require('./diff-review');
const { createChangeBars } = require('./change-bars');
const forkMarks = require('./fork-marks');
const keptMarks = require('./kept-marks');
const viewsCarry = require('./views-carry');

const DIFF_SCHEME = 'agenttowerchat-diff';
/* The tab Editor problems' list opens in. */
const PROBLEMS_TITLE = 'Diagnostics: editor problems';
const OPEN_DIFFS_KEY = 'agentTower.chat.openDiffs';
/* The open diffs whose tab has Allow in This Project (publishDiffs). */
const GRANT_DIFFS_KEY = 'agentTower.chat.grantDiffs';
/* The open diffs of Codex's requests, whose tab has Allow All Edits in its place, the card's second answer to a Codex
   file change (src/engines/codex/native.js fileChoicesOf), which Codex keeps for the conversation, not the project. */
const CODEX_GRANT_DIFFS_KEY = 'agentTower.chat.codexGrantDiffs';
/* The open diffs of Claude Code's requests, whose tab has Accept Proposed Changes and Reject Proposed Changes in
   place of Allow Once and Deny, as Claude Code's own diff has. */
const PROPOSED_DIFFS_KEY = 'agentTower.chat.proposedDiffs';
/* The right sides of the diffs whose changes can be accepted or rejected one at a time (diff-review.js). */
const REVIEW_DIFFS_KEY = 'agentTower.chat.reviewDiffs';
/* The tools whose requests' diffs a Claude Code conversation reviews one change at a time. */
const REVIEWED_TOOLS = new Set(['Edit', 'MultiEdit', 'Write']);
/* How long a Claude Code request that waited behind others waits, once it is at the head of the conversation's queue,
   before its diff opens by itself, as Claude Code's panel waits (followQueue). */
const NEXT_DIFF_MS = 250;
/* How long a message waits for the edited files to be saved before it goes (saveFirst()): a save takes well under a
   second, a formatter that runs on save a second or two; past this, a save that does not end (a save participant that
   hangs) no longer holds the message back, and the save goes on by itself. */
const SAVE_MS = 10000;
/* How long after a Claude Code request's diff opened with its group made the active one the conversation's taking
   that place back is taken as VS Code's, and undone once (keepDiffAhead()). */
const KEEP_AHEAD_MS = 2000;
/* How many of the ids of the messages its page sent from the box a panel keeps (onPageMessage): a page sends one again
   under its id only while the box still holds it, a few seconds after it went. */
const SENDS_KEPT = 50;
/* How many answers from the Answer view its box sent a panel keeps (noteAnswerSent): one comes back unsent within a
   turn or two of going. */
const ANSWERS_KEPT = 20;
/* Limits per message. Image bytes are counted after base64 decoding; MAX_FILES covers files and selections together. */
const MAX_IMAGES = 8;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 20;
/* The images Attach file sends as images, by their extension, and the largest one read, which the page makes smaller as
   it does a pasted one (media/composer.js IMAGE_READ_MAX). */
const PICKED_IMAGE_TYPES = Object.freeze({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' });
const MAX_PICKED_IMAGE_BYTES = pageLogic.IMAGE_READ_MAX;
const MARKDOWN_IT = ['..', 'node_modules', 'markdown-it', 'dist', 'browser'];
/* VS Code's icon font, for the page's buttons; without it the buttons show their tooltips' words only. */
const CODICONS = ['..', 'node_modules', '@vscode', 'codicons', 'dist'];
/* highlight.js's browser build, with its common languages. Code blocks in replies stay plain without it. */
const HIGHLIGHT = ['..', 'node_modules', '@highlightjs', 'cdn-assets'];
/* Mermaid's tiny browser build, which media/mermaid-view.js loads once a reply has a Mermaid block; without it those
   blocks stay code. */
const MERMAID = ['..', 'node_modules', '@mermaid-js', 'tiny', 'dist'];
const MAX_PATHS = 200;
/* Each chat page by the engine whose page it is (src/engines/registry.js page): its agent's name, and the look the page
   is drawn in (registry look), which the page's body carries as data-look for media/chat.css and media/chat.js (LOOK). */
const ENGINE_PAGES = Object.freeze(Object.fromEntries(engineRegistry.PAGE_ENGINES.map((id) => [id, Object.freeze({ name: engineRegistry.labelOf(id), look: engineRegistry.byId(id).look })])));
const AGENT_NAMES = Object.freeze(Object.fromEntries(Object.entries(ENGINE_PAGES).map(([id, p]) => [id, p.name])));
/* The engines that tell the model the user's words when a request is denied with them, as the box for what to do
   instead on Claude Code's card does: Claude Code's can_use_tool answer carries a message, OpenCode's and Antigravity's
   words go as the next message (DENY_NEXT_MESSAGE_ENGINES), and Codex's engine, whose answer is a decision word, sends
   them itself once the denial has gone, into the turn while it runs (src/engines/codex/conversation.js tellInstead). */
const DENY_MESSAGE_ENGINES = new Set(['claude', 'opencode', 'codex', 'antigravity']);
/* The answers of a Codex request that deny it besides Deny itself: Codex's decline and cancel (Deny and stop the turn),
   which carry the box's words as Deny does. */
const CODEX_DENIALS = new Set(['decline', 'cancel']);
/* Those whose answer only picks one of the options the agent offered, OpenCode's and Antigravity's: the request is
   denied without the words, and they are then sent as a message. OpenCode holds one sent while a turn runs until the
   turn is over (src/opencode/index.js send), so that the model reads them once the turn the denial ends is over;
   Antigravity's engine sends it into the turn that runs (chat/src/antigravity/handle.js steer), so that the model reads
   them in that turn. */
const DENY_NEXT_MESSAGE_ENGINES = new Set(['opencode', 'antigravity']);
const MAX_DENY_MESSAGE = 4000;
/* The engines whose command an allow can change, and the tools whose command it changes (chat/media/claude-command-edit.js). */
const EDIT_COMMAND_ENGINES = new Set(['claude']);
const EDIT_COMMAND_TOOLS = new Set(['Bash', 'PowerShell']);
/* The places a page may ask an allowSession grant to be kept in (PermissionRequest.allowSession.places). */
const GRANT_PLACES = Object.freeze(['localSettings', 'userSettings', 'projectSettings', 'session']);
/* Each agent's mark in the wordmark of the empty page, beside the agent's name: its official logo packed with Agent
   Tower, the file Agent Tower draws beside its conversations (src/host/logo.js logoFiles), in the 24-unit box of the
   marks (./agent-marks.js agentMarks). */
const agentMarks = require('./agent-marks');
const AGENT_MARKS = agentMarks.agentMarks();
/* The wordmark of a Claude Code page's empty page: the Claude Code panel's own drawn wordmark (images/claude-code-wordmark.svg,
   see ThirdPartyNotices.txt), its letters in the ink of the text around it, read as the
   agent's name; the heading of its sign-in page is a copy of it (media/claude-signin.js). Other agents keep their mark
   beside their name. */
function wordmarkOf(engine, agent) {
  if (engine === 'claude') {
    let svg = '';
    try { svg = fs.readFileSync(path.join(__dirname, '..', '..', 'images', 'claude-code-wordmark.svg'), 'utf8'); } catch (_) { svg = ''; }
    const open = /<svg\b[^>]*>/.exec(svg);
    if (open) {
      const drawing = svg.slice(open.index + open[0].length, svg.lastIndexOf('</svg>')).replace(/\s*\n\s*/g, '').trim();
      return `<svg class="wordmark-graphic" role="img" aria-label="${String(agent).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}" width="172" height="24" viewBox="0 0 172 24" fill="none">${drawing}</svg>`;
    }
  }
  return `<svg class="wordmark-mark" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">${AGENT_MARKS[engine]}</svg><span class="wordmark-name">${agent}</span>`;
}
/* Every agent's mark by its name, which the rows of an empty page's latest conversations start with once another
   agent's conversation is among them (media/chat.js paintRecent): the session list's letter icons, and on a Codex page,
   which marks its rows with the agents' official logos as Codex's own page does, their packed logos; and the message
   box's placeholder while it is empty and idle, Codex's aside (./agent-marks.js). */
const AGENT_MARK_SET = agentMarks.agentMarkSet();
const ROW_MARK_SET = agentMarks.rowMarkSet();
const { askWords } = agentMarks;
/* Agent Tower's mark (the extension's icon, images/icon.svg at the package's root), the face of Agent Tower's own
   notices in the log (media/chat.js paintTowerNotice), drawn 22px wide; its ids renamed so that they meet no other
   drawing's on the page. */
function towerMarkOf() {
  let svg = '';
  try { svg = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'images', 'icon.svg'), 'utf8'); } catch (_) { svg = ''; }
  if (!/^<svg\b/.test(svg.trim())) return '';
  return svg.trim().replace(/\bid="(g|m)"/g, 'id="tower-mark-$1"').replace(/url\(#(g|m)\)/g, 'url(#tower-mark-$1)')
    .replace(/^<svg\b([^>]*?)\swidth="\d+"\sheight="\d+"/, '<svg$1 width="22" height="22" aria-hidden="true" focusable="false"');
}
const TOWER_MARK = towerMarkOf();
/* The Claude Code panel's welcome art (images/), shown over a Claude Code page's sign-in page, a file for dark themes
   and one for light ones; the page names both (template#welcomeArt) and media/claude-signin.js shows the theme's once
   its sign-in page shows. */
const WELCOME_ART = Object.freeze({ dark: 'welcome-art-dark.svg', light: 'welcome-art-light.svg' });
/* A file found is trusted for FILE_OK_MS and a missing one for FILE_MISS_MS, as a reply may name a file about to be written. */
const FILE_OK_MS = 60000;
const DETACHED_RECHECK_MS = require('../host/detached').RECHECK_MS;
/* The ids of the replies a page says it has bookmarked. */
const pageMarksOf = (list) => (Array.isArray(list) ? list.filter((x) => typeof x === 'string' && x.length <= 40).slice(-forkMarks.MARKS_MAX) : []);
const FILE_MISS_MS = 5000;
/* What a row of the view is, whatever its id (its place): for telling the view built again from the latest turns
   (ChatPanel trimView) from the one it had. */
const sameRow = (it) => (it ? `${it.kind}\n${it.text || ''}\n${it.name || ''}\n${it.title || ''}` : '');
/* The most pages of history({ before }) an export of the whole conversation reads (ChatPanel wholeEvents). */
const WHOLE_PAGES = 2000;
/* The view's line about the steps it left out (view-model.js OLDER_STEPS), which is no row of the conversation's. */
const isStepsLine = (it) => !!it && it.olderSteps === true;
/* The fewest steps of earlier turns a tab kept open lets go at a time (trimView), so that it does not draw its log
   again for a few. */
const LEAST_STEPS = 50;
/* Where the rows of `items` from place `drop` on (0-based) are in `built`, the view built again from the turns that
   stay (ChatPanel trimView): map[p] the place (1-based, as an id gives it) in `built` of the row at place p of
   `items`, 0 for one that went; null when `built` does not have the same rows in the same order. The line about the
   steps left out maps to the one `built` has. */
function rowsAfter(items, built, drop) {
  const map = new Array(items.length + 1).fill(0);
  const fresh = [];
  let line = 0;
  built.forEach((it, q) => { if (isStepsLine(it)) line = q + 1; else fresh.push(q); });
  let k = 0;
  for (let p = drop; p < items.length; p++) {
    if (isStepsLine(items[p])) { map[p + 1] = line; continue; }
    if (k >= fresh.length || sameRow(items[p]) !== sameRow(built[fresh[k]])) return null;
    map[p + 1] = fresh[k++] + 1;
  }
  return k === fresh.length ? map : null;
}
/* The place (0-based) in `built` of the row at place `at` of `items`, the rows before `drop` gone (rowsAfter). */
function placeIn(built, items, at, drop) {
  let k = 0;
  for (let p = drop; p < at && p < items.length; p++) if (!isStepsLine(items[p])) k++;
  for (let q = 0; q < built.length; q++) {
    if (isStepsLine(built[q])) continue;
    if (k === 0) return q;
    k--;
  }
  return built.length;
}
/* The place (0-based) of the first row of turn `turn` in `items`, their count when none is. */
function firstOfTurn(items, turn) {
  const at = items.findIndex((it) => it && it.turn === turn);
  return at < 0 ? items.length : at;
}
/* `map` (rowsAfter's, old place to new) as the page takes it with a reset (chat.js movedId): runs [from, to, by] of the
   old places from `from` to `to` that moved by `by`; null when the rows that stay all moved up by `drop`, which the
   reset's `drop` says alone. */
function movesOf(map, drop) {
  const runs = [];
  let simple = true;
  for (let p = 1; p < map.length; p++) {
    const q = map[p];
    if (p > drop && q !== p - drop) simple = false;
    if (!(q > 0)) continue;
    const last = runs[runs.length - 1];
    if (last && last[1] === p - 1 && last[2] === q - p) last[1] = p;
    else runs.push([p, p, q - p]);
  }
  return simple ? null : runs;
}
const FILE_CACHE = new Map();
const FLUSH_MS = 16;
/* A subagent's progress alone is posted at most this often; any other change still goes within FLUSH_MS. */
const CHILD_FLUSH_MS = 200;
/* A hidden tab's changes are posted at most this often. */
const HIDDEN_FLUSH_MS = 1000;
/* A picture of a queued message longer than this, as a data: URL, goes to the page once, in a `pictures` message, and
   the head names it by a key in its place (ChatPanel pageHead): the head goes with every update, many times a second
   while a turn runs, and a pasted screenshot is hundreds of kilobytes. */
const PICTURE_INLINE = 4096;
/* Head `h` with each such picture of its queued rows (held, queued, the items of Codex's queue) named by its key,
   keyOf(attachment), as `picture`; a picture whose key is not in `sent` (a Set) yet is added to it, and to `fresh` by
   its key. The head as it was where it names none. */
function headPictures(h, keyOf, sent, fresh) {
  if (!h || typeof h !== 'object') return h;
  const long = (a) => !!a && typeof a.url === 'string' && a.url.length > PICTURE_INLINE && /^data:/i.test(a.url);
  const named = (list) => Array.isArray(list) && list.some(long);
  const put = (a) => {
    if (!long(a)) return a;
    const key = keyOf(a);
    if (!sent.has(key)) { sent.add(key); fresh[key] = a.url; }
    const out = { ...a, picture: key };
    delete out.url;
    return out;
  };
  const rows = (list) => (Array.isArray(list) && list.some((r) => r && named(r.attachments)) ? list.map((r) => (r && named(r.attachments) ? { ...r, attachments: r.attachments.map(put) } : r)) : list);
  const held = rows(h.held);
  const queued = rows(h.queued);
  const items = h.agentQueue ? rows(h.agentQueue.items) : null;
  if (held === h.held && queued === h.queued && (!h.agentQueue || items === h.agentQueue.items)) return h;
  return { ...h, held, queued, ...(h.agentQueue ? { agentQueue: { ...h.agentQueue, items } } : {}) };
}

const ownId = require('../host/source-id');
const codexPolicy = require('../host/codex-policy');
const { createModePicks } = require('../host/claude-mode-picks');
const ownModelRow = require('../host/claude-own-model-row');
const sendBlocked = require('../host/send-blocked');
const { imageBytes, CODEX_MAX_BYTES } = require('../host/reply-images');
const { messageOf } = require('../host/rewind');
const { resendOf } = require('./install-resend');
/* Marks a send message the panel makes itself, to send again what went before: it carries the IDE context that went
   then, which the page cannot give. */
const RESEND = Symbol('resend');
const { unreachedNotice } = require('../host/background');
const { execFile } = require('child_process');
/* The open pull requests Claude Code pages' Review PR #N offers, kept for all the pages of the window. */
const reviewOffers = require('../host/claude-review-offer').create();
/* The branches /review compares with, as Codex's own page lists them: the remote's default branch first (origin/main),
   or main when there is none, then the local branches by their latest commit, at most REVIEW_BRANCHES, each once,
   without the one checked out. `remoteHead` is origin/HEAD's branch, `locals` the local branches newest first. */
const REVIEW_BRANCHES = 100;
function reviewBranches({ remoteHead = '', locals = [], current = '' } = {}) {
  const local = (Array.isArray(locals) ? locals : []).filter((b) => typeof b === 'string' && b.trim()).map((b) => b.trim());
  const first = remoteHead || 'main';
  const out = [];
  for (const b of [first, ...local]) if (b && b !== current && !out.includes(b) && out.length < REVIEW_BRANCHES + 1) out.push(b);
  return out;
}
const git = (cwd, args) => new Promise((resolve) => {
  execFile('git', args, { cwd, timeout: 5000, maxBuffer: 1 << 20, windowsHide: true }, (err, out) => resolve(err ? null : String(out || '')));
});
/* The branches of the repository at `cwd`; it rejects when git cannot list them, for the page's Unable to load branches. */
async function branchesIn(cwd) {
  if (typeof cwd !== 'string' || !cwd || !path.isAbsolute(cwd)) return [];
  const [head, refs, current] = await Promise.all([
    git(cwd, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']),
    git(cwd, ['for-each-ref', '--sort=-committerdate', `--count=${REVIEW_BRANCHES}`, '--format=%(refname:short)', 'refs/heads']),
    git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']),
  ]);
  if (refs == null) throw new Error('Unable to load branches');
  return reviewBranches({ remoteHead: String(head || '').trim(), locals: refs.split('\n'), current: String(current || '').trim() });
}

/* Codex's page's question before a goal takes the place of another. */
const GOAL_ASKS = Object.freeze({ replace: 'Replace current goal?', replaceGo: 'Replace goal',
  replaceSays: 'This will keep the chat but replace the saved goal with your current composer text' });
/* Codex's page's words when a message is sent while its queue waits after the user stopped a turn. */
const PAUSED_ASK = Object.freeze({ title: 'Send message?', detail: 'The queue is paused because you interrupted. Clear the queued messages first, or send this message and keep them queued.',
  clear: 'Clear queue', send: 'Send message' });
/* How often the agent map asks an engine in the conversation host for its goal and wake-ups again, besides when they
   change. */
const MAP_ASK_MS = 5000;
/* The notice when a page still lacks a script after it was built again (src/ui/page-rebuild.js). */
const PAGE_DID_NOT_LOAD = 'The chat page couldn’t load. Reload the window to try again.';
const RELOAD_WINDOW = 'Reload Window';
const codexMentions = require('../host/codex-composer').mentionsOf;
const { whereOf: codexWhereOf } = require('../host/codex-chrome');
const mentionRules = require('../host/mentions');
const { toolDiffSides } = require('../host/tool-diff');
const { writeText, readsFile } = require('../host/write-text');
const diffGroup = require('../host/diff-group');
const requestDiff = require('../host/claude-request-diff');
const claudeOpenColumn = require('../host/claude-open-column');
const codexFiles = require('../host/codex-files');
const missingFile = require('../host/claude-missing-file');
const editSearch = require('../host/claude-edit-search');
const { drawnAgain } = require('../host/claude-drawn-again');
const { followUpModeOf } = require('../host/codex-settings');
const codexTimeline = require('../host/codex-timeline');
const { openContent, asChangedParts, partWraps, partTitle } = require('../host/open-content');
const brand = require('../brand');
/* Codex's Full access mode and the confirmation Codex's own panel shows before it is turned on. */
const FULL_ACCESS = 'full-access';
/* As Codex's own confirmation words it: what Full access allows, item by item, and for a Cyber model (one whose name has
   "cyber" or "daybreak" in it, as Codex tells them) its own title and warning first. */
const FULL_ACCESS_ASK = Object.freeze({ title: 'Turn on Full Access?', cyberTitle: 'Enable Full Access for Cyber model?', confirm: 'Confirm',
  detail: 'Codex will be able to run commands, use the internet, and create and edit files anywhere on this computer without your permission. This includes but is not limited to:\n\n'
    + 'Files and folders: Read, create, modify, upload, or delete files anywhere on this computer\n'
    + 'Terminal commands: Run commands, install software, and change system settings\n'
    + 'Internet and connected apps: Access websites, send data, and use enabled plugins',
  cyber: 'Cyber models carry a higher risk of dangerous actions. Ensure proper safeguards are in place before granting full access.' });
const cyberModel = (id) => /cyber|daybreak/.test(String(id || '').toLowerCase());
/* Codex's Full access confirmation word for word (media/codex-home.js), for a Codex page that draws the dialog itself
   (media/codex-chrome.js askFullAccess). */
const { FULL_ACCESS_WORDS } = require('../../media/codex-home.js');
/* The warning before a Claude Code conversation goes into Bypass permissions. */
const { askBypass } = require('../host/claude-bypass-ask');
/* What a Codex conversation says when its approval mode could not be changed, as Codex's own does. */
const PERMISSIONS_FAILED = 'Could not update permissions';
/* What the page is told when the agent did not do what a held message's button asked, by the agent's name. */
const HELD_NOTES = Object.freeze({
  remove: (agent) => `${agent} has already started on that message.`,
  edit: (agent) => `${agent} has already started on that message.`,
  send: (agent) => `${agent} could not send it now.`,
  sendAll: (agent) => `${agent} could not send them now.`,
});
/* How long the page waits for more of the messages withdrawn together before it gives their words back. */
const UNSENT_MS = 50;
/* The most of a proposed plan saved as PLAN.md: the engine keeps at most 200,000 characters of a plan. */
const PLAN_MAX = 200000;
/* The most of the words typed after a page command that reach the host. */
const PAGE_COMMAND_TEXT_MAX = 20000;
/* What a web fetch's Fetched opens: the address the call asked for, a blank line, and what the call got. The address
   is the call's `url`, else its row's summary. */
function fetchedText(item) {
  let url = '';
  try {
    const input = JSON.parse(String(item.input || '{}'));
    if (input && typeof input.url === 'string') url = input.url;
  } catch (_) { /* a clipped input is no JSON: the summary names the address */ }
  if (!url) url = String(item.summary || '');
  return `${url}\n\n${String(item.result || '')}`;
}

/* One read-only content provider for every panel; it holds the before/after texts of recent diffs, and says when the
   right side of one under review changes. */
const diffDocs = new Map();
let diffRegistration = null;
let diffUsers = 0;
let diffChanged = null;
let changeBars = null;

function acquireDiffProvider(vscode) {
  if (!diffRegistration) {
    diffChanged = typeof vscode.EventEmitter === 'function' ? new vscode.EventEmitter() : null;
    diffRegistration = vscode.workspace.registerTextDocumentContentProvider(DIFF_SCHEME, {
      ...(diffChanged ? { onDidChange: diffChanged.event } : {}),
      provideTextDocumentContent: (uri) => diffDocs.get(uri.toString()) || '',
    });
    changeBars = createChangeBars(vscode, { reviews: () => [...reviews.values()], scheme: DIFF_SCHEME });
  }
  diffUsers++;
  diffGroup.watchEditors(vscode);
}

function releaseDiffProvider() {
  diffGroup.unwatchEditors();
  if (--diffUsers > 0 || !diffRegistration) return;
  diffRegistration.dispose();
  diffRegistration = null;
  diffDocs.clear();
  if (changeBars) changeBars.dispose();
  changeBars = null;
  if (diffChanged) diffChanged.dispose();
  diffChanged = null;
  reviews.clear();
}

/* Diffs of permission requests still open: right side's path -> { panel, requestId }. */
const openDiffs = new Map();
/* Those of them under review one change at a time: right side's path -> { panel, requestId, uri, tool, review }. */
const reviews = new Map();
let diffKeyVscode = null;
/* The list last put under REVIEW_DIFFS_KEY, as JSON. */
let reviewsShown = '[]';
function publishDiffs() {
  if (!diffKeyVscode) return;
  /* Allow in This Project only on the diffs of agents other than Claude Code, whose diff has Claude Code's two answers:
     its grant is named on the request's card, not by this button. A Codex request's diff has Allow All Edits instead,
     its card's words for the same answer. */
  const engineOf = (v) => (v && v.panel && v.panel.state ? v.panel.state.engine : '');
  const granting = [...openDiffs].filter(([, v]) => engineOf(v) !== 'claude').map(([k]) => k);
  const codexGranting = [...openDiffs].filter(([, v]) => engineOf(v) === 'codex').map(([k]) => k);
  Promise.resolve(diffKeyVscode.commands.executeCommand('setContext', GRANT_DIFFS_KEY, granting.filter((k) => !codexGranting.includes(k)))).catch(() => {});
  Promise.resolve(diffKeyVscode.commands.executeCommand('setContext', CODEX_GRANT_DIFFS_KEY, codexGranting)).catch(() => {});
  Promise.resolve(diffKeyVscode.commands.executeCommand('setContext', PROPOSED_DIFFS_KEY, [...openDiffs.keys()].filter((k) => !granting.includes(k)))).catch(() => {});
  Promise.resolve(diffKeyVscode.commands.executeCommand('setContext', OPEN_DIFFS_KEY, [...openDiffs.keys()])).catch(() => {});
  const under = JSON.stringify([...reviews.keys()]);
  if (under !== reviewsShown) {
    reviewsShown = under;
    Promise.resolve(diffKeyVscode.commands.executeCommand('setContext', REVIEW_DIFFS_KEY, [...reviews.keys()])).catch(() => {});
  }
  if (changeBars) changeBars.refresh();
}
/* How long an answer to contextUsage stands while the context in use keeps its size: the breakdown also moves when
   instruction files, skills or memory files change between turns. */
const CONTEXT_FRESH_MS = 20000;
/* How long an answer to contextUsage is waited for: longer than the 30 seconds the Claude engine gives its program, so
   that one the agent did not give fails here rather than being waited for until the tab closes, and the next ask goes. */
const CONTEXT_ASK_MS = 40000;
/* The id of the view's latest compaction that completed, '' for none. */
function lastCompaction(state) {
  const items = state && Array.isArray(state.items) ? state.items : [];
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it && it.kind === 'compaction' && it.status === 'completed') return String(it.id || '');
  }
  return '';
}

/* The view's `context` event (src/ui/view-model.js) from a conversation's contextUsage() answer (src/engines/contract.js):
   the categories it counts by their names, the space left marked `free`, those not loaded (deferred) left out; the
   parts (kind 'part', such as the work plan's injections), whose tokens are counted in another category already, apart
   as `parts`; the memory files and the custom agents; the model's window where the agent counts in a lower one; and the
   model the agent counts for. null for no answer. */
function contextEventOf(u) {
  if (!u || typeof u !== 'object' || !Array.isArray(u.categories)) return null;
  const list = (v) => (Array.isArray(v) ? v : []);
  return {
    type: 'context', used: u.totalTokens, window: u.maxTokens, ...(typeof u.modelWindow === 'number' ? { modelWindow: u.modelWindow } : {}),
    autoCompactAt: u.autoCompactAt, ...(typeof u.model === 'string' && u.model.trim() ? { model: u.model.trim() } : {}),
    categories: list(u.categories).filter((c) => c && c.kind !== 'deferred' && c.kind !== 'part')
      .map((c) => ({ label: String(c.name || ''), tokens: c.tokens, ...(typeof c.id === 'string' && c.id ? { id: c.id } : {}), ...(c.kind === 'free' ? { free: true } : {}) })),
    parts: list(u.categories).filter((c) => c && c.kind === 'part').map((c) => ({ label: String(c.name || ''), tokens: c.tokens, count: c.count, since: c.since })),
    memoryFiles: list(u.memoryFiles).filter((f) => f && typeof f.path === 'string').map((f) => ({ path: f.path, tokens: f.tokens })),
    agents: list(u.agents).filter((a) => a && typeof a.name === 'string').map((a) => ({ name: a.name, tokens: a.tokens })),
  };
}

/* Forgets the diffs of `panel`'s request `requestId`, or of all its requests but those `keep` (an object by request id,
   such as a view's `pending`) has, and closes their tabs; with `focusBack`, the page takes the focus back from a tab
   of them in front of the active group (closeDiffTabs()), unless the request was answered in that tab's title bar. */
function forgetDiffs(panel, requestId, keep, focusBack = false) {
  let gone = false;
  const closed = [];
  const goes = (v) => v.panel === panel && (requestId === undefined || v.requestId === requestId) && !(keep && Object.prototype.hasOwnProperty.call(keep, v.requestId));
  let fromDiff = false;
  for (const [k, v] of openDiffs) if (goes(v)) { openDiffs.delete(k); closed.push(k); gone = true; if (answeredInDiff.delete(k)) fromDiff = true; }
  for (const [k, v] of reviews) if (goes(v)) { reviews.delete(k); gone = true; }
  if (gone) publishDiffs();
  if (closed.length) closeDiffTabs(closed, focusBack && !fromDiff ? panel : null);
}
/* The right sides of the diffs whose request was answered in the diff's title bar (answerFromDiff()), until forgetDiffs()
   closes them. */
const answeredInDiff = new Set();
/* Closes the diff tabs whose right side has one of `paths`. When one of them is in front of the active group, the
   focus is in it, and VS Code leaves it nowhere once the tab closes: `panel`, when given, takes it back then
   (ChatPanel.focusAfterDiff()), as Claude Code's panel has the focus in its message box once a request whose diff
   opened in front is answered there. */
function closeDiffTabs(paths, panel = null) {
  const vscode = diffKeyVscode;
  if (!vscode || !vscode.window || !vscode.window.tabGroups || typeof vscode.TabInputTextDiff !== 'function') return;
  const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs)
    .filter((t) => t.input instanceof vscode.TabInputTextDiff && t.input.modified && t.input.modified.scheme === DIFF_SCHEME && paths.includes(t.input.modified.path));
  if (!tabs.length) return;
  const inFront = !!panel && tabs.some((t) => t.isActive && t.group && t.group.isActive);
  Promise.resolve(vscode.window.tabGroups.close(tabs, true)).then(() => { if (inFront) panel.focusAfterDiff(); }).catch(() => {});
}
/* The tab of an open diff whose right side is `right`, or null. */
function diffTabOf(vscode, right) {
  if (!vscode || !vscode.window || !vscode.window.tabGroups || typeof vscode.TabInputTextDiff !== 'function') return null;
  const key = right.toString();
  return vscode.window.tabGroups.all.flatMap((g) => g.tabs)
    .find((t) => t.input instanceof vscode.TabInputTextDiff && t.input.modified && t.input.modified.toString() === key) || null;
}
/*
 * Whether the user is still going through what a conversation's diffs show, as Claude Code's panel follows it: from a
 * request's diff opening in front in a group other than the conversation's, while the conversation is (`untilFront`),
 * or from one being allowed in its title bar, until the user moves or selects in another document with the keyboard or
 * the mouse, the conversation closes, or, `untilFront`, it comes to the front. The next request's diff to open takes it
 * (tookReview()): one the queue opens while the conversation is behind opens in front still, with an editor in front of
 * the active group.
 */
let reviewing = null;
function watchReview(vscode, panel, uri, { untilFront = false } = {}) {
  stopReview();
  const key = uri.toString();
  const subs = [];
  if (vscode && vscode.window && typeof vscode.window.onDidChangeTextEditorSelection === 'function') {
    subs.push(vscode.window.onDidChangeTextEditorSelection((e) => {
      const doc = e && e.textEditor && e.textEditor.document;
      if (e && e.kind && doc && doc.uri && doc.uri.toString() !== key) stopReview();
    }));
  }
  reviewing = { panel, untilFront, subs };
}
function stopReview() {
  if (!reviewing) return;
  for (const s of reviewing.subs) { try { s.dispose(); } catch (_) { /* gone */ } }
  reviewing = null;
}
function tookReview(panel) {
  const was = !!reviewing && reviewing.panel === panel;
  if (was) stopReview();
  return was;
}

/* Whether `tab` is a diff of these pages: any, or with `request` that of a request's proposed change, whose right
   side is /<request>/after/<file> (an edit's row's Open diff has /<item>/edit-after/<file>). */
function isOurDiffTab(vscode, tab, { request = false } = {}) {
  if (!tab || typeof vscode.TabInputTextDiff !== 'function' || !(tab.input instanceof vscode.TabInputTextDiff)) return false;
  const m = tab.input.modified;
  return !!m && m.scheme === DIFF_SCHEME && (!request || /^\/[^/]+\/after\//.test(m.path || ''));
}
/* The vscode.diff calls still running, by their right side's path, so that a second call for a diff waits for the tab
   the first one opens instead of opening another beside it. */
const diffsOpening = new Map();

/*
 * Answers the permission request whose diff has `uri` as its right side. Returns false when no such request is open
 * or `decision` is not one of PERMISSION_DECISIONS. The title bar's buttons call it. An allow of a diff some of whose
 * changes were rejected makes the change its right side shows (reviewedInput()). The diff closes once the
 * conversation has taken the answer; one it turns away (false: the request no longer waits there) leaves the diff
 * open with the request, and the request's permissionSettled closes it whenever it comes (dispatch()).
 */
function answerFromDiff(uri, decision) {
  const key = uri && typeof uri.path === 'string' ? uri.path : '';
  const d = openDiffs.get(key);
  if (!d || !PERMISSION_DECISIONS.includes(decision)) return false;
  const input = decision === 'deny' ? null : reviewedInput(d.panel, d.requestId);
  if (input) d.panel.showReviewed(d.requestId);
  answeredInDiff.add(key);
  Promise.resolve().then(() => (input ? d.panel.respond(d.requestId, decision, { input }) : d.panel.respond(d.requestId, decision)))
    .then((taken) => {
      if (taken === false) { answeredInDiff.delete(key); return; }
      forgetDiffs(d.panel, d.requestId);
      /* Allowed in its title bar: the user is going through the diffs still (watchReview()). */
      if (decision !== 'deny') watchReview(diffKeyVscode, d.panel, uri);
    })
    .catch((err) => d.panel.showError(err));
  return true;
}

/* The input that makes the change the right side of request `requestId`'s diff shows, once some of it was rejected;
   null when nothing of it was (diff-review.js). */
function reviewedInput(panel, requestId) {
  for (const v of reviews.values()) if (v.panel === panel && v.requestId === requestId) return v.review.input(v.tool);
  return null;
}

/* What the status bar says when a change cannot be decided. */
const CHANGE_NOTES = Object.freeze({
  noDiff: 'Click in the right side of a proposed change first.',
  tooMany: 'This diff has too many changes to review one by one. Use Accept Proposed Changes or Reject Proposed Changes.',
  none: 'No change at the cursor.',
  gone: 'That change was already decided.',
});

/*
 * Accepts (keeps) or rejects (puts the file's own lines back) one change of a diff under review: the one whose bar
 * `thread` is, or without one, the one at the cursor in the active editor. Returns '' once done, else what the status
 * bar says instead. The bars' buttons and Accept or Reject Change at Cursor call it.
 */
function decideChange(thread, accept) {
  const vscode = diffKeyVscode;
  if (!vscode) return CHANGE_NOTES.noDiff;
  const ed = vscode.window && vscode.window.activeTextEditor;
  const uri = thread && thread.uri ? thread.uri : ed && ed.document ? ed.document.uri : null;
  const v = uri && uri.scheme === DIFF_SCHEME ? reviews.get(uri.path) : null;
  const say = (text, ms = 3000) => { if (typeof vscode.window.setStatusBarMessage === 'function') vscode.window.setStatusBarMessage(text, ms); return text; };
  if (!v) return say(CHANGE_NOTES.noDiff);
  const left = v.review.left();
  if (!left) return say(CHANGE_NOTES.tooMany, 5000);
  const key = thread ? (changeBars ? changeBars.keyOf(thread) : '') : ((changeAt(left, ed && ed.selection ? ed.selection.active.line : -1) || {}).key || '');
  const ok = key && (accept ? v.review.accept(key) : v.review.rejectChange(key));
  if (!ok) return say(thread ? CHANGE_NOTES.gone : CHANGE_NOTES.none);
  /* A bar's button leaves the active group as it was: the diff's group is made the active one again while the
     conversation is the active editor, as Claude Code's panel does once a bar of its diff is pressed. */
  if (thread && v.panel && typeof v.panel.reactivateDiff === 'function') v.panel.reactivateDiff(v.uri);
  if (!accept) putDiffDoc(v.uri, v.review.text);
  publishDiffs();
  /* The request's card says how many of Claude's changes were rejected and shows what is left of the change, as
     Claude Code's card does (media/claude-request-card.js reviewOf). */
  const total = createReview(v.review.before, v.review.proposal).changes().length;
  const rejected = Math.max(0, total - v.review.changes().length);
  v.panel.post({ type: 'diffReview', requestId: v.requestId, total, rejected, change: rejected && rejected < total ? vm.changeOfTexts('', v.review.before, v.review.text, v.panel.state && v.panel.state.engine) : null });
  const done = v.review.done();
  if (done) say(done, 5000);
  return '';
}

/* The commands that make the first to the eighth editor group the active one. */
const GROUP_FOCUS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'].map((n) => `workbench.action.focus${n}EditorGroup`);
/* Makes the editor group that shows the diff whose right side is `right` the active one. */
async function focusGroupOf(vscode, right) {
  const groups = vscode.window && vscode.window.tabGroups ? vscode.window.tabGroups.all : [];
  const key = right.toString();
  const group = groups.find((g) => g.tabs.some((t) => t.input && t.input.modified && t.input.modified.toString() === key));
  const command = group && group.viewColumn ? GROUP_FOCUS[group.viewColumn - 1] : '';
  if (command) await Promise.resolve(vscode.commands.executeCommand(command)).catch(() => {});
}

/* The line under the mark of an empty page: a Claude Code or OpenCode page has the Claude Code panel's words, a Codex
   page a line of the same kind naming Codex. */
/* The words of caps message `caps`'s fields that are on, in their order, as the page's body carries them (data-caps). */
function capsWordsOf(caps) {
  return Object.keys(caps || {}).filter((k) => caps[k] === true).join(' ');
}
/* The caps fields of a conversation of engine `engine` whose program speaks ACP (src/engines/registry.js acp), both
   false for any other: acpRequests, its requests as ACP gives them (a write or an edit naming the file it changes, the
   answers the agent's options, one of them marked as the one it offers first), which media/chat.js asks and answers as
   the panel asks and answers its own; and acpCommands, its commands as ACP gives them (the agent's own, offered once it
   lists them, each taking what is typed after it), beside which the page offers its own /effort, /bookmarks, /mention
   and /help. */
function acpCapsOf(engine) {
  const acp = !!(engineRegistry.byId(engine) || {}).acp;
  return { acpRequests: acp, acpCommands: acp };
}

/* What the host says of the day's Agent Tower tip (chat/src/host/tower-tip.js info()), or null without one. */
function towerTipOf(towerTip) {
  try { return towerTip && typeof towerTip.info === 'function' ? towerTip.info() || null : null; } catch (_) { return null; }
}

function welcomeWords(engine, agent) {
  return engine === 'codex' ? `Ask ${agent} about this project, or tell it what to change.` : 'What to do first? Ask about this codebase or we can start writing code.';
}

function putDiffDoc(uri, text) {
  const key = uri.toString();
  const had = diffDocs.get(key);
  const next = String(text == null ? '' : text);
  diffDocs.delete(key);
  diffDocs.set(key, next);
  while (diffDocs.size > 100) diffDocs.delete(diffDocs.keys().next().value);
  if (had !== undefined && had !== next && diffChanged) diffChanged.fire(uri);
}

function subscribe(conversation, listener) {
  const off = conversation.on(listener);
  if (typeof off === 'function') return off;
  if (off && typeof off.dispose === 'function') return () => off.dispose();
  return () => {};
}

const fileRef = (p) => (typeof p === 'string' && p && p.length <= 1024 && !/[\0\r\n]/.test(p) ? p : '');

/* A message's PDF, text and other files from the page, made into what send() takes (src/engines/contract.js
   DocumentAttachment). Only the kinds the agent takes are kept, within the page's limits (media/composer.js
   documentFits).
   A text an editor command attached (`context` 'editor': a notebook cell, the problems at a place, a failed test)
   keeps that mark and its whole name, as its card shows it: a slash there is part of a problem's message, not a
   folder.
   A Pasted text the page made of a long paste keeps its `pasted: true`. */
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const base64Bytes = (b64) => Math.floor(b64.length * 3 / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
const documentName = (name) => String(name || '').split(/[\\/]/).pop().slice(0, 200) || 'Document';
const editorTextName = (name) => String(name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200) || 'Document';
function documentsOf(list, takes) {
  const out = [];
  const sizes = [];
  for (const d of Array.isArray(list) ? list : []) {
    if (!d || !takes || (d.kind === 'file' ? takes.anyFile !== true : (d.kind !== 'pdf' && d.kind !== 'text') || takes[d.kind] !== true)) continue;
    if (typeof d.data !== 'string' || !d.data || d.data.length % 4 !== 0 || !BASE64.test(d.data)) continue;
    const size = base64Bytes(d.data);
    if (!size || pageLogic.documentFits(size, sizes)) continue;
    sizes.push(size);
    const editor = d.kind === 'text' && d.context === 'editor';
    const mediaType = d.kind === 'pdf' ? 'application/pdf' : d.kind === 'file' ? 'application/octet-stream' : 'text/plain';
    out.push({ kind: d.kind, name: editor ? editorTextName(d.name) : documentName(d.name), mediaType, data: d.data,
      ...(editor ? { context: 'editor' } : {}), ...(d.kind === 'text' && d.pasted === true ? { pasted: true } : {}) });
  }
  return out;
}

/* The plan a plan call's input carries (`input`, the JSON the view keeps), and the file it names, as Claude Code's
   ExitPlanMode once took them; '' for each it does not have. */
function planInput(input) {
  let v = null;
  try { v = typeof input === 'string' && input.trim().startsWith('{') ? JSON.parse(input) : null; } catch (_) { v = null; }
  return { plan: v && typeof v.plan === 'string' ? v.plan : '', file: v && typeof v.planFilePath === 'string' ? fileRef(v.planFilePath) : '' };
}

/* The command a shell call's input carries (`input`, the JSON the view keeps); '' when it has none. */
function commandOfInput(input) {
  let v = null;
  try { v = typeof input === 'string' && input.trim().startsWith('{') ? JSON.parse(input) : null; } catch (_) { v = null; }
  return v && typeof v.command === 'string' ? v.command : '';
}

/* The prompt that call `item` shows alone in its box on a page of `engine`, whole, from the call's input: a Claude Code
   Agent's (Task in older versions), as media/claude-agent-prompt.js promptOf finds it, or the prompt the view keeps of
   another agent's subagent call (view-model.js SUBAGENT_CALLS); '' for any other call. */
function promptOfCall(item, engine) {
  const claude = engine === 'claude';
  if (!item || (claude ? !/^(Agent|Task)$/.test(String(item.name || '')) : typeof item.prompt !== 'string')) return '';
  let v = null;
  try { v = typeof item.input === 'string' && item.input.trim().startsWith('{') ? JSON.parse(item.input) : null; } catch (_) { v = null; }
  const prompt = v && typeof v.prompt === 'string' ? v.prompt : (claude ? '' : item.prompt);
  return typeof prompt === 'string' && prompt.trim() ? prompt : '';
}

/* A text or reasoning delta with nothing beside its text and time. */
const bareDelta = (ev) => typeof ev.delta === 'string' && ev.delta !== '' && Object.keys(ev).every((k) => k === 'type' || k === 'delta' || k === 'at');
/* Whether the view `state` shows another model than `model`, as after a replay whose last turn ran on an earlier one. */
const otherModel = (state, model) => !!(model && model.id && (!state.model || state.model.id !== model.id));

/* The regular file `ref` names: an absolute path as it is, a relative one inside one of `roots` without leaving it. '' when
   there is none. */
async function findFile(ref, roots) {
  const candidates = [];
  if (path.isAbsolute(ref)) candidates.push(path.normalize(ref));
  else {
    for (const root of roots) {
      const abs = path.resolve(root, ref);
      const rel = path.relative(root, abs);
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) candidates.push(abs);
    }
  }
  for (const c of candidates) {
    try { if ((await fs.promises.stat(c)).isFile()) return c; } catch (_) { /* not there */ }
  }
  return '';
}

/* The colour agentTower.chat.userMessageColor gives your own messages: a plain CSS colour (#90EE90, lightgreen,
   rgb(144,238,144)) or a theme colour (var(--vscode-charts-green)); ''
   for anything else, so nothing else reaches the page's styles. media/chat.js checks it the same way. */
function ownColor(value) {
  const v = String(value == null ? '' : value).trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(v) || /^[a-zA-Z]{3,30}$/.test(v) || /^(rgb|rgba|hsl|hsla)\([0-9.,%\s/deg]+\)$/.test(v)
    || /^var\(--vscode-[a-zA-Z0-9-]+\)$/.test(v)) return v;
  return '';
}

function modelForPage(m) {
  /* `description`, where the engine gives one, is the line the model list shows under its name; `resolvedModel`, the
     model a Claude Code program runs for the row (its Default's), names the row on the model button; `promoListPrice`,
     a Claude Code program's list price of a row offered for less, is struck out in its line; `overflow` and `disabled`,
     as a Claude Code program marks a row, fold it into its menu's More models row and leave it out of the rows each
     side of that fold counts; `unavailable`, a model its program says the account cannot use, is drawn locked. */
  return { id: m.id, name: m.name || m.id, vendor: m.vendor || '', group: groupOf(m), contextWindow: m.contextWindow || 0,
    ...(typeof m.description === 'string' && m.description.trim() ? { description: m.description.trim().slice(0, 200) } : {}),
    ...(typeof m.resolvedModel === 'string' && m.resolvedModel.trim() ? { resolvedModel: m.resolvedModel.trim().slice(0, 300) } : {}),
    ...(typeof m.promoListPrice === 'string' && m.promoListPrice.trim() ? { promoListPrice: m.promoListPrice.trim().slice(0, 40) } : {}),
    ...(m.overflow === true ? { overflow: true } : {}), ...(m.disabled === true ? { disabled: true } : {}), ...(m.unavailable === true ? { unavailable: true } : {}) };
}

class ChatPanel {
  /**
   * @param {{
   *   panel: import('vscode').WebviewPanel,
   *   extensionUri: import('vscode').Uri,
   *   conversation: { on(listener: (ev: object) => void): (Function|{dispose(): void}), send(text: string, extra?: object): unknown,
   *     abort(): unknown, setModel(model: object): unknown, options?(): object[], setOption?(id: string, value: string): unknown,
   *     commands?(): object[], attachments?(): object, respondQuestion?(requestId: string, answer: object): unknown,
   *     checkBackground?(): unknown, history?(opts?: { before: number }): unknown, compact?(): Promise<void>, id?: string },
   *   listModels: () => Promise<object[]>,
   *   respond: (requestId: string, decision: string, opts?: { message: string }) => unknown,
   *   history?: object[],
   *   model?: object,
   *   modelInfo?: (providerId: string, modelId: string) => object | null,
   *   onDidChangeState?: (head: object) => void,
   *   findFiles?: (query: string, how: { order?: 'claude' }) => Promise<Array<{ path: string, rel: string, name: string }>>,
   *   addFiles?: (paths: string[]) => ({ refs: object[], note?: string } | Promise<{ refs: object[], note?: string }>),
   *   selection?: { describe(): ({ label: string } | null), current(): object | null, onDidChange(fn: () => void): { dispose(): void } },
   *   planBar?: { summary(): (object | null), onDidChange(fn: (summary: object | null) => void): { dispose(): void }, open(part: string, row?: string): unknown,
   *     openConversation?(target: { sourceId: string, sessionId: string, title: string }): unknown },
   *   onTimeZone?: (zone: string) => void,
   *   onPage?: () => void, called on every message from the page,
   *   rewind?: (target: { itemId: string, messageId: string, text: string, ordinal: number }, how?: { mode?: string, turnId?: string, undo?: boolean }) => unknown,
   *   info?: () => (Array<{ label: string, value: string }> | Promise<Array<{ label: string, value: string }>>),
   *   sound?: { on(): boolean, set(on: boolean): unknown },
   *   loadImage?: (src: string) => Promise<{ ok: true, dataUrl: string } | { ok: false, reason: string }>,
   *   links?: { current(): { rev: number, list: object[] }, onDidChange(fn: () => void): { dispose(): void }, open(sourceId: string, sessionId: string): unknown },
   *   vscode?: object,
   *   now?: () => number,
   *   contextAskMs?: number, how long an answer to contextUsage is waited for (CONTEXT_ASK_MS),
   *   log?: (line: string) => void,
   *   onEarlier?: (older: object[], before: number) => void,
   * }} opts
   */
  constructor(opts) {
    const vscode = opts.vscode || require('vscode');
    this.vscode = vscode;
    this.panel = opts.panel;
    this.conversation = opts.conversation;
    this.listModels = opts.listModels;
    this.modelsErrorOf = typeof opts.modelsError === 'function' ? opts.modelsError : null;
    this.respond = opts.respond;
    /* Reads the conversation's history again for Retry on the page's Couldn't load messages bar: a Promise of the
       events to draw, which the panel shows while the conversation's `historyFailed` names why the first read failed. */
    this.reloadEvents = typeof opts.reloadHistory === 'function' ? opts.reloadHistory : null;
    this.reloadingHistory = false;
    this.onDidChangeState = opts.onDidChangeState || null;
    this.now = opts.now || Date.now;
    this.contextAskMs = Number(opts.contextAskMs) > 0 ? Number(opts.contextAskMs) : CONTEXT_ASK_MS;
    /* The timer of the wait before the next request's diff opens (followQueue), and those that set and clear it. */
    this.queueTimer = null;
    this.setTimer = typeof opts.setTimer === 'function' ? opts.setTimer : setTimeout;
    this.clearTimer = typeof opts.clearTimer === 'function' ? opts.clearTimer : clearTimeout;
    /* The request whose diff the queue opened behind another tab, '' for none (openDiff(), showBehind()). */
    this.diffBehind = '';
    /* What stops the watch begun when a request's diff opened with its group made the active one (keepDiffAhead()). */
    this.aheadWatch = null;
    this.extensionUri = opts.extensionUri;
    this.models = null;
    this.modelsError = '';
    this.loadingModels = null;
    this.ready = false;
    /* Those waiting for the page to say it is ready (whenReady). */
    this.readyWaiters = [];
    this.posted = null;
    this.timer = null;
    this.disposed = false;
    this.lastKey = '';
    this.options = this.readOptions();
    this.commands = this.read('commands', []);
    /* Before its program lists them (Claude Code does once it runs), the commands its agent listed last in this folder on
       this channel, so that the slash menu has them from the start, as Claude Code's panel: `commandsStore`
       { get(engine, where), set(engine, list, where) }, `where` as commandsPlace gives it (src/host/known-commands.js). */
    this.commandsStore = opts.commandsStore && typeof opts.commandsStore.get === 'function' ? opts.commandsStore : null;
    /* The order other conversations' senders first spoke in each conversation, which the page colours their marks by,
       one for the whole machine (src/host/peer-order.js): given to the page before it draws the conversation, and a
       sender it draws first put after the others. */
    this.peerOrder = opts.peerOrder && typeof opts.peerOrder.get === 'function' && typeof opts.peerOrder.add === 'function' ? opts.peerOrder : null;
    if (!(Array.isArray(this.commands) && this.commands.length)) this.commands = this.knownCommands();
    this.findFiles = typeof opts.findFiles === 'function' ? opts.findFiles : null;
    /* Whether Claude Code trusts the conversation's folder, asked before its program starts (`trustGate`,
       src/host/claude-folder-trust.js): '' until asked, then 'trusted' or 'declined'. */
    this.trustGate = opts.trustGate && typeof opts.trustGate.gate === 'function' ? opts.trustGate : null;
    this.trustState = '';
    /* `answerMarks` (above), and the answers this page's box sent lately with what each made the record say, so that
       one that comes back unsent can be taken back (giveBack). */
    this.answerMarks = opts.answerMarks && typeof opts.answerMarks.sent === 'function' ? opts.answerMarks : null;
    this.answersSent = [];
    this.trustSub = this.trustGate && typeof this.trustGate.onTrusted === 'function'
      ? this.trustGate.onTrusted(() => { if (this.trustState === 'declined') this.afterTrust(this.folderTrusted()); }) : null;
    /* `waitToStart` () => boolean, optional: true while the page is the one the sidebar shows in its empty view, a new
       conversation's (src/host/chat-sidebar.js standby), whose program waits for the user rather than starting once the
       page is up (waitsToStart): the page asks about the folder once it is up (askTrustAhead), and the program starts
       once the user has typed in the box of a folder that is trusted then (startTyped), else with the first message. */
    this.waitToStart = typeof opts.waitToStart === 'function' ? opts.waitToStart : null;
    this.typedAsking = false;
    /* The page's question about its folder before the first message while it is asked (askTrustAhead), else null; and
       whether words were put into its box from elsewhere (compose), which leaves that question to the first message
       where the box takes the keys. */
    this.askingAhead = null;
    this.composedInto = false;
    /* `startAnew` ({ text, extra, goal? }) => Promise<boolean>, optional: for a conversation that has no thread and
       sends nothing, as the Codex one the sidebar makes for its empty view (its standsBy()), the page's first message
       (or a goal set on the page, `goal`) goes to a conversation this starts in its place; false or a failure gives
       the words back to the box (sendAnew). */
    this.startAnew = typeof opts.startAnew === 'function' ? opts.startAnew : null;
    this.startingAnew = false;
    /* recent() and openRecent(id): the folder's latest other conversations, listed on an empty page. */
    this.recent = typeof opts.recent === 'function' ? opts.recent : null;
    /* The latest conversations last given to the page (postRecent), as JSON. */
    this.recentGiven = '';
    this.openRecent = typeof opts.openRecent === 'function' ? opts.openRecent : null;
    /* modelsChanged(): the agent's model list changed (its modelsChanged event), for the other tabs to list it again. */
    this.modelsChanged = typeof opts.modelsChanged === 'function' ? opts.modelsChanged : null;
    this.pageCommands = typeof opts.pageCommands === 'function' ? opts.pageCommands : null;
    this.worktreeOf = typeof opts.worktreeOf === 'function' ? opts.worktreeOf : null;
    this.runPageCommand = typeof opts.runPageCommand === 'function' ? opts.runPageCommand : null;
    this.addFiles = typeof opts.addFiles === 'function' ? opts.addFiles : null;
    this.selection = opts.selection || null;
    this.planBar = opts.planBar || null;
    this.onTimeZone = typeof opts.onTimeZone === 'function' ? opts.onTimeZone : null;
    this.onPage = typeof opts.onPage === 'function' ? opts.onPage : null;
    this.rewind = typeof opts.rewind === 'function' ? opts.rewind : null;
    /* What a rewind of the conversation can take back, once its engine has said (setRewindModes). */
    this.rewindModes = [];
    this.info = typeof opts.info === 'function' ? opts.info : null;
    this.sound = opts.sound && typeof opts.sound.on === 'function' ? opts.sound : null;
    this.loadImage = typeof opts.loadImage === 'function' ? opts.loadImage : null;
    this.replyImagesOn = typeof opts.replyImages === 'function' ? opts.replyImages : null;
    this.links = opts.links && typeof opts.links.current === 'function' ? opts.links : null;
    this.beforeSend = typeof opts.beforeSend === 'function' ? opts.beforeSend : null;
    /* For checks: how long saveFirst() waits, else SAVE_MS. */
    this.saveMs = opts.saveMs > 0 ? opts.saveMs : SAVE_MS;
    this.view = opts.view && typeof opts.view.focus === 'function' ? opts.view : null;
    this.marks = opts.marks && typeof opts.marks.get === 'function' && typeof opts.marks.set === 'function' ? opts.marks : null;
    this.connectProvider = typeof opts.connectProvider === 'function' ? opts.connectProvider : null;
    this.visibleModels = typeof opts.visibleModels === 'function' ? opts.visibleModels : null;
    this.composer = typeof opts.composer === 'function' ? opts.composer : null;
    /* The day's Agent Tower tip on the empty page (chat/src/host/tower-tip.js): `towerTip.info()` is what the page is
       told, in its HTML and with the message box's settings; `towerTip.noteSent()` is called when a message goes. */
    this.towerTip = opts.towerTip && typeof opts.towerTip.info === 'function' ? opts.towerTip : null;
    this.permissionMode = opts.permissionMode && typeof opts.permissionMode.get === 'function' ? opts.permissionMode : null;
    this.forkFrom = typeof opts.forkFrom === 'function' ? opts.forkFrom : null;
    this.detached = typeof opts.detached === 'function' ? opts.detached : null;
    this.onDetached = typeof opts.onDetached === 'function' ? opts.onDetached : null;
    this.recheck = opts.recheck !== false;
    this.snapshot = typeof opts.snapshot === 'function' ? opts.snapshot : null;
    this.stopWork = typeof opts.stop === 'function' ? opts.stop : null;
    this.signals = typeof opts.signals === 'boolean' ? opts.signals : !!this.stopWork;
    this.mapExtras = opts.mapExtras && typeof opts.mapExtras === 'object' ? opts.mapExtras : null;
    this.schedules = opts.schedules && typeof opts.schedules.schedules === 'function' ? opts.schedules : null;
    this.depGraph = opts.depGraph && typeof opts.depGraph.of === 'function' ? opts.depGraph : null;
    /* The links the page was last given, as JSON, and for which conversation id; whether the page shows its agent map
       view, which a page loaded again shows again. */
    this.linksKey = '';
    this.linksFor = null;
    this.mapViewOn = false;
    /* The latest change of its view the page sent (its `seq`) that this panel has taken, which postView sends back. */
    this.viewSeq = 0;
    this.mapModeNow = 'graph';
    this.found = { detached: [], runs: [], codexExec: [] };
    /* The comments on each open plan request, by request id ({ id, selectedText, comment, start, end }, as
       media/plan-notes.js takes them), which the chat page and the plan's tab both show and add to. */
    this.planNotes = new Map();
    this.planNoteSeq = 0;
    this.planPreview = null;
    this.map = agentMap.NO_MAP;
    this.mapKey = '';
    this.readRange = typeof opts.readRange === 'function' ? opts.readRange : null;
    this.supervisor = opts.supervisor && typeof opts.supervisor.badge === 'function' ? opts.supervisor : null;
    this.foldLines = typeof opts.foldLines === 'function' ? opts.foldLines : null;
    this.engineRestart = opts.engineRestart && typeof opts.engineRestart.stateOf === 'function' ? opts.engineRestart : null;
    this.engineRestartSent = '';
    /* () => [{ id, text }]: the conversation's user messages as its engine has them, which Edit message looks up a
       message sent in this window in (rewind.js messageOf). */
    this.userMessages = typeof opts.userMessages === 'function' ? opts.userMessages : null;
    /* `opensOnMessages`: true when the conversation has messages that the page is given only after it is made (replay(),
       adopt()), which html() then builds it for. */
    this.opensOnMessages = opts.opensOnMessages === true;
    /* `worktreeMaybe`: true when the conversation's folder is not the workspace's, so that it may be a worktree, whose
       bar the page is told of only once git has been asked (postWorktree); html() then has the page hold its log back
       until it is. */
    this.worktreeMaybe = opts.worktreeMaybe === true;
    this.readOnly = readOnlyOf(opts.readOnly);
    /* A conversation that takes no messages of its own (a Codex sub-agent's, readOnly() saying why) shows its history the
       same way, with that sentence and no Retry. */
    if (!this.readOnly) {
      const own = readOnlyOf({ text: this.read('readOnly', '') });
      if (own) this.readOnly = { ...own, child: true };
    }
    this.retryOpen = typeof opts.retry === 'function' ? opts.retry : null;
    /* `openingTitle`: the conversation's title as the window knows it before the page has drawn it, a string or a
       function giving one, for the block the page shows while it opens (src/ui/opening-splash.js); the title its view
       has otherwise. */
    this.openingTitle = typeof opts.openingTitle === 'function' ? opts.openingTitle : () => String(opts.openingTitle || '');
    this.ideContext = opts.ideContext && typeof opts.ideContext.on === 'function' && typeof opts.ideContext.text === 'function' ? opts.ideContext : null;
    this.branch = typeof opts.branch === 'function' ? opts.branch : null;
    /* A Codex page's `$` skills, "+" plugins, /status and /feedback (src/host/codex-composer.js): the page messages it
       takes, and the mentions a message carries. */
    this.codexComposer = opts.codexComposer && typeof opts.codexComposer.onMessage === 'function' ? opts.codexComposer : null;
    /* A Claude Code page's session changes, prompt cache, Status, Sandbox, Skills and Plugins dialogs and auto mode cards
       (src/host/claude-extras.js): the page messages it takes, and the conversation's events it hears first. */
    this.claudeExtras = opts.claudeExtras && typeof opts.claudeExtras.onMessage === 'function' ? opts.claudeExtras : null;
    this.promptHistory = typeof opts.promptHistory === 'function' ? opts.promptHistory : null;
    /* An OpenCode page's Review changes (src/host/opencode-changes.js): the page messages it takes. */
    this.ocChanges = opts.ocChanges && typeof opts.ocChanges.onMessage === 'function' ? opts.ocChanges : null;
    /* An OpenCode page's Recent models (src/host/recent-models.js createRecentPicks): told of each model and effort
       picked on the page once it is set, and given the page's 'recentModels'. */
    this.recentPicks = opts.recentPicks && typeof opts.recentPicks.onMessage === 'function' && typeof opts.recentPicks.picked === 'function' ? opts.recentPicks : null;
    /* Told the id of each model the user picks on the page once it is set, and each effort (chat/index.js pagePicked). */
    this.modelPicked = typeof opts.modelPicked === 'function' ? opts.modelPicked : null;
    this.effortPicked = typeof opts.effortPicked === 'function' ? opts.effortPicked : null;
    /* The model menu's Set as default for new conversations: the conversation's model and effort become the settings of
       its agent's new conversations (chat/index.js setNewDefault). */
    this.setNewDefault = typeof opts.setNewDefault === 'function' ? opts.setNewDefault : null;
    /* What the settings of the agent's new conversations fix, and opening them, for the model menu's row that says so
       (chat/src/host/new-settings.js fixedOf, openFixed). */
    this.newFixed = typeof opts.newFixed === 'function' ? opts.newFixed : null;
    this.openNewFixed = typeof opts.openNewFixed === 'function' ? opts.openNewFixed : null;
    /* An OpenCode page's Export session (src/host/session-export.js): the page messages it takes. */
    this.sessionExport = opts.sessionExport && typeof opts.sessionExport.onMessage === 'function' ? opts.sessionExport : null;
    /* The conversation's whole history read at once without loading it, for an engine that pages it from its end and
       gives each turn once (Codex's readHistory): wholeEvents() takes it there instead of paging history({ before }). */
    this.wholeHistory = typeof opts.wholeHistory === 'function' ? opts.wholeHistory : null;
    /* Messages for the page held until it has loaded: compose, prefill and focus. */
    this.waiting = [];
    this.prefills = new Map();
    this.prefillSeq = 0;
    /* The text in the page's message box as the page last saved it (src/host/kept-drafts.js). */
    this.keptDraft = '';
    this.detachedTimer = null;
    /* True while the conversation's compact() is asked (compactNow). */
    this.compacting = false;
    /* The page's bookmarks, by the ids of the replies they are on ('ready' and 'bookmarks'), and those a copy's page
       takes from the conversation it was made of, until its view shows their replies (src/ui/fork-marks.js). */
    this.pageMarks = [];
    this.heldMarks = forkMarks.take(this.conversation && this.conversation.id);
    /* What the page keeps for its conversation in its saved state, as it last reported it ('viewsKept'), for a page that
       opens in its place; and what the page before this one kept, which this page starts from (views-carry.js). */
    this.pageViews = null;
    this.givenViews = viewsCarry.take(this.conversation && this.conversation.id);
    /* The ids of those given to the page that it has not reported back yet. */
    this.sentMarks = [];

    let state = Array.isArray(opts.history) ? vm.fromRecords(opts.history, { modelInfo: opts.modelInfo }) : vm.initialState();
    state = vm.reduce(state, { type: 'ui.agent', engine: engineRegistry.pageOf(this.conversation.engine) });
    if (opts.model) state = vm.reduce(state, { type: 'ui.model', model: opts.model });
    this.state = state;
    /* The events the view was built from (keepEvent), for the turns before them to go in front and for the earliest
       ones to be put back (trimView); null for a view drawn from session records, which has none. */
    this.events = Array.isArray(opts.history) && opts.history.length ? null : [];
    this.loadingEarlier = null;
    this.onEarlier = typeof opts.onEarlier === 'function' ? opts.onEarlier : null;
    /* The turns before the latest ones of a long replay, held here until the page asks for them (heldPage()). */
    this.olderHeld = null;
    /* The rows Show older messages brought into this tab's view since it was drawn, which its cap counts on top of
       turnPages.SHOWN_ROWS (trimView); and the id of the row the page reads, '' at the log's end ('reading'). */
    this.fetchedRows = 0;
    this.readingId = '';
    /* What the list of Rewind to before… has read of your messages before the view's (olderPrompts), and how many
       times a list began reading. */
    this.olderAsk = null;
    this.olderAsks = 0;

    const webview = this.panel.webview;
    const mdDir = vscode.Uri.joinPath(this.extensionUri, ...MARKDOWN_IT);
    const iconDir = vscode.Uri.joinPath(this.extensionUri, ...CODICONS);
    const hlDir = vscode.Uri.joinPath(this.extensionUri, ...HIGHLIGHT);
    this.mermaidDir = vscode.Uri.joinPath(this.extensionUri, ...MERMAID);
    /* The plan's tab draws the plan with the same markdown-it, highlight.js and icons. */
    this.previewDirs = { mdDir, hlDir, iconDir };
    /* The history list draws its rows with the session list's row (src/page/session-row.js), beside the chat pages. */
    this.rowsDir = vscode.Uri.joinPath(this.extensionUri, '..', 'src', 'page');
    /* `adoptsPage` { text } on the panel: its webview already has the chat page of the conversation this one was started
       in place of, for that one's first message `text` (src/host/chat-sidebar.js inPlaceOf), as the sidebar's Codex
       conversation that waited has: the page is kept as it is, as a Claude Code conversation's page stays with its
       first message, told the conversation it shows now ('adopt'), and loads nothing again. */
    const adopt = this.panel && this.panel.adoptsPage && typeof this.panel.adoptsPage === 'object' ? this.panel.adoptsPage : null;
    if (adopt) this.panel.adoptsPage = null;
    /* The id of the pages this panel builds, which each of their messages carries (src/ui/page-rebuild.js pageWatch):
       the sidebar's conversations share one webview, and VS Code keeps the page shown before on the screen until the
       next one's page has loaded, so what that page sends meanwhile reaches this panel (ownsMessage). A page taken over
       (`adopt`) is given this id; until it says it has it, what it sends is taken as this page's (`adopting`). */
    this.pageId = crypto.randomBytes(12).toString('base64url');
    this.adopting = !!adopt;
    /* The ids of the messages sent from the box this panel took, the latest SENDS_KEPT (onPageMessage). */
    this.sendsTaken = [];
    /* The sidebar asks it too before it takes a first message as that of the empty view's conversation
       (src/host/chat-sidebar.js attach). */
    if (this.panel && this.panel.inSidebar === true) this.panel.ownsMessage = (m) => this.ownsMessage(m);
    /* Each folder of page-files.js, and whether the package's bundle of the page's files is here. */
    this.pageDirs = { media: vscode.Uri.joinPath(this.extensionUri, 'media'), rows: this.rowsDir, 'markdown-it': mdDir, codicons: iconDir,
      highlight: hlDir, mermaid: this.mermaidDir, bundle: vscode.Uri.joinPath(this.extensionUri, ...pageFiles.FOLDERS.bundle),
      images: vscode.Uri.joinPath(this.extensionUri, ...pageFiles.FOLDERS.images),
      'polygon-clipping': vscode.Uri.joinPath(this.extensionUri, ...pageFiles.FOLDERS['polygon-clipping']) };
    this.pageBundled = pageFiles.bundled(this.extensionUri && this.extensionUri.fsPath);
    if (!adopt) {
      webview.options = {
        enableScripts: true,
        localResourceRoots: pageFiles.roots(this.pageBundled).map((k) => this.pageDirs[k]),
      };
    }
    const build = () => this.html(webview, mdDir, iconDir, hlDir);
    const log = typeof opts.log === 'function' ? opts.log : null;
    this.logLine = (line) => { try { if (log) log(line); } catch (_) { /* not logged */ } };
    this.log = log;
    const who = typeof this.conversation.id === 'string' && this.conversation.id ? ` of ${this.conversation.id}` : '';
    this.rebuild = pageRebuild.create({
      webview, build,
      onBuild: () => { this.ready = false; },
      log: (line) => { try { if (log) log(`the chat page${who} ${line}`); } catch (_) { /* not logged */ } },
      /* As Claude Code's panel says it couldn't load: the page looks whole but will never work. */
      gaveUp: () => {
        if (this.disposed) return;
        Promise.resolve(noticeTime.warning(vscode, PAGE_DID_NOT_LOAD, RELOAD_WINDOW))
          .then((pick) => (pick === RELOAD_WINDOW ? vscode.commands.executeCommand('workbench.action.reloadWindow') : undefined)).catch(() => {});
      },
    });
    /* True from taking a page over until that page's 'ready', which reports the rows it shows (keptRows). */
    this.adoptedPage = !!adopt;
    if (!adopt) webview.html = build();
    else {
      /* The first message shows as it sends, as it did on the page, until the conversation gives it back, at the time it
         is shown here: the conversation gives it back in this row's place and time, and the delays of its turn's rows
         are measured from it (media/chat.js turnSent). */
      if (adopt.text.trim()) this.state = vm.reduce(this.state, { type: 'ui.sending', text: adopt.text }, this.now());
      const cwd = (this.conversation && this.conversation.cwd) || '';
      let real = '';
      try { real = cwd ? fs.realpathSync(cwd) : ''; } catch (_) { real = ''; }
      Promise.resolve(webview.postMessage({ type: 'adopt', conversation: String(this.conversation.id || ''), cwd: [...new Set([cwd, real].filter(Boolean))].join('\n'), pageId: this.pageId })).catch(() => {});
    }

    acquireDiffProvider(vscode);
    diffKeyVscode = vscode;
    this.subs = [
      subscribe(this.conversation, (ev) => this.dispatch(ev)),
      toOff(editMenu.watch(webview)),
      toOff(webview.onDidReceiveMessage((msg) => this.onPageMessage(msg))),
      toOff(this.panel.onDidChangeViewState(() => {
        if (this.panel.visible) this.schedule();
        this.pauseSuggestions(false);
        if (this.diffBehind && this.panel.active) this.showBehind();
        if (reviewing && reviewing.panel === this && reviewing.untilFront && this.panel.active) stopReview();
      })),
      toOff(this.panel.onDidDispose(() => this.dispose())),
    ];
    if (this.selection) this.subs.push(toOff(this.selection.onDidChange(() => { if (this.ready) this.postSelection(); })));
    if (this.planBar) this.subs.push(toOff(this.planBar.onDidChange((summary) => { if (this.ready) this.post({ type: 'planBar', summary: summary || null }); })));
    if (this.links) this.subs.push(toOff(this.links.onDidChange(() => { if (this.ready) this.postConversations(); })));
    if (this.permissionMode && typeof this.permissionMode.onDidChange === 'function') {
      this.subs.push(toOff(this.permissionMode.onDidChange(() => { if (this.ready) this.postPermissionMode(); })));
    }
    if (this.supervisor && typeof this.supervisor.onDidChange === 'function') {
      this.subs.push(toOff(this.supervisor.onDidChange(() => this.postSupervisors())));
    }
    if (this.mapExtras && typeof this.mapExtras.onDidChange === 'function') {
      this.subs.push(toOff(this.mapExtras.onDidChange((what) => { if (what === 'work') this.lookForDetached(0); else { this.mapAskedAt = {}; this.postMap(); } })));
    }
    if (this.schedules && typeof this.schedules.onDidChange === 'function') {
      this.subs.push(toOff(this.schedules.onDidChange(() => this.postMap())));
    }
    if (this.depGraph && typeof this.depGraph.onDidChange === 'function') {
      this.subs.push(toOff(this.depGraph.onDidChange(() => this.postLinks())));
    }
    if (this.depGraph && typeof this.depGraph.onDidWantMap === 'function') {
      this.subs.push(toOff(this.depGraph.onDidWantMap((sourceId, sessionId) => this.wantMap(sourceId, sessionId))));
    }
    if (this.ideContext && typeof this.ideContext.onDidChange === 'function') {
      this.subs.push(toOff(this.ideContext.onDidChange(() => { if (this.ready) this.postIdeContext(); })));
    }
  }

  html(webview, mdDir, iconDir, hlDir) {
    const U = this.vscode.Uri;
    const dirs = this.pageDirs || { media: U.joinPath(this.extensionUri, 'media'), rows: this.rowsDir || U.joinPath(this.extensionUri, '..', 'src', 'page'),
      'markdown-it': mdDir, codicons: iconDir, highlight: hlDir, mermaid: this.mermaidDir, images: U.joinPath(this.extensionUri, ...pageFiles.FOLDERS.images),
      'polygon-clipping': U.joinPath(this.extensionUri, ...pageFiles.FOLDERS['polygon-clipping']) };
    const there = (dir, name) => !!(dir && dir.fsPath) && fs.existsSync(path.join(dir.fsPath, name));
    /* The address media/mermaid-view.js loads mermaid from, named on its own tag; none when the build is not there. */
    const library = there(dirs.mermaid, 'mermaid.tiny.js') ? `${pageUri(webview, U.joinPath(dirs.mermaid, 'mermaid.tiny.js'))}` : '';
    /* The page's style sheets and scripts, as page-files.js lists them, or the package's bundle of them; and the
       addresses media/sketch.js loads the Sketch editor from, named on its own tag. */
    const fileUri = (k, name) => pageUri(webview, U.joinPath(dirs[k], name));
    const has = (k, name) => there(dirs[k], name);
    const sketch = pageFiles.sketchFiles({ uri: fileUri, has, withBundle: this.pageBundled === true });
    const files = pageFiles.tags({ uri: fileUri, has, attrs: { library, sketch }, withBundle: this.pageBundled === true });
    const src = webview.cspSource;
    const nonce = crypto.randomBytes(16).toString('base64');
    /* The agent whose page this is (src/engines/registry.js page). A conversation whose engine the registry does not know
       is drawn on the default engine's page: the page has to be some agent's, and what it looks like is the page's own. */
    const engine = engineRegistry.pageOf(this.conversation && this.conversation.engine) || engineRegistry.defaultEngine().page;
    const agent = AGENT_NAMES[engine];
    /* The words of the abilities the page's first caps message turns on (capsOf), on its body as data-caps, which the
       page writes again on each caps message (media/chat.js noteCaps). */
    let capWords = '';
    try { capWords = this.conversation ? capsWordsOf(this.capsOf()) : ''; } catch (_) { capWords = capsWordsOf(acpCapsOf(this.conversation && this.conversation.engine)); }
    /* The conversation's folder and, when it goes through a symbolic link, its real path: programs print either. */
    const cwd = (this.conversation && this.conversation.cwd) || '';
    let real = '';
    try { real = cwd ? fs.realpathSync(cwd) : ''; } catch (_) { real = ''; }
    const folders = [...new Set([cwd, real].filter(Boolean))];
    const attr = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const icon = (name) => `<i class="codicon codicon-${name}" aria-hidden="true"></i>`;
    /* The rail's glyphs are SVG drawn here so they look the same on every system: a bar with a triangle for the two
       ends, a small triangle for one message, a chevron on the handle. */
    const glyph = (body, size = 13) => `<svg class="rail-glyph" width="${size}" height="${size}" viewBox="0 0 10 10" aria-hidden="true">${body}</svg>`;
    const bar = (y) => `<path d="M1.6 ${y}h6.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" fill="none"/>`;
    const tri = (d) => `<path d="${d}" fill="currentColor"/>`;
    const chevron = (d) => `<path d="${d}" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    /* The message box is named for a screen reader as the Claude Code panel names its own, Message input, on every page
       but a Codex one, which keeps its box as Codex's own has it. */
    /* The toolbar is the Claude Code panel's on every page: +, /, the context ring and the model at the left, then what
       the editor offers with the message (the selection's pill, or a Codex page's IDE context in its place), then at the
       right the subagent filter's pill, ℹ and ♪ (chat.js puts Focus view between them), then the mode and the send
       button. The filter's pill comes first of the right-hand buttons, right after the spacer, so that its words, which
       change with what it shows, take room from the spacer and move no other button. A Codex page puts its approval
       mode's button where the mode is (codex-chrome.js). */
    const ring = '<button id="ring" class="ring tool-btn" type="button" aria-label="Context usage" aria-haspopup="dialog" aria-expanded="false" aria-controls="ctxBox"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle class="track" cx="8" cy="8" r="6" fill="none"></circle><circle class="fill" cx="8" cy="8" r="6" fill="none"></circle></svg></button>';
    const modelPill = '<span class="pill model-pill"><button id="model" type="button" title="Model" aria-haspopup="listbox" aria-expanded="false">Loading models…</button><select id="effort" class="option" hidden></select></span>';
    /* Each shows a sign alone, so each has a name of its own for a screen reader, as Focus view beside them has; whether
       the chime is on is its pressed state (media/chat.js paintSound). */
    const infoSound = '<button id="infoBtn" class="tool-btn" type="button" title="' + attr(pageLogic.INFO_TITLE) + '" aria-label="About this conversation" hidden>&#8505;</button>'
      + '<button id="sound" class="tool-btn" type="button" aria-label="Turn-end chime" hidden></button>';
    const ideCtx = `<button id="ideCtx" class="pill turn-toggle" type="button" aria-pressed="true" hidden>${icon('code')}<span>IDE context</span></button>`;
    const place = this.panel && this.panel.inSidebar === true ? 'sidebar' : 'tab';
    /* The header over the conversation of a page in a tab, as the Claude Code panel's new look has one: the
       conversation's title (chat.js paintPageHead) and Bookmarks; the conversation list and the tab's title bar open
       the folder's other conversations and start a new one. In the sidebar a Codex page draws Codex's own header
       (codex-chrome.js). */
    /* The header of a page of the panel look (a Claude Code, OpenCode or Antigravity page) is the panel's new look's
       (claude-page-head.js), its title a button that renames the conversation, or a heading where the agent's program
       cannot rename one (src/engines/registry.js renames: Antigravity's). In the sidebar it is the panel's there: the
       title and Bookmarks. A Codex one's in a tab is the same, renaming it through Codex; a Codex sub-agent's, whose
       page heads it with the sub-agent's name and has no Rename (codex-chrome.js), has the same buttons and the title a
       heading. A Codex one's takes Codex's own More and Settings before them (codex-chrome.js). */
    const sideBar = place === 'sidebar';
    const panelLook = ENGINE_PAGES[engine].look === 'panel';
    const pageHead = panelLook ? (engineRegistry.byId(engine).renames ? claudePageHead.html({ sideBar }) : claudePageHead.heading({ sideBar }))
      : sideBar ? '' : !this.parentOf() ? claudePageHead.html() : claudePageHead.heading();
    /* A conversation with messages, in its view or in what it is given once the page is made (`opensOnMessages`), has
       its page built without the empty page, a new conversation's wordmark, hint and latest conversations: the page
       draws the messages only once it has loaded and been sent them ('reset'), and until then it would show the empty
       page in their place. The page shows it again if the conversation it is sent has no row after all (media/chat.js
       welcomeHeld). */
    const heldWelcome = this.opensOnMessages === true || rowsIn(this.state);
    /* What the page holds back while it opens (media/chat.js `opening`), so that nothing it draws then moves once the
       host's first messages come: the message box's row of buttons until the models are given ('tools': the buttons
       the program offers show one by one as their messages come, the model's name after "Loading models…"); and the
       log, until the worktree bar ('worktree', only where the conversation's folder is not the workspace's) and the
       read-only banner ('held', when the page opens read-only) have their place over it; and on a new conversation's
       empty page its hint, until the latest conversations come, which would take the hint's place ('recent'); and with
       Focus view on, the log, until the page has it on ('view'), which would otherwise show the rows it hides first. */
    let focusOn = false;
    /* This conversation's own Focus view (view.focus(id), src/host/view-record.js). */
    try { focusOn = !!this.view && typeof this.view.focus === 'function' && this.view.focus(this.conversation && typeof this.conversation.id === 'string' ? this.conversation.id : '') === true; } catch (_) { focusOn = false; }
    /* A Codex page that opens on a conversation's messages holds back the whole page, with Codex's mark in its middle,
       until they are drawn and the message box's row with them ('rows'), as Codex's own page opens a conversation: its
       first frame is then the page as it stays, not its header without the title, an empty log and an empty message
       box. */
    const wholePage = engine === 'codex' && heldWelcome;
    /* A page of the panel look in the sidebar that opens on a conversation's messages holds back the whole page until
       they are drawn ('title'). Its header there is drawn only once the conversation has a title
       (media/claude-side-head.css), and the title comes with the messages; without the hold, its first frames would
       have no header and the log would sit at the page's top, and both would move once the messages came. */
    const sideHeld = sideBar && panelLook && heldWelcome;
    const opening = ['tools', ...(this.worktreeMaybe && this.worktreeOf ? ['worktree'] : []), ...(this.readOnly ? ['held'] : []),
      ...(!heldWelcome && this.recent ? ['recent'] : []), ...(focusOn ? ['view'] : []), ...(wholePage ? ['rows'] : []), ...(sideHeld ? ['title'] : [])].join(' ');
    /* The message box's placeholder while it is empty and idle, as the page writes it once it runs (media/chat.js
       placeholder). On a Codex page it is the one Codex's composer shows: a follow-up's on a page that opens on
       messages, else a new conversation's, which in the sidebar is Codex's home page's (media/codex-chrome.js
       placeholderOf). */
    const idleWords = engine === 'codex' ? codexPlaceholder({ started: heldWelcome, home: sideBar }) : askWords(engine, agent);
    /* Each svg carries its own size and fill: drawn before chat.css applies, one without them fills the page's
       width with a black disc. The send button starts dimmed; the page script lights it once there is something to
       send. */
    /* A Codex page in the sidebar has Codex's New Chat in the right-click menu (package.json webview/context). */
    /* html[data-place]: where the page is; the page takes the background of where it is (chat.css). */
    /* The page is drawn before its style sheets apply, VS Code's own padding still round it, and laid out again once
       they do, its header, log and message box all moving: it stays hidden until the last of them
       (media/page-shown.css) shows it. */
    /* A Codex page gets the conversation's folder (src/host/codex-chrome.js whereOf) in its HTML, so that its Work
       locally row and its header in the sidebar are as they will stay from its first frame (media/codex-chrome.js): the
       host's message after the page has loaded can arrive after the page's first frames. */
    const cxWhere = engine === 'codex' && this.conversation ? codexWhereOf(this.conversation) : null;
    /* The page's body starts with the block of src/ui/opening-splash.js (the agent's logo, its name with the
       conversation's title, and Opening…), which shows while the body is still hidden and covers the page until
       media/chat.js has drawn the conversation the host sends it first, then takes it away. */
    let splashTitle = '';
    try { splashTitle = typeof this.openingTitle === 'function' ? String(this.openingTitle() || '') : ''; } catch (_) { splashTitle = ''; }
    if (!splashTitle && this.state && typeof this.state.title === 'string') splashTitle = this.state.title;
    /* The day's tip goes in the page's HTML, so that its first frame has it in place of the line under the wordmark. */
    const tipInfo = towerTipOf(this.towerTip);
    return `<!DOCTYPE html>
<html lang="en" data-place="${place}" data-page-id="${this.pageId}"${engine === 'codex' ? ` data-vscode-context='{"agentTowerCodexNewChatMenu":true}'` : ''}>
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${src} data:; style-src ${src} 'unsafe-inline'; font-src ${src}; script-src ${src} 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${pageRebuild.watchScript(nonce, earlyKeys.inline() + chatFonts.inline())}
<style>body { visibility: hidden; }</style>
<style>${openingSplash.style()}</style>
${files.styles}
${chatFonts.style(chatFonts.read(this.vscode))}
</head>
<body data-agent="${agent}" data-look="${ENGINE_PAGES[engine].look}" data-caps="${attr(capWords)}" data-cwd="${attr(folders.join('\n'))}" data-conversation="${attr((this.conversation && this.conversation.id) || '')}" data-opening="${opening}"${this.givenViews ? ` data-views="${attr(JSON.stringify(this.givenViews))}"` : ''}${cxWhere ? ` data-cx-where="${attr(JSON.stringify(cxWhere))}"` : ''}${tipInfo ? ` data-tower-tip="${attr(JSON.stringify(tipInfo))}"` : ''}>
${openingSplash.markup({ engine, title: splashTitle, pageLate: true })}${wholePage ? `<div id="cxOpening" aria-hidden="true">${AGENT_MARKS.codex}</div>` : ''}${pageHead}<div id="worktreeBar" role="status" hidden></div><div id="tempBar" role="status" hidden></div>
<div id="middle">
<main id="log" aria-live="polite"></main>
<div id="welcome"${heldWelcome ? ' hidden data-held=""' : ''}><div class="welcome-words"><div class="wordmark">${wordmarkOf(engine, agent)}</div><p>${welcomeWords(engine, agent)}</p><div id="recent" hidden></div></div><div id="learn" hidden></div><template id="agentMarks">${engine === 'codex' ? AGENT_MARK_SET : ROW_MARK_SET}</template></div>
<div id="rail" hidden>
  <button id="railTop" class="rail-btn" type="button" title="To the first message">${glyph(bar(1.6) + tri('M2.1 7.6h5.8L5 3.6z'))}</button>
  <button id="railPrev" class="rail-btn" type="button" title="To the message before">${glyph(tri('M1.6 7.4h6.8L5 2.6z'))}</button>
  <button id="navBtn" class="rail-btn toggle" type="button" aria-pressed="false" hidden>${glyph(chevron('M6.2 2.2L3.4 5l2.8 2.8'), 16)}${glyph(chevron('M3.8 2.2L6.6 5 3.8 7.8'), 16)}</button>
  <button id="railNext" class="rail-btn" type="button" title="To the message after">${glyph(tri('M1.6 2.6h6.8L5 7.4z'))}</button>
  <button id="railBottom" class="rail-btn" type="button" title="To the end">${glyph(bar(8.4) + tri('M2.1 2.4h5.8L5 6.4z'))}</button>
</div>
<nav id="outline" aria-label="Your messages" hidden><input class="outline-filter" type="text" placeholder="Filter your messages" aria-label="Filter your messages"><div class="outline-list"></div></nav>
</div>
<footer id="bottom">
  <div id="status" hidden></div>
  <div id="dock">
    <button id="toBottom" type="button" title="Jump to the latest message" aria-label="Jump to the latest message" hidden>${icon('arrow-down')}</button>
    <div id="infoBox" role="dialog" hidden></div>
    <div id="subMenu" role="menu" aria-label="Whose messages to show" tabindex="-1" hidden></div>
    <div id="ctxBox" role="dialog" aria-label="Context usage" hidden></div>
    <div id="queued"></div>
    <div id="note" hidden></div>
    <div id="implementAsk" role="group" aria-label="Implement this plan?" hidden><span class="implement-q">Implement this plan?</span><button class="implement-yes primary" type="button">Yes</button><button class="implement-no secondary" type="button">No</button></div>
    <div id="menu" role="listbox" hidden></div>
    <div id="modelMenu" role="dialog" aria-label="Models" hidden><input class="model-filter" type="text" placeholder="Filter models" aria-label="Filter models"><div class="model-actions"></div><div class="model-list" role="listbox"></div></div>
    <form id="composer">
      <div id="attachments"></div>
      <textarea id="input" rows="1"${engine === 'codex' ? '' : ' aria-label="Message input"'} placeholder="${idleWords}"></textarea>
      <div id="tools">
        <button id="attach" class="tool-btn" type="button" title="Add images" hidden>${icon('add')}</button>
        <input id="attachFile" type="file" accept="image/*" multiple hidden>
        <button id="slashBtn" class="tool-btn slash" type="button" title="${engine === 'claude' ? 'Show command menu (/)' : 'Commands (/)'}" hidden><span>/</span></button>
        ${ring}
        <details id="background" class="pill" hidden><summary></summary><div class="bg-list"></div></details>
        ${modelPill}
        <button id="planToggle" class="pill turn-toggle" type="button" aria-pressed="false" hidden>${icon('checklist')}<span>Plan</span></button>
        <span id="ctxPill" class="pill ctx-pill" hidden><button id="addSelection" type="button" hidden></button><button id="ctxDrop" class="ctx-drop" type="button" title="Remove from message" aria-label="Remove from message" hidden>×</button></span>
        ${ideCtx}
        <span class="spacer"></span><button id="subBtn" class="pill" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="subMenu" hidden>Show: All</button>
        ${infoSound}
        <label class="mode-pick channel-pick" title="Channel: how the agent's program is started">${icon('plug')}<select id="channel" class="option" hidden></select></label><span class="send-group"><label class="mode-pick">${icon('robot')}<select id="mode" class="option" hidden></select></label>
        <button id="stop" class="send-btn" type="button" title="Stop (Esc)" aria-label="Stop" hidden><span class="stop-mark" aria-hidden="true"></span></button>
        <button id="send" class="send-btn empty" type="submit" title="Send message" aria-label="Send message">${icon('arrow-up')}</button></span>
      </div>
    </form>
  </div>
</footer>
<div id="dropCover" hidden><span>Drop to attach as context</span></div>
${engine === 'claude' && dirs.images ? `<template id="welcomeArt" data-dark="${pageUri(webview, U.joinPath(dirs.images, WELCOME_ART.dark))}" data-light="${pageUri(webview, U.joinPath(dirs.images, WELCOME_ART.light))}"></template>\n` : ''}
${engine === 'codex' ? `<template id="cxClearMark">${CODEX_CLEAR_MARK}</template>` : ''}
${TOWER_MARK ? `<template id="towerMark">${TOWER_MARK}</template>` : ''}
${files.scripts}
</body>
</html>`;
  }

  /* A Claude Code conversation's program starts once its page is up, as Claude Code's panel starts it when it opens:
     the program then says the mode it runs in, its slash commands and its model before the first message (the
     conversation's startProgram(), src/host/model-choice.js). Once per panel; a page hidden since it was restored has
     not loaded and starts nothing. */
  startProgram() {
    const c = this.conversation;
    /* Refused: the page has its line, and nothing starts until the folder is trusted (afterTrust). */
    if (this.programStarted || this.trustState === 'declined' || typeof c.startProgram !== 'function') return;
    this.programStarted = true;
    Promise.resolve().then(() => this.folderTrusted()).then((ok) => {
      if (!ok) { this.programStarted = false; return undefined; }
      return Promise.resolve(c.startProgram()).then(() => this.startedModel());
    }).catch((e) => { try { if (this.log) this.log(`starting Claude Code: ${(e && e.message) || e}`); } catch (_) { /* not logged */ } });
  }
  /* Whether the program waits for the user (`waitToStart`): only until it has started and while the conversation has
     had no message. */
  waitsToStart() {
    if (!this.waitToStart || this.programStarted) return false;
    try { if (!this.waitToStart()) return false; } catch (_) { return false; }
    return !(this.state && Array.isArray(this.state.items) && this.state.items.length);
  }
  /* Whether a message from the page goes to startAnew rather than to the conversation: one that stands by. */
  standsBy() {
    const c = this.conversation;
    if (!this.startAnew || !c || typeof c.standsBy !== 'function') return false;
    try { return c.standsBy() === true; } catch (_) { return false; }
  }
  /* The page's first message to a conversation that stands by, given to startAnew once and shown as sending meanwhile;
     one sent before startAnew has answered comes back to the box, as do these words when it says no or fails. Once it
     has started the other conversation, that one's page takes this one's place. */
  sendAnew(text, extra, { goal = false } = {}) {
    if (this.startingAnew) { this.post({ type: 'draft', text }); return; }
    this.startingAnew = true;
    if (!goal) this.dispatch({ type: 'ui.sending', text });
    const back = (err) => {
      this.startingAnew = false;
      if (this.disposed) return;
      if (!goal) this.dispatch({ type: 'ui.unsent', text });
      this.post({ type: 'draft', text });
      if (err) this.showError(err);
    };
    Promise.resolve().then(() => this.startAnew({ text, extra: extra || {}, ...(goal ? { goal: true } : {}) }))
      .then((ok) => { if (ok === false) back(null); }, (err) => back(err));
  }
  /* The user typed in the box of a page whose program waits: it starts now where the folder is trusted without a box;
     typing brings no box, which would come up under the user's keys, and elsewhere the program waits for the first
     message. */
  startTyped() {
    if (this.typedAsking || !this.waitsToStart()) return;
    const gate = this.trustGate;
    this.typedAsking = true;
    Promise.resolve().then(() => (gate && typeof gate.known === 'function' ? gate.known(this.conversation) : 'trusted')).catch(() => 'ask').then((known) => {
      this.typedAsking = false;
      if (known === 'trusted' && !this.disposed && this.waitsToStart()) this.startProgram();
    });
  }
  /* A page whose program waits for the user asks about its folder once the page is up, as Claude Code's panel asks
     before its message box is used; the program still waits for the user (startTyped). As the panel does, it leaves the
     question to the first message when words were put into its box from elsewhere (compose) and VS Code would draw the
     box inside the window, where it takes the keys: dialogs VS Code draws itself, or a window that is not a desktop
     one. */
  askTrustAhead() {
    if (!this.trustGate || this.trustState || this.askingAhead) return;
    if (this.composedInto && this.dialogInWindow()) return;
    this.askingAhead = Promise.resolve().then(() => this.folderTrusted()).catch(() => false).then(() => { this.askingAhead = null; });
  }
  dialogInWindow() {
    const v = this.vscode;
    try {
      const desktop = !!(v && v.env && v.UIKind && v.env.uiKind === v.UIKind.Desktop);
      return !desktop || v.workspace.getConfiguration('window').get('dialogStyle') === 'custom';
    } catch (_) { return true; }
  }

  /* Whether the conversation's program may start in its folder: true without a trust gate and once the folder is
     trusted; with `review`, asked again after Don't trust. A folder this window's answer trusts is judged again each
     time (trustRechecked). The page shows the line Claude Code's panel shows while it may not (postTrust). */
  async folderTrusted({ review = false } = {}) {
    if (!this.trustGate || (this.trustState === 'trusted' && !this.trustRechecked())) return true;
    const was = this.trustState;
    let answer = 'trusted';
    try { answer = await (review && typeof this.trustGate.review === 'function' ? this.trustGate.review(this.conversation) : this.trustGate.gate(this.conversation)); } catch (_) { answer = 'trusted'; }
    if (this.disposed) return false;
    this.trustState = answer === 'declined' ? 'declined' : 'trusted';
    if (!(was === 'trusted' && this.trustState === 'trusted')) this.postTrust();
    return this.trustState === 'trusted';
  }
  /* The page's line about the folder's trust: shown while the folder is not trusted, gone once it is. */
  postTrust() {
    if (this.trustState) this.post({ type: 'folderTrust', trusted: this.trustState === 'trusted' });
  }
  /* Once the folder is trusted after a refusal, the program starts as it would have. */
  afterTrust(asked) {
    Promise.resolve(asked).then((ok) => { if (ok) this.startProgram(); }).catch((err) => this.showError(err));
  }
  /* Whether a message from elsewhere (another conversation, a supervisor) waits in the message box instead of starting
     the program: while this page is shown or loaded and its folder is not trusted in this window, as Claude Code's panel
     starts no session there and keeps a prompt it was opened with in the box. The page asks as it does for the user's
     own message. A page neither loaded nor shown holds nothing: the engine starts the program with the user's settings
     alone, and the page asks once it is opened. Either way the folder is judged first, so that the engine is told this
     window's Trust folder again when it no longer holds it (src/host/claude-folder-trust.js). */
  async holdsForTrust() {
    if (this.disposed || !this.trustGate) return false;
    const up = this.ready || !!(this.panel && this.panel.visible);
    if (this.trustState === 'declined') return up;
    if (this.trustState === 'trusted' && !this.trustRechecked()) return false;
    let known = 'trusted';
    try { if (typeof this.trustGate.known === 'function') known = await this.trustGate.known(this.conversation); } catch (_) { known = 'trusted'; }
    return known !== 'trusted' && up;
  }
  /* Whether a folder found trusted is judged again before the conversation goes on: unless Claude Code records it
     trusted, its trust is this window's answer, which the engine forgets when its conversation host restarts. */
  trustRechecked() {
    try { return typeof this.trustGate.basisOf !== 'function' || this.trustGate.basisOf(this.conversation) !== 'record'; } catch (_) { return true; }
  }

  /* The sidebar's own page for a new conversation kept by the + (chat/index.js keepsOwn): a Claude Code conversation goes
     back to `mode`, the mode a new conversation starts in, as the Claude Code panel's + starts its new session in it,
     Bypass permissions with the confirmation the setting that names it gives. Not kept as the mode chosen last.
     Nothing while it is in that mode, or `mode` is '' or not one it offers. */
  resetMode(mode) {
    if (!mode || this.disposed || (this.conversation.engine || '') !== 'claude' || typeof this.conversation.setOption !== 'function') return;
    const opt = this.readOptions().find((o) => o && o.id === 'mode');
    if (!opt || opt.value === mode || !Array.isArray(opt.values) || !opt.values.some((v) => v && v.value === mode)) return;
    Promise.resolve().then(() => this.conversation.setOption('mode', mode, { keep: false, ...(mode === 'bypassPermissions' ? { confirmed: true } : {}) })).then(
      () => { this.options = this.readOptions(); this.postOptions(); },
      (err) => { this.showError(err); this.options = this.readOptions(); this.postOptions(); });
  }

  /* A supervisor changed the conversation's model (`model`, a ModelInfo) or its effort alone (null) from outside the
     tab: the model pill and the options show them at once, as after a pick in the tab. */
  modelChanged(model) {
    if (this.disposed) return;
    if (model && model.id) this.dispatch({ type: 'ui.model', model });
    this.options = this.readOptions();
    this.postOptions();
    if (this.ready) this.postModels();
  }

  /* Once the program runs, the model it applies names the model pill before the first message has named one. */
  startedModel() {
    if (this.disposed || (this.state.model && this.state.model.id)) return;
    this.showModel(this.runningModel());
  }

  /* A Claude Code program that goes on with another model than the one picked (one its organization's settings
     refuse, or a /model typed in a message) says so with its options: while no turn runs, the model pill names the one
     it runs on then, before the next turn names it. Not while a model picked here is still being set. */
  followModel() {
    if (this.disposed || (this.conversation.engine || '') !== 'claude' || this.state.turn || this.settingModel > 0) return;
    const id = this.runningModel();
    if (id && !(this.state.model && this.state.model.id === id)) this.showModel(id);
  }
  runningModel() {
    try { return String(this.conversation.modelName || '') || (typeof this.conversation.getModel === 'function' ? String(this.conversation.getModel() || '') : ''); } catch (_) { return ''; }
  }
  showModel(id) {
    if (!id) return;
    const known = (this.models || []).find((m) => m && m.id === id);
    this.dispatch({ type: 'ui.model', model: known ? { id: known.id, name: known.name, vendor: known.vendor, contextWindow: known.contextWindow } : { id, name: id } });
    if (this.ready) this.postModels();
  }

  /* Whether the open permission request `requestId` offers the answer `choice` among its own (`request.choices`). */
  /* Request `requestId`, allowed with some of its diff's changes rejected, and its call's row show the change made. */
  showReviewed(requestId) {
    for (const v of reviews.values()) if (v.panel === this && v.requestId === requestId) this.dispatch({ type: 'ui.reviewed', requestId, after: v.review.text });
  }

  /* The tool request `requestId` asks for, as its card has it; '' for none. */
  requestTool(requestId) {
    const itemId = this.state.pending[requestId];
    const item = itemId ? this.state.items.find((it) => it.id === itemId) : null;
    return item && item.request && typeof item.request.tool === 'string' ? item.request.tool : '';
  }

  offers(requestId, choice) {
    if (typeof choice !== 'string' || !choice) return false;
    const itemId = this.state.pending[requestId];
    const item = itemId ? this.state.items.find((it) => it.id === itemId) : null;
    const list = item && item.request && Array.isArray(item.request.choices) ? item.request.choices : [];
    return list.some((c) => c && c.id === choice);
  }

  /* Applies one AgentEvent or ui.* action and schedules a post. */
  dispatch(ev) {
    if (this.disposed) return;
    /* Each turn that ended in error is a row of the log (view-model endTurn), which send below counts. */
    if (ev && ev.type === 'turnEnd' && ev.reason === 'error') this.errorEnds = (this.errorEnds || 0) + 1;
    /* Each message of the conversation given or withdrawn, which send below counts to tell one with nothing of it in the
       conversation. */
    if (ev && ((ev.type === 'userMessage' && ev.synthetic !== true) || ev.type === 'userMessageWithdrawn')) this.echoes = (this.echoes || 0) + 1;
    if (this.claudeExtras && ev && typeof ev.type === 'string' && !ev.type.startsWith('ui.')) {
      try { this.claudeExtras.onEvent(ev); } catch (_) { /* the page's extras only */ }
    }
    /* The held messages the agent can now take back or send at once, which the page offers the buttons of. */
    if (ev && ev.type === 'queue' && Array.isArray(ev.messageIds)) { this.dispatch({ type: 'ui.heldActions', messageIds: ev.messageIds, sendNow: this.canSendNow(), sendOne: this.canSendOne() }); return; }
    /* A message of yours that the agent dropped (OpenCode's, behind a turn the user stopped) or did not send (the
       conversation let go before it went, its program did not start): the page gives its words back (giveBack). */
    if (ev && ev.type === 'userMessageWithdrawn' && (ev.reason === 'discarded' || ev.reason === 'unsent')) {
      const w = vm.withdrawnOf(this.state, ev);
      if (w && w.typed && String(w.text || '').trim()) this.giveBack(w.text, w.queued);
    }
    /* Claude Code's prompt suggestion, the message it expects next, which the page shows in the empty message box; ''
       takes one back, and a message or a turn that starts ends it. It is no item of the conversation. */
    if (ev && ev.type === 'promptSuggestion') { this.suggest(typeof ev.suggestion === 'string' ? ev.suggestion : ''); return; }
    if (ev && (ev.type === 'turnStart' || ev.type === 'userMessage') && this.suggestion) this.suggest('');
    /* Codex's goal changed: one that is complete is cleared, as Codex's own page clears it. A paused one is not asked
       about, here or when the page opens: Codex's panel leaves it paused, with Resume on its bar. */
    if (ev && ev.type === 'goal') {
      const g = ev.goal;
      if (g && g.status === 'complete' && typeof this.conversation.clearGoal === 'function') Promise.resolve().then(() => this.conversation.clearGoal()).catch(() => {});
    }
    /* Codex dropped a message and everything after it (Edit message): so does the page. */
    if (ev && ev.type === 'rewound') {
      const item = this.state.items.find((it) => it.kind === 'user' && it.messageId && it.messageId === ev.messageId)
        || (this.editing ? this.state.items.find((it) => it.id === this.editing) : null);
      this.editing = '';
      if (item) this.rewindView(item.id, [], '', { keepEarlier: true });
      return;
    }
    if (ev && ev.type === 'options') {
      this.options = Array.isArray(ev.options) ? ev.options : [];
      if (this.ready) this.postOptions();
      this.followModel();
      return;
    }
    /* The agent's model list is not the one the page was given (Claude Code's, once its program started with its own):
       this tab and the others of the agent list the models again. */
    if (ev && ev.type === 'modelsChanged') {
      this.reloadModels();
      if (this.modelsChanged) { try { this.modelsChanged(); } catch (_) { /* the other tabs keep theirs */ } }
      return;
    }
    if (ev && ev.type === 'commands') {
      this.takeCommands(ev.commands);
      return;
    }
    /* A Claude Code conversation's turns shown here are no longer all on the branch its program goes on with: the view
       is drawn again from the whole history the event gives (src/engines/contract.js historyReplaced), as Claude Code's
       panel reads the transcript again. In the conversation host that is its reset, which never reaches a page. */
    if (ev && ev.type === 'historyReplaced') {
      if (!this.replaying && this.conversation && this.conversation.engine === 'claude' && Array.isArray(ev.events)) this.replaceHistory(ev.events);
      return;
    }
    const now = this.now();
    /* The head of a Claude Code conversation's queue before this event (followQueue); none during a replay. */
    const headBefore = !this.replaying && this.state.engine === 'claude' ? this.queueHead() : null;
    this.state = vm.reduce(this.state, ev, now);
    if (this.events) this.keepEvent(ev, now);
    /* A message a hook blocked before the model saw it goes back into an empty message box, as Claude Code's panel
       gives it back. */
    const blocked = ev && ev.type === 'other' && ev.kind === 'promptBlocked' && ev.detail && typeof ev.detail.prompt === 'string' ? ev.detail.prompt : '';
    if (blocked.trim() && this.ready) this.post({ type: 'draft', text: blocked });
    if (ev && ev.type === 'permissionSettled') forgetDiffs(this, ev.requestId, undefined, true);
    /* The end of a turn cancels its requests but a Claude Code subagent's, which outlives it (view-model endTurn) and keeps
       its diff. */
    if (ev && ev.type === 'turnEnd') forgetDiffs(this, undefined, this.state.pending, true);
    /* A turn may have moved the conversation into a worktree or out of one: the bar at the top follows, once it ends. */
    if (ev && ev.type === 'turnEnd' && this.ready) this.postWorktree();
    if (ev && ev.type === 'permission') this.previewPlan(ev);
    if (ev && ev.type === 'permissionSettled') this.planSettled(String(ev.requestId || ''), ev.decision);
    if (headBefore !== null) this.followQueue(headBefore, ev);
    if (ev && (ev.type === 'turnStart' || ev.type === 'turnEnd')) this.lookForDetached(ev.type === 'turnStart' ? 3000 : 500);
    const key = `${this.state.status}\n${this.state.title}`;
    if (this.onDidChangeState && key !== this.lastKey) {
      this.lastKey = key;
      try {
        this.onDidChangeState(vm.head(this.state));
      } catch (e) { /* the caller's listener must not break the panel */ }
    }
    this.schedule(ev && ev.type === 'subagent' ? CHILD_FLUSH_MS : FLUSH_MS);
    /* A turn that ended may leave the view over its cap. */
    if (ev && ev.type === 'turnEnd' && !this.replaying) this.trimView();
  }

  /* Adds an event just reduced to this.events, with the time it was reduced at when it has none of its own, so that
     the view built again from them is the same. Consecutive text or reasoning deltas are kept as one, which reduces
     the same. */
  keepEvent(ev, now) {
    if (!ev || typeof ev.type !== 'string') return;
    const kept = typeof ev.at === 'number' && isFinite(ev.at) ? ev : { ...ev, at: now };
    const list = this.events;
    const last = list[list.length - 1];
    if ((kept.type === 'text' || kept.type === 'reasoning') && last && last.type === kept.type && bareDelta(last) && bareDelta(kept)) {
      list[list.length - 1] = { ...last, delta: last.delta + kept.delta };
      return;
    }
    list.push(kept);
  }

  /* The view built from `events` alone, with the agent and the model this one has, and the messages held now. */
  rebuilt(events) {
    return vm.reduceAll(events, this.bareView(), this.now());
  }

  /* The view rebuilt() starts from: no item, the agent and the model this one has, and the messages held now. */
  bareView() {
    let state = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: this.state.engine });
    if (this.state.model) state = vm.reduce(state, { type: 'ui.model', model: this.state.model });
    if (this.state.pickResolved) state = vm.reduce(state, { type: 'ui.pick', resolvedModel: this.state.pickResolved });
    /* The messages the agent still holds are none of the history's. */
    return { ...state, held: this.state.held || [], heldActions: this.state.heldActions || null };
  }

  /* Where each turn of `events` begins (`starts`, the index of its turnStart) and how many items of the view built from
     them come before it (`items`), with the view built (`view`). */
  turnItems(events) {
    const starts = turnPages.turnStarts(events);
    const now = this.now();
    let view = vm.reduceAll(events.slice(0, starts.length ? starts[0] : events.length), this.bareView(), now);
    const items = [];
    starts.forEach((at, k) => {
      items.push(view.items.length);
      view = vm.reduceAll(events.slice(at, k + 1 < starts.length ? starts[k + 1] : events.length), view, now);
    });
    return { starts, items, view };
  }

  /*
   * Lets the earliest rows of the view go once it makes too many, as Claude Code's panel keeps a conversation that goes
   * on in a tab open long; not while a turn runs, and the last OVER_ROWS rows always stay. On every page but Codex's
   * the two kinds of row have lines of their own (turnPages.kindsOf), each raised by the rows Show older messages
   * brought back (fetchedRows): past turnPages.SHOWN_ROWS prompts and replies, the earliest whole turns go back behind
   * Show older messages until those are OVER_ROWS under it; then past their own line (turnPages.stepLine) the
   * earliest steps of the turns that stay go (step-prune.js) until they are OVER_ROWS under it, the place of the first
   * of them saying "Older steps are not shown", and none go while fewer than LEAST_STEPS can. A Codex page, which
   * follows Codex's own and lets no step go, puts whole turns back once its rows are OVER_ROWS over SHOWN_ROWS, until
   * they are within it. The last turn always stays; a turn with a request still waiting, a call still running or a
   * subagent still at work stays whole, with every turn after it; no turn goes while the row the page reads is among
   * them, and no step goes from there on. The turns go at the end of those held (this.olderHeld), their steps with
   * them, where Show older messages takes them from first; the events they leave out that the view still shows by
   * (the conversation's title, its context, its queue, what it waits for to send, the commands still running in the
   * background) are kept in front of the rest. The page gets the view whole, its reset carrying `drop`, how many items
   * left its top, and, when rows went or came in further down, `moves` (movesOf), where the others went. Nothing
   * changes when the view built again does not show the rest of the items as they were. Returns whether any went.
   */
  trimView() {
    const list = this.events;
    if (this.disposed || this.replaying || this.loadingEarlier || this.noTrim || !Array.isArray(list) || this.state.status !== 'idle') return false;
    const OVER = turnPages.OVER_ROWS;
    const fetched = this.fetchedRows;
    const cap = turnPages.SHOWN_ROWS + fetched;
    const steps = this.dropsSteps();
    /* The rows as this page draws them (turnPages.rowsOf), its agent's. */
    const engine = this.state.engine;
    const kinds = turnPages.kindsOf(list, engine);
    /* What a turn counts for: its prompts and replies, or on a Codex page all its rows. */
    const measure = steps ? (k) => k.prompts : (k) => k.rows;
    const turnsOver = steps ? kinds.prompts > cap : turnPages.rowsOf(list, engine) > cap + OVER;
    const stepsOver = steps && kinds.steps > turnPages.stepLine(kinds.prompts) + fetched;
    if (!turnsOver && !stepsOver) return false;
    const { starts, items: before, view } = this.turnItems(list);
    if (!starts.length || view.items.length !== this.state.items.length) return false;
    const items = this.state.items;
    const read = /^i(\d+)$/.exec(this.readingId || '');
    /* The turns that go: from the first, until the rest are within the cap, or OVER_ROWS under it. */
    let k = 0;
    if (turnsOver && starts.length > 1) {
      const goal = steps ? cap - OVER : cap;
      let left = 0;
      let all = 0;
      const rows = turnPages.turnKinds(list, engine).map((t) => { const n = { own: measure(t), all: t.rows }; left += n.own; all += n.all; return n; });
      while (k < starts.length - 1 && left > goal && all - rows[k].all >= OVER) { left -= rows[k].own; all -= rows[k].all; k++; }
      /* Nor past a turn whose request waits, whose call runs or whose subagent works. */
      const turnOf = (i) => { let t = 0; while (t + 1 < before.length && before[t + 1] <= i) t++; return t; };
      const busy = stepPrune.busyFrom(this.state);
      if (busy < items.length && busy < before[k]) k = Math.min(k, turnOf(busy));
      if (read && Number(read[1]) - 1 < before[k]) k = 0;
    }
    if (k < 1 && !stepsOver) return false;
    const drop = k >= 1 ? before[k] : 0;

    let events = list;
    let held = this.olderHeld;
    if (k >= 1) {
      const gone = list.slice(0, starts[k]);
      const rest = list.slice(starts[k]);
      /* The turns held already end where the view's earlierHistory event says: these go after them. Otherwise the view
         began with the engine's own earlierHistory event, or with none, and they begin the turns held, as the replay of
         the latest turns would. Their steps left out of the view go with them. */
      const mark = list[0] && list[0].type === 'earlierHistory' ? list[0] : null;
      const own = !!(mark && this.olderHeld && this.olderHeld.before === mark.before);
      let moved = gone;
      if (own) { moved = gone.slice(1); if (leftOut(moved[0])) moved = moved.slice(1); }
      moved = turnPages.expand(moved);
      const turnsHeld = own ? this.olderHeld.events.concat(moved) : moved;
      const kept = new Set();
      const lastOf = (type) => { for (let i = gone.length - 1; i >= 0; i--) if (gone[i] && gone[i].type === type) return i; return -1; };
      for (const type of ['title', 'context', 'queue', 'sendWait']) { const i = lastOf(type); if (i >= 0) kept.add(i); }
      const running = new Map();
      gone.forEach((e, i) => {
        if (!e || e.type !== 'background' || typeof e.id !== 'string') return;
        if (e.status === 'running') { if (!running.has(e.id)) running.set(e.id, i); } else running.delete(e.id);
      });
      for (const i of running.values()) kept.add(i);
      const cost = turnPages.costOf(turnsHeld);
      const at = rest[0] && typeof rest[0].at === 'number' ? { at: rest[0].at } : {};
      events = [{ type: 'earlierHistory', before: turnsHeld.length }, ...(cost > 0 ? [{ type: 'usage', costUsd: cost, ...at }] : []),
        ...[...kept].sort((a, b) => a - b).map((i) => gone[i]), ...rest];
      held = { events: turnsHeld, before: turnsHeld.length };
    }

    /* The steps that go from the turns that stay: from the earliest, not from the turn of work still under way on, nor
       from the row the page reads on. */
    let cut = null;
    const after = turnPages.kindsOf(events, engine);
    const line = turnPages.stepLine(after.prompts) + fetched;
    if (steps && after.steps > line) {
      const readAt = read ? Number(read[1]) - 1 : -1;
      cut = stepPrune.prune(events, {
        base: this.bareView(), now: this.now(), need: after.steps - (line - OVER), least: LEAST_STEPS,
        until: (built) => Math.min(stepPrune.busyFrom(built), built.items.length - OVER, readAt >= 0 ? placeIn(built.items, items, readAt, drop) : Infinity),
      });
    }
    if (k < 1 && !cut) return false;
    const built = cut ? cut.before : this.rebuilt(events);
    /* The view built from the turns that stay shows the rest of the items as they were. */
    const was = rowsAfter(items, built.items, drop);
    if (!was) return false;
    const map = cut ? was.map((q) => (q > 0 ? cut.map[q] : 0)) : was;
    let state = cut ? cut.state : built;
    /* What the view keeps of the conversation's tasks, which their calls set, stays as it was. */
    if (this.state.tasks) state = { ...state, tasks: this.state.tasks };

    /* The bookmarks of the replies that go are kept by their records (fork-marks.js), and the others take their new ids. */
    const lost = this.pageMarks.filter((id) => Number(String(id).slice(1)) - 1 < drop);
    if (lost.length) {
      this.keepMarks();
      if (!this.marks) this.heldMarks = [...(this.heldMarks || []), ...forkMarks.named(items, lost)];
    }
    const moveMark = (id) => { const n = /^i(\d+)$/.exec(id); const q = n ? map[Number(n[1])] || 0 : 0; return q > 0 ? `i${q}` : ''; };
    this.pageMarks = this.pageMarks.map(moveMark).filter(Boolean);
    this.sentMarks = this.sentMarks.map(moveMark).filter(Boolean);
    this.readingId = read ? moveMark(this.readingId) : '';
    this.olderHeld = held;
    this.events = cut ? cut.events : events;
    this.state = state;
    const moves = movesOf(map, drop);
    if (this.ready) this.sendReset(0, { drop, ...(moves ? { moves } : {}) });
    return true;
  }

  /* Whether this page lets the steps of its earlier turns go before whole turns (trimView): every page but Codex's,
     which follows Codex's own page. */
  dropsSteps() {
    return !(this.conversation && this.conversation.engine === 'codex');
  }

  /* `events`, a replay, with its earliest steps left out of the view when they make more rows than their line
     (turnPages.stepLine), as Claude Code's panel draws a long conversation (step-prune.js): not from the turn of work
     still under way on, nor from a turn not over, nor from the last OVER_ROWS rows. Null when none go. */
  leftSteps(events) {
    const kinds = turnPages.kindsOf(events, this.state.engine);
    const line = turnPages.stepLine(kinds.prompts);
    if (kinds.steps <= line) return null;
    const OVER = turnPages.OVER_ROWS;
    const cut = stepPrune.prune(events, {
      base: this.bareView(), now: this.now(), need: kinds.steps - (line - OVER),
      until: (built) => Math.min(stepPrune.busyFrom(built), built.items.length - OVER, built.turn ? firstOfTurn(built.items, built.turn.id) : Infinity),
    });
    return cut ? cut.events : null;
  }

  /* Brings the earliest steps the view left out back in their place ('olderSteps', the page's line "Older steps are not
     shown" pressed), about turnPages.OLDER_ROWS rows of them, which then count on top of the lines as the rows Show
     older messages brings in do (fetchedRows). The page gets the view whole, its reset carrying `moves`, the row it
     read where it was and the line's place taken by the first step back. Returns whether any came back. */
  stepsBack() {
    if (this.disposed || this.replaying || this.loadingEarlier || !Array.isArray(this.events)) return false;
    const back = turnPages.stepsBack(this.events, turnPages.OLDER_ROWS, this.state.engine);
    if (!back) return false;
    const { view, rows } = stepPrune.rowsBuilt(back.events, this.bareView(), this.now());
    const items = this.state.items;
    /* The rows the view had, in order among the new ones, but those the steps back made. */
    const fresh = [];
    let first = 0;
    let line = 0;
    view.items.forEach((it, q) => {
      if (isStepsLine(it)) { line = q + 1; return; }
      if (rows[q] && back.back.has(rows[q].at[0])) { if (!first) first = q + 1; return; }
      fresh.push(q);
    });
    const map = new Array(items.length + 1).fill(0);
    let k = 0;
    for (let p = 0; p < items.length; p++) {
      if (isStepsLine(items[p])) { map[p + 1] = first || line; continue; }
      if (k >= fresh.length || sameRow(items[p]) !== sameRow(view.items[fresh[k]])) return false;
      map[p + 1] = fresh[k++] + 1;
    }
    if (k !== fresh.length) return false;
    let state = view;
    if (this.state.tasks) state = { ...state, tasks: this.state.tasks };
    const moveMark = (id) => { const n = /^i(\d+)$/.exec(id); const q = n ? map[Number(n[1])] || 0 : 0; return q > 0 ? `i${q}` : ''; };
    this.pageMarks = this.pageMarks.map(moveMark).filter(Boolean);
    this.sentMarks = this.sentMarks.map(moveMark).filter(Boolean);
    this.readingId = this.readingId ? moveMark(this.readingId) : '';
    this.fetchedRows += back.rows;
    this.events = back.events;
    this.state = state;
    if (this.ready) this.sendReset(0, { moves: movesOf(map, 0) || [] });
    return true;
  }

  /* The next page of the turns held (this.olderHeld), as history({ before }) would give it: its latest turns after an
     earlierHistory event of the panel's while some are still held, else all of them, beginning as the replay did. The
     ones still held after it go in this.olderHeld.next. */
  heldPage() {
    const held = this.olderHeld;
    const p = turnPages.page(held.events, turnPages.OLDER_ROWS, this.state.engine);
    if (!p) { held.next = null; return held.events; }
    held.next = { events: p.older, before: p.older.length };
    return p.shown;
  }

  /* `events`, a replay, as the view is drawn from it: its latest turns when their prompts and replies make too many
     rows (turnPages.latestPage), the ones before them held in this.olderHeld, and the earliest steps of those left out
     when they make too many (leftSteps). Codex's engine reads a long conversation a page at a time itself. The view
     drawn has none of the rows brought back before. */
  cutReplay(events) {
    this.olderHeld = null;
    this.fetchedRows = 0;
    this.readingId = '';
    if (!this.dropsSteps()) return events;
    const p = turnPages.latestPage(events, turnPages.SHOWN_ROWS, this.state.engine);
    if (p) this.olderHeld = { events: p.older, before: p.older.length };
    const shown = p ? p.shown : events;
    return this.leftSteps(shown) || shown;
  }

  /*
   * Loads the turns before the earliest one shown ('loadEarlier' from the page) and builds the view again with them in
   * front. Turns read after the view was drawn again from other events go before those only if they still begin
   * where the turns end. Resolves once done; a failure is told to the page.
   */
  loadEarlier() {
    if (this.disposed) return Promise.resolve();
    if (this.loadingEarlier) return this.loadingEarlier;
    const fail = (text) => { if (this.ready && !this.disposed) this.post({ type: 'earlier', ok: false, error: text }); };
    const mark = this.state.earlier;
    const local = !!(mark && this.olderHeld && this.olderHeld.before === mark.before);
    if (!mark || !this.events || (!local && typeof this.conversation.history !== 'function')) {
      fail('This conversation cannot load its earlier messages.');
      return Promise.resolve();
    }
    const before = mark.before;
    this.loadingEarlier = Promise.resolve()
      .then(() => (local ? this.heldPage() : this.conversation.history({ before })))
      .then((got) => {
        if (this.disposed) return;
        const older = local ? got : historyFor(got).events;
        /* None read: the page says so as Claude Code's panel does, and no longer offers them. */
        if (!older.length) { if (this.ready && !this.disposed) this.post({ type: 'earlier', ok: false, none: true }); return; }
        if (!this.state.earlier || this.state.earlier.before !== before || !this.events) return;
        const events = withEarlier(older, this.events);
        if (!events) return;
        const had = this.state.items.length;
        /* The rows brought back count on top of the view's cap (trimView). */
        this.fetchedRows += Math.max(0, turnPages.rowsOf(events, this.state.engine) - turnPages.rowsOf(this.events, this.state.engine));
        if (local) this.olderHeld = this.olderHeld && this.olderHeld.next;
        this.state = this.rebuilt(events);
        this.events = events;
        const shift = Math.max(0, this.state.items.length - had);
        const read = /^i(\d+)$/.exec(this.readingId || '');
        if (read) this.readingId = `i${Number(read[1]) + shift}`;
        try { if (this.onEarlier && !local) this.onEarlier(older, before); } catch (_) { /* the caller's */ }
        if (this.ready) this.sendReset(shift);
      })
      .catch((err) => fail((err && err.message) || String(err)))
      .then(() => { this.loadingEarlier = null; });
    return this.loadingEarlier;
  }

  /*
   * Every event of the conversation from its start, as the view would be built from them had it kept every row, for an
   * export of the whole conversation, as Claude Code's panel has its program export the session whole: the turns this
   * panel holds (this.olderHeld) in front of the view's events, then, while they still begin with the engine's own
   * earlierHistory event, the engine's turns before it, from wholeHistory when given, else from history({ before }) a
   * page at a time; never Codex's, whose engine gives each turn once, so that its page would no longer get them. The
   * view, the turns held and the page are left as they are. Resolves with { events, whole }, `whole` false when the turns
   * before some place could not be read; null for a view drawn from session records, whose items are all there.
   */
  async wholeEvents() {
    if (!Array.isArray(this.events)) return null;
    /* With the steps the view left out back in their places. */
    let events = turnPages.expand(this.events).slice();
    const held = this.olderHeld;
    if (held && earlierOf(events) === held.before) events = withEarlier(held.events, events) || events;
    if (earlierOf(events) === null) return { events, whole: true };
    if (this.wholeHistory) {
      try {
        const all = historyFor(await this.wholeHistory()).events;
        if (all.length) return { events: all, whole: earlierOf(all) === null };
      } catch (_) { /* the pages below, or the view's events alone */ }
    }
    if (typeof this.conversation.history !== 'function' || this.conversation.engine === 'codex') return { events, whole: false };
    for (let pages = 0; earlierOf(events) !== null && pages < WHOLE_PAGES; pages++) {
      let older;
      try { older = historyFor(await this.conversation.history({ before: earlierOf(events) })).events; } catch (_) { break; }
      const next = older.length ? withEarlier(older, events) : null;
      if (!next) break;
      events = next;
    }
    return { events, whole: earlierOf(events) === null };
  }

  /* The view's items built from wholeEvents(): { items, whole }. */
  async wholeItems() {
    const w = await this.wholeEvents();
    if (!w) return { items: this.state.items.slice(), whole: true };
    return { items: this.rebuilt(w.events).items, whole: w.whole };
  }

  /* Copy as Markdown of the whole conversation ('copyConversation' { tag } from the Copy menu under a reply and from a
     Codex page's header), as Codex's panel reads the whole conversation before it copies it: in Codex's page's form on a
     Codex page (codex-chat.js codexMarkdown), else your messages and the replies (chat.js conversationMarkdown). */
  async copyConversation(tag) {
    const { items } = await this.wholeItems();
    const page = engineRegistry.pageOf(this.conversation && this.conversation.engine) || engineRegistry.defaultEngine().page;
    const text = page === 'codex' ? require('../../media/codex-chat.js').codexMarkdown(items, this.state.title || '')
      : require('../../media/chat.js').conversationMarkdown(items, AGENT_NAMES[page]);
    this.copyAnswered(text, tag);
  }

  /*
   * A page of your messages before the view's, for the page's list of Rewind to before… ('rewindOlder' { seq, from }),
   * as Claude Code's panel reads them for its list: the pages Show older messages would bring in, the turns held
   * (this.olderHeld) about turnPages.OLDER_ROWS rows at a time from the latest, then the engine's history({ before }); the
   * view stays as it is. `from` is what the answer before gave, null for the first page, which ends where the view
   * begins. The page gets 'rewindOlder' { seq, ok: true, prompts, from }: `prompts` the user's messages of the page,
   * oldest first, as the page's own list has them, each under an id of this read's (olderUser), and `from` where the
   * next page ends, null at the conversation's start; or { seq, ok: false, error }.
   */
  olderPrompts(seq, from) {
    const answer = (m) => { if (!this.disposed) this.post({ type: 'rewindOlder', seq, ...m }); };
    Promise.resolve().then(() => this.olderPage(from)).then(
      (r) => answer({ ok: true, prompts: r.prompts, from: r.from }),
      (err) => answer({ ok: false, error: (err && err.message) || String(err) }));
  }

  /* olderPrompts()'s page: { prompts, from }. A first page begins a read of its own, of the turns held as they are then. */
  async olderPage(from) {
    let ask = this.olderAsk;
    if (!ask || !from || typeof from !== 'object' || from.key !== ask.key) {
      const mark = this.state.earlier;
      if (!mark) return { prompts: [], from: null };
      const local = !!(this.olderHeld && this.olderHeld.before === mark.before);
      const held = local ? this.olderHeld.events : [];
      /* The user's messages held count from the conversation's first unless the replay began after it. */
      ask = { key: ++this.olderAsks, held, turns: null, items: new Map(), ids: 0, counted: local && earlierOf(held) === null };
      this.olderAsk = ask;
      const before = local ? earlierOf(held) : mark.before;
      from = { key: ask.key, at: held.length, before };
    }
    const at = Number.isInteger(from.at) && from.at > 0 && from.at <= ask.held.length ? from.at : 0;
    const before = Number.isInteger(from.before) && from.before >= 0 && typeof this.conversation.history === 'function' ? from.before : null;
    let items = [];
    let ordinals = null;
    let next = null;
    if (at > 0) {
      /* The held turns' items, and where each turn begins among them. */
      if (!ask.turns) ask.turns = this.turnItems(ask.held);
      const t = ask.turns;
      const c = turnPages.cut(ask.held.slice(0, at), turnPages.OLDER_ROWS, this.state.engine);
      const begin = c ? c.older.length : 0;
      const itemAt = (i) => (i <= 0 ? 0 : i >= ask.held.length ? t.view.items.length : t.items[t.starts.indexOf(i)]);
      const lo = itemAt(begin);
      items = t.view.items.slice(lo, itemAt(at));
      if (ask.counted) ordinals = t.view.items.slice(0, lo).filter((it) => it.kind === 'user' && it.hidden !== true).length;
      next = begin > 0 || before !== null ? { key: ask.key, at: begin, before } : null;
    } else if (before !== null) {
      const got = historyFor(await this.conversation.history({ before })).events;
      items = vm.reduceAll(got, this.bareView(), this.now()).items;
      const b = earlierOf(got);
      next = b !== null && b < before ? { key: ask.key, at: 0, before: b } : null;
    }
    const prompts = [];
    for (const it of items) {
      if (it.kind !== 'user' || it.hidden === true) continue;
      const id = `o${ask.key}-${++ask.ids}`;
      ask.items.set(id, { item: { ...it, id }, ordinal: ordinals === null ? -1 : ordinals });
      if (ordinals !== null) ordinals += 1;
      prompts.push({ id, text: String(it.text || ''), at: it.at, wakeup: it.wakeup === true, origin: it.origin || '',
        sender: (it.sender && it.sender.kind) || '', sending: it.sending === true, hidden: false });
    }
    return { prompts, from: next };
  }

  /* The user message `itemId` the list of Rewind to before… read before the view (olderPrompts), as userItem() finds
     one in the view: { item, ordinal }, the ordinal -1 where the turns read began after the conversation's start; or
     null. */
  olderUser(itemId) {
    return (this.olderAsk && this.olderAsk.items.get(itemId)) || null;
  }

  /* Posts what changed `ms` from now, or HIDDEN_FLUSH_MS from now while the tab is hidden, unless a post is already due
     before then. */
  schedule(ms = FLUSH_MS) {
    if (!this.ready || this.disposed) return;
    const wait = this.panel.visible ? ms : Math.max(ms, HIDDEN_FLUSH_MS);
    const due = Date.now() + wait;
    if (this.timer) {
      if (due >= this.due) return;
      clearTimeout(this.timer);
    }
    this.due = due;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, wait);
  }

  flush() {
    if (!this.ready || this.disposed) return;
    const items = vm.changedItems(this.posted, this.state);
    this.posted = this.state;
    /* The agent map, where it changed, goes in the same message as the head, so that the page draws its pill from
       both at once: as a turn ends, the head stops counting the commands the turn ran, and the map lists those it left
       running. Sent one after the other, the page drew a frame between them that had neither. */
    const map = this.mapToSend();
    this.post({ type: 'update', items, head: this.pageHead(vm.head(this.state)), ...(map ? { agentMap: map } : {}) });
    this.postHeldMarks();
  }

  /* Head `h` as it goes to the page (headPictures), the pictures it names that the page has not been sent posted before
     it. A picture's key is its attachment's, which head() gives as the same object from one update to the next. */
  pageHead(h) {
    if (!this.pictureKeys) this.pictureKeys = { of: new WeakMap(), seq: 0 };
    if (!this.picturesSent) this.picturesSent = new Set();
    const keys = this.pictureKeys;
    const fresh = {};
    const out = headPictures(h, (a) => {
      let k = keys.of.get(a);
      if (!k) { k = `p${++keys.seq}`; keys.of.set(a, k); }
      return k;
    }, this.picturesSent, fresh);
    if (Object.keys(fresh).length) this.post({ type: 'pictures', pictures: fresh });
    return out;
  }

  /* The view as a reset gives it to the page (vm.toView), its head as pageHead gives it; a page made again has none of
     the pictures sent before. */
  pageView() {
    this.picturesSent = new Set();
    const view = vm.toView(this.state);
    return { ...view, head: this.pageHead(view.head) };
  }

  /* The page's bookmarks named by the records their replies follow (fork-marks.js named), for a copy to take. */
  marksByMessage() {
    return forkMarks.named(this.state.items, this.pageMarks);
  }

  /* What another page of this conversation takes over from this one (a tab opened again under its title): the page's
     bookmarks, with those given to it that it has not reported yet, and those taken over that its view does not show
     yet, named by their records. */
  marksToCarry() {
    return [...forkMarks.named(this.state.items, [...new Set([...this.pageMarks, ...this.sentMarks])]), ...(this.heldMarks || [])];
  }

  /* Keeps the page's bookmarks as the conversation's (opts.marks), with those its view does not show yet. */
  keepMarks() {
    if (!this.marks || this.disposed) return;
    const id = this.conversation && typeof this.conversation.id === 'string' ? this.conversation.id : '';
    if (!id) return;
    try { this.marks.set(id, [...keptMarks.name(this.state.items, this.pageMarks), ...(this.heldMarks || [])], this); } catch (_) { /* not kept */ }
  }

  /* The conversation's bookmarks as this machine keeps them (opts.marks), `kept` or read anew, in place of the page's
     own: the ids of those its view shows ('marks' { all }), the rest held until it shows them (postHeldMarks). With none
     kept yet the page's own become the conversation's. */
  postKeptMarks(kept) {
    if (!this.marks || !this.ready || this.disposed) return;
    const id = this.conversation && typeof this.conversation.id === 'string' ? this.conversation.id : '';
    if (!id) return;
    let marks = kept;
    if (marks === undefined) { try { marks = this.marks.get(id); } catch (_) { marks = null; } }
    if (!Array.isArray(marks)) {
      if (keptMarks.name(this.state.items, this.pageMarks).length) this.keepMarks();
      return;
    }
    const { ids, left } = keptMarks.place(this.state.items, marks);
    this.pageMarks = ids;
    this.sentMarks = [];
    this.heldMarks = left.length ? left : null;
    this.post({ type: 'marks', all: ids });
  }

  /* Gives the page of a copy the bookmarks it took over (fork-marks.js) whose replies its view now shows. */
  postHeldMarks() {
    if (!this.heldMarks || !this.ready || this.disposed) return;
    const { ids, left } = forkMarks.placed(this.state.items, this.heldMarks);
    this.heldMarks = left.length ? left : null;
    if (!ids.length) return;
    this.sentMarks = [...this.sentMarks, ...ids];
    this.post({ type: 'marks', add: ids });
  }

  /* A grey line in the conversation, as Claude Code's panel says something of the conversation itself (its meta
     message, as when there is nothing to fork yet): a row of the agent's own drawn as a command's line
     (media/agent-own.js). */
  noteLine(text) {
    const t = String(text || '').trim();
    if (t) this.dispatch({ type: 'other', kind: 'localCommand', title: t, at: this.now() });
  }

  /* On the page of the new session opened by a /clear with `words` after it (src/host/claude-clear.js), shows what
     Claude Code's panel shows there: the /clear as your message, sent nowhere, and the note under it. */
  clearedLines(words, note) {
    const t = String(note || '').trim();
    if (t) this.dispatch({ type: 'ui.cleared', words: String(words || ''), note: t, at: this.now() });
  }

  /* The agent map of the conversation, which the page's background pill counts (src/host/agent-map.js). */
  buildMap() {
    let snap;
    try { snap = this.snapshot ? this.snapshot() : {}; } catch (_) { snap = null; }
    const x = this.mapExtras;
    const extra = (name, fallback) => this.mapExtra(name, fallback);
    const conv = this.conversation;
    /* An OpenCode conversation that stops one subagent itself (stopsSubagents()) has its subagents stopped through it. */
    const subs = (() => { try { return !!conv && typeof conv.stopsSubagents === 'function' && conv.stopsSubagents() === true; } catch (_) { return false; } })();
    const own = conv && typeof conv.stopBackground === 'function' ? agentMap.BACKGROUND_STOPS : subs ? agentMap.SUBAGENT_STOPS : false;
    const engine = !this.stopWork ? false : x && x.engine === true ? true : own;
    return agentMap.mapOf(snap, this.found, { signals: !!this.stopWork && this.signals, engine,
      goal: extra('goal', null), wakeups: extra('wakeups', []), subagents: extra('subagents', null), schedules: this.scheduleList() });
  }

  /* The scheduled tasks that send their prompt to the conversation, which the agent map lists; none without them. */
  scheduleList() {
    let list = [];
    try { list = this.schedules ? this.schedules.schedules() : []; } catch (_) { list = []; }
    return Array.isArray(list) ? list : [];
  }

  /* The item of this conversation's open plan request `requestId`, with its plan, or null. */
  openPlanRequest(requestId) {
    const it = requestId ? this.state.items.find((x) => x.kind === 'permission' && x.requestId === requestId) : null;
    return it && !it.decision && it.request && typeof it.request.plan === 'string' ? it : null;
  }

  /* Adds a comment to the plan of open request `msg.requestId`, where its words are `msg.start` to `msg.end` of the
     plan's text (media/plan-notes.js), and gives both pages the list. */
  addPlanNote(msg) {
    const requestId = String(msg.requestId || '');
    if (!this.openPlanRequest(requestId)) return;
    const start = Number(msg.start), end = Number(msg.end);
    const selectedText = typeof msg.selectedText === 'string' ? msg.selectedText.trim().slice(0, MAX_NOTE_WORDS) : '';
    const comment = typeof msg.comment === 'string' ? msg.comment.trim().slice(0, MAX_NOTE_WORDS) : '';
    if (!selectedText || !comment || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) return;
    const list = this.planNotes.get(requestId) || [];
    if (list.length >= MAX_PLAN_NOTES) return;
    this.planNotes.set(requestId, [...list, { id: `n${++this.planNoteSeq}`, selectedText, comment, start, end }]);
    this.postPlanNotes(requestId);
  }

  removePlanNote(requestId, id) {
    const list = this.planNotes.get(requestId);
    if (!list) return;
    const left = list.filter((n) => n.id !== id);
    if (left.length) this.planNotes.set(requestId, left); else this.planNotes.delete(requestId);
    this.postPlanNotes(requestId);
  }

  /* The comments on request `requestId`, for the chat page and the plan's tab. */
  postPlanNotes(requestId) {
    const notes = this.planNotes.get(requestId) || [];
    if (this.ready) this.post({ type: 'planNotes', requestId, notes });
    if (this.planPreview) this.planPreview.notes(requestId, notes);
  }

  /* A plan request opens its plan in a tab of its own, as the Claude Code panel's new look does (src/host/plan-preview.js);
     not on Codex's page, which draws Codex's own. Once the events of the moment are in, and only while it is still open. */
  previewPlan(ev) {
    const plan = ev.request && typeof ev.request.plan === 'string' ? ev.request.plan : '';
    if (!plan.trim() || this.state.engine === 'codex' || !this.canPreview()) return;
    const requestId = String(ev.requestId || '');
    setTimeout(() => {
      if (this.disposed || !this.openPlanRequest(requestId)) return;
      this.planTab().show(requestId, plan, this.planNotes.get(requestId) || []);
    }, 0);
  }

  canPreview() {
    const win = this.vscode && this.vscode.window;
    return !!win && typeof win.createWebviewPanel === 'function';
  }

  planTab() {
    if (!this.planPreview) {
      this.planPreview = new PlanPreview({ vscode: this.vscode, extensionUri: this.extensionUri, ...this.previewDirs,
        onMessage: (m) => { if (PLAN_TAB_SAYS.includes(m.type)) this.onMessage(m); }, look: this.state.engine === 'codex' ? '' : 'new' });
    }
    return this.planPreview;
  }

  /*
   * The plan's row on the chat page was pressed (`itemId`, the plan call's item, or the plan request's when its call has
   * no row): its tab opens again, or comes to the front, as the Claude Code panel's new look opens it from the row. While
   * a plan request of this conversation is open, the tab shows that request's plan with its comments, as the panel shows
   * the open request's plan for a row naming the same plan file; a row naming another file opens that file. With no
   * request open, the tab shows the row's own plan without comments; a row whose plan has no words opens its file.
   */
  showPlan(itemId) {
    if (this.disposed || !this.canPreview()) return;
    const items = this.state.items;
    const it = itemId ? items.find((x) => x.id === itemId) : null;
    if (!it || (it.kind !== 'tool' && it.kind !== 'permission')) return;
    const req = it.kind === 'permission' ? it : items.find((x) => x.kind === 'permission' && x.toolItem === it.id) || null;
    const own = planInput(it.kind === 'tool' ? it.input : '');
    const plan = req && req.request && typeof req.request.plan === 'string' && req.request.plan.trim() ? req.request.plan : own.plan;
    const file = (req && req.request && typeof req.request.path === 'string' && req.request.path) || own.file;
    const open = [...items].reverse().find((x) => x.kind === 'permission' && !x.decision && x.request && typeof x.request.plan === 'string' && x.request.plan.trim());
    if (open && (open === req || !file || !open.request.path || open.request.path === file)) {
      this.planTab().show(open.requestId, open.request.plan, this.planNotes.get(open.requestId) || [], { focus: true });
      return;
    }
    if (!open && plan.trim()) { this.planTab().view(plan); return; }
    if (file) this.openFile(fileRef(file), 0, 0).catch((err) => this.showError(err));
  }

  /* The comments the chat page kept for open request `msg.requestId` from before the window was loaded again, while
     the request is open and has none here: taken as the page gives them, each as addPlanNote takes one. */
  restorePlanNotes(msg) {
    const requestId = String(msg.requestId || '');
    if (!this.openPlanRequest(requestId) || this.planNotes.has(requestId) || !Array.isArray(msg.notes)) return;
    const list = [];
    for (const n of msg.notes.slice(0, MAX_PLAN_NOTES)) {
      if (!n || typeof n !== 'object') continue;
      const start = Number(n.start), end = Number(n.end);
      const selectedText = typeof n.selectedText === 'string' ? n.selectedText.trim().slice(0, MAX_NOTE_WORDS) : '';
      const comment = typeof n.comment === 'string' ? n.comment.trim().slice(0, MAX_NOTE_WORDS) : '';
      if (!selectedText || !comment || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) continue;
      list.push({ id: `n${++this.planNoteSeq}`, selectedText, comment, start, end });
    }
    if (!list.length) return;
    this.planNotes.set(requestId, list);
    this.postPlanNotes(requestId);
  }

  /* Request `requestId` was answered: its comments go, and its plan's tab closes on an allow, or takes no more comments. */
  planSettled(requestId, decision) {
    if (this.planNotes.delete(requestId) && this.ready) this.post({ type: 'planNotes', requestId, notes: [] });
    if (this.planPreview) this.planPreview.settle(requestId, typeof decision === 'string' && decision.startsWith('allow'));
  }

  /* Whether the conversation holds work a rewind in place would leave behind: its turn, or the work its background
     pill counts (media/composer.js holdsWork). */
  holdsWork() {
    if (this.disposed) return false;
    let map;
    try { map = this.buildMap(); } catch (_) { map = null; }
    return pageLogic.holdsWork(map, vm.head(this.state));
  }

  /* Whether this page takes the forks and Rewind code to here while a turn runs, as the Claude Code panel's menu has
     them then: every page but Codex's, which forks as Codex's own panel does and waits for the turn to end. */
  busyRewinds() {
    return !!this.conversation && this.conversation.engine !== 'codex';
  }

  postMap() {
    if (!this.ready || this.disposed) return;
    const map = this.mapToSend();
    if (map) this.post(map);
    /* A new conversation's links once it has an id. */
    if (this.linksFor !== this.ownConversationId()) this.postLinks();
  }

  ownConversationId() {
    return this.conversation && typeof this.conversation.id === 'string' ? this.conversation.id : '';
  }
  /* The id of the source that lists this conversation (src/agent-host/module-api.js sourceIdOf; OpenCode's own, which
     depends on which of its ids is in use). */
  ownSourceId() {
    const engine = (this.conversation && this.conversation.engine) || '';
    let sourceId = '';
    try { sourceId = engine === 'opencode' ? ownId.current() : require('../../../src/agent-host/module-api').sourceIdOf(engine); } catch (_) { sourceId = ''; }
    return sourceId || engine;
  }
  /* What links this conversation to others (core.depGraph.of()), sent to the page as 'agentLinks' { links, off } when it
     differs from what the page was last given; `off` when this window's Agent Tower gives none. The time it was read
     does not count as a difference. */
  postLinks() {
    /* Without core.depGraph the page knows no links from the start (agent-map-view.js linksOff). */
    if (!this.ready || this.disposed || !this.depGraph) return;
    const id = this.ownConversationId();
    this.linksFor = id;
    let links = null;
    if (this.depGraph && id) {
      try { links = this.depGraph.of(this.ownSourceId(), id) || null; } catch (_) { links = null; }
    }
    const msg = { type: 'agentLinks', links, off: !this.depGraph };
    const key = JSON.stringify({ off: msg.off, links: links && typeof links === 'object' ? { ...links, at: 0 } : links });
    if (key === this.linksKey) return;
    this.linksKey = key;
    this.post(msg);
  }
  /* Whether `sourceId` and `sessionId` name this conversation; `sourceId` may be its source's id or its engine's. */
  namesThis(sourceId, sessionId) {
    const id = this.ownConversationId();
    if (!id || sessionId !== id) return false;
    const engine = (this.conversation && this.conversation.engine) || '';
    const s = String(sourceId || '');
    return s === engine || s === this.ownSourceId() || (engine === 'opencode' && /^opencode(?:-plus)?$/.test(s));
  }
  /* The dependency graph asked for this conversation on its agent map: its page comes to the front on it. */
  wantMap(sourceId, sessionId) {
    if (this.disposed || !this.namesThis(sourceId, sessionId)) return;
    this.keepMapView(true);
    try { if (typeof this.panel.reveal === 'function') this.panel.reveal(this.panel.viewColumn, false); } catch (_) { /* not shown then */ }
    if (this.ready) this.post({ type: 'mapView', on: true });
  }
  /* Keeps whether the page shows the agent map view, for the conversation where a record keeps it (view.setMap, which
     shows it on the conversation's other pages) and for this page. */
  keepMapView(on) {
    this.mapViewOn = on === true;
    const id = this.ownConversationId();
    if (!id || !this.view || typeof this.view.setMap !== 'function') return;
    Promise.resolve().then(() => this.view.setMap(on === true, id, this)).catch((err) => this.showError(err));
  }
  /* Keeps whether that view shows the picture or the tables ('graph' or 'table'), as keepMapView keeps the view. */
  keepMapMode(mode) {
    this.mapModeNow = mode === 'table' ? 'table' : 'graph';
    const id = this.ownConversationId();
    if (!id || !this.view || typeof this.view.setMapMode !== 'function') return;
    Promise.resolve().then(() => this.view.setMapMode(this.mapModeNow, id, this)).catch((err) => this.showError(err));
  }

  /* The agent map as it is now, where it is not the one the page was last given, which it then is; else null. */
  mapToSend() {
    const map = this.buildMap();
    const key = JSON.stringify(map);
    if (key === this.mapKey) return null;
    this.mapKey = key;
    this.map = map;
    return map;
  }

  /* The goal or the wake-ups (`name`) of the map's extras. An engine in the conversation host answers them later: the
     map then shows what it last said, asks again at most every MAP_ASK_MS or after the extras say they changed, and is
     drawn again once an answer differs. */
  mapExtra(name, fallback) {
    const x = this.mapExtras;
    if (!this.mapKept) { this.mapKept = {}; this.mapAskedAt = this.mapAskedAt || {}; }
    const kept = () => (Object.prototype.hasOwnProperty.call(this.mapKept, name) ? this.mapKept[name] : fallback);
    if (!x || typeof x[name] !== 'function') return fallback;
    const now = Date.now();
    if (this.mapAskedAt[name] === -1 || now - (this.mapAskedAt[name] || 0) < MAP_ASK_MS) return kept();
    let v;
    try { v = x[name](); } catch (_) { return kept(); }
    if (!v || typeof v.then !== 'function') { this.mapKept[name] = v == null ? fallback : v; return this.mapKept[name]; }
    this.mapAskedAt[name] = -1;
    Promise.resolve(v).then((got) => {
      this.mapAskedAt[name] = Date.now();
      if (this.disposed) return;
      const was = JSON.stringify(kept());
      this.mapKept[name] = got == null ? fallback : got;
      if (JSON.stringify(this.mapKept[name]) !== was) this.postMap();
    }, (e) => {
      this.mapAskedAt[name] = Date.now();
      /* Said once for each part of the map, so that a map that never shows it can be told from one with nothing in it. */
      if (!this.mapFailed) this.mapFailed = new Set();
      if (!this.mapFailed.has(name) && typeof this.logLine === 'function') { this.mapFailed.add(name); this.logLine(`the agent map's ${name} could not be read: ${(e && e.message) || e}`); }
    });
    return kept();
  }

  stopEntry(key) {
    const entry = agentMap.find(this.map, key);
    const done = (ok) => { if (this.ready) this.post({ type: 'stopWork', key, ok }); };
    if (!entry || !entry.stop || !this.stopWork) { done(false); return; }
    Promise.resolve().then(() => this.stopWork(entry)).then((r) => {
      const ok = !!(r && r.ok === true);
      if (!ok) this.showError(new Error((r && r.said) || 'It could not be stopped.'));
      done(ok);
    }, (err) => { this.showError(err); done(false); }).then(() => {
      /* OpenCode reports a background command's end only when asked, and /proc shows the rest gone at the next scan. */
      this.read('checkBackground', null);
      this.lookForDetached(0);
    });
  }

  /* A button of the goal's, a wake-up's or a scheduled task's card: `action` is one the entry offers now. */
  actOnMap(key, action) {
    const entry = agentMap.find(this.map, key);
    const done = (ok) => { if (this.ready) this.post({ type: 'mapAction', key, action, ok }); };
    if (entry && entry.kind === 'schedule') {
      const can = entry.actions.includes(action) && !entry.off[action] && !!this.schedules && typeof this.schedules.act === 'function';
      if (!can) { done(false); return; }
      Promise.resolve().then(() => this.schedules.act(entry, action)).then((ok) => done(ok !== false), (err) => { this.showError(err); done(false); })
        .then(() => this.postMap());
      return;
    }
    const x = this.mapExtras;
    const offered = !!entry && (entry.kind === 'goal' ? entry.actions.includes(action) : entry.kind === 'wakeup' && action === 'remove');
    if (!offered || !x || typeof x.act !== 'function') { done(false); return; }
    Promise.resolve().then(() => x.act(entry, action)).then(() => done(true), (err) => { this.showError(err); done(false); })
      .then(() => this.postMap());
  }

  /* `now` lets the page correct for a clock that differs from the extension host's, as over Remote-SSH. */
  post(msg) {
    if (this.disposed) return;
    Promise.resolve(this.panel.webview.postMessage({ ...msg, now: this.now() })).catch(() => {});
  }

  /* Draws a conversation's saved events, as when its tab opens. A replayed turn names the model it ran on, which need
     not be the one the conversation uses now (`model`, a ModelInfo); the head and the model list then show `model`. */
  replay(events, model) {
    if (this.disposed) return;
    events = this.cutReplay(this.savedEvents(Array.isArray(events) ? events : []));
    this.replaying = true;
    try {
      /* The view's items are copied once for the whole replay (view-model inBatch, as reduceAll does), not once for each
         event, which for a long conversation takes quadratic time. */
      this.state = vm.inBatch(this.state, (s) => {
        this.state = s;
        for (const ev of Array.isArray(events) ? events : []) this.dispatch(ev);
        return this.state;
      });
    } finally { this.replaying = false; }
    if (otherModel(this.state, model)) this.dispatch({ type: 'ui.model', model });
    /* A request the history leaves waiting, as one of a conversation run in the background has after a reload, opens
       its diff by itself as Claude Code's panel opens it again then: the first of the queue, as followQueue opens it. */
    if (this.state.engine === 'claude') this.followQueue(null, null);
  }

  /* Whether its view has a row of the conversation's (rowsIn). */
  hasRows() {
    return rowsIn(this.state);
  }

  /* Shows the view of another page of the same conversation, and keeps the events it was built from (that page's
     `events`). The pages can share the state because a view's state is replaced, never changed in place, and so can
     they the turns held, which trimView puts in a list of its own. This tab has brought no row back yet. */
  adopt(state, events, held = null) {
    if (this.disposed || !state) return;
    this.state = state;
    this.events = Array.isArray(events) ? events.slice() : null;
    this.olderHeld = state.earlier && held ? { events: held.events, before: held.before } : null;
    this.fetchedRows = 0;
    this.readingId = '';
    if (this.ready) this.sendReset();
  }

  /* Retry on the page's Couldn't load messages bar: the history read again and the view built from it, with the bar
     gone; the bar back, out of its wait, when that read fails too. */
  async reloadHistory() {
    if (this.disposed || this.reloadingHistory || !this.reloadEvents) return;
    this.reloadingHistory = true;
    this.post({ type: 'historyFailed', failed: true, busy: true });
    let events = null;
    try {
      events = await this.reloadEvents();
    } catch (e) {
      this.logLine(`reading the history again: ${(e && e.message) || e}`);
    }
    this.reloadingHistory = false;
    if (this.disposed) return;
    if (!Array.isArray(events)) { this.post({ type: 'historyFailed', failed: true, busy: false }); return; }
    if (this.conversation) this.conversation.historyFailed = '';
    this.replaceHistory(events);
    this.post({ type: 'historyFailed', failed: false });
  }

  /* A conversation's saved events as this page draws them again: on a Claude Code page, a call stopped while its request
     waited is declined (host/claude-drawn-again.js), as Claude Code's panel reads it from the transcript. */
  savedEvents(events) {
    return this.conversation && this.conversation.engine === 'claude' ? drawnAgain(events) : events;
  }

  /* After a rewind: rebuilds the view from `events`, sends it whole, and offers `draft` for the input. */
  replaceHistory(events, draft) {
    if (this.disposed) return;
    const now = this.now();
    const list = this.cutReplay((Array.isArray(events) ? this.savedEvents(events) : []).filter((e) => e && typeof e.type === 'string')
      .map((e) => (typeof e.at === 'number' && isFinite(e.at) ? e : { ...e, at: now })));
    const model = this.state.model;
    const carried = this.state.held || [];
    let state = this.rebuilt(list);
    if (otherModel(state, model)) state = vm.reduce(state, { type: 'ui.model', model });
    this.state = state;
    this.events = list;
    this.noTrim = false;
    forgetDiffs(this);
    if (this.ready) this.sendReset();
    if (typeof draft === 'string' && draft) this.post({ type: 'draft', text: draft });
    this.giveBackDropped(carried, list);
  }

  /* The held rows this page drew (`carried`, the view's before it was built again) that `events` withdraw as dropped or
     not sent, as dispatch() takes a live withdrawal: the words of the user's own go back to the page. The page missed
     that withdrawal as it came, as when a conversation host that took the conversation over withdrew them before this
     page read it from there (src/agent-host/host.js giveBackStale()). A row withdrawn as it came is not carried. */
  giveBackDropped(carried, events) {
    if (!carried.length) return;
    const dropped = new Set(events.filter((e) => e && e.type === 'userMessageWithdrawn' && (e.reason === 'discarded' || e.reason === 'unsent')).map((e) => e.messageId));
    const still = new Set((this.state.held || []).map((x) => x.messageId));
    for (const row of carried) {
      if (dropped.has(row.messageId) && !still.has(row.messageId) && row.typed && String(row.full || '').trim()) this.giveBack(row.full, true);
    }
  }

  /* After a rewind, from the page's own view: keeps every row before the user message `itemId`, so the earlier turns
     keep what OpenCode's history does not hold (permission requests and how they were answered). The context in use and
     the cost so far come from the figures of the last turn kept, the values the conversation shows when it is drawn
     again from OpenCode's history. An item's id gives its place in the list (view-model's indexOf), so the count of ids
     goes back to the rows kept. Falls back to replaceHistory(`events`) when that message is no longer shown, and for a
     view with earlier turns to load, whose rows cannot be built again from the events of the rows kept. */
  rewindView(itemId, events, draft, { keepEarlier = false } = {}) {
    if (this.disposed) return;
    const at = this.state.items.findIndex((it) => it.kind === 'user' && it.id === itemId);
    if (at < 0 || (this.state.earlier && !keepEarlier)) { this.replaceHistory(events, draft); return; }
    const earlier = keepEarlier ? this.state.earlier : null;
    /* The events kept are those of the turns before that message's, when it begins one; otherwise the view is no
       longer the one they build, and its turns are not put back (trimView). */
    if (Array.isArray(this.events)) {
      const t = this.turnItems(this.events);
      const k = t.items.indexOf(at);
      if (k >= 0 && t.view.items.length === this.state.items.length) this.events = this.events.slice(0, t.starts[k]);
      else if (keepEarlier) this.noTrim = true;
      else this.events = null;
    }
    const items = this.state.items.slice(0, at);
    const shown = new Set(items.filter((it) => it.kind === 'permission').map((it) => it.requestId));
    const diffOrder = this.state.diffOrder.filter((k) => shown.has(k));
    const diffs = {};
    for (const k of diffOrder) diffs[k] = this.state.diffs[k];
    const last = items.length ? items[items.length - 1].at : 0;
    const figures = items.filter((it) => it.kind === 'figures').pop();
    this.state = {
      ...vm.initialState(), seq: items.length, qseq: this.state.qseq, title: this.state.title, model: this.state.model, engine: this.state.engine,
      agentQueue: this.state.agentQueue || null, held: this.state.held || [], heldActions: this.state.heldActions || null,
      ...(earlier ? { earlier } : {}),
      items, diffs, diffOrder, children: this.state.children, lastAt: typeof last === 'number' ? last : 0,
      others: Object.fromEntries(Object.entries(this.state.others || {}).filter(([, id]) => Number(String(id).slice(1)) <= items.length)),
      contextUsed: figures && figures.contextUsed > 0 ? figures.contextUsed : 0,
      costUsd: figures && figures.costUsd != null ? figures.costUsd : 0,
      costKnown: !!figures && figures.costUsd != null,
    };
    /* The diffs of the requests no longer shown go with their tabs, which would be left with no answers in their title
       bar. */
    const gone = new Set([...openDiffs.values(), ...reviews.values()].filter((v) => v.panel === this && !shown.has(v.requestId)).map((v) => v.requestId));
    for (const requestId of gone) forgetDiffs(this, requestId);
    publishDiffs();
    if (this.ready) this.sendReset();
    if (typeof draft === 'string' && draft) this.post({ type: 'draft', text: draft });
  }

  /* The order the conversation's other senders first spoke in, as the machine keeps it (this.peerOrder). */
  postPeerOrder() {
    if (!this.peerOrder || !this.conversation) return;
    let keys = [];
    try { keys = this.peerOrder.get(this.conversation.id); } catch (_) { keys = []; }
    this.post({ type: 'peerOrder', keys, conversation: this.conversation.id });
  }
  /* `shift`: how many items came in above the ones the page had (loadEarlier); `drop`: how many items left its top
     (trimView), and `moves`, where the rest went when rows also went or came in further down (movesOf). The agent map
     goes before the view: the
     page draws the rows of a reset, the subagent filter among them, in the frame it takes the reset in, and each message
     after it in a task of its own, so a map that came after them would put the map's pill in the row a frame or more
     later, and on a narrow box move the filter up to the pill's line then (claude-map-look.css). So do the conversations
     a reply may link to: the page draws the replies with their links the first time, where a list that came after a
     long conversation's rows would have it draw every reply again. With `inPlace`, the page's rows are the view's
     first ones (keptRows): the view goes as an update of all its rows, which the page fills in place. `asked`, when
     not 0, the number of the view the page's 'ready' asked for, which the page names back once it has the reset
     ('viewTaken'). */
  sendReset(shift = 0, { drop = 0, moves = null, inPlace = false, asked = 0 } = {}) {
    this.posted = this.state;
    this.mapKey = '';
    /* The links go after the reset, below. */
    this.linksFor = this.ownConversationId();
    this.postMap();
    this.postPeerOrder();
    this.postConversations();
    if (inPlace) this.post({ type: 'update', items: this.state.items, head: this.pageHead(vm.head(this.state)) });
    else this.post({ type: 'reset', ...this.pageView(), ...(shift > 0 ? { shift } : {}), ...(drop > 0 ? { drop } : {}), ...(moves ? { moves } : {}), ...(asked > 0 ? { asked } : {}) });
    this.postSound();
    this.postOptions();
    this.postCommands();
    this.postCaps();
    this.postSelection();
    this.postPlanBar();
    this.postView();
    this.postComposer();
    this.postPermissionMode();
    this.postSupervisorBadge();
    this.supervisorsSent = '';
    this.postSupervisors();
    this.linksKey = '';
    this.postLinks();
    this.postFold();
    this.engineRestartSent = '';
    this.postEngineRestart();
    if (this.models || this.modelsError) this.postModels();
    else this.loadModels();
    this.lookForDetached(0);
    for (const m of this.waiting.splice(0)) this.post(m);
    this.postKeptMarks();
    this.postHeldMarks();
  }

  postComposer() {
    let c = {};
    try { c = this.composer ? this.composer() || {} : {}; } catch (_) { c = {}; }
    const threshold = Math.max(0, Math.min(100, Number(c.contextThreshold) || 0));
    /* With the timing of the keys typed into the box (media/key-times.js). */
    const tip = towerTipOf(this.towerTip);
    this.post({ type: 'composer', ctrlEnter: c.ctrlEnter === true, ctrlJ: c.ctrlJ !== false, escapeStops: c.escapeStops !== false, contextThreshold: threshold, attachFile: c.attachFile !== false, attachSelection: c.attachSelection !== false, ...(tip ? { tip } : {}),
      typingDelay: c.typingDelay !== false, typingDelayLogAbove: keyTiming.thresholdOf(c.typingDelayLogAbove), replyStreaming: ['lines', 'asItArrives'].includes(c.replyStreaming) ? c.replyStreaming : 'paragraphs', hideOnboarding: c.hideOnboarding === true, ...(this.takesQueue() ? { followUp: this.followUpMode() } : {}) });
  }

  /* Called when a setting of the agent's new conversations changes: sends the page what they fix now (caps.newFixed). */
  newSettingsChanged() {
    if (!this.ready || this.disposed) return;
    this.postCaps();
  }

  /* What the settings of the agent's new conversations fix, as the page takes it: { model, modelId, effort, keys }, or
     null while neither is set. */
  newFixedNow() {
    let f = null;
    try { f = this.newFixed ? this.newFixed() : null; } catch (_) { f = null; }
    if (!f || typeof f !== 'object') return null;
    const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const keys = Array.isArray(f.keys) ? f.keys.filter((k) => typeof k === 'string' && k).slice(0, 2).map((k) => k.slice(0, 120)) : [];
    const out = { model: str(f.model, 200), modelId: str(f.modelId, 240), effort: str(f.effort, 40), keys };
    return (out.model || out.effort) && keys.length ? out : null;
  }

  /* Called when a message box setting changes: sends the page the new settings and selection. */
  settingsChanged() {
    if (!this.ready || this.disposed) return;
    this.postComposer();
    this.postSelection();
  }

  postFold() {
    if (!this.ready || this.disposed) return;
    let n = null;
    try { n = this.foldLines ? this.foldLines() : null; } catch (_) { n = null; }
    const v = typeof n === 'number' || (typeof n === 'string' && n.trim()) ? Math.round(Number(n)) : NaN;
    this.post({ type: 'fold', lines: Number.isFinite(v) ? Math.min(50, Math.max(2, v)) : 8 });
  }

  /* The supervisors of this conversation as `<sourceId>:<sessionId>` keys, for a message one of them sent through
     Agent Tower. */
  postSupervisors() {
    if (!this.ready || this.disposed) return;
    let keys = [];
    const id = this.conversation && typeof this.conversation.id === 'string' ? this.conversation.id : '';
    try { keys = this.supervisor && typeof this.supervisor.of === 'function' && id ? this.supervisor.of(id) : []; } catch (_) { keys = []; }
    keys = (Array.isArray(keys) ? keys : []).filter((k) => typeof k === 'string' && k.length <= 300).slice(0, 50);
    const sent = JSON.stringify(keys);
    if (sent === this.supervisorsSent) return;
    this.supervisorsSent = sent;
    this.post({ type: 'supervisors', keys });
  }

  postEngineRestart() {
    if (!this.ready || this.disposed || !this.engineRestart) return;
    const engine = this.conversation && typeof this.conversation.engine === 'string' ? this.conversation.engine : '';
    let st = null;
    try { st = engine ? this.engineRestart.stateOf(engine) : null; } catch (_) { st = null; }
    const m = { type: 'engineRestart', pending: !!(st && st.pending), text: String((st && st.text) || ''), action: String((st && st.action) || '') };
    const sent = JSON.stringify(m);
    if (sent === this.engineRestartSent) return;
    this.engineRestartSent = sent;
    this.post(m);
  }

  postSupervisorBadge() {
    if (!this.ready || this.disposed) return;
    let b = {};
    try { b = this.supervisor ? this.supervisor.badge() || {} : {}; } catch (_) { b = {}; }
    let ui = typeof b.ui === 'string' ? b.ui : '';
    if (!ui) { try { ui = String((this.vscode.env && this.vscode.env.language) || ''); } catch (_) { ui = ''; } }
    this.post({ type: 'supervisorBadge', mode: ['auto', 'chinese', 'english'].includes(b.mode) ? b.mode : 'auto', ui: ui.slice(0, 40) });
  }

  delivered(text) {
    if (this.disposed) return;
    const t = String(text || '');
    if (t.trim() && vm.runs(this.state)) this.dispatch({ type: 'ui.queued', text: t });
  }

  postPermissionMode() {
    const pm = this.permissionMode;
    let auto = false;
    let bypass = false;
    try { auto = pm ? pm.get() === true : false; } catch (_) { auto = false; }
    try { bypass = pm && typeof pm.bypassed === 'function' ? pm.bypassed() === true : false; } catch (_) { bypass = false; }
    this.post({ type: 'permissionMode', shown: !!pm, auto, bypass });
  }

  /* Attach file of the page's "+": files picked in VS Code's open dialog, told apart as Claude Code's panel tells the
     files its own Attach file picks: an image (when the agent takes images) as an image attachment, as one pasted or
     dropped, which the page makes smaller where it is larger than a message carries, a PDF or a text file (when the
     agent takes that kind) as a dropped one goes, an image larger than MAX_PICKED_IMAGE_BYTES by its size alone, and the
     names of the others, empty or of a type the agent does not take, which the page's
     banner says it left out. */
  async pickAttachments() {
    const w = this.vscode && this.vscode.window;
    if (!w || typeof w.showOpenDialog !== 'function') return;
    const uris = await w.showOpenDialog({ canSelectFiles: true, canSelectFolders: false, canSelectMany: true, openLabel: 'Attach', title: 'Attach files from your computer' });
    if (this.disposed) return;
    const picked = (Array.isArray(uris) ? uris : []).map((u) => u && u.fsPath).filter((p) => typeof p === 'string' && path.isAbsolute(p)).slice(0, MAX_FILES);
    if (!picked.length) return;
    const takes = this.read('attachments', {});
    const takesImages = takes.images === true;
    const images = [];
    const documents = [];
    const sizes = [];
    const refused = { empty: [], unsupported: [] };
    for (const p of picked) {
      const name = path.basename(p);
      const type = takesImages ? PICKED_IMAGE_TYPES[path.extname(p).toLowerCase()] : '';
      if (type) {
        let size = -1;
        try { size = fs.statSync(p).size; } catch (_) { size = -1; }
        if (size === 0) { refused.empty.push(name); continue; }
        if (size > MAX_PICKED_IMAGE_BYTES) { images.push({ name, size }); continue; }
        let bytes = null;
        try { bytes = size > 0 ? await fs.promises.readFile(p) : null; } catch (_) { bytes = null; }
        if (this.disposed) return;
        if (bytes && bytes.length) { images.push({ name, dataUrl: `data:${type};base64,${bytes.toString('base64')}` }); continue; }
      }
      const doc = await pickedDocument(p, takes, sizes);
      if (this.disposed) return;
      if (doc && !doc.size) refused.empty.push(doc.name);
      else if (doc) documents.push(doc);
      else refused.unsupported.push(name);
    }
    this.post({ type: 'attachPicked', images, ...(documents.length ? { documents } : {}), ...(refused.empty.length || refused.unsupported.length ? { refused } : {}) });
  }

  /* `payload` is { refs?: [{ token, path, name, rel, startLine?, endLine? }], draft?: string, keepLines?: boolean,
     dropped?: true }. */
  /* In a Claude Code conversation a reference whose path Claude Code would read as another mention is left out, and a
     VS Code warning says which (mentionRules.misreadByClaude), as Claude Code's panel does: one for each path a drop on
     the page (`dropped`) left out, else one for them all. */
  compose(payload) {
    if (this.disposed || !payload) return;
    this.composedInto = true;
    /* Lines of a file are @<path>#<from>-<to> on a Claude Code or OpenCode page, as the Claude Code panel writes them; a
       Codex page keeps the #L form src/host/mentions.js gives, as Codex reads it, and so does any page for `keepLines`:
       the place of a problem or a failed test, which the panel's Fix with Claude Code writes as @<path>#L<line>. */
    const keep = payload.keepLines === true || (!!this.conversation && this.conversation.engine === 'codex');
    const formOf = (token) => (keep ? token : token.replace(/#L(\d+)(-\d+)?$/, '#$1$2'));
    let draft = typeof payload.draft === 'string' ? payload.draft : '';
    let refs = (Array.isArray(payload.refs) ? payload.refs : []).filter((r) => r && typeof r.token === 'string' && typeof r.path === 'string' && path.isAbsolute(r.path))
      .slice(0, MAX_FILES).map((r) => {
        const token = formOf(r.token);
        if (token !== r.token) draft = draft.split(r.token).join(token);
        return { token, path: r.path, name: String(r.name || path.basename(r.path)), rel: String(r.rel || r.path),
          ...(Number(r.startLine) > 0 ? { startLine: Number(r.startLine), endLine: Number(r.endLine) || Number(r.startLine) } : {}) };
      });
    if (this.conversation && this.conversation.engine === 'claude') {
      const refused = refs.filter((r) => mentionRules.misreadByClaude(r.rel)).map((r) => r.rel);
      if (refused.length) {
        refs = refs.filter((r) => !mentionRules.misreadByClaude(r.rel));
        const notes = payload.dropped === true ? refused.map((p) => mentionRules.misreadNote([p])) : [mentionRules.misreadNote(refused)];
        for (const text of notes) Promise.resolve(noticeTime.warning(this.vscode, text)).catch(() => {});
        if (!refs.length && !draft) return;
      }
    }
    /* `pastes`: the text of the Pasted text cards a restored tab's draft held, to put in the box as cards again. */
    const pastes = Array.isArray(payload.pastes) ? payload.pastes.filter((t) => typeof t === 'string' && t).slice(0, 20) : [];
    const msg = { type: 'compose', refs, draft, ...(pastes.length ? { pastes } : {}) };
    if (this.ready) this.post(msg); else this.waiting.push(msg);
  }

  /* Resolves to true, 'noBox' when the page has no message box (a Codex sub-agent's that takes no message of its own),
     false, or null with no answer. */
  prefill(text, ms) {
    if (this.disposed || typeof text !== 'string' || !text) return Promise.resolve(false);
    const id = `p${++this.prefillSeq}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.prefills.delete(id); resolve(null); }, Math.max(0, ms));
      this.prefills.set(id, (ok) => { clearTimeout(timer); this.prefills.delete(id); resolve(ok === true || ok === 'noBox' ? ok : false); });
      const msg = { type: 'prefill', id, text };
      if (this.ready) this.post(msg); else this.waiting.push(msg);
    });
  }

  /* Asks on the page rather than in a modal of the window, as the Claude Code panel's new look asks before a rewind: a
     box at the top of the page with `title`, the message it is about (`quote`), `detail`, the program's words (`note`
     { kind: 'said' | 'error', text }), a list to pick one of (`choices` [{ label, description?, code?, picked? }]) and
     `buttons` ([{ label, description?, disabled? }]), numbered, then Cancel ('ask' { id, title, quote, detail, note,
     choices, buttons } out, 'askAnswer' { id, pick } back). With choices, the first button answers with the choice
     picked. Resolves with the label picked, or undefined for Cancel; null when this page cannot ask (one not loaded or
     not in view), for the caller to ask in a modal. */
  ask({ title, quote = '', detail = '', note = null, choices = [], buttons = [] } = {}) {
    const list = (Array.isArray(buttons) ? buttons : []).map((b) => (typeof b === 'string' ? { label: b } : b)).filter((b) => b && typeof b.label === 'string' && b.label);
    const options = (Array.isArray(choices) ? choices : []).filter((c) => c && typeof c.label === 'string' && c.label);
    if (this.disposed || !this.ready || !list.length || (this.panel && this.panel.visible === false)) return Promise.resolve(null);
    const id = `a${++this.prefillSeq}`;
    const can = new Set(options.length ? options.map((c) => c.label) : list.filter((b) => !b.disabled).map((b) => b.label));
    return new Promise((resolve) => {
      this.prefills.set(id, (pick) => { this.prefills.delete(id); resolve(can.has(pick) ? pick : undefined); });
      this.post({ type: 'ask', id, title: String(title || ''), quote: String(quote || '').slice(0, 2000), detail: String(detail || ''),
        ...(note && typeof note.text === 'string' && note.text ? { note: { kind: note.kind === 'error' ? 'error' : 'said', text: note.text } } : {}),
        choices: options.map((c) => ({ label: c.label, ...(typeof c.description === 'string' && c.description ? { description: c.description } : {}), code: c.code === true, picked: c.picked === true })),
        buttons: list.map((b) => ({ label: b.label, ...(typeof b.description === 'string' && b.description ? { description: b.description } : {}), ...(b.disabled ? { disabled: true } : {}) })) });
    });
  }

  /* Resolves to 'drafted', 'busy' when the box already holds text, false when the page did not take it, or null when it
     does not answer within `ms`. */
  draftMessage(text, ms) {
    if (this.disposed || typeof text !== 'string' || !text) return Promise.resolve(false);
    const id = `m${++this.prefillSeq}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.prefills.delete(id); resolve(null); }, Math.max(0, ms));
      this.prefills.set(id, (r) => { clearTimeout(timer); this.prefills.delete(id); resolve(r === 'drafted' || r === 'busy' ? r : false); });
      const msg = { type: 'draftMessage', id, text };
      if (this.ready) this.post(msg); else this.waiting.push(msg);
    });
  }

  /* True once the page has said it is ready, at once when it has; false when it has not within `ms`, or the panel goes
     first. What the page reports with 'ready' (its bookmarks) is the panel's only after that. */
  whenReady(ms) {
    if (this.disposed) return Promise.resolve(false);
    if (this.ready) return Promise.resolve(true);
    return new Promise((resolve) => {
      let timer = null;
      const wake = (ok) => { clearTimeout(timer); this.readyWaiters = this.readyWaiters.filter((f) => f !== wake); resolve(ok); };
      timer = setTimeout(() => wake(false), Math.max(0, ms));
      this.readyWaiters.push(wake);
    });
  }

  /* The figures of the keys typed lately into the page's message box (typingDelay.answerOf), or null when the page does
     not answer within `ms`. */
  keyTimes(ms) {
    if (this.disposed || !this.ready) return Promise.resolve(null);
    const id = `k${++this.prefillSeq}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.prefills.delete(id); resolve(null); }, Math.max(0, ms));
      this.prefills.set(id, (msg) => { clearTimeout(timer); this.prefills.delete(id); resolve(typingDelay.answerOf(msg)); });
      this.post({ type: 'keyTimes', id });
    });
  }

  /* The text in the page's message box, or '' when the page does not answer within `ms`. */
  draftText(ms) {
    if (this.disposed || !this.ready) return Promise.resolve('');
    const id = `d${++this.prefillSeq}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.prefills.delete(id); resolve(''); }, Math.max(0, ms));
      this.prefills.set(id, (text) => { clearTimeout(timer); this.prefills.delete(id); resolve(typeof text === 'string' ? text : ''); });
      this.post({ type: 'draftText', id });
    });
  }

  focusInput() {
    if (this.disposed) return;
    if (this.ready) this.post({ type: 'focus' }); else this.waiting.push({ type: 'focus' });
  }

  /* The page's message box emptied of its words and what goes with them, and given the keyboard (media/chat.js
     clearBox). */
  clearBox() {
    if (this.disposed) return;
    if (this.ready) this.post({ type: 'clearBox' }); else this.waiting.push({ type: 'clearBox' });
  }

  /* A request's diff in front of the active group closed as the request was answered here (closeDiffTabs()): on a
     Claude Code page whose tab is then in front of the active group, the page takes the focus, into its message box,
     as Claude Code's panel has it. */
  focusAfterDiff() {
    if (this.disposed || this.state.engine !== 'claude' || this.panel.inSidebar === true || !this.panel.visible) return;
    const groups = this.vscode.window && this.vscode.window.tabGroups;
    const front = groups && groups.activeTabGroup;
    if (!front || front.viewColumn !== this.panel.viewColumn || !diffGroup.isChatTab(this.vscode, front.activeTab)) return;
    this.panel.reveal(this.panel.viewColumn, false);
    this.focusInput();
  }

  /* A key of the page's that a command gives it: { type: 'step', dir } for Go to Next or Previous Prompt, { type:
     'focusLast' } for Focus Last Message. */
  pageKey(msg) {
    if (this.disposed || !msg || (msg.type !== 'step' && msg.type !== 'focusLast' && msg.type !== 'find')) return;
    const m = msg.type === 'step' ? { type: 'step', dir: msg.dir < 0 ? -1 : 1 } : { type: msg.type };
    if (this.ready) this.post(m); else this.waiting.push(m);
  }

  /* Looks for detached commands `ms` from now, once. */
  lookForDetached(ms) {
    if (!this.detached || this.disposed) return;
    if (this.detachedTimer) clearTimeout(this.detachedTimer);
    this.detachedTimer = setTimeout(() => {
      this.detachedTimer = null;
      Promise.resolve().then(() => this.detached()).then((found) => {
        if (this.disposed) return;
        const valid = (d) => d && Number(d.pid) > 0;
        const away = Array.isArray(found) ? found : (found && Array.isArray(found.detached) ? found.detached : []);
        const list = away.filter(valid).map((d) => ({ pid: Number(d.pid), command: String(d.command || ''), startedAt: Number(d.startedAt) || 0 }));
        const runs = (found && Array.isArray(found.runs) ? found.runs : []).filter(valid)
          .map((r) => ({ pid: Number(r.pid), command: String(r.command || ''), startedAt: Number(r.startedAt) || 0, sessionId: String(r.sessionId || ''), title: String(r.title || '') }));
        const codexExec = (found && Array.isArray(found.codexExec) ? found.codexExec : []).filter(valid)
          .map((d) => ({ pid: Number(d.pid), command: String(d.command || ''), startedAt: Number(d.startedAt) || 0 }));
        /* A Codex conversation's claude -p workers and claude --bg sessions (its engine's `workers` and `sessions`),
           with their names and a session's job id; the map keeps them apart from a Claude Code conversation's own. */
        const claudeOf = (k) => (found && Array.isArray(found[k]) ? found[k] : []).filter(valid)
          .map((d) => ({ pid: Number(d.pid), command: String(d.command || ''), startedAt: Number(d.startedAt) || 0, name: String(d.name || ''), job: String(d.job || '') }));
        const claudeWorkers = claudeOf('workers'), claudeBg = claudeOf('sessions');
        this.found = { detached: list, runs, codexExec, claudeWorkers, claudeBg };
        this.postMap();
        const count = list.length + runs.length + codexExec.length + claudeWorkers.length + claudeBg.length;
        try { if (this.onDetached) this.onDetached(count); } catch (_) { /* nobody listening */ }
        if (count && this.recheck && !this.detachedTimer) this.lookForDetached(DETACHED_RECHECK_MS);
      }, () => {});
    }, ms);
    if (typeof this.detachedTimer.unref === 'function') this.detachedTimer.unref();
  }

  readOptions() {
    try {
      const list = typeof this.conversation.options === 'function' ? this.conversation.options() : [];
      return Array.isArray(list) ? list : [];
    } catch (_) { return []; }
  }

  postOptions() {
    /* With them, for the mode's tooltip, the approval policy and sandbox of a conversation whose engine says them
       (`policy`, src/host/codex-policy.js: null while Codex has reported none). */
    const policy = codexPolicy.policyOf(this.conversation);
    /* A Claude Code conversation's mode picked in the page and not yet answered, with how many picks the page had sent
       (claude-mode-picks.js). */
    const picks = this.conversation.engine === 'claude' ? this.modePicks || (this.modePicks = createModePicks()) : null;
    this.post({ type: 'options', options: picks ? picks.shown(this.options) : this.options, ...(picks ? { modePicks: picks.heard() } : {}),
      ...(policy === undefined ? {} : { policy }), ...(this.movingTo ? { moving: { id: 'channel', value: this.movingTo } } : {}) });
  }

  /* Calls the conversation's optional method `name`; `fallback` if it is missing, throws or returns null. */
  /* Where this conversation's program lists its commands, as the store keeps them: its folder, and its channel where it
     offers a choice of channels ('' with one). */
  commandsPlace() {
    const o = (Array.isArray(this.options) ? this.options : []).find((x) => x && x.id === 'channel');
    return { folder: typeof this.conversation.cwd === 'string' ? this.conversation.cwd : '', channel: o ? String(o.value || '') : '' };
  }

  /* The commands the store keeps for this conversation's agent in its folder on its channel, [] for none. */
  knownCommands() {
    let list = [];
    try { list = this.commandsStore && this.conversation.engine ? this.commandsStore.get(this.conversation.engine, this.commandsPlace()) : []; } catch (_) { list = []; }
    return (Array.isArray(list) ? list : []).filter((c) => c && typeof c.name === 'string' && c.name).slice(0, KNOWN_COMMANDS)
      .map((c) => ({ name: c.name, description: String(c.description || '') }));
  }

  read(name, fallback) {
    try {
      const v = typeof this.conversation[name] === 'function' ? this.conversation[name]() : fallback;
      return v == null ? fallback : v;
    } catch (_) { return fallback; }
  }

  /* The agent's slash commands are now `list`: kept for its folder on its channel, and given to the page. */
  takeCommands(list) {
    this.commands = Array.isArray(list) ? list : [];
    if (this.commands.length && this.commandsStore && this.conversation.engine) { try { this.commandsStore.set(this.conversation.engine, this.commands.slice(0, KNOWN_COMMANDS), this.commandsPlace()); } catch (_) { /* not kept */ } }
    if (this.ready) this.postCommands();
  }

  /* The page's / menu has opened: a conversation that can say its commands again (Codex's, whose /review follows
     whether its folder is a repository) is asked once, and the page hears of the list only when it changed. */
  refreshCommands() {
    if (typeof this.conversation.refreshCommands !== 'function') return;
    let list;
    try { list = this.conversation.refreshCommands(); } catch (_) { return; }
    if (!Array.isArray(list)) return;
    const names = (l) => JSON.stringify((Array.isArray(l) ? l : []).map((c) => [c && c.name, c && c.description]));
    if (names(list) !== names(this.commands)) this.takeCommands(list);
  }

  postCommands() {
    let page = [];
    try { page = this.pageCommands ? this.pageCommands() : []; } catch (_) { page = []; }
    page = (Array.isArray(page) ? page : []).filter((c) => c && typeof c.name === 'string' && c.name)
      .map((c) => {
        /* Other names a command answers to in the / list (/checkpoint and /undo for /rewind). */
        const aliases = Array.isArray(c.aliases) ? c.aliases.filter((a) => typeof a === 'string' && /^[\w:.-]{1,64}$/.test(a)).slice(0, 8) : [];
        return { name: c.name, description: String(c.description || ''), icon: typeof c.icon === 'string' ? c.icon : '', ...(c.args === true ? { args: true } : {}), ...(c.over === true ? { over: true } : {}),
          ...(aliases.length ? { aliases } : {}), ...(c.unlisted === true ? { unlisted: true } : {}), ...(c.filterOnly === true ? { filterOnly: true } : {}),
          ...(c.slashOnly === true ? { slashOnly: true } : {}),
          /* A Codex page's Goal row that stands for Persistent mode (src/host/codex-composer.js goalCommand). */
          ...(c.persistent === true ? { persistent: true } : {}) };
      });
    /* The agent's program's version, for the foot of the command menu (contract.js programVersion). */
    const version = String(this.read('programVersion', '') || '').trim();
    this.post({ type: 'commands', commands: Array.isArray(this.commands) ? this.commands : [], page, version: /^\d+\.\d+\.\d+[\w.+-]{0,40}$/.test(version) ? version : '' });
  }

  postCaps() {
    this.post({ type: 'caps', ...this.capsOf() });
    this.postIdeContext();
  }

  /* What the page can offer for the conversation: the caps message's fields (media/chat.js caps), whose words of those
     that are on the page's body also carries (html, data-caps). */
  capsOf() {
    const a = this.read('attachments', {});
    return { images: a.images === true, files: a.files === true && !!this.findFiles, selection: a.selection === true && !!this.selection,
      pdf: a.pdf === true, text: a.text === true, anyFile: a.anyFile === true, attachBytes: Number(a.maxBytes) > 0 ? Number(a.maxBytes) : 0,
      rewind: !!this.rewind, info: !!this.info, replyImages: this.drawsImages(), connect: !!this.connectProvider, forkFrom: !!this.forkFrom,
      newDefault: !!this.setNewDefault, newFixed: this.newFixedNow(),
      rewindModes: this.rewind ? this.rewindModes.slice() : [],
      /* Where putting back the code alone is offered in a message's menu, as Claude Code's Rewind code to here. Codex's
         panel has it as Undo on a turn's change card instead (chat/media/codex-undo.js), not in the menu. */
      codeRewind: this.rewind && this.rewindModes.includes('code') && this.conversation.engine !== 'codex' ? 'menu' : '',
      detached: !!this.detached, denyMessage: this.denyMessages(), earlier: typeof this.conversation.history === 'function' || !!this.olderHeld, compact: typeof this.conversation.compact === 'function',
      implementPlan: typeof this.conversation.implementPlan === 'function', savePlan: true, branch: !!this.branch,
      cwd: typeof this.conversation.cwd === 'string' && !!this.conversation.cwd, queue: this.takesQueue(),
      editMessage: typeof this.conversation.editMessage === 'function', goal: typeof this.conversation.setGoal === 'function',
      reviewBranches: this.conversation.engine === 'codex', contextUsage: typeof this.conversation.contextUsage === 'function',
      sideQuestion: typeof this.conversation.sideQuestion === 'function',
      ...acpCapsOf(this.conversation.engine),
      sendBlock: sendBlocked.blockOf(this.conversation),
      /* The system this extension host runs on, which stops the agent map's work: the page words a worker's Stop by it. */
      hostOs: process.platform };
  }

  /* What a rewind of the conversation can take back (contract.js rewindModes), for the page's offers. */
  setRewindModes(modes) {
    const known = ['both', 'conversation', 'code'];
    const next = known.filter((m) => Array.isArray(modes) && modes.includes(m));
    if (next.join() === this.rewindModes.join()) return;
    this.rewindModes = next;
    if (this.ready) this.postCaps();
  }

  /* Asks the conversation what fills its context window and gives the view the answer as a `context` event. One request
     at a time, and none while the last answer is for the context's present size and model, came after the latest
     compaction and is under CONTEXT_FRESH_MS old: the agent counts it all again for each, so the page asks only when the
     box over the context ring or its dialog opens. A compaction leaves the size as the call before it counted, so it is
     the compaction that makes an answer stale; a switch of model leaves the size too, and the account the engine gives
     for the new model's window has no categories, so the switch does. The model is the one asked about. */
  askContextUsage() {
    if (typeof this.conversation.contextUsage !== 'function' || this.contextAsking) return;
    const size = this.state.contextUsed || 0;
    const compaction = lastCompaction(this.state);
    const model = this.state.model ? String(this.state.model.id || '') : '';
    const last = this.contextAnswered;
    if (last && last.size === size && last.compaction === compaction && last.model === model && this.now() - last.at < CONTEXT_FRESH_MS) return;
    this.contextAsking = true;
    this.post({ type: 'contextUsage', state: 'loading' });
    /* An answer that does not come in contextAskMs fails, and frees the next ask: one that never comes (a request left
       in a conversation host that handed over, or a host that does not answer) would otherwise hold every later one. */
    let timer = null;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no answer came in ${Math.round(this.contextAskMs / 1000)} seconds`)), this.contextAskMs);
      if (timer && typeof timer.unref === 'function') timer.unref();
    });
    Promise.race([Promise.resolve().then(() => this.conversation.contextUsage({ estimate: true })), late]).then((u) => {
      clearTimeout(timer);
      this.contextAsking = false;
      const ev = contextEventOf(u);
      if (ev && !this.disposed) this.dispatch(ev);
      /* The size the answer leaves, which its own count sets in the view. */
      this.contextAnswered = { size: this.state.contextUsed || 0, at: this.now(), compaction, model };
      if (this.disposed) return;
      /* An agent that keeps no account of what fills its window (OpenCode) answers with nothing: that is not a failure, and
         the box over the ring and the dialog show the totals they have, as the Claude Code panel shows its two lines. */
      this.post({ type: 'contextUsage', state: ev ? 'done' : 'none' });
    }, (err) => {
      clearTimeout(timer);
      this.contextAsking = false;
      if (!this.disposed) this.post({ type: 'contextUsage', state: 'failed', reason: String((err && err.message) || err || 'no answer came').slice(0, 300) });
    });
  }

  /* Whether the page draws a reply's images: it can read them, and agentTower.chat.replyImages is on. */
  drawsImages() {
    if (!this.loadImage) return false;
    try { return !this.replyImagesOn || this.replyImagesOn() !== false; } catch (_) { return true; }
  }

  /* Whether the conversation's agent takes the IDE context, and the toggle every page shares is on. */
  ideContextShown() {
    return !!this.ideContext && this.read('attachments', {}).ideContext === true;
  }
  ideContextOn() {
    if (!this.ideContextShown()) return false;
    try { return this.ideContext.on() !== false; } catch (_) { return false; }
  }
  postIdeContext() {
    const shown = this.ideContextShown();
    this.post({ type: 'ideContext', shown, on: shown && this.ideContextOn() });
  }
  /* The IDE context for a message, '' when the toggle is off or there is nothing to say. */
  ideContextText() {
    if (!this.ideContextOn()) return '';
    try { return String(this.ideContext.text((this.conversation && this.conversation.cwd) || '') || ''); } catch (_) { return ''; }
  }

  /* Whether the conversation's agent takes words with a denial (DENY_MESSAGE_ENGINES). */
  denyMessages() {
    return !!this.conversation && DENY_MESSAGE_ENGINES.has(this.conversation.engine);
  }

  /* Writes `text` to the clipboard and tells the page whether it could (fromPage 'copy' and 'copyCwd'). */
  copyAnswered(text, tag) {
    Promise.resolve().then(() => this.vscode.env.clipboard.writeText(text))
      .then(() => this.post({ type: 'copied', tag, ok: true }),
        (e) => this.post({ type: 'copied', tag, ok: false, error: String((e && e.message) || e).slice(0, 300) }));
  }
  /* Compacts the conversation now, for a click on the page's context ring. It is no message: nothing leaves the box and
     nothing is queued. While one request is out a second click asks nothing; the agent's refusal, such as Codex's while
     a turn runs, is shown under the box. */
  compactNow() {
    if (typeof this.conversation.compact !== 'function' || this.compacting) return;
    this.compacting = true;
    Promise.resolve().then(() => this.conversation.compact())
      .catch((err) => this.post({ type: 'note', text: (err && err.message) || String(err) }))
      .then(() => { this.compacting = false; });
  }

  /* Lists the models again, as is done after a provider is connected; the page then shows the new list. */
  reloadModels() {
    if (this.disposed) return;
    this.models = null;
    this.modelsError = '';
    if (this.ready) this.loadModels();
  }

  postSound() {
    let on = false;
    try { on = this.sound ? this.sound.on() === true : false; } catch (_) { on = false; }
    this.post({ type: 'sound', shown: !!this.sound, on });
  }

  /* VS Code's chat fonts once one of them changed (chat-fonts.js): the page puts them in place of the ones it has, and
     so does the plan's tab of a Claude Code or OpenCode page (src/host/plan-preview.js fonts). */
  postFonts() {
    this.post(chatFonts.message(chatFonts.read(this.vscode)));
    if (this.planPreview) this.planPreview.fonts();
  }

  /* Finds the user message `itemId` and its 0-based position among the user's messages, or returns null. A hidden row
     (a message that did not go, view-model ui.unsent) is not one of them. */
  userItem(itemId) {
    let ordinal = -1;
    for (const it of this.state.items) {
      if (it.kind !== 'user' || it.hidden === true) continue;
      ordinal += 1;
      if (it.id === itemId) return { item: it, ordinal };
    }
    return null;
  }

  /* What goes with a message automatically: selection.js context(), { selection, file }, or null. A file with no path on
     disk, an untitled document, goes on a Claude Code page alone, where the engine names it as the Claude Code panel
     does; OpenCode takes a file by its path. */
  editorContext() {
    let ctx = null;
    try { ctx = this.selection && typeof this.selection.context === 'function' ? this.selection.context() : null; } catch (_) { ctx = null; }
    if (!ctx) return null;
    const file = ctx.file && ((this.conversation && this.conversation.engine) === 'claude' || path.isAbsolute(String(ctx.file.path || ''))) ? ctx.file : null;
    return { selection: ctx.selection || null, file };
  }

  /* The selection the page's button adds, and what goes with a message automatically: { selection, file }
     (editorContext()). */
  postSelection() {
    let label = '';
    try { const d = this.selection && this.selection.describe(); label = d && d.label ? String(d.label) : ''; } catch (_) { /* none */ }
    const context = this.editorContext() || { selection: null, file: null };
    /* A selection's lines too, which the page counts as the Claude Code panel's new look does ("3 lines selected"). */
    const pick = (x) => (x ? { path: String(x.path), name: String(x.name), label: String(x.label), key: String(x.key),
      ...(Number(x.startLine) > 0 ? { startLine: Number(x.startLine), endLine: Math.max(Number(x.startLine), Number(x.endLine) || 0) } : {}) } : null);
    this.post({ type: 'selection', label, context: { selection: pick(context.selection), file: pick(context.file) } });
  }

  /* Posts the conversations a reply may link to, with this one as `self` so the page can leave it out: under the source
     that lists it, a Claude Code, Codex or Antigravity conversation's own (src/agent-host/module-api.js sourceIdOf), as
     the list names it. */
  postConversations() {
    if (!this.links) return;
    let got = null;
    try { got = this.links.current(); } catch (_) { got = null; }
    const id = typeof this.conversation.id === 'string' ? this.conversation.id : '';
    const engine = this.conversation.engine;
    let sourceId = '';
    try { sourceId = engine === 'opencode' ? '' : require('../../../src/agent-host/module-api').sourceIdOf(engine); } catch (_) { sourceId = ''; }
    this.post({ type: 'conversations', rev: got && Number(got.rev) || 0, list: got && Array.isArray(got.list) ? got.list : [],
      self: { sourceId: sourceId || ownId.current(), sessionId: id } });
  }

  /* The page's change of its view numbered `seq` taken, once it is kept: the views this panel sends from then on say so. */
  tookView(seq) {
    const n = Number(seq);
    if (Number.isInteger(n) && n > this.viewSeq) this.viewSeq = n;
  }

  postView() {
    let focus = false;
    let pin = true;
    let sub = null;
    const viewOf = this.conversation && typeof this.conversation.id === 'string' ? this.conversation.id : '';
    try {
      focus = this.view ? this.view.focus(viewOf) === true : false;
      pin = this.view && typeof this.view.pin === 'function' ? this.view.pin() !== false : true;
      if (this.view && typeof this.view.sub === 'function') sub = String(this.view.sub(viewOf) || 'all');
    } catch (_) { /* the defaults */ }
    /* Whether the page shows the agent map view: as the conversation keeps it, or as this page last showed it where no
       record keeps it. */
    let map = this.mapViewOn;
    try { if (this.view && typeof this.view.map === 'function') map = this.view.map(viewOf) === true; } catch (_) { map = this.mapViewOn; }
    let mapMode = this.mapModeNow === 'table' ? 'table' : 'graph';
    try { if (this.view && typeof this.view.mapMode === 'function') mapMode = this.view.mapMode(viewOf) === 'table' ? 'table' : 'graph'; } catch (_) { /* as this page last showed it */ }
    this.post({ type: 'view', focus, pin, toggle: !!(this.view && typeof this.view.setFocus === 'function'), map, mapMode, ...(sub ? { sub } : {}), seq: this.viewSeq });
    let color = '';
    try { color = this.view && typeof this.view.userColor === 'function' ? ownColor(this.view.userColor()) : ''; } catch (_) { color = ''; }
    this.post({ type: 'userColor', color });
    /* How wide messages and the message box can get (view.width(), agentTower.chat.transcriptWidth; 100000 is full). */
    if (this.view && typeof this.view.width === 'function') {
      let px = 1280;
      try { px = [768, 960, 1280, 100000].includes(this.view.width()) ? this.view.width() : 1280; } catch (_) { px = 1280; }
      this.post({ type: 'width', px });
    }
    /* The parts of the page its settings turn off (view.partsOff(engine), chat/index.js PAGE_PARTS), for its agent. */
    let off = [];
    try { off = this.view && typeof this.view.partsOff === 'function' ? this.view.partsOff(this.conversation && this.conversation.engine) : []; } catch (_) { off = []; }
    this.post({ type: 'parts', off: (Array.isArray(off) ? off : []).filter((k) => typeof k === 'string' && /^[A-Za-z]{1,40}$/.test(k)) });
    /* The conversation, for what the page's right-click menu does on it (chat/index.js). */
    this.post({ type: 'menuOf', id: this.conversation && typeof this.conversation.id === 'string' ? this.conversation.id : '' });
    /* The words the working line starts with (view.workingVerbs(engine), chat/src/host/working-verbs.js). */
    if (this.view && typeof this.view.workingVerbs === 'function') {
      let verbs = [];
      try { verbs = this.view.workingVerbs(this.conversation && this.conversation.engine); } catch (_) { verbs = []; }
      /* The words listed, apart, and their mode: a Claude Code page adds them to Claude Code's own words in 'append'. */
      let listed = null;
      try { listed = typeof this.view.workingList === 'function' ? this.view.workingList(this.conversation && this.conversation.engine) : null; } catch (_) { listed = null; }
      const words = (list) => (Array.isArray(list) ? list : []).filter((w) => typeof w === 'string' && w).slice(0, 100);
      const own = listed && (listed.mode === 'append' || listed.mode === 'replace') ? { mode: listed.mode, listed: words(listed.verbs) } : null;
      this.post({ type: 'verbs', verbs: words(verbs), ...(own && own.listed.length ? own : {}) });
    }
  }

  /* Folders a relative path in a reply is resolved against: the workspace folders and the conversation's own folder. */
  fileRoots() {
    const out = [];
    for (const f of (this.vscode.workspace && this.vscode.workspace.workspaceFolders) || []) if (f && f.uri && f.uri.scheme === 'file') out.push(f.uri.fsPath);
    const cwd = this.conversation && typeof this.conversation.cwd === 'string' ? this.conversation.cwd : '';
    if (cwd && path.isAbsolute(cwd) && !out.includes(cwd)) out.push(cwd);
    return out;
  }

  /* The absolute path of the file `ref` names, or ''. */
  async resolveFile(ref, fresh) {
    const roots = this.fileRoots();
    const key = `${roots.join('\0')}\0${ref}`;
    const now = Date.now();
    const got = FILE_CACHE.get(key);
    if (!fresh && got && now - got.at < (got.file ? FILE_OK_MS : FILE_MISS_MS)) return got.file;
    const file = await findFile(ref, roots);
    FILE_CACHE.delete(key);
    FILE_CACHE.set(key, { file, at: now });
    while (FILE_CACHE.size > 2000) FILE_CACHE.delete(FILE_CACHE.keys().next().value);
    return file;
  }

  checkPaths(list, fresh) {
    const refs = [...new Set((Array.isArray(list) ? list : []).map(fileRef).filter(Boolean))].slice(0, MAX_PATHS);
    if (!refs.length) return Promise.resolve();
    const again = new Set(Array.isArray(fresh) ? fresh : []);
    return Promise.all(refs.map((r) => this.resolveFile(r, again.has(r)).then((file) => ({ path: r, ok: !!file }), () => ({ path: r, ok: false }))))
      .then((results) => this.post({ type: 'paths', results }));
  }

  /* Reveal in Explorer View from the page's right-click menu on a link to a file; whether the Explorer shows it. A file
     not there is said so as the Claude Code panel says it when it reveals one (claude-missing-file.js). */
  async revealFile(ref) {
    const file = fileRef(ref) ? await this.resolveFile(fileRef(ref), true) : '';
    if (!file) {
      Promise.resolve(noticeTime.warning(this.vscode, missingFile.notFoundWords(ref || ''))).catch(() => {});
      return false;
    }
    await this.vscode.commands.executeCommand('revealInExplorer', this.vscode.Uri.file(file));
    return true;
  }

  /* Quote Reply Text from the page's right-click menu: the words go into the message box as a quote. */
  quote(text) {
    if (typeof text === 'string' && text.trim()) this.post({ type: 'quote', text: text.slice(0, 20000) });
  }

  /* The prompt suggestion the page shows, '' for none. */
  suggest(text) {
    const t = String(text || '').slice(0, 2000);
    if (t === (this.suggestion || '')) return;
    this.suggestion = t;
    if (this.ready) this.post({ type: 'suggestion', text: t });
  }

  /* Claude Code makes no prompt suggestions while its tab cannot be seen, as its panel has it (pauseSuggestions):
     told when that changes, and with `again` when agentTower.chat.promptSuggestions changed, which the program reads
     then. */
  pauseSuggestions(again) {
    if (this.disposed || typeof this.conversation.pauseSuggestions !== 'function') return;
    const paused = !this.panel.visible;
    if (!again && this.suggestionsPaused === paused) return;
    this.suggestionsPaused = paused;
    try { this.conversation.pauseSuggestions(paused); } catch (_) { /* the program keeps making them */ }
  }

  /* Ask Side Question About Reply Text: the side question box opens with `text` quoted in it. */
  askAbout(text) {
    if (typeof text === 'string' && text.trim()) this.post({ type: 'askAbout', text: text.slice(0, 20000) });
  }

  /* `searchText`, from an Edit's row on a Claude Code page, is selected where the file holds it (claude-edit-search.js);
     `end`, from a Read's row there, is the last line of those from `line` selected. A Claude Code page's file opens in
     the group Claude Code's panel picks (claude-open-column.js), any other page's beside the conversation. */
  async openFile(ref, line, col, searchText = '', end = 0) {
    if (this.conversation && this.conversation.engine === 'codex') return codexFiles.openFile(this, ref, line, col);
    const file = ref ? await this.resolveFile(ref, true) : '';
    /* A file not there, also one a call waiting for its answer is to write, is said so as the Claude Code panel says it
       (claude-missing-file.js). */
    if (!file) {
      this.post({ type: 'paths', results: [{ path: ref, ok: false }] });
      Promise.resolve(noticeTime.warning(this.vscode, missingFile.notFoundWords(ref || ''))).catch(() => {});
      return;
    }
    const { Uri, Range, ViewColumn, commands } = this.vscode;
    const options = { preview: true };
    if (this.state.engine === 'claude') {
      const column = claudeOpenColumn.openColumn(this.vscode, this.chatTab(), Uri.file(file), { lock: this.groupOptions().lock, last: diffGroup.lastEditorColumn() });
      if (column !== undefined) options.viewColumn = column;
    } else if (ViewColumn) options.viewColumn = ViewColumn.Beside;
    if (searchText) return editSearch.openAt(this.vscode, Uri.file(file), options, searchText, () => commands.executeCommand('vscode.open', Uri.file(file), options));
    if (line > 0 && typeof Range === 'function') {
      const c = col > 0 ? col - 1 : 0;
      options.selection = end >= line ? new Range(line - 1, 0, end, 0) : new Range(line - 1, c, line - 1, c);
    }
    await commands.executeCommand('vscode.open', Uri.file(file), options);
  }

  /* A subagent's transcript, which the agent map's Open transcript opens beside the chat. The engine names the file
     when the subagent starts, a moment before its program writes it. It is no file the user picked, so it does not go
     with the next message as the editor's file (src/host/selection.js aside). */
  async openTranscript(file) {
    if (!file || !path.isAbsolute(file)) return;
    let there = false;
    try { there = fs.statSync(file).isFile(); } catch (_) { there = false; }
    if (!there) { this.post({ type: 'note', text: "This subagent's transcript is not written yet. Try again in a moment." }); return; }
    const { Uri, ViewColumn, commands } = this.vscode;
    if (this.selection && typeof this.selection.aside === 'function') this.selection.aside(Uri.file(file).fsPath);
    await commands.executeCommand('vscode.open', Uri.file(file), { preview: true, ...(ViewColumn ? { viewColumn: ViewColumn.Beside } : {}) });
  }

  postPlanBar() {
    let summary = null;
    try { summary = this.planBar ? this.planBar.summary() || null : null; } catch (_) { summary = null; }
    this.post({ type: 'planBar', summary });
  }

  /* Builds send()'s `extra` (contracts.js) from the page's images, PDF and text files, @-files and selections, dropping
     malformed and duplicate entries and anything over the limits. */
  extraOf(msg) {
    const images = (Array.isArray(msg.images) ? msg.images : []).filter((i) => i && typeof i.data === 'string' && /^image\/[\w.+-]+$/.test(String(i.mediaType || ''))
      && Math.floor(i.data.length * 3 / 4) <= MAX_IMAGE_BYTES).slice(0, MAX_IMAGES).map((i) => ({ mediaType: i.mediaType, data: i.data, name: String(i.name || 'image') }));
    const documents = documentsOf(msg.documents, this.read('attachments', {}));
    const files = [];
    for (const f of Array.isArray(msg.files) ? msg.files : []) {
      if (f && typeof f.path === 'string' && path.isAbsolute(f.path) && !files.some((x) => x.path === f.path && x.text === undefined)) {
        /* A folder is named as one: OpenCode lists a link of this type, Claude Code and Codex read the path. */
        let dir = false;
        try { dir = fs.statSync(f.path).isDirectory(); } catch (_) { dir = false; }
        files.push({ path: f.path, name: String(f.name || path.basename(f.path)), ...(dir ? { mimeType: FOLDER_TYPE } : {}) });
      }
    }
    for (const f of Array.isArray(msg.selections) ? msg.selections : []) {
      if (f && typeof f.path === 'string' && path.isAbsolute(f.path) && typeof f.text === 'string') {
        files.push({ path: f.path, name: String(f.name || path.basename(f.path)), text: f.text, startLine: Number(f.startLine) || 0, endLine: Number(f.endLine) || 0 });
      }
    }
    for (const f of Array.isArray(msg.ranges) ? msg.ranges : []) {
      if (!f || typeof f.path !== 'string' || !path.isAbsolute(f.path) || !(Number(f.startLine) > 0) || !this.readRange) continue;
      const from = Math.floor(Number(f.startLine));
      const to = Math.max(from, Math.floor(Number(f.endLine) || from));
      if (files.some((x) => x.path === f.path && x.startLine === from && x.endLine === to)) continue;
      let text = null;
      try { text = this.readRange(f.path, from, to); } catch (_) { text = null; }
      if (typeof text === 'string') files.push({ path: f.path, name: String(f.name || path.basename(f.path)), text, startLine: from, endLine: to });
      else if (!files.some((x) => x.path === f.path && x.text === undefined)) files.push({ path: f.path, name: String(f.name || path.basename(f.path)) });
    }
    this.addContext(msg.context, files);
    const out = {};
    if (images.length) out.images = images;
    if (documents.length) out.documents = documents;
    if (files.length) out.files = files.slice(0, MAX_FILES);
    const mentions = this.codexComposer ? codexMentions(msg.mentions) : [];
    if (mentions.length) out.mentions = mentions;
    return out;
  }

  /* The editor item ({ kind, key }) the page showed as going with the message, if the editor still has it, marked
     `opened`: it goes by itself, not added by the user, and the engine says so to the agent its own way. */
  addContext(want, files) {
    if (!want || typeof want.key !== 'string' || !this.selection) return;
    const ctx = this.editorContext();
    if (!ctx) return;
    if (want.kind === 'selection' && ctx.selection && ctx.selection.key === want.key) {
      let item = null;
      try { item = this.selection.current(); } catch (_) { item = null; }
      if (item && !files.some((x) => x.path === item.path && x.startLine === item.startLine && x.endLine === item.endLine && x.text !== undefined)) {
        files.push({ path: item.path, name: item.name, text: item.text, startLine: item.startLine, endLine: item.endLine, opened: true });
      }
    } else if (want.kind === 'file' && ctx.file && ctx.file.key === want.key && !files.some((x) => x.path === ctx.file.path && x.text === undefined)) {
      files.push({ path: ctx.file.path, name: ctx.file.name, opened: true });
    }
  }

  answerQuestion(msg) {
    const requestId = String(msg.requestId || '');
    const item = [...this.state.items].reverse().find((it) => it.kind === 'question' && it.requestId === requestId);
    if (!item || item.decision || typeof this.conversation.respondQuestion !== 'function') return;
    /* Decline says no to what the question asks, as Deny on a question that asks to approve a tool's call; cancel lets
       the question go unanswered. */
    let answer = { action: msg.action === 'decline' ? 'decline' : 'cancel' };
    if (msg.action === 'accept') {
      /* A Codex form says what is wrong in the words of Codex's own. */
      const { content, errors } = vm.formContent(item.fields, msg.values, { codex: !!this.conversation && this.conversation.engine === 'codex' });
      /* The second answer ("Yes, and don't ask again") of a question that offers one (`grant`) sends the answers given
         so far, as Claude Code's card does, and `destination`, where to keep the grant, when the page names one of
         GRANT_PLACES. */
      const always = msg.always === true && !!item.grant;
      if (errors.length && !always) { this.post({ type: 'questionErrors', requestId, errors }); return; }
      const destination = always && typeof msg.destination === 'string' && GRANT_PLACES.includes(msg.destination) ? msg.destination : '';
      answer = { action: 'accept', content, ...(always ? { always: true, ...(destination ? { destination } : {}) } : {}) };
    }
    Promise.resolve().then(() => this.conversation.respondQuestion(requestId, answer)).then((ok) => {
      if (ok === false) this.post({ type: 'questionErrors', requestId, errors: ['The question is no longer open.'] });
      else if (answer.content) this.dispatch({ type: 'ui.questionAnswer', requestId, content: answer.content });
    }, (err) => this.showError(err));
  }

  loadModels() {
    if (this.loadingModels) return this.loadingModels;
    this.loadingModels = Promise.resolve()
      .then(() => this.listModels())
      .then(async (list) => {
        this.models = Array.isArray(list) ? list : [];
        /* The agents' lists come together, one that could not list giving none: its engine says why (modelsError). */
        let failed = '';
        try { failed = this.modelsErrorOf ? String((await this.modelsErrorOf()) || '') : ''; } catch (_) { failed = ''; }
        this.modelsError = failed;
      }, (err) => {
        this.models = null;
        this.modelsError = (err && err.message) || String(err);
      })
      .then(() => {
        this.loadingModels = null;
        this.windowFromList();
        this.postModels();
      });
    return this.loadingModels;
  }

  /* The window the model list now gives the conversation's model, where the view has none from the agent's usage for
     it: one the engine learned since the page was given the model (a Claude Code program's get_usage answer as it
     starts, src/engines/claude/index.js windowsLearned). */
  windowFromList() {
    const m = this.state.model;
    if (this.disposed || !m || !m.id || m.windowFromUsage) return;
    const row = (this.models || []).find((x) => x && x.id === m.id);
    const w = row && Number(row.contextWindow) > 0 ? Number(row.contextWindow) : 0;
    if (w && w !== m.contextWindow) this.dispatch({ type: 'ui.model', model: { id: m.id, name: m.name || row.name || m.id, vendor: m.vendor || row.vendor || '', contextWindow: w } });
  }

  postModels() {
    const current = this.state.model ? this.state.model.id : '';
    let shown = this.models || [];
    try { if (this.visibleModels) shown = this.visibleModels(shown, current); } catch (_) { /* all of them */ }
    /* The model a Claude Code conversation's list checks, Default while none is picked or named in its settings
       (src/engines/claude/conversation.js modelSelection, media/composer.js claudeCurrent). */
    let selection = '';
    try { selection = typeof this.conversation.modelSelection === 'function' ? String(this.conversation.modelSelection() || '') : ''; } catch (_) { selection = ''; }
    /* While a model picked in the page is being set, the conversation still reports the earlier model; the list marks
       the pick as chosen meanwhile (setModel). */
    if (this.pickingModel && (this.conversation.engine || '') === 'claude') selection = this.pickingModel;
    /* A Claude Code conversation's list also holds the models its program says the account cannot use, which its menu
       draws locked, and names the model its settings choose, whose row its menu keeps out of the More models fold
       (src/engines/claude/index.js unavailableModels, conversation.js savedModel). */
    let locked = [];
    let saved = '';
    if ((this.conversation.engine || '') === 'claude') {
      try { locked = typeof this.conversation.unavailableModels === 'function' ? this.conversation.unavailableModels() : []; } catch (_) { locked = []; }
      try { saved = typeof this.conversation.savedModel === 'function' ? String(this.conversation.savedModel() || '') : ''; } catch (_) { saved = ''; }
    }
    let lockedRows = (Array.isArray(locked) ? locked : []).filter((m) => m && typeof m.id === 'string' && !shown.some((x) => x && x.id === m.id))
      .map((m) => ({ ...m, unavailable: true }));
    /* The row of the conversation's choice, added to the list once the program's list no longer has it: after the
       models on offer or, where it was locked, after the locked ones, as Claude Code's panel keeps it
       (host/claude-own-model-row.js). It is remembered while the choice is held on a running program (pickHeldBy), for
       the account the list is for (src/engines/claude/index.js listedFor). */
    this.ownRowShown = null;
    if ((this.conversation.engine || '') === 'claude') {
      let heldBy = '';
      try { heldBy = typeof this.conversation.pickHeldBy === 'function' ? String(this.conversation.pickHeldBy() || '') : ''; } catch (_) { heldBy = ''; }
      const offered = shown.filter((m) => m && typeof m.id === 'string' && m.id.startsWith('claude/'));
      const from = offered.find((m) => typeof m.listedFor === 'string');
      const own = ownModelRow.keep(this.claudeOwnRow || null, { offered, locked: lockedRows, selection, heldBy, account: from ? from.listedFor : '' });
      this.claudeOwnRow = own.kept;
      if (own.add && own.add.locked) lockedRows = [...lockedRows, { ...own.add.row, unavailable: true }];
      else if (own.add) shown = [...shown, own.add.row];
      if (own.add) this.ownRowShown = own.add.locked ? { ...own.add.row, unavailable: true } : own.add.row;
    }
    this.post({ type: 'models', models: [...shown, ...lockedRows].map(modelForPage), current, ...(selection ? { selection } : {}), ...(saved ? { saved } : {}), error: this.modelsError });
    this.pickResolves(selection);
  }

  /* The view's `ui.pick` for a Claude Code conversation: the model its pick (`selection`, Default when none) resolves to
     in the program's list, found as Claude Code's panel finds the pick's row, by its value as it is and without the
     [1m] mark, else by the model a row resolves to; '' when the list has no row for it. */
  pickResolves(selection) {
    if ((this.conversation.engine || '') !== 'claude' || !Array.isArray(this.models)) return;
    const value = String(selection || 'default').replace(/^claude\//, '');
    const bare = value.replace(/\[1m\]$/i, '');
    const rows = [...this.models, ...(this.ownRowShown ? [this.ownRowShown] : [])].filter((m) => m && typeof m.id === 'string' && m.id.startsWith('claude/'));
    const own = (m) => m.id.slice('claude/'.length);
    const row = rows.find((m) => own(m) === value) || rows.find((m) => own(m) === bare)
      || rows.find((m) => m.resolvedModel === value || m.resolvedModel === bare);
    const to = row && typeof row.resolvedModel === 'string' ? row.resolvedModel : '';
    if (to !== (this.state.pickResolved || '')) this.dispatch({ type: 'ui.pick', resolvedModel: to });
  }

  /* Whether `msg` came from a page of this panel's: one that names no page, one with this panel's pageId, or, while the
     page taken over has not said it has that id, any (constructor, `adopting`). Another id is that of a page another
     panel built in the same webview, which is still on the screen while this panel's page loads. */
  ownsMessage(msg) {
    const id = msg && typeof msg.pageId === 'string' ? msg.pageId : '';
    return !id || id === this.pageId || this.adopting === true;
  }

  /* A message from the webview, which goes on to onMessage when it is this panel's page's. When the panel takes a
     message up again itself (a send once the folder's trust was asked, one sent again), it calls onMessage directly,
     and the message is not judged a second time. */
  onPageMessage(msg) {
    if (!msg || this.disposed || !this.ownsMessage(msg)) return;
    if (this.adopting && msg.pageId === this.pageId) this.adopting = false;
    /* A message sent from the page's box is taken: the page keeps its words in the box until it hears so, with the id
       it gave the message (media/chat.js sendTaken), so that one no panel takes stays there. One the page sent again
       under that id, as after it waited too long for this answer, is answered again and not sent a second time. */
    if (msg.type === 'send' && typeof msg.sendId === 'string' && msg.sendId) {
      const id = msg.sendId.slice(0, 64);
      this.post({ type: 'sendTaken', id });
      if (this.sendsTaken.includes(id)) return;
      this.sendsTaken.push(id);
      if (this.sendsTaken.length > SENDS_KEPT) this.sendsTaken.shift();
    }
    this.onMessage(msg);
  }

  onMessage(msg) {
    if (!msg || typeof msg.type !== 'string' || this.disposed) return;
    if (this.onPage) { try { this.onPage(); } catch (_) { /* the caller's */ } }
    if (this.conversation && this.conversation.engine === 'codex' && codexFiles.onMessage(this, msg)) return;
    switch (msg.type) {
      case 'alive':
        break;
      case 'draftText': {
        const done = typeof msg.id === 'string' ? this.prefills.get(msg.id) : null;
        if (done) done(msg.text);
        break;
      }
      case 'keyTimes': {
        const done = typeof msg.id === 'string' && msg.id.startsWith('k') ? this.prefills.get(msg.id) : null;
        if (done) done(msg);
        break;
      }
      /* A key the page took longer than agentTower.chat.typingDelayLogAbove to show (media/key-times.js). */
      case 'slowKey': {
        const line = typingDelay.slowLine(msg, this.conversation && typeof this.conversation.id === 'string' ? this.conversation.id : '');
        if (line) this.logLine(line);
        break;
      }
      /* A click that opened or folded a fold of Focus view's (media/focus-folds.js toggled), which the Claude Code panel
         records as focus_fold_toggled: written to the log with its counts. */
      case 'focusFoldToggled': {
        const n = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
        const id = this.conversation && typeof this.conversation.id === 'string' ? this.conversation.id : '';
        this.logLine(`focus_fold_toggled${id ? ` of ${id}` : ''}: expanded=${msg.expanded === true} tool_call_count=${n(msg.tool_call_count)} hidden_step_count=${n(msg.hidden_step_count)} error_count=${n(msg.error_count)}`);
        break;
      }
      case 'fullAccessAnswer': {
        const done = typeof msg.id === 'string' && msg.id.startsWith('f') ? this.prefills.get(msg.id) : null;
        if (done) done(msg.ok === true);
        break;
      }
      case 'askAnswer': {
        const done = typeof msg.id === 'string' && msg.id.startsWith('a') ? this.prefills.get(msg.id) : null;
        if (done) done(typeof msg.pick === 'string' ? msg.pick : '');
        break;
      }
      case 'prefilled': {
        const done = typeof msg.id === 'string' ? this.prefills.get(msg.id) : null;
        if (done) done(msg.ok === true ? true : msg.noBox === true ? 'noBox' : false);
        break;
      }
      case 'messageDrafted': {
        const done = typeof msg.id === 'string' ? this.prefills.get(msg.id) : null;
        if (done) done(msg.ok === true ? 'drafted' : msg.busy === true ? 'busy' : false);
        break;
      }
      case 'draftKept':
        this.keptDraft = typeof msg.text === 'string' ? msg.text : '';
        if (this.keptDraft.trim()) this.startTyped();
        break;
      case 'viewsKept':
        this.pageViews = viewsCarry.clean(msg.views);
        break;
      case 'bookmarks':
        this.pageMarks = pageMarksOf(msg.ids);
        this.sentMarks = [];
        this.keepMarks();
        break;
      /* The row the page reads, '' at the log's end: the turns it is in are not put back (trimView). */
      case 'reading':
        this.readingId = typeof msg.id === 'string' && /^i\d{1,9}$/.test(msg.id) ? msg.id : '';
        break;
      /* The page's line "Older steps are not shown" pressed: the earliest steps left out come back (stepsBack). */
      case 'olderSteps':
        this.stepsBack();
        break;
      case 'scriptNotDelivered':
        this.rebuild.notDelivered(typeof msg.file === 'string' ? msg.file : '', Number.isFinite(msg.waited) ? msg.waited : 0);
        break;
      /* The page took the view its 'ready' asked for. */
      case 'viewTaken':
        this.rebuild.took(msg.asked);
        break;
      /* A row the page could not draw (media/chat.js tellBroke), which it shows as a card in its place: its kind, the
         error and where in the page's script it was thrown, on one line of the log. */
      case 'partBroke': {
        const line = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
        const kind = /^[\w-]{1,40}$/.test(line(msg.kind, 40)) ? line(msg.kind, 40) : '';
        /* In the package the page's scripts are one file; the place is named in the file it came from. */
        const at = this.pageBundled === true ? pageFiles.place(this.extensionUri && this.extensionUri.fsPath, line(msg.at, 120)) : line(msg.at, 120);
        const who = this.conversation && typeof this.conversation.id === 'string' && this.conversation.id ? ` of ${this.conversation.id}` : '';
        const row = kind ? `${/^[aeiou]/i.test(kind) ? 'an' : 'a'} ${kind} row` : 'a row';
        this.logLine(`the chat page${who} could not draw ${row}: ${line(msg.what, 300) || 'unknown error'}${at ? ` (${at})` : ''}`);
        break;
      }
      /* A sender the page drew first: it goes after the others, and the page gets the order as it is now. */
      case 'peerOrder':
        if (this.peerOrder && this.conversation && Array.isArray(msg.keys)) {
          let keys = [];
          try { keys = this.peerOrder.add(this.conversation.id, msg.keys.slice(0, 20)); } catch (_) { keys = []; }
          this.post({ type: 'peerOrder', keys, conversation: this.conversation.id });
        }
        break;
      case 'ready':
        this.ready = true;
        /* A page loaded again numbers its changes of its view from the start. */
        this.viewSeq = 0;
        this.pageMarks = pageMarksOf(msg.bookmarks);
        for (const wake of this.readyWaiters.slice()) wake(true);
        /* The page runs on the user's machine, so this is the user's time zone even over Remote-SSH. */
        if (this.onTimeZone && typeof msg.tz === 'string' && msg.tz.length <= 64 && /^[A-Za-z0-9_+\-/]+$/.test(msg.tz)) {
          try { this.onTimeZone(msg.tz); } catch (_) { /* the caller's */ }
        }
        {
          /* A page taken over (adoptsPage) may already show the first message, drawn as it sent by the page of the
             conversation that waited: the view goes to it as an update where the rows it reports are the view's first
             ones, so that the row it drew stays the row it shows; a reset would make every row anew. */
          const inPlace = this.adoptedPage && keptRows(msg.rows, this.state.items);
          this.adoptedPage = false;
          /* A reset goes with the number of the view, which a page the editor never shows does not take
             (src/ui/page-rebuild.js). An update in place goes to the page already shown, which says nothing of it. */
          this.sendReset(0, { inPlace, asked: inPlace ? 0 : this.rebuild.asked(msg.tellsTaken === true) });
        }
        /* The agent map view, when the page showed it before it was loaded again, or the dependency graph asked for it
           before the page was ready. */
        if (this.depGraph && typeof this.depGraph.takeMapWanted === 'function') {
          try { if (this.depGraph.takeMapWanted(this.ownSourceId(), this.ownConversationId()) === true) this.keepMapView(true); } catch (_) { /* not asked */ }
        }
        if (this.mapViewOn) this.post({ type: 'mapView', on: true });
        if (this.suggestion) this.post({ type: 'suggestion', text: this.suggestion });
        this.pauseSuggestions(false);
        for (const requestId of this.planNotes.keys()) this.postPlanNotes(requestId);
        this.postRecent();
        this.postWorktree();
        this.postTemporary();
        this.postReadOnly();
        this.postParent();
        this.postTrust();
        if (!this.waitsToStart()) this.startProgram();
        else this.askTrustAhead();
        if (this.conversation && this.conversation.historyFailed && this.reloadEvents) this.post({ type: 'historyFailed', failed: true, busy: this.reloadingHistory });
        break;
      /* Retry on the Couldn't load messages bar. */
      case 'reloadHistory':
        this.reloadHistory();
        break;
      /* The Review trust of the page's line about a folder that is not trusted: asked again. */
      case 'reviewTrust':
        this.afterTrust(this.folderTrusted({ review: true }));
        break;
      /* What the page's goal mode (or /goal with its words) sends: the conversation's goal, as Codex's own page sets it. */
      case 'setGoal':
        /* A conversation that stands by has no thread to set it on: the goal starts a conversation in its place. */
        if (this.standsBy() && msg.edit !== true) {
          const objective = typeof msg.objective === 'string' ? msg.objective.slice(0, 20000).trim() : '';
          if (objective) this.sendAnew(objective, {}, { goal: true });
          break;
        }
        this.setGoalFromPage(typeof msg.objective === 'string' ? msg.objective.slice(0, 20000) : '', { edit: msg.edit === true }).catch((err) => this.showError(err));
        break;
      /* Edit message on your latest message: Codex drops it and what came after, and sends it again with these words. */
      case 'editMessage':
        this.editMessage(String(msg.itemId || ''), typeof msg.text === 'string' ? msg.text.slice(0, 200000) : '');
        break;
      /* Another conversation of this window's, as the line a forked conversation starts with links it, or the review a
         detached /review started; it was started in this conversation's folder, which no list may have for it yet. */
      case 'openSibling': {
        const sessionId = String(msg.sessionId || '').slice(0, 200);
        if (!sessionId || !this.links) break;
        const cwd = (this.conversation && typeof this.conversation.cwd === 'string' && this.conversation.cwd) || '';
        Promise.resolve().then(() => this.links.open(ownId.current(), sessionId, { cwd })).catch((err) => this.showError(err));
        break;
      }
      /* The back arrow of a sub-agent's tab: its parent conversation, opened as a link to it would be. */
      /* Back on a sub-agent's page goes to the conversation that started it and closes this page, as Codex's does. */
      case 'openParent': {
        const p = this.parentOf();
        if (!p || !this.links) break;
        Promise.resolve().then(() => this.links.open(ownId.current(), p.id))
          .then((r) => { if ((r === 'here' || r === 'agentTower') && !this.disposed && this.panel && typeof this.panel.dispose === 'function') this.panel.dispose(); })
          .catch((err) => this.showError(err));
        break;
      }
      case 'retry':
        if (this.readOnly && this.readOnly.outside) {
          if (this.outsideRetry) Promise.resolve().then(() => this.outsideRetry()).catch((err) => this.showError(err));
          break;
        }
        if (this.readOnly && this.retryOpen) Promise.resolve().then(() => this.retryOpen()).catch((err) => this.showError(err));
        break;
      case 'openRecent': {
        const id = String(msg.id || '').slice(0, 200);
        if (id && this.openRecent) Promise.resolve().then(() => this.openRecent(id)).catch((err) => this.showError(err));
        break;
      }
      case 'send': {
        if (this.readOnly && !this.readOnly.live) break;
        const text = String(msg.text || '');
        /* In a folder Claude Code does not trust no session starts, as in Claude Code's panel: the message goes back to
           the box and the page's line says why. A folder this window's answer trusts is judged again first, which tells
           the engine again when its host restarted meanwhile. */
        if (this.trustGate && msg.trustChecked !== true && (this.trustState !== 'trusted' || this.trustRechecked())) {
          this.folderTrusted().then((ok) => {
            if (ok) return this.onMessage({ ...msg, trustChecked: true });
            this.post({ type: 'draft', text });
            return undefined;
          }).catch((err) => this.showError(err));
          break;
        }
        const extra = this.extraOf(msg);
        if (this.towerTip && typeof this.towerTip.noteSent === 'function') { try { this.towerTip.noteSent(); } catch (_) { /* the tip's record only */ } }
        /* The key that does the other one of the follow-up behaviour (agentTower.chat.codex.followUpQueueMode) for this
           message while a turn runs. */
        if (msg.reverse === true && this.state.status !== 'idle' && this.takesQueue()) extra.followUp = this.followUpMode() === 'steer' ? 'queue' : 'steer';
        /* Codex's queue paused after a stop: Codex's own page asks first whether the waiting messages go. */
        const q = this.state.agentQueue;
        if (q && q.paused && q.items.length && !msg.asked && this.takesQueue()) {
          this.askPausedSend().then((pick) => {
            if (pick === 'clear') return Promise.resolve(this.conversation.clearQueue()).then(() => this.onMessage({ ...msg, asked: true }));
            if (pick === 'send') return this.onMessage({ ...msg, asked: true });
            this.post({ type: 'draft', text });
            return undefined;
          }).catch((err) => this.showError(err));
          break;
        }
        const ide = msg[RESEND] ? msg[RESEND].ide : this.ideContextText();
        /* Without text, a message goes when the user attached something to it: images, PDF or text files, or a selection
           added with its button. The file or selection the editor offers on its own does not count. */
        const attached = (extra.images && extra.images.length) || (extra.documents && extra.documents.length) || (Array.isArray(msg.selections) && msg.selections.length);
        if (!text.trim() && !attached) break;
        /* One that stands by sends nothing: the message, with what goes with it, starts a conversation in its place. */
        if (this.standsBy()) { this.sendAnew(text, ide ? { ...extra, ideContext: ide } : extra); break; }
        /* A message sent takes the log to its end: the view's earliest turns may go before its row comes. */
        this.trimView();
        /* A Claude Code request waiting with no turn running leaves a message to go at once (view-model.js runs()). */
        const queued = vm.runs(this.state);
        if (queued) {
          /* Its row names what went with it until the agent gives it back, as the message it becomes shows it. */
          this.dispatch({ type: 'ui.queued', text, images: (extra.images || []).length, documents: (extra.documents || []).length, selections: Array.isArray(msg.selections) ? msg.selections.length : 0,
            attachments: vm.sentAttachments(extra) });
        } else {
          /* In the conversation at once (view-model ui.sending), until the agent gives it back. */
          this.dispatch({ type: 'ui.sending', text });
        }
        /* A turn that ended in error says so in the log alone, as the Claude Code panel does: the turn's error is the
           turn's last row there. A send a Codex conversation refuses with no turn of the log's (a sub-agent's, one
           closed) comes back as a turn that ended in error with no row for it, and that one is a notification. */
        const errorsBefore = this.errorEnds || 0;
        /* A message the conversation did not take, with nothing of it in the conversation since it was sent (it gave no
           userMessage and withdrew none), goes back to the page as not sent, as one the engine withdraws unsent does;
           without that its words would be gone from the box with nothing to say so. A Codex conversation keeps its own
           handling of a send it refuses. */
        const echoesBefore = this.echoes || 0;
        const notTaken = () => {
          if (this.disposed || this.conversation.engine === 'codex' || (this.echoes || 0) !== echoesBefore) return false;
          this.dispatch({ type: 'ui.unsent', text });
          this.giveBack(text, queued);
          return true;
        };
        /* A conversation of the conversation host (keepsSends) holds the message under its operation id from before the
           files are saved, so that a tab closed or a window reloaded meanwhile does not lose it, and runs the save
           (`before`) itself. */
        const op = crypto.randomBytes(8).toString('hex');
        const words = ide ? { ...extra, ideContext: ide } : extra;
        /* What went, should its turn end because the agent's program is not installed: Install under that error sends it
           again as it went (installAndResend). */
        const sent = { ...msg };
        delete sent[RESEND];
        this.lastSent = { msg: sent, ide, text };
        /* An answer the Answer view left in this box goes now: the record of answers hears so. */
        this.noteAnswerSent(text);
        const going = () => (this.conversation.keepsSends === true
          ? this.conversation.send(text, words, { op, before: () => this.saveFirst(op) })
          : this.saveFirst(op).then(() => (Object.keys(extra).length || ide ? this.conversation.send(text, words) : this.conversation.send(text))));
        Promise.resolve().then(going)
          .then((r) => {
            /* Refused for want of a folder: the page's dialog, with the words back in the box (src/host/send-blocked.js). */
            const blocked = sendBlocked.refusedOf(r);
            if (blocked) { this.dispatch({ type: 'ui.unsent', text }); this.post({ type: 'sendBlocked', ...blocked }); this.post({ type: 'draft', text }); this.dropAnswerSent(text); return; }
            if ((r === null || (r && r.type === 'turnEnd' && (r.reason === 'error' || r.reason === 'aborted'))) && notTaken()) return;
            if (r && r.type === 'turnEnd' && r.error && r.error.message && this.conversation.engine === 'codex' && (this.errorEnds || 0) === errorsBefore) this.showError(new Error(String(r.error.message)));
          })
          .catch((err) => {
            /* One that never reached the conversation host (src/agent-host/remote.js) comes back to the box, whatever
               the agent. */
            if (err && err.code === 'unsent' && !this.disposed) { this.dispatch({ type: 'ui.unsent', text }); this.giveBack(text, queued); } else notTaken();
            this.showError(err);
          });
        break;
      }
      /* A button of a held message: Remove from queue, Edit (its words go back into the message box) and Send now, as
         Claude Code's own page has them. */
      case 'heldAction':
        this.heldAction(String(msg.action || ''), String(msg.id || '').slice(0, 200)).catch((err) => this.showError(err));
        break;
      /* Switch now, on the line over held messages that wait for a stale program to stop (head().sendWait): the agent
         stops that program and a new one takes the messages. Where it does not (it has no process to switch from, it
         fails, as it may by throwing at once, or it cannot switch at all), the page is told (sendWaitSettled), so that
         the line, whose button the press turned off and which is drawn again only once the wait changes, offers it
         again. */
      case 'switchNow':
        if (typeof this.conversation.switchNow !== 'function') { this.post({ type: 'sendWaitSettled' }); break; }
        this.logLine(`${this.conversation.id}: the page asked for a new program now for the messages that wait`);
        new Promise((resolve) => resolve(this.conversation.switchNow())).then((done) => {
          if (done) return;
          this.post({ type: 'note', text: `${this.agentName()} has no process to switch from now; the messages go as soon as they can.` });
          this.post({ type: 'sendWaitSettled' });
        }).catch((err) => { this.showError(err); this.post({ type: 'sendWaitSettled' }); });
        break;
      /* Open here anyway, on that line while another process has a Claude Code conversation open (head().sendWait's
         openHere): the agent starts its program here anyway and the messages go, as Claude Code's panel does. Where
         it does not (no message waits, it fails, or the conversation is not Claude Code's), the page is told as for
         Switch now. */
      case 'openHereAnyway':
        if (!(this.conversation && this.conversation.engine === 'claude') || typeof this.conversation.openHereAnyway !== 'function') { this.post({ type: 'sendWaitSettled' }); break; }
        this.logLine(`${this.conversation.id}: the page chose Open here anyway for the messages that wait for another process`);
        new Promise((resolve) => resolve(this.conversation.openHereAnyway())).then((done) => { if (!done) this.post({ type: 'sendWaitSettled' }); })
          .catch((err) => { this.showError(err); this.post({ type: 'sendWaitSettled' }); });
        break;
      /* A button of a message in Codex's queue: Steer, Delete (its words come back to the message box), Edit message,
         Resume after a stop, and Turn off queueing, which sets agentTower.chat.codex.followUpQueueMode to steer. */
      case 'queueAction':
        this.queueAction(String(msg.action || ''), String(msg.id || '').slice(0, 200), Number(msg.to)).catch((err) => this.showError(err));
        break;
      case 'setIdeContext':
        if (this.ideContext && typeof this.ideContext.set === 'function') Promise.resolve().then(() => this.ideContext.set(msg.on === true)).catch(() => {});
        break;
      case 'implementPlan':
        this.implementPlan(typeof msg.plan === 'string' ? msg.plan.slice(0, MAX_IMPLEMENTED_PLAN) : '');
        break;
      case 'savePlan':
        this.savePlan(typeof msg.text === 'string' ? msg.text.slice(0, PLAN_MAX) : '').catch((err) => this.showError(err));
        break;
      case 'openPlan':
        codexTimeline.openPlan(this.vscode, msg.text).catch((err) => this.showError(err));
        break;
      /* A call's IN or OUT box, clicked where it shows only part of it: the whole text in an editor (src/host/open-content.js),
         under the title the Claude Code panel's new look gives it, "Bash input", "Bash output", "Web fetch output"
         (partTitle), in a tab labelled with the title alone, " (2)" after it while a tab of that label stays open
         (`named`). Every page names it so. */
      case 'openToolPart': {
        const item = this.state.items.find((it) => it.id === String(msg.itemId || '') && it.kind === 'tool');
        const engine = this.state.engine;
        /* `command`: a shell call's command alone, from its input, in a tab labelled Command, as the Claude Code panel's
           new look opens a folded command (media/claude-command-fold.js). */
        if (msg.part === 'command') {
          const command = item ? commandOfInput(item.input) : '';
          if (command) openContent(this.vscode, { title: 'command', text: command, wraps: true, named: true }).catch((err) => this.showError(err));
          break;
        }
        const part = msg.part === 'output' ? 'output' : 'input';
        /* The input of a call whose box shows its prompt alone, a Claude Code Agent's (media/claude-agent-prompt.js) or
           another page's subagent's: the prompt, titled "Agent prompt", as the panel opens an Agent's. */
        const prompt = item && part === 'input' ? promptOfCall(item, engine) : '';
        if (prompt) {
          openContent(this.vscode, { title: partTitle(item.name, 'prompt', engine), text: prompt, wraps: true, named: true }).catch((err) => this.showError(err));
          break;
        }
        const text = item ? String((part === 'input' ? item.input : item.result) || '') : '';
        /* `whole`: the words of a started Monitor's line ask for the call's input and what the program said, wrapped,
           as the Claude Code panel opens them (media/claude-monitor-started.js wholeText). */
        if (text && msg.whole === true && part === 'output') {
          openContent(this.vscode, { title: partTitle(item.name, 'output', engine), text: monitorStarted.wholeText(item.input, item.result), wraps: true,
            named: true }).catch((err) => this.showError(err));
          break;
        }
        if (text) openContent(this.vscode, { title: partTitle(item.name, part, engine), text, wraps: partWraps({ tool: item.name, part, text }), named: true }).catch((err) => this.showError(err));
        break;
      }
      /* A text an editor command attached, clicked on its card above the message box: the text in an editor of its own,
         titled Attachment, as Claude Code's panel opens it (src/host/open-content.js). */
      case 'openAttachment':
        if (typeof msg.text === 'string' && msg.text) openContent(this.vscode, { title: 'Attachment', text: msg.text, named: true }).catch((err) => this.showError(err));
        break;
      /* Open in editor over a Claude Code request card's cut lines: the call's own change as the page gives it, in a
         read-only editor beside the conversation titled Proposed change, as the Claude Code panel opens it in VS Code
         (media/claude-box-cap.js proposedText). */
      case 'openProposedChange': {
        const text = typeof msg.text === 'string' ? msg.text : '';
        if (text) this.openProposedChange(text).catch((err) => this.showError(err));
        break;
      }
      /* A Pasted text card in the message box, clicked: its words in an editor, named Attachment as Claude Code's panel
         names them (src/host/open-content.js). */
      case 'openPasted': {
        const text = typeof msg.text === 'string' ? msg.text : '';
        if (text.trim()) openContent(this.vscode, { title: 'Attachment', text, named: true }).catch((err) => this.showError(err));
        break;
      }
      /* A web fetch's Fetched: the page it got, as its address, a blank line and the text, wrapped in a read-only
         editor of its own, as the Claude Code panel opens a fetch's output: "Web fetch output" on a Claude Code page. */
      case 'openFetched': {
        const item = this.state.items.find((it) => it.id === String(msg.itemId || '') && it.kind === 'tool' && it.fetched === true);
        if (item) openContent(this.vscode, { title: partTitle(item.name || 'WebFetch', 'output', this.state.engine), text: fetchedText(item), wraps: true,
          named: true }).catch((err) => this.showError(err));
        break;
      }
      /* Editor problems' Found N new problems: the list, in an editor titled as the Claude Code panel titles it. */
      case 'openProblems': {
        const item = this.state.items.find((it) => it.id === String(msg.itemId || '') && it.kind === 'other' && it.otherKind === 'ideDiagnostics');
        if (!item || !item.text || !this.vscode.window || typeof this.vscode.window.showTextDocument !== 'function') break;
        const uri = this.vscode.Uri.from({ scheme: DIFF_SCHEME, path: `/${item.id}/${PROBLEMS_TITLE}` });
        putDiffDoc(uri, item.text);
        Promise.resolve(this.vscode.window.showTextDocument(uri, { preview: true })).catch((err) => this.showError(err));
        break;
      }
      case 'openChanges': {
        const item = this.state.items.find((it) => it.id === String(msg.itemId || '') && it.kind === 'other');
        if (item) codexTimeline.openChanges(this.vscode, { diff: item.text, cwd: (this.conversation && this.conversation.cwd) || '' }).catch((err) => this.showError(err));
        break;
      }
      case 'saveImage':
        this.saveImage(msg.dataUrl, msg.name).catch((err) => this.showError(err));
        break;
      case 'branch': {
        const item = this.branch && this.state.items.find((it) => it.id === String(msg.itemId || ''));
        if (!item || !item.turn) break;
        if (this.state.status !== 'idle') { this.showError(new Error('Stop the turn or wait for it to end before branching.')); break; }
        Promise.resolve().then(() => this.branch(item.turn)).catch((err) => this.showError(err));
        break;
      }
      case 'question':
        this.answerQuestion(msg);
        break;
      case 'loadEarlier':
        this.loadEarlier();
        break;
      case 'rewindOlder':
        this.olderPrompts(Number.isInteger(msg.seq) ? msg.seq : 0, msg.from || null);
        break;
      case 'rewind': {
        /* A message of the view's, or one the list of Rewind to before… read before it. */
        const found = this.rewind && (this.userItem(String(msg.itemId || '')) || this.olderUser(String(msg.itemId || '')));
        if (!found) break;
        const how = (msg.mode === 'code' || msg.mode === 'conversation') && this.rewindModes.includes(msg.mode) ? { mode: msg.mode } : undefined;
        /* Rewind code to here leaves the conversation as it is, so it is taken while a turn runs, as the Claude Code
           panel takes it; what takes the conversation back waits for the turn to end. */
        if (this.state.status !== 'idle' && !(how && how.mode === 'code' && this.busyRewinds())) { this.showError(new Error('Stop the turn or wait for it to end before rewinding.')); break; }
        Promise.resolve().then(() => this.rewind({ itemId: found.item.id, messageId: found.item.messageId || '', text: found.item.text, ordinal: found.ordinal }, how))
          .catch((err) => this.showError(err));
        break;
      }
      case 'info':
        if (!this.info) break;
        Promise.resolve().then(() => this.info()).then(
          (rows) => this.post({ type: 'info', rows: (Array.isArray(rows) ? rows : []).filter((r) => r && r.label).map((r) => ({ label: String(r.label), value: String(r.value == null ? '' : r.value) })) }),
          (err) => this.post({ type: 'info', rows: [], error: (err && err.message) || String(err) }));
        break;
      /* What fills the context window, for the box over the context ring when it opens. */
      case 'contextUsage':
        this.askContextUsage();
        break;
      /* A side question (media/side-question.js): one at a time, the one before withdrawn; its answer goes back with its
         id, whatever it is. */
      case 'sideQuestion': {
        if (typeof this.conversation.sideQuestion !== 'function') break;
        const id = String(msg.id || '').slice(0, 40);
        if (this.sideAsking) this.sideAsking.ctl.abort();
        const ctl = new AbortController();
        this.sideAsking = { id, ctl };
        const history = Array.isArray(msg.history) ? msg.history.slice(-50) : [];
        Promise.resolve().then(() => this.conversation.sideQuestion(String(msg.question || '').slice(0, 20000), { history, signal: ctl.signal }))
          .catch((e) => ({ error: (e && e.message) || String(e), code: 'failed' }))
          .then((r) => {
            if (this.sideAsking && this.sideAsking.ctl === ctl) this.sideAsking = null;
            if (!this.disposed) this.post({ type: 'sideAnswer', id, ...(r && typeof r === 'object' ? r : {}) });
          });
        break;
      }
      case 'cancelSideQuestion':
        if (this.sideAsking && this.sideAsking.id === String(msg.id || '')) this.sideAsking.ctl.abort();
        break;
      /* The work plan's line of the agent's information, for the box over the context ring: the rows' plan, which is not
         a row of the information box (src/host/info-rows.js engineRows), else a Work plan row among them. */
      case 'meterInfo':
        if (!this.info) break;
        Promise.resolve().then(() => this.info()).then(
          (rows) => {
            const row = (Array.isArray(rows) ? rows : []).find((r) => r && r.label === 'Work plan');
            const plan = rows && typeof rows.plan === 'string' && rows.plan ? rows.plan : row && row.value != null ? row.value : '';
            this.post({ type: 'meterInfo', plan: String(plan).slice(0, 400) });
          },
          () => this.post({ type: 'meterInfo', plan: '' }));
        break;
      case 'setSound':
        if (this.sound) Promise.resolve().then(() => this.sound.set(msg.on === true)).catch(() => {});
        break;
      case 'image': {
        const id = String(msg.id || '').slice(0, 40);
        const src = String(msg.src || '').slice(0, 4096);
        /* A picture you sent (`own`) is drawn whatever agentTower.chat.replyImages says, as the agents' own panels draw it;
           a Codex page reads it up to CODEX_MAX_BYTES. A reply's image is read up to MAX_BYTES on every page. */
        if (!id || !(msg.own === true ? !!this.loadImage : this.drawsImages())) break;
        const engine = (this.conversation && this.conversation.engine) || '';
        Promise.resolve().then(() => this.loadImage(src, msg.own === true && engine === 'codex' ? { maxBytes: CODEX_MAX_BYTES, engine } : { engine })).then(
          (r) => this.post(r && r.ok ? { type: 'image', id, ok: true, dataUrl: r.dataUrl } : { type: 'image', id, ok: false, reason: (r && r.reason) || 'The image could not be read.' }),
          (err) => this.post({ type: 'image', id, ok: false, reason: (err && err.message) || String(err) }));
        break;
      }
      case 'openConversation': {
        const sourceId = String(msg.sourceId || '').slice(0, 80);
        const sessionId = String(msg.sessionId || '').slice(0, 200);
        if (!this.links || !sourceId || !sessionId) break;
        Promise.resolve().then(() => this.links.open(sourceId, sessionId)).catch((err) => this.showError(err));
        break;
      }
      case 'engineRestartNow': {
        const engine = this.conversation && typeof this.conversation.engine === 'string' ? this.conversation.engine : '';
        if (!engine || !this.engineRestart || typeof this.engineRestart.now !== 'function') break;
        Promise.resolve().then(() => this.engineRestart.now(engine)).catch((err) => this.showError(err)).then(() => {
          this.engineRestartSent = '';
          this.postEngineRestart();
        });
        break;
      }
      case 'openSupervisor': {
        const sessionId = String(msg.sessionId || '').slice(0, 200);
        if (!sessionId || !this.supervisor || typeof this.supervisor.open !== 'function') break;
        const title = String(msg.title || '').slice(0, 200);
        /* The agent part of the supervisor's key on the message's first line. */
        const sourceId = /^[a-z0-9][a-z0-9-]{0,63}$/.test(String(msg.sourceId || '')) ? String(msg.sourceId) : '';
        const own = typeof this.conversation.id === 'string' ? this.conversation.id : '';
        const unknown = msg.from === 'planBar' ? PLAN_BAR_SUPERVISOR_UNKNOWN : SUPERVISOR_UNKNOWN;
        Promise.resolve().then(() => this.supervisor.open(sessionId, title, own, sourceId)).then((r) => {
          /* As information: the page cannot reach it, and nothing went wrong here. */
          if (r === 'nowhere') Promise.resolve(noticeTime.info(this.vscode, unknown)).catch(() => {});
        }, (err) => this.showError(err));
        break;
      }
      case 'checkPaths':
        this.checkPaths(msg.paths, msg.fresh).catch(() => {});
        break;
      case 'openFile': {
        const line = Math.floor(Number(msg.line)) || 0;
        const col = Math.floor(Number(msg.col)) || 0;
        if (msg.transcript === true) { this.openTranscript(String(msg.path || '')).catch((err) => this.showError(err)); break; }
        const end = this.state.engine === 'claude' ? Math.floor(Number(msg.end)) || 0 : 0;
        this.openFile(fileRef(msg.path), line, col, editSearch.searchTextOf(msg, this.conversation && this.conversation.engine), end).catch((err) => this.showError(err));
        break;
      }
      case 'setSubView':
        if (this.view && typeof this.view.setSub === 'function' && typeof msg.view === 'string') {
          const id = this.conversation && typeof this.conversation.id === 'string' ? this.conversation.id : '';
          Promise.resolve().then(() => { try { return this.view.setSub(msg.view, id, this); } finally { this.tookView(msg.seq); } }).catch((err) => this.showError(err));
        } else this.tookView(msg.seq);
        break;
      /* The page's agent map view turned on or off, which it shows again when it is loaded again. */
      case 'setMapView':
        this.keepMapView(msg.on === true);
        Promise.resolve().then(() => this.tookView(msg.seq));
        break;
      /* The view's picture or tables, which it shows again so when it is loaded again. */
      case 'setMapMode':
        if (msg.mode === 'graph' || msg.mode === 'table') this.keepMapMode(msg.mode);
        Promise.resolve().then(() => this.tookView(msg.seq));
        break;
      /* The view's Dependencies: the dependency graph tab, with this conversation's card selected, named as postLinks
         names it to core.depGraph; a conversation with no id yet opens the graph alone. */
      case 'openDependencyGraph': {
        const sessionId = this.ownConversationId();
        const args = sessionId ? [{ sourceId: this.ownSourceId(), sessionId }] : [];
        Promise.resolve().then(() => this.vscode.commands.executeCommand('agentTower.openDependencyGraph', ...args)).catch((err) => this.showError(err));
        break;
      }
      case 'setFocusView':
        if (this.view && typeof this.view.setFocus === 'function') {
          const id = this.conversation && typeof this.conversation.id === 'string' ? this.conversation.id : '';
          Promise.resolve().then(() => { try { return this.view.setFocus(msg.on === true, id, this); } finally { this.tookView(msg.seq); } }).catch((err) => this.showError(err));
        } else this.tookView(msg.seq);
        break;
      case 'background':
        Promise.resolve().then(() => (typeof this.conversation.checkBackground === 'function' ? this.conversation.checkBackground() : undefined)).catch(() => {});
        this.lookForDetached(0);
        break;
      case 'stopWork':
        this.stopEntry(String(msg.key || '').slice(0, 500));
        break;
      /* The end of a background command's output, from the file the agent map names for it (agent-map.js taskOutputOf). */
      case 'taskOutput':
        if (this.ready) this.post(agentMap.taskOutputOf(this.map, String(msg.key || '').slice(0, 500)));
        break;
      case 'mapAction':
        this.actOnMap(String(msg.key || '').slice(0, 500), String(msg.action || '').slice(0, 40));
        break;
      case 'setPermissionMode':
        this.setPermissionMode(String(msg.mode || ''));
        break;
      case 'forkFrom': {
        const found = this.forkFrom && this.userItem(String(msg.itemId || ''));
        if (!found) break;
        if (this.state.status !== 'idle' && !this.busyRewinds()) { this.showError(new Error('Stop the turn or wait for it to end before forking.')); break; }
        /* From a reply's Fork from here (`branch`), the copy before the next message of the user's, without it. */
        Promise.resolve().then(() => this.forkFrom({ itemId: found.item.id, messageId: found.item.messageId || '', text: found.item.text, ordinal: found.ordinal,
          ...(msg.branch === true ? { branch: true } : {}), ...(msg.code === true && this.rewindModes.includes('code') ? { code: true } : {}) }))
          .catch((err) => this.showError(err));
        break;
      }
      /* The branches /review can compare with, for its list under Review against a base branch. */
      case 'reviewBranches': {
        const seq = Number(msg.seq) || 0;
        branchesIn(this.conversation && this.conversation.cwd).then((branches) => this.post({ type: 'reviewBranches', seq, branches }), () => this.post({ type: 'reviewBranches', seq, branches: [], error: true }));
        break;
      }
      /* Review PR #N on a Claude Code conversation's empty page: the open pull request of its folder's branch, or null. */
      case 'claudeReviewOffer': {
        if (!(this.conversation && this.conversation.engine === 'claude')) break;
        const ws = (this.vscode && this.vscode.workspace) || {};
        const folders = (ws.workspaceFolders || []).filter((f) => f && f.uri && f.uri.scheme === 'file').map((f) => f.uri.fsPath);
        reviewOffers.ask({ cwd: this.conversation.cwd, trusted: ws.isTrusted !== false, folders })
          .then((number) => this.post({ type: 'claudeReviewOffer', number }), () => this.post({ type: 'claudeReviewOffer', number: null }));
        break;
      }
      case 'findFiles': {
        const seq = Number(msg.seq) || 0;
        const query = String(msg.query || '').slice(0, 200);
        if (!this.findFiles) { this.post({ type: 'files', seq, query, items: [] }); break; }
        /* A Claude Code or OpenCode page asks for the files in the order Claude Code's panel lists them. */
        const how = msg.order === 'claude' ? { order: 'claude' } : {};
        Promise.resolve().then(() => this.findFiles(query, how)).then(
          (items) => this.post({ type: 'files', seq, query, items: Array.isArray(items) ? items : [] }),
          (err) => this.post({ type: 'files', seq, query, items: [], error: (err && err.message) || String(err) }));
        break;
      }
      case 'openWorktree':
        if (this.worktree) Promise.resolve(this.vscode.commands.executeCommand('vscode.openFolder', this.vscode.Uri.file(this.worktree.dir), { forceNewWindow: true })).catch((err) => this.showError(err));
        break;
      case 'attachPick':
        this.pickAttachments().catch((err) => this.showError(err));
        break;
      case 'dropFiles': {
        /* At most MAX_FILES of a drop are looked at; the note says how many more were not (refsOfFiles `more`). */
        const given = [...new Set((Array.isArray(msg.paths) ? msg.paths : []).map(fileRef).filter((p) => p && path.isAbsolute(p)))];
        const paths = given.slice(0, MAX_FILES);
        if (!paths.length || !this.addFiles) break;
        const more = given.length - paths.length;
        Promise.resolve().then(() => this.addFiles(paths, more > 0 ? { more, max: MAX_FILES } : {})).then((r) => {
          if (r && Array.isArray(r.refs) && r.refs.length) this.compose({ refs: r.refs, dropped: true });
          if (r && typeof r.note === 'string' && r.note) this.post({ type: 'note', text: r.note });
        }).catch((err) => this.showError(err));
        break;
      }
      /* A drag of files VS Code took from the page because Shift was not held (media/composer.js shiftHint): VS Code
         says to start the drag and then hold Shift, with the page's agent named. */
      case 'dropHint': {
        const win = this.vscode && this.vscode.window;
        if (win && typeof win.showInformationMessage === 'function') Promise.resolve(win.showInformationMessage(pageLogic.shiftHintWords(this.agentName()))).catch(() => {});
        break;
      }
      case 'addSelection': {
        let item = null;
        try { item = this.selection ? this.selection.current() : null; } catch (_) { item = null; }
        if (item) this.post({ type: 'selectionAdded', item });
        else this.postSelection();
        break;
      }
      case 'abort':
        /* An OpenCode conversation's interrupt keeps the messages queued behind the turn, as OpenCode's own does. */
        Promise.resolve().then(() => (typeof this.conversation.interrupt === 'function' ? this.conversation.interrupt() : this.conversation.abort()))
          .catch((err) => this.showError(err));
        break;
      case 'compact':
        this.compactNow();
        break;
      case 'planBarOpen': {
        if (!this.planBar) break;
        const part = msg.part === 'answer' || msg.part === 'managed' ? msg.part : 'plan';
        const row = part === 'plan' && typeof msg.row === 'string' && ROW_NUMBER.test(msg.row) ? msg.row : '';
        Promise.resolve().then(() => (row ? this.planBar.open(part, row) : this.planBar.open(part))).catch((err) => this.showError(err));
        break;
      }
      case 'planBarConversation': {
        if (!this.planBar || typeof this.planBar.openConversation !== 'function') break;
        const sourceId = /^[a-z0-9][a-z0-9-]{0,63}$/.test(String(msg.sourceId || '')) ? String(msg.sourceId) : '';
        const sessionId = String(msg.sessionId || '').slice(0, 200);
        if (!sourceId || !sessionId) break;
        const title = String(msg.title || '').slice(0, 200);
        Promise.resolve().then(() => this.planBar.openConversation({ sourceId, sessionId, title })).catch((err) => this.showError(err));
        break;
      }
      case 'permission':
        if (msg.requestId && (PERMISSION_DECISIONS.includes(msg.decision) || this.offers(String(msg.requestId), msg.decision))) {
          const requestId = String(msg.requestId);
          const denies = msg.decision === 'deny' || (!!this.conversation && this.conversation.engine === 'codex' && CODEX_DENIALS.has(msg.decision));
          const message = denies && this.denyMessages() && typeof msg.message === 'string' ? msg.message.trim().slice(0, MAX_DENY_MESSAGE) : '';
          /* Words an OpenCode answer cannot carry go once the request is denied, as a message sent from the box goes;
             none for a request no longer open, which they were for. */
          if (message && DENY_NEXT_MESSAGE_ENGINES.has(this.conversation.engine)) {
            Promise.resolve().then(() => this.respond(requestId, 'deny'))
              .then((done) => { if (done !== false && !this.disposed) this.onMessage({ type: 'send', text: message }); })
              .catch((err) => this.showError(err));
            break;
          }
          /* An allow of a diff some of whose changes were rejected makes the change its right side shows. */
          const reviewed = msg.decision === 'deny' ? null : reviewedInput(this, requestId);
          if (reviewed) this.showReviewed(requestId);
          /* An allow of a command the user changed on its card runs the command as changed. */
          const command = msg.decision !== 'deny' && typeof msg.command === 'string' && !!this.conversation && EDIT_COMMAND_ENGINES.has(this.conversation.engine)
            && EDIT_COMMAND_TOOLS.has(this.requestTool(requestId)) ? msg.command : null;
          const input = command !== null ? { ...(reviewed || {}), command } : reviewed;
          /* Where the page's second answer keeps its grant, when the user changed it (allowSession.places). */
          const destination = msg.decision === 'allowSession' && typeof msg.destination === 'string' && GRANT_PLACES.includes(msg.destination) ? msg.destination : '';
          /* An allow the page gives after the user read a request's message to its end says so (readToEnd), and a deny
             a Claude Code page gives with Esc says that (byEscape), as Claude Code's own card says it. */
          const escaped = msg.decision === 'deny' && msg.byEscape === true && !!this.conversation && this.conversation.engine === 'claude';
          const opts = message ? { message, ...(escaped ? { byEscape: true } : {}) } : { ...(input ? { input } : {}), ...(destination ? { destination } : {}), ...(msg.readToEnd === true ? { readToEnd: true } : {}),
            ...(escaped ? { byEscape: true } : {}) };
          Promise.resolve().then(() => (Object.keys(opts).length ? this.respond(requestId, msg.decision, opts) : this.respond(requestId, msg.decision)))
            .catch((err) => this.showError(err));
        }
        break;
      /* Run in background on a call's card (`from: 'card'`) or under Focus view's folded row (`from: 'focus'`), offered
         while the call can move (view-model.js `movable`), as Claude Code's own. Either gets the engine's answer for
         each call back, { type: 'runInBackground', toolId, outcome }, and says why beside its button, as the Claude
         Code panel does in both places; a conversation that cannot move calls answers 'notFound'. */
      case 'runInBackground': {
        const toolId = String(msg.toolId || '').slice(0, 200);
        if (!toolId) break;
        const answer = (r) => this.post({ type: 'runInBackground', toolId, outcome: typeof r === 'string' && r ? r : 'failed' });
        if (typeof this.conversation.runInBackground !== 'function') { answer('notFound'); break; }
        Promise.resolve().then(() => this.conversation.runInBackground(toolId)).then(answer, () => answer('failed'));
        break;
      }
      /* What a Claude Code command running in the foreground has printed so far, which the page shows under its card
         while it runs (media/claude-live-box.js), as Claude Code's own panel does: { type: 'commandOutput', toolId,
         output, totalBytes, truncated }, or with `failed` when the conversation has nothing to say. */
      case 'commandOutput': {
        const toolId = String(msg.toolId || '').slice(0, 200);
        if (!toolId) break;
        const answer = (r) => this.post(r && typeof r.output === 'string'
          ? { type: 'commandOutput', toolId, output: r.output, totalBytes: Number(r.totalBytes) || 0, truncated: r.truncated === true }
          : { type: 'commandOutput', toolId, failed: true });
        if (typeof this.conversation.commandOutput !== 'function') { answer(null); break; }
        Promise.resolve().then(() => this.conversation.commandOutput(toolId)).then(answer, () => answer(null));
        break;
      }
      case 'openToolDiff':
        this.openToolDiff(String(msg.itemId || '')).catch((err) => this.showError(err));
        break;
      case 'openToolText':
        this.openToolText(String(msg.itemId || '')).catch((err) => this.showError(err));
        break;
      case 'viewDiff':
        this.openDiff(String(msg.requestId || '')).catch((err) => this.showError(err));
        break;
      case 'setModel': {
        /* The row added for the conversation's choice (postModels) is picked like any other, unless it is locked. */
        const kept = this.ownRowShown && this.ownRowShown.id === msg.id && this.ownRowShown.unavailable !== true ? this.ownRowShown : null;
        const model = (this.models || []).find((m) => m.id === msg.id) || kept;
        if (!model) break;
        /* A row of an OpenCode page's Recent models names the effort too: the conversation sets it once the model is set,
           if the model takes it, since OpenCode lists a model's efforts only then (preferEffort). A model picked without
           one takes the effort last picked with it, as OpenCode's own interface does (recentPicks.effortFor); the
           conversation keeps its own where none was. */
        const effort = typeof msg.effort === 'string' ? msg.effort.slice(0, 40) : '';
        let lastWith = '';
        if (!effort && this.recentPicks && typeof this.recentPicks.effortFor === 'function') { try { lastWith = String(this.recentPicks.effortFor(model.id) || ''); } catch (_) { lastWith = ''; } }
        const preferred = effort || lastWith;
        if (preferred && typeof this.conversation.preferEffort === 'function') {
          try { this.conversation.preferEffort(preferred); } catch (err) { this.logLine(`the effort ${preferred} for ${model.id} was not kept: ${err && err.message}`); }
        }
        /* A failed pick restores the choice and the row remembered for it, as Claude Code's panel puts its own model
           row back (postModels). */
        const ownBefore = this.claudeOwnRow || null;
        this.settingModel = (this.settingModel || 0) + 1;
        this.pickingModel = model.id;
        const settled = () => { this.settingModel--; if (!this.settingModel) this.pickingModel = ''; };
        Promise.resolve().then(() => this.conversation.setModel(model)).then(
          () => {
            settled();
            this.dispatch({ type: 'ui.model', model });
            if (this.recentPicks) this.recentPicks.picked({ model: model.id, ...(effort ? { effort } : {}) });
            if (this.modelPicked) { try { this.modelPicked(model.id); } catch (err) { this.logLine(`after picking ${model.id}: ${err && err.message}`); } }
            /* Once the pick is set, a Claude Code page gets its list again, marking the conversation's choice as it
               now is. */
            if ((this.conversation.engine || '') === 'claude' && this.ready) this.postModels();
          },
          (err) => {
            settled();
            this.showError(err);
            this.claudeOwnRow = ownBefore;
            this.postModels();
            /* The program went on with another model than the one asked for (followModel). */
            this.followModel();
          });
        break;
      }
      case 'setOption': {
        const id = String(msg.id || '');
        const value = String(msg.value || '');
        /* A Claude Code page numbers its mode picks (`pick`), and the latest one shows until it is answered, one the
           conversation does not offer too (claude-mode-picks.js); a Shift+Tab press says when its run began (`cycle`). */
        const claudeMode = id === 'mode' && this.conversation.engine === 'claude';
        const pick = claudeMode ? (this.modePicks || (this.modePicks = createModePicks())).pick(value, msg.pick) : null;
        const cycle = claudeMode && typeof msg.cycle === 'number' && Number.isFinite(msg.cycle) ? msg.cycle : undefined;
        const opt = this.options.find((o) => o && o.id === id);
        if (!opt || !Array.isArray(opt.values) || !opt.values.some((v) => v && v.value === value)) { if (pick) { this.modePicks.answered(pick); this.postOptions(); } break; }
        /* A Codex conversation changing channel waits, up to about a minute, for Codex on the old one to let go of it:
           meanwhile the options the page is given say where it is going (`moving`). */
        const moves = id === 'channel' && this.conversation.engine === 'codex';
        /* Bypass permissions goes to a Claude Code conversation with the confirmation of its warning (confirmOption). */
        const confirms = claudeMode && value === 'bypassPermissions';
        Promise.resolve().then(() => this.confirmOption(opt, value, { inPage: msg.inPage === true })).then((go) => {
          if (!go) return undefined;
          if (moves) { this.movingTo = value; this.postOptions(); }
          const how = { ...(cycle === undefined ? {} : { cycle }), ...(confirms ? { confirmed: true } : {}) };
          return Object.keys(how).length ? this.conversation.setOption(id, value, how) : this.conversation.setOption(id, value);
        }).then(
          () => {
            if (moves) this.movingTo = '';
            if (pick) this.modePicks.answered(pick);
            this.options = this.readOptions();
            this.postOptions();
            if (this.recentPicks && id === 'effort') this.recentPicks.picked({ effort: value });
            if (this.effortPicked && id === 'effort') { try { this.effortPicked(value); } catch (err) { this.logLine(`after picking the effort ${value}: ${err && err.message}`); } }
          },
          (err) => {
            if (moves) this.movingTo = '';
            if (pick) this.modePicks.answered(pick);
            this.showError(this.conversation.engine === 'codex' && id === 'mode' ? new Error(PERMISSIONS_FAILED) : err);
            this.options = this.readOptions();
            this.postOptions();
          });
        break;
      }
      case 'reloadModels':
        this.models = null;
        this.modelsError = '';
        this.loadModels();
        break;
      case 'refreshCommands':
        this.refreshCommands();
        break;
      case 'connectProvider':
        if (this.connectProvider) Promise.resolve().then(() => this.connectProvider()).catch((err) => this.showError(err));
        break;
      case 'setNewDefault':
        if (this.setNewDefault) Promise.resolve().then(() => this.setNewDefault()).catch((err) => this.showError(err));
        break;
      case 'openNewFixed':
        if (this.openNewFixed) Promise.resolve().then(() => this.openNewFixed()).catch((err) => this.showError(err));
        break;
      case 'pageCommand': {
        const name = String(msg.name || '');
        /* A command with `args` gets the words typed after it. */
        const words = typeof msg.text === 'string' ? msg.text.slice(0, PAGE_COMMAND_TEXT_MAX) : undefined;
        /* /goal without words in a Codex conversation (the goal bar's Edit) opens the page's own Edit goal box, as Codex's
           page has it, with the objective the goal has now. */
        if (name === 'goal' && !String(words || '').trim() && typeof this.conversation.setGoal === 'function') {
          Promise.resolve().then(() => (typeof this.conversation.goal === 'function' ? this.conversation.goal() : null)).catch(() => null)
            .then((g) => this.post({ type: 'editGoal', objective: g && typeof g.objective === 'string' ? g.objective : '' }));
          break;
        }
        if (name && this.runPageCommand) Promise.resolve().then(() => (words === undefined ? this.runPageCommand(name) : this.runPageCommand(name, words))).catch((err) => this.showError(err));
        break;
      }
      /* Each copy is answered with whether the clipboard took it, { type: 'copied', tag, ok, error? }, `tag` being the
         page's own name for what it copied ('cwd' for Copy working directory), so that the page can say so. */
      case 'copy':
        this.copyAnswered(String(msg.text || ''), typeof msg.tag === 'string' ? msg.tag.slice(0, 40) : '');
        break;
      /* The whole conversation as Markdown, made here from every turn rather than the rows the page keeps. */
      case 'copyConversation':
        this.copyConversation(typeof msg.tag === 'string' ? msg.tag.slice(0, 40) : '').catch((err) => this.showError(err));
        break;
      /* Show logs under a turn that failed: Agent Tower's log, as the Show Logs command shows it. */
      case 'showLogs':
        Promise.resolve(this.vscode.commands.executeCommand(`${brand.prefix}.showLogs`)).catch(() => {});
        break;
      /* Install <agent> under an error that says the agent's program is not installed: Install an Agent for that agent,
         from a page, which stays where it is (chat/index.js), and once the program is found the message whose turn
         ended with that error goes again (installAndResend). */
      case 'installAgent':
        if (typeof msg.engine === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(msg.engine)) {
          this.installAndResend(msg.engine, typeof msg.notice === 'string' ? msg.notice.slice(0, 200) : '').catch((err) => this.showError(err));
        }
        break;
      /* Copy working directory, from the Copy menu under a reply. */
      case 'copyCwd': {
        const cwd = (this.conversation && typeof this.conversation.cwd === 'string' && this.conversation.cwd) || '';
        if (cwd) this.copyAnswered(cwd, 'cwd');
        else this.post({ type: 'copied', tag: 'cwd', ok: false, error: 'the conversation has no folder' });
        break;
      }
      /* A comment on the plan of an open plan request, from the chat page's plan card or from the plan's tab. */
      case 'planNote':
        this.addPlanNote(msg);
        break;
      case 'planNoteRemove':
        this.removePlanNote(String(msg.requestId || ''), String(msg.id || ''));
        break;
      /* The plan's row pressed: its tab again (showPlan). */
      case 'showPlan':
        this.showPlan(String(msg.item || ''));
        break;
      case 'planNotesKept':
        this.restorePlanNotes(msg);
        break;
      case 'openLink': {
        const href = String(msg.href || '');
        /* A supervisor's link to a conversation (src/conversation-uri.js) opens it as a row of the Conversations view does. */
        const target = require('../../../src/conversation-uri').targetOfHref(href);
        if (target) Promise.resolve(this.vscode.commands.executeCommand('agentTower.openConversation', target)).catch(() => {});
        else if (/^https?:\/\//i.test(href)) Promise.resolve(this.vscode.env.openExternal(this.vscode.Uri.parse(href))).catch(() => {});
        break;
      }
      /* A reply's diagram, from its Open diagram in editor (media/mermaid-view.js): in a tab of its own, in the
         conversation's group when it is in a tab. */
      case 'openDiagram':
        try { require('../host/diagram-tab').open(this.vscode, msg, this.panel && this.panel.viewColumn); } catch (err) { this.logLine(`the diagram's tab did not open: ${err && err.message}`); }
        break;
      /* The image viewer's Open in editor: the picture in a tab of its own beside the conversation, as the Claude Code
         panel opens its preview's picture (src/host/diagram-tab.js openPicture). */
      case 'openPicture': {
        const column = this.panel && this.panel.viewColumn ? this.panel.viewColumn + 1 : undefined;
        try { require('../host/diagram-tab').openPicture(this.vscode, msg, column); } catch (err) { this.logLine(`the picture's tab did not open: ${err && err.message}`); }
        break;
      }
      /* The colours the theme gives code, for the lines of Claude Code's request card for a file
         (media/claude-card-diff.js followThemeColors). */
      case 'codeColors':
        require('../host/claude-code-colors').answer(this.vscode, msg, (m) => this.post(m));
        break;
      /* The colours the user's settings give a scroll bar's thumb (media/claude-thumb-colors.js). */
      case 'thumbColors':
        require('../host/claude-thumb-colors').answer(this.vscode, msg, (m) => this.post(m));
        break;
      /* What Up goes through after the conversation's own messages (media/prompt-recall.js). */
      case 'promptHistory': {
        if (!this.promptHistory) break;
        const seq = Number(msg.seq) || 0;
        Promise.resolve().then(() => this.promptHistory()).catch(() => [])
          .then((texts) => { if (!this.disposed) this.post({ type: 'promptHistory', seq, texts: (Array.isArray(texts) ? texts : []).filter((t) => typeof t === 'string') }); });
        break;
      }
      default:
        if (this.codexComposer) this.codexComposer.onMessage(msg);
        if (this.claudeExtras) this.claudeExtras.onMessage(msg);
        if (this.ocChanges) this.ocChanges.onMessage(msg);
        if (this.recentPicks) this.recentPicks.onMessage(msg);
        if (this.sessionExport) this.sessionExport.onMessage(msg);
        break;
    }
  }

  /* Implement this plan?: the conversation leaves plan mode and carries out the plan it proposed. The page is sent the
     options again, as the mode changed. The plan's tab, when it shows `plan`, the plan the question asked about,
     closes, as a Claude Code page's does once its plan is allowed (src/host/plan-preview.js implemented). */
  implementPlan(plan = '') {
    if (typeof this.conversation.implementPlan !== 'function') return;
    if (this.state.status !== 'idle') { this.showError(new Error('Wait for the turn to end before implementing the plan.')); return; }
    if (this.planPreview && plan) this.planPreview.implemented(plan);
    const again = () => { if (!this.disposed) { this.options = this.readOptions(); this.postOptions(); } };
    Promise.resolve().then(() => this.conversation.implementPlan()).then(again, (err) => { this.showError(err); again(); });
    setTimeout(again, 0);
  }

  /* Saves a proposed plan where the user picks, PLAN.md in the conversation's folder to start with. */
  async savePlan(text) {
    const w = this.vscode.window;
    if (!text || !w || typeof w.showSaveDialog !== 'function') return false;
    const cwd = (this.conversation && this.conversation.cwd) || '';
    const uri = await w.showSaveDialog({ ...(cwd ? { defaultUri: this.vscode.Uri.file(path.join(cwd, 'PLAN.md')) } : {}), filters: { Markdown: ['md'] }, saveLabel: 'Save Plan' });
    if (!uri) return false;
    const fsApi = this.vscode.workspace && this.vscode.workspace.fs;
    if (fsApi && typeof fsApi.writeFile === 'function') await fsApi.writeFile(uri, Buffer.from(text, 'utf8'));
    else await fs.promises.writeFile(uri.fsPath, text, 'utf8');
    return true;
  }

  /* Sends message `itemId` again with `text`; a failure the page tells in Codex's own page's words alone, the reason in
     the log. A turn the edit starts that ends with an error says so itself. */
  async editMessage(itemId, text) {
    const fail = (err) => {
      this.logLine(`editing a message failed: ${(err && err.message) || err}`);
      this.post({ type: 'editFailed', itemId, error: 'Failed to edit message' });
    };
    const found = this.userItem(itemId);
    if (!found || !text.trim() || typeof this.conversation.editMessage !== 'function') { fail(new Error('This message cannot be edited.')); return; }
    if (this.state.status !== 'idle') { fail(new Error('Wait for the turn to end before editing a message.')); return; }
    try {
      const target = { messageId: found.item.messageId, text: found.item.text, ordinal: found.ordinal };
      const id = messageOf(target, target.messageId || !this.userMessages ? [] : await this.userMessages());
      if (!id) throw new Error(`${this.agentName()}'s copy of the conversation does not have this message.`);
      this.editing = itemId;
      await this.conversation.editMessage(id, text);
    } catch (err) {
      this.editing = '';
      fail(err);
    }
  }

  /* Sets the goal from the page as Codex's own page does: asks first when the conversation works toward another. The
     engine puts the objective in the conversation as the user's message marked as a goal (contract.js userMessage
     `goal`), before the turn Codex starts toward it. */
  async setGoalFromPage(objective, { edit = false } = {}) {
    const text = String(objective || '').trim();
    const c = this.conversation;
    if (!text || typeof c.setGoal !== 'function') return;
    /* Edit goal's Save changes the goal it was opened on, which the engine is told is an edit: Codex's page puts no
       message of it in the conversation. The page's box waits for the answer. */
    if (edit) {
      let ok = true;
      try { ok = (await c.setGoal({ objective: text, status: 'active', edit: true })) !== false; } catch (_) { ok = false; }
      this.post({ type: 'goalSaved', ok });
      return;
    }
    let now = null;
    try { now = await Promise.resolve(typeof c.goal === 'function' ? c.goal() : null); } catch (_) { now = null; }
    if (now && typeof now.objective === 'string' && now.objective.trim() && now.objective.trim() !== text && now.status !== 'complete') {
      const w = this.vscode.window;
      const pick = w && typeof w.showWarningMessage === 'function'
        ? await Promise.resolve(longDialog.ask(this.vscode, { message: GOAL_ASKS.replace, detail: `${GOAL_ASKS.replaceSays}\n\n${text}`, buttons: [GOAL_ASKS.replaceGo] })).catch(() => undefined)
        : GOAL_ASKS.replaceGo;
      if (pick !== GOAL_ASKS.replaceGo) { this.post({ type: 'draft', text }); return; }
    }
    await c.setGoal({ objective: text, status: 'active' });
  }

  agentName() {
    const e = this.conversation && this.conversation.engine;
    return (typeof e === 'string' && AGENT_NAMES[e]) || AGENT_NAMES.opencode;
  }

  /* Whether the conversation's agent can take back the messages it holds while a turn runs, or send them at once
     (takeBack() and sendNow(), Claude Code's and OpenCode's). */
  takesBack() {
    const c = this.conversation;
    return !!c && typeof c.takeBack === 'function';
  }

  /* Tells the record of answers (`answerMarks`) that the box sent `text`; what it wrote, when the text is an answer the
     Answer view left in the box, is kept for dropAnswerSent(). The last ANSWERS_KEPT are kept. */
  noteAnswerSent(text) {
    const id = this.ownConversationId();
    if (!this.answerMarks || !id || !text) return;
    let said = null;
    try { said = this.answerMarks.sent(id, (sourceId) => this.namesThis(sourceId, id), text); } catch (_) { said = null; }
    if (!said || typeof said.then !== 'function') return;
    said.catch(() => {});
    this.answersSent.push({ text, said });
    if (this.answersSent.length > ANSWERS_KEPT) this.answersSent.shift();
  }

  /* `text` came back to the box unsent: what the record was told of it, as the last such message, is taken back. */
  dropAnswerSent(text) {
    const i = this.answersSent.map((a) => a.text).lastIndexOf(text);
    if (i < 0) return;
    const [{ said }] = this.answersSent.splice(i, 1);
    const marks = this.answerMarks;
    said.then((mark) => { if (mark && marks && typeof marks.unsent === 'function') marks.unsent(mark); }).catch(() => {});
  }

  /* The words of messages that were not sent go back to the page together, those withdrawn at once in one 'unsent'
     { texts, queued }: the page puts them in an empty message box, or keeps them for Up, and says they were not sent,
     as Claude Code's panel gives back a queued message that was not sent. */
  giveBack(text, queued) {
    this.dropAnswerSent(text);
    if (this.disposed) return;
    const b = this.unsentBack || (this.unsentBack = { texts: [], queued: false });
    b.texts.push(String(text).slice(0, 200000));
    if (queued) b.queued = true;
    if (b.timer) return;
    b.timer = setTimeout(() => {
      this.unsentBack = null;
      const msg = { type: 'unsent', texts: b.texts.slice(0, 20), queued: b.queued };
      if (this.ready) this.post(msg); else this.waiting.push(msg);
    }, UNSENT_MS);
    if (typeof b.timer.unref === 'function') b.timer.unref();
  }

  /* Install an Agent for `engine` from Install under notice `noticeId`, the error that its program is not installed; once
     the command says the program is found (it answers true from a page then), the message whose turn ended with that
     error is sent again, once, as it went, where nothing was sent since (install-resend.js resendOf), and the page says
     so ('installResent', which also takes those words out of the message box where the agent gave them back). A second
     Install under the same notice while the first runs, or after it sent again, sends nothing more. */
  async installAndResend(engine, noticeId) {
    const going = this.installing || (this.installing = new Set());
    const resent = this.resentFor || (this.resentFor = new Set());
    if (noticeId && going.has(noticeId)) return false;
    if (noticeId) going.add(noticeId);
    let found = false;
    try { found = (await this.vscode.commands.executeCommand('agentTower.installAgent', engine, { from: 'page' })) === true; } finally { if (noticeId) going.delete(noticeId); }
    if (!found || !noticeId || resent.has(noticeId) || this.disposed) return false;
    const again = resendOf(this.state, noticeId, this.lastSent);
    if (!again) return false;
    resent.add(noticeId);
    this.logLine(`${this.conversation.id}: ${engine} was installed from the page; its message is sent again`);
    this.post({ type: 'installResent', text: again.text });
    this.onMessage({ ...again.msg, type: 'send', [RESEND]: { ide: again.ide } });
    return true;
  }

  /* Whether sendNow() works now, as the agent's queueActions() says. */
  canSendNow() {
    const c = this.conversation;
    if (!this.takesBack() || typeof c.sendNow !== 'function') return false;
    try { const can = typeof c.queueActions === 'function' ? c.queueActions() : null; return !!(can && can.sendNow); } catch (_) { return false; }
  }

  /* Whether sendOne() works now, which sends one held message alone: OpenCode's. Claude Code's program sends every
     message it keeps queued once it is asked to send one now, so a Claude Code conversation has none. */
  canSendOne() {
    const c = this.conversation;
    if (!this.takesBack() || typeof c.sendOne !== 'function') return false;
    try { const can = typeof c.queueActions === 'function' ? c.queueActions() : null; return !!(can && can.sendOne); } catch (_) { return false; }
  }

  /* Saves the edited files before message `op` goes (beforeSend), for SAVE_MS at most, each step a line of the
     window's log. Never rejects. */
  saveFirst(op) {
    if (!this.beforeSend) return Promise.resolve();
    const at = Date.now();
    const who = `${this.conversation.id || 'a conversation'}: message ${op}`;
    this.logLine(`${who}: saving the edited files before it goes`);
    let timer = null;
    const saved = Promise.resolve().then(() => this.beforeSend()).then(() => 'saved', (e) => `failed (${(e && e.message) || e})`);
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve(''), this.saveMs); if (timer.unref) timer.unref(); });
    return Promise.race([saved, late]).then((how) => {
      clearTimeout(timer);
      this.logLine(how ? `${who}: the edited files ${how} in ${Date.now() - at} ms` : `${who}: saving had not finished after ${this.saveMs / 1000} s; it goes on, and the save goes on by itself`);
    });
  }

  /* `remove` takes held message `id` back; `edit` takes it back and puts its words into the message box: on a Claude
     Code page before what the box holds, on the next line, as Claude Code's panel puts them back (the page's 'compose'
     putBack), on an OpenCode page after it; `send` has the agent stop what it does and start on it alone, where the
     agent can (sendOne()), and on all of them where it cannot, which is then the last of them; `sendAll` has it start
     on all of them, in the order sent (sendNow()). The page is told when the agent would not. The row goes with the
     agent's userMessageWithdrawn, or turns into the message once a turn takes it up. */
  async heldAction(action, id) {
    const c = this.conversation;
    if (!this.takesBack() || !id || !HELD_NOTES[action]) return;
    const row = (this.state.held || []).find((x) => x.messageId === id);
    /* Edit takes back only words the user typed (view-model holdMessage `typed`): a supervisor's message, another
       conversation's, a hand-off or a notice in the message box would go as the user's once sent. */
    if (action === 'edit' && row && !row.typed) { this.post({ type: 'heldSettled', id }); return; }
    let done = false;
    const one = action === 'send' && this.canSendOne();
    try {
      done = one ? await c.sendOne(id) : action === 'send' || action === 'sendAll' ? typeof c.sendNow === 'function' && await c.sendNow(id) : await c.takeBack(id);
    } finally { this.post({ type: 'heldSettled', id }); }
    if (!done) this.post({ type: 'note', text: HELD_NOTES[action](this.agentName()) });
    if (done && action === 'edit' && row && row.full) this.post({ type: 'compose', refs: [], draft: row.full, ...(c.engine === 'claude' ? { putBack: true } : {}) });
  }

  /* Whether the conversation keeps its follow-ups in its agent's own queue (Codex's queued()). */
  takesQueue() {
    return !!this.conversation && typeof this.conversation.queued === 'function' && typeof this.conversation.unqueue === 'function';
  }

  followUpMode() {
    try { return followUpModeOf(this.vscode.workspace.getConfiguration('agentTower.chat').get('codex.followUpQueueMode')); } catch (_) { return 'queue'; }
  }

  /* Codex's page's question when a message is sent while its queue waits after a stop: 'clear', 'send' or ''. */
  askPausedSend() {
    const w = this.vscode.window;
    if (!w || typeof w.showWarningMessage !== 'function') return Promise.resolve('send');
    return Promise.resolve(w.showWarningMessage(PAUSED_ASK.title, { modal: true, detail: PAUSED_ASK.detail }, PAUSED_ASK.clear, PAUSED_ASK.send))
      .then((pick) => (pick === PAUSED_ASK.clear ? 'clear' : pick === PAUSED_ASK.send ? 'send' : ''), () => '');
  }

  /* A button of Codex's queue on message `id`; `to`, for `move`, is the place in the queue it goes to, 0 the first. */
  async queueAction(action, id, to) {
    const c = this.conversation;
    if (!this.takesQueue()) return;
    if (action === 'steer' && typeof c.steerQueued === 'function') {
      const first = this.state.agentQueue && this.state.agentQueue.items[0];
      const target = id || (first ? first.id : '');
      if (target) await c.steerQueued(target);
    } else if (action === 'steerAll' && typeof c.steerQueued === 'function') {
      /* Send all now: every queued message, in the queue's order, into the running turn, as Steer sends one; with no
         turn running, the queue goes on in that order, as Resume has it and as Codex goes on with it after a turn. */
      const ids = this.state.agentQueue ? this.state.agentQueue.items.map((q) => q.id) : [];
      if (this.state.status === 'idle') {
        if (typeof c.resumeQueue === 'function') await c.resumeQueue();
        return;
      }
      for (const q of ids) if (!(await c.steerQueued(q))) break;
    } else if (action === 'move' && typeof c.reorderQueued === 'function') {
      /* Move up, Move down and dragging a message, as on Codex's own page: the others keep their order around it. */
      const ids = this.state.agentQueue ? this.state.agentQueue.items.map((q) => q.id) : [];
      const from = ids.indexOf(id);
      const at = Number.isInteger(to) ? Math.max(0, Math.min(ids.length - 1, to)) : -1;
      if (from < 0 || at < 0 || at === from) return;
      ids.splice(at, 0, ...ids.splice(from, 1));
      await c.reorderQueued(ids);
    } else if (action === 'delete') {
      /* Delete, as on Codex's own page: removes the message and leaves the message box as it is. */
      await c.unqueue(id);
    } else if (action === 'edit') {
      /* Edit message, as on Codex's own page: the message comes out of the queue, and its words and images go into the
         message box after what the box holds; it is not sent until you send it again. A notice, another
         conversation's message or a supervisor's stays queued: in the box it would go as the user's once sent. */
      const item = this.state.agentQueue ? this.state.agentQueue.items.find((q) => q.id === id) : null;
      if (item && (item.notice || item.sender || item.supervisor)) return;
      const got = await c.unqueue(id);
      if (!got) return;
      if (typeof got.text === 'string' && got.text) this.post({ type: 'compose', refs: [], draft: got.text });
      const images = (Array.isArray(got.images) ? got.images : []).filter((im) => im && /^image\/[a-z0-9.+-]+$/.test(String(im.mediaType || '')) && typeof im.data === 'string' && im.data)
        .slice(0, 20).map((im, i) => ({ name: `image-${i + 1}.${String(im.mediaType).slice(6).replace(/\+.*$/, '').replace('jpeg', 'jpg')}`, dataUrl: `data:${im.mediaType};base64,${im.data}` }));
      if (images.length) this.post({ type: 'attachPicked', images });
    } else if (action === 'resume' && typeof c.resumeQueue === 'function') {
      await c.resumeQueue();
    } else if (action === 'turnOff' || action === 'turnOn') {
      await this.vscode.workspace.getConfiguration('agentTower.chat').update('codex.followUpQueueMode', action === 'turnOn' ? 'queue' : 'steer', this.vscode.ConfigurationTarget ? this.vscode.ConfigurationTarget.Global : true);
    }
  }

  /* Download image in the page's larger view of a reply's image: saves the image it shows (a data: URL, checked to be
     the image it says) where the user picks, under `name` in the conversation's folder to start with. */
  async saveImage(dataUrl, name) {
    const w = this.vscode.window;
    const got = imageBytes(dataUrl);
    if (!got || !w || typeof w.showSaveDialog !== 'function') return false;
    let file = typeof name === 'string' ? path.basename(name.replace(/\\/g, '/')).slice(0, 200) : '';
    if (!/^[^\0<>:"|?*]+\.(?:png|jpe?g|gif|webp|svg)$/i.test(file)) file = `image.${got.ext}`;
    const cwd = (this.conversation && this.conversation.cwd) || '';
    const uri = await w.showSaveDialog({ ...(cwd ? { defaultUri: this.vscode.Uri.file(path.join(cwd, file)) } : {}), filters: { Images: [got.ext] }, saveLabel: 'Save Image' });
    if (!uri) return false;
    const fsApi = this.vscode.workspace && this.vscode.workspace.fs;
    if (fsApi && typeof fsApi.writeFile === 'function') await fsApi.writeFile(uri, got.bytes);
    else await fs.promises.writeFile(uri.fsPath, got.bytes);
    return true;
  }

  /* Whether to set option `opt` to `value`: Codex's Full access asks first, in the words of Codex's own panel, and a
     Claude Code conversation's Bypass permissions in VS Code's warning (src/host/claude-bypass-ask.js), unless the
     conversation has been in it (`bypassAgreed`), as Claude Code's panel asks nothing once the mode is allowed; every
     other choice goes as it is. A cancelled one leaves the option as it was, which the page is
     sent again. With `inPage` (a Codex page that draws the dialog itself, as Codex's page does) the page asks: it is
     sent the words ('cxChromeFullAccess') and answers with 'fullAccessAnswer'. Elsewhere VS Code's own warning asks. */
  confirmOption(opt, value, { inPage = false } = {}) {
    if (this.conversation && this.conversation.engine === 'claude' && opt.id === 'mode' && value === 'bypassPermissions' && opt.value !== value && opt.bypassAgreed !== true) {
      return this.disposed ? false : askBypass(this.vscode);
    }
    if (!this.conversation || this.conversation.engine !== 'codex' || opt.id !== 'mode' || value !== FULL_ACCESS || opt.value === FULL_ACCESS) return true;
    let model = '';
    try { model = (this.state.model && this.state.model.id) || (typeof this.conversation.getModel === 'function' && (this.conversation.getModel() || {}).id) || ''; } catch (_) { model = ''; }
    const cyber = cyberModel(model);
    if (inPage && this.ready && !this.disposed) return this.askFullAccessInPage(cyber);
    const w = this.vscode && this.vscode.window;
    if (!w || typeof w.showWarningMessage !== 'function') return true;
    return Promise.resolve(w.showWarningMessage(cyber ? FULL_ACCESS_ASK.cyberTitle : FULL_ACCESS_ASK.title,
      { modal: true, detail: cyber ? `${FULL_ACCESS_ASK.cyber}\n\n${FULL_ACCESS_ASK.detail}` : FULL_ACCESS_ASK.detail }, FULL_ACCESS_ASK.confirm))
      .then((pick) => pick === FULL_ACCESS_ASK.confirm, () => false);
  }

  /* Resolves to whether the page's dialog before Full access was confirmed; a page closed meanwhile, or asked again,
     answers no. */
  askFullAccessInPage(cyber) {
    const id = `f${++this.prefillSeq}`;
    for (const [k, done] of [...this.prefills]) if (k.startsWith('f')) done(false);
    return new Promise((resolve) => {
      this.prefills.set(id, (ok) => { this.prefills.delete(id); resolve(ok === true); });
      this.post({ type: 'cxChromeFullAccess', id, words: FULL_ACCESS_WORDS, cyber });
    });
  }

  /* 'build' is OpenCode's build mode, in which each edit asks first, 'build:auto' the same mode with edits allowed
     without asking, and 'build:bypass' build mode under OpenCode's own permission rules (composer.js permissionModes);
     any other value selects that OpenCode mode, where edits ask first. */
  setPermissionMode(mode) {
    const pm = this.permissionMode;
    const auto = mode === 'build:auto';
    const modeOpt = this.options.find((o) => o && o.id === 'mode');
    const values = modeOpt && Array.isArray(modeOpt.values) ? modeOpt.values : [];
    const offered = (v) => values.some((x) => x && x.value === v);
    let want = '';
    if (mode === 'build' || mode === 'build:auto' || mode === 'build:bypass') want = offered('build') ? 'build' : '';
    else if (offered(mode)) want = mode;
    else return;
    if (pm && typeof pm.set === 'function') { try { pm.set(auto); } catch (err) { this.showError(err); } }
    const after = () => { this.options = this.readOptions(); this.postOptions(); this.postPermissionMode(); };
    /* Modes asked for one after another, as Shift+Tab pressed again before the program has answered: each goes to the
       program in turn, and the page is given the mode only once the last of them is answered, so that the answer to an
       earlier one does not put back on the page a mode the user has moved on from. While one is on its way, the mode
       the options say is not yet the program's, so a mode asked for is sent even when they name it. */
    const asking = (this.modeAsking || 0) > 0;
    if (!want || (!asking && modeOpt && modeOpt.value === want) || typeof this.conversation.setOption !== 'function') { after(); return; }
    const ask = (this.modeAsks = (this.modeAsks || 0) + 1);
    this.modeAsking = (this.modeAsking || 0) + 1;
    const answered = () => { this.modeAsking -= 1; if (ask === this.modeAsks) after(); };
    Promise.resolve().then(() => this.conversation.setOption('mode', want)).then(answered, (err) => { this.showError(err); answered(); });
  }

  /* `focus`: the diff takes the focus, so that VS Code shows its title bar's actions, which it shows only in the editor
     group in front. */
  /* Open diff on an edit's or a write's row: the change that call made (src/host/tool-diff.js), the whole file where it
     can be worked out from the file as it is now, as a preview tab in the group Claude Code's panel opens it in
     (diff-group.js toolDiffColumn()). Where that panel would show the change in the conversation instead, which this
     page does not, it opens in the group picked still, else beside the conversation. */
  async openToolDiff(itemId) {
    const item = itemId ? this.state.items.find((it) => it.id === itemId && it.kind === 'tool') : null;
    if (!item) return;
    const file = (item.file && item.file.path) || (item.change && item.change.path) || '';
    let now = null;
    if (file && path.isAbsolute(file)) { try { now = await fs.promises.readFile(file, 'utf8'); } catch (_) { now = null; } }
    /* A call whose request still waits, as a Claude Code page's row has Open diff then (claude-row-waits.js), opens
       that request's change. */
    const ask = item.permissionItem ? this.state.items.find((it) => it.id === item.permissionItem && it.kind === 'permission') : null;
    const sides = toolDiffSides(item, now, ask && this.state.diffs ? this.state.diffs[ask.requestId] || null : null);
    if (!sides || this.disposed) return;
    const { Uri, commands } = this.vscode;
    const name = path.basename(file || 'file') || 'file';
    const left = Uri.from({ scheme: DIFF_SCHEME, path: `/${itemId}/edit-before/${name}` });
    const right = Uri.from({ scheme: DIFF_SCHEME, path: `/${itemId}/edit-after/${name}` });
    putDiffDoc(left, sides.before);
    putDiffDoc(right, sides.after);
    /* The changed parts alone show without line numbers, which would be those of the pieces rather than of the file. */
    if (!sides.whole) await asChangedParts(this.vscode, [left, right]);
    if (this.disposed) return;
    const who = this.state.engine === 'claude' ? 'Claude' : AGENT_NAMES[this.state.engine] || 'Agent';
    const beside = this.vscode.ViewColumn ? this.vscode.ViewColumn.Beside : undefined;
    const picks = this.picksGroups();
    let column = beside;
    if (picks) {
      const at = diffGroup.toolDiffColumn(this.vscode, this.chatTab(), file && path.isAbsolute(file) ? Uri.file(file) : null,
        { ...this.groupOptions(), isRequestDiff: (t) => isOurDiffTab(this.vscode, t, { request: true }) });
      column = at.column !== undefined ? at.column : at.inPage ? beside : undefined;
      /* Beside the conversation, which is made the active group's tab first. */
      if (at.column === beside && this.panel.active === false && typeof this.panel.reveal === 'function') this.panel.reveal();
    }
    await commands.executeCommand('vscode.diff', left, right, `${name} (${who}\u2019s edit${sides.whole ? '' : ', changed parts'})`,
      { preview: true, ...(picks ? { override: false } : {}), ...(column !== undefined ? { viewColumn: column } : {}) });
    await focusGroupOf(this.vscode, right);
  }

  /* Open in editor over a Claude Code request card's cut lines: `text`, the call's own change, in a read-only editor
     titled Proposed change, in the other group whose front tab is a request's diff, as the Claude Code panel opens it
     next to that diff (open-content.js). The host keeps that group the active one while the focus stays on the chat
     page, so Beside would split a new group off it; without such a group it opens beside the chat. */
  async openProposedChange(text) {
    if (this.disposed) return;
    const beside = this.vscode.ViewColumn ? this.vscode.ViewColumn.Beside : undefined;
    const chat = this.chatTab();
    const groups = (this.vscode.window && this.vscode.window.tabGroups && this.vscode.window.tabGroups.all) || [];
    const withDiff = chat ? groups.find((g) => g.viewColumn !== chat.viewColumn && isOurDiffTab(this.vscode, g.activeTab, { request: true })) : null;
    await openContent(this.vscode, { title: 'Proposed change', text, named: this.state.engine === 'claude', column: withDiff ? withDiff.viewColumn : beside });
  }

  /* Open in editor on a write's row that shows its whole text (media/claude-write-open.js): that text in an editor tab
     of its own, titled as the Claude Code panel titles it, "Write <file name>" (src/host/write-text.js); on a Claude
     Code page the tab is labelled so alone, as the panel's new look labels it (open-content.js `named`). */
  async openToolText(itemId) {
    const item = itemId ? this.state.items.find((it) => it.id === itemId && it.kind === 'tool') : null;
    if (!item) return;
    const file = (item.file && item.file.path) || (item.change && item.change.path) || '';
    let now = null;
    if (readsFile(item) && file && path.isAbsolute(file)) { try { now = await fs.promises.readFile(file, 'utf8'); } catch (_) { now = null; } }
    const open = writeText(item, now);
    if (open && !this.disposed) await openContent(this.vscode, { ...open, named: this.state.engine === 'claude' });
  }

  /* Whether this page's diffs open in the groups Claude Code's panel picks (diff-group.js): a Claude Code page's and,
     as a page Agent Tower shares, an OpenCode page's. A Codex page's open beside the conversation. */
  picksGroups() {
    return this.state.engine !== 'codex';
  }

  /* The conversation's tab as diff-group.js reads it, { active, viewColumn }; null for a page in the side bar, which is
     in no editor group. */
  chatTab() {
    const p = this.panel;
    return p && Number.isInteger(p.viewColumn) && p.viewColumn > 0 ? { active: p.active !== false, viewColumn: p.viewColumn } : null;
  }

  /* The settings diff-group.js picks a group by: agentTower.chat.lockEditorGroups as `lock`; `wide`, taken as the page
     being wide enough to have a diff beside it, unless the window is remote or opens editors to the side downwards;
     and the column of the text editor last in front. */
  groupOptions() {
    const cfg = (section) => {
      try { return this.vscode.workspace && typeof this.vscode.workspace.getConfiguration === 'function' ? this.vscode.workspace.getConfiguration(section) : null; } catch (_) { return null; }
    };
    const chat = cfg('agentTower.chat');
    const editor = cfg('workbench.editor');
    return {
      lock: !chat || chat.get('lockEditorGroups', true) !== false,
      wide: (this.vscode.env || {}).remoteName === undefined && !(editor && editor.get('openSideBySideDirection') === 'down'),
      last: diffGroup.lastEditorColumn(),
    };
  }

  /* The request at the head of the conversation's queue, '' for none: of the open requests to use a tool and the open
     questions, which Claude Code asks in one queue, the one that came first. An item's id gives its place in the list
     (view-model's indexOf). */
  queueHead() {
    let head = '';
    let first = Infinity;
    for (const [requestId, itemId] of Object.entries(this.state.pending || {})) {
      const at = Number(String(itemId).slice(1)) - 1;
      const it = this.state.items[at];
      if (it && (it.kind === 'permission' || it.kind === 'question') && at < first) { first = at; head = requestId; }
    }
    return head;
  }

  /*
   * A Claude Code request to change a file opens its diff by itself, in the group Claude Code's panel picks, in front,
   * its group the active one so that its title bar's answers show at once, and the focus left where it is, or behind
   * while the conversation is (openDiff());
   * View diff opens that of any request. As there, only the request at the head of the conversation's queue opens by
   * itself: one that comes while another waits opens once those before it are answered, allowed, denied or cancelled,
   * NEXT_DIFF_MS later and only if it is at the head still. `before` is the head before event `ev`. Not during a replay:
   * a request in the history a tab draws when it opens was asked before, and is answered by the time the history ends;
   * one still waiting then opens once the replay is done (replay()), null then for `before` and `ev`.
   */
  followQueue(before, ev) {
    const head = this.queueHead();
    if (head === before) return;
    if (this.queueTimer) { this.clearTimer(this.queueTimer); this.queueTimer = null; }
    if (!head) return;
    const opens = () => !this.disposed && this.panel.visible && !!this.state.diffs[head] && !!this.state.pending[head] && this.queueHead() === head;
    if (ev && (ev.type === 'permission' || ev.type === 'question') && String(ev.requestId) === head) {
      if (opens()) this.openDiff(head, { byItself: true }).catch(() => {});
      return;
    }
    this.queueTimer = this.setTimer(() => {
      this.queueTimer = null;
      if (opens()) this.openDiff(head, { byItself: true }).catch(() => {});
    }, NEXT_DIFF_MS);
  }

  /* A request's proposed change in a diff tab, named as Claude Code names its own for a Claude Code request: the file,
     then the agent that proposes the change. A request that is open gets its answers in the tab's title bar; an
     answered one opens only from its card's View diff, without them. A diff already open is brought to the front where
     it is. `byItself` for one the queue opens (followQueue()), as against View diff, pressed in the conversation. */
  async openDiff(requestId, { focus = true, byItself = false } = {}) {
    if (!this.state.diffs[requestId]) return;
    const { Uri, commands } = this.vscode;
    const name = path.basename(this.state.diffs[requestId].path || 'file') || 'file';
    const left = Uri.from({ scheme: DIFF_SCHEME, path: `/${requestId}/before/${name}` });
    const right = Uri.from({ scheme: DIFF_SCHEME, path: `/${requestId}/after/${name}` });
    const opening = diffsOpening.get(right.path);
    if (opening) await opening;
    const diff = this.state.diffs[requestId];
    if (!diff || this.disposed) return;
    /* A Claude Code request to edit or write a file, while it is open, is reviewed one change at a time, as Claude
       Code's own diff has it: its right side shows what is kept so far. */
    const tool = this.requestTool(requestId);
    const open = !!this.state.pending[requestId];
    let review = reviews.get(right.path);
    if (!review && open && this.state.engine === 'claude' && REVIEWED_TOOLS.has(tool) && typeof diff.after === 'string') {
      review = { panel: this, requestId, uri: right, tool, review: createReview(diff.before, diff.after) };
      reviews.set(right.path, review);
    }
    putDiffDoc(left, review ? review.review.before : diff.before);
    putDiffDoc(right, review ? review.review.text : diff.after);
    if (open) {
      openDiffs.set(right.path, { panel: this, requestId });
      publishDiffs();
    }
    /* Opens in the group of the tab it has already. With none yet, a Claude Code or OpenCode page's opens in the group
       Claude Code's panel picks (diff-group.js diffColumn(), the conversation taken as in front for View diff), as a
       tab of its own rather than a preview one, which the next diff opened there would take the place of; a Codex
       page's beside the conversation. One the queue opens while the conversation is behind opens behind the tab in
       front of its group, the focus left where it is, as that panel opens it, and comes to the front once the
       conversation does (showBehind()); not while the user is going through the diffs still (watchReview()) and an
       editor is in front of the active group, as once the request before was allowed in its title bar. */
    const claude = this.state.engine === 'claude';
    const picks = this.picksGroups();
    const shown = diffTabOf(this.vscode, right);
    const beside = this.vscode.ViewColumn ? this.vscode.ViewColumn.Beside : undefined;
    const chat = this.chatTab();
    const tabGroups = this.vscode.window && this.vscode.window.tabGroups;
    const front = tabGroups && tabGroups.activeTabGroup;
    const went = picks && !shown && tookReview(this);
    const behind = picks && byItself && !shown && !!chat && !chat.active && !(went && diffGroup.frontOf(this.vscode, front && front.activeTab) === 'editor');
    if (behind) this.diffBehind = requestId;
    const file = typeof diff.path === 'string' && path.isAbsolute(diff.path) ? Uri.file(diff.path) : null;
    const column = shown && shown.group && shown.group.viewColumn ? shown.group.viewColumn
      : !picks ? beside
        : diffGroup.diffColumn(this.vscode, byItself || !chat ? chat : { active: true, viewColumn: chat.viewColumn }, file, this.groupOptions());
    /* Opening in front, with the conversation in front, in another group, whose tab in front has no unsaved changes, or
       beside the conversation alone: the user goes through the diffs from here (watchReview()). */
    const target = tabGroups && Number.isInteger(column) && column > 0 ? (tabGroups.all || []).find((g) => g.viewColumn === column) : null;
    const ahead = picks && !shown && !behind && column !== undefined && !!chat && this.panel.active === true && column !== chat.viewColumn
      && (column > 0 ? !(target && target.activeTab && target.activeTab.isDirty) : column === beside && (tabGroups.all || []).length === 1);
    if (ahead) watchReview(this.vscode, this, right, { untilFront: true });
    const title = claude ? `${name} \u00b7 ${AGENT_NAMES.claude}` : `${name} (proposed change)`;
    const tab = picks ? { preview: false, override: true } : { preview: true };
    /* A Claude Code request's diff that opens by itself keeps the focus where it is, as Claude Code's panel opens it;
       in front in another group, that group is made the active one all the same (claude-request-diff.js). */
    const keeps = claude && byItself;
    const opts = { ...tab, preserveFocus: keeps || behind || !focus, ...(behind ? { background: true } : {}), ...(column !== undefined ? { viewColumn: column } : {}) };
    const run = Promise.resolve(keeps && ahead ? requestDiff.openActive(this.vscode, left, right, title, opts)
      : commands.executeCommand('vscode.diff', left, right, title, opts));
    const done = run.then(() => {}, () => {});
    diffsOpening.set(right.path, done);
    let activated;
    try {
      activated = await run;
    } finally {
      if (diffsOpening.get(right.path) === done) diffsOpening.delete(right.path);
    }
    /* Answered while its tab opened (at once from the page, or an edit allowed without asking): the tab, whose title
       bar has no answers now, goes again. */
    if (open && !openDiffs.has(right.path)) { closeDiffTabs([right.path], this); return; }
    /* Focus from a webview leaves its editor group the active one, and VS Code draws editor actions only in the
       active group: the diff's group is made the active one, by moving the focus to it unless the diff opened with
       its group made the active one and the focus kept. */
    if (keeps ? ahead && activated !== true : focus && !behind) await focusGroupOf(this.vscode, right);
    else if (keeps && ahead) this.keepDiffAhead(right);
  }

  /* Once a Claude Code request's diff opened with its group made the active one and the focus kept: should the
     conversation become the active editor again within KEEP_AHEAD_MS while the diff is in front of its group and the
     request waits, as VS Code may make it a moment later (claude-request-diff.js reactivate()), the diff's group is
     made the active one again, once. VS Code may have made the conversation the active editor already, before the open
     answered: that is checked at once too, as Claude Code's panel checks its diff's place once it opened and again as
     the conversation's view state changes. A request answered in the diff's title bar no longer waits there: closing
     its tab makes the conversation the active editor, and that is left as it is. */
  keepDiffAhead(right) {
    if (this.aheadWatch) this.aheadWatch();
    if (typeof this.panel.onDidChangeViewState !== 'function') return;
    let timer = null;
    let sub = null;
    const stop = () => {
      if (sub) { try { sub.dispose(); } catch (_) { /* gone */ } sub = null; }
      if (timer) { this.clearTimer(timer); timer = null; }
      if (this.aheadWatch === stop) this.aheadWatch = null;
    };
    /* `now` is the check made as the watch starts: it reactivates only when the diff's group is known not to be the
       active one, so that the single reactivation is not spent before VS Code hands the active place back. */
    const check = (now) => {
      if (this.disposed || !openDiffs.has(right.path)) { stop(); return; }
      if (answeredInDiff.has(right.path)) { stop(); return; }
      if (this.panel.active !== true) return;
      if (now) {
        const tab = diffTabOf(this.vscode, right);
        if (!tab || !tab.group || tab.group.isActive !== false) return;
      }
      stop();
      this.reactivateDiff(right);
    };
    this.aheadWatch = stop;
    timer = this.setTimer(stop, KEEP_AHEAD_MS);
    sub = this.panel.onDidChangeViewState(() => check(false));
    check(true);
  }

  /* The diff whose right side is `right`, in front of its group in another group than the conversation's while the
     conversation is the active editor: its group made the active one again, the focus kept in the conversation, so that
     its title bar shows its answers (claude-request-diff.js reactivate()). Not once its request was answered in that
     title bar: its tab is closing, and opening the diff again would bring it back with no answers. */
  reactivateDiff(right) {
    if (answeredInDiff.has(right.path) || !openDiffs.has(right.path)) return;
    const tab = diffTabOf(this.vscode, right);
    if (this.disposed || !tab || !tab.isActive || !tab.group || this.panel.active !== true || tab.group.viewColumn === this.panel.viewColumn) return;
    const left = this.vscode.Uri.from({ scheme: DIFF_SCHEME, path: right.path.replace(/^(\/[^/]+)\/after\//, '$1/before/') });
    requestDiff.reactivate(this.vscode, tab, left, right).catch(() => {});
  }

  /* The conversation come to the front: the diff of the request at the head of its queue that opened behind another
     tab (openDiff()) comes to the front of its group, the focus left in the conversation, as Claude Code's panel brings
     it, while every group is in the main window's layout and that group is not the conversation's. */
  showBehind() {
    const id = this.diffBehind;
    this.diffBehind = '';
    const diff = id ? this.state.diffs[id] : null;
    if (!diff || !this.state.pending[id] || this.queueHead() !== id) return;
    const name = path.basename(diff.path || 'file') || 'file';
    const tab = diffTabOf(this.vscode, this.vscode.Uri.from({ scheme: DIFF_SCHEME, path: `/${id}/after/${name}` }));
    const g = tab && tab.group;
    if (!g || g.activeTab === tab || g.viewColumn === this.panel.viewColumn || diffGroup.isChatTab(this.vscode, g.activeTab)) return;
    if (diffGroup.shownGroups(this.vscode) === this.vscode.window.tabGroups.all.length) this.openDiff(id, { focus: false }).catch(() => {});
  }

  /* The bar a conversation in another working tree of the window folder's repository has at the top of its page, as
     Claude Code's panel's: its name, and Open, which opens it in a new window (worktreeOf gives { name, dir } or null). */
  postWorktree() {
    if (!this.worktreeOf) return;
    Promise.resolve().then(() => this.worktreeOf(this.conversation && this.conversation.cwd)).then((w) => {
      if (this.disposed) return;
      this.worktree = w && typeof w.name === 'string' && typeof w.dir === 'string' && path.isAbsolute(w.dir) ? { name: w.name, dir: w.dir } : null;
      this.post({ type: 'worktree', ...(this.worktree ? { name: this.worktree.name } : {}) });
    }, () => {
      /* Git failed: no bar, and the page, which holds its log back for the bar's message, shows it now. */
      if (this.disposed) return;
      this.worktree = null;
      this.post({ type: 'worktree' });
    });
  }

  /* The bar a temporary conversation has at the top of its page (media/chat.js 'temporary'): `minutes`, how long after
     its close Agent Tower deletes it, 0 for a conversation that is not temporary. The editor (chat-editor.js retitle)
     says so as the conversation's looks change; the page is told once it has loaded and whenever it changes. */
  setTemporary(minutes) {
    const n = Number(minutes) > 0 ? Math.floor(Number(minutes)) : 0;
    if (n === (this.temporaryMinutes || 0)) return;
    this.temporaryMinutes = n;
    if (this.ready) this.postTemporary();
  }
  postTemporary() {
    if (this.ready && !this.disposed && (this.temporaryMinutes || this.temporaryTold)) {
      this.temporaryTold = true;
      this.post({ type: 'temporary', minutes: this.temporaryMinutes || 0 });
    }
  }

  /* The latest conversations under an empty page's mark. With `changed`, only when they differ from the ones last
     given, so that the rows are not drawn again (and a focused row does not lose the focus) for nothing. */
  postRecent(changed = false) {
    if (!this.recent) return;
    Promise.resolve().then(() => this.recent()).then((items) => {
      if (this.disposed || !Array.isArray(items)) return;
      const shown = items.slice(0, 5);
      const words = JSON.stringify(shown);
      if (changed && words === this.recentGiven) return;
      this.recentGiven = words;
      this.post({ type: 'recent', items: shown });
    }, () => {});
  }

  /* The folder's conversations changed: a ready page with nothing of its conversation in it, where the list shows
     under the mark, is given the latest ones again, as Claude Code's panel lists one made since the page opened. */
  recentChanged() {
    if (this.disposed || !this.ready || !this.recent) return;
    if (this.state && (this.state.earlier || (Array.isArray(this.state.items) && this.state.items.length))) return;
    this.postRecent(true);
  }

  /* The banner of a page that shows a history only (the readOnly option); a page that has none is not given one. */
  setReadOnly(info) {
    if (this.disposed || !this.readOnly) return;
    const next = readOnlyOf(info);
    if (!next) return;
    this.readOnly = next;
    this.postReadOnly();
  }

  postReadOnly() {
    if (this.ready && this.readOnly) this.post({ type: 'readOnly', ...this.readOnly });
  }

  /* While a program outside this window writes the open conversation: the page shows `info` ({ text, retry }) in the
     banner of a read-only page and sends nothing; its Retry calls `retry`. A page that shows a history only for
     another reason keeps its own banner. */
  hold(info, retry) {
    const next = readOnlyOf(info);
    if (this.disposed || !next || (this.readOnly && !this.readOnly.outside)) return;
    this.readOnly = { ...next, outside: true };
    this.outsideRetry = typeof retry === 'function' ? retry : null;
    this.postReadOnly();
  }

  /* That program is done: the banner goes and the message box is in use again. */
  release() {
    if (this.disposed || !this.readOnly || !this.readOnly.outside) return;
    this.readOnly = null;
    this.outsideRetry = null;
    if (this.ready) this.post({ type: 'readOnly', text: '', retry: false, clear: true });
  }

  /* The conversation that started this one, { id, title, agentName?, nickname?, ownTitle? }, when it is a sub-agent's
     (the conversation's parent()); `agentName` and `nickname` are the sub-agent's own names and `ownTitle` its own
     title, which head its page. */
  parentOf() {
    const p = this.read('parent', null);
    const word = (k) => (p && typeof p[k] === 'string' ? p[k].replace(/\s+/g, ' ').trim().slice(0, 200) : '');
    const own = word('agentName'), nickname = word('nickname'), ownTitle = word('ownTitle');
    return p && typeof p === 'object' && typeof p.id === 'string' && p.id && p.id.length <= 200 && !/[\0\n]/.test(p.id)
      ? { id: p.id, title: String(p.title || '').replace(/\s+/g, ' ').trim().slice(0, 200), ...(nickname ? { nickname } : {}), ...(ownTitle ? { ownTitle } : {}),
        ...(own ? { agentName: own } : {}) } : null;
  }

  postParent() {
    const parent = this.parentOf();
    if (this.ready && parent) this.post({ type: 'parent', parent, open: !!this.links });
  }

  /* One of a request no background process took is said as the background process's notices say it (src/host/
     background.js unreachedNotice). */
  showError(err) {
    const text = unreachedNotice(err) || (err && err.message) || String(err);
    Promise.resolve(noticeTime.error(this.vscode, text)).catch(() => {});
  }

  /* How the page was built again: { reports, built, waiting, gaveUp } (src/ui/page-rebuild.js). */
  rebuilds() { return this.rebuild.state(); }

  /* How the page was built again for a view it asked for and did not take: { asked, built, gaveUp }. */
  viewBuilds() { return this.rebuild.views(); }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    /* The page saves at once the draft it saves 300 ms after the last key (media/chat.js draftNow). Where the webview
       stays, as the sidebar's does when it goes to another conversation, the page is still on the screen for a while,
       and the draft it sends goes to this conversation's record of drafts (src/host/kept-drafts.js followDrafts). A
       tab's webview has gone with the tab. */
    try { Promise.resolve(this.panel.webview.postMessage({ type: 'draftNow' })).catch(() => {}); } catch (_) { /* gone with its tab */ }
    if (this.aheadWatch) this.aheadWatch();
    for (const wake of this.readyWaiters.slice()) wake(false);
    for (const [k, done] of [...this.prefills]) if (k.startsWith('f')) done(false);
    if (this.trustSub) { try { this.trustSub.dispose(); } catch (_) { /* gone */ } this.trustSub = null; }
    this.rebuild.dispose();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.detachedTimer) clearTimeout(this.detachedTimer);
    this.detachedTimer = null;
    this.waiting = [];
    /* A side question still waiting is withdrawn with its tab. */
    if (this.sideAsking) { this.sideAsking.ctl.abort(); this.sideAsking = null; }
    for (const done of [...this.prefills.values()]) done(false);
    if (this.planPreview) { this.planPreview.dispose(); this.planPreview = null; }
    for (const off of this.subs) {
      try {
        off();
      } catch (e) { /* already gone */ }
    }
    this.subs = [];
    forgetDiffs(this);
    if (reviewing && reviewing.panel === this) stopReview();
    releaseDiffProvider();
  }
}

function toOff(disposable) {
  return () => disposable && disposable.dispose && disposable.dispose();
}

/* { text, retry, busy } from the readOnly option or setReadOnly(), or null without a text; `error` too when set, for a
   conversation that did not open (src/host/resume-failed.js), and `live` for one whose message box stays in use. */
/* Whether a view's state has a row of the conversation's: an item other than a request waiting for its answer, which is
   no message of its own (on a Claude Code page the empty page stays over requests alone, media/claude-command-cap.js
   asksOnly). */
function rowsIn(state) {
  const items = state && Array.isArray(state.items) ? state.items : [];
  return items.some((it) => !!it && it.kind !== 'permission' && it.kind !== 'question' && it.kind !== 'dialog');
}

/* Whether `rows`, the rows a page reports it shows ([{ id, kind }], in its order), are the first rows of view `items`,
   in the same order and each of the same kind: an update of the view's rows then leaves the page none it should not
   show, and puts the others after them, where they go. */
function keptRows(rows, items) {
  if (!Array.isArray(rows) || !Array.isArray(items) || rows.length > items.length) return false;
  return rows.every((r, i) => !!r && !!items[i] && typeof r.id === 'string' && r.id === items[i].id && r.kind === items[i].kind);
}

function readOnlyOf(info) {
  if (!info || typeof info.text !== 'string' || !info.text.trim()) return null;
  return { text: info.text.slice(0, 400), retry: info.retry === true, busy: info.busy === true, ...(info.error === true ? { error: true } : {}),
    ...(info.live === true ? { live: true } : {}) };
}

module.exports = { ChatPanel, DIFF_SCHEME, OPEN_DIFFS_KEY, PROPOSED_DIFFS_KEY, REVIEW_DIFFS_KEY, MAX_IMAGE_BYTES, MAX_IMAGES, CONTEXT_FRESH_MS, answerFromDiff, decideChange, ownColor, reviewBranches, branchesIn, contextEventOf, fetchedText, commandOfInput, promptOfCall };
