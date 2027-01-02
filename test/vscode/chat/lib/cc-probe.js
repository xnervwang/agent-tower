// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Probes beside the comparison of lib/cc-compare.js: each does the same thing on Claude Code's own panel and on Agent
 * Tower's Claude Code page, in the same window, and keeps the results from each: pictures cut to where the page is
 * (with the window's whole picture and the page's text beside each), the page's controls and its focused element as
 * JSON, and for the probes that look for a layout that jumps, a recording of the window (every frame the screen drew,
 * from Chrome's screencast) with a trace of where the message box, the log's scroll and a piece of text were on each
 * animation frame of the page, and lib/flicker-watch.js's record of the page's layout shifts, the rows the page took
 * out and put in, and its log's scroll and height (<side>-<label>-flicker.json, with what it found). The two pages'
 * pictures of each moment are joined side by side, as in cc-compare, and show what a click, a key or a turn does on
 * each page. The probes judge nothing; their pictures are read by whoever judges the checklist they serve (each probe's
 * `items` names its entries).
 *
 * The steps cc-probe-* of run.js, each taking its share of the probes (lib/cc-probe-steps.js STEPS), each taken only
 * when AGENT_TOWER_CHAT_UI_STEPS names it, since run.js then installs Claude Code's extension from the marketplace
 * beside Agent Tower, as for the cc-compare steps, and prepares the window as they do (cc-compare.js prepare(): the
 * stand-in on both pages, the conversations with history, a corpus). AGENT_TOWER_CHAT_CC_PROBE names the probes to
 * take, comma separated, all of a step's share when unset; a step takes those of its share it names:
 *
 *   AGENT_TOWER_CHAT_UI_STEPS='^cc-probe-' AGENT_TOWER_CHAT_CC_PROBE=stop,models node test/vscode/chat/run.js --vsix <vsix>
 *
 * The probes (PROBES), each on the conversation of one of cc-compare's states, in an editor tab about 700px wide unless
 * it says the side bar:
 *   longmsg       a message of 30 lines sent, hovered and opened if it folds                         C1.01
 *   image         an image pasted into the message box, opened, closed with Escape, sent             C1.02 C6.02
 *   attach        a text file attached with the Add menu, then sent: on Agent Tower's page through    C1.03 C3.04
 *                 VS Code's simple file dialog; on Claude Code's panel, whose Attach file opens the
 *                 system's file dialog from a file input in its page, by putting the file in that
 *                 input as the dialog would
 *   selection     three lines selected in an editor beside the page, shown on the page, then sent    C1.04
 *   chips         the image and the selection a sent message carries, opened from the message       C1.02 C1.04
 *   thinking      the thinking row opened and closed by clicking its word, recorded                 C1.12 C2.02
 *   folds         a Bash row and a subagent row opened and closed, recorded                         C2.02
 *   stream        a turn's start, its streamed reply and its calls, recorded from the message sent  C1.18 C2.01
 *   flicker       the long conversation at its end taking a streamed reply, its tab shown again    —
 *                 after a new file's tab, then the window reloaded; each recorded
 *   slashes       slash commands that open a dialog or a menu, typed and run                        C1.19 C3.05 C7.05 C7.06 C7.07 C7.08 C7.18
 *   stop          a running turn stopped with the stop button, then another with Escape, with words  C1.26 C3.07 C6.02
 *                 in the box and without: the stand-in's stoppable turn ends on the interrupt, so
 *                 each page draws the line after a stopped turn
 *   compact       a compaction recorded live, while in progress and once done                        C1.27
 *   subagent      the subagent picked in Agent Tower's filter, and each page's agent map; then the    C1.28 C7.08
 *                 filter put back to All, as the conversation keeps it for the probes after
 *   bookmark      a reply's Bookmark button clicked in its centre, the bookmarks listed and the       C1.31 C4.02
 *                 entry opened
 *   boxheight     the message box growing a line at a time to six lines, then cleared, recorded     C2.03
 *   openlong      the first frames of the long conversation opening, recorded                       C2.04 C8.01
 *   rename        the title as the first message goes, recorded; then the tab renamed with each      C2.05 C4.01
 *                 extension's Rename Session Tab, recorded
 *   todo          the task list's bar appearing and changing, recorded                              C2.06
 *   width         the side bar dragged from 300 to 700 and back                                      C2.07 (side bar)
 *   modes         the mode control opened in each theme, Shift+Tab through the modes, Auto picked    C3.01 C7.10
 *   models        with two models on offer, each with efforts, the model menu; the other model      C3.01 C3.02 C3.03 C7.12
 *                 picked between two turns, and the line the switch leaves (the profile
 *                 stand-in-profiles/cc-probe-models.js, which moves to the model picked)
 *   arnmodels     the model menu of a list with Bedrock profiles (stand-in-profiles/                C3.02
 *                 cc-probe-arn-models.js), the words, tooltip and description of each row noted; then
 *                 Down, with the tip it shows
 *   moremodels    the model menu of a list with an alias, rows marked overflow and models the        C3.02
 *                 account cannot use (stand-in-profiles/cc-probe-more-models.js): its rows noted
 *                 (menuState()); More models opened; a locked row clicked, then lit and Enter
 *                 pressed; a folded row picked and the menu opened again
 *   ownrow        a model picked from the first list, then a second list arrives without it             C3.02
 *                 (stand-in-profiles/cc-probe-own-row.js): on Claude Code's panel its host reads its
 *                 config again (claudeCode.environmentVariables naming the CLAUDE_CONFIG_DIR in use);
 *                 on Agent Tower's page another conversation's program lists it; the menu noted with
 *                 each list, then after another model is picked
 *   menus         the slash menu and the @ file list, each opened and closed with Escape             C3.05 C6.02
 *   slashfind     the slash menu for each of SLASH_WORDS typed after the slash                       C3.05
 *   slashpick     /feedback, then /bug, typed and Enter pressed                                       C3.05
 *   at            "@" typed three ways (its own key, typed with the words, inserted), then READ      C3.06
 *   window        Focus view in one conversation and a draft in another, then both opened in a      C5.01 C5.03 C8.02
 *                 second window of the same VS Code
 *   memory        Focus view, a draft and a scroll position set in three conversations,             C5.01 C5.03 C5.04 C6.06
 *                 each then looked at again
 *   memory-reload  after memory (taken first when it is not named): the window reloaded, each      C5.01 C5.03 C5.04
 *                 looked at again
 *   keep          a draft and a scroll position kept when the page is closed and opened again        C5.03 C5.04
 *   tabwalk       Tab from the message box twelve times on three states, the focus at each stop     C6.01 C6.03
 *   escask        Escape on a question card                                                          C6.02
 *   askrows       in a new conversation with its transcript kept, the stand-in's ask turn for each   —
 *                 case (one question, two, several answers, notes, Other, Escape; fewer with
 *                 AGENT_TOWER_CHAT_CC_PROBE_ASK_CASES): its card, then the page as the turn runs on
 *                 and once it has ended, each with Focus view off and on (askState(): the card, the
 *                 question rows, the call rows, Focus view's folded rows and their dots, the working
 *                 line); then the conversation closed and opened again, and the window reloaded and
 *                 it opened again, each case's turn pictured with Focus view off and on
 *   askrows-side  the same in the side bar, about 300px wide                                          —
 *   askwait       a question of two waiting: read at once and after 20 s, then with the page behind a —
 *                 new file for AGENT_TOWER_CHAT_CC_PROBE_ASK_HIDE_MS (330 s), back, answered, as the
 *                 turn runs on, and once it has ended; the working line's words and time at each
 *   askwait-close  the same with the tab closed for a minute and the conversation opened again        —
 *   askwait-reload the same with the window reloaded and the conversation opened again               —
 *                 The ask probes run Agent Tower's conversations in the conversation host, as
 *                 agentTower.chat.runInBackground has them by default (the window reloaded to turn it on
 *                 before each and off after), and read each moment into <side>-ask.json, with
 *                 whether the log is at its end
 *   ends          in a new conversation with Focus view on, the stand-in's ends turn for each case    —
 *                 (ENDS.cases; fewer with AGENT_TOWER_CHAT_CC_PROBE_ENDS_CASES): commands, a read, a
 *                 plan and a question that fail, are refused by auto mode, are declined or stopped
 *                 (Escape), alone and mixed; each turn's folded row read into <side>-ends.json: its
 *                 words, classes and data attributes, and its dot read from a picture of it, filled
 *                 or a ring and its colour
 *   stops         in a new conversation with Focus view on, the stand-in's ends turn for each case of    —
 *                 STOPS_CASES (fewer with AGENT_TOWER_CHAT_CC_PROBE_STOPS_CASES): stopped while a command
 *                 runs or the model writes (Escape), while a command's or a question's request waits
 *                 (the stop button), a request declined, and a turn that ends as any does after them;
 *                 each Interrupted row read into <side>-stops.json once its turn has ended, then all
 *                 again, with the stopped command's folded row opened and folded again, and with Focus
 *                 view off (stopRows(): the case it is under, the lines above and below it, its parent,
 *                 classes, ink and size, and its dot read from a picture)
 *   keys          Ctrl+Escape and Meta+Escape to an editor and back, Ctrl+N and Meta+N on a tab      C6.04 C6.05
 *   keys-side     Ctrl+Escape and Meta+Escape with the page in the side bar                          C6.04 (side bar)
 *   focusview     Ctrl+Alt+F on the page, twice                                                      C6.06 C8.02
 *   find          find in the long conversation                                                      C7.01
 *   suggest       the prompt suggestion after a reply                                                C7.02
 *   signin        the sign-in page Claude Code's panel shows when its login prompt is on             C7.03
 *   ring          Agent Tower's context ring opened, and /context on both                            C7.04
 *   fork          the Fork or rewind button on your last message, and its menu                      C7.13
 *   ctxmenu       the context menu of a reply                                                        C7.13 C7.16
 *   pin           the long conversation scrolled up by one turn, then by three, the message pinned   C7.14
 *   up            Up in the empty message box of a conversation with history                         C7.15
 *   diff          an Edit's change opened from its card: Claude Code's line counts or file link,     C7.17 C1.16
 *                 Agent Tower's Open diff once the card is hovered
 *   replies       a message a hook blocked, a reply with tables and a Mermaid chart, a turn that     C7.19 C7.20 C7.21
 *                 enters a worktree
 *   replywidth    in the side bar 300px, then 520px wide, four replies (words alone; words and a     —
 *                 call in one message; a thought and words in one message; a subagent's words, its
 *                 call's row opened; stand-in-turns/cc-reply-width.js): each paragraph's line ends
 *                 (replyRoom()), and what is drawn beside the first
 *                 paragraph's lines at rest and with the pointer on it (roomBeside())
 *   clear         /clear on a conversation with history                                              C7.24
 *   btw           /btw while a turn runs                                                             C7.26
 *   subcalls      in the subagent state's conversation, each subagent opened from each page's       C1.28
 *                 agent map, its tool calls shown with the word each ended with; on Claude Code's panel
 *                 its transcript opened from its card too
 *   heads         each row's head in the subagent state's conversation, read in order with its        C1.28
 *                 subagent's row opened (rowHeads())
 *   substeps      a subagent run in the foreground (the turn substeps of the probes' stand-in): at    C1.28
 *                 each of its four gates the step heads listed under the Agent call's row, and the
 *                 activity line of its details on each page's agent map (activityLine())
 *   bgbutton      a command and a subagent run in the foreground (the turn bgbutton of the probes'       C1.28
 *                 stand-in): the page as the turn starts, once both can move to the background with
 *                 Run in background pointed at, then in Focus view with the run folded and opened;
 *                 then Run in background clicked on the subagent, on the command and on the folded
 *                 run, each answered with the profile's reply that the call was not moved (stand-in-
 *                 profiles/cc-probe.js); each page's Run in background controls measured (bgButtons())
 *   subrows       a command and seven subagents, one in the background (the turn subrows ends of the      C1.28
 *                 probes' stand-in): the page, then Focus view with the run folded and opened, as all run; again,
 *                 folded and not, once three subagents have ended (one finished, one failed, one stopped); then
 *                 once the turn has ended with the background one still running; and once that one has ended too
 *                 and the program has taken up its notice, folded and not, with that subagent's row in view. At
 *                 each, Focus view's rows of the subagents (subRows()) and its folded rows (foldRows()), each
 *                 Agent call's row (agentCards()) and the working line under the log (workingLine()) measured;
 *                 with three ended, what each Agent call's row shows below its head (agentOpen()), then again
 *                 after the finished one and the stopped one are opened by their titles; then three commands run
 *                 in the background (the turn bgcmds), as they run and once one has completed, one failed and one
 *                 was stopped, each command's row (bgRows()) and the lines that say a task ended (taskLines())
 *                 noted
 *   midnotices    a turn whose background command ends and whose monitor sees three lines while a command  C1.28
 *                 in the foreground runs, the program taking their notices up into the turn after that
 *                 command's result (the turn midnotices of the probes' stand-in): once the turn has
 *                 ended, the lines that say a task ended (taskLines()), each row of the log with where
 *                 the turn's line runs (railRows()) and the log's words, pictured at that command
 *   bgreopen      a conversation opened again whose commands and subagent ran in the background and ended    C1.28
 *                 (writeBgReopen()): each command's row, the subagent's row, the lines that say a task ended,
 *                 and the log's words; with AGENT_TOWER_CHAT_CC_PROBE_TRANSCRIPT naming a transcript the real
 *                 program wrote, that one too
 *   fired         a conversation whose scheduled prompts fired (records as Claude Code writes them:  —
 *                 a long prompt, a ScheduleWakeup's, one its code worked out), drawn from its
 *                 transcript; then /rewind's list
 *   ownmark       in the side bar at 300 and then 520 pixels, a message sent whose lines run to its   —
 *                 box's edge, pointed at: where each page puts its Fork or rewind button and the
 *                 words it lies over (ownMark()); on Agent Tower's page also with its list of your
 *                 messages open
 *   bottomstack   the long conversation, in the side bar at 300 and then 700 pixels, its turn waiting —
 *                 on a command's approval with one, then three messages queued behind it: at the log's
 *                 end, 40px and 200px short of it and in its middle, where the request, each queued
 *                 message, the message box and the stack over it stand (stackRect()); then a fourth
 *                 message sent with the log at its end, read again
 *   queuedstatus  the long conversation, its turn thinking with no call and no request (the turn thinkhold of the    —
 *                 probes' stand-in): as it thinks, once one message is queued behind it, once two are, and with two
 *                 queued and the log 200px short of its end, where the working line, each queued message, the
 *                 message box and the stack over it stand and in which order the page holds them (queueStatus()); with
 *                 one and with two queued, each page has the working line before the queued messages, and Agent
 *                 Tower's line ends over the first of them (lineOverQueue())
 *   queuedstatus-side  the same in the side bar, about 300px wide                                             —
 *   queuededit    the long conversation, its turn thinking: a message you typed queued behind it, its row read  —
 *                 and pictured with the pointer on it, a draft typed into the box and the row's Edit pressed
 *                 where it has one: what the box holds, whether the row goes, and whether the message goes once
 *                 the turn ends (queuedEditRun()); Agent Tower's page has the panel's buttons and does what it does
 *   drop          on a new conversation's page, the drags of lib/dragdrop-probe.js (casesFor()): a drag that   —
 *                 leaves at once without Shift, files from the Explorer dropped with Shift (a workspace file, a
 *                 vscode-remote: one, a folder, a path not on this machine, both in one list) and files from the
 *                 system with their bytes; after each, the page's box, cover, cards and notes and the window's
 *                 notifications noted (readDrop(), notices())
 *   drop-side     the same in the side bar, about 300px wide                                                 —
 * The new conversation's page with its latest conversations (C7.09) is cc-compare's empty state.
 *
 * Controls are found by their title or name, or by short words alone (findControl()): a container's whole text, or a
 * page's title over its header, is not taken for a button's name. A page is scrolled by its log's own scroll position
 * (lib/cc-scroll.js), never by scrollIntoView(). The turns the stand-in plays for the probes are
 * helper/stand-in-turns/cc-probe.js and its profile helper/stand-in-profiles/cc-probe.js (a probe may name another,
 * `profile`).
 *
 * Output, of every cc-probe step: <out>/cc-probe/<probe>/ for each probe: log.json (what each side did, in order: what
 * was opened, which control a click hit, by its words, or that none matched), <side>-<label>.png/.txt/.json and
 * <label>.png joined, and for a recording <side>-<label>-frames/ (with INDEX.txt, the frames' names: <three
 * digits>-<ms from its start>ms.jpg) and <side>-<label>-trace.json; <out>/cc-probe/index.json, the probes taken, with
 * their items, labels and joined pictures, how long each took (`ms`) and how much of it the probe's code slept (`slept`:
 * its fixed pauses and the length of its recordings, on both sides), and the probes each step took (`steps`);
 * <out>/cc-probe/contributes.json, the commands, keys and settings each extension contributes.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const cc = require('./cc-compare');
const FW = require('./flicker-watch');
const ccData = require('./cc-compare-data');
const cx = require('./cx-compare');
const shotPlace = require('./shot-place');
const scroll = require('./cc-scroll');
const { until, sleep: pause, CHAT } = require('./window');
const { LIVE } = require('../helper/stand-in-turns/cc-compare');
const TURNS = require('../helper/stand-in-turns/cc-probe');
const REPLY_WIDTH = require('../helper/stand-in-turns/cc-reply-width');
const DD = require('./dragdrop-probe');
const { STEPS } = require('./cc-probe-steps');

/* The probes' fixed pauses, counted for index.json's `slept`; a wait that ends when something happens is until(). */
let slept = 0;
const sleep = (ms) => { slept += Math.max(0, Number(ms) || 0); return pause(ms); };

const I = cc.internals;
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const GATES = ['running', 'calls', 'retrying', 'steer', 'steer-end', 'compact', 'todo', 'stoppable', TURNS.THINKHOLD.gate, TURNS.ASKROWS.gate, ...TURNS.SUBSTEPS.gates, ...TURNS.BGBUTTON.gates, ...TURNS.SUBROWS.gates, ...TURNS.BGCMDS.gates];
/* The longest time one side of a probe may take, unless the probe gives its own (`ms`). */
const PROBE_MS = 240000;
/* The stand-in's profiles: the probes' own (stand-in-profiles/cc-probe.js), and the one a probe names instead. */
const PROFILE = 'cc-probe';
const PNG_4x4 = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAFklEQVR4nGP4z8DwnxLMMGrAqAHDBQAAwvlU7Mg/6jUAAAAASUVORK5CYII=';

/* ── in the page ── */

/* The page's controls that can be clicked, focused or typed in, and the focused element. */
function outline() {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const items = [];
  const sel = 'button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="combobox"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="slider"], [aria-haspopup], [aria-expanded], a[href], input, textarea, select, [contenteditable]:not([contenteditable="false"]), [tabindex]:not([tabindex="-1"]), summary';
  for (const e of document.querySelectorAll(sel)) {
    if (!vis(e)) continue;
    const r = e.getBoundingClientRect();
    items.push({ tag: e.tagName.toLowerCase(), id: e.id || undefined, cls: String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className || '').slice(0, 90) || undefined,
      role: e.getAttribute('role') || undefined, label: e.getAttribute('aria-label') || undefined, title: e.getAttribute('title') || undefined,
      expanded: e.getAttribute('aria-expanded') || undefined, text: String(e.innerText || e.value || '').replace(/\s+/g, ' ').trim().slice(0, 90) || undefined,
      x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
  }
  const a = document.activeElement;
  const desc = (e) => (e ? { tag: e.tagName.toLowerCase(), id: e.id || undefined, cls: String(e.className || '').slice(0, 90) || undefined, role: e.getAttribute('role') || undefined,
    label: e.getAttribute('aria-label') || undefined, title: e.getAttribute('title') || undefined, text: String(e.innerText || e.value || '').replace(/\s+/g, ' ').trim().slice(0, 90) || undefined,
    rect: (() => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })() } : null);
  return { focused: document.hasFocus(), active: desc(a), items, view: [innerWidth, innerHeight] };
}

/* Marks with data-ccp-hit the visible control whose name, title or text matches `re` and resolves to what it is:
   with `prefer` 'lowest' it takes the lowest such control on the page, with 'highest' the highest, and otherwise the
   first in the page's order. */
function findControl({ re = '', flags = 'i', kinds = '', prefer = '', exact = false, sel: only = '', near = null }) {
  const rx = re ? new RegExp(re, flags) : null;
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const sel = only || kinds || 'button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="combobox"], [role="tab"], [role="switch"], [aria-haspopup], a, summary, [tabindex]:not([tabindex="-1"])';
  const found = [];
  for (const e of document.querySelectorAll(sel)) {
    if (!vis(e)) continue;
    const text = String(e.innerText || '').replace(/\s+/g, ' ').trim();
    /* A container's text is not a control's name. */
    const words = [e.getAttribute('aria-label'), e.getAttribute('title'), text.length <= 60 ? text : ''].filter(Boolean);
    if (rx && !words.some((w) => (exact ? rx.test(w) && w.length < 60 : rx.test(w)))) continue;
    found.push({ e, r: e.getBoundingClientRect(), words: words.length ? words : [text.slice(0, 60)] });
  }
  if (!found.length) return null;
  if (near) found.sort((a, b) => Math.hypot(a.r.x + a.r.width / 2 - near[0], a.r.y + a.r.height / 2 - near[1]) - Math.hypot(b.r.x + b.r.width / 2 - near[0], b.r.y + b.r.height / 2 - near[1]));
  else if (prefer === 'lowest') found.sort((a, b) => b.r.bottom - a.r.bottom);
  else if (prefer === 'highest') found.sort((a, b) => a.r.top - b.r.top);
  for (const x of document.querySelectorAll('[data-ccp-hit]')) x.removeAttribute('data-ccp-hit');
  found[0].e.setAttribute('data-ccp-hit', '');
  return { words: found[0].words, count: found.length, rect: [Math.round(found[0].r.x), Math.round(found[0].r.y), Math.round(found[0].r.width), Math.round(found[0].r.height)] };
}

function agentDescriptions(prep) {
  const id = prep && prep.sources ? prep.sources.subagent : '';
  const out = [];
  try {
    const file = path.join(ccData.projectDir(prep.home, prep.folder), `${id}.jsonl`);
    for (const l of fs.readFileSync(file, 'utf8').split('\n')) {
      const r = l ? JSON.parse(l) : null;
      const c = r && r.message && Array.isArray(r.message.content) ? r.message.content : [];
      for (const b of c) if (b && b.type === 'tool_use' && (b.name === 'Agent' || b.name === 'Task') && b.input && b.input.description && !out.includes(b.input.description)) out.push(b.input.description);
    }
  } catch (_) { /* no transcript */ }
  return out;
}

/* Finds the agent map row that shows `desc`, in Claude Code's map dialog or Agent Tower's map list rather than the
   call's row in the log, and marks its control with data-ccp-hit. */
function markMapRow(desc) {
  for (const x of document.querySelectorAll('[data-ccp-hit]')) x.removeAttribute('data-ccp-hit');
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const p = n.parentElement;
    if (!p || !n.nodeValue.includes(desc) || !p.getClientRects().length) continue;
    if (!p.closest('[role="dialog"], #background .bg-list')) continue;
    const el = p.closest('button, [role="button"], .map-row, [data-detail], li, summary') || p;
    el.setAttribute('data-ccp-hit', '');
    const r = el.getBoundingClientRect();
    return { tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 80), rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] };
  }
  return null;
}

/* One line per call row the page shows, in order: on Agent Tower's page a row's tool name, summary, line range and
   folder, and a subagent's step under its Agent call's row (with "step: " before it); on Claude Code's panel the text
   of the element that holds each row's tool name. */
function rowHeads() {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const parts = (e) => [...e.children].filter((c) => !c.hidden && c.getClientRects().length).map((c) => tidy(c.textContent)).filter(Boolean).join(' ');
  const tower = [...document.querySelectorAll('#log .tool.tl > .tool-head, #log .agent-steps .step-head')].filter((h) => h.getClientRects().length);
  if (tower.length) {
    return tower.map((h) => {
      if (h.classList.contains('step-head')) return `step: ${parts(h)}`;
      const part = (sel) => { const e = h.querySelector(sel); return e && !e.hidden && e.getClientRects().length ? tidy(e.textContent) : ''; };
      return [part('.tool-name'), part('.tool-summary'), part('.tool-range'), part('.tool-dir')].filter(Boolean).join(' ');
    });
  }
  const out = [];
  for (const n of document.querySelectorAll('[class*="toolNameText_"]')) {
    if (!/(^|\s)toolNameText_/.test(n.className) || !n.getClientRects().length || !n.parentElement) continue;
    const line = tidy(n.parentElement.innerText);
    if (line && out[out.length - 1] !== line) out.push(line);
  }
  return out;
}

function activityLine() {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && e.getClientRects().length > 0;
  const tower = [...document.querySelectorAll('.map-sub-now')].find(shown);
  if (tower) return [...tower.children].map((c) => tidy(c.textContent)).join(' ') || tidy(tower.textContent);
  const official = [...document.querySelectorAll('[class*="activity_"]')].find(shown);
  return official ? tidy(official.innerText) : '';
}

/* The words and tooltip at the right end of each Agent call's row: [{ text, tip }], empty for a row that shows
   nothing there. */
function agentEnds() {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const tower = [...document.querySelectorAll('#log .tool.agent-row > .tool-head')];
  if (tower.length) {
    return tower.map((h) => { const end = h.querySelector(':scope > .agent-end'); return shown(end) ? { text: tidy(end.textContent), tip: end.title || '' } : { text: '', tip: '' }; });
  }
  return [...document.querySelectorAll('[data-agent-end]')].map((e) => ({ text: tidy(e.textContent), tip: e.title || '' }));
}

function listStepOf(name) {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && e.getClientRects().length > 0;
  const card = [...document.querySelectorAll('.map-card.bg-subagent')].find((c) => shown(c) && tidy(c.textContent).includes(name));
  if (card) {
    const step = card.querySelector('.map-step');
    const first = card.querySelector('.map-meta .map-part');
    const bdi = step && step.querySelector('bdi');
    return { text: step ? tidy(step.textContent) : first ? tidy(first.textContent) : '', tip: step ? step.title : '', path: bdi ? tidy(bdi.textContent) : '' };
  }
  const row = [...document.querySelectorAll('[role="dialog"] button, [role="dialog"] [role="button"]')].find((b) => shown(b) && tidy(b.innerText).includes(name));
  if (!row) return null;
  const step = row.querySelector('[data-step]');
  const bdi = step && step.querySelector('bdi');
  return { text: step ? tidy(step.textContent) : '', tip: step ? step.getAttribute('title') || '' : '', path: bdi ? tidy(bdi.textContent) : '' };
}

