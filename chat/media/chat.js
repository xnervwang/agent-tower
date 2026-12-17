// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page. It draws the items and head that src/ui/chat-panel.js posts (shapes in src/ui/view-model.js) and
 * sends back what the user does. It keeps no conversation state of its own beyond the draft in the input, which
 * survives the page being unloaded while hidden, and the attachments waiting for the next message (images, PDF and
 * text files, selections, files picked with @), which do not.
 *
 * Messages in:  reset { items, head, shift? }, update { items, head }, models { models, current, error },
 *               options { options: [{ id, name, value, values: [{ value, name, description? }] }] },
 *               commands { commands: [{ name, description }] },
 *               caps { images, files, selection, pdf, text, rewind, info, replyImages, connect, forkFrom, detached, denyMessage,
 *               earlier, compact, implementPlan, savePlan, branch, cwd, rewindModes, codeRewind, hostOs }, ideContext { shown, on },
 *               selection { label, context: { selection, file } }, selectionAdded { item }, files { seq, query, items },
 *               questionErrors { requestId, errors }, planBar { summary }, sound { shown, on }, info { rows, error? },
 *               image { id, ok, dataUrl | reason }, draft { text }, conversations { rev, list, self }, composer
 *               { ctrlEnter, attachFile, attachSelection }, permissionMode { shown, auto, bypass }, compose { refs, draft },
 *               prefill { id, text }, draftMessage { id, text }, ask { id, title, quote, detail, buttons }, focus, agentMap { shown, me, background, detached, runs,
 *               subagents, codexExec?, wakeups?, goal? }, stopWork { key, ok }, mapAction { key, action, ok }, view { focus,
 *               pin, toggle }, userColor { color }, paths { results: [{ path, ok }] }, supervisorBadge { mode, ui },
 *               supervisors { keys }, note { text }, earlier { ok, error }, meterInfo { plan }, parent { parent: { id, title },
 *               open }; each carries the extension
 *               host's `now`.
 * Messages out: ready { tz }, send { text, images?, documents?, files?, ranges?, selections?, context? }, abort, permission
 *               { requestId, decision, message? }, question { requestId, action, values }, viewDiff, setModel,
 *               setOption, reloadModels, connectProvider, copy,
 *               openLink, findFiles { query, seq }, addSelection, planBarOpen { part: 'plan' | 'answer', row? }, rewind
 *               { itemId, mode? }, forkFrom { itemId, code? }, info, setSound { on }, image { id, src }, saveImage { dataUrl, name }, copyCwd,
 *               background, stopWork { key },
 *               mapAction { key, action },
 *               openConversation { sourceId, sessionId }, setPermissionMode { mode }, checkPaths { paths },
 *               openFile { path, line, col }, setFocusView { on }, prefilled { id, ok }, askAnswer { id, pick }, messageDrafted { id, ok, busy },
 *               openSupervisor { sourceId, sessionId, title }, planBarConversation { sourceId, sessionId, title }, held { on },
 *               dropFiles { paths }, loadEarlier, compact, meterInfo, contextUsage, setIdeContext { on }, implementPlan
 *               { plan }, savePlan { text }, branch { itemId }, showPlan { item }, planNotesKept { requestId, notes },
 *               openPasted { text }.
 *
 * With each message the page sends the editor's selection, or else the file open in the editor (the composer settings
 * say which), shown lit on the pill under the box; the pill's × leaves it out of this message, and a click on a selection
 * adds it to the message as it is now. The editor's Alt+K, Add to Conversation and Fix with OpenCode put @ references or
 * a draft after the text already in the box. Files dropped anywhere on the page go with the message, as on the Claude
 * Code panel: one from the Explorer or an editor tab as an @ reference, an image from the system as an attachment.
 *
 * The layout is the Claude Code panel's: each row of a reply hangs on a line down the left side with a dot that shows
 * its state, a tool call is one row that opens to its input and result, and the message box carries its buttons in a
 * row under the text. An open permission request or question sits right above the message box until it is answered;
 * 1, 2 and 3 answer a permission request while the focus is in no text field, or in the message box with nothing typed
 * in it for a moment. For an agent that can (caps.compact), a click on the context ring compacts the conversation while
 * no turn runs.
 *
 * Esc stops the turn when no list or box is open. A chime (Agent Tower's kit.js, the same three as Claude Code Plus)
 * sounds when a turn ends and when a permission request or a question arrives, unless the footer's button has muted
 * the chimes. A local image in a reply is read by the extension and comes back as a data: URL; one from the web is
 * shown as a link and never fetched, so an image URL in a reply cannot send data anywhere. A click on an image drawn
 * smaller than it is shows it over the page, as large as the panel allows.
 *
 * Replies link the other conversations they mention by title or id (agentTowerKit's mentions); a click opens one.
 * When the list of conversations changes, a reply is drawn again only if it names or links a conversation that changed.
 * A supervisor's message has a purple bar and background, and the sentences the supervisor added of its own are a
 * shade lighter. A message another conversation sent through Agent Tower is a row of its own on a grey fill, with a
 * coloured bar and a label naming the sender, whose title opens that conversation.
 * The rail on the right edge moves between the user's messages, and its middle button opens a list of them and of the
 * compaction points; a click scrolls to one. The , and . keys move as its arrows do, while the focus is in no text
 * field. The subagent filter's pill opens a menu, as the Claude Code panel's does: All shows everything; Main hides what
 * subagents did and folds their progress; a subagent's entry shows only that subagent's rows. A request that still
 * waits for the user stays under every choice. The menu lists each subagent the log has, finished ones too, for as long
 * as the log has it. Whether the list is open and what the filter shows live in the page's state.
 * The ring under the message box fills with the share of the context window in use. Hovered or focused, it opens a box
 * with what is left until the agent compacts on its own and what fills the context; clicked, it opens the Context usage
 * dialog (context-usage.js), with a Compact button where the agent has a compact command. On a Codex page a click
 * compacts.
 *
 * Code blocks that name a language are coloured by highlight.js with the theme's colours; one without a language stays
 * plain, as guessing goes wrong on logs and output. A reply that is streaming is drawn again at a pace its drawing cost
 * sets, and the block it is still writing is coloured once it is closed or the turn ends. The paths a reply names, and
 * the file of a read, edit or write row, become links once the extension has checked that they are files. An edit's row
 * opens to show its change as red and green lines, and a todowrite row opens to show its list. Focus view hides all but
 * your messages and the last reply of each turn; the message whose reply is being read stays pinned at the top of the
 * log.
 *
 * A long conversation shows its latest turns first; the turns before them come as the reader scrolls up near the top
 * of the log, and go in above while the row being read stays where it is on the screen.
 *
 * A tab whose conversation another program has open shows its history only: 'readOnly' { text, retry, busy } puts a
 * banner above the log, whose Retry sends 'retry', and leaves the message box out of use, but while `live` says the
 * conversation's turn runs on there and takes what the page sends.
 */

/* The page's logic that needs no DOM, for the tests (require) and the page (window.ChatPage). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatPage = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* Longer code blocks are left plain. */
  const HIGHLIGHT_MAX = 100000;

  /* highlight.js's HTML for `code` in `lang` (the first word after the fence), or '' to leave it plain: no language, one
     highlight.js does not know, or a block over HIGHLIGHT_MAX. */
  function highlightCode(hl, code, lang) {
    const name = String(lang || '').trim().split(/\s+/)[0].toLowerCase();
    if (!hl || !name || typeof code !== 'string' || code.length > HIGHLIGHT_MAX || typeof hl.getLanguage !== 'function' || !hl.getLanguage(name)) return '';
    try { return hl.highlight(code, { language: name, ignoreIllegals: true }).value; } catch (_) { return ''; }
  }

  /* Whether `text` ends inside a fenced code block: a line of three or more backticks or tildes, indented less than
     four spaces, opens one, and a line of the same mark at least as long with nothing after it closes it. A fence in
     a list or a quote is not seen. */
  function openFence(text) {
    let open = '';
    for (const line of String(text || '').split('\n')) {
      const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (!m) continue;
      if (!open) { if (m[1][0] === '~' || !m[2].includes('`')) open = m[1]; }
      else if (m[1][0] === open[0] && m[1].length >= open.length && !m[2].trim()) open = '';
    }
    return !!open;
  }

  /* markdown-it's HTML for `src`. With `plainOpen`, the code block still open at the end of `src` is drawn without
     its language and so left plain. */
  function markdownHtml(md, src, plainOpen) {
    if (!plainOpen || !openFence(src)) return md.render(src);
    const env = {};
    const tokens = md.parse(src, env);
    for (let i = tokens.length - 1; i >= 0; i--) if (tokens[i].type === 'fence') { tokens[i].info = ''; break; }
    return md.renderer.render(tokens, md.options, env);
  }

  /* A code block's HTML (`html`, as markdown-it and highlight.js wrote it into its <code>) with each of its lines in a
     span of class code-line, so that a long line breaks at the panel's edge and its broken parts hang under its indent
     plus HANG_EXTRA columns (--hang, chat.css), as in the Claude Code panel's new look. A tag open across a line end is
     closed at the end of that line and opened again on the next, so that each line is whole by itself; the line breaks
     stay in the text, so the block's text is unchanged. A tab counts as TAB_COLUMNS, and an indent counts for at most
     HANG_MAX columns. */
  const HANG_EXTRA = 3;
  const HANG_MAX = 16;
  const TAB_COLUMNS = 8;
  const VOID_TAG = /^<(?:br|img|wbr|hr|input)\b/i;
  function codeLines(html) {
    const parts = String(html || '').split(/(<[^>]*>)/);
    const open = [];
    const lines = [];
    let line = '';
    let text = '';
    const close = () => open.slice().reverse().map((t) => `</${/^<([\w-]+)/.exec(t)[1]}>`).join('');
    const unescape = (s) => s.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" })[e]);
    const end = (brk) => {
      const indent = /^[ \t]*/.exec(unescape(text))[0];
      const cols = [...indent].reduce((n, c) => (c === '\t' ? n + TAB_COLUMNS - (n % TAB_COLUMNS) : n + 1), 0);
      lines.push(`<span class="code-line" style="--hang: ${Math.min(cols, HANG_MAX) + HANG_EXTRA}ch">${line}${brk}${close()}</span>`);
      line = open.join('');
      text = '';
    };
    for (const part of parts) {
      if (!part) continue;
      if (part[0] === '<') {
        if (/^<\//.test(part)) open.pop();
        else if (!VOID_TAG.test(part) && !/\/>$/.test(part)) open.push(part);
        line += part;
        continue;
      }
      const pieces = part.split('\n');
      pieces.forEach((p, i) => {
        line += p;
        text += p;
        if (i < pieces.length - 1) end('\n');
      });
    }
    if (line.replace(/<[^>]*>/g, '') !== '' || !lines.length) end('');
    return lines.join('');
  }

  /* Paces the drawing of a reply that is still streaming. A key is drawn again no sooner than max(16 ms, four times
     what its last drawing took), with the text it has by then, so the last change is always drawn; flush() draws
     what waits at once. */
  function pacer({ draw, now, setTimeout: later, clearTimeout: cancel }) {
    const waiting = new Map();
    const last = new WeakMap();
    const run = (key) => {
      waiting.delete(key);
      const from = now();
      draw(key);
      const to = now();
      last.set(key, { at: to, cost: to - from });
    };
    return {
      schedule(key) {
        if (waiting.has(key)) return;
        const l = last.get(key);
        const wait = l ? Math.max(0, l.at + Math.max(16, l.cost * 4) - now()) : 0;
        waiting.set(key, later(() => run(key), wait));
      },
      flush() { for (const [key, timer] of [...waiting]) { cancel(timer); run(key); } },
      clear() { for (const timer of waiting.values()) cancel(timer); waiting.clear(); },
      get waiting() { return waiting.size; },
    };
  }

  /* Runs each(item) on the items of `list` in their order, a slice at a time: as many as `budget` milliseconds of now()
     allow, and at least one. The first slice runs at once and each next one when later(fn) calls it, so that between
     them the page draws its frames and takes the user's clicks and keys. done() follows the last item, in the same call
     when the list takes one slice. True when it was all done at once. */
  function inSlices(list, each, { budget, now, later, done }) {
    let i = 0;
    const slice = () => {
      const until = now() + budget;
      while (i < list.length) {
        each(list[i++]);
        if (now() >= until) break;
      }
      if (i < list.length) { later(slice); return false; }
      done();
      return true;
    };
    return slice();
  }

  /* Takes the page's messages from the extension in the order they come: put(m) gives one to take(m) at once, unless a
     hold() is on, from hold() until the function it returns is called; the messages put meanwhile then wait, and are
     taken in their order once it is called. A message taken may hold again, and the ones after it wait for that one.
     One that throws as it is taken from the queue goes to fail(err), and the ones after it are still taken. */
  function messageGate(take, fail) {
    const waiting = [];
    let on = null;
    const drain = () => {
      while (!on && waiting.length) {
        const m = waiting.shift();
        try { take(m); } catch (err) { fail(err); }
      }
    };
    return {
      put(m) { if (on) waiting.push(m); else take(m); },
      hold() {
        const mine = {};
        on = mine;
        return () => { if (on !== mine) return; on = null; drain(); };
      },
      get holding() { return !!on; },
      get waiting() { return waiting.length; },
    };
  }

  /* A path: an optional drive, ./, ../ or root, folders, and a name; then :line, :line:column or #Lline. */
  const SEG = '[A-Za-z0-9_@+\\-][A-Za-z0-9_@+.\\-]*';
  const PATH = new RegExp(`(?<![\\w@+.\\-/\\\\:])((?:[A-Za-z]:[\\\\/]|\\.{1,2}[\\\\/]|[\\\\/])?(?:${SEG}[\\\\/])*${SEG})(?::(\\d{1,7})(?::(\\d{1,5}))?(?:-\\d{1,7})?|#L(\\d{1,7}))?(?![\\w/\\\\])`, 'g');
  /* A name counts only with a folder in front or an extension that has a letter: README.md, src/x, not 1.5 or "and". */
  function looksLikePath(p) {
    if (!p || p.length > 1024) return false;
    const name = p.split(/[\\/]/).pop();
    if (!/[A-Za-z]/.test(name)) return false;
    return /[\\/]/.test(p) || /\.[A-Za-z][A-Za-z0-9]{0,9}$/.test(name);
  }
  /* The paths in `text`: [{ index, length, path, line?, col? }], where index and length cover the path and its line part. */
  function pathRefs(text) {
    const out = [];
    const t = String(text || '');
    PATH.lastIndex = 0;
    for (let m = PATH.exec(t); m && out.length < 200; m = PATH.exec(t)) {
      let p = m[1];
      let length = m[0].length;
      /* A sentence's full stop is not part of the name. */
      if (!m[2] && !m[4]) { while (p.endsWith('.')) { p = p.slice(0, -1); length--; } }
      if (!looksLikePath(p)) continue;
      const ref = { index: m.index, length, path: p };
      const line = Number(m[2] || m[4]) || 0;
      if (line) ref.line = line;
      if (m[3]) ref.col = Number(m[3]);
      out.push(ref);
    }
    return out;
  }
  /* How a drawn reply changes when the extension answers `ok` about a path (`was` is its earlier answer, if any):
     'linked' when the path is now known to be a file, 'unlinked' when a file it linked is gone, '' otherwise. */
  function fileTurn(was, ok) {
    if (ok) return was && was.ok ? '' : 'linked';
    return was && was.ok ? 'unlinked' : '';
  }
  /* `text` as a path when all of it is one, as an inline code span may be; else null. */
  function codePathRef(text) {
    const t = String(text || '').trim();
    const r = pathRefs(t);
    return r.length === 1 && r[0].index === 0 && r[0].length === t.length ? r[0] : null;
  }

  /* The ids Focus view hides: everything but your messages, the last text of each turn, the figures, compaction lines,
     error notices, the permission requests and questions still waiting (among them the questions an agent left in its
     reply), and a plan Codex proposes. The last text is the turn's answer: a text Codex marks as its narration between
     calls (phase 'commentary') folds away with the calls once a text that is not narration follows it, as Codex's own
     page folds it into the turn's work. */
  function focusHidden(items) {
    const last = new Map();
    const answered = new Set();
    for (const it of items || []) {
      if (!it || it.kind !== 'text') continue;
      const turn = it.turn != null ? it.turn : `@${it.id}`;
      if (it.phase === 'commentary' && answered.has(turn)) continue;
      last.set(turn, it.id);
      if (it.phase !== 'commentary') answered.add(turn);
    }
    const kept = new Set(last.values());
    const out = new Set();
    for (const it of items || []) {
      if (!it || ['user', 'figures', 'compaction'].includes(it.kind)) continue;
      if (it.kind === 'other' && it.otherKind === 'plan') continue;
      /* A turn's change card stays, as the plan does: it is what the turn did. */
      if (it.kind === 'other' && it.otherKind === 'turn/diff/updated' && Array.isArray(it.files) && it.files.length) continue;
      if (it.kind === 'text' && kept.has(it.id)) continue;
      if ((it.kind === 'permission' || it.kind === 'question') && !it.decision) continue;
      if (it.kind === 'other' && it.otherKind === 'agentMessage' && it.answered !== true) continue;
      if (it.kind === 'notice' && it.level === 'error') continue;
      out.add(it.id);
    }
    return out;
  }
  /* Focus view's line for each turn whose calls it hides, by turn, as the Claude Code panel folds a turn's calls into
     one row: `before` and `last`, the ids of the turn's first and last rows it hides, which the line goes in front of
     and its Collapse row after; `ids`, the turn's calls in order; `calls`, `running` and `failed`, how many calls the
     turn made, how many of them still run and how many failed; and `latest`, the one started last of those still
     running, else the one started last. A subagent's own calls are left out, as the panel counts them under the call
     that started the subagent. `hidden` is focusHidden's set. The line's words are media/focus-view.js's. */
  function focusLines(items, hidden) {
    const out = new Map();
    for (const it of items || []) {
      if (!it || it.turn == null || !hidden || !hidden.has(it.id) || it.quietTurn === true) continue;
      let line = out.get(it.turn);
      if (!line) { line = { before: it.id, last: it.id, ids: [], calls: 0, running: 0, failed: 0, latest: null }; out.set(it.turn, line); }
      line.last = it.id;
      if (it.kind !== 'tool' || it.hidden === true || it.subagent) continue;
      line.ids.push(it.id);
      line.calls += 1;
      if (it.state === 'running') line.running += 1;
      if (it.state === 'error') line.failed += 1;
      if (!line.latest || it.state === 'running' || line.latest.state !== 'running') line.latest = it;
    }
    for (const [turn, line] of out) if (!line.calls) out.delete(turn);
    return out;
  }

  /* Whether drawing `item` over `prev` (null for a new row) can change the rail, the list of your messages, the count
     of what subagents did or what Focus view hides. A reply that grows changes none of them. */
  const SIDE_KINDS = new Set(['user', 'compaction', 'permission', 'question']);
  function sideChanged(prev, item, wasShare, share) {
    if (!prev || !item || SIDE_KINDS.has(item.kind)) return true;
    /* Questions an agent left in its reply leave Focus view once answered. */
    if (item.kind === 'other' && prev.answered !== item.answered) return true;
    return wasShare !== share || (prev.hidden === true) !== (item.hidden === true);
  }

  /* The message boxes pinIndex() and pinPlace() are given, as { length, at(i), end(i) }. */
  const pinList = (rects) => (Array.isArray(rects) ? { length: rects.length, at: (i) => rects[i], end: (i) => rects[i].end } : rects);
  /* The first box shown from i towards `stop` (`dir` 1 down the log, -1 up it), as [index, rect], or null. */
  function pinShown(list, i, dir, stop) {
    for (; dir > 0 ? i <= stop : i >= stop; i += dir) { const r = list.at(i); if (r) return [i, r]; }
    return null;
  }
  /* The last of the `n` boxes shown for which `past(rect)` holds, as [index, rect], or null. `past` holds for the
     boxes from the first one down to some box and for none after it, so a binary search finds it. */
  function pinPast(list, n, past) {
    let at = null;
    let lo = 0, hi = n - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const ahead = pinShown(list, mid, 1, hi);
      if (ahead) {
        if (past(ahead[1])) { at = ahead; lo = ahead[0] + 1; } else hi = mid - 1;
        continue;
      }
      const back = pinShown(list, mid - 1, -1, lo);
      if (!back) break;
      if (past(back[1])) { at = back; break; }
      hi = back[0] - 1;
    }
    return at;
  }

  /* The index of the user message to pin at the top of a Codex page's log: the last one scrolled out of sight above,
     unless the last line of its turn is within `height` of the top; -1 for none. `rects` are the { top, bottom, end }
     of the message boxes, in order, from the top of the log; `end`, the bottom of the last line of the message's turn,
     is left out for a turn with nothing shown yet. `height` may be a function of that index, for a pin whose height
     depends on the message it would show.
     `rects` may instead be { length, at(i), end(i) }, read only where needed: at(i) gives message i's { top, bottom },
     or null while it is not shown, and end(i) its turn's `end`. Since the boxes go down the log in order, the last
     one scrolled out is found by binary search, and end(i) is called only for it. */
  function pinIndex(rects, height) {
    const list = pinList(rects);
    const n = list && list.length > 0 ? list.length : 0;
    /* A box with less than a pixel showing counts as scrolled out. With half-pixel line heights, the last box can
       stop a fraction of a pixel below the top of the log. */
    const out = pinPast(list, n, (r) => r.bottom < 1);
    if (!out) return -1;
    const at = out[0];
    const end = list.end(at);
    const next = pinShown(list, at + 1, 1, n - 1);
    if (typeof end !== 'number' && !next) return at;
    const room = typeof height === 'function' ? height(at) : height;
    return (typeof end === 'number' ? end : next[1].top) < room ? -1 : at;
  }

  /* Where your message is pinned on a Claude Code or OpenCode page, as the Claude Code panel's new look pins it: each
     of your messages heads its turn and sticks `top` below the top of the log. The pin comes once the message's box
     has scrolled up past where the pin stands; a box taller than the pin, once no more of it is left in sight than the
     pin covers. It stays while the turn goes on in sight, and the next message pushes it up: its bottom keeps `below`
     above where the next message's turn begins, `top` above that message's row (its `head`, the top of a message from
     another conversation, whose sender's name is over its box, or else its box's `top`), or for the last message,
     `below` above the end of its turn. Returns { index, up }, `up` how far it is pushed up, or null for none. `rects`
     and `height` are as for pinIndex(), `height` the pin's own height; end(i) is called only for the last message. */
  function pinPlace(rects, height, top, below) {
    const list = pinList(rects);
    const n = list && list.length > 0 ? list.length : 0;
    /* A box less than half a pixel past the pin is not past it: with half-pixel line heights, a scroll to put a box
       where the pin stands, as a jump to it does, can leave it half a pixel over. */
    const past = top - 0.5;
    const out = pinPast(list, n, (r) => r.top < past);
    if (!out) return null;
    const [at, box] = out;
    const room = typeof height === 'function' ? height(at) : height;
    if (box.bottom >= past + room) return null;
    const next = pinShown(list, at + 1, 1, n - 1);
    const end = next ? undefined : list.end(at);
    if (!next && typeof end !== 'number') return { index: at, up: 0 };
    const floor = next ? Math.min(next[1].top, typeof next[1].head === 'number' ? next[1].head : Infinity) - top - below : end - below;
    const up = Math.max(0, top + room - floor);
    return up < top + room ? { index: at, up } : null;
  }

  /* The note a supervisor puts after each sentence it adds itself, such as "(the supervisor's arrangement)", in
     English or Chinese. */
  const OWN_MARK = /[（(][ \t]*(?:主管的安排|主管查到的|(?:the )?supervisor['’]s (?:arrangement|finding)s?|what the supervisor found|found by the supervisor)[ \t]*[）)]/gi;
  /* Whether the text ends a sentence at index `i`: a line break, an end mark (a semicolon counts), or a space after an
     English full stop, question mark or exclamation mark. */
  const endsAt = (t, i) => /[\n。！？；!?;]/.test(t[i]) || (/[ \t]/.test(t[i]) && i > 0 && /[.!?]/.test(t[i - 1]));
  /* Splits a supervisor's message into [{ text, own }] in order. `own` marks a sentence the supervisor added, which
     runs from the end of the sentence before it, or an earlier mark, through its mark. */
  function supervisorParts(text) {
    const t = String(text || '');
    const out = [];
    let from = 0;
    OWN_MARK.lastIndex = 0;
    for (let m = OWN_MARK.exec(t); m; m = OWN_MARK.exec(t)) {
      let k = m.index;
      while (k > from && /[ \t]/.test(t[k - 1])) k--;
      if (k > from && /[。！？；.!?;…]/.test(t[k - 1])) k--;
      while (k > from && !endsAt(t, k - 1)) k--;
      while (k < m.index && /\s/.test(t[k])) k++;
      if (k > from) out.push({ text: t.slice(from, k), own: false });
      out.push({ text: t.slice(k, m.index + m[0].length), own: true });
      from = m.index + m[0].length;
    }
    if (from < t.length || !out.length) out.push({ text: t.slice(from), own: false });
    return out;
  }

  /* 'zh' or 'en' for the badge on a supervisor's message: `mode` is the setting (auto, chinese, english), `ui` VS
     Code's display language, which auto follows. */
  function badgeLanguage(mode, ui) {
    if (mode === 'chinese') return 'zh';
    if (mode === 'english') return 'en';
    return /^zh\b/i.test(String(ui || '')) ? 'zh' : 'en';
  }

  /* The plan bar's language: VS Code's display language as it is when that is Chinese, which tells the bar Traditional
     from Simplified, and otherwise 'zh' when the setting asks for Chinese. */
  function planLanguage(mode, ui) {
    if (badgeLanguage(mode, ui) === 'en') return 'en';
    return /^zh\b/i.test(String(ui || '')) ? String(ui) : 'zh';
  }

  /* The changes between the conversation lists `before` and `after` that matter to the links in replies. `keys`
     holds the `<sourceId>:<sessionId>` of each conversation added, removed, or changed in its title, agent, folder or
     last activity; `words` holds the lower-case strings that may now make or unmake a link in a reply's text: the
     first 8 characters of their ids and their titles before and after. A title shorter than 2 characters is never
     linked. */
  function conversationChanges(before, after, titleOf) {
    const byKey = (list) => {
      const m = new Map();
      for (const c of Array.isArray(list) ? list : []) if (c && typeof c.sessionId === 'string' && c.sessionId) m.set(`${String(c.sourceId || '')}:${c.sessionId}`, c);
      return m;
    };
    const was = byKey(before), now = byKey(after);
    const keys = new Set(), words = new Set();
    const note = (c) => {
      words.add(c.sessionId.toLowerCase().slice(0, 8));
      const t = String(titleOf(c.title) || '').toLowerCase();
      if (t.length >= 2) words.add(t);
    };
    const same = (a, b) => a.title === b.title && a.label === b.label && a.cwd === b.cwd && a.lastActiveAt === b.lastActiveAt;
    for (const [k, c] of now) {
      const old = was.get(k);
      if (old && same(old, c)) continue;
      keys.add(k);
      note(c);
      if (old) note(old);
    }
    for (const [k, c] of was) if (!now.has(k)) { keys.add(k); note(c); }
    return { keys, words: [...words] };
  }
  function touchedBy(text, linked, change) {
    if (linked) for (const k of linked) if (change.keys.has(k)) return true;
    if (!change.words.length) return false;
    const t = String(text || '').toLowerCase();
    return change.words.some((w) => t.includes(w));
  }

  /* The title colours Agent Tower's list may give a conversation. */
  const SENDER_COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan'];
  /* The label on a message from another conversation, in `lang` (chosen as for the supervisor's badge): `pre` and
     `post` go on either side of `name`, the sender's title; `full` is the whole label. With `supervisor` set, the
     label says the message is not the user's. */
  function senderWords(lang, title, supervisor) {
    const name = String(title || '').trim() || '?';
    const words = lang === 'zh'
      ? (supervisor ? { pre: '主管 ', post: ' 发来的消息 · 不是你的话', tip: '点击打开主管的对话' } : { pre: '来自 ', post: ' 的消息', tip: '点击打开发送方的对话' })
      : (supervisor ? { pre: 'Message from supervisor ', post: ' · not from you', tip: "Click to open the supervisor's conversation." }
        : { pre: 'Message from ', post: '', tip: "Click to open the sender's conversation." });
    return { ...words, name, full: `${words.pre}${name}${words.post}` };
  }
  /* The title a message from another conversation names its sender by, as Claude Code Plus names it: the title
     `titles` (a Map by lower-case `<sourceId>:<sessionId>`) has for its session now, so a sender renamed since is named
     as it is called now; else the title the message gives, or for a sender known only by Claude Code's name for it
     (`nameOnly`, or no session at all, as Claude Code's SendMessage brings one) that name as "@<name>". '' for none. */
  function senderName(s, titles) {
    if (!s) return '';
    const one = (t) => String(t || '').replace(/\s+/g, ' ').trim();
    /* A subagent of this conversation and a `claude --bg` session it started go by the names the view model gives them. */
    if (s.kind === 'subagent' || s.kind === 'job') return one(s.title);
    const listed = s.sessionId && titles && typeof titles.get === 'function' ? one(titles.get(`${s.sourceId}:${String(s.sessionId).toLowerCase()}`)) : '';
    if (listed) return listed;
    const own = one(s.title);
    return own && (s.nameOnly || !s.sessionId) && !own.startsWith('@') ? `@${own}` : own;
  }

  /* The language of the words around a message's sender and its supervisor, as agentTower.chat.supervisorBadgeLanguage
     chooses it (badgeLanguage): 'en', 'zh', or 'zh-tw' where VS Code's display language is Traditional Chinese, as the
     plan bar tells them apart (planLanguage). */
  function relayLanguage(mode, ui) {
    const lang = planLanguage(mode, ui);
    return lang === 'en' ? 'en' : /^zh[-_](tw|hk|mo|hant)\b/i.test(lang) ? 'zh-tw' : 'zh';
  }
  /* The small words beside a message a supervisor passed on for the user, which is the user's: `pre`, the supervisor's
     `name` and `post`, `full` all of them, and `tip` for the name, which opens the supervisor's conversation (on a page
     of `agent` Codex in Codex Plus's words, OPEN_TIPS). */
  function relayWords(lang, title, agent) {
    const name = String(title || '').replace(/\s+/g, ' ').trim();
    const w = lang === 'zh-tw' ? { pre: '經 ', post: ' 轉達', none: '經主管轉達', tip: '點擊打開主管的對話' }
      : lang === 'zh' ? { pre: '经 ', post: ' 转达', none: '经主管转达', tip: '点击打开主管的对话' }
        : { pre: 'Relayed by ', post: '', none: 'Relayed by the supervisor', tip: "Click to open the supervisor's conversation." };
    const tip = agent === 'Codex' ? OPEN_TIPS[lang] || OPEN_TIPS.en : w.tip;
    return name ? { pre: w.pre, name, post: w.post, full: `${w.pre}${name}${w.post}`, tip } : { pre: w.none, name: '', post: '', full: w.none, tip };
  }
  /* What Codex Plus says over the name of a conversation that a click opens, a supervisor's too. */
  const OPEN_TIPS = Object.freeze({ en: 'Open this conversation', zh: '打开这个对话', 'zh-tw': '打開這個對話' });
  /* What the name of a message's sender says beside it, in `lang` (relayLanguage): '' for another conversation, which
     its name says, else what the sender is to this conversation. `supervisor` says the sender supervises it. */
  function speakerTag(lang, s, supervisor) {
    const zh = lang === 'zh' || lang === 'zh-tw';
    const tw = lang === 'zh-tw';
    if (s && s.kind === 'subagent') return zh ? (tw ? '子代理' : '子 agent') : 'subagent';
    if (s && s.kind === 'job') return zh ? (tw ? '背景作業' : '后台作业') : 'background job';
    if (supervisor) return zh ? (tw ? '主管 · 不是你的話' : '主管 · 不是你的话') : 'supervisor · not from you';
    if (s && s.handoff) return zh ? (tw ? '轉交' : '转交') : 'handoff';
    return '';
  }
  /* The hover of a sender's name: what a click on it does; on a page of `agent` Codex a conversation's as Codex Plus
     words it. */
  function speakerTip(lang, s, supervisor, agent) {
    const zh = lang === 'zh' || lang === 'zh-tw';
    const tw = lang === 'zh-tw';
    if (s && s.kind === 'subagent') return zh ? (tw ? '點擊顯示它的卡片' : '点击显示它的卡片') : 'Click to show its card.';
    if (s && s.kind === 'job') return zh ? (tw ? '點擊在 agent map 裡顯示它' : '点击在 agent map 里显示它') : 'Click to show it on the agent map.';
    if (s && !s.sessionId) return 'Sent from another Claude Code session with SendMessage';
    if (agent === 'Codex') return OPEN_TIPS[lang] || OPEN_TIPS.en;
    return senderWords(zh ? 'zh' : 'en', '', supervisor).tip;
  }
  /* The letter a sender's round mark shows: the first letter or digit of its name, in capitals, '?' for none. */
  function speakerInitial(name) {
    const m = /[\p{L}\p{N}]/u.exec(String(name || ''));
    return m ? m[0].toLocaleUpperCase() : '?';
  }

  /* The lines of a permission request, as Claude Code lays one out: the question naming the tool, the call on a line
     of its own (a command in monospace), the command's description, and any other detail. Under a command, the call's
     own description (`description`) comes before the agent's reason for asking (`detail`), as on Claude Code's panel.
     An answered request is one row whose title says what was asked. */
  const text = (v) => (typeof v === 'string' ? v : '');
  function requestLines(req, decided) {
    const r = req && typeof req === 'object' ? req : {};
    const command = text(r.command);
    const summary = text(r.summary);
    const detail = text(r.detail);
    if (decided) {
      const shown = command || detail;
      return { label: 'Permission', tool: text(r.tool), summary, what: '', mono: false, desc: '', detail: shown && shown !== summary ? shown : '' };
    }
    /* A plan to review (Claude Code's ExitPlanMode) is headed by the question its card asks, "Accept this plan?", and
       says that text selected in the plan takes a comment. */
    if (typeof r.plan === 'string') {
      return { label: summary || 'Exit plan mode?', tool: '', summary: '', what: '', mono: false,
        desc: r.plan.trim() ? 'Select text in the plan to add comments' : 'No plan found', detail: '', headed: true };
    }
    const described = text(r.description).trim();
    /* A request that says what it asks in the agent's words (Codex's `heading` and `title`) is headed by them, and its
       detail is not said again when it is that question. */
    const asked = text(r.title).trim();
    const headed = text(r.heading).trim();
    const again = (d) => !!asked && d.trim() === asked;
    return { label: headed || 'Allow', tool: asked || `${text(r.tool) || 'this'}?`, summary: '', what: command || summary, mono: !!command,
      desc: command ? described || (detail !== command && !again(detail) ? detail : '') : '', detail: !command && detail !== summary && !again(detail) ? detail : '',
      ...(headed ? { headed: true } : {}) };
  }
  /* The reason Claude Code gives for asking about any command it has no rule for. Its panel leaves that out and shows
     only the reasons that tell something, such as which part of a pipe needs approval. */
  const ANY_COMMAND_REASON = /^This command requires approval\.?$/i;
  /* The agent's reason for asking, on a line under a command's description, when it says something of its own; '' when
     the request has no description (the reason is then the description line), no reason, or the generic one. */
  function requestReason(req) {
    const r = req && typeof req === 'object' ? req : {};
    const described = text(r.description).trim();
    const detail = text(r.detail).trim();
    if (!text(r.command) || !described || !detail || detail === described || detail === text(r.command) || detail === text(r.title).trim() || ANY_COMMAND_REASON.test(detail)) return '';
    return detail;
  }

  /* The question a Claude Code request asks in place of "Allow <tool>?", as the Claude Code panel asks it: the request's
     `question` in the new look, and in the older look `questionClassic` where that one differs; '' for none. */
  function askedQuestion(req, newLook) {
    const r = req && typeof req === 'object' ? req : {};
    const q = text(r.question).trim();
    return newLook ? q : text(r.questionClassic).trim() || q;
  }
  /* What a Claude Code request is about besides a command or a file, as the Claude Code panel shows it under its
     question: the address WebFetch fetches, the query WebSearch runs, the host SandboxNetworkAccess connects to, each a
     box { label, text }, `label` the name a screen reader reads the box by in the new look; `limits` the sites a search
     keeps to or keeps off ('' without any). Null for a request with none of these. */
  function askedBoxes(req, newLook) {
    const r = req && typeof req === 'object' ? req : {};
    const box = (label, value) => ({ boxes: [{ label: newLook ? label : '', text: value }], limits: '' });
    if (r.tool === 'WebFetch' && text(r.url)) return box('Address', text(r.url));
    if (r.tool === 'SandboxNetworkAccess' && text(r.host)) return box('Host', text(r.host));
    if (r.tool !== 'WebSearch' || typeof r.query !== 'string') return null;
    const sites = (v) => (Array.isArray(v) ? v : []).filter((d) => typeof d === 'string' && d.trim()).map((d) => d.trim());
    const [only, not] = newLook ? ['Only on', 'Not on'] : ['Allowed:', 'Blocked:'];
    const a = sites(r.allowedDomains), b = sites(r.blockedDomains);
    return { ...box('Query', r.query), limits: [a.length ? `${only} ${a.join(', ')}` : '', b.length ? `${not} ${b.join(', ')}` : ''].filter(Boolean).join(' \u00b7 ') };
  }

  /* Where allowSession keeps what it grants, by the `destination` of a grant (Claude Code's settings files), in the
     words of Claude Code's panel; the tooltip says what that means. */
  const ALLOW_PLACES = {
    localSettings: ['in this project (just you)', 'Saved for you alone in this project'],
    projectSettings: ['in this project (shared)', "Saved in this project's shared settings"],
    userSettings: ['in all projects', 'Saved in your settings for every project'],
    session: ['for this session', 'Not saved: it lasts until this session ends'],
  };
  const ALLOW_SHOWN = 40;
  const oneRow = (s) => s.replace(/\r\n|[\r\n\v\f\u0085\u2028\u2029]/g, '\u23ce');
  const cut = (s, n) => ([...s].length > n ? `${[...s].slice(0, n - 1).join('')}…` : s);
  /* A grant's name on the button: a rule's content (a command prefix `x:*` as `x *`, as Claude Code's panel shows it),
     or its tool for a rule on the whole tool; and the rule in full, `Tool(content)`, for the tooltip. */
  function ruleNames(rule) {
    const tool = oneRow(text(rule.tool));
    const content = oneRow(text(rule.content));
    if (!content) return { label: cut(tool, ALLOW_SHOWN), full: tool };
    const prefix = /^(.+):\*$/.exec(content);
    return { label: cut(prefix ? `${prefix[1]} *` : content, ALLOW_SHOWN), full: `${tool}(${content})` };
  }
  /* A folder by its last two names, as Claude Code's panel shows one. */
  function folderLabel(p) {
    const sep = /^[A-Za-z]:[\\/]|^\\\\/.test(p) ? '\\' : '/';
    const parts = p.split(/[\\/]+/).filter(Boolean);
    const kept = parts.slice(-2).map((x) => cut(x, 32));
    const lead = parts.length > 2 ? `…${sep}` : p.startsWith(sep) || p.startsWith('/') ? sep : '';
    return `${lead}${kept.join(sep)}${sep}`;
  }
  /* The words of the allowSession button and its tooltip, from what the request says that answer grants: `allowRules`
     ([{ tool, content?, destination }], a rule on the whole tool without content), `allowDirectories` ([{ path,
     destination }]) and `allowMode` ({ mode, destination }). Null when it says none of these, or only a mode other
     than acceptEdits; the button then keeps its own words. With `agent` 'Claude Code', in the words of Claude Code's
     panel: "Yes, allow npm test * for this project (just you)", and "Yes, allow all edits and deletes this session" for
     the mode alone. */
  const CLAUDE_PLACES = { localSettings: 'this project (just you)', projectSettings: 'this project (shared)', userSettings: 'all projects', session: 'this session' };
  /* How the panel's new look shortens a rule's name (claude-rule-name.js), which the tests require and the page loads
     before this file; null on a page without it. */
  const ruleNamer = () => (typeof module === 'object' && module.exports ? require('./claude-rule-name.js')
    : typeof self !== 'undefined' && self.ClaudeRuleName ? self.ClaudeRuleName : null);
  /* How it writes the characters that turn the direction of the text in what the second answer allows
     (claude-grant-shown.js), loaded the same way. */
  const grantShower = () => (typeof module === 'object' && module.exports ? require('./claude-grant-shown.js')
    : typeof self !== 'undefined' && self.ClaudeGrantShown ? self.ClaudeGrantShown : null);
  /* What the answer says of more than two rules and what a screen reader hears after it (claude-grant-words.js). */
  const grantWorder = () => (typeof module === 'object' && module.exports ? require('./claude-grant-words.js')
    : typeof self !== 'undefined' && self.ClaudeGrantWords ? self.ClaudeGrantWords : null);
  /* The words of Claude Code's grant in pieces [{ t, k?, title? }], as the Claude Code panel's new look sets them: each
     rule by its content, shortened as the panel shortens it with the content in full for a tooltip, and each folder by
     its last two names in bold (k 'b'), where it is kept underlined (k 'u') with its settings file for a tooltip. */
  function grantParts(words, rules, folders, where, file) {
    const RN = ruleNamer();
    const GW = grantWorder();
    const marks = [
      ...rules.map((r) => {
        const m = /^([^(]+)\(([\s\S]*)\)$/.exec(r);
        /* A Read rule on a whole folder is named by its folder after "reading from " (claude-grant-words.js folderName). */
        const folder = GW ? GW.folderName(r) : '';
        if (folder) return { find: oneRow(r), show: folder, k: 'b', folder: true, ...(folder !== (m ? m[2] : r) ? { title: m ? m[2] : r } : {}) };
        if (RN) {
          const n = RN.ruleName(oneRow(m ? m[1] : r), m ? oneRow(m[2]) : '');
          return { find: oneRow(r), show: n.label, k: 'b', ...(n.title ? { title: n.title } : {}) };
        }
        return { find: oneRow(r), show: m ? ruleNames({ tool: m[1], content: m[2] }).label : cut(oneRow(r), ALLOW_SHOWN), k: 'b' };
      }),
      ...folders.map((f) => ({ find: oneRow(f), show: folderLabel(oneRow(f)), k: 'b', title: f })),
      ...(where ? [{ find: where, show: where, k: 'u', title: file }] : []),
    ].filter((m) => m.find);
    const out = [];
    const named = new Set();
    let rest = oneRow(words);
    let lastFolder = false;
    while (rest) {
      let at = -1;
      let hit = null;
      for (const m of marks) {
        const i = rest.indexOf(m.find);
        if (i >= 0 && (at < 0 || i < at)) { at = i; hit = m; }
      }
      if (!hit) { out.push({ t: rest }); break; }
      if (at) out.push({ t: rest.slice(0, at) });
      /* "reading from " before a folder's rule, once for folders' rules named one after the other. */
      if (hit.folder && !lastFolder) out.push({ t: 'reading from ' });
      if (hit.k === 'b') lastFolder = !!hit.folder;
      out.push({ t: hit.show, k: hit.k, ...(hit.title ? { title: hit.title } : {}) });
      named.add(hit.find);
      rest = rest.slice(at + hit.find.length);
    }
    /* "N more" for the rules the words leave out has them in full, one a line, for a tooltip (k 'n'), as the panel's. */
    const unnamed = rules.map(oneRow).filter((r) => r && !named.has(r));
    if (!unnamed.length) return out;
    const i = out.findIndex((p) => !p.k && new RegExp(`(^|\\s)${unnamed.length} more\\b`).test(p.t));
    if (i < 0) return out;
    const m = new RegExp(`(^|\\s)(${unnamed.length} more)\\b`).exec(out[i].t);
    const at = m.index + m[1].length;
    const pieces = [{ t: out[i].t.slice(0, at) }, { t: m[2], k: 'n', title: unnamed.join('\n') }, { t: out[i].t.slice(at + m[2].length) }];
    out.splice(i, 1, ...pieces.filter((p) => p.t));
    return out;
  }
  /* `place`, one of the places the request offers (grantPlaces), says where the user has chosen to keep the grant:
     the words name it in place of the one the request suggests, its tooltip in the words of Claude Code's panel. */
  function allowLabel(req, agent, place) {
    const r = req && typeof req === 'object' ? req : {};
    /* Claude Code's request names its grant itself (`allowSession`, src/engines/contract.js): "Yes, allow" and its
       label, or "Yes, return to normal mode" for a switch back to it alone. */
    const g = agent === 'Claude Code' && r.allowSession && typeof r.allowSession === 'object' ? r.allowSession : null;
    if (g) {
      const rules = Array.isArray(g.rules) ? g.rules.filter((x) => typeof x === 'string') : [];
      const folders = Array.isArray(g.directories) ? g.directories.filter((x) => typeof x === 'string') : [];
      if (!rules.length && !folders.length && g.mode === 'default') return { text: 'Yes, return to normal mode', title: '' };
      /* A switch to a mode other than these two alone is not named, as on the panel. */
      if (!rules.length && !folders.length && g.mode && g.mode !== 'acceptEdits') return { text: "Yes, and don't ask again", title: '' };
      let label = typeof g.label === 'string' ? oneRow(g.label).trim() : '';
      let where = text(g.where), file = text(g.file);
      const chosen = place && CLAUDE_PLACES[place] && grantPlaces(r).includes(place) ? place : '';
      if (chosen && where && label.includes(where)) {
        /* The words the request has for that place (its `places`), as the panel words each: access to a folder for
           this session, lasting access for a place that keeps it. */
        const own = (Array.isArray(r.places) ? r.places : []).find((p) => p && p.destination === chosen && typeof p.label === 'string');
        const theirs = own ? oneRow(own.label).trim() : '';
        label = theirs && theirs.includes(CLAUDE_PLACES[chosen]) ? theirs
          : label.replace(where, CLAUDE_PLACES[chosen]).replace(/, and (?:lasting )?access to /, `, and ${chosen === 'session' ? '' : 'lasting '}access to `);
        where = CLAUDE_PLACES[chosen];
        file = PLACE_TIPS[chosen];
      }
      /* A character that turns the direction of the text around it is written out, as the panel writes it there
         (claude-grant-shown.js). */
      const GS = grantShower();
      const s = GS ? GS.grant(label, rules, folders, oneRow) : { label, rules, folders };
      /* More than two rules are named one by one where the panel names them so, and what a screen reader hears after
         the answer names each rule and folder in full where its words do not (claude-grant-words.js). */
      const GW = grantWorder();
      const RN = ruleNamer();
      const parts = grantParts(`Yes, allow ${s.label}`, s.rules, s.folders, where, file);
      /* A grant of a whole MCP tool alone names it "this tool", its rule in full its tooltip, as the panel's new look
         words it (ClaudeGrantWords.toolInWords); the rule is the first name the words put in bold. */
      const whole = GW && s.rules.length === 1 ? GW.toolInWords(s.rules, text(r.tool)) : '';
      const at = whole ? parts.findIndex((p) => p.k === 'b') : -1;
      if (at >= 0) parts.splice(at, 1, { t: whole, k: 't', title: s.rules[0] });
      if (label) {
        return { text: `Yes, allow ${cut(s.label, 120)}`, title: [...s.rules, ...s.folders, file || where].filter(Boolean).join('\n'),
          parts: GW ? GW.withNames(parts, s.rules, RN ? (tool, content) => RN.ruleName(oneRow(tool), oneRow(content)) : null) : parts,
          ...(GW && (s.rules.length || s.folders.length) ? { readOut: GW.readOut(s.rules, s.folders, text(r.tool)) } : {}) };
      }
    }
    const rules = (Array.isArray(r.allowRules) ? r.allowRules : []).filter((x) => x && typeof x === 'object' && text(x.tool));
    const dirs = (Array.isArray(r.allowDirectories) ? r.allowDirectories : []).filter((x) => x && typeof x === 'object' && text(x.path));
    const mode = r.allowMode && typeof r.allowMode === 'object' && r.allowMode.mode === 'acceptEdits' ? r.allowMode : null;
    const first = rules[0] || dirs[0] || mode;
    if (!first) return null;
    const [where, tip] = ALLOW_PLACES[first.destination] || ['from now on', ''];
    const named = rules.map(ruleNames);
    const ruleWords = named.length === 1 ? named[0].label : named.length === 2 ? `${named[0].label} and ${named[1].label}`
      : named.length ? `${named[0].label} and ${named.length - 1} more` : '';
    const dirWords = dirs.length === 1 ? folderLabel(oneRow(dirs[0].path)) : dirs.length ? `${dirs.length} folders` : '';
    const words = ruleWords && dirWords ? `${ruleWords} and access to ${dirWords}` : ruleWords || (dirWords ? `access to ${dirWords}` : 'all edits and deletes');
    const title = [...named.map((n) => n.full), ...dirs.map((d) => oneRow(d.path)), ...(!rules.length && !dirs.length ? ['Switches the permission mode to Edit automatically'] : []), tip].filter(Boolean).join('\n');
    if (agent === 'Claude Code') {
      if (!rules.length && !dirs.length) return { text: 'Yes, allow all edits and deletes this session', title };
      const place = CLAUDE_PLACES[first.destination] || 'this project';
      const andEdits = !rules.length && mode ? ', and all edits and deletes this session' : '';
      return { text: `Yes, allow ${words} for ${place}${andEdits}`, title };
    }
    return { text: `Allow ${words} ${where}`, title };
  }

  /* What a place to keep a grant means, in the words of Claude Code's panel. */
  const PLACE_TIPS = {
    localSettings: 'Saves to .claude/settings.local.json (gitignored)',
    userSettings: 'Saves to ~/.claude/settings.json',
    projectSettings: 'Saves to .claude/settings.json (shared with team)',
    session: 'Only for this session (not saved)',
  };
  /* The places Claude Code's request lets its second answer keep the grant in, in the order Left and Right go through
     them (the request's `places`, each { destination, ... }, src/engines/contract.js); [] when it lets the user choose
     none, or only one. */
  function grantPlaces(req) {
    const r = req && typeof req === 'object' ? req : null;
    const g = r && r.allowSession && typeof r.allowSession === 'object' ? r.allowSession : null;
    if (!g) return [];
    const given = Array.isArray(r.places) ? r.places.map((p) => (p && typeof p === 'object' ? p.destination : p)) : Array.isArray(g.places) ? g.places : [];
    const list = given.filter((p, i, a) => typeof p === 'string' && CLAUDE_PLACES[p] && a.indexOf(p) === i);
    return list.length > 1 ? list : [];
  }
  /* Where a new request's grant goes first, as on Claude Code's panel: the place last chosen (`kept`) when the request
     offers it, this session when it does not, and the place the request suggests when none was chosen yet. */
  function firstPlace(places, kept, suggested) {
    const list = Array.isArray(places) ? places : [];
    if (!list.length) return '';
    if (kept) return list.includes(kept) ? kept : list.includes('session') ? 'session' : list[0];
    return list.includes(suggested) ? suggested : list.includes('session') ? 'session' : list[0];
  }
  /* The place `step` (1 or -1) away from `place` in `places`, round to the other end; the first for one not there. */
  function stepPlace(place, step, places) {
    const list = Array.isArray(places) ? places : [];
    if (!list.length) return '';
    const at = list.indexOf(place);
    if (at < 0) return list[0];
    return list[(at + step + list.length) % list.length];
  }

  /* Whether a call's row has Open diff: an edit or a write it made, on a page other than Codex's, whose own turn has
     its change card; not while its permission request waits, when the Claude Code panel's row has no such button
     until the request's card is folded (claude-row-waits.js opensDiff). An edit that ended in an error has it too, one
     that failed as one your answer ended (Declined, Stopped, Interrupted: outcomeOf), as the panel's row of such an edit
     keeps its change and that button, which opens what it asked to change; a write that ended in an error has it only
     where your answer ended it, the panel's row of one that failed opening its text in an editor instead. */
  function opensDiff(item, agent) {
    return agent !== 'Codex' && !!item && item.kind === 'tool' && !item.permissionItem && !!item.change
      && (item.change.kind === 'edit' || (item.change.kind === 'write' && (item.state !== 'error' || !!outcomeOf(agent, item))));
  }

  /* The pages a WebSearch call found, [{ title, url, host }], from the "Links: [...]" line Claude Code's search gives
     its result, as the Claude Code panel lists them on the call's row; [] for any other result. */
  function searchHits(result) {
    const m = /(?:^|\n)Links: (\[.*\])\s*(?:\n|$)/.exec(String(result || ''));
    if (!m) return [];
    let list = [];
    try { list = JSON.parse(m[1]); } catch (_) { return []; }
    return (Array.isArray(list) ? list : []).filter((h) => h && typeof h.url === 'string' && /^https?:\/\//i.test(h.url)).slice(0, 50).map((h) => {
      let host = '';
      try { host = new URL(h.url).hostname.replace(/^www\./, ''); } catch (_) { host = ''; }
      return { title: typeof h.title === 'string' ? h.title.trim() : '', url: h.url, host };
    });
  }
  const HITS_SHOWN = 4;

  /* The page an Artifact call published or opened, as Claude Code's panel links it on the call's row: its result says
     so ("Published …", "Created a new Artifact at …") and names one web address; '' for any other call. */
  const ARTIFACT_SAID = ['Published ', 'Created a new Artifact at http', 'An earlier attempt of this call already created the Artifact at http', 'Opened the Artifact at http'];
  function artifactLink(item) {
    if (!item || item.kind !== 'tool' || item.name !== 'Artifact' || item.state !== 'done' || typeof item.result !== 'string') return '';
    const said = item.result.replace(/^\[Version \S+ of this artifact [^\]\n]*\]\n\n/, '');
    if (!ARTIFACT_SAID.some((w) => said.startsWith(w))) return '';
    const found = [...said.matchAll(/\bat (https?:\/\/\S+)/g)];
    if (found.length !== 1) return '';
    try { const u = new URL(found[0][1]); return u.protocol === 'http:' || u.protocol === 'https:' ? found[0][1] : ''; } catch (_) { return ''; }
  }
  /* What an Artifact call that links one did, as the Claude Code panel's new look says it before the link: Created for a
     call that made the artifact, Updated for any other. */
  const ARTIFACT_MADE = ['Created a new Artifact at http', 'An earlier attempt of this call already created the Artifact at http'];
  function artifactWord(item) {
    const said = String((item && item.result) || '').replace(/^\[Version \S+ of this artifact [^\]\n]*\]\n\n/, '');
    return ARTIFACT_MADE.some((w) => said.startsWith(w)) ? 'Created' : 'Updated';
  }

  /* The longest sentence a denial carries. */
  const DENY_MAX = 4000;
  /* The words typed to deny a request with, as they are sent; '' denies with none. */
  function denyWords(v) {
    return String(v == null ? '' : v).trim().slice(0, DENY_MAX);
  }
  /* What "keep planning" sends with comments on the plan, each { selectedText, comment }, as Claude Code's plan card
     sends them: the words typed in the deny box, then the comments one to a line as `[Re: "<selected text>"] <comment>`;
     the words alone when there are no comments. */
  function planFeedback(words, comments) {
    const said = denyWords(words);
    const lines = (Array.isArray(comments) ? comments : [])
      .filter((c) => c && typeof c.selectedText === 'string' && typeof c.comment === 'string' && c.comment.trim())
      .map((c) => `[Re: "${c.selectedText}"] ${c.comment.trim()}`);
    if (!lines.length) return said;
    return `${said ? `${said}\n\n` : ''}Comments on the plan:\n${lines.join('\n')}`.slice(0, DENY_MAX);
  }
  /* Whether a click on a link in the plan's tab opens it, as the Claude Code panel's plan preview has it: with Ctrl held
     (Cmd on a Mac, `mac`); a plain click is the words', to select and comment on as any other words of the plan. */
  /* Whether a click on a link of the plan's tab opens it: a plain click and one with Ctrl (Cmd on a Mac) do, as on the
     Claude Code panel's preview; one with Shift or Alt does not. */
  function linkOpens(e) {
    return !!e && !e.shiftKey && !e.altKey;
  }
  /* The words and the comments that keep planning sent (planFeedback), as the Claude Code panel's new look reads them
     back on the plan call's row: { said, comments: [{ quote, comment }] }, `comments` empty when it sent none. */
  function planFeedbackParts(text) {
    const t = String(text == null ? '' : text);
    const head = 'Comments on the plan:\n';
    const at = t.startsWith(head) ? 0 : t.indexOf(`\n\n${head}`);
    if (at < 0) return { said: t.trim(), comments: [] };
    const rest = t.slice(at === 0 ? head.length : at + 2 + head.length);
    const comments = rest.split(/\n(?=\[Re: ")/).map((line) => {
      const m = /^\[Re: "([\s\S]*?)"\] ([\s\S]*)$/.exec(line);
      return m ? { quote: m[1], comment: m[2].trim() } : { quote: '', comment: line.trim() };
    }).filter((c) => c.comment);
    return { said: t.slice(0, at).trim(), comments };
  }
  /* The words a plan's row names the plan by, as the Claude Code panel's new look reads them: the plan's first line
     with words, when it is a heading of one # of at most 200 characters, its runs of spaces made one and a leading
     "Plan:" or "Implementation plan -" left out; none for a heading that only says Plan, Context, Overview or Summary.
     { title, whole }: `title` cut to PLAN_ROW_MAX characters at a word, `whole` before the cut; '' for both when none. */
  const PLAN_ROW_MAX = 80;
  function planRowTitle(plan) {
    const none = { title: '', whole: '' };
    if (typeof plan !== 'string') return none;
    let heading = '';
    for (const raw of plan.trimStart().slice(0, 500).split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      const m = /^#(?!#)\s+(.+?)(?:\s+#+)?\s*$/.exec(line);
      const t = m ? m[1].trim() : '';
      if (t && !/^#+$/.test(t) && t.length <= 200) heading = t;
      break;
    }
    const whole = heading.replace(/[\s\u2800]+/g, ' ').replace(/^(?:implementation )?plan(?::| [-\u2013\u2014]) /i, '');
    if (!whole || !/[\p{L}\p{N}]/u.test(whole) || /[\p{Cc}\p{Cf}]/u.test(whole)
      || /^(?:(?:implementation |claude['’]s )?plan|context|overview|summary)[:.]?$/i.test(whole)) return none;
    const chars = [...whole];
    if (chars.length <= PLAN_ROW_MAX) return { title: whole, whole };
    const head = chars.slice(0, PLAN_ROW_MAX - 1).join('');
    const space = head.search(/\s\S*$/);
    const words = space === -1 ? '' : head.slice(0, space).trimEnd();
    return { title: `${words.length > PLAN_ROW_MAX / 2 ? words : head.trimEnd()}…`, whole };
  }
  /* What a key in a request's deny box does: 'deny' for Enter, which denies with its words, 'leave' for Escape, which
     only leaves the box (a second Esc then stops the turn), and '' for any other key or one typed into an IME. */
  function denyKey(e) {
    if (!e || e.isComposing || e.keyCode === 229) return '';
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) return 'deny';
    if (e.key === 'Escape' && !e.ctrlKey && !e.metaKey) return 'leave';
    return '';
  }

  /* True while `question` waits: the call is then drawn as the row Claude Code keeps in the log, its time and
     "Question". Once the question is answered or ends, its card takes the call's place and the call's row is left
     out. */
  function questionAsking(call, question) {
    return !!(call && call.questionItem && question && question.id === call.questionItem && !question.decision);
  }

  const FOLDS_KEPT = 20;
  function foldedRequests(list, id, on) {
    const out = (Array.isArray(list) ? list : []).filter((x) => typeof x === 'string' && x && x !== id);
    if (on && typeof id === 'string' && id) out.push(id);
    return out.slice(-FOLDS_KEPT);
  }

  /* True once the subagent has stopped running and its box sits under the call that started it (`inCall`): the box is
     then drawn as Claude Code ends one under its Agent row. A box of its own keeps its title line, since no row above
     names it. */
  function childEnded(child, inCall) {
    return !!inCall && !!child && typeof child.status === 'string' && !!child.status && child.status !== 'running';
  }

  /* For each step of `child`, the index of the same step among `was.entries`, the steps last drawn when `was.dropped`
     had fallen off the front, or -1 for a step that is new or changed since. */
  function keptSteps(was, child) {
    const before = (was && was.entries) || [];
    const shift = ((child && child.dropped) || 0) - ((was && was.dropped) || 0);
    return ((child && child.entries) || []).map((e, i) => {
      const j = i + shift;
      const b = j >= 0 ? before[j] : null;
      const same = !!b && !!e && b.kind === e.kind && (e.kind === 'tool'
        ? b.id === e.id && b.name === e.name && b.summary === e.summary && b.state === e.state && b.result === e.result
        : b.text === e.text);
      return same ? j : -1;
    });
  }

  function childLastShown(child, result) {
    const last = String((child && child.last) || '');
    if (!last) return false;
    if (child.status === 'running') return true;
    return !String(result || '').includes(last.replace(/…$/, ''));
  }

  const FOLD_LINES = 8, FOLD_MIN = 2, FOLD_MAX = 50;
  function foldLines(n) {
    const v = typeof n === 'number' || (typeof n === 'string' && n.trim()) ? Math.round(Number(n)) : NaN;
    return Number.isFinite(v) ? Math.min(FOLD_MAX, Math.max(FOLD_MIN, v)) : FOLD_LINES;
  }
  /* A message folds only when it is taller than `lines` lines by more than `slack` pixels (a pixel by default), so that
     rounding never folds one of exactly that many lines; with its first line taller than the others, as its time makes
     it on every agent's page, half a line, so that one of that many lines is still shown whole. */
  function folds(height, lineHeight, lines, slack = 1) {
    return height > lines * lineHeight + slack;
  }

  /* Whether the focused element `el` takes typed text. Answering a request does not take the focus away from one. */
  function inTextField(el) {
    if (!el) return false;
    return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || '') || el.isContentEditable === true;
  }
  /* Whether 1, 2 and 3 answer a request rather than type: with the focus out of every text field, or, as in Claude
     Code's panel, in the message box `box` when its text has not changed for TYPING_MS and none of its
     lists is open. */
  const TYPING_MS = 1500;
  function keysAnswer(active, box, sinceTyped, listOpen) {
    if (!inTextField(active)) return true;
    return !!box && active === box && !listOpen && sinceTyped >= TYPING_MS;
  }
  /* Whether Enter answers a waiting request with its first answer, as the Claude Code panel takes the one it has lit and
     Codex's its Allow once: with the focus `active` in the message box `box` while the box is empty and none of its
     lists is open, or on the request's card `card` anywhere but on one of its controls, which take Enter themselves. */
  const CARD_CONTROLS = 'button, a[href], input, textarea, select, summary, [role="button"], [role="link"], [contenteditable=""], [contenteditable="true"]';
  function enterAnswers(active, box, card, listOpen) {
    if (!active || !card) return false;
    if (box && active === box) return !listOpen && !String(box.value || '').trim();
    if (!card.contains(active) || inTextField(active)) return false;
    return active === card || typeof active.closest !== 'function' || !active.closest(CARD_CONTROLS);
  }
  /* Which way a key steps between your messages, as Claude Code Plus's , and . do: -1 for ',', 1 for '.', and 0 for
     any other key, for one held with a modifier or typed while composing, while the focus `active` is in a text
     field, where the key is typed, and while the parts turned `off` hold the conversation's navigation, as on both
     Plus extensions. */
  function stepKey(e, active, off) {
    if (!e || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return 0;
    if ((off || []).includes('conversationNavigation')) return 0;
    if (e.key !== ',' && e.key !== '.') return 0;
    if (inTextField(active)) return 0;
    if (active && typeof active.closest === 'function' && active.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return 0;
    return e.key === ',' ? -1 : 1;
  }
  /* Whether `e` is Ctrl+O, the key that opens or closes every thinking row on the Claude Code panel's new look: Ctrl
     alone on every system, as there, and not while the focus is in a text field. */
  function thoughtsKey(e, active) {
    if (!e || e.defaultPrevented || e.isComposing || !e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
    return String(e.key || '').toLowerCase() === 'o' && !inTextField(active);
  }
  /* What Ctrl+O sets every thinking row to, given whether each is open: open while any of them is closed, closed once
     all are open. */
  const thoughtsOpen = (opens) => opens.some((o) => !o);
  /* Whether a call's IN or OUT box shows only part of its text: one of its `pres` cut by its height or width, or its
     long output `folded` behind a button. */
  const partCut = (pres, folded) => folded || pres.some((p) => p.scrollHeight - p.clientHeight > 1 || p.scrollWidth - p.clientWidth > 1);
  /* The last of `entries` that is your message or a reply's text and is shown, for Focus Last Message; null for none. */
  function lastMessage(entries) {
    for (let i = (entries || []).length - 1; i >= 0; i--) {
      const e = entries[i];
      if (e && e.item && (e.item.kind === 'user' || e.item.kind === 'text') && e.el && !e.el.hidden && !e.item.quiet) return e;
    }
    return null;
  }
  /* The hover of an image a reply names by a web address, which the page does not fetch: a link to open it. */
  const WEB_IMAGE_TIP = 'Web images are not loaded here. Click to open in the browser.';
  /* 'on' or 'off' for /focus on or /focus off, as the Claude Code panel takes them; '' for anything else. */
  function focusArg(text) {
    const m = /^\/focus\s+(on|off)$/i.exec(String(text == null ? '' : text).trim());
    return m ? m[1].toLowerCase() : '';
  }
  /* The words of your message that started turn `turn`, of `items` (your messages), for Try again; '' for none. */
  function turnMessage(items, turn) {
    if (turn == null) return '';
    const u = (Array.isArray(items) ? items : []).find((it) => it && it.kind === 'user' && it.turn === turn && !it.sender && !it.supervisor && !it.wakeup);
    return u && typeof u.text === 'string' ? u.text : '';
  }
  /* What Try again under a failed turn sends, of `items` (the log's items in order), as the Claude Code panel's new look
     sends it: "Try again" while every turn so far is a message of yours that ended in an error (with its notices and
     its figures, which a failed turn's row does not draw), and once a turn did not,
     the panel's words asking the agent to go on from where it was cut off, which its hover gives. */
  const AGAIN_WORDS = 'Try again';
  const AGAIN_GO_ON = 'The server or the connection failed. Continue from where you left off. This doesn\u2019t approve anything new.';
  function againWords(items) {
    const list = (Array.isArray(items) ? items : []).filter((it) => it && typeof it === 'object');
    const failed = new Set(list.filter((it) => it.kind === 'notice' && it.turnError === true).map((it) => it.turn));
    const onlyFailed = list.every((it) => (it.kind === 'user' ? !it.sender && !it.supervisor && !it.wakeup && failed.has(it.turn)
      : it.kind === 'notice' || it.kind === 'aside' || it.kind === 'figures'));
    return onlyFailed ? AGAIN_WORDS : AGAIN_GO_ON;
  }
  /* Of `rows`, the log's rows in order as { fail, later } (fail: the row of an error a turn ended with; later: a row
     after which an earlier error is not the conversation's latest, a reply, a step of a turn or a message of yours not
     still queued), the index of the failed row no such row follows, under which a Claude Code or OpenCode page keeps
     Copy and the way on (Switch model, Try again) at rest, as the panel's new look offers them under the latest reply
     only; -1 for none. */
  function latestFailure(rows) {
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].fail) return i;
      if (rows[i].later) return -1;
    }
    return -1;
  }
  /* Whether Tab takes the prompt suggestion: there is one, and the box is empty. */
  const takesSuggestion = (value, suggestion) => !!suggestion && !String(value || '');
  /* The page command `text` names bare ("/model"), of those in `page` that stand in for the agent's (`over`), or one of
     the page's by another of its names (`aliases`: /continue for Resume session), as Enter takes it with the menu open;
     null for anything else, a command with words after it included. */
  function bareOver(text, page) {
    const m = /^\/([A-Za-z][\w:-]*)$/.exec(String(text == null ? '' : text).trim());
    if (!m) return null;
    const list = Array.isArray(page) ? page : [];
    return list.find((c) => c && c.over === true && c.name === m[1]) || list.find((c) => c && Array.isArray(c.aliases) && c.aliases.includes(m[1])) || null;
  }
  /* What the box over the context ring says of the breakdown it asked for, as the Claude Code panel's Context usage
     says it: while it is read and none is shown yet, and when reading it failed, with why. */
  /* Whether the box over the context ring asks the agent what fills the window as it opens: once the conversation has
     something in it, a count of tokens in use (`h`, the page's head) or a message the user sent (`said`). Before that
     the box says, as the Claude Code panel's does on a new conversation, that all of the context is left. */
  function ctxAsksOnOpen(h, said) {
    return said === true || !!(h && typeof h.contextUsed === 'number' && h.contextUsed > 0);
  }
  function ctxAskLine(ask, shown) {
    if (ask && ask.state === 'failed') return `Couldn\u2019t load context usage: ${ask.reason || 'no answer came'}`;
    if (ask && ask.state === 'loading' && !shown) return 'Loading context usage\u2026';
    return '';
  }
  /* A thinking row's words as the Claude Code panel's new look writes them: "Thinking…" while it runs, "Thought for
     Ns" when how long it thought is known (`ms`, at least a second), and "Thought" otherwise. */
  function thoughtLabel(running, ms) {
    if (running) return 'Thinking…';
    if (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0) return `Thought for ${Math.max(1, Math.round(ms / 1000))}s`;
    return 'Thought';
  }
  /* Whether a reply's text has the shape of a remark as the Claude Code panel's new look reads one: a single line of
     at most 240 characters that starts no heading, quote, table, tag, formula, code block, rule or list. */
  const REMARK_MAX = 240;
  const REMARK_BLOCK = /^\s*([#>|<]|\$\$|```|~~~|[-*_]{3}\s*$|[-*+]\s|\d+[.)]\s)/;
  function remarkShape(text) {
    if (typeof text !== 'string' || !text.trim() || text.length > REMARK_MAX) return false;
    return !text.trim().includes('\n') && !REMARK_BLOCK.test(text);
  }
  /* Which of `rows`, the rows of a page shown in order, are remarks: their indexes. Each row is { call, reply, turn,
     remark }: `call` for a call or a question, `reply` the reply of the model it came from (view-model replyId) or '',
     `remark` for a reply's text written out and of a remark's shape. As the Claude Code panel's new look reads one, such
     a text is a remark when the same reply goes on to call a tool: a call or a question of its reply comes after it,
     with only that reply's other words and thinking between them. A row of no reply goes by its turn instead: a text is
     a remark when the next row is a call or a question of its turn. */
  function remarkPicks(rows) {
    const out = [];
    let open = [];
    rows.forEach((r, i) => {
      if (open.length) {
        const first = rows[open[0]];
        if (first.reply && r.reply) {
          if (r.reply !== first.reply) open = [];
          else if (r.call) { out.push(...open); open = []; }
        } else {
          if (r.call && r.turn === first.turn) out.push(...open);
          open = [];
        }
      }
      if (r.remark) {
        if (!(open.length && r.reply && rows[open[0]].reply === r.reply)) open = [];
        open.push(i);
      }
    });
    return out;
  }
  /* Of `rows`, the log's rows in order as { reply, ends }, the indexes of the replies that no row ending them follows:
     a step of a turn (a .tl row, a reply too) or a message of the user's not still queued. A Claude Code or OpenCode
     page shows Copy and Bookmark under them at rest, as the Claude Code panel's new look shows them under the last reply
     while no turn follows it. */
  function lastReplies(rows) {
    const out = [];
    let after = false;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].reply && !after) out.push(i);
      if (rows[i].ends) after = true;
    }
    return out.reverse();
  }
  /* Of `rows`, the log's rows in order as { reply, ends, acts, user, row } (acts: a reply with Copy and Bookmark under
     it; user: a message of the user's not still queued; row: a row the log shows, not the working line nor a message
     still queued), the room each reply with Copy and Bookmark keeps for them, by index, as the Claude Code panel's new
     look keeps their row: under a reply lastReplies picks, 'last' when no row follows it, as under the last row of the
     resting turn, and 'last-later' when one does (the line saying the model switched); under any other, 'turn-end'
     when your next message comes right after it, as under the last row of a turn, and 'in-turn' when another row
     comes first, as under a reply that other rows of its turn follow; '' for any other row. */
  function replyRooms(rows) {
    const last = new Set(lastReplies(rows));
    return rows.map((r, i) => {
      if (!r.reply || !r.acts) return '';
      if (last.has(i)) return rows.slice(i + 1).some((x) => x.row) ? 'last-later' : 'last';
      return rows[i + 1] && rows[i + 1].user ? 'turn-end' : 'in-turn';
    });
  }

  /* A map that holds at most `count` entries and `chars` characters of keys and values together, `sizeOf` giving a
     value's. Setting an entry forgets the oldest ones past either limit, never the one just set. */
  function boundedCache(count, chars, sizeOf) {
    const map = new Map();
    let total = 0;
    const weight = (k, v) => String(k).length + (sizeOf(v) || 0);
    return {
      get: (k) => map.get(k),
      has: (k) => map.has(k),
      get size() { return map.size; },
      get chars() { return total; },
      set(k, v) {
        if (map.has(k)) total -= weight(k, map.get(k));
        map.set(k, v);
        total += weight(k, v);
        for (const [old, was] of map) {
          if (map.size <= count && total <= chars) break;
          if (old === k) continue;
          map.delete(old);
          total -= weight(old, was);
        }
        return this;
      },
    };
  }

  /* The types VS Code gives a drag of files from the Explorer or of editor tabs: a list of URIs, or JSON lists of them. */
  const URI_LIST = 'application/vnd.code.uri-list';
  const RESOURCE_URLS = 'resourceurls';
  const CODE_EDITORS = 'codeeditors';

  /* Whether a drag carries files from the system (`files`) and files VS Code itself drags (`resources`), read from its
     dataTransfer's `types`. */
  function dragKinds(types) {
    const list = types ? [...types].map((t) => String(t)) : [];
    const lower = list.map((t) => t.toLowerCase());
    return {
      files: list.includes('Files'),
      resources: [URI_LIST, RESOURCE_URLS, CODE_EDITORS].some((t) => lower.includes(t)),
    };
  }

  /* `/c:/x` as `c:/x`, the drive in lower case, as the Claude Code panel writes a Windows path. */
  const drivePath = (p) => (/^\/[A-Za-z]:\//.test(p) ? p.charAt(1).toLowerCase() + p.slice(2) : p);

  /* The path of a file: or vscode-remote: URI, the remote one's path on the machine the extension runs on; null for
     any other URI. */
  function uriPath(uri) {
    const u = String(uri || '').trim().replace(/[?#][\s\S]*$/, '');
    let p;
    if (u.startsWith('file://')) {
      p = u.slice('file://'.length);
      if (p && !p.startsWith('/')) p = `//${p}`;
    } else if (u.startsWith('vscode-remote://')) {
      const i = u.indexOf('/', 'vscode-remote://'.length);
      if (i < 0) return null;
      p = u.slice(i);
    } else return null;
    try { p = decodeURIComponent(p); } catch (_) { return null; }
    return p ? drivePath(p) : null;
  }

  /* The file a link in a reply points at, which the page opens in the editor as the Claude Code panel does: a file: or
     vscode-remote: URI, or a path with no scheme (absolute, or relative to a workspace folder or the conversation's
     folder), ending in :line, :line:column, #Lline or #LlineCcolumn, of which a range (:12-20, #L12-L20) keeps its first
     line. { path, line, col } with 0 for none; null for a web address, any other scheme, a link to a place in the page
     and a protocol-relative address. */
  function linkFile(href) {
    const h = String(href || '').trim();
    if (!h || h.length > 2048 || h.startsWith('#') || h.startsWith('//')) return null;
    const hash = h.indexOf('#');
    const head = hash < 0 ? h : h.slice(0, hash);
    const frag = hash < 0 ? '' : h.slice(hash + 1);
    let p;
    if (/^(file|vscode-remote):\/\//.test(head)) p = uriPath(head);
    else {
      /* A scheme has two letters or more, so C:\ and C:/ are paths, and is not followed by a line number, so
         report.py:12 is one. */
      if (/^[A-Za-z][A-Za-z0-9+.-]+:(?!\d)/.test(head)) return null;
      try { p = decodeURIComponent(head.replace(/\?[\s\S]*$/, '')); } catch (_) { return null; }
    }
    if (!p || /[\0\r\n]/.test(p)) return null;
    let line = 0;
    let col = 0;
    const at = /:(\d{1,7})(?::(\d{1,5}))?(?:-\d{1,7})?$/.exec(p);
    if (at && at.index > 0 && !/^[A-Za-z]$/.test(p.slice(0, at.index))) {
      line = Number(at[1]);
      col = Number(at[2]) || 0;
      p = p.slice(0, at.index);
    }
    const lm = /^L(\d{1,7})(?:C(\d{1,5}))?(?:-L?\d{1,7}(?:C\d{1,5})?)?$/.exec(frag);
    if (lm) { line = Number(lm[1]); col = Number(lm[2]) || 0; }
    if (!p || p.length > 1024) return null;
    return { path: p, line, col };
  }

  /* The page opens each of its links itself, through the extension, and prevents the click's default. VS Code's webview
     also opens a link clicked with the mouse or the keyboard, from a listener on the window, whether or not the page
     took the click; so a click the page took on a link stops at the document, which every listener of the page's
     still hears, and the link opens once. */
  function keepTakenLinks(doc) {
    doc.addEventListener('click', (e) => {
      const t = e.target;
      if (e.defaultPrevented && t && typeof t.closest === 'function' && t.closest('a[href]')) e.stopPropagation();
    });
  }

  /* Whether `href` is a link to a conversation that the extension opens itself (src/conversation-uri.js targetOfHref):
     a vscode: or vscode-insiders: address under Agent Tower's id or under Claude Code Plus's, whose links older replies
     and plans hold, to /open. Opened by VS Code instead, one under Claude Code Plus's id asks to install that extension. */
  const CONVERSATION_HREF = /^vscode(?:-insiders)?:\/\/(?:xnervwang\.agent-tower|xnervwang\.claude-code-plus)\/open(?:[?#]|$)/i;
  function conversationHref(href) {
    return CONVERSATION_HREF.test(String(href || ''));
  }

  /* A click on a link to a conversation (conversationHref) that no other listener of the page took, as on one in a
     side question's answer or in the Bookmarks panel, goes to the extension through `open` (href) => void, as the log's
     links do. Put on the document before keepTakenLinks, which then keeps VS Code from opening it as well. */
  function takeConversationLinks(doc, open) {
    doc.addEventListener('click', (e) => {
      if (e.defaultPrevented) return;
      const t = e.target;
      const a = t && typeof t.closest === 'function' ? t.closest('a[href]') : null;
      const href = a ? a.getAttribute('href') : '';
      if (!href || !conversationHref(href)) return;
      e.preventDefault();
      open(href);
    });
  }

  /* The paths a drop of VS Code's own files carries, once each. The list of URIs comes first, else the two JSON lists,
     whose items are URIs or { resource } with a URI or a remote path. */
  function dropPaths(get) {
    const read = (t) => { try { return String(get(t) || ''); } catch (_) { return ''; } };
    const json = (t) => { try { const v = JSON.parse(read(t)); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
    const list = read(URI_LIST);
    const items = list ? list.split(/\r?\n/) : [...json(RESOURCE_URLS), ...json(CODE_EDITORS)];
    const out = [];
    for (const it of items) {
      let p = null;
      if (typeof it === 'string') p = uriPath(it);
      else if (it && typeof it === 'object' && it.resource && typeof it.resource === 'object') {
        const r = it.resource;
        if (typeof r.external === 'string' && r.external) p = uriPath(r.external);
        else if (r.scheme === 'vscode-remote' && typeof r.path === 'string' && r.path) p = drivePath(r.path);
      }
      if (p && !out.includes(p)) out.push(p);
    }
    return out;
  }

  /* Whether a call runs a shell command, by its tool's name in OpenCode, Claude Code or Codex: Claude Code's PowerShell
     too, whose row the Claude Code panel draws as it draws a Bash row. */
  const SHELLS = /^(bash|shell|exec_command|local_shell|run_terminal_cmd|terminal|command|exec|powershell)$/i;
  const isShell = (name) => SHELLS.test(String(name || ''));

  /* The non-zero exit code a shell call's output names on its first or last line, as the agents write it: "Exit code 2"
     (Claude Code first, Codex last) or "Exit code: 2" (OpenCode, last); null for any other call or output. */
  const EXIT_LINE = /^\s*(?:Error:\s*)?Exit code:?\s*(-?\d{1,6})\s*$/i;
  /* What Claude Code told the model when you declined a call or stopped it (`The user doesn't want to proceed with this
     tool use…`, `[Request interrupted by user…`), as its row shows it, as Claude Code's panel marks such a row: { label:
     'Declined' or 'Interrupted', reason, the words you gave with Deny, '' for none }; null for any other result. */
  const DECLINED = /^The user doesn't want to (?:proceed with this tool use|take this action right now)\b/;
  const DECLINED_REASON = 'The user provided the following reason for the rejection:';
  function declineOf(agent, state, text) {
    if (agent !== 'Claude Code' || (state !== 'error' && state !== 'aborted')) return null;
    const t = String(text || '').trim();
    if (t.startsWith('[Request interrupted by user')) return { label: 'Interrupted', reason: '' };
    if (!DECLINED.test(t)) return null;
    const at = t.indexOf(DECLINED_REASON);
    return { label: 'Declined', reason: at >= 0 ? t.slice(at + DECLINED_REASON.length).trim() : '' };
  }
  /* What the user's answer did to a call, in the words of Claude Code's panel, when the engine says (the item's
     `outcome`): { label, reason }, `reason` the words the user gave; else what declineOf reads in the result. Only the
     label and those words show, not what the model was told. A call stopped while it ran is Stopped, one stopped while
     its request waited (`beforeRun`) Interrupted. */
  const OUTCOME_WORDS = Object.freeze({ declined: 'Declined', interrupted: 'Stopped', approved: 'Approved', kept: 'Stayed in plan mode' });
  function outcomeOf(agent, item) {
    const it = item && typeof item === 'object' ? item : {};
    if (it.outcome === 'interrupted' && it.beforeRun === true) return { label: 'Interrupted', reason: '' };
    if (OUTCOME_WORDS[it.outcome]) return { label: OUTCOME_WORDS[it.outcome], reason: typeof it.reason === 'string' ? it.reason : '' };
    return declineOf(agent, it.state, it.result || '');
  }
  function exitCode(name, text) {
    /* A PowerShell call's output keeps its exit line, which its failed box draws first (claude-failed-out.js). */
    if (!isShell(name) || /^powershell$/i.test(String(name))) return null;
    const lines = String(text || '').split('\n').filter((l) => l.trim());
    for (const line of [lines[0], lines[lines.length - 1]]) {
      const m = line ? EXIT_LINE.exec(line) : null;
      if (m && Number(m[1]) !== 0) return Number(m[1]);
    }
    return null;
  }
  /* A shell call's output without the line exitCode reads its non-zero exit code from, and the blank lines that set it
     apart, for a row that shows that code at its end, as the Claude Code panel's new look does not write it again in
     the output; '' when that line was all of it. Any other output as it is. */
  function exitLess(name, text) {
    const t = String(text || '');
    if (exitCode(name, t) == null) return t;
    const lines = t.split('\n');
    const at = (i) => lines[i] != null && lines[i].trim() && EXIT_LINE.test(lines[i]) && Number(EXIT_LINE.exec(lines[i])[1]) !== 0;
    const first = lines.findIndex((l) => l.trim());
    let last = lines.length - 1;
    while (last > 0 && !lines[last].trim()) last--;
    if (at(first)) lines.splice(first, 1);
    else if (at(last)) lines.splice(last, 1);
    return lines.join('\n').replace(/^(?:[ \t]*\n)+/, '').replace(/(?:\n[ \t]*)+$/, '');
  }

  /* A command's long output as the Claude Code panel's new look folds it: past HEAD_SHOWN + HEAD_SPARE lines, the first
     HEAD_SHOWN and a count of the rest; { head, hidden } or null when it shows whole. */
  const HEAD_SHOWN = 5, HEAD_SPARE = 3;
  function headFold(text) {
    const lines = String(text || '').replace(/\n$/, '').split('\n');
    if (lines.length <= HEAD_SHOWN + HEAD_SPARE) return null;
    return { head: lines.slice(0, HEAD_SHOWN).join('\n'), hidden: lines.length - HEAD_SHOWN };
  }

  /* Whether an image is drawn smaller than it is, so that a click shows it larger, as Claude Code Plus opens one: an
     <img>'s natural and drawn sizes, or an object with the same fields. */
  function imageShrunk(img) {
    if (!img || !(img.naturalWidth > 0)) return false;
    return img.naturalWidth > img.clientWidth + 1 || img.naturalHeight > img.clientHeight + 1;
  }

  /* The conversation as Markdown, as Codex's own page copies it with Copy as Markdown: your messages and the agent's
     replies in order, each under a heading with who wrote it; its narration between calls, its reasoning and its calls are
     left out. `agent` names the agent's headings. */
  function conversationMarkdown(items, agent) {
    const out = [];
    let last = '';
    for (const it of items || []) {
      if (!it) continue;
      const who = it.kind === 'user' && !it.sender ? 'You' : it.kind === 'text' && it.phase !== 'commentary' ? String(agent || 'Agent') : '';
      const text = who ? String(it.text || '').trim() : '';
      if (!text) continue;
      if (who !== last) out.push(`## ${who}`);
      out.push(text);
      last = who;
    }
    return out.join('\n\n');
  }
  /* The pieces Codex's own page builds its Copy as Markdown from (codexMarkdown). */
  const mdLf = (s) => String(s == null ? '' : s).replace(/\r\n?/g, '\n');
  const mdAttr = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  /* A <details> tag in words the page writes inside a fold is written as text, so that it does not end the fold. */
  const mdNoFold = (s) => mdLf(s).replace(/<\/?details(?=[\s>])[^>]*>/gi, (t) => mdAttr(t));
  const mdTicks = (s) => { let n = 0; for (const m of String(s).matchAll(/`+/g)) n = Math.max(n, m[0].length); return n; };
  const mdCode = (s) => { const t = '`'.repeat(mdTicks(s) + 1); return `${t}${s}${t}`; };
  const mdFence = (lang, s) => { const body = mdLf(s).trimEnd(); const f = '`'.repeat(Math.max(3, mdTicks(body) + 1)); return `${f}${lang}\n${body}\n${f}`; };
  const mdFold = (summary, body) => `<details><summary>${summary}</summary>\n\n${mdLf(body).trim()}\n\n</details>`;
  const mdQuote = (s) => mdLf(s).trim().split('\n').map((l) => (l.length ? `> ${l}` : '>')).join('\n');
  const mdTitled = (head, lines) => { const kept = lines.filter((l) => l != null && mdNoFold(l).trim()).map(mdNoFold); return kept.length ? `${head}\n\n${kept.join('\n')}` : head; };
  const mdCount = (n, one, many = `${one}s`) => (n === 0 ? null : n === 1 ? `a ${one}` : `${n} ${many}`);
  const mdDid = (verb, n, one) => { const c = mdCount(n, one); return c ? `${verb} ${c}` : null; };
  const mdExplored = (files, searches, lists) => {
    const parts = [mdCount(files, 'file'), mdCount(searches, 'search', 'searches'), mdCount(lists, 'list')].filter(Boolean);
    return parts.length ? `Explored ${parts.join(', ')}` : null;
  };
  /* A path as Codex's page writes one there: under the turn's folder from ".", under the home folder from "~". */
  function mdPath(p, cwd) {
    const s = String(p || '').replace(/\\/g, '/');
    const root = String(cwd || '').replace(/\\/g, '/').replace(/\/+$/, '');
    const home = (/^\/(?:Users|home)\/[^/]+(?=\/|$)/.exec(root) || /^[A-Za-z]:\/Users\/[^/]+(?=\/|$)/.exec(root) || [''])[0];
    const under = (dir, mark) => {
      if (!dir || dir === '/') return null;
      const rest = s.slice(dir.length);
      return s.startsWith(dir) && (rest === '' || rest.startsWith('/')) ? mark + rest : null;
    };
    return under(root, '.') ?? under(home, '~') ?? s;
  }
  const mdFile = (p, cwd) => { const n = mdPath(p, cwd); return /^(?:\.|~)(?:\/|$)|^\.\.\/|^\/|^[A-Za-z]:\//.test(n) ? n : `./${n}`; };
  const mdInput = (raw) => { try { const v = JSON.parse(String(raw || '')); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; } };
  /* A command without the shell it was handed to, `/bin/bash -lc 'ls'` being `ls`; Codex's own reading of it first. */
  const MD_SHELL = /^\s*(?:(?:\/usr)?\/bin\/)?(?:env\s+)?(?:ba|z|da|k)?sh\s+-l?c\s+([\s\S]+)$/;
  function mdCommand(input) {
    const acts = Array.isArray(input.commandActions) ? input.commandActions.map((a) => (a && typeof a.command === 'string' ? a.command.trim() : '')).filter(Boolean) : [];
    if (acts.length) return acts.join(' && ');
    const line = String(typeof input.command === 'string' ? input.command : Array.isArray(input.command) ? input.command.join(' ') : '').trim();
    const m = MD_SHELL.exec(line);
    if (!m) return line;
    const body = m[1].trim();
    if (/^'[\s\S]*'$/.test(body)) return body.slice(1, -1).replace(/'\\''/g, "'");
    if (/^"[\s\S]*"$/.test(body)) return body.slice(1, -1).replace(/\\(["\\$`])/g, '$1');
    return body;
  }
  /* What Codex read a command as when it only read, searched or listed files: its actions, else null. */
  const MD_LOOKS = new Set(['read', 'search', 'listFiles']);
  function mdLooks(input) {
    const acts = Array.isArray(input.commandActions) ? input.commandActions.filter((a) => a && typeof a === 'object') : [];
    return acts.length && acts.every((a) => MD_LOOKS.has(a.type)) ? acts : null;
  }
  /* The files a patch writes, with the lines it adds and takes away: [{ path, kind: 'add' | 'update' | 'delete', added, removed }]. */
  function mdPatchFiles(text) {
    const out = [];
    let f = null;
    for (const line of mdLf(text).split('\n')) {
      const head = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(line);
      if (head) { f = { path: head[2].trim(), kind: head[1].toLowerCase(), added: 0, removed: 0 }; out.push(f); continue; }
      if (!f || /^\*\*\* /.test(line) || /^@@/.test(line)) continue;
      if (f.kind === 'delete') f.removed++;
      else if (line.startsWith('+')) f.added++;
      else if (line.startsWith('-')) f.removed++;
    }
    return out;
  }
  /* The calls Copy as Markdown writes, by what they are: a command, a patch, an MCP call, a web search or another tool. */
  const MD_LEFT_OUT = new Set(['todowrite', 'task', 'imageGeneration', 'sleep', 'read']);
  function mdKind(it) {
    if (!it || it.kind !== 'tool') return '';
    if (isShell(it.name)) return 'exec';
    if (it.name === 'apply_patch') return 'patch';
    if (it.mcp && typeof it.mcp === 'object') return 'mcp';
    if (it.name === 'websearch') return 'web';
    return MD_LEFT_OUT.has(it.name) ? '' : 'tool';
  }
  /* One call on its own, as Codex's page writes it where it does not list it as a line. */
  function mdCall(it, kind) {
    const input = mdInput(it.input);
    if (kind === 'web') return `Searched the web for ${mdCode(String(input.query || ''))}`;
    if (kind === 'mcp') {
      const out = [`MCP tool call\n\n${mdNoFold(`${it.mcp.server || ''}.${it.mcp.tool || ''}`)}`, mdFence('json', JSON.stringify(input, null, 2) || 'null')];
      const result = String(it.result || '');
      if (it.state === 'running' || it.state === 'pending') out.push('Status: running');
      else if (it.state === 'error') out.push(mdNoFold(`Error: ${result}`));
      else if (!result.trim()) out.push('Result: none');
      else out.push(mdFence('text', result));
      return out.join('\n\n');
    }
    const status = it.state === 'running' || it.state === 'pending' ? 'running' : it.state === 'error' ? 'failed' : 'completed';
    return mdTitled('Tool call', [`Tool: ${it.name || 'tool'}`, `Status: ${status}`]);
  }
  /* Commands that only read, searched or listed files, folded under what they explored. */
  function mdExploration(calls, cwd) {
    const counts = { read: 0, search: 0, listFiles: 0 };
    const lines = [];
    for (const it of calls) {
      const input = mdInput(it.input);
      const at = input.cwd || cwd;
      for (const a of mdLooks(input)) {
        counts[a.type] += 1;
        const where = a.path ? mdCode(mdPath(a.path, at)) : '';
        if (a.type === 'read') lines.push(`- Read ${mdCode(mdPath(a.path || a.name || '', at))}`);
        else if (a.type === 'search') lines.push(`- ${a.query ? `Searched for ${mdCode(a.query)}${where ? ` in ${where}` : ''}` : 'Searched for files'}`);
        else lines.push(`- ${where ? `Listed files in ${where}` : 'Listed files'}`);
      }
    }
    return lines.length ? mdFold(mdExplored(counts.read, counts.search, counts.listFiles) || 'Explored', lines.join('\n')) : null;
  }
  /* A run of calls, folded under what they did, as Codex's page sums them ("Edited a file, ran 2 commands"): each
     command and each file written a line of its own, the files only explored folded under what was explored. */
  function mdCallGroup(calls, cwd) {
    const units = [];
    for (const it of calls) {
      const looks = mdKind(it) === 'exec' && mdLooks(mdInput(it.input));
      const last = units[units.length - 1];
      if (looks && last && last.looks) last.calls.push(it);
      else units.push({ looks: !!looks, calls: [it] });
    }
    if (units.length === 1 && units[0].looks) return mdExploration(units[0].calls, cwd);
    const made = new Set(), edited = new Set(), deleted = new Set(), read = new Set();
    let searches = 0, lists = 0, commands = 0, mcp = 0, web = 0, tools = 0;
    const lines = [];
    for (const u of units) {
      if (u.looks) {
        for (const it of u.calls) {
          for (const a of mdLooks(mdInput(it.input))) {
            if (a.type === 'read') read.add(a.path || a.name || '');
            else if (a.type === 'search') searches++;
            else lists++;
          }
        }
        const fold = mdExploration(u.calls, cwd);
        if (fold) lines.push(fold);
        continue;
      }
      const it = u.calls[0];
      const kind = mdKind(it);
      const input = mdInput(it.input);
      const at = input.cwd || cwd;
      if (kind === 'exec') { commands++; lines.push(`- Ran ${mdCode(mdCommand(input))}`); continue; }
      if (kind === 'patch') {
        const files = mdPatchFiles(input.patchText);
        for (const f of files) {
          (f.kind === 'add' ? made : f.kind === 'delete' ? deleted : edited).add(f.path);
          lines.push(`- ${f.kind === 'delete' ? 'Deleted' : 'Wrote'} ${mdCode(mdFile(f.path, at))} (+${f.added} -${f.removed})`);
        }
        continue;
      }
      if (kind === 'mcp') mcp++;
      else if (kind === 'web') web++;
      else tools++;
      lines.push(mdCall(it, kind));
    }
    const [first, ...rest] = [mdDid('Created', made.size, 'file'), mdDid('Edited', edited.size, 'file'), mdDid('Deleted', deleted.size, 'file'),
      mdExplored(read.size, searches, lists), mdDid('Ran', commands, 'command'), mdDid('Called', mcp, 'tool'), web > 0 ? 'Searched the web' : null].filter(Boolean);
    const summary = first ? [first, ...rest.map((s) => s.charAt(0).toLowerCase() + s.slice(1))].join(', ') : mdDid('Called', tools, 'tool') || 'Tool activity';
    const body = lines.join(lines.every((l) => l.startsWith('- ')) ? '\n' : '\n\n');
    return body ? mdFold(summary, body) : summary;
  }
  /* The agent's words as Codex's page copies them, without its directives (`::git-stage{…}`). */
  const mdSaid = (text) => mdLf(text).replace(/::git-[a-z-]+\{[^}\n]*\}/g, '').trim();
  /* Your message as Codex's page copies it: its words, then the files and images you gave with it. */
  function mdUser(it, cwd) {
    const out = [];
    const words = mdSaid(it.text);
    if (words) out.push(words);
    const files = [], images = [];
    for (const a of Array.isArray(it.attachments) ? it.attachments : []) {
      if (!a || typeof a.path !== 'string' || !a.path) continue;
      if (a.kind === 'image') images.push(`- ${mdCode(mdPath(a.path, cwd))}`);
      else files.push(`- ${a.name || a.path}: ${mdCode(mdPath(a.path, cwd))}`);
    }
    const context = [...(files.length ? ['Attachments:', ...files] : []), ...(images.length ? ['Images:', ...images] : [])];
    if (context.length) out.push(mdTitled('User context', context));
    return out.length ? out.join('\n\n') : null;
  }
  /* A turn's work, or what came after its answer: its narration a block each, each run of calls folded (mdCallGroup). */
  function mdWork(list, cwd) {
    const out = [];
    let calls = [];
    const flush = () => { if (calls.length) { const g = mdCallGroup(calls, cwd); if (g && g.trim()) out.push(g); } calls = []; };
    for (const it of list) {
      if (it.kind === 'text') { flush(); const t = mdNoFold(mdSaid(it.text)); if (t) out.push(t); continue; }
      calls.push(it);
    }
    flush();
    return out;
  }
  /* A Codex conversation as Codex's own page copies it with Copy as Markdown: its title as the heading, its spaces made
     one and its # escaped, Conversation without one; then each turn: your message quoted; the turn's work before its
     answer folded under "N previous messages" and quoted; its answer; what came after the answer. It ends with one line
     break. */
  function codexMarkdown(items, title) {
    const head = String(title || '').replace(/\s+/g, ' ').trim();
    const out = [`# ${head ? head.replaceAll('#', '\\#') : 'Conversation'}`];
    let turn = null;
    let cwd = '';
    const end = () => {
      if (!turn) return;
      const at = turn.cwd || cwd;
      const answerAt = turn.agent.map((it) => it.kind === 'text' && it.phase !== 'commentary' && !!mdSaid(it.text)).lastIndexOf(true);
      const before = answerAt < 0 ? turn.agent : turn.agent.slice(0, answerAt);
      const after = answerAt < 0 ? [] : turn.agent.slice(answerAt + 1);
      for (const u of turn.users) { const t = mdUser(u, at); if (t) out.push(mdQuote(t)); }
      const work = mdWork(before, at);
      if (work.length) out.push(`<details><summary>${work.length} previous ${work.length === 1 ? 'message' : 'messages'}</summary>\n\n${mdQuote(work.join('\n\n'))}\n</details>`);
      if (answerAt >= 0) out.push(mdSaid(turn.agent[answerAt].text));
      out.push(...mdWork(after, at));
      if (turn.cwd) cwd = turn.cwd;
      turn = null;
    };
    for (const it of items || []) {
      if (!it) continue;
      if (it.kind === 'user' && !it.sender) {
        if (!turn || turn.agent.length || it.turn == null || it.turn !== turn.turn) { end(); turn = { turn: it.turn, users: [], agent: [], cwd: '' }; }
        turn.users.push(it);
        continue;
      }
      if (it.kind !== 'text' && !mdKind(it)) continue;
      if (!turn) turn = { turn: it.turn, users: [], agent: [], cwd: '' };
      if (!turn.cwd && it.kind === 'tool') { const c = mdInput(it.input).cwd; if (typeof c === 'string' && c) turn.cwd = c; }
      turn.agent.push(it);
    }
    end();
    return `${out.join('\n\n').trimEnd()}\n`;
  }
  /* The rows of the Copy menu under a reply, as Codex's own page has Copy as Markdown and Copy working directory, with
     the reply's own text as Markdown or as it reads first; Copy working directory only for a conversation the extension
     knows the folder of. */
  function copyMenuRows(hasFolder, hasHooks) {
    return [
      ...(hasHooks ? [{ id: 'hooks', label: 'Hook stats', title: 'The hook runs of this turn: how many ran, were blocked or failed, and what each said', icon: 'pulse' }] : []),
      { id: 'reply-md', label: 'Copy as Markdown', title: 'Copy this reply as the Markdown the agent wrote' },
      { id: 'reply-text', label: 'Copy as plain text', title: 'Copy this reply as it reads, without its Markdown' },
      { id: 'conv-md', label: 'Copy conversation as Markdown', title: 'Copy your messages and the replies of the whole conversation as Markdown' },
      ...(hasFolder ? [{ id: 'cwd', label: 'Copy working directory', title: 'Copy the folder the conversation works in' }] : []),
    ];
  }

  /* Where a turn's change card goes once the turn has ended, as Codex's own page closes a turn with it: after the turn's
     last reply, else after its last row that is not the agent's own; null while the turn runs. `rows` is the log's
     [{ id, kind, turn }] in order, `card` the card's { id, turn }, `ended` the turns whose figures have come. */
  function changesSpot(rows, card, ended) {
    if (!card || !ended || !ended.has(card.turn)) return null;
    let text = null;
    let last = null;
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!r || r.turn !== card.turn || r.id === card.id || r.kind === 'figures') continue;
      if (r.kind === 'text') text = r.id;
      if (r.kind !== 'other' && r.kind !== 'aside') last = r.id;
    }
    return text || last;
  }

  /* The end of the working line while calls run and their rows are out of view, as Claude Code Plus and Codex Plus
     write it: the call's name, how long it has run and since when (shell running for 6s (since 23:43:04)), or how many
     run, from the oldest. `runs` is [{ name, at }]; `dur` and `clock` write a span and a time of day. */
  function toolClock(runs, now, dur, clock) {
    const list = (Array.isArray(runs) ? runs : []).filter((r) => r && Number(r.at) > 0);
    if (!list.length) return '';
    const from = Math.min(...list.map((r) => Number(r.at)));
    const what = list.length > 1 ? `${list.length} tools` : String(list[0].name || 'tool');
    return `${what} running for ${dur(Math.max(0, now - from))} (since ${clock(from)})`;
  }
  /* What the page's right-click menu is opened on, as its data-vscode-context, whose keys pick the menu's items
     (package.json webview/context): `file` the path a link names, `link` what Copy Link copies, `selected` words
     selected in a reply, `session` the conversation, `codex` whether the page is a Codex conversation's, whose
     conversation items have places of their own in the menu. A link's menu has only the link's items, as Claude Code's
     panel has it: VS Code's Cut, Copy and Paste are left out (preventDefaultContextMenuItems); a Codex page keeps them,
     as Codex's own page does. */
  const QUOTE_MAX = 20000;
  function menuContext({ file = '', link = '', selected = '', session = '', aside = false, codex = false } = {}) {
    const ctx = { agentTowerChatSession: String(session || '') };
    if (codex) ctx.agentTowerChatCodex = true;
    if (file) Object.assign(ctx, { agentTowerChatLink: true, agentTowerChatFile: true, link: String(link || file), path: String(file) });
    else if (/^https?:\/\//i.test(String(link || ''))) Object.assign(ctx, { agentTowerChatLink: true, agentTowerChatPage: true, link: String(link) });
    if (ctx.agentTowerChatLink && !codex) ctx.preventDefaultContextMenuItems = true;
    const text = String(selected || '').slice(0, QUOTE_MAX);
    if (text.trim()) Object.assign(ctx, { agentTowerChatReplySelected: true, text }, aside ? { agentTowerChatSideQuestion: true } : {});
    return ctx;
  }
  /* Words picked by Quote Reply Text as a quote for the message box: each line after "> ". */
  function quoteText(text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n');
    return lines.join('').trim() ? lines.map((l) => (l.trim() ? `> ${l}` : '>')).join('\n') : '';
  }
  /* The word the working line starts with in the turn that started at `at`: one of `verbs`
     (agentTower.chat.spinnerVerbs), the same all through the turn, or "Working" when there are none. */
  function workingVerb(verbs, at) {
    const list = (Array.isArray(verbs) ? verbs : []).filter((w) => typeof w === 'string' && w);
    if (!list.length) return 'Working';
    let h = 0;
    for (const c of String(Number(at) || 0)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return list[h % list.length];
  }
  /* How long a running turn has worked, as the Claude Code panel's new look counts it on its working line: the time since
     it started at `turnAt` less the time it waited for you to allow a request or answer a question (`waiting` now).
     `kept` is what the last call returned for the same turn; returns { kept, ms }. */
  function turnWorked(kept, turnAt, waiting, now) {
    if (!(Number(turnAt) > 0)) return { kept: null, ms: 0 };
    const k = kept && kept.turn === turnAt ? { ...kept } : { turn: turnAt, paused: 0, since: 0 };
    if (waiting && !k.since) k.since = now;
    else if (!waiting && k.since) { k.paused += Math.max(0, now - k.since); k.since = 0; }
    return { kept: k, ms: Math.max(0, (k.since || now) - turnAt - k.paused) };
  }
  /* That time as the working line writes it from 5 s on, as the Claude Code panel's new look does: 8s, 2m 5s, 1h 3m;
     '' before. */
  const WORKED_SHOWN_MS = 5000;
  function workedWords(ms) {
    if (!(ms >= WORKED_SHOWN_MS)) return '';
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    return s < 60 ? `${s}s` : m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
  }
  /* Which stretch of a turn `ms` into it falls in: the Claude Code panel's new look picks another verb for its working
     line 2 s in, 5 s in and every 5 s from then on. */
  const verbSlot = (ms) => (ms < 2000 ? 0 : ms < 5000 ? 1 : 2 + Math.floor((ms - 5000) / 5000));
  /* The card of something that went with a message, as Codex's own page draws a message's attachments: `name`, the
     file's name, Image, or Document for a PDF or text file sent without one; `label`, its type and for a selection its lines (MD · 3-6); `icon`; `path`, which a click
     opens; `thumb`, the image file a picture's card shows small, when the agent names one by an absolute path; `line`,
     the first line of a selection. A selection that comes with its `startLine` and `endLine` (Claude's) is named as
     Claude Code's own panel names it, name#from-to, or name#line for one line. */
  const ATT_ICONS = Object.freeze({ image: 'file-media', selection: 'list-selection', file: 'file', document: 'file' });
  function attachmentCard(a, { type = true } = {}) {
    const kind = a && typeof a.kind === 'string' ? a.kind : 'file';
    const raw = String((a && a.name) || '');
    const p = a && typeof a.path === 'string' ? a.path : '';
    let name = raw;
    let lines = '';
    const m = kind === 'selection' ? /^(.*?):(\d{1,7}(?:-\d{1,7})?)$/.exec(raw) : null;
    if (m) { name = m[1]; lines = m[2]; }
    if (kind === 'image' && (!name || name === 'image')) name = 'Image';
    if (kind === 'document' && !name) name = 'Document';
    const ext = /\.([A-Za-z0-9]{1,8})$/.exec(name);
    const from = kind === 'selection' && !m && a && Number(a.startLine) > 0 ? Math.floor(Number(a.startLine)) : 0;
    const to = from ? Math.max(from, Math.floor(Number(a.endLine) || from)) : 0;
    if (from) { name = `${name}#${from === to ? from : `${from}-${to}`}`; lines = String(from); }
    const label = [ext && type ? ext[1].toUpperCase() : '', from ? '' : lines].filter(Boolean).join(' · ');
    const url = kind === 'image' && a && typeof a.url === 'string' ? a.url : '';
    const dataUrl = /^data:image\/(?:png|jpeg|gif|webp|svg\+xml)[;,]/i.test(url) ? url : '';
    const webUrl = !dataUrl && /^https?:\/\//i.test(url) ? url : '';
    const thumb = !dataUrl && kind === 'image' && /^(?:\/|[A-Za-z]:[\\/]|file:\/\/).+\.(?:png|jpe?g|gif|webp|svg)$/i.test(p) ? p : '';
    return { kind, name, label, icon: ATT_ICONS[kind] || 'file', path: kind === 'image' ? '' : p, thumb, dataUrl, webUrl, line: lines ? Number(lines.split('-')[0]) : 0 };
  }

  /* The files your message's words name with an @, which the Claude Code panel draws in them as chips: an @ at the
     start or after a space, then a quoted path or a word that does not end in punctuation and looks like a path (it
     has a /, a . or a ~), not a scoped package (@types/node). [{ start, end, path, line }]: where the mention is in
     the words, the path it names without its #L3-5, and the first of those lines. */
  const MENTION_AT = /(^|\s)(@"[^"\n]+"|@\S*[^\s.,;:!?)\]])/g;
  const NOT_MENTIONED = /^(?:types|babel|eslint|typescript-eslint|angular|vue|nestjs|testing-library|tanstack|radix-ui|reduxjs|emotion|mui|swc)\//;
  function userMentions(text) {
    const out = [];
    for (const m of String(text || '').matchAll(MENTION_AT)) {
      const token = m[2];
      const ref = token.startsWith('@"') && token.endsWith('"') ? token.slice(2, -1) : token.slice(1);
      if (!/[/.~]/.test(ref) || NOT_MENTIONED.test(ref) || ref.endsWith(' (agent)') || /^(?:terminal|browser):/.test(ref)) continue;
      const lines = /#L?(\d{1,7})(?:-\d{1,7})?$/.exec(ref);
      const start = m.index + m[1].length;
      out.push({ start, end: start + token.length, path: lines ? ref.slice(0, lines.index) : ref, line: lines ? Number(lines[1]) : 0 });
    }
    return out;
  }
  /* What went with your message that has a card of its own beside the words `text`, as the Claude Code panel shows it:
     a file or the lines of one that the words name with an @ is their chip and has no card; what the editor added by
     itself and the pictures keep theirs. */
  function cardsBesideWords(list, text) {
    const all = Array.isArray(list) ? list : [];
    const said = userMentions(text).map((m) => ({ path: m.path.replace(/\\/g, '/').replace(/\/+$/, ''), line: m.line })).filter((m) => m.path);
    if (!said.length) return all;
    return all.filter((a) => {
      if (!a || (a.kind !== 'file' && a.kind !== 'selection') || a.opened === true) return true;
      const p = String(a.path || '').replace(/\\/g, '/').replace(/\/+$/, '');
      const from = a.kind === 'selection' ? Number(a.startLine) || Number((/:(\d+)(?:-\d+)?$/.exec(String(a.name || '')) || [])[1]) || 0 : 0;
      /* Claude gives a selection that went with a message without its lines: any mention of its file with lines names it. */
      return !p || !said.some((m) => (p === m.path || p.endsWith(`/${m.path}`)) && (a.kind === 'file' ? !m.line : m.line > 0 && (!from || m.line === from)));
    });
  }

  /* The zooms of an image's larger view, 1 being the image's own size, as Codex's own page steps them with its - and +
     buttons: ZOOMS, and the scale `fit` that fits the image to the panel when it opens, never above its own size. */
  const ZOOMS = Object.freeze([0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]);
  function zoomLevels(fit) {
    const f = Number(fit) > 0 ? Math.min(1, Number(fit)) : 0;
    if (!f || ZOOMS.some((z) => Math.abs(z - f) < 1e-3)) return [...ZOOMS];
    return [...ZOOMS, f].sort((a, b) => a - b);
  }
  /* The zoom one step in (dir > 0) or out from `scale` among zoomLevels(fit), no further than the first or last. */
  function zoomStep(scale, dir, fit) {
    const levels = zoomLevels(fit);
    const s = Number(scale) > 0 ? Number(scale) : 1;
    if (dir > 0) return levels.find((z) => z > s + 1e-3) || levels[levels.length - 1];
    return [...levels].reverse().find((z) => z < s - 1e-3) || levels[0];
  }
  /* The name a downloaded image is saved under: its file's name from the path or file: URL the reply gave, else
     image.<type> from its data: URL. */
  const IMAGE_TYPES = Object.freeze({ png: 'png', jpeg: 'jpg', gif: 'gif', webp: 'webp', 'svg+xml': 'svg' });
  function imageFileName(src, dataUrl) {
    let p = String(src || '');
    if (!/^data:/i.test(p)) {
      try { p = decodeURIComponent(p.replace(/^file:\/\//i, '')); } catch (_) { /* as written */ }
      const name = p.replace(/[?#][\s\S]*$/, '').split(/[\\/]/).pop() || '';
      if (/^[^\0<>:"|?*]{1,200}\.(?:png|jpe?g|gif|webp|svg)$/i.test(name)) return name;
    }
    const m = /^data:image\/([\w.+-]+)[;,]/i.exec(String(dataUrl || '') || String(src || ''));
    return `image.${(m && IMAGE_TYPES[m[1].toLowerCase()]) || 'png'}`;
  }

  /* The colour of your own messages ('userColor' { color }) when it is one, else '': a plain CSS colour or a theme colour
     var(--vscode-…), checked as src/ui/chat-panel.js ownColor checks the setting, so nothing else reaches the page's
     styles. */
  function ownColor(value) {
    const v = String(value == null ? '' : value).trim();
    if (/^#[0-9a-fA-F]{3,8}$/.test(v) || /^[a-zA-Z]{3,30}$/.test(v) || /^(rgb|rgba|hsl|hsla)\([0-9.,%\s/deg]+\)$/.test(v)
      || /^var\(--vscode-[a-zA-Z0-9-]+\)$/.test(v)) return v;
    return '';
  }

  /* A path as the panel names a file on a row: its name, then the folder it is in. */
  function pathParts(p) {
    const t = String(p || '').replace(/[\\/]+$/, '');
    const i = Math.max(t.lastIndexOf('/'), t.lastIndexOf('\\'));
    return i < 0 ? { name: t, dir: '' } : { name: t.slice(i + 1), dir: t.slice(0, i) || t.slice(0, 1) };
  }

  /* The command a shell call ran, from its input's `command`, or ''. */
  function commandOf(raw) {
    let v = null;
    try { v = JSON.parse(String(raw || '')); } catch (_) { return ''; }
    return v && typeof v === 'object' && typeof v.command === 'string' ? v.command : '';
  }

  /* A call's input as its row shows it: a command as typed; arguments that are all one-line words as "name: value"
     lines; anything else as its JSON. */
  function inputText(raw) {
    const text = String(raw || '');
    let v;
    try { v = JSON.parse(text); } catch (_) { return text; }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return text;
    if (typeof v.command === 'string') return v.command;
    const entries = Object.entries(v);
    const plain = (x) => x === null || typeof x === 'number' || typeof x === 'boolean' || (typeof x === 'string' && !x.includes('\n'));
    if (!entries.length || !entries.every(([, x]) => plain(x))) return text;
    return entries.map(([k, x]) => `${k}: ${x}`).join('\n');
  }

  /* An item's id once `shift` items have come in before it: item i<n> sits at place n (view-model's indexOf). */
  function shiftedId(id, shift) {
    const m = /^i(\d+)$/.exec(String(id || ''));
    return m && shift > 0 ? `i${Number(m[1]) + shift}` : id;
  }

  /* The row being read: the first of `rows` ({ id, top, bottom }, in the log's order, measured from the log's top)
     that reaches below the log's top, with how far below the top it starts; null when none does. */
  function readingRow(rows) {
    for (const r of Array.isArray(rows) ? rows : []) if (r && r.bottom > 0) return { id: r.id, offset: r.top };
    return null;
  }

  /* What the top of a long conversation's log shows for { busy, error, none }, as Claude Code's panel does: Show older
     messages (`button`), which reads Loading older messages\u2026 while they are read, so that the log does not move;
     once none turned out to be there a line that says so in its place; after a failure the button again, with a line
     under it (its tooltip naming the reason). The older messages are read only when it is pressed. */
  function earlierView(s) {
    const busy = !!(s && s.busy);
    const none = !busy && !!(s && s.none);
    const error = !busy && !none && s && typeof s.error === 'string' ? s.error : '';
    if (busy) return { line: '', quiet: true, button: 'Loading older messages\u2026', reason: '' };
    if (none) return { line: 'Older messages aren\u2019t saved in this session', quiet: true, button: '', reason: '' };
    if (error) return { line: 'Couldn\u2019t load older messages. Try again.', quiet: true, button: 'Show older messages', reason: error };
    return { line: '', quiet: true, button: 'Show older messages', reason: '' };
  }
  /* How much further down the row read goes once the older messages came in, as Claude Code's panel places them: while
     the button was on the screen (`bottom`, its bottom below the log's top, above 0), the rows read are moved down to
     half the screen (`view`) below it, so that some of the older ones show above them; otherwise they stay put. */
  function olderReveal(bottom, view) {
    const b = Number(bottom), v = Number(view);
    return b > 0 && v > 0 ? Math.max(0, v / 2 - b) : 0;
  }

  /* The callbacks Agent Tower's media/plan-bar.js runs on a click. onOpen gets `at.row` when the click was on a row
     named under a waiting one, and onSupervisor posts the same message as the supervisor badge, saying it came from the
     plan bar, whose words for a supervisor Agent Tower does not know of are not those for a message's sender. */
  function planBarCalls(post) {
    return {
      onOpen: (at) => post(at && at.row ? { type: 'planBarOpen', part: 'plan', row: String(at.row) } : { type: 'planBarOpen', part: 'plan' }),
      onAnswer: () => post({ type: 'planBarOpen', part: 'answer' }),
      /* A supervisor's own label (Leads N · Observes M) opens the Supervisor panel at its list, as Claude Code Plus's does. */
      onManaged: () => post({ type: 'planBarOpen', part: 'managed' }),
      onSupervisor: (t) => post({ type: 'openSupervisor', sourceId: t.sourceId, sessionId: t.sessionId, title: t.title, from: 'planBar' }),
      onConversation: (t) => post({ type: 'planBarConversation', sourceId: t.sourceId, sessionId: t.sessionId, title: t.title }),
    };
  }

  /* A notice's words into `el`. One that says what began a turn or what ended in the background (`origin`, which the
     Claude engine gives) has its time in front, as the Claude Code panel dates those rows: the span made for it is
     returned, with `stamp(at)` in it, for the caller to add the delay after it. Other notices are their words alone. */
  function noticeInto(el, item, stamp) {
    const words = String((item && item.text) || '');
    if (!item || !item.origin || !item.at) {
      /* Its inline code (codeSpans) as a reply's: "Update it with `claude update`". */
      const parts = codeSpans(words);
      if (!parts.some((p) => p.code)) { if (el.textContent !== words) el.textContent = words; return null; }
      const d = el.ownerDocument;
      el.textContent = '';
      for (const p of parts) {
        if (!p.code) { el.append(d.createTextNode(p.text)); continue; }
        const c = d.createElement('code');
        c.textContent = p.text;
        el.append(c);
      }
      return null;
    }
    el.textContent = '';
    const doc = el.ownerDocument;
    const span = (cls, t) => { const x = doc.createElement('span'); x.className = cls; x.textContent = t; return x; };
    const time = span('time', stamp(item.at));
    /* A subagent's or a background command's end as the Claude Code panel draws it: what it was, its name quoted, and
       how it ended at the right (view-model taskLineOf). */
    const t = item.task && typeof item.task === 'object' && typeof item.task.name === 'string' ? item.task : null;
    if (t) {
      const line = span('task-line', '');
      line.append(span('task-kind', String(t.kind || '')), span('task-name', `“${t.name}”`), span(`task-end${t.failed ? ' failed' : ''}`, String(t.end || '')));
      el.append(time, line);
      return time;
    }
    el.append(time, span('notice-text', words));
    return time;
  }

  /* A line's words as its inline code and the text around it, [{ text, code }], as the Claude Code panel draws what a
     command of the program's own said ("Set model to `Haiku 4.5`"): a backtick with no closing one stays text. */
  function codeSpans(text) {
    const s = String(text == null ? '' : text);
    const out = [];
    const re = /`([^`\n]+)`/g;
    let at = 0;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      if (m.index > at) out.push({ text: s.slice(at, m.index), code: false });
      out.push({ text: m[1], code: true });
      at = m.index + m[0].length;
    }
    if (at < s.length || !out.length) out.push({ text: s.slice(at), code: false });
    return out;
  }

  /* The head of the box of a Claude Code scheduled prompt in `meta`, as the Claude Code panel draws it: a clock in front
     of the row's `time` and `words`, what fired the prompt, after it. With `words` '' both go. Returns whether they are
     there. */
  function firedHead(meta, time, words) {
    const kids = Array.from(meta.children || []);
    let clock = kids.find((c) => c.classList.contains('wake-clock')) || null;
    let label = kids.find((c) => c.classList.contains('wake-fired')) || null;
    if (!words) {
      if (clock) clock.remove();
      if (label) label.remove();
      return false;
    }
    const doc = meta.ownerDocument;
    if (!clock) {
      clock = doc.createElement('i');
      clock.className = 'codicon codicon-clock wake-clock';
      clock.setAttribute('aria-hidden', 'true');
      time.before(clock);
    }
    if (!label) {
      label = doc.createElement('span');
      label.className = 'wake-fired';
      time.after(label);
    }
    if (label.textContent !== words) label.textContent = words;
    return true;
  }

  /* The name the model button gives model `id` when the model list has none for it: a Claude model by its family and
     version, as the Claude Code panel names it (global.anthropic.claude-opus-5-5[1m] is Opus 5.5), else the id without
     the agent's prefix. */
  function modelLabel(id) {
    const s = String(id || '').replace(/^(claude|codex)\//, '');
    const cap = (w) => w[0].toUpperCase() + w.slice(1).toLowerCase();
    let m = /claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?(?![\d.])/i.exec(s);
    if (m) return `${cap(m[1])} ${m[2]}${m[3] ? `.${m[3]}` : ''}`;
    m = /claude-(\d+)(?:-(\d{1,2}))?-(opus|sonnet|haiku)/i.exec(s);
    if (m) return `${cap(m[3])} ${m[1]}${m[2] ? `.${m[2]}` : ''}`;
    return s;
  }

  /* Field `name` of a call's input as the view model keeps it (view-model inputText: indented JSON, cut short past a
     length with a note on a line of its own): its string, true for `true`, or ''. When the JSON was cut short, what is
     left of a string field, up to the line break the note starts with, which a JSON string never holds. */
  function inputField(input, name) {
    const text = typeof input === 'string' ? input : '';
    try {
      const v = JSON.parse(text);
      return v && typeof v === 'object' && (typeof v[name] === 'string' || v[name] === true) ? v[name] : '';
    } catch (_) { /* cut short */ }
    if (new RegExp(`"${name}":\\s*true\\b`).test(text)) return true;
    const m = new RegExp(`"${name}":\\s*"((?:[^"\\\\\\n]|\\\\.)*)`).exec(text);
    if (!m) return '';
    /* A \u escape the cut went through is left out. */
    const kept = m[1].replace(/\\u[0-9a-fA-F]{0,3}$/, '');
    try { return JSON.parse(`"${kept}"`); } catch (_) { return kept; }
  }

  /* The setting that turns each of a turn's figures after its duration off: the share of the context, the cost, and
     the model with its effort (view-model figuresText writes them in that order). */
  const FIGURE_PARTS = Object.freeze([[/^ctx /, 'contextShare'], [/^cost /, 'cost']]);
  const figurePart = (s) => { const f = FIGURE_PARTS.find(([re]) => re.test(s)); return f ? f[1] : 'modelName'; };

  /* A turn's figures (view-model figuresText) into `el`: the duration, when the text begins with it, in a span of its
     own, so that agentTower.chat.replyDuration can hide it (chat.css); `only-dur` when nothing follows it. Each other
     figure is a span of its own, and those whose setting `off` names are left out, so that no separator is left over. */
  function figuresInto(el, item, off = []) {
    const text = String((item && item.text) || '');
    el.textContent = '';
    el.classList.remove('only-dur');
    /* Whether the text begins with the turn's duration: the figures say (view-model.js showsDuration), else a second or more. */
    const lead = item && (typeof item.showsDuration === 'boolean' ? item.showsDuration : item.durationMs >= 1000);
    const m = lead ? /^([^\u00b7]+?)( \u00b7 |$)/.exec(text) : null;
    const doc = el.ownerDocument;
    const rest = m ? text.slice(m[0].length) : text;
    const parts = rest ? rest.split(' \u00b7 ').filter((p) => !off.includes(figurePart(p))) : [];
    if (m) {
      const dur = doc.createElement('span');
      dur.className = 'dur';
      dur.textContent = m[1];
      el.appendChild(dur);
      if (!parts.length) { el.classList.add('only-dur'); return; }
      const sep = doc.createElement('span');
      sep.className = 'dur-sep';
      sep.textContent = ' \u00b7 ';
      el.appendChild(sep);
    }
    parts.forEach((p, i) => {
      if (i) { const sep = doc.createElement('span'); sep.className = 'fig-sep'; sep.textContent = ' \u00b7 '; el.appendChild(sep); }
      const s = doc.createElement('span');
      s.className = `fig ${figurePart(p)}`;
      s.textContent = p;
      el.appendChild(s);
    });
  }

  /* A compaction's summary as the Claude Code panel's new look shows it: without the sentence the program puts before
     it, the tools it lists there and the "Summary:" line, nor the closing paragraphs that tell the model to go on; the
     whole text when nothing else would be left. */
  const COMPACT_LEAD = 'This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.';
  const TOOL_NAME = '[\\w.:-]{1,256}';
  const COMPACT_HEAD = new RegExp(`^${COMPACT_LEAD.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\n\n(?:<system-reminder>\n<tools-used-before-summary>`
    + `(?:${TOOL_NAME}(?:, ${TOOL_NAME})*)?</tools-used-before-summary>\n</system-reminder>\n)?(?:Summary:\n)?`);
  const COMPACT_TAILS = Object.freeze([
    '\n\nThe messages after this summary are the most recent messages from before compaction, kept verbatim. The summary was written without seeing them, so something it says has not happened yet may already have happened in them.',
    '\nContinue the conversation from where it left off without asking the user any further questions. Resume directly \u2014 do not acknowledge the summary, do not recap what was happening, do not preface with "I\'ll continue" or similar. Pick up the last task as if the break never happened.',
  ]);
  function compactShown(summary) {
    const text = String(summary || '');
    const cut = COMPACT_TAILS.reduce((t, tail) => (t.endsWith(tail) ? t.slice(0, -tail.length) : t), text.replace(COMPACT_HEAD, ''));
    return cut.trim() ? cut : text;
  }

  /* The first words of a warning line, which the Claude Code panel's new look sets in strong type: up to the first
     ":", ";", "," or "." that ends a clause, " · ", " because " or the line's end, at most 64 characters, or
     "Couldn't <verb>" before a quote. */
  const WARNING_LEAD = /^(?:Couldn't \w+(?= ")|[^"\u201c\n]{1,64}?(?=[:;,.](?:\s|$)|[\uff1a\uff0c\u3002]| \u00b7| because |\s*$|\r?\n))/;
  const warningLead = (text) => (WARNING_LEAD.exec(String(text || '')) || [''])[0];

  /* A text's control and format characters made visible, as the Claude Code panel shows a finding's words: a new line
     and a tab kept, Esc as ␛, the other C0 controls as their pictures, DEL as ␡, and the rest as \u{XX}; emoji with their
     joiners and variation selectors left whole. */
  const HIDDEN_CHARS = /(^\u{1F3F4}\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}$|\p{Extended_Pictographic}(?:\uFE0E|[\uFE0F\u{1F3FB}-\u{1F3FF}]?(?:\u200D(?=\p{Extended_Pictographic}))?)|^[#*0-9]\uFE0F(?=\u20E3$))|[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/gu;
  function visibleChars(text) {
    const t = String(text);
    if (!/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u.test(t)) return t;
    const swap = (part) => part.replace(HIDDEN_CHARS, (m, kept) => {
      if (kept !== undefined || m === '\n' || m === '\t') return m;
      const c = m.codePointAt(0) || 0;
      if (c === 27) return '\u241B';
      if (c < 32) return String.fromCodePoint(9216 + c);
      if (c === 127) return '\u2421';
      return `\\u{${c.toString(16).toUpperCase()}}`;
    });
    if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return swap(t);
    let out = '';
    for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(t)) out += swap(segment);
    return out;
  }
  /* The findings of a ReportFindings call's input as the Claude Code panel reads them, or null for an input it does not
     read: at most 32 findings, each with a file of 1 to 200 characters, a summary and a failure scenario that are text,
     and, if at all, a line that is a number, a short summary that is text, a category of at most 40 characters and one
     of the panel's severities, verdicts and outcomes. */
  const REVIEW_SEVERITIES = Object.freeze(['important', 'pre_existing', 'nit']);
  const REVIEW_VERDICTS = Object.freeze(['CONFIRMED', 'PLAUSIBLE']);
  const REVIEW_OUTCOMES = Object.freeze(['fixed', 'skipped', 'no_change_needed']);
  const FINDINGS_MAX = 32;
  function readFindings(input) {
    let v = null;
    try { v = typeof input === 'string' ? JSON.parse(input) : input; } catch (_) { return null; }
    if (!v || typeof v !== 'object' || Array.isArray(v) || !Array.isArray(v.findings) || v.findings.length > FINDINGS_MAX) return null;
    if (v.level !== undefined && typeof v.level !== 'string') return null;
    const text = (x) => typeof x === 'string';
    const maybe = (x, ok) => x === undefined || ok(x);
    const read = (f) => !!f && typeof f === 'object' && !Array.isArray(f) && text(f.file) && f.file.length >= 1 && f.file.length <= 200
      && text(f.summary) && text(f.failure_scenario) && maybe(f.line, (x) => typeof x === 'number' && !Number.isNaN(x))
      && maybe(f.short_summary, text) && maybe(f.category, (x) => text(x) && x.length <= 40)
      && maybe(f.severity, (x) => REVIEW_SEVERITIES.includes(x)) && maybe(f.verdict, (x) => REVIEW_VERDICTS.includes(x))
      && maybe(f.outcome, (x) => REVIEW_OUTCOMES.includes(x));
    return v.findings.every(read) ? v.findings : null;
  }
  /* What the program answers a ReportFindings call of `n` findings with. */
  const reviewResult = (n) => `${n || 'No'} ${n === 1 ? 'finding' : 'findings'} reported.`;
  /* The words a finding's severity is shown with on the Claude Code panel's card: an important one has none. */
  const SEVERITY_WORDS = Object.freeze({ pre_existing: 'Pre-existing', nit: 'Nit', ungraded: 'Ungraded' });
  /* A category the card names in place of the severity's words, and does not write before the summary. */
  const categoryKind = (c) => (/secur|^(?:auth|(?:sql-)?injection|xss|[cs]srf)$/i.test(c || '') ? 'Security' : /review.?md/i.test(c || '') ? 'REVIEW.md' : '');
  /* A category as the card writes it before the summary: its words apart and lower case, the first letter a capital. */
  function categoryWords(c) {
    const s = visibleChars(c);
    const w = s.split(/[_-]/.test(s) ? /[_-]+/ : /(?<=[a-z\d])(?=[A-Z])|(?<=[A-Z]{2})(?=[A-Z][a-z]{2})/).filter(Boolean)
      .map((t) => (/.[A-Z]/.test(t) ? t : t.toLowerCase())).join(' ') || s;
    return w.charAt(0).toUpperCase() + w.slice(1);
  }
  /* The findings shown before the rest fold: at least this many, and every important one not yet dealt with. */
  const FINDINGS_SHOWN = 3;
  /* A path the card links when it is in the conversation's folder: relative to it (inFolder makes one under it so), or
     null for one outside it or a page with no folder. */
  function findingPath(file, inFolder, hasFolder) {
    if (!hasFolder) return null;
    const abs = /^(?:\/|\\\\|[A-Za-z]:[\\/])/;
    const rel = abs.test(file) && typeof inFolder === 'function' ? inFolder(file) : file;
    return abs.test(rel) || /^\.\.(?:[\\/]|$)/.test(rel) ? null : rel;
  }
  /* The path a finding's link opens, `inside` the conversation's folder: for a Windows file with forward slashes, as the
     Claude Code panel links it. */
  function linkPath(file, inside) {
    return /^(?:[A-Za-z]:[\\/]|[\\/]{2})/.test(file) ? inside.replace(/\\/g, '/') : inside;
  }
  /* A ReportFindings call's findings as the Claude Code panel's card draws them (findingsInto): { label, findings,
     output }. `label` is what the row says at its right, "2 findings", or "No findings". Each finding has its number,
     its place ("name:line"), the path it opens (`path`, '' for none), the folder after the name, its severity
     ({ word, also, kind } or null: `kind` is what colours its dot, 'important' for a security finding, 'fixed' or
     'no_change_needed' for one dealt with, else ''), the summary with its category (`said`), the failure scenario and
     the fix the summary ends with ({ label, text } or null), and whether it is past the ones shown (`folded`) or its
     failure scenario folds (`scenarioFolds`: all but an important one not yet dealt with). `more` is the words of the
     button that unfolds them; `output` whether the call's result is not the program's answer for them, and shows
     under them. */
  function findingsView(findings, result, inFolder, hasFolder) {
    const open = (f) => f.outcome === undefined || f.outcome === 'skipped';
    const urgent = (f) => f.severity === 'important' && open(f);
    let last = -1;
    findings.forEach((f, i) => { if (urgent(f)) last = i; });
    const keep = Math.max(FINDINGS_SHOWN, last + 1);
    const shown = findings.length - keep > 1 ? keep : findings.length;
    const rows = findings.map((f, i) => {
      const file = visibleChars(f.file);
      const inside = file === f.file ? findingPath(file, inFolder, hasFolder) : null;
      const { name, dir } = pathParts(inside != null ? inside : file);
      const line = Number.isSafeInteger(f.line) && f.line > 0 ? f.line : 0;
      const kind = categoryKind(f.category);
      const graded = [kind, f.severity === 'important' ? '' : SEVERITY_WORDS[f.severity || 'ungraded']].filter(Boolean).join(' · ');
      const words = open(f) ? [graded, f.outcome === 'skipped' ? 'Skipped' : '', f.verdict === 'PLAUSIBLE' ? 'Plausible' : ''].filter(Boolean)
        : [f.outcome === 'fixed' ? 'Fixed' : 'No change needed'];
      const masked = f.summary.replace(/`([^`\n]+)`/g, (s) => '`'.repeat(s.length));
      const at = masked.search(/\sFix: /);
      const category = f.category && !(open(f) && kind) ? `${categoryWords(f.category)}:` : '';
      return {
        number: i + 1, place: `${name || file}${line ? `:${line}` : ''}`, path: inside != null && name ? linkPath(file, inside) : '', line,
        folder: name && dir ? dir : '',
        severity: words.length ? { word: words[0], also: words.slice(1).map((w) => w.toLowerCase()), kind: open(f) ? (graded === 'Security' ? 'important' : '') : f.outcome } : null,
        said: { label: category, text: at < 0 ? f.summary : f.summary.slice(0, at) },
        scenario: f.failure_scenario.trim() ? { label: 'Failure scenario:', text: f.failure_scenario } : null,
        scenarioFolds: !urgent(f),
        fix: at >= 0 ? { label: 'Fix:', text: f.summary.slice(at).replace(/\sFix: /, '') } : null,
        folded: i >= shown,
      };
    });
    const n = findings.length;
    return {
      label: n ? `${n} ${n === 1 ? 'finding' : 'findings'}` : 'No findings',
      findings: rows,
      more: shown < n ? `${n - shown} more findings` : 'Show more',
      output: String(result == null ? '' : result).trim() !== reviewResult(n),
    };
  }
  /* A ReportFindings card's findings (findingsView) into `box`: an item each, its number, its place (a link to the
     file at its line where it has a path), the folder after it and the severity at the right, then its words, each
     paragraph's label first; the parts that fold are marked `finding-folded`. When there are any, a line under the
     list has the button that unfolds them and Open in editor, and `box` is marked `folds`. Returns that button, or
     null. */
  function findingsInto(box, view) {
    const doc = box.ownerDocument;
    const node = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
    const words = (part, folded) => {
      const p = node('p', folded ? 'finding-text finding-folded' : 'finding-text');
      if (part.label) p.append(node('span', 'finding-label', part.label), doc.createTextNode(' '));
      const b = node('bdi');
      for (const s of codeSpans(visibleChars(part.text.trim()))) b.append(s.code ? node('code', '', s.text) : doc.createTextNode(s.text));
      p.append(b);
      return p;
    };
    const list = node('ol', 'findings');
    list.setAttribute('role', 'list');
    list.dataset.digits = String(String(view.findings.length).length);
    let folds = false;
    for (const f of view.findings) {
      const item = node('li', f.folded ? 'finding-folded' : '');
      const head = node('p', 'finding-head');
      const place = node('span', 'finding-place');
      if (f.path) {
        const a = node('a', 'file-link', f.place);
        a.setAttribute('href', '#');
        a.dataset.path = f.path;
        if (f.line) a.dataset.line = String(f.line);
        place.append(a);
      } else place.append(doc.createTextNode(f.place));
      if (f.folder) place.append(doc.createTextNode(' '), node('span', 'finding-folder', f.folder));
      head.append(node('span', 'finding-number', `${f.number} `), place);
      if (f.severity) {
        const s = node('span', 'finding-severity', f.severity.word);
        s.dataset.kind = f.severity.kind;
        if (f.severity.also.length) s.append(node('span', 'finding-label', f.severity.also.map((w) => ` \u00b7\u00a0${w}`).join('')));
        head.append(s);
      }
      item.append(head, words(f.said, false));
      if (f.scenario) item.append(words(f.scenario, f.scenarioFolds));
      if (f.fix) item.append(words(f.fix, false));
      folds = folds || f.folded || (!!f.scenario && f.scenarioFolds);
      list.append(item);
    }
    box.textContent = '';
    box.append(list);
    box.classList.toggle('folds', folds);
    if (!folds) return null;
    const foot = node('div', 'findings-foot');
    const more = node('button', 'findings-more');
    more.type = 'button';
    more.dataset.more = view.more;
    const open = node('button', 'findings-open', 'Open in editor');
    open.type = 'button';
    foot.append(more, open);
    box.append(foot);
    return more;
  }
  /* A card's findings folded or unfolded: the button says what is folded ("Show more", "2 more findings"), or Show less,
     with an arrow that points the way it goes. */
  function foldFindings(box, more, unfolded) {
    box.classList.toggle('unfolded', !!unfolded);
    if (!more) return;
    const doc = box.ownerDocument;
    const arrow = doc.createElement('i');
    arrow.className = `codicon codicon-chevron-${unfolded ? 'up' : 'down'}`;
    arrow.setAttribute('aria-hidden', 'true');
    more.textContent = '';
    more.append(doc.createTextNode(unfolded ? 'Show less' : more.dataset.more), arrow);
    more.setAttribute('aria-expanded', unfolded ? 'true' : 'false');
  }
  /* The tokens Claude Code estimates a thinking block has used, as its panel writes them: the number below 1000, then
     1.2k; "thinking" alone before the first estimate. */
  function thinkingWords(n) {
    if (!Number.isInteger(n) || n <= 0) return 'thinking';
    return `thinking · ${n < 1000 ? n : `${(Math.round(n / 100) / 10).toFixed(1).replace(/\.0$/, '')}k`} tokens`;
  }

  /* A Claude Code ReportFindings call's row as the Claude Code panel draws it: { head, view }, the head "Report
     findings" and `view` its findings (findingsView) once the call is done with an input the panel reads (readFindings),
     else null; null for another call. `inFolder` and `hasFolder` say which files are the conversation's (findingPath). */
  function codeReview(item, inFolder, hasFolder) {
    const it = item && typeof item === 'object' ? item : {};
    if (it.name !== 'ReportFindings') return null;
    const head = { name: 'Report findings', summary: '' };
    const findings = it.state === 'done' ? readFindings(it.input) : null;
    return { head, view: findings ? findingsView(findings, it.result, inFolder, hasFolder) : null };
  }
  /* A web fetch's address as the link its row makes of it, as the Claude Code panel does: an http or https URL as it was
     given, '' for anything else. */
  function webAddress(url) {
    const s = typeof url === 'string' ? url : '';
    try { const u = new URL(s); return u.protocol === 'http:' || u.protocol === 'https:' ? s : ''; } catch (_) { return ''; }
  }

  /* The words a code block's copy button puts on the clipboard, so that a line pasted into a terminal is not run there
     and then. On Codex's page without the line break that ends its last line, as Codex's own page takes a block's code;
     on the others as the Claude Code panel copies a block, without the line breaks and spaces at its end, but a diff or a
     patch, known by its language or by its first lines, whole. `className` is the class of the block's <code>, `agent`
     the page's. */
  function codeCopyText(text, className, agent) {
    const t = text == null ? '' : String(text);
    if (agent === 'Codex') return t.replace(/\n$/, '');
    if (/\blanguage-(?:diff|patch)\b/i.test(String(className || ''))) return t;
    if (/^(?:diff --git |(?:(?:Index:|diff) [^<\n]*\n|=+\n)*--- .*\n\+\+\+ )/.test(t)) return t;
    return t.trimEnd();
  }

  /* The image file a Claude Code page takes the address `raw` of a reply's image for, as the Claude Code panel reads one:
     it ends in an image's extension and, decoded, is itself, with no colon, backslash or control character and not
     starting with two slashes; else ''. */
  function claudeImageFile(raw) {
    const s = String(raw || '');
    if (!/\.(?:png|jpe?g|gif|webp|bmp|ico|avif|svg)$/i.test(s) || /[?#%]/.test(s)) return '';
    if (/[:\\\x00-\x1f\x7f-\x9f\s]/.test(s) || s.startsWith('//')) return '';
    return s;
  }

  /* How a reply shows an image it names by an address the page does not read, a web address or a relative path, on the
     page of `agent`: { text, title, file, link }. One at a web address is a link that opens it in the browser, its hover
     saying why, in OpenCode Agent Plus's words. On a Claude Code page, as the panel's new look draws one: an image file
     (claudeImageFile) is a link that opens it in the editor (`file`), named "[Image: <its words or its file's name>]"
     with no hover; any other is no link, "[Image: <its words>]" or "[Image]", its hover what was blocked. On another
     page one at a path is a link that opens the file, by its words, its path the hover, as OpenCode Agent Plus has it,
     and one at another scheme the same but opening nothing. */
  function imageLink(raw, alt, agent) {
    const src = String(raw || '');
    const words = String(alt || '');
    if (webAddress(src)) return { text: words || src, title: WEB_IMAGE_TIP, file: false, link: true };
    if (agent === 'Claude Code') {
      const file = claudeImageFile(src);
      if (file) return { text: `[Image: ${words || file.split('/').pop()}]`, title: '', file: true, link: true };
      return { text: words ? `[Image: ${words}]` : '[Image]', title: `Image blocked: ${src || 'unknown'}`, file: false, link: false };
    }
    return { text: words || src, title: src, file: !!linkFile(src), link: true };
  }

  /* A turn's error as the Claude Code panel's new look draws a failed reply: { head, rest }, `head` the words it colours
     as the error ("API Error", "API Error: 529", or the words before the first ": " or ". "), `rest` the words after
     them; no head for words that start otherwise. */
  const ERROR_HEAD = /^(?:API Error(?:: \d{3})?(?=\s|$)|[A-Za-z][^*`[\]<>\\~$|\n]{0,120}?[A-Za-z\d)](?= ·|[:.]\s|\.?$))/;
  function errorHead(text) {
    const s = String(text == null ? '' : text);
    const m = ERROR_HEAD.exec(s);
    return m ? { head: m[0], rest: s.slice(m[0].length) } : { head: '', rest: s };
  }
  /* The ways on from a failed turn under its error, as the Claude Code panel's new look offers them, by the error's kind
     (its notice's `cause`, view-model endTurn): 'model' for Switch model, when the model asked for is not one the
     provider serves; 'again' for Try again, when the provider failed in a way that may pass (its server busy or not
     answering). None for an error the user has to change something else for. */
  const MODEL_GONE = /model identifier is invalid|\bmodel\b[^.\n]*\bnot (?:found|available|supported|exist)|\b(?:invalid|unknown) model\b|model_not_found/i;
  function errorWays(item) {
    const it = item && typeof item === 'object' ? item : {};
    const words = String(it.text || '');
    if (it.cause === 'modelNotEnabled' || ((it.cause === 'badRequest' || it.cause === 'unavailable') && MODEL_GONE.test(words))) return ['model'];
    if (it.cause === 'unavailable' || it.errorKind === 'serverBusy') return ['again'];
    return [];
  }
  /* The words of the box over the log once the agent's program quit while a turn ran (the head's `exited`), as the
     Claude Code panel's new look writes them: { title, next, fold, help, output? }, `fold` naming the signal or exit code when
     known. `help` is the link after Show logs on a Claude Code page, to Claude Code's troubleshooting page as that panel
     links it there; null on an OpenCode page, which has no such page. */
  const CLAUDE_TROUBLESHOOTING = 'https://code.claude.com/docs/en/vs-code#troubleshooting';
  function exitWords(agent, exited) {
    const by = exited && typeof exited.by === 'string' ? exited.by : '';
    const help = agent === 'Claude Code' ? { words: 'Troubleshooting', href: CLAUDE_TROUBLESHOOTING } : null;
    /* A program that ended with exit code 1 having written words to its error output (the head's `failed`) is an
       ordinary error there: the panel's words for the exit, and under them, always open, `output`, that output. */
    if (exited && exited.failed === true) return { title: `Error: ${agent || 'The agent'} process exited with code 1.`, next: '', fold: '', output: String(exited.output || ''), help };
    return { title: `${agent || 'The agent'} stopped unexpectedly.`, next: 'Send a message to continue this session.', fold: by ? `Details · ${by}` : 'Details', help };
  }

  /* The hover text of Stop on a claude -p worker's card, by `os`, the system of the extension host that stops it
     (caps.hostOs, its process.platform): on Windows the worker's process is ended with what it started by taskkill once
     its creation time matches the start its session record gives (src/engines/claude/win-stop.js); elsewhere it gets
     SIGTERM once its session record still gives the same session (src/engines/claude/stop.js). */
  function workerStopTip(os) {
    return os === 'win32' ? 'Ends it and what it started with taskkill /T /F, once its creation time shows it is still the process its session record names.'
      : 'Sends SIGTERM to it and to what it started, once its session record shows it is still the same session.';
  }

  return { figuresInto, noticeInto, firedHead, senderName, highlightCode, openFence, markdownHtml, pacer, pathRefs, fileTurn, codePathRef, focusHidden, focusLines, sideChanged, pinIndex, pinPlace, supervisorParts, badgeLanguage, planLanguage, planBarCalls, conversationChanges, touchedBy, senderWords, SENDER_COLORS, requestLines, requestReason, opensDiff, artifactLink, searchHits, HITS_SHOWN, askedQuestion, askedBoxes, allowLabel, grantPlaces, firstPlace, stepPlace, PLACE_TIPS, denyWords, denyKey, DENY_MAX, questionAsking, foldedRequests, childEnded, keptSteps, childLastShown, foldLines, folds, inTextField, keysAnswer, stepKey, TYPING_MS, boundedCache, dragKinds, uriPath, linkFile, keepTakenLinks, dropPaths, HIGHLIGHT_MAX, FOLDS_KEPT, isShell, exitCode, exitLess, headFold, HEAD_SHOWN, imageShrunk, toolClock, changesSpot, attachmentCard, userMentions, cardsBesideWords, conversationMarkdown, copyMenuRows, zoomStep, zoomLevels, ZOOMS, imageFileName, ownColor, pathParts, inputText, declineOf, shiftedId, readingRow, earlierView, olderReveal, figurePart, modelLabel, commandOf, workingVerb, turnWorked, workedWords, verbSlot, menuContext, quoteText, planFeedback, outcomeOf, codeSpans, inputField, thoughtsKey, thoughtsOpen, thoughtLabel, remarkShape, bareOver, ctxAskLine, ctxAsksOnOpen, WEB_IMAGE_TIP, lastMessage, relayLanguage, relayWords, speakerTag, speakerTip, speakerInitial, partCut, takesSuggestion, focusArg, turnMessage, compactShown, warningLead, visibleChars, reviewResult, codeReview, thinkingWords, planFeedbackParts, linkOpens, planRowTitle, PLAN_ROW_MAX, codexMarkdown, errorHead, errorWays, exitWords, codeLines, enterAnswers, conversationHref, takeConversationLinks, remarkPicks, readFindings, findingsView, findingsInto, foldFindings, findingPath, webAddress, codeCopyText, imageLink, workerStopTip, inSlices, messageGate, lastReplies, replyRooms, againWords, AGAIN_WORDS, latestFailure, claudeImageFile, artifactWord };
}));

(function () {
  /* A page without the log is not a chat page: the plan's tab (media/plan-preview.js) loads this file for ChatPage. */
  if (typeof document === 'object' && document && !document.getElementById('log')) return;
  /* The page's inline script may already hold the VS Code API, which a page can acquire only once
     (src/ui/page-rebuild.js). */
  const shared = typeof window === 'object' && window && typeof window.ChatVsCodeApi === 'function' ? window.ChatVsCodeApi : null;
  if (!shared && typeof acquireVsCodeApi !== 'function') return;
  const api = shared ? shared() : acquireVsCodeApi();
  const C = window.ChatComposer;
  const P = window.ChatPage;
  const O = window.ChatOwn;
  const A = window.ChatAsks;
  const R = window.ChatRing;
  const X = window.ChatExtras;
  /* The lists and fenced code of a message you typed (claude-user-marks.js, userWords). */
  const UM = window.ClaudeUserMarks || null;
  const T = window.ChatTurn;
  const PN = window.ChatPlanNotes;
  const HL = window.hljs && typeof window.hljs.highlight === 'function' ? window.hljs : null;
  /* The coloured HTML of the latest code blocks, since a reply that is still streaming is drawn again as it grows; the
     block it is still writing stays plain until it is closed (drawEntry). */
  const codeCache = P.boundedCache(120, 4e6, (html) => html.length);
  /* On a Claude Code or OpenCode page, what colours a code block in the kinds and colours of a change's lines (set
     with CD). */
  let blockKinds = null;
  function codeHtml(str, lang) {
    if (!HL || !lang) return '';
    const key = `${lang}\n${str}`;
    let html = codeCache.get(key);
    if (html === undefined) {
      html = blockKinds ? blockKinds(str, lang) : P.highlightCode(HL, str, lang);
      codeCache.set(key, html);
    }
    return html;
  }
  /* A single line break in a reply is a line break on every agent's page, as the Claude Code panel draws one. */
  const md = typeof window.markdownit === 'function'
    ? window.markdownit({ html: false, linkify: true, breaks: true, highlight: codeHtml })
    : null;
  /* markdown-it drops file: addresses; an image link may name a local file by one. Scripts stay out; an SVG drawn as an
     image runs none. */
  if (md) md.validateLink = (url) => !/^\s*(javascript|vbscript):/i.test(url) && (!/^\s*data:/i.test(url) || /^\s*data:image\/(gif|png|jpeg|webp|svg\+xml)[;,]/i.test(url));
  /* An image is drawn without a src the page's policy would refuse: one at a web address is a link named by its words
     or its address, and a local one keeps its address in data-src until the extension has read it (placeImages). A
     data: image is drawn as it is. */
  if (md) {
    const drawImageToken = md.renderer.rules.image;
    /* A web address's image is a link to it, and its hover says why, in OpenCode Agent Plus's words. */
    const webTip = md.utils.escapeHtml(P.WEB_IMAGE_TIP);
    md.renderer.rules.image = (tokens, idx, options, env, self) => {
      const t = tokens[idx];
      const src = t.attrGet('src') || '';
      if (/^data:image\//i.test(src)) return drawImageToken(tokens, idx, options, env, self);
      const alt = self.renderInlineAsText(t.children || [], options, env);
      const esc = md.utils.escapeHtml;
      if (/^https?:\/\//i.test(src)) return `<a class="image-link" href="${esc(src)}" title="${webTip}">${esc(alt || src)}</a>`;
      return `<img data-src="${esc(src)}" alt="${esc(alt)}">`;
    };
  }
  const KIT = window.agentTowerKit || null;

  const $ = (id) => document.getElementById(id);
  const log = $('log');
  const input = $('input');
  const form = $('composer');
  const bottom = $('bottom');
  const dock = $('dock');
  const stopBtn = $('stop');
  const sendBtn = $('send');
  const statusEl = $('status');
  const queuedEl = $('queued');
  const menuEl = $('menu');
  const attachEl = $('attachments');
  const noteEl = $('note');
  const selBtn = $('addSelection');
  const ctxPill = $('ctxPill');
  const ctxDrop = $('ctxDrop');
  const dropCover = $('dropCover');
  const attachBtn = $('attach');
  const attachFile = $('attachFile');
  const slashBtn = $('slashBtn');
  const modelSel = $('model');
  const infoBtn = $('infoBtn');
  const infoBox = $('infoBox');
  const bgEl = $('background');
  const bgSum = bgEl.querySelector('summary');
  const bgList = bgEl.querySelector('.bg-list');
  const soundBtn = $('sound');
  const navBtn = $('navBtn');
  const subBtn = $('subBtn');
  const subMenu = $('subMenu');
  const rail = $('rail');
  const outlineEl = $('outline');
  const outlineList = outlineEl.querySelector('.outline-list');
  const outlineFilter = outlineEl.querySelector('.outline-filter');
  /* The header of a Claude Code or OpenCode page, or of a Codex page in a tab (chat-panel.js), or null. */
  const pageHead = $('pageHead');
  const headTitle = pageHead ? pageHead.querySelector('.page-title') : null;
  const headMarks = $('headMarks');
  const headHistory = $('headHistory');
  /* The settings shown next to the model, by the id the conversation's options() gives them. */
  const optionSels = { mode: $('mode'), effort: $('effort'), channel: $('channel') };
  /* Codex's Plan and IDE context toggles beside the model, and its question once a plan is proposed. */
  const planBtn = $('planToggle');
  const ideBtn = $('ideCtx');
  const implementBox = $('implementAsk');
  /* The IDE context toggle's state from the host ('ideContext'). */
  let ideState = { shown: false, on: true };
  const ring = $('ring');
  const ringFill = ring.querySelector('.fill');
  const RING = 2 * Math.PI * 6;
  /* The fill's round caps reach half its 2.5px stroke past each end of the dash. */
  const RING_CAPS = 2.5;
  /* The least share a ring that has anything in use draws, in hundredths of its circle, as the Claude Code panel's new
     look draws its ring. */
  const RING_LEAST = 6;
  const MAX_IMAGES = 8;
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  /* The agent's name, which the host writes on the page's body. */
  const AGENT = document.body.dataset.agent || 'OpenCode';
  /* The messages sent while a turn runs wait at the end of the log, under its last row, as the Claude Code panel keeps
     them at the end of its transcript, on every agent's page. The working line goes there too, right after the rows and
     over the queue, where the Claude Code panel's new look has its spinner row. The line says nothing to a screen
     reader as it ticks, as it said nothing in the bottom bar. */
  function keepQueuedLast() {
    if (log.lastElementChild !== queuedEl || queuedEl.previousElementSibling !== statusEl) log.append(statusEl, queuedEl);
  }
  statusEl.setAttribute('aria-live', 'off');
  keepQueuedLast();
  /* The empty page's mark and hint go once the log has a row (chat.css #welcome.log-has-rows): the working line does not
     count, nor the queue while it is empty, as :empty has it (no element and no text). Only the log's and the queue's
     own children are watched. On a Claude Code page requests that wait for their answer do not count either while the
     log holds nothing else, as the Claude Code panel keeps its requests out of its messages (claude-command-cap.js
     asksOnly): the empty page stays over them, down to the first one's top (paintAsksRoom), and goes once one is
     answered and stays as a row, which the page watches too (watchRows). */
  const welcomeEl = $('welcome');
  /* After the first message sent from a Claude Code page, the line under its wordmark is one of the panel's tips. */
  const TIPS = AGENT === 'Claude Code' ? window.ClaudeEmptyTips || null : null;
  const tipStore = (() => { try { return window.localStorage; } catch (_) { return null; } })();
  if (TIPS) TIPS.paint({ doc: document, store: tipStore, agent: AGENT, mac: /^Mac/.test(navigator.platform || '') });
  const blank = (e) => ![...e.childNodes].some((c) => c.nodeType === 1 || (c.nodeType === 3 && c.data.length > 0));
  const ASKS_CAP = AGENT === 'Claude Code' ? window.ClaudeCommandCap || null : null;
  function paintWelcome() {
    if (!welcomeEl) return;
    let rows = false;
    for (let n = log.firstElementChild; n && !rows; n = n.nextElementSibling) rows = n !== statusEl && !(n === queuedEl && blank(n));
    asksNow = rows && !!ASKS_CAP && ASKS_CAP.asksOnly(log);
    if (asksNow) rows = false;
    if (welcomeEl.classList.contains('log-has-rows') !== rows) welcomeEl.classList.toggle('log-has-rows', rows);
    paintLogStop();
    paintAsksRoom();
    watchAsks();
  }
  /* The log is a stop of Tab only while the conversation has a row, on a Claude Code or OpenCode page: the Claude Code
     panel draws its list of messages once the conversation has one, so that on its empty page Tab goes from the head
     on to the message box. Codex's page keeps it a stop throughout. */
  function paintLogStop() {
    const stop = AGENT === 'Codex' || !welcomeEl || welcomeEl.classList.contains('log-has-rows') ? 0 : -1;
    if (log.tabIndex !== stop) log.tabIndex = stop;
  }
  /* The empty page over requests alone ends at the first one's top (`--asks-h`, its distance from the foot of the log's
     part of the page, which the empty page is placed in), as the Claude Code panel's empty page ends where its message
     box's stack, with the request at its top, begins. Drawn again as a card's height or the log's changes. */
  let asksNow = false;
  function paintAsksRoom() {
    const top = asksNow ? ASKS_CAP.asksTop(log) : null;
    const mid = $('middle');
    const room = top === null || !mid ? null : `${Math.max(0, Math.round(mid.getBoundingClientRect().bottom - top))}px`;
    if (welcomeEl.classList.contains('asks-room') !== (room !== null)) welcomeEl.classList.toggle('asks-room', room !== null);
    if (room !== null && welcomeEl.style.getPropertyValue('--asks-h') !== room) welcomeEl.style.setProperty('--asks-h', room);
  }
  let asksSized = null;
  const sizedAsks = new Set();
  function watchAsks() {
    if (!asksNow || typeof ResizeObserver !== 'function') {
      if (asksSized) { asksSized.disconnect(); asksSized = null; sizedAsks.clear(); }
      return;
    }
    if (!asksSized) { asksSized = new ResizeObserver(paintAsksRoom); asksSized.observe(log); }
    for (const e of Array.from(log.children)) {
      if (!sizedAsks.has(e) && (e.classList.contains('permission') || e.classList.contains('question'))) { sizedAsks.add(e); asksSized.observe(e); }
    }
  }
  if (welcomeEl && typeof MutationObserver === 'function') {
    if (ASKS_CAP) ASKS_CAP.watchRows(document, paintWelcome);
    else {
      const rowsWatch = new MutationObserver(paintWelcome);
      rowsWatch.observe(log, { childList: true });
      if (queuedEl) rowsWatch.observe(queuedEl, { childList: true });
    }
  }
  paintWelcome();
  /* Claude Code's panel's second answer when the request names nothing it grants; an OpenCode request's always. */
  const CLAUDE_ALWAYS = "Yes, and don't ask again";
  const BASE_PLACEHOLDER = `Ask ${AGENT}…`;
  /* Tool and permission rows show paths under the conversation's folder relative to it; the hover shows them in full.
     A Windows folder, a drive's or a share's, is found as the Claude Code panel compares a Windows path: whatever the
     case of its names and with either slash between them; what follows it stays as written. */
  const CWDS = (document.body.dataset.cwd || '').split('\n').map((d) => d.replace(/[\\/]+$/, '')).filter(Boolean);
  const winFolder = (d) => /^(?:[A-Za-z]:(?:[\\/]|$)|[\\/]{2}[^\\/])/.test(d);
  const posixCwds = CWDS.filter((d) => !winFolder(d));
  const winCwds = CWDS.filter(winFolder);
  const folderRe = posixCwds.length ? new RegExp(`(^|[\\s'"(=])(?:${posixCwds.map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})[\\\\/]`, 'g') : null;
  const winRe = winCwds.length ? new RegExp(`(^|[\\s'"(=])(?:${winCwds.map((d) => [...d].map((c) => (c === '\\' || c === '/' ? '[\\\\/]' : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')).join('|')})[\\\\/]+`, 'gi') : null;
  const inFolder = (text) => (text ? [folderRe, winRe].reduce((t, re) => (re ? t.replace(re, '$1') : t), text) : text);
  const BUSY_PLACEHOLDER = 'Queue another message…';

  const nodes = new Map();
  /* The rows of the calls whose commands run on in the background (head().background, renderBackground), whose dot
     is a hollow ring, as the Claude Code panel draws a background command's row; its subagents are drawn otherwise. */
  let bgRows = new Set();
  const backgroundRows = (list) => new Set((Array.isArray(list) ? list : []).filter((b) => b && typeof b === 'object' && b.kind === 'shell' && typeof b.itemId === 'string' && b.itemId).map((b) => b.itemId));
  /* The class of a call's row once its command ended in the background other than by completing (view-model
     backgroundOutcome): the Claude Code panel's new look gives a failed one a red dot and a stopped one a grey ring. */
  const backgroundEnd = (item) => (item && (item.backgroundOutcome === 'failed' || item.backgroundOutcome === 'stopped') ? ` bg-${item.backgroundOutcome}` : '');
  /* The parts of the page a setting turns off, as the last 'parts' message named them. */
  const partsOff = () => String(document.body.dataset.off || '').split(' ').filter(Boolean);
  /* The entries of `nodes` in the log's order, for walking it from the end. */
  const ordered = [];
  /* For each turn, the latest row that is neither the user's message nor the figures; the figures are drawn on it. */
  const turnLast = new Map();
  const userEntries = [];
  /* True while a 'reset' draws the whole log. */
  let resetting = false;
  /* Rows of a reset that are not in the log yet, kept in order outside the page. drawFrame moves them into the log
     a slice at a time, so that no frame lays out or draws all of a long conversation. */
  const staged = document.createElement('div');
  const SLICE_MS = 25;
  /* A long conversation's transcript is read from its end. While there are turns before the first one shown
     (head.earlier) and the extension can read them (caps.earlier), the log starts with Show older messages, which asks
     for them ('loadEarlier'), and says what became of them. They come back in a reset with `shift`, a failure as
     'earlier' { ok: false, error }, and none read as 'earlier' { ok: false, none: true }. Staged rows go in after it. */
  const earlierEl = el('div', 'earlier');
  const earlierBtn = el('button', 'earlier-btn');
  earlierBtn.type = 'button';
  const earlierNote = el('div', 'earlier-note');
  earlierEl.append(earlierBtn, earlierNote);
  let earlierAsk = { busy: false, error: '' };
  /* A Codex page loads them as Codex's own page does, with nothing at the top, as the reader nears it (codex-timeline.js
     olderDue, olderView); the others only on Show older messages, as Claude Code's panel does. */
  const OLDER = AGENT === 'Codex' && window.CodexTimeline && window.CodexTimeline.olderDue
    ? { view: window.CodexTimeline.olderView, due: window.CodexTimeline.olderDue } : { view: P.earlierView, due: null };
  /* After a reset with `shift`, the row the reader was on ({ el }): the rows staged above it go in a slice at a time,
     and the log scrolls by what each adds, so that it stays where it is on the screen. */
  let held = null;
  function lastEntry(ok) {
    for (let i = ordered.length - 1; i >= 0; i--) if (ok(ordered[i])) return ordered[i];
    return null;
  }
  const toRender = new Set();
  let head = null;
  /* Whether the conversation runs, for the send and stop buttons, the message box and the working line: on a Claude Code
     page while a turn runs or a message goes to the program, not while a request waits with neither, as one that comes
     before the first message (the head's `runs`, view-model.js runs()); on another page while it is not idle. Esc reads
     the head's `runs` the same way where it asks what the conversation does (a head whose `runs` is false is idle to it,
     which on another page it is anyway). */
  const running = () => !!head && (AGENT === 'Claude Code' && typeof head.runs === 'boolean' ? head.runs : head.status !== 'idle');
  let skew = 0;
  let supBadge = { mode: 'auto', ui: '' };
  const supLang = () => P.badgeLanguage(supBadge.mode, supBadge.ui);
  /* The words around a message's sender and its supervisor, in the same language with Traditional Chinese apart. */
  const relayLang = () => P.relayLanguage(supBadge.mode, supBadge.ui);
  const LANG_TAGS = Object.freeze({ en: 'en', zh: 'zh-CN', 'zh-tw': 'zh-TW' });
  const planLang = () => P.planLanguage(supBadge.mode, supBadge.ui);
  let ticker = null;
  let frame = 0;
  let stick = true;
  /* Where scrollEnd last put the log. */
  let endTop = -1;

  /* Page features the extension turned on (caps). */
  let caps = { images: false, files: false, selection: false, pdf: false, text: false, rewind: false, info: false, replyImages: false, connect: false, forkFrom: false, detached: false, denyMessage: false, earlier: false, compact: false, rewindModes: [], codeRewind: '' };
  let lastModels = null;
  let composerSet = { ctrlEnter: false, attachFile: true, attachSelection: true };
  /* What the editor offers ({ selection, file }), and the keys of what the user removed from this message. */
  let editorCtx = { selection: null, file: null };
  const dropped = new Set();
  let perm = { shown: false, auto: false, bypass: false };
  let lastOptions = [];
  let sound = { shown: false, on: false };
  /* The last head's status and pending count, which the chimes compare against; null until the first reset. */
  let heard = null;
  let commands = [];
  let selectionLabel = '';
  const images = [];
  /* The PDF and text files going with the next message: { id, kind: 'pdf' | 'text', name, mediaType, data, size }. */
  const documents = [];
  /* The pictures of the messages this page sent, kept in memory only (keepSentPictures): those not drawn yet, and
     those taken by the messages they went with, for at most SENT_PICTURES_FOR of them. */
  const SENT_PICTURES_KEPT = 4;
  const SENT_PICTURES_FOR = 40;
  const sentPictures = [];
  const sentPicturesOf = new Map();
  let entriesDrawn = 0;
  const selections = [];
  let picked = [];
  /* The end of a request's hint: Esc stops the turn, unless agentTower.chat.escapeStops is off. */
  const escHint = () => (composerSet.escapeStops !== false ? ' · Esc stops the turn' : '');
  /* The message Up and Down brought back into the box: its place among sentTexts() (-1 for none). */
  const recall = { at: -1, draft: '' };
  /* The words of your messages that were not sent ('unsent'), latest last, which Up brings back first. */
  const unsentTexts = [];
  /* Your own messages in this conversation, oldest first, for Up and Down, then those that were not sent. */
  function sentTexts() {
    return userEntries.filter((u) => u.item && !u.item.sender && !u.item.supervisor && !u.item.wakeup && !u.item.synthetic)
      .map((u) => String(u.item.text || '')).concat(unsentTexts).filter((t) => t.trim()).slice(-200);
  }
  let attSeq = 0;
  /* The open list under the input: { kind: 'slash' | 'at' | 'skill' | 'plus' | 'approve', items, index, token, loading? }. */
  let menu = null;
  /* Whether the / menu open now has asked the host for the commands again (renderMenu), once each time one opens. */
  let slashAsked = false;
  /* The Filter commands… field of the command menu the / button opens on a Claude Code or OpenCode page
     (media/claude-command-filter.js); such a menu has `filter`. Set where the button is wired. */
  let CF = null;
  /* A Codex page's log in Codex's words, with its Worked for lines and groups of calls (codex-timeline.js). */
  const CT = AGENT === 'Codex' && window.CodexTimeline ? window.CodexTimeline.create({ el, icon, api, entries: () => ordered, head: () => head, now: () => hostNow(), inFolder: (t) => inFolder(t), menuOpen: () => !!menu, lines: () => markLines() }) : null;
  /* A Codex page's `$` list of skills, the "+" menu with its Plugins group, /status and /feedback
     (codex-composer.js), drawn in the same list as / and @. */
  const CX = AGENT === 'Codex' && window.CodexComposer ? window.CodexComposer.create({ api, input, dock, form, el, icon, matchName, showNote, stamp, ownFolds: () => !!CT,
    images: () => caps.images, attachImages: () => attachFile.click(), entries: () => ordered, hasCommand: (name) => hostCommands.some((c) => c.name === name),
    openMenu: (m) => { menu = m; renderMenu(); }, busy: () => !!head && head.status !== 'idle', now: () => hostNow(), secs: seconds,
    refresh: (kind) => { if (menu && menu.kind === kind) { if (kind === 'plus') openPlus(); else updateMenu(); } },
    adds: () => ({ files: caps.files === true, goal: caps.goal === true, plan: !!T.planToggleValue(lastOptions), planOn: T.planOn(lastOptions) }),
    pickFiles: () => { if (CH) CH.pickFiles(); }, setGoal: () => setGoalMode(true), togglePlan: () => planBtn.click(),
    /* The ids of the models the model list has, for a banner's button that switches to one; none while the page is
       still being set up, before the list exists. */
    models: () => { try { return models.list.map((x) => x && x.id).filter(Boolean); } catch (_) { return []; } },
    pickFile: (f) => { if (!picked.some((p) => p.path === f.path)) picked.push(f); }, lines: () => markLines() }) : null;
  /* As Codex's own + button, whose key is @. */
  if (CX) { attachBtn.title = 'Add files and more (@)'; attachBtn.setAttribute('aria-label', 'Add files and more'); }
  else attachBtn.title = 'Add';
  /* A Codex page's file links, reply images and their larger view, a goal's message and long pastes, as Codex's own
     panel draws them (codex-messages.js). */
  const CM = AGENT === 'Codex' && window.CodexMessages ? window.CodexMessages.create({ el, icon, linkFile: P.linkFile, api, input,
    render: () => renderAttachments(), note: (t) => showNote(t), inFolder: (t) => inFolder(t) }) : null;
  /* A Codex page's message box as Codex's panel has it: the focus Ctrl+N reads, Enter's three behaviors, the send
     button's name and Resume, and Persistent mode's Sleeping (codex-cmds.js). */
  const CC = AGENT === 'Codex' && window.CodexCmds ? window.CodexCmds.create({ api, form, input, busy: () => !!head && head.status !== 'idle',
    effort: () => { const o = (lastOptions || []).find((x) => x && x.id === 'effort'); return o ? String(o.value || '') : ''; },
    entries: () => ordered, now: () => hostNow(), repaint: () => placeholder(), goal: () => goalMode || (agentMap && agentMap.goal) || null }) : null;
  /* The conversation as Copy as Markdown copies it: on Codex's page in Codex's own page's form (P.codexMarkdown). */
  function convMarkdown() {
    const items = ordered.map((e) => e.item);
    return AGENT === 'Codex' ? P.codexMarkdown(items, head ? head.title : '') : P.conversationMarkdown(items, AGENT);
  }
  /* A Codex page's header, menus, meter box and toolbar words (codex-chrome.js). */
  const CH = AGENT === 'Codex' && window.CodexChrome ? window.CodexChrome.create({ api, el, icon, form, showNote, head: () => (window.ResumeFailed ? window.ResumeFailed.head(head) : head), caps: () => caps,
    items: () => ordered.map((e) => e.item),
    effort: () => optionSels.effort.dataset.current || '', hostCommands: () => hostCommands, closeCtxBox: () => closeCtxBox(),
    markdown: () => convMarkdown(), addImageFile: (f) => addImageFile(f),
    repaintModel: () => { paintModelBtn(!lastModels); if (!modelMenu.hidden) renderModelMenu(); } }) : null;
  /* A Claude Code page's session changes, prompt cache clock, Status, Sandbox and Plugins dialogs and auto
     mode cards (claude-extras.js). */
  const CL = AGENT === 'Claude Code' && window.ClaudeExtras ? window.ClaudeExtras.create({ api, el, icon, tools: $('tools'), spacer: $('tools').querySelector('.spacer'),
    dock, form, input, modelBtn: modelSel, now: () => hostNow(), mode: () => (optionSels.mode ? optionSels.mode.value : ''),
    openLink: (href) => api.postMessage({ type: 'openLink', href }), notice: (text) => showNote(text),
    userMessages: () => userEntries.filter((u) => u.item && u.item.id).map((u) => ({ id: u.item.id, text: String(u.item.text || ''), at: u.item.at })),
    rewindTo: (itemId) => api.postMessage({ type: 'rewind', itemId }),
    /* /tasks, /model and /effort, /context and /skills, as the Claude Code panel opens them. */
    openTasks: () => openAfterPick(openMap),
    openModels: (page) => {
      if (modelSel.hidden || modelSel.disabled) return;
      if (modelMenu.hidden) openModels();
      const step = page === 'effort' && !effortBox.hidden ? effortBox.querySelector('[role="slider"]') || effortBox.querySelector('.effort-step.current') || effortBox.querySelector('button') : null;
      if (step) step.focus();
    },
    openContext: () => { if (head) openUsage(null); },
    /* /skills, as the Claude Code panel opens it: its Slash commands dialog with the skills first (SD below). */
    openSkills: () => { if (SD) openAfterPick(() => SD.open({ skillsFirst: true })); } }) : null;
  /* A Claude Code page's Claude in Chrome: "+"'s Browse the web, the banner over the message box and the /chrome dialog
     (claude-chrome.js). */
  const CR = AGENT === 'Claude Code' && window.ClaudeChrome ? window.ClaudeChrome.create({ api, el, icon, dock, form, input }) : null;
  /* A Claude Code page's Export session dialog, from the page's rows (claude-export.js). */
  const EX = AGENT === 'Claude Code' && window.ClaudeExport ? window.ClaudeExport.create({ api, el, icon, input, items: () => ordered.map((e) => e.item), head: () => head }) : null;
  /* A Claude Code page's side question box (media/side-question.js), there while its conversation answers side questions
     (caps.sideQuestion). */
  const SQ = AGENT === 'Claude Code' && window.SideQuestion ? window.SideQuestion.create({ api, el, icon, dock, before: form,
    render: (target, text) => renderMarkdown(target, text), ctrlEnter: () => composerSet.ctrlEnter === true }) : null;
  const asksAside = () => !!SQ && caps.sideQuestion === true;
  /* A Claude Code page's cards for the calls that reach claude.ai, such as SendToProject (media/claude-cloud.js). */
  const CLOUD = AGENT === 'Claude Code' && window.ClaudeCloud ? window.ClaudeCloud.create({ el, doc: document, win: window }) : null;
  /* A Claude Code page's auto mode line at the top of the message box (media/claude-permission-mode.js). The
     conversation counts as empty while its log holds only requests waiting for their answer, as the panel's requests
     are not among its messages (claude-command-cap.js asksOnly), so the line stays over a request that comes before
     the first message, and goes once the log has a row of the conversation. */
  const CCAP = window.ClaudeCommandCap || null;
  const PM = AGENT === 'Claude Code' && window.ClaudePermissionMode ? window.ClaudePermissionMode.create({ el, icon, form,
    /* Docked on top of the message box, outside it, as the panel docks its notice (claude-mode-line-dock.css). */
    place: (line) => form.before(line),
    mode: () => (optionSels.mode ? optionSels.mode.value : ''), focus: () => input.focus(),
    empty: () => drawnOnce && !!welcomeEl && (!welcomeEl.classList.contains('log-has-rows') || (!!CCAP && CCAP.asksOnly(log))),
    openLink: (href) => api.postMessage({ type: 'openLink', href }), told: (kind) => api.postMessage({ type: 'claudeAutoNoticeClosed', kind }),
    store: (() => { try { return window.localStorage; } catch (_) { return null; } })(),
    media: (q) => (typeof window.matchMedia === 'function' ? window.matchMedia(q) : null),
    observe: (fn) => {
      if (welcomeEl && typeof MutationObserver === 'function') new MutationObserver(fn).observe(welcomeEl, { attributes: true, attributeFilter: ['class'] });
      if (CCAP) CCAP.watchRows(document, fn);
    } }) : null;
  let fileSeq = 0;
  let fileTimer = 0;
  let noteTimer = 0;
  /* agentTowerKit's mention index, or null. */
  let convIx = null;
  let convRev = -1;
  let convSelf = null;
  let convList = [];
  /* Each listed conversation's title colour, and its title, keyed by `<sourceId>:<sessionId>` in lower case. */
  let colorBy = new Map();
  let titleBy = new Map();
  /* The supervisors of this conversation, as lower-case `<sourceId>:<sessionId>` keys ('supervisors'). */
  let supKeys = new Set();
  /* The list of the user's messages and the subagent filter, as the user last left them in this page. The filter is
     'all', 'main' or a subagent's childId (C.savedSubagentView), kept as `hideSubagents` for Main and `subagentView`.
     They are this conversation's own, which the sidebar's one saved state keeps apart from the others' (view-state.js). */
  const kept = window.ViewState ? window.ViewState.own(api.getState(), document.body.dataset.conversation || '', AGENT) : (api.getState() || {});
  /* The plans Implement this plan? was answered for. */
  const planAnswered = new Set(Array.isArray(kept.planAnswered) ? kept.planAnswered.filter((x) => typeof x === 'string').slice(-50) : []);
  let outlineOpen = kept.outline === true;
  let subView = C.savedSubagentView(kept);
  /* A Claude Code page's line over the log while the filter shows a subagent with nothing of its own there
     (subagent-unread.js). */
  const SU = AGENT === 'Claude Code' && window.SubagentUnread ? window.SubagentUnread.create(document, C.subagentOwner) : null;
  /* Whether the page has drawn a reset since it loaded, so a subagent the saved filter names can be looked for. */
  let drawnOnce = false;
  /* A Claude Code page's Review PR #N on its empty page (claude-review-offer.js). */
  if (AGENT === 'Claude Code' && window.ClaudeReviewOffer && welcomeEl) window.ClaudeReviewOffer.create({ el, icon, input, box: welcomeEl, commands: () => commands,
    post: (m) => api.postMessage(m), listen: (fn) => window.addEventListener('message', (e) => fn(e.data)),
    empty: () => drawnOnce && !welcomeEl.classList.contains('log-has-rows'), visible: () => document.visibilityState !== 'hidden',
    observe: (fn) => {
      if (typeof MutationObserver === 'function') new MutationObserver(fn).observe(welcomeEl, { attributes: true, attributeFilter: ['class'] });
      document.addEventListener('visibilitychange', fn);
    } });
  /* Ids of the folded permission requests; the page's saved state keeps them across a reload. */
  let foldedAsks = P.foldedRequests(kept.foldedRequests, '', false);
  let sideFrame = 0;
  /* Focus view and the pinned prompt, as the extension's settings have them; `toggle` shows the Focus button. */
  let view = { focus: false, pin: true, toggle: false };
  /* The words of the working line (verbs), and apart from them the words the settings list with their mode
     ({ mode, listed }, null when the host sends none), which a Claude Code page combines with Claude Code's own. */
  let verbs = [];
  let verbsOwn = null;
  /* The conversation the right-click menu acts on (menuOf). */
  let menuSession = '';
  /* The words selected in a reply, or ''. */
  function replyWords() {
    const sel = window.getSelection ? window.getSelection() : null;
    const node = sel && sel.rangeCount ? sel.getRangeAt(0).commonAncestorContainer : null;
    const at = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
    return at && at.closest('.msg.reply') ? String(sel) : '';
  }
  /* The words selected in a reply as the right button went down: Windows sends the contextmenu event only once it is
     let go, by when the page taking the focus back may have put it in the message box and dropped the selection. */
  let pressedWords = '';
  document.addEventListener('pointerdown', (e) => { pressedWords = e.button === 2 ? replyWords() : ''; }, true);
  /* The right-click menu's items follow what it is opened on: a link, a link to a file, or words selected in a reply. VS
     Code reads data-vscode-context from the element clicked and those it is in, so it is put on the body first. */
  document.addEventListener('contextmenu', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    const fileEl = t && t.closest('.file-link');
    const a = !fileEl && t ? t.closest('a[href]') : null;
    const href = a ? a.getAttribute('href') || '' : '';
    const to = a && (!a.classList.contains('image-link') || a.classList.contains('image-file')) ? P.linkFile(href) : null;
    const selected = replyWords() || pressedWords;
    pressedWords = '';
    const file = fileEl && fileEl.dataset.path ? fileEl.dataset.path : to ? to.path : '';
    document.body.dataset.vscodeContext = JSON.stringify(P.menuContext({ file, link: fileEl ? file : href, selected, session: menuSession, aside: asksAside(),
      codex: document.body.dataset.agent === 'Codex' }));
  }, true);
  /* Words put into the message box as a quote, each line after "> ", by Quote Reply Text and the selection's Quote. */
  function quoteIntoBox(text) {
    const q = P.quoteText(text);
    if (!q) return;
    const v = input.value;
    input.value = `${v}${v && !v.endsWith('\n') ? '\n\n' : ''}${q}\n\n`;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    input.dispatchEvent(new Event('input'));
  }
  /* Words selected in a reply have a bar beside them, as on the Claude Code panel: Quote puts them into the message box as
     a quote, and Side question, where the conversation answers side questions, opens that box with them quoted. */
  const selBar = !CH ? el('div', 'sel-bar') : null;
  if (selBar) {
    selBar.hidden = true;
    selBar.setAttribute('role', 'group');
    selBar.setAttribute('aria-label', 'Selected text');
    const act = (label, fn) => {
      const b = el('button', 'sel-act', label);
      b.type = 'button';
      b.tabIndex = -1;
      b.addEventListener('click', () => {
        const text = String(window.getSelection ? window.getSelection() : '');
        selBar.hidden = true;
        if (window.getSelection) window.getSelection().removeAllRanges();
        fn(text);
      });
      return b;
    };
    const askBtn = act('Side question', (text) => { if (asksAside()) SQ.open({ draft: window.SideQuestion.quoteDraft(text) }); });
    selBar.append(act('Quote', quoteIntoBox), askBtn);
    selBar.addEventListener('mousedown', (e) => e.preventDefault());
    document.body.append(selBar);
    let selTimer = 0;
    const placeSelBar = () => {
      const sel = window.getSelection ? window.getSelection() : null;
      const range = sel && sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
      const node = range ? range.commonAncestorContainer : null;
      const at = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
      const rect = range && at && at.closest('.msg.reply') && log.contains(at) && String(sel).trim() ? range.getBoundingClientRect() : null;
      if (!rect || (!rect.width && !rect.height)) { selBar.hidden = true; return; }
      askBtn.hidden = !asksAside();
      selBar.hidden = false;
      const w = selBar.offsetWidth, h = selBar.offsetHeight;
      selBar.style.left = `${Math.round(Math.max(4, Math.min(rect.left + rect.width / 2 - w / 2, window.innerWidth - w - 4)))}px`;
      selBar.style.top = `${Math.round(rect.top - h - 6 >= 4 ? rect.top - h - 6 : rect.bottom + 6)}px`;
    };
    document.addEventListener('selectionchange', () => { clearTimeout(selTimer); selTimer = setTimeout(placeSelBar, 120); });
    log.addEventListener('scroll', () => { if (!selBar.hidden) placeSelBar(); }, { passive: true });
  }
  /* How many lines a folded message shows ('fold' { lines }). */
  let foldAt = P.foldLines(null);

  const DECISION_WORDS = {
    allowOnce: 'Allowed once',
    allowSession: 'Allowed in this project',
    deny: 'Denied',
    cancelled: 'The turn ended before an answer',
    answered: 'Answered',
    dismissed: 'Dismissed',
  };
  const TOOL_STATE_WORDS = { running: 'Running…', done: '', error: '', aborted: 'Stopped' };
  const CHILD_STATE_WORDS = { running: 'Running…', done: 'Finished', stopped: 'Stopped', failed: 'Failed' };
  const KEYS = { allowOnce: '1', allowSession: '2', deny: '3' };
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
  const MARKS = AGENT !== 'Codex' && window.ClaudeRequestCard ? window.ClaudeRequestCard : null;
  /* Esc on a waiting request's card on a Claude Code or OpenCode page, as the Claude Code panel's new look takes it: on
     its answers it declines the request, and in the box for other words a Claude Code card has, the box's words go to
     the message box (claude-request-card.js escapeWords, cardEscape). */
  const CESC = AGENT !== 'Codex' && window.ClaudeRequestCard ? window.ClaudeRequestCard : null;
  /* An OpenCode write's or edit's line under its question, and a Codex change's of one file, as Claude Code's card has
     it (paintOcFileLine). */
  const OCFILE = (AGENT === 'OpenCode' || AGENT === 'Codex') && window.ClaudeRequestCard ? window.ClaudeRequestCard : null;
  /* The words a count has before its numbers there ("3 lines · ", "Up to "; claude-count-lead.js). */
  const CLEAD = AGENT !== 'Codex' && window.ClaudeCountLead ? window.ClaudeCountLead : null;
  /* A file's call row as the Claude Code panel's new look draws it on a Claude Code or OpenCode page: its name whole,
     its folder cut at its start (tool-file-row.js). */
  const FR = AGENT !== 'Codex' && window.ToolFileRow ? window.ToolFileRow : null;
  /* A failed command's and an MCP call's words as one run, what an MCP call works on in a part of its own, as the
     Claude Code panel's new look writes them on a Claude Code or OpenCode page (claude-call-heads.js). */
  const HD = AGENT !== 'Codex' && window.ClaudeCallHeads ? window.ClaudeCallHeads : null;
  /* The measure of the names of an MCP call's input (HD.nameWidth), made the first time one is listed. */
  let nameWidth = null;
  /* A shell call's command as the Claude Code panel's new look writes it on a Claude Code or Codex page: its odd
     characters boxed, the programs of a command of several parts marked (claude-shell-words.js). */
  const SW = (AGENT === 'Claude Code' || AGENT === 'Codex') && window.ClaudeShellWords ? window.ClaudeShellWords : null;
  /* A long shell command of one line folded to its first rows in its box, with Show more and Open in editor under it, as
     the Claude Code panel's new look folds it, on a Claude Code or OpenCode page (claude-command-fold.js). */
  const CFD = AGENT !== 'Codex' && window.ClaudeCommandFold ? window.ClaudeCommandFold : null;
  /* A Monitor's row as the Claude Code panel's new look draws it on a Claude Code page (claude-monitor-row.js). */
  const MR = AGENT === 'Claude Code' && window.ClaudeMonitorRow ? window.ClaudeMonitorRow : null;
  /* A started Monitor's line, its words opening the call's whole text and its Show output the task's details
     (claude-monitor-started.js). */
  const MST = MR && window.ClaudeMonitorStarted ? window.ClaudeMonitorStarted : null;
  /* The same line, with its Show output, for a Bash or PowerShell call that runs on in the background
     (claude-bg-started.js). */
  const BGS = MST && window.ClaudeBgStarted ? window.ClaudeBgStarted : null;
  /* What a Grep or a Glob found, at its row's right, a button that opens its whole result or folds the list of files it
     found under the row (claude-search-count.js). */
  const SCT = AGENT === 'Claude Code' && window.ClaudeSearchCount ? window.ClaudeSearchCount : null;
  /* A NotebookEdit's row named as the panel names it, its notebook and cell a link (claude-notebook-row.js). */
  const NBR = AGENT === 'Claude Code' && window.ClaudeNotebookRow ? window.ClaudeNotebookRow : null;
  /* A background command's row and a subagent's call row as the Claude Code panel's new look draws them, on a Claude
     Code page in the new look (claude-running-rows.js). */
  const CLR = AGENT === 'Claude Code' && window.ClaudeRunningRows ? window.ClaudeRunningRows : null;
  /* A write of a whole file as the Claude Code panel's new look draws a new file, on a Claude Code or OpenCode page:
     its lines numbered, no fill, no plus sign (claude-whole-file.js, drawChange). */
  const WF = AGENT !== 'Codex' && window.ClaudeWholeFile ? window.ClaudeWholeFile : null;
  /* Open in editor in place of Open diff on a write's row that shows its whole text (claude-write-open.js). */
  const WO = AGENT !== 'Codex' && window.ClaudeWriteOpen ? window.ClaudeWriteOpen : null;
  /* What a screen reader calls a change's lines on a Claude Code or OpenCode page (claude-diff-name.js). */
  const DN = AGENT !== 'Codex' && window.ClaudeDiffName ? window.ClaudeDiffName : null;
  /* What a screen reader calls an open request's card and its details on a Claude Code or OpenCode page
     (claude-card-groups.js). */
  const CG = AGENT !== 'Codex' && window.ClaudeCardGroups ? window.ClaudeCardGroups : null;
  /* The figure on the top edge of an open request card on a Claude Code page in the new look (claude-perch.js). */
  const PERCH = AGENT === 'Claude Code' && window.ClaudePerch ? window.ClaudePerch : null;
  /* How a call ended and the arrow after it as one button that folds the row's change, on a Claude Code or OpenCode page
     (claude-ended-fold.js). */
  const EFOLD = AGENT !== 'Codex' && window.ClaudeEndedFold ? window.ClaudeEndedFold : null;
  /* How long a change's row runs with no request waiting and no result before it opens on its own, on a Claude Code or
     OpenCode page, as the Claude Code panel's row of an edit or a write does. */
  const CHANGE_OPENS_AFTER = 3200;
  /* The columns of a change's numbers and signs on a Claude Code or OpenCode page, as the Claude Code panel's new look
     lays them out (claude-diff-columns.js, drawChange). */
  const DC = AGENT !== 'Codex' && window.ClaudeDiffColumns ? window.ClaudeDiffColumns : null;
  /* The unchanged lines an edit's or a write's row shows around its change on a Claude Code or OpenCode page, as the
     Claude Code panel's new look keeps them (claude-row-context.js). */
  const RX = AGENT !== 'Codex' && window.ClaudeRowContext ? window.ClaudeRowContext : null;
  /* A failed edit's or write's row on a Claude Code or OpenCode page, as the Claude Code panel's new look draws it: Failed
     at its right, its result's words above its change (claude-edit-failure.js). */
  const EF = AGENT !== 'Codex' && window.ClaudeEditFailure ? window.ClaudeEditFailure : null;
  /* The working line's words and the note under it while the agent retries a model call, on a Claude Code or OpenCode
     page, as the Claude Code panel's new look writes them (retry-note.js). */
  const RN = AGENT !== 'Codex' && window.ChatRetryNote ? window.ChatRetryNote : null;
  /* Where an MCP tool's question and what the second answer allows may wrap, as the panel's new look breaks a name
     (claude-name-breaks.js). */
  const NB = AGENT === 'Claude Code' && window.ClaudeNameBreaks ? window.ClaudeNameBreaks : null;
  /* A search's row with its pattern a part of its own on a Claude Code or OpenCode page, as the Claude Code panel's new
     look draws a Grep or a Glob (claude-search-row.js). */
  const SR = AGENT !== 'Codex' && window.ClaudeSearchRow ? window.ClaudeSearchRow : null;
  /* A change's row that opens nothing while its own permission request waits with its card open, on a Claude Code or
     OpenCode page, as the Claude Code panel's new look holds it (claude-row-waits.js). */
  const HR = AGENT !== 'Codex' && window.ClaudeRowWaits ? window.ClaudeRowWaits : null;
  /* On a Claude Code page the request that waits first is over the message box, folded to its title over it, or in its
     place, as on the Claude Code panel (claude-card-states.js). */
  const CS = AGENT === 'Claude Code' && window.ClaudeCardStates ? window.ClaudeCardStates.create({ doc: document, box: input, bar: bottom,
    /* A question waits in the same line as the requests, as the panel's: the one over the box when no request waits. */
    first: () => { const e = openPermission(); return e ? (e.approvalCard ? null : e) : dockedAsk(); }, holds: () => input.value !== '' || attached(), listOpen: () => !!(menu && menu.items && menu.items.length),
    isFolded: (id) => foldedAsks.includes(id), setFolded: (id, on) => setFolded(id, on), say: (w) => sayToReader(w),
    waits: (e) => (CG ? CG.waitingFor(e && e.item && e.item.kind === 'question' ? 'question' : e && e.item && e.item.request && typeof e.item.request.plan === 'string' ? 'plan' : 'permission') : 'Waiting for permission'),
    repaint: (e) => { if (e.item) fill(e, e.item); } }) : null;
  /* Whether a Read's, an Edit's or a Write's row links its file before the extension says the file is there, on a
     Claude Code or OpenCode page (claude-file-name-link.js, paintToolFile). */
  const FL = window.ClaudeFileNameLink || null;
  /* The new text a click on an Edit's file selects in it on a Claude Code or OpenCode page, as the panel opens that
     file (claude-edit-search.js). */
  const EQ = AGENT !== 'Codex' && window.ClaudeEditSearch ? window.ClaudeEditSearch : null;
  /* The lines a Claude Code Read reads, after its file's name and at its row's right, as the panel's new look writes
     them (claude-read-lines.js). */
  const RL = AGENT === 'Claude Code' && window.ClaudeReadLines ? window.ClaudeReadLines : null;
  /* A Claude Code Read's row or an OpenCode read's, a line that opens nothing, as the panel's new look draws it (claude-read-row.js). */
  const RR = AGENT !== 'Codex' && window.ClaudeReadRow ? window.ClaudeReadRow : null;
  /* A Claude Code Agent call's row opens to its prompt alone (claude-agent-prompt.js). */
  const AP = AGENT === 'Claude Code' && window.ClaudeAgentPrompt ? window.ClaudeAgentPrompt : null;
  /* The room a Claude Code or OpenCode row's words keep at the end of a whole folder's first line (claude-status-room.js). */
  const SRM = AGENT !== 'Codex' && window.ClaudeStatusRoom ? window.ClaudeStatusRoom : null;
  /* The "plan" of a row of Claude's plan file, a link of its own with its tip on the keys (claude-plan-link.js). */
  const PL = AGENT === 'Claude Code' && window.ClaudePlanLink ? window.ClaudePlanLink : null;
  /* Show less under a command's whole output on a Claude Code page that no other fold of the page draws, as the
     panel's new look has it, and what a press of it does there (claude-out-less.js). */
  const OF = AGENT === 'Claude Code' && window.ClaudeOutLess ? window.ClaudeOutLess : null;
  /* Any other call's file name, a link of its own that Tab reaches (claude-name-link.js). */
  const NL = AGENT !== 'Codex' && window.ClaudeNameLink ? window.ClaudeNameLink : null;
  /* What a command the program ran itself said, drawn as a note with its time and Copy (claude-command-note.js). */
  const CN = AGENT !== 'Codex' && window.ClaudeCommandNote ? window.ClaudeCommandNote : null;
  const diffReviews = new Map();
  /* That card's lines in the colours of their code, with the characters a changed line changed marked
     (claude-card-diff.js), and so the lines of an edit's or a write's row on a Claude Code or OpenCode page
     (rowPainter) and a reply's code blocks there; the theme's colours are asked for once the first of them is drawn. */
  const CD = AGENT !== 'Codex' && window.ClaudeCardDiff ? window.ClaudeCardDiff : null;
  /* Whether such a row draws its change side by side, as the new look decides it by the width of the row's box, on any
     agent's page (claude-row-sides.js): a Codex page's patch rows are the shared rows. */
  const SIDES = window.ClaudeRowSides ? window.ClaudeRowSides.sides(window) : null;
  /* How much of its change such a row shows, as the new look folds it (claude-diff-fold.js). */
  const DF = AGENT !== 'Codex' && CD && window.ClaudeDiffFold ? window.ClaudeDiffFold.folds(window, SIDES ? SIDES.widthOf : null) : null;
  /* A Codex page's request card cuts its change's long lines as DF cuts a card's on the other pages (capOf, with their
     words), its call rows not: drawChange is given it for the card alone (fill, a request's card). */
  const CARD_CUT = AGENT === 'Codex' && window.ClaudeDiffFold ? window.ClaudeDiffFold.folds(window, SIDES ? SIDES.widthOf : null) : null;
  /* What a selection of a change's lines takes, and the text a Write's row copies as when all of it is selected, as the
     new look has them (claude-diff-copy.js). */
  const DCP = AGENT !== 'Codex' && window.ClaudeDiffCopy ? window.ClaudeDiffCopy.follow(window) : null;
  /* A change's lines laid out for a screen reader on a Claude Code page, as the new look lays them out
     (claude-diff-spoken.js). */
  const DSP = AGENT === 'Claude Code' && window.ClaudeDiffSpoken ? window.ClaudeDiffSpoken.follow(window) : null;
  let codeColors = null;
  function themeColors() {
    if (!codeColors) {
      codeColors = CD.followThemeColors({ doc: document, post: (m) => api.postMessage(m), listen: (fn) => window.addEventListener('message', (e) => fn(e.data)),
        Observer: window.MutationObserver }) || {};
    }
  }
  /* A card's lines are coloured in stretches between its counts of lines left out, as a call's row is. */
  function cardPainter(path) {
    if (!CD) return null;
    themeColors();
    return CD.changePainter(HL, { path }, document);
  }
  function rowPainter(change) {
    if (!CD || !change) return null;
    themeColors();
    return CD.changePainter(HL, change, document);
  }
  if (CD) blockKinds = (str, lang) => { themeColors(); return CD.blockHtml(HL, str, lang); };
  /* The scroll bar thumbs' colours the user's settings give, on a Claude Code or OpenCode page (claude-thumb-colors.js). */
  if (AGENT !== 'Codex' && window.ClaudeThumbColors) {
    window.ClaudeThumbColors.follow({ doc: document, post: (m) => api.postMessage(m), listen: (fn) => window.addEventListener('message', (e) => fn(e.data)),
      Observer: window.MutationObserver });
  }
  if (RC) {
    window.addEventListener('message', (e) => {
      const r = RC.reviewOf(e.data);
      if (!r) return;
      diffReviews.set(r.requestId, r);
      for (const x of nodes.values()) if (x.item && x.item.kind === 'permission' && x.item.requestId === r.requestId) fill(x, x.item);
    });
    /* Before the message box sees it, as the panel's card takes Enter while the box is empty; the focus on the log
       counts as nowhere, as on the panel. */
    document.addEventListener('keydown', (e) => {
      const active = document.activeElement === log ? document.body : document.activeElement;
      if (!RC.entersAnswer(e, { active, box: input, body: document.body, listOpen: !!menu })) return;
      const entry = openPermission();
      if (!entry || entry.approvalCard || entry.el.classList.contains('folded')) return;
      /* With the box for other words lit, a denial with its words, as on the panel (RC.enterDecision). */
      const decision = RC.enterDecision(entry.decide, entry.lit, !entry.denyBox.hidden && !entry.denyBox.disabled);
      if (!decision) return;
      e.preventDefault();
      e.stopPropagation();
      answer(entry, decision);
    }, true);
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function icon(name) {
    const i = el('i', `codicon codicon-${name}`);
    i.setAttribute('aria-hidden', 'true');
    return i;
  }
  /* The supervisor's mark, a compass in the colour of the text around it. It is drawn because an emoji shows as an
     empty box on a machine without an emoji font. */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function compass() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'sup-compass');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const ring = document.createElementNS(SVG_NS, 'circle');
    ring.setAttribute('cx', '8');
    ring.setAttribute('cy', '8');
    ring.setAttribute('r', '6.5');
    const needle = document.createElementNS(SVG_NS, 'path');
    needle.setAttribute('d', 'M10.9 5.1 9.1 9.1 5.1 10.9 6.9 6.9Z');
    svg.append(ring, needle);
    return svg;
  }
  const p2 = (n) => String(n).padStart(2, '0');
  /* HH:MM:SS, with MM/DD in front for a day other than today, as Claude Code Plus writes its times (agentTowerKit). */
  function stamp(ms) {
    if (!ms) return '';
    if (KIT) return KIT.stamp(ms);
    const d = new Date(ms);
    return `${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
  }
  function clock(ms) {
    const d = new Date(ms);
    return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
  }
  function seconds(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    return m < 60 ? `${m}m${p2(s % 60)}s` : `${Math.floor(m / 60)}h${p2(m % 60)}m`;
  }
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dayOf(ms) {
    const d = new Date(ms);
    return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
  }
  const hostNow = () => Date.now() + skew;

  /* ---------- files a reply names ---------- */

  /* path -> { ok, at }, the extension's latest answer; a missing file is checked again after FILE_RETRY_MS. */
  const fileState = new Map();
  const fileAsk = new Set();
  const fileAsked = new Set();
  /* Paths to check past the extension's cache: the file of a call that has just ended may have just been written. */
  const fileFresh = new Set();
  let fileAskTimer = 0;
  const FILE_RETRY_MS = 4000;
  /* The paths each linkFiles call found, so that an answer redraws only the entries that name them. */
  let filesSeen = null;
  function askFiles() {
    fileAskTimer = 0;
    const paths = [...fileAsk].slice(0, 200);
    for (const p of paths) { fileAsk.delete(p); fileAsked.add(p); }
    const fresh = paths.filter((p) => fileFresh.delete(p));
    if (paths.length) api.postMessage({ type: 'checkPaths', paths, ...(fresh.length ? { fresh } : {}) });
    if (fileAsk.size) fileAskTimer = setTimeout(askFiles, 120);
  }
  /* Whether `p` is known to be a file; with no answer yet, it asks the extension. */
  function fileOk(p) {
    if (filesSeen) filesSeen.add(p);
    const got = fileState.get(p);
    if (got && (got.ok || Date.now() - got.at < FILE_RETRY_MS)) return got.ok;
    if (!fileAsked.has(p) && !fileAsk.has(p)) {
      fileAsk.add(p);
      if (!fileAskTimer) fileAskTimer = setTimeout(askFiles, 120);
    }
    return false;
  }
  function fileLink(ref, text) {
    const a = el('a', 'file-link', text);
    a.setAttribute('href', '#');
    a.dataset.path = ref.path;
    if (ref.line) a.dataset.line = String(ref.line);
    if (ref.col) a.dataset.col = String(ref.col);
    a.title = `Open ${ref.path}${ref.line ? ` at line ${ref.line}` : ''}`;
    return a;
  }
  /* Links the paths in `target` that are files: inline code that is just a path, a web link markdown-it guessed from a
     file name (README.md), and paths in the text. Code blocks and other links stay as they are, and so does the box an
     image that is not shown leaves (imageNote), whose path stays dimmed as Claude Code Plus draws it. */
  function linkFiles(target) {
    if (!P) return;
    for (const code of [...target.querySelectorAll('code')]) {
      if (CM || code.closest('pre, a')) continue;
      const ref = P.codePathRef(code.textContent);
      if (!ref || !fileOk(ref.path)) continue;
      const a = fileLink(ref);
      code.replaceWith(a);
      a.appendChild(code);
    }
    for (const a of [...target.querySelectorAll('a[href]')]) {
      const text = a.textContent;
      if (a.classList.contains('conv-link') || a.getAttribute('href') !== `http://${text}`) continue;
      /* Codex's page links only the addresses that begin with www. or a scheme, and files only where the reply links
         them (CM.fileLinks): a name such as README.md that was taken for an address stays text there. */
      if (CM) { if (!/^www\./i.test(text)) a.replaceWith(document.createTextNode(text)); continue; }
      const ref = P.codePathRef(text);
      if (ref && fileOk(ref.path)) a.replaceWith(fileLink(ref, text));
    }
    /* Codex's page makes no link of a path in the reply's words. */
    if (CM) return;
    const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT,
      { acceptNode: (n) => (n.parentElement && n.parentElement.closest('a, pre, code, .image-missing, .image-blocked') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    const texts = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n);
    for (const node of texts) {
      const value = node.nodeValue;
      const refs = P.pathRefs(value).filter((r) => fileOk(r.path));
      if (!refs.length) continue;
      const frag = document.createDocumentFragment();
      let at = 0;
      for (const r of refs) {
        if (r.index > at) frag.appendChild(document.createTextNode(value.slice(at, r.index)));
        frag.appendChild(fileLink(r, value.slice(r.index, r.index + r.length)));
        at = r.index + r.length;
      }
      if (at < value.length) frag.appendChild(document.createTextNode(value.slice(at)));
      node.replaceWith(frag);
    }
  }
  /* The file of a read, edit or write row; the summary links it once the panel confirms the file exists, or from the
     start where the Claude Code panel's new look does (FL). */
  function paintToolFile(entry, ended) {
    const f = entry.item && entry.item.file;
    if (f && ended && !(fileState.get(f.path) || {}).ok) { fileState.delete(f.path); fileAsked.delete(f.path); fileFresh.add(f.path); }
    filesSeen = entry.paths = new Set();
    const ok = !!f && (fileOk(f.path) || (!!FL && FL.linksAlways(AGENT, entry.item.name)));
    filesSeen = null;
    entry.summary.classList.toggle('file-link', ok);
    if (ok) {
      entry.summary.dataset.path = f.path;
      if (f.line) entry.summary.dataset.line = String(f.line); else delete entry.summary.dataset.line;
      /* A Claude Code Read's name selects the lines it read (claude-read-lines.js linkLines). */
      const span = RL ? RL.linkLines(entry.item) : null;
      if (span) entry.summary.dataset.line = String(span.line);
      if (span && span.end !== undefined) entry.summary.dataset.end = String(span.end); else delete entry.summary.dataset.end;
      /* Its hover as the Claude Code panel gives it (FL.tipOf; entry.planFile: a row of the plan file, ownRow). */
      const tip = FL ? FL.tipOf(AGENT, entry.item.name, f, entry.planFile === true) : `Open ${f.path}${f.line ? ` at line ${f.line}` : ''}`;
      if (entry.summary.title !== tip || !entry.summary.hasAttribute('title')) entry.summary.title = tip;
    } else {
      delete entry.summary.dataset.path;
      delete entry.summary.dataset.line;
      delete entry.summary.dataset.end;
    }
    if (PL) PL.paint(entry, AGENT);
    /* NL is undeclared where a check runs this on its own. */
    if (typeof NL !== 'undefined' && NL) NL.paint(entry, AGENT);
  }
  /* A path that turns out to be a file is linked where the reply is already drawn; a reply is drawn again only to
     remove the link to a file that is gone. */
  function filesAnswered(results) {
    const linked = new Set(), unlinked = new Set();
    for (const r of Array.isArray(results) ? results : []) {
      if (!r || typeof r.path !== 'string') continue;
      fileAsked.delete(r.path);
      const was = fileState.get(r.path);
      fileState.delete(r.path);
      fileState.set(r.path, { ok: r.ok === true, at: Date.now() });
      const turn = P.fileTurn(was, r.ok === true);
      if (turn === 'linked') linked.add(r.path);
      else if (turn === 'unlinked') unlinked.add(r.path);
    }
    while (fileState.size > 3000) fileState.delete(fileState.keys().next().value);
    if (!linked.size && !unlinked.size) return;
    const names = (e, set) => { for (const p of e.paths) if (set.has(p)) return true; return false; };
    for (const e of ordered) {
      if (!e.paths) continue;
      const gone = names(e, unlinked);
      if (!gone && !names(e, linked)) continue;
      if (e.item && e.item.kind === 'tool') paintToolFile(e);
      else if (!e.text) continue;
      else if (gone) scheduleRender(e);
      /* A newer text is waiting to be drawn, and drawing it links the file anyway. */
      else if (e.rendered === e.text) { filesSeen = e.paths; linkFiles(e.body); filesSeen = null; }
    }
  }

  /* ---------- markdown ---------- */

  function renderMarkdown(target, text, plainOpen) {
    if (!md) {
      target.textContent = text;
      target.classList.add('plain');
      return;
    }
    const unwrappedBlocks = unwrappedCodeBlocks(target);
    target.innerHTML = P.markdownHtml(md, C.driveSlashes(CM ? CM.takeComments(text) : text), plainOpen);
    /* On every agent's page a code block's long lines break at the panel's edge, as in the Claude Code panel's new look,
       rather than scrolling sideways (P.codeLines); Codex's page keeps its Wrap button, which makes them scroll again.
       Done before the paths in the block are linked. */
    for (const code of target.querySelectorAll('pre > code')) code.innerHTML = P.codeLines(code.innerHTML);
    placeImages(target);
    if (convLinksHere) linkConversations(target);
    linkFiles(target);
    if (CM) CM.fileLinks(target);
    let block = 0;
    for (const pre of target.querySelectorAll('pre')) {
      const wrap = el('div', 'code');
      pre.replaceWith(wrap);
      wrap.appendChild(pre);
      /* Only Codex's page has a Wrap button, Codex's own, left of the copy button; the Claude Code panel's new look has
         the copy button alone. */
      if (AGENT === 'Codex') addWrapButton(wrap, !unwrappedBlocks.has(block++));
      const btn = el('button', 'copy');
      btn.type = 'button';
      btn.title = 'Copy code';
      btn.appendChild(codeCopyIcon());
      /* Its name for a screen reader, as the Claude Code panel's new look names it; Codex's page keeps its own. */
      btn.setAttribute('aria-label', AGENT === 'Codex' ? 'Copy code' : 'Copy code to clipboard');
      wrap.appendChild(btn);
      const code = pre.querySelector('code');
      const lang = code && /(?:^|\s)language-([\w+#.-]{1,24})(?:\s|$)/.exec(code.className || '');
      /* The block's head: its language's name, as the Claude Code panel's new look names it (X.codeLangName), on every
         agent's page. */
      const langName = X.codeLangName(lang ? lang[1] : '', code ? code.textContent : '');
      if (langName) wrap.appendChild(el('span', 'code-lang', langName));
      /* A Mermaid block shows its diagram, as the Claude Code panel draws one (media/mermaid-view.js). */
      if (lang && lang[1].toLowerCase() === 'mermaid' && window.ChatMermaid) window.ChatMermaid.decorate(wrap, { icon, post: (m) => api.postMessage(m) });
    }
    /* A long word's breaks, as the Claude Code panel lets its text break (claude-word-breaks.js); not on Codex's page. */
    if (AGENT !== 'Codex' && window.ClaudeWordBreaks) window.ClaudeWordBreaks.apply(target);
    wrapTables(target);
  }

  /* A reply's table scrolls sideways in a box of its own, named Table, as the Claude Code panel's new look draws one; the
     arrow keys scroll it too once it has the focus, and it is faded at a side that has more to show. On a Claude Code or
     OpenCode page the table's edge, corners and fill are on the box around it (`boxed`), as that panel's data-table-box
     has them, so that they stay in place while the table scrolls. */
  function wrapTables(target) {
    const tables = [...target.querySelectorAll('table')];
    if (!tables.length) return;
    tables.forEach((table) => {
      const box = el('div', AGENT !== 'Codex' ? 'md-table boxed' : 'md-table');
      const scroll = el('div', 'table-scroll');
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'group');
      scroll.setAttribute('aria-label', 'Table');
      table.replaceWith(box);
      scroll.appendChild(table);
      box.append(scroll);
      const fade = () => {
        scroll.classList.toggle('more-left', scroll.scrollLeft > 0);
        scroll.classList.toggle('more-right', scroll.scrollLeft + scroll.clientWidth < scroll.scrollWidth - 1);
      };
      scroll.addEventListener('scroll', fade, { passive: true });
      requestAnimationFrame(fade);
      /* A reply is often put in the log after that frame, its table then measuring nothing; on a Claude Code or
         OpenCode page the box is measured again once it has a size, and whenever that changes. */
      if (AGENT !== 'Codex' && typeof ResizeObserver === 'function') new ResizeObserver(fade).observe(scroll);
      scroll.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        e.stopPropagation();
        scroll.scrollLeft += e.key === 'ArrowLeft' ? -TABLE_STEP : TABLE_STEP;
      });
    });
  }
  /* How far a press of Left or Right scrolls a table. */
  const TABLE_STEP = 40;

  /* A Codex code block's Wrap button, left of its copy button as on the Codex page: pressed, the block's long lines
     break at the edge of the panel, as they do on the other pages; let go, they scroll sideways. It starts pressed,
     the block drawn as on the other pages; the blocks of `target` it was let go on (by their place in the reply) stay
     so when the reply is drawn again, as it is while it streams. */
  function unwrappedCodeBlocks(target) {
    const off = new Set();
    target.querySelectorAll('.code').forEach((c, i) => { if (c.querySelector('.wrap-code') && !c.classList.contains('wrapped')) off.add(i); });
    return off;
  }
  function addWrapButton(wrap, on) {
    const btn = el('button', 'wrap-code');
    btn.type = 'button';
    btn.appendChild(icon('word-wrap'));
    wrap.appendChild(btn);
    setCodeWrap(wrap, btn, on);
  }
  function setCodeWrap(wrap, btn, on) {
    wrap.classList.toggle('wrapped', on);
    const words = X.codeWrapTitle(on, AGENT === 'Codex');
    btn.title = words;
    btn.setAttribute('aria-label', words);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  /* The reply the running turn is writing: the last entry, while the conversation is not idle. */
  const streaming = (entry) => !!head && head.status !== 'idle' && ordered[ordered.length - 1] === entry;
  /* A thinking row's words on a Claude Code or OpenCode page, as the Claude Code panel's new look writes them
     (P.thoughtLabel). How long it thought is the time the agent gives (`durationMs`), or else, for a row this page saw
     while it ran, the time from its start to the next row of its turn or to the turn's end; a row only replayed has
     neither. The rows still thinking are kept in `thinking` and written again when a row comes after them or the turn
     ends (paintThinking). */
  const thinking = new Set();
  function paintThought(entry) {
    if (!entry.label || !entry.item) return;
    const item = entry.item;
    const running = streaming(entry);
    if (running) { if (!resetting) entry.thoughtLive = true; thinking.add(entry); }
    else if (thinking.delete(entry) && entry.thoughtEnd == null) entry.thoughtEnd = hostNow();
    const ms = typeof item.durationMs === 'number' ? item.durationMs
      : entry.thoughtLive && entry.thoughtEnd != null && typeof item.at === 'number' ? entry.thoughtEnd - item.at : null;
    put(entry.label, P.thoughtLabel(running, ms));
  }
  /* The model after a thinking row's time and delay on a Claude Code or OpenCode page, as Claude Code Plus writes it
     there (view-model rowModel), with the figures a call takes, without the parts a setting turns off, as a call's row
     writes them (callFiguresInto). */
  function thoughtModelInto(entry, item) {
    const text = String(item.rowModel || '');
    if (!entry.rowModel) {
      if (!text) return;
      entry.rowModel = el('span', 'call-figures');
      entry.label.before(entry.rowModel);
    }
    if (AGENT !== 'Codex') P.figuresInto(entry.rowModel, { text, durationMs: 0 }, partsOff());
    else put(entry.rowModel, text);
  }
  /* The arrow after a thinking row's words on a Claude Code or OpenCode page, shaped as the Claude Code panel's new look's
     caret: a chevron pointing right through (6,4), (10,8) and (6,12) of its 16-unit box, written in the relative form of
     the page's other chevrons (claude-ended-fold.js), which chat.css turns down while the row is open. With `cls`
     'fold-caret' the same caret after a folded message's Show more and Show less (foldButton). */
  function thoughtCaret(cls = 'thought-caret') {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', cls);
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const line = document.createElementNS(SVG_NS, 'path');
    line.setAttribute('d', 'M6 4l4 4-4 4');
    svg.append(line);
    return svg;
  }
  function paintThinking(at) {
    for (const e of [...thinking]) {
      if (typeof at === 'number' && e.thoughtEnd == null && !streaming(e)) e.thoughtEnd = at;
      paintThought(e);
    }
  }
  /* Entries whose last, still open code block was drawn plain; they are drawn again once the turn ends. */
  const plainOpen = new Set();
  /* Whether what renderMarkdown() draws now links the conversations it names. On Codex's page only a reply does, once
     it is written, as Codex Plus links them; the replies drawn while they were still being written wait in
     `unlinked` to be drawn again once they are not, when the next entry is drawn or the turn ends. */
  let convLinksHere = AGENT !== 'Codex';
  const unlinked = new Set();
  function drawEntry(e) {
    const open = streaming(e) && P.openFence(e.text);
    filesSeen = e.paths = new Set();
    linksSeen = e.links = new Set();
    const writing = streaming(e);
    convLinksHere = AGENT !== 'Codex' || (!!e.item && e.item.kind === 'text' && !writing);
    if (AGENT === 'Codex' && e.item && e.item.kind === 'text' && writing) unlinked.add(e); else unlinked.delete(e);
    try {
      /* A quiet reply (only a dash or [[quiet]]) is hidden on every page (.msg.reply.quiet); it is drawn as written, as
         Markdown a lone dash would be an empty list, but for a Codex page, whose replies are all drawn as Markdown. */
      if (e.item && e.item.quiet === true && !CM) { e.body.textContent = e.text; e.body.classList.add('plain'); }
      else { e.body.classList.remove('plain'); renderMarkdown(e.body, e.text, open); }
    } catch (err) {
      turnBroke(e.item, err);
      return;
    } finally {
      convLinksHere = AGENT !== 'Codex';
      filesSeen = null;
      linksSeen = null;
    }
    for (const u of unlinked) if (u !== e && !streaming(u)) { unlinked.delete(u); scheduleRender(u); }
    e.rendered = e.text;
    if (open) plainOpen.add(e); else plainOpen.delete(e);
    if (e.plan) repaintPlanMarks(e);
  }
  function scheduleRender(entry) {
    toRender.add(entry);
    if (!frame) frame = requestAnimationFrame(drawFrame);
  }
  function drawFrame() {
    frame = 0;
    /* The rows of a reset still being made are drawn once they all are (makeRows). */
    if (makingRows) return;
    const until = performance.now() + SLICE_MS;
    const waiting = [...toRender];
    let drew = false;
    let i = waiting.length - 1;
    for (; i >= 0 && performance.now() < until; i--) {
      const e = waiting[i];
      if (staged.contains(e.el)) continue;
      drawEntry(e);
      toRender.delete(e);
      drew = true;
    }
    if (i < 0 && showStaged(until)) drew = true;
    if (drew && stick) scrollEnd();
    if (!frame && (staged.lastChild || toRender.size)) frame = requestAnimationFrame(drawFrame);
  }
  /* The line down a reply runs between the dots of its first and last shown rows (chat.css .tl[data-line]).
     A row the subagent filter or Focus view hides, or a question's hidden call, neither ends a reply's rows nor joins
     them; anything else shown between rows ends them. Each shown entry also gets data-next for what follows it: "reply"
     before a reply's text, "row" before another row on the line, nothing before anything else. chat.css sets the gap
     under your message and under an open call's box from it. As the Claude Code panel's new look draws them, the line
     joins only the steps that follow one another, a reply's text ending them: each gets its place in data-steps
     ("first", "mid" or "last"; none for a step alone). A reply's text that remarks on the call after it is a step too
     (remarkRows). */
  const NEW_LOOK = !CH;
  /* The row each card of a part that could not be drawn stands for, by the card (hideTurn). */
  const cardRows = new WeakMap();
  /* The replies' texts that are remarks on a Claude Code or OpenCode page, as the Claude Code panel's new look draws
     one with a dot on the line of the calls (P.remarkPicks of the rows shown). A card is read as the row it hides, so
     that it is a remark where that row would be one. */
  function remarkRows(shown) {
    const list = [];
    const rows = [];
    for (let at = log.firstElementChild; at; at = at.nextElementSibling) {
      if (at === earlierEl || !shown(at)) continue;
      const n = cardRows.get(at) || at;
      const e = nodes.get(n.dataset.id);
      const item = e && e.item;
      list.push(at);
      rows.push({ call: n.matches('.tool, .question'), reply: (item && item.replyId) || '', turn: item ? item.turn : undefined,
        remark: !!item && n.classList.contains('reply') && item.kind === 'text' && item.quiet !== true && !streaming(e) && P.remarkShape(item.text) });
    }
    return new Set(P.remarkPicks(rows).map((i) => list[i]));
  }
  function markLines() {
    const b = document.body.classList;
    const shown = (n) => !n.hidden && !(b.contains('hide-subagents') && n.classList.contains('sub-hide'))
      && !(b.contains('one-subagent') && n.classList.contains('sub-out'))
      && !(b.contains('focus-view') && n.classList.contains('focus-out'))
      && !(b.contains('cx-tl') && n.classList.contains('cx-unshown')) && !n.classList.contains('cx-in-banner')
      /* On a Codex page the rows of a review's work that its Worked line folds away (codex-timeline.js). */
      && !(b.contains('cx-tl') && n.classList.contains('cx-review-work-out'))
      /* A row that could not be drawn is hidden behind its card (turnBroke), which takes its place on its turn's line. */
      && !n.classList.contains('turn-hidden');
    const next = (n, v) => {
      if (v) { if (n.dataset.next !== v) n.dataset.next = v; } else if (n.dataset.next !== undefined) delete n.dataset.next;
    };
    let run = [];
    let steps = [];
    let before = null;
    const close = () => {
      run.forEach((n, i) => {
        const v = [i === 0 ? 'first' : '', i === run.length - 1 ? 'last' : ''].filter(Boolean).join(' ');
        if (n.dataset.line !== v) n.dataset.line = v;
      });
      run = [];
    };
    const closeSteps = () => {
      steps.forEach((n, i) => {
        const v = steps.length < 2 ? '' : i === 0 ? 'first' : i === steps.length - 1 ? 'last' : 'mid';
        if (v) { if (n.dataset.steps !== v) n.dataset.steps = v; } else if (n.dataset.steps !== undefined) delete n.dataset.steps;
      });
      steps = [];
    };
    const remarks = AGENT === 'Codex' ? new Set() : remarkRows(shown);
    for (let n = log.firstElementChild; n; n = n.nextElementSibling) {
      if (n === earlierEl || !shown(n)) continue;
      /* A card is the step its hidden row would be (a call, or a remark on the call after it), read again each time the
         lines are drawn, since that call may come after the card; on a Codex page it is a box at the column's edge. */
      const hid = cardRows.get(n);
      if (hid) {
        const step = AGENT !== 'Codex' && hid.classList.contains('tl') && (!hid.classList.contains('reply') || remarks.has(n));
        n.classList.toggle('tl', step);
        n.classList.toggle('part-broken-step', step);
      }
      const row = n.classList.contains('tl');
      if (before) next(before, row ? (n.classList.contains('reply') ? 'reply' : 'row') : '');
      before = n;
      if (row) run.push(n);
      else close();
      const remark = row && remarks.has(n);
      if (n.classList.contains('reply')) n.classList.toggle('remark', remark);
      if (row && !n.classList.contains('reply')) steps.push(n);
      else if (remark) steps.push(n);
      else { closeSteps(); if (n.dataset.steps !== undefined) delete n.dataset.steps; }
    }
    if (before) next(before, '');
    close();
    closeSteps();
    /* The replies a page shows Copy and Bookmark under at rest (P.lastReplies, chat.css .last-reply), marked here, where
       each change to the log's rows ends up. A style rule that asked each reply about the rows after it would have the
       browser ask every reply of the log again each time a row goes in. A Codex page shows them so too, as Codex's page
       shows a turn's actions at rest under the latest turn alone; there a row of a turn that the page keeps out of sight
       (the rows of a review's folded work, among others) ends no reply. On the other pages a step ends the replies before
       it, the Interrupted row of a turn you stopped excepted: the panel's new look shows Copy and Bookmark under the
       reply it follows as under the resting turn's last one. */
    const kids = [...log.children];
    const ends = (c, n) => (c.contains('tl') && (AGENT === 'Codex' ? shown(n) : !c.contains('interrupted-row'))) || (c.contains('msg') && c.contains('user') && !c.contains('queued-msg'));
    /* A command's answer with its Copy (claude-command-note.js `said-note`) is a reply here, as the panel's is. */
    const said = (c) => (c.contains('msg') && c.contains('reply')) || c.contains('said-note');
    const last = new Set(P.lastReplies(kids.map((n) => {
      const c = n.classList;
      return { reply: said(c), ends: ends(c, n) };
    })).map((i) => kids[i]));
    for (const n of kids) if (said(n.classList)) n.classList.toggle('last-reply', last.has(n));
    if (AGENT !== 'Codex') {
      /* And the latest failed row, which alone keeps Copy and the way on at rest (P.latestFailure, chat.css .last-fail). */
      const latest = P.latestFailure(kids.map((n) => {
        const c = n.classList;
        return { fail: c.contains('turn-error'), later: shown(n) && n !== statusEl && n !== queuedEl && (ends(c, n) || (c.contains('msg') && c.contains('reply'))) };
      }));
      for (const n of kids) if (n.classList.contains('turn-error')) n.classList.toggle('last-fail', n === kids[latest]);
      /* And the room Copy and Bookmark keep under the other replies (P.replyRooms, claude-reply-room.css). */
      const rooms = P.replyRooms(kids.map((n) => {
        const c = n.classList, reply = c.contains('msg') && c.contains('reply');
        return { reply, ends: ends(c, n),
          acts: reply && !!n.querySelector(':scope > .reply-acts'), user: c.contains('msg') && c.contains('user') && !c.contains('queued-msg'),
          row: n !== earlierEl && n !== statusEl && n !== queuedEl && !c.contains('queued-msg') && shown(n) };
      }));
      kids.forEach((n, i) => {
        if (rooms[i]) { if (n.dataset.actsRoom !== rooms[i]) n.dataset.actsRoom = rooms[i]; } else if (n.dataset.actsRoom !== undefined) delete n.dataset.actsRoom;
        /* With the line saying the model switched right after it, which has room over its line on the panel. */
        const line = !!rooms[i] && !!n.nextElementSibling && n.nextElementSibling.classList.contains('switch-line');
        if (line !== n.hasAttribute('data-acts-line')) n.toggleAttribute('data-acts-line', line);
      });
    }
  }
  function showStaged(until, through) {
    if (!staged.lastChild || makingRows) return false;
    const slice = document.createDocumentFragment();
    const folds = [];
    let row;
    do {
      row = staged.lastChild;
      slice.prepend(row);
      const e = nodes.get(row.dataset.id);
      if (e && toRender.has(e)) { drawEntry(e); toRender.delete(e); }
      if (e && e.clip) folds.push(e);
    } while (row !== through && staged.lastChild && (until === undefined || performance.now() < until));
    const was = held && log.contains(held.el) ? held.el.getBoundingClientRect().top : null;
    /* Under the button for earlier messages, and under the line saying the messages could not be read (#loadBar), which
       heads the log through a redraw. */
    let at = earlierEl.parentNode === log ? earlierEl : null;
    for (let n = at ? at.nextElementSibling : log.firstElementChild; n && n.id === 'loadBar'; n = n.nextElementSibling) at = n;
    if (at) at.after(slice); else log.prepend(slice);
    markLines();
    /* Fold them now, before the frame's layout. If foldWatch folded them after it, the whole log would be laid out
       and prepainted a second time. */
    paintFolds(folds);
    /* The held row goes back to where it is held (`offset` below the log's top), which the rows above it let it reach
       once there are enough of them. */
    if (was !== null) log.scrollTop += held.el.getBoundingClientRect().top - (log.getBoundingClientRect().top + held.offset);
    if (held && !staged.lastChild) letGo();
    if (!frame && (staged.lastChild || toRender.size)) frame = requestAnimationFrame(drawFrame);
    schedulePin();
    return true;
  }
  /* True while a reset's rows are made a slice at a time (makeRows): the staged rows go into the log once the last is
     made, in the order the rows of a reset made at once would. */
  let makingRows = false;
  /* Runs `fn` in a task of its own after the ones already due, so that a frame and the user's input come first. The
     channel is made when a task is due and closed once none is, so that an idle page holds no open port (a port with
     a listener keeps a Node process that loads this code, as the page's checks do, from ending). */
  const nextTask = (() => {
    if (typeof MessageChannel !== 'function') return (fn) => setTimeout(fn, 0);
    let channel = null;
    const due = [];
    const run = () => {
      const fn = due.shift();
      if (!due.length && channel) { channel.port1.close(); channel = null; }
      if (fn) fn();
    };
    return (fn) => {
      due.push(fn);
      if (!channel) { channel = new MessageChannel(); channel.port1.onmessage = run; }
      channel.port2.postMessage(0);
    };
  })();
  /* Makes the rows of a reset's `items` (upsert) as staged rows, as many as SLICE_MS lets at a time, then calls `done`.
     A short conversation's are all made at once, as the reset comes; a long one's leave the page to the user's clicks
     and keys between slices, and the extension's messages that come meanwhile wait for `done` (gate). */
  function makeRows(items, done) {
    const release = gate.hold();
    makingRows = true;
    const end = () => { makingRows = false; release(); };
    const guard = (fn) => { try { fn(); } catch (err) { end(); throw err; } };
    guard(() => P.inSlices(items, (item) => { resetting = true; try { upsert(item); } finally { resetting = false; } }, {
      budget: SLICE_MS,
      now: () => performance.now(),
      later: (slice) => nextTask(() => guard(slice)),
      done: () => { makingRows = false; try { done(); } finally { end(); } },
    }));
  }
  /* A streaming reply is drawn at the pace P.pacer sets, so that a long one does not take every frame. */
  const pace = P.pacer({
    draw: (e) => { if (e.rendered === e.text) return; drawEntry(e); if (stick) scrollEnd(); },
    now: () => performance.now(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
  });
  /* At the end of a turn, the entries in plainOpen are drawn again with their code coloured. */
  function turnEnded() {
    pace.flush();
    for (const e of plainOpen) scheduleRender(e);
    plainOpen.clear();
    for (const e of unlinked) scheduleRender(e);
  }

  /* ---------- earlier messages ---------- */

  let earlierShown = '';
  /* Gives `target` the keyboard focus without scrolling, for as long as it keeps it, as Claude Code's panel does when
     the button that had it goes. */
  function focusQuietly(target) {
    if (!target || !document.hasFocus()) return;
    if (!target.hasAttribute('tabindex')) {
      target.tabIndex = -1;
      target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true });
    }
    target.focus({ preventScroll: true });
  }
  function paintEarlier() {
    if (!(head && head.earlier === true && caps.earlier === true)) {
      const had = earlierEl.contains(document.activeElement);
      earlierEl.remove();
      earlierShown = '';
      /* The last of them came in: the first row on the screen takes the focus the button had. */
      if (had) { const r = readingAt(); focusQuietly(r && nodes.get(r.id) && nodes.get(r.id).el); }
      return;
    }
    if (log.firstChild !== earlierEl) log.prepend(earlierEl);
    const v = OLDER.view(earlierAsk);
    const key = JSON.stringify(v);
    if (key !== earlierShown) {
      earlierShown = key;
      earlierBtn.replaceChildren(el('span', 'earlier-words', v.button));
      const lost = !v.button && document.activeElement === earlierBtn;
      earlierBtn.hidden = !v.button;
      /* None turned out to be there: the line in the button's place takes its focus. */
      if (lost) focusQuietly(earlierEl);
      earlierNote.classList.toggle('earlier-quiet', v.quiet);
      earlierNote.textContent = v.line;
      earlierNote.title = v.reason;
      earlierNote.hidden = !v.line;
      earlierEl.hidden = !v.line && !v.button;
    }
    /* Rows that do not fill the log ask at once. */
    requestAnimationFrame(askEarlier);
  }
  function loadEarlier() {
    if (earlierAsk.busy) return;
    earlierAsk = { busy: true, error: '' };
    paintEarlier();
    api.postMessage({ type: 'loadEarlier' });
  }
  /* The older messages asked for as the reader comes near the top, or scrolls up at it: `wheelUp` says the ask comes
     from the wheel turned up, set by the listener before the one that asks. */
  let wheelUp = false;
  function askEarlier() {
    const wheel = wheelUp;
    wheelUp = false;
    if (!OLDER.due || !OLDER.due({ offered: !!(head && head.earlier === true && caps.earlier === true), busy: earlierAsk.busy, none: earlierAsk.none,
      error: earlierAsk.error, staged: !!staged.lastChild, held: !!held, top: log.scrollTop, height: log.scrollHeight, view: log.clientHeight, wheel })) return;
    loadEarlier();
  }
  earlierBtn.addEventListener('click', loadEarlier);
  log.addEventListener('wheel', (e) => { if (e.deltaY < 0) wheelUp = true; }, { passive: true });
  log.addEventListener('scroll', askEarlier, { passive: true });
  log.addEventListener('wheel', (e) => { if (e.deltaY < 0) askEarlier(); }, { passive: true });
  /* The row at the top of the log, the one being read, and how far below the log's top it starts. */
  function readingAt() {
    const top = log.getBoundingClientRect().top;
    for (let n = log.firstElementChild; n; n = n.nextElementSibling) {
      if (!nodes.has(n.dataset.id) || !n.getClientRects().length) continue;
      const r = n.getBoundingClientRect();
      const got = P.readingRow([{ id: n.dataset.id, top: r.top - top, bottom: r.bottom - top }]);
      if (got) return got;
    }
    return null;
  }
  /* Puts `entry`'s row, and the rows after it, in the log `offset` below its top, then holds it there while the rows
     staged above it go in. Without its row among the staged ones, the log goes to its end as after any reset. */
  function holdRow(entry, offset) {
    let row = entry.el;
    while (row && row.parentNode !== staged) row = row.parentNode;
    if (!row) return false;
    showStaged(undefined, row);
    held = { el: entry.el, offset };
    log.classList.add('holding');
    log.scrollTop += entry.el.getBoundingClientRect().top - log.getBoundingClientRect().top - offset;
    showStaged(performance.now() + SLICE_MS);
    return true;
  }
  function letGo() {
    held = null;
    log.classList.remove('holding');
  }

  /* ---------- items ---------- */

  /* With `stamped` on a Claude Code page (a reply's row or a call's), the time and what follows it on the line go in a
     box of their own (`stamp`), as Claude Code Plus writes that line as one inline block (claude-time-line.css). */
  function metaRow(cls, stamped) {
    const meta = el('div', `meta${cls ? ` ${cls}` : ''}`);
    const time = el('span', 'time');
    if (stamped && AGENT === 'Claude Code') {
      const stamp = el('span', 'stamp');
      stamp.appendChild(time);
      meta.appendChild(stamp);
      return { meta, time, stamp };
    }
    meta.appendChild(time);
    return { meta, time };
  }

  /* The time each turn's message was sent, which each reply row's delay is measured from. */
  const turnSent = new Map();
  /* Sets a node's text only when it differs: writing the same text still makes the page lay it out again. */
  function put(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }
  /* A row's time, or `shown` in its place, then its delay after the turn's message. */
  function stampIn(target, item, shown) {
    put(target, shown || stamp(item.at));
    delayIn(target, item);
    stampedRow(target, item);
  }
  function delayIn(target, item) {
    const sent = item.turn != null ? turnSent.get(item.turn) : 0;
    let after = target.nextElementSibling && target.nextElementSibling.classList.contains('elapsed') ? target.nextElementSibling : null;
    if (sent && item.at >= sent) {
      if (!after) { after = el('span', 'elapsed'); target.after(after); }
      put(after, seconds(item.at - sent));
    } else if (after) after.remove();
  }
  /* A Claude Code message's time moves once the program says when it recorded it (view-model userMessageTime), which
     can come after the first rows of the reply were drawn: the time lines of the last few turns, by turn, each with the
     item it was written for, so that their delays are measured again from the message's new time (delaysAgain). */
  const turnStamps = new Map();
  const STAMPED_TURNS = 4;
  function stampedRow(target, item) {
    if (item.turn == null) return;
    let rows = turnStamps.get(item.turn);
    if (!rows) {
      rows = new Map();
      turnStamps.set(item.turn, rows);
      if (turnStamps.size > STAMPED_TURNS) turnStamps.delete(turnStamps.keys().next().value);
    }
    rows.set(target, item);
  }
  /* Whether the message row `item` was drawn at another time before (`prev`), the time its turn's delays were measured
     from, on a Claude Code page. */
  const sentMoved = (prev, item) => AGENT === 'Claude Code' && !!prev && prev.kind === 'user' && item.turn != null && prev.turn === item.turn
    && !!prev.at && !!item.at && prev.at !== item.at && turnSent.get(item.turn) === prev.at;
  function delaysAgain(turn) {
    const rows = turnStamps.get(turn);
    if (!rows) return;
    for (const [target, item] of rows) {
      if (target.isConnected) delayIn(target, item);
      else rows.delete(target);
    }
  }

  /* The figures over a call's row (view-model callFigures) at the end of its time line, as Claude Code Plus writes them
     over each tool call, without the parts a setting turns off (P.figuresInto); agentTower.chat.turnFigures hides them
     with the turn's (chat.css). A row of text has the model with its effort there instead (view-model rowModel), as
     Claude Code Plus writes it after the delay of each answer of the model. */
  function callFiguresInto(entry, item) {
    const text = String((item && (item.kind === 'text' ? item.rowModel : item.callFigures)) || '');
    if (!entry.callFigures) {
      if (!text || !entry.time || !entry.time.parentNode) return;
      entry.callFigures = el('span', 'call-figures');
      entry.time.parentNode.appendChild(entry.callFigures);
    }
    P.figuresInto(entry.callFigures, { text, durationMs: 0 }, partsOff());
  }

  /* The tag on a request or tool that came from a subagent. */
  function fromSubagent(target, sub) {
    target.hidden = !sub;
    target.textContent = sub ? `from subagent ${sub.title || sub.childId}` : '';
    target.title = sub ? `Subagent session ${sub.childId}` : '';
  }

  /* A subagent's progress: its title and state, the last thing it did, and its steps on demand. Once it has ended under
     the call that started it, the title line is replaced by the two lines Claude Code writes under its Agent row: the
     start and end times, then how it ended followed by Its steps. */
  function childBox() {
    const c = { box: el('div', 'child'), ended: false };
    c.head = el('div', 'child-head');
    c.title = el('span', 'child-title');
    c.state = el('span', 'child-state');
    c.head.append(el('span', 'child-label', 'Subagent'), c.title, c.state);
    c.last = el('div', 'child-last');
    c.time = el('div', 'child-time');
    c.end = el('div', 'child-end');
    c.endState = el('span', 'child-end-state');
    c.end.append(c.endState);
    c.details = el('details', 'child-steps');
    c.sum = el('summary');
    c.details.append(c.sum);
    c.list = el('div', 'child-list');
    c.list.hidden = true;
    c.details.addEventListener('toggle', () => { c.list.hidden = !c.details.open; if (c.details.open) childList(c); });
    c.box.append(c.head, c.last, c.details, c.list);
    return c;
  }
  function stepRow(e, open) {
    if (e.kind !== 'tool') return el('div', e.kind === 'reasoning' ? 'child-reasoning' : 'child-text', e.text);
    const d = el('details', `child-tool state-${e.state}`);
    const s = el('summary');
    s.append(el('span', 'tool-name', e.name), el('span', 'tool-summary', e.summary || ''), el('span', 'tool-state', TOOL_STATE_WORDS[e.state] || ''));
    d.append(s);
    if (e.result) d.append(el('pre', null, e.result));
    d.dataset.step = e.id || '';
    d.open = open.has(d.dataset.step);
    return d;
  }
  /* The steps' rows; a step unchanged since they were last drawn keeps its row, and a call's row that is drawn again
     stays open if it was. */
  function childList(c) {
    const child = c.child;
    if (!child) return;
    const was = c.drawn;
    const keep = P.keptSteps(was, child);
    const open = new Set(was ? was.rows.filter((r) => r.open && r.dataset.step).map((r) => r.dataset.step) : []);
    const rows = (child.entries || []).map((e, i) => (keep[i] >= 0 ? was.rows[keep[i]] : stepRow(e, open)));
    c.drawn = { dropped: child.dropped || 0, entries: child.entries || [], rows };
    if (child.dropped) {
      if (!c.more) c.more = el('div', 'child-more');
      /* Claude Code's panel says it in these words, with no count; Codex's page keeps the count. */
      c.more.textContent = AGENT === 'Codex' ? `${child.dropped} earlier step${child.dropped === 1 ? '' : 's'} not shown` : 'Older steps are not shown';
    }
    const all = child.dropped ? [c.more, ...rows] : rows;
    const shown = c.list.children;
    if (all.length !== shown.length || all.some((r, i) => shown[i] !== r)) c.list.replaceChildren(...all);
  }
  function fillChild(c, child, result, inCall) {
    c.child = child;
    const ended = P.childEnded(child, inCall);
    if (ended !== c.ended) {
      c.ended = ended;
      if (ended) { c.end.append(c.details); c.box.replaceChildren(c.time, c.end, c.last, c.list); }
      else { c.box.replaceChildren(c.head, c.last, c.details, c.list); }
    }
    c.box.className = `child state-${child.status}${ended ? ' ended' : ''}`;
    c.title.textContent = child.title || 'Subagent';
    const word = `${CHILD_STATE_WORDS[child.status] || ''}${child.error ? `: ${child.error}` : ''}`;
    c.state.textContent = word;
    c.endState.textContent = word;
    c.end.title = child.title ? `Subagent: ${child.title}` : '';
    c.time.textContent = child.since ? `${stamp(child.since)}${child.ended ? `→${clock(child.ended)}` : ''}` : '';
    c.time.hidden = !child.since;
    c.last.textContent = child.last || '';
    c.last.hidden = !P.childLastShown(child, result);
    const n = (child.entries || []).length + (child.dropped || 0);
    c.sum.textContent = `Its steps (${n})`;
    c.details.hidden = !n;
    c.list.hidden = !n || !c.details.open;
    if (c.details.open) childList(c);
  }

  /* The submitted values as one line for the settled card, such as "Color: Red; Notes: fine". */
  function answerText(item, values) {
    const parts = [];
    for (const f of (item && item.fields) || []) {
      const v = values[f.key];
      const label = (x) => ((f.options || []).find((o) => o.value === x) || { label: x }).label;
      let shown = Array.isArray(v) ? v.map(label) : f.type === 'boolean' ? [v ? 'Yes' : 'No'] : v ? [f.options ? label(v) : String(v)] : [];
      const other = f.otherKey && typeof values[f.otherKey] === 'string' ? values[f.otherKey].trim() : '';
      if (other) shown = f.type === 'multi' ? [...shown, other] : [other];
      if (shown.length) parts.push(`${f.title}: ${shown.join(', ')}`);
    }
    return parts.join('; ');
  }

  /* A question field's words on Claude Code's card: { question, header }. Claude Code's engine gives the question as the
     field's title and its short header as its description; Codex's the header as the title and the question as the
     description. */
  const askedWords = (f) => (AGENT === 'Codex' ? { question: f.description || f.title || '', header: f.description ? f.title || '' : '' }
    : { question: f.title || '', header: f.description || '' });
  /* Builds a question's form, one fieldset per field; `values()` reads the answers back. */
  function questionForm(entry, item) {
    const inputs = [];
    const name = (k) => `${item.requestId}:${k}`;
    /* Claude Code's card (ccAskCard): each question under its own words, its answers numbered, and its own answer as
       a last numbered row, Other. */
    const cc = !!entry.ccAsk;
    /* A question's words in `legend` on the new look's card, as the Claude Code panel's new look sets them: a paragraph
       for each part between blank lines; the question itself (the one paragraph, else the first that ends with a question
       mark) large unless it is over 240 characters, marked long once it is over 100; the others plain (claude-look.css).
       The blank lines stay between them, hidden on the open card, so that the words read as before elsewhere. */
    function askedText(legend, words) {
      const parts = String(words || '').trim().split(/\n\s*\n/);
      let big = parts.length === 1 ? 0 : parts.findIndex((p) => /[?\uff1f\u061f]\s*$/.test(p));
      if ((parts[big] || '').length > 240) big = -1;
      parts.forEach((p, n) => {
        if (n) legend.append(el('span', 'q-ask-gap', '\n\n'));
        const part = el('span', n === big ? 'q-ask-part q-ask-large' : 'q-ask-part q-ask-text', p);
        if (n === big && p.length > 100) part.dataset.long = '';
        legend.append(part);
      });
    }
    /* An MCP server's form on a Codex page (entry.formLook), as the Claude Code panel draws one: each field's name over
       it, "(optional)" after the name of one that need not be filled, what it is for under it, one choice of several a
       list to pick from (Choose… at first), a yes or no a box to tick with the field's name beside it. The server's
       words go over the form (codex-timeline.js paintForm). */
    const look = !!entry.formLook;
    const boxes = [];
    for (const f of item.fields || []) {
      const box = el('fieldset', look ? 'q-field q-form-field' : 'q-field');
      boxes.push(box);
      const desc = f.description && f.description !== f.title && f.description !== item.message ? el('div', 'q-desc', f.description) : null;
      if (look) {
        const head = el('legend', 'q-form-label', f.title);
        if (!f.required) head.append(el('span', 'q-optional', ' (optional)'));
        if (f.type !== 'boolean') box.append(head);
      } else if (cc && entry.ccTabs) {
        const head = el('legend');
        askedText(head, askedWords(f).question);
        box.append(head);
      } else box.append(el('legend', null, cc ? askedWords(f).question : `${f.title}${f.required ? ' *' : ''}`));
      if (!cc && !look && !inputs.length && item.message && item.message !== 'Questions') box.append(el('div', 'q-ask', item.message));
      if (!cc && !look && desc) box.append(desc);
      if (look && f.type === 'choice') {
        const pick = el('select', 'q-select');
        pick.name = name(f.key);
        const none = el('option', '', 'Choose\u2026');
        none.value = '';
        pick.append(none);
        for (const o of f.options) { const opt = el('option', '', o.label); opt.value = o.value; pick.append(opt); }
        pick.value = f.default != null ? String(f.default) : '';
        if (f.required) pick.required = true;
        box.append(pick);
        inputs.push(pick);
      } else if (f.type === 'choice' || f.type === 'multi') {
        const defaults = Array.isArray(f.default) ? f.default.map(String) : f.default != null ? [String(f.default)] : [];
        f.options.forEach((o, n) => {
          const label = el('label', 'q-option');
          const i = el('input');
          i.type = f.type === 'choice' ? 'radio' : 'checkbox';
          i.name = name(f.key);
          i.value = o.value;
          i.checked = defaults.includes(o.value);
          if (cc) label.append(el('span', 'q-num', String(n + 1)));
          label.append(i, el('span', null, o.label));
          /* The Claude Code panel's new look writes an answer's description under it even when it says what its name does. */
          if (o.description && (o.description !== o.label || entry.ccTabs)) label.append(el('span', 'q-hint', o.description));
          box.append(label);
          inputs.push(i);
        });
        if (f.otherKey && cc) {
          const row = el('label', 'q-option q-other-row');
          const pick = el('input');
          pick.type = f.type === 'choice' ? 'radio' : 'checkbox';
          pick.name = name(f.key);
          pick.value = '';
          pick.dataset.other = f.otherKey;
          const other = el('input', 'q-other');
          other.type = 'text';
          other.name = name(f.otherKey);
          other.placeholder = 'Other';
          other.setAttribute('aria-label', f.otherLabel || 'Your own answer');
          other.addEventListener('input', () => { if (!entry.ccTabs) pick.checked = !!other.value.trim(); });
          pick.addEventListener('change', () => { if (pick.checked) other.focus(); });
          row.append(el('span', 'q-num', String(f.options.length + 1)), pick, other);
          /* On the Claude Code panel's new look Other is a choice named Other, as the others are; picked, it opens the
             box for the answer under its name, and it is answered once the box has words. */
          if (entry.ccTabs) {
            other.placeholder = 'Type your answer…';
            row.insertBefore(el('span', 'q-other-name', 'Other'), other);
            pick.otherBox = other;
          }
          box.append(row);
          inputs.push(pick, other);
        } else if (f.otherKey) {
          const other = el('input', 'q-other');
          other.type = 'text';
          other.name = name(f.otherKey);
          other.placeholder = f.otherLabel || 'Your own answer';
          box.append(other);
          inputs.push(other);
        }
      } else if (f.type === 'boolean' && f.required && AGENT === 'Codex' && !look) {
        /* A yes-or-no that must be answered is two choices on Codex's form, Yes and No, neither picked at first. */
        for (const [word, value] of [['Yes', 'true'], ['No', 'false']]) {
          const label = el('label', 'q-option');
          const i = el('input');
          i.type = 'radio';
          i.name = name(f.key);
          i.value = value;
          i.checked = f.default === (value === 'true');
          i.dataset.yesNo = '1';
          label.append(i, el('span', null, word));
          box.append(label);
          inputs.push(i);
        }
      } else if (f.type === 'boolean') {
        const label = el('label', 'q-option');
        const i = el('input');
        i.type = 'checkbox';
        i.name = name(f.key);
        i.checked = f.default === true;
        i.dataset.bool = '1';
        label.append(i, el('span', null, look ? f.title : 'Yes'));
        box.append(label);
        inputs.push(i);
      } else {
        const i = el('input', 'q-text');
        /* Codex's form gives an email address, a URL and a date boxes of their own kind. */
        const kind = AGENT === 'Codex' && { email: 'email', uri: 'url', date: 'date' }[f.format];
        i.type = f.type === 'number' || f.type === 'integer' ? 'number' : kind || 'text';
        if (f.type === 'integer') i.step = '1';
        if (f.type === 'number') i.step = 'any';
        if (typeof f.minimum === 'number') i.min = String(f.minimum);
        if (typeof f.maximum === 'number') i.max = String(f.maximum);
        if (f.maxLength) i.maxLength = f.maxLength;
        if (f.default != null) i.value = String(f.default);
        i.name = name(f.key);
        box.append(i);
        inputs.push(i);
      }
      if (look && desc) box.append(desc);
      entry.form.appendChild(box);
    }
    entry.inputs = inputs;
    /* Submit looks idle, as Claude Code draws it, until a choice is picked or a box has text; a yes-or-no counts as answered. */
    const filled = (list) => !list.length || list.some((i) => (i.dataset.bool ? true : i.type === 'radio' || i.type === 'checkbox' ? i.checked && !(i.otherBox && !i.otherBox.value.trim()) : !!i.value.trim()));
    const answered = () => filled(inputs);
    entry.askAnswered = answered;
    if (cc && boxes.length > 1) pageQuestions(entry, boxes, (item.fields || []).map((f, n) => askedWords(f).header || `Q${n + 1}`), (n) => filled([...boxes[n].querySelectorAll('input')]));
    else if (cc && entry.ccTabs && boxes.length === 1) oneQuestionTab(entry, askedWords((item.fields || [])[0] || {}).header);
    const paint = () => {
      entry.submit.classList.toggle('idle', !answered());
      /* The Claude Code panel's new look cannot send one question unanswered: Submit answer waits for its answer. */
      if (entry.ccTabs && !entry.paintPages) entry.submit.disabled = !!entry.sent || !answered();
      if (entry.paintPages) entry.paintPages();
    };
    entry.form.addEventListener('input', paint);
    entry.form.addEventListener('change', paint);
    paint();
    entry.values = () => {
      const out = {};
      for (const f of item.fields || []) {
        const own = inputs.filter((i) => i.name === name(f.key));
        if (f.type === 'choice') out[f.key] = (own.find((i) => i.tagName === 'SELECT' || i.checked) || {}).value || '';
        else if (f.type === 'multi') out[f.key] = own.filter((i) => i.checked && i.value).map((i) => i.value);
        else if (f.type === 'boolean' && own[0] && own[0].dataset.yesNo) out[f.key] = (own.find((i) => i.checked) || {}).value || '';
        else if (f.type === 'boolean') out[f.key] = !!(own[0] && own[0].checked);
        else out[f.key] = own[0] ? own[0].value : '';
        if (f.otherKey) {
          const o = inputs.find((i) => i.name === name(f.otherKey));
          /* On Claude Code's card the words count only while their row, Other, is the one picked. */
          const pick = cc ? own.find((i) => i.value === '' && (i.type === 'radio' || i.type === 'checkbox')) : null;
          out[f.otherKey] = o && (!pick || pick.checked) ? o.value : '';
        }
      }
      return out;
    };
  }

  /* Several questions on Claude Code's card, as its panel's new look shows them: one at a time under a row of their
     headers (`labels`), each marked once answered (`isAnswered(n)`), Left and Right going between them; picking an
     answer of one goes on to the next after 300 ms; while another is unanswered the main button is Next question and
     takes you to it, and beside it says how many are answered. */
  function pageQuestions(entry, boxes, labels, isAnswered) {
    entry.el.classList.add('q-paged');
    const tabs = el('div', 'q-tabs');
    tabs.setAttribute('role', 'tablist');
    const tabList = labels.map((label, n) => {
      const t = el('button', 'q-tab');
      t.type = 'button';
      t.setAttribute('role', 'tab');
      t.append(el('span', 'q-tab-label', label));
      t.addEventListener('click', (e) => {
        e.stopPropagation();
        /* On a card folded to its head a header opens it first, as the panel's does. */
        if (entry.askFolded && entry.foldAsk) { if (entry.toggleAsk) entry.toggleAsk(false, e.detail > 0); else entry.foldAsk(false); }
        const from = entry.qPage;
        show(n);
        /* On a Claude Code page a header that goes to another question takes the focus on to that question's answer,
           as the panel's does; the header of the question shown keeps it. */
        if (AGENT !== 'Codex' && entry.qPage !== from) focusAnswer(entry.qPage);
      });
      return t;
    });
    tabs.append(...tabList);
    /* The Claude Code panel's new look has no title over the headers: they are the card's first row, beside its fold
       and cancel buttons. */
    if (entry.ccTabs && entry.askHead) entry.askHead.insertBefore(tabs, entry.askTitle);
    else entry.form.prepend(tabs);
    entry.qCount = el('span', 'q-count');
    entry.actions.prepend(entry.qCount);
    entry.qPage = 0;
    let timer = 0;
    /* The answer just picked on the new look's card, filled until the card goes on from it (chat.css q-confirming). */
    let confirming = null;
    /* Whether the question of the answer just picked had no answer before it, which keeps Next question from being
       pressed until the card goes on, as the panel's does. */
    let freshPick = false;
    /* Which questions were answered as the card last saw them, for freshPick. */
    let answeredBefore = boxes.map((_, i) => isAnswered(i));
    function unconfirm() {
      if (confirming) confirming.classList.remove('q-confirming');
      confirming = null;
      freshPick = false;
    }
    /* Ends the wait after a pick: the card does not go on. */
    function cancelPick() {
      clearTimeout(timer);
      timer = 0;
      unconfirm();
    }
    function show(n) {
      /* On a Claude Code page the 300 ms after a pick run on while another question is shown by its header or by Left
         and Right, as the panel's do; only Next question ends them (entry.showQuestion). */
      if (!entry.ccTabs) cancelPick();
      const from = entry.qPage;
      entry.qPage = Math.max(0, Math.min(boxes.length - 1, n));
      boxes.forEach((b, i) => { b.hidden = i !== entry.qPage; });
      /* On a Claude Code page another question starts at the top of the card, as the panel's does: the question and
         every box around it up to the card scrolled back to their start. */
      if (entry.ccTabs && entry.qPage !== from) for (const box of cardLayers(boxes[entry.qPage])) box.scrollTop = 0;
      paintPages();
    }
    /* Node `from` and each element around it up to the card; none when the card does not hold it. */
    function cardLayers(from) {
      const out = [];
      for (let node = from; node; node = node.parentElement) {
        out.push(node);
        if (node === entry.el) return out;
      }
      return [];
    }
    /* Puts the focus on question `n`'s picked answer, else on its first. On a Claude Code page the first answer takes
       it where the question stands, the card's scroll kept, as the panel's does; a picked one is scrolled into view. */
    function focusAnswer(n) {
      const choices = [...boxes[n].querySelectorAll('input')].filter((i) => i.type === 'radio' || i.type === 'checkbox');
      const picked = choices.find((i) => i.checked);
      const to = picked || choices[0];
      if (!to) return;
      const kept = !picked && entry.ccTabs ? cardLayers(to).map((box) => [box, box.scrollTop]) : [];
      to.focus();
      for (const [box, top] of kept) box.scrollTop = top;
    }
    /* Shows question `n` for Left, Right and Next question, the focus going on to its answer (focusAnswer) as the Claude
       Code panel's does once the question shown changes: not on a Codex page, nor while the page has no focus, nor
       while the focus is in a text box or the find bar that is still shown. */
    function turnTo(n) {
      const from = entry.qPage;
      show(n);
      const doc = entry.el.ownerDocument;
      if (entry.qPage === from || !doc || AGENT === 'Codex' || !doc.hasFocus()) return;
      const at = doc.activeElement;
      const typing = !!at && ((at.tagName === 'INPUT' && at.type !== 'radio' && at.type !== 'checkbox') || at.tagName === 'TEXTAREA' || at.isContentEditable === true || (typeof at.closest === 'function' && !!at.closest('[data-find-in-chat]')));
      if (typing && (typeof at.checkVisibility !== 'function' || at.checkVisibility())) return;
      focusAnswer(entry.qPage);
    }
    /* The question Next question goes to: the first unanswered one after this one, else before it. */
    entry.nextQuestion = () => {
      const open = boxes.map((_, i) => i).filter((i) => i !== entry.qPage && !isAnswered(i));
      const n = open.find((i) => i > entry.qPage);
      return n !== undefined ? n : open.length ? open[0] : -1;
    };
    entry.showQuestion = (n) => { cancelPick(); turnTo(n); };
    function paintPages() {
      const done = boxes.filter((_, i) => isAnswered(i)).length;
      tabList.forEach((t, i) => {
        const on = i === entry.qPage;
        t.classList.toggle('active', on);
        t.classList.toggle('answered', isAnswered(i));
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.setAttribute('aria-label', isAnswered(i) ? `${labels[i]} (answered)` : labels[i]);
      });
      const next = entry.nextQuestion();
      put(entry.submit, next >= 0 ? 'Next question' : 'Submit answers');
      put(entry.qCount, done > 0 && done < boxes.length ? `${done} of ${boxes.length} answered` : '');
      /* The Claude Code panel's new look writes how many are answered inside the main button, at its right end, and
         only lets the button (and Enter) go on once the question shown is answered, or send once all of them are. */
      const ready = next >= 0 ? isAnswered(entry.qPage) && !(entry.ccTabs && freshPick) : done === boxes.length;
      if (entry.ccTabs) {
        if (entry.qCount.parentNode !== entry.submit) entry.submit.append(entry.qCount);
        /* Its words in a span of their own, over a hidden copy of the button's words that keeps their room
           (claude-look.css): the count shows on the words' line at the button's right end while both fit, and not at
           all once they do not. */
        entry.qCount.dataset.besideLabel = next >= 0 ? 'Next question' : 'Submit answers';
        const said = entry.qCount.textContent;
        if (said && !entry.qCount.querySelector('.q-count-words')) {
          entry.qCount.textContent = '';
          entry.qCount.append(el('span', 'q-count-words', said));
        }
        entry.submit.disabled = !!entry.sent || !ready;
      }
      if (entry.hint && !(entry.item && entry.item.decision)) {
        const sends = entry.ccTabs ? ready : done > 0;
        put(entry.hint, next >= 0 ? (isAnswered(entry.qPage) ? 'Enter to continue · Esc to cancel' : 'Esc to cancel') : sends ? 'Enter to submit · Esc to cancel' : 'Esc to cancel');
      }
    }
    entry.paintPages = paintPages;
    /* What in the questions has the focus, for the move to the next question. */
    let focused = null;
    entry.form.addEventListener('focusin', (e) => { focused = e.target; });
    entry.form.addEventListener('focusout', () => { focused = null; });
    /* Words typed into Other's box answer its question without a change of a choice. */
    entry.form.addEventListener('input', (e) => {
      const t = e.target;
      if (t && t.type === 'text') answeredBefore = boxes.map((_, i) => isAnswered(i));
    });
    entry.form.addEventListener('change', (e) => {
      const t = e.target;
      const was = answeredBefore;
      answeredBefore = boxes.map((_, i) => isAnswered(i));
      if (!t || t.type !== 'radio' || !t.checked || t.dataset.other || entry.qPage >= boxes.length - 1) return;
      /* On a Claude Code page a pick while the card waits to go on from another is the answer, but the wait and its mark
         stay with the first pick, as the panel's do. */
      if (entry.ccTabs && timer) return;
      const from = entry.qPage;
      cancelPick();
      if (entry.ccTabs) {
        confirming = t.closest('.q-option');
        if (confirming) confirming.classList.add('q-confirming');
        freshPick = !was[from];
        if (freshPick) paintPages();
      }
      timer = setTimeout(() => {
        timer = 0;
        unconfirm();
        if (entry.sent) return;
        /* Codex's card stays on another question shown meanwhile; a Claude Code page's goes on from the question picked
           to the one after it even then, as the panel's does. */
        if (!entry.ccTabs && entry.qPage !== from) return;
        /* The focus on the questions goes on with them to the next one's picked answer, else its first, as the panel's
           does, rather than being lost with the question it hides. */
        const held = !!focused && (entry.ccTabs ? entry.form.contains(focused) : boxes[from].contains(focused));
        const at = entry.qPage;
        show(from + 1);
        if (held && entry.qPage !== at) focusAnswer(entry.qPage);
      }, 300);
    });
    (entry.ccTabs ? entry.el : entry.form).addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      /* A Claude Code page's card turns its questions whatever key is held with Left or Right, and none while it is
         folded to its head, as the panel's does; a Codex page's only with no key held. */
      if (entry.ccTabs ? entry.askFolded : e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (e.target && e.target.matches && e.target.matches('input[type="text"], textarea')) return;
      const n = entry.qPage + (e.key === 'ArrowRight' ? 1 : -1);
      if (n < 0 || n >= boxes.length) return;
      e.preventDefault();
      e.stopPropagation();
      turnTo(n);
    });
    show(0);
  }
  /* One question on Claude Code's card in the panel's new look: its header alone heads the card, beside the fold and
     cancel buttons, and the question is read under it. While the card is folded the header is a button in the tab
     order that opens it and hands the focus on to the fold button, as the panel's does. */
  function oneQuestionTab(entry, header) {
    if (!entry.askHead || !header) return;
    const tabs = el('div', 'q-tabs q-tabs-one');
    const t = el('button', 'q-tab q-tab-one');
    t.type = 'button';
    t.tabIndex = entry.askFolded ? 0 : -1;
    t.append(el('span', 'q-tab-label', header));
    t.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!entry.askFolded || !entry.foldAsk) return;
      if (entry.toggleAsk) entry.toggleAsk(false, e.detail > 0); else entry.foldAsk(false);
      if (entry.askFoldButton) entry.askFoldButton.focus();
    });
    entry.askOneTab = t;
    tabs.append(t);
    entry.askHead.insertBefore(tabs, entry.askTitle);
    /* The card and its questions are watched while it waits, so that the header comes back once they no longer fit
       and is cut again once they do (ccAskCard paintOneHead): in the next frame, as cutting it changes the card's own
       size, which a ResizeObserver does not take back while it is telling of that card. */
    if (entry.ccTabs && typeof ResizeObserver === 'function' && typeof requestAnimationFrame === 'function') {
      let asked = 0;
      entry.oneHeadWatch = new ResizeObserver(() => {
        if (!asked) asked = requestAnimationFrame(() => { asked = 0; entry.paintOneHead(); });
      });
      entry.oneHeadWatch.observe(entry.el);
      entry.oneHeadWatch.observe(entry.form);
    }
  }

  /* An answered question's row, as the Claude Code panel's new look draws it: its time
     and figures over it (callFiguresInto), "Question", then "Answered" and an arrow at the right that folds away the
     box under it and brings it back, and the box holding the question with the answer picked and Show all options. */
  function answeredRow(entry) {
    entry.qBox = el('div', 'q-box');
    entry.form.replaceWith(entry.qBox);
    entry.qBox.append(entry.form, entry.allBtn);
    entry.askState = el('button', 'q-state');
    entry.askState.type = 'button';
    entry.askWords = el('span', null, 'Answered');
    entry.askState.append(entry.askWords, el('span', 'chev'));
    entry.askState.setAttribute('aria-expanded', 'true');
    entry.askState.title = 'Fold the answer';
    entry.heading.addEventListener('click', () => {
      if (!entry.el.classList.contains('settled') || !entry.el.classList.contains('decision-answered') && !entry.el.classList.contains('q-declined')) return;
      entry.askShut = !entry.askShut;
      entry.el.classList.toggle('q-shut', entry.askShut);
      entry.askState.setAttribute('aria-expanded', entry.askShut ? 'false' : 'true');
      entry.askState.title = entry.askShut ? 'Show the answer' : 'Fold the answer';
    });
  }
  /* Show all options on an answered question once `unpicked` choices are left out of it: only from two, as the Claude
     Code panel's new look shows every choice when one is left out. */
  function paintAllOptions(entry, decided, unpicked) {
    const folds = unpicked > 1;
    entry.allBtn.hidden = !folds;
    entry.allBtn.textContent = entry.allOptions ? 'Show only the answer' : 'Show all options';
    entry.allBtn.setAttribute('aria-expanded', entry.allOptions ? 'true' : 'false');
    entry.el.classList.toggle('q-all', decided && (!!entry.allOptions || (!folds && unpicked > 0)));
    entry.el.classList.toggle('q-shut', decided && !!entry.askShut);
  }
  /* A Claude Code question as Claude Code's panel shows it: a card that stays right above the message box while it
     waits (dockAsk), headed by the question with buttons that fold it to that line and that cancel it, its answers
     numbered (keys 1 to 9 pick one), "Submit answer" and "Esc to cancel". Once answered, it goes back to its place in the
     log as the answered row. */
  function ccAskCard(entry) {
    entry.ccAsk = true;
    entry.el.classList.add('cc-ask');
    /* A Claude Code page in the new look heads the card with the questions' headers (pageQuestions, oneQuestionTab). */
    entry.ccTabs = AGENT === 'Claude Code' && NEW_LOOK;
    entry.el.classList.toggle('cc-tabs', entry.ccTabs);
    entry.askHead = el('div', 'q-card-head');
    entry.askTitle = el('span', 'q-card-title');
    const fold = el('button', 'q-card-fold');
    fold.type = 'button';
    fold.append(icon('chevron-down'));
    const states = typeof CS !== 'undefined' ? CS : null;
    /* Folds the card to its head (`on`) or opens it again; its fold button does it, and so does a header clicked while
       it is folded (pageQuestions, oneQuestionTab). The one question's header is in the tab order only while folded.
       On a Claude Code page the fold button is named Collapse, and Expand once folded, as the panel's new look names it
       for the pointer and for a screen reader alike. */
    entry.foldAsk = (on) => {
      entry.askFolded = on;
      entry.el.classList.toggle('q-folded', on);
      fold.replaceChildren(icon(on ? 'chevron-up' : 'chevron-down'));
      if (entry.ccTabs) {
        fold.title = on ? 'Expand' : 'Collapse';
        fold.setAttribute('aria-label', fold.title);
      } else fold.title = on ? 'Show the question' : 'Fold the question to its title';
      fold.setAttribute('aria-expanded', on ? 'false' : 'true');
      if (entry.askOneTab) entry.askOneTab.tabIndex = on ? 0 : -1;
      if (entry.paintOneHead) entry.paintOneHead();
    };
    /* The fold pressed (`on`), `withPointer` by a click: on a Claude Code page the question waiting first folds over the
       box and opens in its place, as a request's card does (CS), the button keeping the focus it had. */
    entry.toggleAsk = (on, withPointer) => {
      if (!states || !entry.item) { entry.foldAsk(on); return; }
      const kept = document.activeElement === fold;
      setFolded(entry.item.requestId, on);
      states.folded(entry, on, withPointer);
      fill(entry, entry.item);
      if (kept && document.activeElement !== fold && document.activeElement !== input) fold.focus({ preventScroll: true });
    };
    entry.askFoldButton = fold;
    /* One question's header on the new look's card while it is open and its question fits without scrolling: cut to
       nothing, the row of the fold and cancel buttons laid over the card's top right corner (claude-look.css
       data-one-head), as the panel's new look draws it; back in its row while the card scrolls. Whether it fits is read
       as the card would be with the row out of the way: its height less the room the row takes over the questions. */
    entry.paintOneHead = () => {
      const card = entry.el;
      const open = !!entry.askOneTab && !entry.askFolded && card.classList.contains('docked') && !(entry.item && entry.item.decision);
      if (!open && entry.oneHeadWatch && entry.item && entry.item.decision) { entry.oneHeadWatch.disconnect(); entry.oneHeadWatch = null; }
      if (!open || typeof getComputedStyle !== 'function' || typeof card.scrollHeight !== 'number') { delete card.dataset.oneHead; return; }
      const cut = card.dataset.oneHead === 'cut';
      const above = cut ? 0 : entry.form.getBoundingClientRect().top - card.getBoundingClientRect().top - card.clientTop
        - (parseFloat(getComputedStyle(card).paddingTop) || 0) + card.scrollTop;
      /* Where the questions scroll in a box of their own (claude-ask-room.css), the card itself does not: they fit while
         that box does not scroll either. */
      const box = entry.form;
      const boxFits = typeof box.scrollHeight !== 'number' || box.scrollHeight <= box.clientHeight + 1;
      if (card.scrollHeight - above <= card.clientHeight + 1 && boxFits) card.dataset.oneHead = 'cut';
      else delete card.dataset.oneHead;
    };
    /* Whether the press of the fold button is a pointer's, pressed down on it, rather than a key's. */
    let pressed = false;
    fold.addEventListener('pointerdown', (e) => { pressed = e.pressure > 0 || e.pointerType !== 'mouse'; });
    fold.addEventListener('click', (e) => {
      e.stopPropagation();
      const folding = !entry.askFolded;
      const doc = entry.el.ownerDocument || (typeof document !== 'undefined' ? document : null);
      const held = !!doc && entry.el.contains(doc.activeElement);
      const byPointer = pressed && !!e.pointerType;
      pressed = false;
      /* On a Claude Code page the question waiting first folds over the box and opens in its place (CS), which says the
         box is back and hands it the focus on a pointer's press as it folds. */
      if (states) { entry.toggleAsk(folding, byPointer); return; }
      entry.foldAsk(folding);
      /* Folded from the card, the panel's new look says the message box is back, and a pointer's press hands the focus
         on to it; a key's leaves it on the fold button. */
      if (!folding || !entry.ccTabs || !held) return;
      if (typeof sayToReader === 'function') sayToReader('Waiting for your answer. The message box is back.');
      const box = byPointer && doc.getElementById ? doc.getElementById('input') : null;
      if (box) setTimeout(() => { if (entry.askFolded) box.focus(); }, 0);
    });
    if (entry.ccTabs) {
      fold.title = 'Collapse';
      fold.setAttribute('aria-label', 'Collapse');
    } else fold.title = 'Fold the question to its title';
    fold.setAttribute('aria-expanded', 'true');
    const close = el('button', 'q-card-close');
    close.type = 'button';
    close.title = 'Cancel';
    close.setAttribute('aria-label', 'Cancel');
    close.append(icon('close'));
    close.addEventListener('click', (e) => { e.stopPropagation(); if (!entry.cancel.disabled) answerAsk(entry, false); });
    /* Folded, the new look's card says it waits between its headers and its fold button, words a screen reader does
       not read (claude-folded-ask.css). */
    entry.askHead.append(entry.askTitle, fold, close);
    if (entry.ccTabs) {
      const wait = el('span', 'q-card-wait');
      wait.setAttribute('aria-hidden', 'true');
      entry.askHead.insertBefore(wait, fold);
    }
    entry.heading.before(entry.askHead);
    entry.cancel.hidden = true;
    put(entry.hint, 'Esc to cancel');
    /* Once an answer is picked, the line says Enter sends it, as the Claude Code panel's new look writes it. */
    /* On the new look Other picked with nothing in its box is no answer yet, and words typed into it are one. */
    const sayEnter = () => {
      if (entry.paintPages) return;
      const has = entry.ccTabs && entry.askAnswered ? entry.askAnswered() : !!entry.form.querySelector('input:checked');
      put(entry.hint, has ? 'Enter to submit · Esc to cancel' : 'Esc to cancel');
    };
    if ((NEW_LOOK || AGENT === 'Codex') && entry.form) entry.form.addEventListener('change', sayEnter);
    if (entry.ccTabs && entry.form) entry.form.addEventListener('input', sayEnter);
    /* The arrow keys on the new look's card, as its panel takes them: Up and Down move the focus to the answer of the
       question shown above or below the one that has it, from the last round to the first, from the headers' row to the
       first or the last, and pick nothing; Enter on an answer not picked picks it, as Space does. The answers are radio
       buttons, whose own arrow keys pick as they move, Left and Right too where there is no question to go to: on the
       card no arrow key picks. Not while the question is folded, nor in Other's box. */
    /* The answer of several a pick has just unticked, until the focus leaves an answer (answerKeys). */
    if (entry.ccTabs && entry.form) {
      entry.form.addEventListener('change', (e) => { const t = e.target; entry.askUnticked = t && t.type === 'checkbox' && !t.checked ? t : null; });
      entry.form.addEventListener('focusout', () => { entry.askUnticked = null; });
    }
    /* Whether the question of answer `t` is answered. */
    const fieldAnswered = (t) => {
      const field = t.closest && t.closest('.q-field');
      return !!field && [...field.querySelectorAll('input')].some((i) => (i.type === 'radio' || i.type === 'checkbox') && i.checked && !(i.otherBox && !i.otherBox.value.trim()));
    };
    if (entry.ccTabs) entry.el.addEventListener('keydown', (e) => {
      const t = e.target;
      const choice = !!t && t.tagName === 'INPUT' && (t.type === 'radio' || t.type === 'checkbox');
      /* A letter typed on the folded card goes to the message box, as on the panel's. */
      if (t && entry.askFolded && t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA' && t.isContentEditable !== true
        && (e.isComposing || e.key === 'Dead' || (/^[^\s\d]$/u.test(e.key) && !e.metaKey && (!e.ctrlKey || (typeof e.getModifierState === 'function' && e.getModifierState('AltGraph')))))) {
        const doc = entry.el.ownerDocument || (typeof document !== 'undefined' ? document : null);
        const box = doc && doc.getElementById ? doc.getElementById('input') : null;
        if (box) box.focus();
        return;
      }
      if (!t || entry.askFolded || (!choice && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'))) return;
      if (!entry.askHead.contains(t) && !entry.form.contains(t)) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { if (t.type === 'radio') e.preventDefault(); return; }
      if (e.key === 'Enter' && choice) {
        const held = e.ctrlKey || e.metaKey || e.altKey;
        /* On the answer of several a pick just unticked, while its question is still answered, Enter is the card's (it
           goes on or sends) rather than ticking it again, as on the panel's. */
        if (!t.checked && !held && t === entry.askUnticked && fieldAnswered(t)) return;
        if (!t.checked) { e.preventDefault(); e.stopPropagation(); t.click(); return; }
        /* On an answer picked Enter is the card's, sending the answers as they were before it; with Ctrl, Alt or Cmd it
           unticks an answer of several and sends nothing, and with Shift it is Enter, as on the panel's. */
        if (held) { e.preventDefault(); e.stopPropagation(); if (t.type === 'checkbox') t.click(); return; }
        if (e.shiftKey) { e.preventDefault(); e.stopPropagation(); answerAsk(entry, true); }
        return;
      }
      if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || (e.altKey && (e.ctrlKey || e.metaKey))) return;
      const shown = [...entry.form.querySelectorAll('.q-field')].find((f) => !f.hidden);
      const answers = shown ? [...shown.querySelectorAll('input')].filter((i) => i.type === 'radio' || i.type === 'checkbox') : [];
      if (!answers.length) return;
      e.preventDefault();
      e.stopPropagation();
      const at = answers.indexOf(t);
      answers[e.key === 'ArrowUp' ? (at <= 0 ? answers.length - 1 : at - 1) : (at >= answers.length - 1 ? 0 : at + 1)].focus();
    });
    /* Out of the log the log's own click handling does not see its buttons. */
    entry.el.addEventListener('click', (e) => {
      if (entry.el.parentElement !== dock) return;
      const b = e.target.closest && e.target.closest('button.q-submit');
      if (b) { e.stopPropagation(); answerAsk(entry, true); }
    });
  }
  /* Puts a Claude Code question's card above the message box while it waits (`on`), and back where it was in the log. */
  function dockAsk(entry, on) {
    if (on) {
      entry.el.classList.add('docked');
      if (entry.el.parentElement === dock) return;
      if (!entry.askSlot) { entry.askSlot = el('div', 'q-slot'); entry.askSlot.hidden = true; }
      if (entry.el.parentElement) entry.el.replaceWith(entry.askSlot);
      /* Over what a Codex page puts over the message box (Work locally), as its requests stand over it. */
      const over = AGENT === 'Codex' ? [...dock.children].find((c) => c.classList && c.classList.contains('cx-where')) : null;
      dock.insertBefore(entry.el, over || form);
      entry.el.classList.add('docked');
      return;
    }
    if (entry.el.parentElement !== dock) return;
    entry.el.classList.remove('docked', 'q-folded');
    if (entry.askSlot && entry.askSlot.parentElement) entry.askSlot.replaceWith(entry.el);
    else entry.el.remove();
  }
  /* The open Claude Code question above the message box, when there is one. */
  function dockedAsk() {
    for (const e of nodes.values()) if (e.ccAsk && e.el.parentElement === dock && e.item && !e.item.decision && !e.sent) return e;
    return null;
  }
  /* Answers question `entry` with what its form holds (`accepting`), or cancels it. */
  function answerAsk(entry, accepting) {
    if (!entry || !entry.values || !entry.item) return;
    if (accepting && entry.ccTabs && entry.submit.disabled) return;
    /* With another question unanswered, the main button and Enter go on to it. */
    if (accepting && entry.nextQuestion && entry.nextQuestion() >= 0) { entry.showQuestion(entry.nextQuestion()); return; }
    entry.submit.disabled = true;
    entry.cancel.disabled = true;
    const values = accepting ? entry.values() : {};
    if (accepting) entry.answerText = answerText(entry.item, values);
    api.postMessage({ type: 'question', requestId: entry.item.requestId, action: accepting ? 'accept' : 'cancel', values });
    entry.sent = true;
    noteAsks();
  }

  /* The form filled in as `item.answer` says (A.answeredInput). */
  function restoreAnswer(entry, item) {
    for (const i of entry.inputs || []) Object.assign(i, A.answeredInput(i, item.answer, item.requestId));
  }

  /* P.inputText(raw) for a tool row, cached on the entry until the raw input changes. */
  function shownInput(entry, raw) {
    if (entry.inputText === undefined || entry.inputRaw !== raw) { entry.inputRaw = raw; entry.inputText = P.inputText(raw); }
    return entry.inputText;
  }
  /* A call's output on its row, a command's cut short while it is long and the row has not been asked for all of it. */
  /* Row `entry`'s box for the words you gave when you declined its call, made the first time there are some: "You:"
     for a screen reader, then the words. Hidden without any. */
  function paintDeclinedWords(entry, words) {
    if (!words && !entry.declinedBox) return;
    if (!entry.declinedBox) {
      entry.declinedBox = el('div', 'declined-words');
      const lead = el('span', 'declined-lead');
      lead.append(el('b', '', 'You:'), ' ');
      entry.declinedText = el('span', 'declined-text');
      entry.declinedBox.append(lead, entry.declinedText);
      entry.outBox.after(entry.declinedBox);
    }
    entry.declinedBox.hidden = !words;
    if (entry.declinedText.textContent !== words) entry.declinedText.textContent = words;
  }
  function showOutput(entry, result) {
    const it = entry.item || {};
    /* A Monitor that started shows the panel's one line for it in place of what the program said (MR). */
    const began = MR && it.name === 'Monitor' && MR.command(it.input) ? MR.started(result, it.state) : null;
    if (began) result = MR.startedLine(began);
    /* So does a Bash or PowerShell call that runs on in the background, its Show output the task's details (BGS, which
       is undeclared where a check runs this on its own). */
    if (!began && typeof BGS !== 'undefined' && BGS && backgroundLine(entry, it, result)) return;
    if (entry.outBox) entry.outBox.classList.toggle('started-line', !!began);
    /* The exit code the row ends with is not written again here (P.exitLess). */
    if (entry.exitAtEnd) result = P.exitLess(it.name, result);
    /* A long output folds as the Claude Code panel's new look folds it (P.headFold), with Open in editor beside the
       button and after the whole output once it shows. */
    /* A PowerShell call's output on a Claude Code page is a command's, as the panel draws it (ClaudeOutLines). */
    const ps = AGENT === 'Claude Code' && it.name === 'PowerShell';
    const shell = P.isShell(it.name) || ps;
    /* On a Claude Code or OpenCode page, what a command that did not fail printed is drawn line by line, as the panel's
       new look draws it (window.ClaudeOutLines). */
    const OL = AGENT !== 'Codex' && shell && it.state !== 'error' ? window.ClaudeOutLines : null;
    /* There it also folds as the panel's new look folds it: a listing's first lines over the count of the rest, any
       other command's first and last lines about a row with the count (ClaudeOutLines.foldOf). */
    const CF = OL;
    const command = P.commandOf(it.input);
    if (CF) result = CF.trimmed(result);
    /* There a git command's warnings about line endings, more than three, fold into one line over the rest, and git
       status leaves its advice out of an output that folds, as the panel does (window.ClaudeOutHints). */
    const OH = CF && window.ClaudeOutHints ? window.ClaudeOutHints : null;
    const warned = OH ? OH.warnings(command, result) : null;
    if (warned) result = warned.rest;
    if (window.ClaudeOutHints && AGENT !== 'Codex') window.ClaudeOutHints.paintWarnings(entry, warned, () => api.postMessage({ type: 'openToolPart', itemId: it.id, part: 'output' }));
    /* A unified diff a listing command printed has its lines marked by kind, and the lines about its file folded over
       its hunk, as the panel draws it (window.ClaudeOutDiff). */
    const OD = CF && window.ClaudeOutDiff && OL.listsOnly(command, true) ? window.ClaudeOutDiff : null;
    const diffKinds = OD ? OD.kinds(command, result.split('\n')) : null;
    const foldOf = (text) => {
      if (!CF) return P.headFold(text);
      const base = OH ? OH.fold(command, text, CF.foldOf(command, text, ps)) : CF.foldOf(command, text, ps);
      return diffKinds ? OD.fold(command, text, base) : base;
    };
    /* A command still running on a Codex page shows all it printed so far, which the Codex timeline keeps to its end
       (CodexTimeline paintLiveOutput): it is written once, not first folded here. */
    const live = !!CT && shell && it.state === 'running';
    /* Once the count of a fold over the middle of a command that does not only list is pressed, the page shows more of
       the middle at each press, with Show less, as the panel's new look does (window.ClaudeOutTail). */
    const TF = CF && window.ClaudeOutTail ? window.ClaudeOutTail : null;
    const tailed = !!TF && !OL.listsOnly(command, true, ps ? CF.linesOf(result) : undefined);
    const again = () => { const declined = P.outcomeOf(AGENT, entry.item); showOutput(entry, declined ? declined.reason : (entry.item && entry.item.result) || ''); };
    if (tailed && TF.show(entry, result, command, again)) return;
    if (window.ClaudeOutTail) window.ClaudeOutTail.clear(entry);
    let fold = shell && !entry.outAll && !live ? foldOf(result) : null;
    /* On a Claude Code page each press of a listing's count shows some more of its lines left out (ClaudeOutLines.unfold). */
    entry.outSteps = !!CF;
    if (fold && CF && entry.outPresses && (!fold.tail || fold.diff)) { fold = fold.hints || fold.diff ? null : CF.unfold(fold, entry.outPresses); if (!fold) entry.outAll = true; }
    /* What a command that failed printed, a PowerShell call's too, is drawn line by line there, its errors in the error
       ink (window.ClaudeFailedOut). */
    const FO = AGENT !== 'Codex' && it.state === 'error' && window.ClaudeFailedOut
      && window.ClaudeFailedOut.takes(it.name, shell && entry.exitAtEnd, result) ? window.ClaudeFailedOut : null;
    if (!FO && window.ClaudeFailedOut) window.ClaudeFailedOut.clear(entry);
    if (!OL) {
      if (window.ClaudeOutLines) window.ClaudeOutLines.clear(entry);
      if (!FO) setText(entry, 'outShown', entry.outPre, fold ? fold.head : result);
    }
    /* A started Monitor's line has its links (MST). */
    if (began && MST) MST.paint(entry.outPre, began, monitorLinks(entry));
    else if (MR && MST && entry.outPre) MST.clear(entry.outPre);
    /* A failed command's output, a line at a time (window.ClaudeShellFailure), on every page, where ClaudeFailedOut
       does not draw it. */
    if (!OL && !FO && shell && it.state === 'error' && !fold && window.ClaudeShellFailure) window.ClaudeShellFailure.paint(entry, result);
    entry.outMore.hidden = !fold;
    entry.outOpen.hidden = !(shell && (fold || (entry.outAll && foldOf(result))));
    if (fold) {
      put(entry.outMore, CF ? CF.moreWords(fold.hidden) : `${fold.hidden} more line${fold.hidden === 1 ? '' : 's'}`);
      entry.outMore.title = 'Show the whole output';
    }
    if (OL) {
      OL.paint(entry, fold ? fold.head : result, command, !!fold, !!entry.outAll,
        CF ? { total: fold ? fold.total : CF.linesOf(result).length, tail: fold && fold.tail, rest: fold && fold.rest, ...(ps ? { ps: CF.linesOf(result) } : {}) } : undefined);
      if (OH) OH.hide(entry.outPre, fold);
      if (OH) entry.outPre.classList.toggle('out-status', OH.status(command, result, CF.foldOf(command, result, ps)));
      if (window.ClaudeOutDiff) window.ClaudeOutDiff.paint(entry.outPre, result.split('\n'), diffKinds, fold, window.ClaudeCardDiff && window.ClaudeCardDiff.marksOf);
      /* A folder's listing as PowerShell prints it is drawn in its columns, which a narrow box leaves out, until its
         count is pressed, as the panel draws it (window.ClaudeOutTable). */
      if (window.ClaudeOutTable) window.ClaudeOutTable.paint(entry.outPre, !diffKinds && !entry.outAll && !entry.outPresses);
    }
    if (tailed) TF.footOf(entry, again);
    /* On a Claude Code or OpenCode page (CF) a listing's output, folded under the box, is drawn as tall as the lines
       it shows once its count is pressed, all of them or some more at each press, under Show less
       (ClaudeOutLines.less); an output folded over its middle has ClaudeOutTail's, and a diff whose lines about its
       file were folded the foot's Show less (ClaudeOutLess.foot). */
    if (window.ClaudeOutLines && window.ClaudeOutLines.less) window.ClaudeOutLines.less(entry, !!CF && !tailed && !live && ((!!entry.outAll && !!foldOf(result) && !foldOf(result).diff) || (fold && entry.outPresses > 0 && !fold.tail)));
    if (FO) FO.paint(entry, { text: fold ? fold.head : result, all: result, folded: !!fold, whole: !!entry.outAll, opens: FO.opens(it.result) });
    /* Under the whole output of any other command on a Claude Code page, a short listing's or a failed one's, the count's
       button says Show less (ClaudeOutLess.foot). */
    if (OF && shell) OF.foot(entry, !!entry.outAll && !tailed && !(entry.outLess && entry.outLess.isConnected));
  }
  /* What keep planning sent, in the OUT box of the plan call's row (planFeedbackParts): its words, then "Comments (N)",
     each comment with its number, the words it is on, cut to 80 characters, and what it says. */
  function showPlanFeedback(entry, parts) {
    entry.outShown = null;
    entry.outMore.hidden = true;
    entry.outOpen.hidden = true;
    const list = el('div', 'plan-notes plan-feedback');
    list.append(el('div', 'plan-notes-title', `Comments (${parts.comments.length})`), ...parts.comments.map((c, i) => {
      const row = el('div', 'plan-note');
      const body = el('div', 'plan-note-body');
      const quote = [...c.quote];
      if (quote.length) body.append(el('div', 'plan-note-quote', `“${quote.length > 80 ? `${quote.slice(0, 80).join('').trimEnd()}…` : c.quote}”`));
      body.append(el('div', null, c.comment));
      row.append(el('span', 'plan-note-n', PN.noteNumber(i)), body);
      return row;
    }));
    entry.outPre.replaceChildren(...(parts.said ? [el('div', 'plan-reason', parts.said)] : []), list);
  }
  /* The editor's problems in a getDiagnostics call's OUT box, a row each: line and column, severity, message, source
     and code, after the file's path for a file other than the one asked about; the rows left out are counted. */
  function showProblems(entry, problems) {
    entry.outShown = null;
    entry.outMore.hidden = true;
    entry.outOpen.hidden = true;
    const rows = problems.rows.map((r) => {
      if (r.file) return el('div', 'problem-file', inFolder(r.file));
      const row = el('div', 'problem');
      row.append(el('span', 'problem-at', `${r.line}:${r.column}`), el('span', `problem-sev sev-${r.severity.toLowerCase()}`, r.severity),
        el('span', 'problem-msg', r.message));
      if (r.source) row.append(el('span', 'problem-src', r.source));
      return row;
    });
    if (problems.more) rows.push(el('div', 'problem-more', '…'));
    entry.outPre.replaceChildren(...rows);
  }
  /* Sets the text of `target` unless it is what was last set there through the entry's `key`, which spares
     comparing against or replacing a long text on every update. */
  function setText(entry, key, target, text) {
    if (entry[key] === text) return;
    entry[key] = text;
    target.textContent = text;
  }

  /* An edit's change: a row per line, red for removed and green for added, with line numbers when the whole file was
     compared; folded unchanged runs and the rows past the view model's limit are counted. `split` puts it side by side,
     as the Claude Code panel's new look draws a call's change: the removed lines on the left and the added ones on the
     right, each block of them paired row by row, an unchanged line on both sides. */
  /* The name a call's row starts with when nothing names it otherwise: the tool's name, and for a Codex call the
     name of its kind of call, as the Claude Code panel's new look names a call by its tool (Bash, Edit, Agent). */
  const CODEX_CALL_NAMES = Object.freeze({ shell: 'Shell', apply_patch: 'Edit', todowrite: 'Update plan', websearch: 'Web search', read: 'Read', task: 'Agent',
    imageGeneration: 'Image', sleep: 'Sleep' });
  const callName = (item) => (AGENT === 'Codex' && Object.prototype.hasOwnProperty.call(CODEX_CALL_NAMES, item.name) ? CODEX_CALL_NAMES[item.name] : item.name);
  /* What each agent gives as the result of a command that printed nothing: Codex gives nothing at all. */
  const SILENT_SHELL = Object.freeze({ 'Claude Code': /^\((?:Bash|PowerShell) completed with no output\)$/, OpenCode: /^\(no output\)$/, Codex: /^$/ });
  /* A Claude Code call named as the Claude Code panel's new look names it, or null for the call's own name: the file
     Claude Code keeps a plan in is "plan" on the row that writes it, which stays closed; the call that presents the plan
     is "Claude's plan" with the plan's title, which opens the plan's tab (planRow); a WebFetch is "Web fetch" and its
     address; going into plan mode is a line, "Plan mode" and then "Entered", with nothing to open; a call of an MCP
     tool is "Importer MCP" and the tool's words (mcpRow). */
  const PLAN_FILE = /[\\/]\.claude[\\/]plans[\\/][^\\/]+\.md$/;
  function ownRow(item) {
    const path = item.file && typeof item.file.path === 'string' ? item.file.path : '';
    if ((item.name === 'Write' || item.name === 'Edit') && PLAN_FILE.test(path)) return { name: item.name, summary: 'plan', planFile: true };
    if (item.name === 'ExitPlanMode') return planRow(item);
    if (item.name === 'WebFetch') return { name: 'Web fetch', summary: String(item.summary || '') };
    if (item.name === 'WebSearch') return { name: 'Web search', summary: String(item.summary || '') };
    if (item.name === 'EnterPlanMode') return { name: 'Plan mode', summary: '', entered: true };
    /* A Monitor is named by what it watches, its description (MR.said), as the panel names it. */
    if (item.name === 'Monitor' && MR) { const s = MR.said(item.input); return { name: 'Monitor', summary: s ? s.text : '', monitor: true }; }
    /* A NotebookEdit is named for what it does to the cell, its words the notebook's path and the cell's id, split as a
       file's are into its name and folder (NBR). */
    if (item.name === 'NotebookEdit' && NBR) { const h = NBR.head(item.input); return { name: h.name, summary: h.words, notebook: h }; }
    const mcp = mcpRow(item);
    if (mcp) return mcp;
    return CLOUD ? CLOUD.ownRow(item) : null;
  }
  /* A call of an MCP tool named as the Claude Code panel names its row, "Importer MCP" and "import details" (O.mcpHead),
     marked `mcp`; null for any other call, and for the editor's problems, which have a row of their own
     (O.diagnosticsView). */
  function mcpRow(item) {
    const head = /^mcp__/.test(String(item.name || '')) && !O.diagnosticsView(item) ? O.mcpHead(item.name, item.input) : null;
    /* With HD what it works on is a part of its own after the tool's words, rather than words of theirs. */
    return head ? { ...head, ...(HD ? { summary: head.tool } : {}), mcp: true } : null;
  }
  /* The MCP calls whose input the row shows only under Request (paintRequest), as the Claude Code panel's new look
     does: not those of the editor's own server, nor a chart's. */
  const foldsRequest = (name) => !/^mcp__claude-vscode__/.test(name) && name !== 'mcp__easel__chart';
  /* What a screen reader hears for Request, as the Claude Code panel names it: "Request, ", the tool's own name and
     its server's in brackets, each part of the server's name capitalised ("Request, import_details (Importer)"). */
  const REQUEST_SERVER_WORDS = Object.freeze({ Github: 'GitHub', Pubmed: 'PubMed', Ai: 'AI', 'Claude-in-chrome': 'Claude in Chrome' });
  function requestLabel(name) {
    const [server = '', ...rest] = String(name || '').slice(5).split('__');
    const words = server.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).map((w) => REQUEST_SERVER_WORDS[w] || w).join(' ');
    const tool = rest.join('__');
    return `Request, ${tool ? `${tool} (${words})` : words}`;
  }
  /* Request at the right of MCP call row `entry`, as the Claude Code panel's new look draws it: the word and a caret
     that turns down while the call's input shows under the row. A click, Enter or Space shows or folds the input and
     leaves the row as it is. */
  function requestFold(entry) {
    const fold = el('span', 'tool-request');
    fold.setAttribute('role', 'button');
    fold.tabIndex = 0;
    fold.setAttribute('aria-expanded', 'false');
    fold.hidden = true;
    const words = el('span', 'tool-request-words', 'Request');
    words.setAttribute('aria-hidden', 'true');
    words.append(thoughtCaret());
    fold.append(words);
    const flip = () => {
      if (!entry.item) return;
      entry.reqInput = entry.reqInput === entry.item.input ? null : entry.item.input;
      fill(entry, entry.item);
    };
    fold.addEventListener('click', (e) => { e.stopPropagation(); flip(); });
    fold.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) flip();
    });
    /* A double click on it selects nothing. */
    fold.addEventListener('mousedown', (e) => { if (e.detail > 1) e.preventDefault(); });
    return fold;
  }
  /* Request on row `entry` of call `item`, `mcp` for an MCP call's row (ownRow). It shows once a call whose input it
     folds has its result and that input has a field, and is open while the user has it open for the input the call
     has now. Such a call has nothing under its row before its result unless it printed something, and its row does not
     open then (`mcp-bare`). Whether the call's input may show: for such a call only under an open Request. */
  function paintRequest(entry, item, mcp) {
    const folds = mcp && foldsRequest(String(item.name || ''));
    const offered = folds && (item.state === 'done' || item.state === 'error') && /^\s*\{\s*"/.test(String(item.input || ''));
    const open = offered && entry.reqInput === item.input;
    if (entry.reqFold) {
      entry.reqFold.hidden = !offered;
      entry.reqFold.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (offered) entry.reqFold.setAttribute('aria-label', requestLabel(item.name));
    }
    entry.el.classList.toggle('req-open', open);
    entry.el.classList.toggle('mcp-bare', folds && item.state !== 'done' && item.state !== 'error' && !String(item.result || '').trim());
    return !folds || open;
  }
  /* The plan a plan call presents: from the call's input when that carries the plan, as Claude Code's ExitPlanMode
     once took it, else from the call's request, which Claude Code's engine gives the plan with. { plan, file }, '' for
     what neither has. */
  function planOfCall(item) {
    let v = null;
    try { v = typeof item.input === 'string' && item.input.trim().startsWith('{') ? JSON.parse(item.input) : null; } catch (_) { v = null; }
    const ask = [...nodes.values()].find((e) => e.item && e.item.kind === 'permission' && e.item.toolItem === item.id && e.item.request);
    const req = ask ? ask.item.request : {};
    const plan = typeof req.plan === 'string' && req.plan.trim() ? req.plan : v && typeof v.plan === 'string' ? v.plan : '';
    const file = (typeof req.path === 'string' && req.path) || (v && typeof v.planFilePath === 'string' ? v.planFilePath : '');
    return { plan, file };
  }
  /* A plan call's row as the Claude Code panel's new look draws it: "Claude's plan" and the plan's title, which opens
     the plan's tab (`planLink.to` 'tab': ChatPanel.showPlan), its whole title as the tip when cut; without a title, the
     name of the plan's file, which opens the file ('file'); "Plan mode" alone for a call whose plan is not known, as a
     replayed one that carried none. */
  function planRow(item) {
    const { plan, file } = planOfCall(item);
    if (!plan.trim() && !file) return { name: 'Plan mode', summary: '', planLink: null };
    const { title, whole } = P.planRowTitle(plan);
    if (title) return { name: 'Claude’s plan', summary: title, planLink: { to: 'tab', tip: title === whole ? '' : whole } };
    const name = file ? P.pathParts(file).name : '';
    return { name: 'Claude’s plan', summary: name, planLink: name ? { to: 'file', path: file, tip: file } : null };
  }
  /* What the summary of a plan call's row opens (planRow): the plan's tab, or the plan's file as a file's row opens it. */
  function paintPlanLink(entry, link) {
    const s = entry.summary;
    const tab = !!link && link.to === 'tab';
    s.classList.toggle('plan-link', tab);
    if (tab) s.dataset.item = entry.item.id; else delete s.dataset.item;
    if (link && link.to === 'file') { s.classList.add('file-link'); s.dataset.path = link.path; }
    if (link) s.title = link.tip;
  }
  /* `paint`, where given, fills the text of row `i` of the change (drawChange's painter); `signOf` as drawChange's. */
  function diffCell(r, side, numbered, paint, i, signOf = null) {
    const c = el('div', `diff-row diff-cell ${!r ? 'd-none' : r.k === '+' ? 'd-add' : r.k === '-' ? 'd-del' : 'd-ctx'}`);
    if (!r) return c;
    if (numbered) c.append(el('span', 'diff-n', String((side === 'left' ? r.o : r.n) || '')));
    const text = el('span', 'diff-text', r.t);
    if (paint) paint(i, text);
    c.append(el('span', 'diff-sign', signOf ? signOf(r.k) : r.k === ' ' ? '' : r.k), text);
    return c;
  }
  /* The row naming a file of a change of several files ("Update <path>"), its path written as the Claude Code panel
     writes a file it edits: relative to the conversation's folder when it is in it, else in full; the hover shows the
     whole path. With `counts` (fileCounts, a Codex page's) the lines the file adds and removes follow, "+N" and "-M",
     as Codex's page ends the row of each file a patch changes. */
  function fileHead(r, counts = null) {
    const text = String(r.t || '');
    const row = el('div', 'diff-row d-file', inFolder(text));
    if (row.textContent !== text) row.title = text;
    const n = counts && counts.get(text);
    if (n) {
      const box = el('span', 'd-file-count');
      box.append(el('span', 'n-add', `+${n.added.toLocaleString('en-US')}`), document.createTextNode(' '), el('span', 'n-del', `-${n.removed.toLocaleString('en-US')}`));
      row.append(box);
    }
    return row;
  }
  /* The lines each file of a change of several files adds and removes ({ added, removed }), by the words of the row
     naming it ({ k: 'f' }): its '+' and '-' rows up to the next file's row, a "Move to" row naming the same file's new
     place. As Codex's page, none for a file the change deletes nor for one it adds and removes no line of. */
  function fileCounts(rows) {
    const out = new Map();
    let at = null;
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!r) continue;
      if (r.k === 'f') {
        const t = String(r.t || '');
        if (/^Move to /.test(t)) continue;
        at = /^Delete /.test(t) ? null : { added: 0, removed: 0 };
        if (at) out.set(t, at);
      } else if (at && r.k === '+') at.added += 1;
      else if (at && r.k === '-') at.removed += 1;
    }
    for (const [t, n] of out) if (!n.added && !n.removed) out.delete(t);
    return out;
  }
  /* `paint` and `signOf` as diffCell's, by the index of each row in the change; `counts` as fileHead's. */
  function splitRows(change, numbered, paint = null, signOf = null, counts = null) {
    const out = [];
    const cell = (r, side, i) => diffCell(r, side, numbered, r ? paint : null, i, signOf);
    const pair = (left, li, right, ri) => { const row = el('div', 'diff-split'); row.append(cell(left, 'left', li), cell(right, 'right', ri)); out.push(row); };
    const rows = change.rows;
    for (let i = 0; i < rows.length;) {
      const r = rows[i];
      if (r.k === '-' || r.k === '+') {
        const dels = [];
        const adds = [];
        while (i < rows.length && rows[i].k === '-') dels.push(i++);
        while (i < rows.length && rows[i].k === '+') adds.push(i++);
        for (let j = 0; j < Math.max(dels.length, adds.length); j++) pair(rows[dels[j]] || null, dels[j], rows[adds[j]] || null, adds[j]);
        continue;
      }
      i++;
      if (r.k === '~') out.push(el('div', 'diff-row d-gap', `${r.count} unchanged line${r.count === 1 ? '' : 's'}`));
      else if (r.k === 'f') out.push(fileHead(r, counts));
      else if (r.k === '@') out.push(el('div', 'diff-row d-hunk', r.t || ''));
      else pair(r, i - 1, r, i - 1);
    }
    return out;
  }
  /* `signOf(k)` gives the mark of a row of kind `k`; by default the kind itself. `painter`, given the rows, gives what
     fills the text of row i in colour (claude-card-diff.js painter). `cut`, where there is no DF, cuts the long lines of
     a box DF would not hold as DF does (CARD_CUT, a Codex page's request card). */
  function drawChange(box, change, split = false, signOf = null, painter = null, cut = null) {
    if (!change) { box.replaceChildren(); return; }
    const args = [box, change, split, signOf, painter, cut];
    /* What cuts the long lines of a box DF does not hold: DF, else `cut`. DF is undeclared where a check runs
       drawChange on its own. */
    const cuts = typeof DF !== 'undefined' && DF ? DF : cut;
    /* On a Codex page each file's row ends with its lines added and removed, counted in the whole change before any of
       its lines are left out below. AGENT is undeclared where a check runs drawChange on its own. */
    const counts = typeof AGENT !== 'undefined' && AGENT === 'Codex' ? fileCounts(change.rows) : null;
    /* A whole file's text (WF), never side by side. WF is undeclared where a check runs drawChange on its own. */
    const whole = typeof WF !== 'undefined' && WF ? WF.wholeFile(change) : null;
    if (whole) { change = whole.change; split = false; }
    /* The first lines of a call row's change that DF holds, the rest's text and the buttons for it under them, each line
       painted as it is in the whole change; DF is as undeclared. */
    const kept = typeof DF !== 'undefined' && DF ? DF.fold(box, change, split, !!whole) : null;
    if (kept) { painter = DF.painterOf(kept, painter, change.rows); change = kept.change; if (whole) whole.digits = kept.digits; }
    /* Each of those lines with the indent of the rows it wraps onto, a long one cut (claude-line-cut.js). */
    if (kept && DF.dressOf) painter = DF.dressOf(kept, painter);
    /* A box DF does not hold (a request card) with its long lines cut as the panel builds a change, each with its words. */
    const capped = !kept && cuts && cuts.capOf ? cuts.capOf(change, !!whole) : null;
    if (capped) { painter = cuts.painterOf(capped, painter, change.rows); change = capped.change; }
    /* A request card's lines, which DF does not hold, also break their long words as a row of the card holds them. */
    if (!kept && typeof DF !== 'undefined' && DF && DF.cardDressOf && box.classList && box.classList.contains('cc-card'))
      painter = DF.cardDressOf(box, change, painter, box.classList.contains('not-applied'), !!whole);
    else if (capped) painter = cuts.cutWordsOf(capped, painter);
    const rows = [];
    const numbered = change.rows.some((r) => r.o || r.n);
    const paint = painter ? painter(change.rows) : null;
    if (split) rows.push(...splitRows(change, numbered, paint, signOf, counts));
    else for (const [i, r] of change.rows.entries()) {
      if (r.k === '~') { rows.push(el('div', 'diff-row d-gap', `${r.count} unchanged line${r.count === 1 ? '' : 's'}`)); continue; }
      if (r.k === 'f') { rows.push(fileHead(r, counts)); continue; }
      if (r.k === '@') { rows.push(el('div', 'diff-row d-hunk', r.t || '')); continue; }
      if (r.k === 'r') { rows.push(DF.foldRow(box, r)); continue; }
      const row = el('div', `diff-row ${r.k === '+' ? 'd-add' : r.k === '-' ? 'd-del' : 'd-ctx'}`);
      if (numbered) row.append(el('span', 'diff-n', String((r.k === '-' ? r.o : r.n) || '')));
      const text = el('span', 'diff-text', r.t);
      if (paint) paint(i, text);
      row.append(el('span', 'diff-sign', signOf ? signOf(r.k) : r.k === ' ' ? '' : r.k), text);
      rows.push(row);
    }
    /* Only the rows scroll, so that the count of those left out shows under them. */
    const list = el('div', whole ? 'diff-rows whole-file' : 'diff-rows');
    /* The columns the widest number takes, of the lines drawn, for the number column (chat.css); DC is undeclared where
       a check runs drawChange on its own. */
    const digits = whole ? whole.digits : typeof DC !== 'undefined' && DC ? DC.digitsOf(change) : 0;
    if (digits) list.style.setProperty('--digits', String(digits));
    list.replaceChildren(...rows);
    /* On a Claude Code page laid out for a screen reader, each line a paragraph (claude-diff-spoken.js); DSP is as
       undeclared. */
    if (typeof DSP !== 'undefined' && DSP) DSP.lay(list);
    box.replaceChildren(list);
    if (change.more) box.appendChild(el('div', 'diff-more', `${change.more} more line${change.more === 1 ? '' : 's'} not shown`));
    if (kept) DF.foot(box, kept, () => drawChange(...args));
  }
  function changeLabel(target, change) {
    /* A new file's lines: on a Codex page how many; elsewhere, as in Claude Code's panel, as the lines added. */
    if (change.kind === 'write' && AGENT === 'Codex') { target.textContent = `${change.added} line${change.added === 1 ? '' : 's'}`; return; }
    /* On a Claude Code or OpenCode page as the request card counts them, which is how the panel's new look counts a
       row's lines: "+N" and a minus sign before N, the thousands grouped, each only when it is not nought
       (MARKS.countParts), with the words it has before them (CLEAD.labelOf). CLEAD is undeclared where a check runs
       changeLabel on its own. */
    const lead = MARKS && typeof CLEAD !== 'undefined' && CLEAD;
    const said = lead ? CLEAD.labelOf(change, MARKS.countParts) : { lead: '', parts: MARKS ? MARKS.countParts(change) : [] };
    const parts = said.parts.map((p) => el('span', p.k === 'add' ? 'n-add' : 'n-del', p.t));
    if (!MARKS && (change.added || !change.removed)) parts.push(el('span', 'n-add', `+${change.added}`));
    if (!MARKS && change.removed) parts.push(el('span', 'n-del', `-${change.removed}`));
    target.replaceChildren(...(said.lead ? [el('span', 'n-lead', said.lead)] : []), ...parts.flatMap((p, i) => (i ? [document.createTextNode(' '), p] : [p])));
    /* There read out as one image named in words, as the panel's new look names its count (MARKS.countLabel), with the
       words before the numbers where it has them (CLEAD.spokenOf). */
    countRole(target, MARKS && parts.length ? (lead ? CLEAD.spokenOf(change, MARKS.countLabel) : MARKS.countLabel(change)) : '');
  }
  /* A row's state `target` read out as an image named `label` while it shows a count, and by its own words again once
     `label` is ''. */
  function countRole(target, label) {
    if (label) {
      if (target.getAttribute('role') !== 'img') target.setAttribute('role', 'img');
      if (target.getAttribute('aria-label') !== label) target.setAttribute('aria-label', label);
    } else if (target.getAttribute('role') === 'img') {
      target.removeAttribute('role');
      target.removeAttribute('aria-label');
    }
  }

  /* A todowrite call's list, a row per item, and under it the explanation Codex gives with its plan update. */
  const TODO_ICONS = { pending: 'circle-large-outline', in_progress: 'circle-large-filled', completed: 'pass-filled', cancelled: 'circle-slash' };
  const TODO_WORDS = { pending: 'To do', in_progress: 'In progress', completed: 'Done', cancelled: 'Cancelled' };
  function drawTodos(box, todos, note) {
    box.replaceChildren(...(todos || []).map((t) => {
      const row = el('div', `todo todo-${t.status}`);
      row.title = TODO_WORDS[t.status] || '';
      row.append(icon(TODO_ICONS[t.status] || TODO_ICONS.pending), el('span', 'todo-text', t.content));
      return row;
    }), ...(note ? [el('div', 'todo-note', note)] : []));
  }

  /* A Monitor's fields under its command, [[name, value]] (MR.fields), in a row of its own right after the command's,
     each name before its value; none takes the row away, so that what the call printed follows the command as on a
     shell call's row. */
  function monitorFields(entry, list) {
    if (!list.length) {
      if (entry.fieldsBox) { entry.fieldsBox.remove(); entry.fieldsBox = null; entry.fieldsKey = ''; }
      return;
    }
    if (!entry.fieldsBox) {
      const r = toolRow('tool-fields', 'IN');
      entry.fieldsBox = r.row;
      entry.fieldsPre = r.pre;
      entry.inBox.after(r.row);
    }
    const key = JSON.stringify(list);
    if (entry.fieldsKey !== key) {
      entry.fieldsKey = key;
      entry.fieldsPre.replaceChildren(...list.flatMap(([k, v]) => [el('span', 'field-name', k), el('span', 'field-value', v)]));
    }
  }
  function toolRow(cls, label) {
    const row = el('div', `tool-row ${cls}`);
    const pre = el('pre');
    row.append(el('div', 'tool-row-label', label), pre);
    return { row, pre };
  }
  /* A call's IN or OUT box opens its whole text in an editor on a click while it shows only part of it, as the Claude
     Code panel's do (P.partCut): not a click on its scroll bar or a button in it, nor one that ends a selection. */
  function partOpens(entry, box, part) {
    /* Not a command still running on a Codex page: Codex's page does not open its output box. A folded command's box
       opens whatever it shows (CFD). */
    const cut = () => !(CT && entry.item && entry.item.state === 'running' && P.isShell(entry.item.name))
      && P.partCut([...box.querySelectorAll('pre, .out-line')], (part === 'input' && !!CFD && CFD.folds(entry))
        || part === 'output' && !!entry.outMore && !entry.outMore.hidden && !(OF && OF.isLess(entry.outMore)));
    box.addEventListener('mouseenter', () => { const on = cut(); box.classList.toggle('opens', on); box.title = on ? 'Open in an editor' : ''; });
    box.addEventListener('click', (e) => {
      const pre = e.target.closest && e.target.closest('pre');
      /* A button in the box is its own: the count and Open in editor in the row of a fold (ClaudeOutLines.dock). */
      if (e.target.closest && e.target.closest('button')) return;
      if (!pre || !box.contains(pre) || e.offsetX > pre.clientWidth || e.offsetY > pre.clientHeight || !cut()) return;
      const sel = window.getSelection && window.getSelection();
      if (sel && !sel.isCollapsed && box.contains(sel.anchorNode)) return;
      /* A folded command's box opens the command itself, as its Open in editor does (CFD). */
      if (entry.item) api.postMessage({ type: 'openToolPart', itemId: entry.item.id, part: part === 'input' && CFD && CFD.folds(entry) ? 'command' : part });
    });
  }

  /* A long message from the user or a supervisor shows its first `foldAt` lines, the last of them fading out, as Claude
     Code's panel folds the user's messages. */
  const foldOf = new WeakMap();
  /* A message is folded once it is laid out; a page drawn again from scratch folds all of its messages here, after
     one layout. */
  const foldWatch = new ResizeObserver((list) => paintFolds(list.map((r) => foldOf.get(r.target)).filter(Boolean)));
  /* Show more or Show less, its words and the Claude Code panel's caret in lines (thoughtCaret), turned up on Show less
     (claude-own-message.css), on every page, a Codex page's as the others'. */
  function foldButton(entry, cls, text) {
    const b = el('button', cls);
    b.append(document.createTextNode(text), thoughtCaret('fold-caret'));
    b.type = 'button';
    b.hidden = true;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      /* The focus goes on to the button that takes this one's place only when the keys had it here, as the Claude Code
         panel moves it: after a click of the pointer no button takes it, so none draws a focus ring. */
      const keyed = b.matches(':focus-visible');
      entry.unfolded = cls === 'fold-more';
      paintFold(entry);
      if (keyed) (entry.unfolded ? entry.less : entry.more).focus({ preventScroll: true });
    });
    return b;
  }
  function measureFold(entry) {
    return entry.clip ? { line: parseFloat(getComputedStyle(entry.body).lineHeight) || 19.5, height: entry.clip.scrollHeight } : null;
  }
  function paintFold(entry) {
    const m = measureFold(entry);
    if (m) applyFold(entry, m);
  }
  /* Measures every message before folding any: measuring between folds would lay the page out once per message. */
  function paintFolds(entries) {
    const sizes = entries.map(measureFold);
    entries.forEach((e, i) => { if (sizes[i]) applyFold(e, sizes[i]); });
  }
  function applyFold(entry, { line, height }) {
    const long = P.folds(height, line, foldAt, line / 2);
    const folded = long && !entry.unfolded;
    entry.clip.classList.toggle('folded', folded);
    const max = folded ? `${foldAt * line}px` : '';
    if (entry.clip.style.maxHeight !== max) entry.clip.style.maxHeight = max;
    entry.more.hidden = !folded;
    entry.less.hidden = !(long && entry.unfolded);
  }
  function setFold(lines) {
    foldAt = P.foldLines(lines);
    document.body.style.setProperty('--fold-lines', String(foldAt));
    paintFolds(ordered.filter((e) => e.clip));
    schedulePin();
  }

  /* ---------- what is the agent's own, folded asides, wake-ups and offered answers (media/agent-own.js) ---------- */

  /* An other row is drawn as a tool call: its name and line, a dot for its state, and a body that opens to its change,
     its text and its detail. Raw reasoning is drawn folded, as Thinking is. */
  function createOther(entry, item) {
    if (A.isAsk(item) && A.asksOf(item).length) { createAsk(entry, item); return; }
    /* Codex's own rows around approvals (codex-composer.js). */
    if (CX && CX.ownsOther(item)) { CX.createOther(entry, item); return; }
    const style = O.otherStyle(item);
    /* A Claude Code page in the new look shows a plan to review only by its call's row, which opens the plan's tab
       (planOfCall): the plan Claude Code's engine puts beside the call takes no room of its own. A plan another agent
       proposes is a card of its own. */
    if (style === 'plan' && NEW_LOOK && AGENT === 'Claude Code') { entry.planHidden = true; entry.el = el('div', 'plan-held'); entry.el.hidden = true; return; }
    /* A plan Codex proposes is a row of the turn on a Codex page, as the Claude Code panel's new look shows a plan to
       review (createPlanRow). */
    if (style === 'plan' && AGENT === 'Codex') { createPlanRow(entry); return; }
    if (style === 'plan') { createPlan(entry); return; }
    if (style === 'review') { createReview(entry); return; }
    if (style === 'changes') { createChanges(entry); return; }
    if (style === 'forked') { createForked(entry); return; }
    if (style === 'cwd') { createCwd(entry); return; }
    if (style === 'problems') { createProblems(entry); return; }
    /* The model the model box switched to between turns: the model's name between two wavy lines, as Claude Code's
       panel draws it (switch-line.css); the date line has classes of its own. */
    if (style === 'switch') {
      entry.line = style;
      entry.el = el('div', 'switch-line');
      entry.lineLabel = el('span', 'switch-label');
      if (AGENT !== 'Codex') openableSwitch(entry);
      entry.el.append(el('span', 'switch-wave'), entry.lineLabel, el('span', 'switch-wave'));
      return;
    }
    /* What a command the program ran itself said (/model, /cost), a grey line as in Claude Code's panel; a message a
       hook blocked, a warning line with the hook under it. */
    if (style === 'line' || style === 'blocked') {
      entry.line = style;
      entry.el = el('div', style === 'line' ? 'notice level-local' : 'notice level-warning prompt-blocked');
      if (style === 'blocked') {
        entry.lineHead = el('div', 'blocked-head');
        entry.lineSource = el('div', 'blocked-source');
        entry.el.append(entry.lineHead, entry.lineSource);
      } else {
        /* Its time in front, and its words with their inline code, as Claude Code Plus draws the line. */
        entry.lineTime = el('span', 'time');
        entry.lineBody = el('span', 'notice-text');
        entry.el.append(entry.lineTime, entry.lineBody);
      }
      return;
    }
    if (item.otherKind === 'reasoning') {
      entry.el = el('details', 'reasoning other-raw tl');
      const summary = el('summary');
      entry.time = el('span', 'time');
      entry.label = el('span', 'label');
      summary.append(entry.time, entry.label);
      entry.body = el('div', 'md');
      entry.el.append(summary, entry.body);
      entry.raw = true;
      return;
    }
    entry.el = el('div', 'tool other tl');
    const { meta, time } = metaRow('', true);
    entry.time = time;
    entry.head = el('div', 'tool-head');
    entry.head.setAttribute('role', 'button');
    entry.head.tabIndex = 0;
    entry.name = el('span', 'tool-name');
    entry.summary = el('span', 'tool-summary');
    entry.state = el('span', 'tool-state');
    entry.chev = el('span', 'chev');
    entry.head.append(entry.name, entry.summary, entry.state, entry.chev);
    entry.bodyBox = el('div', 'tool-body');
    entry.diffBox = el('div', 'tool-diff');
    entry.body = el('div', 'md other-md');
    const textRow = toolRow('tool-out other-text', 'TEXT');
    const detailRow = toolRow('tool-in other-detail', 'DETAIL');
    entry.textBox = textRow.row;
    entry.textPre = textRow.pre;
    entry.detailBox = detailRow.row;
    entry.detailPre = detailRow.pre;
    entry.bodyBox.append(entry.diffBox, entry.body, entry.textBox, entry.detailBox);
    entry.el.append(meta, entry.head, entry.bodyBox);
  }
  /* A warning the program gave (a 'line' of level 'warning'), as the Claude Code panel's new look draws it: a warning
     sign after its time, its first words standing out (P.warningLead). */
  function warningLine(entry, said, spans) {
    const lead = P.warningLead(said);
    entry.lineBody.replaceChildren(...(lead ? [el('b', 'warning-head', lead)] : []), ...spans(said.slice(lead.length)));
    entry.el.replaceChildren(entry.lineTime, icon('warning'), entry.lineBody);
  }
  /* A Claude Code or OpenCode page's switch line, as the Claude Code panel's new look draws it: plain words while they
     fit on their line; once they are cut short, for good, a button with a chevron after them that opens them whole,
     wrapped, and closes them again, which on a page 330px wide or less reads "Switched model" while closed
     (switch-line.css). One observer watches every line's words until they are cut short or leave the page. */
  const switchCut = typeof ResizeObserver === 'function'
    ? new ResizeObserver((list) => { for (const r of list) openWhenCut(r.target); })
    : null;
  function openableSwitch(entry) {
    entry.lineFull = el('span', 'switch-full');
    entry.lineLabel.append(entry.lineFull);
    if (switchCut) switchCut.observe(entry.lineLabel);
  }
  /* Words cut short, as the panel tells them: the extent of their text wider than the box that shows it. */
  function openWhenCut(label) {
    if (!label.isConnected) { switchCut.unobserve(label); return; }
    const words = document.createRange();
    words.selectNodeContents(label);
    if (words.getBoundingClientRect().width <= label.getBoundingClientRect().width) return;
    switchCut.unobserve(label);
    label.append(el('span', 'switch-short', 'Switched model'), el('span', 'switch-chevron'));
    label.classList.add('openable');
    label.setAttribute('role', 'button');
    label.tabIndex = 0;
    label.setAttribute('aria-expanded', 'false');
    const toggle = () => {
      const open = !label.classList.contains('open');
      label.classList.toggle('open', open);
      label.setAttribute('aria-expanded', String(open));
    };
    label.addEventListener('click', () => { const sel = window.getSelection(); if (!sel || sel.isCollapsed) toggle(); });
    label.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (!e.repeat) toggle();
    });
  }
  function fillOther(entry, item, prev) {
    if (entry.ask) { fillAsk(entry, item); return; }
    if (entry.cxOwn) { CX.fillOther(entry, item); return; }
    if (entry.planHidden) return;
    if (entry.planRow) { fillPlanRow(entry, item); return; }
    if (entry.plan) { fillPlan(entry, item); return; }
    if (entry.review) { fillReview(entry, item); return; }
    if (entry.changes) { fillChanges(entry, item); return; }
    if (entry.forked) { fillForked(entry, item); return; }
    if (entry.cwd) { fillCwd(entry, item); return; }
    if (entry.problems) { fillProblems(entry, item); return; }
    if (entry.line === 'switch') {
      const id = String(item.switchedTo || '');
      const known = models.list.find((x) => x && (x.id === id || String(x.id).endsWith(`/${id}`)));
      /* A Claude Code page's line names the Default by the model it was set to, as the panel's line does
         (media/claude-model-name.js). */
      const named = MN ? MN.switchName(known, id, item.title || item.text) : '';
      /* A model the list has no row of, as before the list came to a reloaded page, by what the program said it set
         (media/claude-model-name.js setName); applyModels names the line again by the list. */
      const said = !known && MN ? MN.setName(item.title || item.text) : '';
      put(entry.lineFull || entry.lineLabel, `Switched to ${named || (known && listedName(known)) || said || P.modelLabel(id)}`);
      return;
    }
    if (entry.line === 'line') {
      const said = String(item.text || item.title || '');
      const spans = (text) => P.codeSpans(text).map((p) => (p.code ? el('code', '', p.text) : document.createTextNode(p.text)));
      /* The line once a rewind put the code back, as the Claude Code panel's new look draws it, with no time: "– Code
         rewind successful", or, where it left files alone, a warning sign and "Code rewind completed" standing out. */
      const rewound = NEW_LOOK && item.otherKind === 'codeRewind';
      /* A command's answer the program gives as a note (`noteForm`, as /rename's) and the line under a /clear whose
         words were not sent, as the panel's new look draws them: a short dash, then the words small in the quiet ink,
         a note with its time and Copy shown on pointing at it (media/claude-command-note.js, claude-command-note.css). */
      const noted = NEW_LOOK && AGENT !== 'Codex' && CN ? CN.kindOf(item) : '';
      if (CN) CN.paint(entry, item, noted, { el, actButton, stamp });
      if (!noted) {
        entry.lineTime.hidden = rewound;
        if (!rewound) stampIn(entry.lineTime, item);
      }
      const warned = NEW_LOOK && !rewound && item.level === 'warning';
      if (entry.lineWords !== said) {
        entry.lineWords = said;
        const skipped = /^Code rewind completed/.exec(said);
        if (rewound) {
          if (codeRewindAt && Date.now() - codeRewindAt < 60000) { codeRewindAt = 0; stick = true; scheduleEnd(); }
          const words = entry.lineBody;
          words.classList.add('cr-words');
          if (skipped) words.replaceChildren(el('b', null, skipped[0]), ...spans(said.slice(skipped[0].length)));
          else words.replaceChildren(...spans(said));
          entry.el.replaceChildren(entry.lineTime, skipped ? icon('warning') : el('span', 'cr-dash', '–'), words);
          entry.el.classList.add('code-rewind');
          entry.el.classList.toggle('code-rewind-skipped', !!skipped);
        } else if (warned) { warningLine(entry, said, spans); } else entry.lineBody.replaceChildren(...(CN ? CN.words(noted, item, said, spans, el) : spans(said)));
      }
      entry.el.classList.toggle('line-warning', warned);
      entry.el.classList.toggle('failed', item.state === 'error');
      return;
    }
    if (entry.line === 'blocked') {
      const b = O.blockedPrompt(item);
      /* The title, and the reason after it: on a line of its own under the title on a Claude Code or OpenCode page, as
         the Claude Code panel puts it (chat.css .blocked-reason). */
      const words = el('span', 'blocked-words');
      words.append(el('span', 'blocked-title', `A hook blocked the prompt${b.reason ? ':' : ''}`));
      if (b.reason) words.append(' ', el('span', 'blocked-reason', b.reason));
      entry.lineHead.replaceChildren(icon('warning'), words);
      put(entry.lineSource, b.source);
      entry.lineSource.hidden = !b.source;
      return;
    }
    stampIn(entry.time, item, item.doneAt && item.doneAt !== item.at ? `${stamp(item.at)}→${clock(item.doneAt)}` : '');
    if (entry.raw) {
      put(entry.label, item.title || 'Raw reasoning');
      if (item.text !== entry.text) { entry.text = item.text || ''; scheduleRender(entry); }
      return;
    }
    const h = O.otherHead(item);
    const body = O.otherHasBody(item);
    const text = O.otherText(item);
    const detail = O.otherDetail(item);
    const markdown = O.otherMarkdown(item) && !!text;
    if (!entry.shownOnce && O.otherOpens(item)) { entry.shownOnce = true; entry.open = true; }
    /* A row that failed opens to say why, as a failed call does. */
    if (item.state === 'error' && (!prev || prev.state !== 'error') && body) entry.open = true;
    entry.el.className = `tool other tl state-${item.state}${entry.open && body ? ' open' : ''}${h.warn ? ' other-warn' : ''}${body ? '' : ' other-bare'}`;
    put(entry.name, h.name);
    put(entry.summary, h.summary);
    if (entry.summary.title !== (item.title || '')) entry.summary.title = item.title || '';
    const change = item.change || null;
    if (change) changeLabel(entry.state, change);
    else { put(entry.state, TOOL_STATE_WORDS[item.state] || ''); countRole(entry.state, ''); }
    if (entry.change !== change) { entry.change = change; drawChange(entry.diffBox, change); }
    entry.diffBox.hidden = !change;
    entry.body.hidden = !markdown;
    entry.textBox.hidden = markdown || !text || !!change;
    entry.detailBox.hidden = !detail;
    entry.chev.hidden = !body;
    entry.head.setAttribute('aria-expanded', entry.open && body ? 'true' : 'false');
    entry.head.title = !body ? item.title || '' : entry.open ? 'Hide the details' : 'Show the details';
    /* A closed row gets its text once it is opened. */
    if (entry.open && body) {
      if (markdown && text !== entry.text) { entry.text = text; scheduleRender(entry); }
      if (!markdown && !change) setText(entry, 'textShown', entry.textPre, text);
      setText(entry, 'detailShown', entry.detailPre, detail);
    }
    if (CT) CT.paintOther(entry, item);
  }

  /* A finished compaction's line: in a Claude Code conversation as Claude Code's panel words it, "Compacted · manual ·
     from 61k tokens", the dots kept with the words before them; "Conversation compacted" with the same words elsewhere. */
  function compactedWords(detail) {
    if (AGENT !== 'Claude Code') return `Conversation compacted${detail ? ` \u00b7 ${detail}` : ''}`;
    return `Compacted${detail ? ` \u00b7 ${detail}` : ''}`.replace(/ \u00b7/g, '\u00a0\u00b7');
  }

  /* The words an image a call made is described by: the prompt it was made from, as the row's line has it. */
  const summarizedPrompt = (item) => String((item && item.summary) || 'Generated image').slice(0, 300);

  /* A plan Codex proposes, as its own page draws it: a card titled Plan with its Markdown, buttons that save it as PLAN.md
     (while the host can, caps.savePlan) and copy it, and one that folds it to its title. A long plan shows its start
     until Expand plan; the card watches its size to know. */
  const planWatch = new ResizeObserver((list) => { for (const r of list) { const e = planOf.get(r.target); if (e) paintPlanSize(e); } });
  const planOf = new WeakMap();
  /* The notice of a conversation whose working folder is gone: a line with its title and what Codex does now, in the
     notice colour, or the warning colour when it could not move on; a click on a folder copies it. */
  function createCwd(entry) {
    entry.cwd = true;
    entry.el = el('div', 'cwd-notice');
    entry.label = el('span', 'cwd-title');
    entry.body = el('span', 'cwd-text');
    entry.el.append(icon('folder'), entry.label, entry.body);
  }
  function fillCwd(entry, item) {
    const n = O.cwdNotice(item);
    entry.el.className = `cwd-notice${n.warn ? ' cwd-warning' : ''}`;
    put(entry.label, n.title);
    entry.body.replaceChildren(...n.parts.map((p) => {
      if (!p.path) return document.createTextNode(p.text);
      const b = el('button', 'cwd-path', p.path);
      b.type = 'button';
      b.title = `Copy ${p.path}`;
      b.addEventListener('click', () => {
        api.postMessage({ type: 'copy', text: p.path });
        b.classList.add('copied');
        setTimeout(() => b.classList.remove('copied'), 1200);
      });
      return b;
    }));
  }

  /* The new problems the editor reported after Claude Code changed a file, as the Claude Code panel's Editor problems
     line has them: Diagnostics, Editor problems, and "Found N new problems", which opens the list in the editor. */
  function createProblems(entry) {
    entry.problems = true;
    entry.el = el('div', 'tool other tl other-bare ide-problems');
    const { meta, time } = metaRow('', true);
    entry.time = time;
    const head = el('div', 'tool-head');
    entry.found = el('button', 'problems-found');
    entry.found.type = 'button';
    entry.found.addEventListener('click', () => { if (entry.item && entry.item.id) api.postMessage({ type: 'openProblems', itemId: entry.item.id }); });
    head.append(el('span', 'tool-name', 'Diagnostics'), el('span', 'tool-summary', 'Editor problems'), entry.found);
    entry.el.append(meta, head);
  }
  function fillProblems(entry, item) {
    stampIn(entry.time, item);
    const n = Number(item.problemCount) || 0;
    put(entry.found, n ? `Found ${n} new problem${n === 1 ? '' : 's'}` : String(item.title || 'Found new problems'));
    entry.found.title = 'Open the list in the editor';
  }

  /* The line a forked conversation starts with: Continued from chat and the other conversation's title, a link to it. */
  function createForked(entry) {
    entry.forked = true;
    entry.el = el('div', 'compaction forked-from');
    const row = el('div', 'compaction-line');
    entry.label = el('span', 'compaction-label');
    entry.link = el('a', 'forked-link');
    entry.link.setAttribute('href', '#');
    row.append(entry.label, entry.link);
    entry.el.append(row);
  }
  function fillForked(entry, item) {
    const f = O.forkedLine(item);
    /* Codex's page makes Continued from chat itself the link, without the other conversation's title, so it opens
       that conversation whether or not its title is known. */
    const own = AGENT === 'Codex' && !!f.sessionId;
    put(entry.label, own ? '' : f.label);
    entry.label.hidden = own;
    put(entry.link, own ? f.label : f.title);
    entry.link.hidden = own ? false : !f.title;
    entry.link.dataset.session = f.sessionId;
    entry.link.title = f.sessionId ? `Open ${f.title || 'the conversation this one was forked from'}` : '';
  }

  /* A turn's changes as Codex's own page closes a turn: a card with what it edited and the lines added and removed in
     all, a row per file that opens it, and View changes, which shows the turn's diff under them. */
  function createChanges(entry) {
    entry.changes = true;
    entry.el = el('div', 'changes-card tl');
    const { meta, time } = metaRow();
    entry.time = time;
    const box = el('div', 'changes-box');
    const top = el('div', 'changes-head');
    const mark = el('span', 'changes-icon');
    mark.append(icon('diff'));
    const words = el('div', 'changes-words');
    entry.label = el('span', 'changes-title');
    entry.counts = el('span', 'changes-counts');
    words.append(entry.label, entry.counts);
    entry.viewBtn = el('button', 'changes-view secondary', 'View changes');
    entry.viewBtn.type = 'button';
    top.append(mark, words, entry.viewBtn);
    entry.files = el('div', 'changes-files');
    entry.moreBtn = el('button', 'changes-more');
    entry.moreBtn.type = 'button';
    entry.diffBox = el('div', 'tool-diff changes-diff');
    entry.diffBox.hidden = true;
    box.append(top, entry.files, entry.moreBtn, entry.diffBox);
    entry.el.append(meta, box);
    entry.viewBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      entry.diffShown = !entry.diffShown;
      if (entry.item) fillChanges(entry, entry.item);
    });
    entry.moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      entry.filesWhole = !entry.filesWhole;
      if (entry.item) fillChanges(entry, entry.item);
    });
    if (CX) CX.undoMount(entry);
  }
  function countsOf(added, removed) {
    return [el('span', 'n-add', `+${added}`), document.createTextNode(' '), el('span', 'n-del', `-${removed}`)];
  }
  function fillChanges(entry, item) {
    stampIn(entry.time, item);
    const c = O.changesCard(item, !!entry.filesWhole);
    put(entry.label, c.title);
    entry.counts.replaceChildren(...countsOf(c.added, c.removed));
    entry.label.title = c.list ? '' : (c.rows[0] && c.rows[0].path) || '';
    entry.files.hidden = !c.list;
    entry.files.replaceChildren(...(c.list ? c.rows.map((r) => {
      const row = el('button', `changes-file kind-${r.kind}`);
      row.type = 'button';
      row.title = `Open ${r.path}`;
      row.dataset.path = r.path;
      row.dataset.item = item.id || '';
      /* Its folder first, lighter, then its name, as Codex's page lists a turn's files. */
      row.append(...(r.dir ? [el('span', 'changes-dir', `${r.dir}/`)] : []), el('span', 'changes-name', r.name), el('span', 'changes-n', ''));
      row.lastChild.replaceChildren(...countsOf(r.added, r.removed));
      return row;
    }) : []));
    entry.moreBtn.hidden = !c.list || (!c.more && !entry.filesWhole);
    entry.moreBtn.replaceChildren(document.createTextNode(entry.filesWhole ? 'Collapse files' : `Show ${c.more} more file${c.more === 1 ? '' : 's'}`),
      icon(entry.filesWhole ? 'chevron-up' : 'chevron-down'));
    const change = item.change || null;
    entry.viewBtn.hidden = !change;
    put(entry.viewBtn, entry.diffShown ? 'Hide changes' : 'View changes');
    entry.viewBtn.setAttribute('aria-expanded', entry.diffShown ? 'true' : 'false');
    if (entry.change !== change) { entry.change = change; drawChange(entry.diffBox, change); }
    if (CX) CX.undoFill(entry, item);
    entry.diffBox.hidden = !(change && entry.diffShown);
    placeChanges();
  }
  /* The words of a plan card's Copy and Download. A Codex page draws a plan as a row (createPlanRow), not a card. */
  const PLAN_COPY = 'Copy the plan';
  const PLAN_SAVE = 'Download the plan as PLAN.md';
  /* Once a turn has ended its change card goes after the turn's last reply (P.changesSpot); while the turn runs it stays
     where Codex first sent it. On a Codex page a reply's card goes into the reply, after its words and before its Copy
     and the buttons after it (replyActions appends those after the card when they come later), as Codex's page puts a
     turn's card right under the reply's words and the turn's actions under the card. */
  const endedTurns = new Set();
  function placeChanges() {
    if (CX) CX.undoTurns(endedTurns);
    const cards = ordered.filter((e) => e.changes && e.item);
    if (!cards.length) return;
    const rows = ordered.map((e) => (e.item ? { id: e.item.id, kind: e.item.kind, turn: e.item.turn } : null));
    for (const c of cards) {
      const spot = P.changesSpot(rows, { id: c.item.id, turn: c.item.turn }, endedTurns);
      const host = spot ? nodes.get(spot) : null;
      if (!host || !host.el || !host.el.parentNode) continue;
      if (AGENT === 'Codex' && host.el.classList.contains('reply')) {
        const acts = host.acts && host.acts.parentNode === host.el ? host.acts : null;
        if (c.el.parentNode !== host.el || c.el.nextElementSibling !== acts) host.el.insertBefore(c.el, acts);
      } else if (host.el.nextElementSibling !== c.el) host.el.after(c.el);
    }
  }

  /* A plan Codex proposes, as the Claude Code panel's new look shows a plan to review: a row of the turn, "Codex’s plan"
     and the plan's title (P.planRowTitle), which opens the plan rendered in a tab of its own ('cxShowPlan'), its whole
     title as the tip when cut; "Codex’s plan" alone while the plan has no title yet. */
  function createPlanRow(entry) {
    entry.planRow = true;
    entry.el = el('div', 'tool tl bare-row plan-row');
    const { meta, time } = metaRow();
    entry.time = time;
    entry.head = el('div', 'tool-head');
    entry.name = el('span', 'tool-name', 'Codex\u2019s plan');
    entry.summary = el('span', 'tool-summary plan-link');
    entry.summary.setAttribute('role', 'link');
    entry.summary.tabIndex = 0;
    const open = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (entry.item && entry.item.text) api.postMessage({ type: 'cxShowPlan', text: entry.item.text });
    };
    entry.summary.addEventListener('click', open);
    entry.summary.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') open(e); });
    entry.head.append(entry.name, entry.summary);
    entry.el.append(meta, entry.head);
  }
  function fillPlanRow(entry, item) {
    stampIn(entry.time, item);
    entry.el.className = `tool tl bare-row plan-row state-${item.state || 'done'}`;
    const { title, whole } = P.planRowTitle(item.text || '');
    put(entry.summary, title);
    entry.summary.hidden = !title;
    entry.summary.title = title && title !== whole ? whole : '';
  }
  function createPlan(entry) {
    entry.plan = true;
    entry.el = el('div', 'plan-card tl');
    const { meta, time } = metaRow();
    entry.time = time;
    const box = el('div', 'plan-box');
    const top = el('div', 'plan-head');
    entry.label = el('span', 'plan-title');
    entry.state = el('span', 'plan-state');
    entry.copyBtn = el('button', 'plan-act plan-copy');
    entry.copyBtn.type = 'button';
    entry.copyBtn.title = PLAN_COPY;
    entry.copyBtn.setAttribute('aria-label', PLAN_COPY);
    entry.copyBtn.append(icon('copy'));
    entry.foldBtn = el('button', 'plan-act plan-fold');
    entry.foldBtn.type = 'button';
    entry.foldBtn.append(icon('chevron-up'));
    entry.saveBtn = el('button', 'plan-act plan-save');
    entry.saveBtn.type = 'button';
    entry.saveBtn.title = PLAN_SAVE;
    entry.saveBtn.setAttribute('aria-label', PLAN_SAVE);
    entry.saveBtn.append(icon('desktop-download'));
    top.append(entry.label, entry.state, entry.saveBtn, entry.copyBtn, entry.foldBtn);
    entry.body = el('div', 'md plan-md');
    entry.moreBtn = el('button', 'plan-more');
    entry.moreBtn.type = 'button';
    entry.moreBtn.hidden = true;
    box.append(top, entry.body, entry.moreBtn);
    entry.el.append(meta, box);
    attachNotes(entry, box);
    entry.copyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      api.postMessage({ type: 'copy', text: (entry.item && entry.item.text) || '' });
      entry.copyBtn.classList.add('copied');
      entry.copyBtn.replaceChildren(icon('check'));
      setTimeout(() => {
        entry.copyBtn.classList.remove('copied'); entry.copyBtn.replaceChildren(icon('copy'));
        entry.copyBtn.title = PLAN_COPY; entry.copyBtn.setAttribute('aria-label', PLAN_COPY);
      }, 1500);
    });
    entry.saveBtn.addEventListener('click', (e) => { e.stopPropagation(); api.postMessage({ type: 'savePlan', text: (entry.item && entry.item.text) || '' }); });
    entry.foldBtn.addEventListener('click', (e) => { e.stopPropagation(); entry.planFolded = !entry.planFolded; paintPlan(entry); });
    entry.moreBtn.addEventListener('click', (e) => { e.stopPropagation(); entry.planWhole = !entry.planWhole; paintPlan(entry); });
    planOf.set(entry.body, entry);
    planWatch.observe(entry.body);
  }
  function fillPlan(entry, item) {
    stampIn(entry.time, item);
    const h = O.planHead(item);
    /* The classes Codex's page puts on the card (codex-timeline.js paintPlan, its fold among them) stay on it. */
    const own = [...entry.el.classList].filter((c) => c.startsWith('cx-'));
    entry.el.className = `plan-card tl state-${item.state}`;
    if (own.length) entry.el.classList.add(...own);
    /* A Claude Code page names the plan as the Claude Code panel's new look does: Claude's plan, then the plan's own
       title, its first heading without a leading "Plan:". */
    const heading = AGENT === 'Claude Code' && NEW_LOOK ? (/^\s*#{1,6}\s+(.+)$/m.exec(item.text || '') || [])[1] : '';
    put(entry.label, AGENT === 'Claude Code' && NEW_LOOK ? `Claude’s plan${heading ? ` ${heading.replace(/^Plan:\s*/i, '').trim()}` : ''}` : h.title);
    put(entry.state, h.state);
    if ((item.text || '') !== entry.text) {
      entry.text = item.text || '';
      scheduleRender(entry);
      /* Once drawn, the plan may have grown past its cut while its box kept its height, which the watch does not see. */
      requestAnimationFrame(() => requestAnimationFrame(() => paintPlanSize(entry)));
    }
    paintPlan(entry);
  }
  function paintPlan(entry) {
    const folded = !!entry.planFolded;
    entry.el.classList.toggle('plan-folded', folded);
    entry.el.classList.toggle('plan-whole', !!entry.planWhole);
    entry.body.hidden = folded;
    entry.saveBtn.hidden = !caps.savePlan || !(entry.item && entry.item.text) || (entry.item && entry.item.state === 'running');
    entry.foldBtn.replaceChildren(icon(folded ? 'chevron-down' : 'chevron-up'));
    entry.foldBtn.title = folded ? 'Show the plan' : 'Fold the plan to its title';
    entry.foldBtn.setAttribute('aria-expanded', folded ? 'false' : 'true');
    put(entry.moreBtn, entry.planWhole ? 'Collapse plan' : 'Expand plan');
    paintPlanSize(entry);
  }
  /* ---------- comments on a plan whose request is open (Claude Code's plan card) ---------- */

  /* While the plan's request is open, text selected in the plan (`entry.body`, inside `holder`, which places the
     button) takes a comment, as in Claude Code's plan preview: a Comment button by the selection, then a box for the
     comment under the plan (media/plan-notes.js, which the plan's tab takes comments with too). The comment goes to the
     host, which keeps the request's comments and gives the list back to this page and to the plan's tab (planNotes). */
  function attachNotes(entry, holder) {
    entry.notes = PN.attach(entry.body, holder, {
      enabled: () => !!openPlanAsk(),
      max: P.DENY_MAX,
      onAdd: (n) => { const ask = openPlanAsk(); if (ask) api.postMessage({ type: 'planNote', requestId: ask.item.requestId, ...n }); },
      onClose: () => input.focus(),
    });
  }
  /* A plan request whose plan has no card of its own (Claude Code gives the plan only with the request, not with the
     call): the plan shows in the request, where its text takes comments as a card's does. */
  function paintAskPlan(entry, req, decided) {
    if (NEW_LOOK) { paintAskLine(entry, req, decided); return; }
    const turn = entry.item && entry.item.turn;
    const carded = [...nodes.values()].some((e) => e.plan && e.item && e.item.turn === turn);
    const shown = !decided && typeof req.plan === 'string' && !!req.plan.trim() && !carded;
    if (!entry.askPlanBox) {
      if (!shown) return;
      entry.askPlanBox = el('div', 'ask-plan-box');
      entry.body = el('div', 'md plan-md ask-plan');
      entry.askPlanBox.append(entry.body);
      entry.path.after(entry.askPlanBox);
      attachNotes(entry, entry.askPlanBox);
    }
    entry.askPlanBox.hidden = !shown;
    /* Drawn again, it has lost its comments' marks, which paintPlanNotes then draws again. */
    if (shown && entry.askPlanText !== req.plan) { entry.askPlanText = req.plan; renderMarkdown(entry.body, req.plan, false); entry.noteMarks = null; }
  }

  /* The new look shows the plan of a plan request only in its tab, as the Claude Code panel's new look does: where the
     plan showed, an open request keeps one line naming it, "Claude's plan" and its title, which opens the tab, when its
     call has no row to name it (planRow); the name of the plan's file, which opens the file, for a plan without a title. */
  function paintAskLine(entry, req, decided) {
    const item = entry.item;
    const rowed = !!(item && item.toolItem && nodes.has(item.toolItem));
    const plan = typeof req.plan === 'string' ? req.plan : '';
    const { title, whole } = P.planRowTitle(plan);
    const file = typeof req.path === 'string' ? req.path : '';
    const shown = !decided && !rowed && !!plan.trim() && (!!title || !!file);
    if (!entry.askLine) {
      if (!shown) return;
      entry.askLine = el('div', 'ask-plan-line');
      entry.askLink = el('span', 'plan-link');
      entry.askLink.setAttribute('role', 'link');
      entry.askLink.tabIndex = 0;
      entry.askLine.append(el('span', 'ask-plan-name', 'Claude’s plan'), entry.askLink);
      entry.path.after(entry.askLine);
    }
    entry.askLine.hidden = !shown;
    if (!shown) return;
    const s = entry.askLink;
    put(s, title || P.pathParts(file).name);
    s.classList.toggle('plan-link', !!title);
    s.classList.toggle('file-link', !title);
    if (title) { s.dataset.item = item.id; delete s.dataset.path; s.title = title === whole ? '' : whole; }
    else { s.dataset.path = file; delete s.dataset.item; s.title = file; }
  }

  /* The comments on each open plan request, by request id, as the host keeps them ('planNotes'): [{ id, selectedText,
     comment, start, end }]. */
  const planNotes = new Map();
  /* They go into the page's saved state too, as the host last gave them: the host's go with the window when it is loaded
     again, while the request stays open, so the page loaded then gives them back (planNotesKept, once a request it
     kept comments for is open on it and the host has none for it). */
  const PLAN_NOTES_KEPT = 5;
  const keptNotes = kept.planNotes && typeof kept.planNotes === 'object' && !Array.isArray(kept.planNotes) ? { ...kept.planNotes } : {};
  function keepPlanNotes() {
    keep({ planNotes: Object.fromEntries([...planNotes].slice(-PLAN_NOTES_KEPT)) });
  }
  function giveNotesBack(entry, req, decided) {
    const id = entry.item && entry.item.requestId;
    const back = id && !decided && typeof req.plan === 'string' ? keptNotes[id] : null;
    if (!back) return;
    delete keptNotes[id];
    if (!planNotes.has(id) && Array.isArray(back) && back.length) api.postMessage({ type: 'planNotesKept', requestId: id, notes: back });
  }
  /* The open request that asks to accept a plan, for an agent that takes words with a denial; null when none. */
  function openPlanAsk() {
    if (!caps.denyMessage) return null;
    for (const e of nodes.values()) {
      const it = e.item;
      if (it && it.kind === 'permission' && !it.decision && !e.sent && it.request && typeof it.request.plan === 'string') return e;
    }
    return null;
  }
  /* The request entry of request `requestId`, or null. */
  const askEntry = (requestId) => [...nodes.values()].find((x) => x.item && x.item.kind === 'permission' && x.item.requestId === requestId) || null;
  /* The host's list of the comments on request `requestId`, after a change on this page or in the plan's tab. */
  function notesFromHost(requestId, notes) {
    const list = Array.isArray(notes) ? notes.filter((n) => n && typeof n.id === 'string' && typeof n.comment === 'string') : [];
    if (list.length) planNotes.set(requestId, list); else planNotes.delete(requestId);
    delete keptNotes[requestId];
    keepPlanNotes();
    const e = askEntry(requestId);
    if (e) fill(e, e.item);
    else paintNoteMarks(requestId, list);
  }
  function noteRemove(requestId, id) {
    api.postMessage({ type: 'planNoteRemove', requestId, id });
  }
  const noteNumber = PN.noteNumber;
  /* The drawn copies of request `requestId`'s plan: the plan cards of its turn, and the plan shown in the request. */
  function planBodies(requestId) {
    const e = askEntry(requestId);
    if (!e) return [];
    const turn = e.item.turn;
    const cards = [...nodes.values()].filter((x) => x.plan && x.item && x.item.turn === turn && x.body).map((x) => x.body);
    return e.askPlanBox && !e.askPlanBox.hidden && e.body ? [...cards, e.body] : cards;
  }
  /* The ranges lit for each request's comments. */
  const litNotes = new Map();
  /* Marks in the plan's text where each comment of request `requestId` is: its words lit (CSS.highlights, where the
     page has it) and its number after them (media/plan-notes.js). Called with no notes, takes the marks away. */
  function paintNoteMarks(requestId, notes) {
    const ranges = PN.paintMarks(planBodies(requestId), notes);
    if (ranges.length) litNotes.set(requestId, ranges); else litNotes.delete(requestId);
    PN.lightAll(window, [...litNotes.values()].flat());
  }
  /* A plan drawn again loses its marks: they are drawn again in it. */
  function repaintPlanMarks(entry) {
    for (const [requestId, notes] of planNotes) {
      const e = askEntry(requestId);
      if (e && entry.item && e.item.turn === entry.item.turn) paintNoteMarks(requestId, notes);
    }
  }
  /* An open plan request with comments, as Claude Code's card has it: "Send N comments?" over the comments, each with
     its number, its quote and a button that removes it, and only "Send feedback and keep planning", which key 1 presses;
     without comments its own answers. */
  function paintPlanNotes(entry, req, decided) {
    giveNotesBack(entry, req, decided);
    const plan = typeof req.plan === 'string';
    const notes = plan && !decided ? planNotes.get(entry.item.requestId) || [] : [];
    const marked = notes.map((n) => n.id).join(' ');
    if (entry.noteMarks !== marked) { entry.noteMarks = marked; paintNoteMarks(entry.item.requestId, notes); }
    if (!entry.notesBox) {
      if (!notes.length) return;
      entry.notesBox = el('div', 'plan-notes');
      entry.actions.before(entry.notesBox);
    }
    entry.notesBox.hidden = !notes.length;
    const many = notes.length === 1 ? 'comment' : 'comments';
    if (notes.length) {
      entry.heading.querySelector('.perm-label').textContent = `Send ${notes.length} ${many}?`;
      entry.desc.textContent = `Remove the ${many} to ${req.plan.trim() ? 'accept the plan' : 'exit plan mode'}`;
      entry.desc.hidden = false;
      /* The new look lists them as the Claude Code panel's does (PN.cardList), the box for other words then the
         second answer (planDenyKey). */
      entry.notesBox.classList.toggle('numbered', NEW_LOOK);
      if (NEW_LOOK) entry.notesBox.replaceChildren(...PN.cardList(document, notes, (n) => noteRemove(entry.item.requestId, n.id)).childNodes);
      else entry.notesBox.replaceChildren(el('div', 'plan-notes-title', `Comments (${notes.length})`), ...notes.map((n, i) => {
        const row = el('div', 'plan-note');
        row.append(el('span', 'plan-note-n', noteNumber(i)));
        const body = el('div', 'plan-note-body');
        body.append(el('div', 'plan-note-quote', `"${n.selectedText.length > 80 ? `${n.selectedText.slice(0, 80)}\u2026` : n.selectedText}"`), el('div', null, n.comment));
        const x = el('button', 'plan-note-remove', '\u00d7');
        x.type = 'button';
        x.title = 'Remove comment';
        x.setAttribute('aria-label', 'Remove comment');
        x.addEventListener('click', (e) => { e.stopPropagation(); noteRemove(entry.item.requestId, n.id); });
        row.append(body, x);
        return row;
      }));
    }
    const list = O.choicesOf(req) || [];
    entry.decide.forEach((b, i) => {
      const deny = b.dataset.decision === 'deny';
      const c = list[i];
      if (notes.length) {
        if (!deny) b.hidden = true;
        else { b.textContent = 'Send feedback and keep planning'; b.dataset.key = '1'; b.classList.add('primary'); }
      } else if (c) {
        if (b.textContent !== c.label) b.textContent = c.label;
        b.dataset.key = String(i + 1);
        b.classList.toggle('primary', i === 0);
      }
    });
    planDenyKey(entry, notes.length > 0);
    if (!decided) put(entry.hint, notes.length ? `Press 1 to answer${escHint()}` : `Press 1 to ${list.length || 3} to answer${escHint()}`);
  }
  /* With comments, the box for what to do instead is the second answer, as on the Claude Code panel's card: 2 is its
     key and written by it; without, the key it had. */
  function planDenyKey(entry, commented) {
    if (!entry.denyRow) return;
    if (commented) {
      if (!('keyBeforeNotes' in entry)) entry.keyBeforeNotes = entry.denyKey;
      entry.denyKey = '2';
    } else if ('keyBeforeNotes' in entry) {
      if (entry.keyBeforeNotes === undefined) delete entry.denyKey; else entry.denyKey = entry.keyBeforeNotes;
      delete entry.keyBeforeNotes;
    }
    const key = entry.denyRow.querySelector('.perm-key');
    const shown = entry.denyKey || '4';
    if (key && key.textContent !== shown) key.textContent = shown;
  }

  /* Expand plan shows only while the plan is cut short, or once it was pressed. */
  function paintPlanSize(entry) {
    const cut = !entry.planFolded && !entry.planWhole && entry.body.scrollHeight > entry.body.clientHeight + 1;
    entry.moreBtn.hidden = entry.planFolded || !(cut || entry.planWhole);
  }

  /* The start of a code review Codex runs: a line across the log naming what it reviews, as a compaction's line is
     drawn, with the review's prompt folded under it when the event brings it. Its end replaces it. */
  function createReview(entry) {
    entry.review = true;
    entry.el = el('div', 'compaction review-start');
    const row = el('div', 'compaction-line');
    entry.label = el('span', 'compaction-label');
    row.append(entry.label);
    entry.details = el('details', 'compaction-summary review-prompt');
    entry.promptLine = el('summary');
    entry.body = el('div', 'md plain');
    entry.details.append(entry.promptLine, entry.body);
    entry.el.append(row, entry.details);
  }
  function fillReview(entry, item) {
    const r = O.reviewLine(item);
    entry.el.className = `compaction review-start status-${item.state === 'running' ? 'running' : item.state === 'error' ? 'failed' : 'completed'}`;
    put(entry.label, r.label);
    entry.label.title = item.title || '';
    put(entry.promptLine, r.promptLine);
    put(entry.body, r.prompt);
    entry.details.hidden = !r.prompt;
  }

  /* A hook's feedback or a notice Agent Tower sent the agent: one grey line that opens to the whole text. */
  function createAside(entry) {
    entry.el = el('details', 'reasoning aside tl');
    const summary = el('summary');
    entry.time = el('span', 'time');
    entry.label = el('span', 'label');
    summary.append(entry.time, entry.label);
    entry.body = el('div', 'aside-text');
    entry.el.append(summary, entry.body);
  }
  /* A line of the program's (`system`: a notice, a task's end) is drawn as a group chat draws its own lines, small and
     grey in the middle of the log, and opens to the message as it came (`raw`). */
  function fillAside(entry, item) {
    entry.el.classList.toggle('sys-line', item.system === true);
    stampIn(entry.time, item);
    put(entry.label, O.asideLine(item));
    put(entry.body, item.system === true && item.raw ? item.raw : item.text || '');
  }
  /* A notice's words, with the time and the delay after the turn's message in front of one that has an `origin`; a line
     of the program's in the middle of the log, opening to the message as it came where that says more. */
  function fillNotice(entry, item) {
    if (item.system !== true) {
      if (entry.sys) { entry.sys = null; entry.el.replaceChildren(); }
      const time = P.noticeInto(entry.el, item, stamp);
      if (time) stampIn(time, item);
      return;
    }
    if (!entry.sys) {
      const details = el('details', 'sys-fold');
      const line = el('summary', 'sys-words');
      const raw = el('div', 'sys-raw');
      details.append(line, raw);
      entry.el.replaceChildren(details);
      entry.sys = { details, line, raw };
    }
    entry.el.classList.add('sys-line');
    const time = P.noticeInto(entry.sys.line, item, stamp);
    if (time) stampIn(time, item);
    if (item.turnError === true) entry.el.append(errorActions(item));
    const raw = String(item.raw || '').trim();
    const more = !!raw && raw !== String(item.text || '').trim();
    entry.sys.details.classList.toggle('sys-plain', !more);
    put(entry.sys.raw, more ? raw : '');
    if (!more) entry.sys.details.open = false;
  }

  /* The error a turn ended with, on every agent's page, as the Claude Code panel's new look draws a failed
     reply: a red dot, the time and the delay after the turn's message, the error's first words in red (P.errorHead) and
     the rest in the text's colour; under it Copy, and Switch model, which opens the model list, or Try again, which
     sends what P.againWords gives while the conversation is idle, where the error calls for one (P.errorWays); under
     an earlier failed row than the latest, as on the panel, Copy only while the pointer or the focus is on it and no
     way on (.last-fail, markLines). */
  function fillTurnError(entry, item) {
    if (entry.sys) { entry.sys = null; entry.el.replaceChildren(); }
    if (!entry.fail) {
      const { meta, time } = metaRow();
      const words = el('div', 'error-words');
      const lead = el('span', 'error-head');
      const rest = el('span', 'error-rest');
      words.append(lead, rest);
      const copy = actButton('error-copy', 'copy', 'Copy error');
      copy.addEventListener('click', (e) => { e.stopPropagation(); api.postMessage({ type: 'copy', text: String((entry.item && entry.item.text) || '') }); });
      const way = (cls, label, fn) => {
        const b = el('button', `error-way ${cls}`, label);
        b.type = 'button';
        b.addEventListener('click', (e) => { e.stopPropagation(); fn(e); });
        return b;
      };
      /* Opened from here by a click no key made, as from the model button, the lit row has no ring until a key moves it. */
      const model = way('error-model', 'Switch model', (e) => { if (!modelMenu.hidden) return; openModels(); if (MF) MF.openedBy(modelMenu, e); });
      const again = way('error-again', 'Try again', () => {
        const asked = P.againWords(ordered.map((x) => x.item));
        if (asked && (!head || head.status === 'idle')) api.postMessage({ type: 'send', text: asked });
      });
      const ways = el('div', 'error-ways');
      ways.append(copy, model, again);
      entry.el.replaceChildren(meta, words, ways);
      entry.fail = { time, lead, rest, model, again };
    }
    entry.el.classList.add('turn-error', 'tl', 'state-error');
    stampIn(entry.fail.time, item);
    const said = P.errorHead(item.text);
    put(entry.fail.lead, said.head);
    put(entry.fail.rest, said.rest);
    const ways = P.errorWays(item);
    entry.fail.model.hidden = !ways.includes('model') || modelSel.hidden;
    entry.fail.again.hidden = !ways.includes('again') || !P.turnMessage(userEntries.map((u) => u.item), item.turn);
    /* This row's entry is in the log's order before its item is set (upsert), so its own item is given. */
    const asked = P.againWords(ordered.map((x) => (x === entry ? item : x.item)));
    entry.fail.again.title = asked === P.AGAIN_WORDS ? '' : `Sends \u201c${asked}\u201d`;
  }

  /* Under a turn that failed, as on the Claude Code panel: Copy error, Try again, which sends what P.againWords gives
     while the conversation is idle, and Show Logs. */
  function errorActions(item) {
    const row = el('span', 'error-acts');
    const btn = (label, fn) => {
      const b = el('button', 'error-act', label);
      b.type = 'button';
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(b); });
      return b;
    };
    row.append(btn('Copy error', (b) => {
      api.postMessage({ type: 'copy', text: String(item.text || '') });
      b.textContent = 'Copied';
      setTimeout(() => { b.textContent = 'Copy error'; }, 1200);
    }));
    const asked = P.turnMessage(userEntries.map((u) => u.item), item.turn);
    if (asked) row.append(btn('Try again', () => { if (!head || head.status === 'idle') api.postMessage({ type: 'send', text: P.againWords(ordered.map((x) => x.item)) }); }));
    row.append(btn('Show Logs', () => api.postMessage({ type: 'showLogs' })));
    return row;
  }
  /* The badge on a message a scheduled wake-up sent, in VS Code's display language. */
  /* Goal mode of a Codex conversation's box (T.GOAL_PLACEHOLDER): a Goal mark in the box's toolbar after a divider, where
     Codex's own has it, with × (Clear goal) to leave it, as does Esc in the empty box. Going into goal mode turns plan
     mode off, as Codex's own does. */
  let goalMode = false;
  let goalChip = null;
  function setGoalMode(on) {
    const was = goalMode;
    goalMode = !!on && caps.goal;
    if (goalMode && !was && !planBtn.hidden && T.planOn(lastOptions)) planBtn.click();
    if (goalMode && !goalChip) {
      goalChip = el('span', 'goal-chip');
      const off = el('button', 'chip-act goal-off');
      off.type = 'button';
      off.title = 'Clear goal';
      off.setAttribute('aria-label', 'Clear goal');
      off.append(icon('close'));
      off.addEventListener('click', () => { setGoalMode(false); input.focus(); });
      goalChip.append(icon('target'), el('span', 'goal-chip-text', 'Goal'), off);
      planBtn.after(goalChip);
    }
    if (goalChip) goalChip.hidden = !goalMode;
    placeholder();
    if (goalMode) input.focus();
  }
  /* The hook runs a turn ended with (its figures item's hookRuns), [] for a turn without them. */
  function turnHookRuns(turn) {
    if (turn == null) return [];
    const fig = ordered.find((e) => e.item && e.item.kind === 'figures' && e.item.turn === turn);
    return fig && Array.isArray(fig.item.hookRuns) ? fig.item.hookRuns : [];
  }
  /* The warnings the latest turn's hooks gave (O.hookWarnings), above the message box as on Codex's own page, once that
     turn has ended and until another starts: each on its line, with the turn's Hook stats and Dismiss hook warning,
     which hides them for that turn. */
  let hookBanner = null;
  const hookDismissed = new Set();
  function paintHookWarning() {
    /* A message of yours that no turn has taken yet starts the next one. */
    let latest = null;
    for (let i = ordered.length - 1; i >= 0; i--) {
      const it = ordered[i].item;
      if (!it) continue;
      if (it.kind === 'user' && it.turn == null) break;
      if (it.turn != null) { latest = it.turn; break; }
    }
    const ended = latest != null && ordered.some((e) => e.item && e.item.kind === 'figures' && e.item.turn === latest);
    const turn = ended && !hookDismissed.has(latest) ? latest : null;
    const runs = turn != null ? turnHookRuns(turn) : [];
    const warnings = O.hookWarnings(runs);
    const st = warnings.length ? O.hookStats(runs) : null;
    if (!st) { if (hookBanner) hookBanner.hidden = true; return; }
    if (!hookBanner) {
      hookBanner = el('div', 'hook-banner');
      hookBanner.setAttribute('role', 'status');
      const stats = el('button', 'chip-act hook-stats-btn');
      stats.type = 'button';
      stats.title = 'Hook stats';
      stats.setAttribute('aria-label', 'Hook stats');
      stats.append(icon('pulse'));
      stats.addEventListener('click', () => openHookStats(turnHookRuns(hookBanner.dataset.turn)));
      const dismiss = el('button', 'chip-act hook-dismiss');
      dismiss.type = 'button';
      dismiss.title = 'Dismiss hook warning';
      dismiss.setAttribute('aria-label', 'Dismiss hook warning');
      dismiss.append(icon('close'));
      dismiss.addEventListener('click', () => { if (hookBanner.dataset.turn) hookDismissed.add(hookBanner.dataset.turn); hookBanner.hidden = true; });
      const acts = el('div', 'hook-acts');
      acts.append(stats, dismiss);
      hookBanner.append(icon('warning'), el('div', 'hook-text'), acts);
      $('queued').before(hookBanner);
    }
    hookBanner.dataset.turn = turn;
    hookBanner.querySelector('.hook-text').replaceChildren(...warnings.map((w) => el('p', 'hook-line', w)));
    hookBanner.querySelector('.hook-stats-btn').classList.toggle('hook-bad', st.blocked > 0 || st.failed > 0);
    hookBanner.hidden = false;
  }
  /* While Claude Code does not trust the conversation's folder, the line Claude Code's panel shows on top of its
     message box instead of starting a session, with Review trust, which asks again, and Hide; it sits right over the
     box, out of the log, so that the empty page keeps its mark; while it shows, the empty page's data-stop-notice hides
     its line of words, as the panel's does (claude-trust-line.css). */
  const UNTRUSTED = 'This folder isn\u2019t trusted, so Claude Code doesn\u2019t start a session here.';
  let trustLine = null;
  const showTrust = (on) => {
    trustLine.hidden = !on;
    if (welcomeEl) welcomeEl.toggleAttribute('data-stop-notice', on);
  };
  function paintTrust(trusted) {
    if (trusted) { if (trustLine) showTrust(false); return; }
    if (!trustLine) {
      trustLine = el('div', 'hook-banner trust-line');
      trustLine.setAttribute('role', 'status');
      const review = el('button', 'trust-review', 'Review trust');
      review.type = 'button';
      review.addEventListener('click', () => {
        if (review.getAttribute('aria-busy') === 'true') return;
        review.setAttribute('aria-busy', 'true');
        review.textContent = 'Checking\u2026';
        api.postMessage({ type: 'reviewTrust' });
      });
      const hide = el('button', 'chip-act trust-hide');
      hide.type = 'button';
      hide.title = 'Hide';
      hide.setAttribute('aria-label', 'Hide');
      hide.append(icon('close'));
      hide.addEventListener('click', () => { showTrust(false); });
      const text = el('div', 'hook-text');
      const line = el('p', 'hook-line');
      line.append(document.createTextNode(`${UNTRUSTED} `), review);
      text.append(line);
      const acts = el('div', 'hook-acts');
      acts.append(hide);
      trustLine.append(icon('warning'), text, acts);
      dock.insertBefore(trustLine, form);
    }
    const review = trustLine.querySelector('.trust-review');
    review.removeAttribute('aria-busy');
    review.textContent = 'Review trust';
    showTrust(true);
  }
  /* Hook stats of a turn (O.hookStats): Runs, Blocked and Failed, then its Run history, each run opening to what it
     said. Esc, Close or a click outside the box closes it. */
  let hookBox = null;
  function openHookStats(runs) {
    const st = O.hookStats(runs);
    if (!st) return;
    if (!hookBox) {
      const cover = el('div', 'goal-edit-cover hook-cover');
      const box = el('div', 'goal-edit hook-box');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Hook stats');
      const close = el('button', 'secondary hook-close', 'Close');
      close.type = 'button';
      const counts = el('div', 'hook-counts');
      const list = el('ul', 'hook-list');
      const row = el('div', 'edit-actions');
      row.append(close);
      box.append(el('div', 'goal-edit-title', 'Hook stats'), counts, el('div', 'hook-history', 'Run history'), list, row);
      cover.append(box);
      document.body.append(cover);
      const shut = () => { cover.hidden = true; input.focus(); };
      close.addEventListener('click', shut);
      cover.addEventListener('mousedown', (e) => { if (e.target === cover) shut(); });
      window.addEventListener('keydown', (e) => { if (!cover.hidden && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); shut(); } }, true);
      hookBox = { cover, counts, list, close };
    }
    hookBox.counts.replaceChildren(...[['Runs', st.runs], ['Blocked', st.blocked], ['Failed', st.failed]].map(([k, v]) => {
      const c = el('div', 'hook-count');
      c.append(el('span', 'hook-count-k', k), el('span', 'hook-count-n', String(v)));
      return c;
    }));
    hookBox.list.replaceChildren(...st.rows.map((r) => {
      const li = el('li');
      const d = el('details', `hook-run hook-${r.state}`);
      const sum = el('summary');
      sum.append(el('span', 'hook-status', r.status), el('span', 'hook-event', r.eventName), el('span', 'hook-source', r.source));
      const body = el('div', 'hook-said');
      if (r.statusMessage) body.append(el('p', 'hook-message', r.statusMessage));
      for (const o of r.said) {
        const part = el('div', 'hook-out');
        part.append(el('span', 'hook-kind', o.kind), el('p', `hook-out-text${o.error ? ' hook-error' : ''}`, o.text));
        body.append(part);
      }
      if (r.silent) body.append(el('p', 'hook-message', r.silent));
      d.append(sum, body);
      li.append(d);
      return li;
    }));
    hookBox.cover.hidden = false;
    hookBox.close.focus();
  }

  /* Edit goal, as Codex's own page has it: a box over the page with the objective in a text box of 12 rows named Goal,
     Cancel and Save, which sets it as the goal and makes it active. Save waits for words that differ from those the box
     opened with; once pressed, the box waits for the extension's answer (goalSaved) and says when the save failed. Esc
     or a click outside the box cancels. */
  let goalEdit = null;
  function goalEditPaint() {
    const v = goalEdit.area.value.trim();
    goalEdit.save.disabled = goalEdit.saving || !v || v === goalEdit.opened;
    goalEdit.area.disabled = goalEdit.saving;
  }
  function openGoalEdit(objective) {
    if (!goalEdit) {
      const cover = el('div', 'goal-edit-cover');
      cover.hidden = true;
      const box = el('div', 'goal-edit goal-edit-goal');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Edit goal');
      const area = el('textarea', 'goal-edit-text');
      area.setAttribute('aria-label', 'Goal');
      area.rows = 12;
      const cancel = el('button', 'secondary goal-edit-cancel', 'Cancel');
      cancel.type = 'button';
      const save = el('button', 'primary goal-edit-save', 'Save');
      save.type = 'button';
      const row = el('div', 'edit-actions');
      row.append(cancel, save);
      box.append(el('div', 'goal-edit-title', 'Edit goal'), area, row);
      /* Over the title the goal's mark, and × at the top right, as Codex's own box has them. */
      const mark = el('span', 'goal-edit-mark');
      mark.setAttribute('aria-hidden', 'true');
      mark.append(icon('target'));
      const shut = el('button', 'goal-edit-close');
      shut.type = 'button';
      shut.title = 'Close';
      shut.setAttribute('aria-label', 'Close');
      shut.append(icon('close'));
      box.prepend(mark, shut);
      cover.append(box);
      document.body.append(cover);
      const close = () => { cover.hidden = true; goalEdit.saving = false; input.focus(); };
      const go = () => {
        if (save.disabled) return;
        goalEdit.saving = true;
        goalEditPaint();
        api.postMessage({ type: 'setGoal', objective: area.value.trim(), edit: true });
      };
      cancel.addEventListener('click', close);
      shut.addEventListener('click', close);
      save.addEventListener('click', go);
      cover.addEventListener('mousedown', (e) => { if (e.target === cover) close(); });
      area.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); close(); }
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); go(); }
      });
      area.addEventListener('input', goalEditPaint);
      goalEdit = { cover, area, save, close, opened: '', saving: false };
    }
    goalEdit.area.value = String(objective || '');
    goalEdit.opened = goalEdit.area.value.trim();
    goalEdit.saving = false;
    goalEditPaint();
    goalEdit.cover.hidden = false;
    goalEdit.area.focus();
    goalEdit.area.setSelectionRange(goalEdit.area.value.length, goalEdit.area.value.length);
  }
  /* The objective of a goal you set (a userMessage with `goal`, view-model) says so under it with Codex's goal mark, as
     on Codex's own page. */
  function paintSentGoal(entry, item) {
    const on = AGENT === 'Codex' && item.goal === true;
    if (!on) { if (entry.goalMark) { entry.goalMark.remove(); entry.goalMark = null; } return; }
    if (!entry.goalMark) {
      if (window.ChatGoalBar) window.ChatGoalBar.ensureStyle(document);
      entry.goalMark = el('div', 'sent-goal');
      entry.goalMark.append(icon('target'), el('span', null, T.GOAL_SENT));
      entry.box.after(entry.goalMark);
    }
  }
  /* A request for a code review is marked Review mode on a line under it at its right, as on Codex's own page and as
     a goal's Sent as goal is. */
  function paintReview(entry, item) {
    if (!item.review) { if (entry.reviewMark) { entry.reviewMark.remove(); entry.reviewMark = null; } return; }
    if (!entry.reviewMark) { entry.reviewMark = el('div', 'review-mark', 'Review mode'); entry.box.after(entry.reviewMark); }
  }
  function paintWakeup(entry, item) {
    paintFired(entry, item.wakeup && typeof item.fired === 'string' ? item.fired : '');
    if (!item.wakeup) {
      if (entry.wake) { entry.wake.remove(); entry.wake = null; }
      return;
    }
    if (!entry.wake) entry.wake = el('span', 'wake-badge');
    const zh = P.badgeLanguage('auto', supBadge.ui) === 'zh';
    entry.wake.lang = zh ? 'zh-CN' : 'en';
    put(entry.wake, zh ? '定时唤醒' : 'Scheduled wake-up');
    /* A Codex page heads the message with it, on a line of its own (codex-messages.css); other pages put it after the
       time. It looks and hovers the same on every page. The message's words are drawn again on each fill, so on a Codex
       page it goes back in front each time. */
    if (AGENT === 'Codex') {
      if (entry.body.firstChild !== entry.wake) entry.body.prepend(entry.wake);
    } else if (entry.wake.parentNode !== entry.meta) entry.meta.appendChild(entry.wake);
    entry.wake.title = zh ? '这条消息由这个对话设下的定时唤醒发出，不是你发的' : 'Sent by the wake-up this conversation set, not by you';
  }
  /* What fired a Claude Code scheduled prompt (`fired`), as the Claude Code panel heads its box: a clock, the time and
     those words on a line of their own above the prompt (chat.css .msg.user.fired). */
  function paintFired(entry, words) {
    entry.el.classList.toggle('fired', P.firedHead(entry.meta, entry.time, words));
  }

  /* The answers a request offers beyond the common three, in the agent's order, each on a button of its own that the
     keys 1 to 9 press; without them the three buttons made with the request stay. */
  function paintChoices(entry, req) {
    const list = O.choicesOf(req);
    const key = list ? JSON.stringify(list) : '';
    if (key === (entry.choiceKey || '')) return;
    entry.choiceKey = key;
    if (!list) return;
    entry.decide = list.map((c, i) => {
      const b = el('button', i === 0 ? 'primary' : '', c.label);
      b.type = 'button';
      b.dataset.decision = c.id;
      b.dataset.key = String(i + 1);
      if (c.description) b.title = c.description;
      return b;
    });
    /* The answer that denies keeps the box for the words to deny with, as Claude Code's plan card keeps it under
       "No, keep planning". */
    entry.actions.replaceChildren(...entry.decide, ...(list.some((c) => c.id === 'deny') ? [entry.denyRow || entry.denyBox] : []), entry.diffBtn);
    put(entry.hint, `Press 1 to ${list.length} to answer${escHint()}`);
  }
  /* The number of the box for other words on a card whose answers the agent lists, as Claude Code's panel numbers it:
     one more than the answers shown, 4 under a plan's three and 2 under Send feedback and keep planning alone. */
  function paintDenyKey(entry) {
    if (AGENT === 'Codex' || !entry.choiceKey || !entry.denyRow) return;
    entry.denyKey = String(entry.decide.filter((b) => !b.hidden).length + 1);
    const key = entry.denyRow.querySelector('.perm-key');
    if (key && key.textContent !== entry.denyKey) key.textContent = entry.denyKey;
  }

  /* ---------- questions that ask to approve a tool's call, or that the agent answers itself (media/asks.js) ---------- */

  /* A question that asks to approve a tool's call is drawn as a permission request: the server and the tool in its
     title, the server's words under it, and its answers on buttons that the keys 1 to 9 press (openPermission). */
  function createApproval(entry, item) {
    entry.approvalCard = true;
    entry.el = el('div', 'permission q-approval');
    entry.el.tabIndex = -1;
    const { meta, time } = metaRow();
    entry.time = time;
    entry.heading = el('div', 'perm-title');
    entry.desc = el('div', 'perm-desc');
    entry.actions = el('div', 'perm-actions');
    entry.choices = A.approvalChoices(item);
    entry.decide = entry.choices.map((c, i) => {
      const b = el('button', i === 0 ? 'primary' : '', c.label);
      b.type = 'button';
      b.dataset.decision = c.decision;
      b.dataset.key = String(i + 1);
      if (c.title) b.title = c.title;
      return b;
    });
    entry.actions.append(...entry.decide);
    const n = entry.decide.length;
    entry.hint = el('div', 'prompt-hint', `Press ${n === 2 ? '1 or 2' : `1 to ${n}`} to answer${escHint()}`);
    entry.result = el('div', 'perm-result');
    entry.el.append(meta, entry.heading, entry.desc, entry.actions, entry.hint, entry.result);
  }
  function fillApproval(entry, item) {
    const decided = !!item.decision;
    if (decided) stampIn(entry.time, item);
    else entry.time.textContent = stamp(item.at);
    const t = A.approvalTitle(item, decided);
    const from = el('span', 'from-sub');
    fromSubagent(from, item.subagent);
    entry.heading.replaceChildren(el('span', 'perm-label', t.label), el('span', 'tool-name', t.tool), el('span', 'perm-summary', t.summary), from);
    const said = decided ? '' : A.approvalMessage(item);
    put(entry.desc, said);
    entry.desc.hidden = !said;
    for (const b of entry.decide) {
      b.hidden = decided;
      b.dataset.request = item.requestId;
      if (!decided && !entry.sent) b.disabled = false;
    }
    const words = A.approvalResult(item, entry.picked) || DECISION_WORDS[item.decision] || item.decision || '';
    entry.result.textContent = decided ? words : '';
    const shown = item.decision === 'answered' ? 'allowOnce' : item.decision === 'dismissed' ? 'deny' : item.decision || 'none';
    entry.result.className = `perm-result decision-${shown}`;
    entry.el.className = `permission q-approval${decided ? ` settled tl decision-${shown}` : ''}`;
    /* An allowed call shows in its own row, as an allowed permission request leaves none of its own. */
    entry.el.hidden = item.decision === 'answered';
  }
  function answerApproval(entry, decision) {
    const c = (entry.choices || []).find((x) => x.decision === decision);
    if (!c || !entry.item || entry.item.decision || entry.sent) return;
    entry.sent = true;
    entry.picked = c.action === 'accept' && entry.choices.length > 2 ? c.label : '';
    for (const b of entry.decide) b.disabled = true;
    api.postMessage({ type: 'question', requestId: entry.item.requestId, action: c.action, values: c.values });
    noteAsks();
  }

  /* The line on a question the agent answers by itself when nobody does, counting down while the agent gives the time
     left; the timer stops once the question is settled. */
  function paintSelfAnswer(entry, item) {
    if (item.blocking !== false) return;
    if (!entry.selfLine) {
      entry.selfLine = el('div', 'q-self');
      entry.el.insertBefore(entry.selfLine, entry.form);
    }
    const stop = () => { clearInterval(entry.selfTimer); entry.selfTimer = 0; };
    const paint = () => {
      if (entry.selfTimer && !entry.el.isConnected) { stop(); return; }
      put(entry.selfLine, A.selfAnswerLine(entry.item || item, hostNow(), AGENT));
    };
    paint();
    entry.selfLine.hidden = !!item.decision;
    if (!item.decision && item.autoResolveMs > 0 && !entry.selfTimer) entry.selfTimer = setInterval(paint, 1000);
    if (item.decision && entry.selfTimer) stop();
  }

  /* Questions the agent left in its reply, answered by the next message: a question card built as an ordinary
     question's (questionForm), one choice per question. With one question that has options, picking one sends it at
     once; otherwise Send sends what is picked. A message the user writes answers them as well. Once answered, the
     card shows only what was picked, or that the message answered it. On a Codex page, questions Codex's own card
     answers (codex-ask.js) are answered there alone, as on Codex's page: this card only holds their words, and sends
     nothing, so that no answer waits in the queue while the turn that asked waits for it. */
  function createAsk(entry, item) {
    entry.ask = true;
    entry.cxCard = AGENT === 'Codex' && !!(window.CodexAsk && window.CodexAsk.askOf(item));
    entry.asks = A.asksOf(item);
    entry.askItem = { requestId: `ask:${item.id}`, fields: A.askFields(entry.asks), message: '' };
    entry.oneClick = entry.asks.length === 1 && entry.asks[0].options.length > 0;
    entry.el = el('div', 'question q-async');
    const { meta, time } = metaRow();
    entry.time = time;
    entry.heading = el('div', 'perm-title');
    entry.result = el('div', 'perm-result');
    entry.form = el('form', 'q-form');
    entry.form.addEventListener('submit', (e) => e.preventDefault());
    entry.actions = el('div', 'perm-actions');
    entry.submit = el('button', 'primary q-send', 'Send');
    entry.submit.type = 'button';
    entry.submit.addEventListener('click', () => sendAsk(entry));
    entry.actions.append(entry.submit);
    entry.actions.hidden = entry.oneClick;
    entry.hint = el('div', 'prompt-hint', entry.oneClick ? 'Pick an answer, or write your own in the message box'
      : 'Pick your answers and send them, or write your own in the message box');
    entry.allBtn = el('button', 'q-show-all');
    entry.allBtn.type = 'button';
    entry.allBtn.hidden = true;
    entry.allBtn.addEventListener('click', () => {
      entry.allOptions = !entry.allOptions;
      entry.el.classList.toggle('q-all', entry.allOptions);
      entry.allBtn.textContent = entry.allOptions ? 'Show only the answer' : 'Show all options';
      entry.allBtn.setAttribute('aria-expanded', entry.allOptions ? 'true' : 'false');
    });
    entry.heading.append(el('span', 'perm-label', entry.asks.length === 1 ? 'Question' : 'Questions'), el('span', 'perm-summary', entry.asks.map((q) => q.title).join(' · ')));
    questionForm(entry, entry.askItem);
    if (entry.oneClick) entry.form.addEventListener('change', () => sendAsk(entry));
    entry.el.append(meta, entry.heading, entry.result, entry.form, entry.allBtn, entry.actions, entry.hint);
    answeredRow(entry);
    entry.heading.append(entry.askState);
  }
  function fillAsk(entry, item) {
    const answered = item.answered === true;
    stampIn(entry.time, item, answered && item.answeredAt ? `${stamp(item.at)}→${clock(item.answeredAt)}` : '');
    if (answered && !entry.shownAnswer) {
      entry.shownAnswer = true;
      const picks = A.askPicks(entry.asks, item.answerText);
      restoreAnswer(entry, { requestId: entry.askItem.requestId, answer: picks });
      const said = entry.asks.length === 1 ? picks.q0 || '' : answerText(entry.askItem, picks);
      entry.result.textContent = said ? `Answered: ${said}` : 'Answered in your message';
    }
    entry.form.inert = answered || !!entry.sent || entry.cxCard;
    entry.actions.hidden = answered || entry.oneClick;
    entry.submit.disabled = !!entry.sent;
    entry.el.className = `question q-async${answered ? ' settled tl decision-answered' : ''}${answered && entry.allOptions ? ' q-all' : ''}`;
    entry.result.className = `perm-result decision-${answered ? 'answered' : 'none'}`;
    if (!answered) entry.result.textContent = '';
    const unpicked = answered ? entry.form.querySelectorAll('.q-option input:not(:checked):not(.q-other)').length : 0;
    paintAllOptions(entry, answered, unpicked);
  }
  function sendAsk(entry) {
    if (entry.cxCard || entry.sent || !entry.item || entry.item.answered === true) return;
    const text = A.askAnswer(entry.asks, entry.values());
    if (!text) return;
    entry.sent = true;
    entry.form.inert = true;
    entry.submit.disabled = true;
    api.postMessage({ type: 'send', text });
  }

  function create(item) {
    const entry = { item: null, text: null, rendered: null };
    switch (item.kind) {
      case 'user': {
        entry.el = el('div', 'msg user');
        const { meta, time } = metaRow();
        entry.meta = meta;
        entry.time = time;
        entry.rewindBtn = el('button', 'rewind');
        entry.rewindBtn.type = 'button';
        entry.rewindBtn.append(icon('discard'), el('span', null, 'Rewind to here'));
        entry.rewindBtn.title = rewindTitle();
        entry.rewindBtn.hidden = true;
        entry.forkBtn = el('button', 'fork');
        entry.forkBtn.type = 'button';
        entry.forkBtn.append(icon('repo-forked'), el('span', null, 'Fork from here'));
        entry.forkBtn.title = 'Copy the conversation before this message into a new one, in a new tab';
        entry.forkBtn.hidden = true;
        /* Edit message, as Codex's own page has it on your latest message while the conversation is idle. */
        entry.editBtn = el('button', 'fork edit-msg');
        entry.editBtn.type = 'button';
        entry.editBtn.append(icon('edit'));
        entry.editBtn.title = 'Edit message';
        entry.editBtn.setAttribute('aria-label', 'Edit message');
        entry.editBtn.hidden = true;
        /* Claude Code's panel's Fork or rewind, for an agent that can put back the code alone (caps.codeRewind 'menu'):
           its menu forks, puts back the code, or both, and rewinds the session (openMsgMenu). */
        entry.menuBtn = el('button', 'fork msg-actions');
        entry.menuBtn.type = 'button';
        entry.menuBtn.append(undoArrow());
        entry.menuBtn.title = 'Fork or rewind';
        entry.menuBtn.setAttribute('aria-haspopup', 'menu');
        entry.menuBtn.setAttribute('aria-expanded', 'false');
        entry.menuBtn.hidden = true;
        /* Copy message, as Codex's own page has it on your messages, on a Codex page only: its icon, and a check with
           Copied for a moment once the words are copied. */
        entry.copyMsgBtn = el('button', 'fork copy-msg');
        entry.copyMsgBtn.type = 'button';
        entry.copyMsgBtn.append(icon('copy'));
        entry.copyMsgBtn.hidden = AGENT !== 'Codex';
        const copyWords = (words) => { entry.copyMsgBtn.title = words; entry.copyMsgBtn.setAttribute('aria-label', words); };
        copyWords('Copy message');
        entry.copyMsgBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          api.postMessage({ type: 'copy', text: (entry.item && entry.item.text) || '' });
          copyWords('Copied');
          entry.copyMsgBtn.replaceChildren(icon('check'));
          setTimeout(() => { copyWords('Copy message'); entry.copyMsgBtn.replaceChildren(icon('copy')); }, 1500);
        });
        const actions = el('div', 'user-actions');
        actions.append(entry.copyMsgBtn, entry.editBtn, entry.forkBtn, entry.rewindBtn, entry.menuBtn);
        const box = el('div', 'user-box');
        entry.box = box;
        entry.body = el('div', 'bubble');
        entry.att = el('div', 'user-att');
        /* The time folds with the words, so that they still wrap under it. */
        entry.clip = el('div', 'fold-clip');
        entry.clip.append(meta, entry.body);
        entry.more = foldButton(entry, 'fold-more', 'Show more');
        entry.less = foldButton(entry, 'fold-less', 'Show less');
        const fold = el('div', 'fold');
        fold.append(entry.clip, entry.more);
        /* What went with it is above its words, as in the Claude Code panel, on every agent's page. */
        box.append(entry.att, fold, entry.less);
        entry.el.append(box, actions);
        foldOf.set(entry.body, entry);
        foldWatch.observe(entry.body);
        break;
      }
      case 'text': {
        entry.el = el('div', 'msg reply tl');
        const { meta, time, stamp } = metaRow('', true);
        entry.meta = meta;
        entry.time = time;
        entry.stamp = stamp || null;
        entry.body = el('div', 'md');
        entry.el.append(meta, entry.body);
        break;
      }
      case 'reasoning': {
        entry.el = el('details', 'reasoning tl');
        const summary = el('summary');
        entry.time = el('span', 'time');
        entry.label = el('span', 'label', 'Thinking');
        summary.append(entry.time, entry.label);
        if (AGENT !== 'Codex') summary.append(thoughtCaret());
        /* The Claude Code panel's new look names the key that opens or closes every thinking row over each. */
        summary.title = 'Ctrl+O opens or closes all thoughts.';
        entry.body = el('div', 'md');
        entry.el.append(summary, entry.body);
        break;
      }
      case 'tool': {
        entry.el = el('div', 'tool tl');
        const { meta, time } = metaRow('', true);
        entry.time = time;
        entry.head = el('div', 'tool-head');
        entry.head.setAttribute('role', 'button');
        entry.head.tabIndex = 0;
        entry.name = el('span', 'tool-name');
        entry.summary = el('span', 'tool-summary');
        entry.dir = el('span', 'tool-dir');
        entry.dir.hidden = true;
        if (FR) entry.dirWords = FR.folderBox(entry.dir, document);
        entry.from = el('span', 'from-sub');
        entry.state = el('span', 'tool-state');
        entry.exit = el('span', 'exit-code');
        entry.exit.hidden = true;
        /* Copy command on a command's row, and Run in background while one can be moved there, as Claude Code's panel
           has them. */
        entry.copyCmd = el('button', 'tool-act tool-copy');
        entry.copyCmd.type = 'button';
        entry.copyCmd.title = 'Copy command';
        entry.copyCmd.setAttribute('aria-label', 'Copy command');
        entry.copyCmd.append(icon('copy'));
        entry.copyCmd.hidden = true;
        entry.copyCmd.addEventListener('click', (e) => {
          e.stopPropagation();
          const command = P.commandOf(entry.item && entry.item.input);
          if (!command) return;
          api.postMessage({ type: 'copy', text: command });
          entry.copyCmd.replaceChildren(icon('check'));
          setTimeout(() => entry.copyCmd.replaceChildren(icon('copy')), 1500);
        });
        entry.bgBtn = el('button', 'tool-act tool-bg', 'Run in background');
        entry.bgBtn.type = 'button';
        entry.bgBtn.hidden = true;
        entry.bgBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          askCardBg(entry);
        });
        /* Open diff on an edit's or a write's row, as Claude Code's panel has it: that change in VS Code's diff. */
        entry.diffAct = el('button', 'tool-act tool-open-diff');
        entry.diffAct.type = 'button';
        entry.diffAct.title = 'Open diff';
        entry.diffAct.setAttribute('aria-label', 'Open diff');
        /* Out of the tab order, as the panel's: the change's box under the row, which does the same, takes the focus (DF). */
        entry.diffAct.tabIndex = -1;
        entry.diffAct.append(icon('diff'));
        entry.diffAct.hidden = true;
        entry.diffAct.addEventListener('click', (e) => {
          e.stopPropagation();
          /* A change not made yet, its request waiting with its card folded, opens in a dialog over the page (previewChange),
             as the panel's does; a new file's text opens in an editor as it does on any other row. */
          if (entry.previews && !(WO && entry.diffAct.classList.contains(WO.OPENS_TEXT))) { previewChange(entry); return; }
          if (WO && entry.item && entry.item.id && entry.diffAct.classList.contains(WO.OPENS_TEXT)) { api.postMessage({ type: 'openToolText', itemId: entry.item.id }); return; }
          if (entry.item && entry.item.id) api.postMessage({ type: 'openToolDiff', itemId: entry.item.id });
        });
        /* Open artifact ↗ on an Artifact call that published or opened one (P.artifactLink). */
        entry.artifactAct = el('a', 'tool-artifact', 'Open artifact \u2197');
        entry.artifactAct.hidden = true;
        entry.artifactAct.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const href = P.artifactLink(entry.item);
          if (href) api.postMessage({ type: 'openLink', href });
        });
        entry.head.append(entry.name, entry.summary, entry.dir, entry.from, entry.state, el('span', 'chev'), entry.exit, entry.bgBtn, entry.diffAct, entry.artifactAct, entry.copyCmd);
        /* Request after the row's state on a Claude Code page, for an MCP call's input (paintRequest). */
        if (NEW_LOOK && AGENT === 'Claude Code') {
          entry.reqFold = requestFold(entry);
          entry.state.after(entry.reqFold);
        }
        if (FR) entry.lead = FR.lead(entry.name, entry.summary, document);
        entry.bodyBox = el('div', 'tool-body');
        /* A Read's range after its file's name, in the lead with it (claude-read-lines.js). */
        if (RL) { entry.range = el('span', 'tool-range'); entry.range.hidden = true; entry.summary.after(entry.range); }
        const inRow = toolRow('tool-in', 'IN');
        const outRow = toolRow('tool-out', 'OUT');
        entry.inBox = inRow.row;
        entry.inPre = inRow.pre;
        entry.outBox = outRow.row;
        entry.outPre = outRow.pre;
        /* A long command output shows its first lines and, behind a button, the rest. */
        entry.outMore = el('button', 'out-more');
        entry.outMore.type = 'button';
        entry.outMore.hidden = true;
        if (OF) OF.holds(entry.outMore);
        /* Open in editor at the right of that button's line, on a Claude Code or OpenCode page, as the Claude Code panel's
           new look puts it under a long output: the whole output in an editor. */
        entry.outOpen = el('button', 'out-open', 'Open in editor');
        entry.outOpen.type = 'button';
        entry.outOpen.hidden = true;
        entry.outOpen.addEventListener('click', (e) => {
          e.stopPropagation();
          if (entry.item) api.postMessage({ type: 'openToolPart', itemId: entry.item.id, part: 'output' });
        });
        const outFoot = el('div', 'out-foot');
        outFoot.append(entry.outMore, entry.outOpen);
        const outWrap = el('div', 'out-wrap');
        outRow.pre.replaceWith(outWrap);
        outWrap.append(outRow.pre, outFoot);
        partOpens(entry, entry.inBox, 'input');
        partOpens(entry, entry.outBox, 'output');
        entry.todoBox = el('div', 'todo-list');
        entry.diffBox = el('div', 'tool-diff');
        /* The change's box does what the row's Open diff does, while the row has it, as the words beside its buttons say (DF). */
        if (DF) DF.opens(entry.diffBox, () => (!entry.diffAct.hidden ? { label: entry.diffAct.getAttribute('aria-label'), run: () => entry.diffAct.click() } : null));
        /* The line under a command's output that Codex's page ends the card of a command with whose turn was stopped
           before its end was known (CodexTimeline paintTool). */
        entry.endLine = el('div', 'tool-end');
        entry.endWords = el('span');
        entry.endLine.append(entry.endWords);
        entry.endLine.hidden = true;
        /* A Claude Code ReportFindings call's findings as the Claude Code panel's card draws them, in place of its input
           (P.codeReview, P.findingsInto): a click on them or on Open in editor opens the input in an editor, and the
           button beside that unfolds what folds. A link to a file is left to the page's links. */
        entry.reviewBox = el('div', 'review-findings');
        entry.reviewBox.hidden = true;
        entry.reviewBox.addEventListener('click', (e) => {
          const t = e.target;
          if (!entry.item || !t.closest || t.closest('.file-link')) return;
          e.stopPropagation();
          if (t.closest('.findings-more')) { entry.findingsOpen = !entry.findingsOpen; P.foldFindings(entry.reviewBox, entry.findingsMore, entry.findingsOpen); return; }
          const sel = window.getSelection && window.getSelection();
          if (!t.closest('.findings-open') && sel && !sel.isCollapsed && entry.reviewBox.contains(sel.anchorNode)) return;
          api.postMessage({ type: 'openToolPart', itemId: entry.item.id, part: 'input' });
        });
        entry.bodyBox.append(entry.todoBox, entry.diffBox, entry.reviewBox, entry.inBox, entry.outBox, entry.endLine);
        /* The words at the end of a row that open a part of the call (dataset.opens: "No problems reported" its result,
           "No findings" its input) do so in an editor, as the Claude Code panel's do, and leave the row as it is. */
        const opensPart = (e) => {
          const part = entry.state.dataset.opens;
          if (!part || !entry.item) return;
          e.preventDefault();
          e.stopPropagation();
          api.postMessage({ type: 'openToolPart', itemId: entry.item.id, part });
        };
        entry.state.addEventListener('click', opensPart);
        entry.state.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') opensPart(e); });
        /* A row that is a line with nothing under it (`tool-line`) does not open, though its links still work. */
        entry.head.addEventListener('click', (e) => {
          if (entry.el.classList.contains('tool-line') && !(e.target.closest && e.target.closest('a[href], .file-link, .fetched-open'))) e.stopPropagation();
        });
        /* Nor does an MCP call's row before its result, with nothing under it (paintRequest). */
        if (entry.reqFold) {
          entry.head.addEventListener('click', (e) => {
            if (entry.el.classList.contains('mcp-bare') && !(e.target.closest && e.target.closest('a[href], .file-link'))) e.stopPropagation();
          });
        }
        /* An image the call made shows under its row whether or not the row is open, as a reply's image shows. */
        entry.madeBox = el('div', 'md tool-image');
        entry.madeBox.hidden = true;
        entry.el.append(meta, entry.head, entry.madeBox, entry.bodyBox);
        break;
      }
      case 'permission': {
        entry.el = el('div', 'permission');
        /* A click on the card puts the focus on it, for Enter to answer it (P.enterAnswers). */
        entry.el.tabIndex = -1;
        const { meta, time } = metaRow();
        entry.time = time;
        entry.heading = el('div', 'perm-title');
        entry.fold = el('button', 'perm-fold');
        entry.fold.type = 'button';
        entry.what = el('div', 'perm-what');
        entry.desc = el('div', 'perm-desc');
        entry.detail = el('pre', 'perm-detail');
        entry.path = el('div', 'perm-path');
        /* What a Claude Code request is about besides a command or a file (P.askedBoxes). */
        entry.boxes = el('div', 'perm-boxes');
        entry.boxes.hidden = true;
        /* An edit's change shows in the request itself, as the Claude Code panel shows it in its question. */
        entry.cardDiff = el('div', 'tool-diff perm-diff');
        entry.cardDiff.hidden = true;
        entry.actions = el('div', 'perm-actions');
        const button = (decision, label, cls) => {
          const b = el('button', cls, label);
          b.type = 'button';
          b.dataset.decision = decision;
          b.dataset.key = KEYS[decision];
          return b;
        };
        /* Claude Code's panel's words for the three: Yes, Yes and don't ask again (or what it grants), No; on an
           OpenCode page too, for OpenCode's once, always and reject. */
        const ccWords = AGENT === 'Claude Code' || AGENT === 'OpenCode';
        entry.decide = [
          button('allowOnce', ccWords ? 'Yes' : 'Allow once', 'primary'),
          button('allowSession', ccWords ? CLAUDE_ALWAYS : 'Allow in this project', ''),
          button('deny', ccWords ? 'No' : 'Deny', ''),
        ];
        /* The words to deny with, under Deny, as on Claude Code's request: Deny, 3 or Enter in the box sends them with
           the denial. Shown only for an agent that passes them on (caps.denyMessage). */
        entry.denyBox = el('input', 'perm-deny');
        entry.denyBox.type = 'text';
        entry.denyBox.maxLength = P.DENY_MAX;
        const told = AGENT === 'Claude Code' ? 'Claude' : AGENT;
        entry.denyBox.placeholder = `Tell ${told} what to do instead`;
        entry.denyBox.setAttribute('aria-label', `Tell ${told} what to do instead. Enter denies the request with these words.`);
        entry.denyBox.hidden = true;
        entry.denyBox.addEventListener('keydown', (e) => {
          const act = P.denyKey(e);
          if (!act) return;
          e.preventDefault();
          e.stopPropagation();
          if (act === 'leave') { if (!escapeFromDeny(entry)) input.focus(); }
          else if (entry.item && !entry.item.decision && !entry.sent) answer(entry, 'deny');
        });
        entry.diffBtn = el('button', 'diff', 'View diff');
        entry.diffBtn.type = 'button';
        /* The Claude Code panel's new look numbers the box too, as its fourth answer. */
        if (NEW_LOOK || AGENT === 'Codex') {
          entry.denyRow = el('label', 'perm-deny-row');
          entry.denyRow.append(el('span', 'perm-key', String(entry.decide.length + 1)), entry.denyBox);
        }
        entry.actions.append(...entry.decide, entry.denyRow || entry.denyBox, entry.diffBtn);
        /* On Claude Code's card the answer lit follows the focus and stays when it leaves (paintLit), as the place
           menu gives the focus back to the second answer once a place is picked. The box for other words is lit as
           the panel's fourth answer while the focus is in it, and an empty one left for outside the card gives the
           light back to the first answer (RC.litOnLeaving). */
        if (RC && NEW_LOOK) {
          entry.actions.dataset.lit = '';
          entry.actions.addEventListener('focusin', (e) => {
            const box = !!entry.denyBox && e.target === entry.denyBox;
            const b = !box && e.target && typeof e.target.closest === 'function' ? e.target.closest('button[data-decision]') : null;
            if ((!b && !box) || entry.choiceKey || (b && !entry.decide.includes(b)) || !entry.item || entry.item.decision) return;
            entry.lit = box ? RC.REASON : b.dataset.decision;
            paintLit(entry);
          });
          entry.actions.addEventListener('focusout', (e) => {
            if (!entry.denyBox || e.target !== entry.denyBox || !entry.item || entry.item.decision) return;
            const lit = RC.litOnLeaving(entry.lit, entry.denyBox.value, !!e.relatedTarget && entry.el.contains(e.relatedTarget));
            if (lit === entry.lit) return;
            entry.lit = lit;
            paintLit(entry);
          });
        } else if (AGENT === 'OpenCode') {
          /* OpenCode's card lights the answer the focus moves to and keeps it lit once the focus leaves, as Claude
             Code's panel does: the one Enter gives (answerFirst) and the focus goes back to (focusBack). */
          entry.actions.dataset.lit = '';
          entry.actions.addEventListener('focusin', (e) => {
            const b = e.target && typeof e.target.closest === 'function' ? e.target.closest('button[data-decision]') : null;
            if (!b || entry.choiceKey || !entry.decide.includes(b) || !entry.item || entry.item.decision) return;
            for (const x of entry.decide) x.classList.toggle('primary', x === b);
          });
        }
        entry.hint = el('div', 'prompt-hint', 'Press 1, 2 or 3 to answer · Esc stops the turn');
        entry.result = el('div', 'perm-result');
        entry.reason = el('div', 'perm-reason');
        entry.el.append(meta, entry.heading, entry.what, entry.boxes, entry.desc, entry.reason, entry.detail, entry.path, entry.cardDiff, entry.actions, entry.hint, entry.result);
        break;
      }
      case 'question': {
        if (A.approvalChoices(item)) { createApproval(entry, item); break; }
        if (CX && item.suggestion) { CX.createSuggestion(entry, item); break; }
        entry.el = el('div', 'question');
        const { meta, time } = metaRow();
        entry.time = time;
        entry.heading = el('div', 'perm-title');
        entry.form = el('form', 'q-form');
        entry.form.addEventListener('submit', (e) => e.preventDefault());
        entry.errors = el('div', 'q-errors');
        entry.actions = el('div', 'perm-actions');
        entry.submit = el('button', 'primary q-submit', 'Submit');
        entry.submit.type = 'button';
        entry.cancel = el('button', 'q-cancel', 'Cancel');
        entry.cancel.type = 'button';
        entry.cancel.title = 'Stops the turn without answering';
        entry.actions.append(entry.submit, entry.cancel);
        entry.hint = el('div', 'prompt-hint', 'Esc stops the turn');
        /* How it ended goes under the title and above the form, as on Claude Code's Question row. */
        entry.result = el('div', 'perm-result');
        /* Show all options, on an answered form. */
        entry.allBtn = el('button', 'q-show-all');
        entry.allBtn.type = 'button';
        entry.allBtn.hidden = true;
        entry.allBtn.addEventListener('click', () => {
          entry.allOptions = !entry.allOptions;
          entry.el.classList.toggle('q-all', entry.allOptions);
          entry.allBtn.textContent = entry.allOptions ? 'Show only the answer' : 'Show all options';
          entry.allBtn.setAttribute('aria-expanded', entry.allOptions ? 'true' : 'false');
        });
        entry.el.append(meta, entry.heading, entry.result, entry.form, entry.allBtn, entry.errors, entry.actions, entry.hint);
        /* A Codex question is asked on the card Claude Code's are; an MCP server's form and Codex's suggestion of
           settings keep cards of their own (codex-timeline.js paintForm, paintSettings). */
        const cxOwn = AGENT === 'Codex' && typeof item.server === 'string' && !!item.server.trim();
        entry.formLook = cxOwn && item.server !== 'codex_settings';
        answeredRow(entry);
        if (AGENT === 'Claude Code' || (AGENT === 'Codex' && !cxOwn)) ccAskCard(entry);
        break;
      }
      case 'compaction': {
        entry.el = el('div', 'compaction');
        entry.label = el('span', 'compaction-label');
        const line = el('div', 'compaction-line');
        line.append(entry.label);
        entry.details = el('details', 'compaction-summary');
        entry.body = el('div', 'md');
        entry.details.append(el('summary', null, 'Summary'), entry.body);
        entry.el.append(line, entry.details);
        /* In the new look the line itself opens the summary, "Compacted · … ›" as the Claude Code panel has it;
           from the keyboard too, as the panel's summary element: the line takes the focus while there is a summary
           (fill), and Enter or Space opens and closes it (the log's keydown). */
        line.addEventListener('click', () => { if (NEW_LOOK && !entry.details.hidden) entry.details.open = !entry.details.open; });
        entry.details.addEventListener('toggle', () => {
          entry.el.classList.toggle('open', entry.details.open);
          if (line.hasAttribute('aria-expanded')) line.setAttribute('aria-expanded', String(entry.details.open));
        });
        entry.compactLine = line;
        break;
      }
      case 'subagent':
        entry.el = el('div', 'tool subagent tl');
        entry.childC = childBox();
        entry.el.appendChild(entry.childC.box);
        break;
      case 'figures':
        entry.el = el('span', 'figures');
        break;
      case 'other':
        createOther(entry, item);
        break;
      case 'aside':
        createAside(entry);
        break;
      case 'dialog':
        if (CL) { CL.createDialog(entry); break; }
        entry.el = el('div', 'notice');
        break;
      default:
        entry.el = el('div', 'notice');
        break;
    }
    entry.el.dataset.id = item.id;
    return entry;
  }

  /* ---------- Run in background on a call's card ---------- */

  /* Run in background on a call's card, as Claude Code's panel has it on the card's own line, which shares its words and
     its rules with the line Focus view keeps under its folded row (media/focus-view.js NOT_MOVED): a click asks the host
     (src/ui/chat-panel.js) to move the call, and the engine's answer for that call comes back. A call that moved loses
     the button; one that did not says why under the row's head, and keeps the button only after 'failed'. Once the
     engine answers 'disabled' for a call still on the page, a card with no answer of its own shows no button, as the
     panel shows none for the rest of the session. `entry.bgAsk` is the call last asked about, { toolId, outcome },
     `outcome` '' until the host answers, while the button is marked busy and not pressed again; `entry.bgNote`, the line
     with the words, is made once the call can move, so that a row whose call never can (every row on a Codex or
     OpenCode page) stays as it was. A button that goes while it holds the keyboard's focus hands it to the row's head
     (media/focus-view.js handFocus). */
  let bgRefusedBy = null;
  const bgRefused = () => !!bgRefusedBy && !!bgRefusedBy.item && nodes.get(bgRefusedBy.item.id) === bgRefusedBy;
  function paintCardBg(entry, it = entry.item || {}) {
    const can = it.movable === true && it.state === 'running' && !!it.toolId;
    if (entry.bgAsk && (!can || entry.bgAsk.toolId !== it.toolId)) entry.bgAsk = null;
    const said = entry.bgAsk ? entry.bgAsk.outcome : '';
    const words = (window.FocusView && window.FocusView.NOT_MOVED) || {};
    const why = said && said !== 'moved' ? (words[said] ? said : 'failed') : '';
    if (can && !entry.bgNote) {
      /* Under the row's head, in the grey of Focus view's words, and there before any words are, so that they are read
         out when they come. */
      entry.bgNote = el('div', 'tool-bg-note focus-bg-note');
      entry.bgNote.setAttribute('role', 'status');
      entry.head.after(entry.bgNote);
    }
    /* Written only when it changes: the row is drawn again with each piece of a command's output. */
    const note = (why && words[why]) || '';
    if (entry.bgNote && entry.bgNote.textContent !== note) entry.bgNote.textContent = note;
    const gone = !can || said === 'moved' || (!!why && why !== 'failed') || (!said && bgRefused());
    if (gone && window.FocusView) window.FocusView.handFocus(document, entry.bgBtn, entry.head);
    entry.bgBtn.hidden = gone;
    if (entry.bgAsk && !said) entry.bgBtn.setAttribute('aria-disabled', 'true');
    else entry.bgBtn.removeAttribute('aria-disabled');
  }
  function askCardBg(entry) {
    const it = entry.item;
    if (!it || !it.toolId || (entry.bgAsk && !entry.bgAsk.outcome)) return;
    entry.bgAsk = { toolId: it.toolId, outcome: '' };
    paintCardBg(entry);
    api.postMessage({ type: 'runInBackground', toolId: it.toolId, from: 'card' });
  }
  /* The host's answer for a call, asked by its card or by Focus view: the card that asked says it, and a 'disabled'
     from either takes the button off the cards and Focus view's rows that have no answer of their own. */
  window.addEventListener('message', (e) => {
    const m = e && e.data;
    if (!m || m.type !== 'runInBackground' || !m.toolId) return;
    const said = typeof m.outcome === 'string' && m.outcome ? m.outcome : 'failed';
    let card = null;
    for (const x of nodes.values()) if (x.bgBtn && x.item && x.item.toolId === m.toolId) { card = x; break; }
    if (!card) return;
    if (card.bgAsk && card.bgAsk.toolId === m.toolId && !card.bgAsk.outcome) card.bgAsk.outcome = said;
    if (said === 'disabled' && !bgRefused()) {
      bgRefusedBy = card;
      for (const x of nodes.values()) if (x.bgBtn) paintCardBg(x);
      focusLineOf.paintAll();
    } else paintCardBg(card);
  });

  /* The reply's last row of text in the same turn, which carries the turn's figures after its time; null when the turn
     ended with something else. */
  function figuresHost(item) {
    const last = turnLast.get(item.turn);
    return last && last.item && last.item.kind === 'text' && last.item.quiet !== true && last.meta ? last : null;
  }
  /* Whether turn `turn` holds nothing but your message, its figures and lines that say what happened to it: a
     compaction, or a hook that blocked the message. The Claude Code panel's new look draws no figures for such a turn. */
  function notesOnly(turn) {
    if (turn == null) return false;
    let said = false;
    for (const e of nodes.values()) {
      const it = e.item;
      if (!it || it.turn !== turn || it.kind === 'user' || it.kind === 'figures') continue;
      if (it.kind !== 'compaction' && !(it.kind === 'other' && (it.otherKind === 'promptBlocked' || (it.otherKind === 'localCommand' && (!!it.noteForm || it.commandAnswer === true))))) return false;
      said = true;
    }
    return said;
  }
  /* A turn that ended in an error, the agent's program quitting included, has no figures in the Claude Code panel's new
     look: its error row carries its time and delay (fillTurnError), and a reply it cut short has no line under it. Nor
     has, on a Claude Code or OpenCode page, a turn you stopped or that ended as you declined a request: it ends with
     its Interrupted row (paintInterrupted). */
  const unfigured = (item) => item.reason === 'error' || (NEW_LOOK && item.reason === 'aborted');
  function placeFigures(entry, item) {
    const host = unfigured(item) ? null : figuresHost(item);
    if (host) {
      host.meta.classList.add('with-figures');
      /* On the reply's time line, in its stamp where it has one (metaRow). */
      const line = host.stamp || host.meta;
      if (entry.el.parentElement !== line) line.appendChild(entry.el);
      if (entry.row) { entry.row.remove(); entry.row = null; }
      replyActions(host);
      return;
    }
    /* A turn you stopped keeps Copy and Bookmark under its reply, as the panel's new look keeps them there. */
    if (NEW_LOOK && item.reason === 'aborted') { const stopped = figuresHost(item); if (stopped) replyActions(stopped); }
    if (!entry.row) {
      entry.row = el('div', 'figures-row');
      entry.row.dataset.id = `${item.id}-row`;
    }
    /* A turn that answered with quiet replies only shows nothing of its reply, its figures included; nor, in the new
       look, one that only compacted the conversation, whose message a hook blocked or whose command the program
       answered by itself (/rename's note, /cost's answer). */
    entry.row.classList.toggle('quiet', item.quiet === true || notesOnly(item.turn));
    if (unfigured(item)) entry.row.classList.add('quiet');
    if (entry.el.parentElement !== entry.row) entry.row.appendChild(entry.el);
    if (!entry.row.parentElement) (resetting ? staged : log).appendChild(entry.row);
  }
  /* Whether, on a Claude Code page, the turn's last row is a call you stopped (an Edit, Write or Bash among them), one
     whose row already ends in Stopped or Interrupted: the Claude Code panel's new look then draws no Interrupted row
     under it. A request the call waited on stands for its call. */
  function stoppedCallEnds(turn) {
    if (AGENT !== 'Claude Code') return false;
    let last = turnLast.get(turn);
    if (last && last.item && last.item.kind === 'permission' && last.item.toolItem) last = nodes.get(last.item.toolItem);
    if (!last || !last.item || last.item.kind !== 'tool') return false;
    const o = P.outcomeOf(AGENT, last.item);
    return !!o && (o.label === 'Stopped' || o.label === 'Interrupted');
  }
  /* A turn you stopped, or that ended as you declined a request (its figures' reason 'aborted'), ends with an
     Interrupted row after its last row, as the Claude Code panel's new look ends it: a hollow dot and the word; before
     the turn's figures when they have a row of their own. A turn whose last row is a call you stopped has none
     (stoppedCallEnds). */
  function paintInterrupted(entry, item) {
    if (item.reason !== 'aborted' || stoppedCallEnds(item.turn)) {
      if (entry.stopRow) { entry.stopRow.remove(); entry.stopRow = null; }
      return;
    }
    if (!entry.stopRow) {
      entry.stopRow = el('div', 'interrupted-row tl');
      entry.stopRow.dataset.id = `${item.id}-interrupted`;
      entry.stopRow.append(el('span', 'interrupted-words', 'Interrupted'));
    }
    const row = entry.row && entry.row.parentElement ? entry.row : null;
    const last = turnLast.get(item.turn);
    const after = last && last.el && last.el.parentElement ? last.el : null;
    let moved = false;
    if (row) { if (row.previousElementSibling !== entry.stopRow) { row.before(entry.stopRow); moved = true; } }
    else if (after && after.nextElementSibling !== entry.stopRow) { after.after(entry.stopRow); moved = true; }
    if (moved) scheduleSide();
  }
  /* "Goal achieved in <time>" at the end of the action row under the reply of the turn that achieved a Codex goal (the
     figures' goalAchieved, view-model markAchieved), after a rule and a check, as Codex's panel has it; on the turn's
     figures row when the turn has no reply. */
  function paintAchieved(entry, item) {
    const GBar = window.ChatGoalBar;
    const on = AGENT === 'Codex' && item.goalAchieved != null && !!GBar;
    if (!on) { if (entry.achieved) { entry.achieved.remove(); entry.achieved = null; } return; }
    if (!entry.achieved) {
      GBar.ensureStyle(document);
      entry.achieved = el('span', 'goal-achieved');
      entry.achieved.append(el('span', 'goal-achieved-rule'), icon('pass'), el('span', 'goal-achieved-text'));
    }
    entry.achieved.lastChild.textContent = GBar.achievedText(item.goalAchieved);
    const host = figuresHost(item);
    const row = host && host.acts ? host.acts : entry.row;
    if (row && entry.achieved.parentElement !== row) row.appendChild(entry.achieved);
  }

  /* Copy and Bookmark under a turn's reply, as the Claude Code panel has them under each of its replies; the page's
     saved state keeps the bookmarks. A page with a header lists them in its Bookmarks panel, which Bookmarks at the
     right end of the header opens; a Codex page in the sidebar has none, so it lists them with your messages. */
  let marked = new Set(Array.isArray(kept.bookmarks) ? kept.bookmarks.filter((x) => typeof x === 'string').slice(-200) : []);
  /* A reply's bookmark put on or taken off, by its Bookmark or the Bookmarks panel's Remove bookmark. */
  function toggleMark(entry) {
    if (marked.has(entry.item.id)) marked.delete(entry.item.id); else marked.add(entry.item.id);
    keep({ bookmarks: [...marked].slice(-200) });
    api.postMessage({ type: 'bookmarks', ids: [...marked] });
    paintMark(entry);
    renderSide();
  }
  /* The header's Bookmarks opens the Bookmarks panel (media/bookmarks-panel.js) on every agent's page in a tab, and on a
     Claude Code or OpenCode page in the sidebar. */
  const MP = headMarks && window.BookmarksPanel ? window.BookmarksPanel.create({ api, el, icon, button: headMarks, middle: $('middle'), bottom,
    render: (target, text) => renderMarkdown(target, text), items: () => ordered.map((e) => e.item).filter(Boolean),
    marks: () => marked, now: hostNow, jump: (id) => jumpTo(nodes.get(id)),
    shown: (id) => { const e = nodes.get(id); return !!e && !!e.el && e.el.isConnected && !e.el.hidden; },
    unmark: (id) => { const e = nodes.get(id); if (e && e.item && marked.has(id)) toggleMark(e); } }) : null;
  /* The hover of a Bookmark not pressed: where the page lists the bookmarks. */
  const MARK_TIP = MP ? 'Bookmark the reply; your bookmarks are in Bookmarks at the top right' : 'Bookmark the reply; your bookmarks are listed with your messages';
  function actButton(cls, name, label) {
    const b = el('button', `reply-act ${cls}`);
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.append(icon(name));
    return b;
  }
  /* The Copy button's words under a reply. On a Codex or Claude Code page they are the Claude Code panel's: its hover
     Copy response, its name for a screen reader Copy response to clipboard, both kept while it shows it copied; an
     OpenCode page's says Copy the reply, then Copied. */
  const REPLY_COPY = AGENT === 'OpenCode' ? 'Copy the reply' : 'Copy response', REPLY_COPY_NAME = AGENT === 'OpenCode' ? REPLY_COPY : `${REPLY_COPY} to clipboard`;
  function replyActions(host) {
    if (!host.acts) {
      host.acts = el('div', 'reply-acts');
      host.copyBtn = actButton('reply-copy', 'copy', REPLY_COPY);
      host.copyBtn.setAttribute('aria-label', REPLY_COPY_NAME);
      host.acts.append(host.copyBtn);
      /* Every reply has Copy and Bookmark, as the Claude Code panel's; a Codex conversation's then have Codex's … menu
         and Branch in new chat, and the others fork from your messages. */
      host.markBtn = actButton('reply-mark', 'bookmark', 'Bookmark the reply');
      host.acts.append(host.markBtn);
      if (AGENT === 'Codex') {
        host.moreBtn = actButton('reply-more', 'ellipsis', 'More actions');
        host.moreBtn.setAttribute('aria-haspopup', 'menu');
        host.moreBtn.setAttribute('aria-expanded', 'false');
        host.acts.append(host.moreBtn);
        addBranchButton(host);
      }
      host.el.appendChild(host.acts);
    }
    if (host.markBtn) paintMark(host);
  }
  /* The Copy menu of a reply's … button (P.copyMenuRows), over the page next to the button: Esc, a click elsewhere or a
     pick closes it, and its Esc does not stop the turn. */
  let copyMenu = null;
  function openCopyMenu(host, btn) {
    if (!copyMenu) {
      copyMenu = el('div', 'copy-menu');
      copyMenu.setAttribute('role', 'menu');
      copyMenu.hidden = true;
      document.body.append(copyMenu);
      copyMenu.addEventListener('click', (e) => {
        e.stopPropagation();
        const row = e.target.closest('.menu-item');
        if (row && copyMenu.host) copyFrom(copyMenu.host, row.dataset.copy);
        closeCopyMenu();
      });
    }
    copyMenu.host = host;
    copyMenu.btn = btn;
    const hooked = !!O.hookStats(turnHookRuns(host.item && host.item.turn));
    copyMenu.replaceChildren(...P.copyMenuRows(caps.cwd === true, hooked).map((r) => {
      const row = el('button', 'menu-item');
      row.type = 'button';
      row.setAttribute('role', 'menuitem');
      row.dataset.copy = r.id;
      row.title = r.title;
      row.append(icon(r.icon || 'copy'), el('span', 'menu-name', r.label));
      return row;
    }));
    if (CH) CH.replyMenu(copyMenu, { branch: caps.branch === true, branchable: !!(host.branchBtn && !host.branchBtn.hidden) });
    copyMenu.hidden = false;
    const at = btn.getBoundingClientRect();
    const w = copyMenu.offsetWidth;
    const h = copyMenu.offsetHeight;
    copyMenu.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - w - 8))}px`;
    copyMenu.style.top = `${at.bottom + 4 + h > window.innerHeight - 8 ? Math.max(8, at.top - h - 4) : at.bottom + 4}px`;
    btn.setAttribute('aria-expanded', 'true');
    const first = copyMenu.querySelector('.menu-item');
    if (first) first.focus({ preventScroll: true });
  }
  function closeCopyMenu() {
    if (!copyMenu || copyMenu.hidden) return;
    copyMenu.hidden = true;
    const btn = copyMenu.btn;
    copyMenu.host = null;
    copyMenu.btn = null;
    if (btn) { btn.setAttribute('aria-expanded', 'false'); if (btn.isConnected) btn.focus({ preventScroll: true }); }
  }
  function copyFrom(host, what) {
    const item = host.item || {};
    if (what === 'cwd') { api.postMessage({ type: 'copyCwd' }); return; }
    if (what === 'branch') { if (host.branchBtn && !host.branchBtn.hidden) host.branchBtn.click(); return; }
    if (what === 'hooks') { openHookStats(turnHookRuns(item.turn)); return; }
    const text = what === 'reply-text' ? ((host.body && host.body.innerText) || item.text || '').trim()
      : what === 'conv-md' ? convMarkdown() : item.text || '';
    api.postMessage({ type: 'copy', text });
  }
  window.addEventListener('keydown', (e) => {
    if (!copyMenu || copyMenu.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeCopyMenu(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const rows = [...copyMenu.querySelectorAll('.menu-item')];
      const i = rows.indexOf(document.activeElement);
      const next = rows[(i + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length];
      if (next) next.focus({ preventScroll: true });
    }
  }, true);
  document.addEventListener('mousedown', (e) => {
    if (copyMenu && !copyMenu.hidden && !copyMenu.contains(e.target) && e.target !== copyMenu.btn && !(copyMenu.btn && copyMenu.btn.contains(e.target))) closeCopyMenu();
  }, true);

  /* Branch in new chat under a Codex conversation's reply: a new conversation with everything up to the reply, through
     the reply's turn (T.branchTurns). Where its agent cannot branch a turn, Fork from here: under the latest reply the
     whole conversation (/fork), under an earlier one the conversation before the next message of yours, with the
     message box left empty (X.replyForks). Shown while the conversation is idle and the copy can be made. */
  function addBranchButton(host) {
    host.branchBtn = actButton('reply-branch', 'repo-forked', X.BRANCH_TITLE);
    host.branchBtn.hidden = true;
    host.acts.append(host.branchBtn);
    replyForkKey = '';
    showReplyForks();
  }
  /* The idle state, caps, whole fork and number of rows the replies' Fork from here was last set for. */
  let replyForkKey = '';
  function showReplyForks() {
    const idle = !!head && head.status === 'idle';
    const whole = hostCommands.some((c) => c.name === 'fork');
    const key = `${idle} ${caps.forkFrom} ${caps.branch} ${whole} ${ordered.length}`;
    if (key === replyForkKey) return;
    replyForkKey = key;
    const rows = ordered.map((e) => ({ id: e.item ? e.item.id : '', kind: e.item ? e.item.kind : '', reply: !!e.branchBtn, turn: e.item ? e.item.turn : '' }));
    /* A Codex conversation's replies branch through their turn (Branch in new chat), once that turn ended as it should. */
    const ended = new Set(ordered.filter((e) => e.item && e.item.kind === 'figures' && e.item.reason !== 'aborted' && e.item.reason !== 'error').map((e) => e.item.turn));
    const to = caps.branch ? T.branchTurns(rows, { idle, ended }) : X.replyForks(rows, { idle, before: caps.forkFrom, whole });
    for (const e of ordered) {
      if (!e.branchBtn) continue;
      e.branchTo = (e.item && to.get(e.item.id)) || null;
      e.branchBtn.hidden = !e.branchTo;
      const title = caps.branch ? T.BRANCH_TITLE : X.BRANCH_TITLE;
      if (e.branchBtn.title !== title) { e.branchBtn.title = title; e.branchBtn.setAttribute('aria-label', title); }
    }
  }
  function paintMark(host) {
    const on = marked.has(host.item.id);
    host.markBtn.classList.toggle('on', on);
    host.markBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    host.markBtn.title = on ? 'Remove the bookmark' : MARK_TIP;
  }
  /* A message a supervisor passed on for the user is drawn as the user's own, with small words under it naming the
     supervisor (P.relayWords), whose name opens the supervisor's conversation. */
  function paintSupervisor(entry) {
    const sup = entry.item && entry.item.supervisor;
    if (!sup) return;
    if (!entry.sup) {
      const box = el('div', 'relay-by');
      const pre = el('span', 'relay-pre'), name = el('a', 'relay-name'), post = el('span', 'relay-post');
      name.href = '#';
      box.append(pre, name, post);
      entry.box.after(box);
      entry.sup = { box, pre, name, post };
    }
    const lang = relayLang();
    const w = P.relayWords(lang, P.senderName(sup, titleBy) || sup.title, AGENT);
    const r = entry.sup;
    r.box.lang = LANG_TAGS[lang];
    r.pre.textContent = w.pre;
    r.name.textContent = w.name;
    r.post.textContent = w.post;
    r.name.hidden = !w.name;
    r.name.dataset.source = sup.sourceId || '';
    r.name.dataset.session = sup.sessionId;
    r.name.dataset.title = sup.title || '';
    r.name.title = w.tip;
  }
  function paintSupervisors() {
    for (const entry of nodes.values()) if (entry.sup || (entry.item && entry.item.supervisor)) paintSupervisor(entry);
    for (const entry of userEntries) if (entry.wake) paintWakeup(entry, entry.item);
    paintSenders();
  }

  const supervises = (s) => !!s && supKeys.has(`${s.sourceId}:${String(s.sessionId || '').toLowerCase()}`);
  function colorOf(s) {
    const color = colorBy.get(`${s.sourceId}:${String((s && s.sessionId) || '').toLowerCase()}`);
    return P.SENDER_COLORS.includes(color) ? color : '';
  }
  /* The class and colour of a box that holds a message from `s`: its bar is purple for a supervisor, else in the
     sender's title colour, else grey. */
  function markSender(node, s) {
    const sup = supervises(s);
    node.classList.toggle('peer-sup', sup);
    const color = sup ? '' : colorOf(s);
    if (color) node.dataset.peerColor = color; else delete node.dataset.peerColor;
  }
  /* A message someone other than the user sent, as one member's message in a group chat: a round mark with the first
     letter of the sender's name in its colour, then above the words the name, what the sender is to this conversation
     (P.speakerTag) and the time it came. The name opens the sender's conversation, or for a subagent its card and for a
     `claude --bg` session its row on the agent map. */
  function paintSender(entry) {
    const s = speakerOf(entry.item && entry.item.sender);
    if (!s) return;
    if (!entry.peer) {
      const box = el('span', 'peer-from');
      const name = el('a', 'peer-name'), tag = el('span', 'peer-tag');
      box.append(name, tag);
      const mark = el('span', 'peer-mark');
      mark.setAttribute('aria-hidden', 'true');
      entry.el.prepend(mark);
      entry.box.before(entry.meta);
      entry.meta.prepend(box);
      entry.peer = { box, name, tag, mark };
    }
    const lang = relayLang();
    const sup = supervises(s);
    const title = senderTitle(s);
    const p = entry.peer;
    p.box.lang = LANG_TAGS[lang];
    p.name.textContent = title || '?';
    p.tag.textContent = P.speakerTag(lang, s, sup);
    p.tag.hidden = !p.tag.textContent;
    p.mark.textContent = P.speakerInitial(title);
    p.box.title = P.senderWords(lang === 'en' ? 'en' : 'zh', title, sup).full;
    p.name.dataset.source = s.sourceId || '';
    p.name.dataset.session = s.sessionId || '';
    if (s.kind) p.name.dataset.kind = s.kind; else delete p.name.dataset.kind;
    if (s.toolId) p.name.dataset.tool = s.toolId; else delete p.name.dataset.tool;
    if (s.job) p.name.dataset.job = s.job; else delete p.name.dataset.job;
    /* A message Claude Code's SendMessage brought names its sender but no session to open, so its name is no link. */
    if (s.sessionId || s.kind === 'subagent' || s.kind === 'job') p.name.setAttribute('href', '#'); else p.name.removeAttribute('href');
    p.name.title = P.speakerTip(lang, s, sup, AGENT);
    markSender(entry.el, s);
  }
  /* A sender's title (P.senderName); a message Claude Code's SendMessage brought may name none. */
  const senderTitle = (s) => P.senderName(s, titleBy) || (s && !s.sessionId ? 'another Claude Code session' : '');
  /* A sender as the page names it: a Claude Code session that is one of this conversation's `claude --bg` sessions on
     the agent map (its `sessionId`) is that session, by its title and id there, as one whose result a notice told. */
  function speakerOf(s) {
    if (!s || s.kind || s.sourceId !== 'claude-code' || !s.sessionId || !agentMap) return s;
    const sid = String(s.sessionId).toLowerCase();
    const job = listOf(agentMap.sessions).find((x) => x && typeof x.sessionId === 'string' && x.sessionId.toLowerCase() === sid);
    return job ? { kind: 'job', sourceId: '', sessionId: '', title: String(job.title || job.id), job: String(job.id) } : s;
  }
  /* The card of the subagent whose message `name` (a sender's name, chat.js paintSender) heads: the call that started
     it, by its id where the message names it, else the latest call or subagent card of its title; shown and lit as the
     agent map shows a row. With none in the log, the subagent's details on the agent map, where it has them: the one
     whose childId is that call's id, else the one of its title. */
  function showSubagent(name) {
    const toolId = name.dataset.tool || '';
    const title = name.textContent;
    let found = null;
    for (const e of nodes.values()) {
      const it = e.item;
      if (!it || (it.kind !== 'tool' && it.kind !== 'subagent') || it.said === 'message') continue;
      if (toolId ? it.toolId === toolId : (it.child && it.child.title === title) || (it.kind === 'subagent' && it.title === title)
        || ((it.prompt != null || SUBAGENT_CALL.test(it.name || '')) && it.summary === title)) found = e;
    }
    if (found) {
      if ((subView === 'main' && found.share) || !C.subagentShown(found.item, subView)) setSubView('all');
      jumpTo(found);
      if (found.childC && found.childC.details) found.childC.details.open = true;
      return;
    }
    const subs = agentMap ? listOf(agentMap.subagents) : [];
    const sub = (toolId && subs.find((x) => String(x.id) === toolId)) || subs.find((x) => x.title === title);
    if (sub) { bgEl.open = true; showDetail(sub.key); }
  }
  /* The calls that start a subagent: Claude Code's Agent (Task before it), OpenCode's task, which name it by what it does. */
  const SUBAGENT_CALL = /^(?:Agent|Task|task|subagent)$/;
  /* The row of the `claude --bg` session `job` on the agent map, opened and lit. */
  function showJob(job) {
    const one = agentMap ? listOf(agentMap.sessions).find((x) => String(x.id) === job) : null;
    bgEl.open = true;
    if (mapDetail) showDetail('');
    const row = one ? [...bgList.querySelectorAll('.map-fold')].find((d) => d.dataset.key === one.key) : null;
    if (!row) return;
    row.open = true;
    const list = bgList.querySelector('.map-body');
    if (list) list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top - 8;
    row.classList.add('flash');
    setTimeout(() => row.classList.remove('flash'), 1200);
  }
  function paintSenders() {
    for (const entry of nodes.values()) if (entry.item && entry.item.sender) paintSender(entry);
    /* A supervisor renamed since goes by its name now. */
    for (const entry of nodes.values()) if (entry.sup) paintSupervisor(entry);
    if (head) paintQueued(head);
    if (view.pin) schedulePin();
  }

  /* Words for a screen reader alone, in a status region of the page made the first time. */
  let liveSay = null;
  function sayToReader(words) {
    if (!liveSay) {
      liveSay = el('div', 'live-say');
      liveSay.setAttribute('role', 'status');
      liveSay.setAttribute('aria-live', 'polite');
      document.body.append(liveSay);
    }
    liveSay.textContent = '';
    setTimeout(() => { liveSay.textContent = words; }, 50);
  }

  /* The boxes of what a Claude Code request is about (P.askedBoxes: an address, a query, a host), and the sites a search
     keeps to under them; none for a request without them. A box's name is not drawn: the box is a group a screen reader
     reads out by that name, as the Claude Code panel's new look names its box. */
  function paintAskedBoxes(entry, got) {
    if (!entry.boxes) return;
    const key = got ? JSON.stringify(got) : '';
    if (entry.boxesKey === key) return;
    entry.boxesKey = key;
    const parts = [];
    for (const b of got ? got.boxes : []) {
      const box = el('div', 'perm-box');
      const words = el('div', 'perm-box-text', b.text);
      if (b.label) {
        words.setAttribute('role', 'group');
        words.setAttribute('aria-label', b.label);
      }
      box.append(words);
      parts.push(box);
    }
    if (got && got.limits) parts.push(el('div', 'perm-limits', got.limits));
    entry.boxes.replaceChildren(...parts);
    entry.boxes.hidden = !parts.length;
  }

  /* The tool a request's title names (`lines`, P.requestLines'), or the file it asks about: in the editor's font, its
     question mark not, as on the Claude Code panel. */
  function toolNameOf(lines) {
    const named = !!lines.file && lines.tool === `${lines.file}?`;
    const toolName = el('span', 'tool-name', named ? null : lines.tool);
    if (named) toolName.append(el('span', 'perm-file', lines.file), document.createTextNode('?'));
    return toolName;
  }
  /* The change call row `entry` proposes, in a dialog over the page (DPV): the file by its name and the change's counts
     over it, its lines as the call's row draws them, without numbers; the focus back on the row's change once it
     closes. */
  function previewChange(entry) {
    const item = entry.item;
    const change = item && item.change;
    if (!DPV || !change) return;
    const ask = item.permissionItem ? nodes.get(item.permissionItem) : null;
    const asked = (ask && ask.item && ask.item.request && ask.item.request.path) || change.path || '';
    const name = RC ? RC.nameOfFile(asked, CWDS.length ? winCwds.length > 0 : null) : P.pathParts(asked).name;
    const counts = RC ? RC.countParts({ added: change.added || 0, removed: change.removed || 0 }) : [];
    entry.previewOpen = true;
    DPV.open({ doc: document, name, icon,
      counts: counts.map((p) => ({ t: p.t, k: p.k })), said: RC ? RC.countLabel(change) : '',
      draw: (box) => {
        const rows = el('div', 'tool-diff cc-row');
        box.append(rows);
        drawChange(rows, change, false, MARKS ? MARKS.signOf : null, null);
      },
      back: entry.diffBox && entry.diffBox.getAttribute('tabindex') === '0' ? entry.diffBox : entry.head,
      onClose: () => { entry.previewOpen = false; } });
  }
  /* How Claude Code's edit or write request `entry` shows its change (RC.fileCard), worked out again only when the
     request, its change, the review of its diff tab or Show Claude's version changed. An Edit shows the change of its
     own strings (the item's editChange). */
  function fileCardOf(entry, req, change) {
    const review = diffReviews.get(entry.item.requestId) || null;
    const claudes = !!entry.claudes;
    const own = entry.item.editChange || null;
    const m = entry.fileMemo;
    if (m && m.req === req && m.change === change && m.review === review && m.claudes === claudes && m.own === own) return m.out;
    const out = RC.fileCard(req, change, review, claudes, inFolder, own, winCwds.length > 0);
    entry.fileMemo = { req, change, review, claudes, own, out };
    return out;
  }
  /* The lines RC.fileCard gives a file's request, over its change: its folder with, for a write, what it does to the
     file and then the lines added and removed (for an edit those at the right of the folder); and under it what a
     review in the diff tab rejected, with Show or Hide Claude's version. */
  function paintFileCard(entry, file) {
    if (!file) {
      if (entry.fileLine) { entry.fileLine.hidden = true; entry.fileNote.hidden = true; RC.paintFolder(entry.fileDir, '', document); }
      return;
    }
    if (!entry.fileLine) {
      entry.fileLine = el('div', 'cc-file-line');
      entry.fileDir = el('span', 'cc-file-dir');
      entry.fileEffect = el('span', 'cc-file-effect');
      entry.fileLine.append(entry.fileDir, entry.fileEffect);
      entry.fileNote = el('div', 'cc-file-note');
      entry.fileNoteText = el('span');
      entry.fileVersion = el('button', 'cc-file-version');
      entry.fileVersion.type = 'button';
      entry.fileVersion.addEventListener('click', (e) => {
        e.stopPropagation();
        entry.claudes = !entry.claudes;
        if (entry.item) fill(entry, entry.item);
      });
      entry.fileNote.append(entry.fileNoteText, entry.fileVersion);
      entry.cardDiff.before(entry.fileLine, entry.fileNote);
    }
    entry.fileLine.hidden = false;
    entry.fileLine.classList.toggle('has-words', !!file.effect);
    /* A folder line that names the file too (RC.namesFile) holds the card's title to four lines (claude-file-named.css). */
    if (file.named) entry.fileLine.setAttribute('data-has-name', '');
    else entry.fileLine.removeAttribute('data-has-name');
    /* The folder wraps after its slashes, a long one cut in its middle and opened by the focus (RC.paintFolder). */
    RC.paintFolder(entry.fileDir, file.folder, document);
    /* Its hover and what it is read out as: the whole path, its unseen characters by their code (RC.pathShown). */
    entry.fileDir.title = RC.pathShown((entry.item && entry.item.request && entry.item.request.path) || '');
    entry.fileDir.setAttribute('aria-label', entry.fileDir.title);
    /* "Up to" before the counts of lines too many to compare in full (CLEAD.labelOf). */
    const lead = typeof CLEAD !== 'undefined' && CLEAD && file.counts ? CLEAD.labelOf(file.counts, RC.countParts).lead.trim() : '';
    const said = [...(file.effect ? [document.createTextNode(file.effect)] : []), ...(lead ? [document.createTextNode(lead)] : []),
      ...RC.countParts(file.counts).map((p) => el('span', p.k === 'add' ? 'n-add' : 'n-del', p.t))];
    entry.fileEffect.replaceChildren(...said.flatMap((n, i) => (i ? [document.createTextNode(' '), n] : [n])));
    entry.fileEffect.hidden = !said.length;
    put(entry.fileNoteText, file.note);
    entry.fileNote.hidden = !file.note;
    put(entry.fileVersion, file.version);
    entry.fileVersion.hidden = !file.version;
    entry.path.hidden = true;
    entry.what.hidden = true;
  }

  /* An OpenCode write or edit request's line under its question, as Claude Code's panel draws it for a Write or an
     Edit (OCFILE.fileCard): its folder at the left, cut in its middle when long, and at the right what a write does to
     the file, or an edit's lines added and removed; none once the request is answered. Its change shows as before. A
     Codex change's request (kind edit) has the same line for one file, and none for several, whose box heads each
     file's lines with its name (drawChange). */
  function paintOcFileLine(entry, req, change) {
    const tool = req.kind === 'write' ? 'Write' : req.kind === 'edit' ? 'Edit' : '';
    const file = tool && req.path && !(Array.isArray(req.files) && req.files.length > 1) ? OCFILE.fileCard({ ...req, tool }, change, null, false, inFolder, null, winCwds.length > 0) : null;
    if (!file) {
      if (entry.fileLine) { entry.fileLine.hidden = true; OCFILE.paintFolder(entry.fileDir, '', document); }
      return;
    }
    if (!entry.fileLine) {
      entry.fileLine = el('div', 'cc-file-line');
      entry.fileDir = el('span', 'cc-file-dir');
      entry.fileEffect = el('span', 'cc-file-effect');
      entry.fileLine.append(entry.fileDir, entry.fileEffect);
      entry.cardDiff.before(entry.fileLine);
    }
    entry.fileLine.hidden = false;
    entry.fileLine.classList.toggle('has-words', !!file.effect);
    if (file.named) entry.fileLine.setAttribute('data-has-name', '');
    else entry.fileLine.removeAttribute('data-has-name');
    OCFILE.paintFolder(entry.fileDir, file.folder, document);
    entry.fileDir.title = OCFILE.pathShown(req.path);
    entry.fileDir.setAttribute('aria-label', entry.fileDir.title);
    const said = [...(file.effect ? [document.createTextNode(file.effect)] : []),
      ...OCFILE.countParts(file.counts).map((p) => el('span', p.k === 'add' ? 'n-add' : 'n-del', p.t))];
    entry.fileEffect.replaceChildren(...said.flatMap((n, i) => (i ? [document.createTextNode(' '), n] : [n])));
    entry.fileEffect.hidden = !said.length;
  }

  /* The second answer of Claude Code's request in the new look: what it allows in bold (P.allowLabel's parts). */
  /* Where the request offers more than one place to keep the grant (entry.places), a click on the underlined place,
     or on the arrow at the answer's end, opens the menu of those places under what was clicked, and Left or Right on
     the answer changes it, as on Claude Code's panel; the place chosen is kept for the next request. The place's words
     are in a span of their own, the box the menu is put under, as the panel's are. With no such choice the answer has
     no arrow, as the panel draws one only with its menu of places. */
  function putGrant(entry, grant) {
    const b = entry.decide[1];
    const places = entry.places || [];
    const key = JSON.stringify([grant.parts, places.length > 1, grant.readOut || '']);
    if (b.partsKey === key) return;
    b.partsKey = key;
    const words = el('span', 'perm-words');
    words.append(...grant.parts.map((p) => {
      /* More than two rules one by one, and the count they are in place of, which the page shows as they fit
         (namesFit). */
      if (p.k === 'names') return typeof namesNode === 'function' ? namesNode(p.items) : document.createTextNode('');
      if (p.grants) {
        const s = p.k === 'b' ? el('b', '', p.t) : el('span', p.k === 'n' ? 'perm-count' : '', p.t);
        if (p.k === 'b' && NB) s.replaceChildren(...NB.ruleNodes(document, p.t));
        if (p.title) s.title = p.title;
        if (p.k === 'b' && p.t.length > 30) s.dataset.long = '';
        s.dataset.grants = p.grants;
        return s;
      }
      if (!p.k) return document.createTextNode(p.t);
      const s = el(p.k === 'b' ? 'b' : 'span', p.k === 'u' ? `perm-place${places.length > 1 ? ' turns' : ''}` : p.k === 'n' ? 'perm-count' : '', p.t);
      /* What it allows may wrap where the panel breaks a name: after each "__" of an MCP tool's (NB.ruleNodes). */
      if (p.k === 'b' && NB) s.replaceChildren(...NB.ruleNodes(document, p.t));
      if (p.title) s.title = p.title;
      /* A name longer than 30 characters is marked long: it then runs on with the words around it (claude-look.css). */
      if (p.k === 'b' && p.t.length > 30) s.dataset.long = '';
      if (p.k === 'u' && places.length > 1) {
        const at = el('span', 'perm-place-at');
        at.append(s);
        s.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openPlaces(entry, at); });
        return at;
      }
      return s;
    }));
    const more = places.length > 1 && RC ? el('span', 'perm-more opens-places') : null;
    if (more) {
      /* The arrow says what the place means, as the place does; the keys that change it are told to a screen reader. */
      more.title = (grant.parts.find((p) => p.k === 'u') || {}).title || '';
      more.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openPlaces(entry, more); });
    }
    b.replaceChildren(words, ...(more ? [more] : []));
    /* The keys that change the place, and then the rules and folders in full where the answer's words do not name
       them so (ClaudeGrantWords.readOut), as the panel's answer is described. */
    if (places.length > 1) b.setAttribute('aria-description', grant.readOut || PLACE_KEYS);
    else b.removeAttribute('aria-description');
    /* namesFit is undeclared where a check runs putGrant on its own. */
    if (typeof namesFit === 'function') namesFit(entry);
  }
  const PLACE_KEYS = 'Left or Right arrow changes where this is saved';
  /* The rules one by one (ClaudeGrantWords.namesOf): each name in bold, the comma after it kept on its line. */
  function namesNode(items) {
    const out = el('span', 'perm-names');
    out.dataset.grants = 'names';
    for (const it of items) {
      if (it.lead) out.append(document.createTextNode(it.lead));
      const name = el('b', '', it.t);
      if (NB) name.replaceChildren(...NB.ruleNodes(document, it.t));
      if (it.title) name.title = it.title;
      out.append(it.comma ? (() => { const s = el('span', 'perm-listed'); s.append(name, ','); return s; })() : name);
      if (it.after) out.append(document.createTextNode(it.after));
    }
    return out;
  }
  /* The second answer of open request `entry` names its rules one by one, in place of "a and N more", while that takes
     at most five of its lines and the card does not overflow, as the panel's does (data-names-rules,
     claude-grant-names.css); looked at again as the answer changes size. */
  function namesFit(entry) {
    const b = entry.decide[1];
    const fit = () => {
      if (!b.querySelector(':scope > .perm-words > [data-grants="names"]')) { b.removeAttribute('data-names-rules'); return; }
      b.setAttribute('data-names-rules', '');
      const line = parseFloat(getComputedStyle(b).lineHeight) || 0;
      const card = entry.el;
      if ((line && b.clientHeight > 5 * line) || (card && card.scrollHeight - card.clientHeight > 1)) b.removeAttribute('data-names-rules');
    };
    fit();
    if (!b.namesWatch && typeof ResizeObserver === 'function') {
      b.namesWatch = new ResizeObserver(fit);
      b.namesWatch.observe(b);
    }
  }
  const PLACE_KEY = 'agent-tower-claude-permission-destination';
  /* The place last chosen for a grant, shared with the permission rules box (claude-extras.js). */
  function keptPlace() {
    try { return window.localStorage.getItem(PLACE_KEY) || ''; } catch (_) { return ''; }
  }
  /* Moves the grant of open request `entry` to the place `step` away, or to place `to` when it gives one, and keeps
     the choice for the next request. */
  function turnPlace(entry, step, to) {
    if (!entry || !entry.item || entry.item.decision || entry.sent || !(entry.places || []).length) return;
    entry.place = to && entry.places.includes(to) ? to : P.stepPlace(entry.place, step, entry.places);
    try { window.localStorage.setItem(PLACE_KEY, entry.place); } catch (_) { /* no storage */ }
    fill(entry, entry.item);
  }
  /* The menu of the places open request `entry` may keep its grant in, under `anchor`, the place or the arrow it is
     opened from, and kept there as the card changes size (RC.openPlaceMenu); once closed, the second answer has the
     focus again while the page has it, unless the menu closed as the focus left it. Without the menu's file, a click
     goes to the next place. */
  function openPlaces(entry, anchor) {
    if (!entry || !entry.item || entry.item.decision || entry.sent) return;
    /* From here on the second answer is at least as high as it is now, as the panel's is once opened, so that a
       shorter place picked from the menu does not move what is under it. */
    const second = entry.decide[1];
    second.style.minHeight = `${second.offsetHeight}px`;
    if (!RC) { turnPlace(entry, 1); return; }
    entry.placeMenu = RC.openPlaceMenu({ doc: document, el, anchor, card: entry.el, places: entry.places, place: entry.place, tips: P.PLACE_TIPS,
      onPick: (to) => turnPlace(entry, 0, to),
      onClose: (left) => {
        entry.placeMenu = null;
        if (!left && document.hasFocus() && entry.item && !entry.item.decision && entry.decide[1] && !entry.decide[1].hidden) entry.decide[1].focus();
      } });
  }
  /* The answer Claude Code's card lights, which Enter gives (RC.litAnswer): the one the focus was last on, as on the
     Claude Code panel, No once all of the change was rejected, else the first; or its box for other words, marked
     data-lit, with none of the three lit. */
  function paintLit(entry) {
    const on = RC.litAnswer(entry.decide, entry.lit, entry.rejectsAll);
    for (const b of entry.decide) b.classList.toggle('primary', b === on);
    if (entry.denyRow) entry.denyRow.toggleAttribute('data-lit', entry.lit === RC.REASON);
  }

  /* The line over the box of a call that ran a command the user changed on its card; it shows while the row is open. */
  function changedLine(entry, on) {
    if (!on && !entry.changedEl) return;
    if (!entry.changedEl) {
      entry.changedEl = el('div', 'tool-changed');
      entry.changedEl.append(el('span', 'tool-changed-words', 'Claude’s request, before it was changed'));
      entry.el.insertBefore(entry.changedEl, entry.bodyBox);
    }
    entry.changedEl.hidden = !on;
  }

  function setOpen(entry, open) {
    entry.open = open;
    entry.el.classList.toggle('open', open);
    entry.head.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (EFOLD) EFOLD.expand(entry.state, open);
    /* Folded, a row hides again the rest of its change that a find showed (DF), as the panel's does. */
    if (!open && entry.diffBox && typeof DF !== 'undefined' && DF) DF.hideRest(entry.diffBox);
  }

  function fill(entry, item) {
    const prev = entry.item;
    entry.item = item;
    switch (item.kind) {
      case 'user':
        if (CM) item = entry.item = CM.userItem(item);
        /* A Claude Code message that takes the time the program recorded it at: the delays of its turn's rows drawn so
           far are measured from that time too, as they are once the conversation is drawn again. */
        const retimed = sentMoved(prev, item);
        entry.time.textContent = stamp(item.at);
        if (item.turn != null && item.at) turnSent.set(item.turn, item.at);
        if (retimed) delaysAgain(item.turn);
        showRewind(entry);
        entry.el.classList.toggle('supervisor', !!item.supervisor);
        entry.el.classList.toggle('peer', !!item.sender);
        if (item.supervisor) {
          paintSupervisor(entry);
          entry.body.replaceChildren(...P.supervisorParts(item.text).map((part) => (part.own ? el('span', 'sup-own', part.text) : document.createTextNode(part.text))));
        } else {
          if (entry.sup) { entry.sup.box.remove(); entry.sup = null; }
          /* Its words as the user's are drawn, with a long one folded as theirs is (paintFold); a slash command's name
             in the command font (userWords). */
          entry.body.replaceChildren(...userWords(item.text, true, item.command === true));
        }
        if (item.sender) paintSender(entry);
        else if (entry.peer) {
          entry.peer.box.remove();
          entry.peer.mark.remove();
          entry.clip.prepend(entry.meta);
          entry.peer = null;
          entry.el.classList.remove('peer-sup');
          delete entry.el.dataset.peerColor;
        }
        /* On a page other than Codex's, a picture you sent from this page is drawn from the page's own copy while the
           agent gives only its name, and a file the words name with an @ is their chip, not a card. */
        const atts = CM ? item.attachments || [] : P.cardsBesideWords(withSentPictures(entry, item), item.supervisor ? '' : item.text);
        /* Keyed by what the cards show, so that an image's data: URL is not turned into a string on each redraw. */
        const attKey = atts.map((a) => `${a.kind}\n${a.name}\n${a.path || ''}\n${a.url ? `${a.url.length}:${a.url.slice(-64)}` : ''}`).join('\n\n');
        if (entry.attKey !== attKey) {
          entry.attKey = attKey;
          if (CM) CM.userAttachments(entry, atts, attachmentEl);
          else entry.att.replaceChildren(...atts.map(attachmentEl));
        }
        entry.att.hidden = !atts.length;
        paintWakeup(entry, item);
        paintReview(entry, item);
        paintSentGoal(entry, item);
        if (CM) CM.userEntry(entry);
        if (!resetting) paintFold(entry);
        break;
      case 'text':
      case 'reasoning':
        /* A quiet reply (a dash or [[quiet]]) is hidden, as Claude Code Plus hides it. */
        if (item.kind === 'text') entry.el.classList.toggle('quiet', item.quiet === true);
        stampIn(entry.time, item);
        if (item.kind === 'text' && AGENT !== 'Codex') callFiguresInto(entry, item);
        if (item.kind === 'reasoning') thoughtModelInto(entry, item);
        if (item.kind === 'reasoning') paintThought(entry);
        if (item.text !== entry.text) {
          entry.text = item.text;
          if (streaming(entry)) pace.schedule(entry);
          else scheduleRender(entry);
        }
        break;
      case 'tool': {
        const prompt = typeof item.prompt === 'string' ? item.prompt : null;
        const asked = item.questionItem ? nodes.get(item.questionItem) : null;
        const asking = P.questionAsking(item, asked && asked.item);
        /* A call waiting on a permission request has a grey dot and no state word, as in Claude Code. */
        const waiting = item.state === 'running' && !!item.permissionItem;
        /* The card of the request it waits on, which a change's row follows (HR): held while the card is open, freed,
           with its count and opened once, while the card is folded to its title, and so once the request is answered
           until the call's result comes (HR.answered). */
        const card = HR ? HR.cardOf(item, nodes, foldedAsks) : null;
        const freed = !!HR && (HR.freed(item, card) || HR.answered(item, entry, card));
        /* An edit or a write Claude Code runs with no request (accept edits, auto mode) counts its change, its row closed
           until clicked, before its result comes, as the Claude Code panel's row does then. */
        const unasked = AGENT === 'Claude Code' && item.state === 'running' && !item.permissionItem && !card && !freed;
        /* A shell call opens as Claude Code's panel shows one: "$ " and the command, the output under it. */
        const ccShell = P.isShell(item.name) && prompt == null;
        /* So does a Monitor whose command its box shows after "$ ", with its fields under it, on a Claude Code page (MR). */
        const monitorCmd = MR && item.name === 'Monitor' && prompt == null ? MR.command(item.input) : '';
        const shellBox = ccShell || !!monitorCmd;
        entry.el.className = `tool tl state-${item.state}${waiting ? ' waiting' : ''}${entry.open ? ' open' : ''}${prompt != null ? ' has-prompt' : ''}${asking ? ' asking' : ''}${ccShell ? ' cc-shell' : ''}${bgRows.has(item.id) ? ' bg-runs' : ''}${backgroundEnd(item)}`;
        if (monitorCmd) entry.el.classList.add('cc-shell');
        entry.el.hidden = !!item.questionItem && !asking;
        /* A call of a turn that ended with a quiet reply is hidden with it (view-model hushTurn). */
        entry.el.classList.toggle('quiet', item.quietTurn === true);
        stampIn(entry.time, item, item.doneAt ? `${stamp(item.at)}→${clock(item.doneAt)}` : '');
        callFiguresInto(entry, item);
        /* Once answered, the question's row in its place carries the call's figures, as the call's row did. */
        if (asked && asked.qBox && asked.time && !asking) { asked.figuresFrom = item; callFiguresInto(asked, item); }
        const own = NEW_LOOK && AGENT === 'Claude Code' ? ownRow(item) : null;
        /* Claude Code's call of an MCP tool (ownRow, mcpRow) has the tool's words after a dot, and the tool's own name as
           the hover of its name. */
        const mcp = !!own && own.mcp === true && !asking;
        entry.el.classList.toggle('mcp-row', mcp);
        if (mcp) entry.name.title = item.name; else entry.name.removeAttribute('title');
        /* A Monitor's name has its own name as its hover, as the panel's has; the page draws it only where the name is
           cut (claude-page-tip.js). */
        if (own && own.monitor && !asking) entry.name.title = 'Monitor';
        /* On a Claude Code or OpenCode page a row names its tool, as the Claude Code panel's rows do; a search's words
           are its pattern and the folder searched, not a file's (claude-search-row.js, claude-row-look.css). */
        if (SR) entry.el.dataset.tool = String(item.name || '');
        const search = !!SR && SR.isSearch(item.name);
        /* Any call of an MCP tool, the editor's problems among them, has its box's text a size larger than other calls',
           as the Claude Code panel's new look sets it (chat.css .tool.mcp-call). */
        entry.el.classList.toggle('mcp-call', NEW_LOOK && AGENT === 'Claude Code' && /^mcp__/.test(String(item.name || '')));
        /* A command Codex read as reading or searching files, an MCP call and a look at an image are named in Codex's
           words. */
        const viewed = O.viewedImage(AGENT, item.name, item.file);
        /* Claude Code's call of the editor's problems is drawn as Claude Code's panel draws it (O.diagnosticsView). */
        const problems = O.diagnosticsView(item);
        /* A ReportFindings call is the Claude Code panel's Report findings card (P.codeReview). */
        const review = AGENT === 'Claude Code' ? P.codeReview(item, inFolder, CWDS.length > 0) : null;
        const named = own || (review && review.head) || (problems && problems.head) || O.callHead(item) || (viewed ? { name: 'Viewed', summary: item.summary } : null);
        entry.name.textContent = asking ? 'Question' : named ? named.name : callName(item);
        /* Several questions waiting are "N questions" on the row, as the Claude Code panel's new look names them. */
        const askedMany = asking && NEW_LOOK && AGENT === 'Claude Code' && asked && asked.item ? (asked.item.fields || []).length : 0;
        if (askedMany > 1) entry.name.textContent = `${askedMany} questions`;
        /* A file's row names the file and then, in grey, the folder it is in, as the Claude Code panel does. */
        const said = inFolder((named ? named.summary : item.summary) || '');
        const where = item.file && item.file.path ? inFolder(item.file.path) : '';
        const parts = where && !search && said.startsWith(where) ? { ...P.pathParts(where), rest: said.slice(where.length) } : null;
        put(entry.summary, parts ? parts.name + parts.rest : said);
        if (entry.dirWords) FR.paintFolder(entry.dir, entry.dirWords, parts ? parts.dir : '', !!parts && FR.isWhole(item.file.path, where));
        else put(entry.dir, parts ? parts.dir : '');
        entry.dir.hidden = !(parts && parts.dir);
        if (entry.summary.title !== (item.summary || '')) entry.summary.title = item.summary || '';
        /* On a Claude Code page a file's path that is not tidy is written as it is, from its start (FR.keepsWhole), and a
           character that turns the direction of the text around it is its escape, the folder's in a box (FR.paintFolder),
           as the panel writes them. */
        if (FR && AGENT === 'Claude Code') {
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
        /* An MCP call's row, the editor's problems' too, keeps the tool's words together and has what the call works on
           after them in a part of its own (HD), as the panel writes them. */
        if (HD && (mcp || (problems && !asking))) {
          const on = inFolder((mcp ? own.about : problems.head.about) || '');
          HD.about(entry.summary, FR && AGENT === 'Claude Code' ? FR.escaped(on) : on, document);
          HD.together(entry.summary, entry.summary.textContent);
        }
        if (entry.range) { const range = RL.headWords(item); put(entry.range, range); entry.range.hidden = !range; }
        /* After a NotebookEdit's link, the cell an inserted one goes after (NBR.head), in the range's words. */
        if (NBR) {
          const after = named && named.notebook ? named.notebook.after : '';
          if (after && !entry.cellAfter) { entry.cellAfter = el('span', 'tool-range'); entry.summary.after(entry.cellAfter); }
          if (entry.cellAfter) { put(entry.cellAfter, after); entry.cellAfter.hidden = !after; }
        }
        /* A web fetch's address is a link, in the colour of links, that opens the page outside the editor, as on the
           Claude Code panel (P.webAddress; the page's links open it). */
        const href = own && item.name === 'WebFetch' ? P.webAddress(item.summary) : '';
        const webLink = entry.summary.firstElementChild;
        if (href && !(webLink && webLink.getAttribute('href') === href)) {
          const a = el('a', 'web-link', entry.summary.textContent);
          a.setAttribute('href', href);
          entry.summary.replaceChildren(a);
        } else if (!href && webLink && webLink.classList.contains('web-link')) entry.summary.textContent = webLink.textContent;
        if (SR) SR.paint(entry.summary, search ? SR.patternParts(said, item.input) : null, document);
        if (NBR && named && named.notebook) NBR.cellPart(entry.summary, named.notebook.cell, document);
        /* A shell command that ended with a non-zero exit code says which at the end of its row, in red. */
        const given = O.failedCode(item.display);
        const code = item.state === 'error' ? (given != null ? given : P.exitCode(item.name, item.result)) : null;
        entry.exit.hidden = code == null;
        put(entry.exit, code == null ? '' : `Exit code ${code}`);
        /* The row's words keep room for it at the right of their first line (HD.beside). */
        if (HD) HD.beside(entry.lead, code == null ? '' : `Exit code ${code}`);
        /* That code is not written again in the output (showOutput). */
        entry.exitAtEnd = code != null;
        fromSubagent(entry.from, item.subagent);
        entry.planFile = !!own && own.planFile === true;
        paintToolFile(entry, !!prev && prev.state === 'running' && item.state !== 'running');
        if (own && 'planLink' in own) paintPlanLink(entry, own.planLink);
        /* A call you declined or stopped, or a plan you answered, is marked so, and shows only the words you gave
           (P.outcomeOf). A call auto mode's classifier refused says why in a line, as the Claude Code panel words it. */
        const blocked = CL ? CL.blockOf(item) : null;
        const declined = blocked ? null : P.outcomeOf(AGENT, item);
        const result = blocked ? `Auto mode: ${blocked}` : declined ? declined.reason : item.result || '';
        /* A plan kept with comments shows them as a list, as the Claude Code panel's new look reads them back: with the
           words the user gave (`reason`), or after the program's own sentence when the user gave only comments, which
           is not shown. */
        const fed = own && 'planLink' in own && declined && item.outcome === 'kept' ? P.planFeedbackParts(declined.reason || item.result || '') : null;
        const feedback = fed && fed.comments.length ? { said: declined.reason ? fed.said : '', comments: fed.comments } : null;
        /* The editor's problems say "No problems reported" when there are none, and nothing when they are listed under the
           row, as on the Claude Code panel. */
        const label = problems && problems.label ? (problems.none ? problems.label : '') : item.display && typeof item.display.summary === 'string' ? item.display.summary : '';
        const change = RX ? RX.rowContext(item.change || null) : item.change || null;
        const todos = Array.isArray(item.todos) ? item.todos : null;
        /* As in Claude Code, nothing follows a failed call's name; its red dot and its output show the failure. */
        /* A command that printed nothing says No output at the right of its row, with no output box, as the Claude Code
           panel's new look has it; each agent's result for it is a sentence of its own. One that failed shows only its
           command when that sentence is all that is left without its exit code (exitAtEnd). */
        const silentWords = P.isShell(item.name) ? SILENT_SHELL[AGENT] : null;
        const silent = !!silentWords && item.state === 'done' && silentWords.test(String(result || '').trim());
        const output = entry.exitAtEnd ? P.exitLess(item.name, result) : result;
        const quiet = !!silentWords && entry.exitAtEnd && silentWords.test(output.trim());
        /* In the new look a command's row shows what it ran and what it printed, as the Claude Code panel's new look shows
           a Bash row, except while its permission request waits: then it is closed, "Command ›" at its right, and it opens
           again once the request is answered. */
        const shut = P.isShell(item.name) && !named && prompt == null && !asking;
        /* With the card folded to its title the row shows its command again, as the panel's does (HR.cardOf). */
        const heldShut = waiting && !(HR && HR.waitsFolded(card));
        if (shut && entry.held !== heldShut) { entry.held = heldShut; setOpen(entry, !heldShut); }
        /* It opens on its own command, once, when the user changed the command on the card, which then shows another
           (window.ClaudeCommandEdit). */
        if (shut && waiting && !entry.openedForEdit && CE && CE.edited((nodes.get(item.permissionItem) || {}).what)) { entry.openedForEdit = true; setOpen(entry, true); }
        entry.el.classList.toggle('shut-row', (shut || !!(own && own.planFile)) && !entry.open);
        /* A write's row showing the text it writes counts its lines until the call's result comes, its request waiting
           or not, as the Claude Code panel's row of a Write's text does (WF.linesWord, claude-write-lines.css). */
        const lines = WF && item.state === 'running' && !declined ? WF.linesWord(item.change) : '';
        entry.state.classList.toggle('write-lines', !!lines);
        /* A failed edit's or write's row says Failed at its right, as the Claude Code panel's new look does. */
        const failedWord = EF && !declined ? EF.failedWord(item, AGENT) : '';
        entry.state.classList.toggle('ef-word', !!failedWord);
        /* A Read's lines at its row's right (claude-read-lines.js). */
        entry.readLines = RL ? RL.endWords(item) : '';
        entry.state.classList.toggle('read-lines', !!entry.readLines);
        /* What a Grep or a Glob found, at its row's right (SCT). */
        entry.countEnd = SCT && !declined ? SCT.endOf(item) : null;
        /* Its count of the files it found folds their list under the row, in place of its input and output (SCT.folds,
           which is undeclared where a check runs this on its own). */
        const listed = typeof SCT !== 'undefined' && !!SCT && SCT.folds(entry.countEnd);
        entry.el.classList.toggle('search-listed', listed);
        if (declined) entry.state.textContent = declined.label;
        /* On a Claude Code or OpenCode page Command stays while its request waits with the row open on the command, as
           the panel's button that shows the command does; not on the row the card folded to its title opened (heldShut),
           as the panel's has no word then. */
        else if (shut && (!entry.open || (EFOLD && heldShut)) && (waiting || item.state === 'running')) entry.state.textContent = 'Command';
        else if (lines) entry.state.textContent = lines;
        else if (failedWord) entry.state.textContent = failedWord;
        /* A change's row whose request's card is folded, or whose request was answered before the call's result, counts
           its lines as the panel's does then (HR.freed, HR.answered). */
        else if ((freed || unasked) && change) changeLabel(entry.state, change);
        else if (item.state === 'error' || waiting) entry.state.textContent = '';
        else if (silent) entry.state.textContent = 'No output';
        /* A web fetch says whether it got the page (the engine's `fetched`); Fetched opens what it got. */
        else if (typeof item.fetched === 'boolean' && item.state === 'done') entry.state.textContent = item.fetched ? 'Fetched' : 'Not fetched';
        /* A card of findings says how many, or No findings. */
        else if (review && review.view) entry.state.textContent = review.view.label;
        else if (own && own.entered && item.state === 'done') entry.state.textContent = 'Entered';
        /* What a done Grep or Glob found (SCT). */
        else if (entry.countEnd) entry.state.textContent = entry.countEnd.words;
        /* A call that runs has no word on any agent's page, as the Claude Code panel's new look draws one: its dot says
           it. */
        else if (item.state === 'running') entry.state.textContent = '';
        else if (entry.readLines) entry.state.textContent = entry.readLines;
        /* A call that ended says what its result is called, where it has a name for it; the new look's rows do not count
           its lines. */
        else if (TOOL_STATE_WORDS[item.state] || !change) entry.state.textContent = TOOL_STATE_WORDS[item.state] || (result && !todos ? label : '');
        else changeLabel(entry.state, change);
        /* Words in place of a count: read out as themselves (changeLabel). */
        if (!entry.state.firstElementChild) countRole(entry.state, '');
        /* "No problems reported", Fetched, and No findings with nothing else to show are the whole of their row, as on the
           Claude Code panel: a line with nothing to open, those words a link at its end (dataset.opens: the result, the
           input; Fetched opens the page it got). No findings opens the input also above a result of its own. */
        const oneLine = item.state === 'done' && !declined && AGENT !== 'Codex' && ((!!problems && problems.none)
          || (!!own && item.name === 'WebFetch' && item.fetched === true) || (!!review && !!review.view && !review.view.findings.length && !review.view.output));
        entry.el.classList.toggle('tool-line', oneLine);
        const opensWords = oneLine && problems ? 'output' : !!review && !!review.view && !review.view.findings.length ? 'input' : '';
        if (opensWords) { entry.state.dataset.opens = opensWords; entry.state.setAttribute('role', 'link'); entry.state.tabIndex = 0; }
        else if (entry.state.dataset.opens && !(entry.countEnd && entry.countEnd.opens)) { delete entry.state.dataset.opens; entry.state.removeAttribute('role'); entry.state.removeAttribute('tabindex'); }
        /* SCT is undeclared where a check runs this on its own. */
        if (typeof SCT !== 'undefined' && SCT) SCT.mark(entry.state, opensWords ? null : entry.countEnd);
        /* The editor's problems and a card of findings are open from the start, with their arrow only while the row is
           pointed at; the problems' box has no OUT, as the Claude Code panel's new look draws them. */
        entry.el.classList.toggle('diag-row', !!problems && AGENT !== 'Codex');
        entry.el.classList.toggle('tool-card', AGENT !== 'Codex' && ((!!problems && problems.rows.length > 0) || (!!review && !!review.view)));
        /* Its lines in the colours of their code, the characters a changed line changed marked, a line removed marked
           with a minus sign, as the request card draws them, the colours and marks once the lines are in view; none of
           it for a call that ended in an error (claude-card-diff.js). Side by side where the change adds lines and
           removes some and its box is wide enough, drawn again as the box's width crosses that (SIDES); in one
           column where the page has no SIDES. What fills the lines, with the characters
           a changed line changed, is made once and kept for drawing it again; the colours are worked out again each
           time from the lines drawn (DF.painterOf). Its first lines only, with a button under them for the rest, on a
           Claude Code or OpenCode page (DF, which drawChange asks), the fewer of them while the change is not applied,
           drawn again once that changes; DF is undeclared where a check runs this on its own. */
        if (entry.change !== change) {
          entry.change = change;
          const split = SIDES ? () => SIDES.of(entry.diffBox, change) : () => false;
          if (typeof DF !== 'undefined' && DF) DF.hold(entry.diffBox, () => !!change && CD.rowNotApplied(entry.item));
          const painter = rowPainter(change);
          let paint = null;
          const draw = () => drawChange(entry.diffBox, change, split(), MARKS ? MARKS.signOf : null, paint && (() => paint));
          draw();
          if (painter) CD.whenSeen(entry.diffBox, () => { if (entry.change === change) { paint = painter(change.rows); draw(); } }, window.IntersectionObserver);
          if (SIDES && change) SIDES.follow(entry.diffBox, () => { if (entry.change === change) draw(); });
        }
        entry.diffBox.classList.toggle('cc-row', !!CD);
        entry.diffBox.classList.toggle('not-applied', !!CD && !!change && CD.rowNotApplied(item));
        /* An edit's lines without numbers keep the room of their numbers while the call has no result or failed. */
        entry.diffBox.classList.toggle('keeps-room', !!DC && !!change && DC.keepsNumberRoom(item, !!CD && CD.rowNotApplied(item)));
        if (DF) DF.recheck(entry.diffBox);
        entry.diffBox.hidden = !change;
        /* A group named for its file, as the Claude Code panel's new look names a call's change (claude-diff-name.js). */
        if (DN) DN.nameRow(entry.diffBox, change, item, { wf: WF, claude: AGENT === 'Claude Code' });
        if (DCP) DCP.keep(entry.diffBox, window.ClaudeDiffCopy.copyOf(item, change, WF));
        if (entry.todos !== todos || entry.todoNote !== (item.explanation || '')) { entry.todos = todos; entry.todoNote = item.explanation || ''; drawTodos(entry.todoBox, todos, entry.todoNote); }
        entry.todoBox.hidden = !todos;
        /* A list is read at once, so its row starts open. */
        if (todos && !entry.shownOnce) { entry.shownOnce = true; setOpen(entry, true); }
        if (change && !entry.shownOnce && item.state !== 'running') { entry.shownOnce = true; if (!(own && own.planFile)) setOpen(entry, true); }
        /* On a Claude Code or OpenCode page one that runs with no request waiting opens once CHANGE_OPENS_AFTER has gone
           by without its result, unless the user opened or shut it by then. */
        if (EFOLD && change && item.state === 'running' && !waiting && !entry.shownOnce && !entry.opensLater && !(own && own.planFile)) {
          entry.opensLater = setTimeout(() => {
            if (entry.shownOnce || entry.touched || !entry.item || entry.item.state !== 'running') return;
            entry.shownOnce = true;
            setOpen(entry, true);
            fill(entry, entry.item);
          }, CHANGE_OPENS_AFTER);
        }
        /* So does one whose request still waits once its card is folded to its title, as the panel's does (HR.freed),
           and one whose request was answered, before its result comes (HR.answered); shut by the user, it stays shut. */
        if (freed && change && !entry.shownOnce) { entry.shownOnce = true; if (!(own && own.planFile)) setOpen(entry, true); }
        /* The editor's problems show at once, without the call's input, as the Claude Code panel's card has them. */
        if (problems && !entry.shownOnce) { entry.shownOnce = true; setOpen(entry, true); }
        /* A command shows what it ran and its output from the start, as the Claude Code panel shows a Bash row. */
        /* One Codex read as reading or searching files is a line, as on Codex's own page. */
        if (!shut && P.isShell(item.name) && !named && !entry.shownOnce && prompt == null && !asking) { entry.shownOnce = true; setOpen(entry, true); }
        /* A Monitor's box shows from the start, also while its request waits, as the panel's does. */
        if (MR && item.name === 'Monitor' && !entry.shownOnce && prompt == null && !asking) { entry.shownOnce = true; setOpen(entry, true); }
        /* An MCP call on a Claude Code page shows its result under its row once the call has ended, as the Claude Code
           panel's new look shows one; closed by the user, it stays closed. */
        if (mcp && item.state !== 'running' && !entry.shownOnce && prompt == null) { entry.shownOnce = true; setOpen(entry, true); }
        /* An MCP call on a Codex page shows its result under its row once it has one, as the Claude Code panel's new look
           shows an MCP call's. */
        if (AGENT === 'Codex' && item.mcp && item.state !== 'running' && !entry.shownOnce && prompt == null && !asking) { entry.shownOnce = true; setOpen(entry, true); }
        /* The findings show at once, without the call's input, with its result under them where that is not the
           program's answer for them (P.findingsInto). */
        const reviewed = !!(review && review.view);
        const findings = reviewed && review.view.findings.length ? review.view : null;
        if (findings) {
          const key = JSON.stringify(findings);
          if (entry.reviewKey !== key) {
            entry.reviewKey = key;
            entry.findingsMore = P.findingsInto(entry.reviewBox, findings);
            P.foldFindings(entry.reviewBox, entry.findingsMore, !!entry.findingsOpen);
          }
        }
        entry.reviewBox.hidden = !findings;
        if (reviewed && (findings || review.view.output) && !entry.shownOnce) { entry.shownOnce = true; setOpen(entry, true); }
        entry.inBox.hidden = prompt != null ? !prompt : !item.input || item.input === '{}' || !!change || !!todos || !!problems || !!(own && own.entered) || reviewed;
        /* An MCP call's input shows only under Request, as on the Claude Code panel's new look (paintRequest). */
        if (!paintRequest(entry, item, mcp)) entry.inBox.hidden = true;
        /* Nor under a search's count that folds its list of files (SCT). */
        if (listed) entry.inBox.hidden = true;
        if (entry.copyCmd) entry.copyCmd.hidden = !(P.isShell(item.name) && P.commandOf(item.input));
        /* A change whose request waits with its card folded to its title opens too, in a dialog over the page, as the
           Claude Code panel's row does then: it has not been made, so no editor could show it (claude-diff-preview.js).
           While the card is open the row has neither, as the panel's. */
        entry.previews = !!DPV && NEW_LOOK && item.state === 'running' && !!item.permissionItem && !!HR && HR.freed(item, card)
          && !!item.change && (item.change.kind === 'edit' || item.change.kind === 'write');
        if (!entry.previews && DPV && entry.previewOpen) { entry.previewOpen = false; DPV.close(); }
        if (entry.copyCmd && monitorCmd) entry.copyCmd.hidden = !P.commandOf(item.input);
        /* Also on a change's row whose request's card is folded, as the panel's has it then (HR.opensDiff); there an
           edit's press opens the dialog (previewChange), as the panel's head button and box share one opening. */
        if (entry.diffAct) entry.diffAct.hidden = !P.opensDiff(item, AGENT) && !(HR && HR.opensDiff(item, card, AGENT));
        if (entry.diffAct && WO) WO.paint(entry.diffAct, item, { agent: AGENT, wf: WF });
        if (DF) DF.recheck(entry.diffBox);
        if (item.name === 'WebSearch' && AGENT === 'Claude Code') paintHits(entry, item);
        if (entry.artifactAct) {
          const href = P.artifactLink(item);
          entry.artifactAct.hidden = !href;
          if (href) { entry.artifactAct.href = href; entry.artifactAct.title = href; }
          /* On a Claude Code or OpenCode page it goes into the call's body once there is one, over its output, after what
             the call did, as the panel's new look writes it: "Created: Open artifact ↗" (P.artifactWord). */
          if (href && AGENT !== 'Codex' && !entry.artifactLine) {
            entry.artifactLine = el('div', 'tool-artifact-line');
            entry.artifactWord = el('span', 'tool-artifact-word');
            const tail = el('span', 'tool-artifact-tail');
            tail.append(entry.artifactAct);
            entry.artifactLine.append(entry.artifactWord, ': ', tail);
            entry.outBox.before(entry.artifactLine);
          }
          if (entry.artifactLine) {
            entry.artifactLine.hidden = !href;
            if (href) entry.artifactWord.textContent = P.artifactWord(item);
          }
        }
        if (learn()) learn().noteCall(item);
        if (entry.bgBtn) paintCardBg(entry, item);
        /* A change that went through shows only its lines, as the Claude Code panel's new look draws an edit, without the
           sentence the call told the model. */
        entry.outBox.hidden = !(output || feedback) || (!!todos && item.state !== 'error') || silent || quiet || (!!change && item.state === 'done')
          || (!!problems && problems.none) || (!!own && !!own.entered && item.state === 'done') || (reviewed && !review.view.output);
        entry.el.classList.toggle('bare-row', !!own && !!own.entered && item.state === 'done');
        /* On a Claude Code or OpenCode page the words you gave when you declined the call are a box of their own under
           its command, in the text's type, as the panel's new look draws them (claude-log-gaps.css), not its output. */
        const yours = AGENT !== 'Codex' && declined && declined.label === 'Declined' && !feedback ? declined.reason : '';
        if (yours) entry.outBox.hidden = true;
        paintDeclinedWords(entry, yours);
        entry.outBox.classList.remove('no-output');
        /* An image Codex made, or one it looked at, which shows small, as on Codex's own page. */
        const made = O.generatedImage(item.name, item.state, result, item.display) || viewed;
        /* An image Codex could not make says why in its place, as Codex's own page does. */
        const failed = made ? '' : O.imageFailure(item.name, item.state, result);
        if (made !== (entry.made || '') || failed !== (entry.madeFailed || '')) {
          entry.made = made;
          entry.madeFailed = failed;
          entry.madeBox.replaceChildren();
          if (made) {
            const img = el('img');
            img.setAttribute('src', made);
            /* Codex's own page names an image it looked at Inspected image, whatever its file. */
            img.alt = viewed ? 'Inspected image' : summarizedPrompt(item);
            entry.madeBox.append(img);
            placeImages(entry.madeBox);
          } else if (failed) entry.madeBox.append(el('div', 'image-failed', failed));
        }
        entry.madeBox.classList.toggle('viewed', !!viewed && made === viewed);
        entry.madeBox.hidden = !made && !failed;
        /* On every agent's page a shell command of one row has its output follow it with no line between them, but
           not a call auto mode refused, whose row says why, nor on a Claude Code page one a hook, a rule or Don't ask
           mode refused (`refusedBy`), whose row says why too (claude-shell-box.js, claude-row-look.css). */
        if (window.ClaudeShellBox) entry.inBox.classList.toggle('one-row', ccShell && !blocked && !(AGENT === 'Claude Code' && window.ClaudeShellBox.refused(item)) && window.ClaudeShellBox.oneRow(shownInput(entry, item.input)));
        if (monitorCmd) entry.inBox.classList.toggle('one-row', !blocked && MR.oneRow(monitorCmd));
        /* On every agent's page a shell command without a line break marks the rows it wraps onto with an arrow
           (claude-call-marks.css). */
        entry.inBox.classList.toggle('one-line', ccShell && !String(shownInput(entry, item.input) || '').trimEnd().includes('\n'));
        if (monitorCmd) entry.inBox.classList.toggle('one-line', !monitorCmd.trimEnd().includes('\n'));
        if (AGENT === 'Claude Code' && window.ClaudeLiveBox) window.ClaudeLiveBox.paint(entry, item, ccShell, (m) => api.postMessage(m), scheduleEnd);
        /* A subagent's call shows the prompt it gave, on one line until opened, and the result it got back. */
        if (prompt != null) entry.head.title = entry.open ? 'Fold the prompt' : 'Show the whole prompt';
        else entry.head.title = asking ? 'Answer it in the box above the message box' : entry.open ? 'Hide the input and result' : 'Show the input and result';
        entry.state.classList.toggle('declined', !!declined);
        const opensPage = item.fetched === true && item.state === 'done' && !declined;
        entry.state.classList.toggle('fetched-open', opensPage);
        entry.state.title = declined ? String(item.result || '').trim() : opensPage ? 'Open the page it got in an editor' : '';
        if (item.state === 'error' && (!prev || prev.state !== 'error') && !(declined && !declined.reason && !feedback)) setOpen(entry, true);
        else entry.head.setAttribute('aria-expanded', entry.open ? 'true' : 'false');
        /* Any other closed row gets its input and output once it is opened. */
        if (entry.open || prompt != null) {
          setText(entry, 'inShown', entry.inPre, prompt != null ? prompt : shownInput(entry, item.input));
          if (problems && problems.rows.length) showProblems(entry, problems);
          else if (feedback) showPlanFeedback(entry, feedback);
          else showOutput(entry, result);
          /* A search's count that folds its list of files has the list in the OUT box in place of that output
             (SCT.paintList), and the output back once it has none (SCT.clearList); SCT is undeclared where a check runs
             this on its own. */
          if (listed) {
            SCT.paintList(entry, entry.countEnd, { openFile: (path) => api.postMessage({ type: 'openFile', path, line: 0, col: 0 }),
              openResult: () => { if (entry.item) api.postMessage({ type: 'openToolPart', itemId: entry.item.id, part: 'output' }); } });
          } else if (typeof SCT !== 'undefined' && SCT) SCT.clearList(entry);
          /* A Claude Code or Codex page writes a shell call's command as the panel does (SW), a PowerShell's without
             its programs, and a Monitor's box has its fields under its command (MR). */
          if (SW && shellBox) SW.paint(entry.inPre, monitorCmd || shownInput(entry, item.input), item.name !== 'PowerShell');
          /* After the command is written: a long one folds (CFD), by its rows or by its lines, its Open in editor opening
             the command; a PowerShell's here-documents are not read. */
          if (CFD && ccShell) CFD.paint(entry, shownInput(entry, item.input), { win: window, bash: item.name !== 'PowerShell', open: () => { if (entry.item) api.postMessage({ type: 'openToolPart', itemId: entry.item.id, part: 'command' }); } });
          else if (CFD) CFD.clear(entry);
          monitorFields(entry, monitorCmd ? MR.fields(item.input, !!MR.started(result, item.state)) : []);
          /* An MCP call's input under its Request is a field to a line, as the panel lists it, with Open in editor
             under a long one (HD.fields). */
          if (HD && mcp && prompt == null) {
            if (!nameWidth) nameWidth = HD.nameWidth(document);
            HD.fields(entry.inPre, item.input, document, { measure: nameWidth, visible: FR && FR.visible, open: () => api.postMessage({ type: 'openToolPart', itemId: item.id, part: 'input' }) });
          }
        }
        /* A row that is a line opens nothing, so it says nothing of opening. */
        if (oneLine) { entry.head.title = ''; entry.head.removeAttribute('aria-expanded'); }
        /* Nor does an MCP call's row with nothing under it yet; once its input is under Request, the row opens only its
           result (paintRequest). */
        if (entry.el.classList.contains('mcp-bare')) { entry.head.title = ''; entry.head.removeAttribute('aria-expanded'); }
        else if (entry.reqFold && !entry.reqFold.hidden) entry.head.title = entry.open ? 'Hide the result' : 'Show the result';
        /* Nor does the row of an MCP call, the editor's problems among them, while the call waits on its request, nor once
           it was declined or stopped with no words said: the Claude Code panel's new look draws nothing under such a row,
           not even an empty box (claude-row-waits.css mcp-blank). */
        const blank = entry.el.classList.contains('mcp-call') && (waiting || (!!declined && !declined.reason));
        entry.el.classList.toggle('mcp-blank', blank);
        if (blank) { entry.head.title = ''; entry.head.removeAttribute('aria-expanded'); }
        /* On a Claude Code page a call's row has no hover on its head, nor on anything round it, as the panel's has none:
           what the head does shows by its arrow and is said by its aria-expanded. */
        if (AGENT === 'Claude Code') entry.head.removeAttribute('title');
        /* Nor does a change's row while its own request waits with its card open (HR.holds; that card, once drawn,
           draws this row again as it folds, unfolds or is answered). */
        if (HR) HR.paint(entry, HR.holds(item, card), freed);
        /* How a call ended, where it folds the row's change, is a button with the caret after it (claude-ended-fold.js),
           and so is the change's count, or a write's count of its lines while no request holds the row or its folded
           card frees it, and Command while a command's request waits; after HR, which gives a row that is not held its
           arrow back, as this hides the row's arrow for the caret's. */
        if (EFOLD) EFOLD.paint(entry.state, EFOLD.folds({ item, words: entry.state.textContent, declined, failed: !!failedWord, change })
          || EFOLD.counts({ counted: !!entry.state.querySelector(':scope > :is(.n-add, .n-del)'), lines: !!lines, freed, waiting, change })
          || EFOLD.commands({ words: entry.state.textContent, shut: shut && waiting })
          || (listed && SCT.foldOf(entry.countEnd)), entry.open);
        /* The head is then no button of its own, as the panel's: Tab reaches that button, not the head before it. */
        if (EFOLD) EFOLD.headOf(entry.head, entry.state);
        /* A Read's row is a line whose head opens nothing, without the call's input; after HR, which gives a row its
           head's button back (claude-read-row.js). */
        if (RR) RR.paint(entry, item, AGENT);
        /* Its file's name a link Tab reaches, as the panel's, once claude-read-row.js has taken a Read's. */
        if (NL) NL.paint(entry, AGENT);
        if (SRM) SRM.paint(entry, item);
        if (item.child) {
          if (!entry.childC) { entry.childC = childBox(); entry.el.appendChild(entry.childC.box); }
          entry.childC.box.hidden = false;
          fillChild(entry.childC, item.child, result, true);
          /* A Claude Code subagent that goes on after the call that started it, in the Claude Code panel's words. */
          const line = AGENT === 'Claude Code' && item.state !== 'running' ? C.backgroundAgentLine(item.child, childWaits(item.child.childId)) : '';
          if (line) { entry.childC.state.textContent = line; entry.childC.endState.textContent = line; }
        } else if (entry.childC) {
          entry.childC.box.hidden = true;
        }
        /* A background command's Running and a subagent's call row of one line, as the panel's new look draws them
           (claude-running-rows.js); after the head's button is settled above, which the subagent's title then takes. */
        if (CLR && NEW_LOOK) { CLR.paintBg(entry, item); paintAgentRow(entry, item); }
        /* A call that ends, fails or is stopped changes what its turn's line in Focus view says. */
        if (view.focus && prev && prev.state !== item.state) scheduleSide();
        /* A failed edit's or write's words go above its change (claude-edit-failure.js), before the line below may fold them. */
        if (EF) EF.paint(entry, item, AGENT);
        /* A failed call whose words are for the model folds them under the Claude Code panel's line (claude-tool-notes.js). */
        if (AGENT === 'Claude Code' && window.ClaudeToolNotes) window.ClaudeToolNotes.paint(entry, item, { refill: () => fill(entry, entry.item) });
        /* A command the user changed on its card ran in place of the call's own, which the row shows: a line says so over
           the row's box, as on the Claude Code panel (the engine's `inputChanged`). */
        if (CE) changedLine(entry, /^(Bash|PowerShell)$/.test(String(item.name || '')) && item.inputChanged === true);
        if (AP) AP.paint(entry, NEW_LOOK ? AP.promptOf(item, AGENT, P.inputField) : '', { failed: item.state === 'error', doc: document,
          write: (pre, text) => { if (pre.textContent !== text) pre.textContent = text; } });
        if (CT) CT.paintTool(entry, item);
        break;
      }
      case 'subagent':
        entry.el.className = `tool subagent tl state-${item.status === 'running' ? 'running' : item.status === 'done' ? 'done' : 'error'}`;
        fillChild(entry.childC, item);
        break;
      case 'permission': {
        const req = item.request || {};
        const decided = !!item.decision;
        /* Keeping on planning brought the conversation back to plan mode: a screen reader hears it once, as on the Claude
           Code panel, for a request this page showed open. */
        if (!decided) entry.askedOpen = true;
        else if (item.backToPlan === true && entry.askedOpen && !entry.saidBack) { entry.saidBack = true; sayToReader('Back in plan mode'); }
        if (decided) stampIn(entry.time, item);
        else entry.time.textContent = stamp(item.at);
        const from = el('span', 'from-sub');
        fromSubagent(from, item.subagent);
        const lines = P.requestLines(req, decided);
        /* A Claude Code page asks as the Claude Code panel's new look asks: "Allow this bash command?" for a command,
           "Make this edit to <file>?" for an edit and "Allow write to <file>?" for a write, its file named once; and
           "Allow MCP tool <tool> from <server>?" for an MCP tool, without the tool's display name under it. */
        let searchAsk = null;
        let mcpAsk = null;
        if (NEW_LOOK && AGENT === 'Claude Code' && !decided && !lines.headed) {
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
          /* A Grep, Glob, Search or Skill call is headed by what it searches or the skill it runs, as on the panel's
             own cards for them, and shows the fields of its input those cards show (SC.ask). */
          else if (SC && (searchAsk = SC.ask(req, { win: winCwds.length > 0, commands }))) {
            Object.assign(lines, { label: searchAsk.label, tool: searchAsk.place ? `${searchAsk.place}?` : '', file: searchAsk.place, what: '', detail: '' });
          }
          else if (mcpAsk) Object.assign(lines, { label: 'Allow MCP tool', tool: '', what: lines.what.toLowerCase() === mcpAsk.tool.toLowerCase() || lines.what === tool ? '' : lines.what });
        }
        /* An OpenCode page asks for a file's write or edit in the same words, its file named once. */
        else if (NEW_LOOK && AGENT === 'OpenCode' && !decided && !lines.headed && /^(write|edit)$/.test(String(req.kind || '')) && req.path) {
          Object.assign(lines, { label: req.kind === 'write' ? 'Allow write to' : 'Make this edit to', tool: `${P.pathParts(req.path).name}?`, file: P.pathParts(req.path).name });
        }
        /* An OpenCode page asks about a command in the same words: "Allow this bash command?" for its bash tool, "Allow
           this shell command?" for its other shell tool. */
        if (NEW_LOOK && AGENT === 'OpenCode' && !decided && !lines.headed && req.command && P.isShell(req.tool)) {
          Object.assign(lines, { label: `Allow this ${/^bash$/i.test(String(req.tool)) ? 'bash' : 'shell'} command?`, tool: '' });
        }
        /* A Codex page asks in the same words (window.CodexTimeline.askWords): "Allow this command?" with the reason
           Codex gave under the command, "Make this edit to <file>?", or Codex's own question for any other request. */
        const cxAsk = AGENT === 'Codex' && !decided && window.CodexTimeline ? window.CodexTimeline.askWords(req) : null;
        if (cxAsk) Object.assign(lines, cxAsk);
        /* A Claude Code request the panel asks about in words of its own is headed by them ("Allow fetching this URL?",
           "Run outside sandbox?"), and what it is about shows in boxes of its own in place of its summary and input. */
        const question = AGENT === 'Claude Code' && !decided && !lines.headed ? P.askedQuestion(req, NEW_LOOK) : '';
        if (question) Object.assign(lines, { label: question, tool: '' });
        const boxes = AGENT === 'Claude Code' && !decided ? P.askedBoxes(req, NEW_LOOK) : null;
        if (boxes) Object.assign(lines, { what: '', detail: '' });
        /* A call of a tool the panel has no card of its own for shows its input as the panel's box of fields, in place of
           its summary and the input's text (ClaudeInputBox). */
        const inputs = !!IB && NEW_LOOK && !decided && !boxes && !lines.headed && !lines.file && IB.shows(req);
        /* A Grep's, Glob's, Search's or Skill's card shows the fields its own card shows (SC.ask). */
        const ownInputs = !!IB && NEW_LOOK && !decided && !boxes && searchAsk ? searchAsk.inputs : null;
        if (inputs) lines.what = '';
        if (CLOUD) CLOUD.paint(entry, req, decided, lines);
        entry.heading.replaceChildren(el('span', lines.headed ? 'perm-label perm-heading' : 'perm-label', lines.label), toolNameOf(lines), el('span', 'perm-summary', inFolder(lines.summary)), from, entry.fold);
        /* What it searches may wrap where a name on the card does; a skill's name is kept whole. */
        const placeEl = searchAsk && searchAsk.place ? entry.heading.querySelector('.perm-file') : null;
        if (placeEl) placeEl.replaceChildren(...SC.placeNodes(document, searchAsk.place, req.tool === 'Skill'));
        /* A skill's card says what the skill may use and the skill's own description, over the box of its arguments. */
        const skillWords = searchAsk && searchAsk.note ? [searchAsk.note, searchAsk.about] : null;
        if (skillWords && !entry.skillNote) {
          entry.skillNote = el('div', 'cc-skill-note');
          entry.skillAbout = el('div', 'cc-skill-about');
          entry.detail.before(entry.skillNote, entry.skillAbout);
        }
        if (entry.skillNote) {
          put(entry.skillNote, skillWords ? skillWords[0] : '');
          put(entry.skillAbout, skillWords ? skillWords[1] : '');
          entry.skillNote.hidden = !skillWords;
          entry.skillAbout.hidden = !skillWords || !skillWords[1];
        }
        /* An MCP tool's question is one run of words, which reads as it shows, the tool and its server in the editor's
           font (O.mcpAsk); the tool, and "from" with the server, each move whole to the next line (NB.mcpQuestion). */
        if (mcpAsk && !lines.headed && lines.label === 'Allow MCP tool') {
          entry.heading.querySelector('.perm-label').replaceChildren(...(NB ? NB.mcpQuestion(document, mcpAsk.tool, mcpAsk.server)
            : ['Allow MCP tool ', el('span', 'perm-mono', mcpAsk.tool), ' from ', el('span', 'perm-mono', mcpAsk.server), '?']));
          entry.heading.querySelector('.tool-name').hidden = true;
        }
        /* A command to run outside the sandbox has a warning beside its question, as on the Claude Code panel. */
        entry.heading.querySelector('.perm-label').classList.toggle('warns', AGENT === 'Claude Code' && !decided && req.outsideSandbox === true);
        paintAskedBoxes(entry, boxes);
        if (decided && foldedAsks.includes(item.requestId)) setFolded(item.requestId, false);
        /* A request that comes to wait first gets its state now, folded while the message box holds something (CS); a
           page drawn again from scratch has its states worked out once all of its rows are in (noteAsks). */
        if (CS && !resetting) CS.sync(entry);
        const folded = !decided && foldedAsks.includes(item.requestId);
        entry.fold.hidden = decided;
        entry.fold.setAttribute('aria-expanded', folded ? 'false' : 'true');
        /* Claude Code's panel names the button for what it does, as its tooltip too (CS). */
        if (CS) { entry.fold.title = folded ? 'Expand' : 'Collapse'; entry.fold.setAttribute('aria-label', entry.fold.title); }
        else entry.fold.title = folded ? 'Show the whole request' : 'Fold the request to its title';
        /* The row of the call it asks for is held while this card is open (HR), and drawn again as that changes. */
        if (HR && item.toolItem && entry.holdsCall !== (!decided && !folded)) {
          entry.holdsCall = !decided && !folded;
          const call = nodes.get(item.toolItem);
          if (call && call.item) fill(call, call.item);
        }
        /* A command in its lines, words and steps (window.CommandLines), on every page. */
        /* On a Claude Code page it is the call's own command, which the user can change before allowing it, and a box the
           user is typing in is not filled again (window.ClaudeCommandEdit). */
        const typed = CE && lines.mono && window.CommandLines ? CE.command(item.requestId, req, decided) : null;
        entry.what.classList.toggle('mono', lines.mono);
        if (typed !== null) { if (!CE.typing(entry.what, item.requestId)) window.CommandLines.fill(entry.what, typed); }
        else if (lines.mono && window.CommandLines) window.CommandLines.fill(entry.what, inFolder(lines.what));
        else entry.what.textContent = inFolder(lines.what);
        /* A PowerShell command's box is marked as PowerShell's, whose prompt is ">" (command-lines.css). */
        if (lines.mono && req.tool === 'PowerShell') entry.what.dataset.shell = 'PowerShell';
        else delete entry.what.dataset.shell;
        entry.what.hidden = !lines.what;
        entry.desc.textContent = lines.desc;
        entry.desc.hidden = !lines.desc;
        if (CE) CE.paint(entry, { requestId: item.requestId, req, open: typed !== null && !entry.sent, label: entry.heading.querySelector('.perm-label'), changed: () => commandChanged(entry) });
        const reason = decided ? '' : P.requestReason(req);
        put(entry.reason, reason);
        entry.reason.hidden = !reason;
        if (inputs || ownInputs) {
          if (!entry.inputsCaution) { entry.inputsCaution = el('div', 'cc-inputs-caution'); entry.detail.before(entry.inputsCaution); }
          const key = JSON.stringify(ownInputs || req.input);
          if (entry.inputsKey !== key || !entry.detail.classList.contains('cc-inputs')) {
            entry.inputsKey = key;
            entry.detail.classList.add('cc-inputs');
            if (ownInputs) IB.paint(document, entry.detail, ownInputs, entry.inputsCaution);
            else IB.paint(document, entry.detail, req.input, entry.inputsCaution);
          }
          entry.detail.hidden = false;
          entry.detail.classList.remove('cmd');
        } else {
          if (entry.detail.classList.contains('cc-inputs')) {
            entry.detail.classList.remove('cc-inputs');
            entry.detail.removeAttribute('role');
            entry.detail.removeAttribute('aria-label');
            entry.inputsKey = '';
          }
          if (entry.inputsCaution) entry.inputsCaution.hidden = true;
          entry.detail.textContent = lines.detail;
          entry.detail.hidden = !lines.detail;
          entry.detail.classList.toggle('cmd', !!req.command && lines.detail === req.command);
        }
        /* The file by its name, then the folder it is in. */
        const asked = P.pathParts(inFolder(req.path || ''));
        entry.path.replaceChildren(document.createTextNode(asked.name), ...(asked.dir ? [el('span', 'perm-dir', asked.dir)] : []));
        entry.path.title = req.path || '';
        entry.path.hidden = !req.path || (req.summary || '').includes(req.path) || !!searchAsk;
        /* A command with no file of its own names the folder it runs in, when the agent says. */
        if (!req.path && req.cwd && req.command && !decided) {
          const cwd = P.pathParts(inFolder(req.cwd));
          entry.path.replaceChildren(document.createTextNode(`in ${cwd.name}`), ...(cwd.dir ? [el('span', 'perm-dir', cwd.dir)] : []));
          entry.path.title = req.cwd;
          entry.path.hidden = false;
        }
        paintChoices(entry, req);
        for (const b of entry.decide) {
          b.hidden = decided;
          if (!decided && !entry.sent) b.disabled = false;
        }
        /* A Claude Code edit or write all of whose change was rejected in the diff tab offers no Yes, as the Claude Code
           panel's card does: No is its highlighted answer, and 1 to 3 all press it (RC.keyedButton). */
        entry.rejectsAll = !decided && !entry.choiceKey && !!RC && NEW_LOOK && RC.rejectsAll(req, diffReviews.get(item.requestId));
        if (entry.rejectsAll) { entry.decide[0].hidden = true; entry.decide[1].hidden = true; }
        if (RC && !entry.choiceKey) entry.decide[2].classList.toggle('primary', !!entry.rejectsAll);
        /* allowSession says what it grants when the request names it: `npm test *`, a folder, or all edits. The answers
           an agent lists itself (paintChoices) keep their own words. */
        if (!entry.choiceKey) {
          entry.places = !decided && NEW_LOOK && AGENT === 'Claude Code' ? P.grantPlaces(req) : [];
          if (entry.places.length && !entry.places.includes(entry.place)) {
            entry.place = P.firstPlace(entry.places, keptPlace(), req.allowSession && req.allowSession.destination);
          }
          const grant = decided ? null : P.allowLabel(req, AGENT, entry.places.length ? entry.place : '');
          const words = grant ? grant.text : AGENT === 'Claude Code' || AGENT === 'OpenCode' ? CLAUDE_ALWAYS : 'Allow in this project';
          /* All edits and deletes for this session alone is plain words on the panel, with no place to choose. */
          if (NEW_LOOK && grant && grant.parts && !(RC && RC.plainGrant(req))) putGrant(entry, grant);
          else { entry.decide[1].partsKey = ''; entry.decide[1].removeAttribute('data-names-rules'); put(entry.decide[1], words); }
          entry.decide[1].title = grant ? grant.title : '';
          /* What it allows in full is the answer's tooltip, but a Claude Code page's new look gives the answer none, as
             the Claude Code panel's does: there each shortened name in it has its own. */
          if (NEW_LOOK && AGENT === 'Claude Code') entry.decide[1].title = '';
          if (RC && NEW_LOOK) paintLit(entry);
        }
        /* A Claude Code command the user changed: the answers numbered as the command now reads (commandKeys). */
        if (CE && !decided) { commandKeys(entry); if (RC && NEW_LOOK && !entry.choiceKey) paintLit(entry); }
        paintDeny(entry);
        paintAskPlan(entry, req, decided);
        paintPlanNotes(entry, req, decided);
        paintDenyKey(entry);
        /* View diff, under the answers of a request that brings its change; not on a Claude Code page's open card in the
           new look, which the Claude Code panel draws with no such line: there the change opens by itself, in the order
           the requests came (chat-panel.js followQueue()). */
        entry.diffBtn.hidden = !req.hasDiff || (!decided && NEW_LOOK && AGENT === 'Claude Code');
        /* The change of the call it asks for: the whole file's when the request brought its texts. */
        const call = item.toolItem ? nodes.get(item.toolItem) : null;
        /* The row of a plan call names the plan its request brings (planRow). */
        if (typeof req.plan === 'string' && call && call.item && call.item.kind === 'tool' && entry.planRowFor !== req.plan) { entry.planRowFor = req.plan; fill(call, call.item); }
        const change = decided ? null : item.change || (call && call.item && call.item.change) || null;
        /* A Claude Code edit or write, in the new look: its folder, what it does to the file, and what a review in its
           diff tab left of it (fileCardOf). */
        if (decided) { diffReviews.delete(item.requestId); if (entry.placeMenu) entry.placeMenu.close(); }
        const file = RC && NEW_LOOK && !decided ? fileCardOf(entry, req, change) || RC.readCard(req, winCwds.length > 0) : null;
        const shown = file ? file.change : change;
        /* That card marks a line removed with a minus sign and keeps an unchanged line on one row (chat.css .cc-card). */
        entry.cardDiff.classList.toggle('not-applied', !!file && file.notApplied);
        entry.cardDiff.classList.toggle('cc-card', !!file);
        if (entry.change !== shown) { entry.change = shown; drawChange(entry.cardDiff, shown, false, file ? RC.signOf : null, file ? cardPainter(req.path) : null, CARD_CUT); }
        entry.cardDiff.hidden = !shown || (!!file && file.hidesChange);
        /* The box a group, Proposed change, and its lines one named for the file, as on the Claude Code panel's card
           (claude-diff-name.js); drawn here alone, so named again each time. */
        if (DN) DN.nameCard(entry.cardDiff, shown, { wf: WF, isNew: AGENT === 'Claude Code' && req.hasDiff === true, notApplied: !!file && file.notApplied });
        if (OCFILE) paintOcFileLine(entry, (NEW_LOOK || AGENT === 'Codex') && !decided ? req : {}, change);
        else paintFileCard(entry, file);
        /* Its lines laid out as a call row's are, a long removed one cut with a note over the box unless they all fit, when
           the box holds more of them, as the Claude Code panel's new look draws them (claude-box-cap.js lines). The
           note's Open in editor opens the call's own change as text beside the conversation, as the panel's does in
           VS Code (proposedText), whether or not the card shows View diff. */
        if (RC && window.ClaudeBoxCap) window.ClaudeBoxCap.lines(entry.el, file ? shown : null, { doc: document, open: () => { const text = window.ClaudeBoxCap.proposedText(call && call.item ? call.item.input : null); return text ? () => api.postMessage({ type: 'openProposedChange', text }) : null; } });
        entry.diffBtn.dataset.request = item.requestId;
        for (const b of entry.decide) b.dataset.request = item.requestId;
        entry.result.textContent = decided ? O.choiceWords(req, item.choice) || DECISION_WORDS[item.decision] || item.decision : '';
        entry.result.className = `perm-result decision-${item.decision || 'none'}`;
        entry.el.className = `permission${decided ? ` settled tl decision-${item.decision}` : ''}${folded ? ' folded' : ''}`;
        /* An answered request leaves no row of its own, as in the Claude Code panel: the call's row shows what ran, or
           that it failed. One whose call has no row of its own stays, saying how it was answered; but on a Claude Code
           page, whose panel's card goes once it is answered, that one leaves nothing either. */
        entry.el.hidden = decided && (item.decision === 'allowOnce' || item.decision === 'allowSession' || (!!item.toolItem && nodes.has(item.toolItem)));
        if (decided && AGENT === 'Claude Code') entry.el.hidden = true;
        /* Its state on it, before the view is worked out from it (CS, claude-command-cap.js viewFor). */
        const inBoxPlace = !!CS && CS.paint(entry) === 'opened';
        /* A long command scrolls in its box with a row under it, as on the Claude Code panel (claude-command-cap.js), on
           every page. */
        if (window.ClaudeCommandCap) window.ClaudeCommandCap.paint(entry.el, entry.what, document);
        /* A file's change is held in its box the same way, and a card without a command is given its view
           (claude-box-cap.js), on every page. */
        /* A box of fields is held so too, the end of its last value under its row (IB.endOf). */
        if (AGENT !== 'Codex' && window.ClaudeBoxCap && window.ClaudeBoxCap.endOf) window.ClaudeBoxCap.endOf(entry.el, inputs || ownInputs ? IB.endOf(ownInputs || req.input) : undefined);
        if (window.ClaudeBoxCap) window.ClaudeBoxCap.paint(entry.el, document);
        if (PERCH) PERCH.paint(entry.el, { on: NEW_LOOK && !decided && !entry.el.hidden, tool: typeof req.plan === 'string' ? 'ExitPlanMode' : req.tool, doc: document });
        /* The open card a group named for what it waits for, and what the request is about one inside it, as on the
           Claude Code panel's card; last, once every part is in place. */
        if (CG) CG.paintRequest(entry, { pending: !decided, plan: typeof req.plan === 'string', doc: document, inBoxPlace });
        break;
      }
      case 'question': {
        if (entry.approvalCard) { fillApproval(entry, item); break; }
        if (entry.suggestionCard) { CX.fillSuggestion(entry, item); break; }
        if (item.decision) stampIn(entry.time, item);
        else entry.time.textContent = stamp(item.at);
        if (item.decision && item.doneAt) entry.time.textContent = `${stamp(item.at)}→${clock(item.doneAt)}`;
        if (!entry.inputs) {
          const from = el('span', 'from-sub');
          fromSubagent(from, item.subagent);
          /* Several questions are "N questions" on their row once answered too, as the Claude Code panel's new look
             names the call whatever its state. */
          const asks = (item.fields || []).length;
          const label = entry.ccTabs && asks > 1 ? `${asks} questions` : 'Question';
          entry.heading.replaceChildren(el('span', 'perm-label', label), el('span', 'perm-summary', item.summary || (item.message && item.message !== 'Questions' ? item.message : `${AGENT} asks`)), from, ...(entry.askState ? [entry.askState] : []));
          questionForm(entry, item);
          entry.submit.dataset.request = item.requestId;
          entry.cancel.dataset.request = item.requestId;
        }
        if (item.answer && !entry.answerText) {
          restoreAnswer(entry, item);
          entry.answerText = answerText(item, item.answer);
        }
        /* Inert rather than disabled: a disabled radio is drawn grey, checked or not. */
        const decided = !!item.decision;
        entry.form.inert = decided;
        entry.actions.hidden = decided;
        if (decided) entry.errors.textContent = '';
        const words = decided ? A.selfAnswered(item, AGENT) || DECISION_WORDS[item.decision] || item.decision : '';
        entry.result.textContent = item.decision === 'answered' && entry.answerText ? `${words}: ${entry.answerText}` : words;
        paintSelfAnswer(entry, item);
        entry.result.className = `perm-result decision-${item.decision || 'none'}`;
        entry.el.className = `question${decided ? ` settled tl decision-${item.decision}` : ''}${decided && entry.allOptions ? ' q-all' : ''}`;
        if (CG) CG.paintQuestion(entry, { pending: !decided });
        if (entry.ccAsk) {
          const many = (item.fields || []).length > 1;
          put(entry.askTitle, many ? item.summary || 'Questions' : askedWords((item.fields || [])[0] || {}).question || item.message || 'Question');
          entry.el.classList.add('cc-ask');
          /* The class line above starts over on every fill, so the new look's own class goes back on with cc-ask. */
          entry.el.classList.toggle('cc-tabs', !!entry.ccTabs);
          entry.el.classList.toggle('q-one', !many);
          entry.el.classList.toggle('q-paged', !!entry.paintPages && !decided);
          entry.el.classList.toggle('q-folded', !decided && !!entry.askFolded);
          /* Cancelled, or left by a stopped turn, its row says Declined at its end in place of the line under its title,
             as the Claude Code panel's new look marks it (claude-row-look.css). */
          const declined = AGENT === 'Claude Code' && NEW_LOOK && decided && item.decision !== 'answered';
          entry.el.classList.toggle('q-declined', declined);
          if (entry.askWords) put(entry.askWords, declined ? 'Declined' : 'Answered');
          if (entry.paintPages && !decided) entry.paintPages();
          else put(entry.submit, many ? 'Submit answers' : 'Submit answer');
          /* Answered, its row in the log shows every question with its answer. */
          if (entry.paintPages && decided) for (const b of entry.form.querySelectorAll('.q-field')) b.hidden = false;
          dockAsk(entry, !decided);
          /* On a Claude Code page a question waiting first is over the box, folded to its title over it, or in its
             place, as the panel's (CS); in its place it is no group of its own. */
          if (typeof CS !== 'undefined' && CS) {
            if (!resetting) CS.sync(entry);
            const state = CS.paint(entry);
            if (!decided && state) entry.foldAsk(state === 'folded');
            if (CG) CG.paintQuestion(entry, { pending: !decided && state !== 'opened' });
          }
          /* The room of the new look's card over the message box, its questions scrolling in their own box. */
          if (entry.ccTabs && typeof window !== 'undefined' && window.ClaudeAskRoom) window.ClaudeAskRoom.paint(entry.el, entry.form, document);
          if (entry.paintOneHead) entry.paintOneHead();
          if (PERCH) PERCH.paint(entry.el, { on: NEW_LOOK && !decided && !entry.el.hidden, tool: 'AskUserQuestion', doc: document });
        }
        const unpicked = decided ? entry.form.querySelectorAll('.q-option input:not(:checked):not([data-bool]):not(.q-other)').length : 0;
        paintAllOptions(entry, decided, unpicked);
        for (const e of nodes.values()) if (e.item && e.item.kind === 'tool' && e.item.questionItem === item.id) fill(e, e.item);
        break;
      }
      case 'compaction': {
        entry.el.className = `compaction status-${item.status}${item.summary ? ' has-summary' : ''}${entry.details.open ? ' open' : ''}`;
        entry.label.textContent = item.status === 'running' ? (NEW_LOOK ? 'Compacting conversation' : 'Compacting the conversation…')
          : item.status === 'completed' ? compactedWords(item.detail)
            : item.status === 'failed' ? `Compacting failed${item.error ? `: ${item.error}` : ''}` : 'Compacting was cancelled';
        entry.details.hidden = !item.summary;
        if (NEW_LOOK && item.summary) {
          entry.compactLine.tabIndex = 0;
          entry.compactLine.setAttribute('role', 'button');
          entry.compactLine.setAttribute('aria-expanded', String(entry.details.open));
        } else for (const a of ['tabindex', 'role', 'aria-expanded']) entry.compactLine.removeAttribute(a);
        /* While it compacts, the new look draws no line: the working line under it says Compacting…, as the Claude Code
           panel's new look has it. */
        entry.el.hidden = NEW_LOOK && item.status === 'running';
        /* In the new look the summary shows without the program's own words around it (P.compactShown). */
        const summary = item.summary && NEW_LOOK ? P.compactShown(item.summary) : item.summary;
        if (summary && summary !== entry.text) {
          entry.text = summary;
          scheduleRender(entry);
        }
        break;
      }
      case 'figures': {
        P.figuresInto(entry.el, item, partsOff());
        const parts = [];
        if (item.turnCostUsd != null) parts.push(`This turn: $${item.turnCostUsd.toFixed(item.turnCostUsd < 0.01 ? 3 : 2)}`);
        if (item.costUsd != null) parts.push(`Conversation so far: $${item.costUsd.toFixed(item.costUsd < 0.01 ? 3 : 2)}`);
        if (item.contextUsed) parts.push(`Context: ${item.contextUsed.toLocaleString('en-US')} tokens` +
          (item.contextWindow ? ` of ${item.contextWindow.toLocaleString('en-US')}` : ''));
        /* A Claude Code page names the model as its line does (view-model figureModel), not by the engine's id. */
        const named = AGENT === 'Claude Code' ? item.model || item.modelId : item.modelId;
        if (named) parts.push(`Model: ${named}`);
        if (item.effort) parts.push(`Effort: ${item.effort}`);
        /* Codex Plus's figures have no hover. */
        entry.el.title = AGENT === 'Codex' ? '' : parts.join('\n');
        placeFigures(entry, item);
        endedTurns.add(item.turn);
        placeChanges();
        paintAchieved(entry, item);
        paintInterrupted(entry, item);
        break;
      }
      case 'other':
        fillOther(entry, item, prev);
        break;
      case 'aside':
        fillAside(entry, item);
        break;
      case 'dialog':
        if (CL) CL.fillDialog(entry, item);
        break;
      default:
        entry.el.className = `notice level-${item.level || 'info'}`;
        if (item.turnError === true && item.system !== true) fillTurnError(entry, item);
        else fillNotice(entry, item);
        break;
    }
    if (item.hidden === true) entry.el.hidden = true;
    if (CT) CT.paintItem(entry, item);
    const share = C.subagentShare(item);
    const side = P.sideChanged(prev, item, entry.share, share);
    entry.share = share;
    entry.el.classList.toggle('sub-hide', share === 'hide');
    entry.el.classList.toggle('sub-fold', share === 'fold');
    markSubOut(entry);
    markFocusOut(entry);
    /* A call that changes changes its turn's line in Focus view: what it does, whether it can move to the background. */
    if (view.focus && item.kind === 'tool' && item.turn != null) focusLineOf.paint(item.turn);
    /* A row that grows can still move where a turn ends under the pinned prompt. */
    if (side) scheduleSide();
    else if (view.pin) schedulePin();
    /* A subagent's request asked or answered draws again the call that started the subagent (refillChildCalls()). */
    refillChildCalls(item);
  }

  /* Shows Rewind and Fork from here on a user message only while the conversation is idle, and Edit message on the
     latest message then. A Claude Code or OpenCode page has only the Claude Code panel's Fork or rewind, whose
     menu holds them both; it shows while a turn runs too, with what its menu offers then (msgMenuRows). */
  function showRewind(entry) {
    /* The /clear a new session shows after one (view-model ui.cleared) went to no program: nothing to fork, rewind or
       edit there. */
    if (entry.item && entry.item.cleared === true) {
      for (const b of [entry.rewindBtn, entry.forkBtn, entry.menuBtn, entry.editBtn]) if (b) b.hidden = true;
      return;
    }
    const idle = !!head && head.status === 'idle';
    if (NEW_LOOK) {
      if (entry.rewindBtn) entry.rewindBtn.hidden = true;
      if (entry.forkBtn) entry.forkBtn.hidden = true;
      if (entry.menuBtn) entry.menuBtn.hidden = !msgMenuRows(entry).some((r) => r.act);
    } else {
      if (entry.rewindBtn) { entry.rewindBtn.hidden = !(caps.rewind && idle); entry.rewindBtn.title = rewindTitle(); }
      if (entry.forkBtn) entry.forkBtn.hidden = !(caps.forkFrom && idle);
      if (entry.menuBtn) entry.menuBtn.hidden = !(caps.rewind && caps.codeRewind === 'menu' && idle);
    }
    /* Only the latest message can be edited, as on Codex's panel: one another conversation sent, a supervisor passed
       on or a wake-up began is a message of the conversation like yours, so with one of them latest it offers Edit
       message and none of yours does, whose edit would take it back too. One withdrawn or not sent is none. */
    if (entry.editBtn) {
      const all = userEntries.filter((u) => u.item && u.item.hidden !== true);
      entry.editBtn.hidden = !(caps.editMessage && idle && all[all.length - 1] === entry && !entry.editing);
    }
  }
  /* The box in which Edit message changes the message: its words, Cancel and Send; a refusal says why under it. */
  function openEdit(entry) {
    if (entry.editing || !entry.item) return;
    const box = el('div', 'edit-box');
    const area = el('textarea', 'edit-text');
    area.value = entry.item.text || '';
    area.placeholder = 'Edit message';
    area.rows = Math.min(8, Math.max(2, area.value.split('\n').length));
    const note = el('div', 'edit-note');
    note.hidden = true;
    const cancel = el('button', 'secondary edit-cancel', 'Cancel');
    cancel.type = 'button';
    const send = el('button', 'primary edit-send', 'Send');
    send.type = 'button';
    const row = el('div', 'edit-actions');
    row.append(cancel, send);
    box.append(area, note, row);
    entry.editing = { box, area, note, send };
    entry.box.hidden = true;
    entry.box.after(box);
    const close = () => { box.remove(); entry.editing = null; entry.box.hidden = false; showRewind(entry); };
    /* Send waits for words, as Codex's own page's does. */
    const canSend = () => { send.disabled = !area.value.trim(); };
    area.addEventListener('input', canSend);
    canSend();
    const go = () => {
      if (!area.value.trim() || send.disabled) return;
      send.disabled = true;
      note.hidden = true;
      api.postMessage({ type: 'editMessage', itemId: entry.item.id, text: area.value });
    };
    cancel.addEventListener('click', (e) => { e.stopPropagation(); close(); });
    send.addEventListener('click', (e) => { e.stopPropagation(); go(); });
    area.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); }
    });
    showRewind(entry);
    area.focus();
  }
  function editFailed(m) {
    const entry = nodes.get(String(m.itemId || ''));
    if (!entry || !entry.editing) return;
    entry.editing.send.disabled = !entry.editing.area.value.trim();
    put(entry.editing.note, String(m.error || 'Failed to edit message'));
    entry.editing.note.hidden = false;
  }
  /* The idle state and caps the user messages' buttons were last set for, and the latest message then: a view drawn
     again whole has rows of its own, each of which was the latest as it was drawn. */
  let rewindKey = '';
  let rewindLast = null;
  function showRewinds() {
    const key = `${!!head && head.status === 'idle'} ${caps.rewind} ${caps.forkFrom} ${caps.editMessage} ${caps.codeRewind} ${(caps.rewindModes || []).join()} ${userEntries.length}`;
    const last = userEntries[userEntries.length - 1] || null;
    if (key === rewindKey && last === rewindLast) return;
    rewindKey = key;
    rewindLast = last;
    for (const entry of userEntries) showRewind(entry);
    /* An open menu closes once what it offers changes, as when a turn starts or ends. */
    if (msgMenu && !msgMenu.hidden && (NEW_LOOK ? menuActs(msgMenu.entry) !== msgMenu.acts : !(caps.codeRewind === 'menu' && !!head && head.status === 'idle'))) closeMsgMenu();
  }

  /* What Rewind to here does, by what the agent's rewind takes back (caps.rewindModes): OpenCode's puts the files back as
     soon as it is clicked, an agent with a choice asks first (Claude Code's panel's words for its Rewind), and one that
     rewinds the conversation alone leaves the files. */
  function rewindTitle() {
    const modes = caps.rewindModes || [];
    if (modes.length > 1) return 'Restore code and conversation to an earlier point';
    if (modes.length === 1 && modes[0] === 'conversation') return 'Rewind the conversation to before this message; the files stay as they are';
    return 'Experimental: in Git repositories, clicking immediately restores files changed after this message; Cancel undoes the restore.';
  }

  /* A code block's copy icon on a Claude Code or OpenCode page, as the Claude Code panel's new look draws it: two
     squares with round corners in lines 1.25 wide, the front one over the top left of the one behind, 16px; a Codex
     page keeps the copy icon of Codex's. */
  function copySquares() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'copy-squares');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.25');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const front = document.createElementNS(ns, 'rect');
    for (const [k, v] of [['x', '2.625'], ['y', '2.625'], ['width', '7.75'], ['height', '7.75'], ['rx', '1.6']]) front.setAttribute(k, v);
    const back = document.createElementNS(ns, 'path');
    back.setAttribute('d', 'M10.375 5.625h1.4a1.6 1.6 0 0 1 1.6 1.6v4.55a1.6 1.6 0 0 1-1.6 1.6h-4.55a1.6 1.6 0 0 1-1.6-1.6v-1.4');
    svg.append(front, back);
    return svg;
  }
  function codeCopyIcon() {
    return AGENT === 'Codex' ? icon('copy') : copySquares();
  }

  /* The arrow of the Fork or rewind button: an arrow that bends up and back to the left. */
  function undoArrow() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'msg-actions-icon');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.4');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('d', 'M6 3.5 2.5 7 6 10.5M2.5 7h6.5a3.5 3.5 0 0 1 3.5 3.5v2');
    svg.append(path);
    return svg;
  }

  /* The menu of a user message's Fork or rewind, as Claude Code's panel has it: Fork session from here over a line,
     then Rewind code to here, Fork session and rewind code, and Rewind session to here, which takes the conversation
     back to before the message with nothing to confirm, the message back in the box and the files as they are. The
     forks need an agent that forks from a message; the session's rewind a message before this one, as there is
     nothing to go back to before the first, and, in the new look, a conversation that holds no work (C.holdsWork: its
     turn, or what the background pill counts), as a rewind in place would leave that behind. While a turn runs the
     menu keeps the forks and Rewind code to here, as the Claude Code panel's does, and what takes the conversation
     back waits for the turn to end. Placed and closed as the Copy menu is. */
  let msgMenu = null;
  function msgMenuRows(entry) {
    const modes = caps.rewindModes || [];
    const idle = !!head && head.status === 'idle';
    const rewinds = [];
    if (caps.rewind && caps.codeRewind === 'menu') {
      rewinds.push({ act: 'rewind-code', label: 'Rewind code to here' });
      if (caps.forkFrom) rewinds.push({ act: 'fork-code', label: 'Fork session and rewind code' });
    }
    const first = userEntries[0] === entry && !(head && head.earlier === true);
    if (caps.rewind && idle && modes.includes('conversation') && !first && !(NEW_LOOK && C.holdsWork(agentMap, head))) rewinds.push({ act: 'rewind-session', label: 'Rewind session to here' });
    /* An agent whose rewind takes back the files and the conversation at once (OpenCode's) has that one. */
    if (caps.rewind && idle && !rewinds.length && NEW_LOOK) rewinds.push({ act: 'rewind', label: 'Rewind to here', title: rewindTitle() });
    const rows = caps.forkFrom ? [{ act: 'fork', label: 'Fork session from here' }] : [];
    if (rows.length && rewinds.length) rows.push({ line: true });
    return rows.concat(rewinds);
  }
  /* What the menu of `entry` offers, as one string to compare. */
  const menuActs = (entry) => (entry ? msgMenuRows(entry).filter((r) => r.act).map((r) => r.act).join() : '');
  /* A question the host asks on the page (ChatPanel ask), as the Claude Code panel's new look asks before a rewind: a
     raised box at the top of the page with its title, the message it is about, its words (the lines removed in red and
     added in green, the files listed, the warning in a block of its own) and its answers numbered, then Cancel. Keys 1
     to 9 pick one, Enter the first, Esc cancels. A second question takes the place of the first, which is cancelled. */
  let pageAsk = null;
  /* When the user last confirmed a rewind of the code alone (Rewind code to here, or Code only), whose line, once the
     code went back, takes the log to its end, as the Claude Code panel's new look does; 0 for none. */
  let codeRewindAt = 0;
  function answerPageAsk(pick) {
    if (!pageAsk) return;
    const { id, box } = pageAsk;
    pageAsk = null;
    const title = box.getAttribute('aria-label') || '';
    if ((title === 'Rewind code' && pick === 'Rewind') || (title === 'Rewind' && pick === 'Code only')) codeRewindAt = Date.now();
    box.remove();
    api.postMessage({ type: 'askAnswer', id, pick });
    input.focus();
  }
  const ASK_COUNTS = /^([\d,]+ lines?) will be removed and ([\d,]+ lines?) will be added/;
  const ASK_WARNING = /^(This file is|These files are) replaced or deleted/;
  /* With no file to put back, the Claude Code panel says what a rewind never undoes in a grey block with an info sign. */
  const ASK_INFO = /^Changes by commands and agents aren\u2019t undone\.$/;
  function askDetail(detail) {
    const blocks = [];
    let files = null;
    for (const line of String(detail || '').split('\n')) {
      if (!line.trim()) { files = null; continue; }
      if (/^ {2}\S/.test(line)) {
        if (!files) { files = el('div', 'ask-files'); blocks.push(files); }
        files.append(el('div', 'ask-file', line.trim()));
        continue;
      }
      files = null;
      if (ASK_WARNING.test(line)) { blocks.push(el('div', 'ask-warn ask-code', line)); continue; }
      if (ASK_INFO.test(line)) { blocks.push(el('div', 'ask-info ask-code', line)); continue; }
      const p = el('p', 'ask-line');
      const m = ASK_COUNTS.exec(line);
      if (m) {
        p.classList.add('ask-code');
        p.append(el('span', 'n-del', m[1]), document.createTextNode(' will be removed and '), el('span', 'n-add', m[2]), document.createTextNode(` will be added${line.slice(m[0].length)}`));
      } else p.textContent = line;
      blocks.push(p);
    }
    for (const b of blocks) if (b.classList.contains('ask-files')) b.classList.add('ask-code');
    return blocks;
  }
  /* Shows the lines about the files only while the choice picked takes the code back. */
  function paintAskChoice(box) {
    const picked = box.querySelector('.ask-choice.picked');
    const code = !picked || picked.dataset.code === 'true';
    for (const b of box.querySelectorAll('.ask-code')) b.hidden = !code;
  }
  function pickAskChoice(box, row) {
    for (const r of box.querySelectorAll('.ask-choice')) {
      r.classList.toggle('picked', r === row);
      r.setAttribute('aria-checked', r === row ? 'true' : 'false');
    }
    paintAskChoice(box);
  }
  function showAsk(m) {
    if (pageAsk) answerPageAsk('');
    const box = el('div', 'page-ask');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', String(m.title || ''));
    box.append(el('div', 'ask-title', String(m.title || '')));
    if (typeof m.quote === 'string' && m.quote.trim()) box.append(el('div', 'ask-quote', m.quote));
    /* The choices, one of them picked, as the Claude Code panel's list of what goes back. */
    const options = (Array.isArray(m.choices) ? m.choices : []).filter((c) => c && typeof c.label === 'string');
    if (options.length) {
      const list = el('div', 'ask-choices');
      list.setAttribute('role', 'radiogroup');
      options.forEach((c) => {
        const row = el('div', 'ask-choice');
        row.setAttribute('role', 'radio');
        row.tabIndex = 0;
        row.dataset.label = c.label;
        row.dataset.code = c.code === true ? 'true' : 'false';
        const words = el('span', 'ask-words');
        words.append(el('span', 'ask-label', c.label));
        if (typeof c.description === 'string' && c.description) words.append(el('span', 'ask-desc', c.description));
        row.append(words, el('span', 'ask-check'));
        row.addEventListener('click', (e) => { e.stopPropagation(); pickAskChoice(box, row); });
        list.append(row);
      });
      box.append(list);
    }
    box.append(...askDetail(m.detail));
    if (m.note && typeof m.note.text === 'string' && m.note.text) box.append(el('div', m.note.kind === 'error' ? 'ask-note ask-error' : 'ask-note ask-said', m.note.text));
    const answers = el('div', 'ask-answers');
    const list = [...(Array.isArray(m.buttons) ? m.buttons : []).filter((b) => b && typeof b.label === 'string'), { label: 'Cancel', cancel: true }];
    /* The first answer is the main one; where it cannot be picked, Cancel is, as in the Claude Code panel. */
    const main = list[0] && !list[0].disabled ? 0 : list.length - 1;
    list.forEach((b, i) => {
      const row = el('button', i === main ? 'ask-answer primary' : 'ask-answer');
      row.type = 'button';
      row.dataset.key = String(i + 1);
      row.disabled = b.disabled === true;
      const words = el('span', 'ask-words');
      words.append(el('span', 'ask-label', b.label));
      if (typeof b.description === 'string' && b.description) words.append(el('span', 'ask-desc', b.description));
      row.append(words);
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        if (row.disabled) return;
        const picked = box.querySelector('.ask-choice.picked');
        answerPageAsk(b.cancel ? '' : picked ? picked.dataset.label : b.label);
      });
      answers.append(row);
    });
    box.append(answers);
    log.before(box);
    pageAsk = { id: m.id, box, answers };
    const first = box.querySelector('.ask-choice');
    if (first) pickAskChoice(box, box.querySelector(`.ask-choice:nth-child(${Math.max(1, options.findIndex((c) => c.picked) + 1)})`) || first);
    (answers.querySelector('.ask-answer:not(:disabled)') || answers.lastChild).focus();
  }
  document.addEventListener('keydown', (e) => {
    if (!pageAsk || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    /* Esc closes an open Find in session bar first (media/claude-find.js). */
    if (e.key === 'Escape' && findBarOpen()) return;
    const choices = [...pageAsk.box.querySelectorAll('.ask-choice')];
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && choices.length) {
      const at = choices.findIndex((r) => r.classList.contains('picked'));
      const next = choices[Math.min(choices.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))];
      e.preventDefault();
      e.stopPropagation();
      pickAskChoice(pageAsk.box, next);
      return;
    }
    const rows = [...pageAsk.answers.children];
    const n = /^[1-9]$/.test(e.key) ? Number(e.key) : 0;
    const row = n ? rows[n - 1] : e.key === 'Escape' ? rows[rows.length - 1] : e.key === 'Enter' && !P.inTextField(e.target) && !rows.includes(e.target) ? rows[0] : null;
    if (!row || (n && P.inTextField(e.target))) return;
    e.preventDefault();
    e.stopPropagation();
    row.click();
  }, true);

  function openMsgMenu(entry, btn) {
    if (!msgMenu) {
      msgMenu = el('div', 'copy-menu msg-menu');
      msgMenu.setAttribute('role', 'menu');
      msgMenu.hidden = true;
      document.body.append(msgMenu);
      msgMenu.addEventListener('click', (e) => {
        e.stopPropagation();
        const row = e.target.closest('.menu-item');
        const id = msgMenu.itemId;
        if (!row) return;
        closeMsgMenu();
        if (!id) return;
        if (row.dataset.act === 'fork') api.postMessage({ type: 'forkFrom', itemId: id });
        else if (row.dataset.act === 'rewind-code') api.postMessage({ type: 'rewind', itemId: id, mode: 'code' });
        else if (row.dataset.act === 'fork-code') api.postMessage({ type: 'forkFrom', itemId: id, code: true });
        else if (row.dataset.act === 'rewind-session') api.postMessage({ type: 'rewind', itemId: id, mode: 'conversation' });
        else if (row.dataset.act === 'rewind') api.postMessage({ type: 'rewind', itemId: id });
      });
    }
    msgMenu.itemId = entry.item ? entry.item.id : '';
    msgMenu.btn = btn;
    msgMenu.entry = entry;
    msgMenu.acts = menuActs(entry);
    msgMenu.replaceChildren(...msgMenuRows(entry).map((r) => {
      if (r.line) { const line = el('div', 'menu-line'); line.setAttribute('role', 'separator'); return line; }
      const row = el('button', 'menu-item');
      row.type = 'button';
      row.setAttribute('role', 'menuitem');
      row.dataset.act = r.act;
      if (r.title) row.title = r.title;
      row.append(el('span', 'menu-name', r.label));
      return row;
    }));
    msgMenu.hidden = false;
    const at = btn.getBoundingClientRect();
    const w = msgMenu.offsetWidth;
    const h = msgMenu.offsetHeight;
    msgMenu.style.left = `${Math.max(8, Math.min(at.right - w, window.innerWidth - w - 8))}px`;
    msgMenu.style.top = `${at.bottom + 4 + h > window.innerHeight - 8 ? Math.max(8, at.top - h - 4) : at.bottom + 4}px`;
    btn.setAttribute('aria-expanded', 'true');
    btn.classList.add('open');
    const first = msgMenu.querySelector('.menu-item');
    if (first) first.focus({ preventScroll: true });
  }
  function closeMsgMenu() {
    if (!msgMenu || msgMenu.hidden) return;
    msgMenu.hidden = true;
    const btn = msgMenu.btn;
    msgMenu.itemId = '';
    msgMenu.btn = null;
    msgMenu.entry = null;
    if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.classList.remove('open'); if (btn.isConnected) btn.focus({ preventScroll: true }); }
  }
  window.addEventListener('keydown', (e) => {
    if (!msgMenu || msgMenu.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeMsgMenu(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const rows = [...msgMenu.querySelectorAll('.menu-item')];
      const i = rows.indexOf(document.activeElement);
      const next = rows[(i + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length];
      if (next) next.focus({ preventScroll: true });
    }
  }, true);
  document.addEventListener('mousedown', (e) => {
    if (msgMenu && !msgMenu.hidden && !msgMenu.contains(e.target) && !(msgMenu.btn && msgMenu.btn.contains(e.target))) closeMsgMenu();
  }, true);

  /* ---------- images in replies ---------- */

  const IMG_DATA = /^data:image\/(?:png|jpeg|gif|webp|svg\+xml)[;,]/i;
  /* src -> { state: 'loading' | 'ok' | 'error', url?, reason? }, the newest kept: at most 80, and their data: URLs
     together no longer than a few of the largest images the extension sends. */
  const imageCache = P.boundedCache(80, 64e6, (v) => (v && v.url ? v.url.length : 0));
  const imageWaiting = new Map();
  let imageSeq = 0;
  /* An image the extension has not answered for in IMAGE_WAIT_MS is given up on, with Claude Code Plus's words. */
  const IMAGE_WAIT_MS = 15000;
  const IMAGE_LOADING = 'Loading the image…';
  const IMAGE_LATE = 'The image did not load. Reopen the conversation to show it.';
  /* The box in an image's place while it loads or when it cannot be shown, as Claude Code Plus draws it: what is
     happening, then the image's path in the editor's font. */
  function imageNote(src, text, cls) {
    const box = el('span', cls ? `image-missing ${cls}` : 'image-missing');
    box.title = src;
    box.append(el('span', 'image-note-text', text));
    if (src) box.append(el('span', 'image-note-path', src));
    return box;
  }
  const loadingNote = (img) => (img.previousElementSibling && img.previousElementSibling.classList.contains('image-loading') ? img.previousElementSibling : null);
  function drawImage(img, src) {
    const got = imageCache.get(src);
    if (!got || got.state === 'loading') {
      img.hidden = true;
      if (!loadingNote(img)) img.before(imageNote(src, IMAGE_LOADING, 'image-loading'));
      return;
    }
    const note = loadingNote(img);
    if (note) note.remove();
    if (got.state === 'ok') { img.hidden = false; img.src = got.url; img.title = img.alt || src; whenLaidOut(img); }
    /* An image the page cannot show says why, as the Claude Code panel does, on every agent's page. */
    else img.replaceWith(imageNote(src, got.reason));
  }
  function imageLate(id) {
    const src = imageWaiting.get(id);
    if (!src) return;
    imageWaiting.delete(id);
    imageCache.set(src, { state: 'error', reason: IMAGE_LATE });
    for (const img of [...log.querySelectorAll('img.reply-image')]) if (img.dataset.src === src) drawImage(img, src);
    for (const img of [...log.querySelectorAll('img.att-img')]) if (img.dataset.src === src) drawAttImage(img);
  }
  /* With agentTower.chat.replyImages off, an image shows as its words and its path, as Claude Code Plus shows one with its
     images turned off, on every agent's page. */
  const imageOff = (src, alt) => imageNote(IMG_DATA.test(src) ? '' : src, alt || 'Image', 'image-off');
  function placeImages(target) {
    for (const img of [...target.querySelectorAll('img')]) {
      if (img.classList.contains('reply-image')) continue;
      const raw = img.getAttribute('src') || img.getAttribute('data-src') || '';
      let src = raw;
      try { src = decodeURI(raw); } catch (_) { /* as written */ }
      /* Decoded first: markdown-it writes a Windows path's backslashes as %5C. */
      if (!caps.replyImages && C.imageKind(src, true) !== 'link') { img.replaceWith(imageOff(src, img.alt)); continue; }
      const kind = C.imageKind(src, caps.replyImages);
      if (kind === 'data') { whenLaidOut(img); continue; }
      /* One the page does not read, at a web address or a relative path, is a link, or on a Claude Code page words that
         say it was blocked (P.imageLink). */
      if (kind === 'link') {
        const shown = P.imageLink(raw, img.alt, AGENT);
        if (!shown.link) {
          const box = el('span', 'image-blocked', shown.text);
          box.setAttribute('role', 'img');
          box.title = shown.title;
          img.replaceWith(box);
          continue;
        }
        const a = el('a', shown.file ? 'image-link image-file' : 'image-link', shown.text);
        a.setAttribute('href', raw);
        if (shown.title) a.title = shown.title;
        img.replaceWith(a);
        continue;
      }
      img.removeAttribute('src');
      img.classList.add('reply-image');
      img.dataset.src = src;
      if (!imageCache.has(src)) {
        const id = `img${++imageSeq}`;
        imageCache.set(src, { state: 'loading' });
        imageWaiting.set(id, src);
        api.postMessage({ type: 'image', id, src });
        setTimeout(() => imageLate(id), IMAGE_WAIT_MS);
      }
      drawImage(img, src);
    }
  }
  /* Your words as your message draws them: `code` in backquotes as code, and on a page other than Codex's each file
     they name with an @ as the Claude Code panel's chip (P.userMentions), which opens the file. There a message you
     typed (`shaped`, not a command's words) has its list items' marks drawn as dots and its fenced code as a block,
     every character kept, as the panel's new look draws it (ClaudeUserMarks, claude-user-marks.css); not while a
     screen reader is in use, as the panel reads it out as typed then. */
  function userWords(text, shaped = true, recorded = false) {
    const s = String(text || '');
    /* A slash command you sent starts with its name in the command font, as Claude Code's panel draws it, one the
       program recorded as a command (`recorded`) before the page knows its commands too (page-extras.js
       sentCommandName, claude-sent-command.css). */
    const cmd = AGENT !== 'Codex' ? X.sentCommandName(s, [commands, hostCommands], recorded) : '';
    const shapes = UM && shaped && !cmd && AGENT !== 'Codex' && !document.body.classList.contains('vscode-using-screen-reader')
      ? UM.shapes(s, X.panelKnows) : [];
    const inBlock = (m) => shapes.some((b) => b.shape === 'block' && m.start < b.end && b.start < m.end);
    const marks = [...s.matchAll(/`[^`\n]+`/g)].map((m) => ({ start: m.index, end: m.index + m[0].length, code: true })).filter((m) => !inBlock(m));
    if (AGENT !== 'Codex') {
      for (const m of P.userMentions(s)) if (!marks.some((c) => c.code && m.start < c.end && c.start < m.end)) marks.push(m);
      marks.sort((a, b) => a.start - b.start);
    }
    /* A block holds the chips in it, which the loop then passes over; it and a list item's mark come first at a place. */
    const chips = marks.filter(inBlock);
    if (shapes.length) marks.push(...shapes);
    marks.sort((a, b) => a.start - b.start || (b.shape ? 1 : 0) - (a.shape ? 1 : 0));
    const out = [];
    let at = 0;
    if (cmd) {
      const name = el('span', 'sent-cmd', cmd);
      name.dataset.commandName = cmd.slice(1);
      out.push(name);
      at = cmd.length;
    }
    for (const m of marks) {
      if (m.start < at) continue;
      if (m.start > at) out.push(document.createTextNode(s.slice(at, m.start)));
      if (m.shape) out.push(m.shape === 'block' ? codeBlock(s, m, chips) : el('span', 'user-bullet', s.slice(m.start, m.end)));
      else out.push(m.code ? el('code', '', s.slice(m.start + 1, m.end - 1)) : mentionChip(s.slice(m.start, m.end), m));
      at = m.end;
    }
    if (at < s.length) out.push(document.createTextNode(s.slice(at)));
    return out;
  }
  /* Fenced code `m` of your words `s` (userWords): a block of the code from its first line that is not blank to its
     last, the chips `chips` in it, with its fences in marks that take no room and the language its fence names after
     the first backquotes at its top right; the whole of it as typed for a selection to copy. */
  function codeBlock(s, m, chips) {
    const box = el('span', 'user-code-block');
    if (m.first) box.dataset.first = '';
    const [from, to] = m.body;
    const after = m.lang ? m.langAt + m.lang.length : m.start;
    if (m.lang) {
      const lang = el('span', 'user-code-lang');
      lang.append(el('span', 'user-code-mark', s.slice(m.start, m.langAt)), document.createTextNode(s.slice(m.langAt, after)));
      box.append(lang);
    }
    box.append(el('span', 'user-code-mark', s.slice(after, from)));
    let at = from;
    for (const c of chips) {
      if (c.start < at || c.end > to) continue;
      if (c.start > at) box.append(document.createTextNode(s.slice(at, c.start)));
      box.append(mentionChip(s.slice(c.start, c.end), c));
      at = c.end;
    }
    if (at < to) box.append(document.createTextNode(s.slice(at, to)));
    box.append(el('span', 'user-code-mark', s.slice(to, m.end)));
    return box;
  }
  function mentionChip(words, m) {
    const chip = el('span', 'mention-chip', words);
    chip.setAttribute('role', 'button');
    chip.tabIndex = 0;
    chip.title = `Open ${m.path}`;
    chip.dataset.path = m.path;
    if (m.line) chip.dataset.line = String(m.line);
    return chip;
  }
  /* The pictures of your message `item` with the copies this page sent them from (keepSentPictures), for those the
     agent gives by name alone: a message drawn after one was sent, with as many pictures and beginning with its words,
     takes that one's, which are kept for the message from then on. */
  function withSentPictures(entry, item) {
    const list = item.attachments || [];
    const pics = list.filter((a) => a && a.kind === 'image');
    if (!pics.length) return list;
    let kept = sentPicturesOf.get(item.id);
    if (kept && kept.text !== item.text) kept = null;
    if (!kept) {
      const words = String(item.text || '').trim();
      const i = sentPictures.findIndex((s) => s.urls.length === pics.length && s.seq < (entry.drawnSeq || 0) && words.startsWith(s.text));
      if (i < 0) return list;
      const [sent] = sentPictures.splice(i, 1);
      /* One the agent gives with its pictures needs no copy. */
      if (pics.every((a) => a.url || a.path)) return list;
      kept = { text: item.text, urls: sent.urls };
      sentPicturesOf.set(item.id, kept);
      while (sentPicturesOf.size > SENT_PICTURES_FOR) sentPicturesOf.delete(sentPicturesOf.keys().next().value);
    }
    let n = 0;
    return list.map((a) => (a && a.kind === 'image' ? (a.url || a.path ? (n++, a) : { ...a, url: kept.urls[n++] }) : a));
  }
  /* The pictures of the message the page sends with `text`, kept in memory until it is drawn (withSentPictures). */
  function keepSentPictures(text, urls) {
    sentPictures.push({ text: String(text || '').trim(), urls, seq: entriesDrawn });
    while (sentPictures.length > SENT_PICTURES_KEPT) sentPictures.shift();
  }
  /* A card for what went with a message (P.attachmentCard): a picture the agent names by its file shows small and opens
     large on a click, a file or selection opens in the editor. It is the Claude Code panel's chip on every agent's
     page: a picture's is its thumbnail and Image, or with nothing to draw it from an image's icon as wide. */
  /* The words of each sent Pasted text's card (attachmentEl), for a click on it. */
  const sentPastes = new WeakMap();
  function attachmentEl(a) {
    /* Claude Code's panel names the file and the selection's lines on the card, not the file's type. */
    const c = P.attachmentCard(a, { type: false });
    /* A picture sent as a web address is a link to it, as a reply's web image is; the page does not fetch it. */
    const card = c.webUrl ? el('a', `att-card att-${c.kind} image-link`) : el('span', `att-card att-${c.kind}`);
    if (c.webUrl) { card.setAttribute('href', c.webUrl); card.classList.add('opens'); }
    card.title = c.path || c.thumb || c.webUrl || c.name;
    if (c.kind === 'image') {
      card.title = c.thumb || c.webUrl || (/^image(?: \d+)?$/i.test(c.name) ? 'Image' : c.name);
      c.name = 'Image';
      if (!c.dataUrl && !c.thumb) {
        const slot = el('span', 'att-slot');
        slot.append(icon('file-media'));
        card.append(slot, el('span', 'att-name', c.name));
        return card;
      }
    }
    if (c.path) { card.dataset.path = c.path; if (c.line) card.dataset.line = String(c.line); card.classList.add('opens'); }
    /* A Pasted text a message carried opens its words in an editor, as its card in the message box does (openPasted). */
    if (a.kind === 'document' && typeof a.text === 'string' && a.text) {
      sentPastes.set(card, a.text);
      card.classList.add('att-pasted', 'opens');
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); api.postMessage({ type: 'openPasted', text: a.text }); } });
    }
    /* A picture you sent is drawn small whatever agentTower.chat.replyImages says: from its data: URL as it came, or read
       from its file. */
    if (c.dataUrl) {
      const img = el('img', 'att-img');
      img.alt = c.name;
      img.src = c.dataUrl;
      card.append(img);
      card.classList.add('zoomable');
    } else if (c.thumb) {
      const img = el('img', 'att-img');
      img.alt = c.name;
      img.dataset.src = c.thumb;
      card.append(img);
      askImage(c.thumb, true);
      drawAttImage(img);
    } else card.append(icon(c.icon));
    card.append(el('span', 'att-name', c.name), ...(c.label ? [el('span', 'att-type', c.label)] : []));
    return card;
  }
  function drawAttImage(img) {
    const got = imageCache.get(img.dataset.src);
    const ok = !!got && got.state === 'ok';
    img.hidden = !ok;
    if (ok) img.src = got.url; else img.removeAttribute('src');
    img.parentElement && img.parentElement.classList.toggle('zoomable', ok);
  }
  /* Asks the extension for a local image once, as a reply's image is asked for; `own` for a picture you sent, which
     the extension reads whatever agentTower.chat.replyImages says. */
  function askImage(src, own) {
    if (imageCache.has(src)) return;
    const id = `img${++imageSeq}`;
    imageCache.set(src, { state: 'loading' });
    imageWaiting.set(id, src);
    api.postMessage(own ? { type: 'image', id, src, own: true } : { type: 'image', id, src });
    setTimeout(() => imageLate(id), IMAGE_WAIT_MS);
  }

  /* A click on an image of a reply shows it over the page, as large as the panel allows, as Claude Code Plus does; it
     keeps the data: URL the image has, so the page's policy is unchanged. Esc or a click anywhere but on its buttons
     closes it, as in Claude Code Plus, and the focus goes back to where it was. On a Claude Code or OpenCode page the
     view is Claude Code Plus's: the image alone, on black. On a Codex page, as on Codex's own, it also has, each a
     button that takes the click for itself: Download image (to a file the user picks), - and + with the zoom between
     them (the view opens fitted to the panel), the image's alt text under it, and Previous and Next image when its reply
     has more than one (also the arrow keys). While it is open the page's own keys do nothing, and its Esc does not stop
     the turn. */
  let imageView = null;
  let imageBack = null;
  function ivButton(cls, name, label, run) {
    const b = el('button', `iv-ctl ${cls}`);
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.append(icon(name));
    b.addEventListener('click', (e) => { e.stopPropagation(); run(); });
    return b;
  }
  function buildImageView() {
    const box = el('div');
    box.id = 'imageView';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.hidden = true;
    box.tabIndex = -1;
    box.title = 'Click or press Esc to close';
    const stage = el('div', 'iv-stage');
    const shown = el('img', 'image-view-img');
    stage.append(shown);
    const tools = el('div', 'iv-tools');
    const download = ivButton('iv-download', 'desktop-download', 'Download image', () => saveShownImage());
    tools.append(download);
    const prev = ivButton('iv-prev', 'chevron-left', 'Previous image', () => showImageAt(imageView.at - 1));
    const next = ivButton('iv-next', 'chevron-right', 'Next image', () => showImageAt(imageView.at + 1));
    const foot = el('div', 'iv-foot');
    const caption = el('div', 'iv-caption');
    const alt = el('span', 'iv-alt');
    const count = el('span', 'iv-count');
    caption.append(alt, count);
    const zoom = el('div', 'iv-zoom iv-ctl');
    const out = ivButton('iv-out', 'zoom-out', 'Zoom out image', () => zoomImage(-1));
    const pct = el('span', 'iv-pct');
    pct.title = 'Zoom (0 fits the image to the panel)';
    const inn = ivButton('iv-in', 'zoom-in', 'Zoom in image', () => zoomImage(1));
    zoom.append(out, pct, inn);
    zoom.addEventListener('click', (e) => e.stopPropagation());
    foot.append(caption, zoom);
    box.append(stage, ...(AGENT === 'Codex' ? [tools, prev, next, foot] : []));
    box.addEventListener('click', (e) => { e.stopPropagation(); closeImage(); });
    shown.addEventListener('load', () => paintZoom());
    document.body.append(box);
    imageView = { box, stage, shown, alt, count, pct, prev, next, download, out, inn, list: [], at: 0, scale: 0, fit: 0 };
    if (CM) CM.dressViewer(imageView, closeImage);
  }
  /* Whether a click on a reply's image opens it larger: one drawn smaller than it is, as the Claude Code panel opens it,
     on every agent's page. */
  function opensLarger(img) {
    return !!img.getAttribute('src') && P.imageShrunk(img);
  }
  /* A reply's image that opens larger is reached from the keyboard as the Claude Code panel's image, a link, is: Tab
     stops on it, with the focus ring (chat.css), and Enter or Space opens it (the log's keydown); one that does not
     leaves the Tab order. */
  function zoomKeys(img) {
    const on = !img.hidden && opensLarger(img);
    img.classList.toggle('zoomable', on);
    if (on) { if (img.tabIndex !== 0) img.tabIndex = 0; }
    else if (img.hasAttribute('tabindex')) img.removeAttribute('tabindex');
  }
  /* Judged each time the image is laid out at a new size: once it loads, once a reply drawn off the page goes into the
     log, and when the panel changes width. */
  const zoomSizes = typeof ResizeObserver === 'function' ? new ResizeObserver((seen) => { for (const r of seen) zoomKeys(r.target); }) : null;
  function whenLaidOut(img) {
    if (zoomSizes) zoomSizes.observe(img);
  }
  function openImage(img) {
    if (!imageView) buildImageView();
    imageBack = document.activeElement;
    const md = img.closest('.md');
    const list = md && AGENT === 'Codex' ? [...md.querySelectorAll('img')].filter((x) => x.getAttribute('src') && !x.hidden) : [];
    imageView.list = list.length ? list : [img];
    imageView.box.hidden = false;
    showImageAt(Math.max(0, imageView.list.indexOf(img)));
    imageView.box.focus({ preventScroll: true });
  }
  function showImageAt(i) {
    const list = imageView.list;
    if (!(i >= 0 && i < list.length)) return;
    const img = list[i];
    imageView.at = i;
    imageView.scale = 0;
    imageView.fit = 0;
    imageView.shown.src = img.currentSrc || img.src;
    imageView.shown.alt = img.alt || '';
    imageView.box.setAttribute('aria-label', img.alt || 'Image');
    put(imageView.alt, img.alt || '');
    put(imageView.count, list.length > 1 ? `${i + 1} of ${list.length}` : '');
    imageView.box.classList.toggle('paged', list.length > 1);
    imageView.prev.hidden = list.length < 2;
    imageView.next.hidden = list.length < 2;
    imageView.prev.disabled = i === 0;
    imageView.next.disabled = i === list.length - 1;
    if (CM) CM.paintViewer(imageView, i, list.length);
    paintZoom();
  }
  /* 0 is fitted to the panel; any other scale draws the image at that many times its own size, scrolling past the
     panel's edges. The scale that fits it is kept for the zoom's steps, and - and + are disabled at its first and
     last, as on Codex's own page. */
  function paintZoom() {
    if (!imageView) return;
    const img = imageView.shown;
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const s = imageView.scale;
    img.classList.toggle('zoomed', s > 0);
    img.style.width = s > 0 && w ? `${Math.round(w * s)}px` : '';
    img.style.height = s > 0 && h ? `${Math.round(h * s)}px` : '';
    const now = s > 0 ? s : (w ? img.clientWidth / w : 0);
    if (!(s > 0) && now > 0) imageView.fit = now;
    put(imageView.pct, now > 0 ? `${Math.round(now * 100)}%` : '');
    const levels = P.zoomLevels(imageView.fit);
    imageView.out.disabled = now > 0 && now <= levels[0] + 1e-3;
    imageView.inn.disabled = now > 0 && now >= levels[levels.length - 1] - 1e-3;
  }
  function zoomImage(dir) {
    if (!imageView || !imageView.shown.naturalWidth) return;
    if (dir === 0) imageView.scale = 0;
    else imageView.scale = P.zoomStep(imageView.scale > 0 ? imageView.scale : imageView.shown.clientWidth / imageView.shown.naturalWidth, dir, imageView.fit);
    paintZoom();
  }
  function saveShownImage() {
    const img = imageView && imageView.list[imageView.at];
    const dataUrl = imageView ? imageView.shown.getAttribute('src') || '' : '';
    if (!img || !/^data:image\//i.test(dataUrl)) return;
    api.postMessage({ type: 'saveImage', dataUrl, name: P.imageFileName(img.dataset.src || img.getAttribute('src'), dataUrl) });
  }
  function closeImage() {
    if (!imageView || imageView.box.hidden) return;
    imageView.box.hidden = true;
    imageView.shown.removeAttribute('src');
    imageView.list = [];
    const back = imageBack;
    imageBack = null;
    if (back && back !== document.body && back.isConnected && typeof back.focus === 'function') back.focus({ preventScroll: true });
  }
  window.addEventListener('keydown', (e) => {
    if (!imageView || imageView.box.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeImage(); }
    else if (e.key === 'Tab') { e.preventDefault(); imageView.box.focus({ preventScroll: true }); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); showImageAt(imageView.at + (e.key === 'ArrowLeft' ? -1 : 1)); }
    else if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0') { e.preventDefault(); if (CM && CM.viewerZoomKey()) zoomImage(e.key === '0' ? 0 : e.key === '-' ? -1 : 1); }
    else if (/^[,.123]$/.test(e.key)) e.preventDefault();
  }, true);
  log.addEventListener('mouseover', (e) => {
    const img = e.target && e.target.closest ? e.target.closest('.md img') : null;
    if (img) img.classList.toggle('zoomable', opensLarger(img));
  });
  /* A press on such an image leaves the focus where it is, so that closing the view gives it back there. */
  log.addEventListener('mousedown', (e) => {
    const img = e.target && e.target.closest ? e.target.closest('.md img') : null;
    if (img && e.button === 0 && opensLarger(img)) e.preventDefault();
  });

  function upsert(item) {
    /* A part that could not be drawn is drawn anew when it changes, as the Claude Code panel's new look draws a part
       again once its content does. */
    if (brokenTurns.has(brokenKey(item))) {
      brokenTurns.get(brokenKey(item)).failed.set(item.id, item);
      retryTurn(brokenKey(item));
      return;
    }
    let entry = nodes.get(item.id);
    try {
      if (!entry) {
        entry = create(item);
        entry.drawnSeq = ++entriesDrawn;
        nodes.set(item.id, entry);
        ordered.push(entry);
        if (item.kind === 'user') userEntries.push(entry);
        /* A row of the agent's own or an aside after the reply (a turn's diff, a hook) leaves the reply its figures. */
        else if (item.kind !== 'figures' && item.kind !== 'other' && item.kind !== 'aside') turnLast.set(item.turn, entry);
        if (item.kind !== 'figures') (resetting ? staged : log).appendChild(entry.el);
        if (!resetting) keepQueuedLast();
      }
      fill(entry, item);
    } catch (err) {
      turnBroke(item, err);
      return;
    }
    if (brokenTurns.has(brokenKey(item))) hideTurn(brokenKey(item));
    if (thinking.size) paintThinking(item.at);
  }

  /* ---------- a part that could not be drawn ---------- */

  /* A row that throws while it is drawn is replaced on its own, as the Claude Code panel's new look draws a part it
     could not show: in its place a box with Something went wrong, Couldn't show this part., Show logs and the error,
     until the row changes (upsert); the other rows of its turn are drawn as usual. Kept by the row's key (brokenKey)
     with the item that threw; the hidden row still gets its updates meanwhile. The error also goes to the extension's
     log (tellBroke). */
  const brokenTurns = new Map();
  const brokenKey = (item) => `row:${item ? item.id : ''}`;
  /* The extension writes the error to its log ('partBroke' { kind, what, at }), as the Claude Code panel reports a part
     it could not show: the row's kind, the error's name and message, and the file, line and column of the page's script
     it was thrown at. Once for a row and an error, so that a row that keeps throwing as it streams is told of once. */
  const brokeTold = new Set();
  function tellBroke(item, err) {
    const what = err && typeof err === 'object' ? `${err.name || 'Error'}: ${err.message || ''}` : String(err);
    const told = `${item ? item.id : ''}\n${what}`;
    if (brokeTold.has(told)) return;
    if (brokeTold.size >= 200) brokeTold.clear();
    brokeTold.add(told);
    const stack = err && typeof err.stack === 'string' ? err.stack.split('\n').slice(1).join('\n') : '';
    const at = /([\w.-]+\.js):(\d+):(\d+)/.exec(stack);
    try {
      api.postMessage({ type: 'partBroke', kind: item && typeof item.kind === 'string' ? item.kind : '', what: what.slice(0, 300), at: at ? at[0] : '' });
    } catch (_) { /* not told */ }
  }
  function turnBroke(item, err) {
    const key = brokenKey(item);
    let broken = brokenTurns.get(key);
    if (!broken) {
      try { console.error(err); } catch (_) { /* no console */ }
      tellBroke(item, err);
      /* The row's place in the log (hideTurn), and in it the box. */
      const card = el('div', 'turn-broken');
      card.setAttribute('role', 'alert');
      const box = el('div', 'part-broken');
      /* Where the Claude Code panel links its own troubleshooting page, Show logs opens the log the error went to. */
      const logs = el('a', 'part-broken-logs', 'Show logs');
      logs.setAttribute('href', '#');
      logs.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); api.postMessage({ type: 'showLogs' }); });
      const why = el('p', 'part-broken-why-line');
      why.append(el('code', 'part-broken-why', `Error rendering content: ${(err && err.message) || 'Unknown'}`));
      box.append(icon('error'), el('div', 'part-broken-head', 'Something went wrong'), el('div', 'part-broken-what', "Couldn't show this part."), logs, why);
      card.append(box);
      broken = { card, failed: new Map() };
      brokenTurns.set(key, broken);
    }
    if (item) broken.failed.set(item.id, item);
    hideTurn(key);
  }
  /* The broken row hidden, and its card in its place. As in the Claude Code panel's new look, where a part that could
     not be shown stays in its row: in place of a step of its turn's line (a call, or a reply's remark on the call after
     it) the card is that step, with a red dot; in place of a reply's words it is a box at the column's edge. markLines
     tells the two apart each time it draws the lines (cardRows), since a reply is a remark only once its call has come,
     which is often after its words threw. A reply can throw only when its words are drawn, a frame after the update
     that brought it drew the lines of the turns' steps, so they are drawn again without it. */
  function hideTurn(key) {
    const broken = brokenTurns.get(key);
    const rows = ordered.filter((e) => e.item && brokenKey(e.item) === key);
    for (const e of rows) e.el.classList.add('turn-hidden');
    const first = rows.find((e) => e.el.parentNode);
    if (first) first.el.before(broken.card);
    else if (!broken.card.parentNode) (resetting ? staged : log).appendChild(broken.card);
    if (first) cardRows.set(broken.card, first.el);
    else { cardRows.delete(broken.card); broken.card.classList.remove('tl', 'part-broken-step'); }
    if (!resetting) keepQueuedLast();
    if (!resetting) markLines();
  }
  function retryTurn(key) {
    const broken = brokenTurns.get(key);
    if (!broken) return;
    brokenTurns.delete(key);
    broken.card.remove();
    for (const e of ordered) if (e.item && brokenKey(e.item) === key) e.el.classList.remove('turn-hidden');
    for (const item of broken.failed.values()) redrawRow(item);
    for (const e of ordered) if (e.item && brokenKey(e.item) === key && e.text != null) scheduleRender(e);
  }
  /* A row that threw while it was drawn, drawn anew from `item` in its place among the rows; if it throws again, its
     card goes back in that place with it. */
  function redrawRow(item) {
    const old = nodes.get(item.id);
    let place = null;
    let index = -1;
    let userAt = -1;
    if (old) {
      place = old.el && old.el.parentNode ? { parent: old.el.parentNode, next: old.el.nextSibling } : null;
      index = ordered.indexOf(old);
      userAt = userEntries.indexOf(old);
      if (old.el) old.el.remove();
      nodes.delete(item.id);
      if (index >= 0) ordered.splice(index, 1);
      if (userAt >= 0) userEntries.splice(userAt, 1);
      if (turnLast.get(item.turn) === old) turnLast.delete(item.turn);
      toRender.delete(old);
      plainOpen.delete(old);
      thinking.delete(old);
    }
    upsert(item);
    const now = nodes.get(item.id);
    if (!now || now === old) return;
    if (index >= 0) { ordered.splice(ordered.indexOf(now), 1); ordered.splice(index, 0, now); }
    if (userAt >= 0) { userEntries.splice(userEntries.indexOf(now), 1); userEntries.splice(userAt, 0, now); }
    if (place && now.el.parentNode) place.parent.insertBefore(now.el, place.next);
    if (brokenTurns.has(brokenKey(item))) hideTurn(brokenKey(item));
  }

  /* ---------- links to other conversations ---------- */

  let linksSeen = null;
  function convLink(r, text) {
    if (linksSeen) linksSeen.add(`${r.sourceId}:${r.sessionId}`);
    const a = el('a', 'conv-link', text);
    a.setAttribute('href', '#');
    a.dataset.source = r.sourceId;
    a.dataset.session = r.sessionId;
    let tip = '';
    try { tip = KIT && typeof KIT.mentionTip === 'function' ? KIT.mentionTip(r, hostNow()) : ''; } catch (_) { tip = ''; }
    a.title = tip || r.title || r.sessionId;
    if (KIT && KIT.MENTION_ATTR) a.setAttribute(KIT.MENTION_ATTR, `${r.sourceId}:${r.sessionId}`);
    return a;
  }
  function linkConversations(target) {
    if (!convIx) return;
    if (KIT && typeof KIT.linkMentions === 'function') {
      try { KIT.linkMentions(target, convIx, (r, text) => convLink(r, text)); } catch (_) { /* the reply as written */ }
    }
  }
  function applyConversations(m) {
    const rev = Number(m.rev) || 0;
    const list = Array.isArray(m.list) ? m.list : [];
    const self = m.self && typeof m.self === 'object' ? m.self : {};
    const key = `${rev}\n${self.sessionId || ''}`;
    if (key === convRev) return;
    const selfChanged = convSelf !== (self.sessionId || '');
    convRev = key;
    convSelf = self.sessionId || '';
    const titleOf = (t) => (KIT && typeof KIT.withoutMarks === 'function' ? KIT.withoutMarks(t) : String(t || '')).replace(/\s+/g, ' ').trim();
    const change = P.conversationChanges(convList, list, titleOf);
    convList = list;
    colorBy = new Map();
    titleBy = new Map();
    for (const c of list) {
      const k = c && typeof c.sessionId === 'string' ? `${c.sourceId}:${c.sessionId.toLowerCase()}` : '';
      if (k && !colorBy.has(k)) colorBy.set(k, c.color);
      if (k && !titleBy.has(k) && titleOf(c.title)) titleBy.set(k, titleOf(c.title));
    }
    /* This conversation is left out by its id alone: the list may name it under another form of this window's source id
       (src/host/conversation-links.js compares them loosely), and a session id names one conversation. */
    convIx = KIT && typeof KIT.mentionIndex === 'function' && list.length ? KIT.mentionIndex(list, { sessionId: self.sessionId, title: head ? head.title : '' }) : null;
    if (convIx && !convIx.size) convIx = null;
    /* Past a few dozen changes, as when the list first arrives, every reply is drawn again. */
    const all = selfChanged || change.keys.size > 40;
    for (const e of ordered) {
      if (!e.item || (e.item.kind !== 'text' && e.item.kind !== 'reasoning') || !e.text) continue;
      if (all || P.touchedBy(e.text, e.links, change)) scheduleRender(e);
    }
    paintSenders();
  }

  /* ---------- the rail, the list of your messages and the subagent filter ---------- */

  function keep(patch) {
    const st = api.getState() || {};
    api.setState(window.ViewState ? window.ViewState.put(st, document.body.dataset.conversation || '', patch, AGENT) : { ...st, ...patch });
  }
  /* Whether rows carry Focus view's focus-out mark, and the ids of the rows it hides (P.focusHidden). */
  let focusMarked = false;
  let focusOut = null;
  /* The turns whose rows a click on their Focus view line showed, and the lines (media/focus-view.js rows()). */
  const focusOpen = new Set();
  const FV = window.FocusView || null;
  const focusLineOf = FV ? FV.rows({
    doc: document, entry: (id) => nodes.get(id), isOpen: (turn) => focusOpen.has(turn),
    toggle: (turn) => {
      if (focusOpen.has(turn)) focusOpen.delete(turn); else focusOpen.add(turn);
      renderSide();
      paintFocus();
    },
    post: (m) => api.postMessage(m),
    declined: (it) => { const o = P.outcomeOf(AGENT, it); return !!o && o.label === 'Declined'; },
    exitCode: (it) => O.failedCode(it.display) != null || P.exitCode(it.name, it.result) != null,
    thinking: (turn) => focusThinkingTurn() === turn,
    goOn: () => focusGoOn(),
    refused: () => bgRefused(),
  }) : { place() {}, paint() {}, paintAll() {}, answer() {}, clear() {} };
  /* The turn whose model thinks now between its calls, for Focus view's "Thinking…": the turn in progress while its last
     row is a thought, or while Claude Code estimates the tokens of one it does not show; null for none. */
  function focusThinkingTurn() {
    if (!head || head.status === 'idle' || head.status === 'waiting') return null;
    for (let i = ordered.length - 1; i >= 0; i--) {
      const it = ordered[i].item;
      if (!it || it.subagent || it.turn == null) continue;
      return it.kind === 'reasoning' || Number.isInteger(head.thinkingTokens) ? it.turn : null;
    }
    return null;
  }
  /* The rows of the calls whose command or agent still runs in the background (head.background), which Focus view says
     were started. */
  const focusGoOn = () => new Set(((head && head.background) || []).map((b) => b && b.itemId).filter(Boolean));
  /* Focus view's rows read again once what the turn in progress does changes: who thinks, and what still runs in the
     background. */
  let focusLiveKey = '';
  function paintFocusLive() {
    if (!view.focus) { focusLiveKey = ''; return; }
    const key = JSON.stringify([focusThinkingTurn(), [...focusGoOn()].sort()]);
    if (key === focusLiveKey) return;
    focusLiveKey = key;
    focusLineOf.paintAll();
  }
  /* The host's answer to Focus view's Run in background (src/ui/chat-panel.js), which its row says beside the button. */
  window.addEventListener('message', (e) => {
    const m = e && e.data;
    if (m && m.type === 'runInBackground' && m.toolId) focusLineOf.answer(m.toolId, m.outcome);
  });
  /* A row drawn again keeps Focus view's mark, which its drawing may have taken off with its class names; a call or a
     thought, which Focus view always hides, has it from its first drawing on. */
  function markFocusOut(e) {
    if (!focusMarked || !e.item) return;
    const hides = e.item.kind === 'tool' || e.item.kind === 'reasoning' || (!!focusOut && focusOut.has(e.item.id));
    const out = hides && !focusOpen.has(e.item.turn);
    if (out !== e.el.classList.contains('focus-out')) e.el.classList.toggle('focus-out', out);
  }
  function scheduleSide() {
    if (sideFrame) return;
    /* Not while a reset's rows are made a slice at a time: it walks every row so far, and the reset asks again once
       the last is made (makeRows). */
    sideFrame = requestAnimationFrame(() => { sideFrame = 0; if (!makingRows) renderSide(); });
  }
  /* The date line goes where the day changes, the date between two lines, as the Claude Code panel's new look draws it:
     on the first message of each day but the conversation's first message. */
  function markDays(entries) {
    let last = '';
    for (const e of entries) {
      if (!e.item || e.item.kind !== 'user' || !e.item.at) continue;
      const day = dayOf(e.item.at);
      if (day !== last && last) {
        if (!e.day) {
          e.day = el('div', 'day-line');
          e.dayLabel = el('span', 'day-label');
          e.day.append(el('span', 'day-wave'), e.dayLabel, el('span', 'day-wave'));
        }
        if (e.dayLabel.textContent !== day) e.dayLabel.textContent = day;
        if (e.day.parentElement !== e.el) e.el.prepend(e.day);
      } else if (e.day) {
        e.day.remove();
        e.day = null;
      }
      last = day;
    }
  }
  function renderSide() {
    const entries = ordered;
    markDays(entries);
    /* Your messages and the compactions, a Codex conversation's as rules timed to the minute, as Claude Code Plus lists
       them. A page with no Bookmarks panel, a Codex one in the sidebar, lists its bookmarked replies here too. */
    const rows = C.outlineRows(entries.map((e) => e.item).filter(Boolean), MP ? null : marked,
      AGENT === 'Codex' ? { rules: true, clock: (ms) => (KIT ? KIT.stamp(ms, false) : stamp(ms)) } : undefined);
    const users = rows.filter((r) => r.kind === 'user').length;
    rail.hidden = !users;
    navBtn.hidden = !rows.length;
    navBtn.setAttribute('aria-pressed', outlineOpen ? 'true' : 'false');
    if (MP) MP.paint();
    if (AGENT !== 'Codex') navBtn.title = outlineOpen ? 'Hide the list of your messages' : 'Show a list of your messages';
    outlineEl.hidden = !(outlineOpen && rows.length);
    /* While the list is open, the buttons on your messages move to their left end, out from under it. */
    document.body.classList.toggle('outline-open', !outlineEl.hidden);
    /* The list is filled only while it is open. */
    if (outlineOpen) fillOutline(rows);
    paintSubFilter(entries);
    /* The rows are marked only while Focus view is on, and cleared once when it goes off. A subagent's entry in the
       filter shows that subagent's rows alone, as the Claude Code panel's filter does with Focus view on: no turn's
       line of the main conversation's calls, and none of the subagent's rows folded into one. */
    const focusing = view.focus && (subView === 'all' || subView === 'main');
    if (view.focus || focusMarked) {
      const out = focusing ? P.focusHidden(entries.map((e) => e.item)) : null;
      focusOut = out;
      placeFocusLines(out);
      for (const e of entries) if (e.item) e.el.classList.toggle('focus-out', !!out && out.has(e.item.id) && !focusOpen.has(e.item.turn));
      focusMarked = focusing;
    }
    if (CX) CX.paintTimeline();
    schedulePin();
    if (CT) CT.paintTimeline();
    /* After a Codex page's parts, which put rows away (cx-unshown, cx-in-banner) that the line passes over. */
    markLines();
  }
  /* Focus view's line for each turn whose calls it hides (P.focusLines), by turn: in front of the first row it hides,
     where the Claude Code panel puts the row of a turn's folded calls, with Run in background under it while a call
     that can move there runs. A click on it shows that turn's rows under it, ended by a Collapse row, and another
     folds them again; the turns opened so far are forgotten when Focus view goes off. */
  function placeFocusLines(out) {
    const lines = out ? P.focusLines(ordered.map((e) => e.item), out) : new Map();
    if (!out) focusOpen.clear();
    focusLineOf.place(lines);
  }
  function fillOutline(rows) {
    const q = outlineFilter.value.trim().toLowerCase();
    const shown = q ? rows.filter((r) => {
      const full = r.kind === 'user' || r.kind === 'bookmark' ? (nodes.get(r.id) && nodes.get(r.id).item.text) || r.label : r.label;
      return String(full).toLowerCase().includes(q);
    }) : rows;
    outlineList.replaceChildren(...shown.map((r) => {
      const row = el('button', `outline-row outline-${r.kind}`);
      row.type = 'button';
      row.dataset.item = r.id;
      if (r.kind === 'user') {
        const text = el('span', 'outline-text', r.label);
        if (r.supervisor) text.prepend(compass(), ' ');
        if (r.sender) text.prepend(el('span', 'outline-from', `${r.sender}: `));
        row.append(el('span', 'outline-n', r.at ? stamp(r.at) : `${r.n}`), text);
      } else if (r.kind === 'bookmark') {
        row.append(el('span', 'outline-n', r.at ? stamp(r.at) : ''), icon('bookmark'), el('span', 'outline-text', r.label));
      } else if (r.kind === 'rule') {
        /* A line across the list with the words between its two halves; a click goes to the message after it. */
        row.dataset.target = r.target || '';
        row.append(el('span', 'outline-line'), el('span', 'outline-text', r.label), el('span', 'outline-line'));
      } else row.append(el('span', 'outline-text', r.label));
      const said = `${r.kind === 'bookmark' ? 'Bookmarked reply: ' : ''}${r.kind === 'user' ? (nodes.get(r.id) && nodes.get(r.id).item.text) || r.label : r.label}`;
      /* A rule's words already carry its time. */
      if (AGENT === 'Codex' && r.kind === 'rule') row._tip = C.railRowTip('', r.label);
      else if (AGENT === 'Codex') row._tip = C.railRowTip(r.at ? stamp(r.at) : '', said);
      else row.title = r.kind === 'rule' ? r.label : `${r.at ? `${stamp(r.at)}  ` : ''}${said}`;
      return row;
    }));
    if (!shown.length && rows.length) outlineList.appendChild(el('div', 'outline-none', 'No message matches'));
  }

  /* ---------- Focus view and the pinned prompt ---------- */

  const focusBtn = el('button', 'tool-btn toggle');
  focusBtn.id = 'focusBtn';
  focusBtn.type = 'button';
  focusBtn.hidden = true;
  /* A line with two arrows: pointing at it in Focus view, pointing away when the whole log shows. */
  const foldGlyph = (folded) => {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '15');
    svg.setAttribute('height', '15');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', folded ? 'fold-in' : 'fold-out');
    const arrows = folded ? ['M5 3.2l3 2.7 3-2.7', 'M5 12.8l3-2.7 3 2.7'] : ['M5 5.8l3-2.7 3 2.7', 'M5 10.2l3 2.7 3-2.7'];
    for (const d of ['M2 8h12', ...arrows]) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.5');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.append(path);
    }
    return svg;
  };
  focusBtn.append(foldGlyph(true), foldGlyph(false));
  infoBtn.after(focusBtn);
  /* The conversations of this folder, from the host's /history, as the Claude Code panel has a history button; shown
     while the host offers that command. */
  const historyBtn = el('button', 'tool-btn');
  historyBtn.id = 'historyBtn';
  historyBtn.type = 'button';
  historyBtn.hidden = true;
  historyBtn.title = 'Open another conversation of this folder';
  historyBtn.setAttribute('aria-label', historyBtn.title);
  historyBtn.append(icon('history'));
  infoBtn.before(historyBtn);
  historyBtn.addEventListener('click', () => api.postMessage({ type: 'pageCommand', name: 'history' }));
  /* The header's buttons: Bookmarks opens the Bookmarks panel (MP), the history button the folder's other conversations
     under the header, its right edge at the buttons', and New conversation runs /new. Without the history list's script
     the host's /history opens it. A header in the sidebar has Bookmarks alone, the view's title bar the other two. */
  if (headHistory) {
    headHistory.addEventListener('click', () => {
      const H = window.ChatHistory;
      if (!H) { api.postMessage({ type: 'pageCommand', name: 'history' }); return; }
      if (H.isOpen()) { H.close(); return; }
      const acts = headHistory.parentElement.getBoundingClientRect();
      H.open('top', { top: Math.round(pageHead.getBoundingClientRect().bottom + 4), right: Math.max(8, Math.round(window.innerWidth - acts.right)) });
    });
    $('headNew').addEventListener('click', () => api.postMessage({ type: 'pageCommand', name: 'new' }));
  }
  /* The conversation's title in the header, cut short with an ellipsis where it does not fit, whole in its hover; none
     before the conversation has one. */
  /* A Claude Code or OpenCode conversation's title is a button that renames it (claude-page-head.js), through the
     page's /rename, which the host runs with the agent's own rename. */
  const PH = pageHead && window.ClaudePageHead ? window.ClaudePageHead.create({ head: pageHead, rename: (title) => api.postMessage({ type: 'pageCommand', name: 'rename', text: title }) }) : null;
  function paintPageHead() {
    if (PH) { PH.paint((head && head.title) || ''); return; }
    if (!headTitle) return;
    const t = (head && head.title) || '';
    if (headTitle.textContent !== t) { headTitle.textContent = t; headTitle.title = t; }
  }
  /* With Focus view on and tool calls opened from its lines, the button's arrows point away, as with Focus view off, and
     a click folds those calls again with Focus view staying on, as Claude Code Plus's button does. Its name and hover
     are Claude Code Plus's words: what is on screen, then what a click does (media/focus-view.js buttonLabel). */
  function paintFocus() {
    document.body.classList.toggle('focus-view', view.focus);
    focusBtn.hidden = !view.toggle;
    const opened = view.focus && focusOpen.size > 0;
    focusBtn.setAttribute('aria-pressed', view.focus ? 'true' : 'false');
    focusBtn.classList.toggle('opened', opened);
    const label = FV ? FV.buttonLabel(view.focus, opened) : 'Focus view';
    if (focusBtn.title !== label) { focusBtn.title = label; focusBtn.setAttribute('aria-label', label); }
  }
  /* Focus view on or off, as the button under the box turns it, the calls opened in it folded again. */
  function setFocusView(on) {
    focusOpen.clear();
    if (view.focus === on) { renderSide(); paintFocus(); return; }
    view = { ...view, focus: on };
    paintFocus();
    renderSide();
    renderStatus();
    api.postMessage({ type: 'setFocusView', on: view.focus });
  }
  focusBtn.addEventListener('click', () => {
    if (view.focus && focusOpen.size) {
      focusOpen.clear();
      renderSide();
      paintFocus();
      return;
    }
    view = { ...view, focus: !view.focus };
    paintFocus();
    renderSide();
    renderStatus();
    api.postMessage({ type: 'setFocusView', on: view.focus });
  });

  /* Your message whose reply is being read, pinned over the top of the log; a click goes back to it. */
  const pinEl = el('div', 'pinned');
  pinEl.id = 'pinned';
  pinEl.hidden = true;
  pinEl.tabIndex = 0;
  pinEl.setAttribute('role', 'button');
  pinEl.title = 'Go to this message';
  const pinTime = el('span', 'time');
  const pinText = el('span', 'pinned-text');
  /* The pin shows two lines of the message, as the Claude Code panel's does; its arrow opens it to the fold's lines. */
  const pinMore = el('button', 'pin-more');
  pinMore.type = 'button';
  pinMore.hidden = true;
  pinMore.append(icon('chevron-down'));
  let pinOpen = false;
  pinEl.append(pinTime, pinText, pinMore);
  pinMore.addEventListener('click', (e) => {
    e.stopPropagation();
    pinOpen = !pinOpen;
    updatePin();
  });
  pinMore.addEventListener('keydown', (e) => e.stopPropagation());
  log.after(pinEl);
  let pinFrame = 0;
  let pinnedId = '';
  const PIN_TURN_ROOM = 24;
  function schedulePin() {
    if (pinFrame) return;
    pinFrame = requestAnimationFrame(() => { pinFrame = 0; updatePin(); });
  }
  function updatePin() {
    const users = view.pin ? userEntries : [];
    const top = log.getBoundingClientRect().top;
    const shownAt = (k) => users[k].el.getClientRects().length > 0;
    /* Message k's turn ends at the bottom of the last visible row before the next visible message, less its bottom
       padding, through which the line down the reply runs on below the text. */
    const endOf = (k) => {
      let j = k + 1;
      while (j < users.length && !shownAt(j)) j++;
      const stop = j < users.length ? users[j].el : null;
      let last = null;
      for (let n = users[k].el.nextElementSibling; n && n !== stop; n = n.nextElementSibling) if (n.getClientRects().length) last = n;
      if (!last) return undefined;
      return last.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(last).paddingBottom) || 0) - top;
    };
    const rects = {
      length: users.length,
      at: (k) => {
        if (!shownAt(k)) return null;
        const r = (users[k].box || users[k].el).getBoundingClientRect();
        return { top: r.top - top, bottom: r.bottom - top, head: users[k].el.getBoundingClientRect().top - top };
      },
      end: endOf,
    };
    /* Each scroll step measures the pin again, so what it shows already is not written again: a write before the
       measure would have the browser lay the pin out again each frame. */
    const fill = (e) => {
      const at = stamp(e.item.at);
      if (pinTime.textContent !== at) pinTime.textContent = at;
      if (pinText.textContent !== e.item.text) pinText.textContent = e.item.text;
      /* A Claude Code or OpenCode page writes the time in the words' first line, which wrap under it (chat.css). */
      if (pinText.dataset.time !== at) pinText.dataset.time = at;
      pinEl.classList.toggle('open', pinOpen && e.item.id === pinnedId);
      pinEl.classList.toggle('supervisor', !!e.item.supervisor);
      pinEl.classList.toggle('peer', !!e.item.sender);
      if (e.item.sender) markSender(pinEl, e.item.sender);
      else { pinEl.classList.remove('peer-sup'); delete pinEl.dataset.peerColor; }
    };
    /* On a Codex page, the room the pin needs: its height with the message it would show (one line or two, so measured
       with that text in it), its 8px from the top, and a line of that message's turn below it; with less, only the
       line down the reply would show under the pin, as if the message had no reply. On a Claude Code or OpenCode page,
       the pin's own height, to the fraction of a pixel, which pinPlace() keeps clear of the next message
       (claude-pin-place.css gives the room). */
    const codex = AGENT === 'Codex';
    const height = (k) => {
      fill(users[k]);
      pinEl.hidden = false;
      return codex ? pinEl.offsetHeight + 8 + PIN_TURN_ROOM : pinEl.getBoundingClientRect().height;
    };
    let place = null;
    let pinTop = 0;
    if (codex) {
      const i = P.pinIndex(rects, height);
      if (i >= 0) place = { index: i, up: 0 };
    } else {
      const css = getComputedStyle(pinEl);
      pinTop = parseFloat(css.top) || 0;
      place = P.pinPlace(rects, height, pinTop, parseFloat(css.getPropertyValue('--pin-below')) || 0);
    }
    if (!place) { pinEl.hidden = true; pinnedId = ''; pinOpen = false; return; }
    const e = users[place.index];
    if (pinnedId !== e.item.id) pinOpen = false;
    pinnedId = e.item.id;
    fill(e);
    if (pinEl.dataset.item !== e.item.id) pinEl.dataset.item = e.item.id;
    pinEl.hidden = false;
    /* Pushed up by the next message, the pin is cut off at the top of the log, as the log cuts off its rows. */
    const up = Math.round(place.up * 100) / 100;
    const shift = up > 0 ? `translateY(${-up}px)` : '';
    if (pinEl.style.transform !== shift) {
      pinEl.style.transform = shift;
      pinEl.style.clipPath = shift ? `inset(${Math.round((up - pinTop) * 100) / 100}px -40px -40px)` : '';
    }
    /* The arrow shows only for a message longer than its two lines. */
    pinMore.hidden = !pinOpen && pinText.scrollHeight <= pinText.clientHeight + 1;
    pinMore.title = pinOpen ? 'Show two lines' : 'Show more of the message';
    pinMore.setAttribute('aria-expanded', pinOpen ? 'true' : 'false');
  }
  log.addEventListener('scroll', schedulePin, { passive: true });
  pinEl.addEventListener('click', () => jumpTo(nodes.get(pinnedId)));
  pinEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); jumpTo(nodes.get(pinnedId)); } });
  /* Scrolls the log, and only the log, so that `el` is at its top (`at` px below it, 8 by default) or, with `center`,
     in the middle of the part above the bottom bar: scrollIntoView would also scroll the page by the few pixels it is
     taller than its frame. */
  function scrollLogTo(el, center, at = 8) {
    const l = log.getBoundingClientRect(), r = el.getBoundingClientRect();
    log.scrollTop += center ? (r.top + r.height / 2) - (l.top + (l.height - bottom.offsetHeight) / 2) : r.top - l.top - at;
  }
  /* A row still staged is moved into the log with the staged rows after it: in a long conversation that is
     still being drawn, a jump to a late row does not wait for all of it. The row then starts the log, below its top
     padding and the row's margin, so the log is not scrolled to 0, where the scroll listener moves in every row still
     staged. */
  function jumpTo(entry) {
    if (!entry) return;
    if (staged.contains(entry.el)) {
      let row = entry.el;
      while (row.parentNode !== staged) row = row.parentNode;
      showStaged(undefined, row);
    }
    /* On a Claude Code or OpenCode page your message lands where the pin would show it, as the Claude Code panel's
       Previous Prompt leaves a message at the top of its turn, so that it is not pinned over itself. */
    const at = AGENT !== 'Codex' && entry.item && entry.item.kind === 'user' ? parseFloat(getComputedStyle(pinEl).top) || 8 : 8;
    scrollLogTo(entry.el, false, at);
    holdAt(entry.el, at);
    entry.el.classList.add('flash');
    setTimeout(() => entry.el.classList.remove('flash'), 1200);
  }
  /* A jump keeps its row where it put it for about a second, as Codex Plus and Claude Code Plus keep theirs: rows put
     back from the staging, drawn again or grown while the view moves can push it away. Every LAND_MS the row's place in
     the log is compared with where the jump left it, and the jump is made again while it is more than LAND_SLACK off,
     until it has stayed twice in a row or LAND_TRIES have passed. A wheel, a touch or a key of the user's ends the hold;
     the keys from the next tick on, since a jump made with a key starts while that key's event is still going. */
  const LAND_MS = 80, LAND_TRIES = 14, LAND_SLACK = 6;
  let landing = null;
  function holdAt(el, at) {
    if (landing) landing();
    const placeOf = () => el.getBoundingClientRect().top - log.getBoundingClientRect().top;
    const want = placeOf();
    let tries = 0, still = 0, timer = 0, arm = 0;
    const stop = () => {
      clearTimeout(timer); clearTimeout(arm);
      log.removeEventListener('wheel', stop); log.removeEventListener('touchstart', stop);
      document.removeEventListener('keydown', stop, true);
      if (landing === stop) landing = null;
    };
    const tick = () => {
      if (landing !== stop) return;
      if (!el.isConnected || ++tries > LAND_TRIES) { stop(); return; }
      if (Math.abs(placeOf() - want) <= LAND_SLACK) { if (++still >= 2) { stop(); return; } } else { still = 0; scrollLogTo(el, false, at); }
      timer = setTimeout(tick, LAND_MS);
    };
    landing = stop;
    log.addEventListener('wheel', stop, { passive: true });
    log.addEventListener('touchstart', stop, { passive: true });
    arm = setTimeout(() => { if (landing === stop) document.addEventListener('keydown', stop, true); }, 0);
    timer = setTimeout(tick, LAND_MS);
  }
  /* The keyboard's focus in the message box, as Focus the Message Box asks. VS Code gives the page the focus only after
     it has brought the tab forward, and a page that has not got it yet cannot take it: then the box takes it once the
     page has it, if that comes within BOX_FOCUS_MS and nothing on the page has the focus by then. */
  const BOX_FOCUS_MS = 3000;
  let boxFocusUntil = 0;
  function focusBox() {
    input.focus();
    boxFocusUntil = document.hasFocus() && document.activeElement === input ? 0 : performance.now() + BOX_FOCUS_MS;
  }
  window.addEventListener('focus', () => {
    const due = boxFocusUntil && performance.now() <= boxFocusUntil;
    boxFocusUntil = 0;
    const at = document.activeElement;
    if (due && (!at || at === document.body || at === document.documentElement)) input.focus();
  });
  /* Where the focus goes once the page has it back with nothing on the page holding it, as the agent's own panel puts
     it. VS Code takes the focus out of the page when it gives it to another part of the window, and gives the page
     the focus back with nothing on it focused. Claude Code's panel then puts it back on the card of the request that
     waits when the focus was last on that card (its answers, its command, the menu of places opened from it) rather
     than in the message box: on the card's box of words to deny with when the focus was last there and it holds words,
     or while the card has the box lit, which an empty one left for outside the card is not (RC.litOnLeaving), else on
     the answer the focus was last on, else on the one the card lights; on a question's card, on what the focus
     was last on there. Otherwise it puts it in the message box. Codex's panel puts it in the message box while nothing
     waits and leaves nothing focused while a request waits, its approval taking the box's place; this page keeps the
     box under the request, and gives it the focus back when the focus was last in it, as Claude Code's panel does. A
     press on the page that brought the focus back leaves it where the press put it on Codex's page. Nothing moves
     while a dialog of the page's is open, which keeps its own focus.
     The log is the panels' list of messages: a region named for the session (Conversation on Codex's page) that a
     click on its empty room, or Tab once the conversation has a row (paintLogStop), gives the focus to, with no ring
     (chat.css). A press on it that brings the focus back counts as nothing focused on a Claude Code or OpenCode page,
     as on Claude Code's panel, and keeps it there on Codex's, as on Codex's panel. A press on words selected in the
     log keeps the focus where the press put it, and so keeps the words selected. Nor does anything move once the right button has gone down or a menu has been asked for since the page lost the
     focus: VS Code opens its menu for the page over it, and taking the focus from there would shut that menu and drop
     the words selected for it. Once the menu is gone, VS Code gives the page the focus back, which goes as above. */
  log.tabIndex = 0;
  log.setAttribute('role', 'region');
  log.setAttribute('aria-label', AGENT === 'Codex' ? 'Conversation' : `${AGENT} session`);
  paintLogStop();
  const lastFocus = { place: '', el: null };
  let pressedAt = -1, menuAt = -1, leftAt = 0;
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (t === input) { lastFocus.place = 'box'; lastFocus.el = null; return; }
    if (t && typeof t.closest === 'function' && t.closest('.cc-place-cover')) { lastFocus.place = 'card'; lastFocus.el = null; return; }
    if (waitingAsk(t)) { lastFocus.place = 'card'; lastFocus.el = t; }
  });
  window.addEventListener('pointerdown', (e) => { pressedAt = performance.now(); if (e.button === 2) menuAt = pressedAt; }, true);
  window.addEventListener('contextmenu', () => { menuAt = performance.now(); }, true);
  window.addEventListener('blur', () => { leftAt = performance.now(); });
  window.addEventListener('focus', () => { setTimeout(focusBack, 0); });
  /* The request still waiting whose card holds `at`, or with no `at` the first one waiting: a permission request, a
     question or a dialog not yet answered. */
  function waitingAsk(at) {
    for (const e of nodes.values()) {
      if (at && !(e.el && e.el.contains(at))) continue;
      if (e.item && (e.item.kind === 'permission' || e.item.kind === 'question' || e.item.kind === 'dialog' || e.approvalCard)
        && !e.item.decision && !e.sent && !e.el.hidden) return e;
    }
    return null;
  }
  /* Whether `x` is on the page, shown and enabled, so that it can take the focus; `canFocusIn`, whether dialog `d` is shown. */
  const canFocus = (x) => !!x && x.isConnected && !x.hidden && !x.disabled && x.getClientRects().length > 0;
  const canFocusIn = (d) => !d.hidden && d.getClientRects().length > 0;
  /* Whether words in the log are selected: a selection of some length that starts or ends there. */
  const selectedInLog = () => {
    const s = document.getSelection();
    return !!s && s.type === 'Range' && (log.contains(s.anchorNode) || log.contains(s.focusNode));
  };
  function focusBack() {
    if (!document.hasFocus() || menuAt > leftAt) return;
    const at = document.activeElement;
    const pressed = pressedAt > leftAt;
    if (at && at !== document.body && at !== document.documentElement && !(at === log && pressed && AGENT !== 'Codex' && !selectedInLog())) return;
    if ([...document.querySelectorAll('[aria-modal="true"]')].some(canFocusIn)) return;
    const waiting = waitingAsk();
    if (AGENT === 'Codex') {
      if ((!waiting || lastFocus.place === 'box') && !pressed && canFocus(input)) input.focus();
      return;
    }
    const entry = waiting && lastFocus.place === 'card' ? (lastFocus.el && waitingAsk(lastFocus.el)) || waiting : null;
    if (entry && !entry.el.classList.contains('folded')) {
      const last = lastFocus.el;
      if (entry.decide) {
        const deny = entry.denyBox;
        /* The box of words is where the focus goes back to while Claude Code's card has it lit (paintLit). */
        const boxLit = !!RC && entry.lit === RC.REASON;
        if ((boxLit || last === deny) && canFocus(deny) && (boxLit || String(deny.value || '').trim())) { deny.focus(); return; }
        const shown = entry.decide.filter(canFocus);
        const lit = shown.includes(last) ? last : (RC && NEW_LOOK && !entry.approvalCard && !entry.choiceKey ? RC.highlighted(entry.decide) : null)
          || shown.find((b) => b.classList.contains('primary')) || shown[0];
        if (canFocus(lit)) { lit.focus(); return; }
      } else if (canFocus(last)) { last.focus(); return; }
      return;
    }
    if (canFocus(input)) input.focus();
  }
  /* A key that types a character, pressed with the focus on the log or nowhere while no request waits, types it in the
     message box, as on Claude Code's panel: not a digit or a space, nor one held with Ctrl, Alt or Cmd, nor one a
     handler before took (the , and . that step between your messages). Codex's panel leaves the focus where it is. */
  window.addEventListener('keydown', (e) => {
    if (AGENT === 'Codex' || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (typeof e.key !== 'string' || [...e.key].length !== 1 || /^[\s\d]$/.test(e.key)) return;
    const at = document.activeElement;
    if (at && at !== log && at !== document.body && at !== document.documentElement) return;
    if (waitingAsk() || [...document.querySelectorAll('[aria-modal="true"]')].some(canFocusIn) || !canFocus(input)) return;
    input.focus({ preventScroll: true });
  });
  /* The user's message before (`dir` -1) or after (1) the one at the top of the log; before the first is the first,
     and after the last is the last, as both Plus extensions' , and . and rail arrows stop there, or the end when
     `toEnd`, as Claude Code's Next Prompt command scrolls there. The staged rows all come before those in the log, so
     only a step back from the log's first message goes to one of them: the last of your messages that is still
     staged. */
  function stepTo(dir, toEnd) {
    const top = log.getBoundingClientRect().top;
    /* A subagent's entry in the filter hides your messages too (sub-out). */
    const users = [...nodes.values()].filter((e) => !e.el.classList.contains('sub-out'))
      .filter((e) => e.item && e.item.kind === 'user' && !e.el.hidden && !staged.contains(e.el));
    const off = (e) => e.el.getBoundingClientRect().top - top - 8;
    const target = dir < 0 ? users.filter((e) => off(e) < -4).pop() || lastStagedUser() || users[0]
      : users.find((e) => off(e) > 4) || (toEnd ? null : users[users.length - 1]);
    if (target) jumpTo(target);
    else scrollEnd();
  }
  function lastStagedUser() {
    for (let row = staged.lastChild; row; row = row.previousElementSibling) {
      const e = nodes.get(row.dataset.id);
      if (e && e.item && e.item.kind === 'user' && !e.el.hidden && !e.el.classList.contains('sub-out')) return e;
    }
    return null;
  }
  /* The list of your messages and bookmarks, opened and closed by the rail's handle. */
  function toggleOutline() { outlineOpen = !outlineOpen; keep({ outline: outlineOpen }); renderSide(); if (outlineOpen) outlineFilter.focus(); }
  navBtn.addEventListener('click', toggleOutline);
  function closeOutline() {
    if (!outlineOpen) return;
    outlineOpen = false;
    keep({ outline: false });
    renderSide();
  }
  $('railTop').addEventListener('click', () => { showStaged(); log.scrollTop = 0; });
  $('railBottom').addEventListener('click', () => { scrollEnd(); stick = true; });
  $('railPrev').addEventListener('click', () => stepTo(-1));
  $('railNext').addEventListener('click', () => stepTo(1));
  /* On Codex's page the rail's buttons and the rows of its list are described in a box the page draws, as Codex Plus
     does: each button in its words, after a moment; a row at once, with its message's time and first RAIL_TIP_CHARS
     characters, left of the list at the row's height, or over the list under the row where the page has no room on
     the list's left. */
  if (AGENT === 'Codex') {
    let tipBox = null, tipTimer = 0;
    const hideTip = () => { clearTimeout(tipTimer); if (tipBox) { tipBox.remove(); tipBox = null; } };
    const showTip = (target, lines, placeAt) => {
      hideTip();
      if (!target.isConnected) return;
      tipBox = el('div', 'cx-tip rail-tip');
      tipBox.setAttribute('role', 'tooltip');
      for (const [cls, text] of lines) if (text) tipBox.appendChild(el('div', cls, text));
      document.body.appendChild(tipBox);
      const b = tipBox.getBoundingClientRect();
      const at = placeAt(target.getBoundingClientRect(), b);
      tipBox.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - b.width - 8))}px`;
      tipBox.style.top = `${Math.max(8, Math.min(at.top, window.innerHeight - b.height - 8))}px`;
    };
    const besideRail = (r, b) => ({ left: r.left - b.width - 6, top: r.top + (r.height - b.height) / 2 });
    for (const id of ['railTop', 'railPrev', 'navBtn', 'railNext', 'railBottom']) {
      const b = $(id);
      b.removeAttribute('title');
      b.setAttribute('aria-label', C.CODEX_RAIL_WORDS[id]);
      b.addEventListener('mouseenter', () => { clearTimeout(tipTimer); tipTimer = setTimeout(() => showTip(b, [['cx-tip-main', C.CODEX_RAIL_WORDS[id]]], besideRail), 300); });
      b.addEventListener('mouseleave', hideTip);
      b.addEventListener('mousedown', hideTip);
    }
    outlineList.addEventListener('mouseover', (e) => {
      const row = e.target.closest && e.target.closest('.outline-row');
      if (!row || !row._tip || (tipBox && tipBox._for === row)) return;
      showTip(row, row._tip, (r, b) => {
        const list = outlineEl.getBoundingClientRect();
        return list.left - b.width - 4 >= 8 ? { left: list.left - b.width - 4, top: r.top } : { left: list.left + 4, top: r.bottom + 2 };
      });
      if (tipBox) tipBox._for = row;
    });
    outlineList.addEventListener('mouseleave', hideTip);
    outlineList.addEventListener('scroll', hideTip);
  }
  outlineFilter.addEventListener('input', () => renderSide());
  /* The subagent filter. Its pill shows once the log has a subagent and names what it shows; its menu has All, Main
     and one entry per subagent with the dot of its card. The rows a subagent's entry leaves out carry sub-out, set as
     each row is drawn and on every row when the choice changes; Main goes by the rows' sub-hide and sub-fold. */
  let subViews = [];
  let subOut = false;
  let subIndex = 0;
  /* The pill's hover and name, whatever it shows, in the words of the Claude Code panel's own filter. */
  const SUB_FILTER_NAME = 'Whose messages to show: the main conversation, or one of the subagents it ran';
  function markSubOut(e) {
    if (!e.item) return;
    const out = subView !== 'all' && subView !== 'main' && !C.subagentShown(e.item, subView);
    if (out !== e.el.classList.contains('sub-out')) e.el.classList.toggle('sub-out', out);
    /* The rows a row keeps outside it go with it: a turn's figures row and the Interrupted row after the turn's last
       row (paintInterrupted), which belong to the main conversation. */
    for (const x of [e.row, e.stopRow]) if (x && out !== x.classList.contains('sub-out')) x.classList.toggle('sub-out', out);
    if (SU && SU.shown()) SU.saw(e.item, subView);
  }
  function paintSubFilter(entries) {
    subViews = C.subagentViews(entries.map((e) => e.item).filter(Boolean));
    /* A subagent missing from the log, after a rewind or a reload, leaves the filter at All. */
    if (drawnOnce && subView !== 'all' && subView !== 'main' && !subViews.some((v) => v.childId === subView)) {
      subView = 'all';
      keep({ hideSubagents: false, subagentView: 'all' });
    }
    const one = subView !== 'all' && subView !== 'main';
    subBtn.hidden = !subViews.length;
    if (subBtn.hidden) closeSubMenu(false);
    const label = C.subagentViewLabel(subView, subViews);
    if (subBtn.textContent !== label) subBtn.textContent = label;
    subBtn.classList.toggle('filtered', subView !== 'all');
    subBtn.classList.toggle('runs', C.subagentsRun(subViews));
    subBtn.title = SUB_FILTER_NAME;
    subBtn.setAttribute('aria-label', SUB_FILTER_NAME);
    document.body.classList.toggle('hide-subagents', subView === 'main');
    document.body.classList.toggle('one-subagent', one);
    /* Every row is marked while a subagent's entry is chosen, and cleared once when the choice goes back. */
    if (one || subOut) for (const e of entries) markSubOut(e);
    subOut = one;
    if (SU) SU.paint(one ? entries.map((e) => e.item) : [], subView);
    if (!subMenu.hidden) renderSubMenu();
  }
  function renderSubMenu() {
    const row = (value, name, dot) => {
      const r = el('div', `menu-item sub-view${value === subView ? ' current' : ''}`);
      r.setAttribute('role', 'menuitemradio');
      r.setAttribute('aria-checked', value === subView ? 'true' : 'false');
      r.dataset.view = value;
      if (dot !== undefined) r.append(el('span', `sub-dot${dot ? ` state-${dot}` : ''}`));
      r.append(el('span', 'menu-name', name));
      if (value === subView) r.append(icon('check'));
      return r;
    };
    const rows = [row('all', 'All'), row('main', 'Main')];
    if (subViews.length) rows.push(el('div', 'menu-sep'));
    for (const v of subViews) {
      const r = row(v.childId, v.title, v.status);
      r.title = `${v.title}${v.status ? ` · ${CHILD_STATE_WORDS[v.status] || v.status}` : ''}`;
      rows.push(r);
    }
    subMenu.replaceChildren(...rows);
    markSubRow();
  }
  const subRows = () => [...subMenu.querySelectorAll('.menu-item')];
  function markSubRow() {
    const rows = subRows();
    subIndex = Math.max(0, Math.min(subIndex, rows.length - 1));
    rows.forEach((r, i) => r.classList.toggle('active', i === subIndex));
  }
  function openSubMenu() {
    closeMenu();
    closeModels(false);
    subMenu.hidden = false;
    subBtn.setAttribute('aria-expanded', 'true');
    /* A subagent's dot follows its card, which may have ended since the list was last made. */
    subViews = C.subagentViews(ordered.map((e) => e.item).filter(Boolean));
    renderSubMenu();
    subIndex = Math.max(0, subRows().findIndex((r) => r.dataset.view === subView));
    markSubRow();
    /* Above the pill, its right edge at the pill's, inside the dock. */
    const d = dock.getBoundingClientRect(), b = subBtn.getBoundingClientRect();
    subMenu.style.right = `${Math.max(0, Math.round(d.right - b.right))}px`;
    subMenu.style.bottom = `${Math.round(d.bottom - b.top + 4)}px`;
  }
  function closeSubMenu(refocus) {
    if (subMenu.hidden) return;
    subMenu.hidden = true;
    subBtn.setAttribute('aria-expanded', 'false');
    if (refocus) subBtn.focus();
  }
  /* Filtering shortens the log, so the place in the whole log is kept and gone back to when All shows everything
     again, at its new end if the log was at its end. */
  let wholeAt = null;
  function setSubView(v) {
    if (v === subView) return;
    if (subView === 'all') wholeAt = { top: log.scrollTop, end: stick };
    subView = v;
    keep({ hideSubagents: v === 'main', subagentView: v });
    renderSide();
    if (v !== 'all' || !wholeAt) return;
    const at = wholeAt;
    wholeAt = null;
    if (at.end) { scrollEnd(); stick = true; } else log.scrollTop = at.top;
    schedulePin();
  }
  subBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (subMenu.hidden) openSubMenu(); else closeSubMenu(false);
  });
  subBtn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (subMenu.hidden) openSubMenu(); subMenu.focus(); }
  });
  subMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = e.target.closest('.menu-item');
    if (!r) return;
    closeSubMenu(true);
    setSubView(r.dataset.view);
  });
  subMenu.addEventListener('keydown', (e) => {
    const rows = subRows();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (rows.length) { subIndex = (subIndex + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length; markSubRow(); }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const r = rows[subIndex];
      closeSubMenu(true);
      if (r) setSubView(r.dataset.view);
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); }
      closeSubMenu(e.key === 'Escape');
    }
  });
  document.addEventListener('mousedown', (e) => {
    if (!subMenu.hidden && !subMenu.contains(e.target) && !subBtn.contains(e.target)) closeSubMenu(false);
  });
  window.addEventListener('resize', () => { closeSubMenu(false); if (!ctxBox.hidden) placeCtxBox(); });
  outlineList.addEventListener('click', (e) => {
    const row = e.target.closest('.outline-row');
    if (!row) return;
    /* A compaction rule goes to the first of your messages after it, or to the end when none came after it yet. */
    if (row.classList.contains('outline-rule')) {
      if (row.dataset.target) jumpTo(nodes.get(row.dataset.target));
      else { scrollEnd(); stick = true; }
      return;
    }
    jumpTo(nodes.get(row.dataset.item));
  });

  /* ---------- head ---------- */

  /* What the user attached to the message: images, PDF and text files, and selections added with their button. */
  const attached = () => images.length > 0 || documents.length > 0 || selections.length > 0 || (!!CM && CM.hasCards());
  /* The working line's "Esc to stop" (paintStopHint), set once the line's parts are there. */
  let paintStopHintNow = () => {};
  function paintSend() {
    const busy = running();
    const typed = !!input.value.trim() || attached();
    /* On a Claude Code page a box with words in it while a turn runs has the send button alone, as the Claude Code
       panel's has, and the working line says Esc stops the turn (paintStopHint). */
    stopBtn.hidden = !busy || (typed && AGENT === 'Claude Code');
    sendBtn.hidden = busy && !typed;
    paintStopHintNow();
    sendBtn.classList.toggle('empty', !typed);
    /* With nothing to send, a Claude Code or OpenCode page's send button is disabled, as the Claude Code panel's is, so
       that Tab goes past it; Enter in the box sends as before (submit()). */
    if (AGENT !== 'Codex' && sendBtn.disabled !== !typed) sendBtn.disabled = !typed;
    /* While a Codex turn runs, the send button is named for what a message does then, as Codex's own names it: Queue,
       or Steer when messages join the turn in progress; its hover stays. */
    if (AGENT === 'Codex' && caps.queue) sendBtn.setAttribute('aria-label', busy && typed ? (composerSet.followUp === 'steer' ? 'Steer' : 'Queue') : 'Send');
  }

  /* A WebSearch call's pages in its row's body (P.searchHits): a link by its title and the site beside it, the first
     HITS_SHOWN and the rest under "N more", as the Claude Code panel lists them. */
  function paintHits(entry, item) {
    const hits = item.state === 'done' ? P.searchHits(item.result) : [];
    const key = JSON.stringify(hits);
    if (entry.hitsKey === key) return;
    entry.hitsKey = key;
    if (!hits.length) { if (entry.hitsBox) entry.hitsBox.hidden = true; return; }
    if (!entry.hitsBox) { entry.hitsBox = el('div', 'tool-hits'); entry.bodyBox.prepend(entry.hitsBox); }
    entry.hitsBox.hidden = false;
    const row = (h) => {
      const r = el('div', 'tool-hit');
      const a = el('a', 'hit-title', h.title || h.host || h.url);
      a.href = h.url;
      a.title = h.url;
      r.append(a, el('span', 'hit-host', h.host));
      return r;
    };
    const rows = hits.slice(0, P.HITS_SHOWN).map(row);
    if (hits.length > P.HITS_SHOWN) {
      const more = el('details', 'hit-more');
      more.append(el('summary', null, `${hits.length - P.HITS_SHOWN} more`), ...hits.slice(P.HITS_SHOWN).map(row));
      rows.push(more);
    }
    entry.hitsBox.replaceChildren(...rows);
  }

  /* Learn Claude Code on a Claude Code page's empty page (learn.js), made the first time it is asked for; shown only
     for the sign-ins Claude Code's panel shows it for, which the host says (learn.js gate). */
  let learnt = null;
  const learnStart = Date.now();
  function learn() {
    if (learnt || AGENT !== 'Claude Code' || !NEW_LOOK || !window.Learn || !$('learn')) return learnt;
    let store = null;
    try { store = window.localStorage; } catch (_) { store = null; }
    if (!store) return null;
    const offered = window.Learn.gate({ post: (m) => api.postMessage(m), listen: (fn) => window.addEventListener('message', (e) => fn(e.data)) });
    learnt = window.Learn.mount($('learn'), { el, icon, store, since: learnStart + skew, hidden: () => composerSet.hideOnboarding === true, offered,
      put: (text) => { input.value = text; input.dispatchEvent(new Event('input')); input.focus(); input.setSelectionRange(text.length, text.length); },
      open: (href) => api.postMessage({ type: 'openLink', href }) });
    return learnt;
  }

  /* The latest conversations of the folder under an empty page's wordmark, on every agent's page as the Claude Code
     panel's new look lists its recent sessions: the first three under Recent sessions in place of the line under the
     wordmark, each with how long ago at its right and nothing else there. Once another agent's conversation is among
     them, every row starts with its agent's mark (chat-panel.js #agentMarks), as the Conversations view starts its
     rows, and a screen reader is told the agent of another agent's row. */
  const RECENT_SHOWN = 3;
  /* Stops the clock that keeps the rows' times current (recent-ages.js). */
  let recentClock = null;
  function paintRecent(items) {
    const box = $('recent');
    if (!box) return;
    if (recentClock) recentClock();
    recentClock = null;
    const ages = [];
    const rows = items.slice(0, RECENT_SHOWN);
    box.replaceChildren();
    box.hidden = !rows.length;
    if (box.parentElement) box.parentElement.classList.toggle('has-recent', rows.length > 0);
    if (!rows.length) return;
    box.append(el('div', 'recent-head', 'Recent sessions'));
    const marks = $('agentMarks');
    const mixed = rows.some((it) => it.agent !== AGENT);
    for (const it of rows) {
      const b = el('button', 'recent-row');
      b.type = 'button';
      const title = String(it.title || '(untitled)');
      /* How long ago, as the Claude Code panel lists its recent sessions. Only the title has a hover, its words, as on
         the panel: neither the row nor its time has one. */
      const ago = it.at && KIT && typeof KIT.age === 'function' ? KIT.age(it.at, hostNow()) : '';
      const when = ago || (it.at ? stamp(it.at) : '');
      /* One that waits for you says so in place of how long ago, as the Claude Code panel's list does. */
      const meta = el('span', 'recent-meta', it.waiting === true ? '' : when);
      if (it.waiting === true) meta.append(el('b', 'recent-needs', 'Needs input'));
      const mark = mixed && marks && marks.content ? [...marks.content.children].find((s) => s.getAttribute('data-agent') === it.agent) : null;
      if (mark) b.append(mark.cloneNode(true));
      const titleSpan = el('span', 'recent-title', title);
      if (it.title) titleSpan.title = String(it.title);
      b.append(titleSpan, meta);
      const label = (w) => [title, it.agent === AGENT ? '' : it.agent, w].filter(Boolean).join(', ');
      b.setAttribute('aria-label', label(it.waiting === true ? 'needs input' : when));
      if (ago && it.waiting !== true) ages.push({ row: b, meta, at: it.at, label });
      b.addEventListener('click', () => api.postMessage({ type: 'openRecent', id: String(it.id || '') }));
      box.append(b);
    }
    const RA = typeof window === 'object' && window ? window.RecentAges : null;
    if (RA && ages.length) {
      recentClock = RA.keep(ages, { age: (at) => KIT.age(at, hostNow()), focused: (row) => document.hasFocus() && document.activeElement === row });
    }
  }

  let queuedNow = [];
  /* Codex's own queue (head.agentQueue), at the end of the log as the Claude Code panel draws the messages its program
     holds for a turn (heldRows): your message's box with its time, its words and Queued at its top right, which gives
     way on hover to its buttons, Delete, Edit message (its words edited in the box), Steer (Codex's own: sent into the
     turn in progress) and a … with Turn off queueing (Turn on queueing while messages join the turn in progress, so
     that only the other key queued this one); after a stop, the line saying the queue waits, with Resume, over them. */
  let agentQueueNow = null;
  let queueEditing = '';
  function paintAgentQueue(q) {
    const W = T.QUEUE_WORDS;
    const rows = [];
    if (q.paused) {
      const line = el('div', 'queue-paused');
      const resume = el('button', 'secondary queue-resume', W.resume);
      resume.type = 'button';
      resume.addEventListener('click', () => api.postMessage({ type: 'queueAction', action: 'resume' }));
      line.append(icon('debug-pause'), el('span', 'queue-paused-text', W.paused), resume);
      rows.push(line);
    }
    for (const it of q.items) {
      const row = el('div', 'msg user queued-msg');
      row.dataset.queue = it.id;
      row.dataset.canChange = '';
      const box = el('div', 'user-box');
      const { meta, time } = metaRow();
      time.textContent = it.at ? stamp(it.at) : '';
      const clip = el('div', 'fold-clip');
      if (queueEditing === it.id) {
        const edit = el('input', 'chip-edit');
        edit.type = 'text';
        edit.value = it.text;
        edit.setAttribute('aria-label', W.edit);
        edit.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); queueEditing = ''; if (edit.value.trim()) api.postMessage({ type: 'queueAction', action: 'edit', id: it.id, text: edit.value }); paintAgentQueue(agentQueueNow || q); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); queueEditing = ''; paintAgentQueue(agentQueueNow || q); input.focus(); }
        });
        clip.append(meta, edit);
        setTimeout(() => { if (edit.isConnected) { edit.focus(); edit.setSelectionRange(edit.value.length, edit.value.length); } }, 0);
      } else {
        const words = it.text || (it.attachments && it.attachments.length ? it.attachments.map((a) => a.name).join(', ') : '');
        clip.append(meta, el('div', 'bubble', words));
      }
      box.append(clip);
      const acts = el('div', 'queued-actions');
      acts.setAttribute('role', 'group');
      acts.setAttribute('aria-label', 'Queued message');
      const act = (action, name, title, run) => {
        const b = el('button', 'queued-act');
        b.type = 'button';
        b.dataset.action = action;
        b.title = title;
        b.setAttribute('aria-label', title);
        b.append(icon(name));
        b.addEventListener('click', (e) => { e.stopPropagation(); run(b); });
        return b;
      };
      acts.append(act('remove', 'trash', W.remove, () => api.postMessage({ type: 'queueAction', action: 'delete', id: it.id })),
        act('edit', 'edit', W.edit, () => { queueEditing = it.id; paintAgentQueue(agentQueueNow || q); }),
        act('steer', 'arrow-up', W.steer, () => api.postMessage({ type: 'queueAction', action: 'steer', id: it.id })),
        act('more', 'ellipsis', W.more, (b) => openQueueMenu(b, it.id)));
      row.append(box, el('span', 'queued-state', W.label), acts);
      rows.push(row);
    }
    queuedEl.replaceChildren(...rows);
  }
  /* The … of a queued message: Turn off queueing, so that later messages join the turn in progress, or Turn on queueing
     while they do. Edit message is a button of the message's own. */
  let queueMenu = null;
  function openQueueMenu(btn, id) {
    if (!queueMenu) {
      queueMenu = el('div', 'copy-menu queue-menu');
      queueMenu.setAttribute('role', 'menu');
      const off = el('button', 'menu-item queue-menu-mode', '');
      off.type = 'button';
      off.setAttribute('role', 'menuitem');
      off.append(icon('debug-step-over'), el('span', 'menu-name', T.QUEUE_WORDS.turnOff));
      off.addEventListener('click', (e) => { e.stopPropagation(); queueMenu.hidden = true; api.postMessage({ type: 'queueAction', action: composerSet.followUp === 'steer' ? 'turnOn' : 'turnOff' }); });
      queueMenu.append(off);
      document.body.append(queueMenu);
      document.addEventListener('mousedown', (e) => { if (!queueMenu.hidden && !queueMenu.contains(e.target)) queueMenu.hidden = true; }, true);
      window.addEventListener('keydown', (e) => { if (!queueMenu.hidden && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); queueMenu.hidden = true; } }, true);
    }
    const steering = composerSet.followUp === 'steer';
    const mode = queueMenu.querySelector('.queue-menu-mode');
    mode.querySelector('.menu-name').textContent = steering ? T.QUEUE_WORDS.turnOn || 'Turn on queueing' : T.QUEUE_WORDS.turnOff;
    mode.title = steering ? 'Messages sent while Codex works wait for the turn to end (agentTower.chat.codex.followUpQueueMode: queue)'
      : 'Messages sent while Codex works join the turn in progress (agentTower.chat.codex.followUpQueueMode: steer)';
    queueMenu.hidden = false;
    const at = btn.getBoundingClientRect();
    queueMenu.style.left = `${Math.max(8, Math.min(at.right - queueMenu.offsetWidth, window.innerWidth - queueMenu.offsetWidth - 8))}px`;
    queueMenu.style.top = `${Math.max(8, at.top - queueMenu.offsetHeight - 4)}px`;
  }
  /* The messages the agent holds for a turn to take up (head.held), as Claude Code's own page draws them at the end of
     its transcript: each the box queuedBox draws, with Queued at its top right. On one the agent can now take back
     (head.heldActions) hover gives Queued's place to Remove from queue, Edit (for words you typed) and, on the last of
     them, Send now (Send all now for more than one). A button pressed says what it does until the agent has
     answered. */
  const HELD_BUSY = Object.freeze({ remove: 'Removing…', edit: 'Moving…', send: 'Sending…' });
  const heldBusy = new Map();
  function heldRows(h) {
    const held = Array.isArray(h.held) ? h.held : [];
    for (const id of [...heldBusy.keys()]) if (!held.some((it) => it.messageId === id)) heldBusy.delete(id);
    const ids = h.heldActions && Array.isArray(h.heldActions.ids) ? h.heldActions.ids : [];
    const changeable = held.filter((it) => ids.includes(it.messageId));
    const answering = h.status === 'waiting';
    return held.map((it) => {
      const row = queuedBox(it);
      row.dataset.queued = it.messageId;
      const state = row.querySelector('.queued-state');
      if (!state || !ids.includes(it.messageId)) return row;
      const busy = heldBusy.get(it.messageId) || '';
      if (busy) { row.dataset.busy = busy; state.textContent = HELD_BUSY[busy]; } else row.dataset.canChange = '';
      const acts = el('div', 'queued-actions');
      acts.setAttribute('role', 'group');
      acts.setAttribute('aria-label', 'Queued message');
      const act = (action, name, label, title, disabled = false) => {
        const b = el('button', 'queued-act');
        b.type = 'button';
        b.dataset.action = action;
        b.setAttribute('aria-label', label);
        b.title = title;
        if (disabled) b.setAttribute('aria-disabled', 'true');
        b.append(icon(name));
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          if (disabled || heldBusy.has(it.messageId)) return;
          heldBusy.set(it.messageId, action);
          api.postMessage({ type: 'heldAction', action, id: it.messageId });
          paintQueued(h);
        });
        return b;
      };
      acts.append(act('remove', 'trash', 'Remove from queue', 'Remove from queue'));
      /* A Claude Code page's row has Remove from queue and Send now only, as the Claude Code panel's has. */
      if (it.typed && AGENT !== 'Claude Code') acts.append(act('edit', 'edit', 'Edit', 'Edit'));
      if (h.heldActions.sendNow && it === changeable[changeable.length - 1]) {
        const label = changeable.length > 1 ? 'Send all now' : 'Send now';
        acts.append(act('send', 'arrow-up', label, answering ? 'Answer first, then send.' : `${label}. ${AGENT === 'Claude Code' ? 'Claude' : AGENT} may stop what it’s doing.`, answering));
      }
      state.after(acts);
      return row;
    });
  }
  function paintQueued(h) {
    agentQueueNow = caps.queue && h.agentQueue ? h.agentQueue : null;
    if (caps.queue) {
      const key = JSON.stringify([agentQueueNow, queueEditing]);
      if (key !== paintQueued.key) { paintQueued.key = key; if (agentQueueNow) paintAgentQueue(agentQueueNow); else queuedEl.replaceChildren(); }
      if (agentQueueNow) return;
    }
    queuedNow = h.queued || [];
    const rows = [...heldRows(h), ...(h.queued || []).map(queuedBox)];
    /* Queued is said once, under the last of the messages queued together. */
    rows.forEach((row, i) => { if (i < rows.length - 1 && !rows[i + 1].dataset.busy) row.dataset.saidBelow = ''; });
    queuedEl.replaceChildren(...rows);
    keepQueuedLast();
  }
  /* A message the page sent while a turn runs, as the Claude Code panel draws one at the end of its transcript until
     the agent takes it up: your message's box, its border dashed, with the time it was sent and its words, and Queued
     at its top right. One a supervisor passed on names the supervisor under it; one from another conversation is
     drawn as that conversation's messages are, its sender's mark and name over a box in the sender's colours. */
  function queuedBox(q) {
    const row = el('div', `msg user queued-msg${q.supervisor ? ' supervisor' : q.sender ? ' peer' : ''}`);
    const box = el('div', 'user-box');
    const { meta, time } = metaRow();
    time.textContent = q.at ? stamp(q.at) : '';
    const clip = el('div', 'fold-clip');
    if (q.sender) {
      const title = senderTitle(q.sender);
      const w = P.senderWords(supLang(), title, supervises(q.sender));
      const from = el('span', 'peer-from queued-from', w.name);
      from.title = w.full;
      meta.prepend(from);
      const mark = el('span', 'peer-mark', P.speakerInitial(title));
      mark.setAttribute('aria-hidden', 'true');
      markSender(row, q.sender);
      /* Queued at the top right of the box, which comes under the sender's line. */
      clip.append(el('div', 'bubble', C.queuedText(q)));
      box.append(clip, el('span', 'queued-state', 'Queued'));
      row.append(mark, meta, box);
      return row;
    }
    clip.append(meta, el('div', 'bubble', C.queuedText(q)));
    box.append(clip);
    row.append(box);
    /* The supervisor named in small words under the box, as under its messages in the log. */
    if (q.supervisor) {
      const w = P.relayWords(relayLang(), P.senderName(q.supervisor, titleBy) || q.supervisor.title);
      const by = el('div', 'relay-by queued-from', w.full);
      by.title = w.full;
      row.append(by);
    }
    row.append(el('span', 'queued-state', 'Queued'));
    return row;
  }
  /* The ring's hover as applyHead writes it for every agent. */
  let ringPlain = '';
  /* What the ring shows beyond its share and its plain hover. For a conversation whose agent says where it compacts
     (context-ring.js meterLines, Codex), the hover has the window, that point and the conversation's tokens instead,
     naming the effort the conversation is set to, so a change of the options paints it again. A conversation that can
     compact (caps.compact) compacts when the ring is clicked; while a turn runs the ring is dimmed and a click does
     nothing. */
  /* agentTower.chat.contextUsageThreshold: the ring shows once more of the window than that is in use, as Claude Code's
     panel shows its context usage. */
  let ringPct = null;
  function paintThreshold() {
    ring.classList.toggle('below-threshold', C.belowThreshold(ringPct, composerSet.contextThreshold));
  }
  function paintRing() {
    if (!head) return;
    const lines = R.meterLines(head, optionSels.effort.dataset.current || '');
    const title = lines.length ? `${lines.join('\n')}${head.costText ? `\nCost so far: ${head.costText}` : ''}` : ringPlain;
    /* What the box over the ring shows beyond its own rows; the ring itself has no title, the box is its tooltip. */
    ringPlain = title;
    const busy = caps.compact && head.status !== 'idle';
    ring.classList.toggle('compactable', caps.compact);
    ring.classList.toggle('busy', busy);
    if (caps.compact) {
      ring.setAttribute('role', 'button');
      ring.tabIndex = 0;
      ring.setAttribute('aria-disabled', String(busy));
    } else {
      ring.removeAttribute('role');
      ring.removeAttribute('tabindex');
      ring.removeAttribute('aria-disabled');
    }
  }

  function applyHead(h) {
    head = h;
    paintFocusLive();
    if (h.status === 'idle') turnEnded();
    if (thinking.size) paintThinking(hostNow());
    document.title = h.title || 'New conversation';
    paintPageHead();
    document.body.dataset.status = h.status;
    paintSend();
    placeholder();
    applyExit(h.exited);

    /* A Codex conversation's ring is its share of the window, as Codex Plus fills its meter; another's is its share of
       the window the agent's own account names where it gives one (context-usage.js ringShare), which its name and the
       head line of its box say too. */
    const pct = AGENT !== 'Codex' && CU ? CU.ringShare(h) : typeof h.contextPct === 'number' ? Math.max(0, Math.min(100, h.contextPct)) : null;
    /* A Codex conversation's dash, as Codex Plus draws its meter, has RING_CAPS off it, or the caps would close the gap
       of a nearly full window; even a dash of length 0 draws a cap as a dot, hence its hidden fill while nothing is
       used. Another's is drawn as the Claude Code panel's new look draws its ring: in hundredths of the circle, flat at
       its ends, RING_LEAST of them at least, so that a conversation with nothing used yet, as a new one, shows them too. */
    if (AGENT === 'Codex') ringFill.setAttribute('stroke-dasharray', `${pct ? Math.max(0, (pct / 100) * RING - RING_CAPS) : 0} ${RING}`);
    else {
      ringFill.setAttribute('pathLength', '100');
      ringFill.setAttribute('stroke-dasharray', `${Math.max(pct || 0, RING_LEAST)} 100`);
    }
    ringFill.style.visibility = pct || AGENT !== 'Codex' ? '' : 'hidden';
    /* The panel's new look draws a full window's ring in its error red; Codex Plus keeps a Codex conversation's ring in
       the text's colour however full it is. */
    ring.classList.toggle('full', AGENT !== 'Codex' && pct != null && Math.round(pct) >= 100);
    /* An outline once 15% of the window or less is left, as Claude Code Plus draws its meter; for an agent that says
       where it compacts, from 15% of the window before that point; for Codex from 80% of the window in use, as Codex
       Plus draws its own. */
    const early = AGENT === 'Codex' ? R.lowAt(pct) : R.lowBeforeCompact(h);
    ring.classList.toggle('low', early != null ? early : C.ringLow(pct));
    ring.classList.toggle('empty', pct == null);
    ringPct = pct;
    paintThreshold();
    /* What the box over the ring says, read out for the ring itself, as the Claude Code panel names its ring; the box has
       the rest. */
    ring.setAttribute('aria-label', AGENT !== 'Codex' && CU ? CU.ringName(pct, usageCompacts()) : pct == null ? 'Context usage' : AGENT === 'Codex'
      ? `Context: ${pct}% of the window in use.${caps.compact === true ? ' Click to compact this conversation now.' : ''}`
      : `${pct}% of the context window used. Context usage`);
    if (!ctxBox.hidden) { fillCtxBox(); placeCtxBox(); }
    if (usage) usage.refresh();
    askAccount(h);
    paintRing();

    if (h.model && modelSel.dataset.current !== h.model.id) {
      modelSel.dataset.current = h.model.id;
      paintModelBtn(false);
      if (!modelMenu.hidden) renderModelMenu();
    } else if (MN && MN.servedKey(h.served) !== (modelSel.dataset.served || '')) paintModelBtn(!lastModels);

    paintQueued(h);

    showRewinds();
    showReplyForks();
    paintEarlier();
    paintImplement();
    const waitsChanged = (h.status === 'waiting') !== headWaits;
    headWaits = h.status === 'waiting';
    if (C.inTurnOf(h) !== inTurn || (inTurn && !agentMap)) { inTurn = C.inTurnOf(h); drawMap(); }
    else if (waitsChanged) drawMap();
    else if (soloOpen) drawMap();
    renderBackground(h.background);
    chimeFor(h);
    renderStatus();
    if (h.status !== 'idle' && !ticker) ticker = setInterval(renderStatus, 1000);
    if (h.status === 'idle' && ticker) {
      clearInterval(ticker);
      ticker = null;
    }
  }

  /* ---------- chimes ---------- */

  function chimeFor(h) {
    const now = { status: h.status, pending: h.pending || 0, waitingFor: h.waitingFor, byMessage: h.byMessage === true, quietEnd: h.quietEnd === true,
      waits: Array.isArray(h.waits) ? h.waits : [], byNotice: h.byNotice === true };
    const was = heard;
    heard = now;
    const kind = C.chimeKind(was, now, AGENT);
    if (!kind || !sound.on || !KIT || typeof KIT.chime !== 'function') return;
    try { KIT.chime(kind); } catch (_) { /* no audio here */ }
  }
  if (KIT && typeof KIT.unlockAudio === 'function') {
    document.addEventListener('pointerdown', KIT.unlockAudio, true);
    document.addEventListener('keydown', KIT.unlockAudio, true);
  }
  function paintSound() {
    soundBtn.hidden = !sound.shown;
    soundBtn.textContent = '♪';
    soundBtn.classList.toggle('muted', !sound.on);
    soundBtn.title = C.chimeTitle(sound.on, AGENT);
    soundBtn.setAttribute('aria-pressed', sound.on ? 'true' : 'false');
  }
  soundBtn.addEventListener('click', () => {
    sound = { ...sound, on: !sound.on };
    paintSound();
    api.postMessage({ type: 'setSound', on: sound.on });
    if (sound.on && KIT && typeof KIT.chime === 'function') { try { KIT.chime('done'); } catch (_) { /* no audio */ } }
  });

  /* ---------- the agent map ---------- */

  /*
   * The background pill and the Agent map it opens, laid out like Codex Plus's; the extension sends the map
   * (src/host/agent-map.js) as 'agentMap' whenever it changes. The pill counts what still runs, and its dot is red while
   * the conversation waits for the user and green otherwise. The dialog covers the page: this conversation's own card,
   * then a section for its subagents and one for the work it left running. Each card has a dot, a title, and a line
   * with its kind, its pid and its start time. Under each running card is a Stop button, greyed out and saying why
   * where that entry cannot be stopped from here. A click on a Codex conversation's background command shows it in the
   * conversation; a run's card is not a link.
   *
   * Each engine's subagents are drawn as its own panel draws them. A Codex conversation's, as Codex Plus does: a
   * "Sub-agents" section, an envelope on one with a reply nobody has read, no Stop, and a click that opens it in a tab.
   * A Claude Code or OpenCode conversation's, as the Claude Code panel does: the conversation's card says "Main agent"
   * and the model's name, and a click on a subagent's card shows its details in the list's place, with its Stop agent;
   * Esc or the back button there goes back to the list. Its background tasks are drawn the same way: a row without a
   * frame, with its title over its kind, how long it has run at the right and a chevron, whose details hold its state,
   * the command it runs, its output and its Stop (agent-map-detail.js, which also gives a Claude Code page's pill its
   * words).
   *
   * A Codex conversation also has a section for its wake-up and one for its goal, as Codex Plus draws them, each only
   * when the map has it: a click on the card opens the prompt or the objective under it, and the buttons under the card
   * (Remove; Pause, Resume and Clear, as the goal offers them) ask the extension ('mapAction'). The pill's dot is
   * orange while only a wake-up that will be sent is left, and grey for a paused one or a goal alone.
   */
  /* While the map is open its times go on: a background command's seconds, and how long ago the rest started. */
  const MAP_TICK_MS = 1000;
  const CMD_SHOWN = 120;
  const CMD_HOVER = 500;
  const MAP_WORDS = { detached: 'detached', command: AGENT === 'Codex' ? 'background terminal' : 'background command', run: 'opencode run', codexExec: 'codex exec',
    claudeWorker: 'claude -p', claudeBg: 'claude --bg' };
  /* The kinds of a Claude Code conversation's background tasks (the map's `taskKind`, a shell when it gives none), as the
     Claude Code panel names them: a Monitor that runs a script ('monitor', the engine's name for it by its tool) is a
     shell task there, one that watches an MCP server or a socket a monitor. */
  const TASK_WORDS = { shell: 'shell', monitor: 'shell', monitor_mcp: 'monitor', monitor_ws: 'monitor', workflow: 'workflow', agent: 'subagent', mcp_task: 'MCP task' };
  const ME_STATE = { working: 'running', background: 'work it started is still running', waiting: 'waiting for you', stopped: 'idle' };
  /* This conversation's card without a title, and the key of its details (meDetail): as on the Claude Code panel, but
     on a Codex page as Codex Plus names it. */
  const ME_NAME = AGENT === 'Codex' ? 'This conversation' : 'This session';
  const ME_KEY = 'me';
  /* What a Claude Code or OpenCode conversation's map says under its title while it lists no subagent and no background
     task, in the Claude Code panel's words. */
  const MAP_EMPTY = 'Agents and tasks show here while they run.';
  /* The states this conversation's details count its subagents in, in the Claude Code panel's order and words, each with
     the dot its subagents' cards have in that state. */
  const ME_COUNTS = Object.freeze([['working', 'working', 'working'], ['waiting', 'needs input', 'waiting'], ['parked', 'waiting', 'working'],
    ['finished', 'finished', 'idle'], ['failed', 'failed', 'failed'], ['stopped', 'stopped', 'idle']]);
  /* A Codex conversation's pill is worded as Codex Plus words it. */
  const PILL_TITLE = AGENT === 'Codex' ? { waiting: 'An agent is waiting for you · Click to open the agent map',
    working: 'Work this conversation started is still running · Click to open the agent map',
    timer: 'A wake-up is set · Click to open the agent map', idle: 'Click to open the agent map' }
    : { waiting: 'This conversation is waiting for you · Click to open the agent map',
      working: 'Background work is running · Click to open the agent map',
      timer: 'A scheduled prompt is waiting for its time · Click to open the agent map', idle: 'Click to open the agent map' };
  /* A Codex conversation's subagents section is worded as Codex Plus words it; a Claude Code or OpenCode conversation's
     as the Claude Code panel's, whose subagent cards open to their details. */
  const SUBS_LABEL = AGENT === 'Codex' ? 'Sub-agents' : 'Subagents';
  const SUBS_NOTE = AGENT === 'Codex' ? 'The sub-agents this conversation started. Click one to open it in a tab.'
    : 'The subagents this conversation runs. Click one for its details.';
  const UNSEEN_NOTE = 'Has a reply you have not read.';
  const SUB_STATE = { done: 'Finished', failed: 'Failed', stopped: 'Stopped' };
  /* A Codex conversation's as Codex Plus words it, but for the background terminals, which have their own section. */
  const WORK_NOTE = AGENT === 'Codex' ? 'Work this conversation or a sub-agent started that is still running after its turn: commands it detached, '
    + 'codex exec runs, claude -p workers and claude --bg sessions. They keep the conversation\'s dot green. A card\'s hover text is its whole command line.'
    : AGENT === 'Claude Code' ? 'Work this conversation started that is still running after its turn: its background commands, Monitors, '
    + 'background subagents and claude --bg sessions, and commands that left Claude Code. A card\'s hover text is its command line, up to its first 500 characters.'
    : 'Work this conversation started that is still running after its turn: commands OpenCode moved to the '
    + 'background, commands that left OpenCode, and opencode runs. A card\'s hover text is its command line, up to its first 500 characters.';
  const STOP_TIP = 'Sends SIGTERM to it and to what it started, then SIGKILL to any still running 3 seconds later.';
  const ENGINE_STOP_TIP = AGENT === 'Claude Code' ? 'Asks Claude Code to stop it.' : AGENT === 'OpenCode' ? 'Asks OpenCode to stop it.' : 'Asks Codex to stop it.';
  const NO_STOP = {
    subagent: 'OpenCode cannot stop one subagent on its own; stopping the turn stops its subagents.',
    proc: 'Stopping it needs /proc, to check that the process is this conversation\'s, and this system has none.',
    pid: 'OpenCode did not say which process runs it.',
  };
  const CODEX_NO_STOP = { pid: 'This Codex cannot stop it from here.' };
  const CLAUDE_NO_STOP = { subagent: 'This subagent cannot be stopped from here.', pid: 'This cannot be stopped from here.' };
  const WAKE_NOTE = 'Sent when the conversation is idle. Click one to read its prompt.';
  /* The sections a Claude Code conversation's map adds, laid out and worded as Claude Code Plus draws them. */
  const TASKS_NOTE = 'Commands, Monitors and other tasks Claude Code runs in the background for this conversation. A card\'s hover text is its whole title.';
  const DETACHED_NOTE = 'This conversation, or a claude -p worker it started, left these commands running outside Claude Code: a shell or '
    + 'script that outlasted the command that started it, or a program started with setsid. They keep the conversation\'s dot green. '
    + 'Claude Code does not wake the conversation when one stops. A card\'s hover text is its whole command line.';
  const WORKER_NOTE = 'claude -p sessions this conversation started that are still running, found from their session records. Each runs '
    + 'in its own process and writes its output wherever the command that started it sent it. Stop ends one, and what it runs, with SIGTERM.';
  const BG_NOTE = 'Sessions this conversation started with claude --bg. Each runs in its own process; click one for its result and the '
    + 'commands that reach it from a terminal. Stop ends one that still runs, with claude stop, which keeps its conversation.';
  const SCHEDULED_NOTE = 'The interval is a floor on the wait, not a timetable: the prompt is delivered at the first idle moment after it comes '
    + 'due, so a conversation that stays busy pushes it back indefinitely. Click one to read it.';
  const SUB_REPORT_NOTE = 'Click to read its report.';
  const WORKER_STATE = { busy: 'running', shell: 'running a command', idle: 'idle' };
  const GOAL_NOTE = 'Codex starts another turn each time the conversation is idle, until the goal is done. Click it to read the goal.';
  const ACT_WORDS = { pause: 'Pause', resume: 'Resume', clear: 'Clear', remove: 'Remove' };
  const ACT_TIPS = {
    pause: 'Pauses the goal: Codex starts no more turns for it until it is resumed.',
    resume: 'Makes the goal active again: Codex starts another turn each time the conversation is idle.',
    clear: 'Removes the goal from this conversation.',
    remove: 'Removes the wake-up: no more messages are sent for it.',
  };
  let agentMap = null;
  /* The session ids of the map's `claude --bg` sessions, as the senders were last named by them. */
  let mapSids = '';
  /* The commands the running turn runs now, which the pill counts with its terminals (composer.js inTurnOf). */
  let inTurn = 0;
  /* Whether the last head said the conversation waits for the user, which the pill's dot and words follow (pillMap). */
  let headWaits = false;
  /* head().background, which knows the row in the log that each background command and subagent is drawn on. */
  let bgItems = [];
  let bgKey = '';
  /* The keys of the entries whose Stop was clicked, kept until the entry is gone or the stop failed. */
  const stopping = new Set();
  /* The keys of the wake-up and the goal whose button was clicked, kept until the extension answers. */
  const acting = new Set();
  /* The keys of the cards opened to show their whole text, kept across redraws. */
  const unfolded = new Set();
  /* The key of the subagent whose details the dialog shows in place of its list, or ''; and how far the list was
     scrolled when they opened. */
  let mapDetail = '';
  let listScroll = 0;
  let mapTicker = null;
  /* The parts drawn as the Claude Code panel draws them (agent-map-detail.js): without it the cards keep the look below. */
  const MX = window.ChatMapDetail || null;
  /* A Claude Code conversation's states as the Claude Code panel draws them (claude-map-states.js). */
  const MS = AGENT === 'Claude Code' ? window.ClaudeMapStates || null : null;
  /* A Claude Code or OpenCode conversation's pill, subagent rows and subagent details as the Claude Code panel's new
     look draws them (claude-map-look.js). */
  const ML = AGENT !== 'Codex' ? window.ClaudeMapLook || null : null;
  /* The keys of the background tasks whose Stop failed, which their details say until the entry is gone or Stop is
     clicked again; the keys of those whose Output is shut; and whether the output shown was scrolled to its end. */
  const stopFailed = new Set();
  const outShut = new Set();
  let outAtEnd = true;
  /* Asks the extension for the output of the background task whose details show ('taskOutput'). */
  const outputs = MX ? MX.outputs({ post: (msg) => api.postMessage(msg), draw: paintOutput, seen: () => document.visibilityState !== 'hidden' }) : null;
  const listOf = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const cutTo = (text, n) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);
  const entriesOf = (m) => (m ? [...listOf(m.subagents), ...listOf(m.detached), ...listOf(m.background), ...listOf(m.runs), ...listOf(m.codexExec),
    ...listOf(m.claudeWorkers), ...listOf(m.claudeBg), ...listOf(m.workers), ...listOf(m.sessions)] : []);
  /* A Codex page's hover texts on the map are drawn over the page as Codex Plus draws them (CT's tips); the others are
     the browser's own. */
  const hoverOn = (node, text) => { if (CT) CT.pillTip(node, text || ''); else node.title = text || ''; };

  /* The line under a card's title. Each part after the first starts with its own " · " (chat.css .map-sep). */
  function metaParts(meta, parts) {
    meta.replaceChildren(...parts.filter(Boolean).map((p, i) => {
      const s = el('span', 'map-part');
      if (i) s.append(el('span', 'map-sep', ' · '));
      s.append(p);
      return s;
    }));
  }
  /* Its words are joined by no-break spaces, which keep it on one line when a narrow card wraps. */
  function startedText(ms) {
    if (!ms || !KIT) return '';
    const age = KIT.age(ms, hostNow());
    return `started ${KIT.stamp(ms, false)}${age === 'now' ? ', just now' : `, ${age} ago`}`.replace(/ /g, '\u00a0');
  }
  /* `lead` is what the entry is and its pid; tickMap() redoes the start time after it. */
  function fillMeta(meta) {
    const start = Number(meta.dataset.start) || 0;
    metaParts(meta, [...(meta.lead || []), ...(meta.tail ? [...startedFor(start), ...meta.tail] : [startedText(start)])]);
    const c = meta.closest('.map-card');
    if (c) hoverOn(c, cardTitle(c, meta));
  }
  /* "started 14:05" and how long since, as Claude Code Plus writes them on its cards. */
  function startedFor(ms) {
    if (!ms || !KIT) return [];
    return [`started ${KIT.stamp(ms, false)}`.replace(/ /g, '\u00a0'), C.runSpan(hostNow() - ms)].filter(Boolean);
  }
  /* A card's hover text: its title in full, which a narrow card cuts short, then its note and its second line. */
  function cardTitle(c, meta) {
    const name = c.querySelector('.map-name');
    const full = (name && name.dataset.full) || '';
    return [full && full !== c.dataset.note ? full : '', c.dataset.note, meta.textContent].filter(Boolean).join('\n');
  }
  function tickMap() {
    for (const meta of bgList.querySelectorAll('.map-meta[data-lead]')) fillMeta(meta);
    for (const meta of bgList.querySelectorAll('.map-meta[data-ticked]')) if (typeof meta.parts === 'function') metaParts(meta, meta.parts());
    /* Then the hover text of each card whose line ticks says the same time (tipAgain). */
    for (const meta of bgList.querySelectorAll('.map-meta[data-ticked]')) if (meta.parentNode && meta.parentNode.classList.contains('map-card')) tipAgain(meta.parentNode);
  }
  /* Card `c`'s hover text written again from what its lines say now, as mapCard and asRow first write it: its title,
     note and second line, then the numbers at its right where it has them (.map-nums). Its second line ticks, and the
     hover text says the same time. */
  function tipAgain(c) {
    const lines = [...c.children].filter((x) => x.classList.contains('map-meta'));
    const meta = lines.find((x) => !x.classList.contains('map-nums'));
    const nums = lines.find((x) => x.classList.contains('map-nums'));
    if (meta) hoverOn(c, [cardTitle(c, meta), nums ? nums.textContent : ''].filter(Boolean).join(' · '));
  }

  /* `dot` is working, background, waiting or stopped, as on the chat tab, or timer or idle for a wake-up and a goal;
     `meta` goes under the title; `tag` is the card's element, a div unless given. */
  function mapCard(kind, dot, title, meta, note, tag) {
    const c = el(tag || 'div', `map-card bg-row bg-${kind}`);
    const line = el('span', 'map-line');
    const name = el('span', 'map-name', title);
    name.dataset.full = title || '';
    line.append(el('span', `map-dot dot-${dot}`), name);
    c.dataset.note = note || '';
    c.append(line, meta);
    if (meta.dataset.lead !== undefined) fillMeta(meta);
    else hoverOn(c, cardTitle(c, meta));
    return c;
  }
  /* `tail`, when given, comes after the start in Claude Code Plus's words (startedFor), for a detached command and a
     claude -p session. */
  const timedMeta = (lead, startMs, tail) => {
    const meta = el('span', 'map-meta');
    meta.lead = lead;
    if (Array.isArray(tail)) meta.tail = tail;
    meta.dataset.lead = lead.join(' · ');
    meta.dataset.start = String(startMs || 0);
    return meta;
  };
  /* The id of the entry's row in the log, or ''. */
  function rowOf(e) {
    const kind = e.kind === 'subagent' ? 'subagent' : 'shell';
    const b = bgItems.find((x) => x.kind === kind && x.id === e.id);
    if ((b && b.itemId) || kind !== 'subagent' || AGENT === 'Codex') return (b && b.itemId) || '';
    /* A subagent that ended is no longer among the background items; the call that started it, which keeps its steps,
       still names it in the log. */
    for (const n of nodes.values()) {
      const it = n.item;
      if (it && ((it.kind === 'tool' && it.child && it.child.childId === e.id) || (it.kind === 'subagent' && it.childId === e.id))) return it.id;
    }
    return '';
  }
  /* The button that stops entry `e`, worded `label`: greyed out, saying why, where it cannot be stopped from here. One
     worded other than Stop (a subagent's Stop agent) says Stopping… while it stops. */
  function stopButton(e, label) {
    const b = el('button', 'map-act map-stop', label);
    b.type = 'button';
    b.dataset.key = e.key;
    if (label !== 'Stop') b.dataset.busy = 'Stopping…';
    const words = AGENT === 'Codex' ? { ...NO_STOP, ...CODEX_NO_STOP } : AGENT === 'Claude Code' ? { ...NO_STOP, ...CLAUDE_NO_STOP } : NO_STOP;
    const why = e.stop ? '' : e.kind === 'subagent' ? words.subagent : e.pid ? words.proc : words.pid;
    if (why) {
      b.setAttribute('aria-disabled', 'true');
      b.classList.add('off');
      b.title = why;
    } else if (stopping.has(e.key)) {
      b.disabled = true;
      b.title = 'Stopping…';
      if (b.dataset.busy) b.textContent = b.dataset.busy;
    } else if (AGENT !== 'Codex') b.title = e.stop !== 'engine' ? STOP_TIP : e.kind === 'session' ? 'Runs claude stop on it.' : e.kind === 'worker'
      ? P.workerStopTip(caps.hostOs) : e.kind === 'detached' ? STOP_TIP : ENGINE_STOP_TIP;
    /* Codex Plus's Stop has no hover text. */
    return b;
  }
  function withStop(c, e) {
    const w = el('div', 'map-item');
    w.dataset.key = e.key;
    const acts = el('div', 'map-acts');
    acts.append(stopButton(e, 'Stop'));
    w.append(c, acts);
    return w;
  }
  function workItem(e) {
    const cmd = String(e.command || '');
    const named = e.kind === 'run' && !!e.title;
    /* A claude -p worker and a claude --bg session by the name Claude Code gives them, a session without one by its job,
       as Codex Plus titles them. */
    const claude = e.kind === 'claudeWorker' || e.kind === 'claudeBg';
    const whole = claude ? e.title || (e.kind === 'claudeBg' ? e.job : C.commandTitle(cmd)) || MAP_WORDS[e.kind] : named ? e.title : C.commandTitle(cmd);
    /* A background task drawn as a row (taskRow) keeps its title whole, as the Claude Code panel does: the row cuts it
       to its width, and its hover text and its details hold all of it. */
    const title = (e.kind === 'command' && MX && AGENT !== 'Codex' ? whole : cutTo(whole, CMD_SHOWN)) || '(command line not read)';
    const row = e.kind === 'command' ? rowOf(e) : '';
    /* A background command the engine names by its description (Claude Code's) has its command line on its hover. */
    const notes = [cutTo(e.kind === 'command' && e.commandLine ? String(e.commandLine) : cmd, CMD_HOVER)];
    if (e.kind === 'run') notes.push(e.sessionId ? `Session ${e.sessionId}. Once the run is over, open it from the Conversations list.` : 'Its session is not known yet.');
    /* A Claude Code or OpenCode conversation's background task is a row that opens its details (taskRow); a Codex
       conversation's keeps the card Codex's own panel draws, with its Stop under it. */
    if (e.kind === 'command' && MX && AGENT !== 'Codex') return taskRow(e, title, notes);
    if (row) notes.push('Click to show it in the conversation.');
    const kind = kindOf(e);
    const lead = [kind, e.kind === 'claudeBg' && e.job ? `job ${e.job}` : '', e.pid ? `pid ${e.pid}` : ''].filter(Boolean);
    /* Without agent-map-detail.js, a Claude Code conversation's background command says how long it has run, as Claude
       Code Plus writes it; the rest say when they started. */
    const ran = AGENT === 'Claude Code' && e.kind === 'command' && e.startMs > 0;
    const meta = ran ? tickedMeta(() => [...lead, C.spanText(Math.max(0, hostNow() - e.startMs))]) : timedMeta(lead, e.startMs);
    const c = mapCard(e.kind === 'command' ? 'shell' : e.kind, 'working', title, meta, notes.filter(Boolean).join('\n'));
    /* A run's card is not a link: the map lists a run only while it runs, and the session is the run's until it ends. */
    if (e.kind === 'run' && !e.sessionId) c.classList.add('bg-unknown');
    if (row) c.dataset.item = row;
    return withStop(c, e);
  }
  /* What an entry of the map is, on its card: a Claude Code conversation's background task by its kind, as the Claude
     Code panel names it ("shell", "monitor"), the rest by what they are ("background command", "opencode run"). */
  function kindOf(e) {
    return AGENT === 'Claude Code' && e.kind === 'command' ? TASK_WORDS[e.taskKind] || String(e.taskKind || 'shell').replace(/_/g, ' ') : MAP_WORDS[e.kind] || e.kind;
  }
  /* Card `c`, whose second line is `meta`, laid out as the Claude Code panel lays out the row of a subagent or a
     background task (agent-map-detail.css): the second line keeps the first of its parts, or `first` in their place;
     `nums()`, how long it has run and its tokens, goes at the right, one over the other; a chevron ends it. */
  function asRow(c, meta, nums, first) {
    if (typeof meta.parts === 'function') {
      const all = meta.parts;
      meta.parts = () => (first ? [first] : all().slice(0, 1));
      metaParts(meta, meta.parts());
    }
    const right = tickedMeta(nums);
    right.classList.add('map-nums');
    const go = el('span', 'map-go');
    go.append(icon('chevron-right'));
    c.classList.add('map-row');
    c.append(right, go);
    hoverOn(c, [cardTitle(c, meta), nums().filter(Boolean).join(' · ')].filter(Boolean).join(' · '));
  }
  /* A background task of a Claude Code or OpenCode conversation, drawn as the Claude Code panel draws one: its title
     over its kind, how long it has run at the right, and a click that shows its details in the list's place, where its
     Stop is (taskDetail). Its hover text has its command line and its pid. */
  function taskRow(e, title, notes) {
    const meta = el('span', 'map-meta');
    metaParts(meta, [kindOf(e)]);
    const c = mapCard('shell', 'working', title, meta, [...notes, e.pid ? `pid ${e.pid}` : '', 'Click for its details.'].filter(Boolean).join('\n'));
    asRow(c, meta, () => MX.taskNumbers(e, hostNow()));
    c.dataset.detail = e.key;
    const w = el('div', 'map-item');
    w.dataset.key = e.key;
    w.append(c);
    return w;
  }
  /* The background task whose details show in the list's place, from map `m`, or null. */
  function detailTask(m) {
    if (!mapDetail || !MX || AGENT === 'Codex' || !m) return null;
    return listOf(m.background).find((x) => x.key === mapDetail && x.kind === 'command') || null;
  }
  /* A background task's details, in the Claude Code panel's order: how it is doing, its kind and how long it has run;
     the command it runs; its output, once the extension has said what it is; the buttons that show its call in the
     conversation and stop it; and what a Stop that failed says. */
  function taskDetail(e) {
    const out = [tickedMeta(() => [el('span', 'map-state', stopping.has(e.key) ? 'Stopping…' : 'Running'), kindOf(e), MX.taskNumbers(e, hostNow())[0]].filter(Boolean))];
    const cmd = MX.commandOf(e, AGENT);
    if (cmd) out.push(el('pre', 'map-cmdline', `$ ${cmd}`));
    /* Only for a command whose output the extension can read: the part shows once the extension has answered. */
    if (e.outputFile && outputs) {
      const slot = el('div', 'map-out-slot');
      slot.dataset.key = e.key;
      const part = MX.outputPart(outputs.of(e.key), { el, icon, key: e.key, open: !outShut.has(e.key) });
      if (part) slot.append(part);
      out.push(slot);
      outputs.follow(e.key, true);
    }
    const acts = el('div', 'map-acts');
    const row = rowOf(e);
    if (row) {
      const show = el('button', 'map-act map-show', 'Show in conversation');
      show.type = 'button';
      show.dataset.item = row;
      show.title = 'Closes the map and shows the call that started it.';
      acts.append(show);
    }
    const stop = stopButton(e, 'Stop');
    stop.dataset.busy = 'Stopping…';
    if (stopping.has(e.key)) stop.textContent = 'Stopping…';
    acts.append(stop);
    out.push(acts);
    if (stopFailed.has(e.key)) {
      const failed = el('div', 'map-task-fail', MX.STOP_FAILED);
      failed.setAttribute('role', 'alert');
      out.push(failed);
    }
    const box = el('div', 'map-sub map-task-detail');
    box.append(...out);
    return box;
  }
  /* The Output part of the details of task `key`, drawn again where it is, so that the rest of the details stay as they
     are; the output stays at its end while it was scrolled there. */
  function paintOutput(key) {
    const slot = [...bgList.querySelectorAll('.map-out-slot')].find((s) => s.dataset.key === key);
    if (!slot || !MX || !outputs) return;
    const part = MX.outputPart(outputs.of(key), { el, icon, key, open: !outShut.has(key) });
    slot.replaceChildren(...(part ? [part] : []));
    const pre = slot.querySelector('pre.map-out-text');
    if (pre && outAtEnd) pre.scrollTop = pre.scrollHeight;
  }
  /* A subagent's card. A Codex conversation's are drawn as Codex Plus draws them: the dot (green while it works, a
     green ring while only work it started runs, red while it waits, none once it has stopped), "active now" or
     "active 5m ago", an envelope while it has a reply nobody has read, and no Stop; a click opens it in a tab. A Claude
     Code or OpenCode conversation's are drawn as the Claude Code panel draws them: a click opens its details, which
     hold its Stop agent; one that ended with a report (Claude Code's background subagents) shows the report there. */
  function subItem(e) {
    const title = cutTo(e.title || (AGENT === 'Codex' ? '(untitled)' : 'Subagent'), CMD_SHOWN);
    const ago = (ms) => (KIT ? KIT.age(ms, hostNow()) : '');
    if (AGENT !== 'Codex') {
      /* As the Claude Code panel writes them: a running one says its latest step, how long it has run and its tokens; an
         ended one how it ended, how long it ran and its tokens. */
      const waiting = !e.ended && subWaiting(e);
      const meta = e.ended ? tickedMeta(() => C.endedSubagentMeta(e)) : tickedMeta(() => C.runningSubagentMeta(e, subStep(e), hostNow(), subWaiting(e)));
      const c = mapCard('subagent', waiting ? 'waiting' : subDot(e), title, meta, e.ended && e.summary ? SUB_REPORT_NOTE : 'Click for its details.');
      if (MS && MS.finished(e)) c.querySelector('.map-dot').classList.add('dot-done');
      /* While its step shows in place of Working, the word is still there for a screen reader, as on the panel's card. */
      if (!e.ended && !waiting && subStep(e)) c.querySelector('.map-line').append(el('span', 'map-said', 'Working'));
      /* A row, as on the panel: how it is doing at the left, how long it has run and its tokens at the right. One that
         handed back its report while a command of its own runs waits on that work (the map's `parked`). */
      if (MX) asRow(c, meta, () => MX.subNumbers(e, hostNow(), C.tokenText), ML ? ML.rowWord(e, waiting) : !e.ended && !waiting && e.parked === true ? MX.PARKED : '');
      c.dataset.detail = e.key;
      return c;
    }
    const row = e.source ? '' : rowOf(e);
    const meta = e.lastActiveMs > 0 ? tickedMeta(() => [C.activeText(e.lastActiveMs, ago)]) : timedMeta([], e.startMs);
    /* As Codex Plus: the thread's own title first where it is not the name, and the card a button that opens it. */
    const note = [e.threadTitle && e.threadTitle !== e.title ? e.threadTitle : '', !e.source && row ? 'Click to show it in the conversation.' : '', e.unseen ? UNSEEN_NOTE : ''];
    const c = mapCard('subagent', e.dot || 'working', title, meta, note.filter(Boolean).join('\n'), e.source ? 'button' : undefined);
    if (e.source) c.type = 'button';
    if (e.unseen) c.querySelector('.map-line').append(el('span', 'map-env', (agentMap && agentMap.envelope) || '\u{1F4E9}'));
    if (e.source) {
      c.dataset.source = e.source;
      c.dataset.session = e.id;
    } else if (row) c.dataset.item = row;
    return c;
  }
  const subDot = (e) => (!e.ended ? e.dot || 'working' : e.status === 'failed' ? 'failed' : 'idle');
  /* Whether the subagent `childId` waits on a request of its own that is not answered yet. */
  function childWaits(childId) {
    return !!childId && [...nodes.values()].some((n) => n.item && (n.item.kind === 'permission' || n.item.kind === 'question') && !n.item.decision
      && n.item.subagent && n.item.subagent.childId === childId);
  }
  /* A subagent's call row on a Claude Code page (CLR.paintAgent): whether a request of its waits, whether the agent map
     says it waits on work of its own, its start and end times, and its icon, which opens its details on the map while
     the map lists it. Drawn again as the map changes (the agentMap message). */
  function paintAgentRow(entry, item) {
    const child = item && item.child;
    const id = String((child && child.childId) || (item && item.toolId) || '');
    const sub = child && agentMap && id ? listOf(agentMap.subagents).find((x) => x && String(x.id) === id) : null;
    CLR.paintAgent(entry, item, {
      waits: !!child && childWaits(child.childId),
      parked: !!sub && sub.parked === true,
      times: child && child.since ? `${stamp(child.since)}${child.ended ? `→${clock(child.ended)}` : ''}` : '',
      show: sub ? () => { bgEl.open = true; showDetail(sub.key); } : null,
    });
  }
  /* Draws again the row of the call that started the subagent a request (`item`) is from, once the request's row is
     drawn: that call's line says whether the subagent waits on a request (childWaits()), and an update draws the call's
     row before the request's, which is shown below it. */
  function refillChildCalls(item) {
    const childId = AGENT === 'Claude Code' && item && (item.kind === 'permission' || item.kind === 'question') && item.subagent ? item.subagent.childId : '';
    if (!childId) return;
    for (const entry of nodes.values()) {
      const it = entry.item;
      if (!it || it.kind !== 'tool' || !it.child || it.child.childId !== childId) continue;
      try { fill(entry, it); } catch (err) { turnBroke(it, err); }
    }
  }
  /* Whether subagent `e` waits on a request of its own that is not answered yet (a request's `subagent`). */
  const subWaiting = (e) => [...nodes.values()].some((n) => n.item && (n.item.kind === 'permission' || n.item.kind === 'question') && !n.item.decision
    && n.item.subagent && n.item.subagent.childId === e.id);
  /* How a subagent that ended ended, and how long ago: "finished · 5m ago". */
  /* The call in the log a subagent was started by, and its steps there (view-model childView): a call's `child`, or the
     subagent's own row. */
  function subRow(e) {
    const row = rowOf(e);
    const entry = row ? nodes.get(row) : null;
    const item = entry && entry.item ? entry.item : null;
    const child = item ? (item.kind === 'subagent' ? item : item.child) : null;
    return { row: entry ? row : '', item, child: child && typeof child === 'object' ? child : null };
  }
  /* A running subagent's latest step, from its own steps in the log: "Bash · Sleep for 12 seconds", or its last line of
     text; '' before it has one. */
  function subStep(e) {
    const { child } = subRow(e);
    const steps = child && Array.isArray(child.entries) ? child.entries : [];
    const last = steps[steps.length - 1];
    if (last && last.kind === 'tool') return [String(last.name || 'tool'), String(last.summary || '')].filter(Boolean).join(' · ');
    return child && child.last ? String(child.last) : '';
  }
  /* The kinds of subagent the Claude Code panel's details leave unnamed. */
  const SUB_DEFAULT_KINDS = Object.freeze(['general-purpose', 'worker']);
  /* Field `name` of the input of the call a subagent was started by (P.inputField). */
  const inputField = (item, name) => P.inputField(item && item.input, name);
  /* A subagent's details, which take the list's place, in the Claude Code panel's order: how it is doing, for how long
     and its tokens, its kind and the model it runs on, its last step while it works, its report once it ended with one,
     the prompt it was given, its tool calls, and the buttons that show its call in the conversation, open its transcript
     where the engine names the file, and stop it. */
  function subDetail(e) {
    const { row, item, child } = subRow(e);
    const out = [];
    /* Needs input while a request of its own waits, as on its card and the Claude Code panel's details; with
       claude-map-look.js, Waiting on background work while it waits on a command of its own, and the word in the
       strong ink and a semibold weight, as the panel's new look writes it there. */
    const word = () => (e.ended ? SUB_STATE[e.status] || 'Finished' : subWaiting(e) ? 'Needs input' : ML && MX && e.parked === true ? MX.PARKED : 'Working');
    const state = () => [ML ? el('span', 'map-state', word()) : word(),
      e.startMs > 0 ? seconds((e.ended && e.endMs > e.startMs ? e.endMs : hostNow()) - e.startMs) : '', C.tokenText(e)].filter(Boolean);
    out.push(tickedMeta(state));
    const type = inputField(item, 'subagent_type');
    /* Its kind but for the default ones, the model it runs on where the engine names it, and whether its task runs in the
       background or the foreground once the engine says (`backgrounded`), else background where its call asked for it:
       "Sonnet 5.5 · background", as the Claude Code panel's. */
    const place = e.backgrounded === true ? 'background' : e.backgrounded === false ? 'foreground' : inputField(item, 'run_in_background') === true ? 'background' : '';
    const kind = [typeof type === 'string' && !SUB_DEFAULT_KINDS.includes(type) ? type : '', e.model ? P.modelLabel(e.model) : '', place].filter(Boolean);
    if (kind.length) {
      const meta = el('span', 'map-meta');
      metaParts(meta, kind);
      out.push(meta);
    }
    if (!e.ended && child && child.last) {
      const now = el('div', 'map-sub-now');
      now.append(el('span', 'map-sub-label', 'Now'), el('span', 'map-sub-step', child.last));
      out.push(now);
    }
    /* On a Claude Code or OpenCode page its report is formatted under Show as written, as the Claude Code panel's new
       look shows it, which way it shows kept across redraws (claude-report-view.js). With claude-map-look.js, as the
       panel's new look shows them: the prompt shut until it is opened, and each tool call after a dot of how it ended,
       by the name the panel gives it, with that end in words where it is not Done. */
    const RVW = AGENT !== 'Codex' ? window.ClaudeReportView : null;
    const writtenKey = `${e.key}:written`;
    if (e.ended && e.summary && RVW) {
      out.push(RVW.report(document, String(e.summary), { written: unfolded.has(writtenKey), render: (t, s) => renderMarkdown(t, s),
        toggled: (w) => { if (w) unfolded.add(writtenKey); else unfolded.delete(writtenKey); } }));
    } else if (e.ended && e.summary) out.push(el('pre', 'map-full', String(e.summary)));
    const prompt = item && typeof item.prompt === 'string' ? item.prompt : inputField(item, 'prompt');
    if (typeof prompt === 'string' && prompt) out.push(subFold(`${e.key}:prompt`, 'Prompt', [el('pre', 'map-full', prompt)], !ML));
    const tools = child && Array.isArray(child.entries) ? child.entries.filter((x) => x && x.kind === 'tool') : [];
    if (tools.length) {
      const list = el(ML ? 'ul' : 'ol', `map-tools${ML ? ' map-calls' : ''}`);
      for (const t of tools) {
        const li = el('li', `map-tool state-${t.state || 'done'}`);
        if (ML) {
          const end = ML.callEnd(t, !e.ended);
          li.dataset.end = end;
          const words = el('span', 'map-tool-words');
          words.append(el('span', 'map-tool-name', ML.callName(t.name)));
          /* A Read says the name of its file, a link that opens it, as the panel's does. */
          if (t.name === 'Read' && t.path) {
            const link = el('a', 'map-tool-sum map-tool-file', ML.fileName(t.path));
            link.href = '#';
            link.dataset.path = String(t.path);
            link.title = String(t.path);
            words.append(' ', link);
          } else if (t.summary && !ML.callAlone(t.name)) words.append(' ', el('span', 'map-tool-sum', String(t.summary)));
          li.append(el('span', 'map-tool-dot'), words);
          if (end && end !== 'Done') li.append(el('b', 'map-tool-end', end));
          list.append(li);
          continue;
        }
        li.append(el('span', 'map-tool-name', String(t.name || 'tool')));
        if (t.summary) li.append(el('span', 'map-tool-sum', String(t.summary)));
        list.append(li);
      }
      out.push(subFold(`${e.key}:tools`, `Tool calls (${tools.length})`, [list], true));
    }
    /* One that ended whose call is in the log with none of its steps, its transcript not read (gone, or never written),
       says so where its steps would be, in the words of the Claude Code panel's details. */
    if (AGENT !== 'Codex' && row && e.ended && !(child && ((child.entries || []).length || child.dropped))) {
      const none = el('div', 'map-sub-none', 'This agent’s transcript isn’t available.');
      none.setAttribute('role', 'status');
      out.push(none);
    }
    const acts = el('div', 'map-acts');
    /* The Claude Code panel's details have no way to the call; without this one the map would have none. */
    if (row) {
      const show = el('button', 'map-act map-show', 'Show in conversation');
      show.type = 'button';
      show.dataset.item = row;
      show.title = 'Closes the map and shows the call that started it.';
      acts.append(show);
    }
    if (e.transcript) {
      const open = el('button', 'map-act map-transcript', 'Open transcript');
      open.type = 'button';
      open.dataset.path = e.transcript;
      open.title = 'Opens the record of its steps in an editor.';
      acts.append(open);
    }
    if (!e.ended) acts.append(stopButton(e, 'Stop agent'));
    if (acts.childNodes.length) out.push(acts);
    const box = el('div', 'map-sub');
    box.append(...out);
    return box;
  }
  /* A part of a subagent's details that opens to show `body`, kept open or shut across redraws by `key`; `open` is how
     it starts. */
  function subFold(key, label, body, open) {
    const d = el('details', 'map-task map-sub-fold');
    d.dataset.key = key;
    d.open = unfolded.has(key) || (!!open && !unfolded.has(`${key}:shut`));
    d.append(el('summary', '', label), ...body);
    return d;
  }
  /* A card's second line made by `parts()`, which tickMap() calls again as the times in it grow. */
  function tickedMeta(parts) {
    const meta = el('span', 'map-meta');
    meta.parts = parts;
    meta.dataset.ticked = '1';
    metaParts(meta, parts());
    return meta;
  }
  /* A card that opens to show `body` under it, a text whole or the nodes given: the card is the summary of a details
     element, whose key keeps it open across redraws. `parts` is the second line's parts, or a function that makes them
     again at each tick. */
  function foldCard(kind, dot, title, parts, key, body) {
    const d = el('details', 'map-fold');
    d.dataset.key = key;
    if (unfolded.has(key)) d.open = true;
    let meta;
    if (typeof parts === 'function') meta = tickedMeta(parts);
    else { meta = el('span', 'map-meta'); metaParts(meta, parts); }
    const c = mapCard(kind, dot, title, meta, '', 'summary');
    c.querySelector('.map-line').append(el('span', 'map-more', '▸'));
    if (Array.isArray(body)) {
      const box = el('div', 'map-body-of');
      box.append(...body);
      d.append(c, box);
    } else if (AGENT === 'Codex') {
      /* Codex Plus sets a card's whole text a step in, in a box of its own. */
      const wrap = el('div', 'map-full-wrap');
      wrap.append(el('pre', 'map-full', body));
      d.append(c, wrap);
    } else d.append(c, el('pre', 'map-full', body));
    return d;
  }
  /* A command a terminal reaches a claude --bg session with, as a button that copies it. */
  function copyButton(text) {
    const b = el('button', 'map-act map-copy', text);
    b.type = 'button';
    b.dataset.copy = text;
    b.title = 'Copy to the clipboard';
    return b;
  }
  /* A detached command the engine reported: its program and main arguments, its pid, when it started, and the
     claude -p worker that left it. */
  /* Both as Claude Code Plus draws them: "pid 4242 · started 14:05 · 5 min · by worker abcd1234". */
  function detachedItem(e) {
    const cmd = String(e.command || '');
    const title = cutTo(String(e.title || '') || C.commandTitle(cmd), CMD_SHOWN) || '(command line not read)';
    const meta = timedMeta([`pid ${e.pid}`], e.startMs, e.byWorker ? [`by worker ${String(e.byWorker).slice(0, 8)}`] : []);
    return withStop(mapCard('detached', 'working', title, meta, cutTo(cmd, CMD_HOVER)), e);
  }
  /* A claude -p session: its name, or the start of its session id; its pid, when it started and for how long; and its
     session and state for the hover text. */
  function workerItem(e) {
    const id = String(e.sessionId || '');
    const note = `claude -p session ${id || '(not known yet)'} · ${WORKER_STATE[e.state] || e.state || 'state unknown'}`;
    const title = cutTo(String(e.title || '') || (id ? id.slice(0, 8) : 'claude -p'), CMD_SHOWN);
    return withStop(mapCard('worker', e.state === 'idle' ? 'background' : 'working', title, timedMeta([`pid ${e.pid}`], e.startMs, []), note), e);
  }
  /* A claude --bg session: what it waits for, what it is doing, its result once ended, its task, and the two commands
     that reach it from a terminal. One that ended stays, with how it ended. */
  function sessionItem(s) {
    const ago = (ms) => (KIT ? KIT.age(ms, hostNow()) : '');
    const body = [];
    if (s.needs) body.push(el('div', 'map-warn', `Waiting for you: ${s.needs}`));
    if (!s.ended && s.detail) body.push(el('div', 'map-detail', s.detail));
    if (s.ended) body.push(el('pre', 'map-full', s.result || 'No result was recorded.'));
    if (s.task) {
      const t = el('details', 'map-task');
      t.append(el('summary', '', 'Task'), el('pre', 'map-full', s.task));
      body.push(t);
    }
    const cmds = el('div', 'map-acts');
    cmds.append(copyButton(`claude attach ${s.id}`), copyButton(`claude logs ${s.id}`));
    body.push(cmds);
    const d = foldCard('session', C.sessionDot(s), cutTo(String(s.title || '') || s.id, CMD_SHOWN), () => C.sessionMeta(s, ago), s.key, body);
    return s.ended ? d : withStop(d, s);
  }
  /* A prompt the conversation scheduled: orange while it will be delivered, grey with the reason when it will not. */
  function scheduledItem(x) {
    const ago = (ms) => (KIT ? KIT.age(ms, hostNow()) : '');
    const d = foldCard('scheduled', x.armed ? 'timer' : 'idle', cutTo(C.firstLine(x.prompt), CMD_SHOWN) || '(the prompt was not recorded)', () => C.scheduledMeta(x, ago), x.key,
      String(x.prompt || ''));
    const card = d.querySelector('.map-card');
    card.title = [x.armed ? '' : x.durable ? 'Will not be delivered: no Claude Code runs in this project to deliver it.'
      : 'Will not be delivered: the Claude Code process that scheduled it no longer runs.', [x.cron, x.id].filter(Boolean).join(' · ')].filter(Boolean).join('\n');
    return d;
  }
  /* `card` with a button for each of `actions` under it, which ask the extension to do that to the entry `key`. */
  function withActs(card, key, actions) {
    const w = el('div', 'map-item');
    w.dataset.key = key;
    const acts = el('div', 'map-acts');
    for (const a of actions.filter((x) => ACT_WORDS[x])) {
      const b = el('button', 'map-act', ACT_WORDS[a]);
      b.type = 'button';
      b.dataset.key = key;
      b.dataset.act = a;
      /* Codex Plus's buttons on the map have no hover text. */
      if (AGENT !== 'Codex') b.title = ACT_TIPS[a];
      if (acting.has(key)) b.disabled = true;
      acts.append(b);
    }
    w.append(card, acts);
    return w;
  }
  function wakeupItem(w) {
    const stamp = (ms) => (KIT ? KIT.stamp(ms, false) : '');
    const card = foldCard('wakeup', w.paused ? 'idle' : 'timer', cutTo(C.firstLine(w.prompt), CMD_SHOWN) || '(no prompt)', C.wakeupMeta(w, stamp), w.key,
      String(w.prompt || ''));
    return withActs(card, w.key, ['remove']);
  }
  function goalItem(g) {
    const card = foldCard('goal', 'idle', cutTo(C.firstLine(g.objective), CMD_SHOWN) || '(no objective)', C.goalMeta(g), g.key, String(g.objective || ''));
    return withActs(card, g.key, Array.isArray(g.actions) ? g.actions : []);
  }
  /* The conversation's own card shows the model and the context in use, or its state when neither is known; its title,
     or ME_NAME without one. A Claude Code or OpenCode conversation's is a row, as the Claude Code panel's is: its dot
     (meDot) and its title, then "Main agent", the model as the model button names it and the context in use, 0 tokens
     before the first reply ("Main agent · Opus 5.5 · 23.6k tokens in context"), and a chevron at its right; a click
     shows its details (meDetail). A Codex conversation's is the card Codex Plus draws. */
  function meItem(m) {
    const me = m.me && typeof m.me === 'object' ? m.me : {};
    const bits = [];
    const model = AGENT !== 'Codex' ? mapModelName() : head && head.model ? head.model.short || head.model.name || head.model.id : '';
    if (model) bits.push(model);
    if (AGENT !== 'Codex' && KIT) bits.push(meTokens());
    else if (head && head.contextUsed > 0 && KIT) bits.push(`${KIT.kfmt(head.contextUsed)} tokens in context`);
    const meta = el('span', 'map-meta');
    metaParts(meta, [...(AGENT !== 'Codex' ? ['Main agent'] : []), ...(bits.length ? bits : [ME_STATE[me.dot] || ''])]);
    const c = mapCard('me', AGENT !== 'Codex' ? meDot(me, m) : me.dot || 'stopped', me.title || ME_NAME, meta, AGENT !== 'Codex' ? 'Click for its details.' : '');
    if (AGENT === 'Codex') return c;
    const go = el('span', 'map-go');
    go.append(icon('chevron-right'));
    c.classList.add('map-main');
    c.append(go);
    c.dataset.detail = ME_KEY;
    return c;
  }
  /* The context this conversation uses, as the Claude Code panel's card and details write it: "0 tokens in context"
     before the first reply. */
  const meTokens = () => `${KIT.kfmt(head && head.contextUsed > 0 ? head.contextUsed : 0)} tokens in context`;
  /* The dot of a Claude Code or OpenCode conversation's row and of its details. A Claude Code conversation's is the one the
     Claude Code panel draws there (claude-map-states.js meDot). An OpenCode conversation's is its tab's dot, as
     OpenCode Agent Plus drew it: red while a request waits on you, a ring while only work it started runs. */
  const meDot = (me, m) => (MS ? MS.meDot(me, entriesOf(m), m ? listOf(m.subagents) : []) : ['working', 'waiting', 'background'].includes(me.dot) ? me.dot : 'stopped');
  /* A subagent's state as the Claude Code panel counts it in this conversation's details (ME_COUNTS). */
  const subState = (e) => (e.ended ? (e.status === 'failed' ? 'failed' : e.status === 'stopped' ? 'stopped' : 'finished')
    : subWaiting(e) ? 'waiting' : e.parked === true ? 'parked' : 'working');
  /* A Claude Code or OpenCode conversation's details, which take the list's place as a subagent's do, in the Claude
     Code panel's order: Working while its turn runs, else Idle, with the model and the context in use; then, once it has
     subagents, how many, and how many are in each state, each after its dot. */
  function meDetail(m) {
    const me = m.me && typeof m.me === 'object' ? m.me : {};
    const facts = el('span', 'map-meta map-me-facts');
    metaParts(facts, [el('span', 'map-state', me.dot === 'working' || me.dot === 'waiting' ? 'Working' : 'Idle'), mapModelName(), KIT ? meTokens() : '']);
    const out = [facts];
    const subs = listOf(m.subagents);
    if (subs.length) {
      out.push(el('div', 'map-counts', `${subs.length} ${subs.length === 1 ? 'agent' : 'agents'}`));
      const by = {};
      for (const e of subs) { const s = subState(e); by[s] = (by[s] || 0) + 1; }
      for (const [state, word, dot] of ME_COUNTS) {
        if (!by[state]) continue;
        const line = el('div', 'map-status');
        line.dataset.status = state;
        line.append(el('span', `map-dot dot-${dot}`), `${by[state]} ${state === 'waiting' && by[state] > 1 ? 'need input' : word}`);
        out.push(line);
      }
    }
    const box = el('div', 'map-sub map-me-detail');
    box.append(...out);
    return box;
  }
  /* The top of a Claude Code or OpenCode conversation's map, as the Claude Code panel's new look lays it out: how many
     subagents there are, or, with no subagent and no background task, that they show here while they run; then this
     conversation's row with its subagents' rows under it, joined to it by lines, without a section heading. */
  function mapTree(m, subs) {
    const out = [];
    const words = subs.length ? `${subs.length} ${subs.length === 1 ? 'agent' : 'agents'}` : listOf(m.background).length ? '' : MAP_EMPTY;
    if (words) out.push(el('div', 'map-intro', words));
    const tree = el('div', 'map-section map-me map-tree');
    tree.append(meItem(m));
    if (subs.length) {
      const kids = el('div', 'map-section map-agents map-children');
      kids.setAttribute('role', 'group');
      kids.setAttribute('aria-label', SUBS_LABEL);
      for (const e of subs) {
        const k = el('div', 'map-child');
        k.append(subItem(e));
        kids.append(k);
      }
      tree.append(kids);
    }
    out.push(tree);
    return out;
  }
  /* Section `s` under the line the Claude Code panel's new look draws over a group of its rows ("2 background tasks")
     in place of its heading, whose hover text it keeps. */
  function plainHead(s, words) {
    const hd = s.querySelector(':scope > .map-head');
    if (hd) {
      hd.className = 'map-head map-plain';
      hd.replaceChildren(words);
    }
    s.classList.add('map-tasks');
    return s;
  }
  /* The model of the last reply, or the one chosen, by the name the model button gives it (paintModelBtn): a Claude Code
     page's Default by the model the program resolves it to, as the Claude Code panel's card names it, "Opus 5.5". */
  function mapModelName() {
    const id = (head && head.model && head.model.id) || modelSel.dataset.current || '';
    if (!id) return '';
    const known = models.list.find((x) => x.id === id) || models.list.find((x) => x.id === C.listedCurrent(models.list, id));
    const named = MN ? MN.pillName(known || MN.defaultFor(models.list, id)) : '';
    return named || (known && listedName(known)) || (AGENT === 'OpenCode' ? id : P.modelLabel(id));
  }
  /* `cmd`, when given, goes before the label in a code font that keeps its case: "claude --bg SESSIONS". */
  function mapSection(cls, label, count, note, items, cmd) {
    const s = el('div', `map-section ${cls}`);
    const hd = el('div', `map-head${count == null ? ' own' : ''}`);
    if (cmd) hd.append(el('code', 'map-cmd', cmd));
    hd.append(el('span', 'map-label', label));
    if (count != null) hd.append(el('span', 'map-badge', String(count)));
    if (note) hoverOn(hd, note);
    s.append(hd, ...items);
    return s;
  }
  function mapDialog(m) {
    const dlg = el('div', 'map-dialog');
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-label', 'Agent map');
    dlg.tabIndex = -1;
    const shut = el('button', 'map-close');
    shut.type = 'button';
    /* Codex Plus's has no hover text. */
    if (AGENT !== 'Codex') shut.title = 'Close';
    shut.setAttribute('aria-label', 'Close');
    shut.append(icon('close'));
    const top = el('div', 'map-top');
    const body = el('div', 'map-body');
    body.dataset.view = mapDetail;
    const subs = listOf(m.subagents);
    const shown = mapDetail ? subs.find((s) => s.key === mapDetail) : null;
    if (shown) {
      /* A subagent's details, as the Claude Code panel draws them: a way back to the list, its dot and its title. */
      const back = el('button', 'map-back');
      back.type = 'button';
      back.title = 'Back to the agent map';
      back.setAttribute('aria-label', 'Back to the agent map');
      back.append(icon('chevron-left'));
      top.append(back, el('span', `map-dot dot-${subDot(shown)}${MS && MS.finished(shown) ? ' dot-done' : ''}`), el('h3', 'map-title', shown.title || 'Subagent'), shut);
      body.append(subDetail(shown));
      dlg.append(top, body);
      return dlg;
    }
    if (AGENT !== 'Codex' && mapDetail === ME_KEY) {
      /* This conversation's details, drawn the same way. */
      const me = m.me && typeof m.me === 'object' ? m.me : {};
      const back = el('button', 'map-back');
      back.type = 'button';
      back.title = 'Back to the agent map';
      back.setAttribute('aria-label', 'Back to the agent map');
      back.append(icon('chevron-left'));
      top.append(back, el('span', `map-dot dot-${meDot(me, m)}`), el('h3', 'map-title', me.title || ME_NAME), shut);
      body.append(meDetail(m));
      dlg.append(top, body);
      return dlg;
    }
    const task = detailTask(m);
    if (task) {
      /* A background task's details, drawn the same way. */
      const back = el('button', 'map-back');
      back.type = 'button';
      back.title = 'Back to the agent map';
      back.setAttribute('aria-label', 'Back to the agent map');
      back.append(icon('chevron-left'));
      top.append(back, el('span', 'map-dot dot-working'), el('h3', 'map-title map-task-title', C.commandTitle(String(task.command || '')) || kindOf(task)), shut);
      body.append(taskDetail(task));
      dlg.append(top, body);
      return dlg;
    }
    top.append(el('h3', 'map-title', 'Agent map'), shut);
    const wakes = listOf(m.wakeups);
    if (AGENT === 'Codex') {
      body.append(mapSection('map-me', 'This conversation', null, '', [meItem(m)]));
      if (subs.length) body.append(mapSection('map-agents', SUBS_LABEL, subs.length, SUBS_NOTE, subs.map(subItem)));
    } else body.append(...mapTree(m, subs));
    if (AGENT === 'Claude Code') {
      /* As Claude Code Plus lays it out: the tasks Claude Code runs, the commands that left it, the scheduled prompts,
         the claude -p workers, and the claude --bg sessions, newest first. */
      const tasks = listOf(m.background), away = listOf(m.detached), sched = listOf(m.scheduled), workers = listOf(m.workers), bgs = listOf(m.sessions);
      if (tasks.length) body.append(plainHead(mapSection('map-work', 'Background tasks', tasks.length, TASKS_NOTE, tasks.map(workItem)), `${tasks.length} background ${tasks.length === 1 ? 'task' : 'tasks'}`));
      if (away.length) body.append(mapSection('map-detached', 'Detached commands', away.length, DETACHED_NOTE, away.map((e) => (e.id ? detachedItem(e) : workItem(e)))));
      if (sched.length) body.append(mapSection('map-scheduled', 'Scheduled prompts', sched.length, SCHEDULED_NOTE, sched.map(scheduledItem)));
      if (workers.length) body.append(mapSection('map-workers', 'sessions', workers.length, WORKER_NOTE, workers.map(workerItem), 'claude -p'));
      if (bgs.length) {
        const by = {};
        for (const s of bgs) { const w = C.SESSION_WORDS[s.state] || s.state; by[w] = (by[w] || 0) + 1; }
        const now = Object.entries(by).map(([w, n]) => `${n} ${w}`).join(', ');
        body.append(mapSection('map-sessions', 'sessions', bgs.length, `${BG_NOTE}${now ? ` Now ${now}.` : ''}`, bgs.slice().reverse().map(sessionItem), 'claude --bg'));
      }
    } else {
      /* On a Codex page the commands Codex still runs after their turn are its Background processes, as on Codex's
         overview panel, each card with Stop all background terminals (codex-composer.js). */
      const terminals = CX ? listOf(m.background).filter((e) => e.kind === 'command') : [];
      const work = [...listOf(m.detached), ...listOf(m.background).filter((e) => !terminals.includes(e)), ...listOf(m.runs), ...listOf(m.codexExec),
        ...listOf(m.claudeWorkers), ...listOf(m.claudeBg)];
      if (terminals.length) body.append(mapSection('map-terminals', 'Background processes', terminals.length, CX.TERMINALS_NOTE, terminals.map((e) => CX.withStopAll(workItem(e), e.key))));
      if (work.length) body.append(mapSection('map-work', 'Work left running', work.length, WORK_NOTE, work.map(workItem)));
    }
    if (wakes.length) body.append(mapSection('map-wakeups', 'Wake-ups', wakes.length, WAKE_NOTE, wakes.map(wakeupItem)));
    if (m.goal && typeof m.goal === 'object') body.append(mapSection('map-goal', 'Goal', 1, GOAL_NOTE, [goalItem(m.goal)]));
    dlg.append(top, body);
    return dlg;
  }
  /* The map as the page shows it: without the detached commands while agentTower.chat.detachedCommands is off (the
     page part 'detachedCommands'), and without the claude --bg sessions and claude -p workers while
     agentTower.chat.backgroundSessions is off, as Claude Code Plus's settings hide them; null when nothing is left. */
  function shownMap(m) {
    if (!m) return m;
    const off = (document.body.dataset.off || '').split(' ');
    const drop = [...(off.includes('detachedCommands') ? ['detached'] : []), ...(off.includes('backgroundSessions') ? ['sessions', 'workers'] : [])]
      .filter((k) => listOf(m[k]).length);
    if (!drop.length) return m;
    const v = { ...m };
    for (const k of drop) v[k] = [];
    const rest = ['background', 'detached', 'runs', 'subagents', 'codexExec', 'claudeWorkers', 'claudeBg', 'workers', 'sessions', 'scheduled', 'wakeups'].some((k) => listOf(v[k]).length);
    return rest || v.goal ? v : null;
  }
  /* When you last sent a message of your own, 0 before the first. */
  function lastAskedAt() {
    const own = userEntries.filter((u) => u.item && !u.item.sender && !u.item.supervisor && !u.item.wakeup && !u.item.synthetic);
    return own.length ? Number(own[own.length - 1].item.at) || 0 : 0;
  }
  /* /workflows and /tasks open the agent map, also while nothing runs in the background, as Claude Code's panel opens
     it then: with this conversation's card alone (C.soloMap) and no pill under the box, until it closes. */
  let soloOpen = false;
  function openMap() {
    if (bgEl.hidden) { soloOpen = true; drawMap(); }
    if (!bgEl.hidden) bgEl.open = true;
  }
  function drawMap() {
    const m = C.pillMap(shownMap(agentMap), inTurn, head);
    paintMap(m || (soloOpen ? C.soloMap(head) : null), !m);
  }
  /* Draws map `m`, `solo` for the one /workflows and /tasks open while nothing runs in the background. */
  function paintMap(m, solo) {
    bgEl.hidden = !m;
    bgEl.classList.toggle('solo', solo && !!m);
    /* The details of a subagent or a background task the map no longer lists give way to the list; the output of a task
       is asked for only while its details show. */
    if (mapDetail && !(m && ((AGENT !== 'Codex' && mapDetail === ME_KEY) || listOf(m.subagents).some((s) => s.key === mapDetail) || detailTask(m)))) mapDetail = '';
    if (outputs && !detailTask(m)) outputs.stop();
    if (stopFailed.size) {
      const keys = new Set(entriesOf(m).map((x) => x.key));
      for (const k of [...stopFailed]) if (!keys.has(k)) stopFailed.delete(k);
    }
    if (!m) {
      bgEl.open = false;
      bgList.replaceChildren();
      return;
    }
    /* A Claude Code page tells of subagents that failed since your last message, as the Claude Code panel's pill does. */
    const failures = AGENT === 'Claude Code' ? C.mapFailures(m, lastAskedAt()) : 0;
    const dot = C.mapDot(m, inTurn, failures, AGENT) || 'working';
    bgEl.dataset.dot = dot;
    bgSum.textContent = C.mapSummary(m, AGENT, inTurn, failures);
    /* A Claude Code page counts its work as Claude Code Plus does over Claude Code's own count (agent-map-detail.js). */
    if (AGENT === 'Claude Code' && MX) bgSum.textContent = MX.pillWords(m, inTurn, failures);
    /* The whole line too, which a narrow pill cuts short; on a Claude Code page, worded as the Claude Code panel words it
       where it says something of the work. A Codex page (CT) keeps its words. */
    const tip = AGENT === 'Claude Code' ? C.claudePillTip(m, failures) || (MS && dot === 'idle' ? MS.idleTip(m) : PILL_TITLE[dot]) : PILL_TITLE[dot];
    bgSum.title = `${bgSum.textContent}\n${tip}`;
    /* With claude-map-look.js, the hover text is the sentence alone, as the Claude Code panel's; and a Claude Code
       page's words are in parts behind the diagram mark, which a squeezed footer shows with the count alone
       (claude-map-look.css), while the whole line is the pill's name. */
    if (ML) {
      const words = bgSum.textContent;
      bgSum.title = ML.pillTip(tip);
      if (AGENT === 'Claude Code') {
        const p = ML.pillParts(words);
        const rest = el('span', 'bg-rest', p.rest);
        rest.dataset.pillRest = '';
        const line = el('span', 'bg-words');
        line.append(p.count, rest, p.tail);
        const mark = el('span', 'bg-mark');
        mark.setAttribute('aria-hidden', 'true');
        bgSum.replaceChildren(mark, line);
        bgSum.setAttribute('aria-label', `${words} · ${tip}`);
      }
    }
    if (CT) CT.pillTip(bgSum, PILL_TITLE[dot]);
    const was = bgList.querySelector('.map-body');
    /* The list keeps where it was scrolled to while a subagent's details show, and the details start at their top. */
    const same = !!was && was.dataset.view === mapDetail;
    if (was && !same && !was.dataset.view) listScroll = was.scrollTop;
    const scrolled = same ? was.scrollTop : mapDetail ? 0 : listScroll;
    const focused = bgList.contains(document.activeElement);
    for (const d of bgList.querySelectorAll('details.map-fold')) {
      if (d.open) unfolded.add(d.dataset.key); else unfolded.delete(d.dataset.key);
    }
    for (const d of bgList.querySelectorAll('details.map-sub-fold')) {
      if (d.open) { unfolded.add(d.dataset.key); unfolded.delete(`${d.dataset.key}:shut`); } else { unfolded.delete(d.dataset.key); unfolded.add(`${d.dataset.key}:shut`); }
    }
    bgList.replaceChildren(mapDialog(m));
    const body = bgList.querySelector('.map-body');
    if (body) body.scrollTop = scrolled;
    const output = bgList.querySelector('pre.map-out-text');
    if (output && outAtEnd) output.scrollTop = output.scrollHeight;
    if (focused) bgList.querySelector('.map-dialog').focus();
    snapMap();
  }
  /* The dialog, centred by flex, can sit a fraction of a pixel off, which blurs its edges and its words: a Codex page
     moves it onto whole device pixels, as Codex Plus does, after each drawing and when the window changes size. */
  function snapMap() {
    if (AGENT !== 'Codex' || !bgEl.open) return;
    const dlg = bgList.querySelector('.map-dialog');
    if (!dlg) return;
    dlg.style.left = '';
    dlg.style.top = '';
    const r = dlg.getBoundingClientRect(), px = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
    const dx = Math.round(r.left * px) / px - r.left, dy = Math.round(r.top * px) / px - r.top;
    if (dx) dlg.style.left = `${dx}px`;
    if (dy) dlg.style.top = `${dy}px`;
  }
  window.addEventListener('resize', snapMap);
  function renderBackground(list) {
    bgItems = listOf(list);
    /* A background command's row has its ring while the command runs (bgRows). */
    const rows = backgroundRows(bgItems);
    for (const id of new Set([...bgRows, ...rows])) {
      const n = nodes.get(id);
      if (n && n.el && n.item && n.item.kind === 'tool') n.el.classList.toggle('bg-runs', rows.has(id));
    }
    bgRows = rows;
    /* A started Monitor's Show output follows whether its watch still runs: the rows drawn running and those that run
       now (monitorLive). */
    if (MST) for (const id of new Set([...liveMonitors, ...rows])) monitorLive(nodes.get(id));
    const key = bgItems.map((b) => `${b.kind}:${b.id}:${b.itemId || ''}`).join('\n');
    if (key === bgKey) return;
    bgKey = key;
    if (agentMap) drawMap();
  }
  /* The times on the map grow every MAP_TICK_MS, and a subagent's running time in its details every second. */
  function setMapTicker() {
    if (mapTicker) clearInterval(mapTicker);
    mapTicker = bgEl.open ? setInterval(tickMap, mapDetail ? 1000 : MAP_TICK_MS) : null;
  }
  /* Shows the details of the subagent or background task `key`, or the list again for ''. */
  function showDetail(key) {
    if (key !== mapDetail) outAtEnd = true;
    mapDetail = key;
    drawMap();
    setMapTicker();
    const dlg = bgList.querySelector('.map-dialog');
    if (dlg) dlg.focus();
  }
  /* The rows of the started Monitors whose Show output was last drawn running (monitorLinks). */
  const liveMonitors = new Set();
  /* The background item of the task call row `item` started, while it runs (head().background), or null. */
  const taskOfRow = (item) => (item && item.id ? bgItems.find((b) => b.kind === 'shell' && b.itemId === item.id) || null : null);
  /* What a started Monitor's line needs (MST.paint): whether its watch runs in the background now, the name of its Show
     output, a click on its words, which opens the call's input and what the program said in an editor, and one on Show
     output, which opens the agent map on the task's details (showTaskOf). */
  function monitorLinks(entry) {
    const it = entry.item || {};
    let input = it.input;
    if (typeof input === 'string') { try { input = JSON.parse(input); } catch (_) { input = null; } }
    const said = input && typeof input === 'object' ? MST.label(input.description, input.command) : '';
    const live = !!taskOfRow(it);
    if (live) liveMonitors.add(it.id); else liveMonitors.delete(it.id);
    return {
      live, said,
      open: () => { if (entry.item) api.postMessage({ type: 'openToolPart', itemId: entry.item.id, part: 'output', whole: true }); },
      show: () => showTaskOf(entry.item),
    };
  }
  /* The agent map, open on the details of the background task call row `item` started; on its list when the map does
     not list that task. */
  function showTaskOf(item) {
    const b = taskOfRow(item);
    if (!b || bgEl.hidden) return;
    const task = agentMap ? listOf(agentMap.background).find((x) => x.kind === 'command' && x.id === b.id) : null;
    bgEl.open = true;
    if (task) showDetail(task.key);
  }
  /* Row `entry`'s OUT box as the line a Bash or PowerShell call `it` that runs on in the background shows in place of
     what the program said of it (BGS.began, from `result`), with its links (MST.paint); false, the box left as it is,
     for any other call or result. The box then has nothing under it: no count, no Open in editor. */
  function backgroundLine(entry, it, result) {
    const began = BGS.began(it.name, result, it.state);
    if (!began || !entry.outPre || !entry.outBox) return false;
    if (window.ClaudeOutTail) window.ClaudeOutTail.clear(entry);
    if (window.ClaudeFailedOut) window.ClaudeFailedOut.clear(entry);
    if (window.ClaudeOutLines) { window.ClaudeOutLines.clear(entry); if (window.ClaudeOutLines.less) window.ClaudeOutLines.less(entry, false); }
    if (OF) OF.foot(entry, false);
    entry.outSteps = false;
    entry.outBox.classList.add('started-line');
    setText(entry, 'outShown', entry.outPre, BGS.line(began));
    MST.paint(entry.outPre, began, monitorLinks(entry));
    entry.outMore.hidden = true;
    entry.outOpen.hidden = true;
    return true;
  }
  /* What the line in call `it`'s OUT box says of its task once it runs in the background, from its result `result`: a
     Monitor's watch (MR.started), a Bash's or a PowerShell's command (BGS.began); null for any other. */
  function startedOf(it, result) {
    if (MR && it.name === 'Monitor') return MR.command(it.input) ? MR.started(result, it.state) : null;
    return BGS ? BGS.began(it.name, result, it.state) : null;
  }
  /* A started Monitor's or background command's line on row `entry` again, after the background work changed: its
     Show output follows whether the task still runs. */
  function monitorLive(entry) {
    const it = entry && entry.item;
    if (!MST || !it || !entry.outPre || !entry.outBox || !entry.outBox.classList.contains('started-line')) return;
    const began = startedOf(it, it.result);
    if (began) MST.paint(entry.outPre, began, monitorLinks(entry));
  }
  bgEl.addEventListener('toggle', () => {
    if (!bgEl.open) {
      if (soloOpen) { soloOpen = false; drawMap(); }
      setMapTicker();
      /* The map opens again on its list. */
      if (mapDetail) { mapDetail = ''; drawMap(); }
      return;
    }
    api.postMessage({ type: 'background' });
    tickMap();
    setMapTicker();
    snapMap();
    const dlg = bgList.querySelector('.map-dialog');
    if (dlg) dlg.focus();
  });
  bgList.addEventListener('click', (e) => {
    if (e.target === bgList || e.target.closest('.map-close')) { bgEl.open = false; return; }
    if (e.target.closest('.map-back')) { showDetail(''); return; }
    const act = e.target.closest('.map-act[data-act]');
    if (act) {
      const key = act.dataset.key || '';
      if (!key || act.disabled || acting.has(key)) return;
      acting.add(key);
      for (const b of bgList.querySelectorAll('.map-act[data-act]')) if (b.dataset.key === key) b.disabled = true;
      api.postMessage({ type: 'mapAction', key, action: act.dataset.act });
      return;
    }
    const copy = e.target.closest('.map-copy');
    if (copy) {
      api.postMessage({ type: 'copy', text: copy.dataset.copy || '' });
      copy.title = 'Copied';
      return;
    }
    const transcript = e.target.closest('.map-transcript');
    if (transcript) { api.postMessage({ type: 'openFile', path: transcript.dataset.path || '', line: 0, col: 0, transcript: true }); return; }
    const toolFile = e.target.closest('.map-tool-file');
    if (toolFile) { e.preventDefault(); api.postMessage({ type: 'openFile', path: toolFile.dataset.path || '', line: 0, col: 0 }); return; }
    /* A background task's Output opens and shuts, and stays so while its details show. */
    const outHead = e.target.closest('.map-out-head');
    if (outHead) {
      const key = outHead.dataset.key || '';
      if (outShut.has(key)) outShut.delete(key); else outShut.add(key);
      paintOutput(key);
      return;
    }
    const stop = e.target.closest('.map-stop');
    if (stop) {
      const key = stop.dataset.key || '';
      if (!key || stop.disabled || stop.getAttribute('aria-disabled') === 'true' || stopping.has(key)) return;
      stopping.add(key);
      /* What a Stop that failed before said goes until this one has failed too. */
      stopFailed.delete(key);
      for (const f of bgList.querySelectorAll('.map-task-fail')) f.remove();
      stop.disabled = true;
      stop.title = 'Stopping…';
      if (stop.dataset.busy) stop.textContent = stop.dataset.busy;
      api.postMessage({ type: 'stopWork', key });
      return;
    }
    const card = e.target.closest('.map-card');
    if (card && card.dataset.detail) { showDetail(card.dataset.detail); return; }
    /* A Codex sub-agent opens in a tab of its own, as Codex Plus opens it. */
    if (card && card.dataset.session) {
      bgEl.open = false;
      api.postMessage({ type: 'openConversation', sourceId: card.dataset.source || '', sessionId: card.dataset.session });
      return;
    }
    const row = e.target.closest('.map-card, .map-show');
    const entry = row && row.dataset.item ? nodes.get(row.dataset.item) : null;
    if (!entry) return;
    /* A row the filter hides, or a call whose progress Main folds away, shows again under All. */
    if ((subView === 'main' && entry.share) || !C.subagentShown(entry.item, subView)) setSubView('all');
    bgEl.open = false;
    scrollLogTo(entry.el, true);
    if (entry.childC && entry.childC.details) entry.childC.details.open = true;
    entry.el.classList.add('flash');
    setTimeout(() => entry.el.classList.remove('flash'), 1200);
  });
  /* Whether the output in a background task's details is scrolled to its end, where new output keeps it. */
  bgList.addEventListener('scroll', (e) => {
    const t = e.target;
    if (t && t.matches && t.matches('pre.map-out-text')) outAtEnd = t.scrollHeight - t.scrollTop - t.clientHeight < 4;
  }, true);
  /* The extension's answers for a background task's details: its output ('taskOutput'), and a Stop that failed, which the
     details then say. The page's own handler further down draws the map again after a failed Stop, so the failure is
     noted here first. */
  window.addEventListener('message', (e) => {
    const m = e && e.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'taskOutput' && outputs) outputs.answer(m);
    else if (m.type === 'stopWork' && m.ok !== true && m.key) stopFailed.add(String(m.key));
  });

  /* ---------- the box over the context ring ---------- */

  /* As on the Claude Code panel with Claude Code Plus, the ring shows a box while the pointer is on it or the keyboard's
     focus reaches it: how much of the context is left until the agent compacts on its own, what a click on the ring
     does, the model and the count, and, when the agent gives them (head.contextDetail), what fills the window by
     category and the instruction files it read, or else the counts by kind of token. A click on the ring opens the
     Context usage dialog (context-usage.js), as the panel's does, with its Compact button where the agent has a compact
     command. A click on the ring does not compact by itself: compacting cannot be undone, and the ring is a small
     button between the / button and the model pill, easy to hit on the way to either. On a Codex page it does, as
     Codex's own meter does, and the box is Codex's (codex-chrome.js). */
  const ctxBox = $('ctxBox');
  /* The swatch colours, one theme chart colour each (chat.css .sw-0 to .sw-5). */
  const SWATCHES = 6;
  let ctxPinned = false;
  let ctxTimer = 0;
  /* The host's last word on the breakdown it was asked for ('contextUsage' { state, reason }): loading, failed or null. */
  let ctxAsk = null;
  /* Set while Esc in the box gives the focus back to the ring, which would open the box again. */
  let ctxRefocus = false;
  const agentHas = (name) => commands.some((c) => c && c.name === name);
  /* Whether the dialog offers to compact: the agent has a compact command, or a request of its own for it. Claude Code
     always has /compact, also before its program has listed its commands with the first reply, so a new conversation's
     ring is named "see usage or compact" as the Claude Code panel names its own. */
  const usageCompacts = () => AGENT === 'Claude Code' || agentHas('compact') || caps.compact === true;
  const CU = window.ChatUsage || null;
  function fillCtxBox() {
    if (CH && CH.fillCtxBox(ctxBox, meterPlan)) return;
    const m = C.contextBox(head, { kfmt: KIT && KIT.kfmt, pct: KIT && KIT.pct });
    const out = [el('div', 'ctx-remaining', CU ? CU.remainingLine(head) : m.remaining)];
    /* The panel's line under it: Enter for the keyboard's focus, a click for the pointer. */
    if (usage) out.push(el('div', 'ctx-remaining ctx-click', CU.hintLine(!ring.matches(':hover') && ring.matches(':focus-visible'), usageCompacts())));
    /* An agent's own counts beyond these, as Codex gives: where it compacts, the reasoning share, the totals. */
    for (const line of R.meterLines(head, optionSels.effort.dataset.current || '', meterPlan)) out.push(el('div', 'ctx-meter', line));
    if (m.figures) {
      const top = el('div', 'ctx-head');
      top.append(el('span', 'ctx-model', m.model), el('span', 'ctx-figures', m.figures));
      out.push(top);
    }
    const asked = P.ctxAskLine(ctxAsk, !!(head && head.contextDetail));
    if (asked) out.push(el('div', 'ctx-status', asked));
    /* Each category's swatch as the Context usage dialog colours it (context-usage.js swatches), else by its place. */
    const sws = CU ? CU.swatches(head) : null;
    const swOf = (label, color) => (sws && sws.has(label) ? sws.get(label) : color >= 0 ? `sw-${color % SWATCHES}` : '');
    if (m.bar.length) {
      const bar = el('div', 'ctx-bar');
      bar.setAttribute('aria-hidden', 'true');
      bar.append(...m.bar.map((x) => {
        const seg = el('span', `ctx-seg ${swOf(x.label, x.color)}`);
        seg.style.width = `${x.width}%`;
        seg.title = x.label;
        return seg;
      }));
      out.push(bar);
    }
    const row = (cls, sw, name, tokens, pct, title) => {
      const r = el('div', `ctx-row${cls ? ` ${cls}` : ''}`);
      r.append(el('span', sw ? `ctx-sw ${sw}` : 'ctx-sw'), el('span', 'ctx-name', name), el('span', 'ctx-tokens', tokens), el('span', 'ctx-pct', pct));
      r.title = title || name;
      return r;
    };
    for (const r of m.rows) out.push(row(r.free ? 'free' : '', r.free ? '' : swOf(r.label, r.color), r.label, r.tokens, r.pct));
    for (const p of m.parts || []) {
      const sec = el('div', 'ctx-section');
      sec.append(el('span', 'ctx-section-name', p.label));
      if (p.since) sec.append(el('span', 'ctx-hint', p.since));
      out.push(sec, row('', '', p.line || p.label, p.tokens, p.pct));
    }
    if (m.memory.length) {
      const sec = el('div', 'ctx-section');
      sec.append(el('span', 'ctx-section-name', 'Memory files'));
      if (agentHas('memory')) sec.append(el('span', 'ctx-hint', '/memory'));
      out.push(sec);
      /* A file in the conversation's folder is named from there, as in the tool rows. */
      for (const f of m.memory) {
        const near = inFolder(f.full);
        out.push(row('file', '', near !== f.full ? near : f.path, f.tokens, '', f.full));
      }
    }
    if (m.agents.length) {
      const sec = el('div', 'ctx-section');
      sec.append(el('span', 'ctx-section-name', 'Custom agents'));
      if (agentHas('agents')) sec.append(el('span', 'ctx-hint', '/agents'));
      out.push(sec);
      for (const a of m.agents) out.push(row('file', '', a.name, a.tokens, ''));
    }
    /* The last call's counts by kind of token, for an agent that gives no account (as the dialog has them). */
    if (m.kinds.length && !(usage && caps.contextUsage)) {
      const kinds = el('div', 'ctx-kinds');
      kinds.append(...m.kinds.map((t) => el('div', 'ctx-kind', t)));
      out.push(kinds);
    }
    ctxBox.replaceChildren(...out);
    /* Only what is left and what a click does, as the panel's box over its ring has them before anything is in use. */
    ctxBox.classList.toggle('ctx-brief', AGENT !== 'Codex' && out.length <= 2);
  }
  /* Above the message box; above the model pill while the ring is not drawn (agentTower.chat.contextUsageThreshold), as
     when /context opens the box. */
  function placeCtxBox() {
    const d = dock.getBoundingClientRect();
    const r = (ring.getClientRects().length ? ring : (modelSel.closest('.model-pill') || modelSel)).getBoundingClientRect();
    /* A Codex conversation's box ends where the meter ends, 6px above it, as Codex Plus places its own. */
    const codex = AGENT === 'Codex';
    /* Another's ends 8px above the message box (6px in a view under 340px), as the Claude Code panel's new look places
       the box over its ring. */
    const c = $('composer').getBoundingClientRect();
    const over = codex ? r.top - 6 : Math.min(r.top - 4, c.top - (window.innerWidth < 340 ? 6 : 8));
    ctxBox.style.bottom = `${Math.round(d.bottom - over)}px`;
    if (codex) {
      ctxBox.style.left = `${Math.round(Math.max(0, Math.min(r.right - d.left - ctxBox.offsetWidth, d.width - ctxBox.offsetWidth)))}px`;
      return;
    }
    /* The panel's own box, up to 286px wide, starts at the message box's left edge in a view under 520px wide and over
       the ring in a wider one; the breakdown ends where that box would end, as Claude Code Plus sets its box over the
       panel's, and stays 8px inside the view. */
    const tip = window.innerWidth < 520 ? c.left : r.left;
    const left = ctxBox.classList.contains('ctx-brief') ? tip : Math.max(8, tip + Math.min(286, d.width) - ctxBox.offsetWidth);
    ctxBox.style.left = `${Math.round(Math.max(Math.min(0, 8 - d.left), Math.min(left - d.left, window.innerWidth - 8 - d.left - ctxBox.offsetWidth)))}px`;
  }
  /* What the work plan has added to the context, as the agent's information box says it (the panel's meterInfo), for a
     conversation whose box has the agent's own rows; asked for when the box opens, at most once in METER_INFO_MS. */
  let meterPlan = '';
  let meterAsked = 0;
  /* Codex Plus asks every 15 seconds at most. */
  const METER_INFO_MS = AGENT === 'Codex' ? 15000 : 30000;
  function askMeterInfo() {
    if (!caps.info || !head || !R.meterLines(head, '').length || Date.now() - meterAsked < METER_INFO_MS) return;
    meterAsked = Date.now();
    api.postMessage({ type: 'meterInfo' });
  }
  function openCtxBox(pin) {
    clearTimeout(ctxTimer);
    if (pin) ctxPinned = true;
    askMeterInfo();
    /* What fills the window, which the agent counts again for each request: the panel asks only when it has changed, and
       not before the conversation has anything in it, when its box says all of the context is left (P.ctxAsksOnOpen). */
    if (caps.contextUsage && P.ctxAsksOnOpen(head, !!lastEntry((e) => e.item && e.item.kind === 'user'))) api.postMessage({ type: 'contextUsage' });
    fillCtxBox();
    ctxBox.hidden = false;
    ring.setAttribute('aria-expanded', 'true');
    placeCtxBox();
  }
  function closeCtxBox() {
    clearTimeout(ctxTimer);
    ctxPinned = false;
    if (ctxBox.hidden) return;
    ctxBox.hidden = true;
    ring.setAttribute('aria-expanded', 'false');
  }
  /* Leaving the ring or the box closes it a moment later, so that the pointer can cross the gap between them; not while
     a click keeps it open, the pointer is back on either, or the keyboard's focus is on the ring or in the box. */
  function leaveCtxBox() {
    clearTimeout(ctxTimer);
    ctxTimer = setTimeout(() => {
      ctxTimer = 0;
      const a = document.activeElement;
      if (ctxPinned || ring.matches(':hover') || ctxBox.matches(':hover') || ctxBox.contains(a) || (a === ring && ring.matches(':focus-visible'))) return;
      closeCtxBox();
    }, 200);
  }
  /* A Codex conversation's box opens once the pointer has rested on the meter for CTX_OPEN_MS, as Codex Plus opens its
     own, so a pointer passing over opens nothing. */
  const CTX_OPEN_MS = 300;
  let ctxOpenTimer = 0;
  ring.addEventListener('mouseenter', () => {
    if (AGENT !== 'Codex') { openCtxBox(false); return; }
    clearTimeout(ctxOpenTimer);
    clearTimeout(ctxTimer);
    ctxOpenTimer = setTimeout(() => { ctxOpenTimer = 0; if (ring.matches(':hover')) openCtxBox(false); }, CTX_OPEN_MS);
  });
  ring.addEventListener('mouseleave', () => { clearTimeout(ctxOpenTimer); ctxOpenTimer = 0; leaveCtxBox(); });
  ring.addEventListener('focus', () => { if (!ctxRefocus && ring.matches(':focus-visible')) openCtxBox(false); });
  ring.addEventListener('blur', leaveCtxBox);
  ctxBox.addEventListener('mouseenter', () => clearTimeout(ctxTimer));
  ctxBox.addEventListener('mouseleave', leaveCtxBox);
  ctxBox.addEventListener('focusout', leaveCtxBox);
  /* A click opens the Context usage dialog; from the keyboard the focus comes back to the ring once it closes. Where the
     dialog is not there, it keeps the box open, or closes one it kept open. */
  ring.addEventListener('click', (e) => {
    if (CH && CH.ringClick(e)) return;
    e.stopPropagation();
    if (usage) { openUsage(e.detail === 0 || ring.matches(':focus-visible') ? ring : null); return; }
    if (!ctxBox.hidden && ctxPinned) { closeCtxBox(); return; }
    openCtxBox(true);
  });
  ring.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !ctxBox.hidden) { e.preventDefault(); e.stopPropagation(); closeCtxBox(); }
  });
  ctxBox.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    closeCtxBox();
    ctxRefocus = true;
    try { ring.focus(); } finally { ctxRefocus = false; }
  });
  ctxBox.addEventListener('click', (e) => e.stopPropagation());

  /* ---------- the Context usage dialog ---------- */

  /* The dialog's Compact button by what the conversation is doing (context-usage.js compactButton), and the latest
     completed compaction, after which the dialog reads the breakdown again. */
  const slashCompact = (t) => /^\/compact(\s|$)/.test(String(t || '').trim());
  function usageState() {
    const status = head ? head.status : 'idle';
    const said = lastEntry((e) => e.item && (e.item.kind === 'compaction' || e.item.kind === 'user'));
    const user = lastEntry((e) => e.item && e.item.kind === 'user');
    const done = lastEntry((e) => e.item && e.item.kind === 'compaction' && e.item.status === 'completed');
    return {
      can: usageCompacts(),
      any: !!(head && head.contextUsed > 0) || !!user,
      compacting: !!lastEntry((e) => e.item && e.item.kind === 'compaction' && e.item.status === 'running') || (status !== 'idle' && !!user && slashCompact(user.item.text)),
      queued: !!(head && Array.isArray(head.queued) && head.queued.some((q) => q && slashCompact(q.text))),
      waiting: status === 'waiting',
      done: !!said && said.item.kind === 'compaction' && said.item.status === 'completed',
      own: caps.compact === true,
      busy: status !== 'idle',
      last: done ? done.item.id : '',
    };
  }
  /* Compact, as the dialog's button does it. */
  function compactFromUsage() {
    /* Codex compacts on its own request; the others take /compact as the slash menu sends it. */
    if (caps.compact) api.postMessage({ type: 'compact' });
    else api.postMessage({ type: 'send', text: '/compact' });
    stick = true;
  }
  const usage = AGENT !== 'Codex' && CU ? CU.create({
    el, icon, head: () => head, ask: () => ctxAsk, breakdown: () => caps.contextUsage === true,
    request: () => api.postMessage({ type: 'contextUsage' }), state: usageState, near: (p) => inFolder(p), models: () => models.list,
    memoryHint: () => (agentHas('memory') ? '/memory' : ''), compact: compactFromUsage, focusInput: () => input.focus(),
  }) : null;
  /* Opens the dialog, or where it is not there the box over the ring, kept open. */
  function openUsage(opener) {
    if (!usage) { openCtxBox(true); return; }
    closeCtxBox();
    usage.open(opener || null);
  }
  /* The window Claude Code counts in, which may be less than the model's, sets the ring's share, and where it compacts
     the box's first line. As the panel reads them during the first turn it sees, the page asks for the account while a
     turn runs: once for each model the head names, as the model with and without its window's mark ("[1m]") may count
     in different windows, and again after each compaction, which leaves the count of the call before it. */
  let accountAskedFor = null;
  function askAccount(h) {
    if (!usage || !caps.contextUsage || !h || h.status === 'idle') return;
    const done = lastEntry((e) => e.item && e.item.kind === 'compaction' && e.item.status === 'completed');
    const key = `${h.model ? h.model.id : ''}|${done ? done.item.id : ''}`;
    if (accountAskedFor === key) return;
    accountAskedFor = key;
    api.postMessage({ type: 'contextUsage' });
  }

  /* ---------- the info box ---------- */

  /* As Claude Code Plus's box, on every page: a line for each row, its label and its value, the value copied with a
     click and saying "copied" in its place for a moment; 6px above the ℹ button (C.infoPlace). */
  function closeInfo() { infoBox.hidden = true; infoBox.replaceChildren(); }
  function showInfo(m) {
    const rows = Array.isArray(m.rows) ? m.rows : [];
    const box = [];
    if (m.error) box.push(el('div', 'info-error', m.error));
    for (const r of rows) {
      const value = el('button', 'info-value', r.value || '-');
      value.type = 'button';
      value.title = 'Click to copy';
      value.dataset.copy = r.value;
      const row = el('div', 'info-row');
      row.append(el('span', 'info-label', r.label), value);
      box.push(row);
    }
    infoBox.replaceChildren(...box);
    infoBox.hidden = false;
    const at = C.infoPlace(infoBtn.getBoundingClientRect(), dock.getBoundingClientRect(), infoBox.offsetWidth, window.innerWidth);
    infoBox.style.bottom = `${at.bottom}px`;
    infoBox.style.left = `${at.left}px`;
  }
  infoBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!infoBox.hidden) { closeInfo(); return; }
    api.postMessage({ type: 'info' });
  });
  infoBox.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target.closest('button[data-copy]');
    if (!b) return;
    api.postMessage({ type: 'copy', text: b.dataset.copy });
    b.textContent = 'copied';
    b.classList.add('copied');
    setTimeout(() => { b.classList.remove('copied'); b.textContent = b.dataset.copy || '-'; }, C.INFO_COPIED_MS);
  });
  document.addEventListener('click', (e) => {
    if (!infoBox.hidden) closeInfo();
    if (!ctxBox.hidden && !ctxBox.contains(e.target) && !ring.contains(e.target)) closeCtxBox();
    /* By the event's path, which still holds the map when the click redrew it (a subagent's card that opened its
       details, the back button) and so took the clicked element out of the page. */
    if (bgEl.open && !bgEl.contains(e.target) && !e.composedPath().includes(bgEl)) bgEl.open = false;
    /* The list of your messages closes on a click anywhere else, as a popup does; the rail's handle, which opens it,
       closes it itself. */
    if (outlineOpen && !outlineEl.contains(e.target) && !navBtn.contains(e.target)) closeOutline();
  });
  P.takeConversationLinks(document, (href) => api.postMessage({ type: 'openLink', href }));
  P.keepTakenLinks(document);

  /* The open permission request the number keys answer: the oldest one still waiting, if any; with `at`, the one whose
     card holds that element. */
  function openPermission(at) {
    for (const e of nodes.values()) {
      if (at && !(e.el && e.el.contains(at))) continue;
      if (e.item && (e.item.kind === 'permission' || e.approvalCard) && !e.item.decision && !e.sent && !e.el.hidden) return e;
    }
    return null;
  }
  /* Enter's answer to a request (P.enterAnswers): its first answer that can be pressed, the one its card has lit. */
  function answerFirst(entry) {
    /* Claude Code's card gives the answer it has lit (RC.highlighted), which follows the focus; with its box for
       other words lit, Enter on the card gives nothing, as the panel's card has no answer of its own for that.
       OpenCode's gives the one it has lit too. */
    if (RC && NEW_LOOK && !entry.approvalCard && !entry.choiceKey && entry.lit === RC.REASON) return false;
    const lit = RC && NEW_LOOK && !entry.approvalCard && !entry.choiceKey ? RC.highlighted(entry.decide)
      : AGENT === 'OpenCode' && !entry.approvalCard ? (entry.decide || []).find((b) => b.classList.contains('primary') && !b.hidden && !b.disabled) : null;
    if (lit) { answer(entry, lit.dataset.decision); return true; }
    const first = (entry.decide || []).find((b) => !b.hidden && !b.disabled);
    if (!first) return false;
    answer(entry, first.dataset.decision);
    return true;
  }
  function setFolded(requestId, on) {
    foldedAsks = P.foldedRequests(foldedAsks, requestId, on);
    keep({ foldedRequests: foldedAsks });
  }
  /* A denial carries what the request's deny box holds, when the box is shown, except with `opts.withoutWords` (Esc on
     Claude Code's card, whose words go to the message box); the plan's comments go either way. `opts.byEscape` says,
     on a Claude Code page, that the user declined with Esc, as Claude Code's card tells its program. The box gives up
     the focus first, so that the message box can take it back. */
  function answer(entry, decision, opts) {
    if (entry.approvalCard) { answerApproval(entry, decision); return; }
    entry.sent = true;
    for (const b of entry.decide) b.disabled = true;
    const notes = decision === 'deny' ? planNotes.get(entry.item.requestId) || [] : [];
    const words = opts && opts.withoutWords ? '' : entry.denyBox.value;
    const message = decision === 'deny' && !entry.denyBox.hidden ? P.planFeedback(words, notes) : '';
    planNotes.delete(entry.item.requestId);
    if (document.activeElement === entry.denyBox) entry.denyBox.blur();
    entry.denyBox.disabled = true;
    const place = decision === 'allowSession' && (entry.places || []).includes(entry.place) ? entry.place : '';
    const read = decision !== 'deny' && !!CLOUD && CLOUD.readToEnd(entry);
    /* An allow of a Claude Code command the user changed on the card runs it as changed (window.ClaudeCommandEdit). */
    const command = decision !== 'deny' && CE ? CE.changedOf(entry.item.requestId, entry.item.request || {}) : null;
    if (CE) CE.settle(entry);
    const esc = decision === 'deny' && !!opts && opts.byEscape === true && !!RC && NEW_LOOK;
    api.postMessage({ type: 'permission', requestId: entry.item.requestId, decision, ...(message ? { message } : {}), ...(place ? { destination: place } : {}), ...(command !== null ? { command } : {}), ...(read ? { readToEnd: true } : {}),
      ...(esc ? { byEscape: true } : {}) });
    noteAsks();
  }
  /* The numbers of a Claude Code command card's answers once the user changed the command (CE.answerKeys): its second
     answer goes while what that one grants does not cover the changed command, and No and the box for other words
     move up. */
  function commandKeys(entry) {
    if (!CE || !entry.item || entry.choiceKey || entry.rejectsAll || entry.item.decision) return;
    if (CE.answerKeys(entry, entry.item.requestId, entry.item.request || {}) && entry.placeMenu) entry.placeMenu.close();
  }
  /* The user typed in a Claude Code command's box: the card's answers are numbered again, and the call's row shows its
     own command now that the card shows another. */
  function commandChanged(entry) {
    if (!entry.item || entry.item.decision) return;
    commandKeys(entry);
    if (RC && NEW_LOOK && !entry.choiceKey) paintLit(entry);
    const call = entry.item.toolItem ? nodes.get(entry.item.toolItem) : null;
    if (call && call.item && call.item.kind === 'tool') fill(call, call.item);
  }
  /* The deny box of an open request, for an agent that takes words with a denial. */
  function paintDeny(entry) {
    const open = !!entry.item && !entry.item.decision;
    entry.denyBox.hidden = !open || !caps.denyMessage;
    entry.denyBox.disabled = !open || !!entry.sent;
    if (entry.denyRow) entry.denyRow.hidden = entry.denyBox.hidden;
    /* The new look writes the key that leaves the request at the right of No, where Esc declines it: on a Claude Code
       or OpenCode page, whose card takes Esc on its answers and in its box for other words too (escapeFromDeny());
       on a Codex page, whose Esc declines its request as Codex's own does (codex-timeline.js), at
       the right of Codex's Deny. */
    const no = (entry.decide || []).find((b) => b.dataset.decision === 'deny')
      || (AGENT === 'Codex' ? (entry.decide || []).find((b) => b.dataset.decision === 'decline') : null);
    if (no && (NEW_LOOK || AGENT === 'Codex')) no.dataset.esc = 'Esc';
  }
  /* Esc in the deny box of a Claude Code or OpenCode card, whose No then says "Esc to cancel" (claude-look.css), or on
     such a card itself (CESC.cardEscape): as on the Claude Code panel, the request is declined as its No declines it
     with the box empty, which ends the turn, so that its row says Declined and not Interrupted; the box's words go to
     the message box instead, on a line of their own after what it holds, with the focus at their end
     (CESC.escapeWords). False on a Codex page, where Esc only leaves the box. */
  function escapeFromDeny(entry) {
    const no = (entry.decide || []).find((b) => b.dataset.decision === 'deny');
    if (!CESC || !NEW_LOOK || !no || no.dataset.esc !== 'Esc' || !entry.item || entry.item.decision || entry.sent) return false;
    const act = C.escapeAction({ status: head && head.runs !== false ? head.status : 'idle', stops: composerSet.escapeStops !== false, request: true });
    if (act !== 'abort' && act !== 'deny') return false;
    input.value = CESC.escapeWords(input.value, entry.denyBox.value);
    input.dispatchEvent(new Event('input'));
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    answer(entry, 'deny', { withoutWords: true, byEscape: true });
    return true;
  }
  /* As in Claude Code's panel, the message box takes the focus back 100 ms after no permission request or question is
     left waiting for an answer, answered here or elsewhere; not while the focus is in another text field, a list or
     box of the page is open, or the page does not have the focus. `sent` marks one this page has answered. */
  let asksWaiting = 0;
  let refocusTimer = 0;
  /* When the user last changed the message box's text, for P.keysAnswer. */
  let typedAt = -Infinity;
  function noteAsks() {
    if (CS) CS.sync();
    const was = asksWaiting;
    asksWaiting = 0;
    for (const e of nodes.values()) {
      if (e.item && (e.item.kind === 'permission' || e.item.kind === 'question' || e.item.kind === 'dialog') && !e.item.decision && !e.sent) asksWaiting++;
    }
    if (!was || asksWaiting) return;
    clearTimeout(refocusTimer);
    refocusTimer = setTimeout(() => {
      refocusTimer = 0;
      if (asksWaiting || menu || bgEl.open || !infoBox.hidden || !document.hasFocus() || P.inTextField(document.activeElement)) return;
      input.focus();
    }, 100);
  }

  /* Whether the page's Find in session bar is open. */
  function findBarOpen() {
    const bar = document.getElementById('claudeFind');
    return !!bar && !bar.hidden;
  }
  /* Ctrl+F (Cmd+F on a Mac) on every agent's page opens Find in session in place of VS Code's find box, as on the Claude
     Code panel (media/claude-find.js), Esc there closing it before what is below; a closed call's words come from its
     item. Where a call's row folds its change (DF), the lines it leaves out are looked in and shown when gone to, as
     the panel's find shows them; DF is undeclared where a check runs this line on its own. */
  if (window.ClaudeFind) window.ClaudeFind.create({ log, item: (id) => (nodes.get(id) || {}).item || null, back: () => input.focus(), untilFound: typeof DF !== 'undefined' && !!DF });

  /* Esc closes the open box or list, and otherwise declines the request or cancels the question waiting for an answer
     or stops the turn (C.escapeAction); 1, 2 and 3 answer a permission request; , and .
     go to your message before or after the one at the top, as the rail's arrows do. */
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    if (e.key === 'Escape' && !e.ctrlKey && !e.metaKey) {
      const waiting = openPermission();
      const asked = waiting ? null : dockedAsk();
      const act = C.escapeAction({ box: !infoBox.hidden || bgEl.open || !subMenu.hidden || !ctxBox.hidden, menu: !!menu, outline: outlineOpen && !outlineEl.hidden, status: head && head.runs !== false ? head.status : 'idle', stops: composerSet.escapeStops !== false,
        request: !!waiting, ask: !!asked });
      /* With the focus on a Claude Code or OpenCode page's waiting card, Esc is the card's own, as on the Claude Code
         panel (CESC.cardEscape): it declines the request as Esc in the card's box does (escapeFromDeny()), not
         stopping the turn, and does nothing on a folded card or while the key is held down. */
      const onCard = CESC && NEW_LOOK && (act === 'abort' || act === 'deny') ? openPermission(document.activeElement) : null;
      const cardKey = onCard && !onCard.approvalCard ? CESC.cardEscape({ onCard: true, inText: P.inTextField(document.activeElement),
        folded: foldedAsks.includes(onCard.item.requestId), repeat: e.repeat, alt: e.altKey }) : '';
      if (cardKey === 'claim' || (cardKey === 'decline' && escapeFromDeny(onCard))) { e.preventDefault(); return; }
      /* With the focus on a Claude Code page's question card, not folded, Esc is the card's own, as on the panel: it
         cancels the question, the turn stopping with it (CS, where Esc in the empty box brings it). */
      if (typeof CS !== 'undefined' && CS && asked && !asked.askFolded && !e.repeat && (act === 'abort' || act === 'cancelAsk') && asked.el.contains(document.activeElement)) { e.preventDefault(); answerAsk(asked, false); return; }
      /* In a subagent's details Esc goes back to the map's list first, as on the Claude Code panel. */
      if (act === 'closeBox' && bgEl.open && mapDetail) { e.preventDefault(); showDetail(''); }
      else if (act === 'closeBox') { e.preventDefault(); closeInfo(); bgEl.open = false; closeSubMenu(false); closeCtxBox(); }
      else if (act === 'closeMenu') { e.preventDefault(); closeMenu(); }
      else if (act === 'closeOutline') { e.preventDefault(); closeOutline(); }
      else if (act === 'abort') { e.preventDefault(); stopTurn(); }
      else if (act === 'deny') { e.preventDefault(); answer(waiting, 'deny', { byEscape: true }); }
      else if (act === 'cancelAsk') { e.preventDefault(); answerAsk(asked, false); }
      return;
    }
    /* The agent map covers the page, so the keys of what is under it do nothing while it is open. */
    if (bgEl.open) return;
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      const at = openPermission();
      if (at && (at.places || []).length && document.activeElement === at.decide[1]) {
        e.preventDefault();
        if (!e.repeat) turnPlace(at, e.key === 'ArrowRight' ? 1 : -1);
        return;
      }
    }
    const step = P.stepKey(e, document.activeElement, partsOff());
    if (step) { e.preventDefault(); stepTo(step); return; }
    /* Ctrl+O opens every thinking row, or closes them all once all are open, as on the Claude Code panel's new look. */
    if (P.thoughtsKey(e, document.activeElement)) {
      const rows = [...log.querySelectorAll('details.reasoning:not(.aside):not(.other-raw)')];
      if (rows.length) { e.preventDefault(); const open = P.thoughtsOpen(rows.map((r) => r.open)); for (const r of rows) r.open = open; }
      return;
    }
    /* Enter with the focus on a waiting request's card answers it with its first answer (P.enterAnswers); from the
       empty message box the box's own Enter does it. With the focus on the log it answers the oldest request waiting,
       as both panels do with the focus on their list of messages. */
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement !== input) {
      const at = document.activeElement;
      const on = openPermission(at === log ? undefined : at);
      if (on && (at === log ? !menu && !on.el.classList.contains('folded') : P.enterAnswers(at, input, on.el, !!menu)) && answerFirst(on)) { e.preventDefault(); return; }
    }
    /* Enter sends the answer picked on Claude Code's question card, as the card's line says once one is picked, while
       the focus is on the card, on the log or nowhere in particular (not in a text box). */
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && (NEW_LOOK || AGENT === 'Codex')) {
      const at = document.activeElement;
      const ask = openPermission() ? null : dockedAsk();
      const typing = !!at && at.matches('input[type="text"], textarea, [contenteditable]');
      /* On the new look's card Enter does what its main button does, and nothing while that button cannot be pressed. */
      const can = ask && (ask.ccTabs ? !ask.submit.disabled : !!ask.form.querySelector('input:checked'));
      /* On a Claude Code page Enter on another of the card's buttons (a question's header, fold, cancel) is that
         button's own, as the panel leaves it to them: a header goes to its question rather than sending the answers. */
      const ownButton = AGENT !== 'Codex' && !!ask && !!at && at.tagName === 'BUTTON' && at !== ask.submit;
      if (ask && !typing && !ownButton && (at === document.body || at === log || ask.el.contains(at)) && can) { e.preventDefault(); answerAsk(ask, true); return; }
    }
    /* From the box under a Claude Code card over it, the panel's rule (CS.numberAnswers): a number answers while the box
       is empty or holds what it held when a card was last answered, and is typed into it otherwise. */
    if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && (CS && CS.numberAnswers(document.activeElement, !!menu) !== null ? CS.numberAnswers(document.activeElement, !!menu) : P.keysAnswer(document.activeElement, input, performance.now() - typedAt, !!menu))) {
      const entry = openPermission();
      /* The button the key is written on: one of the three, or of the answers the agent offers. */
      const pressed = entry && entry.decide.find((b) => b.dataset.key === e.key && !b.hidden && !b.disabled);
      /* On a Claude Code request all of whose change was rejected, the keys of the two Yes answers press No. */
      const declines = entry && entry.rejectsAll && RC ? RC.keyedButton(e.key, entry.decide, true) : null;
      if (declines) { e.preventDefault(); answer(entry, declines.dataset.decision); return; }
      if (pressed) { e.preventDefault(); answer(entry, pressed.dataset.decision); return; }
      /* Once the second answer went, on a request that offers none or for a changed command (CE.answerKeys), the box
         for what to do instead is 3, and 4 answers nothing. */
      if (entry && entry.denyKey === '3' && (e.key === '3' || e.key === '4')) { if (e.key === '3' && !entry.denyBox.hidden && !entry.denyBox.disabled) { e.preventDefault(); entry.denyBox.focus(); } return; }
      /* With comments on a plan request it is 2, and 3 and 4 answer nothing (planDenyKey). */
      if (entry && entry.denyKey === '2' && /^[2-4]$/.test(e.key)) { if (e.key === '2' && !entry.denyBox.hidden && !entry.denyBox.disabled) { e.preventDefault(); entry.denyBox.focus(); } return; }
      /* Claude Code's fourth answer: the box for what to do instead, after the three, on an OpenCode card too; on a card
         whose answers the agent lists, the number after the answers shown (paintDenyKey). */
      if (entry && AGENT !== 'Codex' && e.key === (entry.choiceKey ? entry.denyKey : '4') && !entry.denyBox.hidden && !entry.denyBox.disabled && entry.el.contains(entry.denyBox)) { e.preventDefault(); entry.denyBox.focus(); return; }
      /* The answer a key names on Claude Code's question card of one question. */
      const ask = entry ? null : dockedAsk();
      const scope = !ask ? null : ask.el.classList.contains('q-one') ? ask.form : ask.el.classList.contains('q-paged') ? ask.form.querySelector('.q-field:not([hidden])') : null;
      const row = scope ? scope.querySelectorAll('.q-option')[Number(e.key) - 1] : null;
      const pick = row && row.querySelector('input[type="radio"], input[type="checkbox"]');
      if (pick) { e.preventDefault(); if (pick.type === 'checkbox' || !pick.checked) pick.click(); }
    }
  });

  function renderStatus() {
    if (CX) CX.tickTimeline();
    if (CT) CT.tick();
    /* A Claude Code request that waits with no turn running has no working line, as no turn works (running()). */
    if (!running()) {
      /* Questions the agent left in its reply wait for the next message once the turn is over; Codex's page says
         nothing of them under the conversation. */
      const asked = !!head && head.asking > 0 && AGENT !== 'Codex';
      statusEl.hidden = !asked;
      statusEl.removeAttribute('data-compacting');
      if (RN) { RN.speech(retrySaid, null); RN.paint(statusEl, null, 0); }
      if (asked) {
        statusEl.className = 'waiting';
        statusEl.textContent = 'Waiting for your answer';
      }
      return;
    }
    worked = P.turnWorked(worked.kept, head.turnStartedAt, head.status === 'waiting', hostNow());
    /* Codex's panel says nothing of a retry under the conversation, so a Codex page's line says what the turn does. On
       another page a retry is the turn's working line with a note under it, naming why when the program says, as the
       Claude Code panel's new look writes its spinner row (media/retry-note.js); it is over 2 seconds after it was due
       from a program that does not say when it sends. */
    const now = hostNow();
    const r = AGENT === 'Codex' || !RN || !head.retry || RN.lapsed(head.retry, now) ? null : head.retry;
    const said = RN && RN.speech(retrySaid, r);
    if (said) sayToReader(said);
    statusEl.hidden = head.status === 'waiting' && !r;
    if (!r && head.status === 'waiting') {
      if (RN) RN.paint(statusEl, null, now);
      statusEl.removeAttribute('data-compacting');
      statusEl.className = 'waiting';
      statusEl.textContent = head.waitingFor === 'question' ? 'Waiting for your answer' : 'Waiting for you to allow or deny a request';
    } else {
      statusEl.className = 'working';
      const asleep = CC ? CC.status() : '';
      if (asleep) { statusEl.textContent = asleep; return; }
      /* The calls still running whose rows are not in view, by name and since when. In Focus view, which hides them
         all, the line's right end says instead which call runs and since when, or when the last one ended, as Claude
         Code Plus writes it beside the panel's spinner (media/focus-view.js clockWords). */
      const box = log.getBoundingClientRect();
      const out = view.focus ? [] : ordered.filter((e) => e.item && e.item.kind === 'tool' && e.item.state === 'running' && head.turnStartedAt && e.item.at >= head.turnStartedAt && (() => {
        const r = e.el.getBoundingClientRect();
        return !(r.height > 0 && r.bottom > box.top && r.top < box.bottom);
      })()).map((e) => ({ name: CT ? CT.clockName(e.item.name) : e.item.name, at: e.item.at }));
      const clockWords = P.toolClock(out, hostNow(), seconds, clock);
      const right = view.focus && FV ? FV.clockWords(turnCalls(), head.turnStartedAt, hostNow(), seconds, clock, (it) => (CT ? CT.clockName(it.name) : it.name)) : null;
      /* The calls still running go in a part of their own, which agentTower.chat.turnFigures hides with the turn's
         figures, as Codex Plus hides them. */
      const tail = clockWords ? ` · ${clockWords}` : '';
      const word = P.workingVerb(verbs, head.turnStartedAt);
      /* The line reads as the Claude Code panel's new look writes its spinner row (paintWorking), on every agent's page:
         three dots, the word with "…", then from 5 s on how long the turn has worked, its waits for you left out. A Claude
         Code turn's word is one of Claude Code's own verbs, with the words the settings list added to them in 'append'
         mode, as Claude Code adds its spinnerVerbs, or one of those words alone in 'replace' mode, picked again as the
         turn goes on (claudeVerb). A host that sends the words only combined: the word picked from them once they list
         any. An OpenCode or Codex turn's is the word the settings give it, Working without one. */
      const slot = P.verbSlot(worked.ms);
      const listed = verbs.some((w) => w !== 'Working');
      const ccLead = () => {
        if (verbsOwn) return claudeVerb(head.turnStartedAt, slot, verbsOwn.listed, verbsOwn.mode === 'replace');
        return listed ? `${word}…` : claudeVerb(head.turnStartedAt, slot);
      };
      /* While the conversation is compacted, the Claude Code panel's new look says so. */
      const compacting = lastEntry((e) => e.item && e.item.kind === 'compaction' && e.item.status === 'running');
      const lead = compacting ? 'Compacting…' : AGENT === 'Claude Code' ? ccLead() : `${word}…`;
      /* While Claude Code thinks without showing it, the panel adds "thinking · N tokens" after the time. */
      const thinking = AGENT === 'Claude Code' && Number.isInteger(head.thinkingTokens) ? P.thinkingWords(head.thinkingTokens) : '';
      paintWorking(lead, [P.workedWords(worked.ms), thinking].filter(Boolean).join(' · '), tail);
      paintFocusClock(right);
      /* A retry whose reason the program names says it instead of the word and the time, with the note under it. */
      if (RN) RN.paint(statusEl, r, now);
      paintStopHint();
      /* The line stands further under the message it follows while it says Compacting… (claude-log-gaps.css). */
      if (statusEl.hasAttribute('data-compacting') !== !!compacting) statusEl.toggleAttribute('data-compacting', !!compacting);
    }
  }
  /* What the working line last told a screen reader of a retry (media/retry-note.js speech). */
  const retrySaid = { attempt: Infinity, reason: '' };
  /* The calls of the turn that runs, in order, a subagent's left out. */
  function turnCalls() {
    const from = head && head.turnStartedAt;
    const out = [];
    if (!from) return out;
    for (let i = ordered.length - 1; i >= 0; i--) {
      const it = ordered[i].item;
      if (!it) continue;
      if (it.kind === 'user' && it.at && it.at < from) break;
      if (it.kind === 'tool' && !it.subagent && it.hidden !== true && it.at >= from) out.push(it);
    }
    return out.reverse();
  }
  /* How long the running turn has worked (P.turnWorked), as renderStatus last counted it. */
  let worked = { kept: null, ms: 0 };
  /* The working line's parts on a Claude Code or OpenCode page, made once so that the dots swell on undisturbed as the
     words change. */
  let workingParts = null;
  function paintWorking(lead, time, tail) {
    if (!workingParts) {
      const dots = el('span', 'st-dots');
      dots.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < 3; i++) dots.appendChild(el('i'));
      workingParts = { dots, word: el('span', 'st-word'), time: el('span', 'st-time'), tail: el('span', 'tool-clock') };
    }
    const w = workingParts;
    if (w.dots.parentNode !== statusEl) statusEl.replaceChildren(w.dots, w.word, w.time, w.tail);
    put(w.word, lead);
    put(w.time, time);
    w.time.hidden = !time;
    put(w.tail, tail);
    w.tail.hidden = !tail;
  }
  /* The working line's right end in Focus view, `right` its long and short words (media/focus-view.js clockWords), or
     null for none: at the line's right edge, 12px clear of its words, the long words where they fit, else the short,
     else none. Made once and put back after the line's words, which a line of plain words takes away. */
  let focusClock = null;
  function paintFocusClock(right) {
    if (!right || !FV || !workingParts) { if (focusClock) focusClock.end.hidden = true; return; }
    if (!focusClock) {
      focusClock = { end: el('span', 'tool-clock focus-clock'), long: el('span', 'focus-clock-long'), short: el('span', 'focus-clock-short') };
      focusClock.end.append(focusClock.long, focusClock.short);
    }
    const c = focusClock;
    if (c.end.parentNode !== statusEl) statusEl.appendChild(c.end);
    put(c.long, right.long);
    put(c.short, right.short);
    const w = workingParts;
    const words = (w.tail.hidden ? (w.time.hidden ? w.word : w.time) : w.tail).getBoundingClientRect();
    FV.fitClock(c.end, c.long, c.short, words.right + 12, statusEl.getBoundingClientRect().right - 8);
  }
  /* "Esc to stop" at the working line's right end, Esc drawn as a key, on a Claude Code page while a turn runs and the
     box holds words and has the keyboard, as the Claude Code panel's new look writes it at its spinner row's end: the
     send button then stands alone in the stop button's place (paintSend). Not while the conversation is compacted,
     nor where Esc does not stop the turn (escapeStops), nor while words are being composed in the box. */
  let stopHint = null;
  let composingInBox = false;
  function paintStopHint() {
    if (AGENT !== 'Claude Code') return;
    const typed = !!input.value.trim() || attached();
    const shows = typed && running() && composerSet.escapeStops !== false && !composingInBox
      && !!workingParts && workingParts.dots.parentNode === statusEl && statusEl.classList.contains('working')
      && !statusEl.hidden && workingParts.word.textContent !== 'Compacting…'
      && document.hasFocus() && document.activeElement === input;
    if (!shows) { if (stopHint) stopHint.hidden = true; return; }
    if (!stopHint) {
      stopHint = el('span', 'stop-hint');
      stopHint.setAttribute('aria-hidden', 'true');
      const words = el('span');
      words.append(el('kbd', null, 'Esc'), ' to stop');
      stopHint.append(words);
    }
    if (stopHint.parentNode !== statusEl) statusEl.appendChild(stopHint);
    stopHint.hidden = false;
  }
  if (AGENT === 'Claude Code') {
    paintStopHintNow = paintStopHint;
    for (const ev of ['focus', 'blur']) window.addEventListener(ev, paintStopHint);
    input.addEventListener('focus', paintStopHint);
    input.addEventListener('blur', paintStopHint);
    input.addEventListener('compositionstart', () => { composingInBox = true; paintStopHint(); });
    input.addEventListener('compositionend', () => { composingInBox = false; paintStopHint(); });
  }
  /* A Claude Code turn in progress in the words of Claude Code's panel: one of its verbs, such as "Pontificating…", picked
     anew for each turn and again at each of the turn's slots (P.verbSlot), as the panel's new look picks another as the
     turn goes on. */
  const CLAUDE_VERBS = ['Accomplishing', 'Actioning', 'Actualizing', 'Baking', 'Booping', 'Brewing', 'Calculating', 'Cerebrating', 'Channeling',
    'Churning', 'Clauding', 'Coalescing', 'Cogitating', 'Computing', 'Combobulating', 'Concocting', 'Considering', 'Contemplating', 'Cooking',
    'Crafting', 'Creating', 'Crunching', 'Deciphering', 'Deliberating', 'Determining', 'Discombobulating', 'Doing', 'Effecting', 'Elucidating',
    'Enchanting', 'Envisioning', 'Finagling', 'Flibbertigibbeting', 'Forging', 'Forming', 'Frolicking', 'Generating', 'Germinating', 'Hatching',
    'Herding', 'Honking', 'Ideating', 'Imagining', 'Incubating', 'Inferring', 'Manifesting', 'Marinating', 'Meandering', 'Moseying', 'Mulling',
    'Mustering', 'Noodling', 'Percolating', 'Perusing', 'Philosophizing', 'Pontificating', 'Pondering', 'Processing', 'Puttering', 'Puzzling',
    'Reticulating', 'Ruminating', 'Schlepping', 'Shimmying', 'Simmering', 'Smooshing', 'Spelunking', 'Spinning', 'Stewing', 'Sussing',
    'Synthesizing', 'Thinking', 'Tinkering', 'Transmuting', 'Unfurling', 'Unraveling', 'Vibing', 'Wandering', 'Whirring', 'Wibbling', 'Working',
    'Wrangling'];
  let verbTurn = null;
  let verbSlotNow = -1;
  let verbWord = '';
  /* `extra` are words the settings add to Claude Code's own ('append'), or with `only` use in their place ('replace'). */
  function claudeVerb(turnAt, slot, extra = [], only = false) {
    if (verbTurn !== turnAt || verbSlotNow !== slot || !verbWord) {
      const pool = only && extra.length ? extra : extra.length ? [...new Set([...CLAUDE_VERBS, ...extra])] : CLAUDE_VERBS;
      verbTurn = turnAt;
      verbSlotNow = slot;
      verbWord = pool[Math.floor(Math.random() * pool.length)];
    }
    return `${verbWord}…`;
  }

  /* ---------- models ---------- */

  function option(value, label) {
    const o = el('option', null, label);
    o.value = value;
    return o;
  }

  /*
   * The model picker. Connect a provider… and Reload the model list sit above the list of models so that a long list
   * never hides them. The variants of one model across Bedrock geographies share a row, which unfolds to list them.
   */
  const modelMenu = $('modelMenu');
  const modelFilter = modelMenu.querySelector('.model-filter');
  const modelActions = modelMenu.querySelector('.model-actions');
  const modelList = modelMenu.querySelector('.model-list');
  let models = { list: [], free: false, error: '', selection: '' };
  const modelOpen = new Set();
  let modelIndex = 0;
  /* A Claude Code or Codex page's list has no box to filter it, as the Claude Code panel's has not: the menu takes the
     keys. */
  if (AGENT === 'Claude Code' || AGENT === 'Codex') { modelFilter.hidden = true; modelMenu.tabIndex = -1; }
  /* Tab passes over the list on a Claude Code or OpenCode page, which as a box that scrolls would take the focus
     itself, as the Claude Code panel's model menu passes over its list; with the Effort label passed over too (renderEffort),
     one Tab from the menu reaches the effort slider. */
  if (AGENT !== 'Codex') modelList.tabIndex = -1;
  /* On a Claude Code or OpenCode page the keys stay where they are while the menu is open (media/model-menu-focus.js),
     as the Claude Code panel's model button keeps them: on the model button, a combobox named as the panel's that names
     the lit row of the list, or on an OpenCode page in the filter box; the menu is no dialog of its own. */
  const MF = AGENT !== 'Codex' && window.ModelMenuFocus ? window.ModelMenuFocus : null;
  const keyHolder = () => (modelFilter.hidden ? modelSel : modelFilter);
  if (MF) {
    modelMenu.removeAttribute('role');
    modelMenu.removeAttribute('aria-label');
    modelList.id = 'modelList';
    keyHolder().setAttribute('role', 'combobox');
    if (modelFilter.hidden) modelSel.setAttribute('aria-label', 'Switch model or effort');
    else { modelFilter.setAttribute('aria-autocomplete', 'list'); modelFilter.setAttribute('aria-expanded', 'true'); }
  }
  /* "Model" over the list; the rows `rows` of the list, after it where the list is headed by it. */
  const modelTitle = el('div', 'model-menu-title', 'Model');
  const titled = (rows) => (modelFilter.hidden ? [modelTitle, ...rows] : rows);
  /* The list is named by it, as the panel's list by its header. */
  if (MF) { modelTitle.id = 'modelTitle'; modelList.setAttribute('aria-labelledby', 'modelTitle'); }
  /* The model the menu checks: the listed one the conversation runs; on a Claude Code page Default when none is, or
     when Default is the conversation's choice (composer.js claudeCurrent). */
  const menuCurrent = () => {
    const given = modelSel.dataset.current || '';
    return (AGENT === 'Claude Code' ? C.claudeCurrent(models.list, given, models.selection) : C.listedCurrent(models.list, given)) || given;
  };

  /* The thinking effort the conversation offers, as { values, value, name } of its 'effort' option, or null. */
  function effortNow() {
    const o = (lastOptions || []).find((x) => x && x.id === 'effort');
    const values = o && Array.isArray(o.values) ? o.values.filter((v) => v && typeof v.value === 'string') : [];
    /* A model Codex does not list: the effort Codex runs the conversation with (media/codex-chrome.js). */
    if (!values.length) return CH && models.list.length ? CH.givenEffort(models.list.find((x) => x.id === (modelSel.dataset.current || ''))) : null;
    const value = values.some((v) => v.value === o.value) ? o.value : values[0].value;
    const at = values.find((v) => v.value === value);
    return { values, value, name: (at && (at.name || at.value)) || value, fixed: O.effortFixedNote(o.fixedBy) };
  }
  /* The pill names the model and, after a space, the effort, as the Claude Code panel's pill does, then "· Ultracode"
     while Ultracode is on; the effort is picked in the model list's popup, under the models. */
  /* A listed model's name as its row in the list names it: a Claude model the program calls Sonnet with "Sonnet 5.5 ·
     …" for its line is Sonnet 5.5 (C.modelWords). */
  const listedName = (m) => (m.description ? C.modelWords(m.name, m.description).name : m.name);
  /* A Claude Code page's pill names its Default, picked or run with no model picked, and a model named by its family
     alone by the model the program resolves it to, as the Claude Code panel's pill does (media/claude-model-name.js). */
  const MN = AGENT === 'Claude Code' && window.ClaudeModelName ? window.ClaudeModelName : null;
  const SP = AGENT === 'Claude Code' && window.ClaudeStartPills ? window.ClaudeStartPills : null;

  /* Whether the model's pill has a line of its own over the buttons: in a narrow box (chat.css, @container composer,
     which draws #tools::before) or where composer-fit.js has the row on lines. The pill's tooltip is written again
     as the pointer or the keyboard comes to it, as the box's width changes the line it is on. */
  let pillTipName = null;
  let pillTipSettings = null;
  function pillOwnRow() {
    const composer = $('composer');
    if (composer && composer.dataset.fit === 'lines') return true;
    const tools = $('tools');
    return !!tools && getComputedStyle(tools, '::before').content !== 'none';
  }
  function pillTipNow() {
    if (!CL || pillTipName == null) return;
    const tip = C.modelPillTip(pillTipName, pillOwnRow());
    if (modelSel.dataset.tipBase === tip) return;
    modelSel.dataset.tipBase = tip;
    CL.paintModel(pillTipSettings);
  }
  modelSel.addEventListener('pointerenter', pillTipNow);
  modelSel.addEventListener('focus', pillTipNow);
  function paintModelBtn(loading) {
    const current = modelSel.dataset.current || '';
    const known = models.list.find((x) => x.id === current) || models.list.find((x) => x.id === C.listedCurrent(models.list, current));
    const row = MN ? known || MN.defaultFor(models.list, current) : null;
    /* After a reply from another model, the model it came from, as the Claude Code panel's pill names it then, unless a
       model was picked since (activateModelRow). */
    if (MN) modelSel.dataset.served = MN.servedKey(head && head.served);
    const served = MN && head && head.served && modelSel.dataset.served !== (modelSel.dataset.servedOff || '') ? head.served : null;
    const named = MN ? MN.servedName(row, models.list, served, current) || MN.pillName(row) : '';
    /* Before a Claude Code conversation runs a model, the one its pick names (media/claude-start-pills.js). */
    const unset = !loading && !current && !models.error && MN && SP
      ? SP.unsetName(models.list, models.selection || 'claude/default', { pill: MN.pillName, listed: listedName, unlisted: P.modelLabel }) : null;
    const name = loading ? 'Loading models…' : current ? named || (known && listedName(known)) || (AGENT === 'OpenCode' ? current : P.modelLabel(current)) : models.error ? "Couldn't list models" : unset ? unset.name : AGENT === 'OpenCode' ? 'Choose a model' : 'Default model';
    const effort = loading || (unset && unset.unknown) ? null : effortNow();
    const ultra = !loading && (lastOptions || []).some((o) => o && o.id === 'ultracode' && o.value === 'on');
    modelSel.replaceChildren(el('span', 'model-name', name), ...(effort ? [el('span', 'model-effort', ` ${effort.name}`)] : []),
      ...(ultra ? [el('span', 'model-ultracode', ' · Ultracode')] : []));
    if (unset && unset.unknown) modelSel.firstChild.dataset.modelUnknown = '';
    modelSel.title = `${current ? `Model: ${current}` : 'Model'}${effort ? `\nEffort: ${effort.name}` : ''}${effort && effort.fixed ? `\n${effort.fixed}` : ''}${models.free ? "\nOnly OpenCode's free models are listed. Connect a provider for more." : ''}`;
    if (CH) CH.paintModel(modelSel, { current, known, effort, loading });
    /* A Claude Code page's pill says what it does, and how long the prompt cache stays warm, as the Claude Code panel's
       pill says it; with the model's name after it while the pill has a line of its own over the buttons, as the
       panel's says it at its footer's last fit stage (pillTipNow). */
    if (CL) {
      pillTipName = loading ? null : name;
      modelSel.dataset.tipBase = loading ? modelSel.title : C.modelPillTip(name, pillOwnRow());
      /* What the cache's clock is in doubt after: the model, effort and thinking, and a model picked since the newest
         reply (servedOff). */
      const thinking = (lastOptions || []).find((o) => o && o.id === 'thinking');
      pillTipSettings = loading ? null : { key: [current, effort ? effort.value : '', thinking ? String(thinking.value || '') : ''].join('\n'),
        picked: !!MN && modelSel.dataset.servedOff !== undefined && modelSel.dataset.servedOff === modelSel.dataset.served };
      CL.paintModel(pillTipSettings);
    }
    if (window.ResumeFailed) window.ResumeFailed.paintModel(modelSel);
  }
  /* The efforts under the model list, the current one lit (effortSteps). A Codex page's are the stops of Codex's slider
     by Codex's names, with Codex's Persistent after them (codex-chrome.js effortRow). */
  const effortBox = el('div', 'model-effort-box');
  /* A group on a Codex page; on another page's the Effort row is a row of the list and the slider, named Effort, stands
     alone, as the panel's. */
  if (!MF) {
    effortBox.setAttribute('role', 'group');
    effortBox.setAttribute('aria-label', 'Effort');
  }
  modelMenu.appendChild(effortBox);
  const effortShown = () => { const e = effortNow(); return CH ? CH.effortRow(e) : e; };
  function renderEffort() {
    const e = effortShown();
    effortBox.hidden = !e;
    if (!e) { effortBox.replaceChildren(); return; }
    /* A slider drawn already for this effort is kept, so that its knob goes on sliding to the level (effort-slider.js). */
    if (ES && ES.drawnFor(effortBox.querySelector('[role="slider"]'), e)) return;
    /* A click on the label moves to the next level, as the Claude Code panel's effort row does. */
    const label = el('button', 'model-effort-label');
    label.type = 'button';
    /* On a Claude Code page the whole row says what effort is, as the panel's Effort row does; the label has no words
       of its own there. */
    if (AGENT !== 'Claude Code') label.title = 'Click for the next effort level';
    /* No stop of Tab beside the slider, as the panel's Effort row, a row of the menu and no button, is none. */
    if (ES) label.tabIndex = -1;
    label.append('Effort ', el('span', 'model-effort-now', `(${e.name})`));
    /* Where the levels are a slider (a Claude Code or OpenCode page), a row of the list to the keys and a screen reader,
       as the panel's Effort row is (modelRows). */
    if (ES) label.setAttribute('role', 'option');
    effortBox.title = e.fixed || (AGENT === 'Claude Code' ? 'Set how hard the model tries' : '');
    /* A slider that had the focus has it again once drawn with the level its keys took. */
    const was = document.activeElement;
    const keep = !!(ES && was && effortBox.contains(was) && was.getAttribute && was.getAttribute('role') === 'slider');
    const steps = effortSteps(e);
    effortBox.replaceChildren(label, steps, ...(Array.isArray(e.after) ? e.after : []));
    if (keep) steps.focus();
  }
  /* A Claude Code or OpenCode page's levels are one slider (media/effort-slider.js), as the Claude Code panel's; a Codex
     page keeps Codex's buttons. */
  const ES = AGENT !== 'Codex' && window.EffortSlider ? window.EffortSlider : null;
  /* The levels of `e`, one each, the one in use lit: under the models in the model list, and at the right of the Effort
     row in a Claude Code page's command menu, where `pick` takes a level. On a Claude Code or OpenCode page they are the
     marks of the slider, which takes the presses, the drags and the keys; on a Codex page a button each. */
  function effortSteps(e, pick = pickEffort) {
    const steps = el('div', 'model-effort-steps');
    /* The levels up to the one in use are filled, which a Claude Code or OpenCode page draws as a slider. */
    const at = e.values.findIndex((v) => v.value === e.value);
    steps.append(...e.values.map((v, i) => {
      const cls = `effort-step${v.value === e.value ? ' current' : ''}${i <= at ? ' filled' : ''}`;
      if (ES) {
        const mark = el('span', cls, v.name || v.value);
        mark.dataset.effort = v.value;
        return mark;
      }
      const b = el('button', cls, v.name || v.value);
      b.type = 'button';
      b.dataset.effort = v.value;
      b.setAttribute('aria-pressed', v.value === e.value ? 'true' : 'false');
      b.title = v.description || v.name || v.value;
      /* An effort an environment variable fixes says so where it is picked. */
      if (e.fixed) b.title = e.fixed;
      return b;
    }));
    if (ES) ES.attach(steps, e, { pick, doc: document });
    return steps;
  }
  /* A Codex page's pick goes as Codex's slider sends it (codex-chrome.js pickEffort). */
  const pickEffort = (value) => (CH ? CH.pickEffort(value) : api.postMessage({ type: 'setOption', id: 'effort', value }));
  effortBox.addEventListener('click', (e) => {
    const now = effortShown();
    if (e.target.closest('.model-effort-label')) {
      const next = now ? C.nextEffort(now) : '';
      if (next) pickEffort(next);
      return;
    }
    const b = e.target.closest('button.effort-step');
    if (!b || !now || b.dataset.effort === now.value) return;
    pickEffort(b.dataset.effort);
  });

  /* Claude Code's switches: Ultracode, Thinking and Switch models when a message is flagged, each with its words and an
     on/off switch, flipped without closing the menu. Only those the conversation offers, as on/off options. The model
     menu has those of MENU_SWITCH_IDS under the efforts, as the Claude Code panel's new look has them; Switch models
     when a message is flagged is in the command menu only, as there. */
  const SWITCH_IDS = Object.freeze(['ultracode', 'thinking', 'switchModelsOnFlag']);
  const MENU_SWITCH_IDS = Object.freeze(['ultracode', 'thinking']);
  /* The switches the command menu lists too, by the name it filters them by. */
  const SLASH_SWITCHES = Object.freeze({ ultracode: { name: 'ultracode', icon: 'rocket' }, thinking: { name: 'thinking', icon: 'lightbulb' },
    switchModelsOnFlag: { name: 'switch-models', icon: 'arrow-swap' } });
  const switchBox = el('div', 'model-switch-box');
  /* A group on a Codex page; on another page's its rows are rows of the list (modelRows). */
  if (!MF) {
    switchBox.setAttribute('role', 'group');
    switchBox.setAttribute('aria-label', 'Model switches');
  }
  modelMenu.appendChild(switchBox);
  function switchesNow() {
    return (lastOptions || []).filter((o) => o && SWITCH_IDS.includes(o.id) && Array.isArray(o.values)
      && o.values.some((v) => v && v.value === 'on') && o.values.some((v) => v && v.value === 'off'));
  }
  /* A Codex page has Codex's speed control there in a row of its own (codex-chrome.js speedRow). */
  function renderSwitches() {
    const list = switchesNow().filter((o) => MENU_SWITCH_IDS.includes(o.id));
    const speed = CH ? CH.speedRow() : null;
    switchBox.hidden = !list.length && !speed;
    switchBox.replaceChildren(...(speed ? [speed] : []), ...list.map((o) => {
      const on = o.value === 'on';
      const row = el('button', 'model-switch');
      row.type = 'button';
      row.dataset.option = o.id;
      row.setAttribute('role', 'switch');
      /* On a Claude Code or OpenCode page a row of the list, checked or not, that the keys light and no stop of Tab, as
         the panel's Ultracode row (modelRows). */
      if (MF) { row.setAttribute('role', 'option'); row.tabIndex = -1; }
      row.setAttribute('aria-checked', on ? 'true' : 'false');
      /* Only the name, as the Claude Code panel's model menu has it; what the switch does is its tooltip. */
      const words = el('span', 'model-switch-words');
      words.append(el('span', 'model-switch-name', o.name || o.id));
      if (o.description) row.title = o.description;
      const track = el('span', `switch-track${on ? ' on' : ''}${o.id === 'ultracode' ? ' ultracode' : ''}`);
      track.append(el('span', 'switch-thumb'));
      row.append(words, track);
      return row;
    }));
  }
  /* A switch's row clicked, or taken with Enter or Space while lit (activateModelRow), asks for the other value. */
  function flipSwitch(row) {
    const o = switchesNow().find((x) => x.id === row.dataset.option);
    if (o) api.postMessage({ type: 'setOption', id: o.id, value: o.value === 'on' ? 'off' : 'on' });
  }
  switchBox.addEventListener('click', (e) => {
    const row = e.target.closest('button.model-switch');
    if (row) flipSwitch(row);
  });

  function applyModels(m) {
    const list = Array.isArray(m.models) ? m.models : [];
    const free = C.onlyFreeModels(list);
    /* `selection`: the model a Claude Code conversation's list checks while it is Default (menuCurrent). */
    models = { list, free, error: m.error ? String(m.error) : '', selection: typeof m.selection === 'string' ? m.selection : '' };
    modelSel.dataset.current = (head && head.model && head.model.id) || m.current || '';
    modelSel.dataset.free = free ? 'true' : 'false';
    paintModelBtn(false);
    renderModelMenu();
    /* The lines on a switch of model drawn before the list came, as a reloaded page draws its log before it, are named
       by its rows as the ones drawn after it are. */
    if (AGENT !== 'Codex') for (const x of nodes.values()) if (x.line === 'switch' && x.item) fillOther(x, x.item);
  }

  function modelRow(cls, name, desc, data, current) {
    const row = el('div', `menu-item ${cls}${current ? ' current' : ''}`);
    row.setAttribute('role', 'option');
    Object.assign(row.dataset, data);
    row.append(el('span', 'menu-name', name), el('span', 'menu-desc', desc || ''));
    /* A Claude Code page checks a model with its line under its name at the right end of the row, as the Claude Code
       panel does: the line wraps below, and the gap takes the room between. */
    if (current && AGENT === 'Claude Code' && cls.includes('described')) row.append(el('span', 'cl-grow'));
    if (current) row.append(AGENT === 'Codex' ? icon('check') : drawnCheck());
    return row;
  }
  /* The model in use's check on a Claude Code or OpenCode page, drawn as the Claude Code panel draws it: a stroke
     heavier than the codicon's, its short arm longer and its corner lower. */
  function drawnCheck() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'model-check');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', 'M3.2 8.2l3.3 3.6 6.3-7.4');
    svg.append(p);
    return svg;
  }

  function familyEl(f, current, query) {
    const box = el('div', 'model-family');
    box.dataset.key = f.key;
    if (f.variants.length === 1) {
      const v = f.variants[0];
      /* A model the agent describes has its line under its name, as in Claude Code's model list. */
      const words = v.description ? C.modelWords(f.name, v.description) : { name: f.name, details: v.geo ? v.label : '' };
      box.append(modelRow(`model-row${v.description ? ' described' : ''}`, words.name, words.details, { modelId: v.id }, v.id === current));
      return box;
    }
    const open = !!query || modelOpen.has(f.key);
    const top = modelRow('model-row multi', f.name, f.variants.map((v) => v.label).join(' · '), { family: f.key }, false);
    if (f.variants.some((v) => v.id === current)) top.classList.add('current');
    top.prepend(icon(open ? 'chevron-down' : 'chevron-right'));
    top.setAttribute('aria-expanded', open ? 'true' : 'false');
    const variants = el('div', 'model-variants');
    variants.hidden = !open;
    variants.append(...f.variants.map((v) => modelRow('model-variant', v.label, v.id.slice(v.id.lastIndexOf('/') + 1), { modelId: v.id }, v.id === current)));
    box.append(top, variants);
    return box;
  }

  function renderModelMenu() {
    /* The listed model the conversation runs, also when Claude Code names it without the context mark its list has. */
    const current = menuCurrent();
    const query = modelFilter.value.trim();
    const actions = [];
    if (caps.connect) actions.push(modelRow('model-action', 'Connect a provider…', '', { action: 'connect' }, false));
    /* A Claude Code page's list is told again whenever Claude Code's program lists other models (modelsChanged), so it
       has nothing to reload, as Claude Code's own menu has not; nor has a Codex page's, which asks again itself while
       Codex could not list them (codex-chrome.js modelRetries). */
    if (AGENT === 'OpenCode') actions.push(modelRow('model-action', 'Reload the model list', '', { action: 'reload' }, false));
    modelActions.replaceChildren(...actions);
    modelActions.hidden = !actions.length;
    /* A Codex page's list is Codex's (codex-chrome.js listRows): Default, the recommended set, over its models by Codex's
       names, the experimental ones under Experiments, and Codex's words and Retry where it could not list them; no row
       for a model Codex does not list, as Codex's list has none. */
    if (CH) {
      const own = (r) => {
        if (r.kind === 'group' || r.kind === 'unavailable') return el('div', r.kind === 'group' ? 'model-group-label' : 'menu-empty', r.name);
        const row = r.kind === 'retry' ? modelRow('model-action', r.name, '', { action: 'reload' }, false)
          : modelRow(`model-row${r.line ? ' described' : ''}`, r.name, r.line || '', r.kind === 'default' ? { action: 'default' } : { modelId: r.id }, r.checked);
        if (r.title) row.title = r.title;
        return row;
      };
      modelList.replaceChildren(...titled(CH.listRows({ list: models.list, current, error: models.error }).map(own)));
      renderEffort();
      renderSwitches();
      markModel();
      return;
    }
    const groupOf = (x) => (models.free ? "OpenCode's free models" : x.group || x.vendor || 'Other');
    /* Claude Code's models in the order its program lists them, as its own model menu has them. */
    const groups = C.filterModelFamilies(C.modelFamilies(models.list, groupOf, { ordered: AGENT === 'Claude Code' }), query);
    const out = [];
    if (models.error) out.push(el('div', 'menu-empty', `Couldn't list models: ${models.error}`));
    /* A Claude Code page's list is one, with no name over it, as the Claude Code panel's; one model it does not list is
       checked as Default (menuCurrent), with no In use group of its own. */
    const section = (label, families) => {
      const g = el('div', 'model-group');
      g.dataset.label = label;
      if (AGENT !== 'Claude Code') g.append(el('div', 'model-group-label', label));
      g.append(...families);
      return g;
    };
    if (AGENT !== 'Claude Code' && current && !query && !models.list.some((x) => x.id === current)) {
      out.push(section('In use', [familyEl({ key: current, name: current, variants: [{ id: current, name: current, geo: '', label: '' }] }, current, '')]));
    }
    for (const g of groups) out.push(section(g.label, g.families.map((f) => familyEl(f, current, query))));
    if (query && !groups.length) out.push(el('div', 'menu-empty', 'No model matches'));
    modelList.replaceChildren(...titled(out));
    renderEffort();
    renderSwitches();
    markModel();
  }

  /* On a Claude Code or OpenCode page the keys go on from the models to the Effort row and the switches, as the panel's
     go on to its Effort and Ultracode rows. */
  const ROWS = MF ? '.model-action, .model-row, .model-variant, .model-effort-label, .model-switch' : '.model-action, .model-row, .model-variant';
  const modelRows = () => [...modelMenu.querySelectorAll(ROWS)].filter((r) => !r.closest('[hidden]'));
  /* The holder of the keys names the lit row `rows[modelIndex]` while the menu is open, whether the keys or the pointer
     lit it, as the panel's model button names its lit row (media/model-menu-focus.js mark). */
  const nameLit = (rows = modelRows()) => { if (MF) MF.mark({ rows, index: modelIndex, holder: keyHolder(), list: modelList, open: !modelMenu.hidden }); };

  /* Only the list scrolls to the highlighted row: scrollIntoView would move the page too. */
  function markModel() {
    const rows = modelRows();
    modelIndex = Math.max(0, Math.min(modelIndex, rows.length - 1));
    rows.forEach((r, i) => r.classList.toggle('active', i === modelIndex));
    nameLit(rows);
    const a = rows[modelIndex];
    if (!a || !modelList.contains(a)) return;
    /* The first row lit shows the list from its top, with what heads it. */
    const top = a === rows[0] ? 0 : a.offsetTop;
    const bottom = top + a.offsetHeight;
    if (top < modelList.scrollTop) modelList.scrollTop = top;
    else if (bottom > modelList.scrollTop + modelList.clientHeight) modelList.scrollTop = bottom - modelList.clientHeight;
  }

  /* Its left edge on the model button's, as the Claude Code panel's new look puts its model menu, as far as the box has
     room for it; on a Codex page 4px to the left of it. */
  function placeModels() {
    const room = dock.getBoundingClientRect();
    const pill = (modelSel.closest('.model-pill') || modelSel).getBoundingClientRect();
    const inset = AGENT === 'Codex' ? 4 : 0;
    modelMenu.style.marginLeft = `${Math.round(Math.max(0, Math.min(pill.left - room.left - inset, room.width - modelMenu.offsetWidth)))}px`;
  }
  /* On a Claude Code or OpenCode page it stays there while it is open and the box's width changes, or the row under the
     box is laid out again (composer-fit.js data-fit, data-squeeze, data-lowered), as the panel's model menu keeps to
     its button; a Codex page's stays where it opened. */
  if (AGENT !== 'Codex') {
    const follow = () => { if (!modelMenu.hidden) placeModels(); };
    if (typeof ResizeObserver === 'function') new ResizeObserver(follow).observe(dock);
    if (typeof MutationObserver === 'function') new MutationObserver(follow).observe($('tools'), { attributes: true, attributeFilter: ['data-fit', 'data-squeeze', 'data-lowered'] });
  }
  /* Every agent's page has its list in a narrow box over the pill, under the word "Model", as in the Claude Code panel's
     new look; on a page with no box to filter the list the word heads the list and scrolls with it, as the panel's
     header does (modelTitle), and on any other page it stays over the box. */
  if (!modelFilter.hidden) modelMenu.prepend(modelTitle);
  function openModels() {
    closeMenu();
    closeModeMenu(false);
    modelFilter.value = '';
    const current = menuCurrent();
    if (current) modelOpen.add(C.modelVariant(current).base);
    modelMenu.hidden = false;
    placeModels();
    modelSel.setAttribute('aria-expanded', 'true');
    renderModelMenu();
    /* The row in use lit, on a Codex page Default while it is checked. */
    const i = modelRows().findIndex((r) => r.dataset.modelId === current || (r.dataset.action === 'default' && r.classList.contains('current')));
    modelIndex = i >= 0 ? i : 0;
    markModel();
    /* A Claude Code page's model button keeps the keys, as the panel's. */
    (MF ? keyHolder() : modelFilter.hidden ? modelMenu : modelFilter).focus();
  }

  function closeModels(refocus) {
    if (modelMenu.hidden) return;
    modelMenu.hidden = true;
    if (CH) CH.modelsClosed();
    modelSel.setAttribute('aria-expanded', 'false');
    if (MF) markModel();
    if (refocus) input.focus();
  }

  function toggleFamily(key, open) {
    if (open === undefined ? !modelOpen.has(key) : open) modelOpen.add(key);
    else modelOpen.delete(key);
    renderModelMenu();
    const i = modelRows().findIndex((r) => r.dataset.family === key);
    if (i >= 0) { modelIndex = i; markModel(); }
  }

  function activateModelRow(row) {
    if (!row) return;
    /* The Effort row takes the next level and a switch's row its other value, the menu staying open, as the panel's. */
    if (row.classList.contains('model-effort-label')) {
      const now = effortShown();
      const next = now ? C.nextEffort(now) : '';
      if (next) pickEffort(next);
      return;
    }
    if (row.classList.contains('model-switch')) { flipSwitch(row); return; }
    if (row.dataset.family) { toggleFamily(row.dataset.family); return; }
    closeModels(true);
    /* A Claude Code page's pick, of the row in use too, leaves the newest reply's model out of the pill's name until
       the next reply, as the Claude Code panel's pick does (paintModelBtn). */
    if (MN && row.dataset.modelId) { modelSel.dataset.servedOff = MN.servedKey(head && head.served); paintModelBtn(!lastModels); }
    if (row.dataset.action === 'reload') {
      paintModelBtn(true);
      api.postMessage({ type: 'reloadModels' });
    } else if (row.dataset.action === 'connect') {
      api.postMessage({ type: 'connectProvider' });
    } else if (CH) {
      /* A row of Codex's list, picked as on Codex's page (codex-chrome.js pickRow). */
      CH.pickRow({ action: row.dataset.action || '', modelId: row.dataset.modelId || '', current: row.classList.contains('current') });
    } else if (row.dataset.modelId && row.dataset.modelId !== menuCurrent()) {
      /* The pick is the conversation's choice from now on; a pick that fails has the list told again. */
      models.selection = row.dataset.modelId;
      api.postMessage({ type: 'setModel', id: row.dataset.modelId });
    }
  }

  /* Opened by a click no key made, the pointer's or a script's, the lit row has no ring until a key moves it
     (media/model-menu-focus.js openedBy). */
  modelSel.addEventListener('click', (e) => {
    if (!modelMenu.hidden) { closeModels(true); return; }
    openModels();
    if (MF) MF.openedBy(modelMenu, e);
  });
  modelFilter.addEventListener('input', () => {
    renderModelMenu();
    const i = modelFilter.value.trim() ? modelRows().findIndex((r) => r.dataset.modelId) : 0;
    modelIndex = Math.max(0, i);
    markModel();
  });
  const modelKeys = (e) => {
    const rows = modelRows();
    const row = rows[modelIndex];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (rows.length) { modelIndex = (modelIndex + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; markModel(); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      activateModelRow(row);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeModels(true);
    } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !modelFilter.value && row && row.dataset.family) {
      e.preventDefault();
      toggleFamily(row.dataset.family, e.key === 'ArrowRight');
    } else if (ES && modelFilter.hidden && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !effortBox.hidden
      && (!row || row.classList.contains('current') || row.classList.contains('model-effort-label'))) {
      /* In a list with no filter box (a Claude Code page's) Left and Right with the model in use or the Effort row lit
         move the effort, as the panel passes them to its slider, and a screen reader is told the level; in the box they
         move the caret. */
      stepEffortByKey(e, pickEffort);
    }
  };
  /* The level a key takes for the effort in use (media/effort-slider.js keyLevel), taken with `pick` and said to a
     screen reader as the panel says it; a key the slider leaves alone is left to the page. */
  function stepEffortByKey(e, pick) {
    const now = effortShown();
    const to = now ? ES.keyLevel(e, now.values.map((v) => v.value), now.value) : undefined;
    if (to === undefined) return;
    e.preventDefault();
    if (!to) return;
    pick(to);
    sayToReader(`Effort ${ES.nameAt(now, now.values.findIndex((v) => v.value === to))}`);
  }
  modelFilter.addEventListener('keydown', modelKeys);
  /* A Codex page's menu takes the keys pressed in it. A Claude Code page's takes those pressed on the model button, which
     keeps them, and of those pressed in the menu the ones its slider leaves to it, Escape, as the panel's
     (media/model-menu-focus.js menuKey); Space there takes the lit row as Enter does. They are taken where they are
     pressed, before the page's own Esc stops the turn. */
  if (modelFilter.hidden && !MF) modelMenu.addEventListener('keydown', modelKeys);
  else if (modelFilter.hidden) {
    const menuKeys = (e) => {
      if (modelMenu.hidden || e.isComposing || e.keyCode === 229) return;
      if (e.key === ' ' && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        if (!e.repeat) activateModelRow(modelRows()[modelIndex]);
        return;
      }
      modelKeys(e);
    };
    modelSel.addEventListener('keydown', menuKeys);
    modelMenu.addEventListener('keydown', (e) => { if (MF.menuKey(e, { menu: modelMenu, own: effortBox })) menuKeys(e); });
    document.addEventListener('keydown', (e) => { if (e.target === document.body) menuKeys(e); }, true);
  }
  /* Tab from the model button to the menu's first stop and from its last on past the button, Shift+Tab from its first
     back to the button; the menu shut once the focus goes anywhere but the menu, the button and the message box. */
  if (MF) MF.wire({ doc: document, pill: modelSel, menu: modelMenu, area: dock, isOpen: () => !modelMenu.hidden, close: () => closeModels(false), keep: (to) => to === input });
  /* A click in the list keeps the focus in the filter, or in the menu with no filter, so the keys go on working. */
  modelMenu.addEventListener('mousedown', (e) => { if (e.target !== modelFilter) e.preventDefault(); });
  modelMenu.addEventListener('click', (e) => activateModelRow(e.target.closest('.menu-item')));
  document.addEventListener('mousedown', (e) => {
    if (!modelMenu.hidden && !modelMenu.contains(e.target) && !modelSel.contains(e.target)) closeModels(false);
  });
  /* The row under the pointer is the lit row of the / and @ lists and of the model list, as on Claude Code's panel
     (media/claude-pointer-leads.js); Codex's composer keeps its own. */
  if (AGENT !== 'Codex' && window.ClaudePointerLeads) {
    window.ClaudePointerLeads.leadLists(document, [
      { el: menuEl, rows: () => [...menuEl.querySelectorAll('.menu-item[data-index]')], pick: (row) => { if (menu) menu.index = Number(row.dataset.index); } },
      { el: modelMenu, rows: modelRows, pick: (row) => { modelIndex = modelRows().indexOf(row); nameLit(); },
        rowOf: (t) => (effortBox.contains(t) && modelRows().find((r) => effortBox.contains(r))) || null },
    ]);
  }

  /* ---------- mode and effort ---------- */

  /* The mode pill as permission modes (composer.js permissionModes): Ask before edits, Edit automatically, Plan, or
     Bypass permissions in place of the first two. */
  function applyMode() {
    if (!perm.shown) return false;
    const sel = optionSels.mode;
    const o = (lastOptions || []).find((x) => x && x.id === 'mode');
    const { entries, value } = C.permissionModes(o, perm.auto, perm.bypass);
    sel.hidden = false;
    sel.replaceChildren(...entries.map((v) => {
      const opt = option(v.value, v.name);
      if (v.description) opt.title = v.description;
      return opt;
    }));
    sel.value = value;
    sel.dataset.current = value;
    const shown = entries.find((v) => v.value === value);
    sel.title = `Permission mode: ${shown ? shown.name : value}${shown && shown.description ? `. ${shown.description}` : ''}`;
    if (sel.parentElement) sel.parentElement.classList.toggle('auto-edit', value === C.AUTO);
    return true;
  }

  /* The approval policy and sandbox the next turn runs with, from the 'options' message, for the mode's tooltip. */
  let modePolicy = null;
  function applyOptions(list) {
    lastOptions = Array.isArray(list) ? list : [];
    const byId = new Map((Array.isArray(list) ? list : []).map((o) => [o.id, o]));
    for (const [id, sel] of Object.entries(optionSels)) {
      if (id === 'mode' && AGENT === 'OpenCode' && applyMode()) continue;
      const o = byId.get(id);
      /* A Claude Code conversation's modes in Claude Code's words, each with its line in its tooltip. */
      const values = id === 'mode' && AGENT === 'Claude Code' && o ? C.claudeModes(o.values, o.value) : o && Array.isArray(o.values) ? o.values : [];
      sel.hidden = !values.length;
      if (!values.length) { sel.replaceChildren(); continue; }
      sel.replaceChildren(...values.map((v) => {
        const opt = option(v.value, v.name || v.value);
        if (v.description) opt.title = v.description;
        /* A mode Codex's requirements or config.toml keep from being picked is one Shift+Tab passes over. */
        if (id === 'mode' && typeof v.disabledBy === 'string' && v.disabledBy) opt.disabled = true;
        return opt;
      }));
      /* Setting a value the list does not hold leaves the select empty, and a select sized to its text then has no
         width: take the first value instead. */
      const value = values.some((v) => v.value === o.value) ? o.value : values[0].value;
      sel.value = value;
      sel.dataset.current = value;
      /* A Claude Code conversation's mode no one has named yet shows none (media/claude-start-pills.js). */
      if (id === 'mode' && SP && o.pending === true) { SP.placeholder(sel, document); sel.dataset.current = ''; sel.title = SP.PENDING_TIP; continue; }
      const shown = values.find((v) => v.value === value);
      sel.title = `${o.name || id}: ${shown ? shown.name || shown.value : value}${shown && shown.description && AGENT === 'Claude Code' ? `. ${shown.description}` : ''}`;
      if (id === 'mode' && modePolicy) sel.title = X.modeTitle(sel.title, modePolicy);
    }
    /* The effort is picked in the model list's popup and named on the model pill. */
    optionSels.effort.hidden = true;
    paintModelBtn(!lastModels);
    paintRing();
    /* An open list follows the options too: a Codex page's Default is checked by the effort in use. */
    if (!modelMenu.hidden) renderModelMenu();
    paintModePill();
    if (!modeMenu.hidden) renderModeMenu();
    paintTurnControls();
  }

  /* ---------- the mode pill's menu ---------- */

  /*
   * The mode pill opens a menu of its own in place of the select's list, as the Claude Code panel's new look has it:
   * "Mode" and the two keys that move through the modes over the list, then each mode with its icon and its line, the
   * one in use checked. The select stays where it is and holds the mode, so Shift+Tab and a pick both set it and send
   * its change; the pill shows the icon of the mode in use. A Codex page has its own (codex-chrome.js).
   */
  const MODE_ICONS = Object.freeze({ default: 'hand', build: 'hand', acceptEdits: 'code', 'build:auto': 'code', plan: 'plan', auto: 'auto',
    bypassPermissions: 'shield-off', 'build:bypass': 'shield-off', dontAsk: 'circle-slash' });
  /* The icons the codicons have nothing close to: a raised hand, an A in a ring, and Plan's page rolled up at its foot.
     Manual's raised hand, Accept edits' </> and Plan's scroll are the panel's own Hand, Code and Scroll
     (ThirdPartyNotices.txt), each in its own box (`view`) and in lines of 1.25px on a 16px icon (`line`, in that box's
     units), as the panel's new look draws them. */
  const DRAWN_ICONS = Object.freeze({
    hand: Object.freeze({ view: '2 2 16 16', line: 1.25, d: ['M16.375 10.35L16.375 7.406C16.375 6.75 15.843 6.218 15.188 6.218C14.532 6.218 14 6.75 14 7.406L14 10.5L14 5.677C14 5.021 13.468 4.489 12.813 4.489C12.157 4.489 11.625 5.021 11.625 5.677L11.625 9.75L11.625 4.813C11.625 4.157 11.093 3.625 10.438 3.625C9.782 3.625 9.25 4.157 9.25 4.813L9.25 9.75L9.25 5.677C9.25 5.021 8.718 4.489 8.063 4.489C7.407 4.489 6.875 5.021 6.875 5.677L6.875 10.7C5.65 8.8 3.29 8.98 3.66 10.28C4.8 14.6 7.3 17.375 10.625 17.375C13.9 17.375 16.375 14.6 16.375 11.2L16.375 8.33'] }),
    code: Object.freeze({ view: '1 1 18 18', line: 1.25 * 18 / 16, d: ['M6.5 6.5L3 10L6.5 13.5M13.5 6.5L17 10L13.5 13.5M9 16.375L11 3.625'] }),
    /* The Claude Code panel's new look's own: a ring of 6.375 and an A in it. */
    auto: ['M8 1.625a6.375 6.375 0 1 1 0 12.75A6.375 6.375 0 0 1 8 1.625z', 'M5.5 10.625L8 4.875L10.5 10.625M6.375 8.875L9.625 8.875'],
    plan: Object.freeze({ view: '2 2 16 16', line: 1.25, d: ['M14.375 12.62L14.375 5.22C14.375 4.66 14.375 4.38 14.266 4.17C14.17 3.98 14.017 3.83 13.829 3.73C13.615 3.62 13.335 3.62 12.775 3.62L6.225 3.62C5.665 3.62 5.385 3.62 5.171 3.73C4.983 3.83 4.83 3.98 4.734 4.17C4.625 4.38 4.625 4.66 4.625 5.23L4.625 13.18C4.625 14.3 4.625 14.86 4.843 15.28C5.035 15.66 5.341 15.97 5.717 16.16C6.145 16.38 6.705 16.38 7.825 16.38L14.125 16.38C14.824 16.38 15.173 16.38 15.449 16.26C15.817 16.11 16.109 15.82 16.261 15.45C16.375 15.17 16.375 14.82 16.375 14.12C16.375 13.66 16.375 13.43 16.299 13.24C16.197 13 16 12.8 15.758 12.7C15.574 12.62 15.341 12.62 14.875 12.62L9.312 12.62C8.795 12.62 8.375 13.04 8.375 13.56L8.375 14.88C8.375 15.7 7.703 16.38 6.875 16.38',
      'M7.5 6.88L10.5 6.88M7.5 9.38L8.813 9.38'] }),
    /* Bypass permissions: the Claude Code panel's ShieldSlash, a shield struck through (ThirdPartyNotices.txt). */
    'shield-off': ['M5.9 3.05c.75-.25 1.45-.6 2.1-1.05 1.4 1 3 1.5 5 1.6v4.1c0 .9-.18 1.72-.52 2.47M10.95 12.2C10.13 12.95 9.13 13.56 8 14c-3-1.1-5-3.3-5-6.3V4.3M2.25 2.25l11.5 11.5'],
  });
  function modeIcon(value) {
    const name = MODE_ICONS[value] || 'robot';
    if (!DRAWN_ICONS[name]) return icon(name);
    const drawn = Array.isArray(DRAWN_ICONS[name]) ? { d: DRAWN_ICONS[name] } : DRAWN_ICONS[name];
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'mode-icon');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', drawn.view || '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', String(drawn.line || 1.2));
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of drawn.d) { const p = document.createElementNS(SVG_NS, 'path'); p.setAttribute('d', d); svg.append(p); }
    return svg;
  }
  const modeSelect = optionSels.mode;
  const modePick = modeSelect.closest('.mode-pick');
  const modeMenu = el('div', 'mode-menu');
  modeMenu.setAttribute('role', 'menu');
  modeMenu.setAttribute('aria-label', 'Mode');
  modeMenu.hidden = true;
  dock.append(modeMenu);
  const ownModeMenu = () => !CH && !!modePick;
  function modeList() {
    return [...modeSelect.options].filter((o) => !o.disabled).map((o) => ({ value: o.value, name: o.textContent, description: o.title || '' }));
  }
  const modeOption = () => lastOptions.find((o) => o && o.id === 'mode') || null;
  /* The pill's icon is the mode's, and its tooltip the mode's line and the key that moves on from it. */
  function paintModePill() {
    if (!ownModeMenu()) return;
    const at = modePick.firstElementChild;
    const value = modeSelect.value || '';
    /* The mode in use, for the sheets that colour the stop button by it (claude-plan-states.css). */
    document.body.dataset.clMode = value;
    /* A pending mode keeps Manual's icon, hidden, for its room (claude-start-pills.css). */
    const pending = !!SP && !value;
    modePick.toggleAttribute('data-pending', pending);
    const drawn = pending ? 'default' : value;
    if (at && at !== modeSelect && at.dataset.mode !== drawn) {
      const next = modeIcon(drawn);
      next.dataset.mode = drawn;
      at.replaceWith(next);
    }
    const now = modeList().find((m) => m.value === value);
    if (pending) modeSelect.title = SP.PENDING_TIP;
    else if (now && now.description) modeSelect.title = `${now.description} (Shift+Tab)`;
  }
  function renderModeMenu() {
    const head = el('div', 'mode-menu-head');
    const keys = el('span', 'mode-menu-keys');
    keys.append(el('kbd', null, 'Shift'), document.createTextNode(' '), el('kbd', null, 'Tab'), document.createTextNode(' to switch'));
    /* No keys to move on with while the mode is pending: there is no mode to move on from. */
    head.append(el('span', 'mode-menu-title', 'Mode'), ...(SP && !modeSelect.value ? [] : [keys]));
    const rows = modeList().map((m) => {
      const row = el('button', `menu-item mode-row${m.value === modeSelect.value ? ' current' : ''}`);
      row.type = 'button';
      row.setAttribute('role', 'menuitemradio');
      row.setAttribute('aria-checked', m.value === modeSelect.value ? 'true' : 'false');
      row.dataset.mode = m.value;
      const words = el('span', 'mode-row-words');
      words.append(el('span', 'menu-name', m.name), ...(m.description ? [el('span', 'menu-desc', m.description)] : []));
      row.append(modeIcon(m.value), words, ...(m.value === modeSelect.value ? [icon('check')] : []));
      return row;
    });
    /* A mode Claude Code cannot switch to here stays listed, greyed with the reason, before Bypass permissions, as its
       panel's menu lists auto mode turned off. */
    const off = AGENT === 'Claude Code' ? C.offModes(modeOption()) : [];
    for (const m of off) {
      const row = el('button', 'menu-item mode-row off');
      row.type = 'button';
      row.setAttribute('role', 'menuitemradio');
      row.setAttribute('aria-checked', 'false');
      row.setAttribute('aria-disabled', 'true');
      row.dataset.mode = m.value;
      const words = el('span', 'mode-row-words');
      words.append(el('span', 'menu-name', m.name), ...(m.description ? [el('span', 'menu-desc', m.description)] : []));
      row.append(modeIcon(m.value), words);
      const at = rows.findIndex((r) => r.dataset.mode === 'bypassPermissions');
      rows.splice(at < 0 ? rows.length : at, 0, row);
    }
    modeMenu.replaceChildren(head, ...rows);
  }
  /* Opened with the pointer (`byPointer`), the row it puts the focus on shows no ring of the keys, as no row of the
     Claude Code panel's menu has one until a key moves among them. */
  function openModeMenu(byPointer) {
    if (modeSelect.hidden || modeSelect.disabled || !modeList().length) return;
    closeModels(false);
    closeMenu();
    renderModeMenu();
    modeMenu.hidden = false;
    /* Over the message box, its right edge on the box's. */
    modeMenu.style.bottom = `${Math.round(dock.getBoundingClientRect().bottom - form.getBoundingClientRect().top + 6)}px`;
    modePick.setAttribute('aria-expanded', 'true');
    const at = modeMenu.querySelector('.mode-row.current') || modeMenu.querySelector('.mode-row');
    if (at) at.focus({ preventScroll: true, ...(byPointer ? { focusVisible: false } : {}) });
  }
  function closeModeMenu(refocus) {
    if (modeMenu.hidden) return;
    modeMenu.hidden = true;
    modePick.setAttribute('aria-expanded', 'false');
    if (refocus) input.focus();
  }
  if (modePick) {
    modePick.setAttribute('aria-haspopup', 'menu');
    modePick.setAttribute('aria-expanded', 'false');
    modePick.addEventListener('mousedown', (e) => {
      if (!ownModeMenu() || e.button !== 0) return;
      e.preventDefault();
      if (modeMenu.hidden) openModeMenu(true); else closeModeMenu(true);
    });
    modeSelect.addEventListener('keydown', (e) => {
      if (!ownModeMenu() || !['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      openModeMenu();
    });
    modeSelect.addEventListener('change', () => paintModePill());
  }
  modeMenu.addEventListener('mousedown', (e) => e.preventDefault());
  modeMenu.addEventListener('click', (e) => {
    const row = e.target.closest('.mode-row');
    if (!row || row.classList.contains('off')) return;
    closeModeMenu(true);
    if (row.dataset.mode === modeSelect.value) return;
    /* Claude Code's "Switch to bypass permissions?" comes first while it has that question (claude-extras.js). */
    if (row.dataset.mode === 'bypassPermissions' && CL && CL.askBypassSwitch(false)) return;
    modeSelect.value = row.dataset.mode;
    modeSelect.dispatchEvent(new Event('change'));
  });
  modeMenu.addEventListener('keydown', (e) => {
    const rows = [...modeMenu.querySelectorAll('.mode-row')];
    const i = rows.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = rows[(i + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length];
      if (next) next.focus({ preventScroll: true });
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeModeMenu(true);
    } else if (e.key === 'Tab') {
      closeModeMenu(false);
    }
  });
  document.addEventListener('mousedown', (e) => {
    if (!modeMenu.hidden && !modeMenu.contains(e.target) && !(modePick && modePick.contains(e.target))) closeModeMenu(false);
  });
  window.addEventListener('resize', () => closeModeMenu(false));

  /* ---------- Codex's plan mode and IDE context (media/codex-turn.js) ---------- */

  function paintTurnControls() {
    const p = T.planToggle(lastOptions);
    planBtn.hidden = !p.shown;
    planBtn.classList.toggle('on', p.on);
    planBtn.setAttribute('aria-pressed', p.on ? 'true' : 'false');
    planBtn.title = p.title;
    /* Codex's own switch is read out as Plan. */
    if (AGENT === 'Codex') planBtn.setAttribute('aria-label', 'Plan');
    planBtn.lastChild.textContent = p.label;
    const i = T.ideToggle(ideState);
    ideBtn.hidden = !i.shown;
    ideBtn.classList.toggle('on', i.on);
    ideBtn.setAttribute('aria-pressed', i.on ? 'true' : 'false');
    ideBtn.title = i.title;
    placeholder();
    paintImplement();
  }
  /* Implement this plan? over the box, for the plan the last turn proposed in plan mode; only the log's rows after
     your last message are read. While it asks, the plan's row has the ringed dot of a row that waits for your answer
     (data-asked, an attribute, which the row's class drawn anew leaves), as the Claude Code panel's new look rings the
     row of a plan it asks you to accept; and the plan opens beside the conversation, the focus left here, as that panel
     opens it with the question: once for each plan, and only for one a turn proposed while the page was open
     (T.opensPlanBeside). A sub-agent's page that takes no message shows no question. */
  let askedPlanRow = null;
  let implementSawWork = false;
  const plansOpened = new Set();
  function paintImplement() {
    const tail = [];
    for (let i = ordered.length - 1; i >= 0; i--) {
      const it = ordered[i].item;
      if (!it) continue;
      tail.unshift({ id: it.id, kind: it.kind, otherKind: it.otherKind, state: it.state });
      if (it.kind === 'user') break;
    }
    if (head && head.status !== 'idle') implementSawWork = true;
    const id = caps.implementPlan ? T.implementTarget(tail, { idle: !!head && head.status === 'idle', plan: T.planOn(lastOptions), answered: planAnswered }) : '';
    const row = id && !document.body.classList.contains('cx-child-ro') ? nodes.get(id) : null;
    const rowEl = row && row.planRow ? row.el : null;
    if (askedPlanRow && askedPlanRow !== rowEl) delete askedPlanRow.dataset.asked;
    if (rowEl) rowEl.dataset.asked = 'true';
    askedPlanRow = rowEl;
    if (rowEl && T.opensPlanBeside(id, { live: implementSawWork, opened: plansOpened })) {
      plansOpened.add(id);
      if (row.item && row.item.text) api.postMessage({ type: 'cxShowPlan', text: row.item.text, beside: true });
    }
    if (implementBox.dataset.plan === id && implementBox.hidden === !id) return;
    implementBox.dataset.plan = id;
    implementBox.hidden = !id;
  }
  function answerPlan(yes) {
    const id = implementBox.dataset.plan || '';
    if (!id) return;
    planAnswered.add(id);
    keep({ planAnswered: [...planAnswered].slice(-50) });
    /* The plan goes with the answer, so that the plan's tab showing it closes (ChatPanel.implementPlan). */
    const row = yes ? nodes.get(id) : null;
    if (yes) api.postMessage({ type: 'implementPlan', plan: (row && row.item && row.item.text) || '' });
    paintImplement();
  }
  implementBox.querySelector('.implement-yes').addEventListener('click', () => answerPlan(true));
  implementBox.querySelector('.implement-no').addEventListener('click', () => answerPlan(false));
  planBtn.addEventListener('click', () => {
    const value = T.planToggleValue(lastOptions);
    if (value) api.postMessage({ type: 'setOption', id: T.PLAN_OPTION, value });
  });
  ideBtn.addEventListener('click', () => {
    ideState = { ...ideState, on: !T.ideToggle(ideState).on };
    paintTurnControls();
    api.postMessage({ type: 'setIdeContext', on: ideState.on });
  });

  for (const [id, sel] of Object.entries(optionSels)) {
    sel.addEventListener('change', () => {
      if (sel.value === sel.dataset.current) return;
      if (id === 'mode' && perm.shown && AGENT === 'OpenCode') { if (sel.value) api.postMessage({ type: 'setPermissionMode', mode: sel.value }); }
      else api.postMessage({ type: 'setOption', id, value: sel.value });
    });
  }

  /* ---------- attachments ---------- */

  /* A narrow box cuts off a long placeholder, so the full list of hints goes in the tooltip. */
  /* Claude Code's prompt suggestion ('suggestion' { text }), '' for none: gone once anything is sent. */
  let suggestion = '';
  function setSuggestion(text) {
    const t = String(text || '');
    if (t === suggestion) return;
    suggestion = t;
    placeholder();
  }
  /* The page's focus and the editor's selection decide whether a suggestion shows (C.suggestionShows), so they set the
     placeholder again while there is one and the box is empty. */
  function suggestionMoves() {
    if (suggestion && !input.value) placeholder();
  }
  window.addEventListener('focus', suggestionMoves);
  window.addEventListener('blur', suggestionMoves);
  function placeholder() {
    const hints = [];
    attachBtn.hidden = CX ? !caps.images : !C.addMenu(takes()).length;
    /* Whether what "+" attaches includes images, which shows only in its menu. */
    attachBtn.dataset.images = caps.images ? 'true' : 'false';
    /* An OpenCode page has / and its hint only while OpenCode offers commands of its own; the page's own commands
       still come with a typed /. */
    const anyCommand = AGENT === 'OpenCode' ? commands.length > 0 : slashCommands('').length > 0;
    if (anyCommand) hints.push('/ for commands');
    if (caps.files) hints.push('@ for files');
    const busy = running();
    input.placeholder = busy ? BUSY_PLACEHOLDER : hints.length ? `Ask ${AGENT}. ${hints.join(', ')}` : BASE_PLACEHOLDER;
    /* The idle box reads as Claude Code's panel has it, Ask and the agent's name, on every agent's page; the hints stay
       in the tooltip. */
    if (!busy) input.placeholder = AGENT === 'Claude Code' ? 'Ask Claude' : `Ask ${AGENT}`;
    /* Claude Code's prompt suggestion stands in the empty, idle box; Tab takes it. While the editor has lines selected
       and the page does not have the keyboard, the box says the keys that bring them in instead (C.suggestionShows). */
    if (C.suggestionShows({ suggestion, busy, selection: !!editorCtx.selection, pageFocused: document.hasFocus() })) input.placeholder = suggestion;
    if (!busy && T.planOn(lastOptions)) input.placeholder = T.PLAN_PLACEHOLDER;
    /* A Codex page keeps Codex's own words where they say what is Codex's own: plan mode's, and, while its background
       agents show over the box, how to tag one (codex-chrome.js placeholderOf). */
    if (CH && !busy && (T.planOn(lastOptions) || window.CodexChrome.agentsShown(ordered.map((e) => e.item)))) {
      input.placeholder = CH.placeholder({ plan: T.planOn(lastOptions), started: userEntries.length > 0 });
    }
    if (goalMode) input.placeholder = T.GOAL_PLACEHOLDER;
    if (childNote) input.placeholder = childNote;
    const more = [];
    if (anyCommand) more.push('/ for commands');
    if (caps.files) more.push('@ for workspace files');
    if (caps.images) more.push('paste or drop images');
    if (caps.pdf || caps.text) more.push(`paste or drop ${caps.pdf && caps.text ? 'PDF and text' : caps.pdf ? 'PDF' : 'text'} files`);
    const mac = /Mac/.test(navigator.platform || '');
    const sendKey = composerSet.ctrlEnter ? `${mac ? 'Cmd' : 'Ctrl'}+Enter to send, Enter for a new line` : 'Enter to send, Shift+Enter for a new line';
    input.title = [sendKey, ...more].join('; ');
    /* The send button is named and hovered as the Claude Code panel's new look names it, whichever key sends; the
       box's own hover says the key. A Codex page names its button as Codex's own does (codex-cmds.js). */
    if (AGENT !== 'Codex') {
      sendBtn.title = 'Send message';
      sendBtn.setAttribute('aria-label', 'Send message');
    }
    if (CC) CC.placeholder(input, sendBtn, mac);
    /* The / button opens the list, as on the Claude Code panel's message box, on every agent's page. */
    slashBtn.hidden = !anyCommand;
    if (CH) CH.paint();
  }

  /* Codex's page says these in its notifications at the top of the page, where its prompts are, each at a level
     (`level`, or else the one its words take) as Codex's page draws its toasts (codex-mcp-reauth.js notify). */
  function showNote(text, level) {
    if (AGENT === 'Codex' && window.CodexMcpReauth) { window.CodexMcpReauth.notify({ el, icon }, text, level); return; }
    noteEl.textContent = text;
    noteEl.hidden = !text;
    clearTimeout(noteTimer);
    if (text) noteTimer = setTimeout(() => { noteEl.hidden = true; }, 8000);
  }

  /* The pill under the message box for what the editor offers (composer.js contextPill), or null. None while the IDE
     context goes with each message: it already names the active file and its selection, as Codex's own panel has it. */
  function ctxNow() {
    if (!caps.selection && !caps.files) return null;
    /* A page with Codex's IDE context switch tells the agent about the editor through it alone: with the switch off,
       as in Codex's own page, nothing of the editor goes with a message and no pill shows. */
    if (ideState.shown) return null;
    const pinned = new Set(selections.map((x) => `${x.path}:${x.startLine}-${x.endLine}`));
    return C.contextPill(editorCtx, { selection: composerSet.attachSelection, file: composerSet.attachFile }, dropped, pinned);
  }
  /* The editor's selection or file that goes with the next message, or null. */
  function autoItem() {
    const p = ctxNow();
    return p && p.goes ? p.item : null;
  }
  /* The pill is lit while its item goes with the message; the × leaves the item out of this message. */
  function renderCtx() {
    const p = ctxNow();
    ctxPill.hidden = !p;
    selBtn.hidden = !p;
    if (!p) { ctxPill.className = 'pill ctx-pill'; selBtn.textContent = ''; return; }
    const { item, goes, pinned } = p;
    ctxPill.className = `pill ctx-pill ctx-${item.kind}${goes ? ' on' : ''}${dropped.has(item.key) ? ' dropped' : ''}`;
    ctxPill.title = item.path;
    /* A selection says how many lines it is, as the Claude Code panel's new look has it, its file and lines in the
       tooltip below. */
    const lineCount = item.kind === 'selection' && item.startLine > 0 ? item.endLine - item.startLine + 1 : 0;
    /* Its last word apart, which a narrow row leaves out (composer-fit.js). */
    if (NEW_LOOK && lineCount) selBtn.replaceChildren(`${lineCount} line${lineCount === 1 ? '' : 's'}`, el('span', 'sel-word', ' selected'));
    /* A file's name, outside a Codex page, in two parts, as the Claude Code panel's new look writes it: where the pill
       is too narrow for it the first part is cut short and the extension stays (C.nameParts, chat.css .ctx-name). */
    else if (item.kind === 'file' && AGENT !== 'Codex') {
      const [start, end] = C.nameParts(item.label);
      selBtn.replaceChildren(el('span', 'ctx-name-start', start), ...(end ? [el('span', 'ctx-name-end', end)] : []));
    } else selBtn.textContent = item.label;
    ctxDrop.hidden = !goes;
    /* While it goes, the tooltip says what the agent is shown, as the Claude Code panel's new look words it
       (C.contextTip), then what a click on the pill does. */
    const tip = C.contextTip(item, AGENT === 'Claude Code' ? 'Claude' : AGENT);
    if (pinned) selBtn.title = `${item.label} is added to the message`;
    else if (item.kind === 'selection') selBtn.title = goes ? `${tip}. Click to keep it even after you select something else.` : `Add ${item.label} to the message`;
    else selBtn.title = goes ? `${tip}. Click to leave it out.` : `Send ${item.label} with the message`;
  }

  /* An image's name on its chip in the box, as Claude Code's panel writes it, on every agent's page: a pasted one
     (image.png) is Image, or Image 2 when it is the second of the images; another goes by its file's name. */
  const imageLabel = (img) => {
    if (img.name !== 'image.png') return img.name;
    return images.length > 1 ? `Image ${images.indexOf(img) + 1}` : 'Image';
  };
  function renderAttachments() {
    const chips = [];
    for (const img of images) {
      const chip = el('span', 'att-chip att-image');
      const thumb = el('img');
      thumb.src = img.url;
      thumb.alt = img.name;
      const x = el('button', 'att-remove', '×');
      x.type = 'button';
      /* The words of Claude Code's panel on every agent's page: the tooltip, and the chip's name after it for a screen
         reader. */
      x.title = 'Remove attachment';
      x.setAttribute('aria-label', `Remove attachment ${imageLabel(img)}`);
      x.dataset.remove = `img:${img.id}`;
      chip.append(thumb, el('span', 'att-name', imageLabel(img)), x);
      chip.title = img.name;
      chips.push(chip);
    }
    /* A PDF or a text file is a card of its name, as Claude Code's panel draws one; a text an editor command attached
       opens in an editor on a click, as there. */
    for (const doc of documents) {
      const chip = el('span', 'att-chip att-document');
      const x = el('button', 'att-remove', '×');
      x.type = 'button';
      x.title = 'Remove attachment';
      x.setAttribute('aria-label', `Remove attachment ${doc.name}`);
      x.dataset.remove = `doc:${doc.id}`;
      chip.title = doc.name;
      chip.append(icon('file'), el('span', 'att-name', doc.name), x);
      if (doc.editor) chip.dataset.open = String(doc.id);
      /* A Pasted text card opens its words (openPasted), named for a screen reader as Claude Code's panel names it. */
      if (doc.pasted) {
        chip.classList.add('att-pasted', 'opens');
        chip.setAttribute('role', 'button');
        chip.setAttribute('aria-label', doc.name);
        chip.tabIndex = 0;
        chip.dataset.pasted = String(doc.id);
      }
      chips.push(chip);
    }
    for (const sel of selections) {
      const chip = el('span', 'att-chip att-selection');
      const x = el('button', 'att-remove', '×');
      x.type = 'button';
      x.title = 'Remove this selection';
      x.dataset.remove = `sel:${sel.id}`;
      chip.title = sel.path;
      chip.append(el('span', 'chip-label', 'Selection'), el('span', 'att-name', sel.label), x);
      chips.push(chip);
    }
    /* A Codex page's own cards go with them: the file ranges an @ named and a long paste sent as a file. */
    attachEl.replaceChildren(...(CM ? CM.rangeChips() : []), ...chips, ...(CM ? CM.pasteChips() : []));
    renderCtx();
    paintSend();
  }

  /* The banner at the top of the message box for the files a drop, a paste or Attach file left out, as Claude Code's
     panel shows it (C.leftOutBanner): its error sign, the note with its first sentence brighter (C.noticeHead) and a ×
     that dismisses it. It stays until dismissed; the next files added replace it, and sending a message takes it away.
     Codex's page says these in its notifications, as Codex's own page does. */
  let leftOut = { text: '', fromFiles: '' };
  /* The notices over a Claude Code or OpenCode page's box that take turns, one shown with "N of M" (notice-queue.js). */
  const noticeQueue = AGENT !== 'Codex' && window.NoticeQueue ? window.NoticeQueue.forPage({ el, icon }) : null;
  const leftOutEl = AGENT === 'Codex' ? null : (() => {
    const bar = el('div', 'att-banner');
    bar.setAttribute('role', 'alert');
    bar.hidden = true;
    const x = el('button', 'att-banner-close');
    x.type = 'button';
    x.title = 'Dismiss error';
    x.setAttribute('aria-label', 'Dismiss error');
    x.append(icon('close'));
    x.addEventListener('click', () => { leftOut = { ...leftOut, text: '' }; paintLeftOut(); input.focus(); });
    bar.append(icon('error'), el('span', 'att-banner-text'), x);
    form.prepend(bar);
    return bar;
  })();
  function paintLeftOut() {
    if (!leftOutEl) return;
    const [head, rest] = C.noticeHead(leftOut.text);
    leftOutEl.querySelector('.att-banner-text').replaceChildren(el('span', 'att-banner-head', head), document.createTextNode(rest));
    leftOutEl.hidden = !leftOut.text;
    /* It takes its turn among the notices over the box as an answer to what the user just did, as on Claude Code's panel. */
    if (!noticeQueue) return;
    if (leftOut.text) noticeQueue.put(leftOutEl, 'answer', leftOut.text, leftOutEl.querySelector('.att-banner-close'));
    else noticeQueue.drop(leftOutEl);
  }
  /* What the files just added left out (`note`, '' when all of them went in). */
  function showLeftOut(note) {
    if (!leftOutEl) { if (note) showNote(note); return; }
    leftOut = C.leftOutBanner(leftOut, note);
    paintLeftOut();
  }
  /* A file of those just added that could not be read after all: its sentence joins the note the banner shows for them. */
  function leftOutLater(sentence) {
    if (!leftOutEl) { showNote(sentence); return; }
    showLeftOut(leftOut.text && leftOut.text === leftOut.fromFiles ? `${leftOut.text} ${sentence}` : sentence);
  }

  /* Images being read: several pasted or dropped at once are all asked for before the first is read, so the limit
     counts these too. An image left out says why in `more`, the sentences of the files being added, or on its own. */
  let imagesReading = 0;
  function addImageFile(file, more) {
    const say = (s) => { if (Array.isArray(more)) more.push(s); else leftOutLater(s); };
    if (!caps.images) { say('This agent does not accept images.'); return; }
    if (images.length + imagesReading >= MAX_IMAGES) { say(`A message can have at most ${MAX_IMAGES} images.`); return; }
    if (file.size > MAX_IMAGE_BYTES) { say(`${file.name || 'The image'} is larger than 5 MB and was not added.`); return; }
    const reader = new FileReader();
    imagesReading++;
    reader.onerror = () => { imagesReading--; leftOutLater(`${file.name || 'That file'} could not be read as an image.`); };
    reader.onload = () => {
      imagesReading--;
      const img = C.imageOfDataUrl(reader.result);
      if (!img) { leftOutLater(`${file.name || 'That file'} could not be read as an image.`); return; }
      images.push({ id: ++attSeq, mediaType: img.mediaType, data: img.data, name: file.name || 'image', url: reader.result });
      renderAttachments();
    };
    reader.readAsDataURL(file);
  }

  /* What the agent takes from the computer, for "+", the notes and the files dropped, pasted or picked. */
  const takes = () => ({ images: caps.images, files: caps.files, pdf: caps.pdf, text: caps.text });
  /* The sizes of the documents going with the message and of those being read, which the limits count. */
  const documentsReading = [];
  const heldDocuments = () => [...documents.map((d) => d.size), ...documentsReading];
  /* Reads PDF or text file `file` (`kind`) into a card, or says which of `refused` (attachRefusal's lists) it goes in. */
  function addDocument(file, kind, refused) {
    const name = String(file.name || 'Document').slice(0, 200);
    if (!file.size) { refused.empty.push(name); return; }
    const over = C.documentFits(file.size, heldDocuments());
    if (over) { refused[over].push(name); return; }
    const reader = new FileReader();
    documentsReading.push(file.size);
    const done = () => { documentsReading.splice(documentsReading.indexOf(file.size), 1); };
    reader.onerror = () => { done(); leftOutLater(`Couldn’t attach ${name}. It could not be read.`); };
    reader.onload = () => {
      done();
      const at = String(reader.result || '').indexOf(',');
      const data = at >= 0 ? String(reader.result).slice(at + 1) : '';
      if (!data) { leftOutLater(`Couldn’t attach ${name}. It could not be read.`); return; }
      documents.push({ id: ++attSeq, kind, name, mediaType: kind === 'pdf' ? 'application/pdf' : 'text/plain', data, size: file.size });
      renderAttachments();
    };
    reader.readAsDataURL(file);
  }
  /* Files dropped, pasted or picked on the page, told apart as Claude Code's panel does (C.attachKind): an image goes as
     an image, a PDF or a text file as a card where the agent takes them, a file of another type whose start reads as
     text as a text file, and any other is named in the banner with those that are empty or too large. */
  async function addFiles(list) {
    const refused = { empty: [], unsupported: [], tooMany: [], tooLarge: [], overTotal: [], more: [] };
    for (const file of Array.from(list || [])) {
      if (!file) continue;
      let kind = C.attachKind(file.type, file.name);
      if (kind === 'unsupported' && caps.text) {
        let start = null;
        try { start = new Uint8Array(await file.slice(0, C.SNIFF_BYTES).arrayBuffer()); } catch (_) { start = null; }
        if (start && C.readsAsText(start)) kind = 'text';
      }
      if (kind === 'image' && caps.images) {
        if (!file.size) refused.empty.push(String(file.name || 'image'));
        else addImageFile(file, leftOutEl ? refused.more : undefined);
      } else if ((kind === 'pdf' && caps.pdf) || (kind === 'text' && caps.text)) addDocument(file, kind, refused);
      else refused.unsupported.push(String(file.name || 'a file'));
    }
    showLeftOut(C.attachRefusal(refused, takes()));
  }

  attachEl.addEventListener('click', (e) => {
    const x = e.target.closest('button[data-remove]');
    /* A text an editor command attached opens in an editor, as Claude Code's panel opens its card. */
    const opens = !x && e.target.closest('.att-document[data-open]');
    const shown = opens ? documents.find((d) => String(d.id) === opens.dataset.open) : null;
    if (shown) { api.postMessage({ type: 'openAttachment', text: shown.text }); return; }
    /* On Codex's page an image going with the message opens in the page's viewer, as Codex's composer opens it. */
    const pic = !x && AGENT === 'Codex' && e.target.closest('.att-image') ? e.target.closest('.att-image').querySelector('img') : null;
    if (pic && pic.getAttribute('src')) { e.preventDefault(); openImage(pic); return; }
    if (!x) return;
    const [kind, id] = x.dataset.remove.split(':');
    const list = kind === 'img' ? images : kind === 'doc' ? documents : selections;
    const i = list.findIndex((a) => String(a.id) === id);
    if (i >= 0 && list[i].pasted) sayToReader(`Removed ${list[i].name}`);
    if (i >= 0) list.splice(i, 1);
    renderAttachments();
    input.focus();
  });
  /* A Pasted text card, clicked anywhere but on its ×, or Enter or Space on it, opens its words (openPasted). */
  attachEl.addEventListener('click', (e) => {
    const pasted = !e.target.closest('button[data-remove]') && e.target.closest('.att-pasted');
    if (pasted) openPasted(pasted.dataset.pasted);
  });
  attachEl.addEventListener('keydown', (e) => {
    const pasted = e.target && e.target.classList && e.target.classList.contains('att-pasted') ? e.target : null;
    if (!pasted || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    openPasted(pasted.dataset.pasted);
  });
  /* On a Codex page "+" opens its menu, as Codex's own page does: images, then the plugins to mention; on the others
     Claude Code's panel's: Attach file and Mention file (C.addMenu). */
  attachBtn.addEventListener('mousedown', (e) => e.preventDefault());
  attachBtn.addEventListener('click', () => {
    input.focus();
    if (!CX) {
      if (menu && menu.kind === 'add') closeMenu(); else openAdd();
      return;
    }
    if (menu && menu.kind === 'plus') closeMenu(); else openPlus();
  });
  function openAdd() {
    const items = C.addMenu({ ...takes(), browser: !!CR && CR.offered() });
    if (!items.length) return;
    menu = { kind: 'add', items, index: 0, token: { start: input.selectionStart, end: input.selectionEnd, query: '' } };
    renderMenu();
  }
  /* Mention file: an @ at the caret, a space before it after a word, which opens the list of files. */
  function startMention() {
    const at = input.selectionStart;
    const before = input.value.slice(0, at);
    input.setRangeText(`${before && !/\s$/.test(before) ? ' ' : ''}@`, at, input.selectionEnd, 'end');
    input.focus();
    input.dispatchEvent(new Event('input'));
  }
  /* An image Attach file picked, as a data: URL from the extension; the page's content security policy lets it fetch
     nothing, so it is decoded here. One larger than the page takes comes with its size alone. Why one is left out goes
     in `more`. */
  function addPickedImage(img, more) {
    const name = String((img && img.name) || 'image').slice(0, 200);
    if (img && typeof img.dataUrl !== 'string' && Number(img.size) > MAX_IMAGE_BYTES) { more.push(`${name} is larger than 5 MB and was not added.`); return; }
    const m = img && typeof img.dataUrl === 'string' ? /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(img.dataUrl) : null;
    if (!m) return;
    let bin = '';
    try { bin = atob(m[2]); } catch (_) { return; }
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    addImageFile(new File([bytes], name, { type: m[1] }), more);
  }
  /* What Attach file picked, as the extension read it (pickAttachments): `images`; `documents`, the PDF and text files,
     `data` the file's base64, left out of one too large; and `refused`, the names of the files that are empty or of a
     type the agent does not take. The banner says which were left out, as for files dropped. */
  function addPicked(m) {
    const refused = { empty: [], unsupported: [], tooMany: [], tooLarge: [], overTotal: [], more: [] };
    const names = (list) => (Array.isArray(list) ? list : []).slice(0, 20).map((n) => String(n || 'a file').slice(0, 200));
    const r = m.refused && typeof m.refused === 'object' ? m.refused : {};
    refused.empty.push(...names(r.empty));
    refused.unsupported.push(...names(r.unsupported));
    for (const img of Array.isArray(m.images) ? m.images : []) addPickedImage(img, refused.more);
    for (const d of Array.isArray(m.documents) ? m.documents : []) {
      if (!d || (d.kind !== 'pdf' && d.kind !== 'text') || !caps[d.kind]) continue;
      const name = String(d.name || 'Document').slice(0, 200);
      const size = Number(d.size) || 0;
      if (!size) { refused.empty.push(name); continue; }
      const over = C.documentFits(size, heldDocuments());
      if (over || typeof d.data !== 'string' || !d.data) { refused[over || 'tooLarge'].push(name); continue; }
      documents.push({ id: ++attSeq, kind: d.kind, name, mediaType: d.kind === 'pdf' ? 'application/pdf' : 'text/plain', data: d.data, size });
    }
    renderAttachments();
    showLeftOut(C.attachRefusal(refused, takes()));
  }
  /* What an editor command attached ('attachText' { attachments: [{ name, text }] }: a notebook cell, the problems at
     a place, a failed test): each a card of a text file above the box, as on Claude Code's panel, which a screen reader
     is told of; one whose text the message has already is not added again. */
  function addEditorTexts(list) {
    const refused = { tooMany: [], tooLarge: [], overTotal: [] };
    let added = 0;
    for (const a of Array.isArray(list) ? list.slice(0, 8) : []) {
      const doc = caps.text ? C.editorDocument(a, documents) : null;
      if (!doc) continue;
      const over = C.documentFits(doc.size, heldDocuments());
      if (over) { refused[over].push(doc.name); continue; }
      documents.push({ id: ++attSeq, ...doc });
      sayToReader(`Attached ${doc.name}`);
      added++;
    }
    if (added) renderAttachments();
    if (refused.tooMany.length || refused.tooLarge.length || refused.overTotal.length) showLeftOut(C.attachRefusal(refused, takes()));
  }
  /* A paste of words that goes with the message as a Pasted text attachment, as on Claude Code's panel (C.pasteAttaches),
     on a page other than Codex's, whose box takes every paste as Codex's own does, for an agent that takes text files:
     the words, their line breaks as \n, become a card of the box (a document named Pasted text, pasted: true, which
     goes as the agent takes a text file), in place of the selection, and a screen reader hears it. One that would take
     the message past its limit (C.pasteTooLarge), or one the message has no room for, adds nothing and says why in the
     banner. True when the page took the paste. */
  function pasteText(e) {
    if (AGENT === 'Codex' || !caps.text) return false;
    const words = (e && e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    const from = input.selectionStart;
    const to = input.selectionEnd;
    if (!words || !C.pasteAttaches({ box: input.value.length, selected: to - from, text: words })) return false;
    const enc = new TextEncoder();
    const held = documents.filter((d) => d.pasted).reduce((n, d) => n + d.size, 0);
    const bytes = enc.encode(input.value).length + held + enc.encode(words).length - enc.encode(input.value.slice(from, to)).length;
    const over = C.pasteTooLarge(bytes, head && head.contextWindow);
    if (over) { showLeftOut(over); return true; }
    const text = words.replace(/\r\n?/g, '\n');
    const utf8 = enc.encode(text);
    const fits = C.documentFits(utf8.length, heldDocuments());
    if (fits) { showLeftOut(C.attachRefusal({ [fits]: [C.PASTE_NAME] }, takes())); return true; }
    if (to > from) { input.setRangeText('', from, to, 'end'); input.dispatchEvent(new Event('input')); }
    documents.push({ id: ++attSeq, kind: 'text', name: C.PASTE_NAME, mediaType: 'text/plain', data: base64Of(utf8), size: utf8.length, pasted: true, text });
    renderAttachments();
    sayToReader(`Attached ${C.PASTE_NAME}`);
    return true;
  }
  /* The base64 of `bytes`, a Uint8Array, a run at a time. */
  function base64Of(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  /* A Pasted text card opens its words in an editor tab, as on Claude Code's panel: a click on it, or Enter or Space
     while it has the focus. */
  function openPasted(id) {
    const doc = documents.find((d) => d.pasted && String(d.id) === String(id));
    if (doc) api.postMessage({ type: 'openPasted', text: doc.text });
  }
  attachFile.addEventListener('change', () => {
    addFiles([...(attachFile.files || [])]);
    attachFile.value = '';
    input.focus();
  });

  input.addEventListener('paste', (e) => {
    if (CM && CM.onPaste(e)) return;
    const items = [...((e.clipboardData && e.clipboardData.items) || [])];
    const files = items.filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter(Boolean);
    if (!files.length) { if (pasteText(e)) e.preventDefault(); return; }
    /* Pictures pasted with words (an office program gives a picture of what it copied) go with the words, and of them
       only the images the page sends; any other file goes as a dropped one does, in place of the words. */
    const withWords = files.every((f) => /^image\//.test(f.type)) && !!e.clipboardData.getData('text/plain');
    if (!withWords) e.preventDefault();
    addFiles(withWords ? files.filter((f) => C.attachKind(f.type, f.name) === 'image') : files);
    if (withWords && pasteText(e)) e.preventDefault();
  });
  /* A drop anywhere on the page goes with the message, as on the Claude Code panel: files VS Code drags (from the
     Explorer or an editor tab) as @ references, which the extension makes, and image files from the system as attachments.
     VS Code hands a drag to a page in an editor tab only while Shift is held and keeps it until then, so #dropCover
     shows only while Shift is held. The cover never takes the pointer. It hides when the drag leaves the window, ends
     or is dropped, and at the pointer's next move after a cancelled drag. */
  const takesDrag = (dt) => {
    const k = P.dragKinds(dt && dt.types);
    return (k.files && (caps.images || caps.pdf || caps.text)) || (k.resources && caps.files);
  };
  const setCover = (on) => { if (dropCover.hidden === on) dropCover.hidden = !on; };
  const dragMoves = (e) => { if (takesDrag(e.dataTransfer)) setCover(e.shiftKey === true); };
  document.addEventListener('dragenter', dragMoves, true);
  document.addEventListener('dragover', dragMoves, true);
  document.addEventListener('dragleave', (e) => { if (e.relatedTarget === null) setCover(false); }, true);
  for (const type of ['drop', 'dragend', 'mousemove']) document.addEventListener(type, () => setCover(false), true);
  document.addEventListener('dragover', (e) => {
    if (takesDrag(e.dataTransfer)) e.preventDefault();
  });
  document.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    if (!dt) return;
    if (P.dragKinds(dt.types).resources && caps.files) {
      const paths = P.dropPaths((t) => dt.getData(t));
      if (paths.length) {
        e.preventDefault();
        api.postMessage({ type: 'dropFiles', paths });
        input.focus();
        return;
      }
    }
    const files = [...(dt.files || [])];
    if (!files.length) return;
    e.preventDefault();
    addFiles(files);
    input.focus();
  });

  function applySelection(label, context) {
    if (context && typeof context === 'object') editorCtx = { selection: context.selection || null, file: context.file || null };
    selectionLabel = label || '';
    renderAttachments();
    suggestionMoves();
    paintInputHint();
  }
  /* A selection is added to the message as it is now; the open file goes along or not. */
  selBtn.addEventListener('click', () => {
    const p = ctxNow();
    if (!p) return;
    if (p.item.kind === 'selection') { dropped.delete(p.item.key); api.postMessage({ type: 'addSelection' }); return; }
    if (dropped.has(p.item.key)) dropped.delete(p.item.key); else dropped.add(p.item.key);
    renderCtx();
  });
  ctxDrop.addEventListener('click', () => {
    const p = ctxNow();
    if (p) dropped.add(p.item.key);
    renderCtx();
    input.focus();
  });

  /* ---------- the / and @ lists ---------- */

  function openPlus() {
    const got = CX.plusMenu();
    const index = menu && menu.kind === 'plus' ? Math.min(menu.index, Math.max(0, got.items.length - 1)) : 0;
    menu = { kind: 'plus', items: got.items, index, token: { start: input.selectionStart, end: input.selectionEnd, query: '' }, loading: got.loading };
    renderMenu();
  }

  function closeMenu() {
    const was = menu;
    menu = null;
    slashAsked = false;
    clearTimeout(fileTimer);
    /* The / button's menu gives the keyboard back to the box while its field has it (media/claude-command-filter.js). */
    if (was && was.filter) was.filter.closed();
    menuEl.hidden = true;
    menuEl.replaceChildren();
    delete menuEl.dataset.kind;
    delete menuEl.dataset.words;
  }

  /* The slash commands this page runs itself. The host names the ones it carries out (the `page` list of the
     'commands' message), each with `over` when it stands in for the agent's command of its name and `args` when it
     takes the words typed after it; each of the others clicks one of this page's buttons, and is listed while that
     button shows and is enabled. On a Claude Code page /model, /effort and /context stand in for its program's, as
     the Claude Code panel takes them: the model list, the efforts under it and the box over the context ring open
     here (one typed with words after it still goes to the program). An entry of the page's own replaces the host's
     of its name. */
  let hostCommands = [];
  /* The version of the agent's program the 'commands' message gives, which a Claude Code or OpenCode page writes at the
     foot of its command menu (media/claude-version-row.js); '' until the program has said it. */
  let programVersion = '';
  const VR = AGENT !== 'Codex' && window.ClaudeVersionRow ? window.ClaudeVersionRow : null;
  /* The / list stays open for the options a switch flipped in it brings. */
  let keepSlashOpen = false;
  /* Claude Code's Slash commands dialog (claude-slash-dialog.js), which /help and the command menu's Customize > Slash
     commands open: the commands of the menu's Slash Commands section (slashSection), one picked taken as the menu takes
     it (pickSlash) once the click that picked it is over, which the boxes a command opens (the agent map, the list of
     your messages) would take as a click elsewhere. */
  const SD = AGENT === 'Claude Code' && window.ClaudeSlashDialog ? window.ClaudeSlashDialog.create({ el, icon, post: (m) => api.postMessage(m),
    commands: (typed) => slashSection(typed), pick: (it) => setTimeout(() => pickSlash(it), 0), after: () => input.focus(),
    before: () => { closeMenu(); if (CL && CL.dialogOpen()) CL.closeDialog(); } }) : null;
  /* The menu's row is picked with the mouse on mousedown: the click that follows lands beside the menu, so a box that
     closes on a click elsewhere opens once that click has gone through the page (openAfterPick), at the latest a
     second on, and at once for the keyboard. A box the host opens for the pick (/tasks) waits for it as well, however
     soon the host answers. `clickToCome` holds the boxes waiting, from the pick until then. */
  let clickToCome = null;
  function awaitClick() {
    const waiting = [];
    let done = false;
    const go = () => { if (done) return; done = true; if (clickToCome === waiting) clickToCome = null; for (const open of waiting) open(); };
    clickToCome = waiting;
    document.addEventListener('click', () => setTimeout(go, 0), { capture: true, once: true });
    setTimeout(go, 1000);
  }
  function openAfterPick(open) {
    if (clickToCome) clickToCome.push(open); else open();
  }
  function pageCommands() {
    /* One the host gives `unlisted` stays out of the menu and runs typed in full (composer.js slashItems, bareOver). */
    const list = hostCommands.map((c) => ({ name: c.name, description: c.description, icon: c.icon,
      ...(c.over === true ? { over: true } : {}), ...(c.args === true ? { args: true } : {}), ...(c.unlisted === true ? { unlisted: true } : {}),
      run: () => api.postMessage({ type: 'pageCommand', name: c.name }) }));
    const own = (c) => { const i = list.findIndex((x) => x.name === c.name); if (i >= 0) list.splice(i, 1); list.push(c); };
    /* Codex's own / list has none of the page's buttons but Plan mode and IDE context. */
    const button = (name, description, iconName, btn, over) => {
      if (AGENT === 'Codex' && name !== 'plan' && name !== 'ide') return;
      if (btn && !btn.hidden && !btn.disabled) own({ name, description, icon: iconName, ...(over ? { over: true } : {}), run: () => btn.click() });
    };
    const cc = AGENT === 'Claude Code';
    button('model', 'Choose the model', 'sparkle', modelSel, cc);
    if (cc && asksAside()) own({ name: 'btw', description: 'Ask a side question without interrupting Claude', icon: 'comment-discussion', over: true, run: () => SQ.open() });
    if (cc && !modelSel.hidden && !modelSel.disabled && effortNow()) own({ name: 'effort', description: 'Set how hard the model tries', icon: 'dashboard', section: 'Model', over: true, run: () => { if (modelMenu.hidden) openModels(); } });
    if (cc) own({ name: 'context', description: 'Show current context usage', icon: 'pie-chart', over: true, run: () => openUsage(null) });
    /* Claude Code's command menu has the model's switches in its Model section, as its panel's has them: Thinking and
       Switch models when a message is flagged, each with its switch, when the conversation offers them. */
    if (AGENT === 'Claude Code') {
      const model = list.find((c) => c.name === 'model');
      if (model) model.section = 'Model';
      for (const o of switchesNow().filter((x) => SLASH_SWITCHES[x.id])) {
        const on = o.value === 'on';
        list.push({ name: SLASH_SWITCHES[o.id].name, label: o.name || o.id, description: o.description || '', icon: SLASH_SWITCHES[o.id].icon, toggle: on, section: 'Model',
          run: () => api.postMessage({ type: 'setOption', id: o.id, value: on ? 'off' : 'on' }) });
      }
    }
    /* Claude Code's /help, which opens its Slash commands dialog (the whole list where the page has none), and
       /workflows, which opens the agent map as /tasks does, in place of the program's; both show once words are typed,
       as in Claude Code's command menu. Its Customize > Slash commands opens the dialog too. */
    if (AGENT === 'Claude Code') {
      /* As the panel registers it: by an id of its own and with words for its row alone (menuDescription), neither of
         which holds "co" as a slash command's id does, and a sort priority, which puts it after the commands that match
         as well. */
      list.push({ name: 'help', description: '', menuDescription: 'Browse slash commands', menuId: 'help-alias', sortPriority: 0, icon: 'question', filterOnly: true, over: true,
        run: () => { if (SD) { SD.open(); return; } input.value = '/'; input.setSelectionRange(1, 1); input.focus(); updateMenu(); } });
      list.push({ name: 'workflows', description: 'View running workflows', icon: 'run-all', filterOnly: true, over: true,
        run: () => openAfterPick(openMap) });
      if (SD) list.push({ name: 'browse-slash-commands', description: 'Browse slash commands', icon: 'list-flat', run: () => SD.open() });
      /* Its Bookmarks, the list of your messages and bookmarks the header's Bookmarks opens; its MCP servers, the MCP
         servers dialog (claude-extras.js), while the host offers the Status dialog it is a page of. */
      own({ name: 'bookmarks', description: 'Show your bookmarked responses beside the session', icon: 'bookmark', over: true,
        run: () => openAfterPick(() => { if (!outlineOpen) toggleOutline(); }) });
      if (hostCommands.some((c) => c.name === 'status')) {
        own({ name: 'mcp', description: 'Configure Model Context Protocol servers', icon: 'server', over: true, run: () => { if (CL) CL.openMcp(); } });
      }
      /* Its Resume session is /resume and /continue too, which open it when typed in full. */
      const resume = list.find((c) => c.name === 'history');
      if (resume && !resume.aliases) resume.aliases = ['resume', 'continue'];
    }
    button('attach', 'Attach files or images', 'attach', attachBtn);
    /* Claude Code's Mention file from this project: an @ at the start of the box, which opens the project's files. */
    if (AGENT === 'Claude Code' && caps.files) {
      list.push({ name: 'mention', description: 'Add a file from this project to your message', icon: 'mention',
        run: () => { input.value = `@${input.value}`; input.setSelectionRange(1, 1); input.focus(); updateMenu(); } });
    }
    button('info', 'About this conversation: context, cost and files', 'info', infoBtn);
    /* /focus, and /focus on or off typed, as on the Claude Code panel: Focus view as the button under the box sets it,
       whether or not agentTower.chat.focusViewButton shows that button. Codex's own / list has none of it. */
    if (AGENT !== 'Codex') own({ name: 'focus', description: view.focus ? 'Show the whole conversation again' : 'Show only your messages and the last reply of each turn', icon: 'eye', over: true,
      run: () => setFocusView(!view.focus) });
    /* The host's /plan, where it gives one, is Claude Code's own: it turns plan mode on and sends or shows the plan. */
    if (!hostCommands.some((c) => c.name === 'plan')) button('plan', T.planOn(lastOptions) ? 'Turn plan mode off' : `Turn plan mode on: ${AGENT} works out a plan with you before it changes anything`, 'checklist', planBtn);
    button('ide', T.ideToggle(ideState).on ? `Stop telling ${AGENT} the state of the editor with each message`
      : `Tell ${AGENT} the editor's file, selection and the files opened last with each message`, 'code', ideBtn);
    /* As Claude Code's panel lists them, on an OpenCode page too: Switch model with the model in use at its right, Focus
       view as a switch. A Claude Code page's names the model alone, its effort being the Effort row's. */
    if (AGENT !== 'Codex') {
      const model = list.find((c) => c.name === 'model');
      const modelName = AGENT === 'Claude Code' ? modelSel.querySelector('.model-name') : null;
      if (model) model.trail = ((modelName || modelSel).textContent || '').trim();
      const focus = list.find((c) => c.name === 'focus');
      if (focus) Object.assign(focus, { toggle: !!view.focus, label: 'Focus view' });
    }
    /* A section's commands come last, so that no command of the page's own list follows its heading. */
    /* The other names the host gives a command of its (`aliases`) match in the / list too. */
    for (const c of list) {
      const from = hostCommands.find((h) => h.name === c.name && Array.isArray(h.aliases));
      if (from && !c.aliases) c.aliases = from.aliases.filter((a) => typeof a === 'string');
    }
    return [...list.filter((c) => !c.section), ...list.filter((c) => c.section)];
  }
  /* `afterSlash`: the words were typed after a slash, in the box or in the menu's field. */
  const slashCommands = (query, box = '', afterSlash = false) => C.slashItems(commands, pageCommands(), query, { agentName: AGENT, titleOf: CH ? CH.slashTitle : null, idOf: CH ? CH.slashId : null, box, afterSlash });
  /* Every command of the command menu's Slash Commands section, by name, as the Slash commands dialog lists them: with
     words typed in the dialog (`typed`) those the menu shows only for words too, but /help, which opens the dialog. */
  const slashSection = (typed) => C.slashItems(commands, pageCommands().map((c) => (typed && c.filterOnly ? { ...c, filterOnly: false } : c)), '', { agentName: AGENT })
    .filter((c) => c.section === 'Slash Commands' && !(c.page && c.name === 'help'));

  /* A row's name with the letters typed so far in bold, as the Claude Code panel shows its matches: where they stand
     together in it; on a Claude Code or OpenCode page as its panel marks them (C.matchIn), for a file (`apart`) letter
     by letter in order when they do not stand together. */
  function matchName(lead, name, query, cls = 'menu-name', apart = false) {
    const box = el('span', cls);
    const n = String(name || '');
    const q = String(query || '').toLowerCase();
    if (AGENT === 'Codex') {
      const at = q ? n.toLowerCase().indexOf(q) : -1;
      if (at < 0) { box.textContent = `${lead}${n}`; return box; }
      box.append(`${lead}${n.slice(0, at)}`, el('b', 'menu-match', n.slice(at, at + q.length)), n.slice(at + q.length));
      return box;
    }
    const at = C.matchIn(n, q, apart);
    if (!at.length) { box.textContent = `${lead}${n}`; return box; }
    let from = 0;
    for (let i = 0; i < at.length;) {
      let j = i;
      while (j + 1 < at.length && at[j + 1] === at[j] + 1) j += 1;
      box.append(`${i ? '' : lead}${n.slice(from, at[i])}`, el('b', 'menu-match', n.slice(at[i], at[j] + 1)));
      from = at[j] + 1;
      i = j + 1;
    }
    box.append(n.slice(from));
    return box;
  }
  /* A slash command's description, with the words typed in bold where they stand in it when its name does not hold
     them and more than two letters are typed, as Claude Code's panel marks its rows' notes. */
  function matchDesc(name, description, query) {
    const q = String(query || '').toLowerCase();
    if (!NEW_LOOK || q.length <= 2 || String(name || '').toLowerCase().includes(q)) return el('span', 'menu-desc', description || '');
    return matchName('', description, q, 'menu-desc');
  }
  /* A row of a Claude Code or OpenCode conversation's command menu, and of the panel's sections of a Codex one's, as
     Claude Code's panel's new look lays it out (C.slashItems): its section's name over the first of the section, with a
     line above it after another section; an action of the panel by its name, with the words beside it, or what it
     shows at the right (the model in use), or its switch; a slash command by its name and description; no icons. */
  /* A section's name as the menu heads it: Claude Code's panel writes its slash commands' section in sentence case, and
     so does every agent's page. */
  function sectionWords(section) {
    return section === 'Slash Commands' ? 'Slash commands' : section;
  }
  /* A terminal's prompt, > and a line, drawn 16px as the panel's new look draws its icons: round 1.25px strokes in the
     row's ink. */
  function promptIcon() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'menu-prompt-icon');
    svg.setAttribute('viewBox', '2 2 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M4.625 5.625L9 10L4.625 14.375M10.625 14.375H15.375');
    svg.append(path);
    return svg;
  }
  function panelRow(it, i) {
    const out = [];
    const prev = menu.items[i - 1];
    if (!prev || prev.section !== it.section) out.push(el('div', `model-group-label panel-section${prev ? ' after' : ''}`, sectionWords(it.section)));
    const row = el('div', `menu-item slash panel${it.page ? ' page' : ''}${i === menu.index ? ' active' : ''}`);
    row.dataset.index = String(i);
    row.setAttribute('role', 'option');
    const q = menu.token.query;
    if (typeof it.toggle === 'boolean') {
      /* Ultracode's switch in Ultracode's colour, as the panel's command menu draws it. */
      /* Ultracode's switch is on in Ultracode's colour, as in the model menu (renderSwitches). */
      const track = el('span', `switch-track${it.toggle ? ' on' : ''}${it.name === 'ultracode' ? ' ultracode' : ''}`);
      track.append(el('span', 'switch-thumb'));
      row.classList.add('menu-switch');
      row.setAttribute('aria-checked', it.toggle ? 'true' : 'false');
      /* A switch with words beside it (Ultracode's Run workflows) has them between its name and its switch. */
      row.append(matchName('', it.label || it.name, q), ...(it.note ? [matchDesc(it.label || it.name, it.note, q)] : []), track);
    } else if (it.action === 'effort-level' && effortShown()) {
      /* Effort with the level in use after it and the levels as a slider at the right, as the panel's row has them: a
         level pressed or dragged to is taken and the menu stays open (takeEffort), the row picked moves to the next
         level (accept). */
      const e = effortShown();
      const name = matchName('', it.label, q);
      name.append(el('span', 'menu-effort-now', `(${e.name})`));
      row.classList.add('menu-effort');
      row.append(name, effortSteps(e, takeEffort));
    } else if (it.action === 'slash_command_terminal' && !it.note && !it.trail) {
      /* Open Claude in Terminal ends with a terminal's prompt at the right, as the panel's row does. */
      row.append(matchName('', it.label, q), promptIcon());
    } else if (it.action) {
      /* An action's words beside its name show whole or not at all, as the panel's hints do (claude-menu-look.css). */
      if (!it.trail && it.note) row.dataset.noted = 'hint';
      row.append(matchName('', it.label, q), it.trail ? el('span', 'menu-trail', it.trail) : matchDesc(it.label, it.note || '', q));
    } else {
      /* The other name typed, after the command's own, as the panel writes "/clear (reset)" (C.slashItems aliasTyped). */
      const name = matchName('/', it.name, q);
      if (it.aliasTyped) name.append(` (${it.aliasTyped})`);
      row.append(name, matchDesc(it.name, it.menuDescription || it.description, q));
    }
    row.title = it.description || it.menuDescription || '';
    out.push(row);
    return out;
  }
  function renderMenu() {
    if (!menu) { closeMenu(); return; }
    /* A Codex page asks the host for the commands again as a / menu opens (src/ui/chat-panel.js refreshCommands), not
       on each key: a folder that git init made a repository since gets /review, as on Codex's page. */
    const slashNow = menu.kind === 'slash';
    if (slashNow && !slashAsked && AGENT === 'Codex') api.postMessage({ type: 'refreshCommands' });
    slashAsked = slashNow;
    const rows = [];
    /* With both kinds in the menu, page commands go under 'This page', then the agent's under its name; Codex's own list
       has no such headings. */
    const grouped = menu.kind === 'slash' && AGENT !== 'Codex' && menu.items.some((it) => it.page) && menu.items.some((it) => !it.page);
    let branchHead = false;
    if (CX && CX.owns(menu.kind)) rows.push(...CX.rows(menu));
    else menu.items.forEach((it, i) => {
      if (it.panel) { rows.push(...panelRow(it, i)); return; }
      /* The page's own commands come under 'This page', also after a section of the page's that came first (words that
         match Claude Code's Model switches best), which has its own name over it. */
      if (grouped && (i === 0 || it.page !== menu.items[i - 1].page) && !(it.page && it.section)) rows.push(el('div', 'model-group-label', it.page ? 'This page' : AGENT));
      else if (menu.kind === 'slash' && it.page && !it.section && i > 0 && menu.items[i - 1].page && menu.items[i - 1].section) rows.push(el('div', 'model-group-label', 'This page'));
      /* A command of a section of its own (a Codex page's Codex, C.slashItems) comes under the section's name, drawn as
         the panel's sections are (panelRow): with a line above it after another section. */
      if (menu.kind === 'slash' && it.section && (i === 0 || menu.items[i - 1].section !== it.section)) rows.push(el('div', `model-group-label panel-section${i > 0 ? ' after' : ''}`, sectionWords(it.section)));
      if (menu.kind === 'review' && it.kind !== 'uncommitted' && !branchHead) { branchHead = true; rows.push(el('div', 'model-group-label', 'Review against a base branch')); }
      const row = el('div', `menu-item ${menu.kind}${it.page ? ' page' : ''}${i === menu.index ? ' active' : ''}`);
      row.dataset.index = String(i);
      row.setAttribute('role', 'option');
      /* Code review's rows are their words alone, as on Codex's page. */
      if (menu.kind === 'review') row.append(el('span', 'menu-name', it.label));
      else if (menu.kind === 'add') { row.append(icon(it.icon), el('span', 'menu-name', it.name), el('span', 'menu-desc', it.hint)); row.title = it.title; }
      else if (menu.kind === 'slash' && typeof it.toggle === 'boolean') {
        /* A switch: its name, and its switch at the right, as in Claude Code's command menu; its line is its tooltip. */
        const track = el('span', `switch-track${it.toggle ? ' on' : ''}${it.name === 'ultracode' ? ' ultracode' : ''}`);
        track.append(el('span', 'switch-thumb'));
        row.classList.add('menu-switch');
        row.setAttribute('aria-checked', it.toggle ? 'true' : 'false');
        row.title = it.description || '';
        row.append(icon(it.icon || 'symbol-event'), matchName('', it.label || it.name, menu.token.query), track);
      } else if (menu.kind === 'slash') {
        if (grouped || it.page) row.append(it.page ? icon(it.icon || 'symbol-event') : el('span', 'menu-icon-space'));
        /* A Codex page names the rows Codex's own panel names by their title (IDE context, Branch chat) so, the Goal row
           by the title it takes from the words typed (C.goalTitle). */
        const title = CH ? (typeof it.displayTitle === 'string' && it.displayTitle) || CH.slashTitle(it) : '';
        row.append(matchName(title ? '' : '/', title || it.name, menu.token.query), matchDesc(title || it.name, it.description, menu.token.query));
        if (CH) CH.slashRow(it, row);
      } else {
        /* A file or folder by its name, a folder's with a / after it ("artifacts/"), then the folder it is in
           ("expenses/"), as Claude Code's panel lists them; none for one at the top of the folder. Its name marks the
           words typed after the last /, \ or : letter by letter, as the panel marks them. */
        const rel = String(it.rel || '');
        const dir = rel.slice(0, Math.max(rel.lastIndexOf('/'), rel.lastIndexOf('\\')) + 1);
        const typed = String(menu.token.query || '').replace(/^.*[/\\:]/, '');
        row.append(icon(it.folder ? 'folder' : 'file'), matchName('', it.folder ? `${it.name}/` : it.name, typed, 'menu-name', true), el('span', 'menu-desc', dir));
      }
      rows.push(row);
    });
    if (!rows.length && menu.kind === 'at') rows.push(el('div', 'menu-empty', menu.loading ? 'Looking for files…' : menu.error ? 'Unable to search files' : (AGENT === 'Codex' ? 'No file matches' : 'No files found')));
    /* Claude Code's panel says when nothing answers the words typed after the slash. */
    if (!rows.length && menu.kind === 'slash' && NEW_LOOK) rows.push(el('div', 'menu-empty', menu.token.query ? 'No matching commands' : 'No slash commands available'));
    /* Codex's composer says so in its own words. */
    if (!rows.length && menu.kind === 'slash' && CH) rows.push(el('div', 'menu-empty', 'No commands'));
    if (!rows.length && menu.kind === 'skill') rows.push(el('div', 'menu-empty', 'No skills or apps found'));
    /* With nothing after the slash, the program's version at the foot of the list, as Claude Code's panel ends it. */
    const foot = menu.kind === 'slash' && VR ? VR.rowFor({ kind: menu.kind, query: menu.token.query, agent: AGENT, version: programVersion }, el) : null;
    if (foot) rows.push(foot);
    if (menu.kind === 'review') {
      /* Codex's page heads no branches with nothing under them: the heading shows over the branches, or over Loading
         branches… or Unable to load branches. */
      if (!branchHead && (reviewState.loading || reviewState.error)) {
        const at = rows.findIndex((r) => r.classList && r.classList.contains('menu-item')) + 1;
        rows.splice(at, 0, el('div', 'model-group-label', 'Review against a base branch'));
      }
      if (reviewState.loading) rows.push(el('div', 'menu-empty', 'Loading branches…'));
      else if (reviewState.error) {
        /* Over Retry in the list being made: its row is in no element yet. */
        const retry = rows.findIndex((r) => r.classList && r.classList.contains('menu-item') && r.textContent === 'Retry');
        if (retry >= 0) rows.splice(retry, 0, el('div', 'menu-empty', 'Unable to load branches'));
      }
    }
    if (!rows.length) { closeMenu(); return; }
    /* A list opened anew starts at its top, and so does the command menu for other words typed, as Claude Code's panel
       draws its command menu and Codex's composer its list; drawn again for the same words it stays where it was. */
    const words = menu.kind === 'slash' ? String(menu.token.query || '') : '';
    const anew = menuEl.hidden || menuEl.dataset.kind !== menu.kind || (menuEl.dataset.words || '') !== words;
    menuEl.dataset.words = words;
    /* The kind of list sets how wide it is drawn (chat.css #menu[data-kind]). */
    menuEl.dataset.kind = menu.kind;
    menuEl.hidden = false;
    /* The / button's menu draws its rows in the list under its field, which scrolls on its own; another list drawn in
       its place puts the field away first. */
    if (!menu.filter && 'filter' in menuEl.dataset && CF) CF.closed();
    const pane = menu.filter ? menu.filter.list : menuEl;
    if (pane === menuEl) menuEl.replaceChildren(...rows);
    else menu.filter.fill(rows);
    if (anew) pane.scrollTop = 0;
    /* The lit row comes into view the least way, a section's first row with the section's name over it, as the panel
       keeps room for the name and Codex's composer keeps its names in view, and the list's first row with the list at
       its top; on a Claude Code or OpenCode page the command menu's last row with the list at its end (VR.toEnd). Only
       the list scrolls: scrollIntoView would move the page too. */
    const active = pane.querySelector('.menu-item.active');
    if (active) {
      const from = pane.getBoundingClientRect().top + (pane.clientTop || 0) - pane.scrollTop;
      const head = active.previousElementSibling;
      const room = head && head.classList.contains('model-group-label') ? head : active;
      const top = room.previousElementSibling ? room.getBoundingClientRect().top - from : 0;
      const bottom = active.getBoundingClientRect().bottom - from;
      if (top < pane.scrollTop) pane.scrollTop = Math.max(0, top);
      else if (bottom > pane.scrollTop + pane.clientHeight) pane.scrollTop = bottom - pane.clientHeight;
      if (menu.kind === 'slash' && VR && VR.toEnd(pane, active)) pane.scrollTop = pane.scrollHeight - pane.clientHeight;
    }
  }

  function updateMenu() {
    /* The / button's menu follows its own field, not the box. */
    if (menu && menu.filter) { filterMenu(); return; }
    const caret = input.selectionStart;
    const text = input.value;
    /* The words after "/review " filter its menu while it is open. */
    if (menu && menu.kind === 'review') {
      const typed = /^\/review(?:\s+([\s\S]*))?$/.exec(text);
      if (typed && caret === text.length) {
        const query = typed[1] || '';
        menu = { ...menu, items: reviewItems(query), index: 0, query };
        renderMenu();
        return;
      }
      closeMenu();
    }
    /* A slash after words counts too, as each agent's menu takes it (C.slashToken). */
    const slash = C.slashToken(text, caret, { agentName: AGENT });
    if (slash) {
      /* With nothing matching, the menu stays to say so (renderMenu): in the Claude Code panel's words in Claude Code's and
         OpenCode's conversations, in Codex's composer's in Codex's. */
      const items = slashCommands(slash.query, text, true);
      /* A highlight holds while the words typed stay the same; new words light the first row again, and in Claude
         Code's and OpenCode's conversations only when it is a good match for them and the box holds no other words
         (C.slashLit), as Claude Code's panel lights it. Enter takes the row lit (C.slashEnter). */
      const keep = menu && menu.kind === 'slash' && menu.token.query === slash.query ? menu.items[menu.index] : null;
      const kept = keep ? items.findIndex((x) => x.name === keep.name && x.page === keep.page) : -1;
      const around = C.slashAround(text, slash);
      const index = kept >= 0 ? kept : C.slashLit(items, slash.query, { agentName: AGENT, around }) ? 0 : -1;
      menu = { kind: 'slash', items, index, token: slash, around };
      renderMenu();
      return;
    }
    const dollar = CX ? CX.dollarToken(text, caret) : null;
    if (dollar) {
      const got = CX.skillMenu(dollar);
      /* Codex's own list stays open with no match and says so. */
      if (!got.items.length && !got.loading && !got.error && AGENT !== 'Codex') { closeMenu(); return; }
      const keep = menu && menu.kind === 'skill' && menu.items[menu.index];
      const index = keep ? Math.max(0, got.items.findIndex((x) => x.name === keep.name)) : 0;
      menu = { kind: 'skill', items: got.items, index, token: dollar, loading: got.loading, error: got.error };
      renderMenu();
      return;
    }
    const at = caps.files ? C.atToken(text, caret) : null;
    if (at) {
      if (!menu || menu.kind !== 'at') menu = { kind: 'at', items: CX ? CX.atItems(at.query, null) : [], index: 0, token: at, loading: true };
      else { menu.token = at; menu.loading = true; if (CX) menu.items = CX.atItems(at.query, menu.files || null); }
      clearTimeout(fileTimer);
      const seq = ++fileSeq;
      /* A Claude Code or OpenCode page lists the files in Claude Code's panel's order (file-search.js claudeRank). */
      fileTimer = setTimeout(() => api.postMessage({ type: 'findFiles', query: at.query, seq, ...(AGENT !== 'Codex' ? { order: 'claude' } : {}) }), 120);
      renderMenu();
      return;
    }
    closeMenu();
  }

  /* /review in a Codex conversation, as Codex's own page lists it in one menu: Review uncommitted changes, then under
     Review against a base branch the branches the extension reads from git ('reviewBranches'), Loading branches… until
     they come and Unable to load branches with Retry when they could not be read. The words typed after "/review "
     keep the rows that answer them. Picking one sends /review or /review <branch> at once. */
  let branchSeq = 0;
  let reviewState = { branches: [], loading: false, error: false };
  function reviewItems(query) {
    const q = String(query || '').trim();
    const score = q && window.SlashMatch ? window.SlashMatch.codexMatcher(q) : null;
    const keep = (label) => !score || score(label) > 0;
    const items = [];
    if (keep(T.REVIEW_ROWS[0].label)) items.push({ kind: 'uncommitted', label: T.REVIEW_ROWS[0].label, text: T.REVIEW_ROWS[0].text });
    if (reviewState.error) items.push({ kind: 'retry', label: 'Retry' });
    else for (const b of reviewState.branches) if (keep(b)) items.push({ kind: 'branch', label: b });
    return items;
  }
  function askBranches() {
    reviewState = { branches: [], loading: true, error: false };
    api.postMessage({ type: 'reviewBranches', seq: ++branchSeq });
  }
  function openReviewMenu() {
    input.value = '/review ';
    input.setSelectionRange(input.value.length, input.value.length);
    askBranches();
    menu = { kind: 'review', items: reviewItems(''), index: 0, query: '' };
    renderMenu();
  }
  function sendReview(text) {
    closeMenu();
    input.value = text;
    submit();
  }
  function acceptReview(it) {
    if (it.kind === 'retry') {
      askBranches();
      menu = { ...menu, items: reviewItems(menu.query), index: 0 };
      renderMenu();
      return;
    }
    sendReview(it.kind === 'branch' ? `/review ${it.label}` : it.text);
  }

  /* A command picked in the Slash commands dialog, as the command menu takes it with nothing typed after the slash: one
     of the page's that takes no words runs here (a switch flips), any other goes at the start of the box, before what is
     there, for its words to follow. */
  function pickSlash(it) {
    if (!it || typeof it.name !== 'string') return;
    if (it.page && typeof it.run === 'function' && (typeof it.toggle === 'boolean' || !X.takesWords(it.name, hostCommands))) { it.run(); return; }
    const lead = `/${it.name} `;
    input.value = `${lead}${input.value.replace(/^\s+/, '')}`;
    input.setSelectionRange(lead.length, lead.length);
    saveDraft();
    paintSend();
    input.focus();
  }

  /* Sends `command`, picked from the / menu, and leaves `rest` in the box. `alone` keeps what waits in the box to go
     with the next message (pictures, documents, selections, the files the words name) out of it, and gives a box that
     took no message (send-blocked.js) its words back as they were. */
  function sendPicked(command, rest, alone) {
    const was = input.value;
    const held = alone ? { images: images.splice(0), documents: documents.splice(0), selections: selections.splice(0), picked } : null;
    if (held) picked = [];
    input.value = command;
    submit();
    const sent = !input.value;
    if (held) {
      images.push(...held.images);
      documents.push(...held.documents);
      selections.push(...held.selections);
      picked = held.picked;
      if (held.images.length || held.documents.length || held.selections.length) renderAttachments();
    }
    const back = held && !sent ? was : rest;
    if (back) { input.value = back; saveDraft(); paintSend(); }
    input.focus();
  }

  /* Whether the row accept takes was picked with Tab, which it reads once. */
  let pickByTab = false;
  function accept(i) {
    const viaTab = pickByTab;
    pickByTab = false;
    const it = menu && menu.items[i];
    if (!it) return;
    if (CX && CX.owns(menu.kind)) {
      const put = CX.accept(menu, it, input.value);
      closeMenu();
      if (put) {
        input.value = put.text;
        input.setSelectionRange(put.caret, put.caret);
        saveDraft();
        paintSend();
      }
      input.focus();
      return;
    }
    if (menu.kind === 'review') { acceptReview(it); return; }
    if (menu.kind === 'add' && it.id === 'browser' && CR) { closeMenu(); CR.insertMention(); return; }
    if (menu.kind === 'add') {
      closeMenu();
      if (it.id === 'upload') api.postMessage({ type: 'attachPick' });
      else startMention();
      return;
    }
    /* The box without the command typed: the words before the slash and after it, as Claude Code's panel and Codex's
       composer leave it when the row picked runs. */
    const unslashed = () => input.value.slice(0, menu.token.start) + input.value.slice(menu.token.end).replace(/^ /, '');
    /* /goal in a Codex conversation turns the box into goal mode, as Codex's own page does: the next message is the goal. */
    if (menu.kind === 'slash' && it.page && it.name === 'goal' && caps.goal) {
      input.value = unslashed();
      closeMenu();
      setGoalMode(true);
      return;
    }
    /* /review offers its two ways first where the extension can list the branches. */
    if (menu.kind === 'slash' && !it.page && it.name === 'review' && caps.reviewBranches) { openReviewMenu(); return; }
    let r;
    /* Branch chat and MCP open their own lists on a Codex page (codex-chrome.js), the slash left out of the box. */
    if (menu.kind === 'slash' && CH && CH.slashPick(it)) {
      input.value = unslashed();
      closeMenu();
      saveDraft();
      paintSend();
      return;
    }
    /* Claude Code's Effort row moves to the next level and leaves the menu open, as its panel's does. */
    if (menu.kind === 'slash' && it.page && it.action === 'effort-level') {
      const now = effortShown();
      takeEffort(now ? C.nextEffort(now) : '');
      return;
    }
    /* A switch of Claude Code's command menu (Ultracode, Thinking) flips and leaves the menu open, as there. */
    if (menu.kind === 'slash' && it.page && typeof it.toggle === 'boolean') {
      it.run();
      keepSlashOpen = true;
      return;
    }
    /* On a Claude Code or OpenCode page a row named with its slash (the page's /help, not an action as Export session)
       picked after words goes in the box after them, as the panel puts a slash command there. */
    const fillsAfterWords = menu.kind === 'slash' && AGENT !== 'Codex' && !it.action && !!input.value.slice(0, menu.token.start).trim();
    /* Claude Code's /fork picked with Enter or a click forks the whole session at once, as its panel's does, though
       it takes a prompt (page-extras.js runsWhenPicked); the box is left as it was before the slash. */
    if (menu.kind === 'slash' && X.runsWhenPicked(it, AGENT) && !viaTab && !fillsAfterWords) {
      input.value = unslashed();
      input.setSelectionRange(menu.token.start, menu.token.start);
      closeMenu();
      saveDraft();
      paintSend();
      it.run();
      return;
    }
    /* Claude Code's Export session opens its dialog at once, as its panel's does, though /export takes words
       (claude-export.js); the box is left as it was before the slash. */
    if (menu.kind === 'slash' && EX && EX.opensAtOnce(it)) {
      input.value = unslashed();
      input.setSelectionRange(menu.token.start, menu.token.start);
      closeMenu();
      saveDraft();
      paintSend();
      it.run();
      return;
    }
    /* A page command that takes words (/goal) is put in the box as an agent's command is, for its words to follow. */
    if (menu.kind === 'slash' && it.page && !X.takesWords(it.name, hostCommands) && !fillsAfterWords) {
      /* The command runs here and leaves the box as it was before the slash. */
      input.value = unslashed();
      input.setSelectionRange(menu.token.start, menu.token.start);
      closeMenu();
      saveDraft();
      paintSend();
      it.run();
      return;
    }
    /* A command of the agent's own (/init, /compact) is sent once it is picked, as Claude Code's panel sends the command
       picked from its menu, without the words it may take; the rest of the box stays in it. On a Codex page Tab and
       words before the slash send it too. On a Claude Code page, as in its panel, Tab (`viaTab`) or words before the
       slash put it in the box for words to follow, and what waits to go with the next message (pictures, documents,
       selections) stays for it. */
    const sendsPick = menu.kind === 'slash' && !it.page && it.args !== true
      && (AGENT === 'Codex' || (AGENT === 'Claude Code' && !viaTab && !input.value.slice(0, menu.token.start).trim()));
    if (sendsPick) {
      const rest = (input.value.slice(0, menu.token.start) + input.value.slice(menu.token.end).replace(/^ /, '')).trim();
      closeMenu();
      sendPicked(`/${it.name}`, rest, AGENT === 'Claude Code');
      return;
    }
    if (menu.kind === 'slash') r = C.insertToken(input.value, menu.token, `/${it.name}`);
    else {
      /* A folder goes in as @<folder>/, as Claude Code's panel writes it. */
      const token = it.folder ? `@${it.rel}/` : `@${it.rel}`;
      r = C.insertToken(input.value, menu.token, token);
      if (!picked.some((p) => p.path === it.path)) picked.push({ path: it.path, rel: it.rel, name: it.name, ...(it.folder ? { token, folder: true } : {}) });
    }
    input.value = r.text;
    input.setSelectionRange(r.caret, r.caret);
    closeMenu();
    saveDraft();
    paintSend();
    input.focus();
  }

  /* A level of the command menu's Effort row, the menu left open for the options it brings. */
  function takeEffort(value) {
    const now = effortShown();
    if (!now || !value || value === now.value) return;
    pickEffort(value);
    keepSlashOpen = true;
  }
  /* Whether the open command menu's Effort row shows a level other than the conversation's. */
  function effortRowBehind() {
    if (!ES) return false;
    const lit = menuEl.querySelector('.menu-effort .effort-step.current');
    const now = effortShown();
    return !!(lit && now && lit.dataset.effort !== now.value);
  }
  menuEl.addEventListener('mousedown', (e) => {
    const row = e.target.closest('.menu-item');
    if (!row) return;
    const step = e.target.closest('.effort-step');
    if (step && row.contains(step)) { e.preventDefault(); takeEffort(step.dataset.effort); return; }
    e.preventDefault();
    awaitClick();
    accept(Number(row.dataset.index));
  });
  slashBtn.addEventListener('mousedown', (e) => e.preventDefault());
  /* The / button's menu on a Claude Code or OpenCode page, as the Claude Code panel's new look opens it from its
     button: its Filter commands… field takes the keyboard and filters the menu (filterMenu), the box keeps what it
     holds, and the button pressed again closes it. A row is taken as one picked in the menu "/" typed in the box opens
     (accept), with nothing in front of the box's words; once the menu closes with the keyboard in its field, the
     keyboard goes back to the box. A box that starts with a slash opens the menu of its words, as before. */
  CF = AGENT !== 'Codex' && NEW_LOOK && window.ClaudeCommandFilter ? window.ClaudeCommandFilter.create({ doc: document, menu: menuEl, button: slashBtn, box: input,
    words: () => filterMenu(), keys: (e) => filterKeys(e), leave: () => { if (menu && menu.filter) closeMenu(); } }) : null;
  function filterMenu() {
    const t = window.ClaudeCommandFilter.typed(CF.value());
    const items = window.ClaudeCommandFilter.listed(slashCommands(t.query, input.value, t.slash === true), t);
    /* The row lit stays lit while the words stay the same (a switch flipped, the commands said again). */
    const keep = menu && menu.filter && menu.token.query === t.query ? menu.items[menu.index] : null;
    const kept = keep ? items.findIndex((x) => x.name === keep.name && x.page === keep.page) : -1;
    menu = { kind: 'slash', items, index: kept >= 0 ? kept : window.ClaudeCommandFilter.firstLit(t), token: { start: 0, end: 0, query: t.query }, filter: CF };
    renderMenu();
  }
  function filterKeys(e) {
    const lit = menu && menu.items[menu.index];
    const act = window.ClaudeCommandFilter.keyAction(e, { count: menu ? menu.items.length : 0, index: menu ? menu.index : -1, empty: !CF.value() });
    if (!act) return;
    if (act === 'effort') { if (ES && lit && lit.action === 'effort-level' && effortShown()) stepEffortByKey(e, takeEffort); return; }
    e.preventDefault();
    e.stopPropagation();
    if (act === 'stay') return;
    if (act === 'close') { closeMenu(); return; }
    if (act === 'down' || act === 'up') {
      const n = menu.items.length;
      menu.index = menu.index < 0 ? (act === 'down' ? 0 : n - 1) : (menu.index + (act === 'down' ? 1 : n - 1)) % n;
      renderMenu();
      return;
    }
    pickByTab = act === 'tab';
    accept(menu.index);
  }
  slashBtn.addEventListener('click', () => {
    if (menu && menu.filter) { closeMenu(); return; }
    if (CF && !input.value.startsWith('/')) {
      CF.open();
      filterMenu();
      CF.focus();
      return;
    }
    if (!input.value) input.value = '/';
    input.focus();
    /* With words in the box the button still opens the commands, as the Claude Code panel's does (a copy a fork or a
       rewind opened has the message in its box): a command the page runs leaves the words as they are, and an agent's
       command goes in front of them. */
    if (NEW_LOOK && !input.value.startsWith('/')) {
      const items = slashCommands('');
      if (!items.length) return;
      input.setSelectionRange(0, 0);
      /* No row is lit until the user moves to one, as on Claude Code's panel; Codex's composer lights its first. */
      menu = { kind: 'slash', items, index: AGENT === 'Codex' ? 0 : -1, token: { start: 0, end: 0, query: '' } };
      renderMenu();
      return;
    }
    if (input.value.startsWith('/')) input.setSelectionRange(input.value.length, input.value.length);
    saveDraft();
    paintSend();
    updateMenu();
  });

  /* ---------- composer ---------- */

  /* The box grows with its text by itself (field-sizing in chat.css). Typing saves the draft into the page's state
     a moment after the last key; any other change to it, and hiding the page, save it at once. */
  let draftTimer = 0;
  /* The first line of the message draftMessage put in the box, while the box still starts with it. The host hears
     'held' each time that changes, and once when the page loads holding one. */
  let heldLine = '';
  let heldSaid = false;
  function tellHeld() {
    if (heldLine && !input.value.startsWith(heldLine)) heldLine = '';
    if (!!heldLine === heldSaid) return;
    heldSaid = !!heldLine;
    api.postMessage({ type: 'held', on: heldSaid });
  }
  /* The files picked with @ are marked in the box as the Claude Code panel marks its mentions: a layer under the
     text, laid out as the text is, draws a tinted pill under each token still in the text. */
  const inputWrap = el('div', 'input-wrap');
  const inputMarks = el('div', 'input-marks');
  inputMarks.setAttribute('aria-hidden', 'true');
  input.replaceWith(inputWrap);
  inputWrap.append(inputMarks, input);
  /* A Claude Code or OpenCode page draws the box's placeholder itself, on one line cut with an ellipsis, as Claude
     Code's panel draws its own: a textarea's own placeholder is cut mid-letter in a narrow box. It follows the
     textarea's placeholder, which stays for the screen reader. After the idle placeholder, while the editor has lines
     selected and the page does not have the keyboard, come the keys that bring them into the box, smaller, as the
     panel's new look writes them (C.focusHint), and the keys that focus the box once a message has been sent from a
     page (SENT_KEY, kept in the page's storage as the panel keeps its own); the page's focus and the editor's
     selection repaint it. */
  let paintInputHint = () => {};
  const SENT_KEY = 'agentTower.sentOnce';
  const sentOnce = () => { try { return window.localStorage.getItem(SENT_KEY) === 'true'; } catch (_) { return false; } };
  const noteSent = () => { try { if (!sentOnce()) window.localStorage.setItem(SENT_KEY, 'true'); } catch (_) { /* no storage */ } };
  if (AGENT !== 'Codex') {
    const inputHint = el('div', 'input-hint');
    inputHint.setAttribute('aria-hidden', 'true');
    inputWrap.append(inputHint);
    const idle = `Ask ${AGENT === 'Claude Code' ? 'Claude' : AGENT}`;
    let drawn = null;
    const hintNow = () => {
      const keys = input.placeholder === idle
        ? C.focusHint({ selection: !!editorCtx.selection, pageFocused: document.hasFocus(), platform: navigator.platform, sent: sentOnce() }) : '';
      /* A prompt suggestion in the placeholder's place is drawn as the panel's new look draws it, its words followed by
         the Tab key that takes it (claude-suggestion-key.css). */
      const suggested = !keys && !!suggestion && input.placeholder === suggestion;
      const now = `${input.placeholder}\n${keys}\n${suggested}`;
      if (now === drawn) return;
      drawn = now;
      inputHint.classList.toggle('has-keys', !!keys);
      inputHint.classList.toggle('has-suggestion', suggested);
      if (keys) inputHint.replaceChildren(el('span', 'input-hint-words', input.placeholder), el('small', 'input-hint-keys', keys));
      else if (suggested) inputHint.replaceChildren(el('span', 'input-hint-words', input.placeholder), el('kbd', 'input-hint-tab', 'Tab'));
      else inputHint.textContent = input.placeholder;
    };
    paintInputHint = hintNow;
    hintNow();
    new MutationObserver(hintNow).observe(input, { attributes: true, attributeFilter: ['placeholder'] });
    window.addEventListener('focus', hintNow);
    window.addEventListener('blur', hintNow);
  }
  let marksKey = '';
  function paintMarks() {
    const text = input.value;
    const marked = CX ? [...picked, ...CX.marks()] : picked;
    const mentions = marked.length ? C.mentionRanges(text, marked) : [];
    /* A Claude Code or OpenCode page marks the slash command the text starts with too, as the Claude Code panel's box
       marks a command it took. */
    const command = AGENT !== 'Codex' ? C.commandRange(text, [...commands, ...hostCommands].map((c) => c && c.name)) : null;
    const ranges = command ? [command, ...mentions.filter((r) => r.start >= command.end)] : mentions;
    const key = ranges.length ? `${text}\n${ranges.map((r) => `${r.start}-${r.end}`).join(',')}` : '';
    if (key !== marksKey) {
      marksKey = key;
      if (!ranges.length) inputMarks.replaceChildren();
      else {
        const parts = [];
        let at = 0;
        for (const r of ranges) {
          if (r.start > at) parts.push(document.createTextNode(text.slice(at, r.start)));
          parts.push(el('span', r === command ? 'mention command-mark' : 'mention', text.slice(r.start, r.end)));
          at = r.end;
        }
        parts.push(document.createTextNode(`${text.slice(at)}\n`));
        inputMarks.replaceChildren(...parts);
      }
    }
    inputWrap.classList.toggle('marked', !!ranges.length);
    if (ranges.length) {
      /* A box that scrolls is narrower by its scroll bar, so the layer is too. */
      inputMarks.style.setProperty('--bar', `${Math.max(0, input.offsetWidth - input.clientWidth)}px`);
      inputMarks.scrollTop = input.scrollTop;
    }
  }
  input.addEventListener('scroll', () => { inputMarks.scrollTop = input.scrollTop; }, { passive: true });
  function saveDraft() {
    clearTimeout(draftTimer);
    draftTimer = 0;
    paintMarks();
    tellHeld();
    api.setState({ ...(api.getState() || {}), draft: input.value, heldLine, draftOf: document.body.dataset.conversation || '' });
    /* The page's state goes with its tab; the window keeps the draft for the next page of the conversation. */
    api.postMessage({ type: 'draftKept', text: input.value });
  }
  function saveDraftSoon() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraft, 300);
  }
  const draftNow = () => { if (draftTimer) saveDraft(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) draftNow(); });
  window.addEventListener('pagehide', draftNow);

  function submit(how) {
    const text = input.value;
    if (!text.trim() && !attached()) {
      /* With the box empty, Codex's own page steers the first message of its queue into the turn in progress. */
      if (caps.queue && head && head.status !== 'idle' && agentQueueNow && agentQueueNow.items.length && !agentQueueNow.paused) api.postMessage({ type: 'queueAction', action: 'steer' });
      return;
    }
    noteSent();
    /* A conversation that takes no message, as one started with no folder: a dialog says so, and the box keeps it all
       (send-blocked.js). */
    if (window.SendBlocked && window.SendBlocked.refuse()) return;
    if (window.ResumeFailed && window.ResumeFailed.refuse()) return;
    /* A Codex page keeps the message back while Codex's Windows sandbox is not set up, in the same dialog. */
    if (CX && typeof CX.refuse === 'function' && CX.refuse()) return;
    /* Codex's own page takes no /compact while a turn runs: the note says so and the box keeps the words. */
    if (AGENT === 'Codex' && head && head.status !== 'idle' && /^\/compact(\s|$)/.test(text.trim())) {
      closeMenu();
      showNote('Compact is disabled while a chat is in progress');
      return;
    }
    /* In goal mode, or as /goal <objective> in a Codex conversation, the words are the conversation's goal. */
    const typedGoal = X.typedPageCommand(text, hostCommands, commands);
    if ((goalMode || (typedGoal && typedGoal.name === 'goal')) && caps.goal) {
      const objective = goalMode && !(typedGoal && typedGoal.name === 'goal') ? text.trim() : typedGoal.text.trim();
      if (!objective) return;
      api.postMessage({ type: 'setGoal', objective });
      input.value = '';
      setGoalMode(false);
      closeMenu();
      saveDraft();
      paintSend();
      return;
    }
    /* A page command typed with its words (/goal <objective>) goes to the host, not to the agent. */
    const typedCommand = typedGoal;
    if (typedCommand) {
      api.postMessage({ type: 'pageCommand', name: typedCommand.name, text: typedCommand.text });
      input.value = '';
      closeMenu();
      saveDraft();
      paintSend();
      return;
    }
    /* /focus on and /focus off set Focus view, as on the Claude Code panel. */
    const focusTo = P.focusArg(text);
    if (focusTo) {
      input.value = '';
      closeMenu();
      saveDraft();
      paintSend();
      setFocusView(focusTo === 'on');
      return;
    }
    /* /btw <question> asks it beside the conversation, in the side question box, as on the Claude Code panel. */
    const btw = asksAside() ? /^\/btw(?:\s+([\s\S]*))?$/i.exec(text.trim()) : null;
    if (btw) {
      input.value = '';
      closeMenu();
      saveDraft();
      paintSend();
      SQ.open();
      if (btw[1] && btw[1].trim()) SQ.ask(btw[1]);
      return;
    }
    /* /clear with words after it on a Claude Code page is Clear session, the words not sent but the name of the
       conversation it leaves, as on the Claude Code panel (src/host/claude-clear.js). */
    const clearWords = AGENT === 'Claude Code' ? /^\/clear\s+(\S[\s\S]*)$/.exec(text.trim()) : null;
    if (clearWords && pageCommands().some((c) => c.name === 'clear' && c.over === true)) {
      input.value = '';
      closeMenu();
      saveDraft();
      paintSend();
      api.postMessage({ type: 'pageCommand', name: 'clear', text: clearWords[1] });
      return;
    }
    /* One that stands in for the agent's command of its name, typed bare, runs here as picked from the menu. */
    const bare = P.bareOver(text, pageCommands());
    if (bare) {
      input.value = '';
      closeMenu();
      saveDraft();
      paintSend();
      bare.run();
      return;
    }
    setSuggestion('');
    const msg = { type: 'send', text };
    /* Sent under a card over the box, by whichever key sends (CS.sent). */
    if (CS) CS.sent();
    if (TIPS) TIPS.sent(tipStore);
    if (how && how.reverse === true) msg.reverse = true;
    const named = C.filesInText(text, picked);
    /* A Codex message goes without the tokens of the selections that go with it as cards. */
    if (CM) msg.text = CM.withoutTokens(text, named.filter((f) => f.startLine).map((f) => f.token));
    /* A Claude Code message names its files as the words do, as the Claude Code panel sends it: the program reads each
       mention itself, so the file does not go with it again. */
    const files = [...named.filter((f) => !f.startLine && AGENT !== 'Claude Code').map((f) => ({ path: f.path, name: f.name })), ...(CM ? CM.pasteFiles() : [])];
    const ranges = [...named.filter((f) => f.startLine).map((f) => ({ path: f.path, name: f.name, startLine: f.startLine, endLine: f.endLine })), ...(CM ? CM.rangeFiles() : [])];
    const auto = autoItem();
    if (images.length) msg.images = images.map((i) => ({ mediaType: i.mediaType, data: i.data, name: i.name }));
    if (documents.length) msg.documents = documents.map((d) => ({ kind: d.kind, name: d.name, mediaType: d.mediaType, data: d.data, ...(d.editor ? { context: 'editor' } : {}), ...(d.pasted ? { pasted: true } : {}) }));
    if (images.length && !CM) keepSentPictures(msg.text, images.map((i) => i.url));
    if (files.length) msg.files = files;
    if (ranges.length) msg.ranges = ranges;
    if (auto) msg.context = { kind: auto.kind, key: auto.key };
    const lp = learn();
    if (lp) lp.noteSent(ranges.length > 0 || selections.length > 0 || (!!auto && auto.kind === 'selection'));
    if (selections.length) msg.selections = selections.map((s) => ({ path: s.path, name: s.name, text: s.text, startLine: s.startLine, endLine: s.endLine }));
    const mentions = CX ? CX.take(text) : [];
    if (mentions.length) msg.mentions = mentions;
    api.postMessage(msg);
    recall.at = -1;
    if (CM) CM.sent();
    input.value = '';
    images.length = 0;
    documents.length = 0;
    selections.length = 0;
    picked = [];
    dropped.clear();
    renderAttachments();
    /* Sending takes away the banner of the files left out, as on Claude Code's panel. */
    showLeftOut('');
    closeMenu();
    saveDraft();
    paintSend();
    /* agentTower.chat.scrollToBottomOnSend off leaves the log where it is. */
    if (!(document.body.dataset.off || '').split(' ').includes('scrollToBottomOnSend')) stick = true;
  }

  input.addEventListener('keydown', (e) => {
    const composing = e.isComposing || e.keyCode === 229;
    if (e.key !== 'Escape') escAt = 0;
    else if (!composing && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.repeat && !goalMode) {
      const twice = C.escTwice({ last: escAt, now: Date.now(), closes: !nothingOpen(), counts: rewindsOnEsc() });
      escAt = twice.last;
      if (twice.open) {
        e.preventDefault();
        e.stopPropagation();
        CL.openRewind();
        return;
      }
    }
    if (menu && menu.items.length && !composing) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = menu.items.length;
        /* With no row lit, Down lights the first and Up the last. */
        menu.index = menu.index < 0 ? (e.key === 'ArrowDown' ? 0 : n - 1) : (menu.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
        renderMenu();
        return;
      }
    }
    /* Backspace with the caret at the start of a Codex conversation's box turns plan mode off, as Codex's composer
       does: through the page's plan switch. */
    if (AGENT === 'Codex' && e.key === 'Backspace' && !composing && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey
      && input.selectionStart === 0 && input.selectionEnd === 0 && !planBtn.hidden && T.planOn(lastOptions)) {
      e.preventDefault();
      planBtn.click();
      return;
    }
    /* Tab takes Claude Code's prompt suggestion into the empty box. */
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !composing && !(menu && menu.items.length) && P.takesSuggestion(input.value, suggestion)) {
      e.preventDefault();
      input.value = suggestion;
      setSuggestion('');
      input.setSelectionRange(input.value.length, input.value.length);
      input.dispatchEvent(new Event('input'));
      return;
    }
    /* Shift+Tab moves the permission mode on to the next one, as in Claude Code's panel. */
    if (e.key === 'Tab' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !composing && !(menu && menu.items.length)) {
      const sel = optionSels.mode;
      const next = sel && !sel.hidden && !sel.disabled ? C.nextMode([...sel.options].filter((o) => !o.disabled).map((o) => o.value), sel.value) : null;
      /* Bypass permissions the running program refused is passed over for the default mode, as Claude Code's panel does. */
      if (next === 'bypassPermissions' && (modeOption() || {}).bypassRefused === true) {
        e.preventDefault();
        sel.value = 'default';
        sel.dispatchEvent(new Event('change'));
        return;
      }
      if (next === 'bypassPermissions' && CL && CL.askBypassSwitch(true)) { e.preventDefault(); return; }
      if (next) {
        e.preventDefault();
        sel.value = next;
        sel.dispatchEvent(new Event('change'));
        return;
      }
    }
    /* Up and Down in an empty box bring back the messages sent before (C.historyStep). */
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !composing && !(menu && menu.items.length)
      && input.selectionStart === input.selectionEnd) {
      const history = sentTexts();
      const step = C.historyStep({ history, at: recall.at < 0 ? history.length : recall.at, text: input.value, caret: input.selectionStart, dir: e.key === 'ArrowUp' ? -1 : 1, draft: recall.draft });
      if (step) {
        e.preventDefault();
        if (recall.at < 0 || recall.at >= history.length) recall.draft = '';
        recall.at = step.at;
        input.value = step.text;
        /* A Claude Code page puts the caret at the end of a message brought back, and its box at the bottom, as the
           Claude Code panel's new look does, so that one Down empties the box again. */
        const end = e.key === 'ArrowUp' && AGENT !== 'Claude Code' ? 0 : step.text.length;
        input.setSelectionRange(end, end);
        input.dispatchEvent(new Event('input'));
        if (AGENT === 'Claude Code') input.scrollTop = input.scrollHeight;
        return;
      }
    }
    /* Enter in the empty box answers a waiting request with its first answer, as in the Claude Code panel (P.enterAnswers). */
    if (e.key === 'Enter' && !composing && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !attached()) {
      const waiting = openPermission();
      if (waiting && P.enterAnswers(input, input, waiting.el, !!(menu && menu.items.length)) && answerFirst(waiting)) { e.preventDefault(); return; }
    }
    if (!(menu && menu.items.length) && T.reverseKey(e, { ctrlEnter: CC ? CC.reverseShift(composerSet.ctrlEnter) : composerSet.ctrlEnter, running: !!head && head.status !== 'idle', queue: caps.queue })) {
      e.preventDefault();
      submit({ reverse: true });
      return;
    }
    const act = C.enterAction({ key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, composing, menu: !!(menu && menu.items.length), ctrlEnter: CC ? CC.sendCtrl(composerSet.ctrlEnter, input.value) : composerSet.ctrlEnter });
    if (act === 'accept') {
      e.preventDefault();
      if (menu.kind === 'slash' && e.key === 'Enter') {
        /* Taking an agent's command only puts it in the box in an OpenCode conversation (accept). */
        const how = C.slashEnter({ items: menu.items, index: menu.index, query: menu.token.query, fills: AGENT === 'OpenCode', around: !!menu.around });
        if (how.stay) return;
        if (how.send) { closeMenu(); submit(); return; }
        accept(how.pick);
        return;
      }
      /* Tab with no row lit takes the first when it is a slash command, as Claude Code's panel completes one. */
      const first = menu.items[0];
      pickByTab = e.key === 'Tab';
      accept(menu.index >= 0 ? menu.index : menu.kind === 'slash' && first && typeof first.toggle !== 'boolean' && !first.action ? 0 : -1);
      return;
    }
    if (goalMode && !menu && e.key === 'Escape' && !input.value && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      setGoalMode(false);
      return;
    }
    if (menu && e.key === 'Escape' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      closeMenu();
      return;
    }
    if (act === 'send') {
      e.preventDefault();
      submit();
    }
  });
  input.addEventListener('input', () => {
    saveDraftSoon();
    typedAt = performance.now();
    /* A request coming in folds again while the box holds something, once its text changed after an answer (CS). */
    if (CS) CS.edited();
    paintMarks();
    paintSend();
    updateMenu();
    /* Words typed into a message brought back with Up make it a new one. */
    if (recall.at >= 0 && input.value !== (sentTexts()[recall.at] || '')) recall.at = -1;
  });
  input.addEventListener('keyup', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) updateMenu();
  });
  /* On a Claude Code page's command menu Left and Right move the Effort row's level once Up or Down has lit the row, as
     the panel passes them to the row's slider (`effortKeyed`: the row the keys lit and the words typed then); with the
     row lit by the words typed or the pointer they move the caret. After the box's own keys, which light the rows. */
  let effortKeyed = null;
  input.addEventListener('keydown', (e) => {
    if (!ES || !menu || menu.kind !== 'slash' || e.isComposing) return;
    const lit = menu.items[menu.index];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { effortKeyed = lit ? { name: lit.name, query: menu.token.query } : null; return; }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (!lit || lit.action !== 'effort-level' || !effortKeyed || effortKeyed.name !== lit.name || effortKeyed.query !== menu.token.query) return;
    stepEffortByKey(e, takeEffort);
  });
  input.addEventListener('click', () => updateMenu());
  /* The / button's menu closes once the focus leaves its own field (media/claude-command-filter.js). */
  input.addEventListener('blur', () => { if (!(menu && menu.filter)) closeMenu(); });
  /* Esc pressed twice in the empty box of an idle Claude Code conversation opens the list /rewind opens, as in the
     Claude Code panel (C.escTwice): when the first Esc came, 0 for none. Any other key starts the count again. */
  let escAt = 0;
  const rewindsOnEsc = () => AGENT === 'Claude Code' && !!CL && typeof CL.openRewind === 'function' && caps.rewind === true && !input.value
    && !!head && head.status === 'idle' && !pageAsk && !CL.dialogOpen() && !openPermission() && !dockedAsk();
  const nothingOpen = () => !menu && infoBox.hidden && !bgEl.open && subMenu.hidden && ctxBox.hidden && !(outlineOpen && !outlineEl.hidden);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submit();
  });
  /*
   * Stops the turn. OpenCode drops the messages queued behind it, so the user's own queued messages go back into the
   * message box, before the text already there; Claude Code and Codex keep theirs. Those OpenCode held already come
   * back from the panel, as it withdraws them (userMessageWithdrawn); these are the ones it had not held yet. On a
   * Claude Code or OpenCode page the words in the deny box of a request left waiting go to the message box, as Esc in
   * that box gives them (escapeFromDeny()), and as the panel's Stop does.
   */
  function stopTurn() {
    const mine = AGENT === 'OpenCode' ? queuedNow.filter((q) => !q.supervisor && !q.sender && String(q.text || '').trim()).map((q) => String(q.text).trim()) : [];
    const asked = CESC && NEW_LOOK ? openPermission() : null;
    if (asked && !asked.approvalCard && asked.denyBox && !asked.denyBox.hidden && asked.denyBox.value.trim()) {
      input.value = CESC.escapeWords(input.value, asked.denyBox.value);
      input.dispatchEvent(new Event('input'));
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
    api.postMessage({ type: 'abort' });
    if (!mine.length) return;
    input.value = [...mine, input.value].filter((t) => t && t.trim()).join('\n\n');
    input.dispatchEvent(new Event('input'));
    input.focus();
  }
  stopBtn.addEventListener('click', () => stopTurn());

  /* ---------- clicks in the log ---------- */

  log.addEventListener('click', (e) => {
    const target = e.target;
    const shown = target.closest('.md img');
    if (shown && !shown.hidden && opensLarger(shown)) {
      e.preventDefault();
      openImage(shown);
      return;
    }
    const forked = target.closest('a.forked-link');
    if (forked) {
      e.preventDefault();
      if (forked.dataset.session) api.postMessage({ type: 'openSibling', sessionId: forked.dataset.session });
      return;
    }
    const conv = target.closest('a.conv-link');
    if (conv) {
      e.preventDefault();
      api.postMessage({ type: 'openConversation', sourceId: conv.dataset.source || '', sessionId: conv.dataset.session || '' });
      return;
    }
    const peer = target.closest('a.peer-name');
    if (peer) {
      e.preventDefault();
      if (peer.dataset.kind === 'subagent') showSubagent(peer);
      else if (peer.dataset.kind === 'job') showJob(peer.dataset.job || '');
      else if (peer.dataset.session) api.postMessage({ type: 'openConversation', sourceId: peer.dataset.source || '', sessionId: peer.dataset.session });
      return;
    }
    /* On a Codex page a notice opened folds again at a click on its text, as Codex Plus's bubble does, unless the click
       ended a selection. */
    const sysText = AGENT === 'Codex' ? target.closest('details.sys-line[open] > .aside-text') : null;
    if (sysText && (!window.getSelection() || window.getSelection().isCollapsed)) {
      sysText.parentElement.open = false;
      return;
    }
    const relay = target.closest('a.relay-name');
    if (relay) {
      e.preventDefault();
      if (relay.dataset.session) api.postMessage({ type: 'openSupervisor', sourceId: relay.dataset.source || '', sessionId: relay.dataset.session, title: relay.dataset.title || '' });
      return;
    }
    /* A file your words name with an @ opens in the editor, as the Claude Code panel's chip opens it. */
    const chip = target.closest('.msg.user .mention-chip');
    if (chip && chip.dataset.path) { api.postMessage({ type: 'openFile', path: chip.dataset.path, line: Number(chip.dataset.line) || 0, col: 0 }); return; }
    const att = target.closest('.att-card');
    if (att) {
      const pic = att.querySelector('img.att-img');
      if (pic && pic.getAttribute('src')) { e.preventDefault(); openImage(pic); return; }
      if (att.dataset.path) { api.postMessage({ type: 'openFile', path: att.dataset.path, line: Number(att.dataset.line) || 0, col: 0 }); return; }
      if (sentPastes.has(att)) { api.postMessage({ type: 'openPasted', text: sentPastes.get(att) }); return; }
    }
    /* A file of a turn's changes opens the turn's diff, as on Codex's page; with Ctrl or Cmd, the file itself. */
    const changed = target.closest('button.changes-file');
    if (changed && changed.dataset.path) {
      if (AGENT === 'Codex' && changed.dataset.item && !e.ctrlKey && !e.metaKey) api.postMessage({ type: 'openChanges', itemId: changed.dataset.item });
      else api.postMessage({ type: 'openFile', path: changed.dataset.path, line: 0, col: 0 });
      return;
    }
    /* A plan's title opens its tab again, or brings it to the front (ChatPanel.showPlan). */
    const planLink = target.closest('.plan-link');
    if (planLink && planLink.dataset.item) {
      e.preventDefault();
      api.postMessage({ type: 'showPlan', item: planLink.dataset.item });
      return;
    }
    const file = target.closest('.file-link');
    if (file && file.dataset.path) {
      e.preventDefault();
      api.postMessage({ type: 'openFile', path: file.dataset.path, line: Number(file.dataset.line) || 0, col: Number(file.dataset.col) || 0,
        ...(file.dataset.end ? { end: Number(file.dataset.end) || 0 } : {}), ...(EQ ? EQ.searchFor(AGENT, file, (id) => nodes.get(id)) : {}) });
      return;
    }
    const link = target.closest('a[href]');
    if (link) {
      e.preventDefault();
      /* A link to a file opens it in the editor, at its line, an image's at a path too; any other goes to the extension,
         which opens a web one. */
      const to = link.classList.contains('image-link') && !link.classList.contains('image-file') ? null : P.linkFile(link.getAttribute('href'));
      if (to) api.postMessage({ type: 'openFile', path: to.path, line: to.line, col: to.col });
      else api.postMessage({ type: 'openLink', href: link.getAttribute('href') });
      return;
    }
    const wrapCode = target.closest('button.wrap-code');
    if (wrapCode) {
      setCodeWrap(wrapCode.parentElement, wrapCode, !wrapCode.parentElement.classList.contains('wrapped'));
      return;
    }
    const copy = target.closest('button.copy');
    if (copy) {
      const pre = copy.parentElement.querySelector('pre');
      const code = pre && pre.querySelector('code');
      api.postMessage({ type: 'copy', text: pre ? P.codeCopyText(pre.textContent, code ? code.className : '', AGENT) : '' });
      copy.classList.add('copied');
      copy.replaceChildren(icon('check'));
      copy.title = 'Copied';
      setTimeout(() => { copy.classList.remove('copied'); copy.replaceChildren(codeCopyIcon()); copy.title = 'Copy code'; }, 1500);
      return;
    }
    const fold = target.closest('button.perm-fold');
    if (fold) {
      const entry = nodes.get(fold.closest('[data-id]').dataset.id);
      if (entry && entry.item) {
        const on = !foldedAsks.includes(entry.item.requestId);
        const kept = document.activeElement === fold;
        setFolded(entry.item.requestId, on);
        /* On a Claude Code page the card opens in the message box's place, and folds back over the box (CS); the button
           keeps the focus it had, as the panel's does, the fill having put it in the title again. */
        if (CS) CS.folded(entry, on, e.detail > 0);
        fill(entry, entry.item);
        if (CS && kept && document.activeElement !== entry.fold && document.activeElement !== input) entry.fold.focus({ preventScroll: true });
        if (stick) scrollEnd();
      }
      return;
    }
    const decision = target.closest('button[data-decision]');
    if (decision) {
      const entry = nodes.get(decision.closest('[data-id]').dataset.id);
      if (entry) answer(entry, decision.dataset.decision);
      return;
    }
    const answerBtn = target.closest('button.q-submit, button.q-cancel');
    if (answerBtn) {
      const entry = nodes.get(answerBtn.closest('[data-id]').dataset.id);
      if (!entry || !entry.values) return;
      answerAsk(entry, answerBtn.classList.contains('q-submit'));
      return;
    }
    const diff = target.closest('button.diff');
    if (diff) { api.postMessage({ type: 'viewDiff', requestId: diff.dataset.request }); return; }
    const editMsg = target.closest('button.edit-msg');
    if (editMsg) {
      const holder = editMsg.closest('[data-id]');
      const entry = holder ? nodes.get(holder.dataset.id) : null;
      if (entry) openEdit(entry);
      return;
    }
    const menuBtn = target.closest('button.msg-actions');
    if (menuBtn) {
      const holder = menuBtn.closest('[data-id]');
      const entry = holder ? nodes.get(holder.dataset.id) : null;
      if (msgMenu && !msgMenu.hidden && msgMenu.btn === menuBtn) closeMsgMenu();
      else if (entry) openMsgMenu(entry, menuBtn);
      return;
    }
    const fork = target.closest('button.fork');
    if (fork) {
      const holder = fork.closest('[data-id]');
      if (holder) api.postMessage({ type: 'forkFrom', itemId: holder.dataset.id });
      return;
    }
    const rewind = target.closest('button.rewind');
    if (rewind) {
      const holder = rewind.closest('[data-id]');
      if (holder) api.postMessage({ type: 'rewind', itemId: holder.dataset.id });
      return;
    }
    const branch = target.closest('button.reply-branch');
    if (branch) {
      const entry = nodes.get(branch.closest('[data-id]').dataset.id);
      const to = entry && entry.branchTo;
      if (to && to.turn) api.postMessage({ type: 'branch', itemId: entry.item.id });
      else if (to && to.whole) api.postMessage({ type: 'pageCommand', name: 'fork' });
      else if (to && to.before) api.postMessage({ type: 'forkFrom', itemId: to.before, branch: true });
      return;
    }
    const act = target.closest('button.reply-act');
    if (act) {
      const entry = nodes.get(act.closest('[data-id]').dataset.id);
      if (!entry || !entry.item) return;
      if (act.classList.contains('reply-more')) {
        if (copyMenu && !copyMenu.hidden && copyMenu.btn === act) closeCopyMenu();
        else openCopyMenu(entry, act);
        return;
      }
      if (act.classList.contains('reply-copy')) {
        api.postMessage({ type: 'copy', text: entry.item.text || '' });
        act.classList.add('copied');
        act.replaceChildren(icon('check'));
        if (AGENT === 'OpenCode') { act.title = 'Copied'; act.setAttribute('aria-label', 'Copied'); }
        /* A button with the Claude Code panel's words, on a Claude Code or Codex page, tells a screen reader it copied
           as the panel's does, its name staying as it was; an OpenCode page's says it in its name. */
        if (AGENT !== 'OpenCode') sayToReader('Copied to clipboard');
        setTimeout(() => { act.classList.remove('copied'); act.replaceChildren(icon('copy')); act.title = act.dataset.words || REPLY_COPY; act.setAttribute('aria-label', act.dataset.name || REPLY_COPY_NAME); }, AGENT === 'OpenCode' ? 1500 : 2000);
      } else toggleMark(entry);
      return;
    }
    /* Show less over a listing pressed open folds it again, its presses forgotten, the focus going to its count when
       the button had it (ClaudeOutTail's own Show less handles its presses itself). */
    const outLess = target.closest('button.out-less[data-out-whole]');
    if (outLess) {
      const entry = nodes.get(outLess.closest('[data-id]').dataset.id);
      if (entry && entry.item) {
        const focused = outLess.ownerDocument.activeElement === outLess;
        entry.outAll = false;
        entry.outPresses = 0;
        const declined = P.outcomeOf(AGENT, entry.item);
        showOutput(entry, declined ? declined.reason : entry.item.result || '');
        if (focused && !entry.outMore.hidden) entry.outMore.focus({ preventScroll: true });
      }
      return;
    }
    const more = target.closest('button.out-more');
    if (more) {
      const entry = nodes.get(more.closest('[data-id]').dataset.id);
      if (entry && entry.item) {
        /* Show less under a whole output on a Claude Code page folds it again, the button kept in place (ClaudeOutLess). */
        if (OF && OF.isLess(more) && !('whole' in more.dataset)) {
          OF.fold(entry, more, e.detail === 0, () => {
            entry.outAll = false;
            entry.outPresses = 0;
            const declined = P.outcomeOf(AGENT, entry.item);
            showOutput(entry, declined ? declined.reason : entry.item.result || '');
          }, log);
          return;
        }
        /* Find in session going to a line left out has the whole output shown (claude-find.js reveal). A folded middle
           shows more of itself (ClaudeOutTail press), a listing's count on a Claude Code page more of its lines
           (ClaudeOutLines.unfold), any other output all of it. */
        const whole = 'whole' in more.dataset;
        delete more.dataset.whole;
        if (whole) entry.outPresses = 0;
        if (whole || !(window.ClaudeOutTail && window.ClaudeOutTail.press(entry))) {
          if (entry.outSteps && !whole && more.textContent !== window.ClaudeOutLines.SHOW_MORE) entry.outPresses = (entry.outPresses || 0) + 1;
          else entry.outAll = true;
        }
        const declined = P.outcomeOf(AGENT, entry.item);
        showOutput(entry, declined ? declined.reason : entry.item.result || '');
        /* Turned into Show less, the button keeps the focus, and a key's press brings it into view (ClaudeOutLess.shown). */
        if (OF && OF.isLess(more)) OF.shown(more, e.detail === 0);
      }
      return;
    }
    /* A click on a folded prompt opens it; on an open one it does nothing, so the text can be selected. */
    const folded = target.closest('.tool.has-prompt:not(.open) > .tool-body > .tool-in');
    if (folded) {
      const entry = nodes.get(folded.closest('[data-id]').dataset.id);
      if (entry && entry.inBox === folded) { setOpen(entry, true); fill(entry, entry.item); }
      return;
    }
    const fetchedOpen = target.closest('.tool-state.fetched-open');
    if (fetchedOpen) {
      const row = fetchedOpen.closest('[data-id]');
      if (row) api.postMessage({ type: 'openFetched', itemId: row.dataset.id });
      return;
    }
    /* A Read's head opens nothing; its file's name is a link, which opens above (claude-read-row.js). */
    if (RR && RR.inHead(target)) return;
    const toolHead = target.closest('.tool-head');
    if (toolHead) {
      const entry = nodes.get(toolHead.closest('[data-id]').dataset.id);
      /* On a Claude Code or OpenCode page a press that ends a drag over the head's words keeps what it selected and
         opens and shuts nothing, as the Claude Code panel's row, whose head is no button, keeps it. */
      const sel = EFOLD && e.detail === 1 && window.getSelection ? window.getSelection() : null;
      if (sel && !sel.isCollapsed && sel.containsNode(toolHead, true)) return;
      /* Nor does a click of the pointer on the head of a row whose state is the button that folds it, anywhere but on
         that button, which alone opens and shuts the row, as the panel's head is no button (claude-ended-fold.js
         ignores); a press on the button let go off it is one of them. */
      if (EFOLD && entry && EFOLD.ignores(entry.state, e)) return;
      if (entry && entry.head === toolHead && !entry.el.classList.contains('asking') && (!HR || HR.opens(entry))) { entry.touched = true; setOpen(entry, !entry.open); fill(entry, entry.item); }
    }
  });
  log.addEventListener('keydown', (e) => {
    if (e.target.matches && e.target.matches('.md img.zoomable') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click(); return; }
    if (e.target.matches && e.target.matches('.ask-plan-line > [role="link"]') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click(); return; }
    if (e.target.matches && e.target.matches('.msg.user .mention-chip') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click(); return; }
    if (e.target.matches && e.target.matches('.compaction > .compaction-line[role="button"]') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click(); return; }
    /* A Read's file name is a link: Enter opens it, and no key goes to its row's head (claude-read-row.js). */
    if (RR && RR.linkKey(e)) return;
    if (PL && PL.linkKey(e)) return;
    if (NL && NL.linkKey(e)) return;
    const toolHead = e.target.closest && e.target.closest('.tool-head');
    if (!toolHead || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    toolHead.click();
  });
  if (PL) PL.keyTips({ doc: document, el, root: log });

  /* ---------- scrolling ---------- */

  const atBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  function scrollEnd() {
    log.scrollTop = log.scrollHeight;
    endTop = log.scrollTop;
  }
  /* A log at its end is scrolled back to it one frame after a message's changes; a burst of messages then lays
     the page out once. */
  let endFrame = 0;
  function scheduleEnd() {
    if (endFrame) return;
    endFrame = requestAnimationFrame(() => { endFrame = 0; if (stick) scrollEnd(); });
  }
  /* The log's size as the resize observer last saw it. A scroll while the size differs is the browser keeping a row
     in place as the log is resized (scroll anchoring), not the user leaving the end, so it leaves `stick` to the
     observer, whose callback comes after the scroll events of the same frame. */
  const observed = typeof ResizeObserver === 'function';
  let seenSize = `${log.clientWidth}x${log.clientHeight}`;
  /* scrollEnd's own scroll event comes a frame later, maybe after a message added rows and before scheduleEnd scrolls
     to them, when atBottom can be false. A log still at endTop has not moved since scrollEnd, so it keeps following
     its end. */
  /* Jump to the latest message: shown once the log leaves its end, as the Claude Code panel's new look shows it. */
  const toBottom = $('toBottom');
  /* Named as the Claude Code panel's new look names its button, on every agent's page. */
  if (toBottom) { toBottom.title = 'Jump to bottom'; toBottom.setAttribute('aria-label', 'Jump to bottom'); }
  /* Rows that came in while the log was away from its end mark the button with a dot (chat.css) and its name, as the
     Claude Code panel's new look marks it; the mark goes once the log is back at its end. */
  let newBelow = false;
  const paintToBottom = () => {
    if (!toBottom) return;
    toBottom.hidden = atBottom();
    if (atBottom()) newBelow = false;
    const news = newBelow && !toBottom.hidden;
    toBottom.classList.toggle('has-new', news);
    toBottom.title = news ? 'Jump to bottom: new messages' : 'Jump to bottom';
  };
  const noteBelow = () => {
    if (stick) return;
    newBelow = true;
    paintToBottom();
  };
  if (toBottom) toBottom.addEventListener('click', () => { scrollEnd(); stick = true; paintToBottom(); });
  log.addEventListener('scroll', () => paintToBottom(), { passive: true });
  /* A row opened or closed moves the log away from its end, or back to it, with no scroll: a details row's toggle, a
     call's row opened by a click. */
  log.addEventListener('toggle', () => paintToBottom(), true);
  log.addEventListener('click', () => requestAnimationFrame(paintToBottom));
  log.addEventListener('scroll', () => {
    if (stick && log.scrollTop === endTop) return;
    /* A log following its end that the browser moved down, keeping a row in place as the rows at the end changed (the
       working line hidden as a request came in, say), still follows it: only a scroll up leaves the end. */
    if (stick && endTop >= 0 && log.scrollTop > endTop) { scheduleEnd(); return; }
    if (!observed || `${log.clientWidth}x${log.clientHeight}` === seenSize) stick = atBottom();
    /* At the top of the log the browser keeps no row in place as a slice goes in above it, so it would show each new
       slice in turn: the rest go in at once and the log stays at the first message, as with the top button. A row held
       after earlier turns came in keeps its place by itself (holdRow). */
    if (log.scrollTop === 0 && staged.lastChild && !held) { showStaged(); log.scrollTop = 0; }
  });
  /* Find in session showing what a row hides until found (claude-find.js) leaves the end, as the panel's log stops
     following its end then: the log it then moves to the match is not the browser keeping a row in place. */
  log.addEventListener('beforematch', () => { stick = false; });
  /* A custom property of `e` set to `value`, left alone when it has it already. */
  const putVar = (e, name, value) => { if (e.style.getPropertyValue(name) !== value) e.style.setProperty(name, value); };
  /* The scrollbar's width, which the rail and an open request allow for. The log keeps the scrollbar's room
     (scrollbar-gutter), so this stays the same. */
  const gutter = () => putVar(document.body, '--sb', `${Math.max(0, log.offsetWidth - log.clientWidth)}px`);
  gutter();
  /* The bottom bar's height: the bar floats over the log, which keeps that much room below its last row. The log gets
     its room as its own padding, and the parts that are placed by the bar's height get that height as --float-h: a
     custom property on the body or the log is inherited by every row, and each change to it, a status line showing or
     the message box growing by a line, would have the browser lay all of a long conversation out again. */
  const floatParts = [welcomeEl, $('rail'), $('outline'), toBottom].filter(Boolean);
  /* The top part of the message box's panel: the box, or on a Codex page Work locally and the goal bar over it while
     they show, which make one panel with it (codex-chrome.css .cx-where, goal-bar.js). */
  function boxPanelTop(box) {
    let top = box;
    for (let n = box.previousElementSibling; n && n.classList && (n.classList.contains('cx-where') || n.classList.contains('goal-bar')); n = n.previousElementSibling) {
      if (n.getClientRects().length) top = n;
    }
    return top;
  }
  const floatH = () => {
    const h = `${bottom.offsetHeight}px`;
    /* From the top of the message box to the bottom of the page: what the empty page's words are centred above, which a
       list or the model popup opening over the box does not change. */
    const b = bottom.getBoundingClientRect();
    const f = form.getBoundingClientRect();
    /* How far under the page's top the log's part of the page starts, which the rail is centred on the panel with. */
    const mid = $('middle');
    const midTop = mid ? `${mid.offsetTop}px` : '';
    if (log.style.paddingBottom !== h) { log.style.paddingBottom = h; log.style.scrollPaddingBottom = h; }
    for (const e of floatParts) {
      putVar(e, '--float-h', h);
      if (b.height && f.height) putVar(e, '--box-h', `${Math.round(b.bottom - f.top)}px`);
      if (midTop) putVar(e, '--mid-top', midTop);
    }
    /* The / and @ lists and the model menu stand over the box's panel, out of the bar's flow (chat.css #menu,
       #modelMenu): their bottom is as high over the dock's foot as the panel's top. */
    if (f.height) putVar(dock, '--over-box', `${dock.getBoundingClientRect().bottom - boxPanelTop(form).getBoundingClientRect().top}px`);
    /* A Claude Code or OpenCode page's model menu stands on the inside of the box's edge, as the Claude Code panel's
       popup stands 100% of its box's padding box over that box's foot: the padding box as high as the browser takes
       that 100%, its height, or the whole pixels it is laid out at (clientHeight) where those are more. */
    if (f.height && AGENT !== 'Codex') {
      const cs = getComputedStyle(form);
      const edge = parseFloat(cs.borderBottomWidth) || 0;
      const padded = f.height - (parseFloat(cs.borderTopWidth) || 0) - edge;
      const inside = Math.max(padded, form.clientHeight);
      putVar(modelMenu, '--over-box', `${dock.getBoundingClientRect().bottom - (f.bottom - edge - inside)}px`);
      /* The view those menus take their height from, as the panel measures its own: from the top of the page's part
         under its header to the box's foot, in whole pixels, and 51px more; and the box's padding box, which the room
         left above them is counted from (claude-popup-fit.css). */
      putVar(dock, '--menu-view', `${Math.round(f.bottom - (mid ? mid.getBoundingClientRect().top : 0)) + 51}px`);
      putVar(dock, '--menu-lift', `${padded}px`);
    }
    /* What sits between the page's header and the log's part (the worktree bar, the box of a program that quit), which
       the empty page's words keep their place on the page clear of (chat.css #welcome::before). */
    if (welcomeEl && mid) {
      const head = ['pageHead', 'cxHead'].reduce((n, id) => { const e = $(id); return n + (e ? e.offsetHeight : 0); }, 0);
      putVar(welcomeEl, '--above-start', `${Math.max(0, mid.offsetTop - head)}px`);
    }
    /* The cell of the pixel figure the empty page keeps room for (chat.css #welcome::after): 3px, rounded to the
       screen's pixels, as the Claude Code panel sizes its figure's cells. */
    if (welcomeEl) {
      const dpr = window.devicePixelRatio || 1;
      putVar(welcomeEl, '--cell', `${Math.max(1, Math.ceil(3 * dpr - 0.5)) / dpr}px`);
    }
  };
  floatH();
  /* When the log is resized, the bottom bar grows (a list, attachments, a status line) or the working line at the log's
     end shows, hides or wraps, a log scrolled to its end stays there. */
  if (observed) {
    const sized = new ResizeObserver(() => { seenSize = `${log.clientWidth}x${log.clientHeight}`; gutter(); floatH(); if (stick) scrollEnd(); schedulePin(); });
    sized.observe(log);
    sized.observe(bottom);
    sized.observe(statusEl);
  }
  /* VS Code hides a tab's page by shrinking its frame and gives the frame its size back when the tab shows again. The
     log is laid out at the small size meanwhile, where the browser moves its scroll position to keep a row in view,
     and the observer above reports nothing while the page is hidden. So a log that followed its end goes back to it
     as soon as the frame is resized, and the scroll event that comes after finds it at endTop and keeps following. */
  window.addEventListener('resize', () => { if (stick) scrollEnd(); });

  /* ---------- the plan bar ---------- */

  /* Agent Tower's fragment (media/plan-bar.js) draws the summary of this conversation's work plan right above the
     message box, as wide as it. A null summary hides it. The bar goes above the / and @ lists so that those stay next to
     the box. */
  const PB = window.agentTowerPlanBar;
  let planBar = null;
  function applyPlanBar(summary) {
    if (!PB || typeof PB.create !== 'function') return;
    if (!planBar) {
      if (!summary) return;
      planBar = PB.create(document, { ...P.planBarCalls((m) => api.postMessage(m)), lang: planLang() });
      dock.insertBefore(planBar.el, menuEl);
    }
    planBar.update(summary || null);
  }

  /* ---------- the goal bar ---------- */

  /* A Codex conversation's goal, from the agent map, drawn above the message box as Codex's own panel draws it
     (media/goal-bar.js); above the plan bar when both show. Clear, Pause and Resume ask the extension as the map's goal
     card does ('mapAction'); Edit runs the page command /goal, which asks for the objective with the current one filled
     in. */
  const GB = window.ChatGoalBar;
  let goalBar = null;
  function applyGoal(goal) {
    if (!GB || typeof GB.create !== 'function') return;
    if (!goalBar) {
      if (!goal) return;
      goalBar = GB.create(document, { now: hostNow, onAction: (action) => api.postMessage({ type: 'mapAction', key: 'goal', action }),
        onEdit: () => api.postMessage({ type: 'pageCommand', name: 'goal', text: '' }) });
      dock.insertBefore(goalBar.el, planBar ? planBar.el : menuEl);
    }
    /* Where Work locally is over the message box, the bar is the row over it, in the same panel, as in Codex's own
       panel (goal-bar.js draws the two as one). */
    const where = dock.querySelector(':scope > .cx-where');
    if (where && goalBar.el.nextElementSibling !== where) where.before(goalBar.el);
    goalBar.update(goal || null);
  }

  /* ---------- a history shown while another program has the conversation ---------- */

  /* 'readOnly' { text, retry, busy }: a banner above the log says where the conversation is open, with Retry, which
     asks the extension to open it here ('retry') and waits while `busy`. The message box is out of use meanwhile; the
     extension builds the page anew once the conversation opens here. With `error` the banner is the red row Codex's
     own page shows for a conversation it could not open, its first line the title (src/host/resume-failed.js). With
     `live` the conversation's turn runs on where it is open, which takes what the page sends (src/host/held-page.js):
     the box stays in use under the banner, its Stop, Esc and the messages queued behind the turn going there. */
  let heldBar = null;
  let childNote = '';
  /* 'readOnly' { clear: true }: the program outside this window that wrote the open conversation is done; the banner
     goes and the message box is in use again. */
  function releaseReadOnly() {
    if (heldBar) { heldBar.remove(); heldBar = null; }
    document.body.classList.remove('read-only');
    document.body.classList.remove('cx-held-box');
    form.inert = false;
    form.removeAttribute('aria-disabled');
    form.title = '';
    childNote = '';
    placeholder();
  }
  function applyReadOnly(m) {
    if (m.clear === true) { releaseReadOnly(); return; }
    if (!heldBar) {
      heldBar = el('div', 'held-bar');
      heldBar.id = 'heldBar';
      heldBar.setAttribute('role', 'status');
      const retry = el('button', 'secondary held-retry', 'Retry');
      retry.type = 'button';
      retry.title = 'Open this conversation here';
      retry.addEventListener('click', () => { retry.disabled = true; api.postMessage({ type: 'retry' }); });
      heldBar.append(icon('lock'), el('span', 'held-text'), retry);
      document.body.insertBefore(heldBar, $('middle'));
    }
    heldBar.querySelector('.held-text').textContent = typeof m.text === 'string' ? m.text : '';
    const failed = m.error === true;
    heldBar.classList.toggle('held-error', failed);
    heldBar.firstElementChild.replaceWith(icon(failed ? 'info' : 'lock'));
    const retry = heldBar.querySelector('.held-retry');
    retry.hidden = m.retry !== true;
    retry.disabled = m.busy === true;
    retry.classList.toggle('secondary', !failed);
    /* One that did not open: a close button after Retry, and the header and placeholder of Codex's page (resume-failed.js). */
    if (window.ResumeFailed) window.ResumeFailed.decorate(heldBar, failed, icon);
    /* On a Codex page a conversation open in another app, which this page sends nothing to, has the banner in the
       message box's place, as Codex's page puts its notice there in place of its composer (chat.css .held-box); one
       that did not open, a sub-agent's and one whose turn takes what the page sends keep it over the log. */
    const boxed = AGENT === 'Codex' && !failed && m.live !== true && m.child !== true;
    heldBar.classList.toggle('held-box', boxed);
    document.body.classList.toggle('cx-held-box', boxed);
    if (boxed) { if (heldBar.nextElementSibling !== form) form.before(heldBar); }
    else if (heldBar.nextElementSibling !== $('middle')) document.body.insertBefore(heldBar, $('middle'));
    if (m.live === true && !failed && m.child !== true) {
      document.body.classList.remove('read-only');
      form.inert = false;
      form.removeAttribute('aria-disabled');
      form.title = '';
    } else {
      document.body.classList.add('read-only');
      form.inert = true;
      form.setAttribute('aria-disabled', 'true');
      form.title = m.child === true || failed ? String(m.text || '') : 'This conversation is open elsewhere, so this tab only shows its history.';
    }
    /* A sub-agent's box says why it sends nothing, in its place for the words. */
    childNote = m.child === true ? String(m.text || '') : '';
    placeholder();
    if (window.ResumeFailed) window.ResumeFailed.composer(form);
  }

  /* 'historyFailed' { failed, busy }: the conversation opened but its messages could not be read. A line at the top of
     the log says so, as the Claude Code panel's new look says it of a session whose earlier messages it could not load:
     a warning sign and its words, their first part standing out (P.warningLead). The conversation goes on where it
     was, so Retry after the words asks the extension to read them again ('reloadHistory') and waits while `busy`. The
     line goes once they are read; the log drawn anew keeps it at its top. */
  const LOAD_FAILED = 'Couldn’t load this session’s earlier messages.';
  let loadBar = null;
  function applyHistoryFailed(m) {
    if (m.failed !== true) { if (loadBar) loadBar.hidden = true; return; }
    if (!loadBar) {
      loadBar = el('div', 'notice level-local line-warning load-line');
      loadBar.id = 'loadBar';
      loadBar.setAttribute('role', 'alert');
      const retry = el('button', 'held-retry load-retry', 'Retry');
      retry.type = 'button';
      retry.title = 'Read the messages of this conversation again';
      retry.addEventListener('click', () => { retry.disabled = true; api.postMessage({ type: 'reloadHistory' }); });
      const lead = P.warningLead(LOAD_FAILED);
      loadBar.append(icon('warning'), el('b', 'warning-head', lead), document.createTextNode(LOAD_FAILED.slice(lead.length)), retry);
    }
    if (loadBar.parentElement !== log || log.firstElementChild !== loadBar) log.prepend(loadBar);
    loadBar.hidden = false;
    loadBar.querySelector('.load-retry').disabled = m.busy === true;
  }

  /* The head's `exited` ({ at, by, details, open?, end? }) on a Claude Code or OpenCode page: the agent's program quit while a turn
     ran, and a red box over the log says so, as the Claude Code panel's new look does: its error mark, "<agent> stopped
     unexpectedly.", "Send a message to continue this session.", Details with the signal or exit code, which opens to
     `details` and is open from the start when `open`, Show logs (and on a Claude Code page Troubleshooting 10px after it, to its troubleshooting page), and ×
     at the right, which closes it for that exit while the page lives. The next message takes it away (view-model
     reduce). A program that ended with exit code 1 having written words to its error output (`failed`) is an ordinary
     error in the same box, as the panel tells of it: its words for the exit, then that output open, then the links. */
  let exitBox = null;
  let exitClosed = null;
  function applyExit(exited) {
    const x = exited && typeof exited === 'object' ? exited : null;
    if (!x || x.at === exitClosed) { if (exitBox) exitBox.box.hidden = true; return; }
    if (!exitBox) {
      const box = el('div', 'exit-box');
      box.id = 'exitBox';
      box.setAttribute('role', 'alert');
      const words = el('div', 'exit-words');
      const title = el('div', 'exit-title');
      const next = el('div', 'exit-next');
      const fold = el('button', 'exit-fold');
      fold.type = 'button';
      fold.setAttribute('aria-expanded', 'false');
      const foldWords = el('span', 'exit-fold-words');
      fold.append(foldWords, icon('chevron-right'));
      const detail = el('pre', 'exit-detail');
      detail.hidden = true;
      fold.addEventListener('click', () => {
        detail.hidden = !detail.hidden;
        fold.setAttribute('aria-expanded', detail.hidden ? 'false' : 'true');
        if (!detail.hidden && exitBox && exitBox.end) detail.scrollTop = detail.scrollHeight;
      });
      const logs = el('button', 'exit-logs', 'Show logs');
      logs.type = 'button';
      logs.addEventListener('click', () => api.postMessage({ type: 'showLogs' }));
      const acts = el('div', 'exit-acts');
      acts.append(logs);
      const help = P.exitWords(AGENT, null).help;
      if (help) {
        const link = el('a', 'exit-help', help.words);
        link.setAttribute('href', help.href);
        link.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); api.postMessage({ type: 'openLink', href: help.href }); });
        acts.append(link);
      }
      words.append(title, next, fold, detail, acts);
      const close = el('button', 'exit-close');
      close.type = 'button';
      close.title = 'Dismiss error';
      close.setAttribute('aria-label', 'Dismiss error');
      close.append(icon('close'));
      close.addEventListener('click', () => {
        if (!exitBox || exitBox.at == null) return;
        exitClosed = exitBox.at;
        box.hidden = true;
      });
      box.append(icon('error'), words, close);
      document.body.insertBefore(box, $('middle'));
      exitBox = { box, title, next, foldWords, fold, detail, at: null };
    }
    const said = P.exitWords(AGENT, x);
    put(exitBox.title, said.title);
    put(exitBox.next, said.next);
    put(exitBox.foldWords, said.fold);
    /* Details is open from the start when the program's error output may say why it stopped (`open`), as the panel's
       is; it opens at its end for an output that lost its start (`end`). */
    const fresh = exitBox.at !== x.at;
    if (fresh) {
      exitBox.detail.hidden = x.open !== true;
      exitBox.fold.setAttribute('aria-expanded', x.open === true ? 'true' : 'false');
    }
    exitBox.at = x.at;
    exitBox.end = x.end === true;
    /* An ordinary error's output is open under its words, a line to a row so that a line too long for the box goes on
       under its own start, as the panel's does. */
    const failed = typeof said.output === 'string';
    exitBox.box.classList.toggle('exit-failed', failed);
    exitBox.next.hidden = failed;
    if (failed) {
      if (exitBox.output !== said.output) exitBox.detail.replaceChildren(...said.output.split('\n').map((line) => el('span', 'exit-line', line)));
      exitBox.detail.hidden = false;
    } else if (exitBox.output !== null || exitBox.details !== x.details) {
      /* What Details opens to, a line to a row as the panel draws it. */
      exitBox.detail.replaceChildren(...String(x.details || '').split('\n').map((line) => el('span', 'exit-line', line)));
    }
    exitBox.output = failed ? said.output : null;
    exitBox.details = failed ? null : x.details;
    exitBox.fold.hidden = failed || !x.details;
    exitBox.box.hidden = false;
    if (fresh && !failed && !exitBox.detail.hidden && exitBox.end) exitBox.detail.scrollTop = exitBox.detail.scrollHeight;
  }

  /* 'parent' { parent: { id, title, agentName? }, open }: a sub-agent's tab has a line above the log with a back arrow to the
     conversation that started it, as Codex's own page has; a click opens that conversation. */
  let parentBar = null;
  function applyParent(m) {
    const p = m.parent && typeof m.parent === 'object' ? m.parent : null;
    if (!p) { if (parentBar) parentBar.hidden = true; return; }
    if (!parentBar) {
      parentBar = el('div', 'parent-bar');
      parentBar.id = 'parentBar';
      const back = el('button', 'parent-back');
      back.type = 'button';
      back.append(icon('arrow-left'), el('span', 'parent-label', 'Parent chat'), el('span', 'parent-title'));
      back.addEventListener('click', () => api.postMessage({ type: 'openParent' }));
      parentBar.append(back);
      document.body.insertBefore(parentBar, $('middle'));
    }
    parentBar.hidden = false;
    const back = parentBar.querySelector('.parent-back');
    back.disabled = m.open !== true;
    back.title = `Open the conversation that started this sub-agent${p.title ? `: ${p.title}` : ''}`;
    parentBar.querySelector('.parent-title').textContent = p.title || '';
    if (CT) CT.paintParent(parentBar, p);
  }

  /* ---------- messages from the extension ---------- */

  /* While a reset's rows are made a slice at a time (makeRows), the messages that come meanwhile wait for it and are
     then taken in their order, as they would have been after a reset drawn at once. */
  const gate = P.messageGate(takeMessage, (err) => setTimeout(() => { throw err; }));
  window.addEventListener('message', (e) => gate.put(e.data || {}));
  function takeMessage(m) {
    if (typeof m.now === 'number') skew = m.now - Date.now();
    if (CC && CC.handles(m.type)) { CC.onMessage(m); return; }
    if (CH && CH.handles(m.type)) { CH.onMessage(m); return; }
    if (CX && CX.handles(m.type)) { CX.onMessage(m); return; }
    if (PM && m.type === 'claudeAuto') PM.onAuto(m);
    if (CR && CR.handles(m.type)) { CR.onMessage(m); return; }
    if (CL && CL.handles(m.type)) { CL.onMessage(m); return; }
    if (EX && EX.handles(m.type)) { EX.onMessage(m); return; }
    if (m.type === 'reset') {
      /* With `shift`, earlier turns came in above the rows shown, and every row's id moved on by that much: the row the
         reader is on stays where it is, and the bookmarks follow their replies. */
      const shift = Number.isInteger(m.shift) && m.shift > 0 ? m.shift : 0;
      const reading = shift && !stick ? readingAt() : null;
      if (reading && !OLDER.due && earlierEl.parentNode === log && !earlierEl.hidden) {
        reading.offset += P.olderReveal(earlierEl.getBoundingClientRect().bottom - log.getBoundingClientRect().top, log.clientHeight);
      }
      if (held) letGo();
      /* The older messages asked for came in: a screen reader says so, as Claude Code's panel does. */
      if (shift && earlierAsk.busy) sayToReader('Older messages shown');
      earlierAsk = { busy: false, error: '' };
      if (shift && marked.size) {
        marked = new Set([...marked].map((id) => P.shiftedId(id, shift)));
        keep({ bookmarks: [...marked].slice(-200) });
        api.postMessage({ type: 'bookmarks', ids: [...marked] });
      }
      heard = null;
      foldWatch.disconnect();
      nodes.clear();
      ordered.length = 0;
      userEntries.length = 0;
      turnLast.clear();
      turnSent.clear();
      turnStamps.clear();
      toRender.clear();
      pace.clear();
      plainOpen.clear();
      for (const q of [...dock.querySelectorAll(':scope > .question.docked')]) q.remove();
      staged.replaceChildren();
      focusLineOf.clear();
      scheduleSide();
      /* The rows shown stay until the new ones are made, so that a long conversation's log is not blank meanwhile. */
      makeRows(m.items || [], () => {
        log.replaceChildren();
        if (loadBar && !loadBar.hidden) log.prepend(loadBar);
        keepQueuedLast();
        drawnOnce = true;
        paintHookWarning();
        if (PM) PM.refresh();
        if (m.head) applyHead(m.head);
        noteAsks();
        /* Drawn again after the last slice: one drawn between slices saw only some of the rows. */
        scheduleSide();
        const at = reading && nodes.get(P.shiftedId(reading.id, shift));
        /* The date lines and Focus view's marks change the rows' heights, so they are drawn now rather than a frame
           later, when nothing would keep the row in place. */
        if (at) renderSide();
        if (at && holdRow(at, reading.offset)) stick = false;
        else {
          stick = true;
          showStaged(performance.now() + SLICE_MS);
          scrollEnd();
        }
      });
    } else if (m.type === 'update') {
      const wasAtBottom = stick;
      for (const item of m.items || []) upsert(item);
      if (m.head) applyHead(m.head);
      if (wasAtBottom) scheduleEnd();
      else if ((m.items || []).length) noteBelow();
      if ((m.items || []).some((it) => it && (it.kind === 'permission' || it.kind === 'question'))) noteAsks();
      /* A turn's end brings its hooks' warnings; the next turn's first row takes them away. */
      if ((m.items || []).some((it) => it && (it.kind === 'figures' || it.kind === 'user'))) paintHookWarning();
      markLines();
    } else if (m.type === 'adopt') {
      /* The page now shows `conversation`, started for the first message of the one it was made for, which gave way to
         it (src/ui/chat-panel.js adoptsPage): it names that one, and its parts say they are there as on loading, for
         that one's parts to answer; the view comes whole with the 'reset' that answers 'ready'. The earlier one's
         bookmarks are not this one's. */
      if (typeof m.conversation === 'string' && m.conversation) document.body.dataset.conversation = m.conversation;
      if (typeof m.cwd === 'string' && m.cwd) document.body.dataset.cwd = m.cwd;
      marked = new Set();
      for (const [part, type] of [[CT, 'cxTimelineReady'], [CX, 'codexReady'], [CC, 'codexCmdsReady'], [CL, 'claudeReady'], [window.ChatHistory, 'historyReady']]) {
        if (part) api.postMessage({ type });
      }
      let zone = '';
      try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) { zone = ''; }
      api.postMessage({ type: 'ready', tz: zone, bookmarks: [...marked] });
    } else if (m.type === 'earlier') {
      earlierAsk = m.ok === false && m.none === true ? { busy: false, error: '', none: true }
        : { busy: false, error: m.ok === false ? String(m.error || 'unknown') : '' };
      /* A screen reader hears what the top of the log now says, as Claude Code's panel tells it. */
      if (!OLDER.due && m.ok === false) sayToReader(P.earlierView(earlierAsk).line);
      paintEarlier();
    } else if (m.type === 'models') {
      lastModels = m;
      applyModels(m);
    } else if (m.type === 'conversations') {
      applyConversations(m);
    } else if (m.type === 'supervisorBadge') {
      supBadge = { mode: ['auto', 'chinese', 'english'].includes(m.mode) ? m.mode : 'auto', ui: typeof m.ui === 'string' ? m.ui : '' };
      paintSupervisors();
      if (planBar && typeof planBar.language === 'function') planBar.language(planLang());
    } else if (m.type === 'supervisors') {
      supKeys = new Set((Array.isArray(m.keys) ? m.keys : []).filter((k) => typeof k === 'string').map((k) => k.toLowerCase()));
      paintSenders();
    } else if (m.type === 'planBar') {
      const wasAtBottom = stick;
      applyPlanBar(m.summary && typeof m.summary === 'object' ? m.summary : null);
      if (wasAtBottom) scheduleEnd();
    } else if (m.type === 'options') {
      modePolicy = m.policy && typeof m.policy === 'object' ? m.policy : null;
      applyOptions(CX ? CX.namedOptions(m.options) : m.options);
      if (CH) CH.channelMoving(m.moving);
      if (CL) CL.modeChanged();
      if (PM) PM.refresh();
      /* A switch flipped in the open / list shows its new state there. */
      if (keepSlashOpen && menu && menu.kind === 'slash') updateMenu();
      /* An Effort row still drawn at a level a drag has passed catches up with the one the conversation has now. */
      else if (menu && menu.kind === 'slash' && effortRowBehind()) updateMenu();
      keepSlashOpen = false;
      const mode = (lastOptions || []).find((o) => o && o.id === 'mode');
      const lp = learn();
      if (lp && mode) lp.noteMode(mode.value);
    } else if (m.type === 'permissionMode') {
      perm = { shown: m.shown === true, auto: m.auto === true, bypass: m.bypass === true };
      applyOptions(lastOptions);
    } else if (m.type === 'composer') {
      composerSet = { ctrlEnter: m.ctrlEnter === true, escapeStops: m.escapeStops !== false, contextThreshold: Number(m.contextThreshold) || 0, attachFile: m.attachFile !== false, attachSelection: m.attachSelection !== false,
        hideOnboarding: m.hideOnboarding === true, followUp: m.followUp === 'steer' ? 'steer' : 'queue' };
      paintSend();
      if (agentQueueNow) paintAgentQueue(agentQueueNow);
      if (learn()) learn().paint();
      paintThreshold();
      placeholder();
      renderAttachments();
    } else if (m.type === 'marks') {
      /* The bookmarks a copy's replies had in the conversation it was made of (src/ui/fork-marks.js). */
      for (const id of Array.isArray(m.add) ? m.add : []) if (typeof id === 'string') marked.add(id);
      keep({ bookmarks: [...marked].slice(-200) });
      api.postMessage({ type: 'bookmarks', ids: [...marked] });
      for (const e of nodes.values()) if (e.markBtn) paintMark(e);
      renderSide();
    } else if (m.type === 'note') {
      showNote(typeof m.text === 'string' ? m.text : '', m.level);
    } else if (m.type === 'unsent') {
      /* Messages of yours that were not sent, as Claude Code's panel gives one back: into an empty message box, or else
         kept for Up in the empty box; either way the page says so. */
      const texts = (Array.isArray(m.texts) ? m.texts : []).map((t) => String(t == null ? '' : t)).filter((t) => t.trim()).slice(0, 20);
      if (texts.length) {
        const many = texts.length > 1;
        const what = m.queued === true ? (many ? 'queued messages' : 'queued message') : (many ? 'messages' : 'message');
        if (!input.value.trim()) {
          input.value = texts.join('\n\n');
          saveDraft();
          paintSend();
          input.focus();
          input.setSelectionRange(input.value.length, input.value.length);
          showNote(many ? `Your ${what} weren’t sent. They’re back in the message box.` : `Your ${what} wasn’t sent. It’s back in the message box.`);
        } else {
          unsentTexts.push(...texts);
          unsentTexts.splice(0, Math.max(0, unsentTexts.length - 20));
          showNote(many ? `These ${what} weren’t sent. Press Up in the empty message box to bring them back.` : `This ${what} wasn’t sent. Press Up in the empty message box to bring it back.`);
        }
      }
    } else if (m.type === 'heldSettled') {
      /* The agent has answered a held message's button: the message shows as it is now. */
      if (heldBusy.delete(String(m.id || '')) && head) paintQueued(head);
    } else if (m.type === 'readOnly') {
      applyReadOnly(m);
    } else if (m.type === 'historyFailed') {
      applyHistoryFailed(m);
    } else if (m.type === 'parent') {
      applyParent(m);
    } else if (m.type === 'editFailed') {
      editFailed(m);
    } else if (m.type === 'editGoal') {
      openGoalEdit(m.objective);
    } else if (m.type === 'compose') {
      const refs = (Array.isArray(m.refs) ? m.refs : []).filter((r) => r && r.token && r.path);
      for (const r of refs) if (!picked.some((x) => x.token === r.token && x.path === r.path)) picked.push(r);
      let text = input.value;
      /* On a Codex page a selection is a card in the message box, not a token in its words (codex-messages.js). */
      const inline = CM && !m.draft ? CM.takeRanges(refs) : refs;
      /* A draft already names its references in its text, so they are not inserted again, only kept to go with the
         message. */
      if (inline.length && !m.draft) {
        const at = document.activeElement === input ? input.selectionStart : text.length;
        const r = C.insertRefs(text, at, inline);
        text = r.text;
      }
      if (typeof m.draft === 'string' && m.draft) text = C.appendDraft(text, m.draft);
      input.value = text;
      saveDraft();
      paintSend();
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    } else if (m.type === 'attachText') {
      addEditorTexts(m.attachments);
    } else if (m.type === 'ask') {
      showAsk(m);
    } else if (m.type === 'planNotes') {
      notesFromHost(String(m.requestId || ''), m.notes);
    } else if (m.type === 'prefill') {
      const want = C.prefillText(input.value, typeof m.text === 'string' ? m.text : '');
      input.value = want;
      saveDraft();
      paintSend();
      input.focus();
      input.setSelectionRange(want.length, want.length);
      api.postMessage({ type: 'prefilled', id: m.id, ok: !!m.text && input.value === want && input.value.endsWith(m.text) });
    } else if (m.type === 'draftMessage') {
      /* A message from another conversation, for the user to send. The chat recognizes its first line only at the top
         of the box, so a box with text in it is not touched, and the focus does not move. A Codex page adds it after
         what the box holds, as Codex's own page does (media/codex-composer.js heldText). */
      const text = typeof m.text === 'string' ? m.text : '';
      const after = !!CX && !!input.value.trim();
      if (input.value.trim() && !after) {
        api.postMessage({ type: 'messageDrafted', id: m.id, ok: false, busy: true });
      } else {
        const want = after ? window.CodexComposer.heldText(input.value, text) : text;
        input.value = want;
        if (!after) heldLine = text.split('\n')[0];
        saveDraft();
        paintSend();
        api.postMessage({ type: 'messageDrafted', id: m.id, ok: !!text && input.value === want });
      }
    } else if (m.type === 'draftText') {
      api.postMessage({ type: 'draftText', id: m.id, text: input.value });
    } else if (m.type === 'focus') {
      focusBox();
    } else if (m.type === 'step') {
      stepTo(m.dir < 0 ? -1 : 1, true);
    } else if (m.type === 'focusLast') {
      /* Focus Last Message: the conversation's last message or reply takes the keyboard's focus, for a screen reader. */
      const last = P.lastMessage(ordered.filter((e) => log.contains(e.el)));
      if (last) { last.el.tabIndex = -1; last.el.focus(); }
    } else if (m.type === 'agentMap') {
      agentMap = m.shown === true ? m : null;
      const keys = new Set(entriesOf(agentMap).map((x) => x.key));
      for (const k of [...stopping]) if (!keys.has(k)) stopping.delete(k);
      drawMap();
      /* A subagent's call row follows the map: its icon while the map lists it, Waiting while it waits on work of its own. */
      if (CLR && NEW_LOOK) for (const n of nodes.values()) if (n.item && n.item.kind === 'tool' && n.item.child && n.head) paintAgentRow(n, n.item);
      /* A message of a `claude --bg` session goes by its name on the map once the map has the session (speakerOf). */
      const sids = listOf(agentMap && agentMap.sessions).map((x) => (x && x.sessionId) || '').join(' ');
      if (sids !== mapSids) { mapSids = sids; paintSenders(); }
      applyGoal(agentMap && agentMap.goal ? agentMap.goal : null);
    } else if (m.type === 'stopWork') {
      if (m.ok !== true) {
        stopping.delete(String(m.key || ''));
        if (agentMap) drawMap();
      }
    } else if (m.type === 'mapAction') {
      acting.delete(String(m.key || ''));
      if (goalBar && m.key === 'goal') goalBar.done();
      if (agentMap) drawMap();
    } else if (m.type === 'commands') {
      commands = Array.isArray(m.commands) ? m.commands : [];
      hostCommands = Array.isArray(m.page) ? m.page.filter((c) => c && typeof c.name === 'string') : [];
      programVersion = typeof m.version === 'string' ? m.version : '';
      if (!ctxBox.hidden) fillCtxBox();
      /* Whether the dialog offers to compact follows the agent's commands, and the ring's name says it. */
      if (usage) { usage.refresh(); ring.setAttribute('aria-label', CU.ringName(ringPct, usageCompacts())); }
      historyBtn.hidden = !hostCommands.some((c) => c.name === 'history');
      showReplyForks();
      placeholder();
      /* The menu the / button opened over the box's words (its own token at the start) takes the new rows, which
         updateMenu would close, since no slash is typed. */
      if (menu && menu.kind === 'slash' && !menu.filter && !input.value.startsWith('/') && !menu.token.end) {
        const keep = menu.items[menu.index];
        menu = { ...menu, items: slashCommands(''), index: 0 };
        if (keep) menu.index = Math.max(0, menu.items.findIndex((x) => x.name === keep.name && x.page === keep.page));
        if (!menu.items.length) closeMenu(); else renderMenu();
      } else if (document.activeElement === input || (menu && menu.filter)) updateMenu();
    } else if (m.type === 'caps') {
      const imagesWere = caps.replyImages;
      const osWas = caps.hostOs;
      caps = { images: m.images === true, files: m.files === true, selection: m.selection === true, pdf: m.pdf === true, text: m.text === true, rewind: m.rewind === true, info: m.info === true, replyImages: m.replyImages === true,
        connect: m.connect === true, forkFrom: m.forkFrom === true, detached: m.detached === true, earlier: m.earlier === true,
        rewindModes: Array.isArray(m.rewindModes) ? m.rewindModes.filter((x) => typeof x === 'string') : [], codeRewind: m.codeRewind === 'menu' ? 'menu' : '',
        denyMessage: m.denyMessage === true, compact: m.compact === true, implementPlan: m.implementPlan === true, savePlan: m.savePlan === true, branch: m.branch === true, cwd: m.cwd === true, queue: m.queue === true, editMessage: m.editMessage === true, reviewBranches: m.reviewBranches === true, goal: m.goal === true, contextUsage: m.contextUsage === true };
      for (const e of nodes.values()) if (e.item && e.item.kind === 'permission') paintDeny(e);
      caps.sideQuestion = m.sideQuestion === true;
      /* The system of the extension host, which stops the agent map's work (a worker's Stop words it). */
      caps.hostOs = typeof m.hostOs === 'string' ? m.hostOs.slice(0, 20) : '';
      if (agentMap && osWas !== caps.hostOs) drawMap();
      attachFile.accept = caps.pdf || caps.text ? '' : 'image/*';
      if (head) paintQueued(head);
      for (const e of nodes.values()) if (e.plan) paintPlan(e);
      /* agentTower.chat.replyImages changed: the replies drawn so far show their images, or their words and paths. */
      if (imagesWere !== caps.replyImages) for (const e of nodes.values()) if (e.body && typeof e.rendered === 'string') scheduleRender(e);
      /* So do a call's image and the images its row looked at, which a replay may have drawn before the caps came. */
      if (imagesWere !== caps.replyImages) for (const e of nodes.values()) if (e.madeBox && e.item && e.made) { e.made = null; fill(e, e.item); }
      paintRing();
      renderAttachments();
      if (lastModels) applyModels(lastModels);
      infoBtn.hidden = !caps.info;
      placeholder();
      applySelection(selectionLabel);
      showRewinds();
      showReplyForks();
      paintEarlier();
      paintTurnControls();
    } else if (m.type === 'ideContext') {
      ideState = { shown: m.shown === true, on: m.on !== false };
      paintTurnControls();
      renderCtx();
    } else if (m.type === 'sound') {
      sound = { shown: m.shown === true, on: m.on === true };
      paintSound();
    } else if (m.type === 'info') {
      showInfo(m);
    } else if (m.type === 'meterInfo') {
      meterPlan = typeof m.plan === 'string' ? m.plan.slice(0, 400) : '';
      if (!ctxBox.hidden) fillCtxBox();
    } else if (m.type === 'contextUsage') {
      ctxAsk = m.state === 'loading' || m.state === 'failed' ? { state: m.state, reason: typeof m.reason === 'string' ? m.reason.slice(0, 300) : '' } : null;
      if (!ctxBox.hidden) { fillCtxBox(); placeCtxBox(); }
      if (usage) usage.refresh();
    } else if (m.type === 'image') {
      const src = imageWaiting.get(m.id);
      if (!src) return;
      imageWaiting.delete(m.id);
      imageCache.set(src, m.ok === true && typeof m.dataUrl === 'string' && IMG_DATA.test(m.dataUrl) ? { state: 'ok', url: m.dataUrl }
        : { state: 'error', reason: typeof m.reason === 'string' && m.reason ? m.reason : 'The image could not be read.' });
      const wasAtBottom = stick;
      for (const img of [...log.querySelectorAll('img.reply-image')]) if (img.dataset.src === src) drawImage(img, src);
      for (const img of [...log.querySelectorAll('img.att-img')]) if (img.dataset.src === src) drawAttImage(img);
      if (wasAtBottom) scheduleEnd();
    } else if (m.type === 'folderTrust') {
      paintTrust(m.trusted === true);
    } else if (m.type === 'draft') {
      if (!input.value.trim() && typeof m.text === 'string') {
        input.value = m.text;
        saveDraft();
        paintSend();
      }
      input.focus();
    } else if (m.type === 'pastedFile') {
      if (CM) CM.pasteAnswered(m);
    } else if (m.type === 'selection') {
      applySelection(m.label, m.context);
    } else if (m.type === 'selectionAdded' && m.item) {
      const it = m.item;
      if (!selections.some((s) => s.path === it.path && s.startLine === it.startLine && s.endLine === it.endLine)) {
        selections.push({ ...it, id: ++attSeq });
        renderAttachments();
      }
      input.focus();
    } else if (m.type === 'recent') {
      paintRecent(Array.isArray(m.items) ? m.items : []);
    } else if (m.type === 'worktree') {
      const bar = $('worktreeBar');
      if (bar) {
        bar.replaceChildren();
        bar.hidden = typeof m.name !== 'string' || !m.name;
        if (!bar.hidden) {
          const open = el('button', 'worktree-open', 'Open');
          open.type = 'button';
          open.title = `Open ${m.name} in a new window`;
          open.setAttribute('aria-label', 'Open worktree');
          open.addEventListener('click', () => api.postMessage({ type: 'openWorktree' }));
          bar.append(icon('repo-forked'), el('span', 'worktree-words', 'In worktree'), el('span', 'worktree-name', m.name), open);
        }
      }
    } else if (m.type === 'attachPicked') {
      addPicked(m);
    } else if (m.type === 'reviewBranches') {
      if (!menu || menu.kind !== 'review' || m.seq !== branchSeq) return;
      reviewState = { branches: (Array.isArray(m.branches) ? m.branches : []).filter((b) => typeof b === 'string' && b).slice(0, 101), loading: false, error: m.error === true };
      menu = { ...menu, items: reviewItems(menu.query), index: Math.min(menu.index, Math.max(0, reviewItems(menu.query).length - 1)) };
      renderMenu();
    } else if (m.type === 'files') {
      if (!menu || menu.kind !== 'at' || m.seq !== fileSeq) return;
      const at = C.atToken(input.value, input.selectionStart);
      if (!at) { closeMenu(); return; }
      const files = Array.isArray(m.items) ? m.items : [];
      /* `error`: the search failed, which the Files part of the list says (Unable to search files). */
      menu = { kind: 'at', items: CX ? CX.atItems(at.query, files) : files, index: 0, token: at, loading: false, files,
        ...(typeof m.error === 'string' && m.error ? { error: m.error } : {}) };
      renderMenu();
    } else if (m.type === 'fold') {
      setFold(m.lines);
    } else if (m.type === 'view') {
      view = { focus: m.focus === true, pin: m.pin !== false, toggle: m.toggle === true };
      paintFocus();
      renderSide();
      renderStatus();
    } else if (m.type === 'menuOf') {
      menuSession = typeof m.id === 'string' ? m.id : '';
    } else if (m.type === 'quote') {
      quoteIntoBox(m.text);
    } else if (m.type === 'suggestion') {
      setSuggestion(typeof m.text === 'string' ? m.text : '');
    } else if (m.type === 'sideAnswer') {
      if (SQ) SQ.answer(m);
    } else if (m.type === 'askAbout') {
      if (asksAside()) SQ.open({ draft: window.SideQuestion.quoteDraft(m.text) });
    } else if (m.type === 'verbs') {
      verbs = (Array.isArray(m.verbs) ? m.verbs : []).filter((w) => typeof w === 'string' && w).slice(0, 100);
      const listed = (Array.isArray(m.listed) ? m.listed : []).filter((w) => typeof w === 'string' && w).slice(0, 100);
      verbsOwn = (m.mode === 'append' || m.mode === 'replace') && listed.length ? { mode: m.mode, listed } : null;
      renderStatus();
    } else if (m.type === 'parts') {
      /* chat.css hides each part named here (body[data-off]). */
      document.body.dataset.off = (Array.isArray(m.off) ? m.off : []).filter((k) => typeof k === 'string' && /^[A-Za-z]{1,40}$/.test(k)).join(' ');
      /* The agent map leaves the detached commands out while that part is off. */
      if (agentMap) drawMap();
      /* The figures are written again without those turned off; with the subagent filter off every row shows. */
      for (const e of nodes.values()) if (e.item && e.item.kind === 'figures' && e.el) P.figuresInto(e.el, e.item, partsOff());
      /* An answered question's row writes them from its call's item (figuresFrom), not from the question's own. */
      for (const e of nodes.values()) if (e.callFigures) callFiguresInto(e, e.figuresFrom || e.item);
      if (AGENT !== 'Codex') for (const e of nodes.values()) if (e.rowModel && e.item && e.item.kind === 'reasoning') thoughtModelInto(e, e.item);
      if (partsOff().includes('viewFilter') && subView !== 'all') { setSubView('all'); paintSubFilter([...nodes.values()]); }
    } else if (m.type === 'userColor') {
      /* chat.css colours your messages' words with it; without it they keep the theme's text colour. */
      const color = P.ownColor(m.color);
      if (color) document.body.style.setProperty('--own-text', color);
      else document.body.style.removeProperty('--own-text');
    } else if (m.type === 'paths') {
      filesAnswered(m.results);
    } else if (m.type === 'goalSaved') {
      /* The answer to Edit goal's Save: the box closes, or stays open saying the goal was not saved. */
      if (goalEdit && !goalEdit.cover.hidden && goalEdit.saving) {
        if (m.ok === true) goalEdit.close();
        else { goalEdit.saving = false; goalEditPaint(); showNote('Failed to save goal objective'); }
      }
    } else if (m.type === 'questionErrors') {
      for (const entry of nodes.values()) {
        if (!entry.item || entry.item.kind !== 'question' || entry.item.requestId !== m.requestId) continue;
        entry.errors.textContent = (m.errors || []).join(' ');
        entry.submit.disabled = false;
        entry.cancel.disabled = false;
        entry.sent = false;
      }
      noteAsks();
    }
  }
  /* An Enter or a click on the send button before the page has heard from the host, the one pressed before this script
     ran included, is done once it has (media/early-send.js): told each message's type as it comes, after the listener
     above, so that a message typed while a long reset's rows are still made (the gate) goes then and not after them. */
  const ES2 = window.EarlySend ? window.EarlySend.create({ win: window, input, form, update: () => updateMenu(), keeper: window.ChatEarlyKeys }) : null;
  if (ES2) window.addEventListener('message', (e) => ES2.hear((e.data || {}).type));

  const saved = api.getState();
  /* The sidebar's pages share one saved state: a draft saved there for another conversation is not this one's, and the
     window keeps it for its own (src/host/kept-drafts.js). */
  if (saved && typeof saved.draft === 'string' && (!saved.draftOf || saved.draftOf === (document.body.dataset.conversation || ''))) {
    input.value = saved.draft;
    if (typeof saved.heldLine === 'string') heldLine = saved.heldLine;
  }
  tellHeld();
  paintSend();
  input.focus();
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) { tz = ''; }
  api.postMessage({ type: 'ready', tz, bookmarks: [...marked] });
  /* Tells the host that this window still shows the page. A hidden tab keeps its page, so it reports too. */
  setInterval(() => api.postMessage({ type: 'alive' }), 30000);
  /* Tells the host that the page took the focus: the chat page in front, a tab's or the sidebar's, is the one Next and
     Previous Conversation step from. */
  window.addEventListener('focus', () => api.postMessage({ type: 'pageFocused' }));
})();