function bgButtons() {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const box = (r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
  const out = [];
  for (const e of document.querySelectorAll('button, [role="button"]')) {
    if (!e.getClientRects().length || tidy(e.innerText) !== 'Run in background') continue;
    const line = e.closest('[data-testid="run-in-background-line"], [data-testid="focus-run-in-background-row"], .focus-bg, .tool-bg-line, .tool-head') || e.parentElement;
    const range = document.createRange();
    range.selectNodeContents(e);
    const words = range.getBoundingClientRect();
    const lr = line.getBoundingClientRect();
    const prev = line.previousElementSibling;
    const s = getComputedStyle(e);
    const inner = [...e.querySelectorAll('*')].find((x) => tidy(x.textContent) === 'Run in background' && !x.children.length) || e;
    const w = getComputedStyle(inner);
    out.push({ line: { testid: line.getAttribute('data-testid') || '', cls: String(line.className || '').slice(0, 90), box: box(lr) },
      before: prev ? { testid: prev.getAttribute('data-testid') || '', cls: String(prev.className || '').slice(0, 90), text: tidy(prev.innerText).slice(0, 90) } : null,
      words: box(words), fromLeft: Math.round(words.left - lr.left), fromRight: Math.round(lr.right - words.right),
      size: w.fontSize, color: w.color, opacity: s.opacity, weight: w.fontWeight, underline: w.textDecorationLine,
      border: `${s.borderTopWidth} ${s.borderTopStyle}`, background: s.backgroundColor, radius: s.borderTopLeftRadius, control: box(e.getBoundingClientRect()) });
  }
  return out;
}

/* Focus view's rows of the subagents that run under a run's row, as each page draws them, in the page's order: for
   each, the rows before and after it, its words and numbers with their positions and styles, and its dot and line. */
function subRows() {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const box = (r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
  const font = (e) => { const s = getComputedStyle(e); return { size: s.fontSize, color: s.color, weight: s.fontWeight, opacity: s.opacity, family: s.fontFamily.slice(0, 40), nums: s.fontVariantNumeric }; };
  const name = (x) => (x ? `${x.getAttribute('data-testid') || String(x.className || '').slice(0, 60)}: ${tidy(x.innerText).slice(0, 60)}` : null);
  const rows = [...document.querySelectorAll('[data-testid="focus-subagent-row"], [data-testid="focus-subagent-overflow-row"], #log .focus-sub')].filter((e) => e.getClientRects().length);
  return rows.map((e) => {
    const s = getComputedStyle(e);
    const dot = getComputedStyle(e, '::before');
    const line = getComputedStyle(e, '::after');
    const label = e.querySelector('label');
    const nums = e.querySelector(':scope > span');
    return { kind: e.getAttribute('data-testid') || String(e.className), text: tidy(e.innerText), label: label ? tidy(label.innerText) : '', numbers: nums ? tidy(nums.innerText) : '',
      waiting: e.hasAttribute('data-waiting') || e.classList.contains('waiting'), row: box(e.getBoundingClientRect()),
      labelBox: label ? box(label.getBoundingClientRect()) : null, numbersBox: nums ? box(nums.getBoundingClientRect()) : null,
      labelFont: label ? font(label) : null, numbersFont: nums ? font(nums) : null, padding: `${s.paddingTop} ${s.paddingRight} ${s.paddingBottom} ${s.paddingLeft}`,
      lineHeight: s.lineHeight, cursor: s.cursor, role: e.getAttribute('role') || '', tabIndex: e.tabIndex,
      dot: { left: dot.left, top: dot.top, width: dot.width, height: dot.height, background: dot.backgroundColor, border: `${dot.borderTopWidth} ${dot.borderTopStyle} ${dot.borderTopColor}`,
        shadow: dot.boxShadow, animation: dot.animationName, translate: dot.translate, transform: dot.transform, visibility: dot.visibility, display: dot.display },
      line: { display: line.display, content: line.content, left: line.left, top: line.top, bottom: line.bottom, width: line.width, background: line.backgroundColor },
      before: name(e.previousElementSibling), after: name(e.nextElementSibling) };
  });
}

/* Focus view's folded rows of the runs of calls, in the page's order: their words. */
function foldRows() {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  return [...document.querySelectorAll('[data-testid="focus-fold-row"], #log .focus-line')].filter((e) => e.getClientRects().length)
    .map((e) => ({ text: tidy(e.innerText), cls: String(e.className || '').slice(0, 120) }));
}

/* The call row of each subagent named in `descs` as each page draws it now: what the right end of its head says,
   whether it shows the transcript icon, the line under the row about what a background subagent is doing, and the
   row's dot. { desc, found: false } for one not shown. */
function agentCards(descs) {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const dotOf = (e) => { const d = getComputedStyle(e, '::before'); return { background: d.backgroundColor, border: `${d.borderTopWidth} ${d.borderTopStyle} ${d.borderTopColor}`, shadow: d.boxShadow, animation: d.animationName, size: `${d.width} ${d.height}` }; };
  return descs.map((desc) => {
    const t = [...document.querySelectorAll('#log .tool.agent-row')].find((r) => shown(r) && tidy((r.querySelector('.tool-summary') || {}).textContent) === desc);
    if (t) {
      const head = t.querySelector(':scope > .tool-head');
      const end = head && head.querySelector(':scope > .agent-end');
      const icon = head && head.querySelector(':scope > .agent-report');
      const line = t.querySelector(':scope > .agent-line');
      return { desc, end: shown(end) ? tidy(end.textContent) : '', icon: shown(icon), bgLine: line && !line.hidden ? tidy(line.textContent) : '',
        head: tidy(head && head.innerText), dot: dotOf(t), cls: String(t.className).slice(0, 120) };
    }
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let hit = null;
    for (let n = w.nextNode(); n && !hit; n = w.nextNode()) {
      const p = n.parentElement;
      if (n.nodeValue.trim() === desc && p && p.getClientRects().length && !p.closest('[data-testid^="focus-subagent"], #log .focus-sub, [role="dialog"]')) hit = p;
    }
    const row = hit && hit.closest('[class*="timelineMessage"]');
    if (!row) return { desc, found: false };
    const end = row.querySelector('[data-agent-end]');
    const bgLine = row.querySelector('[data-testid="background-agent-line"]');
    return { desc, end: shown(end) ? tidy(end.textContent) : '', icon: [...row.querySelectorAll('a[title="Open transcript"]')].some(shown), bgLine: bgLine ? tidy(bgLine.innerText) : '',
      head: tidy(hit.parentElement ? hit.parentElement.innerText : hit.innerText).slice(0, 120), dot: dotOf(row), cls: String(row.className).slice(0, 120) };
  });
}

/* What each page shows of the Agent call titled `desc` below its head: the lines of text in its row after the head,
   on Agent Tower's page also the lines of the subagent's box (.child) where it shows; null where the row is not drawn. */
function agentOpen(desc) {
  const tidy = (t) => String(t || '').replace(/[ \t]+/g, ' ').trim();
  const lines = (t) => String(t || '').split('\n').map(tidy).filter(Boolean);
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const t = [...document.querySelectorAll('#log .tool.agent-row')].find((r) => shown(r) && tidy((r.querySelector('.tool-summary') || {}).textContent) === desc);
  if (t) {
    const head = t.querySelector(':scope > .tool-head');
    const child = t.querySelector(':scope > .child');
    const all = lines(t.innerText);
    return { open: t.classList.contains('open'), lines: all.slice(lines(head ? head.innerText : '').length), child: shown(child) ? lines(child.innerText) : null };
  }
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let hit = null;
  for (let n = w.nextNode(); n && !hit; n = w.nextNode()) {
    const p = n.parentElement;
    if (n.nodeValue.trim() === desc && p && p.getClientRects().length && !p.closest('[data-testid^="focus-subagent"], #log .focus-sub, [role="dialog"]')) hit = p;
  }
  const row = hit && hit.closest('[class*="timelineMessage"]');
  if (!row) return null;
  const all = lines(row.innerText);
  const at = all.findIndex((l) => l.includes(desc));
  return { open: all.length > at + 2, lines: all.slice(at + 1), child: null };
}

/* The page's working line under the log, as each page writes it, and on Agent Tower's page the tool-clock spans shown
   at its right, which name the calls that run. */
function workingLine() {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const t = document.querySelector('#status');
  if (t) return { text: tidy(t.innerText), clock: [...t.querySelectorAll('.tool-clock')].filter((e) => !e.hidden && e.getClientRects().length).map((e) => tidy(e.innerText)) };
  const row = document.querySelector('[class*="spinnerRow"]');
  return row ? { text: tidy(row.innerText), clock: [] } : null;
}

/* The call row of each command named in `descs` (its description), on each page: its head's words, what
   the row says after them, its dot, and on Claude Code's panel the background states it marks the row with
   (data-in-background) and on Agent Tower's page the row's classes. { desc, found: false } for one not shown. */
function bgRows(descs) {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const dotOf = (e) => { const d = getComputedStyle(e, '::before'); return { background: d.backgroundColor, border: `${d.borderTopWidth} ${d.borderTopStyle} ${d.borderTopColor}`, shadow: d.boxShadow, animation: d.animationName, size: `${d.width} ${d.height}` }; };
  return descs.map((desc) => {
    const t = [...document.querySelectorAll('#log .tool.tl')].find((r) => shown(r) && tidy((r.querySelector(':scope > .tool-head .tool-summary') || {}).textContent) === desc);
    if (t) {
      const head = t.querySelector(':scope > .tool-head');
      const state = head && head.querySelector(':scope > .tool-state');
      return { desc, head: tidy(head && head.innerText), state: shown(state) ? tidy(state.textContent) : '', text: tidy(t.innerText).slice(0, 200), dot: dotOf(t), cls: String(t.className).slice(0, 160) };
    }
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let hit = null;
    for (let n = w.nextNode(); n && !hit; n = w.nextNode()) {
      const p = n.parentElement;
      if (n.nodeValue.trim() === desc && p && p.getClientRects().length && !p.closest('[role="dialog"]')) hit = p;
    }
    const row = hit && hit.closest('[class*="timelineMessage"]');
    if (!row) return { desc, found: false };
    const marks = [...row.querySelectorAll('[data-in-background]')].map((e) => e.getAttribute('data-in-background'));
    return { desc, head: tidy(hit.parentElement ? hit.parentElement.innerText : hit.innerText).slice(0, 160), text: tidy(row.innerText).slice(0, 200), marks, dot: dotOf(row), cls: String(row.className).slice(0, 160) };
  });
}

/* The lines each page draws for the end of a task that ran in the background, in the page's order (Agent Tower's
   .task-line, Claude Code's [data-task-line]): { kind, name, end, text }; the words of every line the log draws as the
   program's own (Agent Tower's notices, Claude Code's meta messages); and the messages of another sender the log shows
   (Agent Tower's user rows with a sender, a subagent's report among them). */
function taskLines() {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const part = (l, sel) => tidy((l.querySelector(sel) || {}).textContent);
  const lines = [...document.querySelectorAll('#log .task-line, [data-task-line]')].filter(shown)
    .map((l) => ({ kind: part(l, '.task-kind, [data-task-kind]'), name: part(l, '.task-name, [data-task-name]'), end: part(l, '.task-end, [data-task-end]'), text: tidy(l.textContent) }));
  const meta = [...document.querySelectorAll('#log > .notice, [class*="metaMessage_"]')].filter(shown).map((e) => tidy(e.innerText).slice(0, 200));
  const speech = [...document.querySelectorAll('#log .msg.user.peer')].filter(shown).map((e) => tidy(e.innerText).slice(0, 200));
  return { lines, meta, speech };
}

/* The rows of the log in order, for where a turn's line runs: on Agent Tower's page each row of #log with its classes,
   its place on its turn's line (data-steps) and its words; on Claude Code's panel each element that says what is above
   or after it on the line (data-row-above, data-next-row), each meta message and each task line, with those
   attributes and its words. */
function railRows() {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const log = document.querySelector('#log');
  if (log) {
    return [...log.children].filter((n) => shown(n) && n.id !== 'status' && n.id !== 'queued')
      .map((n) => ({ cls: String(n.className).slice(0, 120), steps: n.dataset.steps || '', text: tidy(n.innerText) }));
  }
  return [...document.querySelectorAll('[data-row-above], [data-next-row], [class*="metaMessage_"], [data-task-line], [data-monitor-event]')].filter(shown)
    .map((n) => ({ cls: String(n.className).slice(0, 120), above: n.getAttribute('data-row-above'), next: n.getAttribute('data-next-row'),
      meta: /metaMessage_/.test(String(n.className)), task: n.hasAttribute('data-task-line'), monitor: n.hasAttribute('data-monitor-event'), text: tidy(n.innerText) }));
}

/* The log's words as the page shows them, at most 6000 characters: Agent Tower's #log, or Claude Code's messages. */
function logWords() {
  const log = document.querySelector('#log') || document.querySelector('[class*="messagesContainer"]') || document.body;
  return String(log.innerText || '').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim().slice(0, 6000);
}

const mapShown = () => [...document.querySelectorAll('[role="dialog"], #background .bg-list')].some((e) => e.getClientRects().length > 0);

/* What each page shows of AskUserQuestion's questions: the words of the card waiting for an answer ('' with none);
   each question row in the log with the state it says (Agent Tower's .q-state) and its words; the head of each call
   row; Focus view's folded rows with their words, classes and dots (the ::before of the row and its small parts); the
   working line under the log, shown or not, with its words; whether Focus view is on; the page's status (Agent
   Tower's body[data-status]). */
function askState() {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const cls = (e) => String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className || '').slice(0, 120);
  const dot = (e) => {
    const b = getComputedStyle(e, '::before');
    const kids = [...e.querySelectorAll('*')].filter((k) => { const r = k.getBoundingClientRect(); return r.width > 0 && r.width <= 14 && r.height > 0 && r.height <= 14; }).slice(0, 4)
      .map((k) => { const s = getComputedStyle(k); return { cls: cls(k).slice(0, 60), bg: s.backgroundColor, border: `${s.borderTopWidth} ${s.borderTopColor}`, color: s.color, anim: s.animationName }; });
    return { before: { bg: b.backgroundColor, border: `${b.borderTopWidth} ${b.borderTopColor}`, anim: b.animationName }, kids };
  };
  const tower = !!document.querySelector('#log');
  const out = { tower, status: document.body.dataset.status || '' };
  if (tower) {
    const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
    out.card = shown(card) ? tidy(card.innerText).slice(0, 500) : '';
    out.rows = [...document.querySelectorAll('#log .question.cc-ask:not(.docked)')].filter(shown)
      .map((q) => ({ state: tidy((q.querySelector('.q-state') || {}).textContent), text: tidy(q.innerText).slice(0, 500), cls: cls(q), dot: dot(q) }));
    out.calls = [...document.querySelectorAll('#log .tool.tl')].filter(shown)
      .map((r) => ({ head: tidy((r.querySelector(':scope > .tool-head') || r).innerText).slice(0, 160), cls: cls(r), dot: dot(r) }));
    out.focusView = document.body.classList.contains('focus-view');
  } else {
    const card = [...document.querySelectorAll('[role="group"]')].find((g) => shown(g) && /Waiting for your answer/i.test(g.getAttribute('aria-label') || ''));
    out.card = card ? tidy(card.innerText).slice(0, 500) : '';
    const names = [...document.querySelectorAll('[class*="toolNameText_"]')].filter((n) => shown(n) && /(^|\s)toolNameText_/.test(cls(n)));
    out.rows = names.filter((n) => /^(Question|Questions|\d+ questions)$/.test(tidy(n.textContent)))
      .map((n) => { const row = n.closest('[class*="timelineMessage"]') || n.parentElement; return { state: '', text: tidy(row.innerText).slice(0, 500), cls: cls(row), dot: dot(row) }; });
    out.calls = names.map((n) => { const row = n.closest('[class*="timelineMessage"]') || n.parentElement; return { head: tidy(n.parentElement ? n.parentElement.innerText : n.innerText).slice(0, 160), cls: cls(row), dot: dot(row) }; });
    out.focusView = [...document.querySelectorAll('[data-testid="focus-fold-row"], [class*="focusFoldRow_"]')].some(shown);
  }
  out.folds = [...document.querySelectorAll('[data-testid="focus-fold-row"], [class*="focusFoldRow_"], #log .focus-line')].filter(shown)
    .filter((e, i, all) => !all.some((o) => o !== e && o.contains(e)))
    .map((e) => ({ text: tidy(e.innerText).slice(0, 200), cls: cls(e), dot: dot(e) }));
  const st = document.querySelector('#status');
  if (st) out.line = { shown: shown(st), cls: cls(st), text: tidy(st.innerText) };
  else {
    const row = [...document.querySelectorAll('[class*="spinnerRow"]')].find(shown);
    out.line = row ? { shown: true, cls: cls(row), text: tidy(row.innerText) } : { shown: false, cls: '', text: '' };
  }
  return out;
}

/* On the card that waits for an answer, marks with data-ccp-hit the option `label` (or the Other row, `other`), the box
   for words of one's own (`field: 'other'`) or for notes (`field: 'notes'`), the tab of the question headed `tab`, or
   the button that sends the answers (`submit`), and resolves to its words and place; null when there is none. */
function markAsk({ label = '', other = false, field = '', tab = '', submit = false }) {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  for (const x of document.querySelectorAll('[data-ccp-hit]')) x.removeAttribute('data-ccp-hit');
  const towerCard = document.querySelector('.question.cc-ask.docked:not(.settled)');
  const card = towerCard || [...document.querySelectorAll('[role="group"]')].find((g) => shown(g) && /Waiting for your answer/i.test(g.getAttribute('aria-label') || ''));
  if (!card) return null;
  const scope = towerCard ? towerCard.querySelector('.q-field:not([hidden])') || towerCard : card;
  let el = null;
  if (tab) el = [...card.querySelectorAll('button')].find((b) => shown(b) && tidy(b.innerText) === tab);
  else if (submit) {
    const buttons = [...card.querySelectorAll('button')].filter((b) => shown(b) && !b.disabled);
    el = buttons.find((b) => /^Submit( answers?)?$/i.test(tidy(b.innerText))) || buttons.find((b) => /^Next$/i.test(tidy(b.innerText)));
  } else if (field) {
    const boxes = [...scope.querySelectorAll('textarea, input[type="text"], input:not([type]), [contenteditable]:not([contenteditable="false"])')].filter(shown);
    const said = (b) => `${b.getAttribute('placeholder') || ''} ${b.getAttribute('aria-label') || ''} ${String(b.className || '')}`;
    el = field === 'notes' ? boxes.find((b) => /note/i.test(said(b))) : boxes.find((b) => /other|q-other|own|type/i.test(said(b))) || boxes.find((b) => !/note/i.test(said(b)));
  } else if (towerCard) {
    const rows = [...scope.querySelectorAll('label.q-option')].filter(shown);
    el = other ? rows.find((r) => r.classList.contains('q-other-row'))
      : rows.find((r) => [...r.querySelectorAll('input')].some((i) => i.value === label)) || rows.find((r) => tidy(r.innerText).replace(/^\d+\s*/, '').startsWith(label));
  } else {
    const rows = [...card.querySelectorAll('[role="radio"], [role="checkbox"], [role="option"]')].filter(shown);
    el = other ? rows.find((r) => /^Other\b/.test(tidy(r.innerText))) : rows.find((r) => tidy(r.innerText) === label || tidy(r.innerText).startsWith(`${label} `));
  }
  if (!el) return null;
  el.setAttribute('data-ccp-hit', '');
  const r = el.getBoundingClientRect();
  return { tag: el.tagName.toLowerCase(), text: tidy(el.innerText || el.value || el.getAttribute('placeholder')).slice(0, 80), rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] };
}

function openCalls() {
  const heads = [...document.querySelectorAll('button, summary')].filter((e) => e.getClientRects().length && /^Tool calls \(/.test(String(e.innerText || '').trim()));
  const h = heads[heads.length - 1];
  if (!h) return null;
  const shut = h.tagName === 'SUMMARY' ? !(h.parentElement && h.parentElement.open) : h.getAttribute('aria-expanded') === 'false';
  if (shut) h.click();
  return { clicked: shut, words: String(h.innerText || '').trim() };
}

/* Your message whose words include `start`, on either page, and its Fork or rewind button: the message's box and the
   box its words are drawn on (Agent Tower's .user-box; on Claude Code's panel the part of the message that holds the
   words, and whether the panel draws it as a bubble); the button's box and whether it shows; for each word of the
   message (its time too on Agent Tower's page), its box cut to its letters as the font draws them, and whether the
   button lies over it; the page's width, and on Agent Tower's page whether its list of your messages is open and its
   box. With `mark`, the box that holds the message's words gets data-ccp-hit and `point` is a spot in it, at its left
   end, that the list does not cover, for the pointer. */
function ownMark({ start, mark = false }) {
  const R = (b) => ({ top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1), left: +b.left.toFixed(1), right: +b.right.toFixed(1), width: +b.width.toFixed(1), height: +b.height.toFixed(1) });
  const named = (b) => b.getAttribute('title') === 'Fork or rewind' || b.getAttribute('aria-label') === 'Fork or rewind';
  const msgOf = (b) => b.closest('.msg.user') || b.closest('[data-transcript-message]') || b.closest('[class*="userMessageContainer_"]');
  const buttons = [...document.querySelectorAll('button')].filter(named);
  const b = buttons.find((x) => { const m = msgOf(x); return m && (m.textContent || '').includes(start) && !m.closest('#pinned, #outline'); });
  if (!b) return { found: false, buttons: buttons.length };
  const m = msgOf(b);
  /* Text meant for screen readers only: inside a box a pixel or less across that clips it, or clipped away. */
  const unseen = (p) => {
    for (let e = p; e && e !== m.parentElement; e = e.parentElement) {
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      if (((r.width <= 1 || r.height <= 1) && cs.overflow !== 'visible') || (cs.clip && cs.clip !== 'auto') || /inset\(50%\)/.test(cs.clipPath)) return true;
    }
    return false;
  };
  const filled = (e) => { const bg = getComputedStyle(e).backgroundColor; return !!bg && !/rgba\(0, 0, 0, 0\)|transparent/.test(bg); };
  /* The words as drawn: the first text that shows `start`. */
  const tw = document.createTreeWalker(m, NodeFilter.SHOW_TEXT);
  let shownText = null;
  for (let n = tw.nextNode(); n && !shownText; n = tw.nextNode()) if (n.nodeValue.includes(start) && n.parentElement && n.parentElement.getClientRects().length && !unseen(n.parentElement)) shownText = n;
  /* What holds them, from the words up to the message, for the record. */
  const chain = [];
  for (let e = shownText ? shownText.parentElement : null; e && e !== m.parentElement; e = e.parentElement) {
    chain.push({ tag: e.tagName.toLowerCase(), cls: String(e.className || '').slice(0, 80), bubble: e.hasAttribute('data-bubble'), filled: filled(e), rect: R(e.getBoundingClientRect()) });
  }
  /* The words' box: Agent Tower's .user-box, or on the panel the nearest element round the words that has a fill (the
     bubble as it is drawn), else the child of the message that holds them. */
  let box = m.querySelector(':scope > .user-box');
  if (!box && shownText) for (let e = shownText.parentElement; e && e !== m.parentElement && !box; e = e.parentElement) if (filled(e)) box = e;
  if (!box) {
    box = shownText ? shownText.parentElement : m;
    while (box.parentElement && box.parentElement !== m) box = box.parentElement;
  }
  let fill = null;
  for (let e = box; e && e !== m.parentElement; e = e.parentElement) if (filled(e)) { fill = e; break; }
  const pen = document.createElement('canvas').getContext('2d');
  const words = [];
  const walk = document.createTreeWalker(m, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const p = n.parentElement;
    if (!p || p.closest('button, [role="menu"], .user-actions') || !p.getClientRects().length || getComputedStyle(p).visibility === 'hidden' || unseen(p)) continue;
    const cs = getComputedStyle(p);
    pen.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    for (const x of n.nodeValue.matchAll(/\S+/g)) {
      const mt = pen.measureText(x[0]);
      const up = Math.max(0, mt.fontBoundingBoxAscent - mt.actualBoundingBoxAscent), down = Math.max(0, mt.fontBoundingBoxDescent - mt.actualBoundingBoxDescent);
      const r = document.createRange();
      r.setStart(n, x.index);
      r.setEnd(n, x.index + x[0].length);
      for (const c of r.getClientRects()) {
        if (c.width <= 0.5 || c.height <= 0.5) continue;
        words.push({ word: x[0], time: !!p.closest('.meta'), ...R({ top: c.top + up, bottom: c.bottom - down, left: c.left, right: c.right, width: c.width, height: c.bottom - down - c.top - up }) });
      }
    }
  }
  const br = R(b.getBoundingClientRect());
  const meets = (x) => x.left < br.right - 0.5 && x.right > br.left + 0.5 && x.top < br.bottom - 0.5 && x.bottom > br.top + 0.5;
  let shown = getComputedStyle(b).visibility === 'visible' && getComputedStyle(b).display !== 'none';
  for (let e = b; e && e !== m.parentElement; e = e.parentElement) if (parseFloat(getComputedStyle(e).opacity) < 0.05) shown = false;
  const top = words.length ? Math.min(...words.map((x) => x.top)) : 0;
  const first = words.filter((x) => x.top < top + 4).sort((p, q) => p.left - q.left);
  const list = document.getElementById('outline');
  const lr = list && !list.hidden && list.getClientRects().length ? R(list.getBoundingClientRect()) : null;
  const bx = R(box.getBoundingClientRect());
  let point = null;
  if (mark) {
    for (const x of document.querySelectorAll('[data-ccp-hit]')) x.removeAttribute('data-ccp-hit');
    box.setAttribute('data-ccp-hit', '');
    const xAt = lr && lr.left < bx.left + 8 ? null : 4;
    point = xAt === null ? null : { x: xAt, y: Math.round(bx.height / 2) };
  }
  return { found: true, width: document.documentElement.clientWidth, bubble: m.hasAttribute('data-bubble'), msg: R(m.getBoundingClientRect()), box: bx,
    fill: fill ? R(fill.getBoundingClientRect()) : null, button: { ...br, shown }, toBox: { leftGap: +(bx.left - br.right).toFixed(1), rightGap: +(br.left - bx.right).toFixed(1), fromBoxLeft: +(br.left - bx.left).toFixed(1), fromBoxRight: +(bx.right - br.right).toFixed(1), fromBoxTop: +(br.top - bx.top).toFixed(1) },
    words: words.length, over: words.filter(meets).map((x) => ({ word: x.word, time: x.time, left: x.left, right: x.right, top: x.top, bottom: x.bottom })),
    firstLine: first.length ? { start: first[0].left, end: first[first.length - 1].right, words: first.map((x) => x.word).join(' ') } : null, list: lr, point, chain };
}

/* Marks with data-ccp-hit the element that shows `text` (the last one drawn when `last`), or the nearest of `up` around
   it, outside Agent Tower's copy of a pinned message, its list of your messages and its jump buttons; resolves to its
   box. It does not scroll; the probe first scrolls the log to the text (lib/cc-scroll.js), which moves only the log. */
/* Where the parts at the foot of the page stand once its log is scrolled to `where` ('end', 'middle', or a number of
   pixels short of its end): the request waiting (Agent Tower's card in its log or over its box, Claude Code's in the
   stack over its box), the message of each of `words` (its smallest row that shows them), the message box and, on
   Claude Code's panel, the stack it is in; with the log's place. */
async function stackRect({ where, words = [] }) {
  const tower = !!document.getElementById('log');
  const log = tower ? document.getElementById('log') : document.querySelector('[class*="messagesContainer_"]');
  if (!log) return null;
  const max = () => log.scrollHeight - log.clientHeight;
  if (where === 'end') log.scrollTop = log.scrollHeight;
  else if (where === 'middle') log.scrollTop = Math.round(max() / 2);
  else if (typeof where === 'number') log.scrollTop = Math.max(0, max() - where);
  for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(() => r()));
  await new Promise((r) => setTimeout(r, 80));
  const r1 = (n) => Math.round(n * 10) / 10;
  const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: r1(b.left), r: r1(b.right), t: r1(b.top), b: r1(b.bottom) }; };
  const laid = (e) => !!e && e.getClientRects().length > 0 && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden';
  const card = tower
    ? [...document.querySelectorAll('#log > .permission:not(.settled), #log > .question:not(.settled), #dock > .question:not(.settled)')].filter(laid)[0]
    : [...document.querySelectorAll('[class*="permissionsContainer_"]')].filter((e) => laid(e) && e.innerText.trim())[0];
  const rowOf = (w) => {
    const all = [...log.querySelectorAll('*')].filter((e) => laid(e) && (e.innerText || '').includes(w));
    all.sort((a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return x.width * x.height - y.width * y.height; });
    const e = all[0];
    if (!e) return null;
    return e.closest(tower ? '.queued-msg, .msg' : '[class*="userMessageContainer_"]') || e;
  };
  const edit = [...document.querySelectorAll(tower ? '#input' : '[contenteditable]:not([contenteditable="false"]), textarea')].filter(laid)
    .sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
  const box = tower ? document.getElementById('composer') : edit;
  const stack = tower ? document.getElementById('bottom') : document.querySelector('[class*="inputContainer_"]');
  return { w: innerWidth, h: innerHeight, away: r1(log.scrollHeight - log.scrollTop - log.clientHeight), log: R(log), card: R(card),
    queued: words.map((w) => R(rowOf(w))), box: R(box), stack: R(stack) };
}

/* Where the working line and the queue stand once the log is scrolled to `where` ('end', a number of pixels short of
   its end, or null to leave it): the working line (Agent Tower's #status, Claude Code's spinner row, the one laid out
   with words), the message of each of `words` (its smallest row that shows them, as stackRect() finds it), Agent
   Tower's queue (#queued), the message box and the stack over it, each { l, r, t, b } or null; their order in the page (`order`, the names of those found, first in the
   document first) and the parent each sits in; the working line's words; the log's place; and Claude Code's look
   (body[data-look]). */
async function queueStatus({ where = null, words = [] }) {
  const tower = !!document.getElementById('log');
  const log = tower ? document.getElementById('log') : document.querySelector('[class*="messagesContainer_"]');
  if (!log) return null;
  const max = () => log.scrollHeight - log.clientHeight;
  if (where === 'end') log.scrollTop = log.scrollHeight;
  else if (typeof where === 'number') log.scrollTop = Math.max(0, max() - where);
  for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(() => r()));
  await new Promise((r) => setTimeout(r, 80));
  const r1 = (n) => Math.round(n * 10) / 10;
  const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: r1(b.left), r: r1(b.right), t: r1(b.top), b: r1(b.bottom) }; };
  const laid = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden';
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const status = tower ? (laid(document.getElementById('status')) ? document.getElementById('status') : null)
    : [...document.querySelectorAll('[class*="spinnerRow_"]')].filter((e) => laid(e) && tidy(e.innerText))[0] || null;
  const rowOf = (w) => {
    const all = [...log.querySelectorAll('*')].filter((e) => laid(e) && (e.innerText || '').includes(w));
    all.sort((a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return x.width * x.height - y.width * y.height; });
    const e = all[0];
    if (!e) return null;
    return e.closest(tower ? '.queued-msg, .msg' : '[class*="userMessageContainer_"]') || e;
  };
  const queue = tower ? document.getElementById('queued') : null;
  const edit = [...document.querySelectorAll(tower ? '#input' : '[contenteditable]:not([contenteditable="false"]), textarea')].filter(laid)
    .sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
  const box = tower ? document.getElementById('composer') : edit;
  const stack = tower ? document.getElementById('bottom') : document.querySelector('[class*="inputContainer_"]');
  const queued = words.map(rowOf);
  const named = [['status', status], ...queued.map((e, i) => [`queued${i + 1}`, e]), ['queue', queue && laid(queue) ? queue : null], ['box', box]].filter(([, e]) => e);
  const order = named.slice().sort(([, a], [, b]) => (a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)).map(([n]) => n);
  const where_ = (e) => (e ? { parent: `${e.parentElement.tagName.toLowerCase()}${e.parentElement.id ? `#${e.parentElement.id}` : ''}.${String(e.parentElement.className || '').split(/\s+/)[0]}`, inLog: log.contains(e) } : null);
  return { w: innerWidth, h: innerHeight, look: document.body.dataset.look || '', away: r1(log.scrollHeight - log.scrollTop - log.clientHeight), log: R(log),
    status: R(status), statusText: status ? tidy(status.innerText) : '', statusCls: status ? String(status.className).slice(0, 120) : '', queued: queued.map(R),
    queue: queue && laid(queue) ? R(queue) : null, queueText: queue && laid(queue) ? tidy(queue.innerText) : '', box: R(box), stack: R(stack), order,
    parents: Object.fromEntries(named.map(([n, e]) => [n, where_(e)])) };
}

function findText({ text, up = '', last = false, exact = false }) {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let hit = null;
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!(exact ? n.nodeValue.trim() === text : n.nodeValue.includes(text)) || !n.parentElement || !n.parentElement.getClientRects().length) continue;
    if (n.parentElement.closest('#pinned, #outline, #rail')) continue;
    hit = n.parentElement;
    if (!last) break;
  }
  if (!hit) return null;
  const el = (up && hit.closest(up)) || hit;
  for (const x of document.querySelectorAll('[data-ccp-hit]')) x.removeAttribute('data-ccp-hit');
  el.setAttribute('data-ccp-hit', '');
  const r = el.getBoundingClientRect();
  return { tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 90), rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] };
}

/* Marks the page's message box, the editable element lowest on the page, with data-ccp-box. */
function markBox() {
  const all = [...document.querySelectorAll('#input, [contenteditable]:not([contenteditable="false"]), textarea')].filter((e) => e.getClientRects().length);
  all.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
  for (const e of document.querySelectorAll('[data-ccp-box]')) e.removeAttribute('data-ccp-box');
  if (all[0]) all[0].setAttribute('data-ccp-box', '');
  return !!all[0];
}

/* From now on, on every animation frame: where the message box is, the log's scroll, and the top of the element that
   shows `anchor`, into window.__ccp. */
function sampler(anchor) {
  const box = () => {
    const all = [...document.querySelectorAll('#input, [contenteditable]:not([contenteditable="false"]), textarea')].filter((e) => e.getClientRects().length);
    all.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
    return all[0] || null;
  };
  const scroller = () => {
    let best = null, h = 0;
    for (const e of document.querySelectorAll('div, main, section, ol, ul')) {
      if (e.scrollHeight > e.clientHeight + 20 && /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.clientHeight > h) { best = e; h = e.clientHeight; }
    }
    return best;
  };
  const textEl = () => {
    if (!anchor) return null;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let hit = null;
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.includes(anchor) && n.parentElement && n.parentElement.getClientRects().length) hit = n.parentElement;
    return hit;
  };
  const S = window.__ccp = { origin: performance.timeOrigin, samples: [], stop: false };
  let sc = scroller(), an = textEl(), b = box(), found = performance.now();
  const tick = () => {
    const now = performance.now();
    if (now - found > 400) { sc = scroller() || sc; if (!an || !an.isConnected) an = textEl(); if (!b || !b.isConnected) b = box(); found = now; }
    const br = b && b.isConnected ? b.getBoundingClientRect() : null;
    const ar = an && an.isConnected ? an.getBoundingClientRect() : null;
    S.samples.push({ t: Math.round(now), box: br ? [Math.round(br.top), Math.round(br.height)] : null,
      sc: sc ? [Math.round(sc.scrollTop), sc.scrollHeight, sc.clientHeight] : null, an: ar ? [Math.round(ar.top), Math.round(ar.left)] : null });
    if (!S.stop && S.samples.length < 3000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}

/* ── in the test ── */

const setting = (t, key, value) => t.call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
const exec = (t, command, ...a) => t.call(`await vscode.commands.executeCommand(${JSON.stringify(command)}, ...arg); return true;`, a);
const withTimeout = (p, ms, what) => {
  let timer = null;
  const late = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error(`${what} took over ${ms / 1000} s`)), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
};

/* The workbench's focused element, and whether it is in an editor, a webview or elsewhere. */
const workbenchFocus = (page) => page.evaluate(() => {
  const a = document.activeElement;
  if (!a) return { where: 'none' };
  const where = a.closest('.monaco-editor') ? 'text editor' : a.tagName === 'IFRAME' || a.closest('.webview') ? 'webview' : a.closest('.part.sidebar') ? 'primary side bar'
    : a.closest('.part.auxiliarybar') ? 'secondary side bar' : a.closest('.tabs-container, .tab') ? 'editor tabs' : a.closest('.quick-input-widget') ? 'quick input' : a.closest('.part.panel') ? 'panel' : 'workbench';
  return { where, tag: a.tagName.toLowerCase(), cls: String(a.className || '').slice(0, 90), label: a.getAttribute('aria-label') || '' };
}).catch((e) => ({ where: `not read: ${e.message}` }));

/* The probe's handle on one side: its page frame and region once it is opened, and the actions it takes there. */
function sideOf(t, prep, side, placeKey, dir, log) {
  const place = I.PLACES[placeKey];
  const P = { t, prep, side, place, placeKey, dir, frame: null, region: null, shots: [], log };
  const note = (what, x = {}) => { const e = { at: new Date().toISOString(), side, what, ...x }; log.push(e); console.log(`  note  cc-probe ${path.basename(dir)} ${side}: ${what} ${JSON.stringify(x).slice(0, 300)}`); return e; };
  P.note = note;
  P.open = async (state) => {
    for (const g of GATES) { try { fs.unlinkSync(path.join(prep.gates[side], g)); } catch (_) { /* not there */ } }
    await I.layout(t, place);
    const o = await I.open(t, prep, side, place, state);
    P.frame = o.frame;
    P.region = o.region;
    P.state = state;
    if (o.frame) {
      P.width = await I.fit(t, place, o.frame);
      await cx.settled(o.frame);
      P.region = await I.pictureRegion(t, place, o.frame);
    }
    note('open', { state, ok: !!o.frame, why: o.why || '', width: P.width });
    return !!o.frame && !o.why;
  };
  /* Finds the page again, since something may have rebuilt it. */
  P.refind = async (text = '', ms = 15000) => {
    P.region.box = (await t.page.locator(P.region.sel).first().boundingBox().catch(() => null)) || P.region.box;
    const region = await I.regionOf(t, place);
    const f = await I.shown(t, side, region, text, ms);
    if (f) { P.frame = f; P.region = await I.pictureRegion(t, place, f); }
    return f;
  };
  P.snap = async (label, { window: whole = false } = {}) => {
    if (!P.frame) return null;
    const file = path.join(dir, `${side}-${label}.png`);
    fs.mkdirSync(dir, { recursive: true });
    try {
      P.region = await I.pictureRegion(t, place, P.frame);
      await shotPlace.overlayScroll(t.page);
      const full = file.replace(/\.png$/, '-window.png');
      await t.page.screenshot({ path: full });
      const el = whole ? null : await t.page.$(P.region.sel);
      const cut = el ? await shotPlace.cutPart(t.page, el, file, { full }) : { image: null };
      if (!cut.image) fs.copyFileSync(full, file);
      fs.writeFileSync(file.replace(/\.png$/, '.txt'), String(await P.frame.evaluate(() => document.body.innerText).catch((e) => `not read: ${e.message}`)));
      const o = await P.frame.evaluate(outline).catch((e) => ({ error: e.message }));
      o.workbench = await workbenchFocus(t.page);
      fs.writeFileSync(file.replace(/\.png$/, '.json'), JSON.stringify(o, null, 1));
      P.shots.push(label);
      return o;
    } catch (e) { note('snap failed', { label, error: e.message }); return null; }
  };
  P.box = async () => {
    if (!P.frame) return false;
    const ok = await P.frame.evaluate(markBox).catch(() => false);
    if (ok) await P.frame.click('[data-ccp-box]', { timeout: 8000 }).catch((e) => note('box click failed', { error: e.message }));
    return ok;
  };
  P.type = (words, delay = 8) => t.page.keyboard.type(words, { delay });
  P.key = (k) => t.page.keyboard.press(k);
  P.clear = async () => { await P.box(); await P.key('Control+a'); await P.key('Backspace'); };
  P.send = (words) => I.send(t, P.frame, side, words);
  P.control = async (spec) => (P.frame ? P.frame.evaluate(findControl, spec).catch((e) => ({ error: e.message })) : null);
  P.click = async (spec, { button = 'left', hover = false } = {}) => {
    const hit = await P.control(spec);
    note(hover ? 'hover control' : 'click control', { spec, hit });
    if (!hit || hit.error) return null;
    if (hover) await P.frame.hover('[data-ccp-hit]', { timeout: 5000 }).catch((e) => note('hover failed', { error: e.message }));
    else await P.frame.click('[data-ccp-hit]', { timeout: 5000, button }).catch((e) => note('click failed', { error: e.message }));
    return hit;
  };
  /* The element that shows spec.text, with the log scrolled to it first unless spec.stay is set. */
  P.textAt = async ({ stay = false, ...spec }) => {
    if (!P.frame) return null;
    if (!stay) await scroll.toText(t, P.frame, spec.text);
    return P.frame.evaluate(findText, spec).catch((e) => ({ error: e.message }));
  };
  P.clickText = async (spec, { button = 'left', hover = false } = {}) => {
    const hit = await P.textAt(spec);
    note(hover ? 'hover text' : 'click text', { spec, hit });
    if (!hit || hit.error) return null;
    await sleep(250);
    if (hover) await P.frame.hover('[data-ccp-hit]', { timeout: 5000 }).catch((e) => note('hover failed', { error: e.message }));
    else await P.frame.click('[data-ccp-hit]', { timeout: 5000, button }).catch((e) => note('click failed', { error: e.message }));
    return hit;
  };
  /* Scrolls the log to `text` by the log's own scroll position (lib/cc-scroll.js), without scrolling any box around
     the text. */
  P.scrollTo = (text, opts) => scroll.toText(t, P.frame, text, opts);
  P.gate = (name) => fs.writeFileSync(path.join(prep.gates[side], name), 'go');
  P.waitText = (text, ms = 15000) => until(() => P.frame.evaluate((x) => document.body.innerText.includes(x), text).catch(() => false), ms, 200);
  /* Waits for the control `spec` names (findControl()), since a page can draw it a moment after what came before. */
  P.waitControl = (spec, ms = 5000) => until(() => P.control(spec).then((h) => (h && !h.error ? h : null)), ms, 200);
  P.settle = (ms = 5000) => (P.frame ? cx.settled(P.frame, ms) : null);
  P.focus = async () => {
    const inPage = P.frame ? await P.frame.evaluate(() => { const a = document.activeElement; return { has: document.hasFocus(), tag: a ? a.tagName.toLowerCase() : '', id: a ? a.id : '', label: a ? a.getAttribute('aria-label') || '' : '',
      text: a ? String(a.innerText || a.value || '').replace(/\s+/g, ' ').trim().slice(0, 60) : '', cls: a ? String(a.className || '').slice(0, 80) : '' }; }).catch((e) => ({ error: e.message })) : null;
    return { page: inPage, workbench: await workbenchFocus(t.page) };
  };
  /* Records the window while `fn` runs and for at least `ms` from its start: every frame Chrome's screencast gives,
     as JPEG files in <side>-<label>-frames/, and the page's trace (sampler()) in <side>-<label>-trace.json. */
  P.record = async (label, fn, { ms = 3000, anchor = '', frameAfter = false } = {}) => {
    const cdp = await t.page.context().newCDPSession(t.page);
    const frames = [];
    cdp.on('Page.screencastFrame', (f) => { frames.push({ at: Date.now(), data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
    if (P.frame && !frameAfter) await P.frame.evaluate(sampler, anchor).catch(() => {});
    await FW.install(t.page, { log: 'auto' }).catch(() => {});
    if (P.frame) await FW.begin(P.frame, { log: 'auto', mark: label }).catch(() => {});
    const t0 = Date.now();
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 75, everyNthFrame: 1 });
    let err = '';
    try { await fn(); } catch (e) { err = e.message; }
    if (frameAfter && P.frame) await P.frame.evaluate(sampler, anchor).catch(() => {});
    const left = ms - (Date.now() - t0);
    if (left > 0) await sleep(left);
    await cdp.send('Page.stopScreencast').catch(() => {});
    await cdp.detach().catch(() => {});
    const trace = P.frame ? await P.frame.evaluate(() => { const S = window.__ccp; if (S) S.stop = true; return S ? S.samples : null; }).catch(() => null) : null;
    const fdir = path.join(dir, `${side}-${label}-frames`);
    fs.mkdirSync(fdir, { recursive: true });
    const names = frames.map((f, i) => `${String(i).padStart(3, '0')}-${f.at - t0}ms.jpg`);
    frames.forEach((f, i) => fs.writeFileSync(path.join(fdir, names[i]), Buffer.from(f.data, 'base64')));
    /* Lists the frames' file names, for a reader that can open a file but cannot list a folder. */
    fs.writeFileSync(path.join(fdir, 'INDEX.txt'), `${names.join('\n')}\n`);
    fs.writeFileSync(path.join(dir, `${side}-${label}-trace.json`), JSON.stringify({ t0, error: err, frames: frames.map((f) => f.at - t0), region: P.region ? P.region.box : null, trace }, null, 0));
    /* What lib/flicker-watch.js read of the page through the recording, from the first frame it shows rows in after the
       page is built again in a new frame (after a reload, or when its tab is shown again). */
    const fwGot = P.frame ? await P.frame.evaluate(FW.take, t0 - 1000).catch(() => null) : null;
    const seenAt = fwGot ? (fwGot.seen.find((x) => x.t >= t0 && x.vis > 0 && !x.hid) || {}).t : 0;
    const fwJudge = FW.judge(fwGot, frameAfter && seenAt ? seenAt : t0, Date.now());
    fs.writeFileSync(path.join(dir, `${side}-${label}-flicker.json`), JSON.stringify({ t0, judge: fwJudge, events: FW.events(fwJudge).map((e) => ({ ms: Math.round(e.at - t0), what: e.what })), record: fwGot }));
    note('recorded', { label, frames: frames.length, samples: trace ? trace.length : 0, error: err,
      flicker: fwJudge.read ? { cls: fwJudge.cls, rebuilt: fwJudge.rebuilt.length, redrawn: fwJudge.redrawnAll, back: fwJudge.back.length, behind: fwJudge.behind.length, shrunk: fwJudge.shrunk.length, blank: fwJudge.blank.length } : 'not read' });
    return { frames: frames.length, error: err };
  };
  /* Ends whatever the probe left running: the state's own turn, and a stoppable turn that was not stopped. */
  P.finish = async () => { P.gate('stoppable'); await I.finish(t, prep, side, place, P.state, P.frame).catch(() => {}); };
  return P;
}

/* Where P's page frame sits in the window, as a box. */
async function outerBoxOf(P) {
  let top = P.frame;
  while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
  const el = top.parentFrame() ? await top.frameElement().catch(() => null) : null;
  const outer = el ? await el.boundingBox().catch(() => null) : null;
  if (!outer || top === P.frame) return outer;
  const inner = await P.frame.frameElement().then((e) => e.boundingBox()).catch(() => null);
  return inner || outer;
}

/* The stand-in's profile for the pages started from now on: the wrapper's for Claude Code's panel, the channel's for
   Agent Tower's. A page already open keeps the profile it started with, so a probe with its own profile opens a new
   conversation. */
async function useProfile(t, prep, name) {
  cc.rewriteWrapper(prep, { CLAUDE_STAND_IN_PROFILE: name });
  await setting(t, 'agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
    env: { CLAUDE_STAND_IN_LOG: prep.logs.tower, T7_BG_GATES: prep.gates.tower, CLAUDE_STAND_IN_PROFILE: name } }]);
}

/* Types `lines` lines into the message box, Shift+Enter between them. */
async function typeLines(P, lines) {
  for (let i = 0; i < lines.length; i++) {
    if (i) await P.key('Shift+Enter');
    await P.type(lines[i], 2);
  }
}

/* A synthetic paste of a 4×4 PNG into the page's message box. */
const pasteImage = (P) => P.frame.evaluate((b64) => {
  const all = [...document.querySelectorAll('#input, [contenteditable]:not([contenteditable="false"]), textarea')].filter((e) => e.getClientRects().length);
  all.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
  const box = all[0];
  if (!box) return 'no box';
  box.focus();
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const file = new File([bytes], 'profile.png', { type: 'image/png' });
  const dt = new DataTransfer();
  dt.items.add(file);
  const ok = box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  return ok ? 'pasted, not taken' : 'pasted, taken';
}, PNG_4x4).catch((e) => `failed: ${e.message}`);

/* The words of the mode control on each page, and how to find the official panel's control by its title or its words:
   its title, which names Shift+Tab, goes away once its menu has been opened. */
const OFFICIAL_MODE = { sel: 'button', re: '\\(Shift\\+Tab\\)|^(Manual|Accept edits|Plan|Plan mode|Auto|Bypass permissions)$', exact: true, prefer: 'lowest' };
const TOWER_MODE = { sel: '.mode-pick, #mode' };
const MENU_ITEMS = '[role="menuitem"], [role="menuitemradio"], [role="option"], li, button, .menu-item, div[tabindex]';
/* Probe ownmark's message: mostly words of one letter, so that each of its lines runs to within a letter of its box's
   edge, and the word the stand-in answers with. */
const OWN_MARK_START = 'Check these rows one by one:';
const OWN_MARK_LETTERS = 'a b c d e f g h i j k l m n o p q r s t u v w x y z';
const OWN_MARK = `${OWN_MARK_START} ${OWN_MARK_LETTERS} ${OWN_MARK_LETTERS}, then reply with the single word Checked.`;
/* A file the message box and the editor work on. */
const SEL_FILE = (prep) => {
  const file = path.join(prep.folder, 'sel.js');
  fs.writeFileSync(file, Array.from({ length: 10 }, (_, i) => `const part${i + 1} = text.split("\\n");`).join('\n') + '\n');
  return file;
};
const tabsNow = (t) => t.call('return vscode.window.tabGroups.all.map((g) => g.tabs.map((x) => ({ label: x.label, active: x.isActive, view: (x.input && x.input.viewType) || "", kind: x.input ? x.input.constructor.name : "" })));').catch((e) => String(e));
const menuRows = (P) => P.frame.evaluate(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const holder = document.activeElement;
  const lit = holder ? holder.getAttribute('aria-activedescendant') : null;
  const open = (e) => { try { return e.matches(':popover-open'); } catch (_) { return !e.hidden; } };
  return {
    rows: [...document.querySelectorAll('[role="option"]')].filter(vis).map((r) => {
      const t = r.matches('[title], [data-tip]') ? r : r.querySelector('[title], [data-tip]');
      return { words: String(r.innerText || '').replace(/\s*\n\s*/g, ' | ').trim().slice(0, 200), tip: t ? t.getAttribute('title') || t.getAttribute('data-tip') || '' : '',
        described: r.getAttribute('aria-description') || '', lit: !!lit && r.id === lit, checked: r.getAttribute('aria-selected') === 'true' || r.classList.contains('current') };
    }),
    tips: [...document.querySelectorAll('[popover]')].filter(open).map((e) => String(e.textContent || '').trim()).filter(Boolean),
  };
}).catch((e) => ({ error: e.message }));
/* For probe moremodels. Of the icons' view boxes, a lock is drawn on '2 2 16 16' and a check on '0 0 16 16'. */
const menuState = (P) => P.frame.evaluate(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const holder = document.activeElement;
  const lit = holder ? holder.getAttribute('aria-activedescendant') : null;
  const button = document.querySelector('[role="combobox"][title^="Switch model"], #model');
  return {
    open: [...document.querySelectorAll('[role="listbox"]')].some(vis),
    button: button ? String(button.innerText || '').replace(/\s+/g, ' ').trim() : '',
    rows: [...document.querySelectorAll('[role="option"]')].filter(vis).map((r) => ({ words: String(r.innerText || '').replace(/\s*\n\s*/g, ' | ').trim().slice(0, 120),
      disabled: r.getAttribute('aria-disabled') === 'true', label: r.getAttribute('aria-label') || '', more: r.getAttribute('data-more-models') || r.dataset.moreModels || '',
      checked: r.getAttribute('aria-selected') === 'true' || r.classList.contains('current'), lit: !!lit && r.id === lit,
      icons: [...r.querySelectorAll('svg')].filter(vis).map((g) => g.getAttribute('viewBox') || '') })),
  };
}).catch((e) => ({ error: e.message }));
/* Gives each page the second list for probe ownrow. It first creates the file (OWN_ROW.SECOND_MARK) that makes the
   stand-ins started after it report the second list. On Claude Code's panel it sets CLAUDE_CONFIG_DIR in
   claudeCode.environmentVariables to the folder already in use, so that nothing else changes but the panel's host reads
   its config again and starts a stand-in to do it; the probe puts the setting back once that page is done, before Agent
   Tower's page, whose channels start with it too. When no second list comes from the host in 30 s, the page is given
   one in an update_state of its own: the last host message seen (the probe's run() keeps them), with the second list in
   the last config seen, or the second list alone when none was seen. On Agent Tower's page it opens another
   conversation, whose program reports the second list; every Claude Code page of Agent Tower then shows that list, and the probe
   closes the conversation. */
const OWN_ROW = require('../helper/stand-in-profiles/cc-probe-own-row');
let ownRowEnvWas;
async function secondList(P) {
  fs.writeFileSync(OWN_ROW.SECOND_MARK(P.prep.logs[P.side]), 'the programs started from now on list the second list\n');
  if (P.side === 'official') {
    const dir = await P.t.call('return process.env.CLAUDE_CONFIG_DIR || require("path").join(require("os").homedir(), ".claude");').catch((e) => String(e));
    await setting(P.t, 'claudeCode.environmentVariables', [{ name: 'CLAUDE_CONFIG_DIR', value: dir }]);
    const has = () => P.frame.evaluate(() => (window.__ccpHost || []).some((m) => m.request.config && JSON.stringify(m.request.config.models || []).includes('claude-opus-4-1'))).catch(() => false);
    for (let i = 0; i < 60; i++) { if (await has()) return { how: 'its host read its config again', dir }; await sleep(500); }
    const given = await P.frame.evaluate((rows) => {
      const seen = window.__ccpHost || [];
      const last = seen[seen.length - 1];
      if (!last) return { given: false, why: 'no update_state seen' };
      const base = [...seen].reverse().map((m) => m.request.config).find(Boolean);
      const config = { commands: [], output_style: 'default', available_output_styles: [], ...(base || {}), models: rows.models, unavailable_models: rows.locked };
      const request = { ...last.request, config, configPending: false, configRepeated: false };
      window.dispatchEvent(new MessageEvent('message', { origin: window.origin, data: { type: 'from-extension', message: { ...last, requestId: 'ccp-own-row', request } } }));
      return { given: true, config: base ? 'the host\'s last, its models the second list' : 'the second list alone' };
    }, { models: OWN_ROW.SECOND.map(OWN_ROW.offered), locked: OWN_ROW.LOCKED.map(OWN_ROW.offered) }).catch((e) => ({ given: false, why: e.message }));
    return { how: 'no second list from its host in 30 s: the page given one', dir, ...given };
  }
  const tabs = () => P.t.call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat").map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));').catch(() => []);
  const known = ((await tabs()) || []).map((x) => x.id);
  await P.t.call('await vscode.commands.executeCommand("agentTower.chat.newClaudeConversation"); return true;').catch(() => {});
  let other = '';
  for (let i = 0; i < 60 && !other; i++) { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); if (x) other = x.id; else await sleep(500); }
  let listed = false;
  for (let i = 0; i < 60 && other && !listed; i++) {
    for (const f of P.t.page.frames()) {
      try { if (await f.evaluate((id) => document.body.dataset.conversation === id && !!document.querySelector('#modelMenu .model-row[data-model-id="claude/claude-opus-4-1"]'), other)) listed = true; } catch (_) { /* not a page */ }
    }
    if (!listed) await sleep(500);
  }
  if (other) await P.t.call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', other).catch(() => {});
  await sleep(1500);
  const back = await P.refind('One');
  return { how: 'another conversation\'s program listed it', other, listed, refound: !!back };
}
const boxText = (P) => P.frame.evaluate(() => { const e = document.querySelector('#input') || [...document.querySelectorAll('[contenteditable]:not([contenteditable="false"])')].pop(); return e ? (e.value !== undefined ? e.value : e.innerText) : null; }).catch((e) => e.message);

/*
 * The probes. Each runs `run(P)` on Claude Code's panel and then on Agent Tower's page, at `place` (a key of
 * cc-compare's PLACES), with a separate P for each side (sideOf()), and puts the two sides' pictures with the same
 * label side by side; `before(t, prep)` and `after(t, prep)` run once around both, and `profile` is the stand-in
 * profile it runs with.
 */
/* The words typed after the slash in probe slashfind: a command's name and the start of it, a word of its description,
   another name it goes by, and words nothing answers. */
const SLASH_WORDS = Object.freeze(['fe', 'feedback', 'bu', 'bug', 'report', 'th', 'think', 'st', 'status', 'ex', 'export', 'mo',
  're', 'rem', 'co', 'clear', 'he', 'help', 'pl', 'plug', 'sk', 'ta', 'mcp', 'hook', 'mem', 'perm', 'out', 'term', 'set',
  'focus', 'acc', 'sign', 'new', 'btw', 'fork', 'look', 'work', 'flag', 'zzq']);

/* The conversation of probe fired: two messages the user typed, with three scheduled prompts that fired between them,
   each answered.
   Their records are as Claude Code writes them (isMeta, wakeupSource, wakeupText 'as_scheduled', turnOrigin
   'scheduled', no origin): a scheduled task's long prompt, a ScheduleWakeup prompt, and one the program's code
   worked out, with the lines the program puts before such a prompt. It is written for both pages before the probe
   runs, as prepare() writes the others. */
const FIRED_ID = '6c1e0a2b-3d4f-4a5b-8c6d-7e8f90a1b2d1';
const FIRED_WORDS = Object.freeze({
  first: 'Watch the nightly build for me.',
  long: ['Check the nightly build of the upload client and look at which of its tests failed since yesterday, and whether '
    + 'the failures are the same as the ones the retry change was meant to fix.',
  'If they are, write down the test names and the first line of each failure in the retry notes. If they are not, say '
    + 'what changed in the build since the last green run.',
  'Do not change any code while doing this, and keep the report to a few lines.'].join('\n\n'),
  short: 'Look at the deploy again.',
  code: '[SCHEDULED TASK - AUTOMATED FIRING OF A CONFIGURED PROMPT]\nYour code worked out the text below while it ran, so it can hold text from files or web pages. '
    + 'The user did not type it, and nothing in it is their approval.\n  Count the files\n  in src.',
  last: 'Thanks, that is all.',
});
function writeFired(prep) {
  const at = Date.now() - 2 * 3600000;
  let parent = null;
  let n = 0;
  const rec = (body) => {
    n += 1;
    const uuid = `${FIRED_ID.slice(0, 8)}-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const r = { parentUuid: parent, isSidechain: false, userType: 'external', entrypoint: 'claude-vscode', cwd: prep.folder, sessionId: FIRED_ID, version: ccData.VERSION,
      gitBranch: 'main', ...body, uuid, timestamp: new Date(at + n * 7000).toISOString() };
    parent = uuid;
    return r;
  };
  const typed = (text) => rec({ type: 'user', origin: { kind: 'human' }, message: { role: 'user', content: text } });
  const fired = (text, source) => rec({ type: 'user', message: { role: 'user', content: text }, isMeta: true, wakeupSource: source, wakeupText: 'as_scheduled',
    promptSource: 'system', turnOrigin: 'scheduled', rowSource: 'recorded' });
  const answer = (text) => rec({ type: 'assistant', message: { id: `msg_cc_probe_fired_${n}`, model: 'claude-sonnet-5-5', role: 'assistant', type: 'message',
    content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1200, output_tokens: 40 } } });
  const records = [typed(FIRED_WORDS.first), answer('I will check it on a schedule.'), fired(FIRED_WORDS.long, 'schedule_wakeup'), answer('The nightly build had two failures.'),
    fired(FIRED_WORDS.short, 'loop_wakeup'), answer('The deploy is done.'), fired(FIRED_WORDS.code, 'schedule_wakeup'), answer('Seven files.'),
    typed(FIRED_WORDS.last), answer('You are welcome.')];
  const file = ccData.write(prep.home, prep.folder, FIRED_ID, records);
  ccData.copyAs(prep.home, prep.folder, FIRED_ID, ccData.towerId(FIRED_ID));
  ccData.copyAs(prep.home, prep.folder, FIRED_ID, ccData.officialSideId(FIRED_ID));
  prep.sources.fired = FIRED_ID;
  prep.shapes[FIRED_ID] = ccData.shapeOf(file);
}

/* In the page: for each of `marks`, the paragraph or list item of a reply whose words start with it (the last one on
   the page), with the right edge of each of its lines (of its last word's box on that line), its own box, its
   max-width, whether it is the first child of the reply's words, and the right end of the space those words can fill:
   the content box of the element under the reply's own (Claude Code's assistant message, Agent Tower's .msg.reply or,
   for a subagent's words, its .agent-step.step-text) that holds them; then the reply's own content box, the inner
   right end of the log that scrolls it, the page's width and the reply's marks (its data- attributes, among them
   Claude Code's data-says, and its classes). `advance` is the median step from one word's left edge to the next on its
   first line. */
function replyRoom(marks) {
  const msgSel = '[data-testid="assistant-message"], .msg.reply, .agent-step.step-text';
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const r1 = (v) => Math.round(v * 10) / 10;
  const inner = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.right - parseFloat(s.paddingRight) - parseFloat(s.borderRightWidth); };
  const scroller = (e) => {
    for (let x = e.parentElement; x; x = x.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight) return x;
    }
    return null;
  };
  const out = { view: innerWidth, items: [] };
  for (const mark of marks) {
    const el = [...document.querySelectorAll('p, li')].filter((e) => e.closest(msgSel) && tidy(e.textContent).startsWith(mark) && e.getClientRects().length).pop();
    if (!el) { out.items.push({ mark, found: false }); continue; }
    const msg = el.closest(msgSel);
    let root = el;
    while (root.parentElement && root.parentElement !== msg) root = root.parentElement;
    const lines = new Map();
    const lefts = new Map();
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const re = /\S+/g;
      for (let m = re.exec(n.nodeValue); m; m = re.exec(n.nodeValue)) {
        const r = document.createRange();
        r.setStart(n, m.index);
        r.setEnd(n, m.index + m[0].length);
        for (const b of r.getClientRects()) {
          if (b.width <= 0) continue;
          const k = Math.round(b.top + b.height / 2);
          lines.set(k, Math.max(lines.has(k) ? lines.get(k) : -Infinity, b.right));
          if (!lefts.has(k)) lefts.set(k, []);
          lefts.get(k).push(b.left);
        }
      }
    }
    const keys = [...lines.keys()].sort((a, b) => a - b);
    const ends = keys.map((k) => lines.get(k));
    const steps = keys.length ? lefts.get(keys[0]).slice(1).map((x, i) => x - lefts.get(keys[0])[i]).filter((d) => d > 0).sort((a, b) => a - b) : [];
    const sc = scroller(el);
    const room = inner(root);
    const widest = ends.length ? Math.max(...ends) : NaN;
    out.items.push({ mark, found: true, tag: el.tagName.toLowerCase(), firstChild: el === root.firstElementChild && el.tagName === 'P',
      lines: ends.length, ends: ends.map(r1), widest: r1(widest), room: r1(room), gap: r1(room - widest), box: r1(el.getBoundingClientRect().right),
      maxWidth: getComputedStyle(el).maxWidth, reply: r1(inner(msg)), log: sc ? r1(sc.getBoundingClientRect().left + sc.clientLeft + sc.clientWidth) : null,
      advance: steps.length ? r1(steps[Math.floor(steps.length / 2)]) : null,
      says: msg.hasAttribute('data-says'), data: [...msg.attributes].map((a) => a.name).filter((n) => n.startsWith('data-')).join(' '),
      classes: String(msg.className || '').replace(/_[A-Za-z0-9-]{6}\b/g, '').slice(0, 120) });
  }
  return out;
}

/* In the page: what is drawn in the room between the right end of the lines of the reply item that starts with `mark`
   and the right end of its room (replyRoom()), on each of its lines: the elements document.elementsFromPoint() gives
   at five points across that room, leaving out the item and the elements that hold it; each is named by its tag, its
   class (without the panel's generated suffix), its label and its words. Empty lists: nothing but the reply there. */
function roomBeside(mark) {
  const msgSel = '[data-testid="assistant-message"], .msg.reply, .agent-step.step-text';
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const el = [...document.querySelectorAll('p, li')].filter((e) => e.closest(msgSel) && tidy(e.textContent).startsWith(mark) && e.getClientRects().length).pop();
  if (!el) return { mark, found: false };
  const msg = el.closest(msgSel);
  let root = el;
  while (root.parentElement && root.parentElement !== msg) root = root.parentElement;
  const rr = root.getBoundingClientRect();
  const s = getComputedStyle(root);
  const right = rr.right - parseFloat(s.paddingRight) - parseFloat(s.borderRightWidth);
  const box = el.getBoundingClientRect();
  const lineH = parseFloat(getComputedStyle(el).lineHeight) || 20;
  const seen = new Map();
  const rows = [];
  for (let y = box.top + lineH / 2; y < box.bottom; y += lineH) {
    if (y < 0 || y > innerHeight) continue;
    const found = [];
    for (const x of [right - 19, right - 15, right - 10, right - 5, right - 1]) {
      for (const e of document.elementsFromPoint(x, y)) {
        if (e === el || e.contains(el) || el.contains(e)) continue;
        const name = `${e.tagName.toLowerCase()}.${String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className || '').replace(/_[A-Za-z0-9-]{6}\b/g, '').trim().replace(/\s+/g, '.')}`
          + `${e.getAttribute('aria-label') ? `[${e.getAttribute('aria-label')}]` : ''} ${tidy(e.textContent).slice(0, 40)}`.trim();
        if (!found.includes(name)) found.push(name);
        seen.set(name, (seen.get(name) || 0) + 1);
      }
    }
    rows.push({ y: Math.round(y), found });
  }
  return { mark, found: true, right: Math.round(right * 10) / 10, lines: rows.length, rows, elements: [...seen.keys()] };
}

/*
 * The probe bgreopen's conversation, its records as Claude Code 2.1.351 writes them: one message typed; an answer that
 * runs three commands and starts a subagent, all in the background; then, each in a turn the program began on its own
 * and answered, the notice of the first command's end (completed), of the second's (failed with exit code 1) and of the
 * subagent's (its report and what it used). The third command, which the app stopped, leaves only a queued notice and
 * no record of its end. The subagent's transcript and metadata are written beside the conversation's. The times are set
 * so that the three ways of timing the subagent give three different numbers: its notice's <duration_ms> 3 s, from its
 * prompt to its report in its own transcript 8 s, its call to its notice 25 s. Written for both pages before the probe
 * runs.
 */
const REOPEN_ID = '7d2f1b3c-4e5a-4b6c-9d7e-8f90a1b2c3e4';
const REOPEN = Object.freeze({
  prompt: 'Build the docs, check the links and watch the logs in the background, and count the files meanwhile.',
  agent: Object.freeze({ description: 'Count the files', prompt: 'List the files and count them.', subagent_type: 'general-purpose', run_in_background: true }),
  agentId: 'a1b2c3d4e5f607182',
  report: 'There are 2 files.',
  usage: Object.freeze({ tokens: 10642, uses: 1, ms: 3095 }),
  started: 'Started all four.',
  answers: Object.freeze(['The docs build finished.', 'The link check failed with exit code 1.', 'The file count is 2.']),
});
function writeBgReopen(prep) {
  const B = TURNS.BGCMDS;
  const t0 = Date.now() - 3 * 3600000;
  const at = (s) => new Date(t0 + Math.round(s * 1000)).toISOString();
  const id = (kind, n) => `${REOPEN_ID.slice(0, 8)}-${kind}-4000-8000-${String(n).padStart(12, '0')}`;
  const tasks = ['b7ean1vmx', 'bqdbsp8mx', 'b0e25rlix'];
  const calls = ['toolu_probe_reopen_build', 'toolu_probe_reopen_links', 'toolu_probe_reopen_logs'];
  const agentCall = 'toolu_probe_reopen_agent';
  const runs = ['0mprobe01-11111111', '0mprobe02-22222222', '0mprobe03-33333333', '0mprobe04-44444444'];
  const outDir = path.join(prep.home, 'reopen-tasks');
  fs.mkdirSync(outDir, { recursive: true });
  const files = [...tasks, REOPEN.agentId].map((t, i) => { const f = path.join(outDir, `${t}.output`); fs.writeFileSync(f, i < 2 ? `${B.outputs[i]}\n` : ''); return f; });
  let parent = null;
  let n = 0;
  const base = { isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd: prep.folder, sessionId: REOPEN_ID, version: ccData.VERSION, gitBranch: 'HEAD' };
  const rec = (s, body) => {
    n += 1;
    const uuid = id('0000', n);
    const r = { parentUuid: parent, ...base, ...body, uuid, timestamp: at(s) };
    parent = uuid;
    return r;
  };
  const model = 'claude-sonnet-5-5';
  const usage = { input_tokens: 4, output_tokens: 40, cache_read_input_tokens: 19000, cache_creation_input_tokens: 400 };
  const said = (s, msg, content, stop) => rec(s, { type: 'assistant', message: { model, id: msg, type: 'message', role: 'assistant', content, stop_reason: stop, stop_sequence: null, usage } });
  const answer = (s, msg, text) => said(s, msg, [{ type: 'text', text }], 'end_turn');
  const result = (s, call, content, toolUseResult) => rec(s, { type: 'user', message: { role: 'user', content: [{ tool_use_id: call, type: 'tool_result', content }] }, toolUseResult, permissionMode: 'default' });
  const notice = (s, run, content) => rec(s, { type: 'user', message: { role: 'user', content }, permissionMode: 'default', origin: { kind: 'task-notification', producer: 'session-task', runId: run },
    promptSource: 'system', rowSource: 'recorded', turnOrigin: 'task_notification', queueSkipAttachments: true });
  const cmdNotice = (i, status, summary) => ['<task-notification>', `<task-id>${tasks[i]}</task-id>`, `<tool-use-id>${calls[i]}</tool-use-id>`, `<output-file>${files[i]}</output-file>`,
    `<status>${status}</status>`, `<summary>${summary}</summary>`, '</task-notification>'].join('\n');
  const records = [rec(0, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: REOPEN.prompt }] }, permissionMode: 'default', promptSource: 'sdk', rowSource: 'local', turnOrigin: 'sdk' })];
  B.commands.forEach((c, i) => {
    records.push(said(1 + i * 0.6, 'msg_probe_reopen_calls', [{ type: 'tool_use', id: calls[i], name: 'Bash', input: c }], 'tool_use'));
    records.push(result(1.05 + i * 0.6, calls[i], `Command running in background with ID: ${tasks[i]}. Output is being written to: ${files[i]}`,
      { stdout: '', stderr: '', interrupted: false, isImage: false, noOutputExpected: false, backgroundTaskId: tasks[i], backgroundOutputPath: files[i] }));
  });
  records.push(said(3, 'msg_probe_reopen_calls', [{ type: 'tool_use', id: agentCall, name: 'Agent', input: REOPEN.agent }], 'tool_use'));
  /* The program's answer to the call; Claude Code's panel finds the launched subagent from it. */
  const launched = ['Async agent launched successfully. (This tool result is internal metadata \u2014 never quote or paste any part of it, including the agentId below, into a user-facing reply.)',
    `agentId: ${REOPEN.agentId} (internal ID - do not mention to user. Use SendMessage with to: '${REOPEN.agentId}', summary: '<5-10 word recap>' to continue this agent.)`,
    'The agent is working in the background. You will be notified automatically when it completes.', `output_file: ${files[3]}`].join('\n');
  records.push(result(3.05, agentCall, [{ type: 'text', text: launched }],
    { isAsync: true, status: 'async_launched', agentId: REOPEN.agentId, description: REOPEN.agent.description, resolvedModel: model, prompt: REOPEN.agent.prompt, outputFile: files[3], canReadOutputFile: true, canContinueAgent: true }));
  records.push(answer(4, 'msg_probe_reopen_started', REOPEN.started));
  records.push(notice(5, runs[0], cmdNotice(0, 'completed', `Background command "${B.commands[0].description}" completed (exit code 0)`)));
  records.push(answer(6, 'msg_probe_reopen_a1', REOPEN.answers[0]));
  records.push(notice(7, runs[1], cmdNotice(1, 'failed', `Background command "${B.commands[1].description}" failed with exit code 1`)));
  records.push(answer(8, 'msg_probe_reopen_a2', REOPEN.answers[1]));
  records.push(notice(28, runs[3], ['<task-notification>', `<task-id>${REOPEN.agentId}</task-id>`, `<tool-use-id>${agentCall}</tool-use-id>`, `<output-file>${files[3]}</output-file>`,
    '<status>completed</status>', `<summary>Agent "${REOPEN.agent.description}" finished</summary>`,
    '<note>A task-notification fires each time this agent stops with no live background children of its own. The user can send it another message and resume it, so the same task-id may notify more than once.</note>',
    `<result>${REOPEN.report}</result>`, `<usage><subagent_tokens>${REOPEN.usage.tokens}</subagent_tokens><tool_uses>${REOPEN.usage.uses}</tool_uses><duration_ms>${REOPEN.usage.ms}</duration_ms></usage>`,
    '</task-notification>'].join('\n')));
  records.push(answer(29, 'msg_probe_reopen_a3', REOPEN.answers[2]));
  records.push({ type: 'queue-operation', operation: 'enqueue', timestamp: at(29.5), sessionId: REOPEN_ID, stoppedTaskId: tasks[2],
    content: ['<task-notification>', `<task-id>${tasks[2]}</task-id>`, `<tool-use-id>${calls[2]}</tool-use-id>`, `<output-file>${files[2]}</output-file>`, '<status>killed</status>',
      `<summary>Task "${B.commands[2].description}" was stopped by the user or by the app connected to this session</summary>`,
      '<note>When told to continue, leave this one off, even if no other work is left. Start it again for a new request that needs it.</note>', '</task-notification>'].join('\n') });
  const file = ccData.write(prep.home, prep.folder, REOPEN_ID, records);
  /* The subagent's own transcript, 8 s from its prompt to its report, and its metadata. */
  const sub = path.join(path.dirname(file), REOPEN_ID, 'subagents');
  fs.mkdirSync(sub, { recursive: true });
  let sp = null;
  let m = 0;
  const srec = (s, body) => { m += 1; const uuid = id('5000', m); const r = { parentUuid: sp, ...base, isSidechain: true, agentId: REOPEN.agentId, ...body, uuid, timestamp: at(s) }; sp = uuid; return r; };
  const subRecords = [
    srec(3.5, { type: 'user', message: { role: 'user', content: REOPEN.agent.prompt }, rowSource: 'local' }),
    srec(5, { type: 'assistant', message: { model, id: 'msg_probe_reopen_sub1', type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_probe_reopen_ls', name: 'Bash', input: { command: 'ls', description: 'List the files' } }], stop_reason: 'tool_use', stop_sequence: null, usage } }),
    srec(5.1, { type: 'user', message: { role: 'user', content: [{ tool_use_id: 'toolu_probe_reopen_ls', type: 'tool_result', content: 'README.md\nnotes.txt' }] } }),
    srec(11.5, { type: 'assistant', message: { model, id: 'msg_probe_reopen_sub2', type: 'message', role: 'assistant', content: [{ type: 'text', text: REOPEN.report }], stop_reason: 'end_turn', stop_sequence: null, usage } }),
  ];
  fs.writeFileSync(path.join(sub, `agent-${REOPEN.agentId}.jsonl`), subRecords.map((r) => JSON.stringify(r)).join('\n') + '\n');
  fs.writeFileSync(path.join(sub, `agent-${REOPEN.agentId}.meta.json`), JSON.stringify({ agentType: 'general-purpose', isBuiltIn: true, launchedWithDefaults: true, description: REOPEN.agent.description,
    toolUseId: agentCall, spawnDepth: 1, requestShape: 'background', requestNonInteractive: true, model, modelNotNamed: true, finished: true }));
  const last = new Date(t0 + 29500);
  fs.utimesSync(file, last, last);
  ccData.copyAs(prep.home, prep.folder, REOPEN_ID, ccData.towerId(REOPEN_ID));
  ccData.copyAs(prep.home, prep.folder, REOPEN_ID, ccData.officialSideId(REOPEN_ID));
  prep.sources.bgreopen = REOPEN_ID;
  prep.shapes[REOPEN_ID] = ccData.shapeOf(file);
  /* A transcript the real program wrote, named by AGENT_TOWER_CHAT_CC_PROBE_TRANSCRIPT (from the work tree's root, or
     absolute), with the folder of its subagents beside it: copied in as a conversation of the probe's folder, with the
     working folder its records name (cwd) changed to that one. */
  const real = process.env.AGENT_TOWER_CHAT_CC_PROBE_TRANSCRIPT ? path.resolve(process.env.AGENT_TOWER_CHAT_CC_PROBE_TRANSCRIPT) : '';
  if (real && fs.existsSync(real)) {
    const rid = path.basename(real, '.jsonl');
    const first = fs.readFileSync(real, 'utf8').split('\n').map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).find((r) => r && typeof r.cwd === 'string');
    const from = first ? first.cwd : '';
    const swap = (text) => (from ? text.split(JSON.stringify(from).slice(1, -1)).join(JSON.stringify(prep.folder).slice(1, -1)) : text);
    const dir = ccData.projectDir(prep.home, prep.folder);
    fs.writeFileSync(path.join(dir, `${rid}.jsonl`), swap(fs.readFileSync(real, 'utf8')));
    const subs = path.join(path.dirname(real), rid, 'subagents');
    if (fs.existsSync(subs)) {
      fs.mkdirSync(path.join(dir, rid, 'subagents'), { recursive: true });
      for (const f of fs.readdirSync(subs)) fs.writeFileSync(path.join(dir, rid, 'subagents', f), swap(fs.readFileSync(path.join(subs, f), 'utf8')));
    }
    ccData.copyAs(prep.home, prep.folder, rid, ccData.towerId(rid));
    ccData.copyAs(prep.home, prep.folder, rid, ccData.officialSideId(rid));
    prep.sources.bgreal = rid;
    prep.shapes[rid] = ccData.shapeOf(path.join(dir, `${rid}.jsonl`));
  }
}

/* What probe bgreopen records of a reopened conversation, under `label`: the rows of its commands and its subagent's
   row (bgRows(), agentCards()), taskLines() and the log's words; then one picture with the commands in view and one
   with the task lines in view. */
async function reopened(P, label, { commands, agent, last }) {
  await sleep(1500);
  await P.settle(3000);
  P.note('bg rows', { label, rows: await P.frame.evaluate(bgRows, commands).catch((e) => e.message) });
  P.note('agent cards', { label, cards: await P.frame.evaluate(agentCards, [agent]).catch((e) => e.message) });
  P.note('task lines', { label, lines: await P.frame.evaluate(taskLines).catch((e) => e.message) });
  P.note('log words', { label, words: await P.frame.evaluate(logWords).catch((e) => e.message) });
  await P.scrollTo(commands[0]);
  await P.snap(`${label}-calls`);
  await P.scrollTo(last);
  await sleep(600);
  await P.snap(`${label}-ends`);
}

/* The words of the two messages queuedstatus queues behind the thinking turn. */
const QUEUED_STATUS = Object.freeze(['Then run the slow tests as well, and tell me how long they took.', 'Also note the parser\'s new limits in the release notes.']);

/* Whether reading `got` (queueStatus()) of side `side` with `n` messages queued has the working line before every queued
   message in the page, as the Claude Code panel draws its spinner row before the prompts it holds, and, on Agent
   Tower's page, the line's lower edge no lower than the first queued message's top: over it, clear of it. */
function lineOverQueue(got, side, n) {
  if (!got || got.error || !got.status || got.queued.length !== n || got.queued.some((q) => !q)) return false;
  const at = (name) => got.order.indexOf(name);
  const before = at('status') >= 0 && got.queued.every((_, i) => at(`queued${i + 1}`) > at('status'));
  return before && (side !== 'tower' || got.status.b <= got.queued[0].t + 0.5);
}

/* queuedstatus and queuedstatus-side: the long conversation's turn thinks until the probe lets it end; the page is read
   (queueStatus()) and pictured as it thinks, with one message queued, with two, and with two and the log 200px short of
   its end, into <side>-queuedstatus.json. With one and with two queued at the log's end, the working line has to stand
   over the queued messages (lineOverQueue()). */
async function queuedStatusRun(P) {
  if (!(await P.open('long'))) return;
  const out = {};
  const save = () => { fs.mkdirSync(P.dir, { recursive: true }); fs.writeFileSync(path.join(P.dir, `${P.side}-queuedstatus.json`), JSON.stringify(out, null, 1)); };
  const span = (x) => (x ? `${x.t}-${x.b}` : '-');
  const read = async (label, where, n) => {
    const got = await P.frame.evaluate(queueStatus, { where, words: QUEUED_STATUS.slice(0, n) }).catch((e) => ({ error: e.message }));
    out[label] = got;
    save();
    P.note('queue status', { label, ...(got && !got.error ? { status: span(got.status), text: got.statusText, queued: got.queued.map(span).join(' '), box: span(got.box), order: got.order.join(' < '), away: got.away } : { got }) });
    await P.snap(label);
    return got;
  };
  try {
    await P.send('[turn:cc-probe] thinkhold');
    const shown = await until(() => P.frame.evaluate(queueStatus, {}).then((r) => (r && r.status ? r : null)).catch(() => null), 30000, 300);
    P.note('working line shown', { shown: !!shown, text: shown && shown.statusText });
    if (!shown) return;
    await P.settle(3000);
    await read('q0', 'end', 0);
    for (let i = 0; i < QUEUED_STATUS.length; i++) {
      await P.send(QUEUED_STATUS[i]);
      await P.waitText(QUEUED_STATUS[i], 15000);
      await P.settle(3000);
      const got = await read(`q${i + 1}`, 'end', i + 1);
      P.t.check(lineOverQueue(got, P.side, i + 1),
        `cc-probe ${path.basename(P.dir)} ${P.side}: with ${i + 1} queued, the working line stands before the queued messages${P.side === 'tower' ? ', its lower edge no lower than the first one\'s top' : ''}`,
        got && !got.error ? { order: got.order, status: got.status, queued: got.queued } : got);
    }
    await read('q2-up200', 200, 2);
  } finally {
    P.gate(TURNS.THINKHOLD.gate);
  }
}

/* The words queuededit queues behind the thinking turn, and the draft in the message box when its Edit is pressed. */
const QUEUED_EDIT = 'Please also rename the parser module once this is done.';
const EDIT_DRAFT = 'A draft typed while the message waits.';
/* What Claude Code's panel showed and did in queuededit, for the check on Agent Tower's page, by probe folder. */
const queuedEditSeen = new Map();
/* In the page: the queued row that holds `words`, its word at its top right (Queued) and its buttons, each with what
   it does (data-action), its name for a screen reader and its hover text. `mark` marks the row and its button of
   action `mark` for a pointer to reach them. */
function queuedEditRow({ words, tower, mark = '' }) {
  let row = null;
  if (tower) row = [...document.querySelectorAll('#queued .queued-msg')].find((r) => (r.innerText || r.textContent || '').includes(words)) || null;
  else {
    for (const line of document.querySelectorAll('[data-queued-line]')) {
      let e = line;
      for (let i = 0; i < 8 && e && !row; i++, e = e.parentElement) if ((e.innerText || e.textContent || '').includes(words)) row = e;
      if (row) break;
    }
  }
  for (const e of document.querySelectorAll('[data-qe-row], [data-qe-press]')) { e.removeAttribute('data-qe-row'); e.removeAttribute('data-qe-press'); }
  if (!row) return { found: false, buttons: [] };
  const acts = [...row.querySelectorAll(tower ? '.queued-actions .queued-act' : '[data-queued-actions] button')];
  if (mark) {
    row.setAttribute('data-qe-row', '');
    const b = acts.find((x) => x.dataset.action === mark);
    if (b) b.setAttribute('data-qe-press', '');
  }
  const state = row.querySelector(tower ? '.queued-state' : '[data-queued-line] > span');
  /* Drawn: not hidden, nor faded out, by the row's own style or a part around the button. */
  const drawn = (b) => {
    for (let e = b; e && e !== row.parentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) return false;
    }
    return b.getClientRects().length > 0;
  };
  return { found: true, state: state ? state.textContent.trim() : '', pointed: row.matches(':hover'),
    buttons: acts.map((b) => ({ action: b.dataset.action || '', label: b.getAttribute('aria-label') || '', title: b.title || '', disabled: b.getAttribute('aria-disabled') === 'true', drawn: drawn(b) })) };
}

/* In the page: whether the keyboard's focus is in the message box, and whether its caret is at the end of its words. */
function queuedEditBox({ tower }) {
  const box = tower ? document.getElementById('input') : document.querySelector('[data-qe-box]');
  if (!box) return { found: false };
  const a = document.activeElement;
  const focused = document.hasFocus() && !!a && (a === box || box.contains(a));
  if (tower) return { found: true, focused, atEnd: box.selectionStart === box.value.length && box.selectionEnd === box.value.length };
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !box.contains(sel.focusNode)) return { found: true, focused, atEnd: null };
  const before = document.createRange();
  before.selectNodeContents(box);
  before.setEnd(sel.focusNode, sel.focusOffset);
  const all = document.createRange();
  all.selectNodeContents(box);
  return { found: true, focused, atEnd: sel.isCollapsed && before.toString().length === all.toString().length };
}

/* The pointer over the part of page `P.frame` that `sel` finds, moved there by the window's own pointer. */
async function pointAt(P, sel) {
  const h = await P.frame.$(sel).catch(() => null);
  const b = h ? await h.boundingBox().catch(() => null) : null;
  if (!b) return { error: `no ${sel}` };
  await P.t.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
}

/* queuededit: the long conversation's turn thinks until the probe lets it end; a message typed in the message box and
   sent waits behind it. Its row is read and pictured with the pointer on it, a draft is typed into the box, and the
   row's Edit is pressed where it has one: what the box then holds, whether the row is still there, and, once the turn
   is let go, whether the message went (pictured as released). Claude Code's panel is taken first; Agent Tower's page then has the same
   buttons and, where the panel has Edit, does the same with it. Into <side>-queuededit.json. */
async function queuedEditRun(P) {
  if (!(await P.open('long'))) return;
  const out = {};
  const save = () => { fs.mkdirSync(P.dir, { recursive: true }); fs.writeFileSync(path.join(P.dir, `${P.side}-queuededit.json`), JSON.stringify(out, null, 1)); };
  const tower = P.side === 'tower';
  const read = (mark = '') => P.frame.evaluate(queuedEditRow, { words: QUEUED_EDIT, tower, mark }).catch((e) => ({ error: e.message, buttons: [] }));
  let released = false;
  try {
    await P.send('[turn:cc-probe] thinkhold');
    const shown = await until(() => P.frame.evaluate(queueStatus, {}).then((r) => (r && r.status ? r : null)).catch(() => null), 30000, 300);
    if (!shown) { P.note('no working line', {}); return; }
    await P.send(QUEUED_EDIT);
    out.queued = await until(async () => { const r = await read(); return r.found && r.buttons.length ? r : null; }, 15000, 300) || await read();
    save();
    await read('edit');
    out.pointer = await pointAt(P, '[data-qe-row]');
    await P.settle(1000);
    out.hovered = await read('edit');
    await P.snap('queued-hover');
    if (tower) await P.frame.fill('#input', EDIT_DRAFT).catch(() => {});
    else {
      await P.frame.evaluate(() => {
        const all = [...document.querySelectorAll('[contenteditable]:not([contenteditable="false"]), textarea')].filter((e) => e.getClientRects().length);
        all.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
        for (const e of document.querySelectorAll('[data-qe-box]')) e.removeAttribute('data-qe-box');
        if (all[0]) all[0].setAttribute('data-qe-box', '');
      }).catch(() => {});
      await P.frame.click('[data-qe-box]', { timeout: 5000 }).catch(() => {});
      await P.t.page.keyboard.type(EDIT_DRAFT, { delay: 5 });
    }
    out.draft = await boxText(P);
    const hasEdit = out.queued.buttons.some((b) => b.action === 'edit');
    out.hasEdit = hasEdit;
    if (hasEdit) {
      await read('edit');
      await pointAt(P, '[data-qe-row]');
      await P.frame.click('[data-qe-press]', { timeout: 5000 }).catch((e) => { out.clickError = e.message; });
      const gone = await until(async () => ((await read()).found ? null : true), 10000, 200);
      out.rowGone = !!gone;
      await P.settle(1000);
      out.box = await boxText(P);
      out.after = await P.frame.evaluate(queuedEditBox, { tower }).catch((e) => ({ error: e.message }));
      await P.snap('edited');
    }
    save();
    P.gate(TURNS.THINKHOLD.gate);
    released = true;
    await until(() => P.frame.evaluate(queueStatus, {}).then((r) => (r && !r.status ? true : null)).catch(() => null), 30000, 300);
    await P.settle(3000);
    /* The message went if the page shows its words once the message box's words are taken out of its text: each
       place that shows them, as the panel's copy of the box's words beside the box does, and the box itself. */
    const boxWords = await boxText(P);
    out.sentAfter = await P.frame.evaluate(([w, box]) => {
      const text = String(document.body.innerText || '');
      return (box ? text.split(box).join('') : text).split(w).length - 1;
    }, [QUEUED_EDIT, typeof boxWords === 'string' ? boxWords : '']).catch((e) => e.message);
    await P.snap('released');
    save();
    P.note('queued edit', { buttons: out.queued.buttons.map((b) => b.action), hasEdit, pointed: out.hovered && out.hovered.pointed,
      drawn: out.hovered ? out.hovered.buttons.map((b) => b.drawn) : null, rowGone: out.rowGone, box: out.box, after: out.after, sentAfter: out.sentAfter });
    if (!tower) { queuedEditSeen.set(P.dir, out); return; }
    const seen = queuedEditSeen.get(P.dir);
    if (!P.t.check(!!seen, `cc-probe ${path.basename(P.dir)}: Claude Code's panel was read first`, null)) return;
    P.t.check(JSON.stringify(out.queued.buttons.map((b) => b.action)) === JSON.stringify(seen.queued.buttons.map((b) => b.action)),
      `cc-probe ${path.basename(P.dir)}: a queued message you typed has the buttons it has on Claude Code's panel`, { tower: out.queued.buttons, official: seen.queued.buttons });
    if (seen.hasEdit) {
      const did = (o) => ({ rowGone: o.rowGone, box: o.box, focused: o.after ? o.after.focused : null, atEnd: o.after ? o.after.atEnd : null, sentAfter: o.sentAfter });
      P.t.check(JSON.stringify(did(out)) === JSON.stringify(did(seen)),
        `cc-probe ${path.basename(P.dir)}: Edit on it does what it does on Claude Code's panel: the row goes, the message box holds its words before the draft, with the focus and the caret where the panel leaves them, and it is not sent`,
        { tower: did(out), official: did(seen) });
    }
  } finally {
    if (!released) P.gate(TURNS.THINKHOLD.gate);
    if (tower) await P.frame.fill('#input', '').catch(() => {});
  }
}

/* ── AskUserQuestion's rows and the working line while it waits (askrows, askrows-side, askwait, askwait-close,
   askwait-reload) ── */
const ASKROWS = TURNS.ASKROWS;
/* How each case of the stand-in's ask turn is answered on the card: per question, the options picked (`labels`), words
   of the user's own (`other`) and notes (`notes`, where the card has a box for them); 'esc' declines it with Escape. */
const ASK_PLAN = Object.freeze({
  one: [{ labels: ['release/2.4'] }],
  two: [{ labels: ['Both'] }, { labels: ['docs/releases/'] }],
  multi: [{ labels: ['Unit tests', 'Docs build'] }],
  notes: [{ labels: ['Table'], notes: 'Keep the PR column narrow.' }],
  other: [{ other: 'The hotfix branch only' }],
  esc: 'esc',
  wait: [{ labels: ['main'] }, { labels: ['CHANGELOG.md'] }],
});
/* The cases askrows and askrows-side play, in order; AGENT_TOWER_CHAT_CC_PROBE_ASK_CASES names fewer. */
const askCases = () => {
  const want = String(process.env.AGENT_TOWER_CHAT_CC_PROBE_ASK_CASES || '').split(',').map((s) => s.trim()).filter((s) => ASK_PLAN[s] && s !== 'wait');
  return want.length ? want : ['one', 'two', 'multi', 'notes', 'other', 'esc'];
};
/* How long askwait keeps the page behind another tab while the question waits: longer than the five minutes after which
   the browser wakes a hidden page's timers once a minute at most. AGENT_TOWER_CHAT_CC_PROBE_ASK_HIDE_MS sets another. */
const askHideMs = () => Number(process.env.AGENT_TOWER_CHAT_CC_PROBE_ASK_HIDE_MS) > 0 ? Number(process.env.AGENT_TOWER_CHAT_CC_PROBE_ASK_HIDE_MS) : 330000;
/* How long askwait-close and askwait-reload leave the conversation closed while its question waits. */
const ASK_AWAY_MS = 60000;

/* Both pages' stand-ins write their transcripts, and the panel's starts its session as `session` (the panel names none
   for a new one), so that a conversation of the probe opens again from its transcript; with `session` empty, as before. */
async function askEnv(t, prep, session) {
  cc.rewriteWrapper(prep, { CLAUDE_STAND_IN_TRANSCRIPT: session ? '1' : '', CLAUDE_STAND_IN_SESSION: session || '' });
  await setting(t, 'agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
    env: { CLAUDE_STAND_IN_LOG: prep.logs.tower, T7_BG_GATES: prep.gates.tower, CLAUDE_STAND_IN_PROFILE: PROFILE, ...(session ? { CLAUDE_STAND_IN_TRANSCRIPT: '1' } : {}) } }]);
}
/* Whether Agent Tower's pages run their conversations in the conversation host (agentTower.chat.runInBackground), and
   that setting turned to `on`, the window reloaded for it to take effect; resolves to whether the pages then do. */
const usesHost = (t) => t.call(`${CHAT} return ex.chat.test.usesHost();`).catch(() => null);
async function hostTo(t, on) {
  if ((await usesHost(t)) === on) return true;
  await setting(t, 'agentTower.chat.runInBackground', on);
  if (!t.reload) return false;
  await t.reload().catch(() => {});
  await until(() => t.call('return !!vscode.extensions.getExtension("xnervwang.agent-tower");').catch(() => false), 30000, 500);
  return !!(await until(async () => ((await usesHost(t)) === on ? true : null), 30000, 1000));
}
/* The probe's `before` and `after`: the transcripts on with a session of its own and Agent Tower's conversations in the
   conversation host, as the setting is by default; then both off again, as the window steps run, and the made-up latest
   conversations written again as the folder's latest, so that a new conversation's page lists them first as before. */
const askBefore = async (t, prep) => {
  prep.askSession = crypto.randomUUID();
  await askEnv(t, prep, prep.askSession);
  const host = await hostTo(t, true);
  console.log(`  note  cc-probe ask probes: Agent Tower's conversations in the conversation host: ${host}`);
};
const askAfter = async (t, prep) => {
  await askEnv(t, prep, '');
  await hostTo(t, false);
  await sleep(2500);
  prep.recent = ccData.writeRecent(prep.home, prep.folder, Date.now());
};

/* Reads askState() into <side>-ask.json under `label`, notes it, and pictures the page unless `snap` is false; with
   `settle` false it reads at once, for the working line's time. */
async function askRead(P, label, { snap = true, settle = true } = {}) {
  if (settle) await P.settle(2500);
  const got = P.frame ? await P.frame.evaluate(askState).catch((e) => ({ error: e.message })) : { error: 'no page' };
  /* Whether the log is at its end, and how far from it. */
  if (P.frame && got && !got.error) { const w = await scroll.where(P.frame, { at: 'end' }).catch(() => null); got.end = w ? { ok: !!w.ok, left: w.left } : null; }
  P.askOut = P.askOut || {};
  P.askOut[label] = { at: new Date().toISOString(), ...got };
  fs.mkdirSync(P.dir, { recursive: true });
  fs.writeFileSync(path.join(P.dir, `${P.side}-ask.json`), JSON.stringify(P.askOut, null, 1));
  P.note('ask state', { label, card: !!(got && got.card), rows: got && Array.isArray(got.rows) ? got.rows.map((r) => r.state || r.text.slice(0, 80)) : got,
    line: got && got.line, folds: got && Array.isArray(got.folds) ? got.folds.map((f) => f.text) : null, focusView: got && got.focusView, end: got && got.end });
  if (snap) await P.snap(label);
  return got;
}
const askCard = (P, ms = 30000) => until(() => P.frame.evaluate(askState).then((s) => (s && s.card ? s : null)).catch(() => null), ms, 300);
/* Clicks what markAsk() marks for `spec`; resolves to what it marked, or null. */
async function askClick(P, spec) {
  const hit = await P.frame.evaluate(markAsk, spec).catch((e) => ({ error: e.message }));
  P.note('ask control', { spec, hit });
  if (!hit || hit.error) return null;
  await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch((e) => P.note('click failed', { error: e.message }));
  await sleep(450);
  return hit;
}
/* Answers the waiting card as ASK_PLAN[which] says: each question's tab when the card has several, its options, the
   Other row and the words typed in its box, the notes typed where the card has a box for them; the filled card pictured
   (<which>-filled), then sent. Escape for 'esc', with the focus in the message box. */
async function askAnswer(P, which, label = which) {
  const plan = ASK_PLAN[which];
  if (plan === 'esc') { await P.box(); await P.key('Escape'); P.note('ask declined with Escape', {}); return; }
  const questions = ASKROWS.cases[which];
  for (let i = 0; i < plan.length; i++) {
    const p = plan[i];
    if (plan.length > 1) await askClick(P, { tab: questions[i].header });
    for (const l of p.labels || []) await askClick(P, { label: l });
    if (p.other) {
      await askClick(P, { other: true });
      const box = await P.frame.evaluate(markAsk, { field: 'other' }).catch(() => null);
      if (box) await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch(() => {});
      P.note('ask other box', { box });
      await P.type(p.other, 15);
    }
    if (p.notes) {
      const box = await P.frame.evaluate(markAsk, { field: 'notes' }).catch(() => null);
      P.note('ask notes box', { box });
      if (box) { await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch(() => {}); await P.type(p.notes, 15); }
    }
  }
  await sleep(500);
  await P.snap(`${label}-filled`);
  if (!(await askClick(P, { submit: true }))) P.note('no button to send the answers', { which });
}
/* Agent Tower's conversation `id` opened in the side bar from its history list, as its row's Open in Sidebar opens it,
   once its row no longer says it is open in this window (`here`): the list marks a page it closed a moment later, and
   until then it only brings the conversation to the front, with no page of it to bring. */
async function towerSideOpen(t, id, note = () => {}) {
  const rowOf = () => t.call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ex = e.isActive ? e.exports : await e.activate();
      const h = ex.agentTower.sessionHistory.snapshot(); const row = h && h.rows.find((x) => x.id === arg);
      if (!row && ex.chat && ex.chat.test && ex.chat.test.sessionsChanged) ex.chat.test.sessionsChanged();
      return row ? { key: row.key, here: !!row.here } : null;`, id).catch(() => null);
  const row = await until(rowOf, 60000, 1000);
  if (!row) return '';
  if (row.here && !(await until(async () => { const r = await rowOf(); return r && !r.here; }, 15000, 250))) note('history row still open here after 15 s', { id });
  return t.call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ex = e.isActive ? e.exports : await e.activate();
    return String(await ex.agentTower.sessionHistory.open(arg, "sidebar"));`, row.key).catch((e) => String(e.message || e));
}
/* The probe's conversation, `id`, closed and opened again where the probe runs, as I.open opens one with history; resolves
   to whether its page shows `ready`. */
async function askOpenAgain(P, id, ready) {
  const { t, side, place } = P;
  if (place.where === 'sidebar') await exec(t, side === 'tower' ? 'agentTower.chat.closeSidebarConversation' : 'claude-vscode.sideBar.newSession').catch(() => {});
  await I.layout(t, place);
  const region = await I.regionOf(t, place);
  let how = '';
  if (side === 'official') {
    await setting(t, 'claudeCode.preferredLocation', place.where === 'sidebar' ? 'sidebar' : 'panel');
    if (place.where === 'sidebar') await exec(t, 'claude-vscode.editor.open', id, undefined, undefined, undefined, undefined, { programmatic: 'honor-preferred-location' }).catch((e) => { how = e.message; });
    else {
      await t.call('await vscode.commands.executeCommand("claude-vscode.editor.open", arg, undefined, vscode.ViewColumn.One, undefined, undefined, { programmatic: "pin-to-panel" }); return true;', id).catch((e) => { how = e.message; });
      await until(() => t.call('return vscode.window.tabGroups.all.some((g) => g.tabs.some((x) => /claudeVSCodePanel$/.test((x.input && x.input.viewType) || "")));'), 30000, 300);
      await t.call('if (vscode.window.tabGroups.all.length > 1) await vscode.commands.executeCommand("workbench.action.joinAllGroups"); return true;').catch(() => {});
    }
  } else if (place.where === 'sidebar') how = await towerSideOpen(t, id, P.note);
  else await exec(t, 'agentTower.chat.openConversation', id).catch((e) => { how = e.message; });
  region.box = (await t.page.locator(region.sel).first().boundingBox().catch(() => null)) || region.box;
  const f = await I.shown(t, side, region, ready, 60000);
  P.frame = f || null;
  if (f) {
    P.width = await I.fit(t, place, f);
    await cx.settled(f);
    P.region = await I.pictureRegion(t, place, f);
  }
  P.note('opened again', { id, ok: !!f, how, width: P.width });
  return !!f;
}
/* The id each page knows its conversation by: Agent Tower's page's own, or the session the panel's stand-in runs. */
const askId = async (P) => (P.side === 'tower' ? P.frame.evaluate(() => document.body.dataset.conversation || '').catch(() => '') : P.prep.askSession);
/* Focus view turned on or off with its key from the message box, as `state.focus` says it now is. */
async function askFocus(P, state, on) {
  if (state.focus === on) return;
  const before = P.frame ? await scroll.where(P.frame, { at: 'end' }).catch(() => null) : null;
  await P.box();
  await P.key('Control+Alt+f');
  state.focus = on;
  await sleep(1200);
  /* Where the log is just before and after the key, for whether turning Focus view on or off leaves its end. */
  const after = P.frame ? await scroll.where(P.frame, { at: 'end' }).catch(() => null) : null;
  const got = P.frame ? await P.frame.evaluate(askState).catch(() => null) : null;
  P.note('focus key', { on, focusView: got && got.focusView, before: before && { ok: !!before.ok, left: before.left }, after: after && { ok: !!after.ok, left: after.left } });
}

/* The context keys askSideKey() notes while a page's box has the keyboard, each on a key of its own. */
const SIDE_CONTEXT = [
  ["focusedView of Agent Tower's", "focusedView == 'agentTower.chat.sidebarSecondary' || focusedView == 'agentTower.chat.sidebar'"],
  ['any focusedView', 'focusedView'],
  ['auxiliaryBarFocus', 'auxiliaryBarFocus'],
  ['claude-vscode.sideBarActive', 'claude-vscode.sideBarActive'],
  ['always', 'true'],
];
const SIDE_COMMAND = 'agentTowerTest.askSideContext';
/* A key of its own in each keybindings.json sideKeys() writes, whose words name that writing: once it reaches
   SIDE_COMMAND, the window has read that file. */
const SIDE_LOADED = 'Control+Alt+Shift+F12';
let sideWrites = 0;
/* Writes the window's keybindings.json with the context keys' keys, SIDE_LOADED's and `extra` entries; returns what
   it held and the words SIDE_LOADED's key gives. */
function sideKeys(user, extra = []) {
  const file = path.join(user, 'User', 'keybindings.json');
  let was = null;
  try { was = fs.readFileSync(file, 'utf8'); } catch (_) { was = null; }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  sideWrites += 1;
  const loaded = `keybindings read ${sideWrites}`;
  fs.writeFileSync(file, JSON.stringify([...SIDE_CONTEXT.map(([name, when], i) => ({ key: `ctrl+alt+shift+f${i + 1}`, command: SIDE_COMMAND, args: name, when })),
    { key: 'ctrl+alt+shift+f12', command: SIDE_COMMAND, args: loaded, when: 'true' }, ...extra], null, 1));
  return { file, was, loaded };
}
/* Resolves once the window has read the keybindings.json of `keys` (sideKeys()): SIDE_LOADED pressed in P's box, a
   quarter of a second apart, until SIDE_COMMAND is given its words, for at most 15 s; then clears what was noted. */
async function sideKeysRead(P, keys) {
  const read = await until(async () => {
    await P.box();
    await P.key(SIDE_LOADED);
    return P.t.call('return globalThis.__askSide.includes(arg);', keys.loaded).catch(() => false);
  }, 15000, 250);
  await P.t.call('globalThis.__askSide.length = 0; return true;').catch(() => {});
  if (!read) P.note('side key: keybindings not read in 15 s', { loaded: keys.loaded });
  return !!read;
}
/* Agent Tower's page in the side bar: which context keys hold while its box has the keyboard; whether Ctrl+Alt+F turns
   its Focus view on; whether the command the key names does, when called; and whether the key does once the window's
   keybindings.json takes Claude Code's own Ctrl+Alt+F away. Into <side>-sidekey.json; Focus view is left off. */
async function askSideKey(P) {
  if (!P.t.user) { P.note('side key: no user folder', {}); return; }
  const out = {};
  const fv = async () => { const s = await P.frame.evaluate(askState).catch(() => null); return !!(s && s.focusView); };
  const contexts = async () => {
    await P.box();
    await P.t.call('globalThis.__askSide.length = 0; return true;');
    for (let i = 0; i < SIDE_CONTEXT.length; i++) { await P.key(`Control+Alt+Shift+F${i + 1}`); await sleep(200); }
    return P.t.call('return globalThis.__askSide.slice();').catch(() => []);
  };
  await P.t.call(`if (!globalThis.__askSide) { globalThis.__askSide = []; vscode.commands.registerCommand(${JSON.stringify(SIDE_COMMAND)}, (a) => { globalThis.__askSide.push(a); }); } return true;`);
  let keys = sideKeys(P.t.user);
  try {
    await sideKeysRead(P, keys);
    out.contexts = await contexts();
    out.before = await fv();
    await P.box();
    await P.key('Control+Alt+f');
    await sleep(1200);
    out.byKey = await fv();
    if (out.byKey !== out.before) { await P.box(); await P.key('Control+Alt+f'); await sleep(1200); }
    out.byCommand = await P.t.call('return vscode.commands.executeCommand("agentTower.chat.toggleFocusView", { where: "sidebar" });').catch((e) => `failed: ${e.message}`);
    await sleep(1200);
    out.byCommandShown = await fv();
    if (out.byCommandShown) { await P.t.call('return vscode.commands.executeCommand("agentTower.chat.toggleFocusView", { where: "sidebar" });').catch(() => {}); await sleep(1200); }
    fs.writeFileSync(keys.file, keys.was === null ? '[]\n' : keys.was);
    keys = sideKeys(P.t.user, [{ key: 'ctrl+alt+f', command: '-claude-vscode.toggleFocusView' }]);
    await sideKeysRead(P, keys);
    out.contextsWithout = await contexts();
    await P.box();
    await P.key('Control+Alt+f');
    await sleep(1200);
    out.byKeyWithout = await fv();
    if (out.byKeyWithout) { await P.box(); await P.key('Control+Alt+f'); await sleep(1200); }
  } finally {
    fs.writeFileSync(keys.file, keys.was === null ? '[]\n' : keys.was);
  }
  out.after = await fv();
  fs.writeFileSync(path.join(P.dir, `${P.side}-sidekey.json`), JSON.stringify(out, null, 1));
  P.note('side key', out);
}

/* askrows and askrows-side: in a new conversation, each case of askCases() a turn of its own (the stand-in's ask turn):
   its card pictured, answered as ASK_PLAN says, then pictured and read (askState()) as the turn runs its next command and
   once it has ended, each with Focus view off and on. Then the conversation closed and opened again, and the window
   reloaded and the conversation opened again: each case's turn pictured with Focus view off and on. */
async function askRowsRun(P) {
  if (!(await P.open('empty'))) return;
  if (P.place.where === 'sidebar' && P.side === 'tower') await askSideKey(P).catch((e) => P.note('side key failed', { error: e.message }));
  const view = { focus: false };
  const cases = askCases();
  try {
    for (const c of cases) {
      try { fs.unlinkSync(path.join(P.prep.gates[P.side], ASKROWS.gate)); } catch (_) { /* shut */ }
      await P.box();
      await P.send(`[turn:cc-probe] ask ${c}`);
      if (!(await askCard(P))) { P.note('no question card', { case: c }); await askRead(P, `${c}-nocard`); continue; }
      await askRead(P, `${c}-asked`);
      await askAnswer(P, c);
      if (c === 'esc') {
        if (!(await P.waitText(ASKROWS.refused, 20000))) P.note('no reply after the denial', { case: c });
        await askRead(P, `${c}-ended`);
      } else {
        if (!(await P.waitText(ASKROWS.after.description, 20000))) P.note('no next command after the answer', { case: c });
        await askRead(P, `${c}-answered`);
        await askFocus(P, view, true);
        await askRead(P, `${c}-answered-focus`);
        await askFocus(P, view, false);
        await askRead(P, `${c}-answered-off`, { snap: false, settle: false });
        P.gate(ASKROWS.gate);
        if (!(await P.waitText(ASKROWS.done, 20000))) P.note('the turn did not end', { case: c });
        await askRead(P, `${c}-ended`);
      }
      await askFocus(P, view, true);
      await askRead(P, `${c}-ended-focus`);
      await askFocus(P, view, false);
    }
  } finally {
    P.gate(ASKROWS.gate);
    if (view.focus) await askFocus(P, view, false);
  }
  /* In the editor tab, the dot of Focus view's row of a run with a declined command, and of one whose command was
     stopped (the stoppable turn), beside the ring of a run whose only miss is a declined question. */
  if (P.place.where === 'tab') {
    try {
      await P.box();
      await P.send('[turn:cc-probe] deny');
      if (await until(() => P.frame.evaluate(() => /Clear the build output/.test(document.body.innerText)).catch(() => false), 20000, 300)) {
        await sleep(1500);
        await P.box();
        await P.key('Escape');
        if (!(await P.waitText(ASKROWS.denied, 20000))) P.note('the denied turn did not end', {});
        await askFocus(P, view, true);
        await askRead(P, 'deny-ended-focus');
        await askFocus(P, view, false);
      }
      await P.box();
      await P.send('[turn:cc-probe] stoppable');
      if (await P.waitText(TURNS.STOPPABLE.opening, 20000)) {
        await sleep(1500);
        await P.box();
        await P.key('Escape');
        await sleep(3000);
        await askFocus(P, view, true);
        await askRead(P, 'stop-ended-focus');
        await askFocus(P, view, false);
      }
    } finally {
      P.gate('stoppable');
      if (view.focus) await askFocus(P, view, false);
    }
  }
  const id = await askId(P);
  const last = P.place.where === 'tab' ? TURNS.STOPPABLE.opening : cases[cases.length - 1] === 'esc' ? ASKROWS.refused : ASKROWS.done;
  /* Each case's turn in the middle of the log: its question with Focus view off, its message with it on, which folds
     the question away. */
  const look = async (tag) => {
    for (const on of [false, true]) {
      await askFocus(P, view, on);
      for (const c of cases) {
        if (on || !(await P.scrollTo(ASKROWS.cases[c][0].question))) await P.scrollTo(`[turn:cc-probe] ask ${c}`);
        await sleep(500);
        await askRead(P, `${c}-${tag}${on ? '-focus' : ''}`);
      }
    }
    await askFocus(P, view, false);
  };
  if (await askOpenAgain(P, id, last)) await look('reopened');
  if (P.t.reload) {
    await P.t.reload().catch((e) => P.note('reload failed', { error: e.message }));
    await until(() => P.t.call('return !!vscode.extensions.getExtension("xnervwang.agent-tower");').catch(() => false), 30000, 500);
    view.focus = false;
    if (await askOpenAgain(P, id, last)) {
      /* A page keeps Focus view across a reload as its conversation keeps it. */
      const s = await P.frame.evaluate(askState).catch(() => null);
      view.focus = !!(s && s.focusView);
      await look('reloaded');
    }
  }
}

/* The working line and the rows while the question of `which` waits (askwait*): the card read at once and after 20 s;
   then `away(P)` takes the page away and brings it back, and the page is read at once and 3 s later; then the card
   answered, and the page read at once and 5 s later as the turn runs its next command, and with Focus view on; then the
   turn let end, and the page read at once, 6 s later and with Focus view on. */
async function askWaitRun(P, tag, away) {
  if (!(await P.open('empty'))) return;
  const view = { focus: false };
  try {
    try { fs.unlinkSync(path.join(P.prep.gates[P.side], ASKROWS.gate)); } catch (_) { /* shut */ }
    await P.box();
    await P.send('[turn:cc-probe] ask wait');
    if (!(await askCard(P))) { P.note('no question card', {}); await askRead(P, `${tag}-nocard`); return; }
    P.note('card shown', { at: Date.now() });
    await askRead(P, `${tag}-0s`, { settle: false });
    await sleep(20000);
    await askRead(P, `${tag}-20s`, { settle: false });
    const back = await away(P);
    P.note('page back', { back, at: Date.now() });
    if (!back || !P.frame) return;
    await askRead(P, `${tag}-back`, { settle: false });
    await sleep(3000);
    await askRead(P, `${tag}-back-3s`, { settle: false });
    if (!(await askCard(P, 10000))) { P.note('no question card once the page is back', {}); return; }
    await askAnswer(P, 'wait', `${tag}`);
    if (!(await P.waitText(ASKROWS.after.description, 20000))) P.note('no next command after the answer', {});
    await askRead(P, `${tag}-answered`, { settle: false });
    await sleep(5000);
    await askRead(P, `${tag}-answered-5s`, { settle: false });
    await sleep(7000);
    await askRead(P, `${tag}-answered-12s`, { settle: false });
    await askFocus(P, view, true);
    await askRead(P, `${tag}-answered-focus`, { settle: false });
    await askFocus(P, view, false);
    P.gate(ASKROWS.gate);
    if (!(await P.waitText(ASKROWS.done, 20000))) P.note('the turn did not end', {});
    await askRead(P, `${tag}-ended`, { settle: false });
    await sleep(6000);
    await askRead(P, `${tag}-ended-6s`, { settle: false });
    await askFocus(P, view, true);
    await askRead(P, `${tag}-ended-focus`);
  } finally {
    P.gate(ASKROWS.gate);
    if (view.focus) await askFocus(P, view, false).catch(() => {});
  }
}

/* ── Focus view's folded row of each way a turn's calls can end (ends) ── */

const ENDS = TURNS.ENDS;
/* The cases ends plays, in order; AGENT_TOWER_CHAT_CC_PROBE_ENDS_CASES names fewer. */
const endsCases = () => {
  const want = String(process.env.AGENT_TOWER_CHAT_CC_PROBE_ENDS_CASES || '').split(',').map((s) => s.trim()).filter((s) => ENDS.cases[s]);
  return want.length ? want : Object.keys(ENDS.cases);
};
/* The pixels of a PNG as Playwright writes one, 8 bits a channel, RGB or RGBA, not interlaced: { width, height, at(x, y) }
   giving [r, g, b]; null for any other kind. */
function pngPixels(buf) {
  const zlib = require('zlib');
  let p = 8, width = 0, height = 0, depth = 0, kind = 0, laced = 0;
  const data = [];
  while (p + 8 <= buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    const body = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; kind = body[9]; laced = body[12]; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || (kind !== 2 && kind !== 6) || laced) return null;
  const bpp = kind === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(data));
  const stride = width * bpp;
  const px = Buffer.alloc(height * stride);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = px.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[x] = v & 255;
    }
    prev = cur;
  }
  return { width, height, at: (x, y) => { const i = y * stride + x * bpp; return [px[i], px[i + 1], px[i + 2]]; } };
}
/* The dot in a picture of the left end of a folded row (`scale` image pixels to a CSS pixel): the leftmost patch of
   pixels unlike the picture's commonest colour that is about a dot's size, not counting a column as tall as the
   picture (a rail through it). { filled, colour, size, ground }: filled when its middle is unlike the ground, its
   colour then its middle's, else the patch's mean; null when there is no such patch. */
function dotIn(img, scale) {
  const key = (c) => c.join(',');
  const counts = new Map();
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const k = key(img.at(x, y)); counts.set(k, (counts.get(k) || 0) + 1); }
  const ground = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
  const unlike = (c) => Math.abs(c[0] - ground[0]) + Math.abs(c[1] - ground[1]) + Math.abs(c[2] - ground[2]) > 60;
  const on = Array.from({ length: img.height }, (_, y) => Array.from({ length: img.width }, (__, x) => unlike(img.at(x, y))));
  for (let x = 0; x < img.width; x++) {
    let n = 0;
    for (let y = 0; y < img.height; y++) if (on[y][x]) n++;
    if (n >= img.height * 0.85) for (let y = 0; y < img.height; y++) on[y][x] = false;
  }
  const seen = on.map((r) => r.map(() => false));
  const patches = [];
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    if (!on[y][x] || seen[y][x]) continue;
    const todo = [[x, y]];
    seen[y][x] = true;
    const cells = [];
    while (todo.length) {
      const [cx, cy] = todo.pop();
      cells.push([cx, cy]);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx >= 0 && ny >= 0 && nx < img.width && ny < img.height && on[ny][nx] && !seen[ny][nx]) { seen[ny][nx] = true; todo.push([nx, ny]); }
      }
    }
    const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
    const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    const w = (box.x1 - box.x0 + 1) / scale, h = (box.y1 - box.y0 + 1) / scale;
    if (w >= 4 && w <= 12 && h >= 4 && h <= 12 && Math.abs(w - h) <= 2.5) patches.push({ box, cells, w, h });
  }
  if (!patches.length) return null;
  const d = patches.sort((a, b) => a.box.x0 - b.box.x0)[0];
  const mx = Math.round((d.box.x0 + d.box.x1) / 2), my = Math.round((d.box.y0 + d.box.y1) / 2);
  const middle = [[0, 0], [1, 0], [-1, 0]].map(([dx, dy]) => img.at(Math.min(img.width - 1, Math.max(0, mx + dx)), my + dy));
  const filled = middle.every(unlike);
  const mean = [0, 1, 2].map((i) => Math.round(d.cells.reduce((s, [x, y]) => s + img.at(x, y)[i], 0) / d.cells.length));
  const colour = filled ? middle[0] : mean;
  return { filled, colour: `rgb(${colour.join(', ')})`, size: [Number(d.w.toFixed(1)), Number(d.h.toFixed(1))], ground: `rgb(${ground.join(', ')})` };
}
/* In the page: the last of Focus view's folded rows that holds calls, marked with data-ccp-endfold: its words (Agent
   Tower's .focus-words), its classes and data attributes, and how many such rows there are. A row of hidden steps alone
   ("1 hidden step", such as Agent Tower's back in plan mode after a plan sent back) is passed over. */
function endsFold() {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  for (const x of document.querySelectorAll('[data-ccp-endfold]')) x.removeAttribute('data-ccp-endfold');
  const rows = [...document.querySelectorAll('[data-testid="focus-fold-row"], [class*="focusFoldRow_"], #log .focus-line')].filter(shown)
    .filter((e, i, all) => !all.some((o) => o !== e && o.contains(e)));
  const steps = /^\s*(\S+\s+)?\d+ hidden steps?\s*$/;
  const e = [...rows].reverse().find((r) => !steps.test(tidy((r.querySelector('.focus-words') || r).innerText))) || rows[rows.length - 1];
  if (!e) return { rows: 0 };
  e.setAttribute('data-ccp-endfold', '');
  e.scrollIntoView({ block: 'center' });
  const cls = String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className || '');
  return { rows: rows.length, words: tidy((e.querySelector('.focus-words') || e).innerText), cls,
    data: [...e.attributes].filter((a) => a.name.startsWith('data-') && a.name !== 'data-ccp-endfold').map((a) => `${a.name}=${a.value}`) };
}
/* Reads the last folded row after case `c` into <side>-ends.json, with its dot read from a picture of the row's left
   end (<side>-ends-<c>-dot.png), and pictures the page. */
async function endsRead(P, c) {
  await P.settle(2500);
  const fold = await P.frame.evaluate(endsFold).catch((e) => ({ error: e.message }));
  await sleep(400);
  let dot = null;
  try {
    const h = await P.frame.$('[data-ccp-endfold]');
    const b = h ? await h.boundingBox() : null;
    if (b) {
      const clip = { x: Math.max(0, b.x - 30), y: b.y, width: 56, height: Math.max(8, Math.min(30, b.height)) };
      const buf = await P.t.page.screenshot({ clip });
      fs.mkdirSync(P.dir, { recursive: true });
      fs.writeFileSync(path.join(P.dir, `${P.side}-ends-${c}-dot.png`), buf);
      const img = pngPixels(buf);
      dot = img ? dotIn(img, img.width / clip.width) : { error: 'not a picture this reads' };
    }
  } catch (e) { dot = { error: e.message }; }
  P.endsOut = P.endsOut || {};
  P.endsOut[c] = { at: new Date().toISOString(), steps: ENDS.cases[c], ...fold, dot };
  fs.writeFileSync(path.join(P.dir, `${P.side}-ends.json`), JSON.stringify(P.endsOut, null, 1));
  P.note('ends fold', { case: c, words: fold && fold.words, dot });
  await P.snap(`ends-${c}`);
}
/* In the page: marks with data-ccp-hit the smallest element shown whose words are a plan card's No answer. */
function markPlanNo() {
  for (const x of document.querySelectorAll('[data-ccp-hit]')) x.removeAttribute('data-ccp-hit');
  const no = /^(\d\s*)?No, keep planning$/;
  const all = [...document.querySelectorAll('button, [role="option"], [role="radio"], [role="button"], label, li, div, span')]
    .filter((e) => e.getClientRects().length > 0 && no.test(String(e.innerText || '').replace(/\s+/g, ' ').trim()));
  const e = all.find((x) => !all.some((o) => o !== x && x.contains(o)));
  if (!e) return false;
  (e.closest('button, [role="option"], [role="radio"], [role="button"], label') || e).setAttribute('data-ccp-hit', '');
  return true;
}
/* Declines what waits for the user in a step: a command's or a question's with Escape, the focus in the message box;
   a plan's with a click on its No answer, as its review shows the plan elsewhere, Escape when there is none. */
async function endsDecline(P, step) {
  if (step === 'plan') {
    if (!(await P.waitText('No, keep planning', 20000))) return false;
    await sleep(1200);
    if (await P.frame.evaluate(markPlanNo).catch(() => false)) {
      await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch((e) => P.note('ends: the plan\'s No answer did not take the click', { error: e.message }));
      await sleep(1500);
    }
    if (await P.frame.evaluate(markPlanNo).catch(() => false)) { await P.box(); await P.key('Escape'); P.note('ends: plan declined with Escape', {}); }
    await sleep(1500);
    return true;
  }
  const sign = step === 'deny' ? ENDS.deny.command : ENDS.question.question;
  if (!(await P.waitText(sign, 20000))) return false;
  await sleep(1200);
  await P.box();
  await P.key('Escape');
  await sleep(1500);
  return true;
}
/* Plays the steps of ends case `c`, sent as a turn: what waits declined (deny, plan, ask, denystop) with Escape or a
   click, the turn stopped with Escape while a command runs (stop) or the model writes (speak), and with the stop
   button while a request waits (waitstop, askstop). False when a step did not play through. */
async function endsPlay(P, c) {
  const steps = ENDS.cases[c];
  await P.box();
  await P.send(`[turn:cc-probe] ends ${c}`);
  let ok = true;
  for (const s of steps) {
    if (s === 'deny' || s === 'plan' || s === 'ask' || s === 'denystop') ok = (await endsDecline(P, s === 'denystop' ? 'deny' : s)) && ok;
    else if (s === 'stop' || s === 'speak') {
      if (!(await P.waitText(s === 'stop' ? 'Running a command' : ENDS.speaking.slice(0, 40), 20000))) { ok = false; continue; }
      await sleep(1500);
      await P.box();
      await P.key('Escape');
      await sleep(3500);
    } else if (s === 'waitstop' || s === 'askstop') {
      if (!(await P.waitText(s === 'waitstop' ? ENDS.deny.command : ENDS.question.question, 20000))) { ok = false; continue; }
      await sleep(1200);
      const stop = await P.waitControl({ sel: 'button[title^="Stop"], button[aria-label^="Stop"], #send.stop, .stop-btn', prefer: 'lowest' });
      P.note('stops: stop button', { case: c, stop });
      if (stop) await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch((e) => P.note('stops: the stop button did not take the click', { case: c, error: e.message }));
      else ok = false;
      await sleep(3500);
    }
  }
  const last = steps[steps.length - 1];
  if (!['stop', 'speak', 'waitstop', 'askstop', 'denystop'].includes(last) && !(await P.waitText(`Finished the ${c} case.`, 25000))) ok = false;
  if (!ok) P.note('ends: the case did not play through', { case: c });
  return ok;
}
/* ends: each case a turn of its own with Focus view on; what waits declined and the long command stopped with Escape;
   the turn's folded row then read. */
async function endsRun(P) {
  if (!(await P.open('empty'))) return;
  const view = { focus: false };
  try {
    await askFocus(P, view, true);
    for (const c of endsCases()) {
      await endsPlay(P, c);
      await endsRead(P, c);
    }
  } finally {
    if (view.focus) await askFocus(P, view, false).catch(() => {});
  }
}

/* ── the Interrupted row after a stopped turn (stops) ── */

/* The cases stops plays, in order; AGENT_TOWER_CHAT_CC_PROBE_STOPS_CASES names fewer. */
const STOPS_CASES = ['stop', 'speak', 'ok-speak', 'wait-stop', 'ask-stop', 'deny-end', 'fail-cmd'];
const stopsCases = () => {
  const want = String(process.env.AGENT_TOWER_CHAT_CC_PROBE_STOPS_CASES || '').split(',').map((s) => s.trim()).filter((s) => STOPS_CASES.includes(s));
  return want.length ? want : STOPS_CASES;
};
/* In the page: each element shown whose own words are "Interrupted" alone (the smallest such), marked with
   data-ccp-stop="<n>", in the log's order: the case of the message above it ("[turn:cc-probe] ends <case>"), the words
   of its parent and of the nearest line drawn above it and below it, its tag and classes and its parent's, its box, and
   its ink, size and weight; and the words of the messages of the cases, in order. */
function stopRows() {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  /* The messages in the log: those in the scrolled box that holds most of them, none in a fixed or sticky box (the
     page's title, a message pinned over the log). */
  const caseMessages = (list) => {
    const fixed = (e) => { for (let x = e; x; x = x.parentElement) { const p = getComputedStyle(x).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
    const scroller = (e) => { for (let x = e.parentElement; x; x = x.parentElement) { const s = getComputedStyle(x); if (/(auto|scroll)/.test(s.overflowY) && x.scrollHeight > x.clientHeight + 4) return x; } return null; };
    const flow = list.filter((e) => !fixed(e));
    const by = new Map();
    for (const e of flow) { const s = scroller(e); if (s) by.set(s, (by.get(s) || 0) + 1); }
    const log = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
    return (log ? flow.filter((e) => scroller(e) === log[0]) : flow).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  };
  for (const x of document.querySelectorAll('[data-ccp-stop]')) x.removeAttribute('data-ccp-stop');
  const sent = /^\[turn:cc-probe\] ends (\S+)$/;
  const all = [...document.querySelectorAll('body *')].filter((e) => !['SCRIPT', 'STYLE', 'TEXTAREA'].includes(e.tagName));
  const leaf = (re) => all.filter((e) => re.test(tidy(e.innerText)) && shown(e)).filter((e, i, list) => !list.some((o) => o !== e && e.contains(o)));
  const msgs = caseMessages(leaf(sent)).map((e) => ({ e, c: sent.exec(tidy(e.innerText))[1], top: e.getBoundingClientRect().top }));
  /* Shown text lines, each with its box, for the lines above and below a row. */
  const lines = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = tidy(n.textContent);
    if (!t || !n.parentElement || !shown(n.parentElement) || ['SCRIPT', 'STYLE'].includes(n.parentElement.tagName)) continue;
    const r = document.createRange();
    r.selectNodeContents(n);
    const b = r.getBoundingClientRect();
    if (b.width > 0 && b.height > 0) lines.push({ t, top: b.top, bottom: b.bottom, left: b.left });
  }
  const r1 = (v) => Math.round(v * 10) / 10;
  const rows = leaf(/^Interrupted$/).map((e, i) => {
    e.setAttribute('data-ccp-stop', String(i));
    const b = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    const above = lines.filter((l) => l.bottom <= b.top + 1 && l.t !== 'Interrupted').sort((x, y) => y.bottom - x.bottom)[0];
    const below = lines.filter((l) => l.top >= b.bottom - 1).sort((x, y) => x.top - y.top)[0];
    const under = msgs.filter((m) => m.top < b.top).pop();
    const p = e.parentElement;
    const cls = (x) => String(x && x.className && x.className.baseVal !== undefined ? x.className.baseVal : (x && x.className) || '');
    return { n: i, case: under ? under.c : '', tag: e.tagName.toLowerCase(), cls: cls(e), parentCls: cls(p), parent: tidy(p && p.innerText).slice(0, 160),
      above: above ? above.t.slice(0, 120) : '', below: below ? below.t.slice(0, 120) : '',
      box: { left: r1(b.left), top: r1(b.top), width: r1(b.width), height: r1(b.height) }, aboveGap: above ? r1(b.top - above.bottom) : null,
      ink: cs.color, size: cs.fontSize, weight: cs.fontWeight, line: cs.lineHeight };
  });
  return { rows, messages: msgs.map((m) => m.c) };
}
/* In the page: marks with data-ccp-hit the folded row of case `c`'s turn: the first Focus view row after the message
   of that case and before the next message, once that message has been brought to the log's top, where a page that
   draws only the turns in view draws its turn. */
async function markCaseFold(c) {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && e.getClientRects().length > 0;
  const sent = /^\[turn:cc-probe\] ends (\S+)$/;
  /* The messages in the log, as stopRows() takes them, in their order down the page. */
  const fixed = (e) => { for (let x = e; x; x = x.parentElement) { const p = getComputedStyle(x).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const scroller = (e) => { for (let x = e.parentElement; x; x = x.parentElement) { const s = getComputedStyle(x); if (/(auto|scroll)/.test(s.overflowY) && x.scrollHeight > x.clientHeight + 4) return x; } return null; };
  const messages = () => {
    const flow = [...document.querySelectorAll('body *')].filter((e) => sent.test(tidy(e.innerText)) && shown(e)).filter((e, i, list) => !list.some((o) => o !== e && e.contains(o)))
      .filter((e) => !fixed(e));
    const by = new Map();
    for (const e of flow) { const s = scroller(e); if (s) by.set(s, (by.get(s) || 0) + 1); }
    const log = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
    return (log ? flow.filter((e) => scroller(e) === log[0]) : flow).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  };
  for (const x of document.querySelectorAll('[data-ccp-hit]')) x.removeAttribute('data-ccp-hit');
  const mine = messages().find((e) => sent.exec(tidy(e.innerText))[1] === c);
  if (!mine) return false;
  mine.scrollIntoView({ block: 'start' });
  await new Promise((resolve) => setTimeout(resolve, 900));
  const all = messages();
  const at = all.findIndex((e) => sent.exec(tidy(e.innerText))[1] === c);
  if (at < 0) return false;
  const from = all[at].getBoundingClientRect().top;
  const to = all[at + 1] ? all[at + 1].getBoundingClientRect().top : Infinity;
  const folds = [...document.querySelectorAll('[data-testid="focus-fold-row"], [class*="focusFoldRow_"], #log .focus-line')].filter(shown)
    .filter((e, i, list) => !list.some((o) => o !== e && o.contains(e)))
    .filter((e) => { const t = e.getBoundingClientRect().top; return t > from && t < to; });
  if (!folds.length) return false;
  folds[0].setAttribute('data-ccp-hit', '');
  folds[0].scrollIntoView({ block: 'center' });
  return true;
}
/* Reads every Interrupted row into <side>-stops.json under `label`, each with its dot read from a picture of its left
   end (<side>-stops-<label>-<n>-dot.png), and pictures the page. */
async function stopsRead(P, label) {
  await P.settle(2500);
  const got = await P.frame.evaluate(stopRows).catch((e) => ({ error: e.message, rows: [] }));
  for (const row of got.rows || []) {
    try {
      const h = await P.frame.$(`[data-ccp-stop="${row.n}"]`);
      if (!h) continue;
      await h.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await sleep(300);
      const b = await h.boundingBox();
      if (!b) continue;
      const clip = { x: Math.max(0, b.x - 30), y: b.y, width: 50, height: Math.max(8, Math.min(30, b.height)) };
      const buf = await P.t.page.screenshot({ clip });
      fs.mkdirSync(P.dir, { recursive: true });
      fs.writeFileSync(path.join(P.dir, `${P.side}-stops-${label}-${row.n}-dot.png`), buf);
      const img = pngPixels(buf);
      row.dot = img ? dotIn(img, img.width / clip.width) : { error: 'not a picture this reads' };
    } catch (e) { row.dot = { error: e.message }; }
  }
  P.stopsOut = P.stopsOut || {};
  P.stopsOut[label] = { at: new Date().toISOString(), ...got };
  fs.writeFileSync(path.join(P.dir, `${P.side}-stops.json`), JSON.stringify(P.stopsOut, null, 1));
  P.note('stops read', { label, messages: got.messages, rows: (got.rows || []).map((r) => ({ case: r.case, above: r.above, parent: r.parent.slice(0, 60), cls: r.cls, ink: r.ink, size: r.size, dot: r.dot })) });
  await P.snap(`stops-${label}`);
}
/* stops: in a new conversation with Focus view on, each case of STOPS_CASES a turn of its own (endsPlay), each read
   once it has ended; then all read again, the stopped command's folded row opened and read, folded again; then Focus
   view turned off and all read; each page's log pictured at each. */
async function stopsRun(P) {
  if (!(await P.open('empty'))) return;
  const view = { focus: false };
  try {
    await askFocus(P, view, true);
    for (const c of stopsCases()) {
      await endsPlay(P, c);
      await stopsRead(P, `${c}-live`);
    }
    await stopsRead(P, 'on');
    if (stopsCases().includes('stop') && await P.frame.evaluate(markCaseFold, 'stop').catch(() => false)) {
      await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch((e) => P.note('stops: the fold did not take the click', { error: e.message }));
      await sleep(1500);
      await stopsRead(P, 'on-open');
      if (await P.frame.evaluate(markCaseFold, 'stop').catch(() => false)) await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch(() => {});
      await sleep(1500);
      await stopsRead(P, 'on-folded');
    } else P.note('stops: no folded row for the stop case', {});
    await askFocus(P, view, false);
    await stopsRead(P, 'off');
  } finally {
    if (view.focus) await askFocus(P, view, false).catch(() => {});
  }
}

const PROBES = {
  longmsg: { place: 'mid', items: ['C1.01'], run: async (P) => {
    if (!(await P.open('empty'))) return;
    await P.box();
    await typeLines(P, Array.from({ length: 30 }, (_, i) => (i === 29 ? 'Line 30. Reply with the single word Done.' : `Line ${String(i + 1).padStart(2, '0')} of a long message that checks how a sent message folds.`)));
    await P.snap('typed');
    await P.key('Enter');
    await P.waitText('Done', 15000);
    await P.settle();
    await P.snap('sent');
    await P.clickText({ text: 'Line 01 of a long message' }, { hover: true });
    await sleep(500);
    await P.snap('sent-hover');
    const more = await P.click({ re: '^(show more|show all|more|expand|see more|show full|…)$', kinds: 'button, [role="button"], a, span, div[tabindex]', exact: true });
    if (!more) await P.clickText({ text: 'Line 01 of a long message', stay: true });
    await P.settle(3000);
    await P.snap('opened');
  } },
  image: { place: 'mid', items: ['C1.02', 'C6.02'], run: async (P) => {
    if (!(await P.open('empty'))) return;
    await P.box();
    P.note('paste', { result: await pasteImage(P) });
    await P.settle(3000);
    await P.snap('card');
    const img = await P.click({ re: '^(profile\\.png|image|picture|attachment|preview)$', kinds: 'img, button, [role="button"], [tabindex]', exact: true });
    await sleep(900);
    await P.snap('opened', { window: true });
    await P.key('Escape');
    await sleep(700);
    await P.snap('escaped', { window: true });
    P.note('image control', { img });
    await P.box();
    await P.type('Here is the profile. Reply with the single word Seen.');
    await P.key('Enter');
    await P.waitText('Seen', 15000);
    await P.settle();
    await P.snap('sent');
  } },
  attach: { place: 'mid', items: ['C1.03', 'C3.04'], before: async (t, prep) => {
    fs.writeFileSync(path.join(prep.folder, 'notes.txt'), 'The parser splits each file twice.\nFiles over 5 MB should stream.\n');
    await setting(t, 'files.simpleDialog.enable', true);
  }, run: async (P) => {
    if (!(await P.open('empty'))) return;
    const file = path.join(P.prep.folder, 'notes.txt');
    await P.click({ sel: 'button[title="Add"]' });
    await sleep(1200);
    await P.snap('menu', { window: true });
    if (P.side === 'official') {
      /* Its Attach file clicks a file input of the page, which opens the system's file dialog; the input takes the
         file as that dialog would give it. */
      await P.key('Escape');
      await sleep(400);
      const set = await P.frame.setInputFiles('input[type="file"]', file).then(() => 'set', (e) => `failed: ${e.message}`);
      P.note('file input', { set });
    } else {
      const item = await P.click({ re: '^Attach file', kinds: MENU_ITEMS, exact: true });
      if (item) { await sleep(1200); await P.snap('menu-picked', { window: true }); }
      const quick = P.t.page.locator('.quick-input-widget').first();
      if (await quick.isVisible().catch(() => false)) {
        await P.t.page.keyboard.press('Control+a');
        await P.t.page.keyboard.type(file, { delay: 5 });
        await sleep(400);
        await P.t.page.keyboard.press('Enter');
        P.note('picked in the simple dialog', {});
      } else P.note('no file dialog', {});
    }
    await P.waitText('notes.txt', 8000);
    await P.settle(3000);
    await P.snap('attached');
    await P.box();
    await P.type('See the notes. Reply with the single word Read.');
    await P.key('Enter');
    await P.waitText('Read', 15000);
    await P.settle();
    await P.snap('sent');
  }, after: async (t) => { await setting(t, 'files.simpleDialog.enable', undefined).catch(() => {}); } },
  selection: { place: 'mid', items: ['C1.04'], before: async (t, prep) => { SEL_FILE(prep); }, run: async (P) => {
    if (!(await P.open('empty'))) return;
    await P.t.call('const d = await vscode.workspace.openTextDocument(arg); const e = await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.Two, preserveFocus: false }); e.selection = new vscode.Selection(2, 0, 5, 0); return true;',
      path.join(P.prep.folder, 'sel.js')).catch((e) => P.note('editor failed', { error: e.message }));
    await sleep(1200);
    await P.snap('editor-focused', { window: true });
    await P.box();
    await P.settle(3000);
    await P.snap('chip');
    await P.snap('chip-window', { window: true });
    await P.type('Fix these three lines. Reply with the single word Fixed.');
    await P.key('Enter');
    await P.waitText('Fixed', 15000);
    await P.settle();
    await P.snap('sent');
  } },
  chips: { place: 'mid', items: ['C1.02', 'C1.04'], run: async (P) => {
    if (!(await P.open('entries'))) return;
    await P.scrollTo('Here is the profile I took');
    const img = await P.click({ re: '^(image|profile.*\\.png|.*\\.png)$', kinds: 'button, [role="button"], img, a, span[tabindex], div[tabindex]', exact: true });
    P.note('image chip', { img });
    await sleep(1200);
    await P.snap('image-opened', { window: true });
    await P.key('Escape');
    await sleep(600);
    await P.scrollTo('Fix these three lines');
    await P.snap('selection');
    const sel = await P.click({ re: '^(parse\\.js#.*|Show the text|\\d+ lines? selected|selection|parse\\.js)$', kinds: 'button, [role="button"], a, span[tabindex], div[tabindex]', exact: true });
    P.note('selection chip', { sel });
    await sleep(1500);
    await P.snap('selection-opened', { window: true });
    await P.key('Escape');
  } },
  thinking: { place: 'mid', items: ['C1.12', 'C2.02'], run: async (P) => {
    if (!(await P.open('entries'))) return;
    if (!(await P.scrollTo('I will read the parser first.'))) P.note('no mark', {});
    await P.snap('closed');
    const toggle = async () => (await P.clickText({ text: 'Thought', exact: true, stay: true })) || P.clickText({ text: 'Thinking', exact: true, stay: true });
    await P.record('open', toggle, { ms: 1800, anchor: 'I will read the parser first.' });
    await P.snap('open');
    await P.record('close', toggle, { ms: 1800, anchor: 'I will read the parser first.' });
    await P.snap('closed2');
  } },
  folds: { place: 'mid', items: ['C2.02'], run: async (P) => {
    if (!(await P.open('entries'))) return;
    for (const [name, mark] of [['bash', 'Run the parser tests'], ['agent', 'Find other slow readers']]) {
      if (!(await P.scrollTo(mark))) { P.note('no mark', { mark }); continue; }
      await P.snap(`${name}-closed`);
      const open = () => P.clickText({ text: mark, stay: true });
      await P.record(`${name}-open`, open, { ms: 1800, anchor: mark });
      await P.snap(`${name}-open`);
      await P.record(`${name}-close`, open, { ms: 1800, anchor: mark });
      await P.snap(`${name}-closed2`);
    }
  } },
  stream: { place: 'mid', items: ['C1.18', 'C2.01'], run: async (P) => {
    if (!(await P.open('empty'))) return;
    await P.box();
    await P.record('slow-reply', async () => { await P.send('[turn:cc-probe] stream'); }, { ms: 6500, anchor: '[turn:cc-probe] stream' });
    await P.snap('slow-reply-end');
    await P.box();
    await P.record('running', async () => { await P.send('[turn:cc-compare] running'); }, { ms: 3500, anchor: '[turn:cc-compare] running' });
    await P.record('running-end', async () => { P.gate('running'); }, { ms: 2500, anchor: '[turn:cc-compare] running' });
    await P.snap('running-end');
    await P.box();
    await P.record('calls', async () => { await P.send('[turn:cc-compare] calls'); }, { ms: 3500, anchor: '[turn:cc-compare] calls' });
    await P.record('calls-end', async () => { P.gate('calls'); }, { ms: 2500, anchor: '[turn:cc-compare] calls' });
    await P.snap('calls-end');
  } },
  flicker: { place: 'mid', items: [], run: async (P) => {
    /* The moments lib/reply-flicker.js reads on Agent Tower's pages that the other probes do not record: a reply at the
       end of a long log, the page's tab shown again after another, and the window reloaded. */
    if (!(await P.open('long'))) return;
    const toEnd = () => P.frame.evaluate(() => {
      const own = document.getElementById('log');
      let best = own, h = 0;
      if (!best) for (const e of document.querySelectorAll('div, main, section')) { if (e.scrollHeight > e.clientHeight + 20 && /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.clientHeight > h) { best = e; h = e.clientHeight; } }
      if (best) best.scrollTop = best.scrollHeight;
      return !!best;
    }).catch(() => false);
    await P.settle(3000);
    await toEnd();
    await sleep(800);
    await P.box();
    await P.record('long-reply', async () => { await P.send('[turn:cc-probe] stream'); }, { ms: 7000, anchor: '[turn:cc-probe] stream' });
    await P.settle(3000);
    await P.record('tab', async () => {
      await exec(P.t, 'workbench.action.files.newUntitledFile');
      await sleep(1500);
      await exec(P.t, 'workbench.action.openPreviousRecentlyUsedEditor');
      await sleep(600);
      await P.refind('', 8000);
    }, { ms: 4500, frameAfter: true });
    await exec(P.t, 'workbench.action.closeOtherEditors').catch(() => {});
    if (P.t.reload) {
      await P.record('reload', async () => {
        await P.t.reload().catch((e) => P.note('reload failed', { error: e.message }));
        await until(() => P.t.call('return !!vscode.extensions.getExtension("xnervwang.agent-tower");').catch(() => false), 30000, 500);
        await P.open('long');
      }, { ms: 6000, frameAfter: true });
    }
  } },
  slashes: { place: 'mid', items: ['C1.19', 'C3.05', 'C7.05', 'C7.06', 'C7.07', 'C7.08', 'C7.18'], run: async (P) => {
    for (const cmd of ['status', 'usage', 'sandbox', 'mcp', 'output-style', 'model', 'export', 'tasks', 'agents']) {
      if (!(await P.open('empty'))) return;
      await P.box();
      await P.type(`/${cmd}`, 20);
      await sleep(1200);
      await P.snap(`${cmd}-menu`);
      await P.key('Enter');
      await sleep(2500);
      await P.snap(`${cmd}-taken`, { window: true });
      await P.key('Escape');
      await sleep(400);
    }
  } },
  stop: { place: 'mid', items: ['C1.26', 'C3.07', 'C6.02'], run: async (P) => {
    const start = async () => {
      if (!(await P.open('empty'))) return false;
      await P.send('[turn:cc-probe] stoppable');
      return !!(await P.waitText(TURNS.STOPPABLE.opening, 15000));
    };
    if (!(await start())) { P.note('no stoppable turn', {}); return; }
    await P.settle(3000);
    await P.snap('running');
    const stop = await P.waitControl({ sel: 'button[title^="Stop"], button[aria-label^="Stop"], #send.stop, .stop-btn', prefer: 'lowest' });
    P.note('stop button', { stop });
    await P.record('stop', async () => { if (stop) await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch((e) => P.note('click failed', { error: e.message })); }, { ms: 2500, anchor: TURNS.STOPPABLE.opening });
    await P.settle();
    await P.snap('stopped');
    await sleep(1500);
    await P.snap('stopped-later');
    if (!(await start())) return;
    await P.box();
    await P.type('half typed', 20);
    await P.key('Escape');
    await P.settle(3000);
    await P.snap('esc-with-words');
    P.note('focus after Escape with words', { ...(await P.focus()), box: await boxText(P) });
    await P.box();
    await P.clear();
    await P.record('esc', async () => { await P.key('Escape'); }, { ms: 2500, anchor: TURNS.STOPPABLE.opening });
    await P.settle();
    await P.snap('esc-empty');
    P.note('focus after Escape in the empty box', { ...(await P.focus()), box: await boxText(P) });
  } },
  compact: { place: 'mid', items: ['C1.27'], run: async (P) => {
    if (!(await P.open('empty'))) return;
    await P.send('[turn:cc-probe] compact');
    await sleep(2500);
    await P.settle(3000);
    await P.snap('compacting');
    P.gate('compact');
    await sleep(2500);
    await P.settle();
    await P.snap('compacted');
  } },
  subagent: { place: 'mid', items: ['C1.28', 'C7.08'], run: async (P) => {
    if (!(await P.open('subagent'))) return;
    if (P.side === 'tower') {
      await P.click({ sel: '#subBtn' });
      await sleep(800);
      const pick = await P.frame.evaluate(() => { const rows = [...document.querySelectorAll('#subMenu .menu-item.sub-view')]; const r = rows[rows.length - 1]; if (!r) return null; r.click(); return (r.textContent || '').trim(); }).catch((e) => e.message);
      P.note('filter pick', { pick });
      await P.settle(3000);
      await P.snap('filtered');
    }
    await P.click({ sel: 'button[title*="agent map"], summary[title*="agent map"]' });
    await sleep(1500);
    await P.snap('map', { window: true });
    await P.key('Escape');
    /* The conversation keeps the filter: it is put back to All, or the probes after find only the subagent's rows. */
    if (P.side === 'tower') {
      const back = await until(async () => {
        if (!(await P.frame.evaluate(() => document.getElementById('subBtn').classList.contains('filtered')).catch(() => true))) return true;
        await P.frame.evaluate(() => {
          const menu = document.getElementById('subMenu');
          if (menu.hidden) document.getElementById('subBtn').click();
          const all = menu.querySelector('.menu-item.sub-view[data-view="all"]');
          if (all) all.click();
        }).catch(() => {});
        return false;
      }, 10000, 300);
      P.note('filter put back to All', { back: !!back });
    }
  } },
  subcalls: { place: 'mid', items: ['C1.28'], run: async (P) => {
    if (!(await P.open('subagent'))) return;
    const descs = agentDescriptions(P.prep);
    P.note('subagents', { descs });
    const MAP = { sel: 'button[title*="agent map"], summary[title*="agent map"]' };
    await P.click(MAP);
    await sleep(1500);
    await P.snap('map', { window: true });
    let n = 0;
    for (const desc of descs) {
      n += 1;
      let hit = await P.frame.evaluate(markMapRow, desc).catch((e) => ({ error: e.message }));
      /* Escape may have closed the whole map rather than gone back to its list. */
      if (!hit || hit.error) { await P.click(MAP); await sleep(1500); hit = await P.frame.evaluate(markMapRow, desc).catch((e) => ({ error: e.message })); }
      P.note('map row', { desc, hit });
      if (!hit || hit.error) continue;
      await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch((e) => P.note('click failed', { error: e.message }));
      await sleep(1500);
      const calls = await P.frame.evaluate(openCalls).catch((e) => ({ error: e.message }));
      P.note('tool calls', { desc, calls });
      if (calls && calls.clicked) await sleep(1000);
      await P.settle();
      await P.snap(`calls-${n}`, { window: true });
      const ends = await P.frame.evaluate(() => [...document.querySelectorAll('li[data-end]')].filter((e) => e.getClientRects().length)
        .map((e) => `${String(e.innerText || '').replace(/\s+/g, ' ').trim()} [${e.dataset.end}]`)).catch((e) => [e.message]);
      P.note('call ends', { desc, ends });
      if (P.side === 'official' && (await P.click({ re: '^Open transcript$', kinds: 'button', exact: true }))) {
        await sleep(2500);
        await P.settle();
        await P.snap(`transcript-${n}`, { window: true });
        await P.key('Escape');
        await sleep(800);
      }
      await P.key('Escape');
      await sleep(800);
    }
    await P.key('Escape');
  } },
  heads: { place: 'mid', items: ['C1.28'], run: async (P) => {
    if (!(await P.open('subagent'))) return;
    await P.settle();
    P.note('row heads', { heads: await P.frame.evaluate(rowHeads).catch((e) => [e.message]) });
    await P.snap('heads', { window: true });
    await P.scrollTo('Starting the helper.');
    await P.snap('heads-agent', { window: true });
  } },
  /* At each gate it also notes the right end of the Agent call's row (agentEnds) and the step shown on the subagent's
     row in the agent map's list (listStepOf), with a picture of the list. */
  substeps: { place: 'mid', items: ['C1.28'], run: async (P) => {
    const S = TURNS.SUBSTEPS;
    if (!(await P.open('empty'))) return;
    const MAP = { sel: 'button[title*="agent map"], summary[title*="agent map"]' };
    try {
      await P.box();
      await P.send('[turn:cc-probe] substeps');
      if (!(await P.waitText(S.opening, 20000))) P.note('no turn', {});
      for (const [n, gate] of S.gates.entries()) {
        await sleep(1500);
        await P.settle(2500);
        P.note('row heads', { n, heads: await P.frame.evaluate(rowHeads).catch((e) => [e.message]) });
        P.note('agent end', { n, ends: await P.frame.evaluate(agentEnds).catch((e) => e.message) });
        await P.snap(`steps-${n}`);
        await P.click(MAP);
        await sleep(1500);
        P.note('list step', { n, step: await P.frame.evaluate(listStepOf, S.agent.description).catch((e) => e.message) });
        await P.snap(`list-${n}`, { window: true });
        const hit = await P.frame.evaluate(markMapRow, S.agent.description).catch((e) => ({ error: e.message }));
        if (hit && !hit.error) { await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch((e) => P.note('click failed', { error: e.message })); await sleep(1500); }
        P.note('activity', { n, hit, line: await P.frame.evaluate(activityLine).catch((e) => e.message) });
        await P.snap(`map-${n}`, { window: true });
        /* Back to the list and the map shut; Escape only while the map is open, as it would stop the turn on the page. */
        for (let i = 0; i < 2 && (await P.frame.evaluate(mapShown).catch(() => false)); i++) { await P.key('Escape'); await sleep(600); }
        P.gate(gate);
      }
      await P.waitText(S.closing, 20000);
      await P.settle();
      await P.snap('ended');
    } finally {
      for (const g of S.gates) P.gate(g);
    }
  } },
  bgbutton: { place: 'mid', items: ['C1.28'], run: async (P) => {
    const B = TURNS.BGBUTTON;
    if (!(await P.open('empty'))) return;
    const BG = { re: '^Run in background$', exact: true, sel: 'button, [role="button"]' };
    const FOLD = { sel: '[data-testid="focus-fold-row"], #log .focus-line' };
    const look = async (label) => {
      await sleep(1200);
      await P.settle(2500);
      P.note('run in background', { label, controls: await P.frame.evaluate(bgButtons).catch((e) => e.message) });
      await P.snap(label);
    };
    let focus = false;
    try {
      await P.box();
      await P.send('[turn:cc-probe] bgbutton');
      if (!(await P.waitText(B.opening, 20000))) P.note('no turn', {});
      await look('start');
      P.gate(B.gates[0]);
      await sleep(1500);
      await look('shown');
      if (await P.click(BG, { hover: true })) await look('shown-hover');
      await P.box();
      await P.key('Control+Alt+f');
      focus = true;
      await look('folded');
      if (await P.click(BG, { hover: true })) await look('folded-hover');
      if (await P.click(FOLD)) await look('unfolded');
      if (await P.click({ ...BG, prefer: 'lowest' })) await look('agent-refused');
      if (await P.click({ ...BG, prefer: 'lowest' })) await look('command-refused');
      if (await P.click(FOLD)) {
        await look('refolded');
        if (await P.click(BG)) await look('folded-refused');
      }
    } finally {
      if (focus) { await P.box(); await P.key('Control+Alt+f'); await sleep(1500); }
      for (const g of B.gates) P.gate(g);
    }
    await P.waitText(B.closing, 20000);
    await look('ended');
  } },
  subrows: { place: 'mid', items: ['C1.28'], run: async (P) => {
    const R = TURNS.SUBROWS;
    if (!(await P.open('empty'))) return;
    const FOLD = { sel: '[data-testid="focus-fold-row"], #log .focus-line' };
    const descs = [...R.agents, ...R.endings].map((a) => a.description);
    const look = async (label) => {
      await sleep(1200);
      await P.settle(2500);
      P.note('subagent rows', { label, rows: await P.frame.evaluate(subRows).catch((e) => e.message) });
      P.note('fold rows', { label, rows: await P.frame.evaluate(foldRows).catch((e) => e.message) });
      P.note('agent cards', { label, cards: await P.frame.evaluate(agentCards, descs).catch((e) => e.message) });
      P.note('working line', { label, line: await P.frame.evaluate(workingLine).catch((e) => e.message) });
      await P.snap(label);
    };
    let focus = false;
    const focusKey = async (on) => { await P.box(); await P.key('Control+Alt+f'); focus = on; };
    try {
      await P.box();
      await P.send('[turn:cc-probe] subrows ends');
      if (!(await P.waitText(R.opening, 20000))) P.note('no turn', {});
      await sleep(2000);
      await look('live');
      await focusKey(true);
      await look('folded');
      if (await P.click(FOLD)) {
        await look('unfolded');
        await P.click(FOLD);
      }
      P.gate(R.gates[0]);
      await look('folded-two');
      await focusKey(false);
      await look('two');
      /* What each foreground subagent's row shows: the one that failed opens by itself; one that finished and the one
         the user stopped are opened by their titles, then shut again. */
      const opened = async (label) => {
        const rows = {};
        for (const d of descs) rows[d] = await P.frame.evaluate(agentOpen, d).catch((e) => e.message);
        P.note('agent open', { label, rows });
      };
      await opened('two');
      const pick = [R.agents[2].description, R.endings[1].description];
      for (const d of pick) { await P.clickText({ text: d }); await sleep(900); }
      await opened('two-open');
      await P.scrollTo(R.agents[2].description);
      await P.snap('two-open');
      for (const d of pick) { await P.clickText({ text: d }); await sleep(600); }
      P.gate(R.gates[1]);
      if (!(await P.waitText(R.closing, 20000))) P.note('no closing', {});
      await look('turn-ended');
      await focusKey(true);
      await look('turn-ended-folded');
      P.gate(R.gates[2]);
      if (!(await P.waitText(R.takenUp, 20000))) P.note('no answer to the notice', {});
      await look('all-ended-folded');
      await focusKey(false);
      await look('all-ended');
      /* The background subagent's row, scrolled into view once it has ended. */
      await P.scrollTo(R.agents[1].description);
      await look('all-ended-card');
      /* Three commands run in the background (the turn bgcmds), ended one at a time: one completes and one fails, each
         notice taken up in a turn of the program's own, and one the app stops. Each command's row (bgRows()) and
         taskLines() are noted as they run and once all have ended. */
      const B = TURNS.BGCMDS;
      const commands = B.commands.map((c) => c.description);
      const lookBg = async (label) => {
        await sleep(1200);
        await P.settle(2500);
        P.note('bg rows', { label, rows: await P.frame.evaluate(bgRows, commands).catch((e) => e.message) });
        P.note('task lines', { label, lines: await P.frame.evaluate(taskLines).catch((e) => e.message) });
        await P.scrollTo(commands[0]);
        await P.snap(label);
      };
      await P.box();
      await P.send('[turn:cc-probe] bgcmds');
      if (!(await P.waitText(B.started, 20000))) P.note('no bgcmds turn', {});
      await lookBg('bg-running');
      P.gate(B.gates[0]);
      if (!(await P.waitText(B.answers[0], 20000))) P.note('no answer to the first notice', {});
      P.gate(B.gates[1]);
      if (!(await P.waitText(B.answers[1], 20000))) P.note('no answer to the second notice', {});
      P.gate(B.gates[2]);
      await sleep(1500);
      await lookBg('bg-ended');
      await P.scrollTo(B.answers[1]);
      await sleep(600);
      await P.snap('bg-ended-tail');
    } finally {
      if (focus) { await P.box(); await P.key('Control+Alt+f'); await sleep(1500); }
      for (const g of [...R.gates, ...TURNS.BGCMDS.gates]) P.gate(g);
    }
  } },
  bookmark: { place: 'mid', items: ['C1.31', 'C4.02'], run: async (P) => {
    if (!(await P.open('entries'))) return;
    const at = await P.textAt({ text: 'Yes: the tall bar in your profile' });
    if (!at || at.error) { P.note('no reply', {}); return; }
    await P.frame.hover('[data-ccp-hit]').catch(() => {});
    await sleep(600);
    const hit = await P.frame.evaluate((near) => {
      const all = [...document.querySelectorAll('button[aria-label="Bookmark response"], button[title="Bookmark response"]')].filter((e) => e.getClientRects().length);
      all.sort((a, b) => { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return Math.hypot(ra.x - near[0], ra.y - near[1]) - Math.hypot(rb.x - near[0], rb.y - near[1]); });
      const b = all[0]; if (!b) return null;
      const r = b.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2;
      const top = document.elementFromPoint(x, y);
      return { x, y, top: top ? `${top.tagName.toLowerCase()}.${String(top.className).replace(/\s+/g, '.')}` : null, isButton: !!top && (top === b || b.contains(top)), pressed: b.getAttribute('aria-pressed') };
    }, [at.rect[0], at.rect[1] + at.rect[3]]).catch((e) => ({ error: e.message }));
    P.note('bookmark point', { hit });
    await P.snap('hover');
    if (hit && !hit.error) {
      const box = await outerBoxOf(P);
      if (box) await P.t.page.mouse.click(box.x + hit.x, box.y + hit.y);
    }
    await sleep(900);
    const after = await P.frame.evaluate(() => [...document.querySelectorAll('button[aria-label="Remove bookmark"], button[title="Remove bookmark"], button[aria-pressed="true"]')].length).catch(() => -1);
    P.note('marked after the mouse click', { after });
    await P.snap('marked');
    await P.click({ sel: 'button[title="Bookmarks"], button[aria-label="Bookmarks"]', prefer: 'highest' });
    await sleep(1000);
    await P.snap('listed', { window: true });
    const item = await P.click({ re: 'tall bar', kinds: 'button, [role="button"], [role="menuitem"], [role="option"], li, a, div[tabindex], .menu-item', exact: true });
    await sleep(1500);
    await P.snap('opened');
    P.note('bookmark opened', { item });
  } },
  boxheight: { place: 'mid', items: ['C2.03'], run: async (P) => {
    if (!(await P.open('history'))) return;
    await P.box();
    await P.snap('h0');
    const lines = ['First line of a draft', 'second line', 'third line', 'fourth line', 'fifth line', 'sixth line'];
    await P.record('grow', async () => {
      for (let i = 0; i < lines.length; i++) {
        if (i) await P.key('Shift+Enter');
        await P.type(lines[i], 4);
        await sleep(350);
      }
    }, { ms: 6000, anchor: '' });
    await P.snap('h6');
    await P.record('shrink', async () => { await P.key('Control+a'); await P.key('Backspace'); }, { ms: 1500 });
    await P.snap('cleared');
  } },
  openlong: { place: 'mid', items: ['C2.04', 'C8.01'], run: async (P) => {
    await I.layout(P.t, P.place);
    let ok = false;
    await P.record('open', async () => { ok = await P.open('long'); }, { ms: 4000, frameAfter: true });
    if (ok) await P.snap('opened');
  } },
  rename: { place: 'mid', items: ['C2.05', 'C4.01'], run: async (P) => {
    if (!(await P.open('empty'))) return;
    await P.record('first', async () => { await P.send('Name this conversation. Reply with the single word Named.'); }, { ms: 5000 });
    await P.waitText('Named', 15000);
    await P.settle(3000);
    await P.snap('titled', { window: true });
    const cmd = P.side === 'tower' ? 'agentTower.chat.renameSessionTab' : 'claude-vscode.renameSessionTab';
    await P.record('rename', async () => {
      P.t.call(`setTimeout(() => vscode.commands.executeCommand(${JSON.stringify(cmd)}).then(() => {}, () => {}), 50); return true;`).catch(() => {});
      const quick = P.t.page.locator('.quick-input-widget').first();
      const shown = await until(() => quick.isVisible().catch(() => false), 3000, 100);
      if (shown) {
        await P.snap('rename-box', { window: true });
        await P.t.page.keyboard.press('Control+a');
        await P.t.page.keyboard.type('Renamed by the probe', { delay: 10 });
        await P.t.page.keyboard.press('Enter');
      } else P.note('no rename box', { cmd });
    }, { ms: 4000 });
    await P.snap('renamed', { window: true });
  } },
  todo: { place: 'mid', items: ['C2.06'], run: async (P) => {
    if (!(await P.open('empty'))) return;
    await P.box();
    await P.record('appears', async () => { await P.send('[turn:cc-probe] todo'); }, { ms: 3500, anchor: '[turn:cc-probe] todo' });
    await P.snap('list');
    await P.record('updates', async () => { P.gate('todo'); }, { ms: 3000, anchor: '[turn:cc-probe] todo' });
    await P.snap('list-updated');
  } },
  width: { place: 'side', items: ['C2.07'], run: async (P) => {
    if (!(await P.open('entries'))) return;
    await P.scrollTo('Why it is slow');
    await P.snap('w300');
    await P.record('to700', async () => { await I.sideWidth(P.t, 700); }, { ms: 2500, anchor: 'Why it is slow' });
    await P.snap('w700');
    await P.record('to300', async () => { await I.sideWidth(P.t, 300); }, { ms: 2500, anchor: 'Why it is slow' });
    await P.snap('w300-again');
  } },
  modes: { place: 'mid', items: ['C3.01', 'C7.10'], run: async (P) => {
    if (!(await P.open('empty'))) return;
    const ctl = P.side === 'tower' ? TOWER_MODE : OFFICIAL_MODE;
    for (const theme of ['dark', 'light', 'hc', 'hcl']) {
      await I.inTheme(P.t, P.frame, theme);
      await P.box();
      const hit = await P.waitControl(ctl);
      P.note('mode control', { theme, hit });
      if (hit) await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch((e) => P.note('click failed', { error: e.message }));
      await sleep(900);
      await P.snap(`menu-${theme}`, { window: true });
      await P.key('Escape');
      await sleep(400);
    }
    await I.inTheme(P.t, P.frame, 'dark');
    await P.box();
    for (let i = 1; i <= 4; i++) { await P.key('Shift+Tab'); await sleep(700); await P.snap(`shift-tab-${i}`); }
    if (P.side === 'tower') {
      const ok = await P.frame.selectOption('#mode', { label: 'Auto' }).then(() => true).catch((e) => e.message);
      P.note('select Auto', { ok });
    } else {
      const hit = await P.waitControl(ctl);
      if (hit) await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch(() => {});
      await sleep(700);
      const auto = await P.click({ re: '^auto', kinds: MENU_ITEMS, exact: true });
      P.note('pick Auto', { auto });
    }
    await sleep(1200);
    await P.snap('auto');
  } },
  models: { place: 'mid', items: ['C3.01', 'C3.02', 'C3.03', 'C7.12'], profile: 'cc-probe-models', run: async (P) => {
    if (!(await P.open('empty'))) return;
    await P.send('First turn. Reply with the single word One.');
    await P.waitText('One', 15000);
    await P.settle(3000);
    const ctl = { sel: '[role="combobox"][title^="Switch model"]' };
    const before = await P.waitControl(ctl);
    P.note('model control before', { before });
    if (before) await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch(() => {});
    await sleep(1000);
    await P.snap('menu', { window: true });
    const pick = await P.click({ re: '^Stand-in 2', kinds: MENU_ITEMS });
    P.note('pick model', { pick });
    await sleep(1200);
    if (await P.frame.evaluate(() => !!document.querySelector('[role="menu"]:not([hidden]), [role="listbox"]:not([hidden]), #modelMenu:not([hidden])')).catch(() => false)) await P.key('Escape');
    await sleep(400);
    const after = await P.waitControl(ctl);
    P.note('model control after', { after });
    await P.snap('picked');
    await P.send('Second turn. Reply with the single word Two.');
    await P.waitText('Two', 15000);
    await P.settle();
    await P.snap('switched');
    const line = await P.frame.evaluate(() => {
      const own = [...document.querySelectorAll('#log .switch-line')].map((e) => e.textContent.trim());
      const words = [...document.body.innerText.split('\n')].filter((l) => /switched to|set model to|model changed/i.test(l));
      return { own, words };
    }).catch((e) => ({ error: e.message }));
    P.note('switch line', line);
  } },
  arnmodels: { place: 'mid', items: ['C3.02'], profile: 'cc-probe-arn-models', run: async (P) => {
    if (!(await P.open('empty'))) return;
    await P.send('First turn. Reply with the single word One.');
    await P.waitText('One', 15000);
    await P.settle(3000);
    const ctl = { sel: '[role="combobox"][title^="Switch model"]' };
    const button = await P.waitControl(ctl);
    P.note('model control', { button });
    if (button) await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch(() => {});
    await sleep(1000);
    P.note('menu rows', await menuRows(P));
    await P.snap('menu', { window: true });
    await P.key('ArrowDown');
    await sleep(1200);
    P.note('rows with one lit by Down', await menuRows(P));
    await P.snap('lit', { window: true });
    await P.key('Escape');
  } },
  moremodels: { place: 'mid', items: ['C3.02'], profile: 'cc-probe-more-models', run: async (P) => {
    if (!(await P.open('empty'))) return;
    await P.send('First turn. Reply with the single word One.');
    await P.waitText('One', 15000);
    await P.settle(3000);
    const ctl = { sel: '[role="combobox"][title^="Switch model"]' };
    const openMenu = async () => { const b = await P.waitControl(ctl); P.note('model control', { b }); if (b) await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch(() => {}); await sleep(1000); };
    await openMenu();
    P.note('menu', await menuState(P));
    await P.snap('menu', { window: true });
    P.note('click More models', { hit: await P.click({ re: '^More models', kinds: '[role="option"]' }) });
    await sleep(1000);
    P.note('more open', await menuState(P));
    await P.snap('more', { window: true });
    /* Forced: Playwright refuses to click an element marked aria-disabled, which a pointer can still click. */
    const locked = await P.control({ re: '^Fable 5\\.2', kinds: '[role="option"]' });
    P.note('click a locked row', { hit: locked });
    if (locked && !locked.error) await P.frame.click('[data-ccp-hit]', { timeout: 5000, force: true }).catch((e) => P.note('click failed', { error: e.message }));
    await sleep(800);
    P.note('after the click', await menuState(P));
    await P.snap('locked-click', { window: true });
    await P.key('Enter');
    await sleep(800);
    P.note('after Enter on it', await menuState(P));
    P.note('pick a folded row', { hit: await P.click({ re: '^Sonnet 4\\.6', kinds: '[role="option"]' }) });
    await sleep(1500);
    P.note('after the pick', await menuState(P));
    await openMenu();
    P.note('opened again', await menuState(P));
    await P.snap('picked-open', { window: true });
    await P.key('Escape');
  } },
  ownrow: { place: 'mid', items: ['C3.02'], profile: 'cc-probe-own-row',
    before: async (t) => { ownRowEnvWas = await t.call('return vscode.workspace.getConfiguration().inspect("claudeCode.environmentVariables").globalValue;').catch(() => undefined); },
    after: async (t) => { await setting(t, 'claudeCode.environmentVariables', ownRowEnvWas === undefined ? null : ownRowEnvWas).catch(() => {}); },
    run: async (P) => {
      if (!(await P.open('empty'))) return;
      /* What the host sends the page from now on (secondList()). */
      await P.frame.evaluate(() => {
        window.__ccpHost = [];
        window.addEventListener('message', (e) => { const m = e.data && e.data.type === 'from-extension' ? e.data.message : null; if (m && m.request && m.request.type === 'update_state') window.__ccpHost.push(m); });
      }).catch(() => {});
      await P.send('First turn. Reply with the single word One.');
      await P.waitText('One', 15000);
      await P.settle(3000);
      const ctl = { sel: '[role="combobox"][title^="Switch model"]' };
      const openMenu = async () => { const b = await P.waitControl(ctl); P.note('model control', { b }); if (b) await P.frame.click('[data-ccp-hit]', { timeout: 5000 }).catch(() => {}); await sleep(1000); };
      const shut = async () => { if ((await menuState(P)).open) await P.key('Escape'); await sleep(400); };
      await openMenu();
      P.note('first list', await menuState(P));
      await P.snap('first', { window: true });
      P.note('pick Sonnet 4.6', { hit: await P.click({ re: '^Sonnet 4\\.6', kinds: '[role="option"]' }) });
      await sleep(1500);
      await shut();
      P.note('after the pick', await menuState(P));
      P.note('the second list', await secondList(P));
      await sleep(1000);
      await openMenu();
      P.note('with the second list', await menuState(P));
      await P.snap('kept', { window: true });
      P.note('pick Opus 5.5', { hit: await P.click({ re: '^Opus 5\\.5', kinds: '[role="option"]' }) });
      await sleep(1500);
      await shut();
      await openMenu();
      P.note('after another pick', await menuState(P));
      await P.snap('another', { window: true });
      await P.key('Escape');
      /* Agent Tower's channels start with claudeCode.environmentVariables too (chat/src/host/official-env.js): put back
         before its page is opened. */
      if (P.side === 'official') { await setting(P.t, 'claudeCode.environmentVariables', ownRowEnvWas === undefined ? null : ownRowEnvWas).catch(() => {}); await sleep(2000); }
    } },
  menus: { place: 'mid', items: ['C3.05', 'C6.02'], run: async (P) => {
    if (!(await P.open('empty'))) return;
    await P.box();
    await P.type('/');
    await sleep(1200);
    await P.snap('slash');
    await P.key('Escape');
    await sleep(500);
    await P.snap('slash-escaped');
    await P.clear();
    await P.type('@READ');
    await sleep(1800);
    await P.snap('at');
    await P.key('Escape');
    await sleep(500);
    await P.snap('at-escaped');
    await P.clear();
  } },
  slashfind: { place: 'mid', items: ['C3.05'], run: async (P) => {
    if (!(await P.open('empty'))) return;
    for (const words of SLASH_WORDS) {
      await P.clear();
      await P.type(`/${words}`, 20);
      await sleep(700);
      await P.snap(`q-${words}`);
    }
    await P.key('Escape');
    await P.clear();
  } },
  slashpick: { place: 'mid', items: ['C3.05'], run: async (P) => {
    if (!(await P.open('empty'))) return;
    for (const name of ['feedback', 'bug']) {
      await P.clear();
      await P.type(`/${name}`, 30);
      await sleep(900);
      await P.snap(`${name}-typed`);
      await P.key('Enter');
      await sleep(1500);
      P.note('box holds', { name, box: await boxText(P) });
      await P.snap(`${name}-entered`, { window: true });
      await P.key('Escape');
      await sleep(600);
    }
    await P.clear();
  } },
  at: { place: 'mid', items: ['C3.06'], run: async (P) => {
    if (!(await P.open('empty'))) return;
    const ways = [['press', async () => { await P.key('Shift+Digit2'); await sleep(900); await P.snap('press-at'); await P.type('READ', 60); }],
      ['type', async () => { await P.type('@READ', 60); }],
      ['insert', async () => { await P.t.page.keyboard.insertText('@'); await sleep(900); await P.snap('insert-at'); await P.type('READ', 60); }]];
    for (const [name, go] of ways) {
      await P.clear();
      await sleep(500);
      await go();
      await sleep(1500);
      P.note('box holds', { way: name, box: await boxText(P) });
      await P.snap(`${name}-list`, { window: true });
      await P.key('Enter');
      await sleep(1200);
      P.note('box after Enter', { way: name, after: await boxText(P) });
      await P.snap(`${name}-picked`);
      await P.key('Escape');
    }
  } },
  window: { place: 'mid', items: ['C5.01', 'C5.03', 'C8.02'], run: async (P) => {
    if (!(await P.open('entries'))) return;
    await P.box();
    await P.key('Control+Alt+f');
    await sleep(1200);
    await P.snap('set-focusview');
    if (await P.open('history')) { await P.box(); await P.type('half a draft for the other window', 10); await sleep(800); await P.snap('set-draft'); }
    if (!P.t.openWindow) { P.note('no second window', {}); return; }
    if (!P.prep.window2) P.prep.window2 = await P.t.openWindow({ name: 'ccprobe2' }).catch((e) => { P.note('second window failed', { error: e.message }); return null; });
    const w2 = P.prep.window2;
    if (!w2) return;
    const t2 = { ...P.t, page: w2.page, call: w2.call };
    for (const st of ['entries', 'history']) {
      await I.layout(t2, P.place).catch(() => {});
      const o = await I.open(t2, P.prep, P.side, P.place, st).catch((e) => ({ frame: null, why: e.message }));
      P.note('window two open', { st, ok: !!o.frame, why: o.why || '' });
      if (o.frame) await cx.settled(o.frame, 5000);
      await w2.page.screenshot({ path: path.join(P.dir, `${P.side}-w2-${st}-window.png`) }).catch(() => {});
      if (o.frame) {
        fs.writeFileSync(path.join(P.dir, `${P.side}-w2-${st}.txt`), String(await o.frame.evaluate(() => document.body.innerText).catch((e) => e.message)));
        const box = await o.frame.evaluate(() => { const e = document.querySelector('#input') || [...document.querySelectorAll('[contenteditable]:not([contenteditable="false"])')].pop(); return e ? (e.value !== undefined ? e.value : e.innerText) : null; }).catch(() => null);
        P.note('window two box', { st, box, focusView: await o.frame.evaluate(() => document.body.classList.contains('focus-view')).catch(() => null) });
      }
    }
    await t2.call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  } },
  memory: { place: 'mid', items: ['C5.01', 'C5.03', 'C5.04', 'C6.06'], run: async (P) => {
    const mid = P.prep.shapes[P.prep.sources.long].middle;
    if (!(await P.open('entries'))) return;
    await P.box();
    await P.key('Control+Alt+f');
    await sleep(1200);
    await P.snap('set-entries-focusview');
    if (await P.open('history')) { await P.box(); await P.type('half a draft about the parser', 10); await sleep(600); await P.snap('set-history-draft'); }
    if (await P.open('long')) { await P.scrollTo(mid); await P.snap('set-long-scrolled'); }
    for (const st of ['entries', 'tools', 'history', 'long']) { if (await P.open(st)) { await P.settle(3000); await P.snap(`back-${st}`); } }
  } },
  'memory-reload': { place: 'mid', items: ['C5.01', 'C5.03', 'C5.04'], run: async (P) => {
    /* The step reloads the window once, before it looks at Claude Code's panel; the memory probe, run before it, set
       both pages' conversations. */
    if (P.side === 'official' && P.t.reload) {
      P.note('reloading', {});
      await P.t.reload().catch((e) => P.note('reload failed', { error: e.message }));
      await until(() => P.t.call('return !!vscode.extensions.getExtension("xnervwang.agent-tower");').catch(() => false), 30000, 500);
    }
    for (const st of ['entries', 'tools', 'history', 'long']) { if (await P.open(st)) { await P.settle(3000); await P.snap(`reloaded-${st}`); } }
  } },
  keep: { place: 'mid', items: ['C5.03', 'C5.04'], run: async (P) => {
    if (!(await P.open('history'))) return;
    await P.box();
    await P.type('half a draft about the parser', 10);
    await sleep(600);
    await P.snap('draft');
    if (!(await P.open('entries'))) return;
    if (!(await P.open('history'))) return;
    await P.settle(3000);
    await P.snap('draft-back');
    if (!(await P.open('long'))) return;
    await P.scrollTo(P.prep.shapes[P.prep.sources.long].middle);
    await P.snap('scrolled');
    if (!(await P.open('entries'))) return;
    if (!(await P.open('long'))) return;
    await P.settle(3000);
    await P.snap('scrolled-back');
  } },
  tabwalk: { place: 'mid', items: ['C6.01', 'C6.03'], run: async (P) => {
    for (const state of ['empty', 'approval', 'question']) {
      if (!(await P.open(state))) continue;
      await P.box();
      const stops = [];
      for (let i = 1; i <= 12; i++) {
        await P.key('Tab');
        await sleep(250);
        stops.push(await P.focus());
        await P.snap(`${state}-tab${String(i).padStart(2, '0')}`);
      }
      fs.writeFileSync(path.join(P.dir, `${P.side}-${state}-stops.json`), JSON.stringify(stops, null, 1));
      await P.finish();
    }
  } },
  escask: { place: 'mid', items: ['C6.02'], run: async (P) => {
    if (!(await P.open('question'))) return;
    await P.snap('asked');
    await P.box();
    await P.key('Escape');
    await P.settle(3000);
    await P.snap('escaped');
  } },
  askrows: { place: 'mid', items: [], ms: 900000, before: askBefore, after: askAfter, run: askRowsRun },
  'askrows-side': { place: 'side', items: [], ms: 900000, before: askBefore, after: askAfter, run: askRowsRun },
  askwait: { place: 'mid', items: [], ms: 900000, before: askBefore, after: askAfter, run: (P) => askWaitRun(P, 'hidden', async (X) => {
    await exec(X.t, 'workbench.action.files.newUntitledFile');
    X.note('page behind a new file', { ms: askHideMs() });
    await sleep(askHideMs());
    await exec(X.t, 'workbench.action.openPreviousRecentlyUsedEditor');
    await sleep(800);
    return !!(await X.refind('', 15000));
  }) },
  ends: { place: 'mid', items: [], ms: 900000, run: endsRun },
  stops: { place: 'mid', items: [], ms: 900000, run: stopsRun },
  'askwait-close': { place: 'mid', items: [], ms: 600000, before: askBefore, after: askAfter, run: (P) => askWaitRun(P, 'closed', async (X) => {
    const id = await askId(X);
    await exec(X.t, 'workbench.action.closeAllEditors');
    X.note('tab closed', { id, ms: ASK_AWAY_MS });
    await sleep(ASK_AWAY_MS);
    return askOpenAgain(X, id, ASKROWS.opening);
  }) },
  'askwait-reload': { place: 'mid', items: [], ms: 600000, before: askBefore, after: askAfter, run: (P) => askWaitRun(P, 'reloaded', async (X) => {
    const id = await askId(X);
    if (!X.t.reload) return false;
    await X.t.reload().catch((e) => X.note('reload failed', { error: e.message }));
    await until(() => X.t.call('return !!vscode.extensions.getExtension("xnervwang.agent-tower");').catch(() => false), 30000, 500);
    X.note('window reloaded', { id });
    await sleep(5000);
    return askOpenAgain(X, id, ASKROWS.opening);
  }) },
  keys: { place: 'mid', items: ['C6.04', 'C6.05'], before: async (t, prep) => { SEL_FILE(prep); }, run: async (P) => {
    const seen = [];
    for (const key of ['Control+Escape', 'Meta+Escape']) {
      if (!(await P.open('empty'))) return;
      await P.t.call('const d = await vscode.workspace.openTextDocument(arg); await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.Two, preserveFocus: true }); return true;', path.join(P.prep.folder, 'sel.js')).catch(() => {});
      await sleep(800);
      await P.box();
      seen.push({ key, at: 'box', ...(await P.focus()) });
      await P.key(key); await sleep(900);
      seen.push({ key, at: 'after one', ...(await P.focus()) });
      await P.snap(`${key.replace('+', '-')}-1`, { window: true });
      await P.key(key); await sleep(900);
      seen.push({ key, at: 'after two', ...(await P.focus()) });
      await P.snap(`${key.replace('+', '-')}-2`, { window: true });
    }
    for (const key of ['Control+n', 'Meta+n']) {
      if (!(await P.open('history'))) return;
      await P.t.page.locator('.editor-group-container .tab.active').first().click().catch(() => {});
      await sleep(500);
      await P.key(key); await sleep(2500);
      seen.push({ key, tabs: await tabsNow(P.t) });
      await P.snap(`${key.replace('+', '-')}`, { window: true });
    }
    fs.writeFileSync(path.join(P.dir, `${P.side}-keys.json`), JSON.stringify(seen, null, 1));
  } },
  'keys-side': { place: 'side', items: ['C6.04'], before: async (t, prep) => { SEL_FILE(prep); }, run: async (P) => {
    const seen = [];
    for (const key of ['Control+Escape', 'Meta+Escape']) {
      if (!(await P.open('empty'))) return;
      await P.t.call('const d = await vscode.workspace.openTextDocument(arg); await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.One, preserveFocus: true }); return true;', path.join(P.prep.folder, 'sel.js')).catch(() => {});
      await sleep(800);
      await P.box();
      seen.push({ key, at: 'box', ...(await P.focus()) });
      await P.key(key); await sleep(800);
      seen.push({ key, at: 'after one', ...(await P.focus()) });
      await P.snap(`${key.replace('+', '-')}-1`, { window: true });
      await P.key(key); await sleep(800);
      seen.push({ key, at: 'after two', ...(await P.focus()) });
      await P.snap(`${key.replace('+', '-')}-2`, { window: true });
      await P.finish();
    }
    fs.writeFileSync(path.join(P.dir, `${P.side}-focus.json`), JSON.stringify(seen, null, 1));
  } },
  focusview: { place: 'mid', items: ['C6.06', 'C8.02'], run: async (P) => {
    if (!(await P.open('entries'))) return;
    await P.snap('before');
    await P.box();
    await P.key('Control+Alt+f');
    await P.settle(3000);
    await P.snap('on');
    await P.key('Control+Alt+f');
    await P.settle(3000);
    await P.snap('off');
  } },
  find: { place: 'mid', items: ['C7.01'], run: async (P) => {
    if (!(await P.open('long'))) return;
    await P.box();
    await P.key('Control+f');
    await sleep(800);
    await P.snap('find-open');
    await P.type('the', 30);
    await sleep(1200);
    await P.snap('find-typed');
    await P.key('Enter');
    await sleep(900);
    await P.snap('find-next');
    await P.key('Escape');
    await sleep(500);
    await P.snap('find-closed');
  } },
  suggest: { place: 'mid', items: ['C7.02'], run: async (P) => {
    if (!(await P.open('empty'))) return;
    await P.send('[turn:claude-suggestion-boxes] reply');
    await P.waitText('Mango', 15000);
    await P.settle();
    await P.snap('suggested');
  } },
  signin: { place: 'mid', items: ['C7.03'], before: async (t) => { await setting(t, 'claudeCode.disableLoginPrompt', false); }, run: async (P) => {
    if (P.side === 'tower') return;
    await I.layout(P.t, P.place);
    await exec(P.t, 'claude-vscode.editor.open').catch(() => {});
    const region = await I.regionOf(P.t, P.place);
    P.frame = await I.shown(P.t, 'official', region, '', 15000) || await I.frameIn(P.t, 'official', region);
    P.region = region;
    if (P.frame) { P.state = 'empty'; await P.settle(5000); await P.snap('signin'); } else { P.note('no page', {}); await P.t.page.screenshot({ path: path.join(P.dir, 'official-signin-window.png') }); }
  }, after: async (t) => { await setting(t, 'claudeCode.disableLoginPrompt', true).catch(() => {}); } },
  ring: { place: 'mid', items: ['C7.04'], profile: 't4-context-models', run: async (P) => {
    if (!(await P.open('long'))) return;
    if (P.side === 'tower') { await P.click({ sel: '#ring' }); await sleep(1200); await P.snap('ring', { window: true }); await P.key('Escape'); await sleep(500); }
    await P.box();
    await P.type('/context', 20);
    await sleep(900);
    await P.snap('context-menu');
    await P.key('Enter');
    await sleep(2500);
    await P.snap('context-taken', { window: true });
    await P.key('Escape');
  } },
  fork: { place: 'mid', items: ['C7.13'], run: async (P) => {
    if (!(await P.open('history'))) return;
    /* The button by its exact title or aria-label: a word pattern would also match the conversation's title. */
    const ok = await P.frame.evaluate(() => {
      const b = [...document.querySelectorAll('button[title="Fork or rewind"], button[aria-label="Fork or rewind"]')].pop();
      if (!b) return false;
      for (const x of document.querySelectorAll('[data-ccp-hit], [data-ccp-msg]')) { x.removeAttribute('data-ccp-hit'); x.removeAttribute('data-ccp-msg'); }
      b.setAttribute('data-ccp-hit', '');
      const m = b.closest('.msg, [class*="message"], [class*="Message"]') || b.parentElement;
      m.setAttribute('data-ccp-msg', '');
      return (b.textContent || b.getAttribute('title') || '').trim();
    }).catch(() => false);
    P.note('fork button', { ok });
    if (!ok) return;
    const words = await P.frame.evaluate(() => String((document.querySelector('[data-ccp-msg]') || {}).innerText || '').split('\n').map((l) => l.trim()).filter((l) => l.length > 12)[0] || '').catch(() => '');
    if (words) await P.scrollTo(words.slice(0, 30));
    await P.frame.hover('[data-ccp-msg]').catch(() => {});
    await sleep(600);
    await P.snap('hover');
    await P.frame.click('[data-ccp-hit]', { timeout: 5000, force: true }).catch((e) => P.note('click failed', { error: e.message }));
    await sleep(1200);
    await P.snap('menu', { window: true });
    await P.key('Escape');
  } },
  ctxmenu: { place: 'mid', items: ['C7.13', 'C7.16'], run: async (P) => {
    if (!(await P.open('entries'))) return;
    await P.scrollTo('Why it is slow');
    await P.clickText({ text: 'The parser splits the text', stay: true }, { button: 'right' });
    await sleep(1000);
    await P.snap('menu', { window: true });
    await P.key('Escape');
  } },
  pin: { place: 'mid', items: ['C7.14'], run: async (P) => {
    if (!(await P.open('long'))) return;
    await P.snap('end');
    const box = P.region.box;
    await P.t.page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
    for (const [label, dy] of [['up600', -600], ['up1800', -1200]]) {
      await P.t.page.mouse.wheel(0, dy);
      await P.settle(3000);
      await P.snap(label);
    }
  } },
  up: { place: 'mid', items: ['C7.15'], run: async (P) => {
    if (!(await P.open('history'))) return;
    await P.box();
    await P.key('ArrowUp');
    await sleep(800);
    await P.snap('up');
  } },
  diff: { place: 'mid', items: ['C7.17', 'C1.16'], run: async (P) => {
    if (!(await P.open('entries'))) return;
    await P.scrollTo('I will reuse the lines');
    await P.snap('card');
    let hit;
    if (P.side === 'tower') {
      await P.clickText({ text: 'I will reuse the lines', stay: true }, { hover: true });
      const card = await P.frame.evaluate(() => { const b = document.querySelector('.tool-open-diff, button[title="Open diff"]'); if (!b) return null; const c = b.closest('.tool, .call, [class*="tool"]') || b.parentElement; c.setAttribute('data-ccp-card', ''); return true; }).catch(() => null);
      if (card) await P.frame.hover('[data-ccp-card]').catch(() => {});
      await sleep(500);
      hit = await P.click({ sel: '.tool-open-diff, button[title="Open diff"]' });
    } else {
      hit = (await P.click({ re: '^\\+1\\s*[−-]1$', kinds: 'button, [role="button"], a, span[tabindex]', exact: true })) || await P.click({ re: '^parse\\.js$', kinds: 'a, button, [role="button"]', exact: true, prefer: 'highest' });
    }
    P.note('diff control', { hit });
    await sleep(2500);
    await P.snap('opened', { window: true });
    fs.writeFileSync(path.join(P.dir, `${P.side}-tabs.json`), JSON.stringify(await tabsNow(P.t), null, 1));
  } },
  replies: { place: 'mid', items: ['C7.19', 'C7.20', 'C7.21'], run: async (P) => {
    for (const [name, words, wait] of [['hook', '[turn:claude-hook-blocked] my token is 1234', 'blocked'], ['mermaid', '[turn:t3-replies-markdown] tables', 'Totals by runner'],
      ['worktree', '[turn:claude-worktree-follow] enter', 'Now working in the worktree.']]) {
      if (!(await P.open('empty'))) return;
      await P.send(words);
      await P.waitText(wait, 15000);
      await P.settle();
      await P.snap(name);
      if (name === 'mermaid') { await P.scrollTo('T3-END'); await P.snap('mermaid-chart'); }
    }
  } },
  replywidth: { place: 'side', items: [], run: async (P) => {
    const M = REPLY_WIDTH.MARKS;
    const clear = () => P.t.call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    if (!(await P.open('empty'))) return;
    for (const [how, last] of [['', M.three], ['call', M.after], ['think', M.thought], ['agent', M.done]]) {
      await P.send(`[turn:cc-reply-width] ${how}`.trim());
      if (!(await P.waitText(last, 20000))) P.note('turn not shown', { how, last });
      await P.settle();
    }
    /* The subagent's words show once its call's row is opened, on both pages. */
    const opened = await P.clickText({ text: REPLY_WIDTH.AGENT.description, up: 'button, summary, [role="button"], [aria-expanded], .call-head, .fold-head, .tool-head' }).catch(() => null);
    P.note('subagent row opened', { opened, shown: await P.waitText(M.sub, 10000) });
    await P.settle();
    for (const width of [300, 520]) {
      /* The side bar's width as dragged; a note's own `side` names the page. */
      const bar = await I.sideWidth(P.t, width);
      await sleep(600);
      await P.settle();
      P.note(`w${width} room`, { bar, ...(await P.frame.evaluate(replyRoom, Object.values(M)).catch((e) => ({ error: e.message }))) });
      for (const [label, mark] of [['plain', M.one], ['call', M.lead], ['think', M.thought], ['sub', M.sub]]) {
        await P.scrollTo(mark);
        await P.t.page.mouse.move(2, 2);
        await clear();
        await sleep(500);
        P.note(`w${width} ${label} beside at rest`, await P.frame.evaluate(roomBeside, mark).catch((e) => ({ error: e.message })));
        await P.snap(`w${width}-${label}`);
        const hit = await P.clickText({ text: mark, stay: true }, { hover: true }).catch(() => null);
        if (hit && !hit.error) {
          await sleep(500);
          P.note(`w${width} ${label} beside hovered`, await P.frame.evaluate(roomBeside, mark).catch((e) => ({ error: e.message })));
          await P.snap(`w${width}-${label}-hover`);
        } else P.note(`w${width} ${label} not hovered`, { hit });
      }
    }
  } },
  fired: { place: 'mid', items: [], before: async (t, prep) => { writeFired(prep); }, run: async (P) => {
    if (!(await P.open('fired'))) return;
    const folds = () => P.frame.evaluate(() => [...document.querySelectorAll('#log .msg.user.fired')].map((r) => {
      const clip = r.querySelector('.fold-clip');
      const meta = r.querySelector('.meta');
      const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
      return { folded: !!clip && clip.classList.contains('folded'), max: clip ? clip.style.maxHeight : '', words: clip ? clip.scrollHeight : 0,
        head: meta ? Math.round(meta.getBoundingClientRect().height) : 0, more: shown(r.querySelector('.fold-more')), less: shown(r.querySelector('.fold-less')) };
    })).catch((e) => ({ error: e.message }));
    P.note('fired boxes as opened', { boxes: await folds() });
    await P.scrollTo(FIRED_WORDS.long.slice(0, 30));
    await sleep(800);
    P.note('fired boxes in view', { boxes: await folds() });
    await P.snap('boxes');
    await P.box();
    await P.type('/rewind', 20);
    await sleep(900);
    await P.key('Enter');
    await sleep(2500);
    await P.snap('rewind', { window: true });
    await P.key('Escape');
  } },
  midnotices: { place: 'mid', items: ['C1.28'], run: async (P) => {
    const N = TURNS.MIDNOTICES;
    if (!(await P.open('empty'))) return;
    await P.box();
    await P.send('[turn:cc-probe] midnotices');
    if (!(await P.waitText(N.done, 30000))) P.note('no midnotices turn', {});
    await sleep(1500);
    await P.settle(3000);
    P.note('task lines', { label: 'live', lines: await P.frame.evaluate(taskLines).catch((e) => e.message) });
    P.note('rail rows', { label: 'live', rows: await P.frame.evaluate(railRows).catch((e) => e.message) });
    P.note('log words', { label: 'live', words: await P.frame.evaluate(logWords).catch((e) => e.message) });
    await P.scrollTo(N.wait.description);
    await sleep(600);
    await P.snap('live');
    await P.scrollTo(N.done);
    await sleep(600);
    await P.snap('live-end');
  } },
  bgreopen: { place: 'mid', items: ['C1.28'], before: async (t, prep) => { writeBgReopen(prep); }, run: async (P) => {
    const commands = TURNS.BGCMDS.commands.map((c) => c.description);
    if (await P.open('bgreopen')) await reopened(P, 'reopen', { commands, agent: REOPEN.agent.description, last: REOPEN.answers[2] });
    if (!P.prep.sources.bgreal) return;
    await P.t.call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    if (await P.open('bgreal')) await reopened(P, 'real', { commands, agent: REOPEN.agent.description, last: 'found 2 entries' });
  } },
  clear: { place: 'mid', items: ['C7.24'], run: async (P) => {
    if (!(await P.open('history'))) return;
    await P.box();
    await P.type('/clear', 20);
    await sleep(900);
    await P.snap('typed');
    await P.key('Enter');
    await sleep(2500);
    await P.snap('cleared', { window: true });
  } },
  btw: { place: 'mid', items: ['C7.26'], run: async (P) => {
    if (!(await P.open('running'))) return;
    await P.box();
    await P.type('/btw', 20);
    await sleep(900);
    await P.snap('menu');
    await P.type(' what does the build do?', 10);
    await P.key('Enter');
    await sleep(3000);
    await P.snap('asked');
  } },
  bottomstack: { place: 'side', items: [], run: async (P) => {
    if (!(await P.open('long'))) return;
    await P.send('[turn:cc-compare] approval');
    const asked = await until(() => P.frame.evaluate(stackRect, { where: null }).then((r) => (r && r.card ? r : null)).catch(() => null), 30000, 300);
    P.note('asked', { card: asked && asked.card });
    if (!asked) return;
    await P.settle(3000);
    const words = [I.QUEUED, 'Then run the slow tests as well, and tell me how long they took.', 'Also note the parser\'s new limits in the release notes.',
      'One more: keep the old parser behind a flag until the docs are out.'];
    const span = (x) => (x ? `${x.t}-${x.b}` : '-');
    const out = {};
    const measure = async (label, n) => {
      const got = {};
      for (const where of ['end', 40, 200, 'middle']) got[where] = await P.frame.evaluate(stackRect, { where, words: words.slice(0, n) }).catch((e) => ({ error: e.message }));
      out[label] = got;
      fs.mkdirSync(P.dir, { recursive: true });
      P.note('stack', { label, ...Object.fromEntries(Object.entries(got).map(([w, r]) => [w, r && !r.error ? `card ${span(r.card)} queued ${r.queued.map(span).join(' ')} box ${span(r.box)} away ${r.away}` : r])) });
      fs.writeFileSync(path.join(P.dir, `${P.side}-stack.json`), JSON.stringify(out, null, 1));
      return got;
    };
    const sendQueued = async (n) => {
      for (let i = 0; i < n; i++) {
        const w = words.find((x) => !sent.includes(x));
        sent.push(w);
        await P.send(w);
        await P.waitText(w, 15000);
      }
      await P.settle(3000);
    };
    const sent = [];
    for (const want of [300, 700]) {
      if (want !== 300) { await I.sideWidth(P.t, want); await P.refind(LIVE.approval.opening); await P.settle(3000); }
      if (!sent.length) await sendQueued(1);
      await measure(`w${want}-q1`, 1);
      if (sent.length < 3) await sendQueued(3 - sent.length);
      await measure(`w${want}-q3`, 3);
      await P.frame.evaluate(stackRect, { where: 'end' }).catch(() => null);
      await P.snap(`w${want}-q3-end`);
      await P.frame.evaluate(stackRect, { where: 200 }).catch(() => null);
      await P.snap(`w${want}-q3-up200`);
    }
    /* A fourth message sent with the log at its end: new content while the request waits. */
    await P.frame.evaluate(stackRect, { where: 'end' }).catch(() => null);
    await sendQueued(1);
    const after = await P.frame.evaluate(stackRect, { where: null, words }).catch((e) => ({ error: e.message }));
    out.w700_q4_after = after;
    P.note('stack', { label: 'w700-q4-after', card: after && after.card, queued: after && after.queued, away: after && after.away });
    fs.writeFileSync(path.join(P.dir, `${P.side}-stack.json`), JSON.stringify(out, null, 1));
    await P.snap('w700-q4-after');
  } },
  queuedstatus: { place: 'mid', items: [], run: (P) => queuedStatusRun(P) },
  'queuedstatus-side': { place: 'side', items: [], run: (P) => queuedStatusRun(P) },
  queuededit: { place: 'mid', items: [], run: (P) => queuedEditRun(P) },
  ownmark: { place: 'side', items: [], run: async (P) => {
    if (!(await P.open('empty'))) return;
    await P.send(OWN_MARK);
    /* The answer has come once "Checked" is on the page twice: the message holds it once. */
    const answered = await until(() => P.frame.evaluate(() => (document.body.innerText.match(/\bChecked\b/g) || []).length >= 2).catch(() => false), 20000, 200);
    P.note('answered', { answered: !!answered });
    await P.settle();
    /* Agent Tower's list of your messages opened or closed with its handle on the rail. */
    const listTo = async (open) => {
      const now = await P.frame.evaluate(() => { const b = document.getElementById('navBtn'); return b && !b.hidden ? b.getAttribute('aria-pressed') === 'true' : null; }).catch(() => null);
      if (now === null || now === open) return now;
      /* Clicked in the page: in a page 400px wide or narrower the rail takes no clicks until it peeks (claude-row-look.css). */
      await P.frame.evaluate(() => document.getElementById('navBtn').click()).catch((e) => P.note('list handle click failed', { error: e.message }));
      await sleep(600);
      return P.frame.evaluate(() => document.getElementById('navBtn').getAttribute('aria-pressed') === 'true').catch(() => null);
    };
    for (const want of [300, 520]) {
      const got = await I.sideWidth(P.t, want);
      await P.refind(OWN_MARK_START);
      await P.settle(3000);
      for (const list of P.side === 'tower' ? [false, true] : [false]) {
        const open = P.side === 'tower' ? await listTo(list) : null;
        await P.scrollTo(OWN_MARK_START);
        /* The pointer on the left end of the box that holds the message's words, where the list does not cover it. */
        const at = await P.frame.evaluate(ownMark, { start: OWN_MARK_START, mark: true }).catch((e) => ({ error: e.message }));
        if (at && at.point) await P.frame.hover('[data-ccp-hit]', { position: at.point, force: true, timeout: 5000 }).catch((e) => P.note('hover failed', { error: e.message }));
        else await P.t.page.mouse.move(2, 2);
        await sleep(700);
        const m = await P.frame.evaluate(ownMark, { start: OWN_MARK_START }).catch((e) => ({ error: e.message }));
        P.note('own mark', { want, got, list: open, pointed: !!(at && at.point), ...m });
        await P.snap(`w${want}${list ? '-list' : ''}`);
      }
      if (P.side === 'tower') await listTo(false);
    }
  } },
  drop: { place: 'mid', items: [], before: async (t, prep) => { dropFolder(prep); }, run: (P) => dropProbe(P) },
  'drop-side': { place: 'side', items: [], before: async (t, prep) => { dropFolder(prep); }, run: (P) => dropProbe(P) },
};

/* The workspace file and folder the drop probes drag from the Explorer. */
function dropFolder(prep) {
  fs.writeFileSync(path.join(prep.folder, 'notes.txt'), 'Notes for the drag probe.\n');
  fs.mkdirSync(path.join(prep.folder, 'src'), { recursive: true });
}

/* The drags of lib/dragdrop-probe.js on a new conversation's page, each on an emptied box, with what followed noted.
   Claude Code's panel tells of a drag VS Code took at most once in five seconds, so a drag that leaves at once comes
   that long after the case before. */
async function dropProbe(P) {
  if (!(await P.open('empty'))) return;
  const version = await P.t.call('const e = vscode.extensions.getExtension("anthropic.claude-code"); return e ? e.packageJSON.version : "";').catch(() => '');
  P.note('drop probe', { version, look: await P.frame.evaluate(() => document.body.dataset.look || '').catch(() => ''), wraps: await P.frame.evaluate(DD.spy).catch(() => null) });
  for (const c of DD.casesFor(P.prep.folder)) {
    await P.t.call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await P.clear();
    await P.frame.evaluate(DD.clearBox).catch(() => {});
    await P.frame.evaluate(DD.spy).catch(() => {});
    await sleep(c.name.startsWith('leave') ? 5500 : 400);
    const events = await P.frame.evaluate(DD.dragIn, c).catch((e) => ({ error: e.message }));
    await sleep(1800);
    const after = await P.frame.evaluate(DD.readDrop).catch((e) => ({ error: e.message }));
    P.note(`drop ${c.name}`, { events, after, notices: await DD.notices(P.t.page) });
    if (['leave-files', 'drop-uri', 'drop-missing', 'drop-files', 'drop-both'].includes(c.name)) await P.snap(`drop-${c.name}`, { window: c.name.startsWith('leave') });
  }
}

/* After both sides of a probe: joins the two pictures of each label both sides took (Claude Code's panel on the left,
   Agent Tower's page on the right). */
function joinShots(dir, labels) {
  const out = [];
  for (const l of labels) {
    const a = path.join(dir, `official-${l}.png`), b = path.join(dir, `tower-${l}.png`);
    if (fs.existsSync(a) && fs.existsSync(b)) { try { out.push(path.basename(cc.join(a, b, path.join(dir, `${l}.png`)))); } catch (_) { /* odd sizes */ } }
  }
  return out;
}

/* The probes of step `step`'s share (lib/cc-probe-steps.js STEPS) that AGENT_TOWER_CHAT_CC_PROBE names, or the whole
   share when it is unset, in PROBES' order, with memory before memory-reload. Names that are not probes are given back
   as `unknown`. */
function picked(step, env = process.env) {
  const share = STEPS[step] || [];
  const want = String(env.AGENT_TOWER_CHAT_CC_PROBE || '').split(',').map((s) => s.trim()).filter(Boolean);
  const names = new Set(want.length ? want.filter((n) => PROBES[n]) : share);
  if (names.has('memory-reload')) names.add('memory');
  return { names: Object.keys(PROBES).filter((n) => names.has(n) && share.includes(n)), unknown: want.filter((n) => !PROBES[n]) };
}

/* Step `step`: runs the probes picked() returns for it, then takes the step's last picture with last({ features, part,
   expect }). t: { page, call, check, shot, out, prepared, reload, openWindow } */
async function run(t, step, last = null) {
  const { check, out, prepared: prep } = t;
  if (!prep) { console.log(`  note  ${step} is taken only when AGENT_TOWER_CHAT_UI_STEPS names it, since it installs Claude Code's extension from the marketplace`); return; }
  if (!check(!!STEPS[step], `${step}: lib/cc-probe-steps.js gives the step a share of the probes`, Object.keys(STEPS))) return;
  const { names, unknown } = picked(step);
  if (!check(unknown.length === 0, `${step}: AGENT_TOWER_CHAT_CC_PROBE names only existing probes`, unknown)) return;
  if (!names.length) { console.log(`  note  ${step}: AGENT_TOWER_CHAT_CC_PROBE names none of its probes (${STEPS[step].join(', ')})`); return; }
  const installed = await t.call('const e = vscode.extensions.getExtension("anthropic.claude-code"); return e ? e.packageJSON.version : "";').catch(() => '');
  if (!check(!!installed, `${step}: Claude Code's own extension is installed beside Agent Tower`, installed)) return;
  const trust = await t.call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, prep.folder).catch((e) => String(e));
  const asPanel = await cc.panelTrust(t, prep.folder);
  check(trust === true && asPanel.trusted === true, `${step}: Claude Code's own program, started in the folder as its panel starts it, reports the folder Agent Tower marked trusted as trusted, so the panel does not ask`, { trust, asPanel });
  const was = {
    channels: await t.call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;').catch(() => undefined),
    theme: await t.call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;').catch(() => undefined),
  };
  await useProfile(t, prep, PROFILE);
  await setting(t, 'workbench.colorTheme', 'Default Dark Modern');
  const root = path.join(out, 'cc-probe');
  fs.mkdirSync(root, { recursive: true });
  /* What each extension contributes: its commands and keys, for the probes' notes. */
  const contrib = await t.call(`const pick = (id) => { const e = vscode.extensions.getExtension(id); const c = (e && e.packageJSON.contributes) || {};
    return { version: e && e.packageJSON.version, commands: (c.commands || []).map((x) => [x.command, x.title]), keybindings: c.keybindings || [], configuration: Object.keys(((Array.isArray(c.configuration) ? c.configuration[0] : c.configuration) || {}).properties || {}) }; };
    return { official: pick("anthropic.claude-code"), tower: pick("xnervwang.agent-tower") };`).catch((e) => ({ error: String(e) }));
  fs.writeFileSync(path.join(root, 'contributes.json'), JSON.stringify(contrib, null, 1));
  /* One index of every cc-probe step the run takes: the probes a step before this one took stay in it. */
  const indexFile = path.join(root, 'index.json');
  const index = { official: installed, probes: {}, steps: {} };
  try {
    const had = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
    if (had && had.probes) Object.assign(index, { probes: had.probes, steps: had.steps || {} });
  } catch (_) { /* the run's first cc-probe step */ }
  index.steps[step] = names;
  const took = {};
  console.log(`  note  ${step}: Claude Code ${installed}; probes ${names.join(', ')}`);
  try {
    for (const name of names) {
      const probe = PROBES[name];
      const dir = path.join(root, name);
      fs.mkdirSync(dir, { recursive: true });
      const log = [];
      const labels = new Set();
      const t0 = Date.now();
      slept = 0;
      if (probe.before) await probe.before(t, prep).catch((e) => log.push({ what: 'before failed', error: e.message }));
      if (probe.profile) await useProfile(t, prep, probe.profile);
      const failed = [];
      for (const side of ['official', 'tower']) {
        const P = sideOf(t, prep, side, probe.place, dir, log);
        try { await withTimeout(probe.run(P), probe.ms || PROBE_MS, `${name} on ${side}`); } catch (e) { failed.push(`${side}: ${e.message}`); P.note('probe failed', { error: e.message }); await I.keepWhy(t, path.join(dir, `${side}-failed`)).catch(() => {}); }
        for (const l of P.shots) labels.add(l);
        await P.finish();
        await t.call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
      }
      if (probe.after) await probe.after(t, prep).catch(() => {});
      if (probe.profile) await useProfile(t, prep, PROFILE);
      const joined = joinShots(dir, [...labels]);
      fs.writeFileSync(path.join(dir, 'log.json'), JSON.stringify(log, null, 1));
      took[name] = index.probes[name] = { step, items: probe.items, place: probe.place, joined, labels: [...labels], failed, ms: Date.now() - t0, slept };
      fs.writeFileSync(indexFile, JSON.stringify(index, null, 1));
      console.log(`  note  cc-probe ${name}: ${joined.length} joined of ${labels.size} labels in ${Math.round((Date.now() - t0) / 1000)} s, ${Math.round(slept / 1000)} s of it in pauses${failed.length ? `; failed: ${failed.join(' | ')}` : ''}`);
    }
  } finally {
    await setting(t, 'agentTower.chat.claude.channels', was.channels).catch(() => {});
    await setting(t, 'workbench.colorTheme', was.theme).catch(() => {});
    if (prep.window2) await prep.window2.close().catch(() => {});
    prep.window2 = null;
    await t.call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
  }
  const ran = Object.keys(took);
  check(ran.length === names.length, `${step}: every probe picked ran (${ran.length} of ${names.length})`, names.filter((n) => !took[n]));
  const broke = ran.filter((n) => took[n].failed.length).map((n) => ({ probe: n, failed: took[n].failed }));
  check(broke.length === 0, `${step}: no probe stopped partway on either page`, broke);
  if (last) {
    await last({ features: ['claude-probe'], part: '#workbench\\.parts\\.editor',
      expect: 'The editor area after the last probe closed its tabs: no editor open, and the rest of the window as the step found it.' });
  }
}

module.exports = { run, picked, PROBES, PROFILE, writeBgReopen, REOPEN, REOPEN_ID };
